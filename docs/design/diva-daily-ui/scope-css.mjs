/*
  把母版 HTML 的样式表「限定作用域」成只作用于 `.dl` 的 CSS。

  规矩（与 README 的六条移植规矩一致）：
  - 母版是独立页面，选择器写成 `body` / `:root` / `*`，直接塞进宿主会污染侧栏。
  - 这里不做「挑着抄」：整张表一起搬，逐条选择器加 `.dl` 前缀，
    遇到 `body`/`html`/`:root`/`*`/`[data-mode="dark"]` 按语义改写成宿主里的等价物。
  - 认不出的选择器不静默丢弃：写进 left-overs 报告，让人看得见。

  断点归属（AD7 / R9）：母版按**整页视口**定 960 / 639，我们的面板是嵌在宿主主区里的
  一块，所以迁到**容器查询**——`.dl` 挂 `container-type: inline-size`，
  960 → `@container (max-width: 760px)`、639 → `@container (max-width: 480px)`。
  960 这一档从 AD7 原定的 640 调到 760：容器是面板不是整页，母版的 960 换算下来
  比 640 更晚触发；S9 实测 680 宽容器在 640 阈值下仍是两栏、右栏只剩 270px，
  标题被挤成竖排（证据见 `.artifacts/sdd/daily-full-switch/S9/report.md`）。
  映射表是唯一的换算处；`@container` 对容器自身无效，作用在 `.dl` 自己身上的规则
  会退回 `@media` 并记进 `report.containerSelf`（宁可留一条视口断点，也不静默丢样式）。

  用法：
    node docs/design/diva-daily-ui/scope-css.mjs                     # 生成 scoped.css + 内联
    node docs/design/diva-daily-ui/scope-css.mjs --check            # 只比对，不写盘
    node docs/design/diva-daily-ui/scope-css.mjs --emit-client      # 同上（写盘，历史参数）
  测试与 S10 的守护用 `buildSkin()`：纯函数，import 不写盘。
*/
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const MASTER = join(HERE, 'daily-workbench-v1.html')
const OUT = join(HERE, 'scoped.css')
const CLIENT = join(HERE, '..', '..', '..', 'plugins', 'dsh-daily', 'client.js')
const SCOPE = '.dl'
const DARK = `body[data-ds-dark-theme] ${SCOPE}`

/** 母版视口断点 → 容器断点（AD7 的唯一换算处；改数字必须重出八张截图）。 */
const CONTAINER = new Map([[960, 760], [639, 480]])

/** 抽出所有 <style> 块的内容，按出现顺序拼起来。 */
function extractStyles(html) {
  const out = []
  const re = /<style[^>]*>([\s\S]*?)<\/style>/gi
  let match
  while ((match = re.exec(html)) !== null) out.push(match[1])
  if (out.length === 0) throw new Error('母版里没找到 <style> 块')
  return out.join('\n')
}

/** 选中选择器是不是作用在面板根自己身上（`@container` 对它无效）。 */
function targetsContainerSelf(selector) {
  return selector === SCOPE || selector.startsWith(`${SCOPE}:`) || selector.startsWith(`${SCOPE}[`)
}

