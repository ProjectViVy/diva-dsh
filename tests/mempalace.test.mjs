import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import {
  CHUNK_SIZE,
  EMBEDDING_DIM,
  chunkText,
  contentHash,
  distanceToSimilarity,
  estimateTokens,
  ftsQuery,
  normalizeProjectLabel,
  normalizeTopicLabel,
} from '../plugins/dsh-mempalace/src/store/chunk.mjs'
import {
  DEFAULTS,
  loadPersistedConfig,
  resolveConfig,
  savePersistedConfig,
  validateConfig,
} from '../plugins/dsh-mempalace/src/config.mjs'
import { projectFromCwd, resolveProject } from '../plugins/dsh-mempalace/src/project.mjs'
import { isSensitiveText } from '../plugins/dsh-mempalace/src/recall/sensitive.mjs'
import { MempalaceService } from '../plugins/dsh-mempalace/src/service.mjs'
import { applyCommands } from '../plugins/dsh-mempalace/src/commands.mjs'
import { MemoryStore } from '../plugins/dsh-mempalace/src/store/memory_store.mjs'
import { EmbeddingService } from '../plugins/dsh-mempalace/src/store/embeddings.mjs'
import { createTools } from '../plugins/dsh-mempalace/src/tools.mjs'
import { registerMempalaceHttp } from '../plugins/dsh-mempalace/src/http.mjs'

const pluginDir = fileURLToPath(new URL('../plugins/dsh-mempalace/', import.meta.url))
const nativeReady = existsSync(join(pluginDir, 'node_modules/better-sqlite3'))
  && existsSync(join(pluginDir, 'node_modules/sqlite-vec'))
const silent = { warn() {}, info() {}, error() {} }
const toolsSource = readFileSync(join(pluginDir, 'src/tools.mjs'), 'utf8')
const httpSource = readFileSync(join(pluginDir, 'src/http.mjs'), 'utf8')
const commandsSource = readFileSync(join(pluginDir, 'src/commands.mjs'), 'utf8')
const clientSource = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
const serviceSource = readFileSync(join(pluginDir, 'src/service.mjs'), 'utf8')
const storeSource = readFileSync(join(pluginDir, 'src/store/memory_store.mjs'), 'utf8')

/** Stores opened by the running test; every one is closed before the temp dir is removed. */
const openStores = []

function tempDir(t, prefix) {
  const base = resolve('.artifacts/test-tmp')
  mkdirSync(base, { recursive: true })
  const dir = mkdtempSync(join(base, prefix))
  t.after(() => {
    // Windows refuses to delete a directory that still holds an open SQLite handle,
    // so every store must be closed before the recursive remove (EPERM otherwise).
    while (openStores.length > 0) {
      try { openStores.pop().close() } catch { /* already closed */ }
    }
    rmSync(dir, { recursive: true, force: true })
  })
  return dir
}

/** Deterministic character-bucket embedding; no model download in tests. */
function featureVector(text) {
  const vector = new Float32Array(EMBEDDING_DIM)
  for (const char of String(text).toLowerCase()) {
    const code = char.codePointAt(0)
    vector[code % EMBEDDING_DIM] += 1
    vector[(code * 31) % EMBEDDING_DIM] += 0.5
  }
  let norm = Math.hypot(...vector)
  if (!Number.isFinite(norm) || norm === 0) {
    vector[0] = 1
    norm = 1
  }
  for (let index = 0; index < vector.length; index += 1) vector[index] /= norm
  return vector
}

function fakeEmbedder() {
  let failure = null
  const embed = async text => {
    if (failure) throw failure
    return featureVector(text)
  }
  embed.fail = error => { failure = error ?? new Error('model offline') }
  embed.recover = () => { failure = null }
  return embed
}

async function openStore(t, options = {}) {
  const dir = tempDir(t, 'mempalace-')
  const embed = options.embed ?? fakeEmbedder()
  const store = new MemoryStore({ memoryDir: dir, embed, logger: silent, ...options.store })
  await store.open()
  openStores.push(store)
  return { dir, store, embed }
}

test('chunk helpers keep boundaries, hashes and similarity stable', () => {
  assert.equal(chunkText('short text', { chunkSize: 100 }).length, 1)
  const content = Array.from({ length: 12 }, (_, index) => `Paragraph ${index}: ${'word '.repeat(12)}`).join('\n\n')
  const chunks = chunkText(content, { chunkSize: 120, chunkOverlap: 20, minChunkSize: 10 })
  assert.ok(chunks.length > 1)
  assert.ok(chunks.every(chunk => chunk.length <= 120))
  for (const chunk of chunks) assert.ok(content.includes(chunk))
  assert.equal(chunkText('x'.repeat(1000), { chunkSize: 0 }).length > 0, true)

  assert.match(contentHash('same'), /^[a-f0-9]{16}$/)
  assert.equal(contentHash('same'), contentHash('same'))
  assert.notEqual(contentHash('same'), contentHash('different'))
  assert.equal(distanceToSimilarity(0), 1)
  assert.equal(distanceToSimilarity(2), -1)
  assert.equal(estimateTokens('abcd'), 1)
  assert.equal(normalizeProjectLabel('   '), 'general')
  assert.equal(normalizeProjectLabel('/'), 'general')
  assert.equal(normalizeTopicLabel('Topic: Deployment_Pipeline!'), 'deployment-pipeline')
  assert.equal(normalizeTopicLabel('unknown'), 'general')
  assert.equal(ftsQuery('hello "world" -- ok'), '"hello" OR "world" OR "ok"')
  assert.equal(CHUNK_SIZE, 800)
  assert.equal(EMBEDDING_DIM, 384)
})

test('config resolves defaults and drops retired capture settings', t => {
  const resolved = resolveConfig({}, {
    wakeUpMaxTokens: 500,
    defaultProject: 'demo',
    autoCapture: true,
    captureMinChars: 5,
    userMinChars: 2,
    captureMaxChars: 120,
    maxPendingCaptures: 3,
  })
  assert.equal(resolved.wakeUpMaxTokens, 500)
  assert.equal(resolved.defaultProject, 'demo')
  for (const key of ['autoCapture', 'wakeUpEnabled', 'captureMinChars', 'userMinChars', 'captureMaxChars', 'maxPendingCaptures']) {
    assert.equal(Object.hasOwn(resolved, key), false)
  }

  assert.throws(() => validateConfig({ ...DEFAULTS, wakeUpMaxTokens: 'many' }), /^Error: dsh-mempalace: wakeUpMaxTokens/)
  assert.throws(() => validateConfig({ ...DEFAULTS, chunkOverlap: DEFAULTS.chunkSize }), /chunkOverlap/)
  assert.throws(() => validateConfig({ ...DEFAULTS, hfEndpoint: 'ftp://mirror' }), /http\(s\) URL/)
  assert.throws(() => validateConfig({ ...DEFAULTS, searchDefaultResults: 20, searchMaxResults: 5 }), /searchMaxResults/)

  const dir = tempDir(t, 'mempalace-config-')
  savePersistedConfig(dir, { ...DEFAULTS, defaultProject: 'persisted' })
  assert.equal(loadPersistedConfig(dir).defaultProject, 'persisted')
  writeFileSync(join(dir, 'config.json'), '{invalid')
  assert.deepEqual(loadPersistedConfig(dir), {})
})

test('bundle patch does not pin settings that config.json should persist', () => {
  const patch = readFileSync(join(pluginDir, 'cordis.patch.yml'), 'utf-8')
  assert.match(patch, /id: dsh-mempalace/)
  assert.doesNotMatch(patch, /wakeUpMaxTokens|autoCapture|config:/)
})

test('project labels derive from default, session and cwd', () => {
  assert.equal(projectFromCwd('/work/MyRepo/'), 'MyRepo')
  assert.equal(projectFromCwd(''), 'general')
  assert.equal(resolveProject({ defaultProject: 'fixed', sessionProject: 'session', cwd: '/work/cwd' }), 'fixed')
  assert.equal(resolveProject({ sessionProject: 'session', cwd: '/work/cwd' }), 'session')
  assert.equal(resolveProject({ cwd: '/work/cwd' }), 'cwd')
})

test('startup retires legacy state before reading config', () => {
  const source = readFileSync(join(pluginDir, 'src/index.mjs'), 'utf8')
  const retire = source.indexOf('retireLegacyState(stateDir')
  assert.ok(retire >= 0)
  assert.ok(retire < source.indexOf('loadPersistedConfig(stateDir)'))
})

