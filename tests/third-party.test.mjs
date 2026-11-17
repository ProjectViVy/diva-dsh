import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { inspectThirdPartyPlugin, satisfiesDshRange } from '../scripts/lib/third-party.mjs'

const oilUiRange = '>=0.2.1-rc.2 <0.3.0-0'

function pluginRoot(t, { version = '0.4.13', range = oilUiRange, outputs = ['lib/index.js'], compatibility, dependencies } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dsh-third-party-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'deepseek-harness'), { recursive: true })
  mkdirSync(join(root, 'third-party', 'oil-ui', 'lib'), { recursive: true })
  writeFileSync(join(root, 'deepseek-harness', 'package.json'), JSON.stringify({ version: '0.2.2-rc.3' }))

  const manifest = {
    name: 'dsh-oil-ui',
    version,
    main: './lib/index.js',
    exports: {
      '.': { default: './lib/index.js' },
      './diagnostics': './lib/diagnostics.js',
      './cordis.patch.yml': './cordis.patch.yml',
    },
  }
  if (range) manifest.engines = { dsh: range }
  if (compatibility) manifest.dsh = { compatibility: { dshReleases: compatibility } }
  if (dependencies) manifest.dependencies = dependencies
  writeFileSync(join(root, 'third-party', 'oil-ui', 'package.json'), JSON.stringify(manifest))
  for (const output of outputs) {
    const file = join(root, 'third-party', 'oil-ui', output)
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, '// test fixture\n')
  }
  return root
}

const pins = { plugins: { 'oil-ui': { tag: 'v0.4.13' } } }

test('evaluates standard DSH engine ranges with prerelease bounds', () => {
  assert.equal(satisfiesDshRange('0.2.2-rc.3', oilUiRange), true)
  assert.equal(satisfiesDshRange('0.3.0-rc.1', oilUiRange), false)
  assert.equal(satisfiesDshRange('0.2.0-rc.5', '>=0.2.0-rc.2 <0.2.1-rc.2 || >=0.2.2-rc.1 <0.3.0-0'), true)
})

/* dsh-genui declares `engines.dsh` as a semver range with carets rather than the
   floor map the other pins use, so the evaluator has to read `^` too. The caret
   upper bound deliberately ignores node-semver's prerelease rule: `^0.2.2-alpha.2`
   must admit the deployed `0.2.2-rc.3`, or the plugin is refused as incompatible
   and the daily page renders nothing but its vendored fallback. */
test('evaluates caret ranges, the form dsh-genui declares', () => {
  const genuiRange = '^0.2.0-rc.1 || ^0.2.1-rc.1 || ^0.2.2-alpha.2'
  assert.equal(satisfiesDshRange('0.2.2-rc.3', genuiRange), true)
  assert.equal(satisfiesDshRange('0.2.1-rc.5', genuiRange), true)
  assert.equal(satisfiesDshRange('0.2.2-alpha.1', genuiRange), true)
  /* The caret's upper bound for the 0.2 line is the 0.3.0 RELEASE: a prerelease
     of it (`0.3.0-rc.1`) sorts below `0.3.0` and therefore still satisfies
     `^0.2.x`, while `0.3.0` itself and anything past it do not. */
  assert.equal(satisfiesDshRange('0.3.0-rc.1', genuiRange), true)
  assert.equal(satisfiesDshRange('0.3.0', genuiRange), false)
  assert.equal(satisfiesDshRange('1.0.0', genuiRange), false)
  // Below every alternative's floor.
  assert.equal(satisfiesDshRange('0.1.9', genuiRange), false)
  // A caret still refuses nonsense rather than guessing.
  assert.throws(() => satisfiesDshRange('0.2.2-rc.3', '~0.2.2'), /Unsupported DSH version range/)
  assert.throws(() => satisfiesDshRange('0.2.2-rc.3', ''), /Unsupported DSH version range/)
})

test('accepts a compatible third-party package with only its declared JS entrypoints', (t) => {
  const root = pluginRoot(t, { outputs: ['lib/index.js', 'lib/diagnostics.js'] })
  const result = inspectThirdPartyPlugin(root, 'oil-ui', pins)
  assert.deepEqual(result.missing, [])
  assert.deepEqual(result.releases, [`engines.dsh ${oilUiRange}`])
})

test('rejects engine ranges that exclude the deployed DSH version', (t) => {
  const root = pluginRoot(t, { range: '>=0.2.1-rc.2 <0.2.2-0' })
  const result = inspectThirdPartyPlugin(root, 'oil-ui', pins)
  assert.ok(result.missing.some(item => item.includes('engines.dsh does not cover DSH 0.2.2-rc.3')))
})

test('preserves the dsh.compatibility.dshReleases declaration path', (t) => {
  const root = pluginRoot(t, {
    range: null,
    compatibility: { '0.2.2-rc.1+': 'compatible' },
    outputs: ['lib/index.js', 'lib/diagnostics.js'],
  })
  const result = inspectThirdPartyPlugin(root, 'oil-ui', pins)
  assert.deepEqual(result.missing, [])
  assert.deepEqual(result.releases, ['0.2.2-rc.1+'])
})

test('requires every declared JavaScript entrypoint', (t) => {
  const root = pluginRoot(t, { outputs: ['lib/index.js'] })
  const result = inspectThirdPartyPlugin(root, 'oil-ui', pins)
  assert.ok(result.missing.some(item => item === 'build: lib/diagnostics.js is missing (run the package build)'))
})

test('requires declared runtime dependencies to resolve from the plugin package', (t) => {
  const root = pluginRoot(t, { outputs: ['lib/index.js', 'lib/diagnostics.js'], dependencies: { yaml: '2.8.1' } })
  const missing = inspectThirdPartyPlugin(root, 'oil-ui', pins).missing
  assert.deepEqual(missing, ['dependency: yaml is not installed (run setup:third-party)'])

  const yamlDir = join(root, 'third-party', 'oil-ui', 'node_modules', 'yaml')
  mkdirSync(yamlDir, { recursive: true })
  writeFileSync(join(yamlDir, 'package.json'), JSON.stringify({ name: 'yaml', version: '2.8.1', main: './index.js' }))
  writeFileSync(join(yamlDir, 'index.js'), 'module.exports = {}\n')
  assert.deepEqual(inspectThirdPartyPlugin(root, 'oil-ui', pins).missing, [])
})
