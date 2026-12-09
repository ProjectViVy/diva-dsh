import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from '../plugins/dsh-mempalace/node_modules/better-sqlite3/lib/index.js'
import { load as loadVec } from '../plugins/dsh-mempalace/node_modules/sqlite-vec/index.mjs'
import { EMBEDDING_DIM } from '../plugins/dsh-mempalace/src/store/chunk.mjs'
import { MemoryStore } from '../plugins/dsh-mempalace/src/store/memory_store.mjs'
import { isSensitiveText } from '../plugins/dsh-mempalace/src/recall/sensitive.mjs'
import {
  SPACE_ID_PATTERN,
  legacySpaceDescriptor,
  parseVecTableDim,
  sameSpace,
  spaceIdFor,
  vecTableFor,
} from '../plugins/dsh-mempalace/src/store/spaces.mjs'
import { localSpaceDescriptor } from '../plugins/dsh-mempalace/src/store/embedding_source.mjs'

const pluginDir = fileURLToPath(new URL('../plugins/dsh-mempalace/', import.meta.url))
const nativeReady = existsSync(join(pluginDir, 'node_modules/better-sqlite3'))
  && existsSync(join(pluginDir, 'node_modules/sqlite-vec'))
const skip = !nativeReady && '原生依赖未安装（plugins/dsh-mempalace/node_modules 缺少 better-sqlite3 或 sqlite-vec）'
const silent = { warn() {}, info() {}, error() {} }

const openStores = []
function tempDir(t, prefix = 'spaces-') {
  const base = resolve('.artifacts/test-tmp')
  mkdirSync(base, { recursive: true })
  const dir = mkdtempSync(join(base, prefix))
  t.after(() => {
    while (openStores.length > 0) {
      try { openStores.pop().close() } catch { /* already closed */ }
    }
    rmSync(dir, { recursive: true, force: true })
  })
  return dir
}

/** Deterministic character-bucket vector for an arbitrary width; no model download. */
function featureVector(text, dim) {
  const vector = new Float32Array(dim)
  for (const char of String(text).toLowerCase()) {
    const code = char.codePointAt(0)
    vector[code % dim] += 1
    vector[(code * 31) % dim] += 0.5
  }
  let norm = Math.hypot(...vector)
  if (!Number.isFinite(norm) || norm === 0) { vector[0] = 1; norm = 1 }
  for (let index = 0; index < vector.length; index += 1) vector[index] /= norm
  return vector
}

const CLOUD_SPACE = { source: 'cloud', kind: 'dashscope', model: 'text-embedding-v4', dim: 512 }

async function openStore(t, options = {}) {
  const dir = options.dir ?? tempDir(t)
  const dim = options.space?.dim ?? EMBEDDING_DIM
  const store = new MemoryStore({
    memoryDir: dir,
    embed: options.embed ?? (async text => featureVector(text, dim)),
    logger: silent,
    ...options.space ? { space: options.space } : {},
    ...options.store,
  })
  await store.open()
  openStores.push(store)
  return { dir, store }
}

test('space ids and table names stay stable and collision-free', () => {
  assert.equal(spaceIdFor({ source: 'local', model: 'Xenova/all-MiniLM-L6-v2', dim: 384 }),
    'local-xenova-all-minilm-l6-v2@384')
  assert.equal(spaceIdFor(CLOUD_SPACE), 'cloud-dashscope-text-embedding-v4@512')
  assert.match(spaceIdFor({ source: 'local', model: '', dim: 384 }), SPACE_ID_PATTERN)
  assert.throws(() => spaceIdFor({ source: 'local', model: 'm', dim: 3 }), /between 64 and 4096/)
  assert.throws(() => spaceIdFor({ source: 'quantum', model: 'm', dim: 384 }), /local or cloud/)

  const first = vecTableFor('cloud-dashscope-text-embedding-v4@512')
  const second = vecTableFor('cloud-dashscope-text-embedding-v4@512', new Set([first]))
  assert.notEqual(second, first)
  assert.match(first, /^vec_memories_[a-z0-9_]+$/)
  assert.equal(parseVecTableDim('CREATE VIRTUAL TABLE x USING vec0(embedding float[512])'), 512)
  assert.equal(parseVecTableDim('CREATE TABLE plain (a TEXT)'), null)
})

test('two widths coexist in one database and each search stays inside its space', { skip }, async t => {
  const first = await openStore(t)
  await first.store.store({ content: '她喜欢雨天听钢琴曲', project: 'qq', topic: '音乐' })
  assert.equal(first.store.spaceId, 'local-xenova-all-minilm-l6-v2@384')

  const second = await openStore(t, { dir: first.dir, space: CLOUD_SPACE })
  assert.equal(second.store.spaceId, 'cloud-dashscope-text-embedding-v4@512')
  assert.notEqual(second.store.vecTable, first.store.vecTable)

  const before = second.store.spacesStatus()
  assert.equal(before.spaces.length, 2)
  assert.equal(before.missing_in_active_space, 1, '旧记忆在新空间里还没有向量')
  assert.deepEqual(before.spaces.map(space => space.dim).sort(), [384, 512])

  await second.store.store({ content: '她讨厌被敷衍', project: 'qq', topic: '相处' })
  const cloud = await second.store.search('敷衍')
  assert.equal(cloud.mode, 'semantic')
  assert.deepEqual(cloud.results.map(item => item.text), ['她讨厌被敷衍'])

  const local = await first.store.search('钢琴')
  assert.deepEqual(local.results.map(item => item.text), ['她喜欢雨天听钢琴曲'])

  const after = second.store.spacesStatus()
  const byId = new Map(after.spaces.map(space => [space.space_id, space]))
  assert.equal(byId.get('local-xenova-all-minilm-l6-v2@384').vectors, 1)
  assert.equal(byId.get('cloud-dashscope-text-embedding-v4@512').vectors, 1)
  assert.equal(byId.get('cloud-dashscope-text-embedding-v4@512').active, true)
  assert.equal(byId.get('local-xenova-all-minilm-l6-v2@384').active, false)
})

test('a vector of the wrong width is refused and never written', { skip }, async t => {
  const dir = tempDir(t)
  const store = new MemoryStore({
    memoryDir: dir,
    space: CLOUD_SPACE,
    embed: async text => featureVector(text, EMBEDDING_DIM),
    logger: silent,
  })
  await store.open()
  openStores.push(store)

  const result = await store.store({ content: '宽度不匹配的记忆', project: 'qq' })
  assert.equal(result.status, 'stored', '正文必须仍然写进去')
  assert.equal(store.lastEmbeddingErrorCode, 'MEMPALACE_SPACE_MISMATCH')
  assert.equal(store.spacesStatus().spaces.find(space => space.active).vectors, 0)
  assert.equal(store.db.prepare('SELECT COUNT(*) AS cnt FROM memory_spaces').get().cnt, 0)
  const row = store.db.prepare('SELECT embedded FROM memories WHERE id = ?').get(result.id)
  assert.equal(row.embedded, 0)
  assert.equal((await store.search('宽度')).mode, 'keyword')
})

