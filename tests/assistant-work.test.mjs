// E4a / DV-ASSIST-011：dsh-assistant 的「工作」层——持久目标、路由、主会话工具、结果回写。
//
// 覆盖四类契约要求：
// 1. 生命周期：原话不改写、成功条件至少一条、未满足不得完成、一次执行只记一次进度；
// 2. 持久：原子写 + CAS + 坏文件明确报错，重启后 active 目标还能续办；
// 3. 回写续排：真实 ticket 状态 → lastRun.outcome / progress，未满足就安排下一次检查；
// 4. 宿主面：assistantWork 服务、/api/goals 护栏与信封、assistant_goal 只绑主会话。
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { createStore } from '../plugins/dsh-assistant/scheduler/store.js'
import { AssistantScheduler } from '../plugins/dsh-assistant/scheduler/scheduler.js'
import { createMemoryAdapter } from '../plugins/dsh-assistant/scheduler/adapters/memory.js'
import { AssistantWork, hostTimeZone } from '../plugins/dsh-assistant/work/goals.js'
import { continuationInput, materializeWindows, ticketExecutionState } from '../plugins/dsh-assistant/work/domain.js'
import {
  createAssistantWork, dispatchGoalCommand, registerAssistantWork, unavailableWork,
} from '../plugins/dsh-assistant/work/index.js'
import { bindAssistantGoalTool, isMainAgent, runGoalAction } from '../plugins/dsh-assistant/work/tool.js'
import { apply } from '../plugins/dsh-assistant/index.js'

const T0 = Date.parse('2026-11-25T02:00:00.000Z') // 上海 周三 10:00
const HOUR = 3_600_000
const iso = ms => new Date(ms).toISOString()

/** 固定时钟：每个用例自己拨。 */
let clock = T0
const now = () => clock
const tick = ms => { clock += ms }

/**
 * 一个落在临时目录里的工作服务：真 store + 真 scheduler（memory 适配器）+ 可替换的工单读取器。
 * @param {import('node:test').TestContext} t
 * @param {{tickets?: Map<string, object>, scheduler?: object, sessionId?: string,
 *   readDecisions?: Function, planNext?: Function}} [options]
 */
function fixture(t, options = {}) {
  const home = mkdtempSync(join(tmpdir(), 'dsh-work-'))
  mkdirSync(join(home, 'assistant'), { recursive: true })
  const store = createStore({ dir: join(home, 'assistant'), file: 'goals.json' })
  const scheduleStore = createStore({ dir: join(home, 'assistant') })
  const scheduler = options.scheduler ?? new AssistantScheduler({
    store: scheduleStore,
    adapter: createMemoryAdapter({ now }),
    now,
    pollMs: 60_000,
  })
  const tickets = options.tickets ?? new Map()
  const logs = []
  const work = new AssistantWork({
    store,
    now,
    readTicket: id => tickets.get(id),
    readDecisions: options.readDecisions,
    scheduler,
    sessionId: () => options.sessionId ?? 'orchestrator-test',
    pollMs: 60_000,
    planNext: options.planNext,
    log: options.log ?? ((level, message) => logs.push({ level, message })),
  })
  t.after(() => {
    work.stop()
    scheduler.stop?.()
    rmSync(home, { recursive: true, force: true })
  })
  return { home, store, scheduler, tickets, work, logs }
}

/** 建一个 active 目标，返回投影。 */
async function createGoal(work, overrides = {}) {
  const result = await work.upsert({
    statement: '周五前准备评审材料，找我有空的一小时',
    successCriteria: ['材料齐全', '用一小时完成评审准备'],
    ...overrides,
  })
  assert.equal(result.ok, true, JSON.stringify(result))
  return result.item
}

const endedTicket = (outcome = 'completed') => ({ id: 'tk-1', ended: { at: iso(T0), by: 'executor', outcome } })
const reportTicket = state => ({
  id: 'tk-1',
  assignments: [{ id: 'as-1', state: state === 'progress' ? 'running' : 'running', report: { state, summary: '样例', at: iso(T0) } }],
})

/* ───────────────────────────── 1. 生命周期 ───────────────────────────── */

test('目标：原话原样保存，成功条件至少一条，投影不泄露内部字段', async (t) => {
  clock = T0
  const { work } = fixture(t)
  const created = await createGoal(work, {
    dueAt: '2026-12-01T10:00:00.000Z',
    allowedWindows: [{ days: [1, 2, 3, 4, 5], startTime: '09:00:00', endTime: '18:00:00', timeZone: 'Asia/Shanghai' }],
    estimateMinutes: 60,
  })
  assert.match(created.id, /^goal_[0-9a-f]{12}$/)
  assert.equal(created.statement, '周五前准备评审材料，找我有空的一小时', '用户原话一个字符都不许改')
  assert.deepEqual(created.successCriteria, ['材料齐全', '用一小时完成评审准备'])
  assert.equal(created.status, 'active')
  assert.equal(created.version, 1)
  assert.deepEqual(created.progress, [])
  assert.deepEqual(created.scheduleIds, [])
  assert.equal(created.nextCheckAt, undefined)

  const gone = await work.get(created.id)
  assert.deepEqual(gone.item, created)

  const missing = await work.upsert({ statement: '没有成功条件的目标' })
  assert.equal(missing.ok, false)
  assert.equal(missing.code, 'invalid_input')

  const trailing = await work.upsert({ statement: '带尾随空格 ', successCriteria: ['一条'] })
  assert.equal(trailing.code, 'invalid_input', '不改写：未规范化的原话直接拒收，不替用户 trim')

  const duplicate = await work.upsert({ statement: 'x', successCriteria: ['同一句', '同一句'] })
  assert.equal(duplicate.code, 'invalid_input')

  const badWindow = await work.upsert({
    statement: '允许时段坏数据',
    successCriteria: ['一条'],
    allowedWindows: [null, { days: [1], startTime: '09:00:00', timeZone: 'Asia/Shanghai' }],
  })
  assert.equal(badWindow.code, 'invalid_input')
  assert.match(badWindow.message, /第 1 条/, '要说清哪一条不合法')

  // 内部幂等表不进投影。
  const journal = JSON.parse(readFileSync(join(work.store.path), 'utf8'))
  assert.equal(journal.items.length, 1)
  assert.ok(!('idempotency' in created))
})

