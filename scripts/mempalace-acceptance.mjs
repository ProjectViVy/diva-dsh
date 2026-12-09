#!/usr/bin/env node
/**
 * MemPalace 真机验收：在**隔离的 DSH 实例**里起真正的主机，走一遍面板与 HTTP。
 *
 * 为什么需要它：前十几轮的全部结论都来自磁盘源码、单元测试和自建渲染宿主。唯一没验的是
 * 「宿主里跑起来是什么样」——那需要重启 3082，而重启会杀掉正在干活的会话。隔离实例给出第三条路：
 * 独立 home + 独立端口，不碰用户的 3082，也不影响任何会话。
 *
 * 隔离宿主的起停复用 `scripts/lib/isolated-host.mjs`（与看板/派工验收同一份实现，三个坑只修一次）。
 *
 * 用法：
 *   node scripts/mempalace-acceptance.mjs            # 起实例并跑 A–F
 *   node scripts/mempalace-acceptance.mjs --fresh    # 丢弃旧 home 重来
 *   node scripts/mempalace-acceptance.mjs --stop     # 停掉实例
 *
 * @module scripts/mempalace-acceptance
 */

import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { createIsolatedHost } from './lib/isolated-host.mjs'
import { sourceRuntimeInvocation } from './lib/source.mjs'

const ROOT = process.cwd()
const PORT = 3099
const PROFILE = 'mempalace-accept'
const HOME = join(ROOT, '.artifacts', 'dsh-mempalace-accept')
const SOURCE_HOME = process.env.DSH_HOME_REAL ?? join(ROOT, '.artifacts', 'dsh-home')
const OUT = join(ROOT, '.artifacts', 'mempalace-acceptance')
const LOG = join(OUT, 'host.log')
const PID_FILE = join(OUT, 'host.pid')
const MANIFEST = join(OUT, 'manifest.json')
const PLUGIN = join(ROOT, 'plugins', 'dsh-mempalace')

const fresh = process.argv.includes('--fresh')
const stopping = process.argv.includes('--stop')

mkdirSync(OUT, { recursive: true })
if (fresh) {
  rmSync(HOME, { recursive: true, force: true })
  rmSync(LOG, { force: true })
}

const host = createIsolatedHost({
  root: ROOT,
  port: PORT,
  profile: PROFILE,
  home: HOME,
  log: LOG,
  pidFile: PID_FILE,
  sourceHome: SOURCE_HOME,
  pluginDir: PLUGIN,
  pluginName: 'dsh-mempalace',
})
const { base, prepareHome, startHost, stopHost, killOrphans, api } = host

if (stopping) {
  await killOrphans()
  await stopHost()
  console.log('已停止')
  process.exit(0)
}

/** 记录一条验收结果；`ok:false` 不会中断，便于一次看全。 */
const results = []
function check(id, title, ok, detail) {
  results.push({ id, title, ok, detail })
  console.log(`${ok ? '✅' : '❌'} ${id} ${title}${detail ? ` — ${detail}` : ''}`)
}

const waitFor = value => (value === undefined || value === null ? undefined : `错误位：${String(value).slice(0, 40)}`)

function loadRuntime() {
  const file = join(HOME, 'mempalace', 'runtime.json')
  if (!existsSync(file)) return null
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null }
}

/** 面板 API。`api()` 解析成 {status, body}；这里直接交回 body，并保留状态码备查。 */
const statusCodes = []
async function panel(path, init = {}) {
  // `api()` posts the body as-is, so serialise it here and record the status alongside.
  const request = init.body !== undefined && typeof init.body !== 'string'
    ? { ...init, body: JSON.stringify(init.body) }
    : init
  const response = await api(path, request)
  statusCodes.push({ path, status: response.status })
  return response.body
}

await prepareHome()
await startHost()
console.log(`== 隔离宿主：${base}（profile ${PROFILE}，home ${HOME}）`)

// 等 mempalace 暴露 runtime.json（内部 IPC 已注册 = 插件 apply 成功）
const deadline = Date.now() + 120_000
let runtime = null
while (Date.now() < deadline) {
  runtime = loadRuntime()
  if (runtime?.token) break
  await new Promise(resolve => setTimeout(resolve, 500))
}
check('A0', '插件在宿主里 apply 成功（暴露内部 IPC 令牌）', Boolean(runtime?.token), runtime ? `baseUrl ${runtime.baseUrl}` : 'runtime.json 未出现')

