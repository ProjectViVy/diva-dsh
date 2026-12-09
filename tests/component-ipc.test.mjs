import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { archiveDigest } from '../plugins/_shared/archive-contract.mjs'
import { MempalaceService } from '../plugins/dsh-mempalace/src/service.mjs'
import { resolveConfig } from '../plugins/dsh-mempalace/src/config.mjs'
import { registerMempalaceInternal } from '../plugins/dsh-mempalace/src/internal.mjs'
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { callComponent, callComponentRaw, rawResponse, registerComponentInternal } from '../plugins/_shared/ipc.mjs'
import { registerMemoryInternal } from '../plugins/memory/src/internal.mjs'
import { registerVoiceInternal } from '../plugins/voice/src/internal.mjs'
import { createVoiceService } from '../plugins/voice/src/service.mjs'
import { createSessionMemoryStore } from '../plugins/memory/src/session-memory.mjs'
import { createBridgeHooks } from '../scripts/lib/surfcore-bridge-hooks.mjs'
import { createMemoryService } from '../plugins/memory/src/service.mjs'
import { createBiliMemory } from '../plugins/memory/src/bili-memory.mjs'
import { createSurfcoreComponentClient, collectSplitComponentDiagnostics } from '../scripts/lib/surfcore-component-client.mjs'

process.env.DSH_SUBJECT_ID ??= 'subject_00000000-0000-4000-8000-000000000001'

test('SurfCore diagnostics reads both component services through authenticated IPC', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'diagnostics-ipc-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const routes = []
  const ctx = { webServer: { port: 3082, register: route => { routes.push(route); return () => {} } } }
  const stopMemory = registerMemoryInternal(ctx, home, { qqSyncStatus: async () => ({ ok: true, config: { enabled: false } }), biliBriefPreview: async () => ({ ok: true, enabled: false }) })
  const stopVoice = registerVoiceInternal(ctx, home, { launchStatus: async () => ({ ok: true, packs: [{ id: 'voice-local', installed: true, running: false }] }) })
  t.after(() => { stopMemory(); stopVoice() })
  const client = createSurfcoreComponentClient({ home, fetchImpl: async (url, options) => {
    const pathname = new URL(url).pathname
    const handler = routes.find(route => pathname.startsWith(route.path)).handler
    const req = Readable.from([]); Object.assign(req, { url: pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, body; await handler(req, { writeHead: code => { status = code }, end: value => { body = value } }); return new Response(body, { status })
  } })
  const checks = await collectSplitComponentDiagnostics(client)
  assert.deepEqual(checks.map(check => check.ok), [true, true, true])
  assert.match(checks[0].detail, /未开启/)
  assert.match(checks[2].detail, /已安装 1/)
})

test('SurfCore delegates voice pack status, activation and owned shutdown to the voice plugin', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'voice-launch-ipc-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const calls = []; let handler
  const service = { launchStatus: async () => ({ ok: true, packs: [{ id: 'voice-local', installed: true, running: false }] }),
    activate: async id => { calls.push(['activate', id]); return { ok: true } },
    stopOwned: async () => { calls.push(['stopOwned']); return { ok: true, stopped: ['voice-local'] } } }
  const dispose = registerVoiceInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, home, service); t.after(dispose)
  const client = createSurfcoreComponentClient({ home, fetchImpl: async (url, options) => {
    const req = Readable.from(options.body ? [options.body] : []); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, body; await handler(req, { writeHead: code => { status = code }, end: value => { body = value } }); return new Response(body, { status })
  } })
  assert.equal((await client.voicePacks()).packs[0].id, 'voice-local')
  await client.activateVoicePack('voice-local'); await client.stopOwnedVoicePacks()
  assert.deepEqual(calls, [['activate', 'voice-local'], ['stopOwned']])
})

test('voice availability checks the authenticated live endpoint instead of a stale discovery file', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'voice-live-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  let handler, active = true
  const dispose = registerVoiceInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => { active = false } } } }, home, {})
  const discovery = readFileSync(join(home, 'voice/runtime.json'), 'utf8')
  const hooks = createBridgeHooks({ home, log() {}, fetchImpl: async (url, options) => {
    if (!active) throw new Error('offline')
    const req = Readable.from([]); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, body; await handler(req, { writeHead: code => { status = code }, end: value => { body = value } })
    return new Response(body, { status })
  } })
  await hooks.assertIndependentVoiceAvailable()
  dispose()
  writeFileSync(join(home, 'voice/runtime.json'), discovery)
  await assert.rejects(hooks.assertIndependentVoiceAvailable(), /voice|语音|unavailable/i)
})

test('voice availability rejects an endpoint replaced during the health check', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'voice-health-replaced-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const dir = join(home, 'voice'); mkdirSync(dir, { recursive: true })
  const file = join(dir, 'runtime.json')
  writeFileSync(file, JSON.stringify({ baseUrl: 'http://127.0.0.1:3082', token: 'a'.repeat(64) }))
  const hooks = createBridgeHooks({ home, fetchImpl: async () => {
    writeFileSync(file, JSON.stringify({ baseUrl: 'http://127.0.0.1:3082', token: 'b'.repeat(64) }))
    return new Response('{"ok":true}', { status: 200 })
  } })
  await assert.rejects(hooks.assertIndependentVoiceAvailable(), /状态已变化/)
})

test('voice IPC can request the fallback engine default without changing saved voice settings', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'voice-fallback-ipc-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const dir = join(home, 'voice'); mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ voice: { tts: { route: 'cloud', character: '主路音色', routeVoiceSelections: { local: { character: '备用音色' } } } } }))
  let sent, handler
  const service = createVoiceService({ stateDir: dir, fetchImpl: async (_url, options) => { sent = JSON.parse(options.body); return new Response(Buffer.alloc(100, 1)) } })
  const stop = registerVoiceInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, home, service)
  t.after(async () => { stop(); await service.dispose() })
  const hooks = createBridgeHooks({ home, fetchImpl: async (url, options) => {
    const req = Readable.from([options.body]); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, body; await handler(req, { writeHead: code => { status = code }, end: value => { body = value } })
    return new Response(body, { status })
  } }); t.after(() => hooks.stopMemoryOutbox())
  await hooks.synthesizeToFile({ text: '备用线路测试', baseUrl: 'http://127.0.0.1:8765', character: '主路音色', useDefaultVoice: true })
  assert.equal(sent.character, undefined)
  assert.equal(sent.voice, undefined)
  assert.equal((await service.rules()).ttsCharacter, '主路音色')
  await hooks.synthesizeToFile({ text: '保存音色测试', baseUrl: 'http://127.0.0.1:8765', character: '主路音色', useRouteVoice: 'local' })
  assert.equal(sent.character, '备用音色')
  assert.equal((await service.rules()).ttsCharacter, '主路音色')
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ voice: { tts: { route: 'cloud', character: '主路音色' } } }))
  await hooks.synthesizeToFile({ text: '未保存备用音色', baseUrl: 'http://127.0.0.1:8765', character: '主路音色', useRouteVoice: 'local' })
  assert.equal(sent.character, undefined)
  assert.equal(sent.voice, undefined)
  await assert.rejects(hooks.synthesizeToFile({ text: '无效线路', useRouteVoice: 'invalid' }), /无效的语音线路/)
})

