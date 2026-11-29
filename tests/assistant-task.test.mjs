/**
 * E3 任务层：提醒单路径、漏投兜底、派工去重、会话归属、自主排期选窗。
 *
 * 这些用例证明的是「一次提醒只通知一次」「重启重放不重复」「无窗有确定结果」这三件事，
 * 不是穷举调度器行为——那在 `assistant-contract.test.mjs`（两个适配器同一组断言）。
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { planWindow, earliestFreeSlot, normalizeBlocks } from '../plugins/dsh-assistant/dispatch/window.js'
import { isMainSession, mainSessionId, resolveSessionId } from '../plugins/dsh-assistant/dispatch/session.js'
import { assistantSourceKind, createDispatcher } from '../plugins/dsh-assistant/dispatch/index.js'
import { createInputsClient, INPUTS_PATH } from '../plugins/dsh-assistant/dispatch/inputs.js'
import { buildAssistantTools } from '../plugins/dsh-assistant/dispatch/tool.js'
import { AssistantScheduler } from '../plugins/dsh-assistant/scheduler/scheduler.js'
import { createStore } from '../plugins/dsh-assistant/scheduler/store.js'
import { createMemoryAdapter } from '../plugins/dsh-assistant/scheduler/adapters/memory.js'
import { apply } from '../plugins/dsh-assistant/index.js'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const T0 = Date.parse('2026-11-25T02:00:00.000Z') // 上海 周三 10:00

const iso = ms => new Date(ms).toISOString()

/** 宿主派生的触发 ID：`key('input','local',dedupeKey)` 的同形状（跨重启稳定）。 */
const inputTriggerId = dedupeKey => `input:local:${dedupeKey}`

/**
 * 假「本机受信输入」客户端：记录提交内容，按 `reply` 回 stored / duplicate / 拒绝。
 *
 * 形状与真客户端一致（`submit` 回 `{ok:true,triggerId,outcome}` 或 `{ok:false,code,reason,message}`），
 * 这样派工器的分支不用为测试开洞。
 */
function fakeInputs(reply = 'stored') {
  const submitted = []
  let mode = reply
  return {
    submitted,
    get mode() { return mode },
    set mode(value) { mode = value },
    available: () => true,
    async submit(input) {
      submitted.push(input)
      const outcome = typeof mode === 'function' ? mode(input) : mode
      if (outcome === 'stored' || outcome === 'duplicate') {
        return { ok: true, triggerId: inputTriggerId(input.dedupeKey), outcome }
      }
      return { ok: false, code: 'dependency_missing', reason: 'orchestrator_unavailable', message: '通道断了', status: 0 }
    },
  }
}

/**
 * 一个装了调度器 + 派工器的最小宿主。
 * @param {{adapter?: object, inputs?: object, now?: () => number, dir?: string}} [options]
 */
function harness(options = {}) {
  const dir = options.dir ?? mkdtempSync(join(tmpdir(), 'dsh-assistant-task-'))
  let now = options.now?.() ?? T0
  const clock = () => (typeof options.now === 'function' ? options.now() : now)
  const adapter = options.adapter ?? createMemoryAdapter({ now: clock })
  const inputs = options.inputs ?? fakeInputs()
  const scheduler = new AssistantScheduler({
    store: createStore({ dir }),
    adapter,
    now: clock,
    graceMs: 5 * MINUTE,
  })
  const dispatcher = createDispatcher({
    scheduler,
    inputs: inputs.disabled === true ? undefined : inputs,
  })
  const off = scheduler.subscribeDue(event => dispatcher.handle(event))
  const kit = {
    dir,
    scheduler,
    adapter,
    inputs,
    dispatcher,
    get now() { return now },
    advance(ms) { now += ms },
    async tick() {
      const events = await scheduler.tick()
      await dispatcher.drain()
      return events
    },
    async upsert(input) {
      return scheduler.upsert({ kind: 'reminder', timeZone: 'Asia/Shanghai', adapter: { sessionId: 'session-main-verify' }, ...input })
    },
    async dispose(remove) {
      off()
      scheduler.stop()
      if (remove !== false) rmSync(dir, { recursive: true, force: true })
    },
  }
  return kit
}

