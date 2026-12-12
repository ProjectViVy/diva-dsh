#!/usr/bin/env node
// Render a DSH plugin panel outside the host, so it can be looked at.
//
// A client plugin is a single file that calls `window.__ModuleLoader__.load({factory})`
// and registers slots; without a running DSH there is no way to see it. This mounts the
// real source in a real browser against whatever fixture answers its HTTP paths, which
// is how the panel was first inspected (see docs/logs/2026-12-mempalace).
//
// The output is disposable: it lives under `.artifacts/panel-render/` (gitignored), and
// every file is derived from the plugin source plus the fixture.
//
//   node scripts/render-panel.mjs --plugin mempalace --fixture fixture.json
//   node scripts/render-panel.mjs --plugin mempalace --fixture f.json --out x.html
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const OUT_DIR = join(ROOT, '.artifacts', 'panel-render')

/** React builds shipped inside this repo; no network install is needed. */
const REACT_BUNDLES = [
  'third-party/dsh-im/node_modules/react/umd/react.production.min.js',
  'third-party/dsh-im/node_modules/react-dom/umd/react-dom.production.min.js',
]

/**
 * Host design tokens, copied from the real platform stylesheet. They are duplicated on
 * purpose: a harness with its own invented values produces invented contrast findings.
 * `deepseek-harness/packages/client/ui-theme/src/styles/design-platform.css` is the
 * source of truth; re-check these when it changes.
 *
 * These are the **resolved** values. The tempting round numbers are wrong:
 * `state-success-primary` is rgb(34,197,94) (#22c55e, 2.28:1 on white), not #1a7f4b.
 * A harness that substitutes the nicer-looking value reports "fine" for a host that is
 * not — which is exactly the mistake this comment exists to prevent.
 */
const HOST_TOKENS = `
    --dsw-alias-border-l2: #0000001a;
    --dsw-alias-border-l3: #0000001f;
    --dsw-alias-brand-primary: #0f1115;
    --dsw-alias-state-business-primary: #4176e6;
    --dsw-alias-state-success-primary: #22c55e;
    --dsw-alias-state-warn-primary: #f27f0c;
    --dsw-alias-state-error-primary: #ec1313;
    --dsw-alias-label-primary: #0f1115;
    --dsw-alias-label-secondary: #61666b;
    --dsw-alias-label-tertiary: #81858c;
    --dsw-alias-bg-base: #ffffff;
    --dsw-alias-bg-layer-1: rgba(16,24,40,.035);
    --dsw-alias-bg-layer-2: #ffffff;
    --dsw-alias-interactive-bg-hover: rgba(16,24,40,.06);
    --dsw-alias-interactive-bg-hover-solid: rgba(16,24,40,.10);`

function usage(message) {
  if (message) console.error(`render-panel: ${message}`)
  console.error('用法：node scripts/render-panel.mjs --plugin <name> [--fixture <json>] [--out <html>] [--source <client.js>]')
  process.exit(2)
}

function argOf(argv, name) {
  const index = argv.indexOf(`--${name}`)
  return index >= 0 ? argv[index + 1] : null
}

const argv = process.argv.slice(2)
const plugin = argOf(argv, 'plugin')
if (!plugin) usage('缺少 --plugin')

// `--source` renders a specific client file (a before/after snapshot) instead of the
// plugin's live source; the out name still comes from --plugin.
const sourcePath = argOf(argv, 'source')
const pluginDir = sourcePath ? null : [join(ROOT, 'plugins', `dsh-${plugin}`), join(ROOT, 'plugins', plugin)]
  .find(dir => existsSync(join(dir, 'src', 'client.js')))
if (!sourcePath && !pluginDir) usage(`找不到面板源码：plugins/dsh-${plugin}/src/client.js 或 plugins/${plugin}/src/client.js`)
const panelPath = sourcePath ? resolve(sourcePath) : join(pluginDir, 'src', 'client.js')
if (!existsSync(panelPath)) usage(`找不到面板源码：${panelPath}`)

const fixturePath = argOf(argv, 'fixture')
const fixture = fixturePath && existsSync(resolve(fixturePath))
  ? readFileSync(resolve(fixturePath), 'utf8')
  : '{}'

/** Dark-theme token values, resolved from the same platform stylesheet. */
const HOST_TOKENS_DARK = {
  '--dsw-alias-bg-base': '#151517',
  '--dsw-alias-bg-layer-1': '#232324',
  '--dsw-alias-bg-layer-2': '#2c2c2e',
  '--dsw-alias-border-l2': 'rgba(255,255,255,.12)',
  '--dsw-alias-border-l3': 'rgba(255,255,255,.16)',
  '--dsw-alias-brand-primary': '#f9fafb',
  '--dsw-alias-interactive-bg-hover': 'rgba(255,255,255,.08)',
  '--dsw-alias-interactive-bg-hover-solid': '#353638',
  '--dsw-alias-label-primary': '#f9fafb',
  '--dsw-alias-label-secondary': '#cfd3d6',
  '--dsw-alias-label-tertiary': '#adb2b8',
  '--dsw-alias-state-business-primary': '#7aaaff',
  '--dsw-alias-state-error-primary': '#f25a5a',
  '--dsw-alias-state-success-primary': '#22c55e',
  '--dsw-alias-state-warn-primary': '#f59e0b',
}

