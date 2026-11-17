import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
  /* 相遇 (dsh-live2d, order -10) and 日常 (dsh-daily, order -5) ride above the
     plugins row and belong to neither group. If either drops off this allow-list
     it is folded into 心核 and disappears whenever that group is shut — the row
     then looks "missing" with nothing in any log. */
  assert.match(source, /相遇/, 'the character stage must keep its own row')
  assert.match(source, /日常/, 'the daily page must keep its own row')
  // 上下文洞察 is a tools member; every other non-resident row stays in 心核.
  assert.match(source, /上下文洞察/)
  assert.match(source, /Context Insights/i, 'the tools allow-list must carry the English label too')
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
