import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import test, { after } from 'node:test'

import { createMemoryService } from '../plugins/memory/src/service.mjs'
import { registerMemoryInternal } from '../plugins/memory/src/internal.mjs'

import { EXCERPT_MARKER, OMITTED_HISTORY, PENDING_LABEL, recapHistory, recentExchanges, recentToolLines } from '../plugins/dsh-actmem-recap/src/history.mjs'
import { CardParseError, parseCard, POINT_TOTAL_MAX } from '../plugins/dsh-actmem-recap/src/parse.mjs'
import { buildCardPrompt, CARD_INSTRUCTION } from '../plugins/dsh-actmem-recap/src/prompt.mjs'
import { mintEntryId, renderEntryBody } from '../plugins/dsh-actmem-recap/src/entry.mjs'
import { apply, DEFAULTS, isInternalSessionId, isSubagentSession, normalizeCardConfig, normalizeRoomsConfig, thisTurnExchange, visibleCells } from '../plugins/dsh-actmem-recap/src/index.mjs'
import { loadRoomTable, normalizeRoomName, noteRoom, roomPromptLines, saveRoomTable } from '../plugins/dsh-actmem-recap/src/rooms.mjs'
import { appendRawExchange, rawPath } from '../plugins/dsh-actmem-recap/src/raw.mjs'

// Card writes go over component IPC, so the file keeps DSH_HOME inside a sandbox:
// a test run must never append to a live memory card.
process.env.DSH_SUBJECT_ID ??= 'subject_00000000-0000-4000-8000-000000000001'
const SANDBOX_HOME = mkdtempSync(join(tmpdir(), 'actmem-recap-home-'))
process.env.DSH_HOME = SANDBOX_HOME
after(() => rmSync(SANDBOX_HOME, { recursive: true, force: true }))

/** Stored JSONL lines, tolerant of a file that does not exist yet. */
function jsonl(file) {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').trim().split('\n').filter(line => line.length > 0).map(line => JSON.parse(line))
}

/** Wait until `predicate()` is true, or fail the test with a clear message. */
async function waitFor(predicate, label, attempts = 200) {
  for (let index = 0; index < attempts; index += 1) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  assert.fail(`timed out waiting for ${label}`)
}

/** Chronological visible cells for a two-exchange conversation. */
const cells = [
  { kind: 'user', text: '第一问' },
  { kind: 'assistant', text: '答一' },
  { kind: 'user', text: '第二问' },
  { kind: 'assistant', text: '答二' },
]

/** 一轮完整问答 + 一轮被打断：raw 必须各记各的，不能拿上一轮顶替。 */
const abortedTurnEvents = [
  { type: 'turn/start', data: { turn: 3 } },
  { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '上一轮' }] } },
  { type: 'assistant/message', data: { turn: 3, message: { content: [{ type: 'text', text: '上一轮回答' }] } } },
  { type: 'turn/end', data: { turn: 3, reason: { kind: 'completed' } } },
  { type: 'turn/start', data: { turn: 4 } },
  { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '打断的话' }] } },
  { type: 'assistant/message', data: { turn: 4, interrupted: true, message: { content: [{ type: 'text', text: '半截回复' }] } } },
]

test('thisTurnExchange takes its own turn even when the reply was interrupted', () => {
  const exchange = thisTurnExchange({ snapshotEvents: () => abortedTurnEvents }, 4)
  assert.equal(exchange.user, '打断的话')
  assert.equal(exchange.assistant, '半截回复')
  assert.equal(exchange.interrupted, true)
  assert.equal(exchange.exact, true)

  // 没有 turn/start 的旧日志 / 测试替身退回「最近一轮完整问答」。
  const legacy = thisTurnExchange({ snapshotEvents: () => events }, 9)
  assert.equal(legacy.user, '帮我看看记忆卡')
  assert.equal(legacy.exact, false)
})

// ── 历史与可见单元 ─────────────────────────────────────────────────────────