/* ───────────────────────────── 会话归属 ───────────────────────────── */

test('会话：只认主会话，子代理/委派会话不算', () => {
  assert.equal(isMainSession({ id: 'orchestrator-abc', header: {} }), true)
  assert.equal(isMainSession({ id: 'orchestrator-abc', header: { parentSession: 'parent' } }), false, '子代理不算主会话')
  assert.equal(isMainSession({ id: 'session-123', header: {} }), false)
  assert.equal(isMainSession(undefined), false)
  const agents = {
    list: () => [
      { session: { id: 'session-child', header: { parentSession: 'orchestrator-abc' } } },
      { session: { id: 'orchestrator-abc', header: {} } },
    ],
  }
  assert.equal(mainSessionId(agents), 'orchestrator-abc')
  assert.equal(mainSessionId({ list: () => [] }), undefined)
  assert.equal(mainSessionId(undefined), undefined)
})

test('会话：显式 > 调用方 > 主会话；都没有就 adapter_refused，不落悬空 id', () => {
  const agents = { list: () => [{ session: { id: 'orchestrator-abc', header: {} } }] }
  assert.deepEqual(resolveSessionId({ agents, explicit: 'explicit-1', caller: 'caller-1' }), { ok: true, id: 'explicit-1', source: 'explicit' })
  assert.deepEqual(resolveSessionId({ agents, caller: 'caller-1' }), { ok: true, id: 'caller-1', source: 'caller' })
  assert.deepEqual(resolveSessionId({ agents }), { ok: true, id: 'orchestrator-abc', source: 'main' })
  const none = resolveSessionId({ agents: { list: () => [] } })
  assert.equal(none.ok, false)
  assert.equal(none.code, 'adapter_refused')
  assert.match(none.message, /主会话/)
})

/* ───────────────────────────── 自主排期选窗 ───────────────────────────── */

test('选窗：跳过忙碌块，取最早能放下的一段', () => {
  const windows = normalizeBlocks([{ start: iso(T0), end: iso(T0 + 4 * HOUR) }])
  const busy = normalizeBlocks([{ start: iso(T0), end: iso(T0 + HOUR) }, { start: iso(T0 + 2 * HOUR), end: iso(T0 + 90 * MINUTE) }])
  const slot = earliestFreeSlot(windows, busy, 30 * MINUTE)
  assert.equal(slot.start, T0 + HOUR, '第一段空档 1 小时')
  assert.equal(slot.end, T0 + HOUR + 30 * MINUTE)
})

test('选窗：无可行窗口是确定的 adapter_refused，并带回冲突原因', () => {
  const windows = [{ start: iso(T0), end: iso(T0 + HOUR) }]
  const busy = [{ start: iso(T0), end: iso(T0 + HOUR) }]
  const plan = planWindow({ windows, busy, durationMinutes: 30, now: T0 })
  assert.equal(plan.ok, false)
  assert.equal(plan.code, 'adapter_refused')
  assert.match(plan.message, /空档/)
  assert.equal(plan.conflicts.length, 1)
  assert.equal(plan.conflicts[0].busy.length, 1, '说清被哪个忙碌块吃掉')
  assert.match(plan.conflicts[0].reason, /放不下/)
})

test('选窗：已经过去的时段不算，窗口不够长时说清差多少分钟', () => {
  const past = planWindow({ windows: [{ start: iso(T0 - 2 * HOUR), end: iso(T0 - HOUR) }], durationMinutes: 30, now: T0 })
  assert.equal(past.ok, false)
  assert.match(past.conflicts[0].reason, /已经过去/)
  const short = planWindow({ windows: [{ start: iso(T0), end: iso(T0 + 10 * MINUTE) }], durationMinutes: 30, now: T0 })
  assert.equal(short.ok, false)
  assert.match(short.conflicts[0].reason, /不够 30 分钟/)
  assert.equal(planWindow({ windows: [], now: T0 }).code, 'invalid_input')
})