test('目标更新：expectedVersion 必填、冲突拒绝、状态不能经 upsert 绕过', async (t) => {
  clock = T0
  const { work } = fixture(t)
  const goal = await createGoal(work)

  const updated = await work.upsert({
    id: goal.id,
    expectedVersion: 1,
    statement: '周五前准备评审材料（改成两小时）',
    successCriteria: ['材料齐全', '用两小时完成评审准备'],
  })
  assert.equal(updated.ok, true)
  assert.equal(updated.created, false)
  assert.equal(updated.version, 2)
  assert.equal(updated.item.statement, '周五前准备评审材料（改成两小时）')

  const noVersion = await work.upsert({ id: goal.id, statement: '未给版本' })
  assert.equal(noVersion.code, 'invalid_input')
  const stale = await work.upsert({ id: goal.id, expectedVersion: 1, statement: '旧版本' })
  assert.equal(stale.code, 'version_conflict')
  const bypass = await work.upsert({ id: goal.id, expectedVersion: 2, status: 'done' })
  assert.equal(bypass.code, 'invalid_input', 'done 只能由 complete 显式判定')
  const unknown = await work.upsert({ id: 'goal_ffffffffffff', expectedVersion: 1, statement: 'x' })
  assert.equal(unknown.code, 'not_found')
})

test('advance：进度与 lastRun，工单只计一次，幂等键重放同一结果', async (t) => {
  clock = T0
  const { work } = fixture(t)
  const goal = await createGoal(work)

  const first = await work.advance({ id: goal.id, note: '开始整理材料', ticketId: 'tk-1' })
  assert.equal(first.ok, true)
  assert.equal(first.item.progress.length, 1)
  assert.equal(first.item.progress[0].note, '开始整理材料')
  assert.equal(first.item.progress[0].ticketId, 'tk-1')
  assert.equal(first.item.lastRun.ticketId, 'tk-1')
  assert.equal(first.item.lastRun.outcome, undefined)

  const again = await work.advance({ id: goal.id, note: '同一工单第二次', ticketId: 'tk-1' })
  assert.equal(again.duplicate, true)
  assert.equal(again.version, first.version, '重复执行不升版本、不重复计入进度')
  assert.equal((await work.get(goal.id)).item.progress.length, 1)

  const keyed = await work.advance({ id: goal.id, note: '第二阶段', idempotencyKey: 'k-1' })
  assert.equal(keyed.ok, true)
  const replay = await work.advance({ id: goal.id, note: '第二阶段', idempotencyKey: 'k-1' })
  assert.equal(replay.duplicate, true)
  assert.deepEqual(replay.item, keyed.item, '重放返回同一结果')
  assert.equal(replay.version, keyed.version)
  assert.equal((await work.get(goal.id)).item.progress.length, 2)

  assert.equal((await work.advance({ id: goal.id })).code, 'invalid_input', '没有 note 也没有 ticketId')
  assert.equal((await work.advance({ id: 'goal_ffffffffffff', note: 'x' })).code, 'not_found')
})

test('complete：成功条件未逐条覆盖不得完成，满足后 done 且不可再改', async (t) => {
  clock = T0
  const { work } = fixture(t)
  const goal = await createGoal(work)

  const partial = await work.complete({ id: goal.id, satisfied: ['材料齐全'] })
  assert.equal(partial.ok, false)
  assert.equal(partial.code, 'invalid_input')
  assert.match(partial.message, /用一小时完成评审准备/)
  const untouched = (await work.get(goal.id)).item
  assert.equal(untouched.status, 'active')
  assert.equal(untouched.version, 1)

  const unknownCriterion = await work.complete({ id: goal.id, satisfied: ['材料齐全', '用一小时完成评审准备', '多做一件'] })
  assert.equal(unknownCriterion.code, 'invalid_input')

  const done = await work.complete({ id: goal.id, satisfied: ['材料齐全', '用一小时完成评审准备'], idempotencyKey: 'done-1' })
  assert.equal(done.ok, true)
  assert.equal(done.item.status, 'done')
  const replay = await work.complete({ id: goal.id, satisfied: ['材料齐全', '用一小时完成评审准备'], idempotencyKey: 'done-1' })
  assert.equal(replay.duplicate, true)
  assert.equal(replay.item.status, 'done')

  const pushed = await work.upsert({ id: goal.id, expectedVersion: replay.version, statement: '做完还想改' })
  assert.equal(pushed.code, 'invalid_input')
  assert.equal((await work.advance({ id: goal.id, note: '完成后又推进' })).code, 'invalid_input')
})

/* ───────────────────────────── 2. 暂停 / 恢复 / 重启 ───────────────────────────── */

test('暂停/恢复：安排级联，单次规则重算 at，失败进 problems 不阻断', async (t) => {
  clock = T0
  const { work, scheduler } = fixture(t)
  const goal = await createGoal(work)
  const schedule = await scheduler.upsert({
    kind: 'routine',
    title: '目标检查',
    instruction: '检查目标',
    timeZone: 'Asia/Shanghai',
    rule: { type: 'at', at: iso(T0 + HOUR) },
    goalId: goal.id,
  })
  assert.equal(schedule.ok, true, JSON.stringify(schedule))

  const paused = await work.pause({ id: goal.id })
  assert.equal(paused.ok, true)
  assert.equal(paused.item.status, 'paused')
  const afterPause = await scheduler.get(schedule.item.id)
  assert.equal(afterPause.item.status, 'paused', '暂停目标必须级联暂停它的安排')

  tick(2 * HOUR) // 原 at 已经过去：恢复时要重算，不能把过去时刻塞回去
  const resumed = await work.resume({ id: goal.id })
  assert.equal(resumed.ok, true)
  assert.equal(resumed.item.status, 'active')
  const afterResume = await scheduler.get(schedule.item.id)
  assert.equal(afterResume.item.status, 'active')
  assert.equal(afterResume.item.rule.at, iso(clock + HOUR), '单次规则按兜底间隔重算 at')
  assert.equal(afterResume.item.nextRunAt, iso(clock + HOUR))
  assert.deepEqual(resumed.problems ?? [], [])

  // 级联失败只进 problems，不阻断目标状态。
  const brokenHome = mkdtempSync(join(tmpdir(), 'dsh-work-broken-'))
  const broken = new AssistantWork({
    store: createStore({ dir: join(brokenHome, 'assistant'), file: 'goals.json' }),
    now,
    readTicket: () => undefined,
    scheduler: {
      upsert: async () => ({ ok: true }),
      list: async () => ({ ok: false, code: 'dependency_missing', message: '读不到安排' }),
      get: async () => ({ ok: false, code: 'not_found' }),
      pause: async () => ({ ok: true }),
      resume: async () => ({ ok: true }),
      cancel: async () => ({ ok: true }),
    },
  })
  t.after(() => {
    broken.stop()
    rmSync(brokenHome, { recursive: true, force: true })
  })
  const brokenGoal = await broken.upsert({ statement: '级联会失败的目标', successCriteria: ['一条'] })
  const brokenPause = await broken.pause({ id: brokenGoal.item.id })
  assert.equal(brokenPause.ok, true, '安排级联失败不阻断目标暂停')
  assert.equal(brokenPause.item.status, 'paused')
  assert.equal(brokenPause.problems.length, 1)
  assert.equal(brokenPause.problems[0].message, '读不到安排')
})