test('history keeps at most maxTurns answered exchanges and one pending request', () => {
  const history = recapHistory([...cells, { kind: 'user', text: '第三问' }], { maxTurns: 1, maxBytes: 10_000 })
  assert.match(history, /第二问/)
  assert.match(history, /答二/)
  assert.ok(history.includes(`${PENDING_LABEL}: 第三问`))
  assert.doesNotMatch(history, /第一问/)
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

test('tool lines come from the newest tool cells, in chronological order', () => {
  const lines = recentToolLines([
    { kind: 'user', text: '问' },
    { kind: 'tool', text: '工具 pwsh: command=npm test' },
    { kind: 'assistant', text: '答' },
    { kind: 'tool', text: '工具 read: file_path=a.mjs' },
  ], 2)
  assert.deepEqual(lines, ['- 工具 pwsh: command=npm test', '- 工具 read: file_path=a.mjs'])
  assert.deepEqual(recentToolLines([], 3), [])
})

/** One user prompt, one injected runtime context, one assistant step with tools. */
const events = [
  { type: 'system/message', data: { message: { content: [{ type: 'text', text: '系统提示' }] } } },
  { type: 'user/message', data: { source: { kind: 'user', rpcId: 'r1' }, content: [{ type: 'text', text: '帮我看看记忆卡' }] } },
  { type: 'user/message', data: { source: { kind: 'runtime-context', form: 'snapshot', sections: [] }, content: [{ type: 'text', text: 'Current working directory: ...' }] } },
  { type: 'tool/call', data: { name: 'pwsh', arguments: '{"command":"npm test"}' } },
  { type: 'assistant/message', data: { message: { content: [
    { type: 'reasoning', text: '内心独白' },
    { type: 'text', text: '我把记忆卡链路看了一遍。' },
  ] } } },
  { type: 'tool/result', data: { content: [{ type: 'text', text: '工具输出' }] } },
]

test('visibleCells keeps human prompts, assistant prose and tool calls', () => {
  // 真实 surface 只有消息事件（tool/call 不是 surface 节点），工具行要从事件日志补。
  const nodes = events.map((event, index) => (event.type === 'tool/call' ? -1 : index)).filter(index => index >= 0)
  const session = {
    surface: { nodes },
    eventAt: seq => events[seq],
    snapshotEvents: () => events,
  }
  const visible = visibleCells(session)
  assert.deepEqual(visible.filter(cell => cell.kind !== 'tool'), [
    { kind: 'user', text: '帮我看看记忆卡' },
    { kind: 'assistant', text: '我把记忆卡链路看了一遍。' },
  ])
  assert.deepEqual(visible.filter(cell => cell.kind === 'tool'), [
    { kind: 'tool', text: '工具 pwsh: command=npm test' },
  ])
})

test('visibleCells falls back to the event log and still drops tool output', () => {
  const visible = visibleCells({ snapshotEvents: () => events })
  assert.equal(visible.length, 3)
  assert.ok(!visible.some(cell => cell.text.includes('工具输出')))
})

// ── 解析与成形 ─────────────────────────────────────────────────────────────

const VALID = JSON.stringify({
  room: '记忆卡',
  gist: '把每轮卡接进 ActMem，宫殿条目先落账本再写卡',
  topic: '决定',
  points: { who: '卡里只存摘要', did: '改了 card-engine', said: '先宫殿后卡', saw: 'README 第 3 行', fact: '归档 project 现在是房间名', meaning: '指针比检索可靠' },
  tools: ['pwsh: npm test', 'read: card-engine.mjs'],
})

test('parseCard reads the two-layer contract', () => {
  const card = parseCard(VALID)
  assert.equal(card.room, '记忆卡')
  assert.equal(card.topic, '决定')
  assert.match(card.gist, /接进 ActMem/)
  assert.equal(card.points.who, '卡里只存摘要')
  assert.deepEqual(card.tools, ['pwsh: npm test', 'read: card-engine.mjs'])
  assert.equal(card.truncated, false)
})

test('parseCard requires a gist and tolerates everything else', () => {
  assert.throws(() => parseCard('{"room":"记忆卡"}'), CardParseError)
  assert.throws(() => parseCard('{"gist":"  "}'), CardParseError)
  assert.throws(() => parseCard('不是 JSON'), CardParseError)
  assert.throws(() => parseCard(''), CardParseError)
  // 未知字段不拒：模型多写一个键，不该让整条卡作废。
  const extra = parseCard('{"gist":"摘要","extra":1}')
  assert.equal(extra.gist, '摘要')
  assert.equal(extra.topic, '日常')
  assert.equal(extra.room, '')
})

test('parseCard normalises the room and accepts points as an array', () => {
  const card = parseCard(JSON.stringify({
    room: '【记忆卡】',
    gist: '摘要',
    points: [{ kind: 'who', text: '原话' }, { kind: 'did', text: '动作' }],
  }))
  assert.equal(card.room, '记忆卡')
  assert.equal(card.points.who, '原话')
  assert.equal(card.points.did, '动作')
  assert.equal(card.points.said, '')
})

test('parseCard caps every field and the total, keeping the original words', () => {
  const card = parseCard(JSON.stringify({
    gist: 'g'.repeat(400),
    points: {
      who: 'w'.repeat(3_000),
      saw: 's'.repeat(3_000),
      did: 'd'.repeat(3_000),
      fact: 'f'.repeat(3_000),
      said: 'a'.repeat(3_000),
      meaning: 'm'.repeat(3_000),
    },
  }))
  assert.ok(card.gist.length <= 120)
  const total = Object.values(card.points).reduce((sum, value) => sum + value.length, 0)
  assert.ok(total <= POINT_TOTAL_MAX + 6, `total ${total}`)
  // 原话与证据先保住：最先被裁掉的是「意义」。
  assert.ok(card.points.who.length > 1_000)
  assert.equal(card.truncated, true)
})

test('parseCard caps the tool list', () => {
  const card = parseCard(JSON.stringify({
    gist: '摘要',
    tools: Array.from({ length: 20 }, (_, index) => `tool-${index}`),
  }))
  assert.equal(card.tools.length, 8)
})

test('prompt carries the room table, the transcript and the JSON contract', () => {
  const { prompt, historyBytes } = buildCardPrompt(cells, { roomLines: ['- 记忆卡 · 12 张 · 最近 12-11'], maxTurns: 2, maxBytes: 4_000 })
  assert.ok(prompt.includes(CARD_INSTRUCTION.slice(0, 40)))
  assert.ok(prompt.includes('- 记忆卡 · 12 张 · 最近 12-11'))
  assert.ok(prompt.includes('第二问'))
  assert.ok(prompt.endsWith('只输出 JSON。'))
  assert.ok(historyBytes > 0)
  assert.equal(buildCardPrompt([], { maxBytes: 500 }).prompt, '')
})

test('entry ids are stable, short, and distinct per turn', () => {
  const first = mintEntryId('session-abc', 7)
  assert.equal(first, mintEntryId('session-abc', 7))
  assert.equal(first.length, 6)
  assert.match(first, /^[0-9a-z]{6}$/)
  assert.notEqual(first, mintEntryId('session-abc', 8))
  assert.notEqual(first, mintEntryId('session-abd', 7))
})

test('the entry body is literal-first and skips empty fields', () => {
  const body = renderEntryBody({
    room: '记忆卡',
    points: { who: '原话照抄', said: '', saw: 'src/card-engine.mjs:1549 报错 ENOENT' },
    tools: ['pwsh: npm test'],
    at: new Date('2026-12-11T07:20:00+08:00'),
    turn: 17,
    sessionId: 'session-abc',
  })
  assert.match(body, /^\[记忆卡\] 12-11 07:20 · 第 17 轮 · session-abc\n/)
  assert.match(body, /他说：原话照抄/)
  assert.doesNotMatch(body, /我说：/)
  assert.match(body, /我见：src\/card-engine\.mjs:1549/)
  assert.match(body, /工具：\n- pwsh: npm test/)
})

// ── 原始账本 ───────────────────────────────────────────────────────────────

test('the raw ledger appends whole exchanges month by month, never truncated', t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-raw-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const long = '长'.repeat(5_000)
  const file = appendRawExchange({ stateDir: dir, atMs: new Date('2026-12-11T07:20:00+08:00').getTime(), sessionId: 'session-raw', turn: 3, user: long, assistant: '好' })
  assert.equal(file, rawPath(dir, new Date('2026-12-11T07:20:00+08:00').getTime()))
  const first = jsonl(file)
  assert.equal(first.length, 1)
  assert.equal(first[0].user.length, 5_000)
  assert.equal(first[0].turn, 3)
  // 撕裂的末行（没有换行）不该吞掉下一条。
  writeFileSync(file, readFileSync(file, 'utf8').replace(/\n$/, ''), 'utf8')
  appendRawExchange({ stateDir: dir, atMs: new Date('2026-12-11T07:21:00+08:00').getTime(), sessionId: 'session-raw', turn: 4, user: '第二句', assistant: '好' })
  assert.equal(jsonl(file).length, 2)
  // 跨月切文件。
  const next = appendRawExchange({ stateDir: dir, atMs: new Date('2027-01-02T10:00:00+08:00').getTime(), sessionId: 'session-raw', turn: 5, user: '下个月', assistant: '' })
  assert.notEqual(next, file)
  assert.equal(jsonl(next).length, 1)
  assert.equal(appendRawExchange({ stateDir: dir, sessionId: 's', user: '   ', assistant: '' }), '')
})

// ── 房间表 ─────────────────────────────────────────────────────────────────

test('room names are washed to 2–6 characters and merge by name', () => {
  assert.equal(normalizeRoomName('【记忆卡】'), '记忆卡')
  assert.equal(normalizeRoomName('  日常 面板 '), '日常面板')
  assert.equal(normalizeRoomName('a'), '')
  assert.equal(normalizeRoomName(''), '')
  const table = { version: 1, rooms: [] }
  noteRoom(table, '记忆卡', '2026-12-11T07:00:00.000Z')
  noteRoom(table, '记忆卡', '2026-12-11T08:00:00.000Z')
  assert.equal(table.rooms.length, 1)
  assert.equal(table.rooms[0].count, 2)
  assert.equal(table.rooms[0].lastAt, '2026-12-11T08:00:00.000Z')
})

test('the room table caps at 60 and drops the least recently used', () => {
  const table = { version: 1, rooms: [] }
  for (let index = 0; index < 70; index += 1) {
    noteRoom(table, `房间${String(index).padStart(2, '0')}`, new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString())
  }
  assert.equal(table.rooms.length, 60)
  assert.ok(!table.rooms.some(room => room.name === '房间00'))
  assert.ok(table.rooms.some(room => room.name === '房间69'))
})

test('idle rooms leave the prompt list but stay in the table', () => {
  const table = { version: 1, rooms: [] }
  noteRoom(table, '记忆卡', '2026-12-10T00:00:00.000Z')
  noteRoom(table, '旧房间', '2026-09-01T00:00:00.000Z')
  const lines = roomPromptLines(table, { now: Date.parse('2026-12-11T00:00:00.000Z'), idleDays: 30 })
  assert.equal(lines.length, 1)
  assert.match(lines[0], /^- 记忆卡 · 1 张 · 最近 12-10$/)
  assert.equal(table.rooms.length, 2)
})

test('the room table round-trips through disk and survives a broken file', t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-rooms-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const table = { version: 1, rooms: [] }
  noteRoom(table, '记忆卡', '2026-12-11T07:00:00.000Z')
  saveRoomTable(dir, table)
  assert.deepEqual(loadRoomTable(dir), table)
  writeFileSync(join(dir, 'rooms.json'), '{broken', 'utf8')
  assert.deepEqual(loadRoomTable(dir), { version: 1, rooms: [] })
})

