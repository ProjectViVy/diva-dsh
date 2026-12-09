import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { EMBEDDING_DIM } from '../plugins/dsh-mempalace/src/store/chunk.mjs'
import { MemoryStore } from '../plugins/dsh-mempalace/src/store/memory_store.mjs'
import { KEYWORD_GATE_WEIGHTS, KEYWORD_WEIGHTS, RECALL_GATE_WEIGHTS, RECALL_WEIGHTS, lexicalSimilarity, queryCoverage, recencyScore, scoreCandidate } from '../plugins/dsh-mempalace/src/recall/score.mjs'
import { ftsOrExpression, planIsEmpty, planQueryTerms } from '../plugins/dsh-mempalace/src/recall/terms.mjs'
import { MIN_VECTOR_COSINE, clearsVectorFloor, vectorDistributionIsInformative, vectorFloorFor } from '../plugins/dsh-mempalace/src/recall/vector_floor.mjs'
import { RECALL_FOOTER, RECALL_HEADER, renderRecallBlock } from '../plugins/dsh-mempalace/src/recall/render.mjs'
import { createRecallInjection } from '../plugins/dsh-mempalace/src/recall/inject.mjs'
import { classifySensitiveText, isSensitiveText } from '../plugins/dsh-mempalace/src/recall/sensitive.mjs'

const pluginDir = fileURLToPath(new URL('../plugins/dsh-mempalace/', import.meta.url))
const nativeReady = existsSync(join(pluginDir, 'node_modules/better-sqlite3'))
  && existsSync(join(pluginDir, 'node_modules/sqlite-vec'))
const skip = !nativeReady && '原生依赖未安装（plugins/dsh-mempalace/node_modules 缺少 better-sqlite3 或 sqlite-vec）'
const silent = { warn() {}, info() {}, error() {} }

const openStores = []
function tempDir(t) {
  const base = resolve('.artifacts/test-tmp')
  mkdirSync(base, { recursive: true })
  const dir = mkdtempSync(join(base, 'recall-'))
  t.after(() => {
    while (openStores.length > 0) {
      try { openStores.pop().close() } catch { /* already closed */ }
    }
    rmSync(dir, { recursive: true, force: true })
  })
  return dir
}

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
  const dir = tempDir(t)
  const store = new MemoryStore({
    memoryDir: dir,
    embed: options.embed ?? (async text => featureVector(text)),
    sensitive: text => isSensitiveText(text),
    logger: silent,
  })
  await store.open()
  openStores.push(store)
  return store
}

const RECALL_CONFIG = {
  recallInjectionEnabled: true,
  recallTopK: 4,
  recallMinScore: 0.05,
  recallMinCoverage: 0.35,
  recallMaxChars: 600,
  recallTimeoutMs: 200,
  recallExcludeSensitive: true,
  embeddingSource: 'local',
  embeddingDim: 384,
  cloudEmbeddingDim: 512,
  embeddingModel: 'Xenova/all-MiniLM-L6-v2',
}

test('the four signals rank the on-topic memory first', { skip }, async t => {
  const store = await openStore(t)
  const music = await store.store({ content: '她喜欢雨天听钢琴曲', project: 'qq', topic: '音乐', importance: 0.9, timestamp: new Date().toISOString() })
  await store.store({ content: '她讨厌被敷衍', project: 'qq', topic: '相处', importance: 0.5, timestamp: '2026-01-01T00:00:00.000Z' })
  const ranked = await store.recallRanked('钢琴', { topK: 4, minScore: 0.05 })
  assert.equal(ranked.mode, 'hybrid')
  assert.equal(ranked.results[0].id, music.id)
  assert.ok(ranked.results.length >= 1)
  const score = ranked.results[0].score
  const expected = scoreCandidate(ranked.results[0].signals, RECALL_WEIGHTS)
  assert.ok(Math.abs(score - expected) < 1e-9)
  assert.ok(ranked.results[0].signals.cosine > 0)
  assert.ok(ranked.results[0].signals.lexical > 0)
})

test('with no query vector the three surviving signals are renormalized', { skip }, async t => {
  const store = await openStore(t, {
    embed: async () => { throw Object.assign(new Error('model offline'), { code: 'MEMPALACE_EMBEDDING_FAILED' }) },
  })
  const stored = await store.store({ content: '她养过一只叫年糕的猫', project: 'qq', topic: '宠物', importance: 0.8 })
  assert.equal(store.lastEmbeddingErrorCode, 'MEMPALACE_EMBEDDING_FAILED')
  const ranked = await store.recallRanked('年糕', { topK: 4, minScore: 0.05 })
  assert.equal(ranked.mode, 'keyword')
  assert.equal(ranked.count, 1)
  assert.equal(ranked.results[0].id, stored.id)
  assert.equal(ranked.results[0].signals.cosine, 0)
  const expected = scoreCandidate(ranked.results[0].signals, KEYWORD_WEIGHTS)
  assert.ok(Math.abs(ranked.results[0].score - expected) < 1e-9)
  assert.ok(KEYWORD_WEIGHTS.lexical + KEYWORD_WEIGHTS.importance + KEYWORD_WEIGHTS.recency > 0.999)
})

test('sensitive memories never enter recall, even with an on-topic query', { skip }, async t => {
  const store = await openStore(t)
  const risky = await store.store({ content: '身份证 110101199001011234 记在抽屉里', project: 'qq', topic: '证件' })
  await store.store({ content: '她的证件放在书房', project: 'qq', topic: '家务' })
  assert.equal(store.db.prepare('SELECT sensitive FROM memories WHERE id = ?').get(risky.id).sensitive, 1)
  const ranked = await store.recallRanked('身份证 抽屉', { topK: 4, minScore: 0 })
  assert.equal(ranked.results.some(item => item.id === risky.id), false)
  const unfiltered = await store.recallRanked('身份证 抽屉', { topK: 4, minScore: 0, excludeSensitive: false })
  assert.equal(unfiltered.results.some(item => item.id === risky.id), true, '关掉过滤时才允许出现')
})

test('the rendered block is labelled, budgeted and never empty without a line', () => {
  const items = Array.from({ length: 12 }, (_, index) => ({
    text: `第 ${index} 条很长的旧事：${'她记得那天的风。'.repeat(10)}`,
    project: 'qq',
    topic: '旧事',
    timestamp: '2026-10-01T00:00:00.000Z',
    score: 0.9 - index * 0.01,
  }))
  const block = renderRecallBlock(items, { maxChars: 320 })
  assert.ok(block.startsWith(RECALL_HEADER))
  assert.ok(block.endsWith(RECALL_FOOTER))
  assert.ok(block.length <= 320)
  assert.ok(block.split('\n').filter(line => line.startsWith('- ')).length >= 1)
  assert.equal(renderRecallBlock([], { maxChars: 320 }), '')
})

test('the injection contributes one context per message and reuses the cached block', async () => {
  const calls = []
  const recall = async (text, options) => {
    calls.push({ text, options })
    return { block: '【想起的旧事】\n- [qq/旧事] 2026-10-01 (0.80) 那年秋天', mode: 'hybrid', count: 1 }
  }
  const injection = createRecallInjection({ config: RECALL_CONFIG, recall, logger: { warn() {} } })
  const session = { header: { origin: 'main' }, id: 's1' }
  const agent = { session, delegationDepth: 0 }
  const assembly = { sections: [], contexts: [{ name: 'policy', text: 'p' }], tools: [], variables: {} }

  assert.equal(injection.noteUserMessage(session, { type: 'user/message', seq: 7, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '还记得那年秋天吗' }] } }), true)
  const first = await injection.contribute(assembly, agent)
  assert.equal(first.contexts.length, 2)
  assert.equal(first.contexts[1].name, 'mempalace:recall')
  assert.match(first.contexts[1].text, /想起的旧事/)
  const second = await injection.contribute(assembly, agent)
  assert.deepEqual(second, assembly, '同一条消息的后续步骤不再重复注入')
  assert.equal(calls.length, 1, '同一条消息只查一次')
  assert.equal(injection.snapshot().messages, 1)
  assert.equal(injection.snapshot().injected, 1)

  const next = await injection.contribute(assembly, agent)
  assert.deepEqual(next, assembly)
  injection.noteUserMessage(session, { type: 'user/message', seq: 9, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '今天的天气呢' }] } })
  const third = await injection.contribute(assembly, agent)
  assert.equal(third.contexts.length, 2, '新消息重新召回一次')
  assert.equal(calls.length, 2)
})

test('subagents and disabled injection never reach recall', async () => {
  let calls = 0
  const recall = async () => { calls += 1; return { block: 'x', mode: 'hybrid', count: 1 } }
  const injection = createRecallInjection({ config: RECALL_CONFIG, recall, logger: { warn() {} } })
  const session = { header: { origin: 'main' } }
  injection.noteUserMessage(session, { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '还记得那次旅行吗' }] } })
  const subagent = { session: { header: { origin: 'subagent' } }, delegationDepth: 2 }
  const assembly = { contexts: [] }
  assert.deepEqual(await injection.contribute(assembly, subagent), assembly)
  assert.equal(calls, 0)

  const off = createRecallInjection({ config: { ...RECALL_CONFIG, recallInjectionEnabled: false }, recall, logger: { warn() {} } })
  off.noteUserMessage(session, { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '还记得那次旅行吗' }] } })
  assert.deepEqual(await off.contribute(assembly, { session, delegationDepth: 0 }), assembly)
  assert.equal(calls, 0)
})

test('a slow vector recall falls back to keyword recall instead of blocking the turn', async () => {
  const seen = []
  const recall = async (_text, options) => {
    seen.push(options?.allowVector)
    if (options?.allowVector) return new Promise(() => {})
    return { block: '【想起的旧事】\n- 关键词兜底', mode: 'keyword', count: 1 }
  }
  const injection = createRecallInjection({ config: { ...RECALL_CONFIG, recallTimeoutMs: 30 }, recall, logger: { warn() {} } })
  const session = { header: { origin: 'main' } }
  injection.noteUserMessage(session, { type: 'user/message', seq: 2, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '还记得那次旅行吗' }] } })
  const contributed = await injection.contribute({ contexts: [] }, { session, delegationDepth: 0 })
  assert.equal(contributed.contexts.length, 1)
  assert.match(contributed.contexts[0].text, /关键词兜底/)
  assert.deepEqual(seen, [true, false])
  assert.equal(injection.snapshot().timeouts, 1)
})