test('自主排期：没有允许时段直接拒绝，有就排进最早可行窗', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const refused = await kit.upsert({
    kind: 'autonomous', title: '写周报', instruction: '整理本周进展', rule: { type: 'at', at: iso(T0 + 8 * HOUR) },
  })
  assert.equal(refused.ok, false)
  assert.equal(refused.code, 'invalid_input')
  assert.match(refused.message, /允许时段/)

  const planned = await kit.upsert({
    kind: 'autonomous',
    title: '写周报',
    instruction: '整理本周进展',
    rule: { type: 'at', at: iso(T0 + 8 * HOUR) },
    windows: [{ start: iso(T0 + 2 * HOUR), end: iso(T0 + 6 * HOUR) }],
    busy: [{ start: iso(T0 + 2 * HOUR), end: iso(T0 + 3 * HOUR) }],
    durationMinutes: 30,
  })
  assert.equal(planned.ok, true, JSON.stringify(planned))
  assert.equal(planned.item.nextRunAt, iso(T0 + 3 * HOUR), '跳过忙碌块，落在最早空档')
  assert.equal(planned.item.rule.type, 'at')

  const blocked = await kit.upsert({
    kind: 'autonomous',
    title: '排不上的事',
    instruction: '写点东西',
    rule: { type: 'at', at: iso(T0 + 8 * HOUR) },
    windows: [{ start: iso(T0 + 2 * HOUR), end: iso(T0 + 3 * HOUR) }],
    busy: [{ start: iso(T0 + 2 * HOUR), end: iso(T0 + 3 * HOUR) }],
  })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.code, 'adapter_refused')
  assert.equal(blocked.details.conflicts[0].window.end, iso(T0 + 3 * HOUR))
})

/* ───────────────────────────── 提醒：单路径 + 漏投兜底 ───────────────────────────── */

test('提醒：到点不发派工事件，只等底层投递回执', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.upsert({ title: '喝水', instruction: '该喝水了', rule: { type: 'at', at: iso(T0 + HOUR) } })
  assert.equal(created.ok, true, JSON.stringify(created))
  kit.advance(HOUR + SECOND)
  const events = await kit.tick()
  assert.deepEqual(events, [], '提醒走 DSH 原生投递：调度层不另发事件，否则用户会收到两遍')
  assert.equal(kit.inputs.submitted.length, 0)
  const listed = await kit.scheduler.list({})
  assert.equal(listed.items[0].state, 'scheduled')
  assert.equal(listed.items[0].overdue, true, '已到期但还在宽限内：可见「已到期，等待投递」')
})

test('提醒：底层回执到了就标记已投递，并把回执写进证据', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.upsert({ title: '喝水', instruction: '该喝水了', rule: { type: 'at', at: iso(T0 + HOUR) } })
  kit.advance(HOUR + SECOND)
  kit.adapter.fire(created.item.adapter.scheduleId, { deliveredAt: iso(T0 + HOUR + SECOND) })
  const events = await kit.tick()
  assert.deepEqual(events, [])
  assert.equal(kit.inputs.submitted.length, 0, '原生投递成功时不兜底')
  const after = await kit.scheduler.get(created.item.id)
  assert.equal(after.item.status, 'completed', '一次性提醒投出去即结束')
  assert.equal(after.item.delivery.path, 'dsh')
  assert.equal(after.item.delivery.status, 'delivered')
  assert.equal(after.item.delivery.messageId !== undefined, true, '带上底层消息 ID 供追溯')
  assert.equal(after.item.delivery.scheduledAt, iso(T0 + HOUR))
})

