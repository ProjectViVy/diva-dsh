import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import test, { after } from 'node:test'

import { createMemoryService } from '../plugins/memory/src/service.mjs'
import { registerMemoryInternal } from '../plugins/memory/src/internal.mjs'

import { EXCERPT_MARKER, OMITTED_HISTORY, PENDING_LABEL, recapHistory, recentExchanges } from '../plugins/dsh-actmem-recap/src/history.mjs'
import { parseRecap, RecapParseError, renderRecap } from '../plugins/dsh-actmem-recap/src/parse.mjs'
import { buildRecapPrompt, RECAP_INSTRUCTION } from '../plugins/dsh-actmem-recap/src/prompt.mjs'
import { apply, DEFAULTS, normalizeCardConfig, visibleCells } from '../plugins/dsh-actmem-recap/src/index.mjs'
import {
  composeTempEntry, createTempProvider, createTempStore, isInternalSessionId, isSubagentSession,
  normalizeTempConfig, renderTempBlock, selectTempEntries, shortSessionId,
  TEMP_CONTEXT_NAME, TEMP_CONTEXT_ORDER, TEMP_INDEX_INTRO, TEMP_INTRO,
} from '../plugins/dsh-actmem-recap/src/temp.mjs'

// Card writes go over component IPC, so the file keeps DSH_HOME inside a
// sandbox: a test run must never append to a live memory card.
process.env.DSH_SUBJECT_ID ??= 'subject_00000000-0000-4000-8000-000000000001'
const SANDBOX_HOME = mkdtempSync(join(tmpdir(), 'actmem-recap-home-'))
process.env.DSH_HOME = SANDBOX_HOME
after(() => rmSync(SANDBOX_HOME, { recursive: true, force: true }))

/** Stored records, tolerant of a store file that does not exist yet. */
function storedRecords(file) {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').trim().split('\n').filter(line => line.length > 0).map(line => JSON.parse(line))
}

/** Chronological visible cells for a two-exchange conversation. */
const cells = [
  { kind: 'user', text: '第一问' },
  { kind: 'assistant', text: '答一' },
  { kind: 'user', text: '第二问' },
  { kind: 'assistant', text: '答二' },
]

test('history keeps at most maxTurns answered exchanges and one pending request', () => {
  const history = recapHistory([...cells, { kind: 'user', text: '第三问' }], { maxTurns: 1, maxBytes: 10_000 })
  assert.match(history, /第二问/)
  assert.match(history, /答二/)
  assert.ok(history.includes(`${PENDING_LABEL}: 第三问`))
  assert.doesNotMatch(history, /第一问/)
})

test('history merges adjacent user cells into one request', () => {
  const exchanges = recentExchanges([
    { kind: 'user', text: '先看 A' },
    { kind: 'user', text: '再看 B' },
    { kind: 'assistant', text: '好' },
  ], 8)
  assert.equal(exchanges.length, 1)
  assert.equal(exchanges[0].user, '先看 A\n\n再看 B')
})

test('history drops the oldest exchange behind an omission marker, then excerpts', () => {
  const many = []
  for (let index = 0; index < 6; index += 1) {
    many.push({ kind: 'user', text: `问 ${index} ${'x'.repeat(80)}` })
    many.push({ kind: 'assistant', text: `答 ${index} ${'y'.repeat(80)}` })
  }
  const omitted = recapHistory(many, { maxTurns: 8, maxBytes: 400 })
  assert.ok(omitted.startsWith(OMITTED_HISTORY))
  assert.ok(omitted.includes('答 5'))
  const excerpted = recapHistory(many, { maxTurns: 8, maxBytes: 900 })
  assert.ok(excerpted.includes(EXCERPT_MARKER) || excerpted.includes(OMITTED_HISTORY))
})

test('history stays inside its byte budget and cuts on code points', () => {
  const heavy = [{ kind: 'user', text: '好'.repeat(400) }, { kind: 'assistant', text: '👍'.repeat(200) }]
  for (const budget of [80, 200, 1_000, 4_000]) {
    const history = recapHistory(heavy, { maxTurns: 8, maxBytes: budget })
    assert.ok(Buffer.byteLength(history, 'utf8') <= budget, `budget ${budget}: ${Buffer.byteLength(history, 'utf8')}`)
    assert.doesNotMatch(history, /\uFFFD/)
  }
})

test('history is empty without visible exchanges', () => {
  assert.equal(recapHistory([], { maxTurns: 8, maxBytes: 1_000 }), '')
})

test('prompt carries the transcript under its budget and the JSON contract', () => {
  const { prompt, historyBytes } = buildRecapPrompt(cells, { maxTurns: 8, maxBytes: 500 })
  assert.ok(prompt.startsWith(RECAP_INSTRUCTION))
  assert.ok(prompt.includes('第二问'))
  assert.ok(prompt.endsWith('只输出 JSON。'))
  assert.ok(historyBytes <= 500)
  assert.equal(buildRecapPrompt([], { maxTurns: 8, maxBytes: 500 }).prompt, '')
})

test('parser accepts the contract, rejects unknown fields, truncates overlong text', () => {
  // DV-MEM-008：契约多了 `facts`，没有 facts 时是空数组。
  assert.deepEqual(parseRecap('{"summary":"做了 A","next_action":null}'), { summary: '做了 A', nextAction: null, facts: [], truncated: false })
  assert.equal(parseRecap('```json\n{"summary":"做了 B","next_action":"跑测试"}\n```').nextAction, '跑测试')
  assert.equal(parseRecap('{"summary":"A"}').nextAction, null)
  assert.throws(() => parseRecap('{"summary":"A","extra":1}'), RecapParseError)
  assert.throws(() => parseRecap('{"summary":""}'), RecapParseError)
  assert.throws(() => parseRecap('不是 JSON'), RecapParseError)
  const long = parseRecap(JSON.stringify({ summary: 'x'.repeat(900), next_action: 'y'.repeat(300) }))
  assert.equal(long.summary.length, 700)
  assert.equal(long.nextAction.length, 200)
  assert.equal(long.truncated, true)
})

test('renderRecap omits the next-action line when absent', () => {
  assert.equal(renderRecap({ summary: '只有简报', nextAction: null }), '只有简报')
  assert.equal(renderRecap({ summary: '简报', nextAction: '下一步' }), '简报\n\n下一步：下一步')
})

