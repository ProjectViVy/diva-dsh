/**
 * 每轮摘要卡的分区、窗口、生命周期。
 *
 * 2026-12-11 起卡片正文是 `[房间 · 时间] #编号 摘要` 一行，窗口 5 张；卡不衰减，
 * 按 30 天 / 300 张滚动丢弃。旧记录（归队简报、facts、QQ、B站）不再进注入块，
 * 但仍在 full markdown 与面板里。这组用例锁的就是这条分工。
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import { applyDailyDecay, compactMemoryCard, createEmptyCard, renderMemoryCard, trimCardWindow } from '../plugins/memory/src/card-engine.mjs'

const DAY_MS = 24 * 60 * 60 * 1000
const now = Date.now()

const base = (id, text, tags, extra = {}) => ({
  id,
  source: 'manual',
  sourceId: id,
  subjectId: 'subject_00000000-0000-4000-8000-000000000001',
  revision: 1,
  provenance: {},
  relations: {},
  platform: 'local',
  scope: 'local',
  kind: 'event',
  title: id,
  text,
  detail: '',
  tags,
  importance: 60,
  importanceReasons: [],
  clarity: 'vivid',
  pinned: false,
  createdAt: new Date(now - 60 * 60 * 1000).toISOString(),
  lastSeenAt: new Date(now - 60 * 60 * 1000).toISOString(),
  decaySteps: 0,
  recallCount: 0,
  speaker: '',
  groupId: '',
  private: false,
  manual: true,
  sensitive: false,
  botReply: '',
  isSelf: false,
  conversationKey: '',
  room: '',
  entryId: '',
  isOwner: false,
  isInitial: false,
  firstMet: false,
  ...extra,
})

/** 一张摘要卡。 */
const card = (id, text, extra = {}) => base(id, text, ['card'], { room: '记忆卡', entryId: `e${id.replace(/\D/g, '') || '0'}k2p`, ...extra })
/** 一条旧的归队简报：不再是卡。 */
const brief = (id, text, extra) => base(id, text, ['manual', 'recap'], extra)

const makeCard = (...records) => {
  const created = createEmptyCard()
  created.records = records
  return created
}

/** 取出某个板块的正文；板块不存在时返回空串。 */
function section(text, title) {
  const start = text.indexOf(`## ${title}`)
  if (start < 0) return ''
  const rest = text.slice(start + `## ${title}`.length)
  const end = rest.indexOf('\n\n## ')
  return end < 0 ? rest : rest.slice(0, end)
}

const countLines = body => body.split('\n').filter(line => line.startsWith('- ')).length

