/**
 * E6 追溯：来源 → 决定 → 工单 → 重试 → 回执 → 成果，缺引用降级不报错，查询只读。
 *
 * 用假面板（`fetchImpl`）+ 真调度存储：断言的是「链拼得对」「缺段说清楚」「一个字都没写」。
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import {
  artifactsOf, createTrace, receiptsOf, retriesOf, sourceSegment, ticketSegment, unavailableTrace,
} from '../plugins/dsh-assistant/trace/index.js'
import { createUpstream, PANEL_UNAVAILABLE } from '../plugins/dsh-assistant/trace/upstream.js'
import { AssistantScheduler } from '../plugins/dsh-assistant/scheduler/scheduler.js'
import { createStore } from '../plugins/dsh-assistant/scheduler/store.js'
import { createMemoryAdapter } from '../plugins/dsh-assistant/scheduler/adapters/memory.js'
import { apply } from '../plugins/dsh-assistant/index.js'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const T0 = Date.parse('2026-11-25T02:00:00.000Z')
const iso = ms => new Date(ms).toISOString()

/** 一份够真的面板工单详情（字段照 `views/tickets.ts` 的 ticketDetail）。 */
function ticketDetail(overrides = {}) {
  return {
    id: 'tkt_1',
    title: '准备周五评审材料',
    stage: 'person',
    label: '待处理',
    tone: 'info',
    decision: { id: 'dec_1', accepted: true, triggerIds: ['assistant:sch_1@2#2026-11-25T03:00:00.000Z'] },
    mandate: { actor: { source: 'assistant', id: '' }, basis: { via: 'admission' } },
    channels: [],
    assignments: [
      {
        id: 'asg_1', state: 'failed', createdAt: iso(T0 + 600_000), startedAt: iso(T0 + 660_000), endedAt: iso(T0 + 900_000),
        endedReason: 'worker exited', deliveredAt: iso(T0 + 700_000), report: { state: 'failed', summary: '工具报错', at: iso(T0 + 890_000) },
      },
      {
        id: 'asg_2', state: 'running', createdAt: iso(T0 + 1_000_000), startedAt: iso(T0 + 1_060_000),
        ref: 'dsh-worker:tkt_1', report: { state: 'progress', summary: '在写大纲', at: iso(T0 + 1_500_000) },
      },
    ],
    inputs: [
      {
        id: 'in_1', kind: 'trigger', triggerId: 'assistant:sch_1@2#2026-11-25T03:00:00.000Z', at: iso(T0 + 3600_000),
        delivered: true, readAt: iso(T0 + 3700_000), deliveredTo: 'dsh-worker:tkt_1', human: false,
        trigger: { id: 'assistant:sch_1@2#2026-11-25T03:00:00.000Z', actor: { source: 'assistant', id: '' }, human: false, preview: '看一遍新邮件', thread: 'assistant:sch_1' },
      },
      { id: 'in_2', kind: 'text', at: iso(T0 + 4_000_000), delivered: true, readAt: iso(T0 + 4_100_000), text: '顺便查一下周报模板' },
    ],
    ...overrides,
  }
}

/** 假面板：只认 GET，按路径回预置数据，并记下所有请求。 */
function fakePanel({ decisions = [], ticket = ticketDetail() } = {}) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', headers: init.headers })
    const path = new URL(url).pathname
    if (path.endsWith('/decisions')) return { ok: true, status: 200, json: async () => ({ items: decisions }) }
    if (path.includes('/tickets/')) {
      if (ticket === null) return { ok: false, status: 404, json: async () => ({ error: 'Ticket not found' }) }
      return { ok: true, status: 200, json: async () => ticket }
    }
    return { ok: false, status: 404, json: async () => ({}) }
  }
  return { calls, fetchImpl, upstream: base => createUpstream({ getBase: () => base, fetchImpl }) }
}