/** One user prompt, one injected runtime-context message, one assistant step with tools. */
const events = [
  { type: 'system/message', data: { message: { content: [{ type: 'text', text: '系统提示' }] } } },
  { type: 'user/message', data: { source: { kind: 'user', rpcId: 'r1' }, content: [{ type: 'text', text: '帮我看看压缩' }] } },
  { type: 'user/message', data: { source: { kind: 'runtime-context', form: 'snapshot', sections: [] }, content: [{ type: 'text', text: 'Current working directory: ...' }] } },
  { type: 'assistant/message', data: { message: { content: [
    { type: 'reasoning', text: '内心独白' },
    { type: 'text', text: '我看了压缩链路。' },
    { type: 'tool-call', name: 'bash', arguments: '{}' },
  ] } } },
  { type: 'tool/result', data: { content: [{ type: 'text', text: '工具输出' }] } },
  { type: 'user/message', data: { source: { kind: 'time-context', form: 'snapshot', sections: [] }, content: [{ type: 'text', text: 'Time sampled...' }] } },
]

test('visibleCells keeps human prompts and assistant prose only', () => {
  const session = {
    surface: { nodes: events.map((_, index) => index) },
    eventAt: seq => events[seq],
  }
  const visible = visibleCells(session)
  assert.deepEqual(visible, [
    { kind: 'user', text: '帮我看看压缩' },
    { kind: 'assistant', text: '我看了压缩链路。' },
  ])
})

test('visibleCells falls back to the event log when no surface is exposed', () => {
  const visible = visibleCells({ snapshotEvents: () => events })
  assert.equal(visible.length, 2)
})

/** Fake cordis context: captures the registration, the listener, and the requests. */
function fakeCtx(reply) {
  const requests = []
  const listeners = []
  const commands = new Map()
  const disposers = []
  const stream = async function* (request) {
    requests.push(request)
    yield { type: 'text-delta', index: 0, text: reply.slice(0, 4) }
    yield { type: 'text-delta', index: 0, text: reply.slice(4) }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: reply } }
    yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  const ctx = {
    logger: { info() {}, warn() {} },
    llm: { stream },
    commands: { register: definition => { commands.set(definition.name, definition); return () => {} } },
    agents: { get: () => undefined },
    on: (type, handler) => { listeners.push({ type, handler }); return () => {} },
    // cordis 的 effect 两种写法都支持：返回清理函数，或 yield 清理函数。
    // 空闲扫描用的是后者（生成器里 yield），所以替身必须把 yield 出来的函数收好。
    effect: factory => {
      const value = factory()
      if (typeof value === 'function') { disposers.push(value); return value }
      if (value !== null && typeof value === 'object' && typeof value.next === 'function') {
        for (let step = value.next(); step.done !== true; step = value.next()) {
          if (typeof step.value === 'function') disposers.push(step.value)
        }
      }
      return () => {}
    },
  }
  return {
    ctx, requests, listeners, commands,
    /** 停掉插件注册的定时器，避免跨用例串味。 */
    dispose: () => { for (const dispose of disposers.splice(0)) { try { dispose() } catch { /* 清理失败不影响断言 */ } } },
  }
}

test('the /recap command generates, stores, and renders a recap', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx, requests, commands } = fakeCtx('{"summary":"压缩链路看过了","next_action":"等大湿定阈值"}')
  apply(ctx, { stateDir: dir, historyMaxBytes: 4_000 })
  const invocation = {
    agent: { session: {
      id: 'session-test',
      surface: { nodes: events.map((_, index) => index) },
      eventAt: seq => events[seq],
      requestHeader: () => ({ config: { provider: 'teakapi', model: 'deepseek-v4.1-flash' } }),
      snapshotEvents: () => events,
    } },
    rawInput: '',
  }
  const result = await commands.get('recap').handler(invocation)
  assert.equal(result.kind, 'success')
  assert.match(result.text, /简报 · /)
  assert.match(result.text, /压缩链路看过了/)
  assert.match(result.text, /下一步：等大湿定阈值/)
  // Isolation: one user turn, no tools, no session system prompt.
  assert.equal(requests.length, 1)
  assert.equal(requests[0].provider, 'teakapi')
  assert.equal(requests[0].model, 'deepseek-v4.1-flash')
  assert.equal(requests[0].tools, undefined)
  assert.equal(requests[0].messages.length, 1)
  assert.equal(requests[0].messages[0].role, 'user')
  assert.doesNotMatch(requests[0].messages[0].content[0].text, /系统提示/)
  assert.doesNotMatch(requests[0].messages[0].content[0].text, /工具输出|内心独白/)
  const stored = storedRecords(join(dir, 'recaps.jsonl'))
  assert.equal(stored.length, 1)
  assert.equal(stored[0].trigger, 'manual')
  assert.equal(stored[0].nextAction, '等大湿定阈值')
  assert.equal(stored[0].usage.outputTokens, 5)
  const last = await commands.get('recap').handler({ ...invocation, rawInput: 'last' })
  assert.match(last.text, /上次/)
  assert.match(last.text, /压缩链路看过了/)
  assert.equal((await commands.get('recap').handler({ ...invocation, rawInput: 'bogus' })).kind, 'error')
})

test('/recap reports an unusable model answer instead of storing it', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx, commands } = fakeCtx('我觉得还行（没有 JSON）')
  apply(ctx, { stateDir: dir })
  const result = await commands.get('recap').handler({
    agent: { session: {
      id: 'session-bad',
      surface: { nodes: [0] },
      eventAt: () => events[1],
      requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
      snapshotEvents: () => [events[1]],
    } },
    rawInput: '',
  })
  assert.equal(result.kind, 'error')
  assert.match(result.text, /没有按约定格式回答/)
})

test('the automatic schedule waits for turns, spacing, and the delay', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx, listeners } = fakeCtx('{"summary":"自动简报","next_action":null}')
  apply(ctx, { stateDir: dir, auto: true, delayMs: 60_000, minCompletedTurns: 3, minTurnsBetweenRecaps: 2 })
  const session = {
    id: 'session-auto',
    surface: { nodes: events.map((_, index) => index) },
    eventAt: seq => events[seq],
    requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
    snapshotEvents: () => events,
  }
  const emit = turn => listeners.filter(item => item.type === 'session/event').forEach(item => item.handler(session, { type: 'turn/end', data: { turn, reason: 'success' } }))
  emit(4) // seeds the clock baseline
  await new Promise(resolve => setTimeout(resolve, 5))
  assert.deepEqual(storedRecords(join(dir, 'recaps.jsonl')), [])
  emit(5)
  await new Promise(resolve => setTimeout(resolve, 5))
  assert.deepEqual(storedRecords(join(dir, 'recaps.jsonl')), [])
  const { ctx: fastCtx, listeners: fastListeners } = fakeCtx('{"summary":"延迟到点","next_action":null}')
  apply(fastCtx, { stateDir: dir, auto: true, delayMs: 0, minCompletedTurns: 3, minTurnsBetweenRecaps: 2 })
  const emitFast = turn => fastListeners.filter(item => item.type === 'session/event').forEach(item => item.handler(session, { type: 'turn/end', data: { turn, reason: 'success' } }))
  emitFast(6)
  emitFast(7)
  emitFast(8)
  const file = join(dir, 'recaps.jsonl')
  for (let attempt = 0; attempt < 100 && storedRecords(file).length === 0; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  const records = storedRecords(file)
  assert.equal(records.length, 1)
  assert.equal(records[0].trigger, 'auto')
  assert.equal(records[0].summary, '延迟到点')
})

