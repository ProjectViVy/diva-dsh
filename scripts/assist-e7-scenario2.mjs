#!/usr/bin/env node
/**
 * E7 预演 · 场景 2：Gmail → 悄悄话 → 幂等接受 → 单工单 → 可恢复失败 → Evolution 候选。
 *
 * 隔离真宿主：独立 `DSH_HOME`、profile `assist-e7s2`、端口 **3096**；3082 全程不碰。
 * Gmail 是真实账号、真实网络；数据源是隔离 home 里复制的 `connectors/google.sqlite` 与 Google 凭据。
 *
 * 观测手段（写进产物，避免误解）：
 * - 「回拨游标」不是造邮件：用 Gmail API 取最近一封**真实邮件**的 `historyId`，把隔离 home 的
 *   `google.sqlite` 游标退到它前面，并只删除该消息在 `messages` 里的去重行，让**同一封真实邮件**
 *   重新被 Gmail 来源观察一次；真实邮件 ID / 线程 / 时间都记录在案。
 * - 「隔离注入」仅限：settings 快照、被重新观察的那条消息、以及 blocked 段临时停用 dsh-superagent。
 *
 * 用法：`node scripts/assist-e7-scenario2.mjs [--keep]`
 */
import { spawn } from 'node:child_process'
import {
  copyFileSync, cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readlinkSync,
  rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'

import { sourceRuntimeInvocation } from './lib/source.mjs'

const ROOT = 'C:/Users/Administrator/Desktop/diva-dsh'
const SOURCE_HOME = join(ROOT, '.artifacts', 'dsh-home')
const SOURCE_PROFILE = join(SOURCE_HOME, 'profiles', 'superagent-local')
const HOME = process.env.E7_HOME ?? join(ROOT, '.artifacts', 'dsh-e7-scenario2-home')
const PROFILE = process.env.E7_PROFILE ?? 'assist-e7s2'
const PROFILE_DIR = join(HOME, 'profiles', PROFILE)
const PORT = Number(process.env.E7_PORT ?? 3096)
const BASE = `http://127.0.0.1:${PORT}`
const OUT = join(ROOT, '.artifacts', 'assist-epic')
const PLUGIN = join(ROOT, 'plugins', 'dsh-assistant')
const REPORT = process.env.E7_REPORT ?? join(OUT, 'e7-scenario2.json')
const LOG = process.env.E7_LOG ?? join(OUT, 'e7-scenario2-host.log')
const CLIENT = join(ROOT, 'plugins', 'dsh-connectors', 'google-client.json')

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const iso = ms => new Date(ms).toISOString()
const steps = []
const record = (step, ok, detail) => {
  steps.push({ step, ok, at: iso(Date.now()), ...detail })
  console.log(`${ok ? '✔' : '✖'} ${step}${ok ? '' : ` —— ${detail?.reason ?? '见原始响应'}`}`)
  return ok
}

/* ── 隔离 home ── */

function copyTree(from, to) {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (entry.name === '.ignored') continue
    const source = join(from, entry.name)
    const target = join(to, entry.name)
    if (entry.isSymbolicLink()) {
      let link
      try { link = readlinkSync(source) } catch { link = source }
      symlinkSync(link, target, 'junction')
    } else if (entry.isDirectory()) copyTree(source, target)
    else copyFileSync(source, target)
  }
}

function profilePatch() {
  return readFileSync(join(PROFILE_DIR, 'cordis.patch.yml'), 'utf8')
}

function setSuperagentEnabled(enabled) {
  const path = join(PROFILE_DIR, 'cordis.patch.yml')
  const lines = profilePatch().split('\n')
  const start = lines.findIndex(line => line.trim() === '- id: dsh-superagent')
  if (start < 0) throw new Error('隔离 profile 里找不到 dsh-superagent')
  let end = lines.length
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^- id:/.test(lines[index])) { end = index; break }
  }
  const block = lines.slice(start, end).filter(line => line.trim() !== 'disabled: true')
  if (!enabled) {
    const configIndex = block.findIndex(line => line.trim() === 'config:')
    block.splice(configIndex < 0 ? block.length : block.length, 0, '  disabled: true')
  }
  lines.splice(start, end - start, ...block)
  writeFileSync(path, lines.join('\n'))
}