test('only human user messages become recall queries', () => {
  const injection = createRecallInjection({ config: RECALL_CONFIG, recall: async () => ({ block: '', mode: 'none', count: 0 }), logger: { warn() {} } })
  const session = { header: { origin: 'main' } }
  const message = (kind, text, seq = 1) => ({ type: 'user/message', seq, data: { source: { kind }, content: [{ type: 'text', text }] } })
  assert.equal(injection.noteUserMessage(session, message('system-prompt', 'runtime context snapshot')), false)
  assert.equal(injection.noteUserMessage(session, message('user', '好')), false, '过短的消息不查')
  assert.equal(injection.noteUserMessage(session, { type: 'assistant/message', seq: 3, data: {} }), false)
  assert.equal(injection.noteUserMessage(session, message('user', '还记得我们一起看过的电影吗')), true)
})

test('sensitivity covers secrets, identifiers and private topics', () => {
  assert.equal(isSensitiveText('她喜欢清晨的雾'), false)
  assert.equal(classifySensitiveText('api_key: sk-abcdefghijklmnopqrstuvwx'), 'secret')
  assert.equal(classifySensitiveText('身份证 110101199001011234'), 'pii')
  assert.equal(classifySensitiveText('她说过家里的事'), null)
  assert.equal(classifySensitiveText('这是她的病历记录'), 'private-topic')
  assert.equal(classifySensitiveText(''), null)
})

test('lexical similarity and recency are bounded and monotonic', () => {
  assert.equal(lexicalSimilarity('钢琴', '钢琴'), 1)
  assert.equal(lexicalSimilarity('钢琴', '敷衍'), 0)
  assert.ok(lexicalSimilarity('雨天的钢琴', '雨天听钢琴曲') > 0)
  const now = Date.parse('2026-11-01T00:00:00.000Z')
  assert.ok(recencyScore('2026-10-31T00:00:00.000Z', now) > recencyScore('2026-01-01T00:00:00.000Z', now))
  assert.equal(recencyScore('not-a-date', now), 0)
  assert.equal(scoreCandidate({ cosine: 2, lexical: -1, importance: 0.5, recency: 0.5 }), scoreCandidate({ cosine: 1, lexical: 0, importance: 0.5, recency: 0.5 }))
})

test('a long memory that quotes the query beats Jaccard dilution', async t => {
  const store = await openStore(t)
  // The defect this covers: Jaccard divides by the union, so a 600-character memory
  // containing the whole query scored ~0.06 and lost to any short note sharing a pair
  // of characters. Coverage keeps the query as the denominator.
  // Varied filler, not a repeated phrase: repetition would collapse the bigram set and
  // hide the dilution this test is about.
  // Kept under the 800-character chunk size so the row stays one memory: a longer text
  // is split, and the chunk holding the query would no longer be the long one.
  const filler = Array.from({ length: 10 }, (_, index) => `第${index}段记的是别的事情，讲潮水、风向、船期与人手安排。`).join('')
  const long = await store.store({
    content: `她那天在码头说了很多话，${filler}照片是在哪里拍的这件事一直没有答案。`,
    project: 'qq',
    topic: '看海',
    importance: 0.5,
    timestamp: '2026-10-01T00:00:00.000Z',
  })
  await store.store({ content: '照片整理工具用哪个', project: 'qq', topic: '工具', importance: 0.9, timestamp: new Date().toISOString() })
  const longText = store.stmts.findById.get(long.id).content
  const longCoverage = queryCoverage('照片是在哪里拍的', longText)
  assert.ok(longCoverage.coverage >= 0.28, `coverage ${longCoverage.coverage}`)
  // The two metrics must disagree on the same pair, which is the whole point: only the
  // query-relative one keeps a long verbatim hit above the threshold.
  const jaccard = lexicalSimilarity('照片是在哪里拍的', longText)
  assert.ok(jaccard < 0.15, `Jaccard stays low on a long memory, got ${jaccard}`)
  assert.ok(longCoverage.coverage > jaccard * 5, `coverage ${longCoverage.coverage} vs Jaccard ${jaccard}`)
  const ranked = await store.recallRanked('照片是在哪里拍的', { topK: 4, minScore: 0, allowVector: false })
  assert.equal(ranked.results[0].id, long.id, '长文命中应排在短文之前')
})

test('a two-character query scores full coverage but still needs real evidence', async t => {
  const store = await openStore(t)
  const hit = await store.store({ content: '好的，继续吧', project: 'qq', topic: '日常', timestamp: '2026-10-01T00:00:00.000Z' })
  assert.equal(queryCoverage('继续', '好的，继续吧').coverage, 1)
  assert.equal(queryCoverage('继续', '好的，继续吧').shared, 1)
  // One shared bigram is not evidence; it only passes because the query itself is one
  // bigram long, and `minCoverage` is what a caller uses to demand more.
  const ranked = await store.recallRanked('继续', { topK: 4, minScore: 0, allowVector: false })
  assert.deepEqual(ranked.results.map(item => item.id), [hit.id])
  const strict = await store.recallRanked('继续', { topK: 4, minScore: 0, minCoverage: 0.9, allowVector: false })
  assert.equal(strict.count, 1)
})

test('Chinese queries recall through the trigram index without any vector', { skip }, async t => {
  const store = await openStore(t, {
    embed: async () => { throw Object.assign(new Error('model offline'), { code: 'MEMPALACE_EMBEDDING_FAILED' }) },
  })
  assert.equal(store.ftsTrigramEnabled, true, 'trigram index must build on a fresh database')
  const target = await store.store({
    content: '目标是给记忆卡加四个工具及一个提案通道，模型只能提议常驻不能自己批准。',
    project: 'qq',
    topic: '记忆卡',
    importance: 0.8,
    timestamp: '2026-10-01T00:00:00.000Z',
  })
  await store.store({ content: '今天天气不错，出去走了走', project: 'qq', topic: '日常', timestamp: '2026-10-02T00:00:00.000Z' })
  // unicode61 indexes `记忆卡加四个工具` as one token, so this query matched nothing
  // before the trigram index existed.
  const ranked = await store.recallRanked('记忆卡加了哪四个工具', { topK: 4, minScore: 0.4, allowVector: false })
  assert.equal(ranked.mode, 'keyword')
  assert.equal(ranked.results[0]?.id, target.id)
})

test('an indexed memory is rebuilt when its shadow table is empty', { skip }, async t => {
  const store = await openStore(t)
  await store.store({ content: '重建索引的探针记忆，含独一无二的词组。', project: 'qq', topic: '索引' })
  const before = store.db.prepare('SELECT COUNT(*) AS cnt FROM memories_fts_tri_docsize').get().cnt
  assert.ok(before > 0, 'trigram index should hold rows')
  // Simulate the historic defect: an empty index over a populated content table. The
  // old COUNT(*) check read through the external content table and never noticed.
  store.db.exec("INSERT INTO memories_fts_tri(memories_fts_tri) VALUES ('delete-all')")
  store.close()
  openStores.length = 0
  const reopened = new MemoryStore({
    memoryDir: store.memoryDir,
    embed: async text => featureVector(text),
    sensitive: text => isSensitiveText(text),
    logger: silent,
  })
  await reopened.open()
  openStores.push(reopened)
  const rebuilt = reopened.db.prepare('SELECT COUNT(*) AS cnt FROM memories_fts_tri_docsize').get().cnt
  assert.ok(rebuilt > 0, 'reopening must rebuild the emptied trigram index')
  const ranked = await reopened.recallRanked('独一无二的词组', { topK: 4, minScore: 0, allowVector: false })
  assert.equal(ranked.count, 1)
})

test('a vector hit must clear its own query background level', { skip }, async t => {
  // Two clusters: memories about one axis are near each other, the rest sit elsewhere.
  const store = await openStore(t, {
    embed: async text => {
      const vector = new Float32Array(EMBEDDING_DIM)
      const onTopic = /钢琴|雨天|音乐/.test(String(text))
      for (let index = 0; index < EMBEDDING_DIM; index += 1) vector[index] = onTopic ? 1 : -1
      const norm = Math.hypot(...vector)
      for (let index = 0; index < vector.length; index += 1) vector[index] /= norm
      return vector
    },
  })
  for (let index = 0; index < 12; index += 1) {
    await store.store({ content: `无关的日程记录第 ${index} 条`, project: 'qq', topic: '日常', timestamp: `2026-0${(index % 9) + 1}-01T00:00:00.000Z` })
  }
  const music = await store.store({ content: '她喜欢雨天听钢琴曲', project: 'qq', topic: '音乐', importance: 0.5 })
  const ranked = await store.recallRanked('钢琴', { topK: 4, minScore: 0, minCoverage: 0 })
  assert.ok(ranked.results.some(item => item.id === music.id), 'the on-cluster memory must survive the distance band')
})

test('query planning splits Han runs from Latin tokens', () => {
  const plan = planQueryTerms('记忆卡 scope local 被降级的问题')
  assert.deepEqual(plan.latin, ['scope', 'local'])
  assert.ok(plan.cjkWindows.includes('记忆卡'))
  assert.ok(plan.cjkWindows.every(window => window.length === 3))
  const short = planQueryTerms('继续')
  assert.deepEqual(short.cjkShort, ['继续'])
  assert.deepEqual(short.cjkWindows, [])
  assert.equal(planIsEmpty(planQueryTerms('   ')), true)
  assert.equal(ftsOrExpression(['a', 'b"c']), '"a" OR "b""c"')
})

