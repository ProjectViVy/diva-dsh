// E1 / DV-ASSIST-009：AssistantScheduler 契约测试。
//
// 这份测试存在的唯一理由：证明「调用方只依赖契约」不是一句话，而是一组可执行断言。
// 同一组断言跑两遍——一遍用 memory 假适配器，一遍用 dsh 适配器（底下是按 DSH
// ScheduleService 服务面写的测试替身）。任何两边行为不一致的地方都会在这里暴露，
// 页面、主会话工具、测试就不该看出区别。
//
// 细节另有一份：tests/assistant-scheduler.test.mjs 测插件装配、路由护栏与轮询清理。
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { AssistantScheduler } from '../plugins/dsh-assistant/scheduler/scheduler.js'
import { createStore } from '../plugins/dsh-assistant/scheduler/store.js'
import { createMemoryAdapter } from '../plugins/dsh-assistant/scheduler/adapters/memory.js'
import { createDshAdapter } from '../plugins/dsh-assistant/scheduler/adapters/dsh.js'
import { nextOccurrence } from '../plugins/dsh-assistant/scheduler/domain.js'

const SECOND = 1_000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

const iso = (ms) => new Date(ms).toISOString()

/** 按 DSH ScheduleService 的服务面写的最小替身：create / delete / catalog。 */
function fakeDshSchedule({ now }) {
  const tasks = new Map()
  const deleted = []
  let sequence = 0

  /**
   * 替身算「底层下次时间」。
   *
   * `at` / `every` 自己算（简单的相对/绝对换算）；`daily` / `weekly` / `cron` 复用本插件的
   * `domain.nextOccurrence`：这份测试验的是适配器的映射与门面语义，时区算术由
   * `tests/assistant-scheduler.test.mjs` 的 domain 用例单独覆盖。真 DSH 的时区实现只在
   * 真宿主里可验，属未验证项。
   */
  const nextFrom = (request) => {
    if (request.at !== undefined) {
      const ms = Date.parse(request.at)
      if (!Number.isFinite(ms)) throw new Error('invalid at')
      if (ms <= now()) throw new Error('at must be in the future')
      return iso(ms)
    }
    if (request.every_seconds !== undefined) {
      if (!Number.isInteger(request.every_seconds) || request.every_seconds < 60) throw new Error('invalid every_seconds')
      return iso(now() + request.every_seconds * SECOND)
    }
    if (request.daily !== undefined) {
      return nextOccurrence({ type: 'daily', time: request.daily.time }, request.daily.time_zone, now())
    }
    if (request.weekly !== undefined) {
      return nextOccurrence({ type: 'weekly', time: request.weekly.time, weekdays: request.weekly.weekdays },
        request.weekly.time_zone, now())
    }
    if (request.cron !== undefined) {
      return nextOccurrence({ type: 'cron', expression: request.cron.expression }, request.cron.time_zone, now())
    }
    throw new Error('unknown selector')
  }
  return {
    tasks,
    deleted,
    async create(sessionId, request) {
      if (typeof sessionId !== 'string' || sessionId === '') throw new Error('session required')
      if (typeof request.title !== 'string' || request.title === '' || request.title.length > 120) throw new Error('invalid title')
      if (typeof request.prompt !== 'string' || request.prompt === '') throw new Error('invalid prompt')
      sequence += 1
      const task = { id: `dsh-task-${sequence}`, sessionId, title: request.title, prompt: request.prompt,
        scheduledAt: nextFrom(request), createdAt: iso(now()) }
      tasks.set(task.id, task)
      return task
    },
    async delete({ sessionId, id }) {
      const task = tasks.get(id)
      if (task === undefined) return { deleted: false }
      if (task.sessionId !== sessionId) throw new Error('session mismatch')
      tasks.delete(id)
      deleted.push(id)
      return { deleted: true }
    },
    async catalog() {
      return [...tasks.values()].map(task => ({ id: task.id, title: task.title, prompt: task.prompt,
        scheduledAt: task.scheduledAt, sessionId: task.sessionId,
        ...(task.lastDelivery === undefined ? {} : { lastDelivery: task.lastDelivery }) }))
    },
    /** 模拟 DSH 自己按时投递了一次并推进到下一个目标（周期规则），同时留下投递回执。 */
    fire(id, milliseconds) {
      const task = tasks.get(id)
      assert.ok(task, `no fake DSH task ${id}`)
      task.lastDelivery = { scheduledAt: task.scheduledAt, deliveredAt: iso(Date.parse(task.scheduledAt) + 120), messageId: `msg-${task.id}` }
      task.scheduledAt = iso(Date.parse(task.scheduledAt) + milliseconds)
    },
  }
}