test('deliver: inject appends the recap to the next step context', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const injected = []
  const { ctx, listeners } = fakeCtx('{"summary":"注入用的简报","next_action":"继续"}')
  ctx.agents = { get: () => ({ inject: message => injected.push(message) }) }
  apply(ctx, { stateDir: dir, auto: true, delayMs: 0, minCompletedTurns: 3, minTurnsBetweenRecaps: 2, deliver: 'inject' })
  const session = {
    id: 'session-inject',
    surface: { nodes: events.map((_, index) => index) },
    eventAt: seq => events[seq],
    requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
    snapshotEvents: () => events,
  }
  const emit = turn => listeners.filter(item => item.type === 'session/event').forEach(item => item.handler(session, { type: 'turn/end', data: { turn, reason: 'success' } }))
  emit(3)
  emit(4)
  emit(5)
  for (let attempt = 0; attempt < 100 && injected.length === 0; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.equal(injected.length, 1)
  assert.equal(injected[0].role, 'user')
  assert.equal(injected[0].source.kind, 'actmem-recap')
  assert.match(injected[0].content[0].text, /注入用的简报/)
  assert.match(injected[0].content[0].text, /下一步：继续/)
})

test('the card placement refuses a scope that would reach the Bilibili context', t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx } = fakeCtx('{}')
  assert.throws(() => apply(ctx, { stateDir: dir, card: { scope: 'shared' } }), /Bilibili context/)
  assert.throws(() => apply(ctx, { stateDir: dir, card: { scope: 'bili' } }), /Bilibili context/)
  assert.throws(() => apply(ctx, { stateDir: dir, card: { maxChars: 5000 } }), /card\.maxChars/)
  assert.throws(() => apply(ctx, { stateDir: dir, card: { enabled: 'yes' } }), /card\.enabled/)
})

test('a recap lands in the decaying card and never in the Bilibili context', async t => {
  const home = mkdtempSync(join(tmpdir(), 'actmem-recap-card-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(() => { process.env.DSH_HOME = previousHome; rmSync(home, { recursive: true, force: true }) })
  const service = createMemoryService({ stateDir: join(home, 'memory'), subject: async () => process.env.DSH_SUBJECT_ID })
  let handler
  const server = createServer((request, response) => { void handler(request, response) })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const stop = registerMemoryInternal({
    webServer: { port: server.address().port, register: route => { handler = route.handler; return () => {} } },
  }, home, service)
  t.after(() => { stop(); server.close() })

  const directory = join(home, 'actmem-recap')
  const { ctx, commands } = fakeCtx('{"summary":"把 recap 接进记忆卡了","next_action":"观察衰减"}')
  // DV-MEM-010：摘要默认重新进卡，**这里故意不传 writeSummaries**——这条测的就是
  // 默认值。11-30 的 D-a 注释说「D-a 之后默认 false，所以显式要它」，那个默认已经翻回来了；
  // 留着显式开关会让默认值再次无声漂走。
  apply(ctx, { stateDir: directory, card: { enabled: true } })
  const invocation = {
    agent: { session: {
      id: 'session-card',
      surface: { nodes: events.map((_, index) => index) },
      eventAt: seq => events[seq],
      requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
      snapshotEvents: () => events,
    } },
    rawInput: '',
  }
  const result = await commands.get('recap').handler(invocation)
  assert.equal(result.kind, 'success')
  assert.match(result.text, /已入记忆卡/)

  // The record is a private, owner-facing note: present for the owner context,
  // absent from the Bilibili context the card renders for public replies.
  const previews = await service.previews()
  assert.match(previews.qq, /把 recap 接进记忆卡了/)
  assert.doesNotMatch(previews.bili, /把 recap 接进记忆卡了/)

  const records = (await service.snapshot()).records
  const stored = records.find(record => record.text.includes('把 recap 接进记忆卡了'))
  assert.ok(stored !== undefined)
  assert.equal(stored.source, 'manual')
  // DV-MEM-005：默认 scope 已从 qq 改为 local —— 本机所有会话可见、绝不进 B 站。
  assert.equal(stored.scope, 'local')
  assert.equal(stored.platform, 'local')
  // DV-MEM-003：每条简报都要带上产生它的会话，卡片才能反查回原话
  // （`ctx.sessionQuery.readSession('<id>')`）。
  assert.equal(stored.provenance.externalId, 'session:session-card')
  assert.ok(stored.tags.includes('recap'))
  // No 'owner' tag: otherwise refreshInitialState promotes the earliest
  // owner-tagged record to 「和主人初次相遇」 — pinned, importance 100, no decay.
  assert.ok(!stored.tags.includes('owner'))
  assert.notEqual(stored.pinned, true)
  assert.notEqual(stored.firstMet, true)
  assert.notEqual(stored.isInitial, true)
  assert.equal(stored.importance, 45)
  assert.equal(stored.kind, 'event')
  assert.match(stored.title, /^归队简报 · /)
  assert.match(stored.text, /下一步：观察衰减/)
  const journal = storedRecords(join(directory, 'recaps.jsonl'))
  assert.equal(journal.length, 1)
  assert.equal(journal[0].cardStored, true)
  assert.equal(journal[0].cardReason, undefined)
})

test('a recap never takes the first-meeting slot; only manual designation fills it', async t => {
  const setup = async (tags) => {
    const home = mkdtempSync(join(tmpdir(), 'actmem-recap-slot-'))
    t.after(() => rmSync(home, { recursive: true, force: true }))
    const service = createMemoryService({ stateDir: join(home, 'memory'), subject: async () => process.env.DSH_SUBJECT_ID })
    await service.actmem.add({ scope: 'qq', text: '把归队简报接进衰减记忆卡', title: '归队简报 · 2026-11-05 03:17 · 第 11 轮', importance: 45, tags })
    const record = (await service.actmem.snapshot()).records[0]
    return { service, record }
  }

  // Even an owner-tagged record is not promoted any more: the automatic
  // designation is gone, so the slot stays empty until someone designates it.
  const owned = await setup(['recap', 'owner'])
  assert.equal(owned.record.firstMet, false)
  assert.notEqual(owned.record.pinned, true)
  assert.equal(owned.record.kind, 'event')
  assert.equal(owned.record.importance, 45)
  assert.equal((await owned.service.actmem.snapshot()).firstMet.source, '')
  const ownedPreviews = await owned.service.previews()
  assert.doesNotMatch(ownedPreviews.qq, /初次相遇/)
  assert.doesNotMatch(ownedPreviews.bili, /把归队简报接进衰减记忆卡/)

  // Manual designation still works, and clearing it takes the privilege back.
  await owned.service.action('set-first-meet', { ids: [owned.record.id] })
  const designated = (await owned.service.actmem.snapshot()).records[0]
  assert.equal(designated.firstMet, true)
  assert.equal(designated.pinned, true)
  assert.equal(designated.importance, 100)
  assert.match((await owned.service.previews()).qq, /初次相遇/)
  await owned.service.action('clear-first-meet', {})
  const cleared = (await owned.service.actmem.snapshot()).records[0]
  assert.notEqual(cleared.firstMet, true)
  assert.notEqual(cleared.pinned, true)
  assert.ok(Number(cleared.importance) <= 60)

  // A plain recap record stays a normal decaying memory, and still never
  // reaches the Bilibili context.
  const plain = await setup(['recap'])
  assert.equal(plain.record.firstMet, false)
  assert.equal(plain.record.kind, 'event')
  assert.equal(plain.record.importance, 45)
  assert.notEqual(plain.record.isInitial, true)
  assert.doesNotMatch((await plain.service.previews()).bili, /把归队简报接进衰减记忆卡/)
})

test('an unreachable memory component degrades to the JSONL store', async t => {
  const home = mkdtempSync(join(tmpdir(), 'actmem-recap-nocard-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(() => { process.env.DSH_HOME = previousHome; rmSync(home, { recursive: true, force: true }) })
  const directory = join(home, 'actmem-recap')
  const { ctx, commands } = fakeCtx('{"summary":"没有记忆卡也要能出简报","next_action":null}')
  // 这条验的是「卡的写入失败要降级、简报本身仍成功」。摘要现在默认写卡，
  // 所以不需要额外打开 writeSummaries（默认就是 true）。
  apply(ctx, { stateDir: directory, card: { enabled: true } })
  const result = await commands.get('recap').handler({
    agent: { session: {
      id: 'session-nocard',
      surface: { nodes: [0] },
      eventAt: () => events[1],
      requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
      snapshotEvents: () => [events[1]],
    } },
    rawInput: '',
  })
  assert.equal(result.kind, 'success')
  assert.match(result.text, /记忆卡未写入/)
  const record = storedRecords(join(directory, 'recaps.jsonl')).at(-1)
  assert.equal(record.cardStored, false)
  assert.match(record.cardReason, /unavailable/)
})

test('apply rejects an invalid configuration and stays inert when disabled', t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx, commands } = fakeCtx('{}')
  assert.throws(() => apply(ctx, { stateDir: dir, deliver: 'somewhere' }), TypeError)
  assert.throws(() => apply(ctx, { stateDir: dir, delayMs: -1 }), TypeError)
  const disabled = fakeCtx('{}')
  apply(disabled.ctx, { stateDir: dir, enabled: false })
  assert.equal(disabled.commands.size, 0)
  assert.equal(commands.size, 0)
})

test('a torn store line does not hide earlier records', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'recaps.jsonl'), `${JSON.stringify({ sessionId: 's1', summary: '旧简报', at: '2026-11-05T00:00:00.000Z' })}\n{"sessionId":"s1","summ`)
  const { ctx, commands } = fakeCtx('{"summary":"新简报","next_action":null}')
  apply(ctx, { stateDir: dir })
  const result = await commands.get('recap').handler({
    agent: { session: {
      id: 's1',
      surface: { nodes: [0] },
      eventAt: () => events[1],
      requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
      snapshotEvents: () => [events[1]],
    } },
    rawInput: 'last',
  })
  assert.match(result.text, /旧简报/)
})