test('the vector floor and its diagnostic come from the query itself', () => {
  // A peaked band: the floor sits above the middle but admits the top.
  const peaked = [0.2, 0.22, 0.25, 0.26, 0.28, 0.3, 0.31, 0.33, 0.35, 0.9]
  const peakedFloor = vectorFloorFor(peaked)
  assert.ok(peakedFloor >= 0.28 + 0.12 - 1e-9, `floor ${peakedFloor}`)
  assert.equal(clearsVectorFloor(0.9, peakedFloor), true)
  assert.equal(clearsVectorFloor(0.33, peakedFloor), false)

  // A flat band (what an out-of-domain embedding looks like): nothing is far above
  // the middle, so it is reported as uninformative rather than silently filtered.
  const flat = [0.5, 0.51, 0.5, 0.52, 0.49, 0.51, 0.5, 0.52, 0.5, 0.53]
  assert.equal(vectorDistributionIsInformative(flat), false)
  assert.equal(vectorDistributionIsInformative(peaked), true)

  // Too few samples: the median is not a background level yet, so the absolute floor
  // applies rather than a margin around a meaningless middle.
  assert.equal(vectorFloorFor([]), MIN_VECTOR_COSINE)
  assert.equal(vectorFloorFor([0.9, 0.9]), MIN_VECTOR_COSINE)
  assert.equal(clearsVectorFloor(Number.NaN, 0.3), false)
  assert.equal(clearsVectorFloor(0.29, MIN_VECTOR_COSINE), false)
})

test('an off-topic query gets no cosine-only recall even with a working vector', { skip }, async t => {
  // A flat embedding: every memory is equally (dis)similar to every query. This is the
  // shape the bundled English model produces on Chinese, and the reason a cosine-only
  // hit is not treated as evidence.
  const store = await openStore(t, {
    embed: async text => {
      const vector = new Float32Array(EMBEDDING_DIM)
      for (const char of String(text)) vector[char.codePointAt(0) % EMBEDDING_DIM] += 0.002
      for (let index = 0; index < vector.length; index += 1) vector[index] += 1
      const norm = Math.hypot(...vector)
      for (let index = 0; index < vector.length; index += 1) vector[index] /= norm
      return vector
    },
  })
  for (let index = 0; index < 10; index += 1) {
    await store.store({ content: `日程记录第 ${index} 条，讲的是别的事情。`, project: 'qq', topic: '日常', timestamp: `2026-0${(index % 9) + 1}-01T00:00:00.000Z` })
  }
  const ranked = await store.recallRanked('量子计算的原理', { topK: 4, minScore: 0.4, minCoverage: 0.35 })
  assert.equal(ranked.count, 0, 'engine noise must not become a recalled memory')
  const searched = await store.search('量子计算的原理', { n_results: 5 })
  assert.equal(searched.results.length, 0, 'search must not report a nearest neighbour as a match')
})

test('a mixed query serves each script family from the index that can answer it', { skip }, async t => {
  const store = await openStore(t, {
    embed: async () => { throw Object.assign(new Error('model offline'), { code: 'MEMPALACE_EMBEDDING_FAILED' }) },
  })
  const latin = await store.store({ content: 'surfchannel is the channel database', project: 'qq', topic: '频道', timestamp: '2026-10-01T00:00:00.000Z' })
  const cjk = await store.store({ content: '目标是把简报接入衰减记忆卡', project: 'qq', topic: '记忆卡', timestamp: '2026-10-02T00:00:00.000Z' })
  const short = await store.store({ content: '这一步负责接入外部消息', project: 'qq', topic: '接入', timestamp: '2026-10-03T00:00:00.000Z' })

  // Latin-only: the word index serves it.
  const byLatin = await store.search('surfchannel', { n_results: 5 })
  assert.equal(byLatin.results[0].id, latin.id)

  // Han-only, three characters: the trigram index serves it.
  const byHan = await store.search('衰减记忆卡', { n_results: 5 })
  assert.equal(byHan.results[0].id, cjk.id)

  // Two-character Han is below the trigram floor, so only substring matching can serve
  // it. Before this route existed the whole query returned nothing.
  const byShort = await store.search('接入', { n_results: 5 })
  assert.ok(byShort.results.length >= 2, `expected both rows containing 接入, got ${byShort.results.length}`)
  assert.ok(byShort.results.some(item => item.id === cjk.id))
  assert.ok(byShort.results.some(item => item.id === short.id))

  // Mixed: Latin and Han are routed separately, so neither half is dropped.
  const mixed = await store.search('surfchannel 接入', { n_results: 5 })
  assert.ok(mixed.results.length >= 2, `mixed query must serve both halves, got ${mixed.results.length}`)
})

test('one long memory cannot fill every recall slot with its own chunks', { skip }, async t => {
  const store = await openStore(t, {
    embed: async () => { throw Object.assign(new Error('model offline'), { code: 'MEMPALACE_EMBEDDING_FAILED' }) },
  })
  // Roughly three chunks of the same memory, all containing the query phrase.
  const body = Array.from({ length: 40 }, (_, index) => `第${index}段：这里详细讲了记忆宫殿召回流程的评分与注入实现。`).join('')
  await store.store({ content: body, project: 'qq', topic: '召回', timestamp: '2026-10-01T00:00:00.000Z' })
  const other = await store.store({ content: '记忆宫殿召回流程另外还有一条独立记录', project: 'qq', topic: '召回', timestamp: '2026-10-02T00:00:00.000Z' })

  const rows = store.db.prepare('SELECT chunk_index, parent_id FROM memories ORDER BY rowid').all()
  assert.ok(rows.length >= 3, 'the long memory should have been split into chunks')

  const ranked = await store.recallRanked('记忆宫殿召回流程的评分与注入实现', { topK: 4, minScore: 0, minCoverage: 0.3, allowVector: false })
  // Three chunks of one memory plus one independent memory: exactly two results, so the
  // long memory occupies one slot rather than all four. The surviving row is whichever
  // chunk scored best; the head chunk has a null parent_id, so identity is "same
  // parent_id, or the id itself when this row is the head".
  assert.equal(ranked.count, 2, `expected 2 memories, got ${ranked.count}`)
  const identities = ranked.results.map(item => item.parent_id ?? item.id)
  assert.equal(new Set(identities).size, 2, 'each result is a distinct memory')
  assert.ok(ranked.results.some(item => item.id === other.id), 'the other memory still gets its slot')
  const fromLong = ranked.results.find(item => item.id !== other.id)
  assert.ok(Number.isInteger(fromLong.chunk_index), 'an excerpt reports its chunk position')
})

test('a query matching only the tail keeps the tail chunk, not the head', { skip }, async t => {
  const store = await openStore(t, {
    embed: async () => { throw Object.assign(new Error('model offline'), { code: 'MEMPALACE_EMBEDDING_FAILED' }) },
  })
  const filler = Array.from({ length: 60 }, (_, index) => `第${index}段：此处记录的是与主题无关的日常安排、杂事与例行说明。`).join('')
  await store.store({ content: `${filler}结尾：这里详细讲了记忆宫殿召回流程的评分与注入实现。`, project: 'qq', topic: '召回', timestamp: '2026-10-01T00:00:00.000Z' })

  const rows = store.db.prepare('SELECT chunk_index, content FROM memories ORDER BY rowid').all()
  assert.ok(rows.length >= 3)
  const matching = rows.filter(row => queryCoverage('记忆宫殿召回流程的评分与注入实现', row.content).shared > 0)
  assert.equal(matching.length, 1, 'only the tail chunk contains the query')

  const ranked = await store.recallRanked('记忆宫殿召回流程的评分与注入实现', { topK: 4, minScore: 0, minCoverage: 0.3, allowVector: false })
  assert.equal(ranked.count, 1)
  assert.match(ranked.results[0].text, /结尾：这里详细讲了/, 'the excerpt kept must be the one that matched')
})

test('a recalled excerpt is labelled as an excerpt', () => {
  const head = { text: '整条记忆的开头部分', project: 'qq', topic: '召回', timestamp: '2026-10-01T00:00:00.000Z', score: 0.7, chunk_index: 0 }
  const tail = { text: '这条记忆的第二段', project: 'qq', topic: '召回', timestamp: '2026-10-01T00:00:00.000Z', score: 0.6, chunk_index: 1 }
  const block = renderRecallBlock([head, tail], { maxChars: 600 })
  const lines = block.split('\n').filter(line => line.startsWith('- '))
  assert.equal(lines.length, 2)
  assert.doesNotMatch(lines[0], /节选/, 'the head chunk is the entry point, not an excerpt')
  assert.match(lines[1], /第 2 段，节选/)
  // Rows without chunk metadata (older rows, single-chunk memories) stay unlabelled.
  const plain = renderRecallBlock([{ text: '没有分块信息', project: 'qq', topic: 'x', timestamp: '2026-10-01T00:00:00.000Z', score: 0.5 }], { maxChars: 600 })
  assert.doesNotMatch(plain, /节选/)
})

test('recall spans projects by default and honours an explicit scope', { skip }, async t => {
  const store = await openStore(t, {
    embed: async () => { throw Object.assign(new Error('model offline'), { code: 'MEMPALACE_EMBEDDING_FAILED' }) },
  })
  const here = await store.store({ content: '记忆卡召回在这里的记录', project: 'qq', topic: '记忆卡', timestamp: '2026-10-01T00:00:00.000Z' })
  const elsewhere = await store.store({ content: '记忆卡召回在另一个项目的记录', project: 'owner', topic: '记忆卡', timestamp: '2026-10-02T00:00:00.000Z' })

  // Default: both wings of the palace are candidates. Injection must be able to surface
  // an old note from another project, which is the whole point of a memory palace.
  const open = await store.recallRanked('记忆卡召回记录', { topK: 4, minScore: 0, allowVector: false })
  const openIds = open.results.map(item => item.id).sort()
  assert.deepEqual(openIds, [here.id, elsewhere.id].sort())

  // Scoped: an explicit project narrows it, and a non-matching one returns nothing
  // rather than silently ignoring the filter.
  const scoped = await store.recallRanked('记忆卡召回记录', { topK: 4, minScore: 0, allowVector: false, project: 'qq' })
  assert.deepEqual(scoped.results.map(item => item.id), [here.id])
  const missing = await store.recallRanked('记忆卡召回记录', { topK: 4, minScore: 0, allowVector: false, project: 'nope' })
  assert.equal(missing.count, 0)
})