/**
 * 一套契约测试的夹具：临时目录 + 可控时钟 + 指定适配器。
 * @param {{kind: 'memory'|'dsh', missedWindowHours?: number}} options
 */
function harness(options) {
  const dir = mkdtempSync(join(tmpdir(), `dsh-assistant-contract-${options.kind}-`))
  let clock = Date.parse('2026-11-25T02:00:00.000Z')
  const now = () => clock
  const fake = options.kind === 'dsh' ? fakeDshSchedule({ now }) : undefined
  const adapter = options.kind === 'dsh'
    ? createDshAdapter({ getSchedule: () => fake })
    : createMemoryAdapter({ now })
  const store = createStore({ dir })
  const scheduler = new AssistantScheduler({ store, adapter, now,
    missedWindowHours: options.missedWindowHours ?? 24, pollMs: 60_000 })
  return {
    dir,
    scheduler,
    adapter,
    fake,
    now,
    advance(milliseconds) { clock += milliseconds },
    setClock(ms) { clock = ms },
    dispose() { scheduler.stop(); rmSync(dir, { recursive: true, force: true }) },
  }
}

const baseInput = (overrides = {}) => ({
  kind: 'reminder',
  title: '周五前准备评审材料',
  instruction: '提醒主人周五前把评审材料准备好',
  timeZone: 'Asia/Shanghai',
  rule: { type: 'at', at: iso(Date.parse('2026-11-27T02:00:00.000Z')) },
  adapter: { sessionId: 'session-contract' },
  ...overrides,
})

