// 白日梦 is the capability side (the read-only harness board); AutoDream is the persona side (its
// recent dreams, a manual trigger, and the prompt the owner can edit). These cases pin both tabs
// without a real host, including what a dream looks like when it produced something, when it
// produced nothing, and when it failed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

function harness(daydream, status = { ok: true, harnessRoot: 'C:/dsh-home/harness' }) {
  const states = [], effects = [], requests = []
  let cursor = 0, first = true, exports
  const react = {
    createElement: (type, props, ...children) => typeof type === 'function' ? type({ ...props, children }) : ({ type, props: props ?? {}, children }),
    Fragment: 'fragment',
    useState: initial => { const index = cursor++; if (!(index in states)) states[index] = initial; return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value }] },
    useEffect: fn => { if (first) effects.push(fn) }, useCallback: fn => fn, useRef: value => ({ current: value }),
  }
  const source = readFileSync('plugins/dsh-evolution/src/client.js', 'utf8')
    // The panel file is checked in with CRLF on Windows, so the anchor tolerates a carriage return.
    .replace(/return \{\r?\n      inject: \['slots', 'layout'\]/, "return { DaydreamTab, DreamTab, inject: ['slots', 'layout']")
  runInNewContext(source, {
    window: { __ModuleLoader__: { load: ({ factory }) => { exports = factory(() => react) } } },
    AbortController, setTimeout, clearTimeout,
    fetch: async (url, init = {}) => {
      const body = init.body ? JSON.parse(init.body) : undefined
      requests.push({ url, body })
      const data = typeof daydream === 'function'
        ? await daydream(url, body)
        : url.endsWith('/status') ? status : daydream
      return { ok: data?.ok !== false, json: async () => data }
    },
  })
  const settle = async () => { effects.forEach(fn => fn()); effects.length = 0; await new Promise(resolve => setImmediate(resolve)) }
  const mount = () => { cursor = 0; return exports.DaydreamTab({ refreshKey: 0, notify: () => {} }) }
  const mountDream = () => { cursor = 0; return exports.DreamTab({ refreshKey: 0, notify: () => {} }) }
  const render = () => mount()
  const renderDream = () => mountDream()
  return {
    requests, render, renderDream,
    load: async () => { mount(); first = false; await settle(); return mount() },
    loadDream: async () => { mountDream(); first = false; await settle(); return mountDream() },
  }
}
function textOf(tree) { return tree && typeof tree === 'object' ? tree.children.flat(Infinity).map(textOf).join(' ') : String(tree ?? '') }
function nodes(tree) { return tree && typeof tree === 'object' ? [tree, ...tree.children.flat(Infinity).flatMap(nodes)] : [] }
const findButton = (tree, label) => nodes(tree).find(node => node?.props?.onClick && textOf(node).trim() === label)

const empty = {
  ok: true,
  gate: { lastVerdict: null },
  refinements: [],
  live: [],
  archive: { dream: { requests: 0, lastAt: null }, daydream: { windows: 0, lastAt: null } },
}

const full = {
  ok: true,
  gate: { lastVerdict: 'approved', lastAt: '2026-12-03T10:00:00.000Z', lastReason: '两个会话印证了同一条教训', reviews: 3 },
  refinements: [
    { id: 'r1', summary: '记住发布前跑测试', scope: 'global', committedAt: '2026-12-03T09:00:00.000Z', sessionKey: null, rollbackOf: null, applied: 2, rejected: 1 },
    { id: 'r2', summary: '会话内更正工具用法', scope: 'session', committedAt: '2026-12-02T09:00:00.000Z', sessionKey: 'store-1234', rollbackOf: null, applied: 1, rejected: 0 },
  ],
  live: [{ skillId: 'diva-x', version: 3, bundleDigest: 'digest-0123456789', publicationId: 'pub-1', publishedAt: '2026-12-03T08:00:00.000Z' }],
  archive: { dream: { requests: 4, lastAt: '2026-11-01T00:00:00.000Z' }, daydream: { windows: 9, lastAt: '2026-11-02T00:00:00.000Z' } },
}

const dreamJournal = (extra = {}) => ({
  ok: true,
  subjectId: 'subject_x',
  config: { enabled: true, cooldownHours: 12, maxRefs: 300, maxSessions: 6 },
  gate: { at: '2026-12-04T00:00:00.000Z', eligible: false, reason: 'cooldown' },
  runs: [],
  sessions: 2,
  prompt: { source: 'default', digest: 'abc123abc123', savedAt: null, versions: [] },
  ...extra,
})

