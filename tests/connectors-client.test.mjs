import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pluginDir = join(root, 'plugins', 'dsh-connectors')

// 最近一次加载的测试替身渲染入口；walk/collectText 用它保证 hook 状态按组件对位。
let invokeComponent = (Component, props) => Component(props ?? {})

function loadClientModule(lang = 'zh-CN', options = {}) {
  let captured = null
  const fakeWindow = {
    __ModuleLoader__: {
      load(spec) {
        captured = spec
      },
    },
    fetch: (...args) => globalThis.fetch(...args),
  }
  const fakeDocument = {
    documentElement: { lang },
  }

  // 组件级 hook 状态：同一个组件的多次渲染按调用顺序对位，跨组件互不串号。
  const hookStore = new Map()
  const hookCursors = new Map()
  let currentComponent = null
  let dirty = false
  const cleanups = []
  const invoke = (Component, props) => {
    const previous = currentComponent
    let cursor = hookCursors.get(Component)
    if (cursor === undefined) {
      cursor = { value: 0 }
      hookCursors.set(Component, cursor)
    }
    const saved = cursor.value
    cursor.value = 0
    currentComponent = Component
    try {
      return Component(props ?? {})
    } finally {
      currentComponent = previous
      cursor.value = saved
    }
  }
  const fakeReact = {
    // 真 React 会把子节点放进 props.children；替身也得放，否则 {children} 取不到（StatusDot 这类纯展示组件会丢文字）。
    createElement: (type, props, ...children) => {
      const flat = children.flat()
      const nodeProps = props ?? {}
      if (flat.length > 0) nodeProps.children = flat.length === 1 ? flat[0] : flat
      return { type, props: nodeProps, children: flat }
    },
    useState(initial) {
      const slots = hookStore.get(currentComponent) ?? []
      hookStore.set(currentComponent, slots)
      let cursor = hookCursors.get(currentComponent)
      if (cursor === undefined) {
        cursor = { value: 0 }
        hookCursors.set(currentComponent, cursor)
      }
      const idx = cursor.value++
      if (!(idx in slots)) {
        slots[idx] = typeof initial === 'function' ? initial() : initial
      }
      return [
        slots[idx],
        (next) => {
          slots[idx] = typeof next === 'function' ? next(slots[idx]) : next
          dirty = true
        },
      ]
    },
    useMemo: (compute) => compute(),
    useEffect: (fn) => {
      if (options.effects !== true) return
      try {
        const cleanup = fn()
        if (typeof cleanup === 'function') cleanups.push(cleanup)
      } catch {
        /* 测试替身只关心渲染结果 */
      }
    },
    useRef: (value) => ({ current: value }),
  }

  const source = readFileSync(join(pluginDir, 'client.js'), 'utf8')
  const run = new Function('window', 'document', source)
  run(fakeWindow, fakeDocument)
  assert.ok(captured, 'client.js did not call window.__ModuleLoader__.load')
  assert.equal(captured.id, 'dsh-connectors')

  const mod = captured.factory((dep) => (dep === 'react' ? fakeReact : {}))
  invokeComponent = invoke
  const render = (Component) => {
    dirty = false
    for (let pass = 0; pass < 4; pass++) {
      const tree = invoke(Component, {})
      if (!dirty) return tree
      dirty = false
    }
    return null
  }
  return {
    mod,
    render,
    cleanupEffects() {
      while (cleanups.length > 0) {
        try {
          cleanups.pop()()
        } catch {
          /* 清理失败不影响断言 */
        }
      }
    },
  }
}

function walk(node, visit) {
  if (node === null || node === undefined || typeof node === 'boolean') return
  if (typeof node === 'string' || typeof node === 'number') return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit)
    return
  }
  visit(node)
  if (typeof node.type === 'function') {
    walk(invokeComponent(node.type, node.props), visit)
    return
  }
  for (const child of node.children ?? []) walk(child, visit)
}

function collectText(node) {
  const parts = []
  const visit = (n) => {
    if (n === null || n === undefined || typeof n === 'boolean') return
    if (typeof n === 'string' || typeof n === 'number') {
      parts.push(String(n))
      return
    }
    if (Array.isArray(n)) {
      for (const c of n) visit(c)
      return
    }
    if (typeof n.type === 'function') {
      visit(invokeComponent(n.type, n.props))
      return
    }
    for (const c of n.children ?? []) visit(c)
  }
  visit(node)
  return parts.join(' ')
}