test('plugin no longer captures conversations', () => {
  const index = readFileSync(join(pluginDir, 'src/index.mjs'), 'utf8')
  assert.doesNotMatch(index, /user\/message|assistant\/message|extractMessageText|isHumanUserMessage|observeUser|observeAssistant/)
  assert.match(index, /working-directory\/change/)

  const service = readFileSync(join(pluginDir, 'src/service.mjs'), 'utf8')
  assert.doesNotMatch(service, /SessionCapture|observeUser|observeAssistant|captureQueue|pendingCaptures|captureConfigVersion|#createCapture|#enqueueCapture/)

  const config = readFileSync(join(pluginDir, 'src/config.mjs'), 'utf8')
  assert.doesNotMatch(config, /autoCapture|captureMinChars|userMinChars|captureMaxChars|maxPendingCaptures/)

  const commands = readFileSync(join(pluginDir, 'src/commands.mjs'), 'utf8')
  assert.doesNotMatch(commands, /case 'on'|case 'off'|setSessionCaptureEnabled|autoCapture/)

  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
  assert.doesNotMatch(client, /autoCapture|captureMinChars|userMinChars|captureMaxChars|maxPendingCaptures|自动捕获/)

  assert.equal(existsSync(join(pluginDir, 'src/capture.mjs')), false)

  assert.doesNotMatch(index, /mempalace:wakeup|wakeupFor/)
  assert.match(index, /owned by ActMem/)

  const storeSource = readFileSync(join(pluginDir, 'src/store/memory_store.mjs'), 'utf8')
  assert.doesNotMatch(storeSource, /identityPath|identity_exists|## Identity/)
  assert.doesNotMatch(service, /wakeupFor|identityPath|identity\.txt/)
  assert.doesNotMatch(client, /\/wakeup|wakeUpEnabled|identityPath|唤醒注入|可注入/)
  assert.match(client, /recent-memory/)
  assert.match(client, /近期记忆预览/)
  assert.match(client, /只读归档/)
  assert.doesNotMatch(client, /新增记忆|确认删除|\/memories\/delete/)
})

test('manual memory and diary write surfaces are retired', () => {
  for (const name of ['memory_save', 'memory_delete', 'memory_diary_write']) {
    assert.doesNotMatch(toolsSource, new RegExp(`name: '${name}'`), `${name} is retired`)
  }
  for (const route of ["'/memories' && req.method === 'POST'", "'/memories/delete'", "'/diary' && req.method === 'POST'"]) {
    assert.ok(!httpSource.includes(route), `${route} is retired`)
  }
  assert.doesNotMatch(commandsSource, /case 'save':/)
  assert.doesNotMatch(commandsSource, /\/mempalace save/)
  assert.doesNotMatch(clientSource, /diary\.write|diaryWrite|写一条日记|writeDiary/)
  assert.doesNotMatch(serviceSource, /saveMemory|deleteMemory|diaryWrite/)
  assert.match(httpSource, /'\/diary' && req.method === 'GET'/)
  assert.match(toolsSource, /name: 'memory_diary'/)
  assert.match(storeSource, /async store\(/)
  assert.match(storeSource, /async diaryWrite\(/)
  assert.match(storeSource, /\n  delete\(id\) \{/)
})

test('the ledger endpoint is read-only', () => {
  assert.match(httpSource, /'\/knowledge\/commits' && req\.method === 'GET'/)
  assert.doesNotMatch(httpSource, /'\/knowledge\/commits'[\s\S]{0,200}POST/)
  assert.match(clientSource, /knowledge\/commits/)
})

test('tools expose complete schemas and validate missing arguments', async () => {
  const service = {
    getSessionProject: () => 'demo',
    search: async () => ({ query: 'q', mode: 'semantic', results: [] }),
  }
  const definitions = createTools(service)
  assert.deepEqual(definitions.map(definition => definition.name), [
    'memory_search', 'memory_browse', 'memory_fact', 'memory_diary',
  ])
  for (const tool of definitions) {
    assert.equal(tool.parameters.type, 'object')
    assert.equal(tool.output.schema.type, 'object')
    assert.equal(typeof tool.output.render, 'function')
    assert.equal(typeof tool.execute, 'function')
  }
  // 回归测试：DSH 调用 output.render(exec.arguments, value)——参数在前、值在后。
  // 若 render 只声明一个形参，它绑定的就是调用参数，值被丢掉，工具静默渲染成空串
  // （isError 仍是 false，schema 校验看的是 value，所以全绿也发现不了）。
  for (const tool of definitions) {
    assert.deepEqual(
      tool.output.render({ anyArgument: true }, { text: `rendered:${tool.name}` }),
      [{ type: 'text', text: `rendered:${tool.name}` }],
      `${tool.name} 的 render 没有按 (args, value) 取值`,
    )
  }
  const search = definitions.find(tool => tool.name === 'memory_search')
  // `action` 是必填的：缺它、或给了未知值，都必须报错而不是静默成功。
  await assert.rejects(search.execute({}, {}), /INVALID_ARGS/)
  await assert.rejects(search.execute({ action: 'nope' }, {}), /INVALID_ARGS.*unknown action/)
  // search 缺 query 也要报错。
  await assert.rejects(search.execute({ action: 'search' }, {}), /INVALID_ARGS/)
  const found = await search.execute({ action: 'search', query: 'anything' }, {})
  assert.equal(found.text.includes('No memories found'), true)
  assert.equal(found.data.action, 'search')
  assert.deepEqual([found.data.mode, found.data.count], ['semantic', 0])
})

test('active memory search ranks source sessions and keeps their distinct evidence excerpts', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const query = 'zebra orchid'
  const { store } = await openStore(t, {
    embed: async text => {
      const similarity = text === query || text.startsWith('Excluded') ? 1
        : text.startsWith('Generic') ? 0.23 : 0.2
      const vector = new Float32Array(EMBEDDING_DIM)
      vector[0] = similarity
      vector[1] = Math.sqrt(1 - similarity ** 2)
      return vector
    },
  })
  const add = (content, session_id, topic = 'notes') => store.store({ content, session_id, project: 'demo', topic })
  await add('Generic meeting plans', 'session:conversation-1')
  for (const detail of ['date', 'instructions']) {
    await store.insertArchive({
      archive_id: `arch_orchid_${detail}_r1`,
      digest: 'a'.repeat(64),
      subject_id: 'subject-notes',
      content: `zebra orchid planting ${detail}`,
      meta: {
        project: 'demo', topic: 'notes', session_id: 'conversation-1',
        provenance: { source: 'manual', at: '2026-01-01T00:00:00.000Z', externalId: 'session:source-1' },
      },
    })
  }
  await add('orchid pot measurements', 'session:conversation-1')
  await add('zebra orchid outside requested topic', 'session:source-2', 'other')
  await add('zebra orchid private note', 'session:source-3')
  store.db.prepare("UPDATE memories SET sensitive = 1 WHERE session_id = 'session:source-3'").run()
  for (let index = 0; index < 20; index++) {
    await add(`Excluded topic note ${index}`, 'conversation-1', 'other')
    await add(`Excluded private note ${index}`, 'conversation-private')
  }
  store.db.prepare("UPDATE memories SET sensitive = 1 WHERE session_id = 'conversation-private'").run()

  const legacy = await store.search(query, { project: 'demo', topic: 'notes', excludeSensitive: true })
  assert.ok(legacy.results.every(row => row.weak_match === undefined))
  const tool = createTools({
    search: (query, options) => store.search(query, { ...options, excludeSensitive: true }),
  }).find(tool => tool.name === 'memory_search')
  const args = { action: 'search', query, project: 'demo', topic: 'notes', n_results: 3 }
  const output = await tool.execute(args)
  const [{ text }] = tool.output.render(args, output)
  assert.equal(output.data.count, 3)
  assert.equal((text.match(/zebra orchid planting/g) ?? []).length, 2)
  assert.match(text, /Additional excerpts from the same sources/)
  assert.match(text, /planting[\s\S]*Generic meeting plans[\s\S]*orchid pot measurements/)
  assert.match(text, /weak match.*20\.0%/)
  assert.doesNotMatch(text, /private note|outside requested topic/)
})

test('active search reads indexed excerpts outside global candidates only within selected sources and filters', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const query = 'zebra orchid bloom date'
  const { store } = await openStore(t, {
    embed: async text => {
      const similarity = text === query ? 1
        : text.startsWith('Low vector') ? 0.1
          : text.startsWith('zebra orchid') ? 0.8 : 0.7
      const vector = new Float32Array(EMBEDDING_DIM)
      vector[0] = similarity
      vector[1] = Math.sqrt(1 - similarity ** 2)
      return vector
    },
  })
  const archive = (id, content, { subject = 'owner', topic = 'notes' } = {}) => store.insertArchive({
    archive_id: `arch_bloom_${id}_r1`, digest: 'a'.repeat(64), subject_id: subject, content,
    meta: {
      project: 'garden', topic, session_id: 'conversation-1',
      provenance: { source: 'manual', at: '2026-01-01T00:00:00.000Z', externalId: 'session:flower' },
    },
  })
  await archive('main', 'zebra orchid notes from the greenhouse')
  await archive('detail', 'Low vector: the zebra orchid bloom date is March 14.')
  await archive('secret', 'Low vector: private zebra orchid bloom date is May 30.')
  await archive('other', 'Low vector: unrelated zebra orchid bloom date is June 6.', { subject: 'other' })
  await archive('topic', 'Low vector: wrong-topic zebra orchid bloom date is July 7.', { topic: 'other' })
  for (let index = 0; index < 22; index++) {
    await store.store({ content: `Unrelated greenhouse inventory note ${index}`, project: 'garden', topic: 'notes' })
  }
  store.db.prepare("UPDATE memories SET sensitive = 1 WHERE archive_id = 'arch_bloom_secret_r1'").run()
  const tool = createTools({
    search: (text, options) => store.search(text, { ...options, excludeSensitive: true }),
  }).find(tool => tool.name === 'memory_search')
  const output = await tool.execute({ action: 'search', query, project: 'garden', topic: 'notes', n_results: 1 })
  assert.equal(output.data.count, 1)
  assert.match(output.text, /zebra orchid bloom date is March 14/)
  assert.match(output.text, /match the exact entity, role, and time period/)
  assert.doesNotMatch(output.text, /May 30|June 6|July 7/)
})

test('memory store round trip covers search, pagination, duplicates and wake-up', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const { dir, store } = await openStore(t)
  const first = await store.store({
    content: 'deployment pipeline uses node twenty and sqlite',
    project: 'project-a',
    topic: 'deploy',
    source: 'auto-capture',
    timestamp: '2026-01-01T00:00:00.000Z',
    session_id: 'session-1',
  })
  assert.equal(first.status, 'stored')
  const duplicate = await store.store({ content: 'deployment pipeline uses node twenty and sqlite', project: 'project-a' })
  assert.equal(duplicate.status, 'duplicate')

  await store.store({
    content: 'unrelated cooking notes about soup',
    project: 'project-b',
    topic: 'cooking',
    timestamp: '2026-01-02T00:00:00.000Z',
  })

  const listed = store.listMemories({ project: 'project-a', limit: 20, offset: 0 })
  assert.equal(listed.total, 1)
  assert.equal(listed.items[0].project, 'project-a')
  const paged = store.listMemories({ limit: 1, offset: 1, sort: 'oldest' })
  assert.equal(paged.items.length, 1)
  assert.equal(paged.items[0].project, 'project-b')

  const searched = await store.search('deployment pipeline', { n_results: 5 })
  assert.equal(searched.mode, 'semantic')
  assert.equal(searched.results[0].project, 'project-a')
  assert.ok(searched.results[0].similarity >= 0)

  const duplicateCheck = await store.checkDuplicate('deployment pipeline uses node twenty and sqlite')
  assert.equal(duplicateCheck.isDuplicate, true)
  assert.equal(duplicateCheck.hashMatch, true)

  writeFileSync(join(dir, 'identity.txt'), '# persona\nsecret\n')
  const wakeA = store.wakeup({ project: 'project-a', max_tokens: 800 })
  const wakeB = store.wakeup({ project: 'project-b', max_tokens: 800 })
  assert.doesNotMatch(wakeA.text, /Identity|persona|secret/)
  assert.equal('identity_exists' in store.status(), false)
  assert.equal(store.identityPath, undefined)
  assert.match(wakeA.text, /deployment pipeline/)
  assert.doesNotMatch(wakeA.text, /cooking notes/)
  assert.match(wakeB.text, /cooking notes/)
  const limited = store.wakeup({ project: 'project-a', max_tokens: 64 })
  assert.ok(limited.text.length <= 256)

  const stats = store.computeStats()
  assert.equal(stats.total, 2)
  assert.equal(stats.projects['project-a'], 1)
  assert.equal(stats.sessions, 1)

  assert.deepEqual(store.delete(first.id), { status: 'deleted', id: first.id })
  assert.throws(() => store.delete(first.id), /Memory not found/)
  assert.equal(store.size, 1)

  const manual = await store.store({ content: 'manual note about release', project: 'project-c', topic: 'notes' })
  const manualRow = store.listMemories({ project: 'project-c', limit: 20 }).items.find(item => item.id === manual.id)
  assert.equal(manualRow.source, 'manual')
})

test('long content is chunked with parent links and remains searchable', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const { store } = await openStore(t, { store: { chunkSize: 100, chunkOverlap: 20, minChunkSize: 10 } })
  const content = Array.from({ length: 10 }, (_, index) => `section ${index} ${'detail '.repeat(8)}`).join('\n\n')
  const stored = await store.store({ content, project: 'long', topic: 'docs' })
  assert.equal(stored.status, 'stored')
  const listed = store.listMemories({ project: 'long', limit: 100, sort: 'oldest' })
  assert.ok(listed.total > 1)
  const firstChunk = listed.items[0]
  assert.equal(firstChunk.chunk_index, 0)
  assert.equal(firstChunk.parent_id, null)
  assert.ok(listed.items.slice(1).every(item => item.parent_id === stored.id))
  assert.ok(listed.items.every(item => item.content.length <= 100))
  const searched = await store.search('section detail', { project: 'long', n_results: 20 })
  assert.ok(searched.results.length > 0)
})

test('palace graph, tunnels, rooms and taxonomy group multi-project topics', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const { store } = await openStore(t)
  for (const [project, content] of [
    ['alpha', 'shared architecture decision one'],
    ['alpha', 'shared architecture decision two'],
    ['beta', 'shared architecture decision three'],
    ['beta', 'beta only deployment note'],
  ]) {
    await store.store({ content, project, topic: content.includes('deployment') ? 'deploy' : 'architecture' })
  }

  const tunnels = store.discoverTunnels()
  assert.equal(tunnels.length, 1)
  assert.deepEqual(tunnels[0].projects, ['alpha', 'beta'])
  assert.equal(tunnels[0].topic, 'architecture')

  const graph = store.getPalaceGraph()
  assert.equal(graph.nodes.length, 2)
  assert.equal(graph.edges.length, 1)
  assert.equal(graph.edges[0].projectA, 'alpha')
  assert.equal(graph.edges[0].projectB, 'beta')
  assert.equal(graph.edges[0].strength, 3)
  assert.deepEqual(graph.nodes.find(node => node.name === 'alpha').topics, ['architecture'])

  const traversed = store.traverseTunnel('architecture', 'alpha', 'beta', 10)
  assert.equal(traversed.length, 3)
  assert.deepEqual(new Set(traversed.map(item => item.project)), new Set(['alpha', 'beta']))

  const rooms = store.listRooms('alpha')
  assert.deepEqual(rooms.map(room => room.topic).sort(), ['architecture'])
  assert.deepEqual(rooms[0].projects.sort(), ['alpha', 'beta'])
  const taxonomy = store.getTaxonomy()
  assert.equal(taxonomy.find(entry => entry.project === 'alpha').total, 2)
  assert.equal(taxonomy.find(entry => entry.project === 'beta').total, 2)
  assert.deepEqual(store.listProjects().projects, { alpha: 2, beta: 2 })
})

test('temporal knowledge graph supports entities, facts, invalidation and timelines', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const { store } = await openStore(t)
  assert.deepEqual(store.addEntity({ name: 'Alice', entity_type: 'person', properties: { role: 'dev' } }).status, 'created')
  assert.deepEqual(store.addEntity({ name: 'Alice', entity_type: 'engineer' }).status, 'updated')

  const triple = store.addTriple({
    subject: 'Alice',
    predicate: 'maintains',
    object: 'mempalace',
    project: 'demo',
    valid_from: '2026-01-01T00:00:00.000Z',
  })
  assert.equal(triple.status, 'created')

  const query = store.queryEntity('Alice')
  assert.equal(query.entity.type, 'engineer')
  assert.deepEqual(query.entity.properties, { role: 'dev' })
  assert.equal(query.facts.length, 1)
  assert.equal(query.facts[0].object, 'mempalace')
  assert.equal(store.queryByPredicate('maintains').length, 1)
  assert.equal(store.findTriple('Alice', 'maintains', 'mempalace'), triple.id)
  assert.equal(store.findTriple('Alice', 'maintains', 'other'), null)

  assert.deepEqual(store.invalidateTriple(triple.id, '2026-02-01T00:00:00.000Z'), { status: 'invalidated', id: triple.id })
  assert.equal(store.queryByPredicate('maintains')[0].valid_to, '2026-02-01T00:00:00.000Z')
  assert.equal(store.knowledgeStats().activeTriples, 0)
  assert.equal(store.knowledgeStats().entityCount, 2)
  assert.equal(store.kgTimeline('Alice').length, 1)
  assert.equal(store.listEntities({ q: 'Ali' })[0].facts, 1)
})

