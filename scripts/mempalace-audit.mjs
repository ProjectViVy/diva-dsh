#!/usr/bin/env node
/**
 * MemPalace 能力审计：把十几轮里一次性写过的探针，收敛成一组可重复跑的检查。
 *
 * 为什么需要它：诊断结论留在聊天记录里等于没留。这里每条检查对应一个曾经真实发生过的缺陷，
 * 断言的是「那个缺陷没有回来」或「那条能力确实可用」，而不是泛泛的健康检查。
 *
 * 与测试的分工：`tests/mempalace*.test.mjs` 跑的是逻辑分支；这里跑的是**跨文件的契约与实物证据**
 * ——README 与实现是否一致、配置键是否真的接到行为上、面板 token 是否声明、渲染材料是否是真实值。
 *
 * 用法：node scripts/mempalace-audit.mjs [--json]
 * @module scripts/mempalace-audit
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const PLUGIN = join(ROOT, 'plugins', 'dsh-mempalace')
const SRC = join(PLUGIN, 'src')
const read = path => readFileSync(path, 'utf8')
const json = process.argv.includes('--json')

const findings = []
/** @param id 稳定标识，便于对照历史 @param title 人读标题 @param ok 是否通过 @param detail 证据 */
function check(id, title, ok, detail = '') {
  findings.push({ id, title, ok, detail })
  if (!json) console.log(`${ok ? '✅' : '❌'} ${id.padEnd(22)} ${title}${detail ? ` — ${detail}` : ''}`)
}

const serviceSrc = read(join(SRC, 'service.mjs'))
const embeddingsSrc = read(join(SRC, 'store', 'embeddings.mjs'))
const cloudSrc = read(join(SRC, 'store', 'cloud_embedding.mjs'))
const readme = read(join(PLUGIN, 'README.md'))
const client = read(join(SRC, 'client.js'))
const config = read(join(SRC, 'config.mjs'))
const store = read(join(SRC, 'store', 'memory_store.mjs'))
const http = read(join(SRC, 'http.mjs'))
const inject = read(join(SRC, 'recall', 'inject.mjs'))

/* ── 1. 召回链路：曾经失效过的三处 ─────────────────────────────────────── */

