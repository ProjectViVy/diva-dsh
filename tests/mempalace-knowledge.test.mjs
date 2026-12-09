import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MemoryStore } from '../plugins/dsh-mempalace/src/store/memory_store.mjs'
import { EMBEDDING_DIM } from '../plugins/dsh-mempalace/src/store/chunk.mjs'
import { isSensitiveText } from '../plugins/dsh-mempalace/src/recall/sensitive.mjs'
import { MempalaceService } from '../plugins/dsh-mempalace/src/service.mjs'
import { resolveConfig } from '../plugins/dsh-mempalace/src/config.mjs'
import { createTools } from '../plugins/dsh-mempalace/src/tools.mjs'
import { commitKeyFor, evaluateKnowledgeChecks } from '../plugins/dsh-mempalace/src/knowledge/checks.mjs'

const pluginDir = fileURLToPath(new URL('../plugins/dsh-mempalace/', import.meta.url))
const nativeReady = existsSync(join(pluginDir, 'node_modules/better-sqlite3'))
  && existsSync(join(pluginDir, 'node_modules/sqlite-vec'))
const silent = { warn() {}, info() {}, error() {} }
const CHECKS = { provenance: true, conflict: true, integrity: true, retrieval: true }
const scope = 'knowledge:conflict:vivy'
const upsert = { op: 'upsert_triple', subject: 'Alice', predicate: 'likes', object: 'tea', project: 'persona:vivy:soul' }

/** Stores/services opened by the running test; all are closed before the temp dir is removed. */
const openHandles = []

function tempDir(t) {
  const base = resolve('.artifacts/test-tmp')
  mkdirSync(base, { recursive: true })
  const dir = mkdtempSync(join(base, 'knowledge-'))
  t.after(async () => {
    // Windows refuses to delete a directory that still holds an open SQLite handle.
    while (openHandles.length > 0) {
      const handle = openHandles.pop()
      try {
        if (typeof handle.close === 'function') handle.close()
        else if (typeof handle.dispose === 'function') await handle.dispose()
      } catch { /* already closed */ }
    }
    rmSync(dir, { recursive: true, force: true })
  })
  return dir
}
async function openStore(t) {
  const store = new MemoryStore({ memoryDir: tempDir(t), embed: async () => new Float32Array(EMBEDDING_DIM), logger: silent })
  await store.open()
  openHandles.push(store)
  return store
}
const SUBJECT_ID = 'subject_11111111-1111-1111-1111-111111111111'
async function openService(t) {
  const service = new MempalaceService({
    stateDir: tempDir(t),
    config: resolveConfig({}, {}),
    logger: silent,
    subject: async () => SUBJECT_ID,
  })
  openHandles.push(service)
  await service.ready()
  return service
}
const ledgerRows = store => store.db
  .prepare('SELECT revision, state, ops, inverse FROM knowledge_commits ORDER BY revision').all()
const rowEntry = (rows, revision) => rows.find(row => Number(row.revision) === revision)
const request = (subjectId, commitKey, expectedRevision, ops, checks = CHECKS) =>
  ({ subjectId, assetScope: scope, commitKey, expectedRevision, ops, checks })
const active = (store, object) => store.queryEntity('Alice').facts.find(fact => fact.predicate === 'likes' && fact.object === object && fact.valid_to === null)
const fact = (store, object) => store.queryEntity('Alice').facts.find(item => item.predicate === 'likes' && item.object === object)

test('a knowledge commit stores one live revision with a digest', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const store = await openStore(t)
  const result = store.commitKnowledge(request('subject_a', 'k1', 0, [upsert]))
  assert.equal(result.revision, 1)
  assert.match(result.digest, /^[0-9a-f]{64}$/)
  assert.equal(store.knowledgeStatus({ subjectId: 'subject_a', assetScope: scope }).commits[0].state, 'live')
  assert.ok(active(store, 'tea'))
})

test('the same commit key replays the first revision and never writes twice', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const store = await openStore(t)
  const first = store.commitKnowledge(request('subject_a', 'k1', 0, [upsert]))
  const replay = store.commitKnowledge(request('subject_a', 'k1', 0, [upsert]))
  assert.deepEqual(replay, first)
  assert.equal(store.knowledgeStatus({ subjectId: 'subject_a', assetScope: scope }).commits.length, 1)
  assert.throws(() => store.commitKnowledge(request('subject_a', 'k1', 0, [{ ...upsert, object: 'coffee' }])),
    error => error.code === 'MEMPALACE_KNOWLEDGE_CONFLICT')
})

test('a commit compares and swaps on the expected revision', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const store = await openStore(t)
  store.commitKnowledge(request('subject_a', 'k1', 0, [upsert]))
  assert.throws(() => store.commitKnowledge(request('subject_a', 'k2', 0, [upsert])),
    error => error.code === 'MEMPALACE_KNOWLEDGE_REVISION')
  assert.equal(store.knowledgeStatus({ subjectId: 'subject_a', assetScope: scope }).commits.length, 1)
})

