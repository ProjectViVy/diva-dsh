/**
 * 检索：房间目录（L1）、按编号取回、按房间+时间翻、以及归档写进来时房间名不再被压平。
 *
 * 自动召回已拆除（2026-12-11）：准确性靠三条确定性入口 —— 目录、指针（#编号）、按时间翻；
 * 语义/关键字搜索只是兜底。这组用例锁住前三条，以及「房间名一路活到宫殿」。
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { EMBEDDING_DIM, normalizeTopicLabel } from '../plugins/dsh-mempalace/src/store/chunk.mjs'
import { isSensitiveText } from '../plugins/dsh-mempalace/src/recall/sensitive.mjs'
import { MemoryStore } from '../plugins/dsh-mempalace/src/store/memory_store.mjs'
import { commitArchive } from '../plugins/dsh-mempalace/src/archive.mjs'
import { ARCHIVE_SCHEMA_VERSION, archiveDigest } from '../plugins/_shared/archive-contract.mjs'

const pluginDir = fileURLToPath(new URL('../plugins/dsh-mempalace/', import.meta.url))
const nativeReady = existsSync(join(pluginDir, 'node_modules/better-sqlite3'))
  && existsSync(join(pluginDir, 'node_modules/sqlite-vec'))
const skip = !nativeReady && '原生依赖未安装（plugins/dsh-mempalace/node_modules 缺少 better-sqlite3 或 sqlite-vec），检索用例已 skip'
const silent = { warn() {}, info() {}, error() {} }
const SUBJECT = 'subject_11111111-1111-4111-8111-111111111111'

/** 测试打开的 store；临时目录删除前统一关掉（Windows 不允许删还开着句柄的目录）。 */
const openStores = []

