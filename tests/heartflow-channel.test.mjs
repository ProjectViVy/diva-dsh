/* 频道 → 世界池的搬运（`plugins/dsh-heartflow/src/world/channel.mjs`）。
 *
 * 这段代码只做一件事：把频道日志里「这一拍之内到了什么」变成池子里的条目，
 * 并告诉调用方新的游标。它最容易写错的不是崩溃，而是**静默丢消息**——
 * 游标推错一次，那一段消息就永远不会被任何人看到，而日志里一切正常。
 *
 * 所以四个用例钉的全是游标语义：
 *   1. 一条都没取到 → 不许推游标（推了就在下一拍打开一个空洞）；
 *   2. `more: true` → 只推到最后一条，不是推到最后期限；
 *   3. 游标只增不退；
 *   4. 单条坏不拖垮整拍。
 *
 * 另外三条钉字段口径：`at` 必须是协议时刻（不是落盘时刻）、`kind` 恒为 observe、
 * `who` 必须能撑起「谁在哪说的」这行渲染。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

import { CHANNEL_SOURCE, entryFromFact, recallIntoPool } from '../plugins/dsh-heartflow/src/world/channel.mjs'
import { createPool } from '../plugins/dsh-heartflow/src/world/pool.mjs'

const AT = 1765000080000

/** 临时池目录。 */
function scratch(t) {
  const base = mkdtempSync(join(process.cwd(), '.artifacts', 'heartflow-channel-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  return base
}

const fact = (patch = {}) => ({
  v: 1,
  recvAt: AT + 1000,
  at: AT,
  platform: 'qq',
  kind: 'group',
  room: 'group:88123456',
  target: '88123456',
  senderId: '123456789',
  senderName: '阿强',
  messageId: '-2147',
  atMe: false,
  text: '今天这天气真不适合上班',
  ...patch,
})

/** 一个假的频道服务：按调用次数依次给窗口。 */
function fakeLog(windows) {
  const calls = []
  return {
    calls,
    factsSince(since, options) {
      calls.push({ since, options })
      const next = windows.shift()
      return next ?? { since, until: since, facts: [], more: false }
    },
    rooms() { return [] },
  }
}

// ── 字段口径 ────────────────────────────────────────────────────────────────

test('at 用协议时刻，不是落盘时刻', () => {
  const entry = entryFromFact(fact({ at: AT, recvAt: AT + 3_600_000 }))
  assert.equal(entry.at, AT, '用 recvAt 会把断线补收的旧消息渲染成「刚刚」')
})

test('kind 恒为 observe：频道不做推断', () => {
  const entry = entryFromFact(fact())
  assert.equal(entry.kind, 'observe')
  assert.equal(entry.result, undefined, 'observe 不该带 result')
})

test('source 与 surfchannel 一致，id 由房间与消息号组成', () => {
  const entry = entryFromFact(fact())
  assert.equal(entry.source, CHANNEL_SOURCE)
  assert.equal(CHANNEL_SOURCE, 'surfchannel')
  assert.equal(entry.id, 'surfchannel:group:88123456:-2147')
})

test('同一条消息召回两次得到同一个 id（池子按 id 幂等）', () => {
  const first = entryFromFact(fact())
  const second = entryFromFact(fact({ recvAt: AT + 9999 }))
  assert.equal(first.id, second.id)
})

test('缺 messageId 时退回落盘时刻，仍能形成稳定 id', () => {
  const entry = entryFromFact(fact({ messageId: '' }))
  assert.equal(entry.id, `surfchannel:group:88123456:${AT + 1000}`)
})

test('who 带齐来源，渲染才能写出「谁在哪说的」（D6）', () => {
  const entry = entryFromFact(fact({ atMe: true }))
  assert.equal(entry.who.room, 'group:88123456')
  assert.equal(entry.who.senderName, '阿强')
  assert.equal(entry.who.kind, 'group')
  assert.equal(entry.who.platform, 'qq')
  assert.equal(entry.atMe, true)
})

test('正文为空时抛错，由调用方决定跳过', () => {
  assert.throws(() => entryFromFact(fact({ text: '' })))
})

// ── 游标语义 ────────────────────────────────────────────────────────────────

test('一条都没取到时不推游标', (t) => {
  const pool = createPool({ dir: scratch(t) })
  const result = recallIntoPool({ log: fakeLog([]), pool, since: 500, at: AT })
  assert.equal(result.cursor, 500, '推了就在下一拍打开一个空洞')
  assert.equal(result.added, 0)
})

test('取到就把游标推到最后一条的 recvAt', (t) => {
  const pool = createPool({ dir: scratch(t) })
  const log = fakeLog([{ since: 0, until: AT, facts: [fact({ recvAt: 10 }), fact({ recvAt: 20 })], more: false }])
  const result = recallIntoPool({ log, pool, since: 0, at: AT })
  assert.equal(result.cursor, 20, '推到最后一条，不是最后期限')
  assert.equal(result.added, 2)
})

test('more 为真时只推到最后一条，不跳到 until', (t) => {
  const pool = createPool({ dir: scratch(t) })
  const log = fakeLog([{ since: 0, until: 9_999, facts: [fact({ recvAt: 10 }), fact({ recvAt: 20 })], more: true }])
  const result = recallIntoPool({ log, pool, since: 0, at: AT })
  assert.equal(result.cursor, 20)
  assert.equal(result.more, true, '调用方要能看见「还有没取完的」')
})

test('游标只增不退：返回值更小的 recvAt 不会把它拉回去', (t) => {
  const pool = createPool({ dir: scratch(t) })
  const log = fakeLog([{ since: 900, until: AT, facts: [fact({ recvAt: 100 })], more: false }])
  const result = recallIntoPool({ log, pool, since: 900, at: AT })
  assert.equal(result.cursor, 900, '退回游标会造成整段重放')
})

test('单条坏事实被跳过，其余照常入池', (t) => {
  const pool = createPool({ dir: scratch(t) })
  const log = fakeLog([{
    since: 0, until: AT, more: false,
    facts: [fact({ recvAt: 10, messageId: 'a' }), fact({ recvAt: 20, messageId: 'b', text: '' }), fact({ recvAt: 30, messageId: 'c' })],
  }])
  const result = recallIntoPool({ log, pool, since: 0, at: AT })
  assert.equal(result.added, 2)
  assert.equal(result.skipped, 1, '一条坏消息不该让整拍失败')
  assert.equal(result.cursor, 30, '被跳过的那条也在游标之后，游标照常推进')
})

test('频道服务缺失时什么也不做，不抛', (t) => {
  const pool = createPool({ dir: scratch(t) })
  for (const log of [undefined, null, {}, { factsSince: 'not-a-function' }]) {
    const result = recallIntoPool({ log, pool, since: 42, at: AT })
    assert.equal(result.cursor, 42)
    assert.equal(result.added, 0)
  }
})

test('频道读失败时照常返回原游标，不让这一拍挂掉', (t) => {
  const pool = createPool({ dir: scratch(t) })
  const log = { factsSince() { throw new Error('磁盘坏了') } }
  const result = recallIntoPool({ log, pool, since: 42, at: AT })
  assert.equal(result.cursor, 42)
})

test('搬进来的条目真的能被池子渲染出来（含「谁在哪说的」）', (t) => {
  const pool = createPool({ dir: scratch(t) })
  const log = fakeLog([{ since: 0, until: AT, facts: [fact({ at: AT - 60_000, atMe: true })], more: false }])
  recallIntoPool({ log, pool, since: 0, at: AT })
  const rendered = pool.render({ at: AT })
  assert.match(rendered, /阿强/, '必须写出是谁说的')
  assert.match(rendered, /天气/, '必须写出说了什么')
  assert.match(rendered, /@ 了你/, 'atMe 是事实，要标出来')
});

test('at 用协议时刻：一条一小时前说的群消息会过期，不会被当成刚发生', (t) => {
  /* 群聊分支的渲染不带相对时间（D6 只要求标 @），所以这里用「过期」来验证 at 的口径：
     TTL 是 180s，若 at 被误填成 recvAt（此刻），这条就不会被判过期。 */
  const pool = createPool({ dir: scratch(t) })
  const log = fakeLog([{
    since: 0, until: AT, more: false,
    facts: [fact({ at: AT - 3_600_000, recvAt: AT, messageId: 'old' })],
  }])
  recallIntoPool({ log, pool, since: 0, at: AT })
  const page = pool.list({ at: AT })
  assert.equal(page.entries.length, 0, '一小时前的消息必须按协议时刻过期，不是按落盘时刻');
})

test('limit 透传给频道（默认 200）', (t) => {
  const pool = createPool({ dir: scratch(t) })
  const calls = fakeLog([])
  recallIntoPool({ log: calls, pool, since: 0, at: AT })
  assert.equal(calls.calls[0].options.limit, 200)
  recallIntoPool({ log: calls, pool, since: 0, at: AT, limit: 7 })
  assert.equal(calls.calls[1].options.limit, 7)
})