test('重启续办：新实例读同一目录，active 目标仍可继续回写', async (t) => {
  clock = T0
  const home = mkdtempSync(join(tmpdir(), 'dsh-work-restart-'))
  mkdirSync(join(home, 'assistant'), { recursive: true })
  const tickets = new Map([['tk-9', reportTicket('progress')]])
  const scheduler1 = new AssistantScheduler({ store: createStore({ dir: join(home, 'assistant') }), adapter: createMemoryAdapter({ now }), now })
  const scheduler2 = new AssistantScheduler({ store: createStore({ dir: join(home, 'assistant') }), adapter: createMemoryAdapter({ now }), now })
  const first = createAssistantWork({ root: home, now, readTicket: id => tickets.get(id), scheduler: scheduler1, sessionId: () => 'orchestrator-test' })
  const second = createAssistantWork({ root: home, now, readTicket: id => tickets.get(id), scheduler: scheduler2, sessionId: () => 'orchestrator-test' })
  t.after(() => {
    first.stop()
    second.stop()
    scheduler1.stop()
    scheduler2.stop()
    rmSync(home, { recursive: true, force: true })
  })
  const goal = await createGoal(first)
  const advanced = await first.advance({ id: goal.id, note: '派工', ticketId: 'tk-9' })
  assert.equal(advanced.ok, true)

  const listed = await second.list({ status: 'active' })
  assert.equal(listed.ok, true)
  assert.equal(listed.items.length, 1)
  assert.equal(listed.items[0].id, goal.id, '重启后同一业务 ID 还在')
  assert.equal(listed.items[0].lastRun.ticketId, 'tk-9', '执行锚点跨重启保留')

  tickets.set('tk-9', endedTicket('completed'))
  const reconciled = await second.reconcile()
  assert.equal(reconciled.ok, true, JSON.stringify(reconciled))
  assert.equal(reconciled.problems.length, 0)
  const after = await second.get(goal.id)
  assert.equal(after.item.lastRun.outcome, 'succeeded')
  assert.equal(after.item.status, 'active', '条件未显式满足时不得因工单结束而完成')
  assert.ok(after.item.nextCheckAt, '重启后的目标会继续排下一次检查')
})

/* ───────────────────────────── 3. 结果回写与续排 ───────────────────────────── */

test('回写：running 只更新 outcome，终结才记进度并续排，不误标完成', async (t) => {
  clock = T0
  const tickets = new Map([['tk-1', reportTicket('progress')]])
  const { work, scheduler } = fixture(t, { tickets })
  const goal = await createGoal(work, {
    allowedWindows: [{ days: [1, 2, 3, 4, 5], startTime: '09:00:00', endTime: '18:00:00', timeZone: 'Asia/Shanghai' }],
    estimateMinutes: 60,
    dueAt: '2026-12-01T10:00:00.000Z',
  })
  const advanced = await work.advance({ id: goal.id, note: '派工', ticketId: 'tk-1' })
  assert.equal(advanced.item.progress.length, 1)

  const running = await work.reconcile()
  assert.equal(running.ok, true)
  const whileRunning = (await work.get(goal.id)).item
  assert.equal(whileRunning.lastRun.outcome, 'running')
  assert.equal(whileRunning.progress.length, 1, '还没结束，不追加进度')
  assert.equal(whileRunning.nextCheckAt, undefined)
  assert.equal((await scheduler.list({ goalId: goal.id })).items.length, 0, '执行中不安排下一次')

  tickets.set('tk-1', endedTicket('completed'))
  const finished = await work.reconcile()
  assert.equal(finished.ok, true, JSON.stringify(finished))
  assert.equal(finished.problems.length, 0, JSON.stringify(finished.problems))
  const after = (await work.get(goal.id)).item
  assert.equal(after.lastRun.outcome, 'succeeded')
  assert.equal(after.status, 'active', '成功条件没被显式判断满足，目标必须还在')
  assert.equal(after.progress.length, 1, '同一次执行只留一条进度')
  assert.match(after.progress[0].note, /执行成功/)
  assert.equal(after.progress[0].ticketId, 'tk-1')
  assert.equal(after.nextCheckAt, '2026-11-26T01:00:00.000Z', '续排落在下一个允许时段（周四 09:00 上海）')
  const schedules = await scheduler.list({ goalId: goal.id })
  assert.equal(schedules.items.length, 1)
  assert.equal(schedules.items[0].kind, 'autonomous')
  assert.equal(schedules.items[0].nextRunAt, after.nextCheckAt)
  assert.ok(after.scheduleIds.includes(schedules.items[0].id))

  const again = await work.reconcile()
  assert.equal(again.checked, 0, '已经排上下一次就不再是候选')
  assert.equal((await scheduler.list({ goalId: goal.id })).items.length, 1, '不重复建安排')
  assert.equal((await work.get(goal.id)).item.progress.length, 1, '同一工单不重复计入进度')
})

test('回写：失败终结也续排；等待外部不续排、不记进度', async (t) => {
  clock = T0
  const tickets = new Map([['tk-2', reportTicket('blocked')]])
  const { work, scheduler } = fixture(t, { tickets })
  const goal = await createGoal(work)
  await work.advance({ id: goal.id, note: '派工', ticketId: 'tk-2' })

  const waiting = await work.reconcile()
  assert.equal(waiting.ok, true)
  const waitingGoal = (await work.get(goal.id)).item
  assert.equal(waitingGoal.lastRun.outcome, 'waiting')
  assert.equal(waitingGoal.progress.length, 1)
  assert.equal(waitingGoal.nextCheckAt, undefined)
  assert.equal((await scheduler.list({ goalId: goal.id })).items.length, 0)

  tickets.set('tk-2', endedTicket('stopped'))
  const ended = await work.reconcile()
  assert.equal(ended.ok, true)
  const failed = (await work.get(goal.id)).item
  assert.equal(failed.lastRun.outcome, 'failed_terminal')
  assert.equal(failed.status, 'active')
  assert.equal(failed.progress.length, 1, '同一次执行只留一条进度')
  assert.match(failed.progress[0].note, /执行失败/)
  assert.ok(failed.nextCheckAt, '失败终结且条件未满足也要继续安排')
})