// ───────────────────────── 临时记忆卡（DV-MEM-004） ─────────────────────────

test('temp config takes documented defaults and rejects out-of-range values', () => {
  const defaults = normalizeTempConfig()
  assert.equal(defaults.enabled, true)
  // 24 小时：覆盖「最近的对话」，而不是「刚刚说过的话」。
  assert.equal(defaults.windowMinutes, 1440)
  assert.equal(defaults.maxChars, 1500)
  assert.equal(defaults.fullEntries, 3)
  assert.equal(defaults.indexChars, 42)
  assert.equal(defaults.userMaxChars, 300)
  assert.equal(defaults.assistantHeadChars, 150)
  assert.equal(defaults.assistantTailChars, 100)
  assert.ok(Object.isFrozen(defaults))
  // 未知键忽略，不报错——patch 里留注释掉的旧键不该炸。
  assert.equal(normalizeTempConfig({ legacyKey: 1 }).windowMinutes, 1440)
  assert.throws(() => normalizeTempConfig({ windowMinutes: 0 }), /temp\.windowMinutes/)
  assert.throws(() => normalizeTempConfig({ maxChars: 50 }), /temp\.maxChars/)
  assert.throws(() => normalizeTempConfig({ maxEntries: 5 }), /temp\.maxEntries/)
  assert.throws(() => normalizeTempConfig({ userMaxChars: 1.5 }), /temp\.userMaxChars/)
  assert.throws(() => normalizeTempConfig({ fullEntries: 60 }), /temp\.fullEntries/)
  assert.throws(() => normalizeTempConfig({ indexChars: 5 }), /temp\.indexChars/)
  assert.throws(() => normalizeTempConfig({ enabled: 'yes' }), /temp\.enabled/)
})

test('composeTempEntry clips the user turn and keeps short replies intact', () => {
  const config = normalizeTempConfig()
  // 助手正文在预算内：原样保留，不重复、不加记号。
  const short = composeTempEntry({ user: '  问一句  ', assistant: '答一句' }, config)
  assert.deepEqual(short, { user: '问一句', assistant: '答一句', truncated: false })
  // 超长用户消息截到 userMaxChars（含省略号）。
  const longUser = composeTempEntry({ user: '问'.repeat(500), assistant: '' }, config)
  assert.equal(Array.from(longUser.user).length, 300)
  assert.ok(longUser.user.endsWith('…'))
  assert.equal(longUser.truncated, true)
  // 超长助手正文取头尾，中间一个省略号。
  const longReply = composeTempEntry({ user: '问', assistant: `${'头'.repeat(400)}${'尾'.repeat(400)}` }, config)
  assert.ok(longReply.assistant.startsWith('头'.repeat(150)))
  assert.ok(longReply.assistant.endsWith('尾'.repeat(100)))
  assert.equal(Array.from(longReply.assistant).length, 150 + 1 + 100)
  // 空 user 不产生条目（纯注入消息不是「主人说的话」）。
  assert.equal(composeTempEntry({ user: '   ', assistant: '答' }, config), undefined)
  // 纯工具轮：助手没正文，只写 user，仍是有效条目。
  assert.deepEqual(composeTempEntry({ user: '跑个测试', assistant: '' }, config), { user: '跑个测试', assistant: '', truncated: false })
})

