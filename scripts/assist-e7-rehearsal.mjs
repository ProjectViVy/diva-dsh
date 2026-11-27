#!/usr/bin/env node
/**
 * E7 预演：在**隔离真宿主**上把 E7 场景 1 需要的宿主侧证据跑成可重复脚本。
 *
 * 五段（都写进 `.artifacts/assist-epic/e7-rehearsal.json`）：
 * 1. 真到点投递：`at=now+90s` 的提醒绑真主会话，等到点，核「会话里出现一次 + delivery.path='dsh' + 再等两拍不来第二条」；
 * 2. 漏投兜底可见：注入一条 `delivery.status='blocked'` 的样本，核 `/state` 与 `trace` 都读得到原因；
 * 3. 重启后旧槽位失效：routine 改版本 → 重启 → 重放旧 slot 得 `version_conflict`；新安排的到期派工照常发生；
 * 4. 目标→安排→工单链：`POST /api/goals` → `POST /api/schedules(goalId)` → 等派工 → `GET /api/trace?type=goal` 读回；
 * 5. 产物落盘 + 控制台摘要（失败步骤打印原始响应，不 catch 掉）。
 *
 * 红线：只起隔离 profile（独立 `DSH_HOME`、端口 3094），**3082 全程不碰**；跑完杀进程；
 * 不打印 token；`.artifacts/` 不入库。
 *
 * 用法：`node scripts/assist-e7-rehearsal.mjs [--keep]`（`--keep` 保留进程便于排查）。
 */
