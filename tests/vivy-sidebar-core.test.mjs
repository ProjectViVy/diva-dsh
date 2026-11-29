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

test('the groups name their members off the label, not off a position', () => {
  const source = readFileSync(join(plugin, 'sidebar-core.js'), 'utf8')
  assert.ok(source.includes('VIVY心核'), 'the core group caption is not the product name')
  assert.ok(source.includes('VIVY工具'), 'the tools group caption is not the product name')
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
  // 上下文洞察 / 个人助手 / 技能与连接器 are tools members; every other non-resident row stays in 心核.
  assert.match(source, /上下文洞察/)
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
   `心核` keeps the key it has always written, or an upgraded session would come
   back with the group it had shut reopened. */
test('each group keeps its own state', () => {
  const source = readFileSync(join(plugin, 'sidebar-core.js'), 'utf8')
  assert.match(source, /dsh\.vivy\.sidebar\.\$\{id\}\.v1/)
  assert.match(source, /data-diva-core/)
  assert.match(source, /data-diva-tools/)
  assert.match(source, /head\.dataset\.divaHead = group\.id/)
  assert.match(source, /event\.currentTarget\.dataset\.divaHead/)
})

/* The header goes before the first member, so the position test has to read the
   next sibling. Comparing previousSibling is never true, and re-inserting a node
   that is already in place still emits remove+insert records — the nav observer
   then re-enters on its own edit forever, freezing the page. */
test('the header settles instead of re-inserting itself', () => {
  const source = readFileSync(join(plugin, 'sidebar-core.js'), 'utf8')
  assert.match(source, /nextSibling\s*!==\s*own\[0\]/, 'the position test must read the next sibling')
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
  assert.match(source, /built\[0\]\[1\]/, 'the resident rows must be anchored to the first header')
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
   0.2.2 `panelEntry`), then the product panels, then the tools. `width` decides
   which layout the script settles into, because the rail is measured on the nav
   rather than read off a class — the shell keeps the wide content mounted for
   150ms while the column slides. */
const LABELS = ['插件', '自动化任务', 'SurfCore', 'Superagent', '记忆卡片', '记忆宫殿', '人格', '进化', '我看到了', '上下文洞察', '更多']
const KEEP = /^(插件|自动化任务|更多)$/
function navMarkup() {
  return LABELS.map((label) => {
    const inner = `<button class="panelRow_x" aria-label="${label}">${label}</button>`
    if (KEEP.test(label) || label === '更多') return `<div class="panelEntry_x panelEntryWide_x">${inner}<button class="panelUnpin_x" aria-label="取消固定 ${label}"></button></div>`
    return `<div class="panelEntry_x panelEntryWide_x">${inner}<button class="panelUnpin_x" aria-label="取消固定 ${label}"></button></div>`
  }).join('')
}

async function railPage({ width = 36 } = {}) {
  const { JSDOM } = resolveJsdom()
  const dom = new JSDOM(
    `<!doctype html><html><body><div class="root"><nav class="panelList_x">${navMarkup()}</nav></div></body></html>`,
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
  const core = document.querySelector('[data-diva-head="core"]')
  core.click()
  await new Promise((resolve) => setTimeout(resolve, 120))
  const pop = document.getElementById('diva-group-pop')
  assert.notStrictEqual(pop, null, 'clicking a folder in the rail opens nothing')
  assert.equal(core.getAttribute('aria-expanded'), 'true', 'the open folder does not say it is open')
  assert.equal(core.dataset.divaOpen, 'true')
  assert.equal(pop.querySelector('.diva-core-pop-head').textContent, 'VIVY心核', 'the card does not name its group')
  const labels = [...pop.querySelectorAll('.diva-core-pop-label')].map((el) => el.textContent)
  assert.deepEqual(labels, ['SurfCore', 'Superagent', '记忆卡片', '记忆宫殿', '人格', '进化', '我看到了'], 'the card does not list exactly the 心核 members')
  assert.ok(labels.every((label) => !/上下文洞察/.test(label)), 'a tools panel leaked into 心核')
  assert.equal(window.document.querySelectorAll('.diva-core-pop').length, 1)
})

test('rail: the other folder takes the card over instead of stacking a second one', async () => {
  const { document } = await railPage()
  const core = document.querySelector('[data-diva-head="core"]')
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
    ['上下文洞察'],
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
  document.querySelector('[data-diva-head="core"]').click()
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
  document.querySelector('[data-diva-head="core"]').click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.notStrictEqual(document.getElementById('diva-group-pop'), null)
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(document.getElementById('diva-group-pop'), null, 'Escape does not close the card')
  assert.equal(document.activeElement.dataset.divaHead, 'core', 'focus is not returned to the folder')
})

test('rail: opening a folder never writes the wide layout\'s preference', async () => {
  const { window, document } = await railPage()
  document.querySelector('[data-diva-head="core"]').click()
  await new Promise((resolve) => setTimeout(resolve, 120))
  assert.equal(window.localStorage.getItem('dsh.vivy.sidebar.core.v1'), null, 'the rail wrote a group preference the wide list would come back to')
})

/* The wide list keeps the accordion it has always had: a header there shuts its
   members and stores that, and no card is involved. */
test('wide: a header still shuts its own members and stores that', async () => {
  const { window, document, nav } = await railPage({ width: 228 })
  assert.equal(nav.dataset.divaRail, 'false', 'the wide layout was not recognised')
  const core = document.querySelector('[data-diva-head="core"]')
  assert.equal(core.hasAttribute('aria-haspopup'), false, 'a wide accordion claims to open a card')
  core.click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(core.getAttribute('aria-expanded'), 'false')
  assert.equal(nav.getAttribute('data-diva-core'), 'collapsed', 'the wide layout did not record the shut group')
  assert.equal(window.localStorage.getItem('dsh.vivy.sidebar.core.v1'), 'collapsed')
  assert.equal(document.getElementById('diva-group-pop'), null, 'the wide layout opened a rail card')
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
  document.querySelector('[data-diva-head="core"]').click()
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
  document.querySelector('[data-diva-head="core"]').click()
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
  assert.equal(document.querySelector('[data-diva-head="core"]').getAttribute('aria-expanded'), 'true', 'the folder forgot it was open')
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