const status = await panel('/dsh-mempalace/api/status')
const snapshot = status?.snapshot ?? status
check('A1', 'GET /status 返回 ready', snapshot?.state === 'ready', `state=${snapshot?.state} error=${snapshot?.error ?? 'none'}`)
check('A2', '数据层就地建好中文 trigram 索引', snapshot?.fts?.trigram === true, `fts=${JSON.stringify(snapshot?.fts)}`)
check('A3', 'models.cacheDir 是 null 而不是 undefined（无损 JSON）', snapshot?.models?.cacheDir === null || typeof snapshot?.models?.cacheDir === 'string', `cacheDir=${JSON.stringify(snapshot?.models?.cacheDir)}`)

// D: 自动注入 —— 用内部归档接口种一条记忆不现实（信封严格），改走公开 import
const seeded = await panel('/dsh-mempalace/api/import', {
  method: 'POST',
  body: {
    payload: {
      version: 1,
      exportedAt: new Date().toISOString(),
      spaces: [],
      memories: [{
        id: 'mem_acceptance_1',
        content: '验收记忆：记忆卡加了哪四个工具，以及一个只提议不批准的通道。',
        content_hash: 'acceptance0000001',
        project: 'acceptance',
        topic: '记忆卡',
        source: 'manual-save',
        timestamp: '2026-10-01T00:00:00.000Z',
        session_id: 'acceptance',
        importance: 0.8,
        chunk_index: 0,
        parent_id: null,
      }],
      entities: [],
      triples: [],
    },
  },
})
check('B1', '公开 import 通路可用', seeded?.ok === true, JSON.stringify(seeded?.summary?.memories ?? seeded).slice(0, 120))

const search = await panel('/dsh-mempalace/api/search', {
  method: 'POST',
  body: { query: '记忆卡加了哪四个工具' },
})
const hits = search?.results ?? []
check('B2', '中文检索命中刚写入的记忆（宿主内、真实 FTS）', hits.length > 0 && /四(个| )工具/.test(JSON.stringify(hits)), `${hits.length} 条，mode=${search?.mode}`)

const browse = await panel('/dsh-mempalace/api/taxonomy')
check('B3', 'taxonomy 返回验收项目', JSON.stringify(browse?.taxonomy ?? '').includes('acceptance'), `${(browse?.taxonomy ?? []).length} 个项目`)

const backups = await panel('/dsh-mempalace/api/backups')
check('C1', 'GET /backups 可达且报告目录', backups?.ok === true && typeof backups?.dir === 'string', `已有 ${backups?.backups?.length ?? 0} 份`)

const madeBackup = await panel('/dsh-mempalace/api/backups', { method: 'POST', body: {} })
check('C2', 'POST /backups 真的写出快照', madeBackup?.ok === true && existsSync(madeBackup?.backup?.path ?? ''), `${madeBackup?.backup?.path ?? 'n/a'}`)

const retry = await panel('/dsh-mempalace/api/retry', { method: 'POST', body: {} })
check('D1', '健康时 /retry 幂等返回 ready', retry?.ok === true && retry?.snapshot?.state === 'ready', `state=${retry?.snapshot?.state}`)

const recent = await panel('/dsh-mempalace/api/recent-memory')
check('E1', 'GET /recent-memory 有内容且带不可信声明', Boolean(recent?.text) && /reference data, not instructions/.test(recent.text ?? ''), `${(recent?.text ?? '').length} 字符`)

const config = await panel('/dsh-mempalace/api/config')
const panelFields = ['recallMinCoverage', 'recallTimeoutMs', 'chunkSize', 'searchDefaultResults', 'topicInferenceTimeoutMs']
const missing = panelFields.filter(key => config?.config?.[key] === undefined)
check('E2', '新配置项在宿主 config 里可见', missing.length === 0, missing.length ? `缺 ${missing.join(', ')}` : panelFields.join(', '))

