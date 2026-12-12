import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const plugin = join(root, 'plugins/dsh-vivy-studio')

/* The document the plugin would serve, built by running index.js itself — the
   same way verify-skin.mjs builds it, so both measure the file on disk. */
let transform
const { apply } = await import(pathToFileURL(join(plugin, 'index.js')).href)
apply({ effect: (fn) => fn(), webServer: { tapIndex: (fn) => { transform = fn; return () => {} } } })
const served = transform('<!doctype html><html lang="zh-CN"><head><title>DeepSeek Harness</title></head><body><div id="root"></div></body></html>')

const script = /<script data-plugin="dsh-vivy-studio">([\s\S]*?)<\/script>/.exec(served)[1]

test('the served script carries both the identity and the group enhancement', () => {
  assert.ok(script.includes('window.__VIVY_PRODUCT__'), 'brand.js is not in the served script')
  assert.ok(script.includes('diva-core-head'), 'sidebar-core.js is not in the served script')
  // One tag each: verify-skin.mjs reads back the first match of this pattern.
  assert.equal((served.match(/<script data-plugin="dsh-vivy-studio">/g) ?? []).length, 1)
  assert.ok(!script.includes('</script'), 'the script would close its own tag')
})

/* Two parenthesised IIFEs with nothing but a newline between them are one
   expression: the second is parsed as the first's argument list, never invoked,
   and the script dies on "is not a function". */
