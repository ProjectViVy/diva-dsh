/* 决策合法率的分类与汇总（`plugins/dsh-heartflow/src/flow/measure.mjs`）。
 *
 * 这一层存在的理由只有一条，但它重要到值得单独一组测试：
 * **必须把「我们没让它说完」和「它没按契约说」分开。**
 * 混成一种，就会得出「她很爱休息」这种完全错误的结论。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  CONFIG_CODES,
  FAILURE_CODES,
  DEGENERATE_SHARE,
  QUALITY_GATE,
  classifyRun,
  isDegenerate,
  summarize,
  verdict,
} from '../plugins/dsh-heartflow/src/flow/measure.mjs'

const CHOICES = { idle: '安静', free_turn: '自己展开' }

/* choices 放在后面：run 里若带 choices 应该覆盖默认值，而 `{choices, ...run}` 会反着来。 */
const classify = run => classifyRun({ ...run, choices: run?.choices ?? CHOICES })

test('合法回复被认成 ok', () => {
  assert.deepEqual(classify({ text: '{"choice":"idle"}' }), { ok: true, choice: 'idle' })
  assert.deepEqual(classify({ text: '```json\n{"choice":"free_turn"}\n```' }), { ok: true, choice: 'free_turn' })
})

test('没有 text 块是 no-text，不是「她选了沉默」', () => {
  /* 实测：max_tokens 太小时提供方返回 content: []，stop_reason 仍是 end_turn。 */
  assert.deepEqual(classify({ text: null }), { ok: false, code: 'no-text' })
  assert.deepEqual(classify({ text: undefined }), { ok: false, code: 'no-text' })
})

test('有花括号但 JSON 不完整是 truncated，不是 invalid-json', () => {
  /* 实测：max_tokens 稍大时只吐出 `{"choice` 这种半截。 */
  assert.deepEqual(classify({ text: '{"choice' }), { ok: false, code: 'truncated' })
  assert.deepEqual(classify({ text: '{"choice":"id' }), { ok: false, code: 'truncated' })
})

test('完全找不到 JSON 是 invalid-json（模型自己没按契约）', () => {
  assert.deepEqual(classify({ text: '我觉得还是休息一下吧' }), { ok: false, code: 'invalid-json' })
})

test('空正文是 empty，与 no-text 分开记', () => {
  assert.deepEqual(classify({ text: '   ' }), { ok: false, code: 'empty' })
})

test('形状不对与未知候选沿用解析器的分类', () => {
  assert.deepEqual(classify({ text: '{"choice":"idle","reason":"累了"}' }), { ok: false, code: 'bad-shape' })
  assert.deepEqual(classify({ text: '{"choice":"take_a_nap"}' }), { ok: false, code: 'unknown-choice' })
})

test('传输层与 HTTP 失败单独归类', () => {
  assert.deepEqual(classify({ text: null, error: 'ECONNRESET' }), { ok: false, code: 'net' })
  assert.deepEqual(classify({ text: '{"choice":"idle"}', status: 429 }), { ok: false, code: 'http' })
  assert.deepEqual(classify({ text: '{"choice":"idle"}', status: 500 }), { ok: false, code: 'http' })
})

test('分类集合是冻结的，报告顺序固定', () => {
  assert.deepEqual([...CONFIG_CODES], ['no-text', 'truncated'])
  assert.equal(FAILURE_CODES.includes('no-text'), true)
  assert.equal(FAILURE_CODES.includes('http'), true)
  assert.throws(() => FAILURE_CODES.push('x'))
})

test('合法率的分母是全部调用，不是「有正文的那些」', () => {
  const summary = summarize([
    { ok: true }, { ok: true }, { ok: false, code: 'no-text' }, { ok: false, code: 'no-text' },
  ])
  assert.equal(summary.total, 4)
  assert.equal(summary.valid, 2)
  /* 把配置失败从分母里去掉会得到 100%，那是个假的完美。 */
  assert.equal(summary.validRate, 0.5)
  assert.equal(summary.configBlocked, 2)
})

test('空样本返回 null 合法率，不是 0', () => {
  const summary = summarize([])
  assert.equal(summary.total, 0)
  assert.equal(summary.validRate, null)
  assert.equal(summary.latency.p50, null)
})

test('百分位按插值算，单样本返回自身', () => {
  assert.equal(summarize([{ ok: true, latencyMs: 500 }]).latency.p50, 500)
  const summary = summarize(Array.from({ length: 100 }, (_, i) => ({ ok: true, latencyMs: i + 1 })))
  assert.equal(summary.latency.p50, 50.5)
  assert.equal(summary.latency.max, 100)
  assert.ok(summary.latency.p95 > summary.latency.p50)
})

test('token 用量累加', () => {
  const summary = summarize([
    { ok: true, inputTokens: 100, outputTokens: 20 },
    { ok: true, inputTokens: 50, outputTokens: 30 },
  ])
  assert.deepEqual(summary.tokens, { input: 150, output: 50 })
})

test('阈值是显式常量', () => {
  assert.equal(QUALITY_GATE.proceed, 0.95)
  assert.equal(QUALITY_GATE.repair, 0.80)
  assert.equal(DEGENERATE_SHARE, 0.95)
})