test('提醒：宽限内没回执就兜底一次，同一槽位绝不通知两遍', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.upsert({ title: '喝水', instruction: '该喝水了', rule: { type: 'every', seconds: 3600 } })
  kit.advance(HOUR + 6 * MINUTE)
  await kit.tick()
  assert.equal(kit.inputs.submitted.length, 1, '超宽限兜底一次')
  const submitted = kit.inputs.submitted[0]
  assert.equal(inputTriggerId(submitted.dedupeKey), `input:local:${submitted.dedupeKey}`, '去重键就是槽位键，触发 ID 由宿主派生')
  assert.equal(submitted.dedupeKey, submitted.externalEventId, 'externalEventId 与 dedupeKey 同源')
  assert.equal(submitted.text, '该喝水了', '派工文本是用户原话，不拿标题顶替')

  await kit.tick()
  assert.equal(kit.inputs.submitted.length, 1, '同一个槽位不重复通知')
  const after = await kit.scheduler.get(created.item.id)
  assert.equal(after.item.version, 2)
  assert.equal(after.item.delivery.path, 'assistant')
  assert.equal(after.item.delivery.status, 'delivered')
  assert.equal(after.item.delivery.triggerId, inputTriggerId(submitted.dedupeKey), '证据里记的是宿主返回的 triggerId')
})

test('提醒：重启后重放旧槽位不再通知（不是只靠进程内集合）', async (t) => {
  const kit = harness()
  const created = await kit.upsert({ title: '喝水', instruction: '该喝水了', rule: { type: 'every', seconds: 3600 } })
  kit.advance(HOUR + 6 * MINUTE)
  await kit.tick()
  assert.equal(kit.inputs.submitted.length, 1)
  const consumed = (await kit.scheduler.get(created.item.id)).item
  const next = consumed.nextRunAt
  kit.scheduler.stop()

  // 新进程：内存里的 emitted 集合全没了，只能靠落盘的版本/槽位/nextRunAt 挡住重复。
  const restarted = new AssistantScheduler({
    store: createStore({ dir: kit.dir }), adapter: kit.adapter, now: () => kit.now, graceMs: 5 * MINUTE,
  })
  const inputs2 = fakeInputs()
  const dispatcher2 = createDispatcher({ scheduler: restarted, inputs: inputs2 })
  const off = restarted.subscribeDue(event => dispatcher2.handle(event))
  t.after(() => { off(); restarted.stop(); kit.dispose(false) })

  const events = await restarted.tick()
  await dispatcher2.drain()
  assert.deepEqual(events, [], '重启后不重放已消费的槽位')
  assert.equal(inputs2.submitted.length, 0, '重启后不再通知一遍')
  const again = await restarted.get(created.item.id)
  assert.equal(again.item.nextRunAt, next, '下一次时间没被重放打乱')
  assert.equal(again.item.version, consumed.version, '版本没被重放推进')

  const replay = await restarted.resolveDue(`${created.item.id}@1#${iso(T0 + HOUR)}`)
  assert.equal(replay.code, 'version_conflict', '旧槽位即使被重放也不生效')
})

test('提醒：没订阅者时兜底不假装成功，明确记为 blocked', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-assistant-task-nosub-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  let now = T0
  const scheduler = new AssistantScheduler({
    store: createStore({ dir }), adapter: createMemoryAdapter({ now: () => now }), now: () => now, graceMs: 5 * MINUTE,
  })
  const created = await scheduler.upsert({
    kind: 'reminder', timeZone: 'Asia/Shanghai', adapter: { sessionId: 's-1' },
    title: '喝水', instruction: '该喝水了', rule: { type: 'every', seconds: 3600 },
  })
  now += HOUR + 6 * MINUTE
  await scheduler.tick()
  const after = await scheduler.get(created.item.id)
  assert.equal(after.item.delivery.status, 'blocked')
  assert.equal(after.item.delivery.reason, 'no_dispatch_subscriber')
  scheduler.stop()
})

