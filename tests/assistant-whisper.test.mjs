// E5a / DV-ASSIST-012：dsh-assistant 的「悄悄话」层——发现、接受（幂等派工）、忽略、受阻恢复。
//
// 覆盖契约 §6/§8 的五条要求：
// 1. propose 只收有真实证据的发现，同 dedupeKey 合并、always 忽略后不再提；
// 2. accept 先持久登记幂等键再派工，重放/双击不派第二次；
// 3. blocked 原因具体（dependency_missing:orchestrator / evolution_unavailable），依赖恢复回 new；
// 4. reconcile 用 decisions 的 triggerIds→ticketId 锚工单；能力提案回写 candidateId；
// 5. 宿主面：/api/whispers GET 倒序、POST 信封、/state 带 whispers。
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { createStore } from '../plugins/dsh-assistant/scheduler/store.js'
import { AssistantWhisper } from '../plugins/dsh-assistant/whisper/whispers.js'
import { findingFromDecision, projectWhisper } from '../plugins/dsh-assistant/whisper/domain.js'
import {
  createAssistantWhisper, dispatchWhisperCommand, registerAssistantWhisper,
} from '../plugins/dsh-assistant/whisper/index.js'
import { whisperTriggerId } from '../plugins/dsh-assistant/shared/links.js'
import { apply } from '../plugins/dsh-assistant/index.js'

const T0 = Date.parse('2026-11-25T02:00:00.000Z')
const iso = ms => new Date(ms).toISOString()
let clock = T0
const now = () => clock
const tick = ms => { clock += ms }

const evidence = [{ sourceType: 'gmail', ref: 'gmail:thread-1', at: iso(T0), quote: '周五前要给答复' }]

function fixture(t, options = {}) {
  clock = T0
  const home = mkdtempSync(join(tmpdir(), 'dsh-whisper-'))
  mkdirSync(join(home, 'assistant'), { recursive: true })
  const store = createStore({ dir: join(home, 'assistant'), file: 'whispers.json' })
  const ignoredStore = createStore({ dir: join(home, 'assistant'), file: 'whisper-ignored.json' })
  const received = []
  const logs = []
  const whispers = new AssistantWhisper({
    store,
    ignoredStore,
    now,
    readDecisions: options.readDecisions ?? (async () => []),
    receive: options.receive ?? (async (trigger) => {
      received.push(trigger)
      return 'stored'
    }),
    evolution: options.evolution,
    sessionId: () => 'orchestrator-test',
    available: options.available ?? {},
    pollMs: 60_000,
    log: options.log ?? ((level, message) => logs.push({ level, message })),
  })
  t.after(() => {
    whispers.stop()
    rmSync(home, { recursive: true, force: true })
  })
  return { home, store, ignoredStore, whispers, received, logs }
}

/** 一次合法的 propose 输入。 */
const finding = (overrides = {}) => ({
  kind: 'finding',
  title: '客户在等周五的答复',
  body: '邮件线程里客户问周五前能否给结论。',
  evidence,
  dedupeKey: 'decision:d-1',
  ...overrides,
})

const gmailDecision = (overrides = {}) => ({
  id: 'd-1',
  kind: 'accept',
  thread: 'gmail:thread-1',
  threadTitle: '周五的答复',
  preview: '周五前能给结论吗？',
  at: iso(T0),
  triggerIds: [],
  ...overrides,
})

/* ───────────────────────── 1. 发现与去重 ───────────────────────── */

test('域：只从带预览的 Gmail 线程提取发现，证据与 dedupeKey 固定', () => {
  const found = findingFromDecision(gmailDecision())
  assert.equal(found.title, '周五的答复')
  assert.equal(found.dedupeKey, 'decision:d-1')
  assert.deepEqual(found.evidence, [{ sourceType: 'gmail', ref: 'gmail:thread-1', at: iso(T0), quote: '周五前能给结论吗？' }])
  assert.equal(findingFromDecision(gmailDecision({ thread: 'web:thread-1' })), undefined, '不是 Gmail 线程不提')
  assert.equal(findingFromDecision(gmailDecision({ preview: '' })), undefined, '缺摘要不编')
  assert.equal(findingFromDecision(gmailDecision({ at: undefined })), undefined, '缺时间不算证据')
})