const scoreSrc = read(join(SRC, 'recall', 'score.mjs'))
check('recall/coverage', '覆盖率用查询做分母，且召回实际用它打分（Jaccard 会稀释长记忆）',
  /export function queryCoverage/.test(scoreSrc)
  && /lexical: coverage,/.test(store)
  && !/lexical: lexicalSimilarity\(/.test(store),
  'queryCoverage() 必须在 recallRanked 的 signals 里')

check('recall/gate', '阈值判的是去 recency 的 gate 分（否则旧事永不召回）',
  /RECALL_GATE_WEIGHTS/.test(scoreSrc) && /item\.gate >= minScore/.test(store)
  && !/\.filter\(item => item\.score >= minScore\)/.test(store),
  'RECALL_GATE_WEIGHTS + .filter(gate)，且不得退回 item.score')

const terms = read(join(SRC, 'recall', 'terms.mjs'))
check('recall/trigram', '中文走 trigram 索引、拉丁走词索引、两字 run 走子串',
  /cjkWindows/.test(terms) && /cjkShort/.test(terms) && /memories_fts_tri/.test(store))

check('recall/staleness', 'FTS 重建判据用 _docsize（COUNT(*) 会读穿内容表）',
  /\$\{table\}_docsize/.test(store), 'COUNT(*) on external-content lies')

check('recall/budget-in-inject', '召回超时由注入层执行（recallBlock 只是无预算的原语）',
  /withTimeout\(\s*recall\(text, \{ allowVector: true \}\)/.test(inject)
  && /config\.recallTimeoutMs/.test(inject),
  '超时 + 关键字回退都在 compute() 里')

const archiveStoreTest = existsSync(join(ROOT, 'tests', 'mempalace-archive-store.test.mjs')) ? read(join(ROOT, 'tests', 'mempalace-archive-store.test.mjs')) : ''
check('test/openstore-sensitive', '测试工厂必须传 sensitive（否则敏感用例全程假绿）',
  /sensitive: isSensitiveText/.test(archiveStoreTest),
  'openStore 少这个参数时，#sensitiveFlag 的 catch 会把一切标成 0')

check('recall/export-complete', '导出是完整备份（含分块与敏感行），不是「安全但残缺」',
  /FROM memories ORDER BY timestamp ASC/.test(store)
  && /chunk_index, parent_id, embedded, sensitive/.test(store),
  '备份必须能原样恢复')

check('recall/tunnel-parity', 'tunnel 也折叠分块并排除敏感（与其它读路径一致）',
  /AND sensitive = 0/.test(store.slice(store.indexOf('traverseTunnel'), store.indexOf('listRooms')))
  && /const key = row\.parent_id \?\? row\.id/.test(store.slice(store.indexOf('traverseTunnel'), store.indexOf('listRooms'))),
  'tunnel 的两条规则')

check('recall/rooms-count-parity', 'rooms 与 taxonomy 对同一话题计数一致',
  /SUM\(CASE WHEN parent_id IS NULL THEN 1 ELSE 0 END\) AS cnt,\s*COUNT\(\*\) AS chunks/.test(store),
  '两个清单必须说同一个数')

check('recall/taxonomy-counts-memories', 'taxonomy 按记忆计数、同时报分块数（不是裸的行数）',
  /SUM\(CASE WHEN parent_id IS NULL THEN 1 ELSE 0 END\) AS cnt/.test(store)
  && /project\.chunks/.test(read(join(SRC, 'tools.mjs'))),
  'getTaxonomy + 工具措辞')

check('recall/chunk-collapse-parity', 'search 与 recall 一样折叠分块（否则一条长记忆显示成三条）',
  /const collapseChunks = rows =>/.test(store)
  && /CHUNK_FETCH_MULTIPLIER/.test(store),
  '折叠 + 扩大候选集保证填满页面')

check('recall/single-char', '单字查询走子串而不是被判为空（bigram 表达不了单字）',
  /const substringOnly = text\.length === 1 && queryBigrams <= 1/.test(store)
  && /row\.content\.includes\(text\)/.test(store),
  '单字命中以子串为准，覆盖率仍参与排序')

check('recall/short-content', '短笔记不被长问题埋掉（覆盖率分母按内容长度设上界）',
  /const denominator = Math\.min\(left\.size, Math\.max\(right\.size, 1\)\)/.test(scoreSrc),
  'queryCoverage 的分母不能恒为查询长度')

check('recall/chunk-collapse', '同一记忆的多块在召回里折叠成一条',
  /byMemory/.test(store) && /parent_id \?\? item\.id/.test(store))

check('recall/siblings-jsdoc', '注入块对非首块标注节选',
  /节选/.test(read(join(SRC, 'recall', 'render.mjs'))))

/* ── 2. 配置：每个键都要真的接到行为 ──────────────────────────────────── */

const keys = [...config.matchAll(/^  ([a-zA-Z]\w+):/gm)].map(m => m[1])
const sources = Object.fromEntries(
  readdirSync(SRC, { recursive: true })
    .filter(name => /\.(mjs|js)$/.test(String(name)) && !String(name).endsWith('config.mjs'))
    .map(name => [String(name), read(join(SRC, String(name)))]),
)
const deadKeys = keys.filter(key => {
  const pattern = new RegExp(`\\.${key}\\b|toggl?e\\('${key}'\\)|'${key}'`)
  return !Object.values(sources).some(text => pattern.test(text))
})
check('config/live', '每个配置键都有读取方', deadKeys.length === 0, deadKeys.length ? `未接线的键：${deadKeys.join(', ')}` : `${keys.length} 个键全部有读取方`)

// Not every key is a user knob. `embeddingDim` changes the vector space and is driven by the
// dimension picker; the four `archive*` limits are the ingest protocol's boundaries, not
// settings — exposing them would invite a caller to break the producer contract.
const INTERNAL_KEYS = new Set(['embeddingDim', 'archiveMaxItems', 'archiveMaxBytes', 'archiveMaxContentChars', 'archiveMaxStatusIds'])
const userKeys = keys.filter(key => !INTERNAL_KEYS.has(key))
const unreachableKeys = userKeys.filter(key => !new RegExp(`config\\.${key}\\b|toggle\\('${key}'\\)`).test(client))
check('config/panel', '每个用户可调的键都能从面板改', unreachableKeys.length === 0,
  unreachableKeys.length ? `面板缺入口：${unreachableKeys.join(', ')}` : `${userKeys.length} 个用户键有入口（${INTERNAL_KEYS.size} 个内部键按设计不暴露）`)

check('config/wakeup-budget', '预览缓存键含 token 预算（否则改设置无效）',
  /const key = `\$\{project \?\? '\*'\}:\$\{maxTokens\}`/.test(store))

/* ── 3. 数据安全：备份、恢复、损坏、并发 ──────────────────────────────── */

// Every query that reads rows for a caller must also surface `sensitive`, or a filter that
// reads the flag is silently vacuous. Count SELECT sites that include the column and mappers
// that expose it.
const selectSensitive = (store.match(/m\.sensitive|, sensitive/gi) ?? []).length
const mapperSensitive = (store.match(/sensitive: Number\(row\.sensitive\) === 1/g) ?? []).length
// The two listings differ on purpose: recall() is model-facing and must filter; listMemories()
// is the user browsing their own archive and must carry the flag instead.
// Every method that returns memory BODIES to a caller must apply the sensitivity rule. The
// inventory-only ones (counts, graph) are exempt because they carry no content.
const bodyReaders = ['listMemories', 'recall', 'traverseTunnel', 'diaryRead', 'exportAll']
const filtered = bodyReaders.filter(name => {
  const start = store.indexOf(`  ${name}(`)
  if (start < 0) return false
  const end = store.indexOf('\n  }', start)
  return /sensitive/.test(store.slice(start, end > 0 ? end : start + 4000))
})
// Model-facing listings collapse chunks; the panel's storage view keeps them (and labels them).
const collapsing = ['recall', 'traverseTunnel', 'search']
const collapseOk = collapsing.every(name => {
  const start = store.indexOf(`  ${name}(`)
  if (start < 0) return true
  const end = store.indexOf('\n  }', start)
  const body = store.slice(start, end > 0 ? end : start + 4000)
  return /parent_id \?\? |collapseChunks|seen\.has/.test(body)
})
check('safe/model-listings-collapse', '面向模型的列表都折叠分块（面板存储视图例外，它标「分块 N」）',
  collapseOk && /CHUNK_FETCH_MULTIPLIER/.test(store) && /分块 \$\{item\.chunk_index\}/.test(client),
  'recall/tunnel/search 折叠 + 面板保留分块标记')

// `noteUserMessage` has three independent guards; a test that only covers two leaves the third
// unprotected (round 72/73). Pin that each guarded condition has a corresponding negative case.
const injectSrc = read(join(SRC, 'recall/inject.mjs'))
const recallTest = existsSync(join(ROOT, 'tests', 'mempalace-recall.test.mjs')) ? read(join(ROOT, 'tests', 'mempalace-recall.test.mjs')) : ''
// Every HTTP gate must be asserted by its code, not merely present in the source.
const httpSrc = read(join(SRC, 'http.mjs'))
const httpTest = existsSync(join(ROOT, 'tests', 'mempalace.test.mjs')) ? read(join(ROOT, 'tests', 'mempalace.test.mjs')) : ''
const gateCodes = ['HOST_REJECTED', 'ORIGIN_REJECTED', 'AUTH_UNAVAILABLE', 'AUTH_REJECTED', 'JSON_REQUIRED']
const assertedGates = gateCodes.filter(code => {
  const inSource = httpSrc.includes(`'${code}'`)
  const inTest = new RegExp(`code,? ?'?${code}|'${code}'`).test(httpTest) && new RegExp(`assert[^\\n]*${code}`).test(httpTest)
  return inSource && inTest
})
// The cloud breaker must arm for every outage class. `#fail` is the only path that sets
// `degradedUntil`, so a branch that builds its error directly silently never degrades.
const breakerSrc = read(join(SRC, 'store/cloud_embedding.mjs'))
const directErrors = ['MEMPALACE_EMBEDDING_TIMEOUT', 'MEMPALACE_EMBEDDING_NETWORK']
  .filter(code => new RegExp(`new CloudEmbeddingError\\(\\s*'${code}'`).test(breakerSrc))
// A status mapping that answers 400 for everything tells the caller to fix a request that is
// fine. Upstream faults must be 5xx.
const httpForStatus = read(join(SRC, 'http.mjs'))
const upstreamCodes = ['SPACE_CREATE_FAILED', 'EMBEDDING_UNAVAILABLE', 'EMBEDDING_NETWORK', 'EMBEDDING_TIMEOUT']
const mappedTo5xx = upstreamCodes.filter(code => new RegExp(`code === 'MEMPALACE_${code}'[\\s\\S]{0,400}?return 503`).test(httpForStatus))
// Both surfaces must carry the code: HTTP (structured payload) and tools (wrapped Error).
const toolWrapSrc = read(join(SRC, 'tools.mjs'))
// The shared digest must stay canonical: key order irrelevant, JSON-safe values only.
const archiveContractSrc = read(join(ROOT, 'plugins/_shared/archive-contract.mjs'))
check('shared/archive-digest-canonical', '归档摘要键序无关且要求 JSON 安全值',
  /Object\.keys\(value\)\.sort\(\)/.test(archiveContractSrc)
  && /archive digest survives a JSON round-trip/.test(read(join(ROOT, 'tests/component-ipc.test.mjs'))),
  'canonical 排序 + 跨序列化用例')

check('errors/code-survives-every-surface', '错误码在 HTTP 与工具两个面上都保留',
  /code: error\?\.code \|\| 'MEMPALACE_OPERATION_FAILED'/.test(httpForStatus)
  && /wrapped\.code = error\.code/.test(toolWrapSrc),
  'HTTP payload + 工具 wrapError')

check('errors/upstream-is-5xx', '上游故障映射 5xx（不是让调用方改请求的 400）',
  mappedTo5xx.length === upstreamCodes.length,
  `${mappedTo5xx.length}/${upstreamCodes.length}`)

check('safe/outage-arms-breaker', '超时与网络错误走 #fail（否则永不熔断）',
  directErrors.length === 0,
  directErrors.length ? `直接构造: ${directErrors.join(',')}` : '两条都经 #fail')

// The panel must not read status paths that do not exist — round 98 found a whole card doing it,
// round 99 found two more. This is mechanical: compare every `snapshot.X(.Y)` against the shape
// the service builds.
const clientSrc = read(join(SRC, 'client.js'))
// Prose in comments is not a data read; strip before every path scan below.
const clientCode = clientSrc.replace(/^\s*\/\/.*$/gm, '')
const serviceSrcForShape = read(join(SRC, 'service.mjs'))
const knownTop = ['state', 'backend', 'error', 'hint', 'config', 'models', 'embedding', 'diagnostics',
  'recall', 'retirement', 'paths', 'store', 'space', 'spaces', 'missing_in_active_space', 'stats', 'fts']
const readTops = [...new Set([...clientCode.matchAll(/snapshot\??\.([a-zA-Z_][\w]*)/g)].map(m => m[1]))]
const unknownTops = readTops.filter(name => !knownTop.includes(name))
// Every top-level status field should have a consumer, or be explicitly listed as upstream API
// kept without one. Round 96/97 found two fields nobody read; round 106 found `backend`, which is
// a legacy alias of `state` and is kept on purpose.
const LEGACY_NO_CONSUMER = ['backend']
const svcForFields = read(join(SRC, 'service.mjs'))
const snapshotBlock = svcForFields.slice(svcForFields.indexOf('const snapshot = {'), svcForFields.indexOf('if (this.state === \'ready\''))
const declaredFields = [...snapshotBlock.matchAll(/^      ([a-zA-Z_]+):/gm)].map(m => m[1])
// The panel also reads these three through `settingsFeed` — the whole `/config` response, whose
// shape mirrors the snapshot. Counting only `snapshot.X` marked them as unused (round 105's trap).
const SETTINGS_FEED_FIELDS = ['diagnostics', 'retirement', 'paths']
const noConsumer = declaredFields.filter(field => {
  const viaSnapshot = new RegExp('snapshot\\??\\.' + field + '\\b')
  const viaTools = new RegExp('snapshot\\??\\.' + field + '\\b')
  if (viaSnapshot.test(clientCode) || viaTools.test(read(join(SRC, 'tools.mjs')))) return false
  if (SETTINGS_FEED_FIELDS.includes(field) && new RegExp('settingsFeed\\??\\.' + field + '\\b').test(clientCode)) return false
  return true
})
const unexplained = noConsumer.filter(field => !LEGACY_NO_CONSUMER.includes(field))
check('ui/status-fields-consumed', '每个 status 顶层字段要么有消费者，要么被登记为无消费者的历史 API',
  unexplained.length === 0,
  unexplained.length ? `无人读且未登记: ${unexplained.join(',')}` : `${declaredFields.length} 个字段：${noConsumer.length} 个已登记的历史字段`)

check('ui/status-paths-exist', '面板读取的 snapshot 顶层键都真实存在',
  unknownTops.length === 0,
  unknownTops.length ? `不存在: ${unknownTops.join(',')}` : `${readTops.length} 个键全部存在`)

// Second level too: `snapshot.store.X` / `snapshot.models.X` / `snapshot.recall.X`. A top-level
// key can exist while the sub-key the panel reads does not (round 99: models.errorCode).
const SUB_KEYS = {
  store: ['memory_dir', 'total_memories', 'projects', 'storage_size_kb', 'fts_enabled',
    'fts_trigram_enabled', 'embedding_error', 'embedding_error_code', 'space', 'spaces',
    'missing_in_active_space', 'migration_backup'],
  models: ['embedding', 'topic', 'model', 'topicModel', 'cacheDir', 'hfEndpoint',
    'loadTimeoutMs', 'error', 'topicError'],
  recall: ['enabled', 'injected', 'timeouts', 'messages', 'assemblies', 'errors'],
  embedding: ['source', 'model', 'dim'],
  diagnostics: ['retirement', 'space', 'spaces'],
}
const readSub = [...clientCode.matchAll(/snapshot\??\.([a-zA-Z_][\w]*)\??\.([a-zA-Z_][\w]*)/g)]
  .map(m => m[1] + '.' + m[2])
const unknownSub = [...new Set(readSub)].filter(p => {
  const [top, sub] = p.split('.')
  if (!(top in SUB_KEYS)) return false           // top-level unknown is caught above
  return !SUB_KEYS[top].includes(sub)
})
check('ui/status-subpaths-exist', '面板读取的 snapshot 二级键都真实存在',
  unknownSub.length === 0,
  unknownSub.length ? `不存在: ${unknownSub.join(',')}` : `${new Set(readSub).size} 条二级路径全部有效`)

// The panel's OTHER data source: each tab's own HTTP response. Same failure mode as the status
// sweep — reading a key the route does not send — but the shape lives in http.mjs / service.mjs.
const ROUTE_SHAPES = {
  '/memories': ['items', 'total', 'limit', 'offset'],
  '/knowledge/stats': ['ok', 'stats'],
  '/knowledge/entities': ['ok', 'entities'],
  '/knowledge/query': ['ok', 'entity', 'facts'],
  '/knowledge/timeline': ['ok', 'timeline'],
  '/knowledge/entity': ['ok', 'revision'],
  '/knowledge/triple': ['ok', 'revision'],
  '/knowledge/invalidate': ['ok', 'revision'],
  '/recent-memory': ['ok', 'text', 'tokens', 'project'],
  '/graph/palace': ['ok', 'graph'],
  '/graph/tunnel': ['ok', 'results'],
  '/diary': ['ok', 'entries'],
  '/embedding/probe': ['ok', 'probe'],
  '/embedding/status': ['ok'],
  '/knowledge/commits': ['ok', 'commits'],
  '/backups': ['ok', 'dir', 'backups'],
  '/config': ['ok', 'config'],
  '/import': ['ok', 'summary'],
  '/export': ['version', 'exportedAt', 'spaces', 'memories', 'entities', 'triples'],
  '/status': ['ok', 'snapshot'],
  '/retry': ['ok'],
  '/search': ['ok', 'mode', 'results', 'query', 'filters'],
  '/taxonomy': ['ok', 'taxonomy'],
  '/rooms': ['ok', 'rooms'],
  '/spaces': ['ok', 'space', 'spaces', 'missing_in_active_space'],
  '/models/status': ['ok', 'status'],
  '/models/warmup': ['ok', 'result'],
  '/maintenance/vacuum': ['ok'],
  '/reindex': ['ok', 'updated', 'failed'],
}
// Keys the panel reads off an action() result — these come from `action()`'s data payload, which
// the panel shapes itself, so they are not route keys.
const ACTION_KEYS = ['error', 'hint', 'code', 'result', 'summary', 'updated', 'failed', 'backup', 'snapshot']
const readData = [...new Set([...clientSrc.matchAll(/\bdata\.([a-zA-Z_][\w]*)/g)].map(m => m[1]))]
const knownData = new Set([...Object.values(ROUTE_SHAPES).flat(), ...ACTION_KEYS])
const unknownData = readData.filter(key => !knownData.has(key))
// The store/service asymmetry that bit us in round 102: `store.addEntity` bypasses the ledger and
// returns `{status,id}`, `service.addEntity` commits through it and returns a revision. The panel
// shows the revision, so it must be reading the service-backed routes.
const svcSrcForRev = read(join(SRC, 'service.mjs'))
const ledgerWrites = ['addEntity', 'addTriple', 'invalidateTriple']
const revReturning = ledgerWrites.filter(name => {
  const start = svcSrcForRev.indexOf(`  async ${name}(`)
  if (start < 0) return false
  const end = svcSrcForRev.indexOf('\n  }', start)
  return /revision: view\.revision/.test(svcSrcForRev.slice(start, end > 0 ? end : start + 3000))
})
check('ui/ledger-writes-return-revision', '三个账本写入方法都返回 revision（面板要显示它）',
  revReturning.length === ledgerWrites.length,
  `${revReturning.length}/${ledgerWrites.length}：${ledgerWrites.filter(n => !revReturning.includes(n)).join(',') || '全部'}`)
// And the tool/panel surfaces that consume it must not be "simplified" away.
check('ui/revision-shown', '面板三处成功提示显示修订号',
  (clientSrc.match(/saved\.revision/g) ?? []).length === 3,
  'round 102 tried removing these; an older test caught it')

check('ui/route-keys-exist', '面板从 HTTP 响应读的 data.X 都在某个路由的返回里',
  unknownData.length === 0,
  unknownData.length ? `未定义: ${unknownData.join(',')}` : `${readData.length} 个键全部有效`)

// Every route the panel calls must have a declared shape, so this table cannot go stale silently.
const panelRoutes = [...new Set([...clientSrc.matchAll(/request\(\s*[\`'"](\/[a-z/-]+)/g)].map(m => m[1]))]
const unmapped = panelRoutes.filter(route => !(route in ROUTE_SHAPES))
check('ui/route-shape-table', '面板请求的每个路由都在形状表里有记录',
  unmapped.length === 0,
  unmapped.length ? `未记录: ${unmapped.join(',')}` : `${panelRoutes.length} 个路由已记录`)

// The one sub-path that bit us twice: models has `error`, never `errorCode` / `hint`.
check('ui/models-fields', '面板不读 models.errorCode / models.hint（status 不提供）',
  !/models\?\.errorCode|models\.errorCode|models\?\.hint\b|models\.hint\b/.test(clientSrc)
  && /models\?\.error/.test(clientSrc),
  '读 models.error，类型化码在 store.embedding_error_code')

check('test/http-gates-asserted', '五道 HTTP 门逐条被断言（不是只测其中一两道）',
  assertedGates.length === gateCodes.length,
  `${assertedGates.length}/${gateCodes.length}：${gateCodes.filter(c => !assertedGates.includes(c)).join(',') || '全部'}`)

check('test/guards-have-negative-cases', '多守卫函数的每条守卫都有对应用例（不只测一个"全中"形态）',
  /event\.type !== 'user\/message'/.test(injectSrc)
  && /GUARD-PROBES[\s\S]{0,400}?assistant\/message/.test(recallTest)
  && /source\?\.kind !== 'user'/.test(injectSrc)
  && /source: \{ kind: 'tool' \}/.test(recallTest)
  && /MIN_MESSAGE_CHARS/.test(injectSrc)
  && /少于 4 个字符/.test(readme),
  'event.type / source.kind / 长度 三条都有反例')

check('safe/body-readers-filtered', '每个返回正文的读取方法都处理了 sensitive',
  filtered.length === bodyReaders.length,
  `${filtered.length}/${bodyReaders.length}：${bodyReaders.filter(n => !filtered.includes(n)).join(',') || '全部'}`)

check('safe/listing-rules', 'recall 过滤敏感、listMemories 标记敏感（两种列表规则不同）',
  /if \(excludeSensitive\) conditions\.push\('sensitive = 0'\)/.test(store)
  && /parent_id, embedded, sensitive/.test(store)
  && /敏感内容/.test(client),
  '模型路径过滤 / 面板路径标记')

check('safe/sensitive-column-exposed', 'SELECT 里查了 sensitive 的行，mapper 也要把它放出来',
  mapperSensitive >= 3,
  `selects=${selectSensitive} mappers=${mapperSensitive}`)

check('safe/fail-closed-catches', '安全判定的 catch 也 fail-closed（检测失败按敏感、目录读不了仍备份）',
  /敏感检测失败，按敏感处理/.test(store) && /保守起见仍备份/.test(store),
  '两处 catch 都不能静默放行')

check('safe/fail-closed-default', '敏感检测的缺省必须 fail-closed（不是 () => false）',
  /options\.sensitive : isSensitiveText/.test(store),
  '忘记传 sensitive 时不能静默禁用分类')

check('safe/secret-not-in-preview', '近期记忆预览也排除敏感内容（它直接渲染到屏幕）',
  /const conditions = \['sensitive = 0'\]/.test(store) && /预览同样排除敏感内容/.test(readme),
  'wakeup + README')

check('safe/secret-not-in-tool', '敏感内容走不到模型工具面（不过滤就是泄密）',
  /const excludeSensitive = options\.excludeSensitive === true/.test(store)
  && /const dropSensitive = rows =>/.test(store)
  && /options\.excludeSensitive !== false && this\.config\.recallExcludeSensitive !== false/.test(serviceSrc),
  'search 支持过滤 + service 默认开启')

const setupSrc = existsSync(join(ROOT, 'scripts', 'setup-mempalace.mjs')) ? read(join(ROOT, 'scripts', 'setup-mempalace.mjs')) : ''
check('doc/ledger-readonly', '账本只读：面板只有刷新、公开 API 只有 GET',
  /知识版本账本（只读）/.test(client)
  && !/route === '[^']*(?:rollback|publish)[^']*'/.test(http)
  && /kn_\$\{createHash\('sha256'\)/.test(store),
  'knowledgeId 公式 + 只读入口')

check('ui/mode-visible', '检索模式在面板与工具两端都可见（keyword 意味着质量下降）',
  /关键字回退/.test(client) && /语义 \+ 关键字/.test(client)
  && /mode=keyword means/.test(read(join(SRC, 'tools.mjs'))),
  '面板徽标 + 工具描述')

check('ui/transient-vs-broken', '面板把「启动中」和「坏了」分开（idle 不该红色告警）',
  /snapshot\.state === 'idle' \? 'mz-alert warn block'/.test(client)
  && /数据层准备中/.test(client)
  && /state !== 'idle'/.test(client),
  'idle 是启动/重开后的瞬时状态')

const commandsSrc = read(join(SRC, 'commands.mjs'))
// The README lists every HTTP route in a code block. It has to stay in sync with the routes the
// handler actually matches, or a user reads an API that does not exist (or misses one that does).
const readmeSrc = readme
const routeBlock = (() => {
  const start = readmeSrc.indexOf('GET  /status')
  const end = readmeSrc.indexOf('POST /spaces/reindex')
  return start > 0 && end > start ? readmeSrc.slice(start, end + 80) : ''
})()
const docRoutes = new Set()
for (const line of routeBlock.split('\n')) {
  const m = /^(GET|POST)\s+(.+)$/.exec(line.trim())
  if (!m) continue
  for (const path of m[2].split(/\s+/)) docRoutes.add(m[1] + ' ' + path)
}
const implRoutes = new Set()
for (const m of httpSrc.matchAll(/route === '(\/[a-z/-]+)'/g)) {
  const near = httpSrc.slice(Math.max(0, m.index - 140), m.index + 80)
  implRoutes.add((near.includes("req.method === 'POST'") ? 'POST' : 'GET') + ' ' + m[1])
}
const missingFromDoc = [...implRoutes].filter(r => !docRoutes.has(r))
const phantomInDoc = [...docRoutes].filter(r => !implRoutes.has(r))
check('doc/http-routes-complete', 'README 的路由清单与实现一一对应',
  missingFromDoc.length === 0 && phantomInDoc.length === 0,
  missingFromDoc.length || phantomInDoc.length
    ? `实现未记录: ${missingFromDoc.join(',') || '无'}；文档多出: ${phantomInDoc.join(',') || '无'}`
    : `${implRoutes.size} 条路由双向一致`)

check('doc/data-layout-complete', '写过的每个文件/目录都在 README 的数据清单里',
  ['memories.db', 'config.json', 'migration.json', 'archive/', 'runtime.json', 'models/',
   'backups/', 'exports/', 'memories.jsonl'].every(entry => readme.includes(entry)),
  '9 项全部列出')

check('doc/export-dir', 'exports/ 在文档与命令输出里都有交代（文件会累积）',
  /exports\/\s+`\/mempalace export`/.test(readme) && /不会自动清理/.test(commandsSrc),
  '用户要能找到并知道去清理')

check('doc/warmup-side-effect', '预热会触发后台补向量，必须在面板与文档里说明',
  /预热成功后会自动为当前活动空间补齐缺失向量/.test(readme)
  && /缺向量的旧记忆正在后台补齐/.test(client),
  '有界但耗时，不能让用户以为点完就完事')

check('safe/warmup-script-model', '预热脚本用运行时的模型名（不传就会加载名为 undefined 的模型）',
  /modelName:\s*config\.embeddingModel/.test(setupSrc) && /loadTimeoutMs:\s*config\.modelLoadTimeoutMs/.test(setupSrc),
  'setup:mempalace -- --warm-models')

check('safe/import-fidelity', '导入保留原始分块结构（重新分块会让备份不是备份）',
  /const carriesChunkLayout = Number\.isInteger\(item\.chunk_index\)/.test(store)
  && /async #importRow\(item\)/.test(store),
  'importAll 遇到带 chunk_index 的行直接还原')

check('safe/snapshot-before-ddl', '迁移前快照发生在任何 DDL 之前',
  /const needsSnapshot = this\.#hasLegacyShape\(\)\s*\n\s*if \(needsSnapshot\) await this\.#backupBeforeSpaceMigration\(\)\s*\n\s*this\.#createSchema\(\)/.test(store),
  '快照必须在 createSchema/migrate 之前')

check('safe/hf-endpoint-reload', '保存 hfEndpoint 会重建向量源（否则新镜像不生效）',
  /previous\.hfEndpoint !== next\.hfEndpoint/.test(serviceSrc),
  'hfEndpoint 属于 modelChanged')

const embSourceSrc = read(join(SRC, 'store', 'embedding_source.mjs'))
check('safe/cloud-source-wiring', '云端两条分支都验过（缺槽如实降级 / 正常路径可用）',
  /async embed\(\) \{ throw fail\(\) \}/.test(embSourceSrc)
  && /probe: \(\) => service\.probe\(\)/.test(embSourceSrc),
  'createBrokenCloudSource 与 createCloudSource 都有测试')

check('safe/cloud-breaker', '云端故障熔断，配置错误不熔断',
  /#fail\(code, message, hint, \{ transient = true \} = \{\}\)/.test(cloudSrc)
  && !/throw Object\.assign\(\s*new CloudEmbeddingError\('MEMPALACE_EMBEDDING_RATE_LIMIT'/.test(cloudSrc),
  '429/5xx 走 #fail 开启熔断；4xx 配置错误不开启')

check('safe/warmup-timeout-scoped', '预热超时只影响本次预热（不进 5 分钟退避）',
  /MODEL_LOAD_TIMEOUT[\s\S]{0,200}加载仍在后台继续，不进入退避/.test(embeddingsSrc),
  '超时记录错误但不 arm retryAt')

check('safe/non-blocking-save', '冷启动模型不阻塞保存（先落库、向量后台补）',
  /#embedGraceMs\(\)/.test(store) && /#attachVectorLater\(/.test(store)
  && !/const \{ vector, embedded \} = await this\.#embeddingFor\(content\)/.test(store),
  '写入不再内联 await 嵌入器')

check('safe/reindex-recovery', 'reindex 真的补回语义检索（不只是翻标记）',
  /this\.#writeVector\(row\.rowid, vector\)/.test(store)
  && /MEMPALACE_SPACE_MISMATCH/.test(store.slice(store.indexOf('async reindex'))),
  '写向量 + 宽度校验都在 reindex 里')

check('safe/space-roundtrip', '切空间再切回无需重建',
  /切回无需重建|无需重建/.test(readme) && /missingInSpace/.test(store),
  'reindex 只补当前空间缺的向量')

check('doc/coverage-denominator', 'README 描述的覆盖率分母与实现一致',
  /min\(查询 bigram 数, 内容 bigram 数\)/.test(readme),
  '第 22 轮改动必须同步到文档')

check('safe/backup-init', '导入前自动快照', /await this\.backup\('', \{ skipEmpty: true \}\)/.test(store))
check('safe/backup-mode', '快照权限 0600', /chmodSync\(target, 0o600\)/.test(store))
check('safe/retry-route', 'degraded 可原地恢复（/retry 路由）', /'\/retry' && req\.method === 'POST'/.test(http))
check('safe/retry-ui', '面板有「重新打开数据层」入口', /重新打开数据层/.test(client))
check('safe/corrupt-hint', '损坏提示指向 backups 而非权限', /数据库文件损坏/.test(read(join(SRC, 'service.mjs'))))
check('safe/unique-race', '并发唯一冲突按 duplicate 处理', /isUniqueViolation/.test(store))
check('safe/migrate-salvage', '迁移逐字段保留有效设置（不整体重置）', /function salvageConfig/.test(read(join(SRC, 'retire.mjs'))))

check('safe/multi-instance', '两个实例共用一个宫殿仍一致（WAL + 并发 reindex）',
  /journal_mode = WAL/.test(store)
  && /Promise\.allSettled/.test(read(join(ROOT, 'tests', 'mempalace-spaces.test.mjs'))),
  'WAL 模式 + 并发用例')

check('safe/backup-read-error', '备份目录读不了 ≠ 没有备份',
  /备份可能仍然存在，不要据此清空目录/.test(serviceSrc)
  && /backups\.error/.test(client),
  '权限/IO 错误必须显式提示，不能渲染成空列表')

check('safe/fts-orphan-recovery', '索引损坏不该让宫殿只读或打不开',
  /#clearOrphanedFtsTriggers\(\)/.test(store)
  && /#repairTrigramIndex\(\)/.test(store)
  && store.indexOf('#clearOrphanedFtsTriggers()') < store.indexOf('this.#prepare()'),
  '孤儿触发器在 prepare 前清理 + 写入路径自愈')

check('safe/upgrade-path', '旧库升级补齐所有列（含半迁移状态）',
  ['chunk_index','parent_id','embedded','sensitive','archive_id','archive_digest','subject_id','archive_meta']
    .every(column => new RegExp(`ADD COLUMN ${column}\\b`).test(store)),
  '8 个后加列的迁移都在')

check('safe/rmw-report', '并发写报告账本实际结果（读前判断会说两次 created）',
  /effect\.existed === false/.test(serviceSrc) && !/status: existing \? 'updated' : 'created'/.test(serviceSrc),
  'addEntity 用账本事务内的 existed')

/* ── 4. 面板：token 与主题 ────────────────────────────────────────────── */

const css = client.match(/const MZ_CSS = `([\s\S]*?)`\n/)[1]
const declared = new Set([...css.matchAll(/(--mz-[\w-]+):/g)].map(m => m[1]))
const referenced = new Set([...css.matchAll(/var\((--mz-[\w-]+)/g)].map(m => m[1]))
const undeclared = [...referenced].filter(name => !declared.has(name))
check('ui/tokens', '每个被引用的面板 token 都已声明', undeclared.length === 0, undeclared.join(', ') || `${declared.size} 个已声明`)

check('ui/brand-text', '品牌色只用于装饰，文字用压暗变体', /--mz-brand-text:color-mix/.test(client) && /\.mz-tab\.on\{color:var\(--mz-brand-text\)/.test(client))
check('ui/status-text', '状态色文字也压暗（真实宿主 success 只有 2.28:1）', /--mz-ok-text:color-mix/.test(client))
check('ui/data-mark', '数据标记用图表色而非品牌色', /\.mz-bar-fill\{[^}]*background:var\(--mz-chart\)/.test(client))
check('ui/narrow-tables', '窄屏下表格可滚动而非被压扁', /\.mz-scroll>\.mz-table\{min-width:520px\}/.test(client))
check('ui/scroll-wrappers', '每张表都有横向滚动容器',
  (client.match(/className: 'mz-scroll/g) ?? []).length >= (client.match(/className: 'mz-table'/g) ?? []).length,
  `wrapper ${(client.match(/className: 'mz-scroll/g) ?? []).length} / table ${(client.match(/className: 'mz-table'/g) ?? []).length}`)

/* ── 4.5 工具面：模型只看得到描述与返回文案 ───────────────────────── */

const toolsSrc = read(join(SRC, 'tools.mjs'))
check('tools/dead-end', '查不到时给出下一步（否则模型卡死或原词重试）',
  /可以试试：放宽关键词/.test(toolsSrc) && /先确认这三个名字确实存在/.test(toolsSrc)
  && /实体名需精确匹配/.test(toolsSrc),
  'search / tunnel / entity query 三处')
check('tools/empty-not-nag', '空归档不劝退（空是一个状态，不是死路）',
  /No memories stored yet\./.test(toolsSrc) && /No diary entries/.test(toolsSrc))
check('tools/required-in-desc', '动作级必填参数写进描述（schema 的 required 只到 action）',
  /requires topic \+ project_a \+ project_b/.test(toolsSrc) && /requires content/.test(toolsSrc))

/* ── 4.6 错误信息：调用方要能照着做 ─────────────────────────────────── */

check('errors/hint', '调用方会撞到的错误都带可操作 hint',
  /用 listKnowledgeCommits 读当前修订后重试/.test(store)
  && /用 memory_fact action:"timeline" 找到正确的 tripleId/.test(store)
  && /op 必须是已知的写入动作/.test(store)
  && /先提交一次再回滚/.test(store),
  '修订冲突 / 失效目标 / 四项检查 / 回滚目标')
check('errors/subject-codes', '「读不到本地 subject」与「调用方 subject 不匹配」用不同 code',
  /MEMPALACE_KNOWLEDGE_SUBJECT_UNRESOLVED/.test(serviceSrc)
  && /MEMPALACE_ARCHIVE_SUBJECT_UNRESOLVED/.test(serviceSrc)
  && /MEMPALACE_ARCHIVE_SUBJECT_MISMATCH/.test(read(join(SRC, 'archive.mjs'))),
  '一个是修本机配置，一个是修调用方，不能共用一个 code')

check('errors/hint-in-message', 'hint 必须进 message（宿主只渲染 message，属性会被丢）',
  /const text = hint \? `\$\{message\}（\$\{hint\}）` : message/.test(store)
  && /super\(hint \? `\$\{message\}（\$\{hint\}）` : message\)/.test(cloudSrc),
  'knowledgeError + CloudEmbeddingError')

check('errors/check-detail', '四项检查失败时说清是哪一项、意味着什么',
  /projectName.*provenance|provenance: '提交必须带 provenance/.test(store)
  && /integrity: '该 op 的必填字段不全'/.test(store),
  'provenance / conflict / integrity / retrieval 各有解释')

/* ── 5. 文档与实现 ───────────────────────────────────────────────────── */

const routes = [...http.matchAll(/route === '([^']+)' && req\.method === '(\w+)'/g)].map(m => m[1])
const undocumented = routes.filter(path => !readme.includes(path))
const httpRouteCount = [...http.matchAll(/if \(route === '([^']+)' && req\.method === '(\w+)'\)/g)].length
const sharedIpcSrc = existsSync(join(ROOT, 'plugins', '_shared', 'ipc.mjs')) ? read(join(ROOT, 'plugins', '_shared', 'ipc.mjs')) : ''
check('safe/internal-ipc', '内部 IPC 是唯一写入口，且闸门齐全',
  /throw new Error\('Unknown mempalace component operation'\)/.test(read(join(SRC, 'internal.mjs')))
  && /equalToken\(req\.headers\['x-component-token'\], token\)/.test(sharedIpcSrc)
  && /req\.headers\.origin\)\s*return fail\(403, 'COMPONENT_ORIGIN'/.test(sharedIpcSrc),
  '5 条路由 + 回环/Origin/token/体大小')

check('safe/http-guards', 'HTTP 五道防护齐全且顺序正确',
  ['HOST_REJECTED', 'ORIGIN_REJECTED', 'AUTH_UNAVAILABLE', 'AUTH_REJECTED', 'JSON_REQUIRED']
    .every(marker => http.includes(marker))
  && http.indexOf('HOST_REJECTED') < http.indexOf("route === '/status'"),
  `host → origin → auth → route；${httpRouteCount} 条路由`)

check('safe/http-service-calls', 'http 调用的 service 方法都存在',
  [...new Set([...http.matchAll(/service\.(\w+)\(/g)].map(m => m[1]))]
    .every(name => new RegExp(`\\b${name}\\b`).test(serviceSrc)),
  '路由不会指向不存在的方法')

check('doc/routes', '每条 HTTP 路由都在 README 里', undocumented.length === 0, undocumented.join(', ') || `${routes.length} 条`)

check('doc/recall-gate', 'README 描述了 gate 语义（否则后人会把 age filter 改回来）',
  /资格分（`gate`）/.test(readme) && /recallMinCoverage/.test(readme))

/* ── 6. 渲染材料：必须来自真实宿主 token ─────────────────────────────── */

const harness = read(join(ROOT, 'scripts', 'render-panel.mjs'))
const REAL = [
  ['--dsw-alias-state-success-primary', '#22c55e', '宿主真实值是 2.28:1，写成 #1a7f4b 会骗人'],
  ['--dsw-alias-state-business-primary', '#4176e6', '写成近黑会让图表变黑'],
  ['--dsw-alias-label-tertiary', '#81858c', ''],
]
const drifted = REAL.filter(([token, value]) => !harness.includes(`${token}: ${value}`))
check('render/real-tokens', '渲染 harness 用宿主解析后的真实值', drifted.length === 0,
  drifted.map(([token, value, why]) => `${token} 应为 ${value}${why ? `（${why}）` : ''}`).join('; ') || `${REAL.length} 个关键值正确`)
check('render/dark-variant', 'harness 同时产出深色版', /HOST_TOKENS_DARK/.test(harness) && /\.dark\.html/.test(harness))

/* ── 7. 交付物存在 ───────────────────────────────────────────────────── */

const logDir = join(ROOT, 'docs', 'logs', '2026-12-mempalace', 'v0.1.0-recall-中文检索')
const required = ['summary.md', 'verification.md', 'acceptance.md', 'release.md']
const missingDocs = required.filter(name => !existsSync(join(logDir, name)))
check('deliver/docs', '日志四件套齐全', missingDocs.length === 0, missingDocs.join(', ') || required.join(', '))
const evidenceCount = existsSync(join(logDir, 'evidence')) ? readdirSync(join(logDir, 'evidence')).length : 0
check('deliver/evidence', '面板与真机证据在册', evidenceCount >= 10, `${evidenceCount} 份`)
const acceptanceSrc = existsSync(join(ROOT, 'scripts', 'mempalace-acceptance.mjs')) ? read(join(ROOT, 'scripts', 'mempalace-acceptance.mjs')) : ''
check('deliver/host-run', '真机验收脚本可复跑', Boolean(acceptanceSrc))
const acceptanceIds = [...acceptanceSrc.matchAll(/check\('(\w+)'/g)].map(m => m[1])
check('deliver/host-coverage', '真机验收覆盖审计轮的关键回归',
  acceptanceIds.length >= 19
  && /敏感内容搜不到/.test(acceptanceSrc) && /分块记忆折叠成一条结果/.test(acceptanceSrc)
  && /账本只读/.test(acceptanceSrc),
  `${acceptanceIds.length} 项检查`)

/* ── 汇总 ───────────────────────────────────────────────────────────── */

const passed = findings.filter(finding => finding.ok).length
if (json) {
  console.log(JSON.stringify({ at: new Date().toISOString(), passed, total: findings.length, findings }, null, 2))
} else {
  console.log(`\n${passed}/${findings.length} 项通过`)
  const failed = findings.filter(finding => !finding.ok)
  if (failed.length > 0) {
    console.log('\n未通过：')
    for (const finding of failed) console.log(`  - ${finding.id}: ${finding.title}${finding.detail ? ` — ${finding.detail}` : ''}`)
  }
}
process.exitCode = passed === findings.length ? 0 : 1