/* ───────────────────────────── 派工：周期例行与去重 ───────────────────────────── */

test('派工：周期例行到点派给源入站，触发形状与去重键固定', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.upsert({ kind: 'routine', title: '看邮件', instruction: '看一遍新邮件', rule: { type: 'every', seconds: 3600 } })
  kit.advance(HOUR + SECOND)
  const events = await kit.tick()
  assert.equal(events.length, 1)
  assert.equal(kit.inputs.submitted.length, 1)
  const submitted = kit.inputs.submitted[0]
  assert.equal(submitted.dedupeKey, events[0].slot, '去重键是槽位键（id@version#slotISO）')
  assert.equal(submitted.text, '看一遍新邮件')
  assert.equal(submitted.actor, 'assistant', '来路写清楚：助手发起')
  assert.equal(submitted.note, 'personal-assistant')
  const after = await kit.scheduler.get(created.item.id)
  assert.equal(after.item.delivery.path, 'assistant')
  assert.equal(after.item.delivery.status, 'delivered')
  assert.equal(after.item.delivery.triggerId, inputTriggerId(events[0].slot), '用宿主返回的 triggerId，不自造 assistant:<slot>')
  assert.equal(after.item.lastRun.outcome, 'dispatched')
  assert.equal(after.item.version, 2)
})

test('派工：宿主回 duplicate 时照实记 duplicate，不假装又送了一次', async (t) => {
  const kit = harness({ inputs: fakeInputs('duplicate') })
  t.after(() => kit.dispose())
  const created = await kit.upsert({ kind: 'routine', title: '看邮件', instruction: '看邮件', rule: { type: 'every', seconds: 3600 } })
  kit.advance(HOUR + SECOND)
  await kit.tick()
  const after = await kit.scheduler.get(created.item.id)
  assert.equal(after.item.delivery.status, 'duplicate')
  assert.equal(after.item.lastRun.outcome, 'duplicate', '重复由宿主判，不记成又派了一次')
  assert.equal(after.item.version, 2, '槽位仍然只消费一次')
})

test('派工：本机受信输入通道缺席时记 fallback/blocked，槽位仍只消费一次', async (t) => {
  const inputs = fakeInputs()
  inputs.disabled = true
  const kit = harness({ inputs })
  t.after(() => kit.dispose())
  const created = await kit.upsert({ kind: 'routine', title: '看邮件', instruction: '看邮件', rule: { type: 'every', seconds: 3600 } })
  kit.advance(HOUR + SECOND)
  await kit.tick()
  const after = await kit.scheduler.get(created.item.id)
  assert.equal(after.item.delivery.path, 'fallback', '走不通就是兜底路径，不冒充 assistant 送达')
  assert.equal(after.item.delivery.status, 'blocked')
  assert.equal(after.item.delivery.reason, 'orchestrator_unavailable')
  assert.equal(after.item.version, 2)
  await kit.tick()
  assert.equal((await kit.scheduler.get(created.item.id)).item.version, 2, '不因为缺编排服务反复消费')
})

test('改期：旧版本的唤醒到达不生效，也不派工', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.upsert({ kind: 'routine', title: '看邮件', instruction: '看邮件', rule: { type: 'every', seconds: 3600 } })
  kit.advance(HOUR + SECOND)
  const events = await kit.tick()
  const oldSlot = events[0].slot
  kit.advance(MINUTE)
  const rescheduled = await kit.scheduler.upsert({
    id: created.item.id, expectedVersion: 2, kind: 'routine', title: '看邮件', instruction: '看邮件',
    timeZone: 'Asia/Shanghai', adapter: { sessionId: 'session-main-verify' },
    rule: { type: 'every', seconds: 7200 },
  })
  assert.equal(rescheduled.ok, true, JSON.stringify(rescheduled))
  assert.equal(rescheduled.item.version, 3)

  const stale = await kit.scheduler.resolveDue(oldSlot)
  assert.equal(stale.code, 'version_conflict', '旧唤醒不补偿、不派工')
  assert.equal(kit.inputs.submitted.length, 1, '只有改期前那一次派工')
})

