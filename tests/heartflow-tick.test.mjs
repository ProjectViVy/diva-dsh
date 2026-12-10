/* 一拍（`plugins/dsh-heartflow/index.js` 的 `tick`）。
 *
 * 这是阶段 C 的核心：**一次心跳做了什么、没做什么**。每个用例都盯着一件具体的副作用，
 * 因为这里的错不是崩溃，而是「悄悄花了钱」或「悄悄没花钱」。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { CHOICES, DEFAULTS, decide, tick } from '../plugins/dsh-heartflow/index.js'
import { INITIAL_STATE } from '../plugins/dsh-heartflow/src/flow/state.mjs'

const AT = new Date('2026-12-07T14:00:00+08:00').getTime()
const DAY = '2026-12-07'

const state = (patch = {}) => ({ ...INITIAL_STATE, day: DAY, ...patch })
const config = (patch = {}) => ({ ...DEFAULTS, enabled: true, ...patch })

/** 一个记账的 ask 替身：记录调了几次、返回固定答案。 */
function askStub(text, { status = 200, throws = false } = {}) {
  const calls = []
  const ask = async request => {
    calls.push(request)
    if (throws) throw new Error('boom')
    return { text, status }
  }
  ask.calls = calls
  return ask
}

test('候选表必须有退路：idle 与 free_turn', () => {
  assert.ok(CHOICES.idle)
  assert.ok(CHOICES.free_turn)
})

test('忙的时候一拍都不花：不调模型', async () => {
  const ask = askStub('{"choice":"idle"}')
  const result = await tick({ state: state(), at: AT, config: config(), agentStatus: 'running', ask })
  assert.equal(result.outcome, 'skip')
  assert.equal(result.skip, 'busy')
  /* 关键：一次模型调用都没有。 */
  assert.equal(ask.calls.length, 0)
})

test('暂停时连模型都不碰', async () => {
  const ask = askStub('{"choice":"idle"}')
  const result = await tick({ state: state(), at: AT, config: config({ enabled: false }), ask })
  assert.equal(result.skip, 'paused')
  assert.equal(ask.calls.length, 0)
})

test('间隔未到时跳过，不花钱', async () => {
  const ask = askStub('{"choice":"idle"}')
  const result = await tick({ state: state({ lastDecisionAt: AT - 1000 }), at: AT, config: config(), ask })
  assert.equal(result.skip, 'interval')
  assert.equal(ask.calls.length, 0)
})

test('选了 idle：调一次模型，计数 +1，投递出口不被调用', async () => {
  const ask = askStub('{"choice":"idle"}')
  const posts = []
  const result = await tick({
    state: state(), at: AT, config: config(), ask,
    post: async choice => { posts.push(choice) },
  })
  assert.equal(result.outcome, 'idle')
  assert.equal(ask.calls.length, 1)
  assert.equal(result.state.consecutiveIdle, 1)
  assert.equal(result.state.decisionsToday, 1)
  /* idle 是「不进会话日志」的（D8）：不该有任何投递。 */
  assert.deepEqual(posts, [])
})

test('选了 free_turn：调一次模型，投递恰好一次', async () => {
  const ask = askStub('{"choice":"free_turn"}')
  const posts = []
  const result = await tick({
    state: state(), at: AT, config: config(), ask,
    post: async choice => { posts.push(choice) },
  })
  assert.equal(result.outcome, 'acted')
  assert.equal(ask.calls.length, 1)
  assert.deepEqual(posts, ['free_turn'])
  /* 真做了事 → 退避重置。 */
  assert.equal(result.state.consecutiveIdle, 0)
})

test('模型给了不合法答案：记 failed，不投递，且**不计入连续 idle**', async () => {
  const ask = askStub('我觉得休息一下吧')
  const posts = []
  const result = await tick({
    state: state({ consecutiveIdle: 4 }), at: AT, config: config(), ask,
    post: async choice => { posts.push(choice) },
  })
  assert.equal(result.outcome, 'failed')
  assert.equal(result.code, 'invalid-json')
  assert.deepEqual(posts, [])
  /* 她没做决定，所以退避不动；也不能被当成休息。 */
  assert.equal(result.state.consecutiveIdle, 4)
  assert.equal(result.state.decisionsToday, 0)
})