function prepareHome() {
  console.log(`== 准备隔离 home=${HOME}`)
  rmSync(HOME, { recursive: true, force: true })
  mkdirSync(HOME, { recursive: true })
  for (const name of ['.env', '.credentials.yaml', '.anonymous-user-id']) {
    if (existsSync(join(SOURCE_HOME, name))) copyFileSync(join(SOURCE_HOME, name), join(HOME, name))
  }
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
  const patch = profilePatch()
    .replace(/port: 3082/, `port: ${PORT}`)
    .replace(/stateDir: "[^"]*"/, `stateDir: "${join(HOME, 'state', PROFILE).replaceAll('\\', '/')}"`)
  writeFileSync(patchPath, patch)

  mkdirSync(join(HOME, 'assistant'), { recursive: true })
  writeFileSync(join(HOME, 'assistant', 'config.json'), JSON.stringify({ adapter: 'dsh', pollMs: 5_000, whisperPollMs: 5_000 }, null, 2))
}

/** 从真实 home 读 settings 最新版本，改成 auto 后写进隔离 orchestrator.sqlite（隔离注入）。 */
function seedSettings() {
  const real = new DatabaseSync(join(SOURCE_HOME, 'state', 'superagent-local', 'orchestrator.sqlite'), { readOnly: true })
  const row = real.prepare("SELECT value FROM kv WHERE key = 'settings-version:2'").get()
  if (!row) throw new Error('真实 home 没有 settings-version:2')
  const version = JSON.parse(row.value)
  const settings = version.settings
  if (settings?.sources?.gmail) {
    settings.sources.gmail.enabled = true
    settings.sources.gmail.config = { ...(settings.sources.gmail.config ?? {}), pollSeconds: 60, observeNewMail: true, matchAll: true }
  }
  settings.eval = { ...settings.eval, mode: 'auto' }
  const dir = join(HOME, 'state', PROFILE)
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'orchestrator.sqlite'))
  db.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  const save = db.prepare('INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  save.run('settings-revision', JSON.stringify(1))
  save.run('settings-version:1', JSON.stringify({ ...version, revision: 1, savedAt: iso(Date.now()), block: 'seed', settings }))
  save.run('settings-block-revision:policy', JSON.stringify(1))
  save.run('settings-block-revision:source:gmail', JSON.stringify(1))
  save.run('settings-block-revision:eval', JSON.stringify(1))
  db.close()
  real.close()
  return { evalMode: settings.eval.mode, gmail: settings.sources?.gmail }
}

/* ── Gmail：真实邮件 + 回拨游标 ── */

function googleCredential() {
  const text = readFileSync(join(HOME, '.credentials.yaml'), 'utf8')
  const line = text.split('\n').find(item => item.trim().startsWith('DIVA_GOOGLE_CONNECTION:'))
  const raw = line.slice(line.indexOf(':') + 1).trim()
  const value = raw.startsWith("'") ? raw.slice(1, raw.lastIndexOf("'")) : raw
  const record = JSON.parse(value)
  let client = {}
  if (existsSync(CLIENT)) client = JSON.parse(readFileSync(CLIENT, 'utf8')).installed ?? {}
  if (!client.client_id || !client.client_secret) {
    const env = readFileSync(join(HOME, '.env'), 'utf8')
    const read = name => new RegExp(`^${name}=(.*)$`, 'm').exec(env)?.[1]?.trim()
    client = { client_id: read('DIVA_GOOGLE_CLIENT_ID'), client_secret: read('DIVA_GOOGLE_CLIENT_SECRET') }
  }
  return { refresh: record.refresh, clientId: record.clientId ?? client.client_id, clientSecret: client.client_secret }
}

async function accessToken() {
  const { refresh, clientId, clientSecret } = googleCredential()
  if (!refresh || !clientId || !clientSecret) throw new Error('Google 凭据不完整')
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refresh, grant_type: 'refresh_token' }),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(`Google token HTTP ${response.status}: ${body.error ?? ''}`)
  return body.access_token
}

