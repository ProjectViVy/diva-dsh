#!/usr/bin/env node
/**
 * new-panel.mjs — scaffold a VIVY/DIVA panel plugin.
 *
 * The layout numbers come from skills/vivy-module-dev/SKILL.md, which is the
 * single execution surface for the panel standard. This script prints that
 * skeleton with a plugin-specific class prefix; change the skill first, then
 * this scaffold, and keep the generated smoke test in sync.
 *
 * Usage:
 *   node scripts/new-panel.mjs <kebab-name> --title "中文名" [--id <slot-id>]
 *     [--order <n>] [--group core|tools] [--dir <output-dir>]
 *
 * --dir is the plugin directory itself. When it points at an existing empty
 * directory (the test uses mkdtempSync), files are written into it; a non-empty
 * directory is never overwritten.
 */

import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const GROUPS = {
  core: { min: 10, max: 16, defaultOrder: 16, label: 'VIVY心核' },
  tools: { min: 17, max: 29, defaultOrder: 21, label: 'VIVY工具' },
}

class ScaffoldError extends Error {}

function reject(message) {
  throw new ScaffoldError(message)
}

/**
 * Derive the CSS class/token prefix from the kebab name: one initial per word.
 * A prefix must be a valid CSS identifier, so a leading digit gets a `p`.
 */
export function derivePrefix(name) {
  const initials = name.split('-').filter(Boolean).map(part => part[0]).join('').slice(0, 4)
  const prefix = /^[a-z]/.test(initials) ? initials : `p${initials}`
  return prefix || 'np'
}

/**
 * Parse argv into scaffold options. No side effects, so tests can exercise the
 * CLI contract without spawning a process.
 */
export function parseArgs(argv) {
  const options = { group: 'core' }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      options.help = true
      continue
    }
    if (!arg.startsWith('-')) {
      if (options.name !== undefined) reject(`只能给一个 <kebab-name>，多余参数：${arg}`)
      options.name = arg
      continue
    }
    const eq = arg.indexOf('=')
    const flag = eq === -1 ? arg : arg.slice(0, eq)
    const inline = eq === -1 ? undefined : arg.slice(eq + 1)
    const take = () => {
      if (inline !== undefined) return inline
      const value = argv[index + 1]
      if (value === undefined || value.startsWith('--')) reject(`参数 ${flag} 缺少值`)
      index += 1
      return value
    }
    if (flag === '--title') options.title = take()
    else if (flag === '--id') options.id = take()
    else if (flag === '--dir') options.dir = take()
    else if (flag === '--group') options.group = take()
    else if (flag === '--order') {
      const raw = take()
      if (!/^\d+$/.test(raw)) reject(`--order 必须是整数：${raw}`)
      options.order = Number(raw)
    } else reject(`未知参数：${flag}`)
  }
  return options
}

/**
 * Generate the plugin files. Returns metadata instead of printing, so the CLI
 * and tests share exactly one code path.
 */
export function scaffold(options = {}) {
  const name = options.name
  if (typeof name !== 'string' || !NAME_PATTERN.test(name)) {
    reject(`<kebab-name> 不合法：${JSON.stringify(name ?? '')}；必须匹配 ^[a-z0-9]+(?:-[a-z0-9]+)*$`)
  }
  const title = typeof options.title === 'string' ? options.title.trim() : ''
  if (!title) reject('缺少 --title（面板中文名）')

  const group = options.group ?? 'core'
  if (!Object.hasOwn(GROUPS, group)) reject(`--group 只能是 core 或 tools：${group}`)
  const rule = GROUPS[group]

  const order = options.order ?? rule.defaultOrder
  if (!Number.isInteger(order)) reject(`--order 必须是整数：${options.order}`)
  if (order < rule.min || order > rule.max) {
    const tail = order >= 30 ? '；order ≥30 必须在 sidebar-core.js 的 TOOL 里登记' : ''
    reject(`order ${order} 不在 ${group} 的 ${rule.min}–${rule.max} 区间内${tail}`)
  }

  const id = options.id ?? name
  if (typeof id !== 'string' || !id.trim() || /\s/.test(id)) reject(`--id 不合法：${JSON.stringify(id)}`)

  const dir = options.dir ? resolve(options.dir) : resolve(ROOT, 'plugins', name)
  const existed = existsSync(dir)
  if (existed) {
    if (!statSync(dir).isDirectory()) reject(`目标路径不是目录：${dir}`)
    const entries = readdirSync(dir)
    if (!options.dir) reject(`目标目录已存在：${dir}（不覆盖）`)
    if (entries.length > 0) reject(`目标目录已存在且非空：${dir}（不覆盖）`)
  }

  const prefix = derivePrefix(name)
  const files = buildFiles({ name, id, title, order, group, prefix })
  mkdirSync(dir, { recursive: true })
  for (const [file, content] of Object.entries(files)) {
    const target = join(dir, file)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, ensureLf(content), 'utf8')
  }

  return {
    name,
    id,
    title,
    order,
    group,
    groupLabel: rule.label,
    prefix,
    dir,
    createdDirectory: !existed,
    files: Object.keys(files),
  }
}

