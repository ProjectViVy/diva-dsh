/**
 * dsh-skin-manager — the appearance row it retires from 通用设置.
 *
 * This panel owns the palette, so the shell's own 外观 row (ui-theme, same
 * `settings.general.item` list, `id: 'appearance'`) must not also be on
 * screen. The browser half shadows it with a same-id entry at priority -1,
 * which is how a `list` slot picks its cell winner: the row is never mounted
 * rather than hidden with CSS.
 *
 * Two things are asserted here and they fail for different reasons:
 *   1. the shadow entry exists, carries the right id and a negative priority,
 *      and renders nothing — that is the behaviour we ship;
 *   2. ui-theme still registers the row under that id — that is the assumption
 *      the shadow rests on. If upstream renames it the shadow silently stops
 *      covering anything, so the assumption is pinned against upstream source
 *      instead of leaving a card to quietly reappear.
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const CLIENT = resolve('plugins/dsh-skin-manager/src/client.js')
const UI_THEME = resolve('deepseek-harness/packages/client/ui-theme/src/client/index.ts')
const UI_THEME_ROW = resolve('deepseek-harness/packages/client/ui-theme/src/client/AppearanceRow.tsx')

function loadClient() {
  let exported
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useEffect: () => {},
    useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
  }
  const window = {
    __ModuleLoader__: {
      load: ({ id, factory }) => {
        assert.equal(id, 'dsh-skin-manager')
        exported = factory(() => react)
      },
    },
  }
  const document = {
    createElement: () => ({ dataset: {}, textContent: '' }),
    head: { append: () => {} },
    documentElement: { setAttribute: () => {}, getAttribute: () => null, lang: 'zh' },
    body: { style: { getPropertyValue: () => '' }, hasAttribute: () => false },
  }
  runInNewContext(readFileSync(CLIENT, 'utf8'), {
    window,
    document,
    fetch: async () => new Response(JSON.stringify({ activeId: 'diva', fallbackTheme: 'system' })),
    setTimeout: () => 0,
    clearTimeout: () => {},
    console: { warn: () => {}, error: () => {}, log: () => {} },
    Response,
    URL,
  })
  assert.ok(exported)
  return exported
}

/** Apply the plugin against a recording ctx; the theme service is a no-op registry. */
function apply(exported) {
  const entries = []
  const injected = []
  const ctx = {
    theme: { register: () => () => {}, setTheme: () => {}, getTheme: () => ({ preference: 'system' }) },
    effect: fn => { fn() },
    on: () => () => {},
    slots: {
      inject: (slot, install) => { injected.push(slot); install() },
      register: (options, component) => { entries.push({ options, component }); return () => {} },
    },
  }
  exported.apply(ctx)
  return { entries, injected }
}

test('the appearance row is shadowed, not styled away', () => {
  const { entries } = apply(loadClient())
  const shadow = entries.find(entry => entry.options.id === 'appearance')
  assert.ok(shadow, 'no entry claims the appearance cell')
  assert.equal(shadow.options.name, 'settings.general.item')
  // A `list` cell renders its lowest priority; ui-theme registers at the
  // default 0, so the shadow has to sit strictly below it.
  assert.equal(typeof shadow.options.priority, 'number')
  assert.ok(shadow.options.priority < 0, `priority ${shadow.options.priority} does not shadow`)
  assert.equal(shadow.component(), null, 'a hidden row must render nothing')
})

test('the shadow is the only thing retired: the skins section and theme service stay', () => {
  const { entries, injected } = apply(loadClient())
  const exported = loadClient()
  assert.deepEqual(Array.from(exported.inject), ['slots', 'theme'])
  // The panel itself still lands in the settings nav.
  assert.ok(entries.some(entry => entry.options.name === 'settings.section' && entry.options.id === 'skins'))
  assert.ok(injected.includes('settings.section'))
  // The font rows are a different cell (id 'font-size'); nothing here touches them.
  assert.ok(!entries.some(entry => entry.options.id === 'font-size'))
})

test('the real slot core picks the shadow over the shell row', async (t) => {
  // The shadow rests on ui-slots' list-cell rule, so read it off the shipped
  // core instead of re-deriving it from the comment. The package is built by
  // `npm run setup`; without it there is nothing to check against.
  const { SlotCore } = await import('../deepseek-harness/packages/client/ui-slots/lib/index.js')
    .catch(() => ({}))
  if (SlotCore === undefined) {
    t.skip('ui-slots is not built (run `npm run setup`)')
    return
  }
  const core = new SlotCore()
  const noop = () => null
  core.register({ name: 'root', children: { 'settings.general.item': { kind: 'list', scope: 'root' } } }, noop)
  // Exactly what ui-theme registers, then what we register over it — the
  // priority is read off our own registration, not restated here, so this
  // fails if the shipped value stops shadowing.
  const shipped = apply(loadClient()).entries.find(entry => entry.options.id === 'appearance')
  core.register({ name: 'settings.general.item', id: 'appearance', order: 10 }, noop)
  const shadow = core.register({
    name: 'settings.general.item',
    id: 'appearance',
    priority: shipped.options.priority,
  }, noop)
  // A different cell must be untouched by the shadow.
  core.register({ name: 'settings.general.item', id: 'font-size', order: 11 }, noop)

  const winner = core.entriesOfSlot('settings.general.item').find(e => e.options.id === 'appearance')
  assert.equal(winner?.options.priority, -1, 'the shell row won its cell despite the shadow')
  assert.ok(
    core.entriesOfSlot('settings.general.item').some(e => e.options.id === 'font-size'),
    'shadowing one cell must not disturb the font rows',
  )
  // Disposing must hand the cell back — this is what makes the change reversible.
  shadow()
  const restored = core.entriesOfSlot('settings.general.item').find(e => e.options.id === 'appearance')
  assert.equal(restored?.options.priority ?? 0, 0, 'disposing the shadow did not restore the shell row')
})

test('upstream still registers the row under the id this shadow covers', () => {
  const source = readFileSync(UI_THEME, 'utf8')
  const declarations = [...source.matchAll(/name: 'settings\.general\.item',\s*\n\s*id: '([^']+)'/g)].map(m => m[1])
  assert.ok(
    declarations.includes('appearance'),
    `ui-theme no longer registers id 'appearance' (found: ${declarations.join(', ') || 'none'}) — the shadow now covers nothing`,
  )
  // The row we retire is the theme cube row, not some other card that later
  // took the id: its dictionary key names the three preferences.
  const row = readFileSync(UI_THEME_ROW, 'utf8')
  assert.match(row, /appearance\.title/)
  assert.match(row, /preference === id/)
})
