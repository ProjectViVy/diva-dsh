/**
 * 记忆卡判定器：这一轮该单独成卡（`new`）还是交给下一张卡综合（`skip`）。
 *
 * 判定器只做分诊，不写卡；判定失败一律回退 `new`——多一张卡是噪音，漏一张是记忆缺口。
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildDecidePrompt,
  DECIDE_INSTRUCTION,
  decideTurn,
  normalizeDecideConfig,
  parseDecision,
} from '../plugins/dsh-actmem-recap/src/decide.mjs'

/** Fake llm context: one stream that yields `text` and records the request. */
function fakeCtx(textOrError) {
  const requests = []
  const stream = async function* (request) {
    requests.push(request)
    if (textOrError instanceof Error) throw textOrError
    yield { type: 'text-delta', index: 0, text: textOrError }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: textOrError } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  return { ctx: { logger: { warn() {} }, llm: { stream } }, requests }
}

const exchange = {
  user: '刚刚我们做完了新的记忆卡部分。',
  assistant: '好的，我先看现状。',
  interrupted: false,
}

test('parseDecision accepts exactly the two decisions, fence included', () => {
  assert.deepEqual(parseDecision('{"decision":"skip","why":"寒暄"}'), { ok: true, decision: 'skip', why: '寒暄' })
  assert.deepEqual(parseDecision('```json\n{"decision":"new"}\n```'), { ok: true, decision: 'new', why: '' })
})

test('parseDecision rejects empty, broken, unknown, and extra-key answers', () => {
  for (const [text, code] of [
    ['', 'empty'],
    ['我觉得可以', 'invalid-json'],
    ['{"decision":"maybe"}', 'unknown-decision'],
    ['{"decision":"skip","confidence":0.9}', 'bad-shape'],
    ['{"decision":"skip"} extra', 'invalid-json'],
  ]) {
    const result = parseDecision(text)
    assert.equal(result.ok, false, text)
    assert.equal(result.code, code, text)
  }
})

test('the decide prompt carries the turn, the status, and the previous gist', () => {
  const prompt = buildDecidePrompt({
    turn: 4,
    status: 'completed',
    user: '不要放心流，用 actmem 自带的决策器',
    assistant: '好，判定器放 actmem 里。',
    interrupted: false,
    previousGist: '讨论了记忆卡合并机制',
    skippedTurns: [3],
  })
  assert.ok(prompt.includes(DECIDE_INSTRUCTION.slice(0, 40)))
  assert.ok(prompt.includes('第 4 轮'))
  assert.ok(prompt.includes('completed'))
  assert.ok(prompt.includes('不要放心流'))
  assert.ok(prompt.includes('讨论了记忆卡合并机制'))
  assert.match(prompt, /第 3 轮/)
  assert.ok(prompt.endsWith('只输出 JSON。'))
})

test('an unparsable answer falls back to new with a recorded code', async () => {
  const { ctx, requests } = fakeCtx('不给你 JSON')
  const outcome = await decideTurn(ctx, {
    session: {},
    turn: 2,
    status: 'completed',
    exchange,
    previousGist: '',
    options: { ...normalizeDecideConfig(), provider: 'p', model: 'm' },
  })
  assert.equal(outcome.decision, 'new')
  assert.equal(outcome.fallback, true)
  assert.equal(outcome.code, 'invalid-json')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].maxTokens, 200)
})

test('a model call failure falls back to new instead of claiming skip', async () => {
  const { ctx } = fakeCtx(new Error('provider busy'))
  const outcome = await decideTurn(ctx, {
    session: {},
    turn: 2,
    status: 'completed',
    exchange,
    previousGist: '',
    options: { ...normalizeDecideConfig(), provider: 'p', model: 'm' },
  })
  assert.equal(outcome.decision, 'new')
  assert.equal(outcome.fallback, true)
  assert.match(outcome.code, /provider busy/)
})

test('an interrupted turn skips without spending a model call', async () => {
  const { ctx, requests } = fakeCtx('{"decision":"new"}')
  const outcome = await decideTurn(ctx, {
    session: {},
    turn: 4,
    status: 'aborted',
    exchange: { ...exchange, interrupted: true },
    previousGist: '',
    options: { ...normalizeDecideConfig(), provider: 'p', model: 'm' },
  })
  assert.equal(outcome.decision, 'skip')
  assert.equal(outcome.fallback, false)
  assert.equal(outcome.code, 'turn-not-completed')
  assert.equal(requests.length, 0)
})

test('a good answer is taken as-is', async () => {
  const { ctx } = fakeCtx('{"decision":"skip","why":"寒暄"}')
  const outcome = await decideTurn(ctx, {
    session: {},
    turn: 1,
    status: 'completed',
    exchange: { user: '你好', assistant: '你好。', interrupted: false },
    previousGist: '',
    options: { ...normalizeDecideConfig(), provider: 'p', model: 'm' },
  })
  assert.equal(outcome.decision, 'skip')
  assert.equal(outcome.fallback, false)
  assert.equal(outcome.why, '寒暄')
})

test('the decide config refuses bad bounds and keeps default-on', () => {
  const config = normalizeDecideConfig()
  assert.equal(config.enabled, true)
  assert.equal(config.maxTokens, 200)
  assert.equal(config.contextTurns, 3)
  assert.throws(() => normalizeDecideConfig({ maxTokens: 0 }), /maxTokens/)
  assert.throws(() => normalizeDecideConfig({ timeoutMs: 10 }), /timeoutMs/)
  assert.throws(() => normalizeDecideConfig({ contextTurns: 0 }), /contextTurns/)
})

test('the world gateway decision slot answers first and skips the chat model', async () => {
  const { ctx, requests } = fakeCtx('{"decision":"new"}')
  const hub = {
    decide: async (capability, input) => {
      assert.equal(capability, 'decision')
      assert.equal(input.state.status, 'completed')
      assert.equal(input.state.user, '你好')
      assert.equal(input.questions.triage.type, 'choice')
      return {
        model: 'jev-latest',
        answers: { triage: { type: 'choice', choice: 'skip', confidence: 0.88, probabilities: { skip: 0.88, new: 0.12 } } },
      }
    },
  }
  const outcome = await decideTurn(ctx, {
    session: {},
    turn: 1,
    status: 'completed',
    exchange: { user: '你好', assistant: '你好。', interrupted: false },
    previousGist: '',
    options: { ...normalizeDecideConfig(), provider: 'p', model: 'm' },
    hub,
  })
  assert.equal(outcome.decision, 'skip')
  assert.equal(outcome.source, 'gateway')
  assert.equal(outcome.confidence, 0.88)
  assert.equal(requests.length, 0, '网关答了就不该再调 chat 模型')
})

test('a failing world gateway falls back to the chat model, not a forced new', async () => {
  const { ctx, requests } = fakeCtx('{"decision":"skip","why":"寒暄"}')
  const hub = { decide: async () => { throw new Error('world gateway down') } }
  const outcome = await decideTurn(ctx, {
    session: {},
    turn: 1,
    status: 'completed',
    exchange: { user: '你好', assistant: '你好。', interrupted: false },
    previousGist: '',
    options: { ...normalizeDecideConfig(), provider: 'p', model: 'm' },
    hub,
  })
  assert.equal(outcome.decision, 'skip')
  assert.equal(outcome.source, 'model')
  assert.equal(requests.length, 1)
})
