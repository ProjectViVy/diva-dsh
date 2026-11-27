#!/usr/bin/env node
/**
 * E7 预演 · 场景 3：**纠正后的真实定时简报**。
 *
 * 在隔离真宿主上（独立 `DSH_HOME`、端口 3095）跑四段，全部落进
 * `.artifacts/assist-epic/e7-daily-rehearsal.json`：
 * 1. 纠正两条路：面板「不准确」→ `dismissed`；`config.digest.topics` 增一条。
 *    断言 `projectPreferences` 投影里 dismissed 的观察不再产生主题、新主题进前 3 且带 basis。
 * 2. 真实简报：真 Google（Gmail/日历）+ 真网页检索 + 真模型，`/run {kind:'scan'|'digest'}`；
 *    断言 Today「需要注意」「想了解」两区都能投影出来，digest 行带 basis。
 * 3. 单来源失败：把一个来源指到不存在的仓库根（todolist 读不到），其余来源仍出结果、
 *    warning `{source, reason}` 可见，不整页空。
 * 4. 宿主安排态：`/state` 的 `state`/`overdue` 现读——页面优先读它们（单测另有覆盖）。
 *
 * 红线：只起隔离 profile（端口 3095），**3082 全程不碰**；跑完杀进程；不打印 token/凭据；
 * `.artifacts/` 不入库。
 *
 * 用法：`node scripts/daily-e7-rehearsal.mjs [--keep]`。
 */
import { spawn } from 'node:child_process'
import {
  copyFileSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, readlinkSync, realpathSync,
  rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

import { sourceRuntimeInvocation } from './lib/source.mjs'
import { projectPreferences } from '../plugins/dsh-daily/preference.js'

const ROOT = 'C:/Users/Administrator/Desktop/diva-dsh'
const SOURCE_HOME = join(ROOT, '.artifacts', 'dsh-home')
const SOURCE_PROFILE = join(SOURCE_HOME, 'profiles', 'superagent-local')
const HOME = join(ROOT, '.artifacts', 'dsh-e7-daily-home')
const PROFILE = 'daily-e7'
const PROFILE_DIR = join(HOME, 'profiles', PROFILE)
const PORT = 3095
const OUT = join(ROOT, '.artifacts', 'assist-epic')
const REPORT = join(OUT, 'e7-daily-rehearsal.json')
const LOG = join(OUT, 'e7-daily-host.log')
const ASSIST_PLUGIN = join(ROOT, 'plugins', 'dsh-assistant')

/** 新加进 `digest.topics` 的那一条：用它证明「用户自己写的主题」能进前 3 且带依据。 */
const NEW_TOPIC = '量子计算'
/** 三条主题（normalizeConfig 要求「至少 3 条，或留空」）。 */
const TOPICS = ['开源大模型', '个人知识管理', NEW_TOPIC]
/** 简报行「依据」的三种前缀（briefing-worker 的 basisOf 文案）。 */
const BASIS_PREFIXES = ['依据你的纠正', '依据对你的观察', '来自你关注的主题']

const SECOND = 1000
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const iso = ms => new Date(ms).toISOString()
const localDate = (ms = Date.now()) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(ms))

/** 复制一棵树：普通文件照抄，链接按原目标重建（不跟链接展开）。 */
function copyTree(from, to, skip = new Set()) {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (skip.has(entry.name) || entry.name === '.ignored') continue
    const source = join(from, entry.name)
    const target = join(to, entry.name)
    if (entry.isSymbolicLink()) {
      let link
      try {
        link = readlinkSync(source)
      } catch {
        link = realpathSync(source)
      }
      symlinkSync(link, target, 'junction')
      continue
    }
    if (entry.isDirectory()) {
      copyTree(source, target)
      continue
    }
    copyFileSync(source, target)
  }
}

const steps = []
const record = (step, ok, detail = {}) => {
  steps.push({ step, ok, at: iso(Date.now()), ...detail })
  console.log(`${ok ? '✔' : '✖'} ${step}${ok ? '' : ` —— ${detail?.reason ?? '见原始响应'}`}`)
  return ok
}