/* ───────────────────────────── 工具与源 ───────────────────────────── */

test('工具：create 把调用方会话写进 adapter.sessionId，list 读同一份权威状态', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const [tool] = buildAssistantTools(kit.scheduler, 'orchestrator-abc')
  assert.equal(tool.name, 'assistant_schedule')
  const created = await tool.execute({
    action: 'create', title: '交周报', instruction: '周五交周报', timeZone: 'Asia/Shanghai',
    rule: { type: 'weekly', weekdays: [5], time: '17:00' },
  })
  assert.equal(created.ok, true, JSON.stringify(created))
  assert.equal(created.item.adapter.sessionId, 'orchestrator-abc', '工具调用用调用方会话')
  const listed = await tool.execute({ action: 'list' })
  assert.equal(listed.items.length, 1)
  assert.equal(listed.items[0].id, created.item.id)
  assert.equal(listed.items[0].state, 'scheduled')

  const paused = await tool.execute({ action: 'pause', id: created.item.id, expectedVersion: 1 })
  assert.equal(paused.item.state, 'paused')
  await assert.rejects(() => tool.execute({ action: 'pause', id: created.item.id, expectedVersion: 1 }), /version_conflict/)
})

test('源：健康上报随本机受信输入通道有无切换', () => {
  assert.equal(assistantSourceKind.kind, 'assistant')
  assert.deepEqual(assistantSourceKind.fields, [], '调度器不在源设置里暴露开关')
  assert.equal(assistantSourceKind.schema.parse(undefined) instanceof Object, true)

  const reports = []
  const ready = createDispatcher({ scheduler: {}, inputs: fakeInputs() })
  ready.report({ report: (entry, health) => reports.push({ entry, health }) })
  const paused = createDispatcher({ scheduler: {}, inputs: undefined })
  paused.report({ report: (entry, health) => reports.push({ entry, health }) })
  assert.equal(reports[0].entry, 'assistant')
  assert.equal(reports[0].health.state, 'ready')
  assert.equal(reports[1].health.state, 'paused')
})

/* ───────────────────────────── 本机受信输入客户端 ───────────────────────────── */