test('diary reads the latest entries in chronological order', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const { store } = await openStore(t)
  for (const [timestamp, entry] of [
    ['2026-01-01T00:00:00.000Z', 'first diary entry'],
    ['2026-01-02T00:00:00.000Z', 'second diary entry'],
    ['2026-01-03T00:00:00.000Z', 'third diary entry'],
  ]) {
    await store.store({ content: entry, project: 'diary-agent', topic: 'diary', source: 'diary', timestamp })
  }
  const latest = store.diaryRead({ agent_name: 'agent', last_n: 2 })
  assert.deepEqual(latest.map(item => item.text), ['second diary entry', 'third diary entry'])
  const written = await store.diaryWrite({ agent_name: 'agent', entry: 'fourth diary entry' })
  assert.equal(written.status, 'stored')
  assert.equal(store.diaryRead({ agent_name: 'agent' }).at(-1).text, 'fourth diary entry')
})

test('export and import round-trip memories, entities and triples', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const source = await openStore(t)
  await source.store.store({ content: 'portable memory content', project: 'portable', topic: 'transfer', timestamp: '2026-03-01T00:00:00.000Z' })
  source.store.addTriple({ subject: 'Portable', predicate: 'belongs-to', object: 'Demo', project: 'portable', valid_from: '2026-03-01T00:00:00.000Z' })
  const payload = source.store.exportAll()
  assert.equal(payload.memories.length, 1)
  assert.equal(payload.triples.length, 1)

  const target = await openStore(t)
  const summary = await target.store.importAll(payload)
  assert.equal(summary.memories.stored, 1)
  assert.equal(summary.triples.created, 1)
  assert.equal(target.store.size, 1)
  assert.equal(target.store.knowledgeStats().tripleCount, 1)
  assert.equal(target.store.queryEntity('Portable').facts.length, 1)

  const again = await target.store.importAll(payload)
  assert.equal(again.memories.duplicate, 1)
  assert.equal(again.triples.duplicate, 1)
})

test('missing embeddings degrade to keyword search and reindex restores vectors', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const embed = fakeEmbedder()
  const { store } = await openStore(t, { embed })
  embed.fail()
  const stored = await store.store({ content: 'offline keyword zebra note', project: 'offline', topic: 'docs' })
  assert.equal(stored.status, 'stored')
  assert.equal(store.listMemories({ project: 'offline' }).items[0].embedded, 0)

  const keyword = await store.search('zebra', { project: 'offline' })
  assert.equal(keyword.mode, 'keyword')
  assert.equal(keyword.results.length, 1)
  assert.equal(store.status().embedding_error, 'model offline')

  embed.recover()
  const reindexed = await store.reindex()
  assert.equal(reindexed.updated, 1)
  assert.equal(store.listMemories({ project: 'offline' }).items[0].embedded, 1)
  const semantic = await store.search('zebra', { project: 'offline' })
  assert.ok(['semantic', 'mixed'].includes(semantic.mode))
  assert.equal(semantic.results.some(item => item.id === stored.id), true)
})

test('closing and reopening the store keeps persisted memories', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const { dir, store } = await openStore(t)
  await store.store({ content: 'persisted across restart', project: 'restart', timestamp: '2026-04-01T00:00:00.000Z' })
  store.checkpoint()
  store.close()

  const reopened = new MemoryStore({ memoryDir: dir, embed: fakeEmbedder(), logger: silent })
  await reopened.open()
  openStores.push(reopened)
  assert.equal(reopened.size, 1)
  assert.equal(reopened.listMemories({ project: 'restart' }).items[0].content, 'persisted across restart')
  reopened.vacuum()
  assert.equal(reopened.size, 1)
})

function fakeHttpService(overrides = {}) {
  return {
    calls: [],
    async statusSnapshot() { return { state: 'ready', config: {}, models: {}, paths: {}, store: {}, stats: {} } },
    async recentMemoryPreview() { return { text: '', tokens: 0, project: null } },
    async listMemories(options) { this.calls.push(['listMemories', options]); return { items: [], total: 0, limit: options.limit, offset: options.offset } },
    async diaryRead() { return [] },
    async listKnowledgeCommits(input) { this.calls.push(['listKnowledgeCommits', input]); return { commits: [] } },
    async search(query) { return { query, mode: 'semantic', results: [] } },
    async exportAll() { return { version: 1, memories: [] } },
    async updateConfig(patch) { return patch },
    async importAll() { return { memories: { stored: 0 } } },
    async vacuum() { return { status: 'vacuumed' } },
    async reindex() { return { updated: 0 } },
    async warmModels() { return { embedding: 'ready' } },
    modelsStatus() { return { embedding: 'ready' } },
    ...overrides,
  }
}

function mountHttp(service) {
  let handler
  registerMempalaceHttp({
    webServer: { register(route) { handler = route.handler; return () => {} } },
    get: () => ({ requestRejection: () => null }),
  }, service)
  return async request => {
    const req = Readable.from([])
    Object.assign(req, {
      url: `/dsh-mempalace/api${request}`,
      method: 'GET',
      headers: { host: '127.0.0.1:3082', cookie: 'session=ok' },
    })
    let status, text
    await handler(req, { writeHead(code) { status = code }, end(value) { text = value } })
    return { status, data: text ? JSON.parse(text) : null }
  }
}

test('serves the read-only knowledge ledger', async () => {
  const service = fakeHttpService()
  const request = mountHttp(service)
  const response = await request('/knowledge/commits?assetScope=knowledge%3Aconflict%3Avivy&limit=7')
  assert.equal(response.status, 200)
  assert.equal(response.data.ok, true)
  assert.deepEqual(service.calls, [['listKnowledgeCommits', { assetScope: 'knowledge:conflict:vivy', limit: 7 }]])
  const alias = await request('/knowledge/commits?asset_scope=knowledge%3Aconflict%3Avivy')
  assert.equal(alias.status, 200)
  assert.deepEqual(service.calls.at(-1), ['listKnowledgeCommits', { assetScope: 'knowledge:conflict:vivy', limit: 50 }])
})

test('knowledge write routes return the ledger revision', async () => {
  const service = fakeHttpService({
    async addEntity() { return { status: 'created', id: 'ent_alice', revision: 1 } },
    async addTriple() { return { status: 'created', id: 7, revision: 2 } },
    async invalidateTriple() { return { status: 'invalidated', id: 7, revision: 3 } },
    async invalidateFact() { return { status: 'invalidated', id: 7, revision: 4 } },
  })
  let handler
  registerMempalaceHttp({
    webServer: { register(route) { handler = route.handler; return () => {} } },
    get: () => ({ requestRejection: () => null }),
  }, service)
  const post = async (url, body) => {
    const req = Readable.from([JSON.stringify(body)])
    Object.assign(req, {
      url: `/dsh-mempalace/api${url}`,
      method: 'POST',
      headers: { host: '127.0.0.1:3082', cookie: 'session=ok', 'content-type': 'application/json' },
    })
    let status, text
    await handler(req, { writeHead(code) { status = code }, end(value) { text = value } })
    return { status, data: text ? JSON.parse(text) : null }
  }
  assert.equal((await post('/knowledge/entity', { name: 'Alice' })).data.revision, 1)
  assert.equal((await post('/knowledge/triple', { subject: 'Alice', predicate: 'likes', object: 'tea' })).data.revision, 2)
  assert.equal((await post('/knowledge/invalidate', { id: 7 })).data.revision, 3)
  assert.equal((await post('/knowledge/invalidate', { subject: 'Alice', predicate: 'likes', object: 'tea' })).data.revision, 4)
})