test('propose：没有证据拒收；同一 dedupeKey 两轮只一条并合并证据', async (t) => {
  const { whispers } = fixture(t)
  const rejected = await whispers.propose(finding({ evidence: [] }))
  assert.equal(rejected.ok, false)
  assert.equal(rejected.code, 'invalid_input')

  const first = await whispers.propose(finding())
  assert.equal(first.ok, true, JSON.stringify(first))
  assert.equal(first.item.status, 'new')
  assert.match(first.item.id, /^whisper_[0-9a-f]{12}$/)

  const second = await whispers.propose(finding({
    evidence: [...evidence, { sourceType: 'gmail', ref: 'gmail:thread-2', at: iso(T0 + 1000), quote: '另一个线程' }],
  }))
  assert.equal(second.ok, true)
  assert.equal(second.duplicate, true)
  assert.equal(second.item.id, first.item.id, '同一条事实不新增条目')
  assert.equal(second.item.evidence.length, 2, '证据合并进同一条')

  const listed = await whispers.list()
  assert.equal(listed.items.length, 1)
})

test('propose：always 忽略的键被永久抑制，once 不抑制', async (t) => {
  const { whispers } = fixture(t)
  const once = await whispers.propose(finding({ dedupeKey: 'decision:d-once' }))
  const ignoredOnce = await whispers.ignore({ id: once.item.id, idempotencyKey: 'k1', scope: 'once' })
  assert.equal(ignoredOnce.item.status, 'ignored')
  const again = await whispers.propose(finding({ dedupeKey: 'decision:d-once' }))
  assert.equal(again.ok, true)
  assert.notEqual(again.item.id, once.item.id, 'once 只影响这一条，同一事实还能再提')

  const always = await whispers.propose(finding({ dedupeKey: 'decision:d-always' }))
  await whispers.ignore({ id: always.item.id, idempotencyKey: 'k2', scope: 'always' })
  const suppressed = await whispers.propose(finding({ dedupeKey: 'decision:d-always' }))
  assert.equal(suppressed.ok, true)
  assert.equal(suppressed.suppressed, true)
  const listed = await whispers.list()
  assert.equal(listed.items.filter(item => item.dedupeKey === 'decision:d-always').length, 1, 'always 不再新增')
})

/* ───────────────────────── 2. 接受与幂等 ───────────────────────── */

test('accept：同一幂等键重放不派第二次，触发 ID 稳定', async (t) => {
  const { whispers, received } = fixture(t)
  const created = await whispers.propose(finding())
  const id = created.item.id

  const first = await whispers.accept({ id, idempotencyKey: `${id}@v1` })
  assert.equal(first.ok, true, JSON.stringify(first))
  assert.equal(received.length, 1)
  assert.equal(received[0].id, whisperTriggerId(id, 1), '触发 ID 由 id+version 固定')
  assert.equal(first.item.status, 'accepted')

  const second = await whispers.accept({ id, idempotencyKey: `${id}@v1` })
  assert.equal(second.ok, true)
  assert.equal(second.duplicate, true)
  assert.equal(received.length, 1, '重放不能产生第二个 trigger')

  const third = await whispers.accept({ id, idempotencyKey: `${id}@v2` })
  assert.equal(third.duplicate, true, '已接受后再点（换了键）也照实说已派过')
  assert.equal(received.length, 1)
  assert.equal(first.item.ticketId, third.item.ticketId, '换键重放仍是同一个工单')
})

test('accept：依赖缺席 → blocked 具体原因；恢复后同键重试成功', async (t) => {
  let orchestrator = false
  const received = []
  const { whispers } = fixture(t, {
    receive: async (trigger) => {
      if (!orchestrator) throw Object.assign(new Error('没有 orchestrator'), { code: 'dependency_missing:orchestrator' })
      received.push(trigger)
      return 'stored'
    },
  })
  const created = await whispers.propose(finding())
  const id = created.item.id
  const failed = await whispers.accept({ id, idempotencyKey: 'k-1' })
  assert.equal(failed.ok, false)
  assert.equal(failed.code, 'dependency_missing')
  const blocked = await whispers.get(id)
  assert.equal(blocked.item.status, 'blocked')
  assert.equal(blocked.item.blockedReason, 'dependency_missing:orchestrator')

  orchestrator = true
  const retried = await whispers.accept({ id, idempotencyKey: 'k-1' })
  assert.equal(retried.ok, true, JSON.stringify(retried))
  assert.equal(received.length, 1, '恢复后只派一次')
  assert.equal((await whispers.get(id)).item.status, 'accepted')
})