test('a legacy single-table database is adopted in place with every row kept', { skip }, async t => {
  const dir = tempDir(t, 'spaces-legacy-')
  const legacyContents = ['旧的记忆一', '旧的记忆二', '旧的记忆三']
  const db = new Database(join(dir, 'memories.db'))
  loadVec(db)
  db.exec(`
    CREATE TABLE memories (
      id TEXT NOT NULL UNIQUE,
      content TEXT NOT NULL,
      content_hash TEXT NOT NULL UNIQUE,
      project TEXT NOT NULL DEFAULT 'general',
      topic TEXT NOT NULL DEFAULT 'general',
      source TEXT NOT NULL DEFAULT 'manual',
      timestamp TEXT NOT NULL,
      session_id TEXT NOT NULL DEFAULT '',
      importance REAL DEFAULT 0.5,
      chunk_index INTEGER DEFAULT 0,
      parent_id TEXT DEFAULT NULL,
      embedded INTEGER NOT NULL DEFAULT 1,
      archive_id TEXT DEFAULT NULL,
      archive_digest TEXT DEFAULT NULL,
      subject_id TEXT DEFAULT NULL,
      archive_meta TEXT DEFAULT NULL
    );
    CREATE VIRTUAL TABLE vec_memories USING vec0(embedding float[384]);
  `)
  const insert = db.prepare(`INSERT INTO memories (id, content, content_hash, project, topic, timestamp)
    VALUES (?, ?, ?, 'qq', 'event', '2026-10-01')`)
  const insertVec = db.prepare('INSERT INTO vec_memories (rowid, embedding) VALUES (?, ?)')
  for (const [index, content] of legacyContents.entries()) {
    const info = insert.run(`mem_${index}`, content, `hash_${index}`)
    insertVec.run(BigInt(Number(info.lastInsertRowid)), featureVector(content, EMBEDDING_DIM))
  }
  db.close()

  const { store } = await openStore(t, { dir })
  assert.equal(store.countAll(), legacyContents.length)
  const status = store.status()
  assert.equal(status.space.provenance, 'legacy-adopted')
  assert.equal(status.space.table, 'vec_memories')
  assert.equal(status.space.vectors, legacyContents.length)
  assert.equal(status.missing_in_active_space, 0, '收养时按旧表回填了空间归属')
  assert.equal(store.spacesStatus().spaces.length, 1)
  assert.ok(existsSync(status.migration_backup), '迁移前必须写备份')
  assert.deepEqual(readdirSync(join(dir, 'backups')).length, 1)
  const found = await store.search('旧')
  assert.deepEqual(found.results.map(item => item.text).sort(), [...legacyContents].sort())
})

test('switching the configured width opens a second space and keeps the first intact', { skip }, async t => {
  const first = await openStore(t)
  await first.store.store({ content: '本地空间的记忆', project: 'qq' })
  const localSpaceId = first.store.spaceId

  const cloud = await openStore(t, { dir: first.dir, space: CLOUD_SPACE })
  assert.equal(cloud.store.spacesStatus().missing_in_active_space, 1)
  await cloud.store.reindex()
  assert.equal(cloud.store.spacesStatus().missing_in_active_space, 0)

  const back = await openStore(t, { dir: first.dir })
  assert.equal(back.store.spaceId, localSpaceId)
  assert.equal(back.store.spacesStatus().missing_in_active_space, 0, '切回旧空间时向量仍在')
  assert.equal(back.store.spacesStatus().spaces.length, 2)
  assert.deepEqual((await back.store.search('本地空间')).results.map(item => item.text), ['本地空间的记忆'])
})

test('a registered space whose table vanished fails loud instead of being recreated', { skip }, async t => {
  const { dir, store } = await openStore(t)
  await store.store({ content: '会被保留的正文', project: 'qq' })
  const table = store.vecTable
  store.close()
  const raw = new Database(join(dir, 'memories.db'))
  loadVec(raw)
  raw.exec(`DROP TABLE "${table}"`)
  raw.close()

  const reopened = new MemoryStore({ memoryDir: dir, embed: async text => featureVector(text, EMBEDDING_DIM), logger: silent })
  await assert.rejects(() => reopened.open(), error => {
    assert.equal(error.code, 'MEMPALACE_SPACE_MISSING')
    assert.match(error.hint, /backups/)
    return true
  })
  openStores.push(reopened)
  assert.equal(reopened.opened, false)
})

test('writes flag sensitive content in the persisted column', { skip }, async t => {
  const { store } = await openStore(t, { store: { sensitive: text => String(text).includes('身份证') } })
  const plain = await store.store({ content: '她喜欢清晨的雾', project: 'qq' })
  const risky = await store.store({ content: '身份证 110101199001011234', project: 'qq' })
  assert.equal(store.db.prepare('SELECT sensitive FROM memories WHERE id = ?').get(plain.id).sensitive, 0)
  assert.equal(store.db.prepare('SELECT sensitive FROM memories WHERE id = ?').get(risky.id).sensitive, 1)
})

test('switching the active space keeps every memory and vector, and both stay reachable', async t => {
  // The README claims switching source/dimension only switches the active space, that
  // old vectors and text both survive, and that switching back needs no rebuild. None of
  // that was exercised end to end.
  const local = { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: 384 }
  const cloud = { source: 'cloud', kind: 'dashscope', model: 'text-embedding-v4', dim: 512 }
  const dir = tempDir(t)
  const open = async space => {
    const store = new MemoryStore({
      memoryDir: dir,
      embed: async text => featureVector(text, space.dim),
      space,
      sensitive: text => isSensitiveText(text),
      logger: silent,
    })
    await store.open()
    openStores.push(store)
    return store
  }

  let store = await open(local)
  await store.store({ content: '本地空间写入的记忆：记忆卡召回', project: 'qq', topic: 'x', timestamp: '2026-10-01T00:00:00.000Z' })
  const localVectors = store.spacesStatus().spaces.find(entry => entry.space_id === store.spaceId).vectors
  assert.equal(localVectors, 1)
  store.close()
  openStores.length = 0

  // Switch to a different width: the memory must survive, the new space starts empty.
  store = await open(cloud)
  assert.equal(store.countAll(), 1, '记忆正文不随空间切换丢失')
  assert.equal(store.status().missing_in_active_space, 1, '新空间里这条记忆还没有向量')
  const inCloud = await store.search('记忆卡召回', { n_results: 3 })
  assert.equal(inCloud.mode, 'keyword', '没有本空间向量时退关键字')
  assert.equal(inCloud.results.length, 1)
  await store.store({ content: '只在云端空间写过的记忆，含独特词：鲸落', project: 'qq', topic: 'y', timestamp: '2026-10-02T00:00:00.000Z' })
  store.close()
  openStores.length = 0

  // Switch back: the local vectors are still there, so search is semantic again, and the
  // cloud-only row is still reachable by keyword.
  store = await open(local)
  assert.equal(store.countAll(), 2)
  assert.equal(store.spaceId, 'local-xenova-all-minilm-l6-v2@384')
  const back = await store.search('记忆卡召回', { n_results: 3 })
  assert.equal(back.mode, 'semantic', '切回后旧向量仍可用，无需重建')
  assert.match(back.results[0].text, /本地空间写入/)
  const cloudOnly = await store.search('鲸落', { n_results: 3 })
  assert.equal(cloudOnly.results.length, 1, '异空间写入的记忆仍可被关键字找到')
  const spaces = store.spacesStatus().spaces
  assert.equal(spaces.length, 2, '两个空间都在注册表里')
  assert.equal(spaces.filter(entry => entry.active).length, 1)
})