test('knowledge writes surface the revision in tools and the panel', () => {
  assert.match(toolsSource, /r\$\{added\.revision\}/)
  assert.match(toolsSource, /r\$\{invalidated\.revision\}/)
  assert.match(clientSource, /saved\.revision/)
  assert.match(serviceSource, /async knowledgeWrite\(/)
})

test('HTTP API enforces loopback, session, origin, JSON and body limits', async t => {
  let handler
  const service = fakeHttpService()
  registerMempalaceHttp({
    webServer: { register(route) { handler = route.handler; return () => {} } },
    get: () => ({ requestRejection: req => (req.headers.cookie ? null : 401) }),
  }, service)

  async function request(url, { method = 'GET', body, raw, auth = true, host = '127.0.0.1:3082', contentType = 'application/json', origin } = {}) {
    const req = Readable.from(raw !== undefined ? [raw] : body !== undefined ? [JSON.stringify(body)] : [])
    Object.assign(req, {
      url: `/dsh-mempalace/api${url}`,
      method,
      headers: {
        host,
        ...(auth ? { cookie: 'session=ok' } : {}),
        ...(body !== undefined || raw !== undefined ? { 'content-type': contentType } : {}),
        ...(origin ? { origin } : {}),
      },
    })
    let status, headers, text
    await handler(req, {
      writeHead(code, values) { status = code; headers = values },
      end(value) { text = value },
    })
    let data = null
    try { data = text ? JSON.parse(text) : null } catch { data = text }
    return { status, headers, data }
  }

  assert.equal((await request('/status')).status, 200)
  assert.equal((await request('/status', { host: 'example.com' })).data.code, 'HOST_REJECTED')
  assert.equal((await request('/status', { auth: false })).status, 401)
  assert.equal((await request('/status', { host: 'example.com' })).status, 403)
  assert.equal((await request('/status', { host: 'localhost:3082' })).status, 200)
  assert.equal((await request('/recent-memory')).status, 200)
  assert.equal((await request('/wakeup')).status, 404)

  const paged = await request('/memories?limit=7&offset=3&sort=oldest')
  assert.equal(paged.status, 200)
  assert.deepEqual(service.calls.at(-1)[1], { project: undefined, topic: undefined, source: undefined, q: undefined, limit: 7, offset: 3, sort: 'oldest' })

  const searched = await request('/search', { method: 'POST', body: { query: 'x' } })
  assert.equal(searched.status, 200)
  assert.equal(searched.data.ok, true)
  assert.equal((await request('/search', { method: 'POST', body: { query: 'x' }, origin: 'https://example.com' })).status, 403)
  assert.equal((await request('/search', { method: 'POST', body: { query: 'x' }, contentType: 'text/plain' })).status, 415)
  assert.equal((await request('/search', { method: 'POST', raw: '{broken' })).status, 400)
  assert.equal((await request('/search', { method: 'POST', raw: 'x'.repeat(600 * 1024) })).status, 413)

  assert.equal((await request('/memories', { method: 'POST', body: { content: 'x' } })).status, 404)
  assert.equal((await request('/memories/delete', { method: 'POST', body: { id: 'mem_1' } })).status, 404)
  assert.equal((await request('/diary', { method: 'POST', body: { agent_name: 'agent', entry: 'x' } })).status, 404)
  const diary = await request('/diary?agent_name=agent&last_n=3')
  assert.equal(diary.status, 200)
  assert.deepEqual(diary.data.entries, [])
  assert.equal((await request('/unknown')).status, 404)

  const exported = await request('/export')
  assert.equal(exported.status, 200)
  assert.match(exported.headers['content-disposition'], /^attachment; filename="mempalace-/)

  const failing = fakeHttpService({
    async search() {
      throw Object.assign(new Error('native dependencies missing'), { code: 'MEMPALACE_UNAVAILABLE', hint: 'run setup' })
    },
  })
  let failingHandler
  registerMempalaceHttp({
    webServer: { register(route) { failingHandler = route.handler; return () => {} } },
    get: () => ({ requestRejection: () => null }),
  }, failing)
  const req = Readable.from([JSON.stringify({ query: 'x' })])
  Object.assign(req, { url: '/dsh-mempalace/api/search', method: 'POST', headers: { host: '127.0.0.1:3082', 'content-type': 'application/json' } })
  let status, text
  await failingHandler(req, { writeHead(code) { status = code }, end(value) { text = value } })
  assert.equal(status, 503)
  assert.deepEqual(JSON.parse(text), {
    ok: false,
    code: 'MEMPALACE_UNAVAILABLE',
    error: 'native dependencies missing',
    hint: 'run setup',
  })
})

function settle() {
  return new Promise(resolve => setImmediate(resolve))
}

test('embedding service never blocks storage on a cold model load', async () => {
  let release
  const pending = new Promise(resolve => {
    release = () => resolve(async text => ({ data: featureVector(text) }))
  })
  const service = new EmbeddingService({
    modelName: 'fake/embedding',
    topicModel: '',
    loadTimeoutMs: 5_000,
    createPipeline: () => pending,
    logger: silent,
  })
  try {
    await assert.rejects(service.embedIfReady('hello'), /后台加载/)
    assert.equal(service.status().embedding, 'loading')
    release()
    await settle()
    assert.equal(service.status().embedding, 'ready')
    const vector = await service.embedIfReady('hello')
    assert.equal(vector.length, EMBEDDING_DIM)
  } finally {
    await service.dispose()
  }
})

test('topic inference degrades while loading and recovers once ready', async () => {
  const service = new EmbeddingService({
    modelName: 'fake/embedding',
    topicModel: 'fake/topic',
    loadTimeoutMs: 5_000,
    createPipeline: async () => async () => [{ generated_text: ' Database Design ' }],
    logger: silent,
  })
  try {
    await assert.rejects(service.inferTopicIfReady('create a schema'), /后台加载/)
    for (let attempt = 0; attempt < 20 && service.status().topic !== 'ready'; attempt += 1) await settle()
    assert.equal(service.status().topic, 'ready')
    assert.equal(await service.inferTopicIfReady('create a schema'), 'database-design')
  } finally {
    await service.dispose()
  }
})

test('explicit warmup is bounded by the configured load timeout', async () => {
  const service = new EmbeddingService({
    modelName: 'fake/embedding',
    topicModel: '',
    loadTimeoutMs: 25,
    createPipeline: () => new Promise(() => {}),
    logger: silent,
  })
  const started = Date.now()
  try {
    await assert.rejects(service.warmup(), /超时/)
    assert.ok(Date.now() - started < 2_000)
    assert.equal(service.status().embedding, 'error')
  } finally {
    await service.dispose()
  }
})

// ── DV-MEM-006：14 个记忆工具合并为 4 个（action 分派）──────────────────────
// 目标不是省 token，而是消掉「14 个长得很像的工具」之间的选择歧义。
// 这组测试钉死：每个 action 都真的分派到对应的 service 方法，
// 且未知 action 一律报错（不静默成功）。

test('memory_browse dispatches every action to its own service call', async () => {
  const calls = []
  const service = {
    getSessionProject: () => 'demo',
    statusSnapshot: async () => { calls.push('statusSnapshot'); return { state: 'ready', stats: { total: 3, storageSizeKb: 1, sessions: 1, projects: {} }, store: {}, models: { embedding: 'x' }, fts: { enabled: true }, config: {} } },
    taxonomy: async () => { calls.push('taxonomy'); return [] },
    rooms: async () => { calls.push('rooms'); return [] },
    palace: async () => { calls.push('palace'); return { nodes: [], edges: [] } },
    tunnel: async () => { calls.push('tunnel'); return [] },
    checkDuplicate: async () => { calls.push('checkDuplicate'); return { isDuplicate: false } },
    knowledgeStats: async () => ({ entityCount: 0, tripleCount: 0, activeTriples: 0 }),
  }
  const browse = createTools(service).find(tool => tool.name === 'memory_browse')
  await browse.execute({ action: 'status' }, {})
  await browse.execute({ action: 'taxonomy' }, {})
  await browse.execute({ action: 'rooms' }, {})
  await browse.execute({ action: 'graph' }, {})
  await browse.execute({ action: 'tunnel', topic: 't', project_a: 'a', project_b: 'b' }, {})
  await browse.execute({ action: 'duplicate', content: 'x' }, {})
  // status 内部也会读一次 palace()（用于统计隧道数），所以 palace 出现两次。
  assert.deepEqual(calls, ['statusSnapshot', 'palace', 'taxonomy', 'rooms', 'palace', 'tunnel', 'checkDuplicate'])
})

test('memory_fact dispatches every action and never swallows an unknown one', async () => {
  const calls = []
  const service = {
    addTriple: async () => { calls.push('addTriple'); return { id: 1, revision: 1 } },
    queryEntity: async () => { calls.push('queryEntity'); return { entity: { name: 'Alice', type: 'person' }, facts: [] } },
    invalidateFact: async () => { calls.push('invalidateFact'); return { id: 2, revision: 2 } },
    timeline: async () => { calls.push('timeline'); return [] },
    knowledgeStats: async () => { calls.push('knowledgeStats'); return { entityCount: 0, tripleCount: 0, activeTriples: 0, entityTypes: {}, predicates: {} } },
  }
  const fact = createTools(service).find(tool => tool.name === 'memory_fact')
  await fact.execute({ action: 'add', subject: 'a', predicate: 'b', object: 'c' }, {})
  await fact.execute({ action: 'query', entity: 'Alice' }, {})
  await fact.execute({ action: 'invalidate', subject: 'a', predicate: 'b', object: 'c' }, {})
  await fact.execute({ action: 'timeline' }, {})
  await fact.execute({ action: 'status' }, {})
  assert.deepEqual(calls, ['addTriple', 'queryEntity', 'invalidateFact', 'timeline', 'knowledgeStats'])

  // 未知 action 必须报错，且带上可用候选——静默成功会让模型以为写成功了。
  await assert.rejects(fact.execute({ action: 'delete' }, {}), /unknown action "delete".*add, query, invalidate, timeline, status/)
  await assert.rejects(
    createTools(service).find(tool => tool.name === 'memory_browse').execute({ action: 'memory_recall' }, {}),
    /unknown action "memory_recall"/,
    'old tool names must not be accepted as actions',
  )
})

test('the merged surface keeps every capability the retired tools had', () => {
  const service = {
    getSessionProject: () => 'demo',
    search: async () => ({ mode: 'semantic', results: [] }),
    recall: async () => ({ results: [] }),
    statusSnapshot: async () => ({ state: 'ready', stats: { total: 0, storageSizeKb: 0, sessions: 0, projects: {} }, store: {}, models: {}, fts: {}, config: {} }),
    taxonomy: async () => [], rooms: async () => [], palace: async () => ({ nodes: [], edges: [] }),
    tunnel: async () => [], checkDuplicate: async () => ({ isDuplicate: false }),
    addTriple: async () => ({ id: 1, revision: 1 }),
    queryEntity: async () => ({ entity: null, facts: [] }),
    invalidateFact: async () => ({ id: 1, revision: 2 }),
    timeline: async () => [],
    knowledgeStats: async () => ({ entityCount: 0, tripleCount: 0, activeTriples: 0, entityTypes: {}, predicates: {} }),
    diaryRead: async () => [],
  }
  const defs = createTools(service)
  const actions = new Set(defs.flatMap(tool => tool.parameters.properties?.action?.enum ?? []))
  // 老 14 个工具对应的能力，一个都不能丢。
  for (const capability of ['search', 'recall', 'status', 'taxonomy', 'rooms', 'graph',
    'tunnel', 'duplicate', 'add', 'query', 'invalidate', 'timeline']) {
    assert.ok(actions.has(capability), `capability "${capability}" disappeared in the merge`)
  }
  // 老工具名不得再作为工具出现。
  for (const retired of ['memory_recall', 'memory_graph', 'memory_tunnel', 'memory_taxonomy',
    'memory_list_rooms', 'memory_check_duplicate', 'knowledge_add', 'knowledge_query',
    'knowledge_status', 'knowledge_invalidate', 'knowledge_timeline', 'memory_diary_read']) {
    assert.ok(!defs.some(tool => tool.name === retired), `${retired} should be merged, not kept`)
  }
})

test('a store built without a sensitive detector still classifies secrets', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Found in round 57: the default was `() => false`, so forgetting the option silently meant
  // "nothing is sensitive" and a stored key came back through search. Safety defaults fail closed.
  const dir = resolve('.artifacts/test-tmp', `mempalace-default-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const store = new MemoryStore({
    memoryDir: dir,
    embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    logger: silent,
    embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })
  await store.store({ content: '密钥 sk-proj-abcdefghijklmnopqrstuvwxyz123，勿外传', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9 })
  assert.equal(store.db.prepare('SELECT sensitive FROM memories LIMIT 1').get().sensitive, 1, '缺省也要标为敏感')
  const guarded = await store.search('密钥', { n_results: 5, excludeSensitive: true })
  assert.equal(guarded.results.length, 0, '缺省时也不该搜出密钥')
})

test('a detector that throws is treated as sensitive, not as safe', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Found in round 58: `catch { return 0 }` meant a detector bug let that row through every
  // filter — exactly the case the gate exists for.
  const dir = resolve('.artifacts/test-tmp', `mempalace-flag-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const warnings = []
  const flaky = text => {
    if (String(text).includes('BOOM')) throw new Error('detector bug')
    return isSensitiveText(text)
  }
  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: flaky, logger: { warn: message => warnings.push(String(message)) }, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })
  await store.store({ content: '密钥 sk-proj-abcdefghijklmnopqrstuvwxyz123 BOOM', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  assert.equal(store.db.prepare('SELECT sensitive FROM memories LIMIT 1').get().sensitive, 1, '检测失败时按敏感处理')
  const guarded = await store.search('密钥', { n_results: 5, excludeSensitive: true })
  assert.equal(guarded.results.length, 0, '检测失败时也不该被搜出')
  assert.ok(warnings.some(message => /敏感检测失败/.test(message)), '失败要留日志')
})

test('every read surface agrees about sensitive rows', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Rounds 25/52: `search` had four candidate queries and only three selected `sensitive`, and
  // the recent-memory preview did not filter at all. Both leaked a stored key.
  const dir = resolve('.artifacts/test-tmp', `mempalace-secret-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })
  await store.store({ content: '密钥 sk-proj-abcdefghijklmnopqrstuvwxyz123，勿外传', project: 'qq', topic: '密钥', timestamp: '2026-11-01T00:00:00.000Z', importance: 1 })
  await store.store({ content: '普通记忆：记忆卡四个工具', project: 'qq', topic: '记忆卡', timestamp: '2026-11-02T00:00:00.000Z', importance: 0.5 })

  // Every query shape, not just the one that happens to exercise one branch.
  for (const query of ['密钥', '带密钥', '密钥是', 'sk-proj', '勿外传']) {
    const guarded = await store.search(query, { n_results: 5, excludeSensitive: true })
    assert.equal(guarded.results.some(row => String(row.text ?? '').includes('sk-proj')), false, `查询「${query}」不该返回密钥`)
  }
  const recalled = await store.recallRanked('密钥', { topK: 5, minScore: 0, minCoverage: 0, allowVector: false })
  assert.equal(recalled.results.some(row => String(row.text ?? '').includes('sk-proj')), false, 'recall 不该返回密钥')

  const preview = store.wakeup({ max_tokens: 8000 })
  assert.doesNotMatch(String(preview.text ?? ''), /sk-proj/, '预览不能出现密钥')
  assert.match(String(preview.text ?? ''), /四个工具/, '普通记忆仍应出现在预览里')

  // Chunked bodies must not smuggle the flag away, and the tunnel path must filter too.
  const long = Array.from({ length: 120 }, (_, index) => `第${index}段：共享话题正文，足够长以触发分块。`).join('\n')
  await store.store({ content: long, project: 'a', topic: 'shared', timestamp: '2026-11-03T00:00:00.000Z' })
  await store.store({ content: '密钥 sk-proj-abcdefghijklmnopqrstuvwxyz123 关于 shared', project: 'b', topic: 'shared', timestamp: '2026-11-04T00:00:00.000Z' })
  const tunnel = store.traverseTunnel('shared', 'a', 'b', 20)
  assert.equal(tunnel.some(entry => String(entry.text ?? '').includes('sk-proj')), false, 'tunnel 不该返回密钥')
  const parents = new Set(tunnel.map(entry => entry.parent_id ?? entry.id))
  assert.equal(tunnel.length, parents.size, 'tunnel 应按 parent_id 折叠分块')
})

test('the export is a complete backup, and never a sanitised one', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Round 55: an export that dropped sensitive rows would look safer and lose data on restore.
  const base = resolve('.artifacts/test-tmp', `mempalace-exp-${process.pid}-${Date.now()}`)
  mkdirSync(base, { recursive: true })
  t.after(() => { rmSync(base, { recursive: true, force: true }) })
  const openAt = async name => {
    const dir = join(base, name)
    const store = new MemoryStore({
      memoryDir: dir, embed: async () => null,
      space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
      sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
    })
    await store.open()
    t.after(() => { try { store.close() } catch { /* already closed */ } })
    return store
  }
  const source = await openAt('a')
  const long = Array.from({ length: 120 }, (_, index) => `第${index}段：足够长的正文用于触发分块。`).join('\n')
  await source.store({ content: long, project: 'qq', topic: 'A', timestamp: '2026-11-01T00:00:00.000Z' })
  await source.store({ content: '密钥 sk-proj-abcdefghijklmnopqrstuvwxyz123', project: 'qq', topic: 'B', timestamp: '2026-11-02T00:00:00.000Z' })

  const dump = await source.exportAll()
  assert.equal(dump.memories.length, source.countAll(), '导出必须逐行完整')
  assert.ok(dump.memories.some(row => row.sensitive === 1), '备份必须包含敏感行')
  assert.ok(dump.memories.some(row => row.parent_id !== null), '备份必须包含分块的父子关系')

  const target = await openAt('b')
  await target.importAll(dump)
  assert.equal(target.countAll(), source.countAll())
  assert.equal(target.db.prepare('SELECT sensitive FROM memories WHERE content LIKE ?').get('%sk-proj%').sensitive, 1, '敏感标记要跟着走')
  const guarded = await target.search('密钥', { n_results: 5, excludeSensitive: true })
  assert.equal(guarded.results.length, 0, '导入后密钥仍应搜不到')
})

test('taxonomy and rooms count memories, not chunks, and expose both', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Rounds 53/54: a long memory occupies several rows, so counting rows reported one memory as
  // seven under a bare "N memories" label.
  const dir = resolve('.artifacts/test-tmp', `mempalace-tax-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })
  const long = Array.from({ length: 120 }, (_, index) => `第${index}段：这是一段足够长的正文，用于触发分块逻辑。`).join('\n')
  await store.store({ content: long, project: 'qq', topic: 'A', timestamp: '2026-11-01T00:00:00.000Z' })
  await store.store({ content: '短记忆一', project: 'qq', topic: 'A', timestamp: '2026-11-02T00:00:00.000Z' })

  const rows = store.countAll()
  assert.ok(rows > 2, `长记忆应分块，实际 ${rows} 行`)
  const taxonomy = store.getTaxonomy()
  assert.equal(taxonomy[0].total, 2, 'taxonomy 按独立记忆计数')
  assert.equal(taxonomy[0].chunks, rows, 'taxonomy 同时报告物理行数')
  const room = store.listRooms().find(entry => entry.topic === 'A')
  assert.equal(room.count, 2, 'rooms 也按记忆计数')
  assert.equal(room.chunks, rows, 'rooms 同样报告行数')
  assert.equal(room.count, taxonomy[0].topics[0].count, 'rooms 与 taxonomy 必须说同一个数')
  // computeStats keeps its documented meaning (rows) — the panel labels it 「含分块」.
  assert.equal(store.computeStats().total, rows)
})

