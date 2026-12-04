// 审批 is where a person approves skill candidates, and the only place the evolution panel decides
// anything. These cases pin three things: nothing is approved before its diff is opened, the decision
// goes to the harness owner rather than a shared write path, and the old conversation tab is gone.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

function harness(approvals, options = {}) {
  const states = [], effects = [], requests = []
  let cursor = 0, first = true, exports
  const pending = options.pending ?? [{ candidateId: 'c1', bundle: [{ name: 'SKILL.md', content: 'a\nb' }], baselineBundle: [{ name: 'SKILL.md', content: 'a' }] }]
  const react = {
    createElement: (type, props, ...children) => typeof type === 'function' ? type({ ...props, children }) : ({ type, props: props ?? {}, children }),
    Fragment: 'fragment',
    useState: initial => { const index = cursor++; if (!(index in states)) states[index] = initial; return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value }] },
    useEffect: fn => { if (first) effects.push(fn) }, useCallback: fn => fn, useRef: value => ({ current: value }),
  }
  const source = readFileSync('plugins/dsh-evolution/src/client.js', 'utf8')
    // The panel file is checked in with CRLF on Windows, so the anchor tolerates a carriage return.
    .replace(/return \{\r?\n      inject: \['slots', 'layout'\]/, "return { ApprovalBoard, inject: ['slots', 'layout']")
  runInNewContext(source, {
    window: { __ModuleLoader__: { load: ({ factory }) => { exports = factory(() => react) } } },
    AbortController, setTimeout, clearTimeout,
    fetch: async (url, init = {}) => {
      const body = init.body ? JSON.parse(init.body) : undefined
      requests.push({ url, body })
      let data
      if (String(url).includes('/panel/pending')) data = options.pendingFailed ? { ok: false, error: '组件不可用' } : { ok: true, pending }
      else if (String(url).includes('/panel/decide')) data = { ok: true }
      else if (String(url).includes('/approvals')) data = typeof approvals === 'function' ? await approvals(url) : approvals
      else data = { ok: true }
      return { ok: data?.ok !== false, json: async () => data }
    },
  })
  const settle = async () => { effects.forEach(fn => fn()); effects.length = 0; await new Promise(resolve => setImmediate(resolve)) }
  const mount = () => { cursor = 0; return exports.ApprovalBoard({ refreshKey: 0 }) }
  return { requests, load: async () => { mount(); first = false; await settle(); return mount() }, render: mount }
}
function nodes(tree) { return tree && typeof tree === 'object' ? [tree, ...tree.children.flat(Infinity).flatMap(nodes)] : [] }
function textOf(tree) { return tree && typeof tree === 'object' ? tree.children.flat(Infinity).map(textOf).join(' ') : String(tree ?? '') }
const findButton = (tree, label) => nodes(tree).find(node => node?.props?.onClick && textOf(node).trim() === label)
const crop = () => new Promise(resolve => setImmediate(resolve))

const row = extra => ({
  id: 'skill:c1', ownerId: 'c1', kind: 'skill', source: 'manual', target: 'rebuild-plugin-lib',
  summary: '先重建 lib 再重启', diff: { files: [], added: 6, removed: 2 },
  evidence: { total: 20, sessions: 1, sessionIds: ['s1'] }, digest: 'b'.repeat(64),
  requestId: 'refine:x', stagedAt: '2026-12-04T00:00:00.000Z', stale: false, status: 'pending', supersededBy: null, ...extra,
})
const board = items => ({ ok: true, partial: false, failed: [], total: items.length, items })

test('the board lists skill candidates with their size, evidence and time', async () => {
  const app = harness(board([row()]))
  const text = textOf(await app.load())
  assert.match(app.requests[0].url, /\/approvals$/)
  assert.doesNotMatch(app.requests[0].url, /scope=/)
  assert.match(text, /技能候选/)
  assert.match(text, /rebuild-plugin-lib/)
  assert.match(text, /先重建 lib 再重启/)
  assert.match(text, /\+6 \/ −2/)
  assert.match(text, /20 条证据/)
  assert.match(text, /手动/)
})

test('a candidate cannot be approved before its diff is opened', async () => {
  const app = harness(board([row()]))
  const collapsed = await app.load()
  assert.ok(findButton(collapsed, '看差异'), 'the row offers a review action')
  assert.equal(findButton(collapsed, '批准'), undefined, 'no approve button before review')
  findButton(collapsed, '看差异').props.onClick()
  await crop()
  const expanded = app.render()
  assert.ok(findButton(expanded, '批准'), 'approve appears once the material is shown')
})

test('approving sends the digest to the harness owner, not to a shared write path', async () => {
  const app = harness(board([row()]))
  const opened = await app.load()
  findButton(opened, '看差异').props.onClick()
  await crop()
  const expanded = app.render()
  assert.match(textOf(expanded), /SKILL\.md/, 'the bundle diff is rendered')
  findButton(expanded, '批准').props.onClick()
  await crop()
  const decision = app.requests.find(item => item.url.endsWith('/panel/decide'))
  assert.ok(decision, 'the harness owner receives the decision')
  assert.deepEqual(decision.body, { candidateId: 'c1', decision: 'approved', confirm: true, expectedBundleDigest: 'b'.repeat(64) })
  assert.equal(app.requests.some(item => item.url.includes('/dsh-laputa') || item.url.includes('/dsh-memory')), false, 'no cross-owner write')
})

test('the empty state says where the other two kinds are approved', async () => {
  const text = textOf(await harness(board([])).load())
  assert.match(text, /没有待批技能/)
  assert.match(text, /人格.*面板审批/)
  assert.match(text, /记忆卡片/)
})

test('a failed read is reported, and never rendered as an empty queue', async () => {
  const app = harness({ ok: true, partial: true, failed: ['harness'], total: 0, items: [] })
  const view = await app.load()
  const text = textOf(view)
  assert.match(text, /技能来源暂时取不到/)
  assert.match(text, /不代表没有待批候选/)
  assert.doesNotMatch(text, /没有待批技能/)
})

test('the conversation tab is gone, and nothing in the client approves a persona or a memory pin', () => {
  const source = readFileSync('plugins/dsh-evolution/src/client.js', 'utf8')
  assert.doesNotMatch(source, /conversation\.view/)
  assert.doesNotMatch(source, /evolution-approvals/)
  assert.doesNotMatch(source, /decide-pin/)
  assert.doesNotMatch(source, /candidate\/decide/)
  assert.doesNotMatch(source, /scope=session/)
})