test('响应里没有正文（no-text）：记 failed，不当成她选择安静', async () => {
  const ask = askStub(null)
  const result = await tick({ state: state(), at: AT, config: config(), ask })
  assert.equal(result.outcome, 'failed')
  assert.equal(result.code, 'no-text')
  assert.equal(result.state.consecutiveIdle, 0)
})

test('模型调用抛错：记 failed(net)，不崩', async () => {
  const ask = askStub('x', { throws: true })
  const result = await tick({ state: state(), at: AT, config: config(), ask })
  assert.equal(result.outcome, 'failed')
  assert.equal(result.code, 'net')
})

test('HTTP 非 2xx：记 failed(http)', async () => {
  const ask = askStub('{"choice":"idle"}', { status: 429 })
  const result = await tick({ state: state(), at: AT, config: config(), ask })
  assert.equal(result.outcome, 'failed')
  assert.equal(result.code, 'http')
})

test('投递失败也算 failed：她说要做，宿主没接住', async () => {
  const ask = askStub('{"choice":"free_turn"}')
  const result = await tick({
    state: state(), at: AT, config: config(), ask,
    post: async () => { throw new Error('no main session') },
  })
  assert.equal(result.outcome, 'failed')
  assert.equal(result.code, 'deliver')
  /* 没送达就不算做了事。 */
  assert.equal(result.state.consecutiveIdle, 0)
})

test('世界池为空时仍能决策：不崩、不伪造观察', async () => {
  const ask = askStub('{"choice":"idle"}')
  const result = await tick({ state: state(), at: AT, config: config(), world: '', ask })
  assert.equal(result.outcome, 'idle')
  assert.equal(ask.calls.length, 1)
})

test('题面里带上了世界快照，且明确写出候选', async () => {
  const ask = askStub('{"choice":"idle"}')
  await tick({
    state: state(), at: AT, config: config(),
    world: '【眼前】桌上有一杯凉掉的咖啡（3 分钟前）',
    recent: '主人：我先去忙一会儿',
    ask,
  })
  const request = ask.calls[0]
  assert.match(request.user, /【眼前】桌上有一杯凉掉的咖啡/)
  assert.match(request.user, /【刚才你们聊到】/)
  assert.match(request.user, /idle — /)
  assert.match(request.user, /free_turn — /)
  /* 世界快照只在题面里，不在 system（D4）。 */
  assert.equal(request.system.includes('咖啡'), false)
})

test('decide 单独可用：不合法答案不被猜成动作', async () => {
  const result = await decide({ world: '', ask: async () => ({ text: '{"choice":"take_a_nap"}', status: 200 }) })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'unknown-choice')
})

test('默认关闭：不 enabled 就不跳', () => {
  assert.equal(DEFAULTS.enabled, false)
  /* 这条是 D13 在代码里的样子：装上不等于会跳。 */
})

test('hostStatus：任何一个 agent 在跑就算忙', async () => {
  const { hostStatus } = await import('../plugins/dsh-heartflow/index.js')
  const ctx = list => ({ get: service => (service === 'agents' ? { list } : undefined) })
  assert.equal(hostStatus(ctx(() => [{ status: 'running' }, { status: 'idle' }])), 'running')
  assert.equal(hostStatus(ctx(() => [{ status: 'idle' }])), 'idle')
  /* 取不到服务时返回 undefined，闸门会当作「不忙」——绝不能因为取状态失败就永久停跳。 */
  assert.equal(hostStatus(ctx(() => [])), undefined)
  assert.equal(hostStatus({ get: () => undefined }), undefined)
})

test('hostStatus 不能靠 currentSelection 取会话（它没有 sessionId）', async () => {
  const { hostStatus } = await import('../plugins/dsh-heartflow/index.js')
  /* 只有 agentDefaultModel、没有 agents 时，必须给 undefined 而不是猜。 */
  const ctx = {
    get: service => (service === 'agentDefaultModel'
      ? { currentSelection: () => ({ provider: 'p', model: 'm' }) }
      : undefined),
  }
  assert.equal(hostStatus(ctx), undefined)
})