/* ─────────────────── 3b. 工单锚点：派工触发 → ticketId ─────────────────── */

/** 宿主派生的触发 ID：`key('input','local',dedupeKey)` 的形状（派工走本机受信输入后不再是自造的）。 */
const hostTriggerId = slot => `input:local:${slot}`

/** 建一条会立刻消费掉的一次性安排，返回它的槽位键（宿主触发 ID 由它派生）。 */
async function consumeSchedule(scheduler, goalId) {
  const created = await scheduler.upsert({
    kind: 'routine',
    title: '目标检查',
    instruction: '检查',
    timeZone: 'Asia/Shanghai',
    rule: { type: 'at', at: iso(T0 + HOUR) },
    goalId,
  })
  assert.equal(created.ok, true, JSON.stringify(created))
  const slot = `${created.item.id}@${created.item.version}#${created.item.nextRunAt}`
  const consumed = await scheduler.resolveDue(slot, {
    outcome: 'dispatched',
    delivery: { path: 'assistant', status: 'delivered', triggerId: hostTriggerId(slot) },
  })
  assert.equal(consumed.ok, true, JSON.stringify(consumed))
  return slot
}

test('工单锚点：从决策 triggerIds 自动挂 ticketId，pending 落盘、重启能续', async (t) => {
  clock = T0
  const tickets = new Map([['tk-锚', reportTicket('progress')]])
  const first = fixture(t, { tickets })
  const goal = await createGoal(first.work)
  const slot = await consumeSchedule(first.scheduler, goal.id)

  // 第一轮没有决策读取器：pendingTriggers 落盘，但不假装挂上 ticket。
  const silent = await first.work.reconcile()
  assert.equal(silent.ok, true, JSON.stringify(silent))
  assert.ok(silent.problems.some(problem => problem.code === 'dependency_missing'), JSON.stringify(silent.problems))
  let journal = JSON.parse(readFileSync(join(first.home, 'assistant', 'goals.json'), 'utf8'))
  assert.deepEqual(journal.items[0].pendingTriggers, [hostTriggerId(slot)])
  assert.equal(journal.items[0].lastRun, undefined)

  // 新实例（模拟重启）带决策读取器：按 triggerIds 认领 ticketId，同一轮就读真实工单。
  const restarted = new AssistantWork({
    store: first.store,
    now,
    readTicket: id => tickets.get(id),
    readDecisions: async () => [{ id: 'dc-1', kind: 'accept', triggerIds: [hostTriggerId(slot)], ticketId: 'tk-锚' }],
    scheduler: first.scheduler,
    sessionId: () => 'orchestrator-test',
    pollMs: 60_000,
  })
  t.after(() => restarted.stop())
  const bound = await restarted.reconcile()
  assert.equal(bound.ok, true, JSON.stringify(bound))
  assert.equal(bound.bound, 1, JSON.stringify(bound))
  const anchored = (await restarted.get(goal.id)).item
  assert.equal(anchored.lastRun.ticketId, 'tk-锚')
  assert.equal(anchored.lastRun.outcome, 'running', '绑上后同一轮就读真实工单')
  assert.equal(anchored.progress.length, 0, '自动锚定不重复记进度，等终结回写')
  journal = JSON.parse(readFileSync(join(first.home, 'assistant', 'goals.json'), 'utf8'))
  assert.deepEqual(journal.items[0].pendingTriggers, [], '认领后从 pending 移除')
  assert.equal(journal.items[0].version, 4, '落 pending + 绑 ticketId + 回写状态，各升一次')
})

test('工单锚点：决策明确没派工记 skipped 并续排，不无限挂起', async (t) => {
  clock = T0
  const first = fixture(t, {
    readDecisions: async () => [],
  })
  const goal = await createGoal(first.work)
  const slot = await consumeSchedule(first.scheduler, goal.id)
  // 让 pending 先落盘。
  assert.equal((await first.work.reconcile()).ok, true)

  const ignoring = new AssistantWork({
    store: first.store,
    now,
    readTicket: () => undefined,
    readDecisions: async () => [{ id: 'dc-2', kind: 'ignore', triggerIds: [hostTriggerId(slot)] }],
    scheduler: first.scheduler,
    sessionId: () => 'orchestrator-test',
    pollMs: 60_000,
  })
  t.after(() => ignoring.stop())
  const skipped = await ignoring.reconcile()
  assert.equal(skipped.ok, true, JSON.stringify(skipped))
  assert.equal(skipped.skipped, 1, JSON.stringify(skipped))
  const after = (await ignoring.get(goal.id)).item
  assert.equal(after.lastRun.outcome, 'skipped')
  assert.equal(after.lastRun.reason, 'decision_ignore')
  assert.equal(after.status, 'active', '没派工不等于目标完成')
  assert.equal(after.progress.length, 0, '没有工单就不记进度')
  assert.equal(after.nextCheckAt, iso(T0 + HOUR), 'skipped 也是终结观察，继续安排下一次')
  const live = (await first.scheduler.list({ goalId: goal.id })).items.filter(item => item.status === 'active')
  assert.equal(live.length, 1)
  assert.equal(live[0].nextRunAt, iso(T0 + HOUR))
})

test('工单锚点：决策还没有 ticketId 时下一轮再看，不提前记 skipped', async (t) => {
  clock = T0
  const first = fixture(t, { readDecisions: async () => [] })
  const goal = await createGoal(first.work)
  const slot = await consumeSchedule(first.scheduler, goal.id)
  assert.equal((await first.work.reconcile()).ok, true)

  let decisions = [{ id: 'dc-3', kind: 'accept', triggerIds: [hostTriggerId(slot)] }]
  const waiting = new AssistantWork({
    store: first.store,
    now,
    readTicket: () => undefined,
    readDecisions: async () => decisions,
    scheduler: first.scheduler,
    sessionId: () => 'orchestrator-test',
    pollMs: 60_000,
  })
  t.after(() => waiting.stop())
  const early = await waiting.reconcile()
  assert.equal(early.ok, true, JSON.stringify(early))
  assert.equal(early.bound, 0)
  assert.equal(early.skipped, 0)
  const journal = JSON.parse(readFileSync(join(first.home, 'assistant', 'goals.json'), 'utf8'))
  assert.deepEqual(journal.items[0].pendingTriggers, [hostTriggerId(slot)], '还没 ticketId，继续留着等下一轮')

  // 下一轮决策补上 ticketId：同一份 pending 认领成功。
  decisions = [{ id: 'dc-3', kind: 'accept', triggerIds: [hostTriggerId(slot)], ticketId: 'tk-晚' }]
  const tickets = new Map([['tk-晚', endedTicket('completed')]])
  waiting.readTicket = id => tickets.get(id)
  const late = await waiting.reconcile()
  assert.equal(late.ok, true, JSON.stringify(late))
  assert.equal(late.bound, 1, JSON.stringify(late))
  assert.equal((await waiting.get(goal.id)).item.lastRun.ticketId, 'tk-晚')
})

