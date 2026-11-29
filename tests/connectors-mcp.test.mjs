import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMcpHost } from '../plugins/dsh-connectors/mcp/host.js'
import { createMcpHandler, MCP_PREFIX } from '../plugins/dsh-connectors/mcp.js'

const homes = []

async function fixtureHome() {
  const home = await mkdtemp(join(tmpdir(), 'mcp-engine-'))
  homes.push(home)
  await mkdir(join(home, 'profiles', 'superagent-local'), { recursive: true })
  await writeFile(
    join(home, 'profiles', 'superagent-local', 'cordis.patch.yml'),
    '- id: webserver\n  config:\n    port: 3082\n',
    'utf8',
  )
  return home
}

/** 宿主 tools 服务的最小替身：与真宿主同形（`schemas()` 是 async）。 */
function fakeTools(names) {
  return { schemas: async () => names.map((name) => ({ name, description: name })) }
}

function fakeRequest(method, body) {
  const text = body === undefined ? '' : JSON.stringify(body)
  return {
    method,
    url: MCP_PREFIX,
    headers: { host: '127.0.0.1:3082' },
    async *[Symbol.asyncIterator]() {
      if (text !== '') yield Buffer.from(text, 'utf8')
    },
  }
}

function fakeResponse() {
  const res = { status: 0, body: '', headers: null }
  res.writeHead = (status, headers) => {
    res.status = status
    res.headers = headers
  }
  res.end = (chunk) => {
    res.body = chunk ?? ''
  }
  return res
}