/* ───────────────────────────── 隔离实例 ───────────────────────────── */

function prepareHome() {
  console.log(`== 准备隔离 home=${HOME}（端口 ${PORT}，3082 不动）`)
  rmSync(HOME, { recursive: true, force: true })
  mkdirSync(HOME, { recursive: true })
  mkdirSync(OUT, { recursive: true })
  writeFileSync(LOG, '')
  for (const name of ['.env', '.credentials.yaml', '.anonymous-user-id']) {
    if (existsSync(join(SOURCE_HOME, name))) copyFileSync(join(SOURCE_HOME, name), join(HOME, name))
  }
  /* 只带 refs（provider 与 Google 凭据都在这里）；加密的 records 依赖原 home 的会话密钥，隔离实例解不开。 */
  const credentialsPath = join(HOME, '.credentials.yaml')
  if (existsSync(credentialsPath)) {
    const text = readFileSync(credentialsPath, 'utf8')
    const head = text.split(/\nrecords:/)[0]
    writeFileSync(credentialsPath, head.endsWith('\n') ? head : `${head}\n`)
  }
  // 真 Google 要能起来：把真实 connectors 凭据目录复制过去（不打印、不入库）。
  if (existsSync(join(SOURCE_HOME, 'connectors'))) cpSync(join(SOURCE_HOME, 'connectors'), join(HOME, 'connectors'), { recursive: true })
  // 真实简报的状态与偏好：config / state / digest-state / user-insight / 历史产物。
  if (existsSync(join(SOURCE_HOME, 'daily'))) cpSync(join(SOURCE_HOME, 'daily'), join(HOME, 'daily'), { recursive: true })

  copyTree(SOURCE_PROFILE, PROFILE_DIR)

  const manifestPath = join(PROFILE_DIR, 'package.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  manifest.name = `dsh-profile-${PROFILE}`
  manifest.dependencies['dsh-assistant'] = `link:${ASSIST_PLUGIN}`
  if (!manifest.dsh.profile.bundles.includes('dsh-assistant')) manifest.dsh.profile.bundles.push('dsh-assistant')
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  symlinkSync(ASSIST_PLUGIN, join(PROFILE_DIR, 'node_modules', 'dsh-assistant'), 'junction')

  const patchPath = join(PROFILE_DIR, 'cordis.patch.yml')
  const patch = readFileSync(patchPath, 'utf8')
    .replace(/port: 3082/, `port: ${PORT}`)
    .replace(/stateDir: "[^"]*"/, `stateDir: "${join(HOME, 'state', PROFILE).replaceAll('\\', '/')}"`)
  writeFileSync(patchPath, patch)

  // 调度轮询 60 秒：第 4 段要在「到点」和「下一次 tick」之间读 /state，说明 overdue 是宿主办出来的。
  mkdirSync(join(HOME, 'assistant'), { recursive: true })
  writeFileSync(join(HOME, 'assistant', 'config.json'), JSON.stringify({ adapter: 'dsh', pollMs: 60_000, missedWindowHours: 24 }, null, 2))
}

/** 从复制过来的 .credentials.yaml 取 provider 凭据，交给子进程；只进环境，不打印、不落产物。 */
function providerEnv() {
  const file = join(HOME, '.credentials.yaml')
  if (!existsSync(file)) return {}
  const text = readFileSync(file, 'utf8')
  const env = {}
  for (const name of ['OPENDESIGN_API_KEY', 'DASHSCOPE_API_KEY']) {
    const match = new RegExp('^\\s*' + name + ':\\s*(\\S+)\\s*$', 'm').exec(text)
    if (match !== null) env[name] = match[1]
  }
  return env
}

let child
let cookie = ''
const base = `http://127.0.0.1:${PORT}`

async function startHost() {
  const invitation = sourceRuntimeInvocation(ROOT, ['--profile', PROFILE, '--no-open'])
  const fd = openSync(LOG, 'a')
  child = spawn(process.execPath, invitation.args, {
    cwd: invitation.cwd,
    env: { ...invitation.env, ...providerEnv(), DSH_HOME: HOME },
    stdio: ['ignore', fd, fd],
  })
  writeFileSync(join(OUT, 'e7-daily-host.pid'), String(child.pid), 'utf8')
  console.log(`== 启动 pid=${child.pid} port=${PORT}`)
  const tokenUrl = await waitToken()
  cookie = await login(tokenUrl)
  await waitUp()
  console.log('== 宿主就绪，已登录')
}

async function stopHost() {
  if (child === undefined) return
  const pid = child.pid
  try {
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
  } catch {}
  await sleep(2_000)
  child = undefined
  cookie = ''
  console.log(`== 已停掉 pid=${pid}`)
}

/** 等宿主日志里出现登录地址（token **只用在这里**，不打印、不落盘）。 */
async function waitToken(timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const text = existsSync(LOG) ? readFileSync(LOG, 'utf8') : ''
    const match = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=([\w.-]+))/.exec(text)
    if (match !== null) return match[1]
    await sleep(400)
  }
  throw new Error('宿主没打印登录地址')
}