test('续排：损坏的 allowedWindows 回 invalid_input 并点名第几条，不抛', async (t) => {
  clock = T0
  const { home, work } = fixture(t, { tickets: new Map([['tk-bad', endedTicket('completed')]]) })
  const record = {
    id: 'goal_badbad0001',
    version: 2,
    statement: '历史坏数据也要能读成一条明确失败',
    successCriteria: ['一条'],
    allowedWindows: [{ days: [1], startTime: '09:00:00', timeZone: 'Asia/Shanghai' }],
    progress: [],
    status: 'active',
    lastRun: { at: iso(T0), ticketId: 'tk-bad', outcome: 'succeeded' },
    scheduleIds: [],
    createdAt: iso(T0 - HOUR),
    updatedAt: iso(T0),
  }
  writeFileSync(join(home, 'assistant', 'goals.json'), `${JSON.stringify({ items: [record] }, null, 2)}\n`)

  const result = await work.reconcile()
  assert.equal(result.ok, true, JSON.stringify(result))
  const problem = result.problems.find(item => item.code === 'invalid_input')
  assert.ok(problem !== undefined, JSON.stringify(result.problems))
  assert.match(problem.message, /第 1 条/)
  assert.match(problem.message, /startTime|endTime/)
  const after = (await work.get(record.id)).item
  assert.equal(after.status, 'active', '续排失败不改目标状态，更不误标 done')
  assert.equal(after.nextCheckAt, undefined)
  assert.equal((await work.scheduler.list({ goalId: record.id })).items.length, 0, '失败就不建半截安排')
})


test('续排：timeZone 取允许时段，allowedWindows/estimateMinutes/dueAt 原样传给调度器', async (t) => {
  clock = T0
  const captured = []
  const stubScheduler = {
    upsert: async input => {
      captured.push(input)
      return { ok: true, item: { id: 'sch_stub000000', nextRunAt: input.rule.at } }
    },
    list: async () => ({ ok: true, items: [] }),
    get: async () => ({ ok: false, code: 'not_found' }),
    pause: async () => ({ ok: true }),
    resume: async () => ({ ok: true }),
    cancel: async () => ({ ok: true }),
  }
  const tickets = new Map([['tk-3', endedTicket('completed')]])
  const { work } = fixture(t, { tickets, scheduler: stubScheduler })
  const allowedWindows = [{ days: [1, 2, 3, 4, 5], startTime: '09:00:00', endTime: '18:00:00', timeZone: 'Asia/Shanghai' }]
  const dueAt = '2026-12-01T10:00:00.000Z'
  const goal = await createGoal(work, { allowedWindows, estimateMinutes: 60, dueAt })
  await work.advance({ id: goal.id, note: '派工', ticketId: 'tk-3' })
  const result = await work.reconcile()
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(captured.length, 1)
  const input = captured[0]
  assert.equal(input.kind, 'autonomous')
  assert.equal(input.goalId, goal.id)
  assert.equal(input.timeZone, 'Asia/Shanghai', '冻结字段 timeZone 不能被写死成 UTC')
  assert.deepEqual(input.allowedWindows, allowedWindows)
  assert.equal(input.estimateMinutes, 60)
  assert.equal(input.dueAt, dueAt)
  assert.equal(input.rule.type, 'at')
  assert.equal(input.rule.at, '2026-11-26T01:00:00.000Z', '没有 nextCheckAt 时落在下一个允许时段')
  assert.equal(input.windows[0].start, '2026-11-26T01:00:00.000Z')
  assert.equal(input.windows[0].end, '2026-11-26T10:00:00.000Z')
  assert.equal(input.durationMinutes, 60)
  assert.equal(input.adapter.sessionId, 'orchestrator-test')
  assert.match(input.title, /^目标检查：/)
  assert.match(input.instruction, /材料齐全/)
  assert.equal((await work.get(goal.id)).item.nextCheckAt, '2026-11-26T01:00:00.000Z')
})

test('续排：没有允许时段时用宿主时区，不用写死的 UTC', async (t) => {
  clock = T0
  const captured = []
  const stubScheduler = {
    upsert: async input => { captured.push(input); return { ok: true, item: { id: 'sch_stub000001', nextRunAt: input.rule.at } } },
    list: async () => ({ ok: true, items: [] }),
  }
  const tickets = new Map([['tk-4', endedTicket('completed')]])
  const { work, logs } = fixture(t, { tickets, scheduler: stubScheduler })
  const goal = await createGoal(work)
  await work.advance({ id: goal.id, note: '派工', ticketId: 'tk-4' })
  assert.equal((await work.reconcile()).ok, true)
  assert.equal(captured[0].timeZone, hostTimeZone())
  assert.equal(captured[0].kind, 'routine', '没有允许时段时不假装能自主选窗')
  assert.equal(captured[0].windows, undefined)
  assert.match(captured[0].instruction, /一次性检查|降级|没有允许时段/, '降级要写进安排说明，用户能看到')
  assert.ok(logs.some(entry => entry.message.includes('降级')), JSON.stringify(logs))
})

/* ───────────────────────────── 4. 存储与信封 ───────────────────────────── */

test('坏 goals.json：明确报错不假装空库，也不覆盖原文件', async (t) => {
  clock = T0
  const { work, home } = fixture(t)
  const path = join(home, 'assistant', 'goals.json')
  writeFileSync(path, '{ this is not json')
  const listed = await work.list({})
  assert.equal(listed.ok, false)
  assert.equal(listed.code, 'dependency_missing')
  assert.match(listed.message, /goals\.json/)

  const created = await work.upsert({ statement: '不该写进去', successCriteria: ['一条'] })
  assert.equal(created.ok, false)
  assert.equal(created.code, 'dependency_missing')
  assert.equal(readFileSync(path, 'utf8'), '{ this is not json', '坏文件不被静默重置成空库')
})