test('memory sharing availability rejects stale discovery after the component stops', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'memory-live-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  let handler, active = true
  const dispose = registerMemoryInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => { active = false } } } }, home, {})
  const discovery = readFileSync(join(home, 'memory/runtime.json'), 'utf8')
  const hooks = createBridgeHooks({ home, log() {}, fetchImpl: async (url, options) => {
    if (!active) throw new Error('offline')
    const req = Readable.from([]); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, body; await handler(req, { writeHead: code => { status = code }, end: value => { body = value } })
    return new Response(body, { status })
  } })
  const memory = hooks.createRemoteBiliMemory()
  await memory.assertAvailable()
  assert.equal(await hooks.isIndependentMemoryAvailable(), true)
  dispose(); writeFileSync(join(home, 'memory/runtime.json'), discovery)
  await assert.rejects(memory.assertAvailable(), /memory|记忆|unavailable/i)
  assert.equal(await hooks.isIndependentMemoryAvailable(), false)
})

test('SurfCore extensions use independent memory status, previews and QQ sync through authenticated IPC', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'extension-memory-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const feed = join(home, 'qq-feed.jsonl')
  writeFileSync(feed, [
    { at: new Date().toISOString(), groupId: '12345', senderId: '11111', text: '群友讨论天上的星星' },
    { at: new Date().toISOString(), groupId: '99999', senderId: '22222', text: '不允许的群消息' },
  ].map(JSON.stringify).join('\n') + '\n')
  const service = createMemoryService({ stateDir: join(home, 'memory'), qqFeedFile: feed })
  await service.updateQqSync({ enabled: true, includeGroups: ['12345'] })
  let handler
  const { createServer } = await import('node:http')
  const server = createServer((req, res) => handler(req, res))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const dispose = registerMemoryInternal({ webServer: { port: server.address().port, register: route => { handler = route.handler; return () => {} } } }, home, service)
  t.after(async () => { dispose(); await new Promise(resolve => server.close(resolve)); await service.dispose() })
  const { execFile } = await import('node:child_process'), { promisify } = await import('node:util'), { pathToFileURL } = await import('node:url')
  const hostUrl = pathToFileURL(resolve('plugins/surfcore/plugins/surfcore/lib/extensions.js')).href
  const apiUrl = pathToFileURL(resolve('scripts/lib/surfcore-component-client.mjs')).href
  const script = `import { ExtensionHost } from ${JSON.stringify(hostUrl)}; import { createExtensionMemoryApi } from ${JSON.stringify(apiUrl)};
    const host = new ExtensionHost({ memory: createExtensionMemoryApi({ home: process.env.DSH_HOME }) });
    const api = host.createApi({ id: 'fixture' }, [], []);
    const sync = await api.memory.syncQqToBili(); const preview = await api.memory.previewQqForBili();
    const status = await api.memory.memoryStatus(); const audit = await api.memory.auditTail();
    process.stdout.write(JSON.stringify({ sync, preview, status, audit }));`
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, DSH_HOME: home, NODE_OPTIONS: '' } })
  const result = JSON.parse(stdout)
  assert.equal(result.sync.ok, true)
  assert.match(result.preview.text, /群友讨论天上的星星/)
  assert.doesNotMatch(result.preview.text, /不允许的群消息/)
  assert.equal(result.status.qqToBili.config.enabled, true)
  assert.equal(result.audit.length, 1)
  const { createExtensionMemoryApi } = await import('../scripts/lib/surfcore-component-client.mjs')
  const memory = createExtensionMemoryApi({ home })
  assert.equal((await memory.previewQqForBili({ maxChars: 5 })).text.length, 5)
  await service.updateQqSync({ enabled: false })
  assert.equal((await memory.previewQqForBili()).text, '')
  await assert.rejects(memory.syncQqToBili(), /未启用/)
  dispose()
  await assert.rejects(memory.memoryStatus(), /unavailable/i)
})

test('extension memory reports a blocked QQ summary and unreadable audit', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'extension-privacy-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  let handler
  const dispose = registerMemoryInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, home, {
    qqSyncStatus: async () => ({ ok: true, config: { enabled: true }, text: '', summaryBlocked: true, summaryLabels: ['密码'], audit: [], auditError: '同步审计无法读取' }),
  }); t.after(dispose)
  const { createExtensionMemoryApi } = await import('../scripts/lib/surfcore-component-client.mjs')
  const api = createExtensionMemoryApi({ home, fetchImpl: async (url, options) => {
    const req = Readable.from([]); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, body; await handler(req, { writeHead: code => { status = code }, end: value => { body = value } })
    return new Response(body, { status })
  } })
  const preview = await api.previewQqForBili()
  assert.equal(preview.blocked, true); assert.deepEqual(preview.labels, ['密码']); assert.equal(preview.text, '')
  await assert.rejects(api.auditTail(), /审计无法读取/)
})

test('extension Bilibili refresh and brief call the independent memory service', async t => {
  const { createExtensionMemoryApi } = await import('../scripts/lib/surfcore-component-client.mjs')
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'extension-bili-memory-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  let handler, refreshed = 0
  const dispose = registerMemoryInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, home, {
    refreshBili: async () => ({ ok: true, refreshed: ++refreshed }),
    biliBriefPreview: async () => ({ ok: true, enabled: true, text: '公开见闻' }),
  }); t.after(dispose)
  const api = createExtensionMemoryApi({ home, fetchImpl: async (url, options) => {
    const req = Readable.from(options.body ? [options.body] : [])
    Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, body; await handler(req, { writeHead: code => { status = code }, end: value => { body = value } })
    return new Response(body, { status })
  } })
  assert.equal((await api.refreshBiliToQq()).refreshed, 1)
  assert.equal((await api.biliToQqStatus()).text, '公开见闻')
})

test('extension memory status preserves the healthy direction when the other fails', async t => {
  const { createExtensionMemoryApi } = await import('../scripts/lib/surfcore-component-client.mjs')
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'extension-memory-partial-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  let handler, qqBroken = false, biliBroken = true
  const dispose = registerMemoryInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, home, {
    qqSyncStatus: async () => { if (qqBroken) throw new Error('QQ 状态损坏'); return { ok: true, config: { enabled: true }, text: '公开群摘要' } },
    biliBriefPreview: async () => { if (biliBroken) throw new Error('B站摘要损坏'); return { ok: true, enabled: true, text: '公开动态' } },
  }); t.after(dispose)
  const api = createExtensionMemoryApi({ home, fetchImpl: async (url, options) => {
    const req = Readable.from([]); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, body; await handler(req, { writeHead: code => { status = code }, end: value => { body = value } })
    return new Response(body, { status })
  } })
  const qqOnly = await api.memoryStatus()
  assert.equal(qqOnly.qqToBili.text, '公开群摘要')
  assert.equal(qqOnly.biliToQq.ok, false); assert.match(qqOnly.biliToQq.error, /B站摘要损坏/)
  qqBroken = true; biliBroken = false
  const biliOnly = await api.memoryStatus()
  assert.equal(biliOnly.biliToQq.text, '公开动态')
  assert.equal(biliOnly.qqToBili.ok, false); assert.match(biliOnly.qqToBili.error, /QQ 状态损坏/)
  biliBroken = true
  await assert.rejects(api.memoryStatus(), /QQ 状态损坏|B站摘要损坏/)
})

test('memory availability rejects a discovery record replaced during its health check', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'memory-health-race-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const dir = join(home, 'memory'); mkdirSync(dir, { recursive: true })
  const file = join(dir, 'runtime.json')
  writeFileSync(file, JSON.stringify({ baseUrl: 'http://127.0.0.1:3082', token: 'a'.repeat(64) }))
  let release, entered
  const waiting = new Promise(resolve => { release = resolve }), started = new Promise(resolve => { entered = resolve })
  const hooks = createBridgeHooks({ home, log() {}, fetchImpl: async () => { entered(); await waiting; return new Response('{"ok":true}') } })
  const pending = hooks.isIndependentMemoryAvailable()
  await started
  writeFileSync(file, JSON.stringify({ baseUrl: 'http://127.0.0.1:3082', token: 'b'.repeat(64) }))
  release()
  assert.equal(await pending, false)
})