/** 真调度器 + 一条已派工的安排。 */
function harness({ triggerId } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-assistant-trace-'))
  let now = T0
  const adapter = createMemoryAdapter({ now: () => now })
  const scheduler = new AssistantScheduler({
    store: createStore({ dir }), adapter, now: () => now, graceMs: 5 * MINUTE,
  })
  return {
    dir,
    scheduler,
    adapter,
    get now() { return now },
    advance(ms) { now += ms },
    async setUpRoutine(dispatchTo) {
      const created = await scheduler.upsert({
        kind: 'routine', title: '看邮件', instruction: '看一遍新邮件', timeZone: 'Asia/Shanghai',
        adapter: { sessionId: 'orchestrator-main' }, rule: { type: 'every', seconds: 3600 },
      })
      if (dispatchTo === false) return created
      now += HOUR + SECOND
      const events = await scheduler.tick()
      const slot = events[0].slot
      await scheduler.resolveDue(slot, {
        outcome: 'dispatched',
        delivery: { path: 'assistant', status: 'delivered', triggerId: `assistant:${slot}` },
      })
      return { ...created, slot, triggerId: `assistant:${slot}` }
    },
    dispose() {
      scheduler.stop()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

/* ───────────────────────────── 段组装（纯函数） ───────────────────────────── */

test('追溯段：来源/工单/重试/回执/成果都从面板详情里取，不编字段', () => {
  const detail = ticketDetail()
  const source = sourceSegment(detail)
  assert.equal(source.triggerId, 'assistant:sch_1@2#2026-11-25T03:00:00.000Z')
  assert.equal(source.source, 'assistant', '来源段说清是谁交的')
  assert.equal(source.preview, '看一遍新邮件')
  assert.equal(sourceSegment({ inputs: [] }), undefined, '没有触发就没有来源段')

  const ticket = ticketSegment(detail)
  assert.equal(ticket.id, 'tkt_1')
  assert.equal(ticket.stage, 'person')

  const retries = retriesOf(detail)
  assert.equal(retries.length, 2)
  assert.equal(retries[0].attempt, 1)
  assert.equal(retries[0].report.state, 'failed', '失败重试看得见')
  assert.equal(retries[1].ref, 'dsh-worker:tkt_1')

  const receipts = receiptsOf(detail)
  assert.equal(receipts[0].delivered, true)
  assert.equal(receipts[0].readAt, iso(T0 + 3700_000), '回执：谁什么时候读了')

  const artifacts = artifactsOf(detail)
  assert.equal(artifacts.summary, '在写大纲')
  assert.equal(artifacts.refs[0].ref, 'dsh-worker:tkt_1')
})

/* ───────────────────────────── 安排 → 工单 全链 ───────────────────────────── */

test('追溯：安排 → 触发 → 决定 → 工单 → 重试 → 回执 → 成果，缺的只有 effect/outbox', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.setUpRoutine()
  const panel = fakePanel({
    decisions: [{ id: 'dec_1', triggerIds: [created.triggerId], ticketId: 'tkt_1' }],
  })
  const trace = createTrace({ scheduler: kit.scheduler, upstream: panel.upstream('http://127.0.0.1:9') })

  const result = await trace.query({ type: 'schedule', id: created.item.id })
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(result.degraded, false)
  assert.deepEqual(result.missingSegments, ['effect', 'outbox'], '面板没有 effect/outbox 读接口：如实列为缺引用')
  assert.deepEqual(result.missing.map(item => item.type), ['effect', 'outbox'], 'missing 也是 Ref[]，页面按引用渲染')
  assert.equal(result.subject.id, created.item.id)
  assert.equal(result.delivery.path, 'assistant', 'E7 要的投递证据在 trace 里读得到')
  assert.equal(result.chain.source.triggerId, ticketDetail().inputs[0].triggerId, '来源段取工单自己记录的第一条触发')
  assert.equal(result.chain.decision.id, 'dec_1')
  assert.equal(result.chain.ticket.id, 'tkt_1')
  assert.equal(result.chain.retries.length, 2)
  assert.equal(result.chain.receipts[0].readAt, iso(T0 + 3700_000))
  assert.equal(result.chain.artifacts.summary, '在写大纲')
  assert.deepEqual(result.recover.map(item => item.label), ['retry', 'stop'], '复用既有恢复操作，不新造')
  assert.equal(panel.calls.every(call => call.method === 'GET'), true, '追溯只发 GET')
  assert.equal(panel.calls.every(call => call.headers['x-orchestrator-request'] === '1'), true)
})

test('追溯只读：查一遍存储文件一个字节都没变', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.setUpRoutine()
  const panel = fakePanel({ decisions: [{ id: 'dec_1', triggerIds: [created.triggerId], ticketId: 'tkt_1' }] })
  const trace = createTrace({ scheduler: kit.scheduler, upstream: panel.upstream('http://127.0.0.1:9') })
  const file = join(kit.dir, 'schedules.json')
  const before = readFileSync(file)
  const mtimeBefore = statSync(file).mtimeMs
  await trace.query({ type: 'schedule', id: created.item.id })
  await trace.query({ type: 'ticket', id: 'tkt_1' })
  assert.deepEqual(readFileSync(file), before, '追溯不写自己的存储')
  assert.equal(statSync(file).mtimeMs, mtimeBefore, '连 mtime 都不该动')
})

/* ───────────────────────────── 缺引用降级 ───────────────────────────── */

test('追溯：提醒（DSH 原生投递）不是「缺引用」，有自己的解释', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.scheduler.upsert({
    kind: 'reminder', title: '喝水', instruction: '该喝水了', timeZone: 'Asia/Shanghai',
    adapter: { sessionId: 'orchestrator-main' }, rule: { type: 'every', seconds: 3600 },
  })
  const trace = createTrace({ scheduler: kit.scheduler, upstream: fakePanel().upstream(undefined) })
  const result = await trace.query({ type: 'schedule', id: created.item.id })
  assert.equal(result.ok, true)
  assert.equal(result.degraded, true)
  assert.equal(result.missingSegments.includes('trigger'), false, '提醒没有派工工单是设计，不算缺引用')
  assert.match(result.reason, /DSH 原生投递/)
  assert.equal(result.subject.kind, 'reminder', '投影照样给，页面不空白')
})