test('reconcile：decisions 的 triggerIds→ticketId 锚工单，重复对账不再改版本', async (t) => {
  const { whispers } = fixture(t)
  const created = await whispers.propose(finding())
  const id = created.item.id
  const accepted = await whispers.accept({ id, idempotencyKey: 'k-1' })
  assert.equal(accepted.item.ticketId, undefined)

  const triggerId = whisperTriggerId(id, 1)
  const decisions = [gmailDecision({ triggerIds: [triggerId], ticketId: 'tk-9' })]
  const balance = async () => decisions
  // 同一个服务换读取器：直接调 reconcileOnce 前把 readDecisions 指向可控数据。
  whispers.readDecisions = balance
  const first = await whispers.reconcile()
  assert.equal(first.ok, true, JSON.stringify(first))
  assert.equal(first.anchored, 1)
  const anchored = await whispers.get(id)
  assert.equal(anchored.item.ticketId, 'tk-9')
  const version = anchored.item.version
  await whispers.reconcile()
  assert.equal((await whispers.get(id)).item.version, version, '已锚定的不重复写')
})

/* ───────────────────────── 3. 发现轮询与阻塞恢复 ───────────────────────── */

test('reconcile：同一决策两轮只提一条，非 Gmail 与缺证据的跳过', async (t) => {
  const decisions = [
    gmailDecision(),
    gmailDecision({ id: 'd-2', thread: 'web:thread-9' }),
    gmailDecision({ id: 'd-3', preview: '' }),
  ]
  const { whispers } = fixture(t, { readDecisions: async () => decisions })
  const first = await whispers.reconcile()
  assert.equal(first.ok, true, JSON.stringify(first))
  assert.equal(first.proposed, 1)
  const second = await whispers.reconcile()
  assert.equal(second.proposed, 0)
  const listed = await whispers.list()
  assert.equal(listed.items.length, 1)
  assert.equal(listed.items[0].dedupeKey, 'decision:d-1')
})

test('blocked：Evolution 不可用写具体原因，恢复后 reconcile 回 new 并清原因', async (t) => {
  let evolutionUp = false
  const { whispers } = fixture(t, {
    evolution: {
      refine: async () => {
        if (!evolutionUp) throw new Error('evolution down')
        return { requestId: 'req-1' }
      },
      status: async () => ({ ok: true, runs: [] }),
    },
    available: { evolution: () => evolutionUp },
  })
  const created = await whispers.propose(finding({ kind: 'capability', dedupeKey: 'cap:1' }))
  const id = created.item.id
  const failed = await whispers.accept({ id, idempotencyKey: 'k-1' })
  assert.equal(failed.ok, false)
  assert.equal(failed.code, 'dependency_missing')
  const blocked = await whispers.get(id)
  assert.equal(blocked.item.status, 'blocked')
  assert.equal(blocked.item.blockedReason, 'evolution_unavailable')

  evolutionUp = true
  const recovered = await whispers.reconcile()
  assert.equal(recovered.recovered, 1)
  const fresh = await whispers.get(id)
  assert.equal(fresh.item.status, 'new')
  assert.equal(fresh.item.blockedReason, undefined)
})

test('capability accept 后 reconcile 把 Evolution 候选回写 candidateId', async (t) => {
  const { whispers } = fixture(t, {
    evolution: {
      refine: async () => ({ requestId: 'req-1' }),
      status: async () => ({
        ok: true,
        runs: [{ requestId: 'req-1', candidates: [{ id: 'cand-7', kind: 'skill', status: 'staged' }] }],
      }),
    },
  })
  const created = await whispers.propose(finding({ kind: 'capability', dedupeKey: 'cap:1' }))
  const accepted = await whispers.accept({ id: created.item.id, idempotencyKey: 'k-1' })
  assert.equal(accepted.ok, true, JSON.stringify(accepted))
  assert.equal(accepted.item.status, 'accepted')
  const balanced = await whispers.reconcile()
  assert.equal(balanced.candidates, 1)
  assert.equal((await whispers.get(created.item.id)).item.candidateId, 'cand-7')
})