test('every required check must pass before a commit is applied', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const store = await openStore(t)
  assert.throws(() => store.commitKnowledge(request('subject_a', 'k1', 0, [upsert], { ...CHECKS, retrieval: false })),
    error => error.code === 'MEMPALACE_KNOWLEDGE_CHECKS')
  assert.equal(store.knowledgeStatus({ subjectId: 'subject_a', assetScope: scope }).commits.length, 0)
  assert.equal(active(store, 'tea'), undefined)
})

test('invalidation and rollback change only validity, never delete history', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const store = await openStore(t)
  store.commitKnowledge(request('subject_a', 'k1', 0, [upsert]))
  const id = fact(store, 'tea').id
  const second = store.commitKnowledge(request('subject_a', 'k2', 1, [{ op: 'invalidate_triple', tripleId: id }]))
  assert.equal(second.revision, 2)
  assert.equal(active(store, 'tea'), undefined)
  const rolled = store.rollbackKnowledge({ subjectId: 'subject_a', assetScope: scope, commitKey: 'r1', targetRevision: 1 })
  assert.equal(rolled.revision, 3)
  assert.equal(rolled.restoresRevision, 1)
  assert.ok(active(store, 'tea'))
  assert.equal(store.rollbackKnowledge({ subjectId: 'subject_a', assetScope: scope, commitKey: 'r1', targetRevision: 1 }).revision, 3,
    'the same rollback key and target replays instead of writing twice')
  assert.throws(() => store.rollbackKnowledge({ subjectId: 'subject_a', assetScope: scope, commitKey: 'r1', targetRevision: 0 }),
    error => error.code === 'MEMPALACE_KNOWLEDGE_CONFLICT', 'a reused rollback key may not restore another revision')
  assert.throws(() => store.rollbackKnowledge({ subjectId: 'subject_a', assetScope: scope, commitKey: 'r2', targetRevision: 0 }),
    error => error.code === 'MEMPALACE_KNOWLEDGE_TARGET')
})

test('rolling back to zero revokes every commit in the range', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const store = await openStore(t)
  store.commitKnowledge(request('subject_a', 'k1', 0, [upsert]))
  const id = fact(store, 'tea').id
  store.commitKnowledge(request('subject_a', 'k2', 1, [{ op: 'invalidate_triple', tripleId: id }]))
  const rolled = store.rollbackKnowledge({ subjectId: 'subject_a', assetScope: scope, commitKey: 'r1', targetRevision: 0 })
  assert.equal(rolled.restoresRevision, 0)
  assert.equal(active(store, 'tea'), undefined)
  const status = store.knowledgeStatus({ subjectId: 'subject_a', assetScope: scope })
  assert.equal(status.commits.length, 3)
  assert.equal(status.commits.filter(commit => commit.state === 'live').length, 1)
})

test('status can resolve commit keys for unknown-outcome reconciliation', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const store = await openStore(t)
  const first = store.commitKnowledge(request('subject_a', 'k1', 0, [upsert]))
  const status = store.knowledgeStatus({ subjectId: 'subject_a', commitKeys: ['k1', 'missing'] })
  assert.deepEqual(status.commits.map(commit => commit.commitKey), ['k1'])
  assert.equal(status.commits[0].revision, first.revision)
})

test('an omitted expected revision tracks the head revision', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const store = await openStore(t)
  const unanchored = commitKey => ({ subjectId: 'subject_a', assetScope: scope, commitKey, ops: [upsert], checks: CHECKS })
  assert.equal(store.knowledgeHeadRevision({ subjectId: 'subject_a', assetScope: scope }), 0)
  const first = store.commitKnowledge(unanchored('k1'))
  assert.equal(first.revision, 1)
  assert.equal(store.knowledgeHeadRevision({ subjectId: 'subject_a', assetScope: scope }), 1)
  const second = store.commitKnowledge(unanchored('k2'))
  assert.equal(second.revision, 2, 'an omitted anchor follows the live head instead of hard-coding zero')
  assert.equal(store.knowledgeHeadRevision({ subjectId: 'subject_a', assetScope: scope }), 2)
  // An explicit anchor is still compared strictly.
  assert.throws(() => store.commitKnowledge({ ...unanchored('k3'), expectedRevision: 0 }),
    error => error.code === 'MEMPALACE_KNOWLEDGE_REVISION')
  assert.throws(() => store.commitKnowledge({ ...unanchored('k4'), expectedRevision: -1 }),
    error => error.code === 'MEMPALACE_KNOWLEDGE_INVALID')
  assert.throws(() => store.knowledgeHeadRevision({ subjectId: '', assetScope: scope }),
    error => error.code === 'MEMPALACE_KNOWLEDGE_INVALID')
  assert.equal(store.knowledgeStatus({ subjectId: 'subject_a', assetScope: scope }).commits.length, 2)
})