test('selectTempEntries filters the window, self, recap-covered turns, and clock jumps', () => {
  const now = Date.parse('2026-11-28T02:00:00.000Z')
  const entry = (sessionId, atMs, user = '话', turn) => ({ atMs, sessionId, user, turn })
  const entries = [
    entry('session-a', now - 60_000, '话', 5),
    entry('session-b', now - 11 * 60_000, '话', 1),        // 窗口外
    entry('session-self', now - 30_000, '话', 1),          // 自己
    entry('session-recapped', now - 30_000, '话', 3),      // 第 3 轮已被 recap 覆盖
    entry('session-recapped', now - 25_000, '话', 9),      // 同一会话的第 9 轮，覆盖不到
    entry('session-future', now + 5 * 60_000, '话', 1),    // 时钟跳变，窗口外
    entry('session-empty', now - 10_000, '', 1),           // 空 user
    entry('session-newest', now - 5_000, '话', 2),
    entry('session-noturn', now - 8_000, '话'),            // 无轮次：无法证明被覆盖，保留
  ]
  const selected = selectTempEntries(entries, {
    nowMs: now,
    windowMinutes: 10,
    sessionId: 'session-self',
    // 按轮次判：session-recapped 只覆盖到第 3 轮。
    isCovered: (id, turn) => id === 'session-recapped' && turn <= 3,
  })
  assert.deepEqual(selected.map(item => item.sessionId), [
    'session-a', 'session-recapped', 'session-noturn', 'session-newest',
  ])
  // 正序：旧的在前。
  for (let index = 1; index < selected.length; index += 1) {
    assert.ok(selected[index - 1].atMs <= selected[index].atMs)
  }
})

test('a Dream, worker or orchestrator session never reaches the temporary card', () => {
  // 真实事故：AutoDream 的第一条 user 消息是演化器写给执行模型的整条指令
  // （"Use the diva-dream skill. Refine source evidence request dream_…"）。
  // 它被当成「主人最近说过的话」投给所有新会话，既污染上下文又挤掉真实对话。
  const now = Date.parse('2026-11-29T02:00:00.000Z')
  const instruction = 'Use the diva-dream skill. Refine source evidence request dream_c7c7a641-17ab-4242-84fe-1c9910b377a0.'
  const entries = [
    { atMs: now - 60_000, sessionId: 'session-human', user: '刚才我们做了啥', turn: 1 },
    { atMs: now - 50_000, sessionId: 'dream-f45a3946-4a6c-4a00-a644-93e6b9fd4993', user: instruction, turn: 1 },
    { atMs: now - 40_000, sessionId: 'worker-7c1eaa0f-0000-4000-8000-000000000001', user: '跑测试', turn: 2 },
    { atMs: now - 30_000, sessionId: 'orchestrator-9b2d4c00-0000-4000-8000-000000000002', user: '路由', turn: 1 },
  ]
  const selected = selectTempEntries(entries, {
    nowMs: now, windowMinutes: 60, sessionId: 'session-reader', isCovered: () => false,
  })
  // 只剩真正的人话；三种内部会话一条都不许出现。
  assert.deepEqual(selected.map(item => item.sessionId), ['session-human'])
  assert.ok(!selected.some(item => item.user.includes('diva-dream')))
})

test('isInternalSessionId names exactly the automation prefixes', () => {
  for (const id of ['dream-abc', 'worker-abc', 'orchestrator-abc']) assert.equal(isInternalSessionId(id), true, id)
  for (const id of ['session-abc', '', 'somedream-abc', 'dreamish', undefined, null]) assert.equal(isInternalSessionId(id), false, String(id))
})

test('a legacy Dream row already on disk is dropped, not left poisoning readers', () => {
  // 修好之前已经写进账本的行（这里直接写文件模拟历史数据），读侧要挡住；
  // 下一次 append 要顺手把它从盘上清掉，否则它会永远躺在池子里。
  const dir = mkdtempSync(join(tmpdir(), 'temp-ledger-'))
  const store = createTempStore(dir)
  const config = normalizeTempConfig({ windowMinutes: 600, maxEntries: 200 })
  const now = Date.now()
  writeFileSync(store.file, [
    { atMs: now - 1000, sessionId: 'dream-legacy-0001', turn: 1, user: 'Use the diva-dream skill.' },
    { atMs: now - 900, sessionId: 'session-real', turn: 1, user: '真的话' },
  ].map(item => `${JSON.stringify(item)}\n`).join(''), 'utf8')

  assert.equal(store.read().length, 2, 'both rows are on disk before the fix runs')
  // 读侧：内部会话不出现。
  const selected = selectTempEntries(store.read(), { nowMs: now, windowMinutes: 600, sessionId: 'session-x' })
  assert.deepEqual(selected.map(item => item.sessionId), ['session-real'])
  // 下一次写入把它从盘上清掉。
  store.append({ atMs: now, sessionId: 'session-real', turn: 2, user: '第二句' }, config)
  assert.deepEqual(store.read().map(item => item.sessionId), ['session-real', 'session-real'])
})

test('renderTempBlock layers full entries over an index so nothing is dropped silently', () => {
  const config = normalizeTempConfig({ maxChars: 900, fullEntries: 2, assistantHeadChars: 0, assistantTailChars: 0 })
  const now = Date.parse('2026-11-28T02:00:00.000Z')
  const make = (index) => ({
    atMs: now + index * 60_000,
    sessionId: `session-${String(index).padStart(8, '0')}`,
    turn: index,
    user: `第${index}句话的内容`,
    assistant: '',
  })

  // 一条就够：有全文抬头，且助手为空时不出现「你：」行。
  const one = renderTempBlock([make(1)], config)
  assert.ok(one.startsWith(TEMP_INTRO))
  assert.match(one, /主人：第1句话的内容/)
  assert.doesNotMatch(one, /你：/)
  assert.equal(renderTempBlock([], config), '')

  // 十二条：最近 2 条全文，其余索引，且总长守住预算。
  const many = Array.from({ length: 12 }, (_, index) => make(index))
  const layered = renderTempBlock(many, config)
  assert.ok(layered.length <= 900, `budget: ${layered.length}`)
  assert.ok(layered.includes(TEMP_INTRO), '应该有全文区抬头')
  assert.ok(layered.includes(TEMP_INDEX_INTRO), '应该有索引区抬头')
  // 最新的两条是全文。
  assert.match(layered, /第11句话的内容/)
  assert.match(layered, /第10句话的内容/)
  // 老条目以索引行出现，带短 sessionId 与轮次。
  assert.match(layered, /- \d\d:\d\d · 00000000 · 第 0 轮 · 主人：第0句话的内容/)
  // 索引行绝不出现「记不清了」——那是真的遗忘，这里的索引是「查得到」。
  assert.doesNotMatch(layered, /记不清了/)
  // 分层的第一保证：这十二条一条都没丢，全在输出里。
  for (let index = 0; index < 12; index += 1) {
    assert.ok(layered.includes(`第${index}句话的内容`), `第${index}轮不该丢`)
  }
  // 预算紧到装不下时，才出现「还有 N 轮」。
  const cramped = renderTempBlock(many, normalizeTempConfig({ maxChars: 420, fullEntries: 1, indexChars: 42 }))
  assert.ok(cramped.length <= 420, `cramped budget: ${cramped.length}`)
  assert.match(cramped, /…（还有 \d+ 轮）/)
})

