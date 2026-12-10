// The turn-tail badge is read-only decoration, so these cases pin exactly what it may say and,
// just as important, that it says nothing when there is nothing to say. A footer line that
// guesses, blocks a turn or throws into the chat is worse than no footer line at all.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const SOURCE = readFileSync('plugins/dsh-daydream-badge/src/client.js', 'utf8')
const MINUTE = 60_000

const OFFLINE = Symbol('offline')

/** One read of the plugin: fake React hooks, a fake fetch, and the real registration path. */
function boot(handler) {
  const requests = []
  const trees = []
  let cursor = 0
  const useEffectCalls = []
  const React = {
    createElement: (type, props, ...children) => (typeof type === 'function'
      ? type({ ...(props ?? {}), children })
      : { type, props: props ?? {}, children }),
    Fragment: 'fragment',
    useState: (initial) => {
      const index = cursor++
      if (!(index in trees)) trees[index] = typeof initial === 'function' ? initial() : initial
      return [trees[index], (value) => { trees[index] = typeof value === 'function' ? value(trees[index]) : value }]
    },
    useEffect: (effect) => { useEffectCalls.push(effect) },
    useCallback: (fn) => fn,
    useRef: (value) => ({ current: value }),
  }
  let exports
  runInNewContext(SOURCE, {
    window: { __ModuleLoader__: { load: ({ factory }) => { exports = factory(() => React) } } },
    fetch: async (url) => {
      requests.push(String(url))
      const body = await handler(String(url))
      if (body === OFFLINE) throw new Error('console offline')
      return { ok: true, json: async () => body }
    },
    setImmediate,
    setTimeout,
    clearTimeout,
  })

  const registration = { slot: null, options: null, component: null }
  const effects = []
  exports.apply({
    effect: (effect) => { effects.push(effect) },
    slots: {
      inject: (name, install) => { registration.slot = name; install() },
      register: (options, component) => {
        registration.options = options
        registration.component = component
        return () => {}
      },
    },
  })

  const render = (props) => {
    cursor = 0
    return registration.component(props)
  }
  /** First paint, then let the effect's read settle, then the paint that shows the answer. */
  const load = async (props) => {
    render(props)
    for (const effect of useEffectCalls.splice(0)) effect()
    await new Promise(resolve => setImmediate(resolve))
    await new Promise(resolve => setImmediate(resolve))
    return render(props)
  }
  return { registration, requests, render, load }
}

function nodes(tree) {
  return tree && typeof tree === 'object' ? [tree, ...tree.children.flat(Infinity).flatMap(nodes)] : []
}

function textOf(tree) {
  return tree && typeof tree === 'object' ? tree.children.flat(Infinity).map(textOf).join('') : String(tree ?? '')
}

const emptyDaydream = () => ({
  ok: true,
  gate: { lastVerdict: null, lastAt: null, lastReason: '', reviews: 0 },
  refinements: [],
  live: [],
  archive: { dream: { requests: 0, lastAt: null }, daydream: { windows: 0, lastAt: null } },
})
const emptyApprovals = () => ({ ok: true, items: [] })

/** The console as the plugin reads it: one handler per path. */
const consoleWith = ({ daydream = emptyDaydream(), approvals = emptyApprovals() } = {}) => (url) => (
  url.includes('/approvals') ? approvals : daydream
)

test('it registers one turn-tail entry at order 15, beside the usage row', () => {
  const app = boot(consoleWith())
  assert.equal(app.registration.slot, 'conversation.chat.turnTail')
  assert.equal(app.registration.options.name, 'conversation.chat.turnTail')
  assert.equal(app.registration.options.id, 'daydream-badge')
  assert.equal(app.registration.options.order, 15)
  assert.equal(typeof app.registration.component, 'function')
})

test('pending skill candidates win over every recent event and outlive their window', async () => {
  const app = boot(consoleWith({
    daydream: {
      ...emptyDaydream(),
      gate: { lastVerdict: 'rejected', lastAt: new Date(Date.now() - MINUTE).toISOString(), lastReason: '没有新内容', reviews: 3 },
      refinements: [{ id: 'r1', summary: '改写入', scope: 'session', committedAt: new Date(Date.now() - 2 * MINUTE).toISOString(), sessionKey: 'session-1', applied: 1, rejected: 0 }],
    },
    approvals: {
      ok: true,
      scope: 'global',
      items: [{ id: 'skill:a', kind: 'skill' }, { id: 'persona:b', kind: 'persona' }, { id: 'skill:c', kind: 'skill' }],
    },
  }))
  const tree = await app.load({ sessionId: 'session-1' })
  assert.equal(textOf(tree), '2 候选待批', 'only skill rows count, and the count is theirs')
  assert.equal(nodes(tree)[0].props['data-daydream-badge'], 'candidates')
  assert.equal(nodes(tree)[0].props.onClick, undefined, 'a waiting count is not a button')
})

