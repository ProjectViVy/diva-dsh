/**
 * 「最近的归队简报」分区：摘要与 facts 各归各的板块，互不挤占名额。
 *
 * 背景（DV-MEM-010）：11-30 的 D-a 把摘要移出卡，理由是「8 条摘要占满 recent 的 8 个位」。
 * 那个前提只对「摘要独占 recent」成立；一旦摘要单独成节、facts 留在 recent，
 * 两者就不再抢同一批名额。这组用例锁住的是这条分工，不是渲染细节。
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import { createEmptyCard, renderMemoryCard } from '../plugins/memory/src/card-engine.mjs'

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
  importance: 45,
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
  isOwner: false,
  isInitial: false,
  firstMet: false,
  ...extra,
})

/** 一条归队简报（摘要）：tags 只有 recap。 */
const summary = (id, text, extra) => base(id, text, ['manual', 'recap'], extra)
/** 一条事实：tags 带 fact。 */
const fact = (id, text, extra) => base(id, text, ['manual', 'fact', 'recap'], { importance: 70, ...extra })

const makeCard = (...records) => {
  const card = createEmptyCard()
  card.records = records
  return card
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

test('a recap summary renders in its own section, not among the facts', () => {
  const card = makeCard(
    summary('brief-1', '摘要：摘要回卡了'),
    fact('fact-1', '主人要求先出计划'),
  )
  const text = renderMemoryCard(card, { platform: 'qq' })

  assert.match(section(text, '最近的归队简报'), /摘要：摘要回卡了/)
  assert.doesNotMatch(section(text, '最近记得的'), /摘要回卡了/)
  assert.match(section(text, '最近记得的'), /主人要求先出计划/)
  assert.doesNotMatch(section(text, '最近的归队简报'), /主人要求先出计划/)

  // 简报板块排在「最近记得的」之后，读起来是「先事实、后脉络」。
  assert.ok(text.indexOf('## 最近记得的') < text.indexOf('## 最近的归队简报'))
})

test('briefs are capped at three and keep the newest ones', () => {
  const card = makeCard(
    ...Array.from({ length: 4 }, (_, index) => summary(
      `brief-${index}`,
      `简报 ${index} 号`,
      { lastSeenAt: new Date(now - (index + 1) * 60 * 60 * 1000).toISOString() },
    )),
  )
  const body = section(renderMemoryCard(card, { platform: 'qq' }), '最近的归队简报')

  assert.equal(countLines(body), 3)
  assert.match(body, /简报 0 号/)
  assert.doesNotMatch(body, /简报 3 号/, 'the oldest brief is the one dropped')
})

test('facts are capped at ten and the eleven older ones are not rendered', () => {
  const card = makeCard(
    ...Array.from({ length: 12 }, (_, index) => fact(
      `fact-${index}`,
      `事实 ${index} 号`,
      { lastSeenAt: new Date(now - (index + 1) * 60 * 60 * 1000).toISOString() },
    )),
  )
  const body = section(renderMemoryCard(card, { platform: 'qq' }), '最近记得的')

  assert.equal(countLines(body), 10)
  assert.match(body, /事实 0 号/)
  assert.doesNotMatch(body, /事实 10 号/)
})

test('a brief older than recentDays stays in the briefs section', () => {
  // 摘要不是「最近的琐事」，是「最近几次做到哪」——所以简报区不受 recentDays 限制。
  // （`local` 记录本来就会经兜底分支进 `recent`，所以这里要同时断言它**不在** recent，
  //  才能证明分流发生在兜底之前。）
  const eightDaysAgo = new Date(now - 8 * DAY_MS).toISOString()
  const card = makeCard(
    summary('brief-old', '上周的简报还在', { createdAt: eightDaysAgo, lastSeenAt: eightDaysAgo }),
  )
  const text = renderMemoryCard(card, { platform: 'qq' })

  assert.match(section(text, '最近的归队简报'), /上周的简报还在/)
  assert.doesNotMatch(section(text, '最近记得的'), /上周的简报还在/)
})

test('a retired or faded summary leaves the briefs section instead of being resurrected', () => {
  const card = makeCard(
    summary('brief-faded', '这条应该淡出', { clarity: 'fuzzy' }),
    summary('brief-retired', '这条已经退役', { clarity: 'clear', retiredAt: new Date(now).toISOString() }),
    summary('brief-live', '这条还在简报区'),
  )
  const text = renderMemoryCard(card, { platform: 'qq' })
  const briefs = section(text, '最近的归队简报')

  assert.match(briefs, /这条还在简报区/)
  assert.doesNotMatch(briefs, /这条应该淡出/)
  assert.doesNotMatch(briefs, /这条已经退役/)
})

test('local briefs never reach the Bilibili context', () => {
  const card = makeCard(summary('brief-1', '只给本机看的简报'))
  const bili = renderMemoryCard(card, { platform: 'bili' })

  assert.doesNotMatch(bili, /只给本机看的简报/)
  assert.doesNotMatch(bili, /最近的归队简报/)
})

test('three briefs plus ten facts still fit the 2200-character injection budget', () => {
  const long = '字'.repeat(200)
  const card = makeCard(
    ...Array.from({ length: 3 }, (_, index) => summary(`brief-${index}`, `${long}${index}`, { clarity: 'vivid' })),
    ...Array.from({ length: 10 }, (_, index) => fact(`fact-${index}`, `事实 ${index} 号`)),
  )
  const text = renderMemoryCard(card, { platform: 'qq', maxChars: 2200 })

  assert.ok(text.length <= 2200, `injected prompt is ${text.length} characters`)
  assert.match(text, /最近的归队简报/)
  // 预算内外都必须保住简报：它比一条事实长得多，也更容易被裁剪盯上。
  assert.match(section(text, '最近的归队简报'), /字字字/)
})