test('a reused commit key with different content writes nothing', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const store = await openStore(t)
  store.commitKnowledge(request('subject_a', 'k1', 0, [upsert]))
  const before = store.knowledgeStatus({ subjectId: 'subject_a', assetScope: scope }).commits.length
  assert.throws(() => store.commitKnowledge(request('subject_a', 'k1', 0, [{ ...upsert, object: 'coffee' }])),
    error => error.code === 'MEMPALACE_KNOWLEDGE_CONFLICT')
  assert.equal(store.knowledgeStatus({ subjectId: 'subject_a', assetScope: scope }).commits.length, before)
  assert.equal(active(store, 'coffee'), undefined)
})

test('commit keys are namespaced under kg: and stable per payload', () => {
  const op = { op: 'upsert_triple', subject: 'Alice', predicate: 'likes', object: 'tea' }
  const key = commitKeyFor({ subjectId: 'subject_a', assetScope: scope, op })
  assert.match(key, /^kg:/)
  assert.ok(!key.startsWith('evo:'), 'the kg: namespace stays isolated from evolution keys')
  assert.equal(key, commitKeyFor({ subjectId: 'subject_a', assetScope: scope, op: { ...op } }))
  assert.notEqual(key, commitKeyFor({ subjectId: 'subject_a', assetScope: scope, op: { ...op, object: 'coffee' } }))
})

test('knowledge checks evaluate to four booleans', () => {
  const checks = evaluateKnowledgeChecks({ op: { op: 'upsert_entity', entityId: 'ent_1', name: 'Alice' }, provenance: { source: 'panel' } })
  assert.deepEqual(Object.keys(checks).sort(), ['conflict', 'integrity', 'provenance', 'retrieval'])
  for (const value of Object.values(checks)) assert.equal(typeof value, 'boolean')
  assert.ok(Object.values(checks).every(Boolean), 'a well-formed write passes every check')
  const broken = evaluateKnowledgeChecks({ op: { op: 'upsert_entity' } })
  assert.equal(broken.integrity, false, 'an entity op without a name fails integrity')
  assert.equal(evaluateKnowledgeChecks({ op: { op: 'teleport' } }).conflict, false, 'an unknown op fails conflict')
})

test('service writes entities, triples and invalidations through one ledger', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const service = await openService(t)
  const entity = await service.addEntity({ name: 'Alice', entity_type: 'person', properties: { role: 'dev' } })
  assert.equal(entity.status, 'created')
  assert.equal(entity.revision, 1)
  const triple = await service.addTriple({ subject: 'Alice', predicate: 'likes', object: 'tea', project: 'persona:vivy:soul' })
  assert.equal(triple.revision, 2)
  assert.equal(typeof triple.id, 'number')
  const invalidated = await service.invalidateFact('Alice', 'likes', 'tea')
  assert.equal(invalidated.status, 'invalidated')
  assert.equal(invalidated.revision, 3)

  const rows = ledgerRows(service.store)
  assert.deepEqual(rows.map(row => Number(row.revision)), [1, 2, 3])
  assert.equal(JSON.parse(rowEntry(rows, 1).ops)[0].op, 'upsert_entity')
  assert.equal(JSON.parse(rowEntry(rows, 1).inverse)[0].op, 'restore_entity')
  assert.equal(JSON.parse(rowEntry(rows, 2).ops)[0].op, 'upsert_triple')
  assert.equal(JSON.parse(rowEntry(rows, 3).ops)[0].op, 'invalidate_triple')
  assert.equal(rows.filter(row => row.state === 'live').length, 1)

  const updated = await service.addEntity({ name: 'Alice', entity_type: 'engineer' })
  assert.equal(updated.status, 'updated')
  assert.equal(updated.revision, 4)
  const updateRow = rowEntry(ledgerRows(service.store), 4)
  assert.equal(JSON.parse(updateRow.ops)[0].op, 'set_entity')
  assert.equal(JSON.parse(updateRow.inverse)[0].op, 'restore_entity')

  const ledger = await service.listKnowledgeCommits({})
  assert.equal(ledger.commits.length, 4)
  assert.equal(ledger.commits[0].revision, 4)
})

test('knowledge tools write through the ledger and report the revision', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const service = await openService(t)
  const definitions = createTools(service)
  const fact = definitions.find(tool => tool.name === 'memory_fact')
  const added = await fact.execute({ action: 'add', subject: 'Alice', predicate: 'likes', object: 'tea', project: 'persona:vivy:soul' }, {})
  assert.match(added.text, /r1\b/)
  assert.equal(added.data.revision, 1)
  const ended = await fact.execute({ action: 'invalidate', subject: 'Alice', predicate: 'likes', object: 'tea' }, {})
  assert.match(ended.text, /r2\b/)
  assert.equal(ended.data.revision, 2)

  const rows = ledgerRows(service.store)
  assert.equal(JSON.parse(rows[0].ops)[0].op, 'upsert_triple')
  assert.equal(JSON.parse(rows[1].ops)[0].op, 'invalidate_triple')
  assert.equal(rows.length, 2)
})