test('a refinement of this conversation inside ten minutes says 已精炼 with its edit counts', async () => {
  const app = boot(consoleWith({
    daydream: {
      ...emptyDaydream(),
      refinements: [
        { id: 'old', summary: '更早', committedAt: new Date(Date.now() - 9 * MINUTE).toISOString(), sessionKey: 'session-1', applied: 0, rejected: 0 },
        { id: 'new', summary: '补上失败重试', committedAt: new Date(Date.now() - 3 * MINUTE - 5_000).toISOString(), sessionKey: 'session-1', applied: 2, rejected: 1 },
      ],
    },
  }))
  const tree = await app.load({ sessionId: 'session-1' })
  assert.match(textOf(tree), /^已精炼 · 3 分钟前 \+2 \/ -1$/)
  assert.equal(nodes(tree)[0].props['data-daydream-badge'], 'refined')
})

test('a gate verdict of another conversation refinement still speaks, and says 无事可记', async () => {
  const app = boot(consoleWith({
    daydream: {
      ...emptyDaydream(),
      gate: { lastVerdict: 'rejected', lastAt: new Date(Date.now() - 90_000).toISOString(), lastReason: '这一轮没达到门槛', reviews: 4 },
      refinements: [{ id: 'r2', summary: '别人的', committedAt: new Date(Date.now() - MINUTE).toISOString(), sessionKey: 'session-2', applied: 1, rejected: 0 }],
    },
  }))
  const tree = await app.load({ sessionId: 'session-1' })
  assert.equal(textOf(tree), '白日梦：无事可记')
  assert.equal(nodes(tree)[0].props['data-daydream-badge'], 'gate')
  assert.equal(nodes(tree)[0].props.title, '这一轮没达到门槛', 'the reason travels in the tooltip, not in the line')
})

test('an approved gate inside ten minutes says 已产出', async () => {
  const app = boot(consoleWith({
    daydream: {
      ...emptyDaydream(),
      gate: { lastVerdict: 'approved', lastAt: new Date(Date.now() - 4 * MINUTE).toISOString(), lastReason: '有可改进的', reviews: 5 },
    },
  }))
  assert.equal(textOf(await app.load({ sessionId: 'session-1' })), '白日梦：已产出')
})

test('nothing inside the window renders nothing instead of a placeholder', async () => {
  const app = boot(consoleWith({
    daydream: {
      ...emptyDaydream(),
      gate: { lastVerdict: 'approved', lastAt: new Date(Date.now() - 31 * MINUTE).toISOString(), lastReason: '旧了', reviews: 1 },
      refinements: [{ id: 'r3', summary: '旧精炼', committedAt: new Date(Date.now() - 11 * MINUTE).toISOString(), sessionKey: 'session-1', applied: 1, rejected: 0 }],
    },
  }))
  assert.equal(await app.load({ sessionId: 'session-1' }), null)
})

test('an unreadable console renders nothing and does not throw into the chat', async () => {
  const app = boot(() => OFFLINE)
  assert.equal(await app.load({ sessionId: 'session-1' }), null)
  assert.equal(app.requests.length, 2, 'both reads were attempted, both failed quietly')
})

test('mounts inside the cache window share one read per path', async () => {
  const app = boot(consoleWith({
    daydream: { ...emptyDaydream(), gate: { lastVerdict: 'rejected', lastAt: new Date(Date.now() - MINUTE).toISOString(), lastReason: '', reviews: 1 } },
  }))
  await app.load({ sessionId: 'session-1' })
  await app.load({ sessionId: 'session-1' })
  assert.deepEqual(app.requests, ['/dsh-evolution/api/daydream', '/dsh-evolution/api/approvals'])
})

test('the shipped file carries no inline style object or attribute', () => {
  assert.doesNotMatch(SOURCE, /style\s*:/)
  assert.doesNotMatch(SOURCE, /style=\{/)
})