test('追溯：还没派工的安排、没有触发记录的旧安排都能打开', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.setUpRoutine(false)
  const trace = createTrace({ scheduler: kit.scheduler, upstream: fakePanel().upstream(undefined) })
  const result = await trace.query({ type: 'schedule', id: created.item.id })
  assert.equal(result.ok, true)
  assert.equal(result.degraded, true)
  assert.deepEqual(result.missingSegments, ['dispatch'], '缺的是派工这一段，不是整条链')
  assert.equal(result.delivery, null)

  const missing = await trace.query({ type: 'schedule', id: 'sch_nope' })
  assert.equal(missing.code, 'not_found')
})

test('追溯：面板读不到时降级，但已有字段照样给', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.setUpRoutine()
  const upstream = {
    available: false,
    ticket: async () => ({ ok: false, reason: PANEL_UNAVAILABLE, message: '面板没起来' }),
    ticketByTrigger: async () => ({ ok: false, reason: PANEL_UNAVAILABLE, message: '面板没起来' }),
  }
  const trace = createTrace({ scheduler: kit.scheduler, upstream })
  const result = await trace.query({ type: 'schedule', id: created.item.id })
  assert.equal(result.ok, true, '面板挂了也不能报错')
  assert.equal(result.degraded, true)
  assert.ok(result.missingSegments.includes(PANEL_UNAVAILABLE))
  assert.equal(result.subject.id, created.item.id)
  assert.equal(result.delivery.status, 'delivered', '投递证据是本插件自己的，不依赖面板')

  const detail = await trace.query({ type: 'ticket', id: 'tkt_1' })
  assert.equal(detail.degraded, true)
  assert.ok(detail.missingSegments.includes('ticket'))
})

test('追溯：工单详情 404 / 决策没对上工单，都按缺引用说清楚', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.setUpRoutine()

  const noTicket = fakePanel({ decisions: [{ id: 'dec_1', triggerIds: [created.triggerId] }] })
  const traceA = createTrace({ scheduler: kit.scheduler, upstream: noTicket.upstream('http://127.0.0.1:9') })
  const resultA = await traceA.query({ type: 'schedule', id: created.item.id })
  assert.equal(resultA.degraded, true)
  assert.ok(resultA.missingSegments.includes('ticket'))
  assert.equal(resultA.downstream.find(ref => ref.type === 'decision')?.id, 'dec_1', '决定找得到就先给决定')
  assert.match(resultA.reason, /还没被接收成工单/)

  const gone = fakePanel({ decisions: [{ id: 'dec_1', triggerIds: [created.triggerId], ticketId: 'tkt_1' }], ticket: null })
  const traceB = createTrace({ scheduler: kit.scheduler, upstream: gone.upstream('http://127.0.0.1:9') })
  const resultB = await traceB.query({ type: 'schedule', id: created.item.id })
  assert.equal(resultB.degraded, true)
  assert.ok(resultB.missingSegments.includes('ticket'))
  assert.equal(resultB.recover.length, 2, '工单没了也要给恢复入口')
})