/** 起一个假宿主：记下请求，按 handler 回话。 */
async function inputsHost(handler) {
  const calls = []
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => {
      const body = chunks.length === 0 ? '' : Buffer.concat(chunks).toString('utf8')
      calls.push({ method: req.method, url: req.url, headers: req.headers, body: body === '' ? null : JSON.parse(body) })
      const reply = handler(calls[calls.length - 1])
      res.writeHead(reply.status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(reply.body))
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  return { base, calls, close: () => new Promise(resolve => server.close(resolve)) }
}

test('本机受信输入：请求体按契约 §1 拼，triggerId 用宿主返回的', async (t) => {
  const host = await inputsHost(() => ({ status: 200, body: { triggerId: 'input:local:sch_1@3#2026-11-25T03:00:00.000Z', outcome: 'stored' } }))
  t.after(() => host.close())
  const client = createInputsClient({ getBase: () => host.base, getSubjectId: async () => 'subject_abc' })
  const result = await client.submit({ dedupeKey: 'sch_1@3#2026-11-25T03:00:00.000Z', text: '看一遍新邮件' })
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(result.triggerId, 'input:local:sch_1@3#2026-11-25T03:00:00.000Z')
  assert.equal(result.outcome, 'stored')

  const call = host.calls[0]
  assert.equal(call.method, 'POST')
  assert.equal(call.url, INPUTS_PATH)
  assert.equal(call.headers['x-orchestrator-request'], '1', '同源头')
  assert.equal(call.headers['content-type'], 'application/json')
  assert.equal(call.body.subjectId, 'subject_abc', 'subjectId 必填且等于本机 subject')
  assert.equal(call.body.sourceId, 'local', '本机受信来源')
  assert.equal(call.body.layer, 'person')
  assert.equal(call.body.human, true, '本机受信输入表示「用户授权助手发起」，不改语义')
  assert.equal(call.body.dedupeKey, 'sch_1@3#2026-11-25T03:00:00.000Z')
  assert.equal(call.body.externalEventId, call.body.dedupeKey)
  assert.deepEqual(call.body.payload, { text: '看一遍新邮件' })
  assert.equal(call.body.provenance.actor, 'assistant')
  assert.equal(call.body.provenance.note, 'personal-assistant')

  // 宿主判 duplicate：不再重派，也不当成失败。
  host.calls.length = 0
  const second = await createInputsClient({
    getBase: () => host.base,
    getSubjectId: async () => 'subject_abc',
  }).submit({ dedupeKey: 'sch_1@3#2026-11-25T03:00:00.000Z', text: '看一遍新邮件' })
  assert.equal(second.ok, true)
})

test('本机受信输入：宿主 400 的三个码映射成 adapter_refused，原文不吞', async (t) => {
  for (const code of ['source_not_trusted', 'subject_mismatch', 'invalid']) {
    const host = await inputsHost(() => ({ status: 400, body: { code, message: `${code} because reasons` } }))
    const client = createInputsClient({ getBase: () => host.base, getSubjectId: async () => 'subject_abc' })
    const result = await client.submit({ dedupeKey: 'k1', text: '看邮件' })
    await host.close()
    assert.equal(result.ok, false)
    assert.equal(result.code, 'adapter_refused', code)
    assert.equal(result.reason, `adapter_refused:${code}`)
    assert.match(result.message, new RegExp(code))
    assert.equal(result.status, 400)
  }
})

test('本机受信输入：没端口 / 没 subject / 网络失败都是 dependency_missing(orchestrator_unavailable)', async () => {
  const noPort = createInputsClient({ getBase: () => undefined, getSubjectId: async () => 'subject_abc' })
  const a = await noPort.submit({ dedupeKey: 'k1', text: '看邮件' })
  assert.equal(a.ok, false)
  assert.equal(a.code, 'dependency_missing')
  assert.equal(a.reason, 'orchestrator_unavailable')

  const noSubject = createInputsClient({ getBase: () => 'http://127.0.0.1:9', getSubjectId: async () => undefined })
  const b = await noSubject.submit({ dedupeKey: 'k1', text: '看邮件' })
  assert.equal(b.reason, 'orchestrator_unavailable', '不知道 subject 就不发，免得被宿主判 subject_mismatch')

  const dead = createInputsClient({ getBase: () => 'http://127.0.0.1:9', getSubjectId: async () => 'subject_abc' })
  const c = await dead.submit({ dedupeKey: 'k1', text: '看邮件' })
  assert.equal(c.ok, false)
  assert.equal(c.code, 'dependency_missing')
  assert.equal(c.reason, 'orchestrator_unavailable')
})



/* ───────────────────────────── 路由：页面 POST 的会话归属 ───────────────────────────── */

/** 假 DSH schedule 服务：够路由层用（create/list/catalog/delete）。 */
function fakeSchedule() {
  const tasks = new Map()
  let sequence = 0
  return {
    tasks,
    async create(sessionId, request) {
      sequence += 1
      const id = `schedule-${sequence}`
      const scheduledAt = request.at ?? new Date(Date.now() + 3_600_000).toISOString()
      tasks.set(id, { id, sessionId, title: request.title, prompt: request.prompt, scheduledAt, status: 'active' })
      return { id, scheduledAt }
    },
    async delete({ id }) { return { deleted: tasks.delete(id) } },
    async list({ sessionId }) { return [...tasks.values()].filter(task => task.sessionId === sessionId) },
    async catalog() { return [...tasks.values()] },
  }
}

/** 装一个只够 `/dsh-assistant/api` 用的宿主。 */
async function mountRoutes(t, { agents } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'dsh-assistant-task-route-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  const routes = []
  const effects = []
  const schedule = fakeSchedule()
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    get(name) {
      if (name === 'webServer') return ctx.webServer
      if (name === 'connection') return { requestRejection: () => false }
      if (name === 'schedule') return schedule
      if (name === 'agents') return agents
      return undefined
    },
    provide() {},
    effect(callback) { effects.push(callback); return () => {} },
    // 真 Cordis 的 scope 有 effect/get，假 scope 也要给，否则插件里 scope.effect 会抛。
    inject(_names, callback) {
      const scope = { get: name => ctx.get(name), effect: (cb) => ctx.effect(cb) }
      return callback(scope)
    },
  }
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    const route = routes.find(item => url.pathname === item.path || url.pathname.startsWith(`${item.path}/`))
    if (route === undefined) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"ok":false}'); return }
    return route.handler(req, res)
  })
  ctx.webServer = {
    port: 0,
    register(route) { routes.push(route); return () => {} },
  }
  apply(ctx)
  for (const effect of effects) { const dispose = effect(); t.after?.(() => dispose?.()) }
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    server.close()
    process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  })
  const origin = `http://127.0.0.1:${server.address().port}`
  return {
    schedule,
    async post(body) {
      const reply = await fetch(`${origin}/dsh-assistant/api/schedules`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      })
      return { status: reply.status, body: await reply.json() }
    },
    async state() {
      const reply = await fetch(`${origin}/dsh-assistant/api/state`)
      return { status: reply.status, body: await reply.json() }
    },
  }
}