test('lists knowledge commits newest first with scope and limit filters', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const store = await openStore(t)
  const other = 'knowledge:conflict:other'
  const commit = (subjectId, commitKey, expectedRevision, object, assetScope = scope) =>
    store.commitKnowledge({
      subjectId,
      assetScope,
      commitKey,
      expectedRevision,
      ops: [{ op: 'upsert_triple', subject: 'Alice', predicate: 'likes', object, project: 'persona:vivy:soul' }],
      checks: CHECKS,
    })
  commit('subject_a', 'k1', 0, 'first')
  commit('subject_a', 'k2', 0, 'second', other)
  commit('subject_a', 'k3', 1, 'third')
  commit('subject_b', 'k4', 0, 'fourth')

  // Fixed timestamps make created_at, not insertion order, decide the sequence.
  const stamp = (commitKey, createdAt) =>
    store.db.prepare('UPDATE knowledge_commits SET created_at = ? WHERE commit_key = ?').run(createdAt, commitKey)
  stamp('k3', '2026-01-03T00:00:00.000Z')
  stamp('k1', '2026-01-02T00:00:00.000Z')
  stamp('k2', '2026-01-01T00:00:00.000Z')

  const all = store.listKnowledgeCommits({ subjectId: 'subject_a' })
  assert.deepEqual(all.commits.map(commit => commit.commitKey), ['k3', 'k1', 'k2'])
  assert.equal(all.commits[0].revision, 2)
  assert.equal(all.commits[0].state, 'live')
  assert.equal(all.commits[1].state, 'superseded')
  const scoped = store.listKnowledgeCommits({ subjectId: 'subject_a', assetScope: scope })
  assert.deepEqual(scoped.commits.map(commit => commit.commitKey), ['k3', 'k1'])
  const limited = store.listKnowledgeCommits({ subjectId: 'subject_a', limit: 1 })
  assert.deepEqual(limited.commits.map(commit => commit.commitKey), ['k3'])
  assert.deepEqual(store.listKnowledgeCommits({ subjectId: 'subject_b' }).commits.map(commit => commit.commitKey), ['k4'])
  assert.deepEqual(store.listKnowledgeCommits({ subjectId: 'subject_a', assetScope: '' }).commits.length, 3)

  // Equal timestamps fall back to rowid, newest insert first.
  stamp('k2', '2026-01-02T00:00:00.000Z')
  assert.deepEqual(store.listKnowledgeCommits({ subjectId: 'subject_a' }).commits.map(commit => commit.commitKey),
    ['k3', 'k2', 'k1'])

  assert.throws(() => store.listKnowledgeCommits({ subjectId: '' }),
    error => error.code === 'MEMPALACE_KNOWLEDGE_INVALID')
})

test('concurrent entity writes report what the ledger actually did', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // `addEntity` reads the row, then awaits the ledger (which needs its head revision), then
  // writes. Two concurrent callers both see "absent", so both used to answer `created` for
  // the same entity — a lie the caller cannot detect. The ledger records `existed` inside
  // the write transaction, so that is the honest source.
  const { MempalaceService } = await import('../plugins/dsh-mempalace/src/service.mjs')
  const { resolveConfig } = await import('../plugins/dsh-mempalace/src/config.mjs')
  const dir = tempDir(t)
  const service = new MempalaceService({
    stateDir: dir,
    home: dir,
    config: resolveConfig({}, {}),
    logger: silent,
    subject: async () => SUBJECT_ID,
  })
  await service.ready()
  t.after(() => { void service.dispose() })

  // Sequential baseline: create then update.
  const first = await service.addEntity({ name: 'Twin', entity_type: 'project' })
  const second = await service.addEntity({ name: 'Twin', entity_type: 'person' })
  assert.equal(first.status, 'created')
  assert.equal(second.status, 'updated')

  // Concurrent: exactly one create, one update — never two creates.
  const raced = await Promise.all([
    service.addEntity({ name: 'Race', entity_type: 'project' }),
    service.addEntity({ name: 'Race', entity_type: 'person' }),
  ])
  const statuses = raced.map(entry => entry.status).sort()
  assert.deepEqual(statuses, ['created', 'updated'], `并发应一建一改，实际 ${statuses.join(',')}`)
  assert.equal(service.store.db.prepare("SELECT COUNT(*) AS cnt FROM entities WHERE name = 'Race'").get().cnt, 1)
  // Revisions stay distinct and ordered.
  assert.notEqual(raced[0].revision, raced[1].revision)
})