// ── 插件整体 ───────────────────────────────────────────────────────────────

/** Fake cordis context: captures the registration, the listener, and the requests. */
function fakeCtx(reply = VALID) {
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
  return { ctx, requests, listeners, commands, dispose: () => { for (const dispose of disposers.splice(0)) { try { dispose() } catch { /* 清理失败不影响断言 */ } } } }
}

/** A session double with the two shapes the plugin reads. */
function fakeSession(id, extra = {}) {
  return {
    id,
    header: {},
    surface: { nodes: events.map((_, index) => index) },
    eventAt: seq => events[seq],
    requestHeader: () => ({ config: { provider: 'teakapi', model: 'deepseek-v4.1' } }),
    snapshotEvents: () => events,
    ...extra,
  }
}

/** Spin up the memory component over loopback IPC; `fail` makes every call 500. */
async function memoryComponent(t, { fail = false } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'actmem-card-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(() => { process.env.DSH_HOME = previousHome; rmSync(home, { recursive: true, force: true }) })
  const service = createMemoryService({ stateDir: join(home, 'memory'), subject: async () => process.env.DSH_SUBJECT_ID })
  let handler
  const server = createServer((request, response) => {
    if (fail) {
      response.writeHead(500, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ ok: false, error: 'memory unavailable' }))
      return
    }
    void handler(request, response)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const stop = registerMemoryInternal({
    webServer: { port: server.address().port, register: route => { handler = route.handler; return () => {} } },
  }, home, service)
  t.after(() => { stop(); server.close() })
  return { home, service }
}