test('信封：dispatchGoalCommand 覆盖五个动作与未知动作', async (t) => {
  clock = T0
  const { work } = fixture(t)
  const created = await dispatchGoalCommand(work, {
    action: 'upsert',
    input: { statement: '通过 POST 建的目标', successCriteria: ['一条'] },
  })
  assert.equal(created.ok, true, JSON.stringify(created))
  const goal = created.item

  const urgent = await dispatchGoalCommand(work, {
    action: 'advance',
    id: goal.id,
    input: { note: '页面记录一次推进', artifactRef: 'docs/plan.md', idempotencyKey: 'page-1' },
  })
  assert.equal(urgent.ok, true)
  assert.equal(urgent.item.progress.at(-1).artifactRef, 'docs/plan.md')

  const paused = await dispatchGoalCommand(work, { action: 'pause', id: goal.id, expectedVersion: urgent.version })
  assert.equal(paused.item.status, 'paused')
  const resumed = await dispatchGoalCommand(work, { action: 'resume', id: goal.id, expectedVersion: paused.version })
  assert.equal(resumed.item.status, 'active')
  const done = await dispatchGoalCommand(work, {
    action: 'complete', id: goal.id, expectedVersion: resumed.version, input: { satisfied: ['一条'] },
  })
  assert.equal(done.item.status, 'done')

  const unknown = await dispatchGoalCommand(work, { action: '删除' })
  assert.equal(unknown.ok, false)
  assert.equal(unknown.code, 'invalid_input')

  const denied = unavailableWork('没有 DSH_HOME')
  assert.equal((await denied.list()).code, 'dependency_missing')
  assert.equal(denied.polling, false)
})

test('信封：complete/advance 顶层字段优先，input 回退兼容（契约 §8）', async (t) => {
  clock = T0
  const { work } = fixture(t)
  const first = await dispatchGoalCommand(work, {
    action: 'upsert',
    input: { statement: '顶层字段', successCriteria: ['条件一'] },
  })
  assert.equal(first.ok, true, JSON.stringify(first))

  // 顶层 advance：note / artifactRef 与 action 平级（页面就这么发）。
  const topAdvance = await dispatchGoalCommand(work, {
    action: 'advance',
    id: first.item.id,
    note: '顶层推进说明',
    artifactRef: 'docs/top.md',
  })
  assert.equal(topAdvance.ok, true, JSON.stringify(topAdvance))
  assert.equal(topAdvance.item.progress.at(-1).note, '顶层推进说明')
  assert.equal(topAdvance.item.progress.at(-1).artifactRef, 'docs/top.md')

  // 顶层 complete：satisfied 与 action 平级，不带 input 也能完成。
  const topComplete = await dispatchGoalCommand(work, {
    action: 'complete',
    id: first.item.id,
    expectedVersion: topAdvance.item.version,
    satisfied: ['条件一'],
  })
  assert.equal(topComplete.ok, true, JSON.stringify(topComplete))
  assert.equal(topComplete.item.status, 'done')

  // 兼容回退：老形状 input.satisfied / input.note 仍然认。
  const second = await dispatchGoalCommand(work, {
    action: 'upsert',
    input: { statement: '回退字段', successCriteria: ['条件二'] },
  })
  const fallbackAdvance = await dispatchGoalCommand(work, {
    action: 'advance',
    id: second.item.id,
    input: { note: 'input 回退说明' },
  })
  assert.equal(fallbackAdvance.item.progress.at(-1).note, 'input 回退说明')
  const fallbackComplete = await dispatchGoalCommand(work, {
    action: 'complete',
    id: second.item.id,
    expectedVersion: fallbackAdvance.item.version,
    input: { satisfied: ['条件二'] },
  })
  assert.equal(fallbackComplete.ok, true, JSON.stringify(fallbackComplete))
  assert.equal(fallbackComplete.item.status, 'done')
})

/* ───────────────────────────── 5. 主会话工具 ───────────────────────────── */

function fakeAgent(id, header = {}) {
  const tools = new Map()
  return {
    session: { id, header },
    tools,
    ctx: {
      tools: {
        register(tool) {
          tools.set(tool.name, tool)
          return () => tools.delete(tool.name)
        },
      },
    },
  }
}

function fakeAgents(list) {
  const listeners = new Map()
  return {
    list: () => [...list],
    on(event, callback) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(callback)
      return () => {
        const items = listeners.get(event) ?? []
        const index = items.indexOf(callback)
        if (index >= 0) items.splice(index, 1)
      }
    },
    fire(event, payload) {
      for (const callback of listeners.get(event) ?? []) callback(payload)
    },
  }
}

test('工具：只绑主会话，动作映射，agent/disposed 释放', async (t) => {
  clock = T0
  const { work } = fixture(t)
  const main = fakeAgent('orchestrator-main')
  const subagent = fakeAgent('dsh-worker-1')
  const child = fakeAgent('orchestrator-child', { parentSession: 'orchestrator-main' })
  const agents = fakeAgents([main, subagent, child])
  const toolCtx = { on: agents.on }
  const binding = bindAssistantGoalTool({ ctx: toolCtx, agents, work })
  t.after(() => binding.dispose())

  assert.ok(main.tools.has('assistant_goal'))
  assert.ok(!subagent.tools.has('assistant_goal'))
  assert.ok(!child.tools.has('assistant_goal'), '委派会话不该替用户管目标')
  assert.equal(binding.visible(main), true)
  assert.equal(isMainAgent(main), true)
  assert.equal(isMainAgent(child), false)

  const tool = main.tools.get('assistant_goal')
  const created = await tool.execute({
    action: 'create', statement: '主会话创建的目标', successCriteria: ['一条'],
  }, { agent: main })
  assert.equal(created.ok, true, JSON.stringify(created))
  const advanced = await tool.execute({
    action: 'advance', id: created.item.id, note: '主会话推进',
  }, { agent: main })
  assert.equal(advanced.item.progress.length, 1)

  const listed = await runGoalAction(work, { action: 'list' })
  assert.equal(listed.items.length, 1)

  await assert.rejects(() => tool.execute({ action: 'list' }, { agent: subagent }), /主会话/)

  const lateMain = fakeAgent('orchestrator-late')
  agents.fire('agent/created', { agent: lateMain })
  assert.ok(lateMain.tools.has('assistant_goal'), '新主会话出现时补绑')
  agents.fire('agent/disposed', { agent: lateMain })
  assert.ok(!lateMain.tools.has('assistant_goal'), 'agent/disposed 必须释放')
  binding.dispose()
  assert.ok(!main.tools.has('assistant_goal'))
})