test('concurrent triples with the same subject and predicate both land', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  const { MempalaceService } = await import('../plugins/dsh-mempalace/src/service.mjs')
  const { resolveConfig } = await import('../plugins/dsh-mempalace/src/config.mjs')
  const dir = tempDir(t)
  const service = new MempalaceService({
    stateDir: dir, home: dir, config: resolveConfig({}, {}), logger: silent, subject: async () => SUBJECT_ID,
  })
  await service.ready()
  t.after(() => { void service.dispose() })

  const results = await Promise.all([
    service.addTriple({ subject: 'svc', predicate: 'uses', object: 'alpha' }),
    service.addTriple({ subject: 'svc', predicate: 'uses', object: 'beta' }),
  ])
  assert.equal(results.length, 2)
  const facts = service.store.db.prepare('SELECT object FROM triples ORDER BY id').all()
  assert.equal(facts.length, 2, '两条事实都该落库')
  assert.notEqual(results[0].revision, results[1].revision, '两条提交各占一个修订')
})

test('errors a caller can actually hit carry an actionable hint', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // A code with no hint leaves the caller stuck: `expected revision 5, current 0` says what
  // went wrong but not what to do. Static scanning cannot tell whether a hint reaches the
  // caller, so trigger each error and inspect what is thrown.
  const dir = tempDir(t)
  const service = new MempalaceService({ stateDir: dir, home: dir, config: resolveConfig({}, {}), logger: silent, subject: async () => SUBJECT_ID })
  await service.ready()
  t.after(() => { void service.dispose() })

  const op = { op: 'upsert_triple', subject: 'a', predicate: 'b', object: 'c', confidence: 1, project: 'g' }
  const cases = [
    ['修订冲突', () => service.knowledgeWrite({ op, expectedRevision: 5, commitKey: 'hint-1' })],
    ['失效不存在的三元组', () => service.knowledgeWrite({ op: { op: 'invalidate_triple', tripleId: 999999 }, commitKey: 'hint-2' })],
    ['未知 op', () => service.knowledgeWrite({ op: { op: 'nope' }, commitKey: 'hint-3' })],
    ['缺必填字段', () => service.knowledgeWrite({ op: { op: 'upsert_triple', subject: 'a' }, commitKey: 'hint-4' })],
    ['回滚到不存在的修订', () => service.knowledgeRollback({ assetScope: 'knowledge:graph', targetRevision: 9, commitKey: 'hint-5' })],
  ]
  for (const [label, run] of cases) {
    await assert.rejects(run, error => {
      assert.equal(typeof error.code, 'string', `${label} 应带 code`)
      assert.equal(typeof error.hint, 'string', `${label} 应带可操作的 hint`)
      assert.ok(error.hint.length >= 8, `${label} 的 hint 太短，等于没写：${error.hint}`)
      return true
    })
  }

  // The four-check failure must say WHICH check failed and what it means, not just a code.
  await assert.rejects(
    () => service.knowledgeWrite({ op: { op: 'nope' }, commitKey: 'hint-6' }),
    error => {
      assert.equal(error.code, 'MEMPALACE_KNOWLEDGE_CHECKS')
      assert.match(error.hint, /op 必须是已知的写入动作/)
      return true
    },
  )
})