test('one manual card writes the card, the palace entry and the room table', async t => {
  const { home, service } = await memoryComponent(t)
  const dir = join(home, 'actmem-recap')
  const { ctx, commands, requests } = fakeCtx()
  apply(ctx, { stateDir: dir })
  const result = await commands.get('recap').handler({ agent: { session: fakeSession('session-card') }, rawInput: '' })
  assert.equal(result.kind, 'success')
  assert.match(result.text, /记忆卡 · /)
  assert.match(result.text, /\[记忆卡\] #/)
  // 隔离：一次调用，主模型，无工具。
  assert.equal(requests.length, 1)
  assert.equal(requests[0].provider, 'teakapi')
  assert.equal(requests[0].model, 'deepseek-v4.1')
  assert.equal(requests[0].tools, undefined)

  const [record] = (await service.snapshot()).recent
  assert.equal(record.room, '记忆卡')
  assert.match(record.text, /接进 ActMem/)
  assert.match(record.title, /^记忆卡 · /)
  assert.ok(record.tags.includes('card'))
  assert.equal(record.scope, 'local')
  assert.equal(record.platform, 'local')
  assert.ok(record.entryId.length >= 4 && record.entryId.length <= 12)

  // 宫殿条目先落归档账本：project 是房间名，kind 是材料类型。
  const ledger = jsonl(join(home, 'memory', 'data', 'memory-card-retired.jsonl'))
  const entry = ledger.find(line => line.entryId === record.entryId)
  assert.ok(entry !== undefined, 'the palace entry must be queued in the archive ledger')
  assert.equal(entry.room, '记忆卡')
  assert.equal(entry.kind, '决定')
  assert.match(entry.text, /^\[记忆卡\] /)
  assert.match(entry.text, /他说：卡里只存摘要/)
  assert.equal(entry.provenance.externalId, 'session:session-card')
  assert.equal(entry.sensitive, false)

  // 房间表记下了这次使用。
  const table = loadRoomTable(dir)
  assert.equal(table.rooms[0].name, '记忆卡')
  assert.equal(table.rooms[0].count, 1)
  const journal = jsonl(join(dir, 'recaps.jsonl'))
  assert.equal(journal.length, 1)
  assert.equal(journal[0].cardStored, true)
  assert.equal(journal[0].entryId, record.entryId)
  // 浏览器那张卡读的就是这一份：同一次调用的六栏与编号。
  const readModel = jsonl(join(dir, 'cards.jsonl'))
  assert.equal(readModel.length, 1)
  assert.equal(readModel[0].entryId, record.entryId)
  assert.equal(readModel[0].room, '记忆卡')
  assert.equal(readModel[0].points.who, '卡里只存摘要')
  assert.deepEqual(readModel[0].tools, ['pwsh: npm test', 'read: card-engine.mjs'])
})

test('a model answer without a gist is reported, not stored, and leaves a diagnostic', async t => {
  const { home } = await memoryComponent(t)
  const dir = join(home, 'actmem-recap')
  const { ctx, commands } = fakeCtx('我觉得还行（没有 JSON）')
  apply(ctx, { stateDir: dir })
  const result = await commands.get('recap').handler({ agent: { session: fakeSession('session-bad') }, rawInput: '' })
  assert.equal(result.kind, 'error')
  assert.match(result.text, /没有按约定格式回答/)
  assert.deepEqual(jsonl(join(dir, 'recaps.jsonl')), [])
  // 失败写进 failures.jsonl：宿主 stdout 不一定收得到，盘上的原因才是可靠证据。
  const failures = jsonl(join(dir, 'failures.jsonl'))
  assert.equal(failures.length, 1)
  assert.match(failures[0].reason, /JSON|gist/)
  assert.match(failures[0].sample, /没有 JSON/)
})

test('a truncated model answer is recorded as a failure, not a card', async t => {
  const { home } = await memoryComponent(t)
  const dir = join(home, 'actmem-recap')
  // 输出预算被吃光：JSON 半截，解析必失败。
  const { ctx, commands, requests } = fakeCtx('{"gist":"写到一半","points":{"who":"xx')
  apply(ctx, { stateDir: dir, maxTokens: 3000 })
  const result = await commands.get('recap').handler({ agent: { session: fakeSession('session-cut') }, rawInput: '' })
  assert.equal(result.kind, 'error')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].maxTokens, 3000)
  assert.equal(jsonl(join(dir, 'recaps.jsonl')).length, 0)
  assert.equal(jsonl(join(dir, 'failures.jsonl')).length, 1)
})