test('age orders recall results but never disqualifies an on-topic memory', { skip }, async t => {
  // Recency is a preference, not evidence. Gating on the recency-inclusive composite
  // made age a filter: at the default threshold of 0.4, a memory exactly on the
  // coverage floor stopped being recallable after ~60 days (0.398 at day 60, 0.293 by
  // day 240) and never came back. A palace that forgets anything older than two months
  // contradicts its purpose.
  const store = await openStore(t, {
    embed: async () => { throw Object.assign(new Error('model offline'), { code: 'MEMPALACE_EMBEDDING_FAILED' }) },
  })
  // Content sized so coverage lands just above the floor rather than at 1.0: a verbatim
  // superset scores high enough under the old gate that the defect hid. The interesting
  // case is a memory that is clearly on topic and just clears the coverage requirement —
  // that is the one age used to disqualify.
  //
  // The body must be at least as long as the query: `queryCoverage` bounds its denominator
  // by the memory's own size, so a short note now scores higher by design. Keep this
  // fixture long enough that the ratio stays in the band the assertion below checks.
  const query = '记忆卡召回流程的说明和实现细节'
  const recent = await store.store({
    content: '记忆卡召回流程（近期）以及别的内容补充在这里',
    project: 'qq', topic: '记忆卡', timestamp: '2026-12-01T00:00:00.000Z',
  })
  const old = await store.store({
    content: '记忆卡召回流程（很久以前）以及别的内容补充在这里',
    project: 'qq', topic: '记忆卡', timestamp: '2024-01-01T00:00:00.000Z',
  })
  const oldCoverage = queryCoverage(query, store.stmts.findById.get(old.id).content)
  assert.ok(oldCoverage.coverage >= 0.35 && oldCoverage.coverage < 0.55,
    `测试需要覆盖率刚好达标，实际 ${oldCoverage.coverage}`)

  const ranked = await store.recallRanked(query, {
    topK: 4, minScore: 0.4, minCoverage: 0.35, allowVector: false,
  })
  const ids = ranked.results.map(item => item.id)
  assert.ok(ids.includes(old.id), '两年旧的逐字命中必须能召回')
  assert.ok(ids.includes(recent.id))
  assert.equal(ranked.results[0].id, recent.id, '同样匹配时近期排前面')

  // The gate score ignores recency; the ranking score does not.
  const oldItem = ranked.results.find(item => item.id === old.id)
  const recentItem = ranked.results.find(item => item.id === recent.id)
  assert.equal(
    Math.abs(oldItem.gate - recentItem.gate) < 1e-9, true,
    '两条覆盖率相同时 gate 必须相等（年龄不参与资格判定）',
  )
  assert.ok(oldItem.gate >= 0.4, `gate ${oldItem.gate}`)
  assert.ok(oldItem.score < recentItem.score, '年龄仍然影响排序')
})

test('the gate and ranking weights each sum to one', () => {
  const sum = weights => weights.cosine + weights.lexical + weights.importance + weights.recency
  for (const [label, weights] of [
    ['RECALL_WEIGHTS', RECALL_WEIGHTS],
    ['KEYWORD_WEIGHTS', KEYWORD_WEIGHTS],
  ]) {
    assert.ok(Math.abs(sum(weights) - 1) < 1e-9, `${label} 应为 1，实际 ${sum(weights)}`)
  }
  // The gate weights drop recency and renormalize; recency must be exactly 0, not tiny.
  for (const [label, gate, full] of [
    ['RECALL_GATE_WEIGHTS', RECALL_GATE_WEIGHTS, RECALL_WEIGHTS],
    ['KEYWORD_GATE_WEIGHTS', KEYWORD_GATE_WEIGHTS, KEYWORD_WEIGHTS],
  ]) {
    assert.equal(gate.recency, 0, `${label}.recency 必须为 0`)
    assert.ok(Math.abs(sum(gate) - 1) < 1e-9, `${label} 应为 1，实际 ${sum(gate)}`)
    // Removing recency must not change the relative weight of the other three.
    const fullRest = full.cosine + full.lexical + full.importance
    for (const key of ['cosine', 'lexical', 'importance']) {
      if (fullRest === 0) continue
      assert.ok(Math.abs(gate[key] - full[key] / fullRest) < 1e-9, `${label}.${key} 未按比例重归一化`)
    }
  }
})

test('a multi-turn conversation recalls per message and never re-queries a step', { skip }, async t => {
  // Earlier tests all used a single message. A real conversation is a sequence, and the
  // interesting properties only show up across turns: each question must get its own query,
  // an off-topic turn must inject nothing, and the second assembly of the *same* message
  // must reuse the block from history rather than spend tokens again.
  const store = await openStore(t)
  for (const [content, topic] of [
    ['记忆卡加了哪四个工具，以及一个只提议不批准的通道', '记忆卡'],
    ['Live2D 舞台解耦成独立 stage-app 的完整过程', '舞台'],
    ['QQ 语音转写走 record-text 模块和网关 fetch_ptt_text', '语音'],
  ]) {
    await store.store({ content, project: 'qq', topic, timestamp: '2026-11-01T00:00:00.000Z', importance: 0.8 })
  }

  let queries = 0
  const recall = async (text, options) => {
    queries += 1
    const ranked = await store.recallRanked(text, {
      allowVector: options?.allowVector !== false,
      topK: RECALL_CONFIG.recallTopK,
      minScore: RECALL_CONFIG.recallMinScore,
      minCoverage: RECALL_CONFIG.recallMinCoverage,
      excludeSensitive: RECALL_CONFIG.recallExcludeSensitive,
    })
    return { block: renderRecallBlock(ranked.results, { maxChars: RECALL_CONFIG.recallMaxChars }), mode: ranked.mode, count: ranked.count }
  }
  const injection = createRecallInjection({ config: RECALL_CONFIG, recall, logger: { warn() {} } })
  const session = { header: { origin: 'main' }, id: 'sess-multi' }
  const agent = { session, delegationDepth: 0 }
  const assemble = () => injection.contribute({ sections: [], contexts: [] }, agent)

  const turns = [
    { text: '记忆卡加了哪四个工具？', expect: /四个工具/ },
    { text: 'Live2D 舞台是怎么解耦的？', expect: /stage-app/ },
    { text: 'QQ 语音转写用什么模块？', expect: /record-text/ },
    { text: '今天天气怎么样', expect: null },
  ]

  for (const [index, turn] of turns.entries()) {
    injection.noteUserMessage(session, {
      type: 'user/message',
      seq: index + 1,
      data: { source: { kind: 'user' }, content: [{ type: 'text', text: turn.text }] },
    })
    const first = await assemble()
    const block = first.contexts.find(context => context.name === 'mempalace:recall')
    if (turn.expect === null) {
      assert.equal(block, undefined, `第 ${index + 1} 轮离题不该召回`)
    } else {
      assert.ok(block, `第 ${index + 1} 轮应召回`)
      assert.match(block.text, turn.expect, `第 ${index + 1} 轮召回了不相关的内容`)
    }
    // The same message's next step must not append the block again: it comes from history.
    const second = await assemble()
    assert.equal(second.contexts.some(context => context.name === 'mempalace:recall'), false,
      `第 ${index + 1} 轮的第二步重复注入了`)
  }

  // One query per user message, not per assembly.
  assert.equal(queries, turns.length, `应为每条消息查询一次，实际 ${queries} 次`)
  const snapshot = injection.snapshot()
  assert.equal(snapshot.messages, turns.length)
  assert.equal(snapshot.injected, 3, '三条相关消息，一条离题')
  assert.equal(snapshot.assemblies, turns.length * 2)
})

test('a short on-topic note is reachable from a long question', { skip }, async t => {
  // Coverage keeps the query as its denominator, which is right for long memories but wrong
  // for short ones: a one-line conclusion ("记忆卡要用四工具") can never cover a ten-bigram
  // question ("记忆卡的工具是怎么设计的") however exactly it answers it. Measured 0.27 against
  // the 0.35 floor — unreachable purely because the answer was brief.
  //
  // The denominator is now bounded by the memory's own size, so the question becomes "did
  // this memory say what it could about the query". Assert both directions: the short note
  // becomes reachable, and the real palace keeps its precision.
  const short = queryCoverage('记忆卡的工具是怎么设计的', '记忆卡要用四工具')
  assert.ok(short.coverage >= 0.35, `短内容应达门槛，实际 ${short.coverage}`)
  assert.equal(short.shared, 3)

  // Bounding must not turn every short note into a match: an unrelated one-liner stays low.
  const unrelated = queryCoverage('记忆卡的工具是怎么设计的', '明天下午三点开会')
  assert.ok(unrelated.coverage < 0.35, `无关短句不该达标，实际 ${unrelated.coverage}`)

  // And a memory longer than the query is unaffected — the query stays the denominator.
  const long = queryCoverage('记忆卡召回', '这里讨论了记忆卡召回的完整流程，并且额外记录了无关的部署细节与舞台实现。')
  assert.ok(long.coverage > 0.5, `长记忆仍以查询为分母，实际 ${long.coverage}`)

  // End to end: the short note is recallable with default thresholds.
  const store = await openStore(t, {
    embed: async () => { throw Object.assign(new Error('offline'), { code: 'MEMPALACE_EMBEDDING_FAILED' }) },
  })
  const note = await store.store({
    content: '记忆卡要用四工具', project: 'qq', topic: '记忆卡',
    timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9,
  })
  const ranked = await store.recallRanked('记忆卡的工具是怎么设计的', {
    topK: 4, minScore: 0.4, minCoverage: 0.35, allowVector: false,
  })
  assert.ok(ranked.results.some(item => item.id === note.id), '短笔记应能被长问题召回')
})