test('internal component endpoints require their private token and remove discovery on disposal', async (t) => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-ipc-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  let handler
  const ctx = { webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }
  const dispose = registerComponentInternal(ctx, { home, name: 'memory', handle: async ({ body }) => ({ ok: true, echo: body.value }) })
  const discovery = JSON.parse(readFileSync(join(home, 'memory/runtime.json')))
  async function request(token) {
    const req = Readable.from(['{"value":7}'])
    Object.assign(req, { url: '/dsh-memory/internal/events', method: 'POST', headers: { host: '127.0.0.1:3082', 'content-type': 'application/json', 'x-component-token': token } })
    let status, data
    await handler(req, { writeHead: code => { status = code }, end: value => { data = JSON.parse(value) } })
    return { status, data }
  }
  assert.equal((await request('')).status, 401)
  assert.equal((await request('incorrect')).status, 401)
  assert.equal((await request(discovery.token)).data.echo, 7)
  let called
  const result = await callComponent({ home, name: 'memory', path: '/events', body: { value: 7 }, fetchImpl: async (url, options) => {
    called = { url, token: options.headers['x-component-token'] }
    return new Response('{"ok":true}', { status: 200 })
  } })
  assert.equal(result.ok, true)
  assert.equal(called.url, 'http://127.0.0.1:3082/dsh-memory/internal/events')
  assert.equal(called.token, discovery.token)
  writeFileSync(join(home, 'memory/runtime.json'), JSON.stringify({ token: discovery.token, baseUrl: 'http://example.com' }))
  await assert.rejects(callComponent({ home, name: 'memory', path: '/events' }), /loopback/i)
  dispose()
  await assert.rejects(callComponent({ home, name: 'memory', path: '/events' }), /unavailable/i)
})

test('voice and memory internal endpoints dispatch to their own service instances', async (t) => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-routing-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const handlers = new Map()
  const ctx = { webServer: { port: 3082, register: route => { handlers.set(route.path, route.handler); return () => {} } } }
  const seen = [], contextKeys = []
  const memoryStop = registerMemoryInternal(ctx, home, { record: async value => { seen.push(value); return { ok: true } }, context: async (platform, key) => { contextKeys.push([platform, key]); return `context ${platform}` }, snapshot: async () => ({ ok: true, records: [] }) })
  const voiceStop = registerVoiceInternal(ctx, home, { synthesize: async value => ({ path: `/audio/${value.text}` }), rules: async () => ({ ok: true, route: 'local' }) })
  async function invoke(name, path, body) {
    const discovery = JSON.parse(readFileSync(join(home, name, 'runtime.json')))
    const req = Readable.from(body ? [JSON.stringify(body)] : [])
    Object.assign(req, { url: `/dsh-${name}/internal${path}`, method: body ? 'POST' : 'GET', headers: { host: '127.0.0.1:3082', 'x-component-token': discovery.token } })
    let data
    await handlers.get(`/dsh-${name}/internal`)(req, { writeHead() {}, end: value => { data = JSON.parse(value) } })
    return data
  }
  assert.equal((await invoke('memory', '/events', { id: 'a' })).ok, true)
  assert.equal(seen[0].id, 'a')
  assert.equal((await invoke('memory', '/context/qq', { conversationKey: 'group:1' })).text, 'context qq')
  assert.deepEqual(contextKeys, [['qq', 'group:1']])
  assert.equal((await invoke('voice', '/synthesize', { text: 'hello' })).path, '/audio/hello')
  memoryStop(); voiceStop()
})

test('QQ topic mention IPC updates current memory after a concurrent edit', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-topic-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const sessions = createSessionMemoryStore({ stateDir: join(home, 'memory') })
  const initial = await sessions.write('group:1', { activeTopics: [{ text: '话题', lastMentionAt: 10 }], pendingThoughts: [], memberImpressions: {} }, 0)
  let handler, release
  const gate = new Promise(resolve => { release = resolve })
  const stop = registerMemoryInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, home, { sessions }); t.after(stop)
  const hooks = createBridgeHooks({ home, fetchImpl: async (url, options) => {
    await gate
    const req = Readable.from([options.body]); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, data; await handler(req, { writeHead: code => { status = code }, end: value => { data = value } })
    return new Response(data, { status })
  } })
  const touching = hooks.touchSessionTopics('group:1', ['话题'], 30)
  await sessions.write('group:1', { ...initial.value, pendingThoughts: [{ text: '并发编辑' }] }, initial.revision)
  release(); await touching
  const result = await sessions.read('group:1')
  assert.equal(result.value.activeTopics[0].lastMentionAt, 30)
  assert.equal(result.value.pendingThoughts[0].text, '并发编辑')
})

test('bridge waits for a topic update queued during an ongoing memory delivery', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-topic-inflight-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  mkdirSync(join(home, 'memory'), { recursive: true })
  writeFileSync(join(home, 'memory/runtime.json'), JSON.stringify({ baseUrl: 'http://127.0.0.1:3082', token: 'a'.repeat(64) }))
  let release, entered
  const gate = new Promise(resolve => { release = resolve }), started = new Promise(resolve => { entered = resolve })
  const delivered = []
  const hooks = createBridgeHooks({ home, log() {}, fetchImpl: async url => {
    const path = new URL(url).pathname
    if (path.endsWith('/events')) { entered(); await gate }
    delivered.push(path)
    return new Response('{"ok":true}')
  } }); t.after(() => hooks.stopMemoryOutbox())
  hooks.appendMemoryInboxEvent(null, { text: '测试消息', kind: 'group' })
  const first = hooks.drainMemoryOutbox()
  await started
  const touching = hooks.touchSessionTopics('group:1', ['话题'], 30)
  release()
  await Promise.all([first, touching])
  assert.deepEqual(delivered, ['/dsh-memory/internal/events', '/dsh-memory/internal/session/touch-topics'])
  assert.deepEqual(readdirSync(join(home, 'surfcore/memory-outbox')).filter(name => name.endsWith('.json')), [])
})

test('memory prompt cache refreshes immediately when the Bilibili identity configuration changes', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-bili-config-cache-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  mkdirSync(join(home, 'memory'), { recursive: true }); mkdirSync(join(home, 'surfcore'), { recursive: true })
  writeFileSync(join(home, 'memory/runtime.json'), JSON.stringify({ baseUrl: 'http://127.0.0.1:3082', token: 'a'.repeat(64) }))
  const config = join(home, 'surfcore/bili.config.json'); writeFileSync(config, JSON.stringify({ owner: { name: '旧昵称' } }))
  let calls = 0
  const hooks = createBridgeHooks({ home, log() {}, fetchImpl: async url => url.endsWith('/health') ? new Response('{"ok":true}') : new Response(JSON.stringify({ ok: true, text: `context-${++calls}` })) }); t.after(() => hooks.stopMemoryOutbox())
  assert.equal(await hooks.awaitMemoryContext('qq', 'group:12345'), 'context-1')
  writeFileSync(config, JSON.stringify({ owner: { name: '新的管理员昵称' } }))
  assert.equal(await hooks.awaitMemoryContext('qq', 'group:12345'), 'context-2')
})