test('ignore：once 与 always 的行为差异写进行里；已接受不能忽略', async (t) => {
  const { whispers } = fixture(t)
  const created = await whispers.propose(finding())
  const accepted = await whispers.accept({ id: created.item.id, idempotencyKey: 'k-1' })
  const refused = await whispers.ignore({ id: created.item.id, idempotencyKey: 'k-2' })
  assert.equal(refused.ok, false)
  assert.equal(refused.code, 'version_conflict')

  const second = await whispers.propose(finding({ dedupeKey: 'decision:d-2' }))
  const ignored = await whispers.ignore({ id: second.item.id, idempotencyKey: 'k-3', scope: 'always', reason: '不重要' })
  assert.equal(ignored.ok, true)
  assert.equal(ignored.item.status, 'ignored')
  assert.equal(ignored.item.decidedAt !== undefined, true)
  assert.equal(ignored.item.history.at(-1).status, 'ignored')
  assert.equal(accepted.item.status, 'accepted')
})

test('once 与 always：once 后同键可再提一条，always 后同键 suppressed 不生成；history 带 ignored', async (t) => {
  const { whispers } = fixture(t)
  const once = await whispers.propose(finding({ dedupeKey: 'decision:once-1' }))
  await whispers.ignore({ id: once.item.id, idempotencyKey: 'once-k', scope: 'once' })
  const again = await whispers.propose(finding({ dedupeKey: 'decision:once-1', evidence: [{ ...evidence[0], ref: 'gmail:thread-1b' }] }))
  assert.equal(again.ok, true)
  assert.notEqual(again.item?.id, once.item.id, 'once 只压这一条，同一事实可以再提')

  const always = await whispers.propose(finding({ dedupeKey: 'decision:always-1' }))
  const ignored = await whispers.ignore({ id: always.item.id, idempotencyKey: 'always-k', scope: 'always' })
  assert.equal(ignored.item.history.at(-1).status, 'ignored')
  const suppressed = await whispers.propose(finding({ dedupeKey: 'decision:always-1' }))
  assert.equal(suppressed.ok, true)
  assert.equal(suppressed.suppressed, true, 'always 后同键不再生成')
  assert.equal((await whispers.list()).items.filter(item => item.dedupeKey === 'decision:always-1').length, 1)
})

/* ───────────────────────── 4. 宿主面与投影 ───────────────────────── */

test('投影：只出契约 §6 的字段，内部幂等账不外泄', async (t) => {
  const { whispers } = fixture(t)
  const created = await whispers.propose(finding())
  const projected = projectWhisper({
    ...created.item,
    idempotency: [{ key: 'k', at: iso(T0), state: 'done' }],
    triggerId: 'assistant:whisper:x@1',
    evolutionRequestId: 'req-1',
  })
  for (const key of ['idempotency', 'triggerId', 'evolutionRequestId']) {
    assert.equal(key in projected, false, `${key} 是内部账`)
  }
  for (const key of ['id', 'version', 'kind', 'evidence', 'title', 'body', 'status', 'dedupeKey', 'createdAt', 'updatedAt']) {
    assert.equal(key in projected, true, `缺契约字段 ${key}`)
  }
})