test('the ledger keeps the identity, order and read-only surface the README promises', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // README promises three specific things about the ledger that no test covered:
  //   knowledgeId = kn_ + sha256(subjectId\0assetScope).slice(0,32), stable per pair;
  //   listing ordered by created_at desc with write order breaking ties;
  //   no write membership on the panel API (writes go through internal IPC only).
  const { createHash } = await import('node:crypto')
  const dir = tempDir(t)
  const service = new MempalaceService({ stateDir: dir, home: dir, config: resolveConfig({}, {}), logger: silent, subject: async () => SUBJECT_ID })
  await service.ready()
  t.after(() => { void service.dispose() })

  const SCOPE = 'knowledge:graph'
  const expectedId = `kn_${createHash('sha256').update(`${SUBJECT_ID}\0${SCOPE}`).digest('hex').slice(0, 32)}`
  const provenance = { source: 'test', at: '2026-10-01T00:00:00.000Z' }
  const op = object => ({ op: 'upsert_triple', subject: 'svc', predicate: 'uses', object, confidence: 1, project: 'g' })

  const first = await service.knowledgeWrite({ op: op('a'), expectedRevision: 0, commitKey: 'id-1', provenance })
  assert.equal(first.knowledgeId, expectedId, 'knowledgeId 必须符合文档公式')
  const second = await service.knowledgeWrite({ op: op('b'), expectedRevision: 1, commitKey: 'id-2', provenance })
  assert.equal(second.knowledgeId, first.knowledgeId, '同一 (subject, scope) 恒定映射到同一账本')

  const listed = await service.listKnowledgeCommits({ assetScope: SCOPE })
  const revisions = listed.commits.map(commit => commit.revision)
  assert.deepEqual(revisions, [...revisions].sort((a, b) => b - a), '账本按时间倒序')
  assert.equal(revisions.length, 2)

  // The panel API must be read-only for the ledger: GET /knowledge/commits and nothing else.
  const http = readFileSync(join(pluginDir, 'src/http.mjs'), 'utf8')
  const commitRoutes = [...http.matchAll(/route === '(\/knowledge\/commits[^']*)'[\s\S]{0,90}?req\.method === '(\w+)'/g)]
    .map(match => match[2])
  assert.ok(commitRoutes.length > 0, '账本路由应存在')
  assert.deepEqual([...new Set(commitRoutes)], ['GET'], '账本只读')
  assert.doesNotMatch(http, /route === '[^']*(?:rollback|publish)[^']*'/, '公开 API 不该有 rollback/publish')

  // The panel card is deliberately refresh-only.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
  const cardStart = client.indexOf('function LedgerCard')
  // Bound the slice at the NEXT top-level function; searching for a named one missed and
  // swallowed the entity/fact forms, whose buttons then looked like ledger writes.
  const nextFunction = client.indexOf('\n    function ', cardStart + 10)
  const card = client.slice(cardStart, nextFunction === -1 ? cardStart + 4000 : nextFunction)
  assert.match(card, /知识版本账本（只读）/)
  // Labels appear as `button(busy ? '读取中…' : '刷新', …)`, so capture every quoted string
  // inside a button(...) call rather than assuming one shape.
  const cardButtons = [...card.matchAll(/button\(([^)]*)/g)]
    .flatMap(match => [...match[1].matchAll(/'([^']+)'/g)].map(label => label[1]))
  assert.ok(cardButtons.includes('刷新'), `卡片应有一个刷新按钮，实际 ${cardButtons.join(', ')}`)
  const extra = cardButtons.filter(label => !/刷新|读取中/.test(label))
  assert.deepEqual(extra, [], `卡片除刷新外不该有别的按钮：${extra.join(', ')}`)
  assert.doesNotMatch(card, /POST|rollback|commit\(/, '卡片不该发起写入')
})

test('the ledger promises in the README hold exactly', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // README 196–199 makes four precise promises. Each was described but never asserted, so a
  // regression in any of them would have been invisible.
  const { createHash } = await import('node:crypto')
  const store = await openStore(t)

  // 196: knowledgeId = kn_ + sha256(subjectId \0 assetScope).slice(0, 32)
  const expectedId = `kn_${createHash('sha256').update(`${'subject_a'}\0${scope}`, 'utf8').digest('hex').slice(0, 32)}`
  const first = store.commitKnowledge(request('subject_a', 'k-formula', 0, [upsert]))
  assert.equal(first.knowledgeId, expectedId, 'knowledgeId 必须按文档公式生成')

  // 197: replaying the same commitKey returns the first revision and writes nothing.
  const before = ledgerRows(store).length
  const replay = store.commitKnowledge(request('subject_a', 'k-formula', 0, [upsert]))
  assert.equal(replay.revision, first.revision, '同 key 重放应返回首次修订')
  assert.equal(ledgerRows(store).length, before, '重放不写新行')

  // 198: expectedRevision is compare-and-swap; a mismatch is refused by name.
  assert.throws(
    () => store.commitKnowledge(request('subject_a', 'k-cas', 99, [upsert])),
    error => error.code === 'MEMPALACE_KNOWLEDGE_REVISION',
    '错误 expectedRevision 应返回 REVISION',
  )

  // 199: all four checks must be true, and a failure writes nothing.
  const rowsBefore = ledgerRows(store).length
  for (const missing of ['provenance', 'conflict', 'integrity', 'retrieval']) {
    assert.throws(
      () => store.commitKnowledge(request('subject_a', `k-chk-${missing}`, undefined,
        [upsert], { ...CHECKS, [missing]: false })),
      error => {
        assert.equal(error.code, 'MEMPALACE_KNOWLEDGE_CHECKS')
        assert.match(String(error.message), new RegExp(missing), `错误信息要指出缺的是 ${missing}`)
        return true
      },
    )
  }
  assert.equal(ledgerRows(store).length, rowsBefore, '检查不通过时账本不变')
})