test('manifest, cordis patch, and host entry follows DSH connector bundle contract', async () => {
  const pkg = JSON.parse(readFileSync(join(pluginDir, 'package.json'), 'utf8'))
  assert.equal(pkg.name, 'dsh-connectors')
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh?.client?.platform, 'web')

  const patch = readFileSync(join(pluginDir, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /id:\s*dsh-connectors/)
  assert.match(patch, /name:\s*dsh-connectors/)

  const host = await import(pathToFileURL(join(pluginDir, 'index.js')).href)
  assert.equal(host.name, 'dsh-connectors')
  assert.deepEqual(host.inject, ['webServer', 'connection', 'credentials', 'agents', 'tools'])
  assert.equal(typeof host.apply, 'function')
})

test('registers main panel and sidebar entry under VIVY工具', () => {
  const { mod } = loadClientModule('zh-CN')
  assert.equal(mod.name, 'dsh-connectors')
  assert.deepEqual(mod.inject, ['slots'])

  const registrations = []
  const fakeCtx = {
    slots: {
      inject: (_slot, factory) => factory(),
      register: (meta, comp) => {
        registrations.push({ meta, comp })
        return () => {}
      },
    },
  }
  mod.apply(fakeCtx)

  const main = registrations.find((r) => r.meta.name === 'main')
  const sidebar = registrations.find((r) => r.meta.name === 'sidebar.panellist')
  assert.ok(main, 'main slot registration missing')
  assert.equal(main.meta.key, 'connectors')
  assert.ok(sidebar, 'sidebar.panellist slot registration missing')
  assert.equal(sidebar.meta.id, 'connectors')
  assert.equal(sidebar.meta.order, 18)
  assert.equal(sidebar.meta.label(), '技能与连接器')

  const en = loadClientModule('en-US')
  const enRegs = []
  en.mod.apply({
    slots: {
      inject: (_s, f) => f(),
      register: (meta, comp) => { enRegs.push({ meta, comp }); return () => {} },
    },
  })
  assert.equal(enRegs.find((r) => r.meta.name === 'sidebar.panellist').meta.label(), 'Skills & Connectors')
})

