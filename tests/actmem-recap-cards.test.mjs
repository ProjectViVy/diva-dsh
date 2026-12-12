/**
 * 聊天窗口末尾那张卡的读模型与只读接口。
 *
 * 读模型（`cards.jsonl`）是浏览器唯一的数据来源：它记的是同一次模型调用的产物，
 * 所以界面上看到的摘要、六栏、编号一定和写进记忆卡/宫殿的那份一致。
 */

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { appendCardRecord, appendFailedRecord, appendSkipRecord, CARDS_FILE_NAME, findCardRecord, latestCardRecord, readCardRecords } from '../plugins/dsh-actmem-recap/src/cards.mjs'
import { RECAP_API_PREFIX, registerRecapHttp } from '../plugins/dsh-actmem-recap/src/http.mjs'

const record = (entryId, turn, extra = {}) => ({
  at: new Date(Date.UTC(2026, 11, 11, 9, 54, turn)).toISOString(),
  atMs: Date.UTC(2026, 11, 11, 9, 54, turn),
  sessionId: 'session-a',
  turn,
  entryId,
  room: '接入层',
  topic: '溯源',
  gist: `第 ${turn} 轮的摘要`,
  points: { who: `第 ${turn} 轮原话`, did: '改了 plugin-page.js' },
  tools: ['read: plugin-page.js'],
  ...extra,
})

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-cards-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

/** 假 res：收下状态码与 JSON 正文。 */
function fakeRes() {
  const captured = { status: 0, body: '' }
  return {
    captured,
    writableEnded: false,
    destroyed: false,
    writeHead(status) { captured.status = status },
    end(body) { captured.body = String(body ?? ''); this.writableEnded = true },
  }
}

function mount(stateDir) {
  let route
  const ctx = { webServer: { register: definition => { route = definition; return () => {} } } }
  registerRecapHttp(ctx, { stateDir, logger: { warn() {} } })
  assert.equal(route.path, RECAP_API_PREFIX)
  const call = (url, { method = 'GET', host = '127.0.0.1:3082' } = {}) => {
    const res = fakeRes()
    route.handler({ method, url, headers: { host } }, res)
    return { status: res.captured.status, json: JSON.parse(res.captured.body) }
  }
  return { route, call }
}

test('the read model appends once per entry id and reads newest first', t => {
  const dir = tempDir(t)
  assert.equal(appendCardRecord(dir, record('e4k2p', 1)), true)
  assert.equal(appendCardRecord(dir, record('e4k2p', 1)), false, '同一编号只写一次')
  assert.equal(appendCardRecord(dir, record('b7x2m', 2)), true)
  assert.equal(appendCardRecord(dir, { entryId: '', gist: 'x' }), false)
  assert.equal(appendCardRecord(dir, { entryId: 'zzz999', gist: '' }), false)

  const cards = readCardRecords(dir)
  assert.deepEqual(cards.map(card => card.entryId), ['b7x2m', 'e4k2p'])
  assert.equal(cards[0].room, '接入层')
  assert.equal(cards[0].points.who, '第 2 轮原话')
  assert.deepEqual(cards[0].tools, ['read: plugin-page.js'])
  assert.equal(readCardRecords(dir, { sessionId: 'session-b' }).length, 0)
  assert.equal(readCardRecords(dir, { sessionId: 'session-a', limit: 1 }).length, 1)
})

test('the read model survives a torn tail line and stays bounded', t => {
  const dir = tempDir(t)
  appendCardRecord(dir, record('aaa111', 1))
  const file = join(dir, CARDS_FILE_NAME)
  writeFileSync(file, `${readFileSync(file, 'utf8').trim()}\n{"entryId":"half`, 'utf8')
  appendCardRecord(dir, record('bbb222', 2))
  const cards = readCardRecords(dir)
  assert.deepEqual(cards.map(card => card.entryId), ['bbb222', 'aaa111'])
})

test('findCardRecord matches the turn exactly; latest is the newest of the session', t => {
  const dir = tempDir(t)
  appendCardRecord(dir, record('aaa111', 1))
  appendCardRecord(dir, record('bbb222', 3))
  const cards = readCardRecords(dir)
  assert.equal(findCardRecord(cards, { turn: 1 }).entryId, 'aaa111')
  assert.equal(findCardRecord(cards, { turn: 2 }), null, '缺的那一轮不拿别的轮次顶替')
  assert.equal(latestCardRecord(cards).entryId, 'bbb222')
  assert.equal(latestCardRecord([]), null)
})