/** 路由装机：真 apply() + 假宿主服务，直接调 handler（/state 也由 E1 段提供）。 */
function mountHost(t, { rejection = () => false } = {}) {
  clock = T0
  const home = mkdtempSync(join(tmpdir(), 'dsh-whisper-host-'))
  mkdirSync(join(home, 'assistant'), { recursive: true })
  writeFileSync(join(home, 'assistant', 'config.json'), JSON.stringify({ adapter: 'memory', pollMs: 60_000 }))
  const before = process.env.DSH_HOME
  process.env.DSH_HOME = home
  const routes = []
  const effects = []
  const services = new Map()
  const tools = new Map()
  const main = {
    session: { id: 'orchestrator-main', header: {} },
    tools,
    ctx: { tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) } } },
  }
  const agents = { list: () => [main], on: () => () => {} }
  const orchestrator = {
    masterId: 'orchestrator-main',
    sources: { register: () => () => {} },
    context: () => ({
      receive: async () => 'stored',
      report() {},
      tickets: { get: () => undefined },
    }),
  }
  services.set('agents', agents)
  services.set('orchestrator', orchestrator)
  services.set('connection', { requestRejection: req => rejection(req) })
  const scope = {
    get: name => ctx.get(name),
    effect(callback, label) { return ctx.effect(callback, label) },
    on() { return () => {} },
  }
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    get(name) {
      if (name === 'webServer') return ctx.webServer
      return services.get(name)
    },
    provide(name, service) {
      services.set(name, service)
    },
    effect(callback, label) {
      effects.push({ label, dispose: callback() })
      return () => {}
    },
    inject(_names, callback) {
      return callback(scope)
    },
    on() {
      return () => {}
    },
  }
  ctx.webServer = {
    port: undefined,
    register(route) {
      routes.push(route)
      return () => {
        const index = routes.indexOf(route)
        if (index >= 0) routes.splice(index, 1)
      }
    },
  }
  apply(ctx)
  const service = services.get('assistantWhisper')
  service.readDecisions = async () => []
  t.after(() => {
    for (const { dispose } of effects) {
      try {
        dispose?.()
      } catch {
        // 卸载失败不影响其余清理
      }
    }
    rmSync(home, { recursive: true, force: true })
    if (before === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = before
  })

  const call = async (path, options = {}) => {
    const pathname = path.split('?')[0]
    // 与宿主同样的「最长前缀优先」：E1 的 /dsh-assistant/api 不能把更具体的子路由吃掉。
    const route = routes
      .filter(item => pathname === item.path || pathname.startsWith(`${item.path}/`))
      .sort((left, right) => right.path.length - left.path.length)[0]
    assert.notEqual(route, undefined, `没有挂到 ${path}`)
    const headers = {
      host: options.host ?? '127.0.0.1:3082',
      ...(options.origin === undefined ? {} : { origin: options.origin }),
    }
    const req = {
      method: options.method ?? 'GET',
      url: path,
      headers,
      on(event, callback) {
        if (event === 'data' && options.body !== undefined) callback(Buffer.from(options.body))
        if (event === 'end') callback()
        return this
      },
    }
    let status = 0
    let payload = ''
    const res = {
      writeHead(code) { status = code },
      end(value) { payload = value ?? '' },
    }
    await route.handler(req, res)
    return { status, body: payload === '' ? undefined : JSON.parse(payload), service }
  }
  return { home, ctx, routes, services, service, call }
}

test('装配：GET 倒序、POST accept/ignore/propose 信封与 /state 带 whispers', async (t) => {
  const kit = mountHost(t)
  const service = kit.service
  const made = []
  for (const [index, title] of ['第一条', '第二条', '第三条'].entries()) {
    const created = await service.propose(finding({ title, dedupeKey: `decision:d-${index}` }))
    assert.equal(created.ok, true, JSON.stringify(created))
    made.push(created.item)
    /* This kit goes through the plugin's real `apply(ctx)`, which takes the
       real clock — `tick()` only moves the local `now` the direct-construction
       cases use, so it would leave all three createdAt values in the same
       millisecond and make the expected order depend on random ids. Wait for
       the clock instead. */
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  const titles = made.map(item => item.createdAt)
  assert.equal(new Set(titles).size, 3, 'the three whispers must carry distinct timestamps')
  const listed = await kit.call('/dsh-assistant/api/whispers')
  assert.equal(listed.status, 200)
  assert.equal(listed.body.ok, true)
  assert.deepEqual(listed.body.whispers.map(item => item.title), ['第三条', '第二条', '第一条'], 'GET 按 createdAt 倒序')
  assert.equal(Array.isArray(listed.body.whispers), true)

  const accepted = await kit.call('/dsh-assistant/api/whispers', {
    method: 'POST',
    body: JSON.stringify({ action: 'accept', id: made[2].id, idempotencyKey: `${made[2].id}@v1` }),
  })
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body))
  assert.equal(accepted.body.ok, true)
  assert.equal(accepted.body.item.status, 'accepted')

  const replay = await kit.call('/dsh-assistant/api/whispers', {
    method: 'POST',
    body: JSON.stringify({ action: 'accept', id: made[2].id, idempotencyKey: `${made[2].id}@v1` }),
  })
  assert.equal(replay.body.duplicate, true)

  const ignored = await kit.call('/dsh-assistant/api/whispers', {
    method: 'POST',
    body: JSON.stringify({ action: 'ignore', id: made[1].id, idempotencyKey: 'k-ignore', scope: 'once' }),
  })
  assert.equal(ignored.body.ok, true, JSON.stringify(ignored.body))
  assert.equal(ignored.body.item.status, 'ignored')

  const proposed = await kit.call('/dsh-assistant/api/whispers', {
    method: 'POST',
    body: JSON.stringify({ action: 'propose', input: finding({ dedupeKey: 'decision:d-new' }) }),
  })
  assert.equal(proposed.status, 200)
  assert.equal(proposed.body.ok, true)

  const state = await kit.call('/dsh-assistant/api/state')
  assert.equal(state.status, 200)
  assert.equal(Array.isArray(state.body.whispers), true, '/state 要带 whispers')
  assert.equal(state.body.whispers.length, 4, '三前提 + POST propose 的一条')

  const foreign = await kit.call('/dsh-assistant/api/whispers', { host: 'evil.example:3082' })
  assert.equal(foreign.status, 403)
  const crossSite = await kit.call('/dsh-assistant/api/whispers', {
    method: 'POST', body: JSON.stringify({ action: 'accept' }), origin: 'http://evil.example',
  })
  assert.equal(crossSite.status, 403)
  const unknown = await kit.call('/dsh-assistant/api/whispers', { method: 'POST', body: JSON.stringify({ action: '删除' }) })
  assert.equal(unknown.status, 400)
  assert.equal(unknown.body.code, 'invalid_input')
  const badPath = await kit.call('/dsh-assistant/api/whispers/extra')
  assert.equal(badPath.status, 404)
})

