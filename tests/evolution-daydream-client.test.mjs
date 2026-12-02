// The daydream page is the only place the short review window is visible: it has no Session, so without
// it the operator sees nothing between "the window ran" and "a candidate showed up in the approval page".
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

function harness(snapshot, handler = () => ({})) {
  const states = [], effects = [], requests = []
  let cursor = 0, first = true, exports
  const react = {
    createElement: (type, props, ...children) => typeof type === 'function' ? type({ ...props, children }) : ({ type, props: props ?? {}, children }),
    Fragment: 'fragment',
    useState: initial => { const index = cursor++; if (!(index in states)) states[index] = initial; return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value }] },
    useEffect: fn => { if (first) effects.push(fn) }, useCallback: fn => fn, useRef: value => ({ current: value }),
  }
  const source = readFileSync('plugins/dsh-evolution/src/client.js', 'utf8')
    .replace(/return \{\n      inject: \['slots', 'layout'\]/, "return { DaydreamTab, inject: ['slots', 'layout']")
  runInNewContext(source, {
    window: { __ModuleLoader__: { load: ({ factory }) => { exports = factory(() => react) } } },
    AbortController, setTimeout, clearTimeout,
    fetch: async (url, init = {}) => {
      const body = init.body ? JSON.parse(init.body) : undefined
      requests.push({ url, body })
      const data = body !== undefined ? await handler(url, body) : typeof snapshot === 'function' ? await snapshot(url) : snapshot
      return { ok: true, json: async () => data }
    },
  })
  const settle = async () => { effects.forEach(fn => fn()); effects.length = 0; await new Promise(resolve => setImmediate(resolve)) }
  /** Mount once (runs effects), settle, then render again with the state the effects produced. */
  const load = async () => {
    cursor = 0; exports.DaydreamTab({ refreshKey: 0 }); first = false
    await settle()
    cursor = 0
    return exports.DaydreamTab({ refreshKey: 0 })
  }
  const render = () => { cursor = 0; return exports.DaydreamTab({ refreshKey: 0 }) }
  return { requests, load, render }
}
function nodes(tree) { return tree && typeof tree === 'object' ? [tree, ...tree.children.flat(Infinity).flatMap(nodes)] : [] }
function textOf(tree) { return tree && typeof tree === 'object' ? tree.children.flat(Infinity).map(textOf).join(' ') : String(tree ?? '') }
const findButton = (tree, label) => nodes(tree).find(node => node?.props?.onClick && textOf(node).trim() === label)

const snapshot = {
  ok: true,
  config: { enabled: true, minToolCalls: 10, minTurns: 3, throttleMs: 90000, delayMs: 20000, dailyWindows: 60 },
  today: 3, sessions: 2,
  windows: [
    { id: 'daydream_1', at: '2026-12-02T01:00:00.000Z', sessionId: 's1', verdict: 'noop', calls: 1, refs: 12, ms: 1800, reason: 'nothing worth persisting' },
    { id: 'daydream_2', at: '2026-12-02T01:05:00.000Z', sessionId: 's1', verdict: 'staged', calls: 2, refs: 9, ms: 2400, skillId: 'diva-x', candidateId: 'cand-1' },
  ],
}

test('the daydream page shows the heartbeat: verdicts, call counts, material size and today’s budget', async () => {
  const app = harness(snapshot)
  const text = textOf(await app.load())
  assert.match(text, /无事可记/)
  assert.match(text, /已产出候选/)
  assert.match(text, /1 次调用/)
  assert.match(text, /2 次调用/)
  assert.match(text, /diva-x/)
  assert.match(text, /今日 3 \/ 60/)
  assert.match(text, /2 个会话/)
})

test('saving sends only whitelisted fields, with seconds converted back to milliseconds', async () => {
  const app = harness(snapshot)
  const tree = await app.load()
  const save = findButton(tree, '保存')
  assert.ok(save, 'the settings card offers a save action')
  const isConfigPost = item => item.url.endsWith('/daydream/config')
  const before = app.requests.filter(isConfigPost).length
  save.props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  const saved = app.requests.filter(isConfigPost)
  assert.equal(saved.length, before + 1, `the save action posts once (before=${before}, after=${saved.length}, urls=${app.requests.map(item => item.url).join(',')})`)
  assert.deepEqual(saved.at(-1).body, { enabled: true, minToolCalls: 10, minTurns: 3, throttleMs: 90000, dailyWindows: 60 })
})

test('a settings save failure is shown instead of silently swallowed', async () => {
  const app = harness(snapshot, () => ({ ok: false, code: 'DAYDREAM_SETTING', error: 'Invalid Daydream setting dailyWindows' }))
  const tree = await app.load()
  findButton(tree, '保存').props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.match(textOf(app.render()), /Invalid Daydream setting dailyWindows/)
})

test('the empty state says what to do, not just that there is nothing', async () => {
  const app = harness({ ...snapshot, windows: [], today: 0, sessions: 0 })
  const text = textOf(await app.load())
  assert.match(text, /还没有窗口/)
  assert.match(text, /10 次工具调用/)
})