import { spawn } from 'node:child_process'
import {
  copyFileSync, cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readlinkSync, realpathSync,
  rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

import { sourceRuntimeInvocation } from './lib/source.mjs'

const ROOT = 'C:/Users/Administrator/Desktop/diva-dsh'
const SOURCE_HOME = join(ROOT, '.artifacts', 'dsh-home')
const SOURCE_PROFILE = join(SOURCE_HOME, 'profiles', 'superagent-local')
const HOME = join(ROOT, '.artifacts', 'dsh-e7-rehearsal-home')
const PROFILE = 'assist-e7'
const PROFILE_DIR = join(HOME, 'profiles', PROFILE)
const PORT = 3094
const OUT = join(ROOT, '.artifacts', 'assist-epic')
const PLUGIN = join(ROOT, 'plugins', 'dsh-assistant')
const REPORT = join(OUT, 'e7-rehearsal.json')
const LOG = join(OUT, 'e7-rehearsal-host.log')

const SECOND = 1000
/** 排查用：`--only=4` 只跑第 4 段，`--reuse` 复用现有隔离 home（不重装）。 */
const only = (process.argv.find(arg => arg.startsWith('--only=')) ?? '').slice('--only='.length)
const reuse = process.argv.includes('--reuse')
const wanted = name => only === '' || only === name
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const iso = ms => new Date(ms).toISOString()

/** 复制一棵树：普通文件照抄，符号链接按原目标重建（不跟链接展开）。 */
function copyTree(from, to) {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (entry.name === '.ignored') continue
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

/** 结果汇总：每段一条，失败也记进去。 */
const steps = []
const record = (step, ok, detail) => {
  steps.push({ step, ok, at: iso(Date.now()), ...detail })
  console.log(`${ok ? '✔' : '✖'} ${step}${ok ? '' : ` —— ${detail?.reason ?? '见原始响应'}`}`)
  return ok
}

/* ───────────────────────────── 隔离实例 ───────────────────────────── */

function prepareHome({ fresh }) {
  if (fresh) {
    console.log(`== 准备隔离 home=${HOME}`)
    rmSync(HOME, { recursive: true, force: true })
    mkdirSync(HOME, { recursive: true })
    for (const name of ['.env', '.credentials.yaml', '.anonymous-user-id']) {
      if (existsSync(join(SOURCE_HOME, name))) copyFileSync(join(SOURCE_HOME, name), join(HOME, name))
    }
    // Google 源要能起来：把真实的 connectors 凭据目录复制过去（不打印、不入库）。
    if (existsSync(join(SOURCE_HOME, 'connectors'))) cpSync(join(SOURCE_HOME, 'connectors'), join(HOME, 'connectors'), { recursive: true })
    copyTree(SOURCE_PROFILE, PROFILE_DIR)

    const manifestPath = join(PROFILE_DIR, 'package.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    manifest.name = `dsh-profile-${PROFILE}`
    manifest.dependencies['dsh-assistant'] = `link:${PLUGIN}`
    if (!manifest.dsh.profile.bundles.includes('dsh-assistant')) manifest.dsh.profile.bundles.push('dsh-assistant')
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
    symlinkSync(PLUGIN, join(PROFILE_DIR, 'node_modules', 'dsh-assistant'), 'junction')

    const patchPath = join(PROFILE_DIR, 'cordis.patch.yml')
    const patch = readFileSync(patchPath, 'utf8')
      .replace(/port: 3082/, `port: ${PORT}`)
      .replace(/stateDir: "[^"]*"/, `stateDir: "${join(HOME, 'state', PROFILE).replaceAll('\\', '/')}"`)
    writeFileSync(patchPath, patch)
  }
  // 轮询 5 秒：到期事件不用等 30 秒。
  mkdirSync(join(HOME, 'assistant'), { recursive: true })
  writeFileSync(join(HOME, 'assistant', 'config.json'), JSON.stringify({ adapter: 'dsh', pollMs: 5_000 }, null, 2))
}

let child
let cookie = ''
let logOffset = 0

async function startHost() {
  const invitation = sourceRuntimeInvocation(ROOT, ['--profile', PROFILE, '--no-open'])
  const fd = openSync(LOG, 'a')
  child = spawn(process.execPath, invitation.args, {
    cwd: invitation.cwd,
    env: { ...invitation.env, DSH_HOME: HOME },
    stdio: ['ignore', fd, fd],
  })
  writeFileSync(join(OUT, 'e7-rehearsal-host.pid'), String(child.pid), 'utf8')
  console.log(`== 启动 pid=${child.pid} port=${PORT}`)
  logOffset = existsSync(LOG) ? readFileSync(LOG, 'utf8').length : 0
  const token = await waitToken()
  cookie = await login(token)
  await waitUp()
  console.log('== 宿主就绪，已登录')
}

async function stopHost() {
  if (child !== undefined) {
    const pid = child.pid
    try {
      spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {}
    console.log(`== 已停掉 pid=${pid}`)
  }
  child = undefined
  cookie = ''
  // 等端口真的释放，再清 superagent 的目录锁：`/F` 强杀不会走清理，`proper-lockfile` 默认 stale 30 秒，
  // 不清就会让下一次启动的 dsh-superagent 报 "Lock file is already being held"、orchestrator 缺席。
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    const busy = await new Promise(resolve => {
      fetch(`${base}/dsh-assistant/api/state`, { signal: AbortSignal.timeout(800) }).then(() => resolve(true)).catch(() => resolve(false))
    })
    if (!busy) break
    await sleep(500)
  }
  const lockDir = join(HOME, 'state', `${PROFILE}.lock`)
  if (existsSync(lockDir)) {
    rmSync(lockDir, { recursive: true, force: true })
    console.log(`== 清掉残留目录锁 ${lockDir}`)
  }
}

const base = `http://127.0.0.1:${PORT}`

/** 等宿主日志里出现登录地址，取出 token（**只在本函数里用**，不打印、不落盘）。 */
async function waitToken(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const all = existsSync(LOG) ? readFileSync(LOG, 'utf8') : ''
    // 只认本次启动之后写进日志的那一段：重启时日志是追加的，旧 token 不能拿来用。
    const text = all.slice(Math.min(logOffset, all.length))
    const match = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=([\w.-]+))/.exec(text)
    if (match !== null) return match[1]
    await sleep(400)
  }
  throw new Error('宿主没打印登录地址')
}

/** token → Cookie；顺手确认匿名请求被拒。 */
async function login(tokenUrl) {
  const anonymous = (await fetch(`${base}/dsh-assistant/api/state`)).status
  if (anonymous !== 401) console.log(`!! 匿名请求不是 401 而是 ${anonymous}`)
  const deadline = Date.now() + 60_000
  let last = 'no attempt'
  while (Date.now() < deadline) {
    try {
      const response = await fetch(tokenUrl, { redirect: 'manual' })
      const cookies = response.headers.getSetCookie().map(part => part.split(';')[0]).join('; ')
      if (cookies !== '') return cookies
      last = `HTTP ${response.status} 没有 Set-Cookie`
    } catch (error) {
      last = String(error?.cause?.code ?? error?.message ?? error)
    }
    await sleep(600)
  }
  throw new Error(`登录失败：${last}`)
}

async function waitUp(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs
  let last = 'no attempt'
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base}/dsh-assistant/api/state`, { headers: { cookie } })
      if (response.status === 200) return response
      last = `HTTP ${response.status}`
    } catch (error) {
      last = String(error?.cause?.code ?? error?.message ?? error)
    }
    await sleep(1_000)
  }
  throw new Error(`宿主没起来：${last}`)
}

/**
 * 打一条本插件的路由，把状态码和响应一起带回来。
 *
 * 网络层失败（宿主忙/短连接被重置）重试 3 次；仍失败就返回 `status: 0` + 原因，
 * 由调用方记成「这一步失败」，**不中断整轮**——预演要的正是「哪段失败、原样响应」。
 */
async function api(path, init = {}) {
  const endpoint = `${base}/dsh-assistant/api/${path}`
  const headers = { 'content-type': 'application/json', ...(cookie === '' ? {} : { cookie }), ...(init.headers ?? {}) }
  let last = ''
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(endpoint, { ...init, headers })
      const text = await response.text()
      let body
      try {
        body = JSON.parse(text)
      } catch {
        body = { raw: text }
      }
      return { status: response.status, body }
    } catch (error) {
      last = String(error?.cause?.code ?? error?.message ?? error)
      if (attempt < 3) await sleep(700 * attempt)
    }
  }
  return { status: 0, body: { ok: false, code: 'transport_error', message: `请求 ${path} 失败：${last}` } }
}

const state = async () => (await api('state')).body
const post = (body) => api('schedules', { method: 'POST', body: JSON.stringify(body) })
const trace = (type, id) => api(`trace?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`)

/** 轮询直到条件成立。 */
async function waitFor(label, probe, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  let last
  while (Date.now() < deadline) {
    last = await probe()
    if (last !== undefined && last !== false && last !== null) return last
    await sleep(2_000)
  }
  throw new Error(`等不到：${label}（最后的结果：${JSON.stringify(last)?.slice(0, 400)}）`)
}

/* ───────────────────────────── 会话取证 ───────────────────────────── */

/** 隔离 home 里所有会话目录（`sessions--…--/<sessionId>/`）。 */
function sessionDirs() {
  const rootDir = join(HOME, 'sessions')
  if (!existsSync(rootDir)) return []
  const found = []
  for (const bucket of readdirSync(rootDir, { withFileTypes: true })) {
    if (!bucket.isDirectory()) continue
    for (const dir of readdirSync(join(rootDir, bucket.name), { withFileTypes: true })) {
      if (dir.isDirectory()) found.push({ id: dir.name, path: join(rootDir, bucket.name, dir.name) })
    }
  }
  return found
}

/** 主会话：`orchestrator-` 前缀、且目录里真有过会话文件。 */
function mainSessionId() {
  const candidates = sessionDirs().filter(item => item.id.startsWith('orchestrator-'))
  const withFile = candidates.find(item => readdirSync(item.path).some(name => name.startsWith('session.v4.jsonl')))
  return (withFile ?? candidates[0])?.id
}

/**
 * 解会话文件：DSH 把 `session.v4.jsonl` 存成**多帧 zstd 拼接**，
 * `zstdDecompressSync` 只解第一帧，所以按 magic（`28 B5 2F FD`）切帧逐帧解。
 * @param {Buffer} buffer 文件内容。
 * @returns {string} 全文。
 */
export function zstdFrames(buffer) {
  const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
  const offsets = []
  for (let index = 0; index <= buffer.length - magic.length; index += 1) {
    if (buffer[index] === 0x28 && buffer[index + 1] === 0xb5 && buffer[index + 2] === 0x2f && buffer[index + 3] === 0xfd) offsets.push(index)
  }
  if (offsets.length === 0) return buffer.toString('utf8')
  let text = ''
  for (let index = 0; index < offsets.length; index += 1) {
    const slice = buffer.subarray(offsets[index], index + 1 < offsets.length ? offsets[index + 1] : buffer.length)
    try {
      text += zstdDecompressSync(slice).toString('utf8')
    } catch {
      // 尾帧被截断时跳过，不影响已有内容。
    }
  }
  return text
}

/** 会话全文（多帧 zstd 逐帧解）。 */
function sessionText(sessionId) {
  const dir = sessionDirs().find(item => item.id === sessionId)
  if (dir === undefined) return { files: 0, text: '' }
  let text = ''
  let files = 0
  for (const name of readdirSync(dir.path)) {
    if (!name.startsWith('session.v4.jsonl')) continue
    files += 1
    const raw = readFileSync(join(dir.path, name))
    text += name.endsWith('.zstd') ? zstdFrames(raw) : raw.toString('utf8')
  }
  return { files, text }
}

/**
 * 数「DSH 真的把这条提醒投进来几次」：只认 `user/message` 里 `[SCHEDULE REMINDER]` 且
 * `reminder_prompt_json` 就是这条 instruction 的消息——模型思考里的回声不算。
 * @param {string} sessionId 会话。
 * @param {string} instruction 我们写进去的 prompt。
 * @returns {{files: number, count: number, occurrenceAt: string[]}}
 */
function countDeliveries(sessionId, instruction) {
  const { files, text } = sessionText(sessionId)
  const occurrences = []
  let count = 0
  for (const line of text.split('\n')) {
    if (!line.includes('[SCHEDULE REMINDER]')) continue
    let entry
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    if (entry.type !== 'user/message') continue
    const body = JSON.stringify(entry)
    if (!body.includes('reminder_prompt_json') || !body.includes(instruction)) continue
    count += 1
    const match = /occurrence_at: ([^\s"]+)/.exec(body)
    if (match !== null) occurrences.push(match[1])
  }
  return { files, count, occurrenceAt: occurrences }
}

/* ───────────────────────────── 五段 ───────────────────────────── */

async function segment1RealDelivery(report) {
  const instruction = `E7 预演·到点投递 ${Date.now()}`
  const at = iso(Date.now() + 90_000)
  // 页面路径（不带会话）：顺带再验一次「回落到真主会话」。
  const created = await post({
    action: 'upsert',
    input: { kind: 'reminder', title: 'E7 预演到点投递', instruction, timeZone: 'Asia/Shanghai', rule: { type: 'at', at } },
  })
  const item = created.body.item
  const sessionId = item?.adapter?.sessionId
  const okCreate = created.status === 200 && typeof item?.id === 'string'
  record('1a 建提醒（规则 at=now+90s，页面路径回落主会话）', okCreate, {
    input: { at, kind: 'reminder' },
    result: { status: created.status, id: item?.id, version: item?.version, state: item?.state, nextRunAt: item?.nextRunAt, sessionId },
  })
  if (!okCreate) return { ok: false, created }

  const delivered = await waitFor('提醒被 DSH 投递', async () => {
    const body = await state()
    const found = (body.schedules ?? []).find(entry => entry.id === item.id)
    if (found?.delivery?.status === 'delivered' || found?.delivery?.status === 'assumed') return found
    return undefined
  }, 180_000)
  const occurrence = countDeliveries(sessionId, instruction)
  const okPath = delivered.delivery?.path === 'dsh'
  record('1b 到点后 /state 记 delivery.path=dsh', okPath, {
    result: {
      state: delivered.state, overdue: delivered.overdue,
      delivery: delivered.delivery, occurrences: occurrence,
    },
  })
  record('1c 会话里出现一次该 prompt', occurrence.count === 1, { result: occurrence })

  // 再等两拍（pollMs=5s）：不许有第二次投递。
  await sleep(14_000)
  const after = (await state()).schedules?.find(entry => entry.id === item.id)
  const occurrence2 = countDeliveries(sessionId, instruction)
  const okOnce = occurrence2.count === 1 && after?.delivery?.at === delivered.delivery?.at
    record('1d 再等两拍：不再来第二条', okOnce, {
    result: { occurrences: occurrence2, occurrenceAt: occurrence2.occurrenceAt, deliveryAtBefore: delivered.delivery?.at, deliveryAtAfter: after?.delivery?.at },
  })

  report.realDelivery = { id: item.id, sessionId, at, delivery: delivered.delivery, occurrences: occurrence2 }
  return { ok: okCreate && okPath && occurrence.count === 1 && okOnce, id: item.id, sessionId }
}

async function segment2BlockedSample(report) {
  const instruction = `E7 预演·漏投样本 ${Date.now()}`
  const created = await post({
    action: 'upsert',
    input: { kind: 'reminder', title: 'E7 预演漏投样本', instruction, timeZone: 'Asia/Shanghai', rule: { type: 'at', at: iso(Date.now() + 3_600_000) } },
  })
  const id = created.body.item?.id
  if (typeof id !== 'string') {
    record('2a 造漏投样本', false, { result: created.body })
    return { ok: false }
  }
  await stopHost()
  // 样本注入：只改 records 里这一条的 `delivery`（模拟「没人兜底」），不碰别的字段。
  const storePath = join(HOME, 'assistant', 'schedules.json')
  const records = JSON.parse(readFileSync(storePath, 'utf8'))
  const list = Array.isArray(records) ? records : records.items ?? records.schedules ?? []
  const target = list.find(entry => entry.id === id)
  if (target === undefined) {
    record('2a 造漏投样本', false, { reason: '存储里找不到刚建的记录', storePath })
    return { ok: false }
  }
  const injected = {
    path: 'fallback', status: 'blocked', reason: 'no_dispatch_subscriber',
    at: iso(Date.now()), note: 'E7 预演注入：模拟漏投兜底时没有订阅者',
  }
  target.delivery = injected
  writeFileSync(storePath, JSON.stringify(records, null, 2))
  await startHost()

  const listed = (await state()).schedules?.find(entry => entry.id === id)
  const traced = await trace('schedule', id)
  const okState = listed?.delivery?.status === 'blocked' && listed?.delivery?.reason === 'no_dispatch_subscriber'
  const okTrace = traced.body.delivery?.status === 'blocked' && traced.body.delivery?.reason === 'no_dispatch_subscriber'
  record('2b /state 与 trace 都读得到漏投原因', okState && okTrace, {
    result: { stateDelivery: listed?.delivery, traceDelivery: traced.body.delivery, traceDegraded: traced.body.degraded },
  })
  report.blockedSample = { id, injected, stateDelivery: listed?.delivery, trace: { ok: traced.body.ok, delivery: traced.body.delivery } }
  return { ok: okState && okTrace, id }
}

async function segment3RestartSlot(report) {
  const sessionId = mainSessionId()
  const instruction = `E7 预演·旧槽位失效 ${Date.now()}`
  const created = await post({
    action: 'upsert',
    input: {
      kind: 'routine', title: 'E7 预演旧槽位', instruction, timeZone: 'Asia/Shanghai',
      rule: { type: 'every', seconds: 300 }, adapter: { sessionId },
    },
  })
  const item = created.body.item
  if (typeof item?.id !== 'string') {
    record('3a 建周期例行（记旧槽位）', false, { result: created.body })
    return { ok: false }
  }
  const slotA = `${item.id}@${item.version}#${item.nextRunAt}`
  // 契约：改期走同一个 upsert，`id` / `expectedVersion` 在 `input` 里（封套上的 id 只给 pause/cancel 用）。
  const updated = await post({
    action: 'upsert',
    input: {
      id: item.id, expectedVersion: item.version,
      kind: 'routine', title: 'E7 预演旧槽位', instruction, timeZone: 'Asia/Shanghai',
      rule: { type: 'every', seconds: 600 }, adapter: { sessionId },
    },
  })
  const next = updated.body.item
  const slotB = next === undefined ? undefined : `${next.id}@${next.version}#${next.nextRunAt}`
  record('3a 建周期例行 → 改期换版本（旧槽位作废）', updated.status === 200 && slotB !== undefined, {
    result: { id: item.id, versionBefore: item.version, slotA, versionAfter: next?.version, slotB },
  })
  if (slotB === undefined) return { ok: false }

  await stopHost()
  await startHost()

  const replayOld = await post({ action: 'resolveDue', slot: slotA })
  const okConflict = replayOld.body.code === 'version_conflict'
  record('3b 重启后重放旧槽位 → version_conflict', okConflict, {
    input: { slot: slotA },
    result: { status: replayOld.status, code: replayOld.body.code, message: replayOld.body.message },
  })

  // 新安排照常派工：建一条 25 秒后到期的例行，等它派工。
  const dueInstruction = `E7 预演·重启后新槽位派工 ${Date.now()}`
  const fresh = await post({
    action: 'upsert',
    input: {
      kind: 'routine', title: 'E7 预演重启后派工', instruction: dueInstruction, timeZone: 'Asia/Shanghai',
      rule: { type: 'at', at: iso(Date.now() + 25_000) }, adapter: { sessionId },
    },
  })
  const freshId = fresh.body.item?.id
  let delivered
  if (typeof freshId === 'string') {
    delivered = await waitFor('重启后新安排被派工', async () => {
      const found = (await state()).schedules?.find(entry => entry.id === freshId)
      return found?.delivery?.triggerId === undefined ? undefined : found
    }, 120_000).catch(error => ({ error: String(error.message) }))
  }
  const okDispatch = typeof delivered?.delivery?.triggerId === 'string'
  const okAssistant = delivered?.delivery?.path === 'assistant'
  const nativeText = typeof freshId === 'string' ? countDeliveries(sessionId, dueInstruction) : { count: -1, occurrenceAt: [] }
  record('3c 重启后新安排照常派工（path=assistant，且会话里没有原生提醒文本）', okDispatch && okAssistant && nativeText.count === 0, {
    result: { status: fresh.status, id: freshId, delivery: delivered?.delivery, nativeReminderInSession: nativeText.count, error: delivered?.error, body: okDispatch ? undefined : fresh.body },
  })

  // 单路径的去重证据：模拟「派工已收到、还没落盘就崩了」——把记录版本/槽位回退一格，
  // 让 tick 再派同一个槽位一次；Superagent 那边同一个 triggerId 会回 duplicate，我们照实记。
  let duplicate
  if (typeof freshId === 'string' && okDispatch) {
    await stopHost()
    const storePath = join(HOME, 'assistant', 'schedules.json')
    const raw = JSON.parse(readFileSync(storePath, 'utf8'))
    const list = Array.isArray(raw) ? raw : raw.items ?? raw.schedules ?? []
    const entry = list.find(item => item.id === freshId)
    if (entry !== undefined) {
      entry.version = 1
      entry.status = 'active'
      entry.nextRunAt = entry.consumedSlots?.[0]?.split('#')[1] ?? entry.nextRunAt
      entry.consumedSlots = []
      writeFileSync(storePath, JSON.stringify(raw, null, 2))
    }
    await startHost()
    duplicate = await waitFor('同一槽位重放被 Superagent 判重', async () => {
      const found = (await state()).schedules?.find(item => item.id === freshId)
      return found?.delivery?.status === 'duplicate' ? found : undefined
    }, 120_000).catch(error => ({ error: String(error.message) }))
    record('3e 同一槽位重放 → duplicate，不再下发', duplicate?.delivery?.status === 'duplicate', {
      result: { delivery: duplicate?.delivery, error: duplicate?.error },
    })
  }

  const traced = typeof freshId === 'string' ? await trace('schedule', freshId) : { body: {} }
  record('3d 新安排可追溯到工单/决定（没有工单就如实降级）', traced.body.ok === true, {
    result: {
      degraded: traced.body.degraded, missing: traced.body.missing,
      decision: traced.body.chain?.decision?.id, ticket: traced.body.chain?.ticket?.id, reason: traced.body.reason,
    },
  })

  report.restartSlot = {
    id: item.id, slotA, slotB, replayOld: { code: replayOld.body.code, message: replayOld.body.message },
    freshDelivery: delivered?.delivery,
    nativeReminderInSession: nativeText.count,
    duplicateDelivery: duplicate?.delivery,
    freshTrace: { degraded: traced.body.degraded, missing: traced.body.missing },
  }
  return { ok: okConflict && okDispatch && okAssistant && nativeText.count === 0 && (duplicate === undefined || duplicate?.delivery?.status === 'duplicate') }
}