test('装配：最小假件没有 effect 也不炸，路由照挂', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-whisper-min-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const routes = []
  const ctx = {
    provide() {},
    get(name) {
      if (name === 'webServer') return { register(route) { routes.push(route); return () => {} } }
      if (name === 'connection') return { requestRejection: () => undefined }
      if (name === 'agents') return { list: () => [] }
      return undefined
    },
    inject(_names, callback) {
      callback({ get: name => ctx.get(name), on: () => () => {} })
    },
  }
  const service = registerAssistantWhisper(ctx, { root: home, logger: undefined, config: {} })
  t.after(() => service.stop())
  assert.equal(typeof service.list, 'function')
  assert.equal(routes.length, 1)
  assert.equal(routes[0].path, '/dsh-assistant/api/whispers')
})

test('信封：顶层字段优先，input 回退（契约 §8 悄悄话只认顶层；兼容旧形状）', async (t) => {
  const { whispers } = fixture(t)
  const created = await whispers.propose(finding())
  const topLevel = await dispatchWhisperCommand(whispers, {
    action: 'accept', id: created.item.id, idempotencyKey: 'top-1',
  })
  assert.equal(topLevel.ok, true, JSON.stringify(topLevel))
  const fallback = await dispatchWhisperCommand(whispers, {
    action: 'propose',
    input: finding({ dedupeKey: 'decision:fallback' }),
  })
  assert.equal(fallback.ok, true)
  const unknown = await dispatchWhisperCommand(whispers, { action: '删除' })
  assert.equal(unknown.ok, false)
  assert.equal(unknown.code, 'invalid_input')
})

