import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { compareVersions, inspectThirdPartyPlugin, parseVersion, readPins, satisfiesRange, satisfiesRelease } from '../scripts/lib/third-party.mjs'

test('version precedence covers prereleases, releases and the floor marker', () => {
  assert.equal(compareVersions('0.2.1-rc.5', '0.2.1-rc.2'), 1)
  assert.equal(compareVersions('0.2.1-rc.2', '0.2.1-rc.5'), -1)
  assert.equal(compareVersions('0.2.1', '0.2.1-rc.5'), 1)
  assert.equal(compareVersions('v0.83.1', '0.83.1'), 0)
  assert.equal(compareVersions('0.2.10', '0.2.9'), 1)
  assert.deepEqual(parseVersion('0.2.1-rc.5'), { core: [0, 2, 1], pre: ['rc', '5'] })
  assert.equal(parseVersion('not-a-version'), null)
})

test('a declared release floor is read as "this version or newer"', () => {
  assert.equal(satisfiesRelease('0.2.1-rc.5', '0.2.1-rc.2+'), true)
  assert.equal(satisfiesRelease('0.2.1-rc.5', '0.2.0-rc.2+'), true)
  assert.equal(satisfiesRelease('0.2.1-rc.5', '0.2.2-rc.1+'), false)
  assert.equal(satisfiesRelease('0.2.0-rc.1', '0.2.1-rc.2+'), false)
})

/* dsh-context and genui declare floors (`0.2.1-rc.2+`); dsh-im declares the exact
   list of releases it was tested against (`0.2.2-rc.5`, no `+`). Reading the bare
   form as a floor would claim compatibility with untested releases, and throwing
   on it would refuse a plugin that is in fact pinned to this very DSH version. */
test('a bare release key is exact, not a floor', () => {
  assert.equal(satisfiesRelease('0.2.2-rc.5', '0.2.2-rc.5'), true)
  assert.equal(satisfiesRelease('0.2.2-rc.6', '0.2.2-rc.5'), false)
  assert.equal(satisfiesRelease('0.2.3-alpha.1', '0.2.2-rc.5'), false)
  /* Prereleases must not slide past an exact release: rc.5 < rc.6 but neither is 0.2.2. */
  assert.equal(satisfiesRelease('0.2.2', '0.2.2-rc.5'), false)
  assert.throws(() => satisfiesRelease('0.2.1-rc.5', 'next'), /Unparseable DSH release constraint/)
})

/* A pin key names the directory under `third-party/`, but the profile registers
   the package's own manifest name. dsh-genui proves they differ — the directory
   is `genui`, the package is `@changfenhuang/dsh-genui` — so the setup script has
   to read the name from the manifest instead of from the pin key. */
test('the committed pin file covers genui, whose package name differs from its directory', () => {
  const pins = readPins()
  assert.ok(pins.plugins.genui, 'genui must stay pinned')
  const manifest = JSON.parse(readFileSync(join(resolve(import.meta.dirname, '..'), 'third-party', 'genui', 'package.json'), 'utf8'))
  assert.equal(manifest.name, '@changfenhuang/dsh-genui')
  assert.notEqual(manifest.name, 'genui', 'this pin exists to keep the directory/package split covered')
})

test('an engines.dsh semver range is the other declared-compatibility form', () => {
  assert.equal(satisfiesRange('0.2.1-rc.5', '^0.2.0-rc.1 || ^0.2.1-rc.1 || ^0.2.2-alpha.2'), true)
  assert.equal(satisfiesRange('0.2.1-rc.5', '^0.2.2-alpha.2'), false)
  assert.equal(satisfiesRange('0.2.1-rc.5', '>=0.2.1-rc.2'), true)
  assert.equal(satisfiesRange('0.2.1-rc.5', '<=0.2.1-rc.2'), false)
  assert.equal(satisfiesRange('0.2.1-rc.5', '0.2.1-rc.5'), true)
  /* Whitespace joins comparators with AND; dsh-oil-ui declares exactly this form. */
  assert.equal(satisfiesRange('0.2.1-rc.5', '>=0.2.1-rc.2 <0.2.2-0'), true)
  assert.equal(satisfiesRange('0.2.2-rc.1', '>=0.2.1-rc.2 <0.2.2-0'), false)
  assert.throws(() => satisfiesRange('0.2.1-rc.5', '~0.2.1'), /Unsupported DSH range comparator/)
  assert.throws(() => satisfiesRange('0.2.1-rc.5', ''), /Unparseable DSH range/)
})

