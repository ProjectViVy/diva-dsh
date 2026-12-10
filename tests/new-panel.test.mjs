import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import test from 'node:test'
import { parseArgs, scaffold } from '../scripts/new-panel.mjs'

const tempDirs = []

function tempRoot(prefix = 'diva-panel-') {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

test.afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function filesIn(root, current = root) {
  return readdirSync(current, { withFileTypes: true }).flatMap(entry => {
    const full = join(current, entry.name)
    return entry.isDirectory()
      ? filesIn(root, full)
      : [relative(root, full).replaceAll('\\', '/')]
  })
}

const SIX_FILES = [
  'README.md',
  'cordis.patch.yml',
  'index.js',
  'package.json',
  'src/client.js',
  'tests/demo-panel-client.test.mjs',
]

test('scaffolds the six files with the panel skeleton and both registrations', () => {
  const dir = tempRoot()
  const result = scaffold({ name: 'demo-panel', title: '示例面板', dir })

  assert.equal(result.dir, resolve(dir))
  assert.equal(result.id, 'demo-panel')
  assert.equal(result.order, 16)
  assert.equal(result.group, 'core')
  assert.equal(result.prefix, 'dp')
  assert.deepEqual(filesIn(dir).sort(), [...SIX_FILES].sort())

  const client = readFileSync(join(dir, 'src/client.js'), 'utf8')
  assert.match(client, /window\.__ModuleLoader__\.load\(/)
  assert.match(client, /name: 'main', key: 'demo-panel'/)
  assert.match(client, /name: 'sidebar\.panellist', id: 'demo-panel', order: 16, label: \(\) => '示例面板'/)
  for (const marker of [
    "role: 'tablist'",
    'dp-head',
    'dp-kicker',
    'dp-sub',
    'dp-tabs',
    'dp-card',
    'dp-empty',
    'dp-alert',
    'aria-busy',
    'max-width:1060px',
    'height:31px',
    'max-width:760px',
  ]) {
    assert.ok(client.includes(marker), `client is missing the skeleton marker ${marker}`)
  }
  for (const size of ['19px', '14px', '13.5px', '12.5px', '12px', '11.5px', '11px', '10.5px']) {
    assert.ok(client.includes(size), `client is missing the type size ${size}`)
  }
  for (const token of ['line', 'line-strong', 'brand', 'ok', 'warn', 'bad', 'fg', 'fg2', 'fg3', 'bg', 'bg1', 'bg2']) {
    assert.ok(client.includes(`--dp-${token}:`), `client is missing the token --dp-${token}`)
  }
})

test('package.json parses and carries the dsh bundle and client entries', () => {
  const dir = tempRoot()
  scaffold({ name: 'demo-panel', title: '示例面板', dir })
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  assert.equal(manifest.name, 'demo-panel')
  assert.equal(manifest.main, './index.js')
  assert.equal(manifest.exports['./client'], './src/client.js')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.ok(Array.isArray(manifest.dsh.client.inject))
  assert.ok(manifest.files.includes('src/client.js'))
})

test('uses the deliberate order defaults and enforces each group range', () => {
  const core = scaffold({ name: 'core-panel', title: '心核面板', dir: tempRoot() })
  assert.equal(core.group, 'core')
  assert.equal(core.order, 16)

  const tools = scaffold({ name: 'tools-panel', title: '工具面板', group: 'tools', dir: tempRoot() })
  assert.equal(tools.group, 'tools')
  assert.equal(tools.order, 21)

  for (const [group, order] of [['core', 10], ['core', 16], ['tools', 17], ['tools', 29]]) {
    const allowed = scaffold({ name: `ok-${group}-${order}`, title: '允许', group, order, dir: tempRoot() })
    assert.equal(allowed.order, order)
  }

  assert.throws(
    () => scaffold({ name: 'bad-core', title: '越界', group: 'core', order: 17, dir: tempRoot() }),
    /order 17 不在 core 的 10–16 区间内/,
  )
  assert.throws(
    () => scaffold({ name: 'bad-tools', title: '越界', group: 'tools', order: 16, dir: tempRoot() }),
    /order 16 不在 tools 的 17–29 区间内/,
  )
  assert.throws(
    () => scaffold({ name: 'too-high', title: '越界', group: 'tools', order: 30, dir: tempRoot() }),
    /sidebar-core\.js 的 TOOL/,
  )
})

test('rejects names outside the kebab-case pattern', () => {
  for (const name of ['Demo', 'demo_panel', '-demo', 'demo-', 'demo--panel', 'demo panel', '']) {
    assert.throws(
      () => scaffold({ name, title: '非法', dir: tempRoot() }),
      /kebab-name/,
      `expected ${JSON.stringify(name)} to be rejected`,
    )
  }
})

test('requires a non-empty --title', () => {
  assert.throws(() => scaffold({ name: 'no-title', dir: tempRoot() }), /--title/)
  assert.throws(() => scaffold({ name: 'blank-title', title: '   ', dir: tempRoot() }), /--title/)
})

test('refuses an existing non-empty target directory and keeps its files', () => {
  const dir = tempRoot()
  writeFileSync(join(dir, 'keep.txt'), 'keep\n')
  assert.throws(
    () => scaffold({ name: 'taken-panel', title: '占用', dir }),
    /非空|已存在/,
  )
  assert.equal(readFileSync(join(dir, 'keep.txt'), 'utf8'), 'keep\n')
  assert.deepEqual(filesIn(dir), ['keep.txt'])
})

test('honours the --id override in the generated registrations', () => {
  const dir = tempRoot()
  const result = scaffold({ name: 'custom-panel', title: '自定义', id: 'custom-slot', dir })
  assert.equal(result.id, 'custom-slot')
  const client = readFileSync(join(dir, 'src/client.js'), 'utf8')
  assert.match(client, /name: 'main', key: 'custom-slot'/)
  assert.match(client, /name: 'sidebar\.panellist', id: 'custom-slot', order: 16/)
})

test('declares the sidebar group on the generated icon', () => {
  const core = tempRoot()
  const coreResult = scaffold({ name: 'core-panel', title: '心核面板', group: 'core', dir: core })
  const coreClient = readFileSync(join(core, 'src/client.js'), 'utf8')
  assert.match(coreClient, /'data-vivy-group': 'core'/, 'a core panel must declare its group on the icon')

  const tools = tempRoot()
  scaffold({ name: 'tools-panel', title: '工具面板', group: 'tools', dir: tools })
  const toolsClient = readFileSync(join(tools, 'src/client.js'), 'utf8')
  assert.match(toolsClient, /'data-vivy-group': 'tools'/, 'a tools panel must declare its group on the icon')
  assert.equal(coreResult.group, 'core')
})

test('parses flag values that contain an equals sign', () => {
  const options = parseArgs(['demo-panel', '--title=示例=面板', '--group=tools', '--order=21'])
  assert.equal(options.name, 'demo-panel')
  assert.equal(options.title, '示例=面板')
  assert.equal(options.group, 'tools')
  assert.equal(options.order, 21)
})

test('writes LF only, UTF-8 content and exactly one trailing newline', () => {
  const dir = tempRoot()
  const result = scaffold({ name: 'demo-panel', title: '示例面板', dir })
  for (const file of result.files) {
    const text = readFileSync(join(dir, file), 'utf8')
    assert.ok(!text.includes('\r'), `${file} must use LF line endings`)
    assert.ok(text.endsWith('\n'), `${file} must end with a newline`)
    assert.ok(!text.endsWith('\n\n'), `${file} must end with exactly one newline`)
  }
  const client = readFileSync(join(dir, 'src/client.js'), 'utf8')
  assert.ok(client.includes('示例面板'), 'the Chinese title must survive as UTF-8')
})