test('派工：accept 走本机受信输入（dispatch），triggerId 用宿主返回的那个；receive 只在通道不可用时兜底', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-whisper-dispatch-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const submitted = []
  const service = createAssistantWhisper({
    root: home,
    pollMs: 60_000,
    // 主路径：宿主返回的 triggerId（32 位十六进制，跨重启稳定）。
    dispatch: async (input) => {
      submitted.push(input)
      return { ok: true, triggerId: 'input:local:' + input.dedupeKey, outcome: 'stored' }
    },
    // 兜底不该被用到：用了就会产生 assistant: 自造 ID（Policy 会判 not_human → 没有工单）。
    receive: async () => {
      throw new Error('不该退回 receive：主路径可用时必须走 dispatch')
    },
  })
  t.after(() => service.stop())
  const created = await service.propose(finding())
  const accepted = await service.accept({ id: created.item.id, idempotencyKey: `${created.item.id}@v1` })
  assert.equal(accepted.ok, true, JSON.stringify(accepted))
  assert.equal(submitted.length, 1, '只派一次')
  assert.equal(submitted[0].dedupeKey, whisperTriggerId(created.item.id, 1), '去重键由 id+version 固定')
  assert.match(submitted[0].text, /客户在等周五的答复/, '派工文本带标题与正文，不是空壳')
  assert.equal(submitted[0].actor, 'assistant')
  assert.equal(submitted[0].note, 'personal-assistant:whisper', '来路写清楚：助手发起')
  const record = JSON.parse(readFileSync(join(home, 'assistant', 'whispers.json'), 'utf8')).items.find(item => item.id === created.item.id)
  assert.equal(record.triggerId, 'input:local:' + whisperTriggerId(created.item.id, 1), '记录里存宿主返回的 triggerId')
  assert.equal(record.status, 'accepted')
})

test('派工：dispatch 报通道不可用且还有 receive 时才兜底；宿主 400 不兜底、如实 blocked', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-whisper-fallback-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const received = []
  const service = createAssistantWhisper({
    root: home,
    pollMs: 60_000,
    dispatch: async () => ({ ok: false, code: 'dependency_missing', reason: 'orchestrator_unavailable', message: '没端口', status: 0 }),
    receive: async (trigger) => {
      received.push(trigger)
      return 'stored'
    },
  })
  t.after(() => service.stop())
  const created = await service.propose(finding())
  const accepted = await service.accept({ id: created.item.id, idempotencyKey: `${created.item.id}@v1` })
  assert.equal(accepted.ok, true, JSON.stringify(accepted))
  assert.equal(received.length, 1, '通道不可用才退回 receive')
  assert.equal(received[0].id, whisperTriggerId(created.item.id, 1))

  // 宿主明确拒绝（400 → adapter_refused）：不换条路假装成功，记 blocked 并带原因。
  const refusedHome = mkdtempSync(join(tmpdir(), 'dsh-whisper-refused-'))
  t.after(() => rmSync(refusedHome, { recursive: true, force: true }))
  const refused = createAssistantWhisper({
    root: refusedHome,
    pollMs: 60_000,
    dispatch: async () => ({ ok: false, code: 'adapter_refused', reason: 'adapter_refused:source_not_trusted', message: 'source not trusted', status: 400 }),
    receive: async () => 'stored',
  })
  t.after(() => refused.stop())
  const second = await refused.propose(finding({ dedupeKey: 'decision:d-refused' }))
  assert.equal(second.ok, true, 'refused 实例要先能提出一条新的悄悄话：' + JSON.stringify(second))
  const blocked = await refused.accept({ id: second.item.id, idempotencyKey: `${second.item.id}@v1` })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.code, 'dependency_missing', '对外码仍是依赖类')
  assert.equal(blocked.message, 'adapter_refused:source_not_trusted', 'blocked 原因要带宿主的原始码，不吞')
})

test('装配：createAssistantWhisper 落在 DSH_HOME/assistant/whispers.json，坏文件明确报错', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-whisper-store-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  mkdirSync(join(home, 'assistant'), { recursive: true })
  const service = createAssistantWhisper({ root: home, pollMs: 60_000 })
  t.after(() => service.stop())
  const created = await service.propose(finding())
  assert.equal(created.ok, true, JSON.stringify(created))
  assert.equal((await service.list()).items.length, 1)

  writeFileSync(join(home, 'assistant', 'whispers.json'), '{坏掉的')
  const broken = await service.list()
  assert.equal(broken.ok, false)
  assert.equal(broken.code, 'dependency_missing')
})

test('日志：logger 对象（Cordis 真实形状）构造并 reconcile 不抛；logger 自己抛错也不致命', async (t) => {
  for (const log of [{ info() {}, warn() {}, error() {} }, { info() { throw new Error('logger boom') } }]) {
    const { whispers } = fixture(t, { log })
    const result = await whispers.reconcile()
    assert.equal(result.ok, true, JSON.stringify(result))

    whispers.reconcile = async () => { throw new Error('reconcile boom') }
    whispers.pollMs = 5
    whispers.start()
    await new Promise(resolve => setTimeout(resolve, 30))
    whispers.stop()
  }
})