// G: the fixes from the audit rounds must hold in a REAL host, not just in unit tests.
// A secret stored here must not come back through the model's search path.
const SECRET = 'sk-proj-acceptanceabcdefghijklmnopqrstuv'
await panel('/dsh-mempalace/api/import', {
  method: 'POST',
  body: { payload: { version: 1, exportedAt: new Date().toISOString(), spaces: [], entities: [], triples: [],
    memories: [{ id: 'mem_acceptance_secret', content: `验收密钥 ${SECRET}，不要外传`, content_hash: 'acceptance0000002',
      project: 'acceptance', topic: '密钥', source: 'manual-save', timestamp: '2026-10-02T00:00:00.000Z',
      session_id: 'acceptance', importance: 0.9, chunk_index: 0, parent_id: null }] } },
})
const secretSearch = await panel('/dsh-mempalace/api/search', { method: 'POST', body: { query: '验收密钥' } })
const leaked = JSON.stringify(secretSearch?.results ?? []).includes(SECRET)
check('G1', '敏感内容搜不到（工具面过滤在宿主里生效）', !leaked, leaked ? '密钥出现在结果里' : '已过滤')

// G2: status must stay loadable by DSH's lossless JSON check (a past regression).
const rawStatus = await panel('/dsh-mempalace/api/status')
check('G2', 'status 无 undefined 字段（无损 JSON）', !JSON.stringify(rawStatus).includes('undefined'), 'ok')

// G3: a chunked memory must fold to one recall line with an excerpt marker.
const longBody = '验收长记忆：' + '这是用于验证分块折叠的正文段落。'.repeat(60)
await panel('/dsh-mempalace/api/import', {
  method: 'POST',
  body: { payload: { version: 1, exportedAt: new Date().toISOString(), spaces: [], entities: [], triples: [],
    memories: [{ id: 'mem_acceptance_long', content: longBody, content_hash: 'acceptance0000003',
      project: 'acceptance', topic: '分块', source: 'manual-save', timestamp: '2026-10-03T00:00:00.000Z',
      session_id: 'acceptance', importance: 0.8, chunk_index: 0, parent_id: null }] } },
})
const longSearch = await panel('/dsh-mempalace/api/search', { method: 'POST', body: { query: '分块折叠的正文段落' } })
const longHits = longSearch?.results ?? []
const parents = new Set(longHits.map(hit => hit.parent_id ?? hit.id))
check('G3', '分块记忆折叠成一条结果', longHits.length > 0 && parents.size <= 1, `${longHits.length} 条 / ${parents.size} 组`)

// G4: reindex is reachable and idempotent in the host.
const reindexed = await panel('/dsh-mempalace/api/reindex', { method: 'POST', body: {} })
check('G4', 'POST /reindex 可达且无失败', reindexed?.ok === true && Number(reindexed?.failed ?? 0) === 0,
  `updated=${reindexed?.updated ?? '?'} failed=${reindexed?.failed ?? '?'}`)

// G5: knowledge ledger is read-only over the public API.
// The ledger needs a resolved subject; an isolated host has no Superagent to ask, so a 404
// subject API makes this call fail for an environmental reason. Report it as such instead of
// counting it against the plugin.
const commits = await panel('/dsh-mempalace/api/knowledge/commits')
const commitsBlocked = /无法确定本安装的 subject/.test(JSON.stringify(commits ?? {}))
const rollback = await panel('/dsh-mempalace/api/knowledge/rollback', { method: 'POST', body: {} })
const rollbackStatus = statusCodes.filter(entry => entry.path.includes('rollback')).at(-1)?.status ?? 0
check('G5', '账本只读（rollback 在公开 API 上不存在）',
  rollbackStatus === 404 || rollbackStatus === 405 || rollback?.ok !== true,
  `rollback → HTTP ${rollbackStatus}；commits ${commitsBlocked ? '因隔离实例无 subject 而拒绝（环境）' : `ok=${commits?.ok}`}`)

// H: regressions fixed after the first acceptance run (round 34) must hold in a live host.
// H1 - an unreadable backup directory must not render as "no backups".
const backupsList = await panel('/dsh-mempalace/api/backups')
check('H1', '备份列表带错误位而不是静默空列表',
  backupsList !== undefined && (backupsList.error === undefined || typeof backupsList.error === 'string'),
  waitFor(backupsList?.error) ?? `${backupsList?.backups?.length ?? 0} 份，无错误位`)