test('the empty page names continual-harness and says the gap is not a failure', async () => {
  const app = harness(empty)
  const text = textOf(await app.load())
  for (const title of ['运行状态', '最近精炼', '已发布技能']) assert.match(text, new RegExp(title))
  assert.match(text, /进化由 continual-harness 驱动/)
  assert.ok(text.includes('C:/dsh-home/harness'), 'the empty state names the harness home')
  assert.match(text, /还没有发生过精炼，不是功能坏了/)
  assert.match(text, /归档（旧实现，只读）/)
  assert.match(text, /不会再新增/)
  assert.match(text, /还没有精炼记录/)
  assert.match(text, /还没有已发布的技能/)
})

test('the three cards render the gate verdict, refinement rows and live skills', async () => {
  const app = harness(full)
  const text = textOf(await app.load())
  // 运行状态: the last verdict, why, and when.
  assert.match(text, /已应用/)
  assert.match(text, /两个会话印证了同一条教训/)
  assert.match(text, /近期复审 3 次/)
  // 最近精炼: summary, scope, applied/rejected counts.
  assert.match(text, /记住发布前跑测试/)
  assert.match(text, /应用 2 条/)
  assert.match(text, /拒绝 1 条/)
  assert.match(text, /会话内更正工具用法/)
  assert.match(text, /会话 store-12/)
  // 已发布技能: id, version and publication time.
  assert.match(text, /diva-x/)
  assert.match(text, /v3/)
  assert.match(text, /发布于/)
  // Footer: the retired capability journal, and a pointer to the persona tab.
  assert.match(text, /旧白日梦窗口 9 个/)
  assert.doesNotMatch(text, /AutoDream 请求/, 'the retired AutoDream archive moved to the AutoDream tab')
  assert.match(text, /人格链（AutoDream）在「AutoDream」页/)
})

test('a failed read reports the failure instead of claiming nothing ever happened', async () => {
  const app = harness(url => ({ ok: false, code: 'EVOLUTION_FAILED', error: url.endsWith('/status') ? '状态读取失败' : '接口不可用' }))
  const text = textOf(await app.load())
  assert.match(text, /接口不可用/)
  assert.doesNotMatch(text, /不是功能坏了/)
})

