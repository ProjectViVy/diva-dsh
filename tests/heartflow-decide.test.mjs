/* 决策回复的解析（`plugins/dsh-heartflow/src/flow/decide.mjs`）。
 *
 * 这一层只有一个不可让渡的要求：**失败不能伪装成 idle**。
 * `idle` 是一个真实的决定，解析失败是「没有决定」。混成一种，统计上会看到
 * 「她很爱休息」，实际是她根本没被听到。
 *
 * 另一半是容错的**边界**：只解已明确支持的格式。一旦开始从自由文本里提取动词，
 * 解析器就变成了第二个模型——那正是 D1 要废除的东西。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { DECISION_ERRORS, parseDecisionReply } from '../plugins/dsh-heartflow/src/flow/decide.mjs'

const CHOICES = ['idle', 'capture_view', 'free_turn']

const failure = (text, choices = CHOICES) => {
  const result = parseDecisionReply(text, { choices })
  assert.equal(result.ok, false, `expected a failure, got ${JSON.stringify(result)}`)
  return result
}

test('裸 JSON 就能解', () => {
  assert.deepEqual(parseDecisionReply('{"choice":"idle"}', { choices: CHOICES }), { ok: true, choice: 'idle' })
  assert.deepEqual(parseDecisionReply('{"choice":"free_turn"}', { choices: CHOICES }), { ok: true, choice: 'free_turn' })
})

test('去掉 ```json 围栏', () => {
  assert.deepEqual(
    parseDecisionReply('```json\n{"choice":"capture_view"}\n```', { choices: CHOICES }),
    { ok: true, choice: 'capture_view' },
  )
  /* 不带语言标记的围栏也一样。 */
  assert.deepEqual(parseDecisionReply('```\n{"choice":"idle"}\n```', { choices: CHOICES }), { ok: true, choice: 'idle' })
})

test('前后带散文时取第一个括号平衡的 JSON 对象', () => {
  assert.deepEqual(
    parseDecisionReply('我决定这样做：\n{"choice":"idle"}\n就这样。', { choices: CHOICES }),
    { ok: true, choice: 'idle' },
  )
})

test('两个对象只取第一个（后面的不当成覆盖）', () => {
  assert.deepEqual(
    parseDecisionReply('{"choice":"idle"} {"choice":"free_turn"}', { choices: CHOICES }),
    { ok: true, choice: 'idle' },
  )
})

test('字符串里的花括号不会提前截断', () => {
  /* choice 里带 } 时仍是合法 JSON 对象，只是这个 choice 不在候选表里。 */
  const result = failure('{"choice":"a}b"}')
  assert.equal(result.code, 'unknown-choice')
})

test('空回复是 empty，不是 idle', () => {
  for (const text of ['', '   ', '\n\n', undefined, null]) {
    const result = failure(text)
    assert.equal(result.code, 'empty')
  }
})

test('找不到 JSON 是 invalid-json，不猜动作', () => {
  for (const text of ['我觉得休息', 'idle', '{"choice":"idle"', '好的，明白了']) {
    assert.equal(failure(text).code, 'invalid-json', `input: ${text}`)
  }
})

test('多余键一律拒绝：模型不能绕过候选表自己构造字段', () => {
  const result = failure('{"choice":"idle","reason":"累了"}')
  assert.equal(result.code, 'bad-shape')
  assert.match(result.detail, /reason/)
})

test('choice 不是字符串就拒绝', () => {
  for (const value of ['1', 'null', '[]', '{"a":1}', 'true']) {
    assert.equal(failure(`{"choice":${value}}`).code, 'bad-shape', `choice=${value}`)
  }
})

test('未知 choice 是 unknown-choice，不降级成 idle', () => {
  const result = failure('{"choice":"take_a_nap"}')
  assert.equal(result.code, 'unknown-choice')
  assert.match(result.detail, /take_a_nap/)
})

test('choice 前后空白被吃掉', () => {
  assert.deepEqual(parseDecisionReply('{"choice":" idle "}', { choices: CHOICES }), { ok: true, choice: 'idle' })
})

test('空对象被拒（没有 choice）', () => {
  assert.equal(failure('{}').code, 'bad-shape')
})

test('顶层不是对象就拒绝', () => {
  /* 数组不剥壳：剥一层就有第二次，而且「协议允许数组」没有任何地方写着。 */
  assert.equal(failure('[{"choice":"idle"}]').code, 'bad-shape')
  assert.equal(failure('["idle"]').code, 'bad-shape')
  /* 裸标量根本没有结构，按「找不到 JSON」处理。 */
  assert.equal(failure('"idle"').code, 'invalid-json')
  assert.equal(failure('idle').code, 'invalid-json')
})

test('候选表必须显式给出，不允许隐式全集', () => {
  assert.throws(() => parseDecisionReply('{"choice":"idle"}', {}), /候选表/)
  assert.throws(() => parseDecisionReply('{"choice":"idle"}', { choices: [] }), /候选表/)
  assert.throws(() => parseDecisionReply('{"choice":"idle"}'), /候选表/)
})

test('失败原因集合是冻结的，调用方可以按它打点', () => {
  assert.deepEqual([...DECISION_ERRORS], ['empty', 'invalid-json', 'bad-shape', 'unknown-choice'])
  assert.throws(() => DECISION_ERRORS.push('x'))
})

test('每一种失败都带 code 与 detail，没有裸 false', () => {
  const cases = ['', 'nope', '{"choice":"x"}', '{"choice":"idle","k":1}']
  for (const text of cases) {
    const result = failure(text)
    assert.equal(typeof result.code, 'string')
    assert.equal(typeof result.detail, 'string')
    assert.ok(result.detail.length > 0)
  }
})