async function segment4GoalChain(report) {
  const goal = await api('goals', {
    method: 'POST',
    body: JSON.stringify({
      action: 'upsert',
      input: { statement: '周五前准备评审材料', successCriteria: ['材料齐了', '评审会时间已定'] },
    }),
  })
  const goalId = goal.body.item?.id
  record('4a POST /api/goals 建目标（用户原话原样）', goal.status === 200 && typeof goalId === 'string', {
    input: { statement: '周五前准备评审材料' },
    result: { status: goal.status, id: goalId, statement: goal.body.item?.statement, version: goal.body.item?.version, code: goal.body.code },
  })
  if (typeof goalId !== 'string') return { ok: false }
  /** 读目标当前状态（续排证据：nextCheckAt / scheduleIds / lastRun）。 */
  const goalOf = async () => (await api('goals')).body?.goals?.find(item => item.id === goalId)
  const goalBefore = await goalOf()

  const sessionId = mainSessionId()
  const instruction = `E7 预演·目标检查 ${Date.now()}`
  const scheduled = await post({
    action: 'upsert',
    input: {
      kind: 'routine', title: '目标检查：周五前准备评审材料', instruction, goalId,
      timeZone: 'Asia/Shanghai', rule: { type: 'at', at: iso(Date.now() + 25_000) }, adapter: { sessionId },
    },
  })
  const scheduleId = scheduled.body.item?.id
  record('4b POST /api/schedules 带 goalId 建安排', scheduled.status === 200 && typeof scheduleId === 'string', {
    result: { status: scheduled.status, id: scheduleId, goalId: scheduled.body.item?.goalId, code: scheduled.body.code },
  })

  let delivered
  if (typeof scheduleId === 'string') {
    try {
      delivered = await waitFor('目标安排被派工', async () => {
        const found = (await state()).schedules?.find(entry => entry.id === scheduleId)
        return found?.delivery?.triggerId === undefined ? undefined : found
      }, 120_000)
    } catch (error) {
      // 等不到就拍照：这条记录当前长什么样、目标有没有把它改掉。
      const snapshot = (await state()).schedules?.find(entry => entry.id === scheduleId)
      const goalNow = await api('goals')
      delivered = { error: String(error.message), scheduleNow: snapshot, goalsNow: goalNow.body?.goals?.find(item => item.id === goalId) }
    }
  } else {
    delivered = { error: '没有 scheduleId' }
  }
  record('4c 目标安排到点派工（path=assistant）', typeof delivered?.delivery?.triggerId === 'string' && delivered?.delivery?.path === 'assistant', {
    result: {
      delivery: delivered?.delivery, error: delivered?.error,
      scheduleNow: delivered?.scheduleNow, goalsNow: delivered?.goalsNow,
    },
  })

  const traced = await trace('goal', goalId)
  const okTrace = traced.body.ok === true && traced.body.subject?.goal?.id === goalId
  record('4d GET /api/trace?type=goal 读回目标链', okTrace, {
    result: {
      status: traced.status,
      body: traced.body.ok === false ? traced.body : undefined,
      degraded: traced.body.degraded, missing: traced.body.missing,
      subject: traced.body.subject?.goal?.statement,
      schedules: traced.body.subject?.schedules?.map(item => ({ id: item.id, state: item.state, delivery: item.delivery })),
      decision: traced.body.chain?.decision?.id, ticket: traced.body.chain?.ticket?.id,
      reason: traced.body.reason,
    },
  })

  // E4 续排证据：到期派工后目标应被 reconcile 推进（下次检查时间、名下安排、最近一次结果）。
  const goalAfter = await goalOf()
  const growth = (goalAfter?.scheduleIds?.length ?? 0) - (goalBefore?.scheduleIds?.length ?? 0)
  // 建目标时 `nextCheckAt` 可能还没落（第一次 reconcile 才写），所以「从无到有」也算推进。
  const movedCheck = goalBefore?.nextCheckAt !== goalAfter?.nextCheckAt
  const ranCheck = goalAfter?.lastRun !== undefined
  const continuationOk = movedCheck && ranCheck && growth >= 0
  record('4e 目标续排：nextCheckAt 变化 / scheduleIds 增长 / lastRun.outcome', continuationOk, {
    result: {
      goalBefore: { nextCheckAt: goalBefore?.nextCheckAt, scheduleIds: goalBefore?.scheduleIds, lastRun: goalBefore?.lastRun },
      goalAfter: { nextCheckAt: goalAfter?.nextCheckAt, scheduleIds: goalAfter?.scheduleIds, lastRun: goalAfter?.lastRun, state: goalAfter?.state, version: goalAfter?.version },
      scheduleIdDelta: growth,
      nextCheckAtMoved: movedCheck,
    },
  })

  report.goalChain = {
    goalId, scheduleId, delivery: delivered?.delivery,
    continuation: { before: { nextCheckAt: goalBefore?.nextCheckAt, scheduleIds: goalBefore?.scheduleIds ?? [], lastRun: goalBefore?.lastRun }, after: { nextCheckAt: goalAfter?.nextCheckAt, scheduleIds: goalAfter?.scheduleIds ?? [], lastRun: goalAfter?.lastRun, state: goalAfter?.state }, scheduleIdDelta: growth, nextCheckAtMoved: movedCheck },
    trace: { degraded: traced.body.degraded, missing: traced.body.missing, decision: traced.body.chain?.decision?.id, ticket: traced.body.chain?.ticket?.id, reason: traced.body.reason },
  }
  return { ok: okTrace && continuationOk, goalId }
}