test('search collapses a chunked memory the same way recall does', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Round 51: `search` returned every chunk, so one long memory showed up as three results.
  const dir = resolve('.artifacts/test-tmp', `mempalace-collapse-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })
  const body = Array.from({ length: 60 }, (_, index) => `第${index}段：这是一段会被切开的正文，讨论记忆卡召回。`).join('\n')
  await store.store({ content: body, project: 'qq', topic: '长文', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9 })
  assert.ok(store.db.prepare('SELECT COUNT(*) AS cnt FROM memories').get().cnt > 1, '长记忆应落成多行')

  const recalled = await store.recallRanked('记忆卡召回', { topK: 5, minScore: 0.4, minCoverage: 0.35, allowVector: false })
  const searched = await store.search('记忆卡召回', { n_results: 5 })
  assert.equal(recalled.count, 1, 'recall 折叠成一条')
  assert.equal(searched.results.length, 1, 'search 也要折叠成一条')

  // Collapsing must still fill the page when several distinct memories are chunked.
  for (let index = 0; index < 3; index += 1) {
    const more = Array.from({ length: 50 }, (_, k) => `第${k}段：记忆 ${index} 的另一个方面，同样关于记忆卡召回。`).join('\n')
    await store.store({ content: more, project: 'qq', topic: `t${index}`, timestamp: `2026-11-0${index + 2}T00:00:00.000Z` })
  }
  const four = await store.search('记忆卡召回', { n_results: 4 })
  assert.equal(four.results.length, 4, '折叠后仍应填满请求的条数')
  assert.equal(new Set(four.results.map(row => row.parent_id ?? row.id)).size, 4, '四条结果必须是四条不同记忆')
})

test('one-character and duplicate queries behave like substring lookups', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Rounds 50/55: a single Han character produced one bigram that never occurs inside the body,
  // so coverage measured 0 and recall dropped the row while `search` returned it.
  const dir = resolve('.artifacts/test-tmp', `mempalace-char-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })
  await store.store({ content: '记忆卡要装四个工具', project: 'qq', topic: '记忆卡', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9 })

  const hit = await store.recallRanked('卡', { topK: 4, minScore: 0.4, minCoverage: 0.35, allowVector: false })
  assert.ok(hit.count > 0, '单字查询应命中包含它的记忆')
  assert.match(hit.results[0].text, /卡/)
  const miss = await store.recallRanked('鹰', { topK: 4, minScore: 0.4, minCoverage: 0.35, allowVector: false })
  assert.equal(miss.count, 0, '不含该字的记忆不该命中')
  const searched = await store.search('卡', { n_results: 4 })
  assert.equal(hit.count > 0, searched.results.length > 0, '两条路径对同一查询应一致')

  // A chunk of a stored body is a duplicate of itself.
  const chunk = store.db.prepare('SELECT content FROM memories LIMIT 1').get().content
  const duplicate = await store.checkDuplicate(chunk)
  assert.equal(duplicate.isDuplicate, true, '相同正文应被判为重复')
  assert.equal(duplicate.hashMatch, true)
})

test('an unreadable backup directory never looks like "no backups"', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Round 43: `listBackups` returned `{backups: []}` for any readdirSync failure, so a permission
  // error rendered as 「还没有备份」 — the one message this screen must never get wrong.
  const dir = resolve('.artifacts/test-tmp', `mempalace-backups-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  const backupsDir = join(dir, 'backups')
  t.after(() => {
    try { chmodSync(backupsDir, 0o700) } catch { /* never created */ }
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* best effort */ }
  })
  const service = new MempalaceService({ stateDir: dir, home: dir, config: resolveConfig({}, {}), logger: silent })
  await service.ready()
  t.after(() => { void service.dispose() })

  const empty = await service.listBackups()
  assert.deepEqual(empty.backups, [])
  assert.equal(empty.error, undefined, '目录不存在不算错误')

  await service.backup()
  const filled = await service.listBackups()
  assert.equal(filled.backups.length, 1)
  assert.equal(filled.error, undefined)

  chmodSync(backupsDir, 0o000)
  const denied = await service.listBackups()
  assert.equal(denied.backups.length, 0)
  assert.ok(denied.error, '读不了目录必须报错')
  assert.match(denied.error, /无法读取备份目录/)
  assert.match(String(denied.hint), /仍然存在|权限/)

  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
  assert.match(client, /backups\.error/, '面板必须区分「读不了」与「没有」')
  assert.match(readFileSync(join(pluginDir, 'src/service.mjs'), 'utf8'), /备份可能仍然存在，不要据此清空目录/)
})

test('the export directory is documented and the file is importable', async t => {
  // Round 48: `/mempalace export` wrote `exports/` with no mention in the data layout.
  const readme = readFileSync(join(pluginDir, 'README.md'), 'utf8')
  assert.match(readme, /exports\/\s+`\/mempalace export`/, 'README 数据目录要列出 exports/')
  assert.match(readme, /不自动清理/, '要说明文件会累积')
  assert.match(readme, /memories\.jsonl\s+旧版/, '数据目录要列出 memories.jsonl')
  for (const entry of ['memories.db', 'config.json', 'migration.json', 'archive/', 'runtime.json', 'models/', 'backups/']) {
    assert.ok(readme.includes(entry), `数据目录缺少 ${entry}`)
  }
  const commands = readFileSync(join(pluginDir, 'src/commands.mjs'), 'utf8')
  assert.match(commands, /不会自动清理/, '命令输出也要提醒')
  assert.match(commands, /mode: 0o600/, '导出文件 0600')
})

test('"cannot determine our subject" is a different code from "your subject is not ours"', async t => {
  // Round 44: `#localSubject()` can only fail as "unresolved", but it reused the MISMATCH code
  // that `archive.mjs` raises from an actual comparison. One means "fix this machine", the other
  // "fix your request" — a caller cannot act on a code that conflates them.
  const dir = resolve('.artifacts/test-tmp', `mempalace-subject-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const service = new MempalaceService({
    stateDir: dir, home: dir, config: resolveConfig({}, {}), logger: silent,
    subject: async () => null,
  })
  await service.ready()
  t.after(() => { void service.dispose() })

  await assert.rejects(
    () => service.knowledgeCommit({ op: { op: 'upsert_triple', subject: 'a', predicate: 'b', object: 'c', confidence: 1, project: 'g' }, commitKey: 's-1' }),
    error => {
      assert.equal(error.code, 'MEMPALACE_KNOWLEDGE_SUBJECT_UNRESOLVED', '读不到本地 subject 要用 UNRESOLVED')
      assert.match(String(error.message), /无法确定/)
      assert.match(String(error.hint), /DSH_SUBJECT_ID|dsh-superagent/)
      return true
    },
  )

  const serviceSrc = readFileSync(join(pluginDir, 'src/service.mjs'), 'utf8')
  assert.match(serviceSrc, /MEMPALACE_ARCHIVE_SUBJECT_UNRESOLVED/, '归档也要用 UNRESOLVED')
  assert.doesNotMatch(serviceSrc, /#localSubject\('MEMPALACE_ARCHIVE_SUBJECT_MISMATCH'/)
  const envelope = readFileSync(join(pluginDir, 'src/archive.mjs'), 'utf8')
  assert.match(envelope, /MEMPALACE_ARCHIVE_SUBJECT_MISMATCH/, '真正的主体不匹配仍用 MISMATCH')
  assert.match(envelope, /body\.subject_id !== subjectId/, 'MISMATCH 必须来自实际比较')
})

test('the shared subject error carries its hint into the message', async () => {
  // Round 47: round 37 established that the tool path renders only `Error: ${message}`, so a
  // hint kept as a sibling property never reaches the caller. The shared subject error still
  // had the old shape.
  const { SubjectUnavailableError } = await import(join(pluginDir, '..', '_shared', 'subject.mjs'))
  const error = new SubjectUnavailableError()
  assert.equal(error.code, 'SUBJECT_UNAVAILABLE')
  assert.ok(error.hint, '属性仍要保留（HTTP/IPC 消费方读结构化字段）')
  assert.ok(String(error.message).includes(error.hint), 'hint 必须在 message 里')
  const custom = new SubjectUnavailableError('主体不可用', '设置 DSH_SUBJECT_ID 后重试')
  assert.match(custom.message, /设置 DSH_SUBJECT_ID 后重试/)
})

test('warmup advertises the background reindex it triggers', async () => {
  // Round 39: `warmModels()` fires `void this.reindex()` on ready. Measured at ~1.2s for 200
  // rows, so it is a real side effect. The panel and README must say so, or the user sees
  // unexplained CPU/IO after warming.
  const service = readFileSync(join(pluginDir, 'src/service.mjs'), 'utf8')
  assert.match(service, /void this\.reindex\(\)/, 'warmup 确实会触发后台 reindex')
  assert.match(readFileSync(join(pluginDir, 'README.md'), 'utf8'), /reindex/, 'README 要交代这一副作用')
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
  assert.match(client, /reindex|重建索引/, '面板也要交代')
})

test('an idle data layer is "preparing", not "unavailable"', async () => {
  // Round 40: the panel treated `idle` as danger 「数据层不可用」, which is wrong — idle means the
  // layer is still warming. Only `degraded`/`error` mean something is actually broken.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
  assert.match(client, /准备中/, 'idle 要说「准备中」')
  const idleBranch = client.slice(client.indexOf('idle'), client.indexOf('idle') + 400)
  assert.doesNotMatch(idleBranch, /不可用/, 'idle 不能说「不可用」')
})

test('the LIKE fallback branch also filters sensitive rows', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Round 62: `#searchLike` (reached when no FTS route and no two-char run matches, e.g. a lone
  // ASCII letter) selected `sensitive` but never put it on the returned object, so every row from
  // that branch looked non-sensitive and `dropSensitive` passed it through. Round 52 fixed the
  // SELECT lists and missed this mapper.
  const dir = resolve('.artifacts/test-tmp', `mempalace-likefb-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })

  // A body that starts with a lone ASCII letter, so the fallback has something to match.
  await store.store({ content: 'x 密钥 sk-proj-abcdefghijklmnopqrstuvwxyz123 勿外传', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9 })
  await store.store({ content: 'x 普通记忆：记忆卡四个工具', project: 'qq', topic: 't', timestamp: '2026-11-02T00:00:00.000Z', importance: 0.5 })

  const guarded = await store.search('x', { n_results: 5, excludeSensitive: true })
  assert.equal(guarded.results.some(row => String(row.text ?? '').includes('sk-proj')), false, 'LIKE 兜底分支不该返回密钥')
  assert.ok(guarded.results.some(row => String(row.text ?? '').includes('四个工具')), '普通记忆仍应搜到')

  // Every returned row must expose the flag — that is what makes filtering possible at all.
  for (const row of guarded.results) {
    assert.equal(typeof row.sensitive, 'boolean', `${row.id} 没有暴露 sensitive`)
  }
  // Without the guard, the sensitive row is still reachable (the data is there, just filtered).
  const unguarded = await store.search('x', { n_results: 5, excludeSensitive: false })
  assert.ok(unguarded.results.some(row => String(row.text ?? '').includes('sk-proj')), '不设防时应能取到（说明过滤而非丢失）')
})

test('recall() filters sensitive rows, and the panel listing marks them', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Round 63 found the sixth distinct leak: `recall()` (the `memory_browse action:"recall"` path)
  // never selected or filtered `sensitive`, so a model could read a stored key through the tool
  // surface. `listMemories` (the panel's own archive view) is the one place content is returned
  // on purpose — browsing is explicit — so there the flag must travel instead.
  const dir = resolve('.artifacts/test-tmp', `mempalace-recall-leak-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })
  await store.store({ content: '密钥 sk-proj-abcdefghijklmnopqrstuvwxyz123，勿外传', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z', importance: 1 })
  await store.store({ content: '普通记忆：记忆卡四个工具', project: 'qq', topic: 't', timestamp: '2026-11-02T00:00:00.000Z', importance: 0.5 })

  // Model-facing: must be filtered.
  const recalled = store.recall({ n_results: 10 })
  assert.equal(recalled.results.some(row => String(row.text ?? '').includes('sk-proj')), false, 'recall 不该返回密钥')
  assert.ok(recalled.results.some(row => String(row.text ?? '').includes('四个工具')), '普通记忆仍应返回')
  for (const row of recalled.results) assert.equal(typeof row.sensitive, 'boolean', '每行都要暴露 sensitive')

  // Panel-facing: content is returned, but flagged.
  const listed = store.listMemories({ limit: 10 })
  const secret = listed.items.find(item => String(item.content ?? '').includes('sk-proj'))
  assert.ok(secret, '面板浏览仍应返回内容（用户主动查看）')
  assert.equal(secret.sensitive, 1, '敏感行必须带标记，否则界面无法提示')

  // The tool surface uses service.recall — confirm it is filtered end to end.
  const service = new MempalaceService({ stateDir: dir, home: dir, config: resolveConfig({}, {}), logger: silent })
  await service.ready()
  t.after(() => { void service.dispose() })
  const viaService = await service.recall({ n_results: 10 })
  assert.equal(viaService.results.some(row => String(row.text ?? '').includes('sk-proj')), false, 'service.recall 也不该泄漏')
})

test('the diary reader applies the same rule as recall', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Round 64: `diaryRead` listed its columns explicitly and omitted both the flag and the
  // filter, so a flagged diary entry reached the model through `memory_diary`. Eighth distinct
  // entry able to return a sensitive body.
  const dir = resolve('.artifacts/test-tmp', `mempalace-diary-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })
  await store.store({ content: '普通日记：今天天气不错', project: 'diary-agent', topic: '日记', source: 'diary', timestamp: '2026-11-01T00:00:00.000Z' })
  await store.store({ content: '密钥 sk-proj-abcdefghijklmnopqrstuvwxyz123 记一笔', project: 'diary-agent', topic: '日记', source: 'diary', timestamp: '2026-11-02T00:00:00.000Z' })

  const rows = store.diaryRead({ agent_name: 'agent', last_n: 10 })
  assert.equal(rows.some(row => String(row.text).includes('sk-proj')), false, '日记读取不该返回密钥')
  assert.ok(rows.some(row => String(row.text).includes('天气不错')), '普通日记仍应返回')
  for (const row of rows) assert.equal(typeof row.sensitive, 'boolean', '每行都要暴露 sensitive')

  // The tool path uses service.diaryRead — confirm end to end.
  const service = new MempalaceService({ stateDir: dir, home: dir, config: resolveConfig({}, {}), logger: silent })
  await service.ready()
  t.after(() => { void service.dispose() })
  const viaService = await service.diaryRead({ agent_name: 'agent', last_n: 10 })
  assert.equal(viaService.some(row => String(row.text).includes('sk-proj')), false, 'service.diaryRead 也不该泄漏')
})

test('every model-facing listing collapses a chunked memory', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Round 65: `recall()` returned all four chunks of one long memory, so the model saw the same
  // memory as four near-identical results. `search`, `recallRanked` and `tunnel` already
  // collapsed; `listMemories` does not, on purpose — the panel's storage view labels each chunk
  // 「分块 N」 instead of hiding them.
  const dir = resolve('.artifacts/test-tmp', `mempalace-collapse-all-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })
  const long = Array.from({ length: 120 }, (_, index) => `第${index}段：共享话题的正文，足够长以触发分块。`).join('\n')
  await store.store({ content: long, project: 'a', topic: 'shared', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9 })
  await store.store({ content: '短记忆：共享话题', project: 'b', topic: 'shared', timestamp: '2026-11-02T00:00:00.000Z' })
  const chunkRows = store.db.prepare('SELECT COUNT(*) AS cnt FROM memories WHERE parent_id IS NOT NULL').get().cnt
  assert.ok(chunkRows > 1, `长记忆应分块，实际 ${chunkRows}`)

  const listings = {
    search: (await store.search('共享话题', { n_results: 20 })).results,
    recallRanked: (await store.recallRanked('共享话题', { topK: 20, minScore: 0, minCoverage: 0, allowVector: false })).results,
    recall: store.recall({ n_results: 20 }).results,
    tunnel: store.traverseTunnel('shared', 'a', 'b', 20),
  }
  for (const [name, list] of Object.entries(listings)) {
    const groups = new Set(list.map(row => row.parent_id ?? row.id))
    assert.equal(list.length, groups.size, `${name} 不该把同一个记忆的多个分块当作多条`)
    assert.ok(list.length >= 2, `${name} 应返回两条不同记忆，实际 ${list.length}`)
  }

  // The panel's storage view keeps the chunks and labels them — that is the other half of the rule.
  const storage = store.listMemories({ limit: 50 }).items
  assert.ok(storage.length > 2, '面板浏览应保留分块行')
  assert.ok(storage.some(item => item.parent_id !== null), '分块行要能被识别（面板据此显示「分块 N」）')
})