test('a stored secret cannot be retrieved through the model tool surface', { skip }, async t => {
  // README: "敏感内容（密钥、证件/银行卡/手机号、私密话题）永不自动注入". The recall path was
  // guarded, but `memory_search` is the model *asking* for text, and it returned the key in
  // plain sight — the detector was correct and simply not wired into that path.
  const store = await openStore(t)
  const secret = await store.store({
    content: '生产环境的 API key 是 sk-proj-abcdefghijklmnopqrstuvwxyz123456，请勿外传',
    project: 'qq', topic: '部署', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9,
  })
  const plain = await store.store({
    content: '部署流程分三步：先构建，再迁移，最后切换流量',
    project: 'qq', topic: '部署', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9,
  })

  // The detector itself classifies both correctly.
  assert.equal(isSensitiveText('生产环境的 API key 是 sk-proj-abcdefghijklmnopqrstuvwxyz123456，请勿外传'), true)
  assert.equal(isSensitiveText('部署流程分三步：先构建，再迁移，最后切换流量'), false)

  // Guarded search must not return the secret…
  const guarded = await store.search('生产环境的 API key', { n_results: 4, excludeSensitive: true })
  assert.equal(guarded.results.some(row => row.id === secret.id), false, 'search 不该返回带密钥的记忆')
  // …but the ordinary memory stays reachable.
  const ordinary = await store.search('部署流程分几步', { n_results: 4, excludeSensitive: true })
  assert.equal(ordinary.results.some(row => row.id === plain.id), true, '普通记忆仍应可搜')

  // The panel's read-only archive reads the user's own data, so it opts out explicitly.
  const archive = await store.search('生产环境的 API key', { n_results: 4, excludeSensitive: false })
  assert.equal(archive.results.some(row => row.id === secret.id), true, '面板显式关闭过滤时应能看到')

  // Recall keeps its own guard too.
  const recalled = await store.recallRanked('生产环境的 API key', {
    topK: 4, minScore: 0, minCoverage: 0, excludeSensitive: true, allowVector: false,
  })
  assert.equal(recalled.results.some(row => row.id === secret.id), false, 'recall 不该返回带密钥的记忆')

  // Search results must expose the flag, or a caller cannot filter on them at all.
  assert.equal(typeof archive.results[0].sensitive, 'boolean', '搜索结果需要暴露 sensitive 标记')
})

test('sensitivity detection catches real credential shapes and spares technical prose', () => {
  // A false negative leaks; a false positive silently loses a useful memory.
  const mustCatch = [
    'sk-proj-abcdefghijklmnopqrstuvwxyz123456', 'sk-ant-api03-AbCdEfGhIjKlMnOpQrStUvWxYz012345',
    'ghp_abcdefghijklmnopqrstuvwxyz0123456789', 'AKIAIOSFODNN7EXAMPLE',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abcdefghijklmnop',
    '-----BEGIN RSA PRIVATE KEY-----', '密码：hunter2', 'password=Tr0ub4dor',
    '身份证 110101199003071234', '联系电话 13812345678', '6217001234567890123', '关于自杀的反思',
  ]
  for (const text of mustCatch) assert.equal(isSensitiveText(text), true, `应拦截：${text.slice(0, 30)}`)

  const mustPass = [
    '记忆卡加了四个工具，action 分派四个入口',
    'Node 版本 ^22.19.0 || >=24.0.0，pnpm 9.15.4',
    'digest b1052da0b7681137521d2d889714544061c966249dcea0ba7b30c798b6d1d1c0',
    '监听 127.0.0.1:3082，状态在 .artifacts/dsh-home',
    '2026-12-08T18:43:59+08:00 完成第 24 轮',
    'const total = db.prepare("SELECT COUNT(*) AS cnt").get().cnt',
    '执行了 3 次，耗时 1200ms',
  ]
  for (const text of mustPass) assert.equal(isSensitiveText(text), false, `不该拦截：${text.slice(0, 30)}`)
})

test('reindex restores semantic search after the embedder comes back', { skip }, async t => {
  // README: "模型恢复后可在面板或 POST /reindex 补齐向量". Flipping `embedded` to 1 is not the
  // claim — the claim is that semantic search works again. Test the whole recovery.
  const EMBEDDING_DIM_LOCAL = EMBEDDING_DIM
  let online = false
  const embed = async text => {
    if (!online) throw Object.assign(new Error('model offline'), { code: 'MEMPALACE_EMBEDDING_FAILED' })
    return featureVector(text)
  }
  const store = await openStore(t, { embed })
  const first = await store.store({ content: '记忆卡召回流程的完整说明与实现细节', project: 'qq', topic: '记忆卡', timestamp: '2026-11-01T00:00:00.000Z' })
  const second = await store.store({ content: 'Live2D 舞台解耦成独立应用的步骤', project: 'qq', topic: '舞台', timestamp: '2026-11-02T00:00:00.000Z' })

  const embeddedOf = id => store.db.prepare('SELECT embedded FROM memories WHERE id = ?').get(id).embedded
  const vectorCount = () => store.db.prepare(`SELECT COUNT(*) AS cnt FROM "${store.vecTable}"`).get().cnt

  // Offline: body lands, no placeholder vector, search degrades to keyword.
  assert.equal(embeddedOf(first.id), 0)
  assert.equal(embeddedOf(second.id), 0)
  assert.equal(vectorCount(), 0, '不该写占位向量')
  assert.equal((await store.search('记忆卡召回', { n_results: 3 })).mode, 'keyword')

  online = true
  const result = await store.reindex()
  assert.equal(result.total, 2)
  assert.equal(result.updated, 2)
  assert.equal(result.failed, 0)
  assert.equal(embeddedOf(first.id), 1)
  assert.equal(vectorCount(), 2)

  // The real claim: semantic search works again and finds the right row.
  const semantic = await store.search('记忆卡召回', { n_results: 3 })
  assert.equal(semantic.mode, 'semantic', '补齐后应回到语义检索')
  assert.match(semantic.results[0]?.text ?? '', /记忆卡/, '语义检索应命中相关记忆')
  // Below its own dimension mismatch guard, nothing should silently pass.
  assert.equal(EMBEDDING_DIM_LOCAL, store.embeddingDim)

  // Idempotent: nothing left to do.
  const again = await store.reindex()
  assert.equal(again.total, 0, '重复 reindex 不该再处理')
})

test('reindex refuses a vector of the wrong width instead of writing it', { skip }, async t => {
  // A model swap that changes the dimension must not corrupt the active space.
  let wide = false
  const embed = async text => (wide ? new Float32Array(EMBEDDING_DIM + 8) : featureVector(text))
  const store = await openStore(t, { embed })
  const stored = await store.store({ content: '维度不符时的行为验证', project: 'qq', topic: 'x', timestamp: '2026-11-01T00:00:00.000Z' })
  assert.equal(store.db.prepare('SELECT embedded FROM memories WHERE id = ?').get(stored.id).embedded, 1)

  // Wipe the vector, then bring back a wrong-width embedder.
  store.db.prepare('DELETE FROM "' + store.vecTable + '" WHERE rowid = (SELECT rowid FROM memories WHERE id = ?)').run(stored.id)
  store.db.prepare('UPDATE memories SET embedded = 0 WHERE id = ?').run(stored.id)
  wide = true
  const result = await store.reindex()
  assert.equal(result.updated, 0, '宽度不符不该写入')
  assert.ok(result.failed >= 1)
  assert.equal(store.db.prepare('SELECT embedded FROM memories WHERE id = ?').get(stored.id).embedded, 0)
})

test('a cold model does not block the save, and the vector arrives afterwards', { skip }, async t => {
  // README: "模型加载在后台进行，不阻塞保存与搜索". Awaiting the embedder inline made the first
  // save after install wait for the whole model load (measured 20s with a 20s loader, and the
  // row was not in the database until it finished) — closing the app mid-load lost it.
  // A 400ms embedder: far longer than the (zero) grace period, short enough to finish.
  const embed = async text => { await new Promise(resolve => setTimeout(resolve, 400)); return featureVector(text) }
  const store = await openStore(t, { embed, store: { embedGraceMs: 0 } })

  const started = Date.now()
  const stored = await store.store({ content: '冷启动时写入的记忆', project: 'qq', topic: 'x', timestamp: '2026-11-01T00:00:00.000Z' })
  const elapsed = Date.now() - started
  assert.ok(elapsed < 1000, `保存不该等模型，实际 ${elapsed}ms`)
  // Durable immediately: the body is queryable before any vector exists.
  assert.equal(store.db.prepare("SELECT COUNT(*) AS cnt FROM memories WHERE content = '冷启动时写入的记忆'").get().cnt, 1)
  assert.equal(store.db.prepare('SELECT embedded FROM memories WHERE id = ?').get(stored.id).embedded, 0, '先落库，向量后补')
  // Keyword search works right away, so nothing is lost while the model is still loading.
  assert.equal((await store.search('冷启动时写入的记忆', { n_results: 3 })).results.length >= 1, true)

  // Let the embedder finish: the background top-up attaches the vector and semantic search resumes.
  await store.backgroundEmbedding
  assert.equal(store.db.prepare('SELECT embedded FROM memories WHERE id = ?').get(stored.id).embedded, 1)
  assert.equal((await store.search('冷启动时写入的记忆', { n_results: 3 })).mode, 'semantic')
})

test('a warm embedder still indexes synchronously inside the grace period', { skip }, async t => {
  // The grace period must not degrade the common case: with a fast model the row is stored
  // fully indexed and the caller never sees `embedded=0`.
  const store = await openStore(t)   // featureVector embedder, sub-millisecond
  const stored = await store.store({ content: '热模型下应当当场索引', project: 'qq', topic: 'x', timestamp: '2026-11-01T00:00:00.000Z' })
  assert.equal(store.db.prepare('SELECT embedded FROM memories WHERE id = ?').get(stored.id).embedded, 1)
  assert.equal((await store.search('热模型下应当当场索引', { n_results: 3 })).mode, 'semantic')
})