test('the two chains have their own tabs: 白日梦 is capability, AutoDream is persona', () => {
  const source = readFileSync('plugins/dsh-evolution/src/client.js', 'utf8')
  const start = source.indexOf('const TABS = [')
  const block = source.slice(start, source.indexOf('\n    ]', start))
  const ids = [...block.matchAll(/\['([a-z]+)', '([^']+)'\]/g)].map(match => match[1])
  assert.deepEqual(ids, ['overview', 'daydream', 'dream', 'approvals', 'entries', 'benchmark', 'settings'])
  // 白日梦 reads and runs only the capability chain: no dream journal, no prompt editor, no button.
  const daydream = source.slice(source.indexOf('function DaydreamTab('), source.indexOf('function DreamTab('))
  assert.doesNotMatch(daydream, /\/dream/, 'the capability tab must not call the persona chain')
  assert.doesNotMatch(daydream, /DreamPromptCard/)
  assert.doesNotMatch(daydream, /最近的梦/)
  // AutoDream owns the journal, the manual trigger and the prompt.
  const dream = source.slice(source.indexOf('function DreamTab('), source.indexOf('function EvolutionPanel('))
  assert.match(dream, /\/dream\/run/)
  assert.match(dream, /DreamPromptCard/)
  assert.match(source, /else if \(tab === 'dream'\) content = h\(DreamTab/)
})

test('a dream that produced a proposal shows its narrative, counts and where the candidate went', async () => {
  const app = harness(url => url.includes('/dream/prompt') ? { ok: true, text: 'P {{persona}} {{turns}} {{schema}}', source: 'default', versions: [] }
    : url.endsWith('/dream') ? dreamJournal({
      runs: [{
        id: 'dream_1', at: '2026-12-04T00:00:00.000Z', trigger: 'automatic', outcome: 'dreamed',
        dream: '我梦到他不想我替他道歉。', refs: { sessions: 2, messages: 9 }, field: 'RELATIONSHIP',
        candidateId: 'cand-1', reason: '人格：RELATIONSHIP · 他的原话',
      }],
      gate: { at: '2026-12-04T00:00:00.000Z', eligible: false, reason: 'dreamed:人格：RELATIONSHIP' },
    })
      : empty)
  const text = textOf(await app.loadDream())
  assert.match(text, /我梦到他不想我替他道歉/)
  assert.match(text, /出了提案/)
  assert.match(text, /2 会话 \/ 9 条原话/)
  assert.match(text, /人格 · RELATIONSHIP/)
  assert.match(text, /已进人格面板，等人批/)
  assert.match(text, /上一次做梦留下了一条提案/)
})

test('a dream that changed nothing is a normal outcome, not an error', async () => {
  const app = harness(url => url.includes('/dream/prompt') ? { ok: true, text: 'P {{persona}} {{turns}} {{schema}}', source: 'default', versions: [] }
    : url.endsWith('/dream') ? dreamJournal({
      runs: [{ id: 'dream_2', at: '2026-12-04T00:00:00.000Z', trigger: 'automatic', outcome: 'empty', dream: '今晚没梦见什么。', refs: { sessions: 1, messages: 6 }, reason: '他只是在派活' }],
      gate: { at: '2026-12-04T00:00:00.000Z', eligible: false, reason: 'cooldown_empty' },
    })
      : empty)
  const text = textOf(await app.loadDream())
  assert.match(text, /今晚没梦见什么/)
  assert.match(text, /什么都没改/)
  assert.match(text, /刚做过一次空梦，短冷却中/)
  assert.doesNotMatch(text, /已进审批/)
})

test('a failed dream surfaces its reason and keeps the button available', async () => {
  const app = harness(url => url.includes('/dream/prompt') ? { ok: true, text: 'P {{persona}} {{turns}} {{schema}}', source: 'default', versions: [] }
    : url.endsWith('/dream') ? dreamJournal({
      runs: [{ id: 'dream_3', at: '2026-12-04T00:00:00.000Z', trigger: 'manual', outcome: 'failed', refs: { sessions: 1, messages: 6 }, reason: 'model-failed: connection error' }],
      gate: { at: '2026-12-04T00:00:00.000Z', eligible: false, reason: 'failed:model-failed: connection error' },
    })
      : empty)
  const view = await app.loadDream()
  const text = textOf(view)
  assert.match(text, /失败/)
  assert.match(text, /model-failed: connection error/)
  assert.match(text, /上一次做梦失败/)
  assert.ok(findButton(view, '现在做一次梦'), 'a failed dream can be retried by hand')
})

test('the manual button asks for one dream and reports what came back', async () => {
  const app = harness((url, body) => url.endsWith('/dream/run')
    ? { ok: true, outcome: 'empty', dream: '没做梦。', reason: '只下了任务', refs: { sessions: 1, messages: 7 } }
    : url.includes('/dream/prompt') ? { ok: true, text: 'P {{persona}} {{turns}} {{schema}}', source: 'default', versions: [] }
      : url.endsWith('/dream') ? dreamJournal() : empty)
  const view = await app.loadDream()
  findButton(view, '现在做一次梦').props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  const run = app.requests.find(item => item.url.endsWith('/dream/run'))
  assert.ok(run, 'the run route was called')
  assert.match(textOf(app.renderDream()), /本次：什么都没改/)
})

test('the prompt card saves the owner text and refuses one that lost a placeholder', async () => {
  const app = harness((url, body) => {
    if (url.includes('/dream/prompt') && body?.text !== undefined) {
      return body.text.includes('{{turns}}')
        ? { ok: true, digest: 'newdigest123', savedAt: '2026-12-04T00:00:00.000Z' }
        : { ok: false, code: 'DREAM_PROMPT_PLACEHOLDER_MISSING', error: '提示词缺少占位符：{{turns}}' }
    }
    if (url.includes('/dream/prompt')) return { ok: true, text: '规则 {{persona}} {{turns}} {{schema}}', source: 'default', savedAt: null, versions: [] }
    if (url.endsWith('/dream')) return dreamJournal()
    return empty
  })
  const view = await app.loadDream()
  assert.match(textOf(view), /做梦提示词/)
  assert.match(textOf(view), /当前：内置默认/)
  const textarea = nodes(view).find(node => node?.type === 'textarea')
  textarea.props.onChange({ target: { value: '只有 {{persona}} 和 {{schema}}' } })
  findButton(app.renderDream(), '保存').props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.match(textOf(app.renderDream()), /缺少占位符：\{\{turns\}\}/)
  assert.doesNotMatch(textOf(app.renderDream()), /已保存/)
  const save = app.requests.find(item => item.body?.text !== undefined)
  assert.equal(save.url, '/dsh-evolution/api/dream/prompt')
})