test('space descriptor helpers keep their compatibility meaning', () => {
  // `legacySpaceDescriptor` and `sameSpace` are exported from spaces.mjs and had no
  // caller anywhere — neither in the plugin, the scripts, nor the tests. They are kept
  // (upstream API, documented as the pre-multi-space representation), so their meaning
  // is pinned here rather than left to drift.
  const legacy = legacySpaceDescriptor({ dim: 384, model: 'Xenova/all-MiniLM-L6-v2' })
  assert.deepEqual(legacy, { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: 384 })
  assert.throws(() => legacySpaceDescriptor({ dim: 0, model: 'x' }), /between/)

  // The legacy descriptor must name the same space the local source derives, or the
  // adopted `vec_memories` table would be unreachable after the split.
  assert.equal(sameSpace(legacy, localSpaceDescriptor({ embeddingModel: 'Xenova/all-MiniLM-L6-v2', embeddingDim: 384 })), true)

  // Only the descriptor identity matters: model, width, source and cloud kind.
  const base = { source: 'local', kind: '', model: 'm', dim: 384 }
  assert.equal(sameSpace(base, { ...base }), true)
  assert.equal(sameSpace(base, { ...base, dim: 512 }), false, '宽度不同是不同空间')
  assert.equal(sameSpace(base, { ...base, model: 'other' }), false)
  assert.equal(sameSpace(base, { ...base, source: 'cloud', kind: 'x' }), false)
  assert.equal(sameSpace(null, base), false)
  assert.equal(sameSpace(base, undefined), false)
})

test('legacy adoption does not back up what it did not create', { skip }, async t => {
  // `#backupBeforeSpaceMigration` snapshots the file when a legacy space is adopted. An
  // empty legacy table has nothing to lose, and a database already using spaces must never
  // take another snapshot on every reopen — that would quietly fill `backups/`.
  const dir = tempDir(t, 'spaces-empty-legacy-')
  const db = new Database(join(dir, 'memories.db'))
  loadVec(db)
  db.exec(`
    CREATE TABLE memories (
      id TEXT NOT NULL UNIQUE, content TEXT NOT NULL, content_hash TEXT NOT NULL UNIQUE,
      project TEXT NOT NULL DEFAULT 'general', topic TEXT NOT NULL DEFAULT 'general',
      source TEXT NOT NULL DEFAULT 'manual', timestamp TEXT NOT NULL,
      session_id TEXT NOT NULL DEFAULT '', importance REAL DEFAULT 0.5
    );
    CREATE VIRTUAL TABLE vec_memories USING vec0(embedding float[384]);
  `)
  db.close()

  const { store } = await openStore(t, { dir })
  assert.equal(store.countAll(), 0)
  assert.equal(store.status().space.provenance, 'legacy-adopted', '空旧库仍然登记为被收养')
  const backups = existsSync(join(dir, 'backups')) ? readdirSync(join(dir, 'backups')) : []
  assert.equal(backups.length, 0, '空库没有可丢的东西，不该留快照')
})

test('reopening a migrated database never takes another snapshot', { skip }, async t => {
  const dir = tempDir(t, 'spaces-reopen-')
  const first = await openStore(t, { dir })
  await first.store.store({ content: '已是新架构的记忆', project: 'qq', topic: 't', timestamp: '2026-10-01T00:00:00.000Z' })
  const before = existsSync(join(dir, 'backups')) ? readdirSync(join(dir, 'backups')).length : 0
  first.store.close()
  openStores.length = 0

  const again = new MemoryStore({ memoryDir: dir, embed: async text => featureVector(text, EMBEDDING_DIM), logger: silent })
  await again.open()
  openStores.push(again)
  const after = existsSync(join(dir, 'backups')) ? readdirSync(join(dir, 'backups')).length : 0
  assert.equal(again.countAll(), 1)
  assert.equal(again.status().space.provenance, 'created', '已迁移的库不应再显示 legacy-adopted')
  assert.equal(after, before, '重开不该新增快照')
})