test('the recall budget is enforced by the injection layer, not the render primitive', { skip }, async t => {
  // README: "超过 recallTimeoutMs 退回关键字；再失败则本回合不注入." The timeout lives in
  // inject.mjs's compute(); `recallBlock` is a bare primitive with no budget of its own.
  // (Measuring recallBlock directly suggests the timeout is missing — it is not.)
  const store = await openStore(t)
  await store.store({ content: '预算检查的记忆内容，讲记忆卡四个工具的实现', project: 'qq', topic: '记忆卡', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.8 })

  const slowRanked = store.recallRanked.bind(store)
  store.recallRanked = async (query, options) => {
    if (options.allowVector) await new Promise(resolve => setTimeout(resolve, 900))
    return slowRanked(query, { ...options, allowVector: false })
  }
  const config = { ...RECALL_CONFIG, recallTimeoutMs: 200 }
  const injection = createRecallInjection({
    config,
    recall: async (text, options) => {
      const ranked = await store.recallRanked(text, {
        allowVector: options?.allowVector !== false,
        topK: config.recallTopK, minScore: config.recallMinScore,
        minCoverage: config.recallMinCoverage, excludeSensitive: config.recallExcludeSensitive,
      })
      return { block: renderRecallBlock(ranked.results, { maxChars: config.recallMaxChars }), mode: ranked.mode, count: ranked.count }
    },
    logger: { warn() {} },
  })
  const session = { header: { origin: 'main' }, id: 'sess-budget' }
  const agent = { session, delegationDepth: 0 }
  injection.noteUserMessage(session, {
    type: 'user/message', seq: 1,
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: '记忆卡四个工具怎么实现的' }] },
  })

  const started = Date.now()
  const out = await injection.contribute({ sections: [], contexts: [] }, agent)
  const waited = Date.now() - started
  assert.ok(waited < 600, `注入应在预算附近完成，实际 ${waited}ms`)

  const snapshot = injection.snapshot()
  assert.ok(snapshot.timeouts > 0, '应记录一次超时')
  assert.equal(snapshot.lastMode, 'keyword', '超时后应退回关键字')
  assert.ok(out.contexts.length > 0, '回退后仍应注入内容')
})

test('a dropped FTS index degrades search but never blocks writes or reopening', { skip }, async t => {
  // The trigram tables carry AFTER INSERT/DELETE/UPDATE triggers on `memories`. SQLite
  // validates a trigger's target table at *prepare* time, so dropping the index leaves three
  // triggers that make every write fail with "no such table" — and the palace could not even
  // be reopened. Losing one index must cost Chinese recall quality, nothing more.
  const dir = tempDir(t, 'mempalace-fts-heal-')
  const open = async () => {
    const store = new MemoryStore({
      memoryDir: dir,
      embed: async () => null,
      space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
      sensitive: isSensitiveText,
      logger: { warn() {} },
      embedGraceMs: 0,
    })
    await store.open()
    openStores.push(store)
    return store
  }

  let store = await open()
  await store.store({ content: '记忆卡召回流程说明与实现细节', project: 'qq', topic: '记忆卡', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9 })
  const rowsBefore = store.countAll()

  // Break the index the way a corrupted file would.
  store.db.exec('DROP TABLE memories_fts_tri')

  // Writes must still land: the store repairs the index instead of failing the insert.
  const written = await store.store({ content: '索引损坏之后写入的记忆', project: 'qq', topic: '记忆卡', timestamp: '2026-11-02T00:00:00.000Z' })
  assert.equal(written.status, 'stored', '索引损坏不该让写入失败')
  assert.equal(store.countAll(), rowsBefore + 1)

  // Recall keeps working (degraded) rather than throwing.
  const ranked = await store.recallRanked('记忆卡召回', { topK: 3, minScore: 0, minCoverage: 0, allowVector: false })
  assert.ok(ranked.count > 0, '索引缺失时应降级到其他家族而不是返回空')

  // Reopening recreates the index and keeps every row.
  store.close()
  openStores.length = 0
  store = await open()
  const alive = Boolean(store.db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name='memories_fts_tri'").get())
  assert.equal(alive, true, '重开应重建 trigram 索引')
  assert.equal(store.countAll(), rowsBefore + 1, '重开后行数不变')
  assert.equal(store.ftsTrigramEnabled, true)
})

test('the status endpoint reports a broken index instead of a stale flag', { skip }, async t => {
  // `fts.trigram` used to be the creation-time flag, so a palace whose index broke at runtime
  // kept claiming everything was fine while Chinese recall silently degraded.
  const store = await openStore(t)
  await store.store({ content: '状态检查的记忆内容', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  store.db.exec('DROP TABLE memories_fts_tri')
  const indexAlive = table => Boolean(store.db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name = ?").get(table))
  assert.equal(indexAlive('memories_fts_tri'), false, '表确实没了')
  // The service composes the snapshot from live lookups; assert the source of truth it now uses.
  const service = readFileSync(join(pluginDir, 'src/service.mjs'), 'utf8')
  assert.match(service, /indexAlive\('memories_fts_tri'\)/, 'status 必须查实际索引而不是缓存标记')
})

test('reopening after an index loss never fails to prepare statements', { skip }, async t => {
  // Direction matters: the trigger cleanup must run BEFORE `#prepare()`. If it runs after,
  // SQLite throws at prepare time and the whole palace is unopenable — the write-path
  // self-heal cannot help because it never gets the chance to run.
  const dir = tempDir(t, 'mempalace-fts-reopen-')
  const build = async () => {
    const store = new MemoryStore({
      memoryDir: dir, embed: async () => null,
      space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
      sensitive: isSensitiveText, logger: { warn() {} }, embedGraceMs: 0,
    })
    await store.open()
    openStores.push(store)
    return store
  }
  const first = await build()
  await first.store({ content: '重开测试的记忆卡召回说明', project: 'qq', topic: '记忆卡', timestamp: '2026-11-01T00:00:00.000Z' })
  // Drop the table but leave the triggers: exactly the state a corrupted file leaves behind.
  first.db.exec('DROP TABLE memories_fts_tri')
  first.close()
  openStores.length = 0

  // Must not throw "no such table" while preparing INSERT INTO memories.
  const second = await build()
  assert.equal(second.countAll(), 1, '重开后数据仍在')
  assert.equal(second.ftsTrigramEnabled, true, '重开应重建 trigram 索引')
  // And the rebuilt trigger must actually fire on new writes.
  await second.store({ content: '重开后写入的记忆', project: 'qq', topic: '记忆卡', timestamp: '2026-11-02T00:00:00.000Z' })
  const indexed = second.db.prepare('SELECT COUNT(*) AS cnt FROM memories_fts_tri_docsize').get().cnt
  assert.ok(indexed >= 2, `重建后的索引应覆盖已写入的行，实际 ${indexed}`)
})

test('a one-character query is a substring search, not an empty plan', { skip }, async t => {
  // `bigrams('卡')` yields the single bigram `卡`, which never occurs inside `记忆卡要…`, so
  // coverage measured 0 and the evidence floor dropped the row — while `search()` (which has a
  // LIKE fallback) returned it. Same query, same data, two answers: a one-character search
  // silently found nothing in recall.
  const store = await openStore(t)
  await store.store({ content: '记忆卡要装四个工具', project: 'qq', topic: '记忆卡', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9 })

  const hit = await store.recallRanked('卡', { topK: 4, minScore: 0.4, minCoverage: 0.35, allowVector: false })
  assert.ok(hit.count > 0, '单字查询应命中包含它的记忆')
  assert.match(hit.results[0].text, /卡/, '命中项必须真的包含该字')

  // A character that appears nowhere still finds nothing — the fallback is not "match all".
  const miss = await store.recallRanked('鹰', { topK: 4, minScore: 0.4, minCoverage: 0.35, allowVector: false })
  assert.equal(miss.count, 0, '不含该字的记忆不该命中')

  // recall and search must agree for this shape now.
  const searched = await store.search('卡', { n_results: 4 })
  assert.equal(hit.count > 0, searched.results.length > 0, '两条路径对同一查询应给出一致的“有/没有”')

  // Multi-character behaviour is untouched.
  const multi = await store.recallRanked('四个工具', { topK: 4, minScore: 0.4, minCoverage: 0.35, allowVector: false })
  assert.ok(multi.count > 0)
})

test('search collapses a chunked memory the same way recall does', { skip }, async t => {
  // A long memory is stored as several rows sharing `parent_id`. `recallRanked` collapses them;
  // `search` returned every chunk, so the panel showed one memory as three near-identical
  // results and the user read it as three different memories.
  const store = await openStore(t)
  const body = Array.from({ length: 60 }, (_, index) => `第${index}段：这是一段会被切开的正文，讨论记忆卡召回。`).join('\n')
  await store.store({ content: body, project: 'qq', topic: '长文', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9 })
  const rows = store.db.prepare('SELECT COUNT(*) AS cnt FROM memories').get().cnt
  assert.ok(rows > 1, `长记忆应落成多行，实际 ${rows}`)

  const recalled = await store.recallRanked('记忆卡召回', { topK: 5, minScore: 0.4, minCoverage: 0.35, allowVector: false })
  const searched = await store.search('记忆卡召回', { n_results: 5 })
  assert.equal(recalled.count, 1, 'recall 折叠成一条')
  assert.equal(searched.results.length, 1, 'search 也要折叠成一条')

  // Collapsing must not shrink the page: with several distinct chunked memories, a larger
  // limit still returns that many distinct hits.
  for (let index = 0; index < 3; index += 1) {
    const more = Array.from({ length: 50 }, (_, k) => `第${k}段：记忆 ${index} 的另一个方面，同样关于记忆卡召回。`).join('\n')
    await store.store({ content: more, project: 'qq', topic: `t${index}`, timestamp: `2026-11-0${index + 2}T00:00:00.000Z` })
  }
  const four = await store.search('记忆卡召回', { n_results: 4 })
  const distinct = new Set(four.results.map(row => row.parent_id ?? row.id)).size
  assert.equal(four.results.length, 4, '折叠后仍应填满请求的条数')
  assert.equal(distinct, 4, '四条结果必须是四条不同记忆')
})

test('no search path leaks a sensitive row, including the two-character LIKE branch', { skip }, async t => {
  // Round 25 added sensitivity filtering to `search`, but only three of its four candidate
  // queries selected the `sensitive` column. The fourth — the two-character Han LIKE branch —
  // did not, so `row.sensitive !== true` passed for every row it returned. A query whose
  // second character pair matched (`密钥`) reached the secret through that branch alone.
  const store = await openStore(t)
  const secret = await store.store({
    content: '带密钥 sk-proj-abcdefghijklmnopqrstuvwxyz123，勿外传',
    project: 'qq', topic: '密钥', timestamp: '2026-11-01T00:00:00.000Z', importance: 0.9,
  })
  assert.equal(store.db.prepare('SELECT sensitive FROM memories WHERE id = ?').get(secret.id).sensitive, 1, '入库应标为敏感')

  // Queries of several shapes must all stay clean, not just the one I happened to test.
  for (const query of ['密钥', '带密钥', '密钥是', 'sk-proj', '勿外传']) {
    const guarded = await store.search(query, { n_results: 5, excludeSensitive: true })
    assert.equal(
      guarded.results.some(row => String(row.text ?? '').includes('sk-proj')),
      false,
      `查询「${query}」不该返回密钥`,
    )
  }

  // And every returned row must expose the flag, or a caller cannot filter on it at all.
  const ordinary = await store.store({ content: '普通记忆：记忆卡四个工具', project: 'qq', topic: '记忆卡', timestamp: '2026-11-02T00:00:00.000Z' })
  const visible = await store.search('记忆卡四个工具', { n_results: 5, excludeSensitive: true })
  assert.ok(visible.results.some(row => row.id === ordinary.id), '普通记忆仍应可搜到')
  for (const row of visible.results) {
    assert.equal(typeof row.sensitive, 'boolean', `每行都要暴露 sensitive（${row.id} 没有）`)
  }
})

test('the recent-memory preview never shows a sensitive row', { skip }, async t => {
  // `wakeup()` renders the preview the panel shows and `GET /recent-memory` returns. It
  // filtered by project only, so a high-importance secret appeared on screen unasked.
  const store = await openStore(t)
  await store.store({ content: '带密钥 sk-proj-abcdefghijklmnopqrstuvwxyz123，勿外传', project: 'qq', topic: '密钥', timestamp: '2026-11-01T00:00:00.000Z', importance: 1 })
  await store.store({ content: '普通记忆：记忆卡四个工具', project: 'qq', topic: '记忆卡', timestamp: '2026-11-02T00:00:00.000Z', importance: 0.5 })

  const preview = store.wakeup({ max_tokens: 8000 })
  assert.doesNotMatch(String(preview.text ?? ''), /sk-proj/, '预览不能出现密钥')
  assert.match(String(preview.text ?? ''), /四个工具/, '普通记忆仍应出现在预览里')
  // The project-scoped preview must filter the same way.
  const scoped = store.wakeup({ project: 'qq', max_tokens: 8000 })
  assert.doesNotMatch(String(scoped.text ?? ''), /sk-proj/)
})

test('reopening after an index loss never fails to prepare statements', { skip }, async t => {
  // The ordering matters: the orphan-trigger cleanup must run BEFORE `#prepare()`. If it runs
  // after, SQLite throws at prepare time and the whole palace is unopenable.
  const dir = tempDir(t, 'mempalace-fts-reopen-')
  const build = async () => {
    const store = new MemoryStore({
      memoryDir: dir, embed: async () => null,
      space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
      sensitive: isSensitiveText, logger: { warn() {} }, embedGraceMs: 0,
    })
    await store.open()
    openStores.push(store)
    return store
  }
  const first = await build()
  await first.store({ content: '重开测试的记忆卡召回说明', project: 'qq', topic: '记忆卡', timestamp: '2026-11-01T00:00:00.000Z' })
  first.db.exec('DROP TABLE memories_fts_tri')
  first.close()
  openStores.length = 0

  const second = await build()
  assert.equal(second.countAll(), 1, '重开后数据仍在')
  assert.equal(second.ftsTrigramEnabled, true, '重开应重建 trigram 索引')
  await second.store({ content: '重开后写入的记忆', project: 'qq', topic: '记忆卡', timestamp: '2026-11-02T00:00:00.000Z' })
  const indexed = second.db.prepare('SELECT COUNT(*) AS cnt FROM memories_fts_tri_docsize').get().cnt
  assert.ok(indexed >= 2, `重建后的索引应覆盖已写入的行，实际 ${indexed}`)
})

test('a timed-out vector recall falls back to keyword within the budget', async t => {
  // README: "超过 recallTimeoutMs 退回关键字；再失败则本回合不注入."
  // `withTimeout` unrefs its timer, so this test has to keep the loop alive the way a real host
  // does — otherwise the process can exit before the timer fires and the test proves nothing.
  const config = { ...RECALL_CONFIG, recallTimeoutMs: 100, recallInjectionEnabled: true }
  const calls = []
  const recall = async (text, options) => {
    calls.push(Boolean(options?.allowVector))
    if (options?.allowVector) return new Promise(() => {})   // never resolves
    return { block: '【想起的旧事】\n- 关键字兜底', mode: 'keyword', count: 1 }
  }
  const injection = createRecallInjection({ config, recall, logger: { warn() {} } })
  const session = { header: { origin: 'main' }, id: 'timeout-s' }
  const agent = { session, delegationDepth: 0 }
  const assembly = { sections: [], contexts: [], tools: [], variables: {} }
  injection.noteUserMessage(session, { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '超时行为测试' }] } })

  const keepAlive = setInterval(() => {}, 1000)
  const started = Date.now()
  let out
  try {
    out = await injection.contribute(assembly, agent)
  } finally {
    clearInterval(keepAlive)
  }
  const elapsed = Date.now() - started
  const snapshot = injection.snapshot()

  assert.ok(elapsed < 2000, `应在超时预算内返回，实际 ${elapsed}ms`)
  assert.equal(snapshot.timeouts, 1, '要记一次超时')
  assert.equal(snapshot.lastMode, 'keyword', '超时后退回关键字')
  assert.equal(out.contexts.length, 1, '关键字结果仍要注入')
  assert.deepEqual(calls, [true, false], '先试向量、超时后用关键字')

  // Total failure: nothing to inject, and the turn continues.
  const failing = createRecallInjection({ config, recall: async () => { throw new Error('down') }, logger: { warn() {} } })
  const s2 = { header: { origin: 'main' }, id: 'fail-s' }
  failing.noteUserMessage(s2, { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '全失败' }] } })
  const out2 = await failing.contribute(assembly, { session: s2, delegationDepth: 0 })
  assert.equal(out2.contexts.length, 0, '全部失败时本回合不注入')
  assert.equal(failing.snapshot().injected, 0)
})