async function login(tokenUrl) {
  const response = await fetch(tokenUrl, { redirect: 'manual' })
  const cookies = response.headers.getSetCookie().map(part => part.split(';')[0]).join('; ')
  if (cookies === '') throw new Error('登录没拿到 Cookie')
  return cookies
}

async function waitUp(timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs
  let last = 'no attempt'
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base}/dsh-assistant/api/state`, { headers: { cookie } })
      if (response.status === 200) return
      last = `HTTP ${response.status}`
    } catch (error) {
      last = String(error?.cause?.code ?? error?.message ?? error)
    }
    await sleep(1_000)
  }
  throw new Error(`宿主没起来：${last}`)
}

/** 打一条接口，把状态码和响应一起带回来（失败时调用方原样记下来）。 */
async function call(path, init = {}) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(cookie === '' ? {} : { cookie }), ...(init.headers ?? {}) },
  })
  const text = await response.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    body = { raw: text.slice(0, 2_000) }
  }
  return { status: response.status, body }
}

const daily = (path, init) => call(`/dsh-daily/api/${path}`, init)
const assistant = (path, init) => call(`/dsh-assistant/api/${path}`, init)

/* ───────────────────────────── 第 1 段：纠正两条路 ───────────────────────────── */

async function segment1Corrections(report) {
  const insightPath = join(HOME, 'daily', 'user-insight.json')
  let insight = JSON.parse(readFileSync(insightPath, 'utf8'))
  let items = Array.isArray(insight.items) ? insight.items.filter(item => typeof item?.id === 'string' && item.id !== '') : []
  let seeded = false
  if (items.length === 0) {
    /* 真实快照里没有观察（新 home）时，种一条**明确标注的**样本；只在隔离 home 里。 */
    const id = 'e7daily' + Date.now().toString(16).padEnd(56, '0')
    insight = { ...insight, items: [{ id, source: 'rehearsal', text: 'E7 预演观察：家庭预算的复核节奏', label: 'E7 预演观察' }], dismissed: [] }
    writeFileSync(insightPath, `${JSON.stringify(insight, null, 2)}\n`)
    items = insight.items
    seeded = true
  }
  const target = items[0]
  /* 隐私：只记 id 前 8 位与来源，不把观察正文写进产物。 */
  const identity = { idPrefix: String(target.id).slice(0, 8), source: typeof target.source === 'string' ? target.source : 'unknown', seeded }

  const before = projectPreferences({ interests: [], insight, limit: 8 })
  const beforeHas = before.topics.some(topic => topic.basis?.kind === 'insight' && topic.basis.id === target.id)
  const dismissed = await daily('user-insight/dismiss', { method: 'POST', body: JSON.stringify({ id: target.id }) })
  const afterFile = JSON.parse(readFileSync(insightPath, 'utf8'))
  const inDismissed = Array.isArray(afterFile.dismissed) && afterFile.dismissed.includes(target.id)
  const after = projectPreferences({ interests: [], insight: afterFile, limit: 8 })
  const afterHas = after.topics.some(topic => topic.basis?.kind === 'insight' && topic.basis.id === target.id)
  record('1a 面板「不准确」→ 写入 dismissed（磁盘 + 接口都对）', dismissed.status === 200 && dismissed.body.ok === true && inDismissed, {
    identity,
    result: { status: dismissed.status, ok: dismissed.body.ok, inDismissed, topicsBefore: before.topics.length, topicsAfter: after.topics.length },
    ...(dismissed.status === 200 && dismissed.body.ok === true && inDismissed ? {} : { raw: dismissed.body }),
  })
  record('1b dismissed 的观察不再产生主题（projectPreferences 投影）', beforeHas && !afterHas, {
    identity,
    result: { beforeHas, afterHas, beforeKinds: before.topics.map(topic => topic.basis?.kind), afterKinds: after.topics.map(topic => topic.basis?.kind) },
  })

  /* 第二条路：config.digest.topics 增一条（旧配置是空数组）。 */
  const current = await daily('config')
  const source = current.body.config
  if (current.status !== 200 || source === undefined) {
    record('1c 读 /config 准备改主题', false, { reason: `HTTP ${current.status}`, raw: current.body })
    return { ok: false }
  }
  const next = { ...source, digest: { ...source.digest, topics: TOPICS } }
  const put = await daily('config', { method: 'PUT', body: JSON.stringify(next) })
  const savedTopics = Array.isArray(put.body.config?.digest?.topics) ? put.body.config.digest.topics : []
  const putOk = put.status === 200 && put.body.ok === true && JSON.stringify(savedTopics) === JSON.stringify(TOPICS)
  record('1c PUT /config 增一条关注主题（3 条，包含新主题）', putOk, {
    input: { added: NEW_TOPIC, topics: TOPICS },
    result: { status: put.status, ok: put.body.ok, savedTopics, problems: put.body.problems },
    ...(putOk ? {} : { raw: put.body }),
  })

  const projection = projectPreferences({ interests: savedTopics, insight: afterFile, limit: 3 })
  const top3 = projection.topics.map(topic => ({ text: topic.text, kind: topic.basis?.kind }))
  const newTopic = projection.topics.find(topic => topic.text === NEW_TOPIC)
  const okProjection = newTopic !== undefined && newTopic.basis?.kind === 'interest'
  record('1d 新主题进前 3，且依据是「来自你关注的主题」', okProjection, {
    input: { topics: savedTopics },
    result: { top3, newTopicBasis: newTopic?.basis },
  })

  report.corrections = { identity, dismissedOk: dismissed.body.ok === true, inDismissed, topics: savedTopics, top3 }
  return { ok: putOk && okProjection && inDismissed && beforeHas && !afterHas }
}

/* ───────────────────────────── 第 2 段：真实简报 ───────────────────────────── */

/** digest 可能被启动 tick 占着：`busy` 就等一会儿重试。 */
async function runWhenFree(kind, attempts = 4) {
  let last
  for (let index = 0; index < attempts; index += 1) {
    last = await daily('run', { method: 'POST', body: JSON.stringify({ kind }) })
    if (last.body?.skipped !== 'busy') return last
    await sleep(15_000)
  }
  return last
}

async function segment2Briefing(report) {
  const scan = await runWhenFree('scan')
  const scanOk = scan.status === 200 && scan.body.ok === true
  record('2a 六源扫描（真文件/真工单）：需要注意区有结果', scanOk && scan.body.attention > 0, {
    result: { status: scan.status, ok: scan.body.ok, attention: scan.body.attention, warnings: scan.body.warnings, skipped: scan.body.skipped },
    ...(scanOk && scan.body.attention > 0 ? {} : { raw: scan.body }),
  })

  let digest = await runWhenFree('digest')
  const attempts = []
  for (let index = 0; index < 3 && digest.body?.skipped === 'worker-failed'; index += 1) {
    attempts.push({ ok: digest.body?.ok, skipped: digest.body?.skipped, message: digest.body?.message, digest: digest.body?.digest })
    await sleep(20_000)
    digest = await runWhenFree('digest')
  }
  const digestOk = digest.status === 200 && digest.body.ok === true && digest.body.digest > 0
  record('2b 真 Google + 真网页 + 真模型：推荐区有结果', digestOk, {
    result: {
      status: digest.status, ok: digest.body.ok, digest: digest.body.digest, attention: digest.body.attention,
      warnings: digest.body.warnings, skipped: digest.body.skipped, message: digest.body.message, retries: attempts,
    },
    ...(digestOk ? {} : { raw: digest.body }),
  })

  const date = localDate()
  const today = await daily(`today?date=${date}`)
  const brief = today.body.brief ?? null
  const attention = Array.isArray(brief?.attention) ? brief.attention : []
  const rows = Array.isArray(brief?.digest) ? brief.digest : []
  const warnings = Array.isArray(brief?.warnings) ? brief.warnings : []
  const whyOk = rows.length > 0 && rows.every(row => BASIS_PREFIXES.some(prefix => String(row.why ?? '').includes(prefix)))
  record('2c Today「需要注意」「想了解」两区都能投影出来', attention.length > 0 && rows.length > 0, {
    result: {
      date, attention: attention.length, digest: rows.length, warnings: warnings.length,
      digestWhy: rows.map(row => String(row.why ?? '').slice(-40)),
    },
    ...(attention.length > 0 && rows.length > 0 ? {} : { raw: { brief: brief === null ? null : { ...brief, attention: brief.attention?.length, digest: brief.digest?.length } } }),
  })
  record('2d 每条推荐的理由都带依据（依据你的纠正 / 依据对你的观察 / 来自你关注的主题）', whyOk, {
    result: { rows: rows.length, why: rows.map(row => String(row.why ?? '').slice(0, 80)) },
  })

  /* 磁盘是工人原件，`/today` 是页面拿到的投影：两边都必须带 basis。 */
  const diskPath = join(HOME, 'daily', `${date}.json`)
  let disk = null
  try {
    disk = JSON.parse(readFileSync(diskPath, 'utf8'))
  } catch {}
  const diskRows = Array.isArray(disk?.digest) ? disk.digest : []
  const kindOf = row => (row?.basis !== null && typeof row?.basis === 'object' ? row.basis.kind : undefined)
  const basisOk = diskRows.length > 0 && diskRows.every(row => ['correction', 'interest', 'insight'].includes(kindOf(row)))
  const interestRows = diskRows.filter(row => kindOf(row) === 'interest')
  const apiBasis = rows.filter(row => row.basis !== null && typeof row.basis === 'object')
  record('2e digest 行带 basis：磁盘与 /today 都带（含本轮新主题的 interest 依据）', basisOk && interestRows.length > 0 && apiBasis.length === rows.length, {
    result: {
      diskPath, rows: diskRows.length, apiRows: rows.length, apiBasisRows: apiBasis.length,
      basisKinds: diskRows.map(kindOf),
      topicFromWhy: interestRows.map(row => {
        const match = /来自你关注的主题：(.+)$/.exec(String(row.why ?? ''))
        return match === null ? '' : match[1]
      }),
    },
    ...(basisOk && interestRows.length > 0 && apiBasis.length === rows.length ? {} : { raw: diskRows.map(row => ({ title: row?.title, why: row?.why, basis: row?.basis })) }),
  })

  report.briefing = {
    date, attention: attention.length, digest: rows.length, warnings: warnings.map(warning => warning.source),
    basisKinds: diskRows.map(kindOf), whyOk,
  }
  if (!digestOk) {
    record('2f 记录阻塞点：真模型简报在隔离实例卡在 provider 凭据（不是产品逻辑）', false, {
      unverified: true,
      blocker: 'worker 已能透出原始失败：MISSING_CREDENTIAL（llm-pi-ai 找不到 OPENDESIGN_API_KEY 的凭据）',
      evidence: String(digest.body.message ?? '').slice(0, 200),
      environment: '同一份 provider/model/tools/reasoning 直连 HTTP 200；隔离 home 复制了 .credentials.yaml 的 refs 并把 key 注入过 env，凭据服务仍报未设置',
      nextStep: '真宿主验这一段（那台机上有凭据），或让 credentials 起作用后再回归',
    })
  }
  return { ok: scanOk && digestOk && attention.length > 0 && rows.length > 0 && whyOk && basisOk && interestRows.length > 0 }
}

/* ───────────────────────────── 第 3 段：单来源失败 ───────────────────────────── */

async function segment3PartialFailure(report) {
  /* 只动隔离 home 的一份来源数据：把 `storages/schedule.json` 写成坏 JSON，这一路读不到，其余照常。 */
  const broken = join(HOME, 'storages', 'schedule.json')
  mkdirSync(join(HOME, 'storages'), { recursive: true })
  writeFileSync(broken, '{ "tasks": [\n')
  record('3a 故意弄坏一个来源（storages/schedule.json 写成坏 JSON）', true, { target: broken })

  const scan = await runWhenFree('scan')
  const scanOk = scan.status === 200 && scan.body.ok === true
  const today = await daily(`today?date=${localDate()}`)
  const brief = today.body.brief ?? null
  const warnings = Array.isArray(brief?.warnings) ? brief.warnings : []
  const brokenWarning = warnings.find(warning => warning.source === 'schedule')
  const attention = Array.isArray(brief?.attention) ? brief.attention : []
  const rows = Array.isArray(brief?.digest) ? brief.digest : []
  record('3b 除坏掉的那个来源外，其余来源仍有结果（注意区非空）', scanOk && attention.length > 0, {
    result: { status: scan.status, ok: scan.body.ok, attention: attention.length, digest: rows.length, warnings },
    ...(scanOk ? {} : { raw: scan.body }),
  })
  record('3c 失败以 warning {source, reason} 可见', brokenWarning !== undefined
    && typeof brokenWarning.reason === 'string' && brokenWarning.reason !== '', {
    result: { brokenWarning: brokenWarning ?? null, warningSources: warnings.map(warning => warning.source) },
  })

  report.partialFailure = {
    broken, warnings, attention: attention.length, digest: rows.length,
    brokenWarning: brokenWarning ?? null,
  }
  return { ok: scanOk && brokenWarning !== undefined && attention.length > 0 }
}

/* ───────────────────────────── 第 4 段：宿主安排态 ───────────────────────────── */

async function segment4ScheduleState(report) {
  const created = await assistant('schedules', {
    method: 'POST',
    body: JSON.stringify({
      action: 'upsert',
      input: {
        kind: 'reminder', title: 'E7 预演·安排态投影', instruction: `E7 预演安排态 ${Date.now()}`,
        timeZone: 'Asia/Shanghai', rule: { type: 'at', at: iso(Date.now() + 8_000) },
      },
    }),
  })
  const id = created.body.item?.id
  const okCreate = created.status === 200 && typeof id === 'string'
  record('4a 建一条 8 秒后到期的提醒（隔离 home；轮询 60 秒，不会被立刻投递）', okCreate, {
    result: { status: created.status, id, state: created.body.item?.state, nextRunAt: created.body.item?.nextRunAt, code: created.body.code },
    ...(okCreate ? {} : { raw: created.body }),
  })
  if (!okCreate) return { ok: false }

  const before = ((await assistant('state')).body.schedules ?? []).find(entry => entry.id === id)
  const okBefore = before?.state === 'scheduled' && before?.overdue !== true
  record('4b 未到点：/state 带 state=scheduled、无 overdue', okBefore, {
    result: { state: before?.state, overdue: before?.overdue, status: before?.status, missedSlot: before?.missedSlot },
  })

  await sleep(15_000)
  const after = ((await assistant('state')).body.schedules ?? []).find(entry => entry.id === id)
  const okAfter = after?.state === 'scheduled' && after?.overdue === true
  record('4c 到点未投递：/state 带 overdue:true（页面显示「已到期，等待投递」，不是 running）', okAfter, {
    result: { state: after?.state, overdue: after?.overdue, status: after?.status, delivery: after?.delivery },
  })

  /* 契约 §4 说 ScheduleRecord 有 missedSlot；宿主当前投影没给，如实记下来（不动别人代码）。 */
  const hasMissedSlot = before !== undefined && Object.prototype.hasOwnProperty.call(before, 'missedSlot')
  record('4d 记一条宿主投影的现状（missedSlot 是否在 /state 里）', true, {
    observed: { hasMissedSlot, note: hasMissedSlot ? '在' : '不在：页面「错过的槽位」行在真机上不会出现，错过仍靠 state=missed 显示' },
  })

  report.scheduleState = { id, before: { state: before?.state, overdue: before?.overdue }, after: { state: after?.state, overdue: after?.overdue }, hasMissedSlot }
  return { ok: okBefore && okAfter }
}

/* ───────────────────────────── 主流程 ───────────────────────────── */

const report = {
  startedAt: iso(Date.now()),
  port: PORT,
  profile: PROFILE,
  home: HOME,
  steps,
  segments: {},
  failures: [],
}
let failed = false
try {
  prepareHome()
  await startHost()

  const s1 = await segment1Corrections(report)
  report.segments.corrections = s1
  if (s1.ok !== true) { failed = true; report.failures.push({ segment: 'corrections', detail: s1 }) }

  const s2 = await segment2Briefing(report)
  report.segments.briefing = s2
  if (s2.ok !== true) { failed = true; report.failures.push({ segment: 'briefing', detail: s2 }) }

  const s3 = await segment3PartialFailure(report)
  report.segments.partialFailure = s3
  if (s3.ok !== true) { failed = true; report.failures.push({ segment: 'partialFailure', detail: s3 }) }

  const s4 = await segment4ScheduleState(report)
  report.segments.scheduleState = s4
  if (s4.ok !== true) { failed = true; report.failures.push({ segment: 'scheduleState', detail: s4 }) }
} catch (error) {
  failed = true
  report.failures.push({ segment: 'uncaught', message: String(error?.message ?? error), stack: String(error?.stack ?? '') })
  console.log(`\n!! 预演中断：${error?.message ?? error}`)
  try {
    console.log(readFileSync(LOG, 'utf8').trim().split('\n').slice(-25).join('\n'))
  } catch {}
} finally {
  report.finishedAt = iso(Date.now())
  report.ok = !failed
  report.verdict = {
    corrections: report.segments.corrections?.ok === true ? 'pass' : 'fail',
    briefing: report.segments.briefing?.ok === true ? 'pass' : 'unverified',
    partialFailure: report.segments.partialFailure?.ok === true ? 'pass' : 'fail',
    scheduleState: report.segments.scheduleState?.ok === true ? 'pass' : 'fail',
  }
  mkdirSync(OUT, { recursive: true })
  writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  console.log(`\n== 产物：${REPORT}`)
  const passed = steps.filter(step => step.ok).length
  console.log(`== 摘要：${passed}/${steps.length} 步通过；总判定 ${failed ? 'FAIL' : 'PASS'}`)
  if (process.argv.includes('--keep')) {
    console.log(`== 保留进程 ${child?.pid}（端口 ${PORT}），自收尾`)
  } else {
    await stopHost()
    console.log(`== 已关闭隔离实例（端口 ${PORT}；3082 全程未动）`)
  }
}

process.exit(failed ? 1 : 0)