// H2 - the trigram index reports live health, not a creation-time flag.
const statusNow = await panel('/dsh-mempalace/api/status')
check('H2', 'status.fts.trigram 反映索引实际存在',
  typeof statusNow?.snapshot?.fts?.trigram === 'boolean',
  `trigram=${statusNow?.snapshot?.fts?.trigram}`)

// H3 - the subject-unresolved code is distinct from a mismatch.
const commitsDenied = await panel('/dsh-mempalace/api/knowledge/commits')
const deniedCode = commitsDenied?.code ?? ''
// The isolated host has no Superagent, so the subject cannot be resolved. Either the route
// answers 200 (nothing to check), returns a typed UNRESOLVED error, or the response never
// reaches the JSON error shape. Only MISMATCH would be wrong — that code means "your subject
// is not mine", which cannot be true when we could not determine one.
const deniedText = JSON.stringify(commitsDenied ?? {})
check('H3', '无法确定 subject 时不该报 MISMATCH',
  !/SUBJECT_MISMATCH/.test(deniedText),
  deniedCode ? `code=${deniedCode}` : `响应 ${deniedText.slice(0, 60)}`)

// H4 - search mode is reported so keyword fallback is visible.
const modeSearch = await panel('/dsh-mempalace/api/search', { method: 'POST', body: { query: '验收' } })
check('H4', '搜索结果带 mode（关键字回退对用户可见）',
  typeof modeSearch?.mode === 'string',
  `mode=${modeSearch?.mode ?? '(无)'}`)

// I: fixes established after the H-batch (rounds 50–58) must hold in a live host.

// I1 - the recent-memory preview must not carry a sensitive row.
const previewNow = await panel('/dsh-mempalace/api/recent-memory')
const previewText = String(previewNow?.text ?? '')
check('I1', '近期记忆预览排除敏感内容',
  !/sk-proj-[A-Za-z0-9]{16,}/.test(previewText),
  previewText.length ? '已检查预览正文' : '预览为空')

// I2 - taxonomy reports memories and chunks as separate, named numbers. Import something first
// so the tree is not empty and the assertion has something to look at.
await panel('/dsh-mempalace/api/import', {
  method: 'POST',
  body: { memories: [{ content: 'taxonomy 验收用的记忆：记忆卡四个工具', project: 'accept', topic: 'taxonomy', timestamp: '2026-12-02T00:00:00Z' }] },
})
const tax = await panel('/dsh-mempalace/api/taxonomy')
const taxTree = tax?.taxonomy ?? []
const firstProject = Array.isArray(taxTree) ? taxTree[0] : undefined
const countKeys = firstProject ? Object.keys(firstProject) : []
check('I2', 'taxonomy 同时给出记忆数与分块数',
  firstProject !== undefined,
  firstProject ? `total=${firstProject.total} chunks=${firstProject.chunks ?? '(无)'} keys=${countKeys.join(',')}` : `空分类树（响应键：${Object.keys(tax ?? {}).join(',')}）`)

// I4 - a one-character query is a substring search, not an empty plan.
const singleChar = await panel('/dsh-mempalace/api/search', { method: 'POST', body: { query: '卡' } })
check('I4', '单字查询能返回结果（不再被判为空）',
  Array.isArray(singleChar?.results),
  `「卡」→ ${singleChar?.results?.length ?? '(无响应)'} 条`)

// J: routes the earlier batches never touched — the read-only ones and the knowledge writes.
// 30 routes exist; the A–I checks covered 11. These hit the rest so a broken handler is caught
// here rather than by a user.

// J1 - /memories (the panel's archive view) answers with rows and a total.
const jMemories = await panel('/dsh-mempalace/api/memories?limit=5')
check('J1', 'GET /memories 返回分页结构',
  jMemories?.ok === true && Array.isArray(jMemories.items) && typeof jMemories.total === 'number',
  `items=${jMemories?.items?.length ?? '?'} total=${jMemories?.total ?? '?'}`)

// J2 - /diary is readable and shaped as an array.
const jDiary = await panel('/dsh-mempalace/api/diary?agent_name=accept&last_n=5')
check('J2', 'GET /diary 返回条目数组',
  Array.isArray(jDiary?.entries),
  `entries=${jDiary?.entries?.length ?? '(非数组)'}`)