test('the temp provider freezes only after it has content, so an early session still catches up', () => {
  const warnings = []
  let reads = 0
  let payload = ''
  const provider = createTempProvider({
    read: () => { reads += 1; return payload },
    sessionIdOf: agent => agent?.session?.id,
    warn: message => warnings.push(message),
  })
  const a = { session: { id: 'session-a' } }
  // 开的时候别的会话还没说话：空结果**不冻结**，否则这个会话永远看不到后来发生的事。
  assert.equal(provider.text(a), '')
  assert.equal(provider.size, 0)
  payload = '【临时】第一批'
  // 下一轮拿到内容并冻住——这是该会话唯一一次前缀变化。
  assert.equal(provider.text(a), '【临时】第一批')
  assert.equal(provider.size, 1)
  const readsAfterFreeze = reads
  payload = '【临时】第二批'
  // 冻住之后不再变：前缀稳定，别人再说话也不影响这个会话。
  assert.equal(provider.text(a), '【临时】第一批')
  assert.equal(reads, readsAfterFreeze)
  // 另一个会话有自己的那份。
  assert.equal(provider.text({ session: { id: 'session-b' } }), '【临时】第二批')
  assert.equal(provider.size, 2)
  provider.forget('session-a')
  assert.equal(provider.text(a), '【临时】第二批')
  // 没有 agent / 没有 id 时不冻结也不报错。
  assert.equal(provider.text(undefined), '')
  assert.equal(provider.text({}), '')
  // 读取抛错时降级为空，且不冻结——下一轮还能恢复。
  const failing = createTempProvider({
    read: () => { throw new Error('账本损坏') },
    sessionIdOf: agent => agent?.session?.id,
    warn: message => warnings.push(message),
  })
  assert.equal(failing.text(a), '')
  assert.equal(failing.size, 0)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /账本损坏/)
})

test('subagent sessions neither fill nor read the temporary card', () => {
  assert.equal(isSubagentSession({ header: { origin: 'subagent' } }), true)
  assert.equal(isSubagentSession({ header: { delegationDepth: 2 } }), true)
  assert.equal(isSubagentSession({ header: { delegationDepth: 0, agentPreset: 'standard' } }), false)
  assert.equal(isSubagentSession(undefined), false)
  const provider = createTempProvider({
    read: () => '【临时】不该被看到',
    sessionIdOf: agent => agent?.session?.id,
    allow: agent => !isSubagentSession(agent?.session),
  })
  assert.equal(provider.text({ session: { id: 'session-child', header: { origin: 'subagent' } } }), '')
  assert.equal(provider.text({ session: { id: 'session-top', header: { agentPreset: 'standard' } } }), '【临时】不该被看到')
})

test('the temp store appends, tolerates torn lines, and compacts past its bound', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-temp-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createTempStore(dir)
  const config = normalizeTempConfig({ maxEntries: 10, windowMinutes: 10 })
  const now = Date.parse('2026-11-28T02:00:00.000Z')
  for (let index = 0; index < 9; index += 1) {
    store.append({ atMs: now + index * 1000, sessionId: `session-${index}`, user: `第${index}句`, assistant: '' }, config)
  }
  assert.equal(store.read().length, 9)
  // 撕裂行：不能遮住之前的好行。
  appendFileSync(store.file, '{"atMs":1,"sess')
  assert.equal(store.read().length, 9)
  // 越过 maxEntries：压实只留窗口内的，再追加新的一条。
  store.append({ atMs: now + 9_000, sessionId: 'session-9', user: '第9句', assistant: '' }, config)
  const kept = store.read()
  assert.ok(kept.length <= 10)
  assert.equal(kept.at(-1).sessionId, 'session-9')
  // 窗口外的老条目在压实里被丢掉。
  const stale = createTempStore(dir)
  stale.append({ atMs: now - 60 * 60_000, sessionId: 'session-old', user: '很久以前', assistant: '' }, config)
  assert.equal(stale.read().some(item => item.sessionId === 'session-old'), true)
})

test('apply registers actmem:temp as frozen runtime context and honours the switch', t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-temp-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const contexts = []
  const { ctx, listeners } = fakeCtx('{}')
  ctx.inject = (deps, run) => {
    assert.deepEqual(deps, ['systemPrompt'])
    run({ systemPrompt: { context: context => { contexts.push(context); return () => {} } } })
    return { dispose: async () => {} }
  }
  apply(ctx, { stateDir: dir, auto: false })
  assert.equal(contexts.length, 1)
  assert.equal(contexts[0].name, TEMP_CONTEXT_NAME)
  assert.equal(contexts[0].order, TEMP_CONTEXT_ORDER)
  assert.equal(contexts[0].interpolate, false)
  assert.equal(typeof contexts[0].text, 'function')

  // 关掉之后不再注册，也不写任何条目。
  const offContexts = []
  const off = fakeCtx('{}')
  off.ctx.inject = (deps, run) => { run({ systemPrompt: { context: context => { offContexts.push(context); return () => {} } } }); return { dispose: async () => {} } }
  apply(off.ctx, { stateDir: dir, auto: false, temp: { enabled: false } })
  assert.equal(offContexts.length, 0)
})