test('every HTTP gate rejects on its own with a named code', async t => {
  // http.mjs has five gates: HOST_REJECTED, ORIGIN_REJECTED, AUTH_UNAVAILABLE, AUTH_REJECTED,
  // JSON_REQUIRED. The existing test tripped host and auth but never asserted the other three by
  // code, so losing any of them would have stayed green.
  const setup = connection => {
    let handler
    registerMempalaceHttp({
      webServer: { register(route) { handler = route.handler; return () => {} } },
      get: () => connection,
    }, fakeHttpService())
    return async (url, { method = 'GET', body, auth = true, host = '127.0.0.1:3082', contentType = 'application/json', origin } = {}) => {
      const req = Readable.from(body !== undefined ? [JSON.stringify(body)] : [])
      Object.assign(req, {
        url: `/dsh-mempalace/api${url}`,
        method,
        headers: {
          host,
          ...(auth ? { cookie: 'session=ok' } : {}),
          ...(body !== undefined ? { 'content-type': contentType } : {}),
          ...(origin ? { origin } : {}),
        },
      })
      let status, text
      await handler(req, { writeHead(code) { status = code }, end(value) { text = value } })
      let data = null
      try { data = text ? JSON.parse(text) : null } catch { data = text }
      return { status, data }
    }
  }

  const request = setup({ requestRejection: req => (req.headers.cookie ? null : 401) })
  assert.equal((await request('/status')).status, 200, '基线应通过')

  // GATE 1: host not loopback.
  const host = await request('/status', { host: 'example.com' })
  assert.equal(host.data.code, 'HOST_REJECTED')
  assert.equal(host.status, 403)

  // GATE 2: cross-site origin on a non-GET request.
  const origin = await request('/search', { method: 'POST', body: { query: 'x' }, origin: 'https://evil.example' })
  assert.equal(origin.data.code, 'ORIGIN_REJECTED', '跨站 origin 必须被拒')
  assert.equal(origin.status, 403)

  // A same-origin POST still passes (the gate must not block legitimate calls).
  const sameOrigin = await request('/search', { method: 'POST', body: { query: 'x' }, origin: 'http://127.0.0.1:3082' })
  assert.equal(sameOrigin.data?.code, undefined, '同源请求不该被 origin 门拦')

  // GATE 3: no connection service at all -> auth unavailable, not a crash.
  const noConn = setup(undefined)
  const unavailable = await noConn('/status')
  assert.equal(unavailable.data.code, 'AUTH_UNAVAILABLE')
  assert.equal(unavailable.status, 503)

  // GATE 4: connection present but the session is rejected.
  const rejected = await request('/status', { auth: false })
  assert.equal(rejected.data.code, 'AUTH_REJECTED')
  assert.equal(rejected.status, 401)

  // GATE 5: POST without a JSON content type.
  const notJson = await request('/search', { method: 'POST', body: { query: 'x' }, contentType: 'text/plain' })
  assert.equal(notJson.data.code, 'JSON_REQUIRED')
  assert.equal(notJson.status, 415)
})

test('an upstream failure is a 5xx, not a 400 telling the caller to fix its request', async t => {
  // Round 76: `errorStatus` fell through to 400 for everything, so a failed vector-table
  // creation or an unreachable embedding endpoint answered "your request is wrong". The
  // distinction matters: 4xx says fix the call, 5xx says retry later.
  const statusFor = async code => {
    let handler
    registerMempalaceHttp({
      webServer: { register(route) { handler = route.handler; return () => {} } },
      get: () => ({ requestRejection: () => null }),
    }, { statusSnapshot: async () => { throw Object.assign(new Error('boom'), { code }) } })
    const req = Readable.from([])
    Object.assign(req, { url: '/dsh-mempalace/api/status', method: 'GET', headers: { host: '127.0.0.1:3082' } })
    let status, text
    await handler(req, { writeHead(value) { status = value }, end(value) { text = value } })
    return { status, data: JSON.parse(text) }
  }

  // Upstream / configuration faults: the caller should retry, not rewrite.
  for (const code of [
    'MEMPALACE_SPACE_CREATE_FAILED',
    'MEMPALACE_EMBEDDING_UNAVAILABLE',
    'MEMPALACE_EMBEDDING_NETWORK',
    'MEMPALACE_EMBEDDING_TIMEOUT',
    'MEMPALACE_EMBEDDING_HTTP',
    'MEMPALACE_SPACE_MISMATCH',
    'MEMPALACE_UNAVAILABLE',
    'MEMPALACE_SPACE_MISSING',
  ]) {
    const { status, data } = await statusFor(code)
    assert.equal(status, 503, `${code} 应是 5xx`)
    assert.equal(data.code, code, 'code 必须原样带回，不能被状态码吞掉')
  }

  // A request the caller can correct stays 4xx.
  for (const code of ['MEMPALACE_KNOWLEDGE_INVALID', 'MEMPALACE_ARCHIVE_ENVELOPE_INVALID', 'INVALID_ARGS']) {
    const { status, data } = await statusFor(code)
    assert.equal(status, 400, `${code} 应是 4xx`)
    assert.equal(data.code, code)
  }

  // An explicit `status` on the error always wins.
  const explicit = await (async () => {
    let handler
    registerMempalaceHttp({
      webServer: { register(route) { handler = route.handler; return () => {} } },
      get: () => ({ requestRejection: () => null }),
    }, { statusSnapshot: async () => { throw Object.assign(new Error('limited'), { code: 'MEMPALACE_EMBEDDING_NETWORK', status: 429 }) } })
    const req = Readable.from([])
    Object.assign(req, { url: '/dsh-mempalace/api/status', method: 'GET', headers: { host: '127.0.0.1:3082' } })
    let status
    await handler(req, { writeHead(value) { status = value }, end() {} })
    return status
  })()
  assert.equal(explicit, 429, '显式 status 优先')
})

test('a tool error keeps its code so the caller can tell faults apart', async t => {
  // Round 77: `wrapError` built a fresh Error carrying only the message, so every tool failure
  // looked alike — "retry later" (upstream outage) and "fix the request" (bad arguments) were
  // indistinguishable to the model.
  const service = {
    getSessionProject: () => 'qq',
    search: async () => { throw Object.assign(new Error('嵌入服务不可用'), { code: 'MEMPALACE_EMBEDDING_UNAVAILABLE', hint: '检查网关配置' }) },
  }
  const tools = Object.fromEntries(createTools(service).map(entry => [entry.name, entry]))

  await assert.rejects(
    () => tools.memory_search.execute({ action: 'search', query: '测试' }, {}),
    error => {
      assert.equal(error.code, 'MEMPALACE_EMBEDDING_UNAVAILABLE', 'code 必须保留')
      assert.match(error.message, /检查网关配置/, 'hint 必须并入 message（渲染层只读 message）')
      return true
    },
  )

  // The HTTP surface already carried the code; assert both so they cannot drift apart.
  const httpSrc = readFileSync(join(pluginDir, 'src/http.mjs'), 'utf8')
  assert.match(httpSrc, /code: error\?\.code \|\| 'MEMPALACE_OPERATION_FAILED'/, 'HTTP 层保留 code')
  const toolsSrc = readFileSync(join(pluginDir, 'src/tools.mjs'), 'utf8')
  assert.match(toolsSrc, /wrapped\.code = error\.code/, '工具层也要保留 code')
})

