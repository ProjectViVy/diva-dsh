/* 世界条目的形状契约（`plugins/dsh-heartflow/src/world/entry.mjs`）。
 *
 * 这一层的每个用例都盯着同一件事：**形状不对就当场拒绝，不猜、不补默认值**。
 * 因为条目一旦落盘，下一拍就会把它当成「她看到的事实」；错的东西进去，
 * 后面所有判断都建立在一个她没看到过的世界上。
 *
 * 另一组用例盯的是相反的方向：**不要过度校验**。`source` / `channel` / `who.platform`
 * 都是开放字符串，加一个枚举就会把下一个渠道挡在门外。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  ACT_RESULTS,
  TEXT_MAX_CHARS,
  WORLD_KINDS,
  WorldEntryError,
  isWorldEntry,
  worldEntry,
} from '../plugins/dsh-heartflow/src/world/entry.mjs'

const AT = 1765000080000

/** 一条最小合法观察。 */
const observation = (patch = {}) => ({
  id: 'cam:1765000080000:7',
  source: 'camera',
  at: AT,
  kind: 'observe',
  text: '桌上有一杯凉掉的咖啡',
  ...patch,
})

/** 一条最小合法动作。 */
const action = (patch = {}) => ({
  id: 'act:1765000200000:0007',
  source: 'heartflow',
  at: AT,
  kind: 'act',
  text: '保存了当前画面',
  result: 'ok',
  ...patch,
})

const codeOf = run => {
  try {
    run()
    assert.fail('expected a WorldEntryError')
  } catch (error) {
    assert.ok(error instanceof WorldEntryError, `expected WorldEntryError, got ${error}`)
    return error.code
  }
}

test('三值 kind 之外一律拒绝', () => {
  assert.deepEqual([...WORLD_KINDS], ['observe', 'infer', 'act'])
  assert.equal(codeOf(() => worldEntry(observation({ kind: 'think' }))), 'bad-kind')
  assert.equal(codeOf(() => worldEntry(observation({ kind: '' }))), 'bad-kind')
  assert.equal(codeOf(() => worldEntry(observation({ kind: undefined }))), 'bad-kind')
})

test('observe 与 infer 带 result 属格式错误（不是可选字段）', () => {
  assert.equal(codeOf(() => worldEntry(observation({ result: 'ok' }))), 'result-not-allowed')
  assert.equal(codeOf(() => worldEntry(observation({ kind: 'infer', result: 'failed' }))), 'result-not-allowed')
  /* 空串不算「带了 result」——模型偶尔会输出 ""，那等于没写。 */
  assert.equal(worldEntry(observation({ result: '   ' })).result, undefined)
})

test('act 必须带 result，且只在三态内', () => {
  assert.equal(codeOf(() => worldEntry(action({ result: undefined }))), 'result-required')
  assert.equal(codeOf(() => worldEntry(action({ result: 'done' }))), 'bad-result')
  assert.deepEqual([...ACT_RESULTS], ['ok', 'failed', 'unknown'])
  for (const result of ACT_RESULTS) assert.equal(worldEntry(action({ result })).result, result)
})

test('unknown 是合法结局，不能被当成缺省值吞掉', () => {
  const entry = worldEntry(action({ result: 'unknown' }))
  assert.equal(entry.result, 'unknown')
})

test('at 必须是有限数值：观测时刻不是写入时刻', () => {
  assert.equal(codeOf(() => worldEntry(observation({ at: '2026-12-07' }))), 'bad-at')
  assert.equal(codeOf(() => worldEntry(observation({ at: Number.NaN }))), 'bad-at')
  assert.equal(codeOf(() => worldEntry(observation({ at: Number.POSITIVE_INFINITY }))), 'bad-at')
  assert.equal(codeOf(() => worldEntry(observation({ at: undefined }))), 'bad-at')
})

test('act 缺 at 时用当前时刻补（动作的观测时刻就是执行时刻）', () => {
  const entry = worldEntry(action({ at: undefined }), { now: () => 1765000300000 })
  assert.equal(entry.at, 1765000300000)
})