test('a failed palace write leaves the turn uncovered so the next one retries', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-fail-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  // 没有记忆组件：IPC 连不上 → 卡写不进去。
  const { ctx, commands, listeners } = fakeCtx()
  apply(ctx, { stateDir: dir })
  const session = fakeSession('session-retry')
  const emit = turn => listeners.filter(item => item.type === 'session/event').forEach(item => item.handler(session, { type: 'turn/end', data: { turn } }))
  emit(4)
  await new Promise(resolve => setTimeout(resolve, 60))
  assert.deepEqual(jsonl(join(dir, 'recaps.jsonl')), [])
  // 原始账本照写：写卡失败不影响「他说过的话要留下」。
  const raw = jsonl(rawPath(dir, Date.now()))
  assert.equal(raw.length, 1)
  assert.equal(raw[0].user, '帮我看看记忆卡')
})

test('every finished turn writes the raw ledger and one card; duplicates are skipped', async t => {
  const { home, service } = await memoryComponent(t)
  const dir = join(home, 'actmem-recap')
  const { ctx, listeners } = fakeCtx()
  apply(ctx, { stateDir: dir })
  const session = fakeSession('session-auto')
  const emit = turn => listeners.filter(item => item.type === 'session/event').forEach(item => item.handler(session, { type: 'turn/end', data: { turn } }))
  emit(1)
  await waitFor(() => jsonl(join(dir, 'recaps.jsonl')).length === 1, 'the first card')
  emit(1) // 同一轮重复事件：不重复写
  await new Promise(resolve => setTimeout(resolve, 60))
  assert.equal(jsonl(join(dir, 'recaps.jsonl')).length, 1)
  assert.equal(jsonl(rawPath(dir, Date.now())).length, 1)
  assert.equal((await service.snapshot()).recent.length, 1)
})