test('追溯：目标 → 它名下的安排 → 触发 → 工单，全链读得回', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  // 真调度器里建一条带 goalId 的 routine，并把它「派工」一次，拿到 delivery.triggerId。
  await kit.scheduler.upsert({
    kind: 'routine', title: '检查评审材料', instruction: '看一遍材料齐不齐', goalId: 'goal_1',
    timeZone: 'Asia/Shanghai', adapter: { sessionId: 'orchestrator-main' }, rule: { type: 'every', seconds: 3600 },
  })
  kit.advance(HOUR + SECOND)
  const events = await kit.scheduler.tick()
  const slot = events[0].slot
  const triggerId = `assistant:${slot}`
  await kit.scheduler.resolveDue(slot, { outcome: 'dispatched', delivery: { path: 'assistant', status: 'delivered', triggerId } })

  const work = {
    get: async id => ({ ok: true, item: { id, statement: '周五前准备评审材料', successCriteria: ['材料齐'], scheduleIds: ['sch_x'] } }),
  }
  const panel = fakePanel({ decisions: [{ id: 'dec_1', triggerIds: [triggerId], ticketId: 'tkt_1' }] })
  const trace = createTrace({ scheduler: kit.scheduler, upstream: panel.upstream('http://127.0.0.1:9'), work: () => work })

  const result = await trace.query({ type: 'goal', id: 'goal_1' })
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(result.degraded, false)
  assert.equal(result.subject.goal.statement, '周五前准备评审材料', '目标原话原样带回')
  assert.equal(result.subject.schedule.goalId, 'goal_1')
  assert.equal(result.chain.ticket.id, 'tkt_1')
  assert.equal(result.chain.source.triggerId, ticketDetail().inputs[0].triggerId)
  assert.equal(result.delivery.path, 'assistant')

  // 目标存在但还没派过工单：缺 dispatch 这一段，不报错。
  const orphan = {
    get: async id => ({ ok: true, item: { id, statement: '还没排上', successCriteria: ['x'], scheduleIds: [] } }),
  }
  const noDispatch = createTrace({ scheduler: kit.scheduler, upstream: panel.upstream('http://127.0.0.1:9'), work: () => orphan })
  const pending = await noDispatch.query({ type: 'goal', id: 'goal_2' })
  assert.equal(pending.ok, true)
  assert.equal(pending.degraded, true)
  assert.deepEqual(pending.missingSegments, ['dispatch'])

  // 目标 lastRun 直接带 ticketId：不用再找安排。
  const byRun = {
    get: async id => ({ ok: true, item: { id, statement: '已派过', successCriteria: ['x'], lastRun: { ticketId: 'tkt_1' } } }),
  }
  const direct = createTrace({ scheduler: kit.scheduler, upstream: panel.upstream('http://127.0.0.1:9'), work: () => byRun })
  const directResult = await direct.query({ type: 'goal', id: 'goal_3' })
  assert.equal(directResult.chain.ticket.id, 'tkt_1')
})

test('追溯：目标/悄悄话还没落地时降级返回，不报错', async () => {
  // 没有 assistantWork 服务：目标入口降级，但明确说缺的是哪一段。
  const trace = createTrace({ scheduler: { get: async () => ({ ok: false, code: 'not_found' }) }, upstream: fakePanel().upstream('http://127.0.0.1:9') })
  const goal = await trace.query({ type: 'goal', id: 'goal_1' })
  assert.equal(goal.ok, true)
  assert.equal(goal.degraded, true)
  assert.deepEqual(goal.missingSegments, ['work'])
  const whisper = await trace.query({ type: 'whisper', id: 'whs_1' })
  assert.deepEqual(whisper.missingSegments, ['whisper'])
})