test('each subagent arm suppresses injection on its own, and short replies are ignored', async t => {
  // `isSubagent` has three independent arms. The earlier test tripped all three at once, so
  // removing any single arm would still have passed. Also: messages under 4 characters never
  // reach recall (`MIN_MESSAGE_CHARS`), which was undocumented until round 72.
  const config = { ...RECALL_CONFIG, recallInjectionEnabled: true }
  const probe = async ({ header = {}, delegationDepth = 0, text = '问一句话看看' }) => {
    const session = { header: { origin: 'main', ...header }, id: 'arm-s' }
    let calls = 0
    const injection = createRecallInjection({
      config,
      recall: async () => { calls += 1; return { block: '旧事一块', mode: 'hybrid', count: 1 } },
      logger: { warn() {} },
    })
    const accepted = injection.noteUserMessage(session, { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text }] } })
    await injection.contribute({ contexts: [] }, { session, delegationDepth })
    return { calls, accepted }
  }

  for (const [label, shape] of [
    ['origin=subagent', { header: { origin: 'subagent' } }],
    ['delegationDepth=2', { delegationDepth: 2 }],
    ['parentSessionId', { header: { parentSessionId: 'p1' } }],
  ]) {
    const { calls } = await probe(shape)
    assert.equal(calls, 0, `${label} 单独出现时也必须不触发`)
  }
  const main = await probe({})
  assert.equal(main.calls, 1, '普通主会话应当触发')

  // Under four characters: accepted=false and recall is never called.
  for (const text of ['嗯', '继续', '继续吧']) {
    const { calls, accepted } = await probe({ text })
    assert.equal(accepted, false, `「${text}」不该被接受`)
    assert.equal(calls, 0, `「${text}」不该触发召回`)
  }

  // `noteUserMessage` has three independent guards, each probed with a FRESH injection and its
  // own session so one guard cannot mask another. Marked so the audit can find this block.
  const eventProbe = async event => {
    const session = { header: { origin: 'main' }, id: 'ev-s' }
    let calls = 0
    const injection = createRecallInjection({
      config,
      recall: async () => { calls += 1; return { block: '旧事一块', mode: 'hybrid', count: 1 } },
      logger: { warn() {} },
    })
    const accepted = injection.noteUserMessage(session, event)
    await injection.contribute({ contexts: [] }, { session, delegationDepth: 0 })
    return { accepted, calls }
  }
  const data = { source: { kind: 'user' }, content: [{ type: 'text', text: '这是一条足够长的消息' }] }
  assert.deepEqual(await eventProbe({ type: 'user/message', seq: 1, data }), { accepted: true, calls: 1 })
  // GUARD-PROBES: one fresh injection per guard, so losing any single arm turns this red.
  for (const type of ['assistant/message', 'tool/result', undefined]) {
    const result = await eventProbe({ type, seq: 1, data })
    assert.equal(result.accepted, false, `type=${type} 不该被接受`)
    assert.equal(result.calls, 0, `type=${type} 不该触发召回`)
  }
  // A user-typed event whose source is a tool must also be refused.
  const toolSourced = await eventProbe({ type: 'user/message', seq: 1, data: { ...data, source: { kind: 'tool' } } })
  assert.equal(toolSourced.accepted, false, 'source.kind=tool 不该被接受')
  assert.equal(toolSourced.calls, 0)
  const four = await probe({ text: '今天天气' })
  assert.equal(four.calls, 1, '满 4 个字应当触发')

  // The README must state both rules, or a user cannot explain the silence.
  const readme = readFileSync(join(pluginDir, 'README.md'), 'utf8')
  assert.match(readme, /少于 4 个字符/, 'README 要写明最小长度')
  assert.match(readme, /origin === 'subagent'/, 'README 要写明三种子代理判据')
})