test('internal sessions and subagents write nothing', async t => {
  const { home } = await memoryComponent(t)
  const dir = join(home, 'actmem-recap')
  const { ctx, listeners } = fakeCtx()
  apply(ctx, { stateDir: dir })
  const emit = (session, turn) => listeners.filter(item => item.type === 'session/event').forEach(item => item.handler(session, { type: 'turn/end', data: { turn } }))
  emit(fakeSession('dream-abc'), 1)
  emit(fakeSession('session-sub', { header: { origin: 'subagent' } }), 1)
  emit(fakeSession('session-deep', { header: { delegationDepth: 2 } }), 1)
  await new Promise(resolve => setTimeout(resolve, 80))
  assert.deepEqual(jsonl(join(dir, 'recaps.jsonl')), [])
  assert.equal(isInternalSessionId('worker-1'), true)
  assert.equal(isSubagentSession({ header: { origin: 'subagent' } }), true)
})

test('the card placement refuses a scope that would reach the Bilibili context', t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-config-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx } = fakeCtx()
  assert.throws(() => apply(ctx, { stateDir: dir, card: { scope: 'shared' } }), /Bilibili context/)
  assert.throws(() => apply(ctx, { stateDir: dir, card: { scope: 'bili' } }), /Bilibili context/)
  assert.throws(() => apply(ctx, { stateDir: dir, card: { enabled: 'yes' } }), /card\.enabled/)
  assert.throws(() => apply(ctx, { stateDir: dir, card: { gistMaxChars: 5_000 } }), /card\.gistMaxChars/)
  assert.throws(() => apply(ctx, { stateDir: dir, rooms: { promptLimit: 0 } }), /rooms\.promptLimit/)
  assert.throws(() => apply(ctx, { stateDir: dir, historyMaxTurns: 0 }), /historyMaxTurns/)
  assert.equal(DEFAULTS.card.gistMaxChars, 120)
  assert.equal(normalizeCardConfig({ ...DEFAULTS.card }).scope, 'local')
  assert.equal(normalizeRoomsConfig({ ...DEFAULTS.rooms }).idleDays, 30)
})