test('a recap covers only its own turns, so later turns re-enter the temporary card', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-temp-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx, commands, listeners } = fakeCtx('{"summary":"这一轮进了卡","next_action":null}')
  ctx.inject = () => ({ dispose: async () => {} })
  apply(ctx, { stateDir: dir, auto: true, delayMs: 0, minCompletedTurns: 3, minTurnsBetweenRecaps: 2 })

  const session = {
    id: 'session-short',
    header: { agentPreset: 'standard', delegationDepth: 0 },
    surface: { nodes: events.map((_, index) => index) },
    eventAt: seq => events[seq],
    requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
    snapshotEvents: () => events,
  }
  const emit = turn => listeners.filter(item => item.type === 'session/event').forEach(item => item.handler(session, { type: 'turn/end', data: { turn, reason: 'success' } }))
  const tempFile = join(dir, 'temp.jsonl')

  emit(1)
  const after1 = storedRecords(tempFile)
  assert.equal(after1.length, 1)
  assert.equal(after1[0].sessionId, 'session-short')
  assert.equal(after1[0].user, '帮我看看压缩')
  assert.equal(after1[0].assistant, '我看了压缩链路。')
  // 第 2 轮会再写一条（连续性看的是「最近发生了什么」，不是每会话一条）。
  emit(2)
  assert.equal(storedRecords(tempFile).length, 2)

  // recap 发生在第 2 轮之后：它只覆盖到第 2 轮。
  const recapped = await commands.get('recap').handler({ agent: { session }, rawInput: '' })
  assert.equal(recapped.kind, 'success')
  assert.equal(storedRecords(join(dir, 'recaps.jsonl')).length, 1)

  // 第 3 轮**没有**被 recap 覆盖，必须重新进池子——否则它就彻底没人管了。
  emit(3)
  const after3 = storedRecords(tempFile)
  assert.equal(after3.length, 3, 'turns past the recap must keep filling the temporary card')
  assert.equal(after3.at(-1).turn, 3)
})

test('restart seeding skips covered turns and subagents but keeps uncovered ones', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-temp-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  // 账本里已经有一个 recap 到第 2 轮的会话——模拟重启。
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'recaps.jsonl'), `${JSON.stringify({ at: '2026-11-28T00:00:00.000Z', sessionId: 'session-done', turn: 2, summary: '旧简报' })}\n`)
  const { ctx, listeners } = fakeCtx('{}')
  ctx.inject = () => ({ dispose: async () => {} })
  apply(ctx, { stateDir: dir, auto: false })
  const base = {
    header: { agentPreset: 'standard', delegationDepth: 0 },
    surface: { nodes: events.map((_, index) => index) },
    eventAt: seq => events[seq],
    snapshotEvents: () => events,
    requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
  }
  const emit = (session, turn) => listeners.filter(item => item.type === 'session/event').forEach(item => item.handler(session, { type: 'turn/end', data: { turn, reason: 'success' } }))
  const tempFile = join(dir, 'temp.jsonl')
  // 第 2 轮已被 recap 覆盖：不重复记。
  emit({ ...base, id: 'session-done' }, 2)
  assert.deepEqual(storedRecords(tempFile), [])
  // 子 agent 永远不记。
  emit({ ...base, id: 'session-child', header: { origin: 'subagent' } }, 2)
  assert.deepEqual(storedRecords(tempFile), [])
  // 同一个会话的第 3 轮没被覆盖：重启后的播种不能把它一起挡掉。
  emit({ ...base, id: 'session-done' }, 3)
  assert.equal(storedRecords(tempFile).length, 1)
  assert.equal(storedRecords(tempFile)[0].turn, 3)
  emit({ ...base, id: 'session-fresh' }, 1)
  assert.equal(storedRecords(tempFile).length, 2)
})

test('shortSessionId keeps eight distinguishing characters and drops the prefix', () => {
  assert.equal(shortSessionId('session-588a64b4-2a89-4c47-a320-2e2df700676e'), '588a64b4')
  assert.equal(shortSessionId('orchestrator-5e3d5345c27e7358f5c6664d6195f495'), '5e3d5345')
  assert.equal(shortSessionId('dream-f3767c0b-5885-4271'), 'f3767c0b')
  assert.equal(shortSessionId('worker-d75d5050c0b7ab4e'), 'd75d5050')
  // 无已知前缀：取前 8 位。
  assert.equal(shortSessionId('abcdefghijkl'), 'abcdefgh')
  assert.equal(shortSessionId(''), '')
  assert.equal(shortSessionId(undefined), '')
})

test('a covered turn is filtered out while uncovered turns in the same session survive', () => {
  const now = Date.parse('2026-11-28T02:00:00.000Z')
  const at = offset => now - offset * 60_000
  const entries = [
    { atMs: at(50), sessionId: 'session-x', turn: 11, user: '被 recap 吃掉的第 11 轮' },
    { atMs: at(40), sessionId: 'session-x', turn: 12, user: 'recap 之后的第 12 轮' },
    { atMs: at(30), sessionId: 'session-x', turn: 13, user: 'recap 之后的第 13 轮' },
    { atMs: at(20), sessionId: 'session-y', turn: 5, user: '别的会话第 5 轮' },
  ]
  const selected = selectTempEntries(entries, {
    nowMs: now,
    windowMinutes: 1440,
    sessionId: 'session-self',
    // session-x 被 recap 到第 11 轮；session-y 从未 recap。
    isCovered: (id, turn) => id === 'session-x' && turn <= 11,
  })
  assert.deepEqual(selected.map(item => item.turn), [12, 13, 5])
  assert.ok(!selected.some(item => item.user.includes('第 11 轮')))
})

test('the index layer keeps every entry reachable under a tight budget', () => {
  const config = normalizeTempConfig({ maxChars: 700, fullEntries: 1, indexChars: 20 })
  const now = Date.parse('2026-11-28T02:00:00.000Z')
  const many = Array.from({ length: 40 }, (_, index) => ({
    atMs: now + index * 60_000,
    sessionId: `session-${String(index).padStart(8, 'a')}`,
    turn: index + 1,
    user: `第${index + 1}轮说了什么`,
    assistant: '',
  }))
  const text = renderTempBlock(many, config)
  assert.ok(text.length <= 700, `budget: ${text.length}`)
  // 最新一轮必须能读全文，老的有索引。
  assert.match(text, /第40轮说了什么/)
  assert.ok(text.includes(TEMP_INDEX_INTRO))
  const indexLines = text.split('\n').filter(line => /^- \d\d:\d\d · [0-9a-z]{8} · 第 \d+ 轮/.test(line))
  assert.ok(indexLines.length > 5, `index lines: ${indexLines.length}`)
  // 遗漏要显式说明，不能假装全都给了。
  assert.match(text, /…（还有 \d+ 轮）/)
})

test('an empty full tier still renders the index tier alone', () => {
  const config = normalizeTempConfig({ maxChars: 600, fullEntries: 0, indexChars: 30 })
  const now = Date.parse('2026-11-28T02:00:00.000Z')
  const entries = [
    { atMs: now - 60_000, sessionId: 'session-aaaa1111', turn: 1, user: '第一句', assistant: '' },
    { atMs: now - 30_000, sessionId: 'session-bbbb2222', turn: 2, user: '第二句', assistant: '' },
  ]
  const text = renderTempBlock(entries, config)
  assert.ok(!text.includes(TEMP_INTRO), '没有全文时不该出现全文抬头')
  assert.ok(text.startsWith(TEMP_INDEX_INTRO))
  assert.match(text, /aaaa1111 · 第 1 轮 · 主人：第一句/)
  assert.match(text, /bbbb2222 · 第 2 轮 · 主人：第二句/)
})