test('the ledger query honours its documented filters, order and limit', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // README 174–179: assetScope optional (all scopes when omitted), limit 1–200 default 50,
  // created_at desc with same-millisecond ties in reverse write order.
  const store = await openStore(t)
  for (const [scope, key] of [['default', 'q1'], ['assets', 'q2'], ['assets', 'q3']]) {
    store.commitKnowledge(request('subject_a', key, undefined, [upsert], CHECKS))
  }
  // The helper pins one scope; issue the second scope directly.
  store.commitKnowledge({ subjectId: 'subject_a', assetScope: 'assets', commitKey: 'q4', ops: [upsert], checks: CHECKS })

  const all = store.listKnowledgeCommits({ subjectId: 'subject_a', limit: 50 })
  assert.ok(all.commits.length >= 3, `省略 assetScope 应返回全部，实际 ${all.commits.length}`)
  const scoped = store.listKnowledgeCommits({ subjectId: 'subject_a', assetScope: scope, limit: 50 })
  assert.ok(scoped.commits.length >= 1, '按 scope 过滤应命中')
  assert.ok(scoped.commits.every(row => row.assetScope === scope), '过滤结果必须都属于该 scope')

  const times = all.commits.map(row => String(row.createdAt))
  assert.ok(times.every((time, index) => index === 0 || times[index - 1] >= time), 'created_at 必须倒序')

  assert.equal(store.listKnowledgeCommits({ subjectId: 'subject_a', limit: 1 }).commits.length, 1, 'limit=1 生效')
  // Clamping has to be exact: ">= 1" and "<= 200" both pass when the value is not clamped at all,
  // which is how the first counter-test slipped through.
  const total = store.listKnowledgeCommits({ subjectId: 'subject_a', limit: 50 }).commits.length
  assert.ok(total > 2, `需要多于 2 条提交才能区分钳制，实际 ${total}`)
  assert.equal(store.listKnowledgeCommits({ subjectId: 'subject_a', limit: 0 }).commits.length, 1, 'limit=0 钳到下限 1')
  assert.equal(store.listKnowledgeCommits({ subjectId: 'subject_a', limit: 999 }).commits.length, Math.min(200, total), 'limit=999 钳到上限 200 或返回全部')

  // Same-millisecond ties resolve newest-write-first.
  for (let index = 0; index < 6; index += 1) {
    store.commitKnowledge({ subjectId: 'subject_a', assetScope: 'burst', commitKey: `burst-${index}`, ops: [upsert], checks: CHECKS })
  }
  const burst = store.listKnowledgeCommits({ subjectId: 'subject_a', assetScope: 'burst', limit: 50 }).commits
  const revisions = burst.map(row => Number(row.revision))
  assert.ok(revisions.every((value, index) => index === 0 || revisions[index - 1] >= value), `同毫秒也要新的在前，实际 ${revisions}`)
})

test('every ledger-backed write returns a revision, and the panel shows it', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Round 102 I wrongly "fixed" three toasts by dropping `r${saved.revision}`; an older test
  // caught it. The distinction that matters: `store.addEntity` bypasses the ledger and returns
  // `{status, id}`, while `service.addEntity` commits through it and returns a revision. Pin the
  // service layer for all three, so nobody has to rediscover this by breaking the UI.
  const home = mkdtempSync(join(process.cwd(), '.artifacts/test-tmp', `mempalace-rev-${Date.now()}-`))
  t.after(() => { rmSync(home, { recursive: true, force: true }) })
  const service = new MempalaceService({
    stateDir: join(home, 'mempalace'), home, config: resolveConfig({}, {}), logger: silent,
    subject: async () => SUBJECT_ID,
  })
  await service.ready()
  t.after(() => { void service.dispose() })

  const entity = await service.addEntity({ name: 'rev-entity', entity_type: 'project', properties: {} })
  assert.equal(typeof entity.revision, 'number', 'service.addEntity 必须返回 revision')
  assert.ok(['created', 'updated'].includes(entity.status))

  const triple = await service.addTriple({ subject: 'rev-entity', predicate: 'likes', object: 'tea', confidence: 1, project: 'g' })
  assert.equal(typeof triple.revision, 'number', 'service.addTriple 必须返回 revision')

  const invalidated = await service.invalidateTriple(triple.id, new Date().toISOString())
  assert.equal(typeof invalidated.revision, 'number', 'service.invalidateTriple 必须返回 revision')
  assert.ok(invalidated.revision > triple.revision, 'revising moves the ledger forward')

  // The store layer is the one WITHOUT a revision — that asymmetry is the trap.
  const storeEntity = service.store.addEntity({ name: 'store-entity', entity_type: 'project', properties: {} })
  assert.deepEqual(Object.keys(storeEntity).sort(), ['id', 'status'], 'store.addEntity 不返回 revision（绕过账本）')

  // And the panel must render the revision it is given.
  const client = readFileSync(join(pluginDir, 'src/client.js'), 'utf8')
  assert.equal((client.match(/saved\.revision/g) ?? []).length, 3, '三处成功提示都要显示修订号')
})