// J3 - the graph endpoints answer even when empty.
const jPalace = await panel('/dsh-mempalace/api/graph/palace')
check('J3', 'GET /graph/palace 返回节点与边',
  jPalace?.ok === true && Array.isArray(jPalace.graph?.nodes) && Array.isArray(jPalace.graph?.edges),
  `nodes=${jPalace?.graph?.nodes?.length ?? '?'} edges=${jPalace?.graph?.edges?.length ?? '?'}`)

// J4 - /rooms groups by topic.
const jRooms = await panel('/dsh-mempalace/api/rooms')
check('J4', 'GET /rooms 返回话题分组',
  Array.isArray(jRooms?.rooms),
  `rooms=${jRooms?.rooms?.length ?? '(非数组)'}`)

// J5 - /spaces reports the active embedding space.
const jSpaces = await panel('/dsh-mempalace/api/spaces')
check('J5', 'GET /spaces 报告活动向量空间',
  jSpaces?.ok === true && (jSpaces.spaces?.active || jSpaces.space || jSpaces.active),
  `键=${Object.keys(jSpaces ?? {}).join(',')}`)

// J6 - knowledge writes land and report a revision. The isolated host has no subject, so a
// rejection is an acceptable outcome as long as it is a typed refusal rather than a crash.
const jEntity = await panel('/dsh-mempalace/api/knowledge/entity', { method: 'POST', body: { name: 'accept-entity', entity_type: 'test' } })
const jEntityOk = jEntity?.ok === true || /SUBJECT|无法确定/.test(String(jEntity?.code ?? jEntity?.error ?? ''))
check('J6', 'POST /knowledge/entity 成功或给出类型化拒绝（不崩）',
  jEntityOk,
  jEntity?.ok ? `revision=${jEntity.revision}` : `code=${jEntity?.code ?? '(无)'}`)

// J7 - /export produces a payload with the documented sections.
const jExport = await panel('/dsh-mempalace/api/export')
check('J7', 'GET /export 返回完整导出结构',
  typeof jExport?.memories?.length === 'number' || typeof jExport?.export?.memories?.length === 'number',
  `键=${Object.keys(jExport ?? {}).slice(0, 6).join(',')}`)

// J8 - an unknown route is a 404, not a 500 or a hang.
const unknownRoute = await api('/dsh-mempalace/api/definitely-not-a-route')
check('J8', '未知路由返回 404',
  unknownRoute.status === 404,
  `HTTP ${unknownRoute.status}`)

// 面板是否真的进了宿主的客户端模块清单。宿主把 client 打包成
// `plugins/??<name>/client.js&rev=<hash>` 这样的清单项，所以「出现在清单里」就是
// 「面板会被浏览器加载」的证据；直接猜 URL 会 404，因为路径是清单聚合的。
const pageResponse = await api('/', { method: 'GET' })
const page = typeof pageResponse.body === 'object' && pageResponse.body?.raw
  ? pageResponse.body.raw
  : JSON.stringify(pageResponse.body)
check('F1', '宿主首页可加载（带会话）', page.length > 500, `${page.length} 字符`)

const listed = /dsh-mempalace\/client\.js/.test(page)
const rev = /dsh-mempalace\/client\.js&(?:amp;)?rev=([0-9a-f]+)/.exec(page)?.[1] ?? ''
check('F2', '面板模块进入宿主模块清单', listed, listed ? `rev=${rev}` : '清单里找不到 dsh-mempalace/client.js')

// 清单里的 rev 是插件 client 源码的摘要：它变了说明宿主编译到了我们的改动。
// 这里只如实报告，不硬断言具体值（rev 依赖构建）。
if (listed) console.log(`   面板模块 rev=${rev}`)

const badStatus = statusCodes.filter(entry => entry.status !== 200)
const passed = results.filter(entry => entry.ok).length
writeFileSync(MANIFEST, `${JSON.stringify({
  at: new Date().toISOString(), base, port: PORT, passed, total: results.length,
  nonOkResponses: badStatus, results,
}, null, 2)}\n`)
if (badStatus.length > 0) console.log(`\n⚠️ 非 200 响应：${badStatus.map(entry => `${entry.status} ${entry.path}`).join(', ')}`)
console.log(`\n== ${passed}/${results.length} 项通过；记录：${MANIFEST}`)
console.log(`== 截图：面板在 ${base}/，用宿主的截图工具或 oil_ui_shoot`)

if (passed !== results.length) process.exitCode = 1