/** 按顶层分块切 CSS：保留注释、@media/@layer 递归、@keyframes 原样。 */
function transformCss(css, report, ctx = {}) {
  let out = ''
  let depth = 0
  let prelude = ''
  let i = 0

  const readBlock = (from) => {
    /* from 指向块的 '{' 之后，返回 { body, end }（end 是配对 '}' 的下标） */
    let level = 1
    let at = from
    while (at < css.length) {
      const ch = css[at]
      if (ch === '"' || ch === "'") {
        const quote = ch
        at += 1
        while (at < css.length && css[at] !== quote) {
          if (css[at] === '\\') at += 1
          at += 1
        }
      } else if (ch === '/' && css[at + 1] === '*') {
        const close = css.indexOf('*/', at + 2)
        at = close < 0 ? css.length : close + 1
      } else if (ch === '{') {
        level += 1
      } else if (ch === '}') {
        level -= 1
        if (level === 0) return { body: css.slice(from, at), end: at }
      }
      at += 1
    }
    throw new Error('大括号没闭合')
  }

  while (i < css.length) {
    const ch = css[i]

    if (ch === '/' && css[i + 1] === '*') {
      const close = css.indexOf('*/', i + 2)
      const comment = css.slice(i, close < 0 ? css.length : close + 2)
      if (depth === 0) out += comment
      prelude += ''
      i = close < 0 ? css.length : close + 2
      continue
    }

    if (ch === '"' || ch === "'") {
      const quote = ch
      let at = i + 1
      while (at < css.length && css[at] !== quote) {
        if (css[at] === '\\') at += 1
        at += 1
      }
      prelude += css.slice(i, at + 1)
      i = at + 1
      continue
    }

    if (ch === ';' && depth === 0) {
      /* @import / @charset 这类语句：原样留着 */
      const statement = (prelude + ';').trim()
      if (statement.startsWith('@')) out += statement + '\n'
      else if (statement !== ';') report.orphan.push(statement)
      prelude = ''
      i += 1
      continue
    }

    if (ch === '{') {
      const { body, end } = readBlock(i + 1)
      const head = prelude.trim()
      prelude = ''
      out += emitBlock(head, body, report, ctx)
      i = end + 1
      continue
    }

    prelude += ch
    i += 1
  }

  if (prelude.trim() !== '') report.orphan.push(prelude.trim())
  return out
}

function emitBlock(head, body, report, ctx) {
  if (head === '') throw new Error('空选择器块')

  /* 需要原样保留的 at-rule：内部不是选择器 */
  if (/^@(keyframes|-webkit-keyframes|font-face|property|counter-style|page|charset|import)\b/.test(head)) {
    return head + '{' + body + '}\n'
  }

  /* 视口断点 → 容器断点（AD7）。映射表里没有的 max-width 不静默丢：记进报告、原样留下。 */
  const media = /^@media\s*\(max-width:\s*(\d+)px\)\s*$/.exec(head)
  if (media !== null) {
    const width = Number(media[1])
    const target = CONTAINER.get(width)
    if (target === undefined) {
      report.viewportMedia.push(`@media (max-width: ${width}px)`)
      return head + '{\n' + transformCss(body, report, ctx) + '}\n'
    }
    report.container.push(`${width}→${target}`)
    /* `@container` 不能给容器自己上样式：这类规则退回原来的 `@media`，并逐条记名。
       退回的那块必须提到 @container 之外（ctx.hoist），否则输出成
       `@container{ … @media{…} }`，语义变成「容器窄 且 视口窄」的合取——
       宽窗口 + 窄面板时本该按视口生效的规则就永远不生效。 */
    const inner = transformCss(body, report, { ...ctx, mediaFallback: width })
    if (inner.trim() === '') return ''
    return `@container (max-width: ${target}px){\n` + inner + '}\n'
  }

  /* 其余容器型 at-rule：里面的规则也要加前缀 */
  if (/^@(media|supports|layer|container|scope)\b/.test(head)) {
    return head + '{\n' + transformCss(body, report, ctx) + '}\n'
  }

  report.rules += 1
  const selectors = splitSelectors(head).map((selector) => scopeSelector(selector.trim(), report))
  const text = selectors.join(',\n') + '{' + body + '}\n'
  /* 从 960/639 转换来的块里，如果某条规则落在 `.dl` 自己身上，就退回视口媒体查询。
     退回的块要提到 @container 外面：ctx.hoist 由 buildSkin/scopeCss 提供，
     顶层直接调用（没有 hoist）时才就地返回。 */
  if (ctx.mediaFallback !== undefined && selectors.some((selector) => targetsContainerSelf(selector))) {
    for (const selector of selectors) {
      if (targetsContainerSelf(selector)) report.containerSelf.push(selector)
    }
    const mediaBlock = `@media (max-width: ${ctx.mediaFallback}px){\n` + text + '}\n'
    if (Array.isArray(ctx.hoist)) {
      ctx.hoist.push(mediaBlock)
      return ''
    }
    return mediaBlock
  }
  return text
}