function tempDir(t, prefix) {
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

/** 确定性字符桶向量：测试里不下载模型。 */
function featureVector(text) {
  const vector = new Float32Array(EMBEDDING_DIM)
  for (const char of String(text).toLowerCase()) {
    const code = char.codePointAt(0)
    vector[code % EMBEDDING_DIM] += 1
    vector[(code * 31) % EMBEDDING_DIM] += 0.5
  }
  let norm = Math.hypot(...vector)
  if (!Number.isFinite(norm) || norm === 0) { vector[0] = 1; norm = 1 }
  for (let index = 0; index < vector.length; index += 1) vector[index] /= norm
  return vector
}

async function openStore(t, options = {}) {
  const dir = tempDir(t, 'mempalace-retrieval-')
  const store = new MemoryStore({
    memoryDir: dir,
    embed: async text => featureVector(text),
    sensitive: isSensitiveText,
    logger: silent,
    ...options,
  })
  await store.open()
  openStores.push(store)
  return { dir, store }
}

let archiveCounter = 0
/** 一条卡条目：归档标识 `arch_card_<id>_r<rev>`，正文按需切块。 */
function entryItem({ id = 'e4k2p', room = '记忆卡', topic = '决定', content = '他说：先写宫殿再写卡', timestamp = '2026-12-11T07:20:00.000Z', revision = 1 } = {}) {
  archiveCounter += 1
  const archiveId = `arch_card_${id}_r${revision}`
  const meta = {
    project: room,
    topic,
    timestamp,
    session_id: 'session-abc',
    importance: 0.6,
    revision,
    provenance: { source: 'actmem-card', at: timestamp, externalId: 'session:session-abc' },
  }
  return {
    archive_id: archiveId,
    digest: archiveDigest({ schema_version: ARCHIVE_SCHEMA_VERSION, subject_id: SUBJECT, archive_id: archiveId, content, meta }),
    content,
    meta,
  }
}

/** 把条目写进宫殿（走真实归档路径，房间名/材料类型要在这一路存活）。 */
async function archiveEntries(store, items, now = Date.parse('2026-12-11T08:00:00.000Z')) {
  return commitArchive(store, { subjectId: SUBJECT, items, now })
}

test('the archive keeps room names and CJK material types instead of flattening them', { skip }, async t => {
  const { store } = await openStore(t)
  await archiveEntries(store, [entryItem({ room: '皮肤', topic: '报错' })])
  const row = store.db.prepare('SELECT project, topic FROM memories LIMIT 1').get()
  assert.equal(row.project, '皮肤')
  assert.equal(row.topic, '报错')
  // 归一化只洗标点，不再把中文清成 general。
  assert.equal(normalizeTopicLabel('Topic: 报错!'), '报错')
  assert.equal(normalizeTopicLabel('Topic: Deployment_Pipeline!'), 'deployment-pipeline')
})

test('wakeup renders a room directory: counts, recency, and what each room is doing', { skip }, async t => {
  const { store } = await openStore(t)
  await archiveEntries(store, [
    entryItem({ id: 'a1k2p', room: '记忆卡', content: '[记忆卡] 第一张\n他说：先写宫殿\n我做：改了 card-engine.mjs', timestamp: '2026-12-10T07:00:00.000Z' }),
    entryItem({ id: 'a2k2p', room: '记忆卡', content: '[记忆卡] 第二张\n我做：把目录接进上下文', timestamp: '2026-12-11T07:00:00.000Z' }),
    entryItem({ id: 'b1k2p', room: '皮肤', content: '[皮肤] 第一张\n我做：A厨主题', timestamp: '2026-12-09T07:00:00.000Z' }),
    // 一条被切成三块的条目：目录里的「条数」必须按记忆算，不能按物理行算。
    entryItem({ id: 'c1k2p', room: '长文', content: `[长文] 切碎的条目\n我做：${'长正文。'.repeat(300)}`, timestamp: '2026-12-08T07:00:00.000Z' }),
  ])
  const chunkRows = store.db.prepare("SELECT COUNT(*) AS n FROM memories WHERE project = '长文'").get().n
  assert.ok(chunkRows > 1, `长条目应被切块，实际 ${chunkRows} 行`)
  const { text } = store.wakeup({ max_tokens: 400 })
  const lines = text.split('\n')
  assert.equal(lines[0], '[记忆卡] 2 条 · 最新 12-11 · 在做：把目录接进上下文')
  assert.equal(lines[1], '[皮肤] 1 条 · 最新 12-09 · 在做：A厨主题')
  assert.match(lines[2], /^\[长文\] 1 条 · 最新 12-08 · 在做：长正文。/)
  // 预算被尊重：max_tokens 的下限是 64，也就是 256 字。
  const small = store.wakeup({ max_tokens: 10 })
  assert.ok(small.text.length <= 64 * 4, `tiny budget produced ${small.text.length} characters`)
  // 按房间过滤。
  const scoped = store.wakeup({ project: '皮肤', max_tokens: 400 })
  assert.match(scoped.text, /^\[皮肤\] 1 条/)
  assert.doesNotMatch(scoped.text, /记忆卡/)
})

test('the directory caps the room list and says how many are hidden', { skip }, async t => {
  const { store } = await openStore(t)
  const items = []
  for (let index = 0; index < 12; index += 1) {
    items.push(entryItem({ id: `r${index}k2p`, room: `房间${String(index).padStart(2, '0')}`, content: `房间 ${index} 的事`, timestamp: `2026-12-${String(11 - (index % 10)).padStart(2, '0')}T07:00:00.000Z` }))
  }
  await archiveEntries(store, items)
  const { text } = store.wakeup({ max_tokens: 800 })
  const lines = text.split('\n')
  const rooms = lines.filter(line => line.startsWith('['))
  assert.equal(rooms.length, 8)
  assert.match(text, /…（另有 4 个房间）/)
})

test('entryById dereferences a card id exactly, across chunks and revisions', { skip }, async t => {
  const { store } = await openStore(t)
  const long = `[记忆卡] 长条目\n他说：${'原话'.repeat(400)}\n我做：写完了`
  await archiveEntries(store, [entryItem({ id: 'e4k2p', content: long })])
  const chunks = store.db.prepare("SELECT COUNT(*) AS n FROM memories WHERE archive_id = 'arch_card_e4k2p_r1'").get().n
  assert.ok(chunks > 1, 'the entry must be chunked')

  const hit = store.entryById('e4k2p')
  assert.equal(hit.entry_id, 'e4k2p')
  assert.equal(hit.project, '记忆卡')
  assert.equal(hit.topic, '决定')
  assert.ok(hit.content.startsWith('[记忆卡] 长条目'))
  // 拼回的正文包含尾部，且重叠部分没有被重复写两遍。
  assert.match(hit.content, /我做：写完了$/)
  assert.ok(hit.content.length <= long.length + 4)
  // 带 # 也认。
  assert.equal(store.entryById('#e4k2p').entry_id, 'e4k2p')
  // 修订取最新。
  await archiveEntries(store, [entryItem({ id: 'e4k2p', content: '[记忆卡] 修订版', revision: 2, timestamp: '2026-12-12T07:00:00.000Z' })])
  const latest = store.entryById('e4k2p')
  assert.equal(latest.archive_id, 'arch_card_e4k2p_r2')
  assert.match(latest.content, /修订版/)
  // 未知/非法编号返回 null。
  assert.equal(store.entryById('zzzzzz'), null)
  assert.equal(store.entryById('../etc'), null)
  assert.equal(store.entryById(''), null)
})

test('recall browses one room by time, collapses chunks and exposes the entry id', { skip }, async t => {
  const { store } = await openStore(t)
  await archiveEntries(store, [
    entryItem({ id: 'a1k2p', room: '记忆卡', content: '[记忆卡] 旧的\n我做：旧事', timestamp: '2026-12-01T07:00:00.000Z' }),
    entryItem({ id: 'a2k2p', room: '记忆卡', content: '[记忆卡] 新的\n我做：新事', timestamp: '2026-12-11T07:00:00.000Z' }),
    entryItem({ id: 'b1k2p', room: '皮肤', content: '[皮肤] 另一间\n我做：A厨', timestamp: '2026-12-11T08:00:00.000Z' }),
  ])
  const page = store.recall({ project: '记忆卡', n_results: 10 })
  assert.equal(page.count, 2)
  assert.deepEqual(page.results.map(row => row.archive_id), ['arch_card_a2k2p_r1', 'arch_card_a1k2p_r1'])
  assert.equal(page.results[0].project, '记忆卡')

  const recent = store.recall({ project: '记忆卡', since: '2026-12-10T00:00:00.000Z', n_results: 10 })
  assert.equal(recent.count, 1)
  assert.equal(recent.results[0].archive_id, 'arch_card_a2k2p_r1')

  // 敏感行默认不出现在给模型的列表里；面板显式关掉过滤时才返回。
  await store.store({ content: '密钥 sk-proj-abcdefghijklmnopqrstuvwxyz123', project: '记忆卡', topic: '事故', timestamp: '2026-12-11T09:00:00.000Z' })
  assert.equal(store.recall({ project: '记忆卡', n_results: 10 }).results.every(row => row.sensitive !== true), true)
  assert.equal(store.recall({ project: '记忆卡', n_results: 10, excludeSensitive: false }).results.some(row => row.sensitive === true), true)
})