test('a database from any earlier version opens with every column and every row', { skip }, async t => {
  // Upgrading the plugin over an existing palace must not lose anything. Only one legacy
  // shape was covered; the column migrations run every open and swallow "already exists",
  // so the interesting cases are older and half-migrated schemas.
  const needed = ['chunk_index', 'parent_id', 'embedded', 'sensitive', 'archive_id', 'archive_digest', 'subject_id', 'archive_meta']
  const shapes = [
    { label: '最小 schema', extra: '', rows: 3 },
    { label: '早期 + chunk/parent', extra: 'ALTER TABLE memories ADD COLUMN chunk_index INTEGER DEFAULT 0; ALTER TABLE memories ADD COLUMN parent_id TEXT DEFAULT NULL;', rows: 3 },
    { label: '较新 + embedded/sensitive', extra: 'ALTER TABLE memories ADD COLUMN embedded INTEGER NOT NULL DEFAULT 1; ALTER TABLE memories ADD COLUMN sensitive INTEGER NOT NULL DEFAULT 0;', rows: 5 },
  ]
  for (const shape of shapes) {
    const dir = tempDir(t, 'spaces-upgrade-')
    const db = new Database(join(dir, 'memories.db'))
    loadVec(db)
    db.exec(`CREATE TABLE memories (
      id TEXT NOT NULL UNIQUE, content TEXT NOT NULL, content_hash TEXT NOT NULL UNIQUE,
      project TEXT NOT NULL DEFAULT 'general', topic TEXT NOT NULL DEFAULT 'general',
      source TEXT NOT NULL DEFAULT 'manual', timestamp TEXT NOT NULL,
      session_id TEXT NOT NULL DEFAULT '', importance REAL DEFAULT 0.5);`)
    if (shape.extra) db.exec(shape.extra)
    db.exec('CREATE VIRTUAL TABLE vec_memories USING vec0(embedding float[384]);')
    const insert = db.prepare("INSERT INTO memories (id, content, content_hash, project, topic, timestamp) VALUES (?, ?, ?, 'qq', 'event', '2026-10-01')")
    for (let index = 0; index < shape.rows; index += 1) insert.run(`old_${index}`, `旧记忆 ${index} 关于记忆卡与召回`, `h_${index}`)
    db.close()

    const { store } = await openStore(t, { dir })
    const columns = store.db.prepare('PRAGMA table_info(memories)').all().map(column => column.name)
    const missing = needed.filter(name => !columns.includes(name))
    assert.deepEqual(missing, [], `${shape.label} 缺列：${missing.join(', ')}`)
    assert.equal(store.countAll(), shape.rows, `${shape.label} 行数应保持`)
    store.close()
    openStores.length = 0

    // A second open must be a no-op: same rows, no extra backup.
    const backupsBefore = existsSync(join(dir, 'backups')) ? readdirSync(join(dir, 'backups')).length : 0
    const again = new MemoryStore({ memoryDir: dir, embed: async text => featureVector(text, EMBEDDING_DIM), logger: silent })
    await again.open()
    openStores.push(again)
    assert.equal(again.countAll(), shape.rows, `${shape.label} 重开后行数应保持`)
    const backupsAfter = existsSync(join(dir, 'backups')) ? readdirSync(join(dir, 'backups')).length : 0
    assert.equal(backupsAfter, backupsBefore, `${shape.label} 重开不该再备份`)
  }
})

test('a half-migrated schema keeps the columns it already had', { skip }, async t => {
  // An interrupted migration leaves some columns present. Values already stored there must
  // survive; the migration must add only what is missing.
  const dir = tempDir(t, 'spaces-half-')
  const db = new Database(join(dir, 'memories.db'))
  loadVec(db)
  db.exec(`CREATE TABLE memories (
    id TEXT NOT NULL UNIQUE, content TEXT NOT NULL, content_hash TEXT NOT NULL UNIQUE,
    project TEXT NOT NULL DEFAULT 'general', topic TEXT NOT NULL DEFAULT 'general',
    source TEXT NOT NULL DEFAULT 'manual', timestamp TEXT NOT NULL,
    session_id TEXT NOT NULL DEFAULT '', importance REAL DEFAULT 0.5);`)
  db.exec('ALTER TABLE memories ADD COLUMN chunk_index INTEGER DEFAULT 0;')
  db.exec('CREATE VIRTUAL TABLE vec_memories USING vec0(embedding float[384]);')
  db.prepare("INSERT INTO memories (id, content, content_hash, chunk_index, timestamp) VALUES ('x','旧正文','hx',3,'2026-10-01')").run()
  db.close()

  const { store } = await openStore(t, { dir })
  const row = store.db.prepare("SELECT id, chunk_index, parent_id FROM memories WHERE id = 'x'").get()
  assert.equal(row.chunk_index, 3, '已有列的值必须保留')
  assert.equal(row.parent_id, null, '缺的列应补成默认值')
  assert.equal(store.countAll(), 1)
})

test('switching away and back restores semantic search without a rebuild', { skip }, async t => {
  // README: "切来源/维度只切活动空间，旧向量与正文都保留，切回无需重建". The load-bearing
  // word is 无需——after switching back, search must be semantic again with no reindex call.
  const v384 = text => { const v = new Float32Array(384); for (const ch of text) v[ch.codePointAt(0) % 384] += 1; const n = Math.hypot(...v) || 1; return v.map(x => x / n) }
  const v512 = text => { const v = new Float32Array(512); for (const ch of text) v[ch.codePointAt(0) % 512] += 1; const n = Math.hypot(...v) || 1; return v.map(x => x / n) }
  const dir = tempDir(t, 'spaces-switch-')
  const openWith = async dim => {
    const store = new MemoryStore({
      memoryDir: dir,
      embed: async text => (dim === 384 ? v384(text) : v512(text)),
      space: { source: 'local', kind: '', model: `m${dim}`, dim },
      logger: silent,
    })
    await store.open()
    openStores.push(store)
    return store
  }

  const a = await openWith(384)
  await a.store({ content: '记忆卡召回流程的说明与实现细节', project: 'qq', topic: '记忆卡', timestamp: '2026-11-01T00:00:00.000Z' })
  const spaceA = a.spaceId
  assert.equal((await a.search('记忆卡召回', { n_results: 3 })).mode, 'semantic')
  a.close()

  // Switch to a 512-d space: its table is empty, so search degrades honestly.
  const b = await openWith(512)
  assert.notEqual(b.spaceId, spaceA)
  assert.equal((await b.search('记忆卡召回', { n_results: 3 })).mode, 'keyword', '新空间没有向量时应回退')
  // The old space's vectors must still be there.
  const oldTable = b.db.prepare('SELECT table_name FROM embedding_spaces WHERE space_id = ?').get(spaceA).table_name
  assert.ok(b.db.prepare(`SELECT COUNT(*) AS cnt FROM "${oldTable}"`).get().cnt >= 1, '旧空间的向量必须保留')
  b.close()

  // Switch back: semantic again, with no rebuild.
  const back = await openWith(384)
  assert.equal(back.spaceId, spaceA, '切回应复用同一个空间')
  const restored = await back.search('记忆卡召回', { n_results: 3 })
  assert.equal(restored.mode, 'semantic', '切回后应直接恢复语义检索，无需重建')
  assert.match(restored.results[0]?.text ?? '', /记忆卡/)
  const spaces = back.db.prepare('SELECT space_id, dim FROM embedding_spaces ORDER BY space_id').all()
  assert.equal(spaces.length, 2, '两个空间都应登记')
  assert.deepEqual(spaces.map(s => s.dim).sort(), [384, 512])
})