test('QQ topic mentions survive an offline memory plugin and bridge restart', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-topic-retry-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const sessions = createSessionMemoryStore({ stateDir: join(home, 'memory') })
  const initial = await sessions.write('group:1', { activeTopics: [{ text: '话题', lastMentionAt: 10 }], pendingThoughts: [], memberImpressions: {} }, 0)
  const first = createBridgeHooks({ home, fetchImpl: async () => { throw new Error('offline') }, log() {} })
  await first.touchSessionTopics('group:1', ['话题'], 30)
  first.stopMemoryOutbox()
  const queue = join(home, 'surfcore/memory-outbox'), item = readdirSync(queue).find(name => name.endsWith('.json'))
  assert.ok(item)
  assert.doesNotMatch(readFileSync(join(queue, item), 'utf8'), /话题/)
  await sessions.write('group:1', { ...initial.value, pendingThoughts: [{ text: '离线期间编辑' }] }, initial.revision)
  let handler
  const stop = registerMemoryInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, home, { sessions }); t.after(stop)
  const second = createBridgeHooks({ home, log() {}, fetchImpl: async (url, options) => {
    const req = Readable.from([options.body]); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, body; await handler(req, { writeHead: code => { status = code }, end: value => { body = value } })
    return new Response(body, { status })
  } }); t.after(() => second.stopMemoryOutbox())
  await second.drainMemoryOutbox()
  const result = await sessions.read('group:1')
  assert.equal(result.value.activeTopics[0].lastMentionAt, 30)
  assert.equal(result.value.pendingThoughts[0].text, '离线期间编辑')
})

test('Bilibili share history errors reach the QQ bridge across authenticated IPC', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-share-history-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const data = join(home, 'memory/data'); mkdirSync(data, { recursive: true })
  const file = join(data, 'bili-share-history.json'); writeFileSync(file, '{损坏')
  const biliMemory = createBiliMemory({ stateDir: data, dshHome: home })
  const service = createMemoryService({ stateDir: join(home, 'memory'), biliMemory })
  let handler
  const stop = registerMemoryInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, home, service); t.after(stop)
  const hooks = createBridgeHooks({ home, fetchImpl: async (url, options) => {
    const req = Readable.from([options.body]); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, body; await handler(req, { writeHead: code => { status = code }, end: value => { body = value } })
    return new Response(body, { status })
  } })
  await assert.rejects(hooks.createRemoteBiliMemory().recordShare('item', 'slot'), /分享历史.*损坏/)
  assert.equal(readFileSync(file, 'utf8'), '{损坏')
})

test('authenticated voice IPC enforces the configured synthesis text limit', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-voice-limit-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  let handler, calls = 0
  const service = createVoiceService({ stateDir: join(home, 'voice'), fetchImpl: async () => { calls++; return new Response(Buffer.alloc(100, 1), { status: 200 }) } })
  await service.saveRules({ ttsMaxChars: 3 })
  const stop = registerVoiceInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, home, service)
  t.after(stop)
  const token = JSON.parse(readFileSync(join(home, 'voice/runtime.json'), 'utf8')).token
  async function send(text) {
    const req = Readable.from([JSON.stringify({ text })]); Object.assign(req, { url: '/dsh-voice/internal/synthesize', method: 'POST', headers: { host: '127.0.0.1:3082', 'x-component-token': token } })
    let status, body; await handler(req, { writeHead: code => { status = code }, end: text => { body = JSON.parse(text) } }); return { status, body }
  }
  assert.equal((await send('四个字符')).status, 400)
  assert.equal(calls, 0)
  assert.equal((await send('三个字')).status, 200)
  assert.equal(calls, 1)
})

test('QQ voice IPC forwards an explicit character without adding the migrated default voice', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-voice-character-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const dir = join(home, 'voice'); mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ voice: { tts: { voice: '旧音色', character: '默认角色' } } }))
  let handler, synthesis
  const service = createVoiceService({ stateDir: dir, fetchImpl: async (_url, options) => { synthesis = JSON.parse(options.body); return new Response(Buffer.alloc(100, 1), { status: 200 }) } })
  const stop = registerVoiceInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, home, service); t.after(stop)
  const hooks = createBridgeHooks({ home, fetchImpl: async (url, options) => {
    const req = Readable.from([options.body]); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, data; await handler(req, { writeHead: code => { status = code }, end: value => { data = value } })
    return new Response(data, { status })
  } })
  await hooks.synthesizeToFile({ text: '桥接测试', character: '指定角色' })
  assert.equal(synthesis.character, '指定角色')
  assert.equal(synthesis.voice, undefined)
})

test('the archive transport accepts the MemPalace component and keeps its domain error codes', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-archive-ipc-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  let handler
  const dispose = registerComponentInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, {
    home, name: 'mempalace', handle: async ({ path }) => {
      if (path === '/archive') throw Object.assign(new Error('归档内容与此前的 archive_id 不一致'), { code: 'MEMPALACE_ARCHIVE_DIGEST_CONFLICT', hint: '该记录的 revision 已变化，请用新 archive_id 重新投递' })
      if (path === '/foreign-code') throw Object.assign(new Error('越界错误码'), { code: 'ACTMEM_SUBJECT_MISMATCH' })
      return { ok: true, path }
    },
  })
  t.after(dispose)
  const call = (path, body) => callComponent({ home, name: 'mempalace', path, body, fetchImpl: async (url, options) => {
    const req = Readable.from(options.body ? [options.body] : []); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, data; await handler(req, { writeHead: code => { status = code }, end: value => { data = value } })
    return new Response(data, { status })
  } })
  assert.equal((await call('/archive/status', { archive_ids: [] })).path, '/archive/status')
  await assert.rejects(call('/archive', { items: [] }), error => error.code === 'MEMPALACE_ARCHIVE_DIGEST_CONFLICT'
    && /revision/.test(String(error.hint)))
  await assert.rejects(call('/foreign-code', {}), error => error.code === 'COMPONENT_REQUEST_FAILED')
})

test('each component keeps only its own error-code prefixes', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-code-prefixes-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const calls = {}
  for (const name of ['memory', 'voice']) {
    let handler
    const dispose = registerComponentInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, {
      home, name, handle: async () => {
        if (handler === undefined) throw new Error('unreachable')
        throw Object.assign(new Error('领域错误'), { code: name === 'memory' ? 'ACTMEM_REVISION_CONFLICT' : 'MEMORY_OPERATION_FAILED', hint: '组件专属提示' })
      },
    })
    t.after(dispose)
    calls[name] = handler
  }
  const invoke = (name, handler) => callComponent({ home, name, path: '/x', body: {}, fetchImpl: async (url, options) => {
    const req = Readable.from([options.body]); Object.assign(req, { url: new URL(url).pathname, method: options.method, headers: { ...options.headers, host: '127.0.0.1:3082' } })
    let status, data; await handler(req, { writeHead: code => { status = code }, end: value => { data = value } })
    return new Response(data, { status })
  } })
  await assert.rejects(invoke('memory', calls.memory), error => error.code === 'ACTMEM_REVISION_CONFLICT' && error.hint === '组件专属提示')
  await assert.rejects(invoke('voice', calls.voice), error => error.code === 'COMPONENT_REQUEST_FAILED')
})

test('an unregistered component name is refused on both sides of the shared transport', () => {
  assert.throws(() => registerComponentInternal({ webServer: { port: 3082, register: () => () => {} } }, { home: resolve('.'), name: 'unknown-component', handle: async () => ({ ok: true }) }), /Unknown component/)
  assert.rejects(callComponent({ home: resolve('.'), name: 'unknown-component', path: '/records' }), /Unknown component/)
})