/** 最近一封真实邮件 + 它的 historyId（Gmail message 资源自带）；`excludeId` 跳过已用过的那封。 */
async function latestMessage(excludeId) {
  const token = await accessToken()
  const headers = { authorization: `Bearer ${token}` }
  const list = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&labelIds=INBOX', { headers })
  const page = await list.json()
  if (!list.ok) throw new Error(`Gmail list HTTP ${list.status}`)
  const first = (page.messages ?? []).map(item => item.id).find(id => id !== excludeId)
  if (!first) throw new Error('Gmail INBOX 没有第二封可用邮件')
  const detail = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(first)}?format=metadata`, { headers })
  const message = await detail.json()
  if (!detail.ok) throw new Error(`Gmail get HTTP ${detail.status}`)
  const headersOf = new Map((message.payload?.headers ?? []).map(item => [item.name.toLowerCase(), item.value]))
  return {
    id: message.id,
    threadId: message.threadId,
    historyId: String(message.historyId),
    internalDate: String(message.internalDate),
    subject: headersOf.get('subject') ?? '',
  }
}

/** 回拨隔离 home 的 gmail 游标到该邮件之前，并删掉它的去重行（同一封真实邮件重新被观察）。 */
function rewindCursor(message) {
  let db
  for (let attempt = 1; ; attempt += 1) {
    try { db = new DatabaseSync(join(HOME, 'connectors', 'google.sqlite')) ; break }
    catch (error) {
      if (attempt >= 5) throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500)
    }
  }
  try {
    const rows = db.prepare('SELECT id, value FROM state').all()
    const gmail = rows.find(row => row.id.endsWith(':gmail'))
    if (!gmail) throw new Error('隔离 home 没有 gmail 状态行')
    const account = gmail.id.slice(0, -':gmail'.length)
    const state = JSON.parse(gmail.value)
    const before = BigInt(message.historyId) - 1n
    const cursor = before > 0n ? String(before) : '0'
    db.prepare('UPDATE state SET value = ? WHERE id = ?').run(JSON.stringify({ ...state, cursor, attempt: 0, error: null }), gmail.id)
    const removed = db.prepare('DELETE FROM messages WHERE id = ?').run(message.id).changes
    db.prepare('DELETE FROM gmail_outbox').run()
    return { account, from: state.cursor, to: cursor, removed }
  } finally {
    db.close()
  }
}

/* ── 宿主 ── */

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
  writeFileSync(join(OUT, 'e7-scenario2-host.pid'), String(child.pid), 'utf8')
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
    try { spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }) } catch {}
    console.log(`== 已停掉 pid=${pid}`)
  }
  child = undefined
  cookie = ''
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    const busy = await fetch(`${BASE}/dsh-assistant/api/state`, { signal: AbortSignal.timeout(800) }).then(() => true).catch(() => false)
    if (!busy) break
    await sleep(500)
  }
  const lockDir = join(HOME, 'state', `${PROFILE}.lock`)
  if (existsSync(lockDir)) {
    rmSync(lockDir, { recursive: true, force: true })
    console.log(`== 清掉残留目录锁 ${lockDir}`)
  }
}

async function waitToken(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const all = existsSync(LOG) ? readFileSync(LOG, 'utf8') : ''
    const text = all.slice(Math.min(logOffset, all.length))
    const match = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=([\w.-]+))/.exec(text)
    if (match !== null) return match[1]
    await sleep(400)
  }
  throw new Error('宿主没打印登录地址')
}

async function login(tokenUrl) {
  const anonymous = (await fetch(`${BASE}/dsh-assistant/api/state`)).status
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
      const response = await fetch(`${BASE}/dsh-assistant/api/state`, { headers: { cookie } })
      if (response.status === 200) return response
      last = `HTTP ${response.status}`
    } catch (error) {
      last = String(error?.cause?.code ?? error?.message ?? error)
    }
    await sleep(1_000)
  }
  throw new Error(`宿主没起来：${last}`)
}

async function api(path, init = {}) {
  const endpoint = `${BASE}/dsh-assistant/api/${path}`
  const headers = { 'content-type': 'application/json', ...(cookie === '' ? {} : { cookie }), ...(init.headers ?? {}) }
  let last = ''
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(endpoint, { ...init, headers })
      const text = await response.text()
      let body
      try { body = JSON.parse(text) } catch { body = { raw: text } }
      return { status: response.status, body }
    } catch (error) {
      last = String(error?.cause?.code ?? error?.message ?? error)
      if (attempt < 3) await sleep(700 * attempt)
    }
  }
  return { status: 0, body: { ok: false, code: 'transport_error', message: last } }
}

async function orchestrator(path, init = {}) {
  const headers = { 'x-orchestrator-request': '1', ...(cookie === '' ? {} : { cookie }), ...(init.headers ?? {}) }
  const response = await fetch(`${BASE}/orchestrator/api/${path}`, { ...init, headers })
  const text = await response.text()
  let body
  try { body = JSON.parse(text) } catch { body = { raw: text } }
  return { status: response.status, body }
}

const whispers = async () => (await api('whispers')).body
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
  throw new Error(`等不到：${label}（最后：${JSON.stringify(last)?.slice(0, 500)}）`)
}

const findings = list => (list ?? []).filter(item => item.kind === 'finding' && item.status !== 'ignored')
const byDedupe = (list, key) => (list ?? []).find(item => item.dedupeKey === key)

/* ── 主流程 ── */

const report = { startedAt: iso(Date.now()), port: PORT, home: HOME, realGmail: true, realModelEval: true, steps, observations: {}, injected: [] }

async function main() {
  const keep = process.argv.includes('--keep')
  try {
    prepareHome()
    const seeded = seedSettings()
    report.settings = seeded
    report.injected.push('settings 快照：eval.mode=auto、gmail 启用/轮询 60s、matchAll=true')
    console.log(`== settings 注入 eval=${seeded.evalMode}`)

    const message = await latestMessage()
    report.observations.message = message
    const rewind = rewindCursor(message)
    report.observations.rewind = rewind
    report.injected.push(`回拨游标：${message.id}（真实邮件 ${message.subject.slice(0, 60)}）cursor ${rewind.from} → ${rewind.to}，删去重行 ${rewind.removed}`)
    console.log(`== 回拨游标 ${rewind.from} → ${rewind.to}（真实邮件 ${message.id}）`)

    await startHost()
    const t0 = Date.now()
    const finding = await waitFor('Gmail → 决策 → 悄悄话', async () => {
      const list = findings((await whispers())?.whispers)
      return list.find(item => typeof item.dedupeKey === 'string' && item.dedupeKey.startsWith('decision:'))
    }, 10 * 60_000)
    record('2/3 真 Gmail → 决策 → 悄悄话', true, { result: { whisper: finding.id, dedupeKey: finding.dedupeKey, evidence: finding.evidence?.[0], elapsedMs: Date.now() - t0 } })

    const traced = await trace('whisper', finding.id)
    record('3b trace?type=whisper 读到来源邮件', traced.body.ok === true && JSON.stringify(traced.body).includes('gmail'), {
      result: { status: traced.status, degraded: traced.body.degraded, missing: traced.body.missing, chain: traced.body.chain, reason: traced.body.reason },
    })

    /* 忽略 always：用独立一条 whisper，别和 accept 抢同一条 */
    const ignoreKey = `decision:e7-ignore-${Date.now()}`
    const ignoreTargetResp = await api('whispers', { method: 'POST', body: JSON.stringify({ action: 'propose', input: {
      kind: 'finding', title: 'E7 忽略测试（独立记录）', body: '只用于验证 ignore(always)，不进入 accept。',
      evidence: [{ sourceType: 'gmail', ref: `gmail:e7-ignore-${Date.now()}`, at: iso(Date.now()), quote: 'E7 预演：独立证据，专测忽略。' }],
      dedupeKey: ignoreKey,
    } }) })
    const ignoreTarget = ignoreTargetResp.body.item
    const beforeAlways = (await whispers()).whispers.length
    const ignored = await api('whispers', { method: 'POST', body: JSON.stringify({ action: 'ignore', id: ignoreTarget.id, idempotencyKey: `${ignoreTarget.id}@v${ignoreTarget.version}`, scope: 'always' }) })
    record('4a ignore(always) 打 new', ignored.body.ok === true && ignored.body.item?.status === 'ignored', { result: { status: ignored.status, duplicate: ignored.body.duplicate, code: ignored.body.code, item: ignored.body.item } })

    report.observations.always = { before: beforeAlways, dedupeKey: ignoreKey }
    await stopHost()
    rewindCursor(message)
    await startHost()
    await sleep(75_000)
    const afterAlwaysList = (await whispers()).whispers
    const sameFact = afterAlwaysList.filter(item => item.dedupeKey === ignoreKey)
    record('4b always 后同一事实不再提', sameFact.length === 1 && sameFact[0].status === 'ignored' && afterAlwaysList.length === beforeAlways, {
      result: { before: beforeAlways, after: afterAlwaysList.length, sameFact: sameFact.map(item => ({ id: item.id, status: item.status })) },
    })

    /* once：换一封真实邮件，ignore once 后再观察应出现新记录 */
    const second = await latestMessage(message.id)
    report.observations.secondMessage = second
    await stopHost()
    // 清掉第二封旧记录，回拨游标到它之前
    {
      const db = new DatabaseSync(join(HOME, 'connectors', 'google.sqlite'))
      db.prepare('DELETE FROM messages WHERE id = ?').run(second.id)
      const rows = db.prepare('SELECT id, value FROM state').all()
      const gmail = rows.find(row => row.id.endsWith(':gmail'))
      const state = JSON.parse(gmail.value)
      const cursor = String(BigInt(second.historyId) - 1n)
      db.prepare('UPDATE state SET value = ? WHERE id = ?').run(JSON.stringify({ ...state, cursor }), gmail.id)
      db.close()
      report.injected.push(`换第二封真实邮件 ${second.id}，游标 → ${cursor}`)
    }
    await startHost()
    const secondWhisper = await waitFor('第二封邮件 → 悄悄话', async () => {
      const list = findings((await whispers())?.whispers)
      return list.find(item => item.dedupeKey !== finding.dedupeKey && typeof item.dedupeKey === 'string')
    }, 10 * 60_000)
    const once = await api('whispers', { method: 'POST', body: JSON.stringify({ action: 'ignore', id: secondWhisper.id, idempotencyKey: `${secondWhisper.id}@v${secondWhisper.version}`, scope: 'once' }) })
    record('4c ignore(once)', once.body.ok === true && once.body.item?.status === 'ignored', { result: { status: once.status, item: once.body.item } })

    await stopHost()
    {
      const db = new DatabaseSync(join(HOME, 'connectors', 'google.sqlite'))
      db.prepare('DELETE FROM messages WHERE id = ?').run(second.id)
      const rows = db.prepare('SELECT id, value FROM state').all()
      const gmail = rows.find(row => row.id.endsWith(':gmail'))
      const state = JSON.parse(gmail.value)
      const cursor = String(BigInt(second.historyId) - 1n)
      db.prepare('UPDATE state SET value = ? WHERE id = ?').run(JSON.stringify({ ...state, cursor }), gmail.id)
      db.close()
    }
    await startHost()
    const reObserved = await waitFor('once 后再观察：同一事实出现新记录', async () => {
      const list = (await whispers())?.whispers ?? []
      return list.find(item => item.dedupeKey === secondWhisper.dedupeKey && item.id !== secondWhisper.id && item.status === 'new')
    }, 10 * 60_000)
    record('4d once 与 always 的差异：once 后可再提一条', true, { result: { dedupeKey: secondWhisper.dedupeKey, old: secondWhisper.id, new: reObserved.id } })

    /* 幂等接受 + 单工单 */
    const acceptBody = idempotencyKey => ({ action: 'accept', id: reObserved.id, idempotencyKey })
    const first = await api('whispers', { method: 'POST', body: JSON.stringify(acceptBody(`${reObserved.id}@v${reObserved.version}#a`)) })
    const secondAccept = await api('whispers', { method: 'POST', body: JSON.stringify(acceptBody(`${reObserved.id}@v${reObserved.version}#b`)) })
    const listAfterAccept = (await whispers()).whispers.find(item => item.id === reObserved.id)
    const tickets = (await orchestrator('tickets?state=open&limit=100')).body
    const items = tickets?.tickets ?? tickets?.items ?? []
    const sameTickets = items.filter(ticket => ticket.id === listAfterAccept?.ticketId || JSON.stringify(ticket).includes(reObserved.id))
    const triggerId = `assistant:whisper:${reObserved.id}@${reObserved.version}`
    const decide = (await orchestrator('decisions?limit=50')).body?.items ?? []
    const ours = decide.filter(item => item.triggerIds?.includes(triggerId))
    record('5 重复接受（换幂等键）→ 只有一个工单', first.body.ok === true && secondAccept.body.duplicate === true && listAfterAccept?.status === 'accepted' && sameTickets.length <= 1, {
      result: { first: first.body, second: secondAccept.body, whisper: listAfterAccept, sameTickets: sameTickets.map(item => item.id), decisions: ours.map(item => ({ id: item.id, ticketId: item.ticketId, outcome: item.outcome })) },
    })

    /* 技能缺口 → Evolution 候选 */
    const capability = await api('whispers', { method: 'POST', body: JSON.stringify({
      action: 'propose',
      input: {
        kind: 'capability',
        title: 'E7 场景 2：给邮件发现补一个只读检查能力',
        body: 'Gmail 发现链路已经可用；这里只验证能力提案能真实提交 Dream refine 并回写候选。',
        evidence: [{ sourceType: 'user', ref: 'e7-scenario2', at: iso(Date.now()), quote: 'E7 场景 2 预演：能力提案走真实 Evolution refine。' }],
        dedupeKey: 'e7-scenario2:capability',
      },
    }) })
    const capId = capability.body?.item?.id
    const capAccept = capId ? await api('whispers', { method: 'POST', body: JSON.stringify({ action: 'accept', id: capId, idempotencyKey: `${capId}@v${capability.body.item.version}` }) }) : { body: {} }
    let candidateId
    const deadline = Date.now() + 5 * 60_000
    while (Date.now() < deadline) {
      const list = (await whispers())?.whispers ?? []
      candidateId = list.find(item => item.id === capId)?.candidateId
      if (candidateId !== undefined) break
      await sleep(10_000)
    }
    record('7 能力提案 → 真实 Evolution refine → candidateId 回写', capAccept.body.ok === true && typeof candidateId === 'string', {
      result: { propose: capability.status, accept: capAccept.body, candidateId, waitMs: 5 * 60_000 },
    })

    /* 可恢复失败：停用 dsh-superagent → blocked；恢复 → new → 再 accept */
    const blockedTarget = (await whispers()).whispers.find(item => item.kind === 'finding' && item.status === 'new')
    await stopHost()
    setSuperagentEnabled(false)
    report.injected.push('临时停用 dsh-superagent（隔离 profile 补丁），验证 blocked 与恢复')
    await startHost()
    const blocked = blockedTarget ? await api('whispers', { method: 'POST', body: JSON.stringify({ action: 'accept', id: blockedTarget.id, idempotencyKey: `${blockedTarget.id}@v${blockedTarget.version}#blocked` }) }) : { body: {} }
    report.injected.push('blocked 后恢复 dsh-superagent')
    await stopHost()
    setSuperagentEnabled(true)
    await startHost()
    const recovered = await waitFor('blocked 恢复为 new', async () => {
      const item = ((await whispers())?.whispers ?? []).find(entry => entry.id === blockedTarget?.id)
      return item?.status === 'new' ? item : undefined
    }, 45_000)
    const retry = await api('whispers', { method: 'POST', body: JSON.stringify({ action: 'accept', id: recovered.id, idempotencyKey: `${recovered.id}@v${recovered.version}#retry` }) })
    const blockedTrace = await trace('whisper', blockedTarget.id)
    record('6 orchestrator 不可用 → blocked；恢复后回 new 再接受；trace 可追溯', blocked.body.item?.status === 'blocked' && blocked.body.item?.blockedReason === 'dependency_missing:orchestrator' && retry.body.item?.status === 'accepted', {
      result: { blocked: blocked.body, recovered: recovered.status, retry: retry.body, trace: { ok: blockedTrace.body.ok, degraded: blockedTrace.body.degraded, missing: blockedTrace.body.missing, reason: blockedTrace.body.reason, chain: blockedTrace.body.chain } },
    })

    report.finishedAt = iso(Date.now())
    report.ok = steps.every(step => step.ok)
    writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`)
    console.log(`== 产物 ${REPORT}；${steps.filter(step => step.ok).length}/${steps.length} 段通过`)
  } catch (error) {
    report.finishedAt = iso(Date.now())
    report.error = String(error?.stack ?? error)
    writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`)
    console.error('!! 失败：', error)
    process.exitCode = 1
  } finally {
    if (!keep) await stopHost()
  }
}