/** 同一组契约，对两个适配器各跑一遍。 */
for (const kind of ['memory', 'dsh']) {
  test(`契约[${kind}]：新建安排拿到稳定业务 ID、版本、下次运行时间与适配器映射`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const created = await kit.scheduler.upsert(baseInput())
    assert.equal(created.ok, true, JSON.stringify(created))
    assert.equal(created.created, true)
    const item = created.item
    assert.match(item.id, /^sch_[0-9a-f]{12}$/)
    assert.equal(item.version, 1)
    assert.equal(item.status, 'active')
    assert.equal(item.kind, 'reminder')
    assert.equal(item.timeZone, 'Asia/Shanghai')
    assert.equal(item.nextRunAt, '2026-11-27T02:00:00.000Z')
    assert.equal(item.adapter.kind, kind)
    assert.equal(item.adapter.sessionId, 'session-contract')
    assert.ok(item.adapter.scheduleId, '底层句柄必须保留')
    assert.deepEqual(item.consumedSlots, [])
    // 底层真的建立了任务
    if (kind === 'dsh') assert.equal(kit.fake.tasks.size, 1)
    else assert.equal(kit.adapter.armed.size, 1)
  })

  test(`契约[${kind}]：list/get 的过滤与排序是投影，不是另一份真相`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const later = await kit.scheduler.upsert(baseInput({ title: '晚一些的事', goalId: 'goal_work',
      rule: { type: 'at', at: iso(Date.parse('2026-11-28T02:00:00.000Z')) } }))
    const sooner = await kit.scheduler.upsert(baseInput({ title: '早一些的事' }))
    const paused = await kit.scheduler.upsert(baseInput({ title: '暂停的事' }))
    await kit.scheduler.pause({ id: paused.item.id })

    const all = await kit.scheduler.list({})
    assert.equal(all.ok, true)
    assert.deepEqual(all.items.map(item => item.id), [sooner.item.id, later.item.id, paused.item.id])

    const goal = await kit.scheduler.list({ goalId: 'goal_work' })
    assert.deepEqual(goal.items.map(item => item.id), [later.item.id])

    const pausedOnly = await kit.scheduler.list({ status: 'paused' })
    assert.deepEqual(pausedOnly.items.map(item => item.id), [paused.item.id])

    const single = await kit.scheduler.get(sooner.item.id)
    assert.equal(single.item.id, sooner.item.id)
    assert.deepEqual(await kit.scheduler.get('sch_missing000000'), { ok: false, code: 'not_found', message: '没有安排 sch_missing000000' })
    assert.equal((await kit.scheduler.list({ status: 'nope' })).code, 'invalid_input')
  })

  test(`契约[${kind}]：改期升版本、换底层任务，旧槽位不生效`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const created = await kit.scheduler.upsert(baseInput())
    const before = created.item
    const oldSlot = `${before.id}@${before.version}#${before.nextRunAt}`

    const missingCas = await kit.scheduler.upsert(baseInput({ id: before.id }))
    assert.equal(missingCas.code, 'invalid_input', '更新必须带 expectedVersion')

    const stale = await kit.scheduler.upsert(baseInput({ id: before.id, expectedVersion: 99,
      rule: { type: 'at', at: iso(Date.parse('2026-11-29T02:00:00.000Z')) } }))
    assert.equal(stale.code, 'version_conflict')

    const updated = await kit.scheduler.upsert(baseInput({ id: before.id, expectedVersion: 1,
      rule: { type: 'at', at: iso(Date.parse('2026-11-29T02:00:00.000Z')) } }))
    assert.equal(updated.ok, true, JSON.stringify(updated))
    assert.equal(updated.item.id, before.id, '业务 ID 不因改期改变')
    assert.equal(updated.item.version, 2)
    assert.equal(updated.item.nextRunAt, '2026-11-29T02:00:00.000Z')
    assert.equal(updated.item.adapter.lastScheduleId, before.adapter.scheduleId, '旧句柄留痕用于对账')
    assert.notEqual(updated.item.adapter.scheduleId, before.adapter.scheduleId)
    if (kind === 'dsh') assert.equal(kit.fake.tasks.size, 1, '旧底层任务已被删掉')
    else assert.equal(kit.adapter.armed.size, 1)

    const old = await kit.scheduler.resolveDue(oldSlot)
    assert.equal(old.ok, false)
    assert.equal(old.code, 'version_conflict', '旧版本唤醒必须失效，而不是补偿执行')
    const after = await kit.scheduler.get(before.id)
    assert.equal(after.item.version, 2, '旧唤醒不能改动记录')
    assert.deepEqual(after.item.consumedSlots, [])
  })

  test(`契约[${kind}]：pause 删底层任务并保记录，resume 重建并升版本`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const created = await kit.scheduler.upsert(baseInput())
    const armedBefore = created.item.adapter.scheduleId

    const paused = await kit.scheduler.pause({ id: created.item.id, expectedVersion: 1 })
    assert.equal(paused.ok, true, JSON.stringify(paused))
    assert.equal(paused.item.status, 'paused')
    assert.equal(paused.item.version, 2)
    assert.equal(paused.item.nextRunAt, undefined, '暂停没有下次运行时间')
    assert.equal(paused.item.adapter.scheduleId, undefined)
    assert.equal(paused.item.adapter.lastScheduleId, armedBefore)
    if (kind === 'dsh') assert.equal(kit.fake.tasks.size, 0)
    else assert.equal(kit.adapter.armed.size, 0)

    const again = await kit.scheduler.pause({ id: created.item.id })
    assert.equal(again.ok, true, '重复暂停是幂等成功')
    assert.equal(again.item.version, 2, '幂等不加版本')

    const restored = await kit.scheduler.resume({ id: created.item.id, expectedVersion: 2 })
    assert.equal(restored.ok, true, JSON.stringify(restored))
    assert.equal(restored.item.status, 'active')
    assert.equal(restored.item.version, 3)
    assert.equal(restored.item.nextRunAt, '2026-11-27T02:00:00.000Z')
    assert.ok(restored.item.adapter.scheduleId)
    if (kind === 'dsh') assert.equal(kit.fake.tasks.size, 1)
    else assert.equal(kit.adapter.armed.size, 1)
  })

  test(`契约[${kind}]：已过期的 at 规则不能恢复，周期规则拒绝单次时刻`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const oneShot = await kit.scheduler.upsert(baseInput())
    await kit.scheduler.pause({ id: oneShot.item.id })
    kit.advance(72 * HOUR)
    const noAt = await kit.scheduler.resume({ id: oneShot.item.id })
    assert.equal(noAt.code, 'invalid_input')
    const pastAt = await kit.scheduler.resume({ id: oneShot.item.id, at: iso(kit.now() - HOUR) })
    assert.equal(pastAt.code, 'invalid_input')
    const at = await kit.scheduler.resume({ id: oneShot.item.id, at: iso(kit.now() + HOUR) })
    assert.equal(at.ok, true, JSON.stringify(at))
    assert.equal(at.item.rule.at, iso(kit.now() + HOUR))

    const routine = await kit.scheduler.upsert(baseInput({ kind: 'routine',
      rule: { type: 'daily', time: '09:00' } }))
    assert.equal(routine.ok, true, JSON.stringify(routine))
    await kit.scheduler.pause({ id: routine.item.id })
    const refused = await kit.scheduler.resume({ id: routine.item.id, at: iso(kit.now() + HOUR) })
    assert.equal(refused.code, 'invalid_input', '周期规则不接受单次时刻，不静默忽略')
    const rebuilt = await kit.scheduler.resume({ id: routine.item.id })
    assert.equal(rebuilt.ok, true, JSON.stringify(rebuilt))
    assert.ok(Date.parse(rebuilt.item.nextRunAt) > kit.now())
  })

  test(`契约[${kind}]：cancel 保留记录，取消后旧槽位不生效`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const created = await kit.scheduler.upsert(baseInput())
    const slot = `${created.item.id}@${created.item.version}#${created.item.nextRunAt}`
    const cancelled = await kit.scheduler.cancel({ id: created.item.id, expectedVersion: 1 })
    assert.equal(cancelled.ok, true, JSON.stringify(cancelled))
    assert.equal(cancelled.item.status, 'cancelled')
    assert.equal(cancelled.item.version, 2)
    assert.equal(cancelled.item.nextRunAt, undefined)
    if (kind === 'dsh') assert.equal(kit.fake.tasks.size, 0)
    else assert.equal(kit.adapter.armed.size, 0)
    assert.equal((await kit.scheduler.cancel({ id: created.item.id })).ok, true, '重复取消幂等')
    const stale = await kit.scheduler.resolveDue(slot)
    assert.equal(stale.code, 'version_conflict')
    const stillThere = await kit.scheduler.list({ status: 'cancelled' })
    assert.equal(stillThere.items.length, 1, '取消不删记录：追溯要能看见')
  })

  test(`契约[${kind}]：remove 卸底层并删记录，重复删幂等，版本不符不删`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const created = await kit.scheduler.upsert(baseInput())
    if (kind === 'dsh') assert.equal(kit.fake.tasks.size, 1)
    else assert.equal(kit.adapter.armed.size, 1)

    /* CAS 先拦：版本不符必须一条都不动——否则「点错一次」会删掉别的东西。 */
    const mismatch = await kit.scheduler.remove({ id: created.item.id, expectedVersion: 99 })
    assert.equal(mismatch.code, 'version_conflict')
    assert.equal((await kit.scheduler.list({})).items.length, 1, 'CAS 失败不删记录')
    if (kind === 'dsh') assert.equal(kit.fake.tasks.size, 1, 'CAS 失败也不动底层')
    else assert.equal(kit.adapter.armed.size, 1)

    const removed = await kit.scheduler.remove({ id: created.item.id, expectedVersion: 1 })
    assert.equal(removed.ok, true, JSON.stringify(removed))
    assert.equal(removed.deleted, true)
    assert.equal(removed.id, created.item.id)
    /* 底层必须一起卸掉：业务记录没了、DSH 还在跑，就是一条谁也管不到的定时任务。 */
    if (kind === 'dsh') assert.equal(kit.fake.tasks.size, 0, '底层 DSH 任务要一起删')
    else assert.equal(kit.adapter.armed.size, 0)
    assert.equal((await kit.scheduler.list({})).items.length, 0, '删除不留档')
    assert.equal((await kit.scheduler.get(created.item.id)).code, 'not_found', '删完读不到')
    /* 已经不在 = 幂等成功，不是错误：两个页签先后删，后一次不该看到红字。 */
    const again = await kit.scheduler.remove({ id: created.item.id })
    assert.equal(again.ok, true, JSON.stringify(again))
    assert.equal(again.deleted, false)
  })

  test(`契约[${kind}]：remove 时底层卸不掉就不删记录（不留孤儿）`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const created = await kit.scheduler.upsert(baseInput())
    /* 让底层删除失败：DSH 档让替身抛错，memory 档把 disarm 换成失败返回。 */
    if (kind === 'dsh') {
      kit.fake.delete = async () => { throw new Error('session mismatch') }
    } else {
      kit.adapter.disarm = async () => ({ ok: false, code: 'adapter_refused', message: '底层删不掉' })
    }
    const refused = await kit.scheduler.remove({ id: created.item.id })
    assert.equal(refused.ok, false, '底层卸不掉就报错')
    assert.equal((await kit.scheduler.list({})).items.length, 1, '记录必须还在，不能留下没人管的底层任务')
  })

  test(`契约[${kind}]：到点事件形状固定，消费后推进并去重`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    // 到期事件只给周期例行/自主安排：提醒走 DSH 原生投递（单路径），不发事件。
    const created = await kit.scheduler.upsert(baseInput({ kind: 'routine', rule: { type: 'every', seconds: 3600 } }))
    const first = created.item.nextRunAt
    kit.advance(HOUR + SECOND)

    assert.equal(created.item.adapter.scheduleId, undefined, '单路径：routine 不建 DSH 任务（否则到点会双通知）')
    const events = await kit.scheduler.tick()
    assert.equal(events.length, 1, JSON.stringify(events))
    const [event] = events
    // 单路径之后 routine 没有底层句柄，事件里就不该出现 `scheduleId`（以前有，是 DSH 任务的句柄）。
    assert.deepEqual(Object.keys(event).sort(), ['at', 'id', 'slot', 'version'])
    assert.equal(event.id, created.item.id)
    assert.equal(event.version, 1)
    assert.equal(event.slot, `${created.item.id}@1#${event.at}`)

    const repeated = await kit.scheduler.tick()
    assert.deepEqual(repeated, [], '消费前不重复发同一槽位')

    const consumed = await kit.scheduler.resolveDue(event.slot)
    assert.equal(consumed.ok, true, JSON.stringify(consumed))
    assert.equal(consumed.version, 2)
    assert.deepEqual(consumed.item.consumedSlots, [event.slot])
    assert.equal(consumed.item.lastRun.outcome, 'delivered')
    assert.ok(Date.parse(consumed.item.nextRunAt) > kit.now(), '周期规则推进到未来')

    const replay = await kit.scheduler.resolveDue(event.slot)
    assert.equal(replay.code, 'version_conflict', '同一槽位重放不生效（不是补偿）')

    assert.equal((await kit.scheduler.resolveDue('not-a-slot')).code, 'invalid_input')
    assert.equal((await kit.scheduler.resolveDue(`${created.item.id}@1#2026-11-26T00:00:00.000Z`)).code, 'version_conflict')
    assert.ok(first)
  })

  test(`契约[${kind}]：一次性安排执行完即完成`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const created = await kit.scheduler.upsert(baseInput({ kind: 'routine' }))
    kit.advance(48 * HOUR)
    const events = await kit.scheduler.tick()
    assert.equal(events.length, 1)
    const consumed = await kit.scheduler.resolveDue(events[0].slot)
    assert.equal(consumed.ok, true, JSON.stringify(consumed))
    assert.equal(consumed.item.status, 'completed')
    assert.equal(consumed.item.nextRunAt, undefined)
  })

  test(`契约[${kind}]：错过窗口只标 missed 不发事件，窗口内积压只补最近一个`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const old = await kit.scheduler.upsert(baseInput({ kind: 'routine', title: '睡过头的事', rule: { type: 'every', seconds: 3600 } }))
    kit.advance(30 * HOUR)
    assert.deepEqual(await kit.scheduler.tick(), [], '超窗口不发事件')
    const missed = await kit.scheduler.get(old.item.id)
    assert.equal(missed.item.lastRun.outcome, 'missed')
    assert.equal(missed.item.version, 2, '推进下一次算时间变更')
    assert.ok(Date.parse(missed.item.nextRunAt) > kit.now())
    // 契约 §4：投影必须带 `missedSlot`，页面靠它显示「错过的那一次」；安排态是 `missed`。
    assert.equal(typeof missed.item.missedSlot, 'string', '标错过之后投影要带 missedSlot')
    assert.equal(missed.item.missedSlot, old.item.nextRunAt, '带的是被错过的那个槽位时刻')
    assert.equal(missed.item.state, 'scheduled', '推进到下一次之后又是 scheduled（错过的是一次，不是整条）')
    assert.equal(missed.item.status, 'active')

    // 单次安排错过：停在原地、派生态是 missed——页面就是靠这个显示「那一次没做」。
    const single = await kit.scheduler.upsert(baseInput({ kind: 'routine', title: '一次就错过的', rule: { type: 'at', at: iso(kit.now() + HOUR) } }))
    kit.advance(30 * HOUR)
    await kit.scheduler.tick()
    const missedSingle = await kit.scheduler.get(single.item.id)
    assert.equal(missedSingle.item.state, 'missed', '一次性安排超窗后派生态是 missed')
    assert.equal(missedSingle.item.missedSlot, single.item.nextRunAt)
    assert.equal(missedSingle.item.nextRunAt, single.item.nextRunAt, '原地留着那次时刻，别让人找不到是哪次')
    assert.equal(missedSingle.item.overdue, undefined, 'missed 不再报 overdue（已经不期待它了）')

    // 真的落在 missed 窗口外、尚未推进时，安排态是 missed 且 overdue 不出现。
    const listed = await kit.scheduler.list({})
    for (const item of listed.items) {
      assert.ok(typeof item.state === 'string', `每条投影都要有 state（${item.id}）`)
      assert.equal(item.overdue === undefined || item.overdue === true, true, 'overdue 只能是 true 或缺省')
    }

    const recent = harness({ kind })
    t.after(() => recent.dispose())
    const routine = await recent.scheduler.upsert(baseInput({ kind: 'routine', title: '刚错过的事', rule: { type: 'every', seconds: 600 } }))
    recent.advance(25 * MINUTE)
    const events = await recent.scheduler.tick()
    assert.equal(events.length, 1, '窗口内积压只补一个')
    assert.equal(events[0].at, iso(Date.parse(routine.item.nextRunAt) + 10 * MINUTE), '取最近一次到期，不连发')
  })

  test(`契约[${kind}]：重启后记录与适配器映射都在`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const created = await kit.scheduler.upsert(baseInput())
    kit.scheduler.stop()
    const reopened = new AssistantScheduler({ store: createStore({ dir: kit.dir }), adapter: kit.adapter, now: kit.now })
    const listed = await reopened.list({})
    assert.equal(listed.items.length, 1)
    assert.equal(listed.items[0].id, created.item.id)
    assert.equal(listed.items[0].version, 1)
    assert.equal(listed.items[0].adapter.scheduleId, created.item.adapter.scheduleId)
    assert.deepEqual(listed.items[0].rule, created.item.rule)
    reopened.stop()
  })

  test(`契约[${kind}]：非法输入回 invalid_input，不落盘`, async (t) => {
    const kit = harness({ kind })
    t.after(() => kit.dispose())
    const cases = [
      baseInput({ title: '' }),
      baseInput({ title: 'x'.repeat(121) }),
      baseInput({ kind: 'unknown' }),
      baseInput({ timeZone: 'Mars/Olympus' }),
      baseInput({ rule: { type: 'every', seconds: 59 } }),
      baseInput({ rule: { type: 'daily', time: '25:00' } }),
      baseInput({ rule: { type: 'weekly', weekdays: [] } }),
      baseInput({ rule: { type: 'cron', expression: '派 时 日 月 周' } }),
      baseInput({ rule: { type: 'at', at: '2026-11-26T02:00:00' } }),
      baseInput({ rule: { type: 'at', at: iso(Date.parse('2026-11-20T02:00:00.000Z')) } }),
    ]
    for (const input of cases) {
      const result = await kit.scheduler.upsert(input)
      assert.equal(result.ok, false, `应当被拒：${JSON.stringify(input)}`)
      assert.equal(result.code, 'invalid_input')
    }
    assert.deepEqual((await kit.scheduler.list({})).items, [], '被拒的输入不留记录')
  })
}