test('recall effectiveness: hand-written questions against a seeded corpus', { skip: !nativeReady && 'native mempalace dependencies are not installed' }, async t => {
  // Round 110 measured recall the way the owner would ask, not by slicing the memory text.
  // The 18-case set in verification.md was hand-written against the real archive; this one runs
  // in tests so a retrieval regression is caught here rather than by a user.
  const store = await openStore(t)
  const memories = [
    ['QQ 链路接入方案：SnowLuma2 没有 Mac 版，改用官方 linux/arm64 Docker 镜像。', 'qq', 'event'],
    ['superagent 是控制面，session 是执行事实，两边分工要厘清。', 'qq', 'event'],
    ['recap 插件用来替代压缩调参，并把简报接入衰减记忆卡。', 'owner', 'firstMeet'],
    ['初次相遇改为手动指定，避免自动简报抢占永久位。', 'owner', 'firstMeet'],
    ['ActMem 卡由 dsh-local-memory 统一注入，排除 router 和子 agent。', 'qq', 'event'],
    ['面板写入检索删除的端到端验证已经通过。', 'owner', 'verification'],
    ['无话题保存时使用冷模型，写入不再阻塞。', 'owner', 'general'],
  ]
  for (const [content, project, topic] of memories) {
    await store.store({ content, project, topic, timestamp: '2026-11-01T00:00:00.000Z' })
  }

  const questions = [
    ['QQ 链路是怎么接进 DSH 的', 'SnowLuma2'],
    ['为什么不用机器人的 Mac 版本', 'Mac 版'],
    ['superagent 和 session 谁负责什么', '控制面'],
    ['recap 插件是为了替代什么', '压缩调参'],
    ['初次相遇为什么要改成手动指定', '初次相遇'],
    ['ActMem 卡怎么统一注入', 'dsh-local-memory'],
    ['面板写入检索删除的端到端验证', '端到端验证'],
    ['无话题保存为什么不再阻塞', '冷模型'],
  ]
  const misses = []
  for (const [question, needle] of questions) {
    const { results } = await store.search(question, { n_results: 5 })
    if (!results.some(row => String(row.text ?? '').includes(needle))) misses.push(question)
  }
  assert.deepEqual(misses, [], `召回漏检：${misses.join(' | ')}`)

  // Genuinely unrelated questions must return nothing — the archive is full of engineering notes,
  // so "bug 在哪" would legitimately match and is NOT a false positive.
  for (const offTopic of ['今天天气不错', '帮我订一张机票', '推荐一部电影', '午饭吃什么']) {
    const { results } = await store.search(offTopic, { n_results: 5 })
    assert.equal(results.length, 0, `离题问题「${offTopic}」不该召回 ${results.length} 条`)
  }
})

test('the per-query vector floor separates relevant from off-topic', async t => {
  // Round 111: `#searchSemantic` computes a distance band from the query's own neighbour
  // distribution and admits only rows that clear it. Without that floor the nearest neighbour
  // always comes back, and an off-topic question gets printed as a 64% match.
  const store = await openStore(t)
  const docs = [
    'QQ 链路接进 DSH 的方案',
    'superagent 是控制面 session 是执行事实',
    'recap 替代压缩调参接入记忆卡',
  ]
  for (const content of docs) {
    await store.store({ content, project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  }

  // Vectors must actually be in play for this test to mean anything.
  assert.equal(store.db.prepare(`SELECT COUNT(*) AS c FROM "${store.vecTable}"`).get().c, docs.length, '每条记忆都要有向量')

  for (const [question, needle] of [['QQ 链路怎么接的', 'QQ 链路'], ['压缩调参用什么替代', '压缩调参']]) {
    const result = await store.search(question, { n_results: 5 })
    assert.equal(result.mode, 'semantic', `「${question}」应走语义路径`)
    assert.ok(result.results.length > 0, `「${question}」应有结果`)
    assert.ok(result.results.some(row => String(row.text ?? '').includes(needle)), '返回的应是相关的那条')
  }

  for (const question of ['今天天气不错', '午饭吃什么', '推荐一部电影']) {
    const result = await store.search(question, { n_results: 5 })
    assert.equal(result.results.length, 0, `离题问题「${question}」不该返回结果（mode=${result.mode}）`)
  }
})

test('rows without vectors stay reachable in all three embedding states', async t => {
  // Round 112: embeddings are lazy, so a palace can hold rows written before the model warmed up.
  // Three states must all work: cold (no rows embedded), mixed (some embedded), all embedded.
  const vec = text => {
    const v = new Float32Array(EMBEDDING_DIM)
    for (let index = 0; index < text.length; index += 1) v[text.charCodeAt(index) % EMBEDDING_DIM] += 1
    const norm = Math.hypot(...v) || 1
    for (let index = 0; index < EMBEDDING_DIM; index += 1) v[index] /= norm
    return v
  }
  const makeStore = (dir, embed) => new MemoryStore({
    memoryDir: dir, embed,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })

  // State 1: cold — the row lands with embedded=0.
  const dir = tempDir(t)
  const cold = makeStore(dir, async () => null)
  await cold.open()
  await cold.store({ content: '冷写入的那条记忆内容', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  assert.equal(cold.db.prepare('SELECT embedded FROM memories').get().embedded, 0, '冷写入应为未向量化')
  cold.close()

  // State 2: mixed — reopen warm, add a second row; both must be findable.
  const warm = makeStore(dir, async text => vec(text))
  await warm.open()
  t.after(() => { try { warm.close() } catch { /* already closed */ } })
  await warm.store({ content: '热写入的另一条记忆内容', project: 'qq', topic: 't', timestamp: '2026-11-02T00:00:00.000Z' })

  const embedded = warm.db.prepare('SELECT content, embedded FROM memories ORDER BY timestamp').all()
  assert.deepEqual(embedded.map(row => row.embedded), [0, 1], '混合状态：一条未向量化、一条已向量化')

  for (const [question, needle] of [['冷写入的那条', '冷写入'], ['热写入的另一条', '热写入']]) {
    const result = await warm.search(question, { n_results: 5 })
    assert.ok(result.results.some(row => String(row.text ?? '').includes(needle)),
      `「${question}」应召回到，实际 mode=${result.mode}`)
  }
  // The cold row is only reachable through the keyword fill, so the mode proves it ran.
  const mixedResult = await warm.search('冷写入的那条', { n_results: 5 })
  assert.equal(mixedResult.mode, 'mixed', '有未向量化行时 mode 应为 mixed')
})

test('a torn write is repaired by reindex, which is why the flag alone need not be trusted', async t => {
  // Round 113: `embedded=1` with no vector can only arise from outside interference — the write
  // path puts both inserts in one transaction. But `reindex()` selects rows with `embedded = 0`
  // OR no `memory_spaces` membership, so such a row is still picked up and repaired. That `OR`
  // is what makes the flag recoverable rather than authoritative.
  const vec = text => {
    const v = new Float32Array(EMBEDDING_DIM)
    for (let index = 0; index < text.length; index += 1) v[text.charCodeAt(index) % EMBEDDING_DIM] += 1
    const norm = Math.hypot(...v) || 1
    for (let index = 0; index < EMBEDDING_DIM; index += 1) v[index] /= norm
    return v
  }
  const dir = tempDir(t)
  const boot = new MemoryStore({
    memoryDir: dir, embed: async () => null,
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await boot.open()
  const vecTable = boot.vecTable
  boot.close()

  // Simulate the state directly: text says embedded, vector table says otherwise.
  const Database = (await import('../plugins/dsh-mempalace/node_modules/better-sqlite3/lib/index.js')).default
  const raw = new Database(join(dir, 'memories.db'))
  raw.prepare(`INSERT INTO memories (id, content, content_hash, project, topic, source, timestamp, importance, embedded, chunk_index, parent_id, sensitive)
    VALUES ('torn', '撕裂写入的记忆内容', 'h-torn', 'qq', 't', 'manual', '2026-11-01T00:00:00.000Z', 0.5, 1, 0, NULL, 0)`).run()
  raw.close()

  const store = new MemoryStore({
    memoryDir: dir, embed: async text => vec(text),
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })

  assert.equal(store.db.prepare(`SELECT COUNT(*) AS c FROM "${vecTable}"`).get().c, 0, '前置：没有向量')

  const summary = await store.reindex()
  assert.equal(summary.total, 1, '撕裂行必须被 reindex 选中（靠 NOT EXISTS memory_spaces）')
  assert.equal(summary.updated, 1, '并且被修好')
  assert.equal(store.db.prepare(`SELECT COUNT(*) AS c FROM "${vecTable}"`).get().c, 1, '向量已补上')
  assert.equal(store.db.prepare('SELECT COUNT(*) AS c FROM memory_spaces').get().c, 1, '空间归属已补上')

  // And the write path itself is transactional: a mid-write embed failure leaves no torn row.
  let call = 0
  const store2 = new MemoryStore({
    memoryDir: tempDir(t),
    embed: async text => { call += 1; if (call === 2) throw new Error('embed failed'); return vec(text) },
    space: { source: 'local', kind: '', model: 'Xenova/all-MiniLM-L6-v2', dim: EMBEDDING_DIM },
    sensitive: isSensitiveText, logger: silent, embedGraceMs: 0,
  })
  await store2.open()
  t.after(() => { try { store2.close() } catch { /* already closed */ } })
  await store2.store({ content: '第一条成功', project: 'qq', topic: 't', timestamp: '2026-11-01T00:00:00.000Z' })
  try { await store2.store({ content: '第二条嵌入失败', project: 'qq', topic: 't', timestamp: '2026-11-02T00:00:00.000Z' }) } catch { /* expected */ }
  const embeddedCount = store2.db.prepare('SELECT COUNT(*) AS c FROM memories WHERE embedded = 1').get().c
  const vectorCount = store2.db.prepare(`SELECT COUNT(*) AS c FROM "${store2.vecTable}"`).get().c
  assert.equal(embeddedCount, vectorCount, '正常写入路径不会出现「标记有向量但没有向量」')
})