test('追溯：五键在任何成功响应里都在（node/upstream/downstream/missing/degraded）', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  const created = await kit.setUpRoutine()
  const panel = fakePanel({ decisions: [{ id: 'dec_1', triggerIds: [created.triggerId], ticketId: 'tkt_1' }] })
  const trace = createTrace({ scheduler: kit.scheduler, upstream: panel.upstream('http://127.0.0.1:9') })

  const okChain = await trace.query({ type: 'schedule', id: created.item.id })
  const unDispatched = await kit.scheduler.upsert({
    kind: 'routine', title: '还没派工', instruction: '等等', timeZone: 'Asia/Shanghai',
    adapter: { sessionId: 'orchestrator-main' }, rule: { type: 'every', seconds: 3600 },
  })
  const okDegraded = await trace.query({ type: 'schedule', id: unDispatched.item.id })
  const byTicket = await trace.query({ type: 'ticket', id: 'tkt_1' })
  const whispers = { get: async id => ({ ok: true, item: { id, kind: 'inbox', title: '标题', body: '正文', evidence: [{ sourceType: 'gmail', ref: 't:1', quote: '原话', at: iso(T0) }], dedupeKey: 'decision:dec_1', status: 'new', history: [] } }) }
  const byWhisper = await createTrace({ scheduler: kit.scheduler, upstream: panel.upstream('http://127.0.0.1:9'), whisper: () => whispers }).query({ type: 'whisper', id: 'wsp_board_blocked1' })
  const noWhisper = await createTrace({ scheduler: kit.scheduler, upstream: panel.upstream('http://127.0.0.1:9') }).query({ type: 'whisper', id: 'whisper_1' })

  for (const [label, result] of [['schedule', okChain], ['schedule 降级', okDegraded], ['ticket', byTicket], ['whisper', byWhisper], ['whisper 无服务', noWhisper]]) {
    assert.equal(result.ok, true, label)
    // 契约 §7：五个键一个都不能少；页面缺一个就按 bad_response 判失败。
    for (const key of ['node', 'upstream', 'downstream', 'missing', 'degraded']) {
      assert.ok(Object.hasOwn(result, key), `${label} 缺 ${key}`)
    }
    assert.equal(typeof result.degraded, 'boolean', label)
    assert.ok(Array.isArray(result.upstream), `${label} upstream 是数组`)
    assert.ok(Array.isArray(result.downstream), `${label} downstream 是数组`)
    assert.ok(Array.isArray(result.missing), `${label} missing 是数组`)
    // node 必须是页面认的 Ref：`type` 与 `id` 都非空。
    assert.equal(typeof result.node.type, 'string', label)
    assert.equal(typeof result.node.id, 'string', label)
    assert.ok(result.node.type !== '' && result.node.id !== '', `${label} node 是完整引用`)
    // missing 的每一项也是 Ref（页面按引用画「哪条找不到了」）。
    for (const item of result.missing) {
      assert.equal(typeof item.type, 'string', `${label} missing 项有 type`)
      assert.equal(typeof item.id, 'string', `${label} missing 项有 id`)
    }
  }
  assert.equal(okChain.node.type, 'schedule')
  assert.equal(okChain.node.id, created.item.id)
  assert.equal(okDegraded.degraded, true)
})

test('追溯：id 不按格式拒——store 里有就照常组链，没有才 not_found', async (t) => {
  const kit = harness()
  t.after(() => kit.dispose())
  // 看板里播种的 id 没有 `whisper_` 前缀：格式校验不该挡已存在的记录（契约 §7 只要求 id 非空）。
  const seeded = { id: 'wsp_board_blocked1', kind: 'inbox', title: '播种的悄悄话', body: '正文', evidence: [], status: 'blocked', blockedReason: 'dependency_missing:orchestrator', dedupeKey: 'board:whisper', history: [] }
  const whispers = {
    // 真服务的 `get` 会按新建格式校验 id（`whisper_…`）：播种 id 因此被挡，追溯要能退回按 id 找。
    get: async id => (id.startsWith('whisper_')
      ? { ok: true, item: { ...seeded, id } }
      : { ok: false, code: 'invalid_input', message: 'id 必须是 whisper_…' }),
    list: async () => ({ ok: true, items: [seeded] }),
  }
  const trace = createTrace({ scheduler: kit.scheduler, upstream: fakePanel().upstream(undefined), whisper: () => whispers })
  const found = await trace.query({ type: 'whisper', id: 'wsp_board_blocked1' })
  assert.equal(found.ok, true, '已存在的记录不该被 id 格式挡掉')
  assert.equal(found.node.id, 'wsp_board_blocked1')
  assert.equal(found.degraded, true, '缺 evidence/decision/ticket 就如实降级')
  assert.equal(found.reason, 'dependency_missing:orchestrator', '受阻原因原样带回')
  assert.equal((await trace.query({ type: 'whisper', id: 'wsp_missing' })).code, 'not_found')
})
test('追溯：非法入口参数与自检', async () => {
  const trace = createTrace({ scheduler: {}, upstream: fakePanel().upstream('http://127.0.0.1:9') })
  assert.equal((await trace.query({ type: 'nope', id: 'x' })).code, 'invalid_input')
  assert.equal((await trace.query({ type: 'schedule' })).code, 'invalid_input')
  const described = await trace.describe()
  assert.equal(described.readOnly, true)
  assert.deepEqual(described.types, ['schedule', 'ticket', 'goal', 'whisper'])
  assert.deepEqual(described.unreadable, ['effect', 'outbox'])
  assert.equal(described.upstream.panel, 'ok')
  assert.equal((await unavailableTrace('没有 DSH_HOME').query({ type: 'schedule', id: 'x' })).code, 'dependency_missing')
})