// ── DV-MEM-005：简报必须落在「本机」而不是 QQ 板块 ──────────────────────────
// 旧默认 `qq` 的后果：qq 记录只有在拿到 QQ 会话 key 时才可见，而
// cardPromptConversationKey 只能反查 surfcore 的 sessions.json，
// 于是简报一直写进卡里、绝大多数会话却读不到（memory-card-prompt-qq.md 长期 0 字节）。
test('a recap card entry defaults to the local scope, not the QQ board', () => {
  assert.equal(DEFAULTS.card.scope, 'local',
    'local = visible to every local session and never to Bilibili; qq would hide it from keyless sessions')
})

test('a recap accepts local and qq but still refuses the leaking scopes', () => {
  const card = { enabled: true, writeSummaries: false, maxFacts: 5, factImportance: 60, importance: 45, tags: ['recap'], maxChars: 600, timeoutMs: 15_000 }
  assert.doesNotThrow(() => normalizeCardConfig({ ...card, scope: 'local' }))
  assert.doesNotThrow(() => normalizeCardConfig({ ...card, scope: 'qq' }))
  for (const leaking of ['shared', 'bili']) {
    assert.throws(
      () => normalizeCardConfig({ ...card, scope: leaking }),
      /card\.scope must be "local" or "qq"/,
      `${leaking} reaches the Bilibili context and must stay refused`,
    )
  }
})

// ── 空闲扫描 / 内部会话过滤（DV-MEM-011）────────────────────────────────────
// 自动简报原先只在 `turn/end` 那一刻看表：门槛要 30 分钟，而一段话常常十几分钟
// 就说完，之后不再有 turn/end，那份简报永远不会生成（2026-12-02 实测：一段 27 轮
// 的会话产出 0 份）。这里把「时间到了」也变成触发点。

/** 带真实可见对话与 turn/end 的会话，供扫描用（`latestTurn` 读 snapshotEvents）。 */
function liveSession(id, turns, header = undefined) {
  const log = []
  for (const cell of cells) {
    log.push(cell.kind === 'user'
      ? { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: cell.text }] } }
      : { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: cell.text }] } } })
  }
  for (const turn of turns) log.push({ type: 'turn/end', data: { turn, reason: 'success' } })
  return {
    id,
    header,
    surface: { nodes: log.map((_, index) => index) },
    eventAt: seq => log[seq],
    requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
    snapshotEvents: () => log,
  }
}

const emitTurn = (listeners, session, turn) => listeners
  .filter(item => item.type === 'session/event')
  .forEach(item => item.handler(session, { type: 'turn/end', data: { turn, reason: 'success' } }))

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

test('an idle session gets a recap without waiting for another turn', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-idle-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx, listeners, dispose } = fakeCtx('{"summary":"空闲补一份","next_action":null}')
  t.after(dispose)
  apply(ctx, { stateDir: dir, auto: true, delayMs: 20, sweepIntervalMs: 5, minCompletedTurns: 3, minTurnsBetweenRecaps: 2 })

  const session = liveSession('session-idle', [4, 5, 6])
  emitTurn(listeners, session, 4) // 播种基线
  emitTurn(listeners, session, 5)
  emitTurn(listeners, session, 6)
  const file = join(dir, 'recaps.jsonl')
  assert.deepEqual(storedRecords(file), [], 'turn 路径被时间门槛挡住')

  await sleep(80)
  const records = storedRecords(file)
  assert.equal(records.length, 1, '空闲扫描应该补上一份')
  assert.equal(records[0].trigger, 'auto')
  assert.equal(records[0].summary, '空闲补一份')

  await sleep(60)
  assert.equal(storedRecords(file).length, 1, '补完之后轮次门槛挡住重复触发')
})

test('the idle sweep does not fire while a conversation is still active', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-busy-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx, listeners, dispose } = fakeCtx('{"summary":"不该出现","next_action":null}')
  t.after(dispose)
  apply(ctx, { stateDir: dir, auto: true, delayMs: 60_000, sweepIntervalMs: 5, minCompletedTurns: 3, minTurnsBetweenRecaps: 2 })

  const session = liveSession('session-busy', [4, 5, 6])
  emitTurn(listeners, session, 4)
  emitTurn(listeners, session, 5)
  emitTurn(listeners, session, 6)
  await sleep(60)
  assert.deepEqual(storedRecords(join(dir, 'recaps.jsonl')), [], '还没到 delayMs 就不该扫出简报')
})

test('internal and subagent sessions never produce a recap', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-internal-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx, listeners, dispose } = fakeCtx('{"summary":"不该进卡","next_action":null}')
  t.after(dispose)
  apply(ctx, { stateDir: dir, auto: true, delayMs: 0, sweepIntervalMs: 5, minCompletedTurns: 3, minTurnsBetweenRecaps: 2 })

  // Dream / 执行器 / 路由器：第一条「用户消息」是演化器写给执行模型的指令，不是人话。
  for (const id of ['dream-abc123', 'worker-abc123', 'orchestrator-abc123']) {
    const internal = liveSession(id, [1, 2, 3, 4])
    for (const turn of [1, 2, 3, 4]) emitTurn(listeners, internal, turn)
  }
  const subagent = liveSession('session-sub', [1, 2, 3, 4], { origin: 'subagent', delegationDepth: 1 })
  for (const turn of [1, 2, 3, 4]) emitTurn(listeners, subagent, turn)

  await sleep(60)
  assert.deepEqual(storedRecords(join(dir, 'recaps.jsonl')), [], '内部会话与子 agent 都不该写简报')
})

test('a failed idle attempt is throttled instead of hammering the model every tick', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-throttle-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx, listeners, requests, dispose } = fakeCtx('这不是 JSON')
  t.after(dispose)
  apply(ctx, { stateDir: dir, auto: true, delayMs: 100, sweepIntervalMs: 5, minCompletedTurns: 3, minTurnsBetweenRecaps: 2 })

  const session = liveSession('session-fail', [4, 5, 6])
  emitTurn(listeners, session, 4)
  emitTurn(listeners, session, 5)
  emitTurn(listeners, session, 6)

  await sleep(130)
  assert.equal(requests.length, 1, '第一次尝试失败后应该只调用一次模型')
  await sleep(40)
  assert.equal(requests.length, 1, 'delayMs 内不重试（扫描每 5ms 一次，若没节流这里会涨到 8 次）')
})