// ── 判定器接入（不变回旧卡，只在下一张卡综合） ─────────────────────────────

/** 两条流：判定 prompt 回 `decideReply`，写卡 prompt 回 `cardReply`。 */
function stagedCtx(decideReply, cardReply = VALID) {
  const requests = []
  const listeners = []
  const stream = async function* (request) {
    requests.push(request)
    const prompt = String(request?.messages?.[0]?.content?.[0]?.text ?? '')
    const reply = prompt.includes('记忆分诊') ? decideReply : cardReply
    yield { type: 'text-delta', index: 0, text: reply }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: reply } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  const commands = new Map()
  const ctx = {
    logger: { info() {}, warn() {} },
    llm: { stream },
    commands: { register: definition => { commands.set(definition.name, definition); return () => {} } },
    agents: { get: () => undefined },
    on: (type, handler) => { listeners.push({ type, handler }); return () => {} },
    effect: factory => {
      const value = factory()
      if (typeof value === 'function') return value
      if (value !== null && typeof value === 'object' && typeof value.next === 'function') {
        for (let step = value.next(); step.done !== true; step = value.next()) {
          // 只为让注册发生；disposer 不影响这些断言。
        }
      }
      return () => {}
    },
  }
  return { ctx, requests, listeners, commands }
}

function emitTurn(listeners, session, turn, reason = { kind: 'completed' }) {
  listeners.filter(item => item.type === 'session/event').forEach(item => item.handler(session, { type: 'turn/end', data: { turn, reason } }))
}

test('an interrupted turn skips the card but keeps its own raw exchange', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-abort-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx, listeners, requests } = stagedCtx('{"decision":"new"}')
  apply(ctx, { stateDir: dir })
  const session = {
    id: 'session-abort',
    header: {},
    requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
    snapshotEvents: () => abortedTurnEvents,
  }
  emitTurn(listeners, session, 4, { kind: 'aborted', reason: { kind: 'user' } })
  await waitFor(() => jsonl(join(dir, 'recaps.jsonl')).length === 1, 'the skip record')

  assert.equal(requests.length, 0, '打断的轮次不花判定/写卡调用')
  const raw = jsonl(rawPath(dir, Date.now()))
  assert.equal(raw.length, 1)
  assert.equal(raw[0].turn, 4)
  assert.equal(raw[0].user, '打断的话', 'raw 不能再记成上一轮')
  assert.equal(raw[0].assistant, '半截回复')
  assert.equal(raw[0].interrupted, true)

  const journal = jsonl(join(dir, 'recaps.jsonl'))
  assert.equal(journal[0].trigger, 'skip')
  assert.equal(journal[0].status, 'aborted')
  const tomb = jsonl(join(dir, 'cards.jsonl')).find(record => record.turn === 4)
  assert.equal(tomb.skipped, true)
  const decisions = jsonl(join(dir, 'decisions.jsonl'))
  assert.equal(decisions[0].code, 'turn-not-completed')
})