/* ───────────────────────────── 主流程 ───────────────────────────── */

const report = {
  startedAt: iso(Date.now()),
  port: PORT,
  profile: PROFILE,
  home: HOME,
  steps: steps,
  segments: {},
  failures: [],
}
let failed = false
try {
  prepareHome({ fresh: !reuse })
  await startHost()

  // 每段独立兜底：一段抛错只记这一段失败，后面的段继续跑（预演的价值就在「哪段断、断在哪」）。
  const run = async (name, fn) => {
    try {
      const result = await fn(report)
      report.segments[name] = result
      if (result.ok !== true) { failed = true; report.failures.push({ segment: name, detail: result }) }
      return result
    } catch (error) {
      failed = true
      report.segments[name] = { ok: false, error: String(error?.message ?? error) }
      report.failures.push({ segment: name, message: String(error?.message ?? error) })
      record(`${name} 中断`, false, { reason: String(error?.message ?? error) })
      return { ok: false }
    }
  }
  if (wanted('realDelivery')) await run('realDelivery', segment1RealDelivery)
  if (wanted('blockedSample')) await run('blockedSample', segment2BlockedSample)
  if (wanted('restartSlot')) await run('restartSlot', segment3RestartSlot)
  if (wanted('goalChain')) await run('goalChain', segment4GoalChain)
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
  // 把宿主日志尾部带进产物（**脱敏**：token 一律打码），失败时能直接看到 fatal 栈。
  try {
    const tail = readFileSync(LOG, 'utf8').trim().split('\n').slice(-25).join('\n')
      report.hostLogTail = tail.replace(/token=[\w.-]+/g, 'token=***')
  } catch {}
  report.isolationNotes = [
    '隔离实例：独立 DSH_HOME=' + HOME + '，独立端口 ' + PORT + '，轮次结束即杀掉；用户真宿主不参与。',
    '重启手段：taskkill /T /F（强杀）→ 等端口释放 → 删隔离 home 下的 <stateDir>.lock → 再起。',
    '删 .lock 是本脚本的隔离手段：superagent 用 proper-lockfile（stale 30s），强杀不会走清理；真宿主用 npm run stop 优雅退出，不需要人工删锁。',
    '宿主日志尾部已脱敏（token=***）后写入 hostLogTail，便于核对 fatal 栈。',
  ]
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