test('every auto-loading panel tab distinguishes "loading" from "empty"', async () => {
  // Round 84: a tab that renders nothing while its first request is in flight is
  // indistinguishable from a tab whose data is empty. PalaceTab already handled this with
  // `!graph ? '加载中…'`; MemoriesTab and DiaryTab did not.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')

  // MemoriesTab: a loading line keyed on the flag, not on data being absent.
  assert.match(client, /const \[loading, setLoading\] = useState\(true\)/, 'MemoriesTab 要有 loading 标志')
  assert.match(client, /正在读取记忆…/, 'MemoriesTab 要有加载文案')
  const memoriesLoading = /loading && !data && !error \? h\('p', \{ className: 'mz-hint' \}, '正在读取记忆…'\)/.exec(client)
  assert.ok(memoriesLoading, '加载文案只在「无数据且无错误」时出现，避免刷新时闪一下')

  // DiaryTab: `entries === null` means not loaded yet, and must say so.
  assert.match(client, /entries === null\s*\n\s*\? h\(Card/, 'DiaryTab 要区分 null 与空数组')
  assert.match(client, /正在读取日记…/, 'DiaryTab 要有加载文案')

  // PalaceTab already had its own handling; keep it from regressing.
  assert.match(client, /!graph \? h\('p', \{ className: 'mz-hint' \}, '加载中…'\)/, 'PalaceTab 的加载提示不能被删')

  // A retry must not leave the flag stuck on: the finally block clears it.
  assert.match(client, /\} finally \{\s*setLoading\(false\)\s*\}/, '请求结束必须清掉 loading')
})

test('the row-count number is labelled the same wherever it is shown', async () => {
  // Round 85: the header said 「记忆 68 条」 while the overview card said 「68 条（含分块）」.
  // Same field, one label — a reader of the header would take it as "68 memories", but a long
  // memory occupies several rows. A number that means something specific must say so everywhere.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')

  const labelled = [...client.matchAll(/记忆 \$\{[^}]*\} 条（含分块）/g)]
  assert.equal(labelled.length, 1, '顶部状态栏必须标注「含分块」')

  // The overview card keeps its own label.
  assert.match(client, /'条（含分块）'/, '概览卡片仍要标注')

  // No unlabelled `记忆 N 条` may survive — that is the shape that misleads.
  const unlabelled = [...client.matchAll(/`记忆 \$\{[^}]*\} 条`/g)]
  assert.equal(unlabelled.length, 0, `不应再有未标注的「记忆 N 条」：${unlabelled.map(m => m[0]).join(' / ')}`)

  // The taxonomy/rooms counts already carry their own distinction (count vs chunks); confirm
  // the panel does not print a bare "条" for them elsewhere.
  assert.match(client, /共 \$\{data\.total\} 条/, '记忆页分页用的是行数，措辞可以保留')
})

test('secondary text meets AA contrast in the light theme', async () => {
  // Round 86: `.mz-hint` is 11.5px body text but took `label-tertiary` raw, which measures
  // 3.11–3.71 on this panel's light backgrounds — under the 4.5 AA floor. Eyeballing a
  // screenshot does not catch this; the ratio has to be computed.
  const hex = value => [1, 3, 5].map(index => parseInt(value.slice(index, index + 2), 16))
  const luminance = rgb => {
    const channel = rgb.map(value => {
      const scaled = value / 255
      return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * channel[0] + 0.7152 * channel[1] + 0.0722 * channel[2]
  }
  const ratio = (a, b) => {
    const first = luminance(hex(a))
    const second = luminance(hex(b))
    const [high, low] = first > second ? [first, second] : [second, first]
    return (high + 0.05) / (low + 0.05)
  }
  const blend = (fg, bg, portion) => '#' + hex(fg)
    .map((value, index) => Math.round(value * portion + hex(bg)[index] * (1 - portion)).toString(16).padStart(2, '0'))
    .join('')

  // The panel declares how it derives .mz-hint; assert the derivation, not a hardcoded colour.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
  const declaration = /\.mz-hint\{font-size:([\d.]+)px;color:color-mix\(in srgb,var\(--mz-fg3\) (\d+)%,var\(--mz-fg2\)\)/.exec(client)
  assert.ok(declaration, '.mz-hint 必须从 fg3 混合到 fg2，而不是直接取 fg3')
  const size = Number(declaration[1])
  const portion = Number(declaration[2]) / 100
  assert.ok(size >= 11, '小字号意味着要走正文级 AA 门槛')

  // Light theme: tertiary #81858c over white / 3.5% / 8% black layers.
  const lightBgs = ['#ffffff', blend('#000000', '#ffffff', 0.035), blend('#000000', '#ffffff', 0.08)]
  const hintColour = blend('#81858c', '#61666b', portion)
  for (const bg of lightBgs) {
    const measured = ratio(hintColour, bg)
    assert.ok(measured >= 4.5, `.mz-hint 在 ${bg} 上只有 ${measured.toFixed(2)}，低于 AA 4.5`)
  }

  // The raw token really is under the floor — that is why the mix exists.
  const rawWorst = Math.min(...lightBgs.map(bg => ratio('#81858c', bg)))
  assert.ok(rawWorst < 4.5, `原始 fg3 应低于门槛才需要混合（实测 ${rawWorst.toFixed(2)}）`)

  // Dark theme keeps passing after the change.
  const darkBgs = ['#151517', '#232324', '#2c2c2e']
  const darkHint = blend('#adb2b8', '#cfd3d6', portion)
  for (const bg of darkBgs) {
    assert.ok(ratio(darkHint, bg) >= 4.5, `深色下 ${bg} 只有 ${ratio(darkHint, bg).toFixed(2)}`)
  }
})

test('touch devices get finger-sized targets without changing the desktop density', async () => {
  // Round 87: buttons are 30–31px. That is a deliberate desktop density choice — comfortable
  // with a mouse, too small for a finger (iOS wants 44pt, Material 48dp). The fix must not
  // inflate the desktop layout, so it is scoped to `pointer:coarse`.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')

  const coarse = /@media\(pointer:coarse\)\{([^}]*(?:\}[^}]*)*?)\}\s*\n\s*@media\(prefers-reduced-motion/.exec(client)
  assert.ok(coarse, '必须有 pointer:coarse 规则，且在 prefers-reduced-motion 之前')

  const rule = coarse[1] ?? coarse[0]
  // Buttons must grow on touch.
  const button = /\.mz-btn\{([^}]*)\}/.exec(rule)
  assert.ok(button, 'coarse 规则必须调整 .mz-btn')
  const height = Number(/height:(\d+)px/.exec(button[1])?.[1] ?? 0)
  assert.ok(height >= 40, `.mz-btn 在触屏下应 >=40px，实际 ${height}`)
  // Inputs too — they are taps just like buttons.
  assert.match(rule, /\.mz-field input,\.mz-field select\{min-height:40px\}/, '输入框也要放大')

  // Desktop stays untouched: the base button height must remain compact.
  const base = /\.mz-btn\{appearance[^}]*height:(\d+)px/.exec(client)
  assert.ok(base, '基础按钮规则应存在')
  const baseHeight = Number(base[1])
  assert.ok(baseHeight <= 32, `桌面按钮应保持紧凑（<=32px），实际 ${baseHeight}`)

  // The coarse block must not leak into the base rules. Check the declaration that sits outside
  // any media query — the narrow-screen rule (30px) is scoped and fine.
  const baseOnly = client.slice(0, client.indexOf('@media'))
  const baseButtons = [...baseOnly.matchAll(/\.mz-btn\{[^}]*height:(\d+)px[^}]*\}/g)].map(match => Number(match[1]))
  assert.ok(baseButtons.every(height => height <= 32), `媒体查询外不得有大按钮：${baseButtons.join(',')}`)
})