/* ---- 字节出口：组件把音频这类东西交出去，不该被 JSON 卡住 ---- */

/** 起一个只在内存里的组件面，返回一个能直接调它的 fetchImpl。 */
function loopbackTo(handler) {
  return async (url, options) => {
    const req = Readable.from(options?.body === undefined ? [] : [options.body])
    Object.assign(req, { url: new URL(url).pathname, method: options?.method ?? 'GET', headers: { ...options?.headers, host: '127.0.0.1:3082' } })
    let status = 200
    const headers = {}
    let body
    await handler(req, {
      writeHead: (code, next = {}) => { status = code; Object.assign(headers, next) },
      end: (value) => { body = value },
    })
    return new Response(body, { status, headers })
  }
}

test('rawResponse enforces what an internal channel may emit', () => {
  assert.throws(() => rawResponse(42), /bytes or a string/)
  assert.throws(() => rawResponse(null), /bytes or a string/)
  assert.throws(() => rawResponse(Buffer.from('x'), { status: 99 }), /status code/)
  assert.throws(() => rawResponse(Buffer.from('x'), { status: 200.5 }), /status code/)
  assert.throws(() => rawResponse(Buffer.from('x'), { headers: { 'set-cookie': 'a=b' } }), /may not set set-cookie/)
  assert.throws(() => rawResponse(Buffer.from('x'), { headers: { 'x-a': 'b\r\ninjected: 1' } }), /single-line/)
  assert.throws(() => rawResponse(Buffer.from('x'), { headers: { 'x-a': 1 } }), /must be a single-line string/)
  assert.throws(() => rawResponse(Buffer.from('x'), { headers: [] }), /headers must be an object/)

  const wrapped = rawResponse(Buffer.from('abc'), { headers: { 'Content-Type': 'audio/wav' } })
  assert.equal(wrapped.__componentRaw, true)
  assert.equal(wrapped.status, 200)
  assert.equal(wrapped.headers['content-type'], 'audio/wav')
  // 长度与缓存策略由契约层补齐：调用方漏写 header 不该让响应挂着等 close。
  assert.equal(wrapped.headers['content-length'], '3')
  assert.equal(wrapped.headers['cache-control'], 'no-store')
  // 文本按 UTF-8 编码，不是按字符数算长度。
  assert.equal(rawResponse('汐').headers['content-length'], '3')
})

test('a component can answer with bytes, and callComponentRaw reads them back unchanged', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-raw-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  // 造一段最小的 PCM16 WAV：只需要能被认出是字节、长度对得上。
  const payload = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(36, 7), Buffer.from('WAVE')])
  let handler
  const dispose = registerComponentInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, {
    home, name: 'voice', handle: async ({ path }) => {
      if (path !== '/audio') throw new Error('未知接口')
      return rawResponse(payload, {
        headers: { 'content-type': 'audio/wav', 'x-audio-backend': 'tone', 'x-audio-sha256': 'deadbeef' },
      })
    },
  }); t.after(dispose)

  const reply = await callComponentRaw({ home, name: 'voice', path: '/audio', fetchImpl: loopbackTo(handler) })
  assert.equal(reply.status, 200)
  assert.deepEqual(reply.bytes, payload)
  assert.equal(reply.headers.get('content-type'), 'audio/wav')
  assert.equal(reply.headers.get('x-audio-backend'), 'tone')
  assert.equal(reply.headers.get('content-length'), String(payload.length))

  // 同一个面：JSON 调用照旧，没被字节支持改坏。
  await assert.rejects(callComponentRaw({ home, name: 'voice', path: '/missing', fetchImpl: loopbackTo(handler) }), /未知接口/)
})

test('callComponentRaw still surfaces the JSON error envelope, not a parse error', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-raw-error-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  let handler
  const dispose = registerComponentInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, {
    home, name: 'voice', handle: async () => { throw Object.assign(new Error('语音服务没起来'), { hint: '先启动 voxd', code: 'VOICE_BACKEND_DOWN' }) },
  }); t.after(dispose)

  // voice 没有专属 errorCodes 前缀：③ 领域码不该被透出去，但 hint 与 message 要留。
  await assert.rejects(
    callComponentRaw({ home, name: 'voice', path: '/audio', fetchImpl: loopbackTo(handler) }),
    error => error.code === 'COMPONENT_REQUEST_FAILED' && error.hint === '先启动 voxd' && /语音服务没起来/.test(error.message),
  )
})

test('callComponentRaw refuses an oversized reply instead of buffering it', async t => {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'component-raw-huge-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  let handler
  const dispose = registerComponentInternal({ webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }, {
    home, name: 'voice', handle: async () => rawResponse(Buffer.alloc(64, 1), { headers: { 'content-length': String(32 * 1024 * 1024) } }),
  }); t.after(dispose)
  await assert.rejects(callComponentRaw({ home, name: 'voice', path: '/audio', fetchImpl: loopbackTo(handler) }), /too large/)
})

test('an upstream IPC fault answers 5xx so the caller retries instead of rewriting', async t => {
  // Round 78: the internal IPC error path answered 400 for everything, so a dependency outage
  // (embedding network down, vector table creation failed) told ActMem to fix a request that
  // was fine. `error.status` still wins when the thrower sets one.
  const home = mkdtempSync(join(process.cwd(), '.artifacts/test-tmp', `ipc-status-${Date.now()}-`))
  t.after(() => { rmSync(home, { recursive: true, force: true }) })

  const statusForComponent = async (component, error) => {
    let handler
    const ctx = { webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }
    const dispose = registerComponentInternal(ctx, { home, name: component, handle: async () => { throw error } })
    t.after(() => { try { dispose() } catch { /* already disposed */ } })
    const { readFileSync } = await import('node:fs')
    const { token } = JSON.parse(readFileSync(join(home, component, 'runtime.json'), 'utf8'))
    const body = JSON.stringify({})
    const req = Readable.from([body])
    Object.assign(req, {
      url: `/dsh-${component}/internal/x`, method: 'POST',
      headers: { host: '127.0.0.1:3082', 'x-component-token': token, 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) },
    })
    let status
    await handler(req, { writeHead(code) { status = code }, end() {}, setHeader() {}, getHeader() {} })
    return status
  }

  const statusFor = async error => {
    let handler
    const ctx = { webServer: { port: 3082, register: route => { handler = route.handler; return () => {} } } }
    const dispose = registerComponentInternal(ctx, { home, name: 'mempalace', handle: async () => { throw error } })
    t.after(() => { try { dispose() } catch { /* already disposed */ } })
    const { readFileSync } = await import('node:fs')
    const { token } = JSON.parse(readFileSync(join(home, 'mempalace', 'runtime.json'), 'utf8'))
    const body = JSON.stringify({})
    const req = Readable.from([body])
    Object.assign(req, {
      url: '/dsh-mempalace/internal/archive',
      method: 'POST',
      headers: { host: '127.0.0.1:3082', 'x-component-token': token, 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) },
    })
    let status
    await handler(req, { writeHead(code) { status = code }, end() {}, setHeader() {}, getHeader() {} })
    return status
  }

  // The mapper is shared by every component, so the rule must hold for each registered prefix —
  // not just mempalace's. `voice` is deliberately unregistered (its IPC surface emits no domain
  // codes) and is asserted separately below.
  const upstreamByComponent = [
    ['mempalace', 'MEMPALACE_EMBEDDING_NETWORK'],
    ['mempalace', 'MEMPALACE_SPACE_CREATE_FAILED'],
    ['memory', 'MEMORY_UNAVAILABLE'],
    ['asr', 'ASR_NETWORK'],
    ['evolution', 'EVOLUTION_TIMEOUT'],
    ['surfchannel', 'SURFCHANNEL_HTTP'],
    ['laputa', 'LAPUTA_UNAVAILABLE'],
    ['harness', 'HARNESS_CREATE_FAILED'],
  ]
  for (const [component, code] of upstreamByComponent) {
    const status = await statusForComponent(component, Object.assign(new Error('upstream'), { code }))
    assert.ok(status >= 500, `${component}/${code} 应是 5xx，实际 ${status}`)
  }

  for (const code of [
    'MEMPALACE_EMBEDDING_NETWORK',
    'MEMPALACE_EMBEDDING_TIMEOUT',
    'MEMPALACE_SPACE_CREATE_FAILED',
    'MEMPALACE_SPACE_MISMATCH',
  ]) {
    const status = await statusFor(Object.assign(new Error('upstream'), { code }))
    assert.ok(status >= 500, `${code} 应是 5xx，实际 ${status}`)
  }
  // A code belonging to another component is normalised to COMPONENT_REQUEST_FAILED (400) —
  // that is a caller mistake, so it stays 4xx.
  const foreign = await statusFor(Object.assign(new Error('foreign'), { code: 'MEMORY_UNAVAILABLE' }))
  assert.equal(foreign, 400, '越界错误码应归一化并按 4xx 处理')
  for (const code of ['MEMPALACE_KNOWLEDGE_INVALID', 'MEMPALACE_ARCHIVE_ENVELOPE_INVALID']) {
    const status = await statusFor(Object.assign(new Error('bad request'), { code }))
    assert.equal(status, 400, `${code} 应是 400，实际 ${status}`)
  }
  const explicit = await statusFor(Object.assign(new Error('limited'), { code: 'MEMPALACE_EMBEDDING_NETWORK', status: 429 }))
  assert.equal(explicit, 429, '显式 status 优先')
})