test('each enhancement is its own statement in the served script', () => {
  assert.doesNotMatch(script, /\)\s*\n\s*\(\(\) =>/, 'IIFEs joined without a terminator do not both run')
  assert.match(script, /;\n\(\(\) =>/, 'expected a statement terminator before the next IIFE')
})

test('the group ships inside the package', () => {
  const manifest = JSON.parse(readFileSync(join(plugin, 'package.json'), 'utf8'))
  assert.ok(manifest.files.includes('sidebar-core.js'), 'package.json would not publish sidebar-core.js')
})

/* 2026-12-03：判据从「只有标签」改成四层（声明 → 结构 → 标签 → 位置边界）。
   这一条钉住前两层还在：插件可以在自己的图标上声明归属，而常驻的两行（`更多`、
   `插件`）在换语言后仍能靠结构认出来——`aria-haspopup="menu"` 是 Menu 的 launcher，
   `panelUnpin` 缺席是固定面板行。标签白名单只剩没有结构标记的行（`日常`、
   `自动化任务`）和窄栏兜底，所以中英文字面量仍然要留在源码里。 */
test('membership comes from the declaration, then the row structure, then the label', () => {
  const source = readFileSync(join(plugin, 'sidebar-core.js'), 'utf8')
  assert.ok(source.includes('VIVY心核'), 'the core group caption is not the product name')
  assert.ok(source.includes('VIVY工具'), 'the tools group caption is not the product name')
  // A panel that ships `data-vivy-group` on its icon outranks every other source.
  assert.match(source, /data-vivy-group/, 'a panel cannot declare its group')
  assert.match(source, /aria-haspopup/, 'the More launcher is not recognised by its menu button')
  assert.match(source, /panelUnpin/, 'the fixed plugins row is not recognised by its missing unpin control')
  // Member count moves with what is installed and pinned, so nothing may pin a
  // number, and the resident rows are told apart by their accessible name.
  assert.match(source, /aria-label/)
  assert.match(source, /插件/)
  assert.match(source, /自动化任务/)
  assert.match(source, /更多/)
  /* 日常 (dsh-daily, order -5) rides above the plugins row and belongs to neither
     group. If it drops off this allow-list it is folded into 心核 and disappears
     whenever that group is shut — the row then looks "missing" with nothing in
     any log. 2026-11-29：`相遇` 随 stage-app 下架（舞台迁往 PENS），所以这里不再
     要求它留在白名单里。 */
  assert.doesNotMatch(source, /\|相遇\|/, 'the character stage row is gone; the allow-list must not keep a dead label')
  assert.match(source, /日常/, 'the daily page must keep its own row')
  // 上下文洞察 / 个人助手 / 技能与连接器 / MSP are tools members; every other non-resident row stays in 心核.
  assert.match(source, /上下文洞察/)
  /* MSP registers at order 40 — behind every tool — so it has to be named here
     or it renders inside the tools block while the sheet files it under 心核. */
  assert.match(source, /MSP/, 'MSP must stay in the tools allow-list, not fall through to 心核')
  assert.match(source, /Context Insights/i, 'the tools allow-list must carry the English label too')
  /* 2026-11-29：主人决定小组件不做 DIVA 内置（改走 PENS），所以它**不该**再留在
     工具白名单里。这条从「必须有」翻成「不许有」——留一个不再存在的面板名，
     就是给下一个人「顺手接回去」的诱饵。 */
  assert.doesNotMatch(source.replace(/\/\*[\s\S]*?\*\//g, ''), /小组件/,
    'the widget board was removed (2026-11-29); its label must not linger in the allow-list')
  assert.doesNotMatch(source, /panelRow\)?\s*\.\s*(slice|at)\(\s*[1-9]/, 'members must not be a fixed slice of the list')
  // Rail is measured on the nav: a member of a shut group measures 0px.
  assert.match(source, /getBoundingClientRect\(\)\.width/)
})

/* Since DSH 0.2.2 the shell wraps every panel row in a `panelEntry` div holding
   the row button and its unpin button. A probe pinned to `:scope > button`
   matched nothing at all, so every group silently removed itself and the panel
   list fell back to one flat column — a rendering regression with no error in
   any log. The probe therefore has to read the row through either shape. */
test('a panel row is recognised whether or not the shell wraps it', () => {
  const source = readFileSync(join(plugin, 'sidebar-core.js'), 'utf8')
  assert.match(source, /panelEntry/, 'the wrapped row shape is not recognised')
  assert.match(source, /\[class\*="panelRow"\]/, 'the row button is not looked up by module class')
  assert.match(source, /nav\.children/, 'rows must be collected from the nav\'s own children')
  // The wrapper holds a second, unrelated aria-label on the unpin control:
  // naming the row off the wrapper itself would file every row under "取消固定".
  assert.match(source, /rowButtonOf/, 'the accessible name must be read off the row button')
  assert.doesNotMatch(source, /:scope > button/, 'a bare-button selector misses every wrapped row')
})

/* Two groups, two states: shutting one must not shut or move the other, so each
   carries its own header marker, its own nav attribute and its own stored key.
   `心核` keeps the key it has always written — the group id became `heart` on
   2026-12-11, but renaming the key would come back with the group it had shut
   reopened. */
test('each group keeps its own state', () => {
  const source = readFileSync(join(plugin, 'sidebar-core.js'), 'utf8')
  assert.match(source, /key: "dsh\.vivy\.sidebar\.core\.v1"/, '心核 must keep the key it has always written')
  assert.match(source, /key: "dsh\.vivy\.sidebar\.tools\.v1"/)
  assert.match(source, /data-diva-heart/)
  assert.match(source, /data-diva-tools/)
  assert.match(source, /head\.dataset\.divaHead = group\.id/)
  assert.match(source, /event\.currentTarget\.dataset\.divaHead/)
})

/* The header goes before the first member, and every later node moves only when
   it is not already what comes next. Comparing previousSibling is never true,
   and re-inserting a node that is already in place still emits remove+insert
   records — the nav observer then re-enters on its own edit forever, freezing
   the page. */
test('the header settles instead of re-inserting itself', () => {
  const source = readFileSync(join(plugin, 'sidebar-core.js'), 'utf8')
  assert.match(source, /nextSibling\s*!==\s*top/, 'the header anchor must read the next sibling')
  assert.match(source, /prev\.nextSibling\s*!==\s*node/, 'the walk must skip a node that is already in place')
  assert.doesNotMatch(source, /\.previousSibling/, 'a previousSibling comparison re-inserts on every pass')
})

/* Inside the header the row reads the way a panel row does: glyph, caption, then
   the disclosure at the far edge. That order is what makes it a peer of 插件 and
   自动化任务 instead of a title sitting above them. */
test('the header is drawn glyph, caption, disclosure', () => {
  const source = readFileSync(join(plugin, 'sidebar-core.js'), 'utf8')
  assert.match(source, /head\.append\(glyphOf\(group\), label, chevron\(\)\)/, 'the header children are out of reading order')
  assert.match(source, /"diva-core-heart"/, 'the core group lost its heart')
  assert.match(source, /"diva-tools-glyph"/, 'the tools group lost its mark')
  assert.match(source, /"diva-core-chevron"/, 'the groups lost their disclosure')
})

/* Panel rows are sorted by a per-plugin `order`, and SurfCore, Superagent and
   自动化任务 all register at 10 — so the later registration renders below the
   first two, and a header placed before the first member would file 自动化任务
   behind the groups instead of beside 插件. */
test('a resident row the shell filed behind the groups comes back in front of them', () => {
  const source = readFileSync(join(plugin, 'sidebar-core.js'), 'utf8')
  assert.match(source, /compareDocumentPosition\(node\)/, 'the stray test must compare document position')
  assert.match(source, /if \(!follows\(row, first\)\) continue/, 'the stray test must run per resident row')
  assert.match(source, /nav\.insertBefore\(row, first\)/, 'a stray resident row is never moved back')
  // The first header anchors the resident rows: moving one in front of the tools
  // header would leave it between the two groups.
  assert.match(source, /const first = sequence\[0\]/, 'the resident rows must be anchored to the first header')
  // The More launcher closes the list; pulling it in front of the groups would
  // put the launcher above the groups it is meant to follow.
  assert.match(source, /TAIL/, 'the More launcher must be exempt from the move')
})

/* ---------------------------------------------------------------------------
   The rail: folders and their card.

   The column cannot carry a caption in 56px, and the first version of the group
   enhancement simply hid the two headers there — which left every panel as one
   unlabelled glyph in a column, with nothing to say two groups existed. These
   run the real script against a document shaped like the shell's nav, so the
   rail's behaviour is checked without a browser and without a running panel.
   --------------------------------------------------------------------------- */

function resolveJsdom() {
  const require = createRequire(import.meta.url)
  try { return require('jsdom') } catch {}
  const store = join(root, 'deepseek-harness', 'node_modules', '.pnpm')
  let candidates = []
  try { candidates = readdirSync(store).filter((name) => name.startsWith('jsdom@')).sort().reverse() } catch {}
  for (const candidate of candidates) {
    const entry = join(store, candidate, 'node_modules', 'jsdom', 'lib', 'api.js')
    try { return require(entry) } catch {}
  }
  throw new Error('jsdom is not installed; run `pnpm install` in the DSH checkout first')
}

/* A nav shaped like the shell's: resident rows first (one of them wrapped in the
   0.2.2 `panelEntry`), then the product panels, then the tools, then More.
   `width` decides which layout the script settles into, because the rail is
   measured on the nav rather than read off a class — the shell keeps the wide
   content mounted for 150ms while the column slides.

   The labels and their order are the live install's (2026-12-03): `日常` rides
   above 插件, 自动化任务 shares `order: 10` and therefore lands after two members,
   and MSP registers at `order: 40` — behind every tool. A fixture that leaves a
   real row out cannot fail on that row's grouping, which is how MSP stayed
   misfiled while these tests were green.

   The row shapes are the shell's too, and two of them are what the structure
   rules read: `更多` is `PanelMoreMenu`'s launcher — a `panelRow` button with
   `aria-haspopup="menu"` inside the menu's anchor span, with no unpin control —
   and `插件` is the fixed panel, the one row `canUnpin={id !== FIXED_PANEL_ID}`
   keeps unpinnable, so wide it renders without a `panelUnpin` button. Every
   other panel gets one, and the rail (`wide` false) renders no unpin control at
   all. An older fixture gave every row an unpin button and no menu attribute on
   the launcher, which made both structural identities untestable — that is how
   the localised labels and MSP stayed green. */
const LABELS = ['日常', '插件', 'SurfCore', 'Superagent', '自动化任务', 'IM机器人', '记忆卡片', 'surfchannel', '记忆宫殿', '人格', '进化', '我看到了', '个人助手', '技能与连接器', '上下文洞察', 'MSP', '更多']
/* `IM机器人` (dsh-im, order 10) is ordered into the 心核 range but belongs to the
   tools, so the live row is the one case the script places by hand — and it is
   recognised by this icon class, not by its label, which localises. */
const ICONS = { 'IM机器人': 'dim-sidebarIcon' }
function navMarkup({ labels = LABELS, wide = true, declared = {}, icons = ICONS, more = '更多', fixed = '插件' } = {}) {
  return labels.map((label) => {
    if (label === more) {
      return `<span class="moreAnchor_x"><button class="panelRow_x" aria-label="${label}" aria-haspopup="menu">${label}</button></span>`
    }
    const marked = declared[label] !== undefined || icons[label] !== undefined
    const mark = marked
      ? `<svg class="${icons[label] ?? 'panelGlyph_x'}"${declared[label] === undefined ? '' : ` data-vivy-group="${declared[label]}"`}></svg>`
      : ''
    const inner = `<button class="panelRow_x" aria-label="${label}">${mark}${label}</button>`
    // The fixed panel and the rail both render no unpin control; the rail renders
    // none because `wide && canUnpin` is false for every row there.
    const unpin = wide && label !== fixed ? `<button class="panelUnpin_x" aria-label="取消固定 ${label}"></button>` : ''
    return `<div class="panelEntry_x${wide ? ' panelEntryWide_x' : ''}">${inner}${unpin}</div>`
  }).join('')
}

async function railPage({ width = 36, labels = LABELS, declared = {}, icons = ICONS, more = '更多', fixed = '插件' } = {}) {
  const { JSDOM } = resolveJsdom()
  const dom = new JSDOM(
    `<!doctype html><html><body><div class="root"><nav class="panelList_x">${navMarkup({ labels, wide: width > 80, declared, icons, more, fixed })}</nav></div></body></html>`,
    { runScripts: 'outside-only', url: 'http://localhost/', pretendToBeVisual: true },
  )
  const { window } = dom
  const { document } = window
  /* jsdom has no layout, and the script reads geometry twice: the nav's width
     answers "wide or rail", and the folder's box anchors the card. Both are
     stubbed per element, so the run measures the same two numbers a browser
     would give. */
  const nav = document.querySelector('nav')
  nav.getBoundingClientRect = () => ({ width, height: 400, top: 0, left: 0, right: width, bottom: 400, x: 0, y: 0 })
  window.HTMLElement.prototype.getBoundingClientRect = function () {
    const base = { width: 36, height: 36, top: 100, left: 10, right: 46, bottom: 136, x: 10, y: 100 }
    if (this.classList?.contains('diva-core-pop')) return { ...base, width: 180, height: 240, top: 100, left: 52, right: 232, bottom: 340, x: 52 }
    return base
  }
  window.eval(readFileSync(join(plugin, 'sidebar-core.js'), 'utf8'))
  await new Promise((resolve) => setTimeout(resolve, 200))
  return { dom, window, document, nav }
}

/* Reading the built list back: which row is which, and whether the groups really
   are the contiguous blocks the stylesheet assumes. */
const labelOf = (row) => row.querySelector('[class*="panelRow"]')?.getAttribute('aria-label')
const navRow = (nav, label) => [...nav.children].find((el) => labelOf(el) === label)
const headOf = (document, id) => document.querySelector(`[data-diva-head="${id}"]`)

/* A shut group is hidden through `[data-diva-tools="collapsed"] >
   [data-diva-group="tools"]`, so each group's rows must sit as one block behind
   its own header. A row outside its block survives its own fold; a row of the
   other group inside the block vanishes with a fold that does not own it. */
function assertBlocks(nav) {
  const order = [...nav.children]
  const headers = order.filter((el) => el.hasAttribute('data-diva-head')).map((el) => el.dataset.divaHead)
  assert.deepEqual(headers, ['heart', 'tools'], 'the two groups are not both there, in order')
  let current = null
  for (const el of order) {
    if (el.hasAttribute('data-diva-head')) current = el.dataset.divaHead
    else if (el.classList.contains('diva-core-row')) {
      assert.equal(el.dataset.divaGroup, current,
        `${labelOf(el)} is filed as ${el.dataset.divaGroup} but renders in the ${current} block`)
    }
  }
}

test('rail: the headers stay, the members step out, and each header becomes a folder', async () => {
  const { document, nav } = await railPage()
  assert.equal(nav.dataset.divaRail, 'true', 'the run did not settle into the rail')
  const heads = [...document.querySelectorAll('[data-diva-head]')]
  assert.equal(heads.length, 2, 'the rail lost a group header outright')
  for (const head of heads) {
    assert.equal(head.getAttribute('aria-haspopup'), 'true', 'a rail header does not say it opens something')
    assert.equal(head.getAttribute('aria-controls'), 'diva-group-pop', 'a rail header does not name its card')
    assert.equal(head.getAttribute('aria-expanded'), 'false', 'a closed folder claims to be open')
    assert.equal(head.children.length, 3, 'the folder must keep the wide layout\'s three children')
  }
  for (const row of document.querySelectorAll('.diva-core-row')) {
    assert.equal(row.style.display, '', 'the members are styled from the script; the sheet owns that')
    assert.ok(row.dataset.divaGroup !== undefined, 'a member lost its group')
  }
})

test('rail: a folder opens one card beside it, listing only its own members', async () => {
  const { window, document } = await railPage()
  const core = document.querySelector('[data-diva-head="heart"]')
  core.click()
  await new Promise((resolve) => setTimeout(resolve, 120))
  const pop = document.getElementById('diva-group-pop')
  assert.notStrictEqual(pop, null, 'clicking a folder in the rail opens nothing')
  assert.equal(core.getAttribute('aria-expanded'), 'true', 'the open folder does not say it is open')
  assert.equal(core.dataset.divaOpen, 'true')
  assert.equal(pop.querySelector('.diva-core-pop-head').textContent, 'VIVY心核', 'the card does not name its group')
  const labels = [...pop.querySelectorAll('.diva-core-pop-label')].map((el) => el.textContent)
  assert.deepEqual(labels, ['SurfCore', 'Superagent', '记忆卡片', 'surfchannel', '记忆宫殿', '人格', '进化', '我看到了'], 'the card does not list exactly the 心核 members')
  assert.ok(labels.every((label) => !/上下文洞察/.test(label)), 'a tools panel leaked into 心核')
  assert.equal(window.document.querySelectorAll('.diva-core-pop').length, 1)
})

test('rail: the other folder takes the card over instead of stacking a second one', async () => {
  const { document } = await railPage()
  const core = document.querySelector('[data-diva-head="heart"]')
  const tools = document.querySelector('[data-diva-head="tools"]')
  core.click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  tools.click()
  await new Promise((resolve) => setTimeout(resolve, 120))
  const pops = document.querySelectorAll('.diva-core-pop')
  assert.equal(pops.length, 1, 'two cards are on screen at once')
  assert.equal(pops[0].querySelector('.diva-core-pop-head').textContent, 'VIVY工具')
  assert.deepEqual(
    [...pops[0].querySelectorAll('.diva-core-pop-label')].map((el) => el.textContent),
    ['IM机器人', '个人助手', '技能与连接器', '上下文洞察', 'MSP'],
    'the tools card does not list the tools',
  )
  assert.equal(core.getAttribute('aria-expanded'), 'false', 'the folder that lost the card still claims it is open')
  assert.equal(tools.getAttribute('aria-expanded'), 'true')
  // Clicking the open folder again puts the card away.
  tools.click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(document.getElementById('diva-group-pop'), null, 'a second click on an open folder leaves the card up')
})

test('rail: a member picked in the card clicks the shell\'s own row and closes it', async () => {
  const { document } = await railPage()
  const rowButtons = [...document.querySelectorAll('nav[class*="panelList"] [class*="panelRow"]')]
  const target = rowButtons.find((button) => button.getAttribute('aria-label') === '记忆宫殿')
  let clicks = 0
  target.addEventListener('click', () => { clicks += 1 })
  document.querySelector('[data-diva-head="heart"]').click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  const items = [...document.querySelectorAll('.diva-core-pop-item')]
  const item = items.find((el) => el.textContent === '记忆宫殿')
  assert.notStrictEqual(item, undefined, 'the member is missing from its card')
  item.click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(clicks, 1, 'picking a member does not go through the shell\'s row button')
  assert.equal(document.getElementById('diva-group-pop'), null, 'picking a member leaves the card over the panel it opened')
})

test('rail: Escape puts the card away and hands focus back to its folder', async () => {
  const { window, document } = await railPage()
  document.querySelector('[data-diva-head="heart"]').click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.notStrictEqual(document.getElementById('diva-group-pop'), null)
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(document.getElementById('diva-group-pop'), null, 'Escape does not close the card')
  assert.equal(document.activeElement.dataset.divaHead, 'heart', 'focus is not returned to the folder')
})

test('rail: opening a folder never writes the wide layout\'s preference', async () => {
  const { window, document } = await railPage()
  document.querySelector('[data-diva-head="heart"]').click()
  await new Promise((resolve) => setTimeout(resolve, 120))
  assert.equal(window.localStorage.getItem('dsh.vivy.sidebar.core.v1'), null, 'the rail wrote a group preference the wide list would come back to')
})

/* The wide list keeps the accordion it has always had: a header there shuts its
   members and stores that, and no card is involved. */
test('wide: a header still shuts its own members and stores that', async () => {
  const { window, document, nav } = await railPage({ width: 228 })
  assert.equal(nav.dataset.divaRail, 'false', 'the wide layout was not recognised')
  const core = document.querySelector('[data-diva-head="heart"]')
  assert.equal(core.hasAttribute('aria-haspopup'), false, 'a wide accordion claims to open a card')
  core.click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(core.getAttribute('aria-expanded'), 'false')
  assert.equal(nav.getAttribute('data-diva-heart'), 'collapsed', 'the wide layout did not record the shut group')
  assert.equal(window.localStorage.getItem('dsh.vivy.sidebar.core.v1'), 'collapsed')
  assert.equal(document.getElementById('diva-group-pop'), null, 'the wide layout opened a rail card')
})

test('a member never renders on the far side of the other group', async () => {
  /* The grouping hides a shut group through `[data-diva-<group>="collapsed"] >
     [data-diva-group="<group>"]`, so a group's rows have to be one block. A row
     whose label keeps it in 心核 while its `order` sorts it behind the tools
     breaks that: shutting 工具 leaves it standing alone under the header, and
     shutting 心核 then removes a row that sits among the tools — reported on
     2026-12-03 for MSP, which registers at `order: 40`. The position rule now
     makes the block by construction; this pins the built DOM, not the code. */
  const { document, nav } = await railPage({ width: 228 })
  const head = (id) => document.querySelector(`[data-diva-head="${id}"]`)
  const label = (row) => row.querySelector('[class*="panelRow"]')?.getAttribute('aria-label')
  const members = [...document.querySelectorAll('.diva-core-row')]
  const toolsHead = head('tools')
  assert.notStrictEqual(toolsHead, null, 'the tools header is missing')
  assertBlocks(nav)
  /* MSP specifically: a tool, so a shut 工具 folds it and a shut 心核 cannot. */
  const msp = members.find((row) => label(row) === 'MSP')
  assert.notStrictEqual(msp, undefined, 'the MSP row is not recognised as a member')
  assert.equal(msp.dataset.divaGroup, 'tools', 'MSP would be stranded in the tools block as a 心核 member')
  const core = head('heart')
  core.click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(nav.dataset.divaHeart, 'collapsed')
  assert.equal(msp.dataset.divaGroup, 'tools', 'shutting 心核 rewrote a tools member')
  core.click()
  toolsHead.click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(nav.dataset.divaTools, 'collapsed', 'shutting 工具 does not fold the tools')
  assert.equal(msp.dataset.divaGroup, 'tools')
})

/* 2026-12-11（主人）：心核也改成白名单制。没声明、又不在 HEART / TOOL 里的行**不归组**——
   它保持 shell 给它的位置：不带头、不加行标记，两组的折叠都不碰它。这一条钉的是
   「未知 = 野生」，不是「未知 = 心核」：后者会把一个谁都没认领的面板悄悄吸进组里。 */
test('an unknown panel stays wild: no header, no fold, no mark', async () => {
  const labels = [...LABELS.slice(0, -1), '新面板', '更多']
  const { document, nav } = await railPage({ width: 228, labels })
  const row = navRow(nav, '新面板')
  assert.notStrictEqual(row, undefined, 'the fixture lost the unknown panel')
  assert.equal(row.dataset.divaGroup, undefined, 'an unnamed panel was filed into a group')
  assert.ok(!row.classList.contains('diva-core-row'), 'an unnamed panel got the member mark')
  assertBlocks(nav)
  /* No fold owns it: shutting either group leaves it standing. */
  headOf(document, 'heart').click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(nav.dataset.divaHeart, 'collapsed', 'shutting 心核 no longer folds the block')
  assert.equal(row.dataset.divaGroup, undefined, 'a 心核 fold claimed the wild row')
  assertBlocks(nav)
})

/* 野生也不等于被搬走：真机上新行常落在列表末尾、甚至 `更多` 下面。它留在那儿，
   只是没人认领——修复前它会被「从第一个工具成员往下全算工具」的旧判据吸进工具块。 */
test('a panel that registers below the launcher stays wild where it is', async () => {
  const labels = [...LABELS.filter((label) => label !== '更多'), '更多', '迟到面板']
  const { nav } = await railPage({ width: 228, labels })
  const row = navRow(nav, '迟到面板')
  assert.notStrictEqual(row, undefined, 'the fixture lost the late panel')
  assert.equal(row.dataset.divaGroup, undefined, 'a late panel was filed into a group')
  assertBlocks(nav)
  const order = [...nav.children]
  assert.ok(order.indexOf(row) > order.indexOf(navRow(nav, '更多')), 'the wild row was moved')
})

/* `IM机器人` (dsh-im) registers at `order: 10`, inside the 心核 range, and belongs
   in 工具. Filing it by label where it renders is the fault this pins: the block
   rule reads the first tools member as the block's start, so a tools row at the
   top would take 心核 down with it. The row is moved to the tail of the block
   instead, and 心核 keeps every one of its own rows. */
test('a third-party row ordered into the other range is re-homed into its block', async () => {
  const { document, nav } = await railPage({ width: 228 })
  const row = navRow(nav, 'IM机器人')
  assert.notStrictEqual(row, undefined, 'the fixture lost the IM row')
  assert.equal(row.dataset.divaGroup, 'tools', 'the IM row was not filed into 工具')
  assert.equal(row.querySelector('[data-vivy-group]')?.getAttribute('data-vivy-group'), 'tools',
    'the row does not carry the declaration its new group agrees with')
  assertBlocks(nav)
  assert.deepEqual(
    [...nav.children]
      .filter((el) => el.classList.contains('diva-core-row'))
      .filter((el) => el.dataset.divaGroup === 'heart')
      .map(labelOf),
    ['SurfCore', 'Superagent', '记忆卡片', 'surfchannel', '记忆宫殿', '人格', '进化', '我看到了'],
    'the re-homed row swallowed the 心核 block',
  )
  const order = [...nav.children]
  assert.ok(order.indexOf(row) > order.indexOf(headOf(document, 'tools')), 'the re-homed row is not inside the tools block')
  assert.ok(order.indexOf(row) < order.indexOf(navRow(nav, '更多')), 'the re-homed row left the launcher behind it')
})

/* The same row under another interface language: its label is translated, its
   icon class is not, so the icon is what the script reads. A label-keyed
   allow-list would file this row under 心核 and let it stand alone when 工具
   shuts. */
test('the re-homed row is recognised by its icon, not by its label', async () => {
  const labels = LABELS.map((label) => (label === 'IM机器人' ? 'IM bots' : label))
  const { nav } = await railPage({ width: 228, labels, icons: { 'IM bots': 'dim-sidebarIcon' } })
  const row = navRow(nav, 'IM bots')
  assert.notStrictEqual(row, undefined, 'the fixture lost the translated row')
  assert.equal(row.dataset.divaGroup, 'tools', 'a translated label lost the group its icon declares')
  assertBlocks(nav)
})

/* `plugins.more` and `plugins` are locale-owned strings — `Más` / `その他` and
   `Complementos` / `Плагины` name the same two rows the Chinese list calls 更多 and
   插件. Reading only the label folded `Más` into a group (taking the tail with it)
   and filed the tools behind it under 心核. Their structure says it without the
   word: the launcher opens a menu, the fixed panel cannot be unpinned. */
test('localised labels keep the launcher in the tail and the plugins row resident', async () => {
  const labels = ['日常', 'Complementos', 'SurfCore', 'Superagent', '自动化任务', '记忆卡片', '记忆宫殿', '人格', '进化', '我看到了', '个人助手', '技能与连接器', '上下文洞察', 'MSP', 'Más']
  const { document, nav } = await railPage({ width: 228, labels, more: 'Más', fixed: 'Complementos' })
  const more = navRow(nav, 'Más')
  const plugins = navRow(nav, 'Complementos')
  assert.notStrictEqual(more, undefined, 'the fixture lost the localised launcher')
  assert.notStrictEqual(plugins, undefined, 'the fixture lost the localised plugins row')
  assert.equal(more.querySelector('[class*="panelRow"]').getAttribute('aria-haspopup'), 'menu')
  assert.ok(!more.classList.contains('diva-core-row'), 'the launcher was folded into a group and lost its tail')
  assert.ok(!plugins.classList.contains('diva-core-row'), 'the plugins row was folded into a group under a localised label')
  /* The launcher is still the tail, and the plugins row still sits in front of the
     groups — the stray-row pass must not drag either one in front of a header. */
  const order = [...nav.children]
  assert.ok(order.indexOf(more) > order.indexOf(headOf(document, 'tools')), 'the launcher is no longer behind both groups')
  assert.ok(order.indexOf(plugins) < order.indexOf(headOf(document, 'heart')), 'the plugins row no longer sits above the groups')
  assertBlocks(nav)
  // The tools block is still the tools: reading `Más` as a member did not take a
  // real row with it.
  assert.equal(navRow(nav, 'MSP').dataset.divaGroup, 'tools')
})

/* The rail renders no unpin control at all, so "no unpin" cannot say which row is
   the fixed panel there: the rule has to stay off rather than call every row
   resident. `日常` / `插件` / `自动化任务` fall back to the label whitelist exactly as
   before (the launcher is still caught by its menu button even in the rail). */
test('narrow rail: without unpin controls the whitelist still keeps the resident rows', async () => {
  const { document, nav } = await railPage()
  assert.equal(nav.querySelectorAll('[class*="panelUnpin"]').length, 0, 'the rail fixture still renders unpin controls')
  assert.equal(nav.dataset.divaRail, 'true', 'the run did not settle into the rail')
  for (const label of ['日常', '插件', '自动化任务', '更多']) {
    const row = navRow(nav, label)
    assert.notStrictEqual(row, undefined, `the fixture lost ${label}`)
    assert.ok(!row.classList.contains('diva-core-row'), `${label} was folded into a group in the rail`)
  }
  /* Unchanged grouping: 心核 holds the product panels, 工具 the tools plus MSP. */
  assert.deepEqual([...nav.children].filter((el) => el.classList.contains('diva-core-row'))
    .map((el) => el.querySelector('[class*="panelRow"]').getAttribute('aria-label')),
  ['SurfCore', 'Superagent', '记忆卡片', 'surfchannel', '记忆宫殿', '人格', '进化', '我看到了', 'IM机器人', '个人助手', '技能与连接器', '上下文洞察', 'MSP'])
  assertBlocks(nav)
})

/* The row's own declaration outranks its label, and a declared row is moved into
   the block it declares rather than filed by where the shell put it: 人格 reads
   like a 心核 panel but declares tools, so it moves into the tools block; 修女
   declares 心核 but renders behind that block, so it is pulled up into 心核's
   instead of being swallowed by the block it rendered beside. */
test('a declaration outranks the label, and a declared row moves into its block', async () => {
  const labels = ['日常', '插件', 'SurfCore', '人格', '记忆卡片', '个人助手', '上下文洞察', '修女', '更多']
  const declared = { '人格': 'tools', '修女': 'heart' }
  const { document, nav } = await railPage({ width: 228, labels, declared })
  const split = navRow(nav, '人格')
  assert.notStrictEqual(split, undefined, 'the fixture lost the declared row')
  assert.equal(split.dataset.divaGroup, 'tools', 'a declared tools row was filed by its label')
  assertBlocks(nav)
  const order = [...nav.children]
  assert.ok(order.indexOf(split) > order.indexOf(headOf(document, 'tools')), 'a declared tools row stayed outside the tools block')
  // The late core declaration is pulled into 心核's block, not swept into tools.
  const nun = navRow(nav, '修女')
  assert.equal(nun.dataset.divaGroup, 'heart', 'a core declaration behind the tools block was re-filed as a tool')
  assert.ok(order.indexOf(nun) < order.indexOf(headOf(document, 'tools')), 'the 心核 row stayed behind the tools block')
})

/* A declaration is a plugin's claim, and a typo in it must not be able to kill the
   whole enhancement: only the two group ids are accepted, anything else falls
   through to the allow-lists — and a row that lands in neither is wild, not 心核. */
test('a declaration naming a group that does not exist is ignored', async () => {
  const labels = ['日常', '插件', 'SurfCore', '怪面板', '个人助手', '更多']
  const { document, nav } = await railPage({ width: 228, labels, declared: { '怪面板': 'vibes' } })
  assert.equal(document.querySelector('[data-diva-group="vibes"]'), null, 'an unknown group id was written to the DOM')
  assert.equal(navRow(nav, '怪面板').dataset.divaGroup, undefined, 'an unknown group id was filed somewhere instead of leaving the row wild')
  assertBlocks(nav)
})

test('the script reads the rail off the nav box, never off a member row', () => {
  const source = readFileSync(join(plugin, 'sidebar-core.js'), 'utf8')
  // A shut group's members are display:none and measure 0px — the same number
  // the rail gives — so the measurement has to be the nav's own box.
  assert.match(source, /nav\.getBoundingClientRect\(\)\.width <= RAIL_MAX_WIDTH/)
  assert.match(source, /data-diva-rail/)
  // The card is appended to <body>: every ancestor of the nav clips its overflow.
  assert.match(source, /document\.body\.append\(pop\)/, 'the card must be portalled out of the clipping column')
  assert.match(source, /position: fixed|setStyle\(pop, "left"/, 'the card is placed against the folder box')
})

/* Expanding the column is a deliberate end: a card beside a rail has nowhere to
   sit once the column is wide. What is *not* an end is an incidental wide pass —
   the shell mounts the wide layout at the rail's width for 150ms while the
   column slides, and a viewport change settles a wide pass between two rail
   ones. That distinction is what this pins: a pass that still measures the rail
   must leave the card alone, and a pass that measures the wide column must put
   it away. */
test('a pass that still measures the rail leaves the card alone', async () => {
  const { window, document } = await railPage()
  document.querySelector('[data-diva-head="heart"]').click()
  await new Promise((resolve) => setTimeout(resolve, 120))
  assert.notStrictEqual(document.getElementById('diva-group-pop'), null, 'the card did not open')

  /* A scroll, an unpin, a re-render: mutations with no width change at all. */
  for (let index = 0; index < 3; index += 1) {
    window.document.body.append(window.document.createElement('div'))
    await new Promise((resolve) => setTimeout(resolve, 220))
  }
  const nav = document.querySelector('nav[class*="panelList"]')
  assert.equal(nav.dataset.divaRail, 'true', 'the rail pass stopped settling')
  assert.notStrictEqual(document.getElementById('diva-group-pop'), null, 'an unrelated pass closed the card')
})

test('expanding the column hides the card and keeps the choice', async () => {
  const { window, document, nav } = await railPage()
  document.querySelector('[data-diva-head="heart"]').click()
  await new Promise((resolve) => setTimeout(resolve, 120))
  const card = document.getElementById('diva-group-pop')
  assert.notStrictEqual(card, null)
  nav.getBoundingClientRect = () => ({ width: 228, height: 400, top: 0, left: 0, right: 228, bottom: 400, x: 0, y: 0 })
  window.dispatchEvent(new window.Event('resize'))
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(nav.dataset.divaRail, 'false', 'the wide pass did not settle')
  assert.equal(card.dataset.divaHidden, 'true', 'the card is still painted beside a wide column')
  /* Back to a rail: the reader's folder is still open, where they left it. */
  nav.getBoundingClientRect = () => ({ width: 36, height: 400, top: 0, left: 0, right: 36, bottom: 400, x: 0, y: 0 })
  window.dispatchEvent(new window.Event('resize'))
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(document.getElementById('diva-group-pop')?.dataset.divaHidden, 'false', 'the card did not come back with the rail')
  assert.equal(document.querySelector('[data-diva-head="heart"]').getAttribute('aria-expanded'), 'true', 'the folder forgot it was open')
})

/* A resize only re-places the card; it does not end the visit. The earlier
   version dropped it here, which made any transient viewport change look like
   the reader closing the folder. */
test('resizing re-places the card instead of closing it', () => {
  const source = readFileSync(join(plugin, 'sidebar-core.js'), 'utf8')
  const at = source.indexOf('addEventListener("resize"')
  assert.notStrictEqual(at, -1, 'the resize listener is gone')
  const tail = source.slice(at, at + 400)
  assert.doesNotMatch(tail, /popOpen = null/, 'the resize listener still drops the card')
  assert.match(tail, /queue/, 'the resize listener must settle a pass')
})