// 真 agent 一定带 ctx.tools：给假件补上，别让别的模块的无保护访问在测试里变成假缺陷。
const fakeAgent = (session) => ({ session, ctx: { tools: { register: () => () => {} } } })
const mainAgent = fakeAgent({ id: 'orchestrator-main', header: {} })
const childAgent = fakeAgent({ id: 'session-child', header: { parentSession: 'orchestrator-main' } })

test('路由：页面 POST 不带会话时落到用户可见主会话，找不到就明确拒绝', async (t) => {
  const route = await mountRoutes(t, { agents: { list: () => [childAgent, mainAgent] } })
  const created = await route.post({
    action: 'upsert',
    input: {
      kind: 'reminder', title: '交周报', instruction: '周五前交周报', timeZone: 'Asia/Shanghai',
      rule: { type: 'at', at: new Date(Date.now() + 3_600_000).toISOString() },
    },
  })
  assert.equal(created.status, 200, JSON.stringify(created.body))
  assert.equal(created.body.item.adapter.sessionId, 'orchestrator-main', '页面不能凭空造会话：落到主会话')
  assert.equal([...route.schedule.tasks.values()][0].sessionId, 'orchestrator-main', '底层任务也绑同一个会话')

  const state = await route.state()
  assert.equal(state.body.schedules.length, 1)
  assert.equal(state.body.schedules[0].state, 'scheduled')
  assert.equal(state.body.schedules[0].adapter.sessionId, 'orchestrator-main', '页面读到的就是工具写的那一条')

  const empty = await mountRoutes(t, { agents: { list: () => [childAgent] } })
  const refused = await empty.post({
    action: 'upsert',
    input: { kind: 'reminder', title: '交周报', instruction: '周五前交周报', rule: { type: 'at', at: new Date(Date.now() + 3_600_000).toISOString() } },
  })
  assert.equal(refused.status, 502)
  assert.equal(refused.body.code, 'adapter_refused')
  assert.match(refused.body.message, /主会话/)
  assert.equal(empty.schedule.tasks.size, 0, '找不到会话就不建底层任务，不留悬空 id')
})