test('the README promises about the ledger hold, item by item', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Round 108 walked the README's hard promises and verified each against real behaviour.
  const store = await openStore(t)
  const subject = SUBJECT_ID
  const scope = 'g'
  const allTrue = { provenance: true, conflict: true, integrity: true, retrieval: true }
  const provenance = { source: 'actmem', at: new Date().toISOString() }
  const count = table => store.db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c

  // Promise: 四项检查必须全为 true 才落账，缺一项返回 MEMPALACE_KNOWLEDGE_CHECKS，账本与三元组都不变
  for (const missing of ['provenance', 'conflict', 'integrity', 'retrieval']) {
    const before = { commits: count('knowledge_commits'), triples: count('triples') }
    assert.throws(
      () => store.commitKnowledge({
        subjectId: subject, assetScope: scope, commitKey: `deny-${missing}`, expectedRevision: 0,
        checks: { ...allTrue, [missing]: false }, provenance,
        ops: [{ op: 'upsert_entity', entityId: 'e1', name: 'x' }],
      }),
      error => error.code === 'MEMPALACE_KNOWLEDGE_CHECKS',
      `${missing}=false 必须被拒`,
    )
    assert.equal(count('knowledge_commits'), before.commits, `${missing}=false 时账本不得变`)
    assert.equal(count('triples'), before.triples, `${missing}=false 时三元组不得变`)
  }

  // Promise: rollback appends a revision, records restores_revision, marks the old head rolled_back
  let revision = 0
  for (let index = 1; index <= 3; index += 1) {
    revision = store.commitKnowledge({
      subjectId: subject, assetScope: scope, commitKey: `c${index}`, expectedRevision: revision,
      checks: allTrue, provenance, ops: [{ op: 'upsert_entity', entityId: `e${index}`, name: `n${index}` }],
    }).revision
  }
  assert.equal(revision, 3, '三次提交得到 r3')

  const rolled = store.rollbackKnowledge({ subjectId: subject, assetScope: scope, commitKey: 'rb1', targetRevision: 1 })
  assert.equal(rolled.revision, 4, '回滚追加新修订')

  const states = store.db.prepare('SELECT revision, state, restores_revision FROM knowledge_commits WHERE subject_id = ? ORDER BY revision').all(subject)
  // The column is what the ledger records; the view does not surface it separately.
  assert.equal(states.find(row => row.revision === 4).restores_revision, 1, '账本记录 restores_revision=1')
  assert.equal(states.find(row => row.revision === 3).state, 'rolled_back', '原 head 标记为 rolled_back')
  assert.equal(states.find(row => row.revision === 4).state, 'live', '新修订是 live')

  // Promise: 目标修订必须早于当前 head
  assert.throws(
    () => store.rollbackKnowledge({ subjectId: subject, assetScope: scope, commitKey: 'rb2', targetRevision: 3 }),
    error => error.code === 'MEMPALACE_KNOWLEDGE_TARGET',
    '回滚到已被回滚的 head 必须被拒',
  )
})

test('the commitKey, CAS and isolation promises hold', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Round 109: three README promises that had no direct assertion.
  const store = await openStore(t)
  const subject = SUBJECT_ID
  const scope = 'g'
  const checks = { provenance: true, conflict: true, integrity: true, retrieval: true }
  const provenance = { source: 'actmem', at: new Date().toISOString() }
  const request = (key, expected) => ({
    subjectId: subject, assetScope: scope, commitKey: key, expectedRevision: expected,
    checks, provenance, ops: [{ op: 'upsert_entity', entityId: 'e1', name: 'x' }],
  })

  // "每次提交必须给出 commitKey"
  assert.throws(() => store.commitKnowledge(request('', 0)),
    error => error.code === 'MEMPALACE_KNOWLEDGE_INVALID', '空 commitKey 必须被拒')

  // "同一 key 重放返回首次落账的修订，不重复写入"
  const first = store.commitKnowledge(request('same-key', 0))
  const replay = store.commitKnowledge(request('same-key', 0))
  assert.equal(replay.revision, first.revision, '重放返回同一修订')
  assert.equal(store.db.prepare('SELECT COUNT(*) AS c FROM knowledge_commits').get().c, 1, '重放不写第二行')

  // "提交按 expectedRevision 比较并交换…不匹配返回 MEMPALACE_KNOWLEDGE_REVISION"
  assert.throws(() => store.commitKnowledge(request('stale', 0)),
    error => error.code === 'MEMPALACE_KNOWLEDGE_REVISION', '陈旧 expectedRevision 必须被拒')
})

test('the store writes only inside its own directory', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // "不会写入 ~/.pi、项目源码目录或其他位置"
  const root = mkdtempSync(join(process.cwd(), '.artifacts/test-tmp', `mempalace-iso-${Date.now()}-`))
  t.after(() => { rmSync(root, { recursive: true, force: true }) })
  const memoryDir = join(root, 'mempalace')
  const store = new MemoryStore({
    memoryDir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  t.after(() => { try { store.close() } catch { /* already closed */ } })
  await store.open()
  await store.store({ content: '隔离性测试', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })

  const walk = (path, out = []) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const child = join(path, entry.name)
      out.push(child)
      if (entry.isDirectory()) walk(child, out)
    }
    return out
  }
  const outside = walk(root).filter(path => !path.startsWith(memoryDir))
  assert.deepEqual(outside, [], `memoryDir 之外不应有文件：${outside.join(',')}`)
  assert.ok(existsSync(join(memoryDir, 'memories.db')), '数据库要在自己的目录里')
})