test('renders SurfCore-style shell with all five connector domains and no network calls', () => {
  const originalFetch = globalThis.fetch
  let fetchCalled = 0
  globalThis.fetch = () => {
    fetchCalled++
    throw new Error('pure page must not call fetch')
  }
  try {
    const { mod, render } = loadClientModule('zh-CN')
    let Panel = null
    mod.apply({
      slots: {
        inject: (_s, f) => f(),
        register: (meta, comp) => { if (meta.name === 'main') Panel = comp; return () => {} },
      },
    })

    const tree = render(Panel)
    const styles = []
    const tabs = []
    walk(tree, (node) => {
      if (node.type === 'style') styles.push(node)
      if (node.type === 'button' && node.props?.role === 'tab') tabs.push(node)
    })

    assert.equal(styles.length, 1)
    assert.equal(styles[0].props['data-plugin'], 'dsh-connectors')
    assert.match(String(styles[0].children[0]), /\.dcon-app\{/)
    assert.match(String(styles[0].children[0]), /--dsw-alias-/)

    assert.deepEqual(
      tabs.map((tab) => collectText(tab).replace(/\s*\d+$/, '').trim()),
      ['概览', '内置能力', '技能', 'MCP', 'MSP', 'PENS'],
    )

    const text = collectText(tree)
    assert.match(text, /技能与连接器/)
    assert.match(text, /配置与预览/)

    // Switch through every category tab and toggle one switch
    tabs[1].props.onClick()
    const builtin = collectText(render(Panel))
    assert.match(builtin, /Gmail/)
    assert.match(builtin, /Google Calendar/)
    const authorizationButtons = []
    walk(render(Panel), (node) => {
      if (node.type === 'button' && collectText(node) === '连接并授权 Google') authorizationButtons.push(node)
    })
    assert.equal(authorizationButtons.length, 1)
    assert.equal(authorizationButtons[0].props.disabled, true, 'connection status is still loading')
    assert.doesNotMatch(builtin, /恢复默认示例|预览新增|生成式界面/)
    // 技能页首帧还没有宿主数据：显示读取中，不再用演示条目冒充技能。
    tabs[2].props.onClick()
    const skillsTree = render(Panel)
    const skills = collectText(skillsTree)
    assert.match(skills, /正在读取技能/)
    assert.doesNotMatch(skills, /more-faster-better-economical|dsh-oil-ui/)
    // 技能页没有底部栏：新建技能已经在工具条里，操作回执改成浮层。
    let skillsFoot = 0
    walk(skillsTree, (node) => {
      if (node.props?.className === 'dcon-foot') skillsFoot += 1
    })
    assert.equal(skillsFoot, 0, 'skills tab must not render the footer bar')
    assert.doesNotMatch(text, /Filesystem MCP|GitHub MCP|Browser \/ CDP MCP/)
    // 纯页面：到这一步为止不该有任何网络调用（MCP 页会真的去问宿主，所以先判这一步）。
    assert.equal(fetchCalled, 0)
    // MCP 标签始终在：没接入时页内给空态，入口不能消失。
    tabs[3].props.onClick()
    const mcp = collectText(render(Panel))
    assert.match(mcp, /正在读取 MCP 清单/)
    assert.doesNotMatch(mcp, /Filesystem MCP|GitHub MCP|Browser \/ CDP MCP/)
    // MSP 仍是演示卡片（有开关 + 预览底栏）；PENS 是占位页：只有 CENTER 状态与套件/能力两块，没有开关也没有底栏。
    tabs[4].props.onClick()
    const mspTree = render(Panel)
    const mspSwitches = []
    let mspFoot = 0
    walk(mspTree, (node) => {
      if (node.type === 'input' && node.props?.type === 'checkbox') mspSwitches.push(node)
      if (node.props?.className === 'dcon-foot') mspFoot += 1
    })
    assert.ok(mspSwitches.length > 0, 'MSP tab keeps its demo toggles')
    assert.equal(mspFoot, 1, 'MSP tab keeps its preview footer')

    tabs[5].props.onClick()
    const pensTree = render(Panel)
    const pensText = collectText(pensTree)
    const pensSwitches = []
    let pensFoot = 0
    walk(pensTree, (node) => {
      if (node.type === 'input' && node.props?.type === 'checkbox') pensSwitches.push(node)
      if (node.props?.className === 'dcon-foot') pensFoot += 1
    })
    assert.match(pensText, /PENS-CENTER/, 'PENS tab shows the CENTER connection block')
    assert.match(pensText, /未连接/)
    assert.match(pensText, /套件/, 'PENS tab has a bundle section')
    assert.match(pensText, /能力/, 'PENS tab has an ability section')
    assert.match(pensText, /写作套件/)
    assert.match(pensText, /改写段落/)
    assert.match(pensText, /待接入/, 'nothing is wired yet, so abilities are pending')
    assert.equal(pensSwitches.length, 0, 'placeholder PENS page has no toggles')
    assert.equal(pensFoot, 0, 'placeholder PENS page has no footer bar')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('skills tab renders the live host catalog with real model/user toggles', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  const payload = {
    ok: true,
    root: 'C:/dsh-home/skills',
    registry: true,
    complete: true,
    skills: [
      {
        name: 'alpha-skill',
        description: 'Alpha demo',
        source: 'user-dsh',
        provider: 'filesystem',
        path: 'C:/dsh-home/skills/alpha-skill/SKILL.md',
        kind: 'bundle',
        size: 64,
        modelInvocable: true,
        userInvocable: false,
        editable: true,
        reason: null,
        relativePath: 'alpha-skill/SKILL.md',
      },
      {
        name: 'gamma-skill',
        description: 'Gamma outside',
        source: 'project-dsh',
        provider: 'filesystem',
        path: 'C:/repo/.dsh/skills/gamma-skill/SKILL.md',
        kind: 'bundle',
        size: 32,
        modelInvocable: true,
        userInvocable: true,
        editable: false,
        reason: '不在我的技能目录（DSH_HOME/skills）里，面板只读',
        relativePath: null,
      },
    ],
  }
  let cleanupEffects = () => {}
  globalThis.fetch = async (url) => {
    calls.push(String(url))
    if (String(url) === '/dsh-connectors/api/skills') {
      return { ok: true, json: async () => payload }
    }
    return { ok: false, json: async () => ({ error: 'skip' }) }
  }
  try {
    const loaded = loadClientModule('zh-CN', { effects: true })
    const { mod, render } = loaded
    cleanupEffects = loaded.cleanupEffects
    let Panel = null
    mod.apply({
      slots: {
        inject: (_s, f) => f(),
        register: (meta, comp) => { if (meta.name === 'main') Panel = comp; return () => {} },
      },
    })
    render(Panel)
    await new Promise((resolve) => setImmediate(resolve))
    let tree = render(Panel)
    assert.ok(tree, 'render returned null (dirty loop)')
    const tabs = []
    walk(tree, (node) => { if (node.type === 'button' && node.props?.role === 'tab') tabs.push(node) })
    assert.ok(tabs.length >= 3, `tabs: ${tabs.map((tab) => collectText(tab)).join('|')} tree: ${collectText(tree).slice(0, 300)}`)
    tabs[2].props.onClick()
    tree = render(Panel)
    let text = collectText(tree)
    assert.match(text, /alpha-skill/)
    assert.match(text, /我的技能/)
    assert.match(text, /共 2 项技能；可改 1 项/)
    assert.match(text, /显示系统级技能（1）/)
    assert.doesNotMatch(text, /gamma-skill/, '系统级技能默认收起')

    let switches = []
    walk(tree, (node) => {
      if (node.type === 'input' && node.props?.type === 'checkbox') switches.push(node)
    })
    assert.equal(switches.length, 2, '收起时只渲染我的技能')
    assert.equal(switches.filter((node) => node.props.disabled !== true).length, 2, '只有我的技能可切换')

    // 点「显示系统级技能」把只读系统技能放出来
    let systemButton = null
    walk(tree, (node) => {
      if (node.type === 'button' && collectText(node).startsWith('显示系统级技能')) systemButton = node
    })
    assert.ok(systemButton, '系统级技能开关按钮存在')
    systemButton.props.onClick()
    tree = render(Panel)
    text = collectText(tree)
    assert.match(text, /gamma-skill/)
    assert.match(text, /系统级技能（内置 \/ 项目 \/ 插件注册，只读）/)
    assert.match(text, /不在我的技能目录/)

    switches = []
    const actionButtons = []
    walk(tree, (node) => {
      if (node.type === 'input' && node.props?.type === 'checkbox') switches.push(node)
      if (node.type === 'button') actionButtons.push(collectText(node))
    })
    assert.equal(switches.length, 4)
    assert.equal(switches.filter((node) => node.props.disabled !== true).length, 2, '系统级技能只读')
    assert.ok(actionButtons.includes('删除（移入回收站）'))
    assert.ok(actionButtons.includes('复制为我的技能'))
    assert.ok(calls.includes('/dsh-connectors/api/skills'))
  } finally {
    cleanupEffects()
    globalThis.fetch = originalFetch
  }
})

test('MCP tab always exists and renders the real patch rows the host returns', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  const rows = [
    {
      id: 'mcp-fixture',
      serverName: 'fixture',
      transport: 'stdio',
      command: 'node',
      args: ['server.js'],
      level: 'project',
      disabled: false,
      managed: true,
      toolCount: 2,
      enabledToolCount: 2,
      liveToolCount: 2,
      liveEnabledToolCount: 2,
      liveTools: ['echo', 'list_things'],
      liveEnabledTools: ['echo', 'list_things'],
      knownToolCount: 2,
      duplicate: false,
      notes: '',
    },
  ]
  const listPayload = {
    ok: true,
    rows,
    disabledState: 'ok',
    disabledIssue: null,
    paths: { project: 'C:/home/profiles/superagent-local/cordis.patch.yml', global: 'C:/home/cordis.patch.yml' },
  }
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    if (String(url) === '/dsh-connectors/api/mcp') return { ok: true, text: async () => JSON.stringify(listPayload) }
    return { ok: false, text: async () => JSON.stringify({ error: 'skip' }) }
  }
  let cleanupEffects = () => {}
  try {
    const loaded = loadClientModule('zh-CN', { effects: true })
    const { mod, render } = loaded
    cleanupEffects = loaded.cleanupEffects
    let Panel = null
    mod.apply({
      slots: {
        inject: (_s, f) => f(),
        register: (meta, comp) => { if (meta.name === 'main') Panel = comp; return () => {} },
      },
    })
    render(Panel)
    await new Promise((resolve) => setImmediate(resolve))
    let tree = render(Panel)
    const tabs = []
    walk(tree, (node) => { if (node.type === 'button' && node.props?.role === 'tab') tabs.push(node) })
    assert.deepEqual(tabs.map((tab) => collectText(tab).replace(/\s*\d+$/, '').trim()),
      ['概览', '内置能力', '技能', 'MCP', 'MSP', 'PENS'])
    tabs[3].props.onClick()
    tree = render(Panel)
    collectText(tree)
    await new Promise((resolve) => setImmediate(resolve))
    tree = render(Panel)
    const text = collectText(tree)
    assert.match(text, /MCP/)
    assert.match(text, /1\/1/)
    assert.match(text, /fixture/)
    assert.match(text, /2\/2 个工具/)
    assert.match(text, /已启用 · 2 个工具/)
    assert.match(text, /echo/)
    assert.match(text, /list_things/)
    assert.match(text, /新增/)
    assert.match(text, /导入/)
    assert.doesNotMatch(text, /Filesystem MCP|GitHub MCP|Browser \/ CDP MCP/)
    const listCall = calls.find((call) => call.url === '/dsh-connectors/api/mcp')
    assert.ok(listCall, 'the page must ask the host')
    assert.equal(listCall.init.method, 'POST')
    assert.deepEqual(JSON.parse(listCall.init.body), { op: 'mcpm-list', args: {} })
  } finally {
    cleanupEffects()
    globalThis.fetch = originalFetch
  }
})