test('a skipped turn writes a tombstone so the browser stops waiting', t => {
  const dir = tempDir(t)
  appendCardRecord(dir, record('bbb222', 3))
  const skip = {
    at: new Date(Date.UTC(2026, 11, 11, 10, 0, 0)).toISOString(),
    atMs: Date.UTC(2026, 11, 11, 10, 0, 0),
    sessionId: 'session-a',
    turn: 2,
    why: '寒暄',
    status: 'completed',
  }
  assert.equal(appendSkipRecord(dir, skip), true)
  assert.equal(appendSkipRecord(dir, skip), false, '同一轮只写一次墓碑')
  assert.equal(appendSkipRecord(dir, { ...skip, turn: undefined }), false, '没有轮次不写')
  assert.equal(appendSkipRecord(dir, { ...skip, sessionId: '' }), false, '没有会话不写')

  const cards = readCardRecords(dir)
  const tomb = cards.find(card => card.turn === 2)
  assert.equal(tomb.skipped, true)
  assert.equal(tomb.entryId, '')
  assert.equal(tomb.why, '寒暄')
  // 精确匹配找到的就是墓碑：界面据此静默，而不是显示「写入中」。
  assert.equal(findCardRecord(cards, { turn: 2 }).skipped, true)
  assert.equal(findCardRecord(cards, { turn: 3 }).entryId, 'bbb222')

  const { call } = mount(dir)
  const hit = call(`${RECAP_API_PREFIX}/card?session=session-a&turn=2`)
  assert.equal(hit.status, 200)
  assert.equal(hit.json.card.skipped, true)
  const list = call(`${RECAP_API_PREFIX}/cards?session=session-a`)
  assert.deepEqual(list.json.cards.map(card => card.turn).sort(), [2, 3])
})

test('a failed card write leaves a terminal marker the browser can read', t => {
  const dir = tempDir(t)
  appendCardRecord(dir, record('bbb222', 3))
  const failed = {
    at: new Date(Date.UTC(2026, 11, 12, 2, 10, 24)).toISOString(),
    atMs: Date.UTC(2026, 11, 12, 2, 10, 24),
    sessionId: 'session-a',
    turn: 2,
    why: '模型调用失败：Connection error.',
    status: 'completed',
  }
  assert.equal(appendFailedRecord(dir, failed), true)
  assert.equal(appendFailedRecord(dir, failed), false, '同一轮只写一次')
  const cards = readCardRecords(dir)
  const tomb = cards.find(card => card.turn === 2)
  assert.equal(tomb.failed, true)
  assert.equal(tomb.skipped, undefined, '失败不是跳过：界面要显示终态，不是静默')
  assert.equal(tomb.entryId, '')
  assert.match(tomb.why, /Connection error/)
  assert.equal(findCardRecord(cards, { turn: 2 }).failed, true)
})

test('GET /cards returns one session, newest first', t => {
  const dir = tempDir(t)
  appendCardRecord(dir, record('aaa111', 1))
  appendCardRecord(dir, record('bbb222', 2))
  appendCardRecord(dir, record('ccc333', 1, { sessionId: 'session-b' }))
  const { call } = mount(dir)
  const { status, json } = call(`${RECAP_API_PREFIX}/cards?session=session-a`)
  assert.equal(status, 200)
  assert.equal(json.ok, true)
  assert.deepEqual(json.cards.map(card => card.entryId), ['bbb222', 'aaa111'])
})

test('GET /card gives the exact turn or a null card plus the latest', t => {
  const dir = tempDir(t)
  appendCardRecord(dir, record('aaa111', 1))
  const { call } = mount(dir)

  const hit = call(`${RECAP_API_PREFIX}/card?session=session-a&turn=1`)
  assert.equal(hit.status, 200)
  assert.equal(hit.json.card.entryId, 'aaa111')
  assert.equal(hit.json.latest.entryId, 'aaa111')

  const miss = call(`${RECAP_API_PREFIX}/card?session=session-a&turn=9`)
  assert.equal(miss.status, 200)
  assert.equal(miss.json.card, null, '这一轮的卡还没写：card 为空')
  assert.equal(miss.json.latest.entryId, 'aaa111', 'latest 让界面判断是「还在写」还是「没有卡」')
})

test('the read API refuses writes, foreign hosts, unknown routes and missing sessions', t => {
  const dir = tempDir(t)
  const { call } = mount(dir)
  assert.equal(call(`${RECAP_API_PREFIX}/cards?session=s`, { method: 'POST' }).status, 405)
  assert.equal(call(`${RECAP_API_PREFIX}/cards?session=s`, { host: 'evil.example' }).status, 403)
  assert.equal(call(`${RECAP_API_PREFIX}/nope?session=s`).status, 404)
  assert.equal(call(`${RECAP_API_PREFIX}/cards`).status, 400)
  assert.equal(call(`${RECAP_API_PREFIX}/card?turn=1`).status, 400)
})

test('a host without a web server degrades to no panel', () => {
  const warnings = []
  const stop = registerRecapHttp({}, { stateDir: tmpdir(), logger: { warn: message => warnings.push(message) } })
  assert.equal(typeof stop, 'function')
  stop()
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /webServer/)
})

test('the browser half is declared and mounts above the turn action row', () => {
  const manifest = JSON.parse(readFileSync(new URL('../plugins/dsh-actmem-recap/package.json', import.meta.url), 'utf8'))
  assert.equal(manifest.exports['./client'], './src/client.js')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-chat'), 'the slot owner must load first')
  const source = readFileSync(new URL('../plugins/dsh-actmem-recap/src/client.js', import.meta.url), 'utf8')
  // 挂载位点：turn tail 渲染在 MessageIconActions（复制/赞踩）之上。
  assert.match(source, /conversation\.chat\.turnTail/)
  assert.match(source, /order: 5/)
  assert.match(source, /\/dsh-actmem-recap\/api/)
  // 只读：浏览器侧不写任何东西。
  assert.doesNotMatch(source, /method: 'POST'|method: "POST"/)
  // 两种终态：skip 静默，写卡失败显示「本轮未生成记忆卡」而不是一直「写入中」。
  assert.match(source, /本轮未生成记忆卡/)
})