/* ───────────────────────────── 路由 + 真面板（loopback HTTP） ───────────────────────────── */

test('路由：GET /api/trace 查得到，POST 被拒，面板三件套真 HTTP 打通', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-assistant-trace-route-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  const routes = []
  const effects = []
  const hits = []
  // 真面板：按 `/orchestrator/api/*` 的两条路回数据，并校验护栏头。
  const panel = createServer((req, res) => {
    hits.push({ url: req.url, method: req.method, header: req.headers['x-orchestrator-request'] })
    if (req.headers['x-orchestrator-request'] !== '1') { res.writeHead(403); res.end('{}'); return }
    const url = new URL(req.url, 'http://127.0.0.1')
    res.writeHead(200, { 'content-type': 'application/json' })
    if (url.pathname.startsWith('/orchestrator/api/decisions')) {
      res.end(JSON.stringify({ items: [{ id: 'dec_1', triggerIds: ['assistant:sch_1@1#2026-11-25T03:00:00.000Z'], ticketId: 'tkt_1' }] }))
      return
    }
    res.end(JSON.stringify(ticketDetail()))
  })
  await new Promise(resolve => panel.listen(0, '127.0.0.1', resolve))
  const panelPort = panel.address().port

  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    get(name) {
      if (name === 'webServer') return ctx.webServer
      if (name === 'connection') return { requestRejection: () => false }
      if (name === 'schedule') return undefined
      return undefined
    },
    provide() {},
    effect(callback) { effects.push(callback); return () => {} },
    inject(_names, callback) {
      const scope = { get: name => ctx.get(name), effect: cb => ctx.effect(cb) }
      return callback(scope)
    },
  }
  const host = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    const route = routes.find(item => url.pathname === item.path || url.pathname.startsWith(`${item.path}/`))
    if (route === undefined) { res.writeHead(404); res.end('{"ok":false}'); return }
    return route.handler(req, res)
  })
  ctx.webServer = { port: panelPort, register(route) { routes.push(route); return () => {} } }
  apply(ctx)
  for (const effect of effects) { const dispose = effect(); t.after?.(() => dispose?.()) }
  await new Promise(resolve => host.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    host.close()
    panel.close()
    process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  })
  const base = `http://127.0.0.1:${host.address().port}`

  const described = await fetch(`${base}/dsh-assistant/api/trace`).then(reply => reply.json())
  assert.equal(described.readOnly, true)
  assert.deepEqual(described.types, ['schedule', 'ticket', 'goal', 'whisper'])

  const viaTicket = await fetch(`${base}/dsh-assistant/api/trace?type=ticket&id=tkt_1`).then(reply => reply.json())
  assert.equal(viaTicket.ok, true, JSON.stringify(viaTicket))
  assert.equal(viaTicket.chain.ticket.id, 'tkt_1')
  assert.equal(viaTicket.chain.source.triggerId.length > 0, true)

  const rejected = await fetch(`${base}/dsh-assistant/api/trace?type=ticket&id=tkt_1`, { method: 'POST' })
  assert.equal(rejected.status, 405, '追溯只读：POST 一律拒')
  assert.equal(hits.every(hit => hit.method === 'GET' && hit.header === '1'), true, '面板只收到带护栏头的 GET')

  // 真面板端口注入：宿主重启后端口变了也要能读（getBase 每次现取，这里直接指向真面板）。
  const upstream = createUpstream({ getBase: () => `http://127.0.0.1:${panelPort}` })
  const ticket = await upstream.ticket('tkt_1')
  assert.equal(ticket.ok, true)
  assert.equal(ticket.value.id, 'tkt_1')
  const located = await upstream.ticketByTrigger('assistant:sch_1@1#2026-11-25T03:00:00.000Z')
  assert.equal(located.ticketId, 'tkt_1', 'triggerId → ticketId 一次 HTTP 对上')
  const nothing = await upstream.ticketByTrigger('assistant:nope')
  assert.equal(nothing.reason, 'not_found')
})