test('the ported engine lists, adds, toggles and removes real patch entries', async () => {
  const home = await fixtureHome()
  const patchPath = join(home, 'profiles', 'superagent-local', 'cordis.patch.yml')
  const host = createMcpHost({
    dshHome: home,
    profileName: 'superagent-local',
    tools: fakeTools(['mcp__fixture__echo', 'mcp__fixture__list_things', 'read_file']),
  })

  const empty = await host.dispatch('mcpm-list', {})
  assert.equal(empty.ok, true)
  assert.deepEqual(empty.rows, [])
  assert.equal(empty.disabledState, 'ok')
  assert.equal(empty.paths.project, patchPath)

  const added = await host.dispatch('mcpm-add', {
    serverName: 'fixture',
    transport: 'stdio',
    command: 'node',
    args: 'server.js',
    env: 'TOKEN=abc',
  })
  assert.equal(added.ok, true)
  assert.equal(added.row.serverName, 'fixture')
  assert.equal(added.row.level, 'project')
  // 新增默认是停用态：先写进去、确认无误再打开。
  assert.equal(added.row.disabled, true)

  const patch = await readFile(patchPath, 'utf8')
  assert.match(patch, /# dsh-plugin-tool-management:server:mcp-fixture/)
  assert.match(patch, /- insert:/)
  assert.match(patch, /name: '@deepseek-ai\/dsh-mcp-client'/)
  assert.match(patch, /serverName: "fixture"/)
  assert.match(patch, /command: "node"/)
  assert.match(patch, /env:\n\s+"TOKEN": "abc"/)
  assert.match(patch, /# dsh-plugin-tool-management:disable:mcp-fixture/)
  assert.match(patch, /disabled: true/)

  // 写补丁前先备份：文件名必须让引擎的重启收尾认得（`cordis.patch.yml.profile-<name>.bak-<yyyymmdd-hhmmss…>`）。
  const backups = await readdir(join(home, 'connectors', 'mcp', 'backups'))
  assert.ok(
    backups.some((name) => /^cordis\.patch\.yml\.profile-superagent-local\.bak-\d{8}-\d{6}(\d{6})?$/.test(name)),
    `backups: ${backups.join(',')}`,
  )

  const listed = await host.dispatch('mcpm-list', {})
  assert.equal(listed.rows.length, 1)
  const row = listed.rows[0]
  assert.equal(row.id, 'mcp-fixture')
  assert.equal(row.transport, 'stdio')
  assert.deepEqual(row.args, ['server.js'])
  // 清单视图永远脱敏（参考实现同款字形：整串 •）；明文走独立的 mcpm-reveal op。
  assert.equal(row.env.TOKEN, '••••••')
  const revealed = await host.dispatch('mcpm-reveal', {})
  assert.equal(revealed.rows[0].env.TOKEN, 'abc')
  // 工具计数来自宿主工具注册表，按 mcp__<serverName>__ 前缀筛。
  assert.deepEqual(row.liveTools, ['echo', 'list_things'])
  assert.equal(row.liveToolCount, 2)
  assert.equal(row.knownToolCount, 2)
  assert.equal(row.disabled, true)

  const enabled = await host.dispatch('mcpm-set-enabled', { id: row.id, level: row.level, enabled: true })
  assert.equal(enabled.ok, true)
  const afterEnable = (await host.dispatch('mcpm-list', {})).rows[0]
  assert.equal(afterEnable.disabled, false)

  const toolOff = await host.dispatch('mcpm-tool-enabled', { serverName: 'fixture', tool: 'echo', enabled: false })
  assert.equal(toolOff.ok, true)
  assert.deepEqual(toolOff.disabled, ['echo'])
  assert.equal(host.manager.isToolDisabled('mcp__fixture__echo'), true)
  assert.equal(host.manager.isToolDisabled('mcp__fixture__list_things'), false)

  const tools = await host.dispatch('mcpm-tools', { serverName: 'fixture' })
  assert.equal(tools.ok, true)
  assert.deepEqual(tools.tools.map((tool) => `${tool.name}:${tool.enabled}`), ['echo:false', 'list_things:true'])

  const removed = await host.dispatch('mcpm-remove', { id: row.id, level: row.level })
  assert.equal(removed.ok, true)
  const cleaned = await readFile(patchPath, 'utf8')
  assert.doesNotMatch(cleaned, /dsh-plugin-tool-management:server:mcp-fixture/)
  assert.doesNotMatch(cleaned, /mcp-fixture/)
  assert.match(cleaned, /- id: webserver/)
  assert.deepEqual((await host.dispatch('mcpm-list', {})).rows, [])

  host.dispose()
})

test('the engine refuses unknown ops and bad arguments instead of guessing', async () => {
  const home = await fixtureHome()
  const host = createMcpHost({ dshHome: home, profileName: 'superagent-local', tools: fakeTools([]) })
  const unknown = await host.dispatch('mcpm-nope', {})
  assert.equal(unknown.ok, false)
  assert.match(unknown.error, /未知操作/)

  const badName = await host.dispatch('mcpm-add', { serverName: '有中文', transport: 'stdio', command: 'node' })
  assert.equal(badName.ok, false)
  assert.match(badName.error, /serverName/)

  const badUrl = await host.dispatch('mcpm-add', { serverName: 'remote', transport: 'streamable-http', url: 'ftp://x' })
  assert.equal(badUrl.ok, false)

  const missingId = await host.dispatch('mcpm-remove', {})
  assert.equal(missingId.ok, false)
  assert.match(missingId.error, /缺少 id/)
  host.dispose()
})

test('the HTTP route is a single POST {op, args} dispatcher with honest errors', async () => {
  const home = await fixtureHome()
  const host = createMcpHost({
    dshHome: home,
    profileName: 'superagent-local',
    tools: fakeTools(['mcp__fixture__echo']),
  })
  const handler = createMcpHandler(host)

  const discovery = fakeResponse()
  await handler(fakeRequest('GET'), discovery)
  assert.equal(discovery.status, 200)
  const ops = JSON.parse(discovery.body)
  assert.ok(ops.ops.includes('mcpm-list'))
  assert.ok(ops.ops.includes('mcpm-add'))
  assert.equal(ops.paths.profileName, 'superagent-local')

  const added = fakeResponse()
  await handler(fakeRequest('POST', {
    op: 'mcpm-add',
    args: { serverName: 'fixture', transport: 'stdio', command: 'node' },
  }), added)
  assert.equal(added.status, 200)
  assert.equal(JSON.parse(added.body).ok, true)

  const listed = fakeResponse()
  await handler(fakeRequest('POST', { op: 'mcpm-list', args: {} }), listed)
  assert.equal(listed.status, 200)
  const payload = JSON.parse(listed.body)
  assert.equal(payload.rows.length, 1)
  assert.equal(payload.rows[0].serverName, 'fixture')

  const unknown = fakeResponse()
  await handler(fakeRequest('POST', { op: 'mcpm-nope', args: {} }), unknown)
  assert.equal(unknown.status, 400)
  assert.match(JSON.parse(unknown.body).error, /未知操作/)

  const wrongMethod = fakeResponse()
  await handler(fakeRequest('PUT', {}), wrongMethod)
  assert.equal(wrongMethod.status, 405)

  host.dispose()
})

test('a fresh install is not treated as a corrupt disabled table', async () => {
  const home = await fixtureHome()
  const host = createMcpHost({ dshHome: home, profileName: 'superagent-local', tools: fakeTools(['mcp__fixture__echo']) })
  assert.equal(await host.warmUp(), 'no-marker')
  // 关键：全新安装（侧车文件还不存在）必须当「空表」，不能当「读不出来」——
  // 否则 isToolDisabled 会把所有 mcp__* 判成停用，接上 guard 就是全部工具被拒。
  assert.equal(host.manager.disabledToolsState(), 'ok')
  assert.equal(host.manager.isToolDisabled('mcp__fixture__echo'), false)
  host.dispose()
})

test('an interrupted restart is reconciled from the patch backup on the next boot', async () => {
  const home = await fixtureHome()
  const patchPath = join(home, 'profiles', 'superagent-local', 'cordis.patch.yml')
  const hubDir = join(home, 'connectors', 'mcp')
  const tools = fakeTools(['mcp__fixture__echo'])

  const first = createMcpHost({ dshHome: home, profileName: 'superagent-local', tools })
  await first.warmUp()
  await first.dispatch('mcpm-add', { serverName: 'fixture', transport: 'stdio', command: 'node' })
  await first.dispatch('mcpm-set-enabled', { id: 'mcp-fixture', level: 'project', enabled: true })
  const enabledPatch = await readFile(patchPath, 'utf8')
  assert.equal(await first.manager.isRowDisabledPublic('mcp-fixture', 'project'), false)

  // 模拟「重启停在阶段 1」：那一刻的补丁备份是启用态，当前补丁被强制停用，标记留在 hub 里。
  const backupStamp = '20260101-000000000000'
  await mkdir(join(hubDir, 'backups'), { recursive: true })
  await writeFile(join(hubDir, 'backups', `cordis.patch.yml.profile-superagent-local.bak-${backupStamp}`), enabledPatch, 'utf8')
  await first.dispatch('mcpm-set-enabled', { id: 'mcp-fixture', level: 'project', enabled: false })
  await writeFile(join(hubDir, 'mcp-restart-state.json'), JSON.stringify({
    v: 1, server: 'mcp-fixture', level: 'project', phase: 1, at: Date.now(), pid: 999999, bootId: 'dead',
  }), 'utf8')
  first.dispose()
  await writeFile(join(hubDir, 'mcp-restart-state.json'), JSON.stringify({
    v: 1, server: 'mcp-fixture', level: 'project', phase: 1, at: Date.now(), pid: 999999, bootId: 'dead',
  }), 'utf8')

  const second = createMcpHost({ dshHome: home, profileName: 'superagent-local', tools })
  assert.equal(await second.warmUp(), 'restored')
  const restored = (await second.dispatch('mcpm-list', {})).rows[0]
  assert.equal(restored.disabled, false, '服务器不能因为一次被打断的重启就永久停用')
  await assert.rejects(readFile(join(hubDir, 'mcp-restart-state.json'), 'utf8'))
  second.dispose()
})

test('cleanup temporary homes', async () => {
  while (homes.length > 0) {
    await rm(homes.pop(), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})