test('the committed pin file is valid and pins every third-party plugin by tag', () => {
  const pins = readPins(resolve('.'))
  assert.equal(pins.version, 1)
  assert.ok(pins.plugins['dsh-context'], 'dsh-context should be pinned')
  assert.match(pins.plugins['dsh-context'].tag, /^v\d+\.\d+\.\d+/)
  assert.ok(pins.plugins.genui, 'genui should be pinned')
  assert.match(pins.plugins.genui.tag, /^v\d+\.\d+\.\d+/)
  assert.ok(pins.plugins['dsh-im'], 'dsh-im should be pinned')
  assert.match(pins.plugins['dsh-im'].tag, /^v\d+\.\d+\.\d+/)
})

test('the pinned dsh-im checkout sits on its release and declares this DSH exactly', () => {
  const root = resolve('.')
  const entry = inspectThirdPartyPlugin(root, 'dsh-im', readPins(root))
  assert.equal(entry.pinnedTag, `v${entry.version}`, 'the checkout must sit on the pinned release')
  /* dsh-im's declaration is an exact list, not a floor: it must be read that way. */
  assert.deepEqual(entry.releases, ['0.2.0-rc.2', '0.2.1-rc.2', '0.2.2-rc.5', '0.2.3-alpha.3'])
  assert.deepEqual(entry.missing.filter(item => !item.startsWith('build:')), [])
  assert.ok(entry.releases.some(key => satisfiesRelease(entry.dshVersion, key)))
})

test('the pinned dsh-context checkout declares compatibility with the DSH this repo runs', () => {
  const root = resolve('.')
  const entry = inspectThirdPartyPlugin(root, 'dsh-context', readPins(root))
  assert.equal(entry.pinnedTag, `v${entry.version}`, 'the checkout must sit on the pinned tag')
  assert.deepEqual(entry.missing.filter(item => !item.startsWith('build:')), [])
  assert.ok(entry.releases.some(key => satisfiesRelease(entry.dshVersion, key)))
})

test('the pinned genui checkout sits on the tag and its engines range covers this DSH', () => {
  const root = resolve('.')
  const entry = inspectThirdPartyPlugin(root, 'genui', readPins(root))
  assert.equal(entry.pinnedTag, `v${entry.version}`, 'the checkout must sit on the pinned tag')
  assert.deepEqual(entry.missing.filter(item => !item.startsWith('build:')), [])
  assert.equal(entry.range, '^0.2.0-rc.1 || ^0.2.1-rc.1 || ^0.2.2-alpha.2')
  assert.ok(satisfiesRange(entry.dshVersion, entry.range))
})

function fixture(t, { version = '0.83.1', tag = 'v0.83.1', dshVersion = '0.2.1-rc.5', releases, engines, build = true, dependencies } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'diva-third-party-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'deepseek-harness'), { recursive: true })
  writeFileSync(join(root, 'deepseek-harness', 'package.json'), JSON.stringify({ name: 'dsh-root', version: dshVersion }))
  const dir = join(root, 'third-party', 'demo')
  mkdirSync(join(dir, 'lib'), { recursive: true })
  const declared = engines === undefined
    ? { dsh: { compatibility: { dshReleases: releases ?? { '0.2.1-rc.2+': 'compatible' } } } }
    : { engines: { dsh: engines } }
  /* Entrypoints come from the manifest, not from a hardcoded pair: real pins
     differ (dsh-oil-ui ships lib/index.js + lib/diagnostics.js). */
  const entrypoints = { main: './lib/index.js', exports: { './client': './lib/client.js' } }
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', version, ...entrypoints, ...declared, ...dependencies === undefined ? {} : { dependencies } }))

  if (build) for (const file of ['index.js', 'client.js']) writeFileSync(join(dir, 'lib', file), '')
  return { root, pins: { version: 1, plugins: { demo: { tag } } } }
}

test('a plugin on the pinned tag with a built lib is installable', t => {
  const { root, pins } = fixture(t)
  assert.deepEqual(inspectThirdPartyPlugin(root, 'demo', pins).missing, [])
})

test('an engines.dsh range that covers this DSH version is installable', t => {
  const { root, pins } = fixture(t, { engines: '^0.2.0-rc.1 || ^0.2.1-rc.1' })
  const entry = inspectThirdPartyPlugin(root, 'demo', pins)
  assert.deepEqual(entry.missing, [])
  assert.equal(entry.range, '^0.2.0-rc.1 || ^0.2.1-rc.1')
})