/** 按顶层逗号切选择器列表（括号/方括号/引号里的逗号不算分隔）。 */
function splitSelectors(head) {
  const out = []
  let buf = ''
  let paren = 0
  let bracket = 0
  let quote = null
  for (let i = 0; i < head.length; i += 1) {
    const ch = head[i]
    if (quote !== null) {
      buf += ch
      if (ch === '\\') { buf += head[i + 1] ?? ''; i += 1 } else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue }
    if (ch === '(') paren += 1
    if (ch === ')') paren -= 1
    if (ch === '[') bracket += 1
    if (ch === ']') bracket -= 1
    if (ch === ',' && paren === 0 && bracket === 0) {
      out.push(buf)
      buf = ''
      continue
    }
    buf += ch
  }
  if (buf.trim() !== '') out.push(buf)
  return out
}

function scopeSelector(selector, report) {
  const sel = selector.replace(/\s+/g, ' ').trim()
  if (sel === '') return SCOPE

  /* 已经作用域过：`.dl` 必须是**完整一段**。判 `startsWith('.dl')` 会把
     `.dlg-shell` / `.dlg-head` 这批也当成「已带前缀」放过去，它们就漏到宿主全局了
     （R8 的 `.dlg-*` 事故）。后面紧跟 `-`/`_`/字母/数字 说明是另一个类名。 */
  if (/^\.dl(?![-_A-Za-z0-9])/.test(sel)) return sel

  /* 深色：母版是 <html data-mode="dark">，宿主是 body 上的属性 */
  if (sel.startsWith('[data-mode="dark"]')) {
    const rest = sel.slice('[data-mode="dark"]'.length).trim()
    report.dark += 1
    return rest === '' ? DARK : `${DARK} ${rest}`
  }

  /* 根元素与页面级：搬成面板根 */
  if (sel === ':root' || sel.startsWith(':root ')) {
    const rest = sel.slice(':root'.length).trim()
    return rest === '' ? SCOPE : `${SCOPE} ${rest}`
  }
  if (sel === 'html' || sel.startsWith('html ') || sel.startsWith('html.')) {
    const rest = sel.slice(4).trim()
    return rest === '' ? SCOPE : `${SCOPE} ${rest}`
  }
  if (sel === 'body' || sel.startsWith('body ') || sel.startsWith('body.') || sel.startsWith('body[')) {
    const rest = sel.slice(4).trim()
    return rest === '' ? SCOPE : `${SCOPE} ${rest}`
  }

  if (sel.startsWith('*')) return `${SCOPE} ${sel}`

  /* 已经带作用域前缀的伪类/属性选择器：直接挂在面板根上 */
  if (/^(:|\[)/.test(sel)) return `${SCOPE}${sel}`

  return `${SCOPE} ${sel}`
}

/** 纯函数：一段 CSS 进、作用域化的 CSS 与报告出（测试用它造 fixture，不读母版）。 */
export function scopeCss(rawCss) {
  const report = { rules: 0, dark: 0, orphan: [], viewportMedia: [], containerSelf: [], container: [] }
  const hoist = []
  const scoped = transformCss(rawCss, report, { hoist })
  /* 容器自身的断点规则退回视口：这批 @media 必须留在 @container 之外。 */
  const tail = hoist.length === 0 ? '' : hoist.join('')
  return { css: scoped + tail, report, hoisted: hoist }
}

/** 纯函数：读母版 → 限定作用域。不写盘、不看 argv，测试与守护直接调。 */
export function buildSkin() {
  const report = { rules: 0, dark: 0, orphan: [], viewportMedia: [], containerSelf: [], container: [] }
  const html = readFileSync(MASTER, 'utf8')
  const css = extractStyles(html)
  const hoist = []
  const scopedText = transformCss(css, report, { hoist })
  /* 退回的视口媒体查询排在后面：它们只命中 .dl 自己，和容器块里的规则不重叠。 */
  const scoped = scopedText + hoist.join('')

  if (scoped.trim() === '') throw new Error('生成的 CSS 是空的')
  if (!scoped.includes(SCOPE)) throw new Error('生成的 CSS 里没有作用域前缀')
  const open = (scoped.match(/\{/g) ?? []).length
  const close = (scoped.match(/\}/g) ?? []).length
  if (open !== close) throw new Error(`大括号不平衡：{ ${open} } ${close}`)

  const banner = `/* 由 scope-css.mjs 从 daily-workbench-v1.html 生成，勿手改。\n`
    + `   母版样式表 ${css.length} 字节，${report.rules} 条规则，深色改写 ${report.dark} 处，作用域 ${SCOPE}。\n`
    + `   视口断点 960/639 已迁成容器断点 760/480（AD7；960 由 640 上调，见文件头）；容器是 .dl 自己。 */\n`

  return { css: banner + scoped, report, bytes: (banner + scoped).length }
}

/* ── 内联进 client.js ───────────────────────────────────────────────────────
   皮肤的唯一来源是母版；`client.js` 里那段是生成物。两边任何一方手改，
   `--check` 都会指出来（母版改了没重生成 / 内联被手改 / 标记被删）。 */
export const BEGIN_MARKER = '/* PORTED-SKIN:BEGIN 由 docs/design/diva-daily-ui/scope-css.mjs 生成，禁止手改 */'
export const END_MARKER = '/* PORTED-SKIN:END */'
const ANCHOR = 'const CSS = SKIN_CSS + APP_CSS;'

/** 生成结果要放进模板字符串：先转义反斜杠，再转义反引号与 `${`。 */
function escapeTemplate(text) {
  return text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')
}

function blockFor(built) {
  return `${BEGIN_MARKER}\nconst SKIN_CSS = \`\n${escapeTemplate(built.css)}\`;\n${END_MARKER}`
}

/** 返回 client.js 里现有那段（没有就 null）。 */
function currentBlock(clientSource) {
  const begin = clientSource.indexOf(BEGIN_MARKER)
  if (begin < 0) return null
  const end = clientSource.indexOf(END_MARKER, begin)
  if (end < 0) throw new Error('client.js 里有 PORTED-SKIN:BEGIN 却没有 END，标记被破坏了')
  return clientSource.slice(begin, end + END_MARKER.length)
}

function spliceInto(clientSource, built) {
  const block = blockFor(built)
  const existing = currentBlock(clientSource)
  if (existing !== null) return clientSource.replace(existing, block)
  const at = clientSource.indexOf(ANCHOR)
  if (at < 0) throw new Error(`client.js 里找不到锚点「${ANCHOR}」，不知道皮肤该插在哪`)
  return clientSource.slice(0, at) + block + '\n\n' + clientSource.slice(at)
}

/* 行尾不参与比对：编辑工具会把整个 client.js 归一成 CRLF，而生成器输出 LF。
   CSS 语义与行尾无关，按 CRLF 判红只会逼人每轮重生成（2026-11-26 R8）。 */
const normalizeEol = (text) => text.replace(/\r\n/g, '\n')

function main(argv) {
  const check = argv.includes('--check')
  const built = buildSkin()
  const clientSource = readFileSync(CLIENT, 'utf8')
  const existingBlock = currentBlock(clientSource)
  const inSync = existingBlock !== null && normalizeEol(existingBlock) === normalizeEol(blockFor(built))

  if (built.report.viewportMedia.length > 0) {
    console.warn(`还有 ${built.report.viewportMedia.length} 条视口断点没迁（原样留着）：`
      + built.report.viewportMedia.join('、'))
  }
  if (built.report.containerSelf.length > 0) {
    console.warn(`有 ${built.report.containerSelf.length} 条规则作用在容器自己身上，退回 @media：`
      + built.report.containerSelf.join('、'))
  }

  if (check) {
    if (!inSync) {
      throw new Error('client.js 的内联皮肤与母版不一致：先跑 `node docs/design/diva-daily-ui/scope-css.mjs --emit-client`')
    }
    console.log(`校验通过：${built.report.rules} 条规则，${built.bytes} 字节，`
      + `容器断点 ${built.report.container.join(' / ') || '无'}，client.js 内联一致`)
    return
  }

  writeFileSync(OUT, built.css, 'utf8')
  writeFileSync(CLIENT, spliceInto(clientSource, built), 'utf8')
  console.log(`已生成：规则 ${built.report.rules} 条，深色 ${built.report.dark} 处，`
    + `${built.bytes} 字节 → scoped.css + client.js 内联`
    + `（容器断点 ${built.report.container.join(' / ') || '无'}）`)
  if (built.report.orphan.length > 0) {
    console.log(`有 ${built.report.orphan.length} 段没能归类（照原样记在报告里）：`)
    for (const item of built.report.orphan.slice(0, 5)) console.log('  ' + item.slice(0, 80))
  }
}

/* 只有从命令行进来才写盘：测试 `import` 这个模块时不许有副作用。 */
if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2))
}