test('the pre-migration snapshot holds the schema it is meant to roll back to', { skip }, async t => {
  // README: "旧库首次启动原地收养 vec_memories，并在 backups/ 写迁移前快照". The snapshot was
  // taken from `#ensureSpaces()`, which runs AFTER the column migrations — so the "rollback
  // point" already contained chunk_index/archive_id/…: a backup of the damage it should undo.
  const dir = tempDir(t, 'spaces-snapshot-')
  const db = new Database(join(dir, 'memories.db'))
  loadVec(db)
  db.exec(`CREATE TABLE memories (
    id TEXT NOT NULL UNIQUE, content TEXT NOT NULL, content_hash TEXT NOT NULL UNIQUE,
    project TEXT NOT NULL DEFAULT 'general', topic TEXT NOT NULL DEFAULT 'general',
    source TEXT NOT NULL DEFAULT 'manual', timestamp TEXT NOT NULL,
    session_id TEXT NOT NULL DEFAULT '', importance REAL DEFAULT 0.5);
    CREATE VIRTUAL TABLE vec_memories USING vec0(embedding float[384]);`)
  for (let index = 0; index < 3; index += 1) {
    db.prepare("INSERT INTO memories (id, content, content_hash, timestamp) VALUES (?, ?, ?, '2026-10-01')")
      .run(`old_${index}`, `旧记忆 ${index}`, `h_${index}`)
  }
  const originalColumns = db.prepare('PRAGMA table_info(memories)').all().map(column => column.name).sort()
  db.close()

  const { store } = await openStore(t, { dir })
  const snapshots = readdirSync(join(dir, 'backups')).filter(name => name.endsWith('.db'))
  assert.equal(snapshots.length, 1, `应恰好一份迁移前快照，实际 ${snapshots.join(', ')}`)

  const snap = new Database(join(dir, 'backups', snapshots[0]), { readonly: true })
  t.after(() => { try { snap.close() } catch { /* already closed */ } })
  const snapColumns = snap.prepare('PRAGMA table_info(memories)').all().map(column => column.name).sort()
  assert.deepEqual(snapColumns, originalColumns, '快照必须是迁移前的 schema')
  for (const added of ['chunk_index', 'parent_id', 'embedded', 'archive_id', 'subject_id']) {
    assert.equal(snapColumns.includes(added), false, `快照不该含迁移后新增的 ${added}`)
  }
  assert.equal(snap.prepare('SELECT COUNT(*) AS cnt FROM memories').get().cnt, 3, '快照要保留全部行')
  assert.equal(store.countAll(), 3, '迁移后行数不变')
})

