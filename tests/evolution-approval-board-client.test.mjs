// The approval board is where a person actually decides. These cases pin two things: a session page
// shows the session's rows plus the global remainder, and nothing can be approved before it is opened.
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
    .replace(/return \{\n      inject: \['slots', 'layout'\]/, "return { ApprovalBoard, inject: ['slots', 'layout']")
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
  const mount = props => { cursor = 0; return exports.ApprovalBoard({ refreshKey: 0, ...props }) }
  const load = async props => { mount(props); first = false; await settle(); return mount(props) }
  return { requests, load, render: props => mount(props) }
}
function nodes(tree) { return tree && typeof tree === 'object' ? [tree, ...tree.children.flat(Infinity).flatMap(nodes)] : [] }
function textOf(tree) { return tree && typeof tree === 'object' ? tree.children.flat(Infinity).map(textOf).join(' ') : String(tree ?? '') }
const findButton = (tree, label) => nodes(tree).find(node => node?.props?.onClick && textOf(node).trim() === label)

const row = extra => ({
  id: 'memory:p1', ownerId: 'p1', kind: 'memory', source: 'model', target: 'rec1', summary: 'keep this',
  diff: null, evidence: { total: 1, sessions: 1, sessionIds: ['s1'] }, digest: 'rec1',
  requestId: null, stagedAt: '2026-12-01T00:00:00.000Z', stale: false, status: 'pending', supersededBy: null, ...extra,
})

test('the session page lists its own rows and points at the global queue', async () => {
  const app = harness({ ok: true, scope: 'session:s1', partial: false, failed: [], total: 1, globalTotal: 3, items: [row()] })
  const text = textOf(await app.load({ sessionId: 's1' }))
  assert.match(app.requests[0].url, /scope=session%3As1|scope=session:s1/)
  assert.match(text, /记忆 · rec1/)
  assert.match(text, /本会话 1 条证据/)
  assert.match(text, /全局还有 2 条待批/)
})

test('a row cannot be approved before its material is opened', async () => {
  const app = harness({ ok: true, scope: 'global', partial: false, failed: [], total: 1, globalTotal: 1, items: [row()] })
  const collapsed = await app.load({})
  assert.ok(findButton(collapsed, '看差异'), 'the row offers a review action')
  assert.equal(findButton(collapsed, '批准'), undefined, 'no approve button before review')
  const opened = await app.load({})
  findButton(opened, '看差异').props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  const expanded = app.render({})
  assert.ok(findButton(expanded, '批准'), 'approve appears once the material is shown')
  assert.match(textOf(expanded), /记忆常驻提案没有 diff/)
})

test('approving sends the owner id and decision to that owner, not to a shared write path', async () => {
  const app = harness((url) => url.includes('/approvals')
    ? { ok: true, scope: 'global', partial: false, failed: [], total: 1, globalTotal: 1, items: [row()] }
    : { ok: true })
  const opened = await app.load({})
  findButton(opened, '看差异').props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  const expanded = app.render({})
  findButton(expanded, '批准').props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  const decision = app.requests.find(item => item.url.endsWith('/actmem/decide-pin'))
  assert.ok(decision, 'the memory owner receives the decision')
  assert.deepEqual(decision.body, { id: 'p1', decision: 'approved' })
})

test('a partial answer says which source is missing instead of looking empty', async () => {
  const app = harness({ ok: true, scope: 'global', partial: true, failed: ['laputa'], total: 0, globalTotal: 0, items: [] })
  const text = textOf(await app.load({}))
  assert.match(text, /部分来源暂时取不到：laputa/)
  // "cannot see it" is not "there is nothing": the two must never be said in the same breath.
  assert.match(text, /不代表没有待批事项/)
  assert.doesNotMatch(text, /没有待批事项：/)
  assert.match(text, /无法判断有没有待批事项/)
})

test('a missing harness names the stale-build remedy, because that is what it usually is', async () => {
  const app = harness({ ok: true, scope: 'global', partial: true, failed: ['harness'], total: 0, globalTotal: 0, items: [] })
  const text = textOf(await app.load({}))
  assert.match(text, /setup-continual-harness/)
})

test('the session tab is registered right of 编队 with a session-scoped board', () => {
  const source = readFileSync('plugins/dsh-evolution/src/client.js', 'utf8')
  assert.match(source, /name: 'conversation\.view', id: 'evolution-approvals', order: 40/)
  assert.match(source, /label: \(\) => '进化审批'/)
  assert.match(source, /sessionId: props\?\.sessionId/)
  // The evolution panel keeps its own global mount of the same board.
  assert.match(source, /\['approvals', '全部待批'\]/)
})

test('the panel stylesheet is installed once for every mount, and the session tab carries the container', () => {
  const source = readFileSync('plugins/dsh-evolution/src/client.js', 'utf8')
  // Regression: the sheet used to be rendered inside `.evolution-panel`, so the conversation tab —
  // which lives outside that subtree — came out as plain HTML with no `--evo-*` variables.
  assert.doesNotMatch(source, /h\('style', null, EVO_CSS\)/)
  assert.match(source, /style\.id = 'dsh-evolution-css'/)
  assert.match(source, /style\.textContent = `\$\{EVO_CSS\}/)
  assert.match(source, /className: 'evolution-panel evo-embedded'/)
  assert.match(source, /\.evolution-panel\.evo-embedded\{/)
})