function ensureLf(text) {
  const normalized = text.replace(/\r\n?/g, '\n')
  return normalized.endsWith('\n') ? normalized : `${normalized}\n`
}

/** Render a JS string literal in the repo's single-quote style. */
function jsString(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r')}'`
}

function buildFiles({ name, id, title, order, group, prefix }) {
  const manifest = {
    name,
    version: '0.1.0',
    private: true,
    type: 'module',
    description: `${title} panel for DeepSeek Harness.`,
    license: 'MIT',
    main: './index.js',
    exports: {
      '.': './index.js',
      './client': './src/client.js',
    },
    files: ['index.js', 'cordis.patch.yml', 'src/client.js', 'README.md'],
    dsh: {
      bundle: { patch: './cordis.patch.yml' },
      client: { platform: 'web', inject: [] },
    },
  }
  return {
    'package.json': `${JSON.stringify(manifest, null, 2)}\n`,
    'cordis.patch.yml': `- insert:\n    - id: ${name}\n      name: ${name}\n`,
    'index.js': hostEntry(name, title),
    'src/client.js': clientSource({ name, id, title, order, group, prefix }),
    'README.md': readme({ name, id, title, order, group, prefix }),
    [`tests/${name}-client.test.mjs`]: clientTest({ name, id, title, order, prefix }),
  }
}

function hostEntry(name, title) {
  return `/**
 * Host entrypoint for the ${title} panel.
 * Put server routes here; the browser half lives in src/client.js.
 */
export const name = ${jsString(name)}

export function apply() {}
`
}

function panelCss(p) {
  return `.${p}-panel{--${p}-line:var(--dsw-alias-border-l2,rgba(127,127,127,.24));--${p}-line-strong:var(--dsw-alias-border-l3,rgba(127,127,127,.4));--${p}-brand:var(--dsw-alias-brand-primary,#2f6fed);--${p}-ok:var(--dsw-alias-state-success-primary,#1a7f4b);--${p}-warn:var(--dsw-alias-state-warn-primary,#a86a00);--${p}-bad:var(--dsw-alias-state-error-primary,#c43b3b);--${p}-fg:var(--dsw-alias-label-primary,#1f2329);--${p}-fg2:var(--dsw-alias-label-secondary,rgba(0,0,0,.64));--${p}-fg3:var(--dsw-alias-label-tertiary,rgba(0,0,0,.46));--${p}-bg:var(--dsw-alias-bg-base,#fff);--${p}-bg1:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.04));--${p}-bg2:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08));height:100%;display:flex;flex-direction:column;overflow:hidden;box-sizing:border-box;background:var(--${p}-bg);color:var(--${p}-fg);font:13.5px/1.55 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;-webkit-font-smoothing:antialiased}
.${p}-panel *{box-sizing:border-box}
.${p}-panel h1,.${p}-panel h2,.${p}-panel h3,.${p}-panel p{margin:0}
.${p}-head{flex:none;display:flex;align-items:flex-start;justify-content:space-between;gap:18px;padding:15px 22px 13px;border-bottom:1px solid var(--${p}-line);background:linear-gradient(135deg,color-mix(in srgb,var(--${p}-brand) 10%,transparent),color-mix(in srgb,var(--${p}-brand) 5%,transparent) 58%,transparent)}
.${p}-kicker{margin:0 0 2px;font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--${p}-fg3)}
.${p}-head h1{font-size:19px;font-weight:660;letter-spacing:.01em}
.${p}-sub{margin-top:3px;font-size:12px;color:var(--${p}-fg2);max-width:660px}
.${p}-dots{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px 12px;padding-top:2px;max-width:54%}
.${p}-dot{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--${p}-fg2);white-space:nowrap}
.${p}-dot::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--${p}-fg3);box-shadow:0 0 0 3px rgba(127,127,127,.12);flex:none}
.${p}-dot.ok::before{background:var(--${p}-ok);box-shadow:0 0 0 3px rgba(26,127,75,.16)}
.${p}-dot.warn::before{background:var(--${p}-warn);box-shadow:0 0 0 3px rgba(168,106,0,.16)}
.${p}-dot.bad::before{background:var(--${p}-bad);box-shadow:0 0 0 3px rgba(196,59,59,.16)}
.${p}-tabs{flex:none;display:flex;gap:2px;padding:0 14px;margin-top:8px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:none;border-bottom:1px solid var(--${p}-line);background:var(--${p}-bg1)}
.${p}-tabs::-webkit-scrollbar{display:none}
.${p}-tab{flex:none;appearance:none;background:none;border:0;border-bottom:2px solid transparent;border-radius:6px 6px 0 0;margin:0;padding:9px 12px 7px;font:inherit;font-size:12.5px;font-weight:500;color:var(--${p}-fg2);cursor:pointer;transition:background .15s,color .15s,border-color .15s}
.${p}-tab:hover{background:rgba(127,127,127,.08);color:var(--${p}-fg)}
.${p}-tab.on{color:var(--${p}-brand);border-bottom-color:var(--${p}-brand);font-weight:650}
.${p}-tab:focus-visible{outline:2px solid var(--${p}-brand);outline-offset:-2px}
.${p}-body{flex:1;min-height:0;overflow:auto;padding:14px 20px 26px;scrollbar-gutter:stable}
.${p}-stack{display:flex;flex-direction:column;gap:13px;width:100%;max-width:1060px;margin:0 auto;outline:0}
.${p}-stack[hidden]{display:none}
.${p}-card{margin:0;padding:13px 15px 15px;border:1px solid var(--${p}-line);border-radius:12px;background:var(--${p}-bg1);box-shadow:0 1px 2px rgba(16,24,40,.04);min-width:0}
.${p}-card-title{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:14px;font-weight:660;margin-bottom:6px}
.${p}-card-note{margin-bottom:8px;font-size:12px;color:var(--${p}-fg2)}
.${p}-row{display:flex;flex-wrap:wrap;align-items:flex-end;gap:7px;min-width:0}
.${p}-field{display:flex;flex-direction:column;gap:4px;margin:0;font-size:11.5px;color:var(--${p}-fg3);min-width:0}
.${p}-field>input,.${p}-field>select{width:100%}
.${p}-panel input[type=text],.${p}-panel select{font:inherit;font-size:12.5px;color:var(--${p}-fg);background:var(--${p}-bg);border:1px solid var(--${p}-line-strong);border-radius:8px;padding:5px 9px;height:31px;outline:none;transition:border-color .15s,box-shadow .15s}
.${p}-panel input[type=text]:focus,.${p}-panel select:focus{border-color:var(--${p}-brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--${p}-brand) 16%,transparent)}
.${p}-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:5px;height:31px;margin:0;padding:0 12px;border-radius:8px;border:1px solid var(--${p}-line-strong);background:var(--${p}-bg);color:var(--${p}-fg);font:inherit;font-size:12px;font-weight:550;white-space:nowrap;cursor:pointer;transition:background .15s,border-color .15s,color .15s}
.${p}-btn:hover:not(:disabled){background:var(--${p}-bg2);border-color:var(--${p}-fg3)}
.${p}-btn:focus-visible{outline:2px solid var(--${p}-brand);outline-offset:1px}
.${p}-btn-primary{background:var(--${p}-brand);border-color:var(--${p}-brand);color:#fff}
.${p}-btn-danger{color:var(--${p}-bad);border-color:rgba(196,59,59,.42);background:rgba(196,59,59,.07)}
.${p}-btn-quiet{border-style:dashed;color:var(--${p}-fg2)}
.${p}-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:8px}
.${p}-hint{font-size:11.5px;color:var(--${p}-fg3);word-break:break-word}
.${p}-empty{padding:14px;text-align:center;font-size:12px;color:var(--${p}-fg3);border:1px dashed var(--${p}-line-strong);border-radius:10px}
.${p}-alert{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:8px 11px;border-radius:9px;border:1px solid var(--${p}-line-strong);background:var(--${p}-bg2);font-size:12px;color:var(--${p}-fg2)}
.${p}-alert.danger{border-color:rgba(196,59,59,.35);background:rgba(196,59,59,.08);color:var(--${p}-bad)}
.${p}-chip{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:999px;border:1px solid var(--${p}-line-strong);font-size:11px;line-height:1.6;color:var(--${p}-fg2);background:rgba(127,127,127,.06);white-space:nowrap}
@media(max-width:760px){.${p}-head{flex-direction:column;gap:8px;padding:13px 14px 11px}.${p}-dots{max-width:100%;justify-content:flex-start}.${p}-tabs{padding:0 8px;margin-top:7px}.${p}-body{padding:11px 12px 20px}.${p}-row{flex-direction:column;align-items:stretch}.${p}-btn{height:30px;padding:0 10px}}
@media(prefers-reduced-motion:reduce){.${p}-panel *{transition:none!important;animation:none!important}}`
}

function clientSource({ name, id, title, order, group, prefix: p }) {
  return `window.__ModuleLoader__.load({
  id: ${jsString(name)},
  factory: (require) => {
    const React = require('react')
    const { createElement: h, useCallback, useEffect, useRef, useState } = React
    const TITLE = ${jsString(title)}
    const PANEL_ID = ${jsString(id)}
    const CSS = \`${panelCss(p)}\`

    function Icon({ size = 20 }) {
      // The group declaration is the runtime's highest-priority source: a label
      // can change with the interface language, this attribute cannot.
      return h('svg', { 'data-vivy-group': ${jsString(group)}, width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, 'aria-hidden': true },
        h('path', { d: 'M4 5h16v14H4z' }),
        h('path', { d: 'M8 9h8M8 13h5' }))
    }

    function Panel() {
      const [tab, setTab] = useState('overview')
      const [status, setStatus] = useState('loading')
      const [error, setError] = useState('')
      const timer = useRef(null)
      const load = useCallback(() => {
        setStatus('loading')
        setError('')
        clearTimeout(timer.current)
        // Placeholder load: replace with the real request and keep the three states.
        timer.current = setTimeout(() => setStatus('ready'), 240)
      }, [])
      useEffect(() => {
        load()
        return () => clearTimeout(timer.current)
      }, [load])
      const tabs = [
        { id: 'overview', label: '概览' },
        { id: 'settings', label: '设置' },
      ]
      const activeTab = tabs.some(item => item.id === tab) ? tab : 'overview'
      const focusTab = next => {
        setTab(next)
        if (typeof document !== 'undefined') document.getElementById('${p}-tab-' + next)?.focus()
      }
      const onTabKeyDown = (event, index) => {
        if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault()
          focusTab(tabs[event.key === 'Home' ? 0 : tabs.length - 1].id)
          return
        }
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
        if (!step) return
        event.preventDefault()
        focusTab(tabs[(index + step + tabs.length) % tabs.length].id)
      }
      const tone = status === 'loading' ? 'warn' : status === 'error' ? 'bad' : 'ok'
      const toneLabel = status === 'loading' ? '读取中' : status === 'error' ? '需要处理' : '已就绪'
      const overviewCard = h('section', { className: '${p}-card' },
        h('h2', { className: '${p}-card-title' }, '概览'),
        h('p', { className: '${p}-card-note' }, '把这里换成你的数据。加载、空、错误三态共用同一组类名。'),
        error
          ? h('div', { className: '${p}-alert danger', role: 'alert' },
            h('span', null, error),
            h('button', { type: 'button', className: '${p}-btn ${p}-btn-quiet', onClick: load }, '重试'))
          : status === 'loading'
            ? h('p', { className: '${p}-hint', role: 'status', 'aria-busy': 'true' }, '正在读取…')
            : h('div', { className: '${p}-empty' }, '还没有内容；接入数据后在这里展示。'))
      const settingsCard = h('section', { className: '${p}-card' },
        h('h2', { className: '${p}-card-title' }, '设置'),
        h('p', { className: '${p}-card-note' }, '控件高 31px、圆角 8px，focus 环取自主题 token。'),
        h('div', { className: '${p}-row' },
          h('label', { className: '${p}-field' }, '面板 id',
            h('input', { type: 'text', readOnly: true, value: PANEL_ID, 'aria-label': '面板 id' })),
          h('label', { className: '${p}-field' }, '侧栏 order',
            h('input', { type: 'text', readOnly: true, value: '${order}', 'aria-label': '侧栏 order' }))),
        h('div', { className: '${p}-actions' },
          h('button', { type: 'button', className: '${p}-btn ${p}-btn-primary', onClick: load }, '重新读取'),
          h('button', { type: 'button', className: '${p}-btn ${p}-btn-quiet', onClick: () => setTab('overview') }, '返回概览')))
      const content = { overview: overviewCard, settings: settingsCard }
      return h('main', { className: '${p}-panel' },
        h('style', null, CSS),
        h('header', { className: '${p}-head' },
          h('div', null,
            h('p', { className: '${p}-kicker' }, 'VIVY · 模块'),
            h('h1', null, TITLE),
            h('p', { className: '${p}-sub' }, '写一句这个面板解决什么问题，最多 660px。')),
          h('div', { className: '${p}-dots' },
            h('span', { className: '${p}-dot ' + tone }, toneLabel),
            h('span', { className: '${p}-dot' }, PANEL_ID))),
        h('div', { className: '${p}-tabs', role: 'tablist', 'aria-label': TITLE + '视图' },
          ...tabs.map((item, index) => h('button', {
            key: item.id,
            id: '${p}-tab-' + item.id,
            type: 'button',
            role: 'tab',
            'aria-selected': activeTab === item.id,
            'aria-controls': '${p}-panel-' + item.id,
            tabIndex: activeTab === item.id ? 0 : -1,
            className: '${p}-tab' + (activeTab === item.id ? ' on' : ''),
            onClick: () => setTab(item.id),
            onKeyDown: event => onTabKeyDown(event, index),
          }, item.label))),
        h('div', { className: '${p}-body' },
          ...tabs.map(item => h('section', {
            key: item.id,
            id: '${p}-panel-' + item.id,
            role: 'tabpanel',
            'aria-labelledby': '${p}-tab-' + item.id,
            tabIndex: 0,
            hidden: activeTab !== item.id,
            className: '${p}-stack',
          }, content[item.id]))))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: ${jsString(id)}, inject: () => ({}) }, Panel))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: ${jsString(id)}, order: ${order}, label: () => ${jsString(title)} }, Icon))
      },
    }
  },
})
`
}

function readme({ name, id, title, order, group, prefix: p }) {
  const sidebarStep = group === 'tools'
    ? `图标已经带 \`data-vivy-group="tools"\`（运行时按它归组，语言无关）；order ${order} 在 17–29 区间。可选：把标签 \`${title}\` 也加进 \`plugins/dsh-vivy-studio/sidebar-core.js\` 的 \`TOOL\`，让白名单和声明互相印证。`
    : `图标已经带 \`data-vivy-group="core"\`；order ${order} 落在心核 10–16 区间，标签不要进 \`TOOL\`。`
  return `# ${title}

由 \`scripts/new-panel.mjs\` 生成的 VIVY 面板骨架。版式数字以 \`skills/vivy-module-dev/SKILL.md\` 为唯一执行面。

## 面板

| 项 | 值 |
| --- | --- |
| 入口 id | \`${id}\` |
| 侧栏标签 | \`${title}\` |
| 分组 | \`${group}\`（${GROUPS[group].label}） |
| order | \`${order}\` |
| 类名 / token 前缀 | \`${p}-\` |

- 页面头：kicker / 19px h1 / 12px sub，右侧状态点簇，底边 1px 品牌色渐变。
- 标签页：\`role="tablist"\` + 两个 \`role="tab"\`，支持 ←/→/Home/End 与 roving tabIndex。
- 卡片：内容列 \`max-width:1060px\`，卡片 radius 12、标题 14px、说明 12px。
- 控件：输入、下拉、按钮统一 31px，focus 用 3px 品牌色 16% 环。
- 三态：空态 \`${p}-empty\` 虚线框、错误 \`${p}-alert danger\` + \`role="alert"\`、加载 \`aria-busy="true"\` + \`${p}-hint\`。
- 断点：\`@media (max-width:760px)\` 页面头改纵向、按钮 30px。

## 开发

1. 改 \`src/client.js\` 的 \`load()\`：把占位定时器换成真实请求，保留 loading / ready / error。
2. 改 \`index.js\`：宿主路由放这里，客户端不放业务判断。
3. 跑 \`node tests/${name}-client.test.mjs\`。

## 还没接线

1. 新建 \`scripts/setup-${name}.mjs\` 并接线。
2. 在 \`scripts/lib/component-setup.mjs\` 的 \`componentPackages()\` 登记本包。
3. ${sidebarStep}
4. 在 \`tests/vivy-sidebar-core.test.mjs\` 的 \`LABELS\` fixture 里加同一行。
5. 跑 \`npm run stop && npm start\`，按真机验收清单过一遍：宽栏点开、收两组各一次、窄栏文件夹一次、刷新一次。
`
}

function clientTest({ name, id, title, order, prefix: p }) {
  return `/**
 * Smoke test for the ${title} panel client.
 * The client only runs inside the shell's ModuleLoader, so this reads the
 * source as text instead of mounting a DOM.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const CLIENT = readFileSync(join(ROOT, 'src', 'client.js'), 'utf8')

test('registers the panel in main and sidebar.panellist', () => {
  assert.match(CLIENT, /window\\.__ModuleLoader__\\.load\\(/)
  assert.match(CLIENT, /name: 'main', key: '${id}'/)
  assert.match(CLIENT, /name: 'sidebar\\.panellist', id: '${id}', order: ${order}/)
  assert.match(CLIENT, /label: \\(\\) => ${escapeRegExp(jsString(title))}/)
})

test('carries the panel skeleton and three states', () => {
  for (const marker of [
    '${p}-head', '${p}-kicker', '${p}-sub', '${p}-tabs', "role: 'tablist'", '${p}-card',
    '${p}-empty', '${p}-alert', 'aria-busy', 'max-width:1060px', 'height:31px', 'max-width:760px',
  ]) assert.ok(CLIENT.includes(marker), \`missing skeleton marker: \${marker}\`)
  for (const size of ['19px', '14px', '12.5px', '12px', '11.5px', '11px', '10.5px']) {
    assert.ok(CLIENT.includes('font-size:' + size), \`missing type size: \${size}\`)
  }
  assert.ok(CLIENT.includes('--${p}-line:var(--dsw-alias-border-l2'))
  assert.ok(CLIENT.includes('--${p}-bg2:var(--dsw-alias-bg-layer-2'))
})
`
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
}

export function nextSteps(result) {
  const { name, title, order, group } = result
  const steps = [
    `scripts/setup-${name}.mjs：接线（参考 scripts/setup-mempalace.mjs）`,
    'scripts/lib/component-setup.mjs：把本包登记进 componentPackages()',
  ]
  if (group === 'tools') {
    steps.push(`sidebar-core.js：图标已声明 data-vivy-group="tools"（归组已生效）；可选把标签 ${JSON.stringify(title)} 也加进 TOOL（order ${order} 在 17–29 区间）`)
  } else {
    steps.push(`sidebar-core.js：图标已声明 data-vivy-group="core"，order ${order} 落在心核 10–16 区间；标签不要进 TOOL`)
  }
  steps.push('tests/vivy-module-standard.test.mjs：在 REGISTRY 里加一行（漏登记会红）')
  steps.push('tests/vivy-sidebar-core.test.mjs：把同一行标签加进 LABELS fixture')
  steps.push('真机验收：宽栏点开、收两组各一次、窄栏文件夹一次、刷新一次')
  return steps
}

function printUsage() {
  console.log('用法：node scripts/new-panel.mjs <kebab-name> --title "中文名" [--id <slot-id>] [--order <n>] [--group core|tools] [--dir <输出目录>]')
}

export function main(argv) {
  try {
    const options = parseArgs(argv)
    if (options.help) {
      printUsage()
      return 0
    }
    const result = scaffold(options)
    const shown = relative(process.cwd(), result.dir) || result.dir
    console.log(`已生成 ${result.name} → ${shown}`)
    console.log(`  id=${result.id}  order=${result.order}  group=${result.group}（${result.groupLabel}）  前缀=${result.prefix}-`)
    console.log('文件：')
    for (const file of result.files) console.log(`  ${file}`)
    console.log('')
    console.log('还差这几步：')
    for (const [index, step] of nextSteps(result).entries()) console.log(`  ${index + 1}. ${step}`)
    return 0
  } catch (error) {
    if (error instanceof ScaffoldError) {
      console.error(`new-panel: ${error.message}`)
      console.error('')
      printUsage()
      return 2
    }
    throw error
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2))
}