/* ───────────────────────────── 6. 装配：服务 + 路由 + /state ───────────────────────────── */

function fakeRequest({ method = 'GET', url, headers = {}, body }) {
  const handlers = new Map()
  const req = {
    method,
    url,
    headers,
    on(event, callback) {
      if (!handlers.has(event)) handlers.set(event, [])
      handlers.get(event).push(callback)
      return req
    },
  }
  setTimeout(() => {
    if (body !== undefined) {
      const buffer = Buffer.from(body)
      for (const callback of handlers.get('data') ?? []) callback(buffer)
    }
    for (const callback of handlers.get('end') ?? []) callback()
  }, 0)
  return req
}

function fakeResponse() {
  const res = { status: 0, headers: {}, body: undefined }
  res.writeHead = (status, headers) => { res.status = status; res.headers = headers; return res }
  res.end = (value) => {
    res.body = value === undefined ? undefined : JSON.parse(value)
    return res
  }
  return res
}

/**
 * 用假 ctx 把整个 `apply(ctx)` 跑一遍，并挂一个「最长前缀优先」的假 webServer。
 * 只实现插件真正用到的面：logger / get / provide / effect / inject / on / webServer.register。
 */
function mountHost(t, { config = { adapter: 'memory', pollMs: 60_000 }, rejection = () => false, tickets = new Map() } = {}) {
  clock = T0
  const home = mkdtempSync(join(tmpdir(), 'dsh-assistant-work-host-'))
  mkdirSync(join(home, 'assistant'), { recursive: true })
  writeFileSync(join(home, 'assistant', 'config.json'), JSON.stringify(config))
  const before = process.env.DSH_HOME
  process.env.DSH_HOME = home

  const routes = []
  const effects = []
  const provided = new Map()
  const listeners = new Map()
  const services = new Map()
  const main = fakeAgent('orchestrator-main')
  const agents = fakeAgents([main])
  const orchestrator = {
    masterId: 'orchestrator-main',
    sources: { register: () => () => {} },
    context: () => ({
      receive: async () => 'stored',
      report() {},
      tickets: { get: id => tickets.get(id) },
    }),
  }
  services.set('agents', agents)
  services.set('orchestrator', orchestrator)
  services.set('connection', { requestRejection: req => rejection(req) })

  const scope = {
    get: name => ctx.get(name),
    effect(callback, label) { return ctx.effect(callback, label) },
    on(event, callback) { return ctx.on(event, callback) },
  }
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    get(name) {
      if (name === 'webServer') return ctx.webServer
      return services.get(name)
    },
    provide(name, service) {
      provided.set(name, service)
      services.set(name, service)
    },
    effect(callback, label) {
      // 真 Cordis 的 effect 立即执行、返回卸载函数；这里同语义，收尾时统一卸载。
      effects.push({ label, dispose: callback() })
      return () => {}
    },
    inject(_names, callback) {
      return callback(scope)
    },
    on(event, callback) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(callback)
      return () => {}
    },
  }
  ctx.webServer = {
    register(route) {
      routes.push(route)
      return () => {
        const index = routes.indexOf(route)
        if (index >= 0) routes.splice(index, 1)
      }
    },
  }

  apply(ctx)
  t.after(() => {
    for (const { dispose } of effects) {
      try {
        dispose?.()
      } catch {
        // 卸载回调里单个失败不影响其余清理；测试收尾继续。
      }
    }
    rmSync(home, { recursive: true, force: true })
    if (before === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = before
  })

  async function call(path, { method = 'GET', body, origin, host = `127.0.0.1:3085` } = {}) {
    const pathname = path.split('?')[0]
    const matched = routes
      .filter(route => pathname === route.path || pathname.startsWith(`${route.path}/`))
      .sort((left, right) => right.path.length - left.path.length)[0]
    assert.ok(matched, `没有匹配的路由：${path}`)
    const res = fakeResponse()
    const req = fakeRequest({
      method,
      url: path,
      headers: {
        host,
        ...(origin === undefined ? {} : { origin }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body,
    })
    await matched.handler(req, res)
    return res
  }

  return { ctx, home, main, agents, orchestrator, provided, routes, effects, call }
}

test('装配：assistantWork 服务、/api/goals 信封与护栏、/state 带 goals', async (t) => {
  clock = T0
  const kit = mountHost(t)
  assert.ok(kit.provided.has('assistantWork'), '必须提供 assistantWork 服务')
  assert.ok(kit.main.tools.has('assistant_goal'), '主会话必须拿到 assistant_goal')

  const empty = await kit.call('/dsh-assistant/api/goals')
  assert.equal(empty.status, 200)
  assert.deepEqual(empty.body, { ok: true, goals: [] })

  const created = await kit.call('/dsh-assistant/api/goals', {
    method: 'POST',
    body: JSON.stringify({ action: 'upsert', input: { statement: '页面创建的目标', successCriteria: ['一条'] } }),
  })
  assert.equal(created.status, 200, JSON.stringify(created.body))
  assert.equal(created.body.ok, true)
  assert.match(created.body.item.id, /^goal_/)

  const advanced = await kit.call('/dsh-assistant/api/goals', {
    method: 'POST',
    body: JSON.stringify({ action: 'advance', id: created.body.item.id, input: { note: '页面记录推进' } }),
  })
  assert.equal(advanced.body.ok, true)
  assert.equal(advanced.body.item.progress.length, 1)

  const listed = await kit.call('/dsh-assistant/api/goals?status=active')
  assert.equal(listed.body.ok, true, JSON.stringify(listed.body))
  assert.equal(listed.body.goals.length, 1)
  assert.equal(listed.body.goals[0].statement, '页面创建的目标')

  const state = await kit.call('/dsh-assistant/api/state')
  assert.equal(state.status, 200)
  assert.equal(state.body.ok, true)
  assert.equal(state.body.goals.length, 1, '契约 §8：/state 要带 goals')
  assert.deepEqual(state.body.schedules, [])
  assert.equal(state.body.problems, undefined)

  const foreign = await kit.call('/dsh-assistant/api/goals', { host: 'evil.example:3085' })
  assert.equal(foreign.status, 403, '只认本机 host')
  assert.equal(foreign.body.ok, false)

  const crossSite = await kit.call('/dsh-assistant/api/goals', {
    method: 'POST', body: JSON.stringify({ action: 'upsert', input: { statement: 'x', successCriteria: ['y'] } }),
    origin: 'http://evil.example',
  })
  assert.equal(crossSite.status, 403)
  assert.equal(crossSite.body.message, '跨站请求被拒绝')

  const unknown = await kit.call('/dsh-assistant/api/goals', { method: 'POST', body: JSON.stringify({ action: '删除' }) })
  assert.equal(unknown.status, 400)
  assert.equal(unknown.body.code, 'invalid_input')

  const brokenJson = await kit.call('/dsh-assistant/api/goals', { method: 'POST', body: '{oops' })
  assert.equal(brokenJson.status, 400)
  assert.equal(brokenJson.body.code, 'invalid_input')

  const wrongPath = await kit.call('/dsh-assistant/api/goals/extra')
  assert.equal(wrongPath.status, 404)
})

test('装配：会话未通过验证时 /api/goals 拒绝', async (t) => {
  clock = T0
  const kit = mountHost(t, { rejection: () => 401 })
  const denied = await kit.call('/dsh-assistant/api/goals')
  assert.equal(denied.status, 401)
  assert.equal(denied.body.message, '会话未通过验证')
})

/* ───────────────────────────── 7. 纯函数投影 ───────────────────────────── */

test('装配：最小假件没有 effect / 工具注册面也不炸', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-work-min-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const routes = []
  const ctx = {
    provide() {},
    get(name) {
      if (name === 'webServer') return { register(route) { routes.push(route); return () => {} } }
      if (name === 'connection') return { requestRejection: () => undefined }
      if (name === 'agents') return { list: () => [{ session: { id: 'orchestrator-min' } }] }
      return undefined
    },
    inject(_names, callback) {
      callback({ get: name => ctx.get(name), on: () => () => {} })
    },
  }
  const work = registerAssistantWork(ctx, { root: home, logger: undefined, scheduler: undefined, config: {} })
  t.after(() => work.stop())
  assert.equal(typeof work.list, 'function')
  assert.equal(routes.length, 1, '没有 effect 也把路由挂上')
  assert.equal(routes[0].path, '/dsh-assistant/api/goals')
})

test('domain：工单状态投影按契约 §9 词表，续排输入不丢允许时段', () => {
  assert.equal(ticketExecutionState(endedTicket('completed')).state, 'succeeded')
  assert.equal(ticketExecutionState(endedTicket('merged')).state, 'succeeded')
  assert.equal(ticketExecutionState(endedTicket('closed')).state, 'failed_terminal')
  assert.equal(ticketExecutionState(endedTicket('stopped')).state, 'failed_terminal')
  assert.equal(ticketExecutionState(reportTicket('ready')).state, 'succeeded')
  assert.equal(ticketExecutionState(reportTicket('failed')).state, 'failed_retryable')
  assert.equal(ticketExecutionState(reportTicket('blocked')).state, 'waiting')
  assert.equal(ticketExecutionState(reportTicket('waiting')).state, 'waiting')
  assert.equal(ticketExecutionState(reportTicket('dropped')).state, 'failed_terminal')
  assert.equal(ticketExecutionState(reportTicket('progress')).state, 'running')
  assert.equal(ticketExecutionState({}).state, 'running')

  const input = continuationInput({
    id: 'goal_abcdef012345',
    statement: '用户原话',
    successCriteria: ['条件一'],
    allowedWindows: [{ days: [1], startTime: '09:00:00', endTime: '10:00:00', timeZone: 'Asia/Shanghai' }],
    estimateMinutes: 30,
    dueAt: '2026-12-01T10:00:00.000Z',
    lastRun: { ticketId: 'tk-1', outcome: 'succeeded' },
  }, { at: iso(T0 + HOUR), timeZone: 'Asia/Shanghai', sessionId: 'orchestrator-main' })
  assert.equal(input.goalId, 'goal_abcdef012345')
  assert.equal(input.adapter.sessionId, 'orchestrator-main')
  assert.ok(input.instruction.includes('用户原话'))
  assert.ok(input.instruction.includes('条件一'))
  assert.ok(input.title.length <= 120)
})

test('domain：物化允许时段，非法输入回 invalid_input 点名第几条且不抛', () => {
  const allowedWindows = [{ days: [4], startTime: '09:00:00', endTime: '10:00:00', timeZone: 'Asia/Shanghai' }]
  const ok = materializeWindows(allowedWindows, T0)
  assert.equal(ok.ok, true, JSON.stringify(ok))
  assert.equal(ok.windows.length, 3, '每个允许时段展开最近三次（每周一次）')
  assert.equal(ok.windows[0].start, '2026-11-26T01:00:00.000Z')
  assert.equal(ok.windows[0].end, '2026-11-26T02:00:00.000Z')
  assert.equal(ok.windows[1].start, '2026-12-03T01:00:00.000Z')

  const cases = [
    [[{ days: [1], startTime: '09:00:00', timeZone: 'Asia/Shanghai' }], /第 1 条.*startTime|endTime/],
    [[{ days: [], startTime: '09:00:00', endTime: '10:00:00', timeZone: 'Asia/Shanghai' }], /第 1 条.*days/],
    [[{ days: [1], startTime: '10:00:00', endTime: '09:00:00', timeZone: 'Asia/Shanghai' }], /第 1 条.*startTime/],
    [[{ days: [1], startTime: '09:00:00', endTime: '10:00:00', timeZone: 'Mars/Olympus' }], /第 1 条.*timeZone/],
    [[{ days: [1], startTime: '09:00:00', endTime: '10:00:00', timeZone: 'Asia/Shanghai' }, null], /第 2 条/],
  ]
  for (const [value, pattern] of cases) {
    const result = materializeWindows(value, T0)
    assert.equal(result.ok, false, JSON.stringify(value))
    assert.equal(result.code, 'invalid_input')
    assert.match(result.message, pattern)
  }
})

test('日志：logger 对象（Cordis 真实形状）构造并 reconcile 不抛；logger 自己抛错也不致命', async (t) => {
  // 真件比假件更苛刻：线上传的是 logger 对象，不是 (level, message) 函数。
  for (const log of [{ info() {}, warn() {}, error() {} }, { info() { throw new Error('logger boom') } }]) {
    const { work } = fixture(t, { log })
    const result = await work.reconcile()
    assert.equal(result.ok, true, JSON.stringify(result))

    // 轮询里 reconcile 抛错 → catch 里再调 log；logger 对象/抛错都不能变成未处理异常。
    work.reconcile = async () => { throw new Error('reconcile boom') }
    work.pollMs = 5
    work.start()
    await new Promise(resolve => setTimeout(resolve, 30))
    work.stop()
  }
})