/** Swap the token block of a rendered page for the dark palette. */
function toDark(html) {
  const start = html.indexOf(':root {')
  const end = html.indexOf('}', start)
  // `color-scheme` lets native controls (checkboxes, selects) follow the dark page;
  // without it the real panel's dark theme is under-represented by light UA widgets.
  const replacement = `${Object.entries(HOST_TOKENS_DARK).map(([name, value]) => `    ${name}: ${value};`).join('\n')}\n    color-scheme: dark;`
  return `${html.slice(0, start)}:root {\n${replacement}\n  }${html.slice(end + 1)}`
    .replace('background: #f4f5f7;', 'background: #151517;')
}

const outPath = resolve(argOf(argv, 'out') ?? join(OUT_DIR, `${plugin}.html`))
mkdirSync(outPath.replace(/[\\/][^\\/]+$/, ''), { recursive: true })

// The panel is written for the host loader; let a URL parameter pick the initial tab so
// each tab can be captured without clicking. Panels name the hook either `tab` or
// `activeTab`; both are read, not rewritten by hand.
const panel = readFileSync(panelPath, 'utf8')
  .replace(
    /const \[(tab|activeTab), (setTab|setActiveTab)\] = useState\('overview'\)/,
    (_match, name, setter) => `const [${name}, ${setter}] = useState(() => (typeof location !== 'undefined' && new URLSearchParams(location.search).get('tab')) || 'overview')`,
  )
writeFileSync(join(outPath, '..', `${plugin}.panel.js`), panel)

let missing = []
for (const bundle of REACT_BUNDLES) {
  const source = join(ROOT, bundle)
  if (!existsSync(source)) { missing.push(bundle); continue }
  writeFileSync(join(outPath, '..', bundle.split('/').pop()), readFileSync(source))
}
if (missing.length > 0) {
  console.error(`render-panel: 缺少 React 构建：${missing.join(', ')}`)
  console.error('  这些随 submodule 提供；先跑 npm run setup 或检出 third-party/dsh-im。')
  process.exit(1)
}

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${plugin} 面板渲染宿主</title>
<style>
  :root {${HOST_TOKENS}
  }
  html, body { height: 100%; margin: 0; background: #f4f5f7; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
  #root { height: 100%; }
</style>
</head>
<body>
<div id="root"></div>
<script>window.__panelFixture = ${fixture}</script>
<script>
// Fixture-backed fetch: answer the paths the panel actually calls, so every tab renders
// without a host. Unknown paths return an empty ok payload rather than throwing.
window.fetch = async function (url) {
  const fixture = window.__panelFixture || {}
  const path = String(url).split('?')[0].replace(/^.*?\\/api/, '').replace(/^\\//, '')
  // Try the literal path first, then a normalised key: fixtures are hand-written, and
  // Fixtures are hand-written, so accept a few normalised spellings of the same path.
  const candidates = [path, path.replace(/^graph\\//, ''), path.split('/').pop(), path.split('-')[0], path.replace(/-/g, '')]
  for (const key of candidates) {
    if (key && Object.prototype.hasOwnProperty.call(fixture, key)) {
      return { ok: true, status: 200, json: async () => fixture[key] }
    }
  }
  return { ok: true, status: 200, json: async () => ({ ok: true }) }
}
window.__ModuleLoader__ = {
  load({ factory }) {
    window.__panelModule = factory(name => {
      if (name === 'react') return window.React
      if (name === 'react-dom') return window.ReactDOM
      throw new Error('unexpected require: ' + name)
    })
  },
}
</script>
<script src="./react.production.min.js"></script>
<script src="./react-dom.production.min.js"></script>
<script src="./${plugin}.panel.js"></script>
<script>
const module = window.__panelModule
const registered = []
const ctx = {
  slots: {
    inject(_name, fn) { fn() },
    register(definition, component) { registered.push({ definition, component }) },
  },
}
module.apply(ctx)
const main = registered.find(entry => entry.definition.name === 'main') ?? registered[0]
const root = document.getElementById('root')
if (!main) root.textContent = '面板没有注册任何 slot'
else window.ReactDOM.createRoot(root).render(window.React.createElement(main.component, {}))
</script>
</body>
</html>
`
writeFileSync(outPath, html)
writeFileSync(outPath.replace(/\.html$/, '.dark.html'), toDark(html))
console.log(`渲染宿主已生成：${outPath}（另出深色版 *.dark.html）`)
console.log('截图：npx --yes oil-shoot <path>（或宿主的截图工具），用 ?tab=<name> 切换页签')