test('two instances on one palace stay consistent, even across reindex', { skip }, async t => {
  // Two DSH processes can share DSH_HOME. WAL lets both open, but vec0 writes and the reindex
  // delete-rewrite cycle are worth checking: a lost or half-indexed row here is silent.
  const dir = tempDir(t, 'spaces-multi-')
  const vector = async () => { const v = new Float32Array(384); v[0] = 1; return v }
  const open = () => {
    const store = new MemoryStore({
      memoryDir: dir, embed: vector, space: { source: 'local', kind: '', model: 'm', dim: 384 },
      sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
    })
    return store.open().then(() => { openStores.push(store); return store })
  }

  const a = await open()
  const b = await open()
  await a.store({ content: '实例 A 的记忆一', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  await b.store({ content: '实例 B 的记忆二', project: 'qq', topic: 't', timestamp: '2026-11-02T00:00:00.000Z' })
  assert.equal(a.countAll(), 2, 'A 应看到两边的写入')
  assert.equal(b.countAll(), 2)

  // Concurrent writes both land.
  const both = await Promise.allSettled([
    a.store({ content: '并发 A', project: 'qq', topic: 't', timestamp: '2026-11-03T00:00:00.000Z' }),
    b.store({ content: '并发 B', project: 'qq', topic: 't', timestamp: '2026-11-04T00:00:00.000Z' }),
  ])
  assert.deepEqual(both.map(entry => entry.status), ['fulfilled', 'fulfilled'])

  // reindex in one instance while the other writes.
  a.db.exec(`DELETE FROM "${a.vecTable}"`)
  a.db.exec('UPDATE memories SET embedded = 0')
  const [reindexed] = await Promise.allSettled([
    a.reindex(),
    b.store({ content: 'reindex 期间写入', project: 'qq', topic: 't', timestamp: '2026-11-05T00:00:00.000Z' }),
  ])
  assert.equal(reindexed.status, 'fulfilled')
  assert.equal(reindexed.value.failed, 0, 'reindex 不该失败')

  a.close(); b.close()
  openStores.length = 0

  // Reopening sees every row and a complete index.
  const after = await open()
  assert.equal(after.countAll(), 5)
  assert.equal(after.db.prepare('SELECT COUNT(*) AS cnt FROM memories WHERE embedded = 0').get().cnt, 0, '不该留下缺向量的行')
  // Query a phrase that literally occurs in a stored row; an invented phrase matches nothing.
  const ranked = await after.recallRanked('实例', { topK: 5, minScore: 0, minCoverage: 0 })
  assert.ok(ranked.count > 0)
})

test('committed writes survive a crash that leaves the WAL behind', { skip }, async t => {
  // WAL keeps committed pages in memories.db-wal until a checkpoint. A crash leaves them there;
  // opening the pair must still see every committed row.
  const dir = tempDir(t, 'spaces-wal-')
  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'm', dim: 384 }, sensitive: isSensitiveText,
    logger: silent, embedGraceMs: 0,
  })
  await store.open()
  openStores.push(store)
  await store.store({ content: '崩溃前写入的记忆', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  assert.equal(store.db.pragma('journal_mode', { simple: true }), 'wal', '必须用 WAL，否则崩溃会丢页')
  assert.ok(existsSync(join(dir, 'memories.db-wal')), 'WAL 文件应存在（此时尚未 checkpoint）')

  // Snapshot the file trio without closing (closing would checkpoint them into the main file).
  const crashed = tempDir(t, 'spaces-wal-copy-')
  for (const suffix of ['', '-wal', '-shm']) {
    if (existsSync(join(dir, `memories.db${suffix}`))) copyFileSync(join(dir, `memories.db${suffix}`), join(crashed, `memories.db${suffix}`))
  }
  const recovered = new MemoryStore({
    memoryDir: crashed, embed: async () => null,
    space: { source: 'local', kind: '', model: 'm', dim: 384 }, sensitive: isSensitiveText,
    logger: silent, embedGraceMs: 0,
  })
  await recovered.open()
  openStores.push(recovered)
  assert.equal(recovered.countAll(), 1, 'WAL 里的已提交数据不能丢')
  assert.match(recovered.listMemories({ limit: 5 }).items[0].content, /崩溃前/)
})

test('the legacy JSONL store migrates once and survives corrupt lines', { skip }, async t => {
  // `memories.jsonl` is the pre-SQLite format. It is imported only when the main database is
  // empty, then never read again. Untested until now, and undocumented in the data layout.
  const dir = tempDir(t, 'spaces-jsonl-')
  const dim = EMBEDDING_DIM
  const vector = new Float32Array(dim)
  vector[0] = 1
  const encoded = Buffer.from(vector.buffer).toString('base64')
  const good = (id, content) => JSON.stringify({
    id, content, embedding: encoded,
    metadata: { project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' },
  })
  const lines = [
    good('legacy_1', '旧格式记忆一：记忆卡召回'),
    '{ 坏行不是 JSON',
    good('legacy_2', '旧格式记忆二：向量空间'),
    JSON.stringify({ id: 'no_content' }),
    JSON.stringify({ id: 'bad_embed', content: '坏向量', embedding: 'not-base64!!' }),
    JSON.stringify({ id: 'wrong_dim', content: '维度不符', embedding: Buffer.from(new Float32Array(8).buffer).toString('base64') }),
  ]
  writeFileSync(join(dir, 'memories.jsonl'), `${lines.join('\n')}\n`)

  const { store } = await openStore(t, { dir })
  assert.equal(store.countAll(), 2, '坏行跳过、好行保留')
  const contents = store.db.prepare('SELECT content FROM memories ORDER BY content').all().map(row => row.content)
  assert.deepEqual(contents, ['旧格式记忆一：记忆卡召回', '旧格式记忆二：向量空间'])
  const ranked = await store.recallRanked('旧格式记忆', { topK: 5, minScore: 0, minCoverage: 0 })
  assert.equal(ranked.count, 2, '迁移进来的记忆应可检索')

  // The file is left untouched and NOT re-read on later opens.
  store.close()
  openStores.length = 0
  const again = new MemoryStore({
    memoryDir: dir, embed: async text => featureVector(text, EMBEDDING_DIM),
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent,
  })
  await again.open()
  openStores.push(again)
  assert.equal(again.countAll(), 2, '重开不该重复导入')

  // Documented in the data layout, or the file is invisible to the user.
  const readme = readFileSync(join(pluginDir, 'README.md'), 'utf8')
  assert.match(readme, /memories\.jsonl\s+旧版/, '数据目录要列出 memories.jsonl')
})

test('the legacy JSONL store migrates once and survives corrupt lines', { skip }, async t => {
  // `memories.jsonl` is the pre-SQLite format: imported only when the main database is empty,
  // then never read again. Untested and undocumented until round 49.
  const dir = tempDir(t, 'spaces-jsonl-')
  const dim = EMBEDDING_DIM
  const vector = new Float32Array(dim)
  vector[0] = 1
  const encoded = Buffer.from(vector.buffer).toString('base64')
  const good = (id, content) => JSON.stringify({
    id, content, embedding: encoded,
    metadata: { project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' },
  })
  writeFileSync(join(dir, 'memories.jsonl'), [
    good('legacy_1', '旧格式记忆一：记忆卡召回'),
    '{ 坏行不是 JSON',
    good('legacy_2', '旧格式记忆二：向量空间'),
    JSON.stringify({ id: 'no_content' }),
    JSON.stringify({ id: 'bad_embed', content: '坏向量', embedding: 'not-base64!!' }),
    JSON.stringify({ id: 'wrong_dim', content: '维度不符', embedding: Buffer.from(new Float32Array(8).buffer).toString('base64') }),
  ].join('\n') + '\n')

  const { store } = await openStore(t, { dir })
  assert.equal(store.countAll(), 2, '坏行跳过、好行保留')
  assert.deepEqual(
    store.db.prepare('SELECT content FROM memories ORDER BY content').all().map(row => row.content),
    ['旧格式记忆一：记忆卡召回', '旧格式记忆二：向量空间'],
  )
  const ranked = await store.recallRanked('旧格式记忆', { topK: 5, minScore: 0, minCoverage: 0, allowVector: false })
  assert.equal(ranked.count, 2, '迁移进来的记忆应可检索')

  store.close()
  openStores.length = 0
  const again = new MemoryStore({
    memoryDir: dir, embed: async text => featureVector(text, EMBEDDING_DIM),
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent,
  })
  await again.open()
  openStores.push(again)
  assert.equal(again.countAll(), 2, '重开不该重复导入')
})

test('chunks can be reassembled and the archive stays idempotent', { skip }, async t => {
  // Round 66 checked two structural promises with the same enum-and-ask method:
  //  - "chunks can be reassembled": contiguous indices, one shared parent, nothing lost;
  //  - "archive is idempotent": re-delivery is a no-op, a conflicting digest is refused.
  const dir = tempDir(t, 'spaces-integrity-')
  const { store } = await openStore(t, { dir })

  const body = Array.from({ length: 200 }, (_, index) => `第${index}段：这是一段用于检查分块完整性的正文，长度足够触发多次切分。`).join('\n')
  await store.store({ content: body, project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  const rows = store.db.prepare('SELECT id, content, parent_id, chunk_index FROM memories ORDER BY chunk_index').all()
  assert.ok(rows.length > 2, `长正文应分成多块，实际 ${rows.length}`)
  assert.deepEqual(rows.map(row => row.chunk_index), rows.map((_, index) => index), 'chunk_index 必须从 0 连续')
  assert.equal(rows[0].parent_id, null, '首块 parent 为 null')
  const parents = new Set(rows.slice(1).map(row => row.parent_id))
  assert.equal(parents.size, 1, '非首块指向同一个 parent')
  assert.equal([...parents][0], rows[0].id, 'parent 必须是首块')
  const totalLength = rows.reduce((sum, row) => sum + row.content.length, 0)
  assert.ok(totalLength >= body.length, `分块总长 ${totalLength} 不应小于原文 ${body.length}`)
  assert.ok(rows[rows.length - 1].content.includes(body.slice(-40)), '尾部内容必须完整')
})

test('re-delivering an archive is a no-op, and a conflicting body is refused', { skip }, async t => {
  const { commitArchive } = await import('../plugins/dsh-mempalace/src/archive.mjs')
  const { archiveDigest, ARCHIVE_SCHEMA_VERSION } = await import('../plugins/_shared/archive-contract.mjs')
  const dir = tempDir(t, 'spaces-idem-')
  const { store } = await openStore(t, { dir })
  const SUBJECT = 'subject_00000000-0000-4000-8000-000000000000'
  const build = (id, content) => {
    const meta = { project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z', session_id: 's', importance: 0.8, provenance: { source: 'actmem', at: '2026-11-01T00:00:00.000Z' } }
    return { archive_id: id, digest: archiveDigest({ schema_version: ARCHIVE_SCHEMA_VERSION, subject_id: SUBJECT, archive_id: id, content, meta }), content, meta }
  }
  const item = build('arch_idem_r1', '归档正文一')
  const first = await commitArchive(store, { subjectId: SUBJECT, items: [item], now: Date.now() })
  const again = await commitArchive(store, { subjectId: SUBJECT, items: [item], now: Date.now() })
  assert.equal(first.results[0].state, 'archived')
  assert.equal(again.results[0].state, 'duplicate', '重投应幂等')
  assert.equal(store.countAll(), 1, '重投不新增行')

  // Same id, different body whose digest is self-consistent → conflict, never an overwrite.
  const other = await commitArchive(store, { subjectId: SUBJECT, items: [build('arch_idem_r1', '归档正文二')], now: Date.now() })
  assert.equal(other.results[0].state, 'conflict', '同 id 不同正文应冲突')
  assert.equal(other.results[0].code, 'MEMPALACE_ARCHIVE_DIGEST_CONFLICT')
  assert.equal(store.countAll(), 1)
  assert.equal(store.listMemories({ limit: 5 }).items[0].content, '归档正文一', '已存正文不被覆盖')
})

test('concurrent writers never lose or duplicate a row', { skip }, async t => {
  // Round 67: two stores on one palace, racing on the same content (unique-hash path) and on
  // twenty distinct contents. The same body must land once, the distinct ones must all land.
  const dir = tempDir(t, 'spaces-race-')
  const make = () => {
    const store = new MemoryStore({
      memoryDir: dir, embed: async () => null,
      space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
      sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
    })
    return store.open().then(() => { openStores.push(store); return store })
  }
  const a = await make()
  const b = await make()

  const same = await Promise.allSettled([
    a.store({ content: '同一条内容被两个实例同时写', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' }),
    b.store({ content: '同一条内容被两个实例同时写', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' }),
  ])
  const states = same.map(entry => entry.status === 'fulfilled' ? entry.value.status : 'rejected').sort()
  assert.deepEqual(states, ['duplicate', 'stored'], `并发同内容应一个存一个重，实际 ${states}`)
  assert.equal(a.db.prepare("SELECT COUNT(*) AS cnt FROM memories WHERE content LIKE '同一条内容%'").get().cnt, 1)

  const jobs = []
  for (let index = 0; index < 20; index += 1) {
    const store = index % 2 === 0 ? a : b
    jobs.push(store.store({ content: `并发写入的第 ${index} 条`, project: 'qq', topic: 'bulk', timestamp: `2026-11-01T00:00:${String(index).padStart(2, '0')}.000Z` }))
  }
  const results = await Promise.allSettled(jobs)
  assert.equal(results.filter(entry => entry.status === 'fulfilled' && entry.value.status === 'stored').length, 20, '20 条并发都该存下')
  assert.equal(a.db.prepare("SELECT COUNT(*) AS cnt FROM memories WHERE content LIKE '并发写入的第%'").get().cnt, 20)

  a.close(); b.close()
  openStores.length = 0
  const after = await make()
  assert.equal(after.countAll(), 21, '重开后行数一致')
})

test('a failing embedder degrades the write but never corrupts the store', { skip }, async t => {
  // Round 67: "a failure doesn't corrupt the store". The body still lands (keyword-only), the
  // vector flag is never claimed without a vector, and the palace reopens clean afterwards.
  const dir = tempDir(t, 'spaces-failure-')
  const make = embed => new MemoryStore({
    memoryDir: dir, embed,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  const good = async () => { const vector = new Float32Array(EMBEDDING_DIM); vector[0] = 1; return vector }

  let store = make(good)
  await store.open()
  openStores.push(store)
  await store.store({ content: '基线记忆', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  const baseline = store.countAll()
  store.close()
  openStores.length = 0

  // Embedder throws: the row still lands, degraded to keyword.
  store = make(async () => { throw new Error('embedder exploded') })
  await store.open()
  openStores.push(store)
  const degraded = await store.store({ content: '嵌入失败时的写入', project: 'qq', topic: 't', timestamp: '2026-11-02T00:00:00.000Z' })
  assert.equal(degraded.status, 'stored', '嵌入失败不该让写入失败')
  assert.equal(store.countAll(), baseline + 1)
  store.close()
  openStores.length = 0

  // Wrong-width vector: never claim embedded=1 without a vector.
  store = make(async () => new Float32Array(8))
  await store.open()
  openStores.push(store)
  await store.store({ content: '维度不符时的写入', project: 'qq', topic: 't', timestamp: '2026-11-03T00:00:00.000Z' })
  const wrong = store.db.prepare("SELECT embedded FROM memories WHERE content LIKE '维度不符%'").get()
  assert.ok(wrong === undefined || wrong.embedded === 0, '维度不符时不能标记已向量化')
  store.close()
  openStores.length = 0

  // Still opens, still reads, and SQLite reports the file as sound.
  store = make(good)
  await store.open()
  openStores.push(store)
  assert.equal(store.countAll(), baseline + 2)
  const hits = await store.search('基线记忆', { n_results: 5 })
  assert.ok(hits.results.length > 0, '原有数据仍可检索')
  const check = store.db.prepare('PRAGMA integrity_check').get()
  assert.equal(check.integrity_check, 'ok', '库结构必须完好')
})

test('a slow embedder does not block the write, and the vector arrives afterwards', { skip }, async t => {
  // The grace window: the row lands immediately with embedded=0, then the background attach
  // fills the vector and flips the flag. Neither half was covered — removing the background
  // attach left the suite green.
  const dir = tempDir(t, 'spaces-late-vector-')
  let releaseEmbed
  const slow = () => new Promise(resolve => { releaseEmbed = resolve })
  const store = new MemoryStore({
    memoryDir: dir, embed: slow,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 30,
  })
  await store.open()
  openStores.push(store)

  const started = Date.now()
  const stored = await store.store({ content: '慢嵌入的记忆', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  const elapsed = Date.now() - started
  assert.equal(stored.status, 'stored')
  assert.ok(elapsed < 2000, `写入不该等慢嵌入（耗时 ${elapsed}ms）`)
  assert.equal(store.db.prepare('SELECT embedded FROM memories WHERE id = ?').get(stored.id).embedded, 0, '写入时先标 0')

  // Let the pending embed resolve, then the background attach must complete.
  const vector = new Float32Array(EMBEDDING_DIM)
  vector[0] = 1
  releaseEmbed(vector)
  await new Promise(resolve => setTimeout(resolve, 150))
  assert.equal(store.db.prepare('SELECT embedded FROM memories WHERE id = ?').get(stored.id).embedded, 1, '后台补齐后标记翻转为 1')
  assert.equal(store.db.prepare(`SELECT COUNT(*) AS cnt FROM "${store.vecTable}"`).get().cnt, 1, '向量表要有这一行')
})

test('a legacy vec_memories table is adopted in place, with a pre-migration snapshot', { skip }, async t => {
  // README: "旧库首次启动原地收养 vec_memories，并在 backups/ 写迁移前快照."
  const dir = tempDir(t, 'spaces-adopt-')
  const db = new Database(join(dir, 'memories.db'))
  loadVec(db)
  db.exec(`
    CREATE TABLE memories (id TEXT PRIMARY KEY, content TEXT NOT NULL, content_hash TEXT NOT NULL UNIQUE,
      project TEXT, topic TEXT, source TEXT, timestamp TEXT, session_id TEXT, importance REAL, embedded INTEGER DEFAULT 0,
      chunk_index INTEGER DEFAULT 0, parent_id TEXT, sensitive INTEGER DEFAULT 0);
    CREATE VIRTUAL TABLE vec_memories USING vec0(embedding float[${EMBEDDING_DIM}]);
  `)
  const vector = new Float32Array(EMBEDDING_DIM)
  vector[0] = 1
  db.prepare('INSERT INTO memories (id, content, content_hash, project, topic, timestamp, importance, embedded) VALUES (?,?,?,?,?,?,?,1)')
    .run('legacy_1', '旧库里的记忆', 'hash_legacy_1', 'qq', 't', '2026-11-01T00:00:00.000Z', 0.8)
  db.prepare("INSERT INTO vec_memories (rowid, embedding) SELECT rowid, ? FROM memories WHERE id='legacy_1'").run(Buffer.from(vector.buffer))
  db.close()

  const store = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  openStores.push(store)

  assert.equal(store.countAll(), 1, '旧数据保留')
  const tables = store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('embedding_spaces','memory_spaces')").all().map(row => row.name)
  assert.deepEqual(tables.sort(), ['embedding_spaces', 'memory_spaces'], '登记表要建出来')
  assert.ok(store.db.prepare('SELECT COUNT(*) AS cnt FROM memory_spaces').get().cnt >= 1, '旧向量要被收养')
  assert.ok(existsSync(join(dir, 'backups')), '迁移前快照目录要存在')
  assert.ok(readdirSync(join(dir, 'backups')).length >= 1, '迁移前快照要真的写出')
  const hits = await store.search('旧库里的记忆', { n_results: 5 })
  assert.ok(hits.results.length > 0, '旧数据仍可检索')
})

test('switching space keeps the old vectors and needs no rebuild on the way back', { skip }, async t => {
  // README: "切来源/维度只切活动空间，旧向量与正文都保留，切回无需重建."
  const dir = tempDir(t, 'spaces-switch-')
  const local = { source: 'local', kind: '', model: 'm', dim: EMBEDDING_DIM }
  const cloud = { source: 'cloud', kind: 'dim', model: 'c', dim: 1024 }
  const embedFor = dim => { const vector = new Float32Array(dim); vector[0] = 1; return async () => vector }
  const make = (space, dim) => {
    const store = new MemoryStore({
      memoryDir: dir, embed: embedFor(dim), space, sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
    })
    return store.open().then(() => { openStores.push(store); return store })
  }

  let store = await make(local, EMBEDDING_DIM)
  await store.store({ content: '本地有向量的记忆', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  const localId = store.spaceId
  assert.equal(store.db.prepare('SELECT embedded FROM memories').get().embedded, 1)
  assert.equal(store.db.prepare('SELECT COUNT(*) AS cnt FROM memory_spaces').get().cnt, 1, '有向量才有归属行')
  store.close()
  openStores.length = 0

  // Switch: content survives, the old space's membership is untouched.
  store = await make(cloud, 1024)
  assert.equal(store.countAll(), 1, '正文保留')
  assert.equal(store.db.prepare('SELECT COUNT(*) AS cnt FROM memory_spaces WHERE space_id = ?').get(localId).cnt, 1, '旧空间归属保留')
  await store.store({ content: '云端有向量的记忆', project: 'qq', topic: 't', timestamp: '2026-11-02T00:00:00.000Z' })
  store.close()
  openStores.length = 0

  // Switch back: only the cloud-only row lacks a local vector.
  store = await make(local, EMBEDDING_DIM)
  const missing = store.db.prepare(`
    SELECT COUNT(*) AS cnt FROM memories m WHERE NOT EXISTS (
      SELECT 1 FROM memory_spaces ms WHERE ms.memory_rowid = m.rowid AND ms.space_id = ?
    )`).get(localId).cnt
  assert.equal(missing, 1, '只应有云端那条缺本空间向量')
  const ranked = await store.recallRanked('本地有向量', { topK: 5, minScore: 0, minCoverage: 0, allowVector: true })
  assert.equal(ranked.mode, 'hybrid', '切回后向量检索立即可用，无需重建')
})

test('a palace written by an older version still opens and keeps its rows', { skip }, async t => {
  // Round 90: the upgrade path. An old file has fewer columns and no spaces registry; opening it
  // must migrate in place, snapshot first, keep every row readable, and not retro-flag old rows.
  // README also promises legacy `source='auto-capture'` rows stay and remain searchable.
  const dir = tempDir(t, 'spaces-upgrade-')
  const db = new Database(join(dir, 'memories.db'))
  db.exec(`
    CREATE TABLE memories (id TEXT PRIMARY KEY, content TEXT NOT NULL, content_hash TEXT NOT NULL UNIQUE,
      project TEXT, topic TEXT, source TEXT, timestamp TEXT, session_id TEXT, importance REAL, embedded INTEGER DEFAULT 0,
      chunk_index INTEGER DEFAULT 0, parent_id TEXT);
    INSERT INTO memories VALUES ('old_1','旧版本写入的记忆内容','h1','qq','t','auto-capture','2026-10-01T00:00:00.000Z','s1',0.7,0,0,NULL);
    INSERT INTO memories VALUES ('old_2','另一条旧记忆','h2','qq','t','manual','2026-10-02T00:00:00.000Z','s1',0.5,0,0,NULL);
  `)
  db.close()

  const { store } = await openStore(t, { dir })
  assert.equal(store.countAll(), 2, '旧行全部保留')

  const columns = store.db.prepare('PRAGMA table_info(memories)').all().map(column => column.name)
  for (const added of ['sensitive', 'archive_id', 'archive_digest', 'subject_id', 'archive_meta']) {
    assert.ok(columns.includes(added), `迁移后要有 ${added} 列`)
  }
  assert.ok(existsSync(join(dir, 'backups')), '迁移前快照目录要存在')

  // Old rows must not be retro-flagged as sensitive.
  assert.equal(store.db.prepare("SELECT sensitive FROM memories WHERE id = 'old_1'").get().sensitive, 0, '旧行不该被误标敏感')

  // Legacy capture rows survive verbatim and stay searchable (README promise).
  const legacy = store.db.prepare("SELECT source, content FROM memories WHERE id = 'old_1'").get()
  assert.equal(legacy.source, 'auto-capture', 'source 不得被改写')
  const hits = await store.search('旧版本写入', { n_results: 5 })
  assert.ok(hits.results.length > 0, '旧记忆仍可检索')

  // And the store is usable afterwards: a new write lands alongside the migrated rows.
  await store.store({ content: '升级之后新写入的记忆', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  assert.equal(store.countAll(), 3)
})