test('an engines.dsh range that misses this DSH version blocks registration', t => {
  const { root, pins } = fixture(t, { engines: '^0.2.2-alpha.2' })
  assert.deepEqual(inspectThirdPartyPlugin(root, 'demo', pins).missing, ['compatibility: engines.dsh "^0.2.2-alpha.2" does not cover DSH 0.2.1-rc.5'])
})

test('drift off the pinned tag blocks registration', t => {
  const { root, pins } = fixture(t, { version: '0.84.0' })
  assert.deepEqual(inspectThirdPartyPlugin(root, 'demo', pins).missing, ['pin: pins.json says v0.83.1, the checkout is 0.84.0'])
})

test('a plugin that does not declare this DSH version is rejected', t => {
  const { root, pins } = fixture(t, { releases: { '0.2.2-rc.1+': 'compatible' } })
  assert.deepEqual(inspectThirdPartyPlugin(root, 'demo', pins).missing, ['compatibility: no declared release covers DSH 0.2.1-rc.5'])
})

test('a plugin that declares nothing at all is rejected', t => {
  const { root, pins } = fixture(t, { releases: {} })
  assert.deepEqual(inspectThirdPartyPlugin(root, 'demo', pins).missing, ['compatibility: the package declares no dsh.compatibility.dshReleases and no engines.dsh'])

})

test('a source checkout without build output reports the missing entries', t => {
  const { root, pins } = fixture(t, { build: false })
  const { missing } = inspectThirdPartyPlugin(root, 'demo', pins)
  assert.deepEqual(missing, ['build: lib/index.js is missing (run the package build)', 'build: lib/client.js is missing (run the package build)'])
})

test('an un-pinned plugin name is refused instead of guessed', t => {
  const { root, pins } = fixture(t)
  assert.throws(() => inspectThirdPartyPlugin(root, 'not-pinned', pins), /No pin for third-party plugin not-pinned/)
})

test('requires declared runtime dependencies to resolve from the plugin package', t => {
  /* dsh-oil-ui needs `yaml` at runtime; a missing dependency has to surface as a
     registration blocker instead of an import error inside the panel. */
  const { root, pins } = fixture(t, { dependencies: { yaml: '2.8.1' } })
  assert.deepEqual(inspectThirdPartyPlugin(root, 'demo', pins).missing,
    ['dependency: yaml is not installed (run setup:third-party)'])

  const yamlDir = join(root, 'third-party', 'demo', 'node_modules', 'yaml')
  mkdirSync(yamlDir, { recursive: true })
  writeFileSync(join(yamlDir, 'package.json'), JSON.stringify({ name: 'yaml', version: '2.8.1', main: './index.js' }))
  writeFileSync(join(yamlDir, 'index.js'), 'module.exports = {}\n')
  assert.deepEqual(inspectThirdPartyPlugin(root, 'demo', pins).missing, [])
})

/* dsh-im depends on `@tencent-connect/qqbot-nodejs`, whose exports map has an
   `import` target and no `require` one. A plain createRequire().resolve reports
   ERR_PACKAGE_PATH_NOT_EXPORTED for it — an ESM-only package is installed and
   loadable, so that must not be reported as a missing dependency. */
test('an ESM-only dependency counts as installed, not as missing', t => {
  const root = mkdtempSync(join(tmpdir(), 'diva-third-party-esm-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'deepseek-harness'), { recursive: true })
  writeFileSync(join(root, 'deepseek-harness', 'package.json'), JSON.stringify({ name: 'dsh-root', version: '0.2.2-rc.5' }))
  const dir = join(root, 'third-party', 'demo')
  mkdirSync(join(dir, 'lib'), { recursive: true })
  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    name: 'demo', version: '5.12.0', main: './lib/index.js', exports: { './client': './lib/client.js' },
    dependencies: { esmonly: '1.0.4' },
    dsh: { compatibility: { dshReleases: { '0.2.2-rc.5': 'compatible' } } },
  }))
  for (const file of ['index.js', 'client.js']) writeFileSync(join(dir, 'lib', file), '')

  const depDir = join(dir, 'node_modules', 'esmonly')
  mkdirSync(depDir, { recursive: true })
  writeFileSync(join(depDir, 'package.json'), JSON.stringify({
    name: 'esmonly', version: '1.0.4', type: 'module',
    exports: { '.': { import: './dist/index.js' } },
  }))
  mkdirSync(join(depDir, 'dist'), { recursive: true })
  writeFileSync(join(depDir, 'dist', 'index.js'), 'export default {}\n')

  const pins = { version: 1, plugins: { demo: { tag: 'v5.12.0' } } }
  assert.deepEqual(inspectThirdPartyPlugin(root, 'demo', pins).missing, [])
})