test('the panel keeps its keyboard and screen-reader contract', async () => {
  // Round 88 checked accessibility and found it sound. Nothing was broken; the value is in
  // pinning the contract so a later refactor cannot quietly drop it. Three claims:
  //   1. tabs follow the WAI-ARIA pattern (roles, roving tabindex, arrow/Home/End keys);
  //   2. dynamic status is announced (role=alert / role=status are implicit live regions —
  //      a literal `aria-live` is not required, which is why grepping for one proves nothing);
  //   3. every form control sits inside a <label> or carries an aria-label.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')

  // 1. Tabs.
  assert.match(client, /role: 'tablist'/)
  assert.match(client, /role: 'tab'/)
  assert.match(client, /'aria-selected': tab === item\.id/)
  assert.match(client, /'aria-controls': `mz-panel-\$\{item\.id\}`/)
  assert.match(client, /tabIndex: tab === item\.id \? 0 : -1/, 'roving tabindex：只有选中页签可 Tab 到')
  assert.match(client, /event\.key === 'Home' \|\| event\.key === 'End'/, 'Home/End 支持')
  assert.match(client, /event\.key === 'ArrowRight' \? 1 : event\.key === 'ArrowLeft' \? -1 : 0/, '左右方向键支持')
  assert.match(client, /role: 'tabpanel'/)
  assert.match(client, /'aria-labelledby': `mz-tab-\$\{tab\}`/)

  // 2. Announcements: both roles present, used for the two kinds of message.
  assert.match(client, /role: toast\.kind === 'error' \? 'alert' : 'status'/, '错误用 alert、成功用 status')
  assert.ok((client.match(/role: 'alert'/g) ?? []).length >= 3, '静态错误块也要有 alert')
  assert.ok((client.match(/role: 'status'/g) ?? []).length >= 1, '加载中提示要有 status')

  // 3. Labels: Field renders a real <label>, and the file input carries an aria-label.
  assert.match(client, /h\('label', \{ className: 'mz-field'/, 'Field 用真 label 包裹')
  assert.match(client, /'aria-label': '选择导入文件'/, '无 label 的控件要有 aria-label')
})

test('VACUUM reclaims file space without touching data', async t => {
  // Round 89 documented the growth characteristics and pointed at VACUUM as the way to reclaim
  // space. That claim has to hold: it must reorder the file, never drop rows, and leave the
  // palace queryable.
  const dir = resolve('.artifacts/test-tmp', `mempalace-vacuum-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })

  for (let index = 0; index < 50; index += 1) {
    await store.store({
      content: `第 ${index} 条用于填充数据库的记忆内容`.repeat(20),
      project: 'qq', topic: 't', timestamp: `2026-11-01T00:00:${String(index).padStart(2, '0')}.000Z`,
    })
  }
  const rowsBefore = store.countAll()
  const sizeBefore = statSync(join(dir, 'memories.db')).size

  store.vacuum()

  assert.equal(store.countAll(), rowsBefore, 'VACUUM 不该改变行数')
  assert.ok(statSync(join(dir, 'memories.db')).size <= sizeBefore, 'VACUUM 不该让文件变大')
  assert.equal(store.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok', '库结构要完好')
  const hits = await store.search('填充数据库', { n_results: 5 })
  assert.ok(hits.results.length > 0, 'VACUUM 后仍可检索')

  // The README documents this; keep the claim attached to the behaviour.
  const readme = readFileSync(join(pluginDir, 'README.md'), 'utf8')
  assert.match(readme, /没有自动清理，也不需要/, 'README 要说明容量特性')
  assert.match(readme, /整理数据库（VACUUM）/, 'README 要指出回收空间的方式')
  assert.match(readme, /只重排文件、不删数据/, 'README 要写明 VACUUM 不删数据')
})

test('secondary text stays AA under the vivy-studio skin, not just the default palette', async () => {
  // Round 92: the round-86 contrast fix was verified only against the default tokens. The skin
  // (plugins/dsh-vivy-studio/theme.css) overrides label-tertiary to #8a8176 on #f4efe6, which
  // put `.mz-kicker` at 3.34 — under AA. Any text colour taken raw from a host token has to be
  // checked against the skin too, because that is a real theme users run.
  const hex = value => [1, 3, 5].map(index => parseInt(value.slice(index, index + 2), 16))
  const luminance = rgb => {
    const channel = rgb.map(value => {
      const scaled = value / 255
      return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * channel[0] + 0.7152 * channel[1] + 0.0722 * channel[2]
  }
  const ratio = (a, b) => {
    const first = luminance(hex(a))
    const second = luminance(hex(b))
    const [high, low] = first > second ? [first, second] : [second, first]
    return (high + 0.05) / (low + 0.05)
  }
  const blend = (fg, bg, portion) => '#' + hex(fg)
    .map((value, index) => Math.round(value * portion + hex(bg)[index] * (1 - portion)).toString(16).padStart(2, '0'))
    .join('')

  // Skin palette, read from theme.css.
  const skin = { fg: '#1c1814', fg2: '#6a6258', fg3: '#8a8176', bg: '#f4efe6', bg1: '#fbf7f0', bg2: '#f7f2ea' }
  const backgrounds = [skin.bg, skin.bg1, skin.bg2]
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')

  // Both body-text classes must derive their colour through the fg3→fg2 mix, not take fg3 raw.
  const hint = /\.mz-hint\{[^}]*color:color-mix\(in srgb,var\(--mz-fg3\) (\d+)%,var\(--mz-fg2\)\)/.exec(client)
  const kicker = /\.mz-kicker\{[^}]*color:color-mix\(in srgb,var\(--mz-fg3\) (\d+)%,var\(--mz-fg2\)\)/.exec(client)
  assert.ok(hint, '.mz-hint 要走 fg3→fg2 混合')
  assert.ok(kicker, '.mz-kicker 也要走同样的混合（皮肤下原色只有 3.34）')

  for (const [name, match] of [['.mz-hint', hint], ['.mz-kicker', kicker]]) {
    const colour = blend(skin.fg3, skin.fg2, Number(match[1]) / 100)
    for (const bg of backgrounds) {
      const measured = ratio(colour, bg)
      assert.ok(measured >= 4.5, `${name} 在皮肤背景 ${bg} 上只有 ${measured.toFixed(2)}`)
    }
  }

  // fg2-based text passes as-is.
  for (const bg of backgrounds) {
    assert.ok(ratio(skin.fg2, bg) >= 4.5, `fg2 在 ${bg} 上只有 ${ratio(skin.fg2, bg).toFixed(2)}`)
  }

  // And the skin really does override the token — otherwise this test proves nothing.
  const theme = readFileSync(resolve('plugins/dsh-vivy-studio/theme.css'), 'utf8')
  assert.match(theme, /--dsw-alias-label-tertiary:\s*#8a8176/, '皮肤必须确实覆盖 label-tertiary')
  assert.match(theme, /--vivy-paper:\s*#f4efe6/, '皮肤必须确实覆盖底色')
})

test('a rejected vector write is visible in the panel, not just in the status payload', async t => {
  // Round 96: when `embeddingDim` disagrees with the model, writes still succeed but every row
  // lands with embedded=0 and search silently stays on keywords. `status()` carried
  // `embedding_error_code`, but the panel never read it — the user saw a healthy-looking page.
  const dir = resolve('.artifacts/test-tmp', `mempalace-dim-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const store = new MemoryStore({
    memoryDir: dir,
    embed: async () => new Float32Array(384),      // model width
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: 768 },  // declared width
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })

  const stored = await store.store({ content: '维度不符时写入的记忆', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  assert.equal(stored.status, 'stored', '正文仍应落库（降级而不是失败）')
  assert.equal(store.db.prepare('SELECT embedded FROM memories LIMIT 1').get().embedded, 0, '不能谎报已向量化')

  const status = store.status()
  assert.equal(status.embedding_error_code, 'MEMPALACE_SPACE_MISMATCH', '状态里要有这个码')
  assert.equal(status.space.dim, 768, '状态里要带期望维度，面板才能说清差在哪')

  // The panel must render that code — otherwise the信息 exists but nobody sees it.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
  assert.match(client, /snapshot\?\.store\?\.embedding_error_code/, '面板要读这个字段')
  assert.match(client, /向量写入被拒绝/, '面板要给出可见提示')
  assert.match(client, /embeddingDim 是否与模型一致/, '提示要指向真正要改的配置项')
  // And it must be conditional — a healthy palace shows no warning.
  assert.match(client, /embedding_error_code\s*\n?\s*\?/, '提示必须是有条件的，不能常驻')
})

test('the pre-migration snapshot path is shown, not just carried in status', async t => {
  // Round 97: `status()` has always carried `migration_backup` — the one file that predates the
  // in-place schema/space rewrite, i.e. the restore point that matters most. Nothing rendered it,
  // so a user with a damaged palace had no way to know it existed.
  const dir = resolve('.artifacts/test-tmp', `mempalace-migbackup-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })

  // Build an old-shaped database so the migration actually takes a snapshot.
  const Database = (await import('../plugins/dsh-mempalace/node_modules/better-sqlite3/lib/index.js')).default
  const db = new Database(join(dir, 'memories.db'))
  db.exec(`
    CREATE TABLE memories (id TEXT PRIMARY KEY, content TEXT NOT NULL, content_hash TEXT NOT NULL UNIQUE,
      project TEXT, topic TEXT, source TEXT, timestamp TEXT, session_id TEXT, importance REAL, embedded INTEGER DEFAULT 0,
      chunk_index INTEGER DEFAULT 0, parent_id TEXT);
    INSERT INTO memories VALUES ('old','旧记忆','h','qq','t','manual','2026-10-01T00:00:00.000Z','s',0.5,0,0,NULL);
  `)
  db.close()

  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })

  const backup = store.status().migration_backup
  assert.ok(backup, '旧库打开后必须有迁移前快照路径')
  assert.match(backup, /backups\/memories-.*\.db$/, '路径要指向 backups/ 下的快照')
  assert.ok(existsSync(backup), `快照文件应真实存在：${backup}`)

  // The panel must render it, with the restore instruction.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
  assert.match(client, /snapshot\?\.store\?\.migration_backup/, '面板要读这个字段')
  assert.match(client, /迁移前快照：/, '要给出可见的说明')
  assert.match(client, /恢复时用它覆盖 mempalace\/memories\.db/, '要说明怎么用它')
  // Conditional: a palace that never migrated shows nothing.
  assert.match(client, /migration_backup\s*\n?\s*\?/, '提示必须是有条件的')
})

test('the vector-space card reads the snapshot, not the install diagnostics', async t => {
  // Round 98: this card read `diagnostics.space` / `.spaces` / `.embedding` /
  // `.missing_in_active_space`. `diagnostics` only carries install-time facts, so all four were
  // undefined at runtime — the card rendered its empty state no matter how many spaces existed,
  // and the "N rows missing vectors" warning could never appear.
  const dir = resolve('.artifacts/test-tmp', `mempalace-card-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const service = new MempalaceService({ stateDir: join(dir, 'mempalace'), home: dir, config: resolveConfig({}, {}), logger: silent })
  await service.ready()
  t.after(() => { void service.dispose() })

  const snapshot = await service.statusSnapshot()
  // The real values live at the top level (and under `store`), never inside `diagnostics`.
  assert.ok(snapshot.space?.space_id, '顶层 space 要带 space_id')
  assert.ok(Array.isArray(snapshot.spaces), '顶层 spaces 要是数组')
  assert.ok(snapshot.embedding?.source, '顶层 embedding 要带 source')
  assert.equal(typeof snapshot.missing_in_active_space, 'number', '顶层要有缺失计数')
  for (const wrong of ['space', 'spaces', 'embedding', 'missing_in_active_space']) {
    assert.equal(snapshot.diagnostics?.[wrong], undefined, `diagnostics.${wrong} 不该有值（那正是旧代码读错的路径）`)
  }

  // And the panel must read the correct paths.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
  const card = client.slice(client.indexOf("title: '向量空间'"), client.indexOf('切换向量来源或维度只新建'))
  assert.ok(card.length > 100, '要能截到向量空间卡片')
  assert.match(card, /snapshot\?\.space\?\.space_id/, '活动空间要读顶层')
  assert.match(card, /snapshot\?\.spaces\?\.length/, '空间数要读顶层')
  assert.match(card, /snapshot\?\.embedding\?\.source/, '来源要读顶层')
  assert.match(card, /missing_in_active_space/, '缺失计数要显示')
  assert.doesNotMatch(card, /diagnostics\?\.(space|spaces|embedding)\b/, '卡片不得再读 diagnostics 的这几个键')
})

test('panel reads only status fields that actually exist', async t => {
  // Round 99 swept every `snapshot.X.Y` the panel reads against the real snapshot. Four were
  // undefined; two of them (`models.errorCode`, `models.hint`) came from a block that therefore
  // never rendered — a broken embedder produced no alert at all.
  const dir = resolve('.artifacts/test-tmp', `mempalace-paths-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const service = new MempalaceService({ stateDir: join(dir, 'mempalace'), home: dir, config: resolveConfig({}, {}), logger: silent })
  await service.ready()
  t.after(() => { void service.dispose() })
  const snapshot = await service.statusSnapshot()

  // `models` exposes a message string, never a typed code or separate hint.
  assert.ok('error' in snapshot.models, 'models.error 存在')
  assert.equal(snapshot.models.errorCode, undefined, 'models 没有 errorCode')
  assert.equal(snapshot.models.hint, undefined, 'models 没有 hint')
  // The typed code lives under store.
  assert.ok('embedding_error_code' in snapshot.store, 'store.embedding_error_code 存在')

  // `recall` is only `{enabled}` until `index.mjs` wires the injection object in; the panel must
  // tolerate that (it does, via `|| 0`), so this is documented rather than "fixed".
  assert.equal(typeof snapshot.recall.enabled, 'boolean')
  assert.equal(snapshot.recall.injected, undefined, '未接注入时 recall.injected 不存在（面板用 || 0 兜住）')

  // And the panel must not reference the two dead keys.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
  assert.doesNotMatch(client, /models\?\.errorCode|models\.errorCode/, '面板不得再读 models.errorCode')
  assert.doesNotMatch(client, /models\?\.hint\b|models\.hint\b/, '面板不得再读 models.hint')
  // It must render the message it can actually get.
  assert.match(client, /snapshot\?\.models\?\.error/, '面板要显示 models.error')
})


test('the legacy `backend` field mirrors `state` and is never allowed to drift', async t => {
  // Round 106: `statusSnapshot()` carries both `state` and `backend` (they are the same value).
  // `backend` predates this work and has no consumer — `tools.mjs` renders "Backend:" from
  // `state`. It is kept as upstream API, so pin the invariant instead of deleting it: if someone
  // ever makes them differ, the two names would report different health for one palace.
  const dir = resolve('.artifacts/test-tmp', `mempalace-backend-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const service = new MempalaceService({ stateDir: join(dir, 'mempalace'), home: dir, config: resolveConfig({}, {}), logger: silent })
  await service.ready()
  t.after(() => { void service.dispose() })

  const snapshot = await service.statusSnapshot()
  assert.equal(snapshot.state, 'ready')
  assert.equal(snapshot.backend, snapshot.state, 'backend 必须等于 state')

  // The tool surface renders its own "Backend:" line from `state` — document that so the two
  // do not get switched around later.
  const tools = readFileSync(join(pluginDir, 'src/tools.mjs'), 'utf8')
  assert.match(tools, /\*\*Backend\*\*: \$\{snapshot\.state\}/, '工具面用 state 渲染 Backend 行')
})

test('the slash command answers bad input with a usable message', async t => {
  // Round 114: `/mempalace` had only source-level assertions, no behaviour. Its edge cases matter
  // because this is the one surface a user types into by hand.
  const dir = resolve('.artifacts/test-tmp', `mempalace-cmd-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const service = new MempalaceService({ stateDir: join(dir, 'mempalace'), home: dir, config: resolveConfig({}, {}), logger: silent })
  await service.ready()
  t.after(() => { void service.dispose() })

  let handler
  applyCommands({ commands: { register: definition => { handler = definition.handler } } }, service)
  assert.equal(typeof handler, 'function', '命令必须注册')

  const invoke = raw => handler({ agent: { session: {} }, rawInput: raw })

  // Empty input defaults to status rather than erroring.
  const empty = await invoke('')
  assert.equal(empty.kind, 'success', '空输入应显示状态')
  assert.match(empty.text, /记忆宫殿状态/)

  // An unknown verb names the problem AND lists the valid options.
  const unknown = await invoke('nonsense')
  assert.equal(unknown.kind, 'error')
  assert.match(unknown.text, /未知子命令：nonsense/)
  for (const verb of ['status', 'search', 'stats', 'project', 'export']) {
    assert.ok(unknown.text.includes(`/mempalace ${verb}`), `用法里要列出 ${verb}`)
  }

  // `search` without a keyword explains what is missing instead of running an empty query.
  const noQuery = await invoke('search')
  assert.equal(noQuery.kind, 'error')
  assert.match(noQuery.text, /请提供搜索关键词/)

  // `project` without a name is a query, not an error.
  const project = await invoke('project')
  assert.equal(project.kind, 'success')
  assert.match(project.text, /当前项目标签/)
})