test('the archive digest survives a JSON round-trip and rejects non-JSON values', async t => {
  // `archiveDigest` is the single shared implementation used by ActMem (sender) and MemPalace
  // (receiver). The only real transport is JSON, so the digest must be identical before and
  // after serialisation. A `Date` inside `meta` would not survive it — the receiver would
  // compute a different digest and reject a perfectly valid archive as a conflict.
  const { archiveDigest, canonicalJson, ARCHIVE_SCHEMA_VERSION } = await import('../plugins/_shared/archive-contract.mjs')

  const meta = {
    project: 'p', topic: 't',
    timestamp: '2026-12-01T00:00:00.000Z',
    session_id: 's1', importance: 0.8, revision: 1,
    provenance: { source: 'actmem', at: '2026-12-01T00:00:00.000Z' },
  }
  const item = { schema_version: ARCHIVE_SCHEMA_VERSION, subject_id: 'subject_x', archive_id: 'arch_a_r1', content: 'body', meta }
  const digest = archiveDigest(item)
  assert.equal(archiveDigest(JSON.parse(JSON.stringify(item))), digest, '跨序列化必须一致')
  assert.equal(archiveDigest(item), digest, '幂等')

  // Key order must not matter (both sides serialise independently). Build the object with a
  // genuinely different insertion order — spreading `meta` would preserve it and prove nothing.
  const reordered = {
    meta: { provenance: meta.provenance, revision: meta.revision, importance: meta.importance,
      session_id: meta.session_id, timestamp: meta.timestamp, topic: meta.topic, project: meta.project },
    content: 'body',
    archive_id: 'arch_a_r1',
    subject_id: 'subject_x',
    schema_version: ARCHIVE_SCHEMA_VERSION,
  }
  assert.notEqual(
    JSON.stringify(reordered),
    JSON.stringify(item),
    '两个对象必须真的有不同的键序，否则这条断言不成立',
  )
  assert.equal(archiveDigest(reordered), digest, '键序无关')

  // undefined is dropped, null is a distinct value.
  assert.equal(archiveDigest({ ...item, meta: { ...meta, extra: undefined } }), digest, 'undefined 被丢弃')
  assert.notEqual(archiveDigest({ ...item, meta: { ...meta, extra: null } }), digest, 'null 与缺失不同')

  // Content, numbers and array order are all significant.
  assert.notEqual(archiveDigest({ ...item, content: 'body2' }), digest, '正文改变则摘要改变')
  assert.notEqual(archiveDigest({ ...item, meta: { ...meta, n: 1 } }), archiveDigest({ ...item, meta: { ...meta, n: '1' } }), '1 与 "1" 不同')
  assert.notEqual(
    archiveDigest({ ...item, meta: { ...meta, list: [{ a: 1, b: 2 }] } }),
    archiveDigest({ ...item, meta: { ...meta, list: [{ a: 2, b: 1 }] } }),
    '数组元素变化则不同',
  )

  // The documented constraint: meta must be JSON-safe. A Date breaks the round-trip, which is
  // exactly why the sender stringifies timestamps — pin that so nobody "simplifies" it back.
  const withDate = { ...item, meta: { ...meta, timestamp: new Date('2026-12-01T00:00:00.000Z') } }
  assert.notEqual(archiveDigest(JSON.parse(JSON.stringify(withDate))), archiveDigest(withDate), 'Date 不抗序列化')
  const senderSrc = readFileSync(resolve('plugins/memory/src/archive-out.mjs'), 'utf8')
  assert.match(senderSrc, /timestamp: String\(/, '发送方必须把时间序列化为字符串')
})

test('the feed scanner returns a self-consistent snapshot, never a torn one', async t => {
  // `scanQqFeedSnapshot` re-stats after reading and retries if the files moved. The guarantee is
  // NOT "the content at scan start" — it is "one complete, self-consistent version". Reading
  // "the newer version" is fine; reading half a line or a byte-misaligned buffer is not.
  const { scanQqFeedSnapshot } = await import('../plugins/_shared/qq-feed.mjs')
  const dir = mkdtempSync(join(resolve('.artifacts/test-tmp'), `feed-${Date.now()}-`))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const collect = () => { const lines = []; return { line: value => lines.push(value), result: () => lines } }

  // Missing files answer null rather than an empty snapshot.
  assert.equal(await scanQqFeedSnapshot(join(dir, 'absent'), collect), null)

  // Rotation order: `.1` is the older file and must come first.
  writeFileSync(join(dir, 'feed.1'), 'old1\nold2\n')
  writeFileSync(join(dir, 'feed'), 'new1\n')
  assert.deepEqual(await scanQqFeedSnapshot(join(dir, 'feed'), collect), ['old1', 'old2', 'new1'])

  // Trailing newline is not a content difference.
  writeFileSync(join(dir, 'feed.1'), '')
  writeFileSync(join(dir, 'feed'), 'x')
  assert.deepEqual(await scanQqFeedSnapshot(join(dir, 'feed'), collect), ['x'])
  writeFileSync(join(dir, 'feed'), 'x\n')
  assert.deepEqual(await scanQqFeedSnapshot(join(dir, 'feed'), collect), ['x'])

  // An oversized line is reported as null, never silently truncated.
  writeFileSync(join(dir, 'feed'), `${'a'.repeat(1024 * 1024 + 10)}\nsmall\n`)
  const oversized = await scanQqFeedSnapshot(join(dir, 'feed'), collect)
  assert.deepEqual(oversized, [null, 'small'], '超长行要标记为 null，不能截断')

  // A mutation during the scan must yield one complete version — never a torn read.
  writeFileSync(join(dir, 'feed'), `${'A'.repeat(200)}\n${'B'.repeat(200)}\n`)
  let calls = 0
  const mutating = () => {
    const lines = []
    return {
      line: value => { calls += 1; lines.push(String(value)[0]); if (calls === 1) appendFileSync(join(dir, 'feed'), 'Z\n') },
      result: () => lines,
    }
  }
  const snapshot = await scanQqFeedSnapshot(join(dir, 'feed'), mutating)
  const onDisk = readFileSync(join(dir, 'feed'), 'utf8').trim().split('\n').map(line => line[0])
  assert.deepEqual(snapshot, onDisk, '快照必须等于文件的某个完整版本')
  assert.ok(['A', 'B'].includes(snapshot[0]), '首行不能是撕裂的半行')
})

test('the shared path guards fail closed, and every fallback stays inside the project home', async t => {
  // `paths.mjs` decides where components may write. Each guard must reject, never silently
  // fall back to a relative path, and the "fallback lives in the project home" convention must
  // hold at every call site — it is a convention, not a runtime check, so it needs a test.
  const { projectHome, resolveComponentPath, prepareStateDir } = await import('../plugins/_shared/paths.mjs')
  const dir = mkdtempSync(join(resolve('.artifacts/test-tmp'), `paths-${Date.now()}-`))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })

  // projectHome: absolute only.
  assert.throws(() => projectHome({ DSH_HOME: 'relative/dir' }), /必须是绝对路径/)
  assert.throws(() => projectHome({}), /必须是绝对路径/)
  assert.throws(() => projectHome({ DSH_HOME: '' }), /必须是绝对路径/)
  assert.throws(() => projectHome({ DSH_HOME: '~/dsh' }), /必须是绝对路径/, '~ 不做展开')
  assert.equal(projectHome({ DSH_HOME: dir }), resolve(dir))

  // resolveComponentPath: shape only (absolute, non-empty); both branches check it.
  assert.throws(() => resolveComponentPath({ P: 'rel' }, 'P', join(dir, 'ok')), /必须是绝对路径/)
  assert.throws(() => resolveComponentPath({}, 'P', 'rel'), /必须是绝对路径/)
  assert.throws(() => resolveComponentPath({}, 'P', undefined), /必须是绝对路径/)
  assert.throws(() => resolveComponentPath({ P: '' }, 'P', join(dir, 'ok')), /必须是绝对路径/, '空串不算覆盖')
  // An explicit override may point outside the home — that is what an override is for.
  assert.equal(resolveComponentPath({ P: '/tmp/elsewhere.jsonl' }, 'P', join(dir, 'fallback')), '/tmp/elsewhere.jsonl')

  // prepareStateDir: refuses a file, refuses an unwritable dir, creates 0700.
  const asFile = join(dir, 'a-file')
  writeFileSync(asFile, 'x')
  assert.throws(() => prepareStateDir(asFile), /不是目录/)
  const created = prepareStateDir(join(dir, 'state'))
  assert.equal(statSync(created).mode & 0o777, 0o700, '新建目录必须 0700')
  const locked = join(dir, 'locked')
  mkdirSync(locked)
  chmodSync(locked, 0o500)
  assert.throws(() => prepareStateDir(locked), /不可写/)
  // Restore before the cleanup callback can run: `after` hooks are LIFO, so this must happen
  // inside the test body, not in another after().
  chmodSync(locked, 0o700)

  // Convention check: every fallback argument is derived from the project home — either
  // `join(home, …)` directly or from a variable that itself came from home (e.g. stateDir).
  // A fallback that starts from a bare literal would let a default escape the project root.
  for (const file of ['plugins/memory/src/index.mjs', 'plugins/dsh-mempalace/src/index.mjs', 'plugins/voice/src/index.mjs']) {
    const source = readFileSync(resolve(file), 'utf8')
    for (const line of source.split('\n')) {
      if (!line.includes('resolveComponentPath(') || line.trim().startsWith('*')) continue
      // Extract the fallback argument (3rd positional) loosely: everything after the label.
      const fallbackPart = line.split('resolveComponentPath(')[1] ?? ''
      assert.ok(
        /join\(home|join\(stateDir|join\(inboxDir|join\(dataDir/.test(fallbackPart),
        `${file} 的 fallback 必须源自 home：${line.trim().slice(0, 90)}`,
      )
    }
  }
})

test('mempalace internal intake: discovery file, token, mode, and dispatch', async t => {
  // Round 115: internal.mjs had zero test coverage — it is ActMem's only write entry point.
  const dir = mkdtempSync(join(process.cwd(), '.artifacts/test-tmp', `mempalace-int-${Date.now()}-`))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })

  const seen = []
  const service = {
    archiveCommit: async body => { seen.push(['archiveCommit', body]); return { ok: true } },
    archiveStatus: async ids => { seen.push(['archiveStatus', ids]); return { ok: true } },
    knowledgeCommit: async body => { seen.push(['knowledgeCommit', body]); return { ok: true } },
    knowledgeStatus: async body => { seen.push(['knowledgeStatus', body]); return { ok: true } },
    knowledgeRollback: async body => { seen.push(['knowledgeRollback', body]); return { ok: true } },
  }
  let route
  const ctx = { webServer: { port: 3000, register: definition => { route = definition; return () => {} } } }
  registerMempalaceInternal(ctx, dir, service)

  // Discovery: the prefix and a token-protected file with owner-only permissions.
  assert.equal(route.path, '/dsh-mempalace/internal')
  assert.equal(typeof route.handler, 'function')
  const discovery = join(dir, 'mempalace', 'runtime.json')
  assert.ok(existsSync(discovery), 'runtime.json 必须生成（ActMem 靠它发现入口）')
  const payload = JSON.parse(readFileSync(discovery, 'utf8'))
  assert.deepEqual(Object.keys(payload).sort(), ['baseUrl', 'token'])
  assert.equal(payload.token.length, 64, '32 字节 hex token')
  const mode = statSync(discovery).mode & 0o777
  assert.equal(mode, 0o600, `token 文件必须 0600，实际 ${mode.toString(8)}`)

  // Dispatch table: each path reaches its own service method (never another one).
  const source = readFileSync(join(process.cwd(), 'plugins/dsh-mempalace/src/internal.mjs'), 'utf8')
  const table = [...source.matchAll(/path === '([^']+)'\) return service\.(\w+)/g)].map(m => [m[1], m[2]])
  assert.deepEqual(table, [
    ['/archive', 'archiveCommit'],
    ['/archive/status', 'archiveStatus'],
    ['/knowledge/commit', 'knowledgeCommit'],
    ['/knowledge/status', 'knowledgeStatus'],
    ['/knowledge/rollback', 'knowledgeRollback'],
  ], '五个操作各自映射到对应方法')
  assert.match(source, /throw new Error\('Unknown mempalace component operation'\)/, '未知路径必须拒绝')
})

test('mempalace internal intake works end to end over real HTTP', async t => {
  // Round 116: every piece had its own test (discovery file, token, dispatch table, archive
  // validation) but they were never exercised as one chain. This mounts the real handler on a
  // real server and posts a real archive.
  const dir = mkdtempSync(join(process.cwd(), '.artifacts/test-tmp', `mempalace-e2e-${Date.now()}-`))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const subject = 'subject_88888888-8888-4888-8888-888888888888'
  const service = new MempalaceService({
    stateDir: join(dir, 'mempalace'), home: dir,
    config: resolveConfig({}, {}), logger: { warn() {} },
    subject: async () => subject,
  })
  await service.ready()
  t.after(() => { void service.dispose() })

  let route
  registerMempalaceInternal({ webServer: { port: 3197, register: definition => { route = definition; return () => {} } } }, dir, service)
  const { token } = JSON.parse(readFileSync(join(dir, 'mempalace', 'runtime.json'), 'utf8'))

  const server = createServer((req, res) => route.handler(req, res))
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  t.after(() => { server.close() })
  const base = `http://127.0.0.1:${server.address().port}${route.path}`
  const post = (path, body, headers = {}) => fetch(`${base}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  })

  const meta = { project: 'qq', topic: 't', timestamp: new Date().toISOString(), provenance: { source: 'actmem', at: new Date().toISOString() } }
  const partial = { schema_version: 1, subject_id: subject, archive_id: 'arch_e2e_r1', content: '端到端归档的正文', meta }
  const envelope = { schema_version: 1, subject_id: subject, items: [{ ...partial, digest: archiveDigest(partial) }] }

  // Auth gates first.
  assert.equal((await post('/archive', envelope)).status, 401, '缺 token 必须 401')
  assert.equal((await post('/archive', envelope, { 'x-component-token': 'wrong' })).status, 401, '错 token 必须 401')

  // Then a real archive lands.
  const accepted = await post('/archive', envelope, { 'x-component-token': token })
  assert.equal(accepted.status, 200)
  const result = await accepted.json()
  assert.equal(result.results[0].state, 'archived', `归档应成功，实际 ${result.results[0].state} ${result.results[0].code ?? ''}`)
  assert.ok(service.store.db.prepare("SELECT COUNT(*) AS c FROM memories WHERE content LIKE '%端到端归档%'").get().c > 0, '正文必须落库')

  // A tampered body must be rejected — without this, disabling the digest gate would still pass.
  const tampered = {
    schema_version: 1, subject_id: subject,
    items: [{ ...partial, content: '正文被改过了', digest: archiveDigest(partial) }],
  }
  const rejected = await (await post('/archive', tampered, { 'x-component-token': token })).json()
  assert.equal(rejected.results[0].state, 'rejected', '正文与摘要不符必须拒绝')
  assert.equal(rejected.results[0].code, 'MEMPALACE_ARCHIVE_DIGEST_MISMATCH')
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS c FROM memories WHERE content LIKE '%正文被改过了%'").get().c, 0, '被拒的正文不得落库')

  // Unknown paths are refused rather than silently swallowed.
  assert.equal((await post('/nope', {}, { 'x-component-token': token })).status, 400, '未知路径必须拒绝')
})

test('both origin gates refuse before any handler runs', async t => {
  // Round 117: three refusal codes exist (COMPONENT_AUTH / COMPONENT_ORIGIN /
  // COMPONENT_REQUEST_FAILED) but only the last was asserted. The origin gate checks
  // `req.headers.host`, which fetch() rewrites from the URL — so it must be tested with a raw
  // socket, not fetch, or the guard looks absent when it is working.
  const dir = mkdtempSync(join(process.cwd(), '.artifacts/test-tmp', `mempalace-gates-${Date.now()}-`))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const handled = []
  let route
  registerComponentInternal(
    { webServer: { port: 3194, register: definition => { route = definition; return () => {} } } },
    { home: dir, name: 'mempalace', handle: async ({ path }) => { handled.push(path); return { ok: true } } },
  )
  const { token } = JSON.parse(readFileSync(join(dir, 'mempalace', 'runtime.json'), 'utf8'))
  const server = createServer((req, res) => route.handler(req, res))
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  t.after(() => { server.close() })
  const port = server.address().port

  const rawCall = hostHeader => new Promise(resolve => {
    const socket = connect(port, '127.0.0.1', () => {
      const host = hostHeader === null ? '' : `Host: ${hostHeader}\r\n`
      socket.write(`POST ${route.path}/probe HTTP/1.1\r\n${host}x-component-token: ${token}\r\ncontent-type: application/json\r\ncontent-length: 2\r\n\r\n{}`)
    })
    let buffer = ''
    socket.on('data', chunk => { buffer += chunk })
    socket.on('end', () => resolve(buffer.split('\r\n')[0]))
    socket.on('error', () => resolve(buffer.split('\r\n')[0] || '(error)'))
    setTimeout(() => { socket.destroy(); resolve(buffer.split('\r\n')[0] || '(timeout)') }, 2000)
  })

  // Auth gate.
  assert.equal((await fetch(`${`http://127.0.0.1:${port}`}${route.path}/probe`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
  })).status, 401, '缺 token 必须 401')
  const wrong = await (await fetch(`http://127.0.0.1:${port}${route.path}/probe`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-component-token': 'wrong' }, body: '{}',
  })).json()
  assert.equal(wrong.code, 'COMPONENT_AUTH')

  // Origin gate: a forged Host is refused even with a valid token.
  for (const host of ['evil.example', '127.0.0.1.evil.example']) {
    const status = await rawCall(host)
    assert.match(status, /403/, `Host: ${host} 必须 403，实际 ${status}`)
  }
  // And a loopback Host passes.
  assert.match(await rawCall('127.0.0.1'), /200/, '回环 Host 应放行')

  // An Origin header alone is enough to refuse.
  const withOrigin = await fetch(`http://127.0.0.1:${port}${route.path}/probe`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-component-token': token, origin: 'http://evil.example' }, body: '{}',
  })
  assert.equal(withOrigin.status, 403, '带 Origin 必须 403')
  assert.equal((await withOrigin.json()).code, 'COMPONENT_ORIGIN')

  // Every refusal happened before the handler, so it never ran.
  assert.deepEqual(handled, ['/probe'], '只有放行的那一次才进 handler')
})