test('a completed turn whose decision cannot be parsed falls back to a card', async t => {
  const { home } = await memoryComponent(t)
  const dir = join(home, 'actmem-recap')
  const { ctx, listeners } = stagedCtx('这不是 JSON')
  apply(ctx, { stateDir: dir })
  const session = fakeSession('session-fallback')
  emitTurn(listeners, session, 7)
  await waitFor(() => jsonl(join(dir, 'recaps.jsonl')).length === 1, 'the fallback card')
  const decisions = jsonl(join(dir, 'decisions.jsonl'))
  assert.equal(decisions.length, 1)
  assert.equal(decisions[0].decision, 'new')
  assert.equal(decisions[0].fallback, true)
  assert.equal(decisions[0].code, 'invalid-json')
  assert.equal(jsonl(join(dir, 'recaps.jsonl'))[0].cardStored, true)
})

test('a skipped turn writes no card and no palace entry', async t => {
  const { home, service } = await memoryComponent(t)
  const dir = join(home, 'actmem-recap')
  const { ctx, listeners, requests } = stagedCtx('{"decision":"skip","why":"寒暄"}')
  apply(ctx, { stateDir: dir })
  const session = fakeSession('session-skip')
  emitTurn(listeners, session, 8)
  await waitFor(() => jsonl(join(dir, 'recaps.jsonl')).length === 1, 'the skip record')

  assert.equal(requests.length, 1, '判 skip 之后不再调写卡模型')
  const journal = jsonl(join(dir, 'recaps.jsonl'))
  assert.equal(journal[0].trigger, 'skip')
  assert.equal(journal[0].decision, 'skip')
  assert.equal((await service.snapshot()).recent.length, 0, '没有卡')
  const ledger = join(home, 'memory', 'data', 'memory-card-retired.jsonl')
  assert.equal(existsSync(ledger) ? jsonl(ledger).length : 0, 0, '没有宫殿条目')
  const tomb = jsonl(join(dir, 'cards.jsonl')).find(record => record.turn === 8)
  assert.equal(tomb.skipped, true)
})

/** 判定回 new，但写卡那次模型调用抛错（模拟真机 10:10 的 Connection error）。 */
function failingCardCtx(decideReply = '{"decision":"new"}') {
  const requests = []
  const listeners = []
  const stream = async function* (request) {
    requests.push(request)
    const prompt = String(request?.messages?.[0]?.content?.[0]?.text ?? '')
    if (prompt.includes('记忆分诊')) {
      yield { type: 'block-end', index: 0, block: { type: 'text', text: decideReply } }
      yield { type: 'finish', reason: { kind: 'stop' } }
      return
    }
    throw new Error('Connection error.')
  }
  const ctx = {
    logger: { info() {}, warn() {} },
    llm: { stream },
    commands: { register: () => () => {} },
    agents: { get: () => undefined },
    on: (type, handler) => { listeners.push({ type, handler }); return () => {} },
    effect: factory => {
      const value = factory()
      if (typeof value === 'function') return value
      if (value !== null && typeof value === 'object' && typeof value.next === 'function') {
        for (let step = value.next(); step.done !== true; step = value.next()) {
          // 只为让注册发生；disposer 不影响这些断言。
        }
      }
      return () => {}
    },
  }
  return { ctx, requests, listeners }
}

test('a failed card write leaves a terminal marker instead of endless writing', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-recap-cardfail-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { ctx, listeners } = failingCardCtx()
  apply(ctx, { stateDir: dir })
  const session = fakeSession('session-cardfail')
  emitTurn(listeners, session, 12)
  await waitFor(() => jsonl(join(dir, 'failures.jsonl')).length === 1, 'the failure record')
  const tomb = jsonl(join(dir, 'cards.jsonl')).find(record => record.turn === 12)
  assert.equal(tomb.failed, true, '写卡失败也要留终态，界面不再白等')
  assert.match(tomb.why, /Connection error/)
  assert.deepEqual(jsonl(join(dir, 'recaps.jsonl')), [], '覆盖游标不前移，下一轮会补')
})