test('id / source / text 都不能为空：不知道是谁说的条目没有意义', () => {
  assert.equal(codeOf(() => worldEntry(observation({ id: '' }))), 'bad-id')
  assert.equal(codeOf(() => worldEntry(observation({ source: '  ' }))), 'bad-source')
  assert.equal(codeOf(() => worldEntry(observation({ text: '   ' }))), 'bad-text')
  assert.equal(codeOf(() => worldEntry(observation({ text: undefined }))), 'bad-text')
})

test('正文超长截断而不是拒绝：观测写得长不该让整拍失败', () => {
  const entry = worldEntry(observation({ text: '啊'.repeat(TEXT_MAX_CHARS + 500) }))
  assert.equal(entry.text.length, TEXT_MAX_CHARS)
})

test('atMe 缺省为 false，只有明确 true 才算 true', () => {
  assert.equal(worldEntry(observation()).atMe, false)
  assert.equal(worldEntry(observation({ atMe: true })).atMe, true)
  /* 协议事实，不猜：字符串 "true" 不算。 */
  assert.equal(worldEntry(observation({ atMe: 'true' })).atMe, false)
})

test('who 归一：文字字段转字符串、布尔强制布尔、未知键丢弃', () => {
  const entry = worldEntry(observation({
    who: { platform: 'qq', kind: 'group', room: 88123456, roomName: ' 摸鱼群 ', senderName: '阿强', isOwner: 'yes', isSelf: 0, extra: 'shrug' },
  }))
  assert.deepEqual(entry.who, {
    platform: 'qq', kind: 'group', room: '88123456', roomName: '摸鱼群', senderName: '阿强', isOwner: false, isSelf: false,
  })
  /* 空 who 与没有 who 在渲染上不同，所以归一成 undefined 而不是 {}。 */
  assert.equal(worldEntry(observation({ who: {} })).who, undefined)
  assert.equal(worldEntry(observation({ who: undefined })).who, undefined)
})

test('who 不是对象就拒绝', () => {
  assert.equal(codeOf(() => worldEntry(observation({ who: '阿强' }))), 'bad-who')
  assert.equal(codeOf(() => worldEntry(observation({ who: ['阿强'] }))), 'bad-who')
})

test('staleAfterMs 必须是正数，且只属于 observe/infer', () => {
  assert.equal(worldEntry(observation({ staleAfterMs: 180000 })).staleAfterMs, 180000)
  assert.equal(codeOf(() => worldEntry(observation({ staleAfterMs: 0 }))), 'bad-stale-after')
  assert.equal(codeOf(() => worldEntry(observation({ staleAfterMs: -1 }))), 'bad-stale-after')
  assert.equal(codeOf(() => worldEntry(observation({ staleAfterMs: 'soon' }))), 'bad-stale-after')
})

test('渠道名是开放字符串：加枚举就会挡住下一个渠道', () => {
  for (const source of ['camera', 'minecraft', 'bilibili', '某个还没写的源']) {
    for (const channel of ['vision', 'text', 'whatever-next', undefined]) {
      const entry = worldEntry(observation({ source, channel }))
      assert.equal(entry.source, source)
      assert.equal(entry.channel, channel)
    }
  }
  /* who.kind 同理：group / private / dm / 将来任何值都只是字符串。 */
  assert.equal(worldEntry(observation({ who: { kind: 'dm' } })).who.kind, 'dm')
})

test('入口不是对象就拒绝', () => {
  for (const value of [null, undefined, 42, 'text', []]) {
    assert.equal(codeOf(() => worldEntry(value)), 'bad-entry')
  }
})

test('isWorldEntry 只判形状，坏值返回 false 不抛', () => {
  assert.equal(isWorldEntry(observation()), true)
  assert.equal(isWorldEntry(action()), true)
  assert.equal(isWorldEntry(observation({ kind: 'think' })), false)
  assert.equal(isWorldEntry(action({ result: 'done' })), false)
  assert.equal(isWorldEntry(null), false)
  assert.equal(isWorldEntry('cam:1:7'), false)
})