test('component tokens are unique per instance and disposal is scoped to its own', async t => {
  // Round 118: three properties of the discovery handshake had no assertion — uniqueness across
  // instances, hex shape, and the fact that disposal only removes a file it still owns.
  const dir = mkdtempSync(join(process.cwd(), '.artifacts/test-tmp', `mempalace-tok-${Date.now()}-`))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const mint = name => {
    const home = join(dir, name)
    mkdirSync(home, { recursive: true })
    let route
    const dispose = registerComponentInternal(
      { webServer: { port: 3190, register: definition => { route = definition; return () => {} } } },
      { home, name: 'mempalace', handle: async () => ({ ok: true }) },
    )
    const discovery = join(home, 'mempalace', 'runtime.json')
    return { home, route, dispose, token: JSON.parse(readFileSync(discovery, 'utf8')).token, discovery }
  }

  const first = mint('a')
  const second = mint('b')
  assert.match(first.token, /^[0-9a-f]{64}$/, 'token 应为 32 字节 hex')
  assert.notEqual(first.token, second.token, '两个实例的 token 必须不同')
  assert.notEqual(first.route.path, undefined)

  // Disposal removes its own discovery file...
  first.dispose()
  assert.equal(existsSync(first.discovery), false, 'dispose 应删除自己的 runtime.json')
  assert.equal(existsSync(second.discovery), true, '不得影响另一个实例')

  // ...but leaves a file that a different instance has since taken over.
  const third = mint('c')
  writeFileSync(third.discovery, JSON.stringify({ baseUrl: 'http://127.0.0.1:3999', token: 'b'.repeat(64) }), { mode: 0o600 })
  third.dispose()
  const survivor = JSON.parse(readFileSync(third.discovery, 'utf8'))
  assert.equal(survivor.token, 'b'.repeat(64), 'token 已被别人替换时不得删除该文件')

  second.dispose()
})