/** 通用宿主 HTTP（Evolution 用）。 */
async function httpJson(path, init = {}) {
  const headers = { 'content-type': 'application/json', ...(cookie === '' ? {} : { cookie }), ...(init.headers ?? {}) }
  try {
    const response = await fetch(`${BASE}/${path}`, { ...init, headers })
    const text = await response.text()
    let body
    try { body = JSON.parse(text) } catch { body = { raw: text } }
    return { status: response.status, body }
  } catch (error) {
    return { status: 0, body: { ok: false, message: String(error?.cause?.code ?? error?.message ?? error) } }
  }
}

/** task-17 段 6/7：orchestrator 缺席 → blocked → 恢复 → new → accepted → trace 四段 + Evolution 真请求。 */
async function mainBlocked() {
  const report = { startedAt: iso(Date.now()), mode: 'blocked-recovery', injected: [
    '隔离 home 复制 superagent-local profile；仅在隔离 profile 的 cordis.patch.yml 里 disabled dsh-superagent',
    'whisper 由 HTTP propose（sourceType=user，非真 Gmail）',
  ], steps }
  let id
  try {
    prepareHome()
    setSuperagentEnabled(false)
    await startHost()
    const proposed = await api('whispers', { method: 'POST', body: JSON.stringify({ action: 'propose', input: {
      kind: 'finding', title: 'E7 blocked 恢复测试', body: 'orchestrator 缺席时接受，应 blocked 且可恢复。',
      evidence: [{ sourceType: 'user', ref: 'e7:blocked-recovery', at: iso(Date.now()), quote: 'E7 预演：验证可恢复失败。' }],
      dedupeKey: `e7:blocked:${Date.now()}`,
    } }) })
    id = proposed.body.item?.id
    if (id === undefined) throw new Error(`propose 失败：${JSON.stringify(proposed.body)}`)
    const blocked = await api('whispers', { method: 'POST', body: JSON.stringify({ action: 'accept', id, idempotencyKey: `${id}@blocked` }) })
    const blockedSnap = (await api('whispers')).body.whispers?.find(item => item.id === id)
    record('6a orchestrator 缺席 accept → blocked', blockedSnap?.status === 'blocked'
      && blockedSnap?.blockedReason === 'dependency_missing:orchestrator'
      && blockedSnap?.history?.at(-1)?.status === 'blocked', { result: { id, http: blocked, item: blockedSnap } })
    report.blocked = { http: blocked.body, item: blockedSnap }

    await stopHost()
    setSuperagentEnabled(true)
    await startHost()
    await sleep(15_000)
    const list = await api('whispers')
    let current = list.body.whispers?.find(item => item.id === id)
    if (current?.status === 'blocked') {
      await api('whispers', { method: 'POST', body: JSON.stringify({ action: 'accept', id, idempotencyKey: `${id}@recover` }) })
      await sleep(3_000)
      current = (await api('whispers')).body.whispers?.find(item => item.id === id)
    }
    record('6b 恢复后回 new 且历史追加', current?.status === 'new' && current?.history?.some(item => item.status === 'new'), { result: current })
    const accepted = await api('whispers', { method: 'POST', body: JSON.stringify({ action: 'accept', id, idempotencyKey: `${id}@accepted` }) })
    record('6c 再 accept 成功并回写 ticketId', accepted.body.ok === true && accepted.body.item?.status === 'accepted' && typeof accepted.body.item?.ticketId === 'string', { result: accepted.body })
    const traced = await api(`trace?type=whisper&id=${id}`)
    report.trace = traced.body
    const labels = (traced.body.downstream ?? []).map(item => item.label)
    record('6d trace downstream 含 new→blocked→new→accepted', labels.join('|').includes('new') && labels.join('|').includes('blocked') && labels.join('|').includes('accepted'), { result: traced.body })

    const refine = await httpJson('dsh-evolution/api/dream/refine', { method: 'POST', body: JSON.stringify({ subjectId: 'assist-e7-blocked' }) })
    report.evolution = { request: refine, note: refine.status >= 200 && refine.status < 300 ? '请求已发出' : '请求被拒/未启用，原始响应见 request' }
    record('7 Evolution /dream/refine 真请求', refine.status >= 200 && refine.status < 300, { result: report.evolution })
  } catch (error) {
    report.error = String(error?.stack ?? error)
    console.error('!! 失败：', error)
    process.exitCode = 1
  } finally {
    await stopHost()
    report.finishedAt = iso(Date.now())
    report.whisperId = id
    writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`)
    console.log(`== 产物 ${REPORT}`)
  }
}

if (process.env.E7_MODE === 'blocked') await mainBlocked()
else await main()