test('a card renders as one line with its room and entry id', () => {
  const text = renderMemoryCard(makeCard(card('c1', '把卡接进 ActMem 了')), { platform: 'qq', compact: true })
  const cards = section(text, '最近记得的（每轮一张卡）')
  assert.match(cards, /- \[记忆卡 · \d\d-\d\d \d\d:\d\d\] #e1k2p 把卡接进 ActMem 了/)
  assert.equal(countLines(cards), 1)
})

test('the window keeps the newest five cards', () => {
  const records = []
  for (let index = 1; index <= 7; index += 1) {
    records.push(card(`c${index}`, `第 ${index} 张`, { createdAt: new Date(now - (7 - index) * 60_000).toISOString() }))
  }
  const cards = section(renderMemoryCard(makeCard(...records), { platform: 'qq', compact: true }), '最近记得的（每轮一张卡）')
  assert.equal(countLines(cards), 5)
  assert.match(cards, /第 7 张/)
  assert.match(cards, /第 3 张/)
  assert.doesNotMatch(cards, /第 2 张/)
  assert.doesNotMatch(cards, /第 1 张/)
})

test('legacy recaps, facts and owner notes stay out of the injected block', () => {
  const legacy = brief('b1', '旧的归队简报内容')
  const owner = base('o1', '主人要求重启由他自己执行', ['owner'], { importance: 80, platform: 'qq' })
  const text = renderMemoryCard(makeCard(card('c1', '今天的新卡'), legacy, owner), { platform: 'qq', compact: true })
  assert.match(text, /今天的新卡/)
  assert.doesNotMatch(text, /旧的归队简报内容/)
  assert.doesNotMatch(text, /主人要求重启由他自己执行/)
  // full 仍然看得到它们（面板 / md 导出 / 旧数据）。
  const full = renderMemoryCard(makeCard(card('c1', '今天的新卡'), legacy, owner), { platform: 'qq', full: true, compact: true })
  assert.match(full, /旧的归队简报内容/)
  assert.match(full, /主人要求重启由他自己执行/)
})

test('pinned memories still ride along under their own heading', () => {
  const pinned = base('p1', '永远不会忘的那句', ['owner'], { pinned: true, importance: 100, platform: 'qq' })
  const text = renderMemoryCard(makeCard(card('c1', '今天的新卡'), pinned), { platform: 'qq', compact: true })
  assert.match(section(text, '永远不会忘的'), /永远不会忘的那句/)
})

test('cards do not decay and are never retired by the daily pass', () => {
  const old = card('c1', '十天前的卡', { createdAt: new Date(now - 10 * DAY_MS).toISOString() })
  const briefRecord = brief('b1', '十天前的简报', { createdAt: new Date(now - 10 * DAY_MS).toISOString() })
  const created = makeCard(old, briefRecord)
  const retired = []
  applyDailyDecay(created, { dailyHour: 0 }, now, { force: true, steps: 3, retired })
  const runtime = created.records.find(record => record.id === 'c1')
  assert.equal(runtime.clarity, 'vivid', 'a card is a log entry, not a fading memory')
  assert.ok(!retired.some(entry => entry.record.id === 'c1'))
  // 旧记录照旧走衰减。
  assert.notEqual(created.records.find(record => record.id === 'b1').clarity, 'vivid')
})

test('cards are protected from compaction', () => {
  const records = [card('c1', '新卡'), brief('b1', 'x'.repeat(2_000))]
  const created = makeCard(...records)
  compactMemoryCard(created, { maxChars: 400, warnChars: 400 }, { now, targetRatio: 0.3 })
  assert.ok(created.records.some(record => record.id === 'c1'), 'compaction must not eat the live cards')
})

test('trimCardWindow drops old cards and keeps every legacy record', () => {
  const created = makeCard(
    card('c1', '新卡'),
    card('c2', '四十天前的卡', { createdAt: new Date(now - 40 * DAY_MS).toISOString() }),
    brief('b1', '旧简报', { createdAt: new Date(now - 40 * DAY_MS).toISOString() }),
  )
  assert.equal(trimCardWindow(created, {}, now), 1)
  assert.deepEqual(created.records.map(record => record.id), ['c1', 'b1'])
})

test('trimCardWindow also caps the count', () => {
  const records = []
  for (let index = 0; index < 12; index += 1) {
    records.push(card(`c${index}`, `卡 ${index}`, { createdAt: new Date(now - index * 60_000).toISOString() }))
  }
  const created = makeCard(...records)
  assert.equal(trimCardWindow(created, { cardKeepMax: 10, cardKeepDays: 30 }, now), 2)
  assert.equal(created.records.length, 10)
})

test('five cards fit the injection budget', () => {
  const records = []
  for (let index = 0; index < 5; index += 1) {
    records.push(card(`c${index}`, '摘'.repeat(120), { createdAt: new Date(now - index * 60_000).toISOString() }))
  }
  const text = renderMemoryCard(makeCard(...records), { platform: 'qq', compact: true, maxChars: 2200 })
  assert.ok(text.length <= 2200, `text is ${text.length} characters`)
  assert.equal(countLines(section(text, '最近记得的（每轮一张卡）')), 5)
})
