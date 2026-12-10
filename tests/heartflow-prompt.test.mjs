/* 决策题面的措辞与预算（`plugins/dsh-heartflow/src/flow/prompt.mjs`）。
 *
 * 这里断言的不是「文字好看」，而是三件会影响模型行为的事：
 * 候选表在不在、标签有没有重复贴、预算不够时砍的是不是历史。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  DECISION_REPLY_SHAPE,
  DECISION_SYSTEM,
  DECISION_TEXT_BUDGET,
  assertChoices,
  buildDecisionRequest,
  buildDecisionUserText,
  fitSection,
  renderChoices,
} from '../plugins/dsh-heartflow/src/flow/prompt.mjs'

const CHOICES = {
  idle: '安静度过这一刻',
  capture_view: '保存当前画面',
  free_turn: '自己展开一个回合，想做什么就做什么',
}

test('候选表渲染成 id — 描述，保持传入顺序', () => {
  const text = renderChoices(CHOICES)
  assert.equal(text.split('\n')[0], 'idle — 安静度过这一刻')
  assert.equal(text.split('\n').length, 3)
  /* 顺序是宿主的偏好表达，不排序。 */
  assert.ok(text.indexOf('idle') < text.indexOf('capture_view'))
  assert.ok(text.indexOf('capture_view') < text.indexOf('free_turn'))
})

test('没写描述的候选只输出 id，不留空破折号', () => {
  assert.equal(renderChoices({ idle: '', free_turn: '   ' }), 'idle\nfree_turn')
})

test('候选表必须有 idle 与 free_turn：退路不能被砍掉', () => {
  assert.deepEqual(assertChoices(CHOICES), ['idle', 'capture_view', 'free_turn'])
  assert.throws(() => assertChoices({}), /不能为空/)
  assert.throws(() => assertChoices({ idle: 'x' }), /free_turn/)
  assert.throws(() => assertChoices({ free_turn: 'x' }), /idle/)
  assert.throws(() => assertChoices({ idle: 'x', capture_view: 'y' }), /free_turn/)
})

test('题面必须含候选表，且缺退路时直接抛', () => {
  const text = buildDecisionUserText({ world: '【眼前】桌上有杯咖啡', choices: CHOICES })
  assert.match(text, /【可选】/)
  assert.match(text, /idle — 安静度过这一刻/)
  assert.match(text, /free_turn — /)
  assert.throws(() => buildDecisionUserText({ choices: { idle: 'x' } }), /free_turn/)
})

test('世界快照原样透传：不再套一层【眼前】标题', () => {
  const world = '【眼前】桌上有杯咖啡（3 分钟前）\n【群里】阿强 在「摸鱼群」说：今天真热'
  const text = buildDecisionUserText({ world, choices: CHOICES })
  /* 第二层【眼前】会让模型读成两组事实。 */
  assert.equal(text.split('【眼前】').length - 1, 1)
  assert.match(text, /【群里】阿强/)
})

test('段落顺序固定：世界 → 刚才 → 你做过的 → 候选', () => {
  const text = buildDecisionUserText({
    world: '【眼前】咖啡', recent: '主人：我去睡一会', did: '保存画面 · 成功', choices: CHOICES,
  })
  const positions = ['【眼前】咖啡', '【刚才你们聊到】', '【你自己做过的】', '【可选】']
    .map(marker => text.indexOf(marker))
  assert.ok(positions.every(index => index >= 0), `缺段落：${text}`)
  assert.deepEqual([...positions].sort((a, b) => a - b), positions)
})

test('空世界池不会让题面崩，也不会写「什么都没有」', () => {
  const text = buildDecisionUserText({ world: '', choices: CHOICES })
  assert.match(text, /【可选】/)
  assert.equal(/什么都没有/.test(text), false)
})

test('预算不够时先砍「刚才聊的」，不砍候选表', () => {
  const recent = Array.from({ length: 80 }, (_, index) => `第 ${index} 句闲聊`).join('\n')
  const text = buildDecisionUserText({ world: '【眼前】咖啡', recent, choices: CHOICES, budget: 300 })
  /* 候选表完整保留。 */
  assert.match(text, /idle — 安静度过这一刻/)
  assert.match(text, /free_turn — /)
  /* 世界仍在。 */
  assert.match(text, /【眼前】咖啡/)
  /* 被砍的部分有明确交代，不静默丢。 */
  assert.equal(/还有 \d+ 条没写出来/.test(text), true)
})

test('题面总长受预算约束（允许少量超出用于剩余条数提示）', () => {
  const world = Array.from({ length: 100 }, (_, i) => `【眼前】观察 ${i}`).join('\n')
  const text = buildDecisionUserText({ world, recent: '聊了很久'.repeat(50), choices: CHOICES, budget: 400 })
  assert.ok(text.length < 400 + 200, `题面 ${text.length} 字，超出预算太多`)
})

test('fitSection 整段放得下时原样返回', () => {
  assert.deepEqual(fitSection('a\nb', 100), { text: 'a\nb', dropped: 0 })
  assert.deepEqual(fitSection('  ', 100), { text: '', dropped: 0 })
})

test('fitSection 一行都放不下时截半行，不返回空', () => {
  /* 空段会让模型以为「什么都没有」，比截断更糟。 */
  const result = fitSection('很长的第一行', 3)
  assert.equal(result.text, '很长的')
  assert.equal(result.dropped, 0)
})

test('fitSection 按行丢并回报丢了几行', () => {
  const result = fitSection(['1', '2', '3', '4'].join('\n'), 5)
  assert.equal(result.dropped > 0, true)
  assert.equal(result.text.split('\n').length + result.dropped, 4)
})

test('system 里写明只输出一个 JSON 对象，且带输出契约', () => {
  assert.ok(DECISION_SYSTEM.includes(DECISION_REPLY_SHAPE))
  assert.match(DECISION_SYSTEM, /只输出一个 JSON 对象/)
  /* 契约是唯一的硬约束，措辞可以改，这句不能丢。 */
  assert.equal(DECISION_REPLY_SHAPE, '{"choice":"<候选之一>"}')
})

test('system 不注入人格正文：题面与人格解耦', () => {
  for (const name of ['汐', '大湿', 'INFJ', 'IDENTITY']) {
    assert.equal(DECISION_SYSTEM.includes(name), false, `system 里出现了「${name}」`)
  }
})

test('buildDecisionRequest 返回 system 与 user 两半', () => {
  const request = buildDecisionRequest({ world: '【眼前】咖啡', choices: CHOICES })
  assert.equal(request.system, DECISION_SYSTEM)
  assert.match(request.user, /【可选】/)
  assert.equal(request.user.includes(DECISION_SYSTEM), false)
})

test('默认预算是显式常量，便于实验时统一调', () => {
  assert.equal(DECISION_TEXT_BUDGET, 1600)
})