test('配置问题优先于合法率：被预算掐死的系统不该开工', () => {
  /* 98% 合法，但有 1 次没正文——仍然是 blocked。 */
  const runs = Array.from({ length: 99 }, () => ({ ok: true }))
  runs.push({ ok: false, code: 'no-text' })
  const result = verdict(summarize(runs))
  assert.equal(result.verdict, 'blocked')
  assert.match(result.reason, /先修配置/)
})

/* 真实样本一定带 choice；只造 {ok:true} 会让退化检查把「没有选择分布」误判成单一选择。 */
const okRuns = count => Array.from({ length: count }, (_, i) => ({ ok: true, choice: i % 2 === 0 ? 'idle' : 'free_turn' }))

test('高合法率 → proceed；中等 → needs-repair；低 → blocked', () => {
  const make = validCount => [
    ...okRuns(validCount),
    ...Array.from({ length: 100 - validCount }, () => ({ ok: false, code: 'invalid-json' })),
  ]
  assert.equal(verdict(summarize(make(96))).verdict, 'proceed')
  assert.equal(verdict(summarize(make(90))).verdict, 'needs-repair')
  assert.equal(verdict(summarize(make(60))).verdict, 'blocked')
})

test('阈值边界：正好 0.95 算 proceed，0.949 算 needs-repair', () => {
  const exactly = [...okRuns(95), ...Array.from({ length: 5 }, () => ({ ok: false, code: 'empty' }))]
  assert.equal(verdict(summarize(exactly)).verdict, 'proceed')
  const below = [...okRuns(94), ...Array.from({ length: 6 }, () => ({ ok: false, code: 'empty' }))]
  assert.equal(verdict(summarize(below)).verdict, 'needs-repair')
})

test('选择分布退化时，合法率再高也不给 proceed', () => {
  /* 2026-12-07 实测：45/45 合法，但 45/45 都选了 idle。 */
  const degenerate = Array.from({ length: 40 }, () => ({ ok: true, choice: 'idle' }))
  const summary = summarize(degenerate)
  assert.equal(summary.validRate, 1)
  assert.equal(summary.byChoice.idle, 40)
  const result = verdict(summary)
  assert.equal(result.verdict, 'needs-repair')
  assert.match(result.reason, /退化/)
  assert.match(result.reason, /idle/)
})

test('单一选择占 95% 即判退化，低于则不算', () => {
  const atThreshold = [...Array.from({ length: 95 }, () => ({ ok: true, choice: 'idle' })), ...Array.from({ length: 5 }, () => ({ ok: true, choice: 'free_turn' }))]
  assert.equal(isDegenerate(summarize(atThreshold)), true)
  const belowThreshold = [...Array.from({ length: 94 }, () => ({ ok: true, choice: 'idle' })), ...Array.from({ length: 6 }, () => ({ ok: true, choice: 'free_turn' }))]
  assert.equal(isDegenerate(summarize(belowThreshold)), false)
})

test('合法但完全没有 choice 字段时不判退化（数据不全，不构陷）', () => {
  assert.equal(isDegenerate(summarize(Array.from({ length: 10 }, () => ({ ok: true })))), false)
})

test('byChoice 只统计成功的调用', () => {
  const summary = summarize([
    { ok: true, choice: 'idle' }, { ok: true, choice: 'idle' }, { ok: false, code: 'empty' },
  ])
  assert.deepEqual(summary.byChoice, { idle: 2 })
})

test('没有样本时给 no-data，不假装通过', () => {
  assert.equal(verdict(summarize([])).verdict, 'no-data')
  assert.equal(verdict(undefined).verdict, 'no-data')
})

test('分组统计：能看出失败集中在一档', () => {
  const summary = summarize([
    { ok: true, choice: 'idle', maxTokens: 1024 },
    { ok: true, choice: 'free_turn', maxTokens: 1024 },
    { ok: false, code: 'no-text', maxTokens: 256 },
    { ok: false, code: 'no-text', maxTokens: 256 },
    { ok: true, choice: 'idle', maxTokens: 2048 },
  ])
  assert.deepEqual(Object.keys(summary.byMaxTokens).sort(), ['1024', '2048', '256'])
  assert.equal(summary.byMaxTokens['1024'].validRate, 1)
  assert.equal(summary.byMaxTokens['256'].validRate, 0)
  assert.deepEqual(summary.byMaxTokens['256'].byCode, { 'no-text': 2 })
  assert.deepEqual(summary.byMaxTokens['1024'].byChoice, { idle: 1, free_turn: 1 })
})

test('分组统计：缺该字段的样本被跳过，不伪造一个 unknown 组', () => {
  const summary = summarize([{ ok: true, choice: 'idle' }, { ok: true, choice: 'idle', cell: 'plain' }])
  assert.deepEqual(Object.keys(summary.byCell), ['plain'])
  assert.equal(summary.byCell.plain.total, 1)
})

test('分维度看：某一档无失败、另一档有失败时，整体 blocked 但局部干净', () => {
  const runs = [
    ...Array.from({ length: 10 }, () => ({ ok: true, choice: 'idle', maxTokens: 1024 })),
    { ok: false, code: 'no-text', maxTokens: 256 },
  ]
  const summary = summarize(runs)
  /* 整体因配置失败而 blocked。 */
  assert.equal(verdict(summary).verdict, 'blocked')
  /* 但 1024 档是干净的——这正是选预算的依据。 */
  assert.equal(summary.byMaxTokens['1024'].byCode['no-text'], undefined)
  assert.equal(summary.byMaxTokens['1024'].validRate, 1)
})