test('契约[dsh]：缺 adapter.sessionId 时明确拒绝（DSH 投递要绑会话）', async (t) => {
  const kit = harness({ kind: 'dsh' })
  t.after(() => kit.dispose())
  const result = await kit.scheduler.upsert({ ...baseInput(), adapter: undefined })
  assert.equal(result.code, 'invalid_input')
  assert.match(result.message, /sessionId/)
  assert.equal(kit.fake.tasks.size, 0)
})

test('契约[dsh]：底层服务缺席时回 dependency_missing，不是抛异常', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-assistant-contract-nodsh-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const scheduler = new AssistantScheduler({
    store: createStore({ dir }),
    adapter: createDshAdapter({ getSchedule: () => undefined }),
    now: () => Date.parse('2026-11-25T02:00:00.000Z'),
  })
  const result = await scheduler.upsert(baseInput())
  assert.equal(result.ok, false)
  assert.equal(result.code, 'dependency_missing')
})

test('契约[memory]：适配器拒绝装载时回 adapter_refused 且不落盘', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-assistant-contract-refused-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const scheduler = new AssistantScheduler({
    store: createStore({ dir }),
    adapter: createMemoryAdapter({ failArm: true }),
    now: () => Date.parse('2026-11-25T02:00:00.000Z'),
  })
  const result = await scheduler.upsert(baseInput())
  assert.equal(result.ok, false)
  assert.equal(result.code, 'adapter_refused')
  assert.deepEqual((await scheduler.list({})).items, [])
})

test('契约[dsh]：提醒消费后采用底层调度器给出的下一次时间（routine 不建任务，见单路径）', async (t) => {
  const kit = harness({ kind: 'dsh' })
  t.after(() => kit.dispose())
  const created = await kit.scheduler.upsert(baseInput({ kind: 'reminder', rule: { type: 'every', seconds: 3600 } }))
  assert.ok(created.item.adapter.scheduleId, '提醒要建 DSH 任务：原生投递是它唯一的通知路径')
  kit.advance(HOUR + SECOND)
  // DSH 自己按时投递并推进到下一个锚点（我们的纯函数算不出来这个锚点位移），回执里带着原定时刻。
  kit.fake.fire(created.item.adapter.scheduleId, 2 * HOUR)
  const events = await kit.scheduler.tick()
  assert.deepEqual(events, [], '提醒不发派工事件：它只走原生投递')
  const settled = await kit.scheduler.get(created.item.id)
  assert.equal(settled.item.delivery.path, 'dsh')
  assert.equal(settled.item.delivery.status, 'delivered')
  assert.equal(settled.item.nextRunAt, kit.fake.tasks.get(created.item.adapter.scheduleId).scheduledAt,
    '真实现才是投递的真相：读得到就用它的下一次时间')
})




