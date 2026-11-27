/**
 * E7 派工闭环验收：**isolated host 3098**（不碰用户的 3082）。
 *
 * 验的是 E7 抓到的那条缺口：派工必须真的在 Superagent 里落成工单。
 * 宿主起停、profile 复制、登录复用 `scripts/lib/isolated-host.mjs`（与看板实例同一份实现）。
 *
 * 为什么分两次跑（`--focus`）：宿主一趟 Eval pass 只评一条 trigger（run7 悄悄话落单、目标那条
 * 只有 ignore 决策；run8 反过来）。把两段塞进同一次运行，第二段会一直挂在队列里没有决策——
 * 那是 Eval 的调度节奏，不是派工通道的问题。所以两条路各起一次实例验，证据分别落盘再合并。
 *
 * 每次只验该路的硬指标：
 * - whisper：accept → 本机受信输入 → Eval → 工单；同键重放 + 同 dedupeKey 直接打 inputs 都判 duplicate；
 * - goal：安排到点派工 → 同一套通道 → 工单；`trace?type=goal` 的 downstream 里有 ticket。
 *
 * 产物：`.artifacts/assist-epic/e7-dispatch-<focus>.json`（请求/响应原文与工单行；token 不写）。
 * @module scripts/assist-e7-inputs
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { whisperTriggerId } from '../plugins/dsh-assistant/shared/links.js'
import { createIsolatedHost } from './lib/isolated-host.mjs'

const ROOT = process.cwd()
const PORT = 3098
const PROFILE = 'assist-e7-inputs'
const HOME = join(ROOT, '.artifacts', 'dsh-e7-inputs-home')
const SOURCE_HOME = process.env.DSH_HOME_REAL ?? join(ROOT, '.artifacts', 'dsh-home')
const PLUGIN = join(ROOT, 'plugins', 'dsh-assistant')
const OUT = join(ROOT, '.artifacts', 'assist-epic')
const LOG = join(OUT, 'e7-inputs-host.log')
const PID_FILE = join(OUT, 'e7-inputs-host.pid')
const EVAL_WAIT_MS = 540_000

const focus = (process.argv.find(item => item.startsWith('--focus=')) ?? '--focus=whisper').split('=')[1]
if (focus !== 'whisper' && focus !== 'goal') throw new Error(`--focus 只能是 whisper / goal，收到 ${focus}`)
const REPORT = join(OUT, `e7-dispatch-${focus}.json`)

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const iso = ms => new Date(ms).toISOString()

const loadFinding = () => ({
  kind: 'finding',
  title: '架构文档里的端口示例已经过期',
  body: 'docs/architecture.md 里写的端口示例与实际不一致；把这份文档里所有端口示例核对一遍，列出要改的行。',
  evidence: [
    { sourceType: 'gmail', ref: 'thread:e7-inputs-1', quote: '文档里那个端口是不是过期了', at: iso(Date.now() - 3_600_000) },
    { sourceType: 'calendar', ref: 'event:e7-inputs-review', quote: '评审前把文档过一遍', at: iso(Date.now() - 1_800_000) },
    { sourceType: 'user', ref: 'note:e7-inputs-2', quote: '架构文档的端口示例要核对', at: iso(Date.now() - 900_000) },
  ],
  dedupeKey: `e7:inputs:${focus}:${Date.now()}`,
})

const host = createIsolatedHost({
  root: ROOT,
  port: PORT,
  profile: PROFILE,
  home: HOME,
  log: LOG,
  pidFile: PID_FILE,
  sourceHome: SOURCE_HOME,
  pluginDir: PLUGIN,
  pluginName: 'dsh-assistant',
})

/** 直打 Superagent 面板 API（同源，`x-orchestrator-request` 免登录面）。 */
async function panel(path, init = {}) {
  const response = await fetch(`${host.base}${path}`, {
    ...init,
    headers: {
      accept: 'application/json',
      'x-orchestrator-request': '1',
      ...(host.cookie === '' ? {} : { cookie: host.cookie }),
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(init.headers ?? {}),
    },
  })
  const text = await response.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    body = { raw: text.slice(0, 400) }
  }
  return { status: response.status, body }
}

/**
 * 读工单列表；非 200 直接抛——以前把失败当空列表，报出「工单 0 张」的假结论。
 * @returns {Promise<object[]>} 工单行。
 */
async function listTickets() {
  const listed = await panel('/orchestrator/api/tickets?limit=100')
  if (listed.status !== 200) throw new Error(`GET /orchestrator/api/tickets → HTTP ${listed.status} ${JSON.stringify(listed.body).slice(0, 200)}`)
  return Array.isArray(listed.body?.items) ? listed.body.items : []
}

const listDecisions = async () => {
  const listed = await panel('/orchestrator/api/decisions?limit=100')
  return listed.status === 200 && Array.isArray(listed.body?.items) ? listed.body.items : []
}

/**
 * 等一条 trigger 落成工单。
 * @param {string|undefined} triggerId 派工拿到的宿主 triggerId。
 * @param {number} [timeoutMs] 等待上限。
 * @returns {Promise<object>} {decision, ticketId, waitedMs}。
 */
async function waitTicket(triggerId, timeoutMs = EVAL_WAIT_MS) {
  const startedAt = Date.now()
  const deadline = startedAt + timeoutMs
  let decision
  while (Date.now() < deadline) {
    const decisions = await listDecisions()
    decision = decisions.find(item => Array.isArray(item.triggerIds) && item.triggerIds.includes(triggerId)) ?? decision
    if (decision?.ticketId !== undefined) return { decision, ticketId: decision.ticketId, waitedMs: Date.now() - startedAt }
    const matched = (await listTickets()).find(item => Array.isArray(item.triggerIds) && item.triggerIds.includes(triggerId))
    if (matched !== undefined) return { decision, ticketId: matched.id, waitedMs: Date.now() - startedAt }
    await sleep(3_000)
  }
  return { decision, ticketId: undefined, waitedMs: Date.now() - startedAt }
}

const refsOf = body => ({
  keys: body === null || typeof body !== 'object' ? [] : Object.keys(body),
  node: body?.node === undefined ? undefined : `${body.node.type}:${body.node.id}`,
  upstream: Array.isArray(body?.upstream) ? body.upstream.map(item => `${item.type}:${item.id}`) : undefined,
  downstream: Array.isArray(body?.downstream) ? body.downstream.map(item => `${item.type}:${item.id}`) : undefined,
  missing: Array.isArray(body?.missing) ? body.missing.map(item => item.type) : undefined,
  missingSegments: body?.missingSegments,
  degraded: body?.degraded,
})

const fiveKeys = ['node', 'upstream', 'downstream', 'missing', 'degraded']

async function main() {
  mkdirSync(OUT, { recursive: true })
  if (process.argv.includes('--fresh')) {
    await host.stopHost()
    await host.killOrphans()
    rmSync(HOME, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
    console.log(`== 重建隔离 home：${HOME}`)
  }

  host.prepareHome()
  await host.startHost()
  console.log(`== 宿主已起：${host.base}（focus=${focus}；token 只在启动日志里）`)

  const state = await host.api('/dsh-assistant/api/state')
  if (state.status !== 200 || state.body?.adapter !== 'dsh') throw new Error(`助手路由没通：${state.status}`)

  const subject = await panel('/orchestrator/api/subject')
  const subjectId = subject.body?.subjectId ?? subject.body?.binding?.subjectId
  const baselineTickets = await listTickets()
  const report = {
    generatedAt: iso(Date.now()),
    focus,
    port: PORT,
    profile: PROFILE,
    home: HOME,
    subject: { status: subject.status, subjectId },
    baselineTickets: baselineTickets.length,
    steps: {},
    notes: [],
    selfCheck: {},
  }
  console.log(`== subject=${subjectId ?? '未取到'} 起始工单=${baselineTickets.length}`)

  if (focus === 'whisper') {
    const finding = loadFinding()
    const proposed = await host.post('/dsh-assistant/api/whispers', { action: 'propose', input: finding })
    const whisperId = proposed.body?.item?.id
    if (proposed.status !== 200 || whisperId === undefined) throw new Error(`propose 失败：${proposed.status} ${JSON.stringify(proposed.body).slice(0, 300)}`)
    const version = proposed.body.item.version
    const idempotencyKey = `${whisperId}@v${version}`
    report.steps.propose = { status: proposed.status, id: whisperId, kind: proposed.body.item.kind, evidence: proposed.body.item.evidence.length }

    const accepted = await host.post('/dsh-assistant/api/whispers', { action: 'accept', id: whisperId, idempotencyKey })
    // 悄悄话的页面投影按白名单给字段，`triggerId` 是内部锚点：直接读存储拿事实。
    const readWhisper = () => {
      try {
        return JSON.parse(readFileSync(join(HOME, 'assistant', 'whispers.json'), 'utf8')).items.find(item => item.id === whisperId)
      } catch {
        return undefined
      }
    }
    const stored = readWhisper()
    const triggerId = stored?.triggerId
    report.steps.accept = { status: accepted.status, body: accepted.body, storedTriggerId: triggerId, storedStatus: stored?.status }
    console.log(`== accept：HTTP ${accepted.status} status=${accepted.body?.item?.status} triggerId=${triggerId ?? '缺'}`)

    // 重放：同键 accept；同 dedupeKey 直接再打一次 inputs（宿主判 duplicate）。
    const replay = await host.post('/dsh-assistant/api/whispers', { action: 'accept', id: whisperId, idempotencyKey })
    let probe
    if (triggerId !== undefined && subjectId !== undefined) {
      const dedupeKey = whisperTriggerId(whisperId, version)
      const requestBody = {
        subjectId,
        sourceId: 'local',
        externalEventId: dedupeKey,
        dedupeKey,
        layer: 'person',
        human: true,
        payload: { text: `${finding.title}\n\n${finding.body}` },
        provenance: { actor: 'assistant', note: 'personal-assistant:whisper' },
      }
      const submit = async () => {
        const response = await fetch(`${host.base}/orchestrator/api/inputs`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-orchestrator-request': '1', cookie: host.cookie },
          body: JSON.stringify(requestBody),
        })
        const body = await response.json().catch(() => null)
        return { status: response.status, body }
      }
      probe = { dedupeKey, requestBody, first: await submit(), second: await submit() }
    }
    const ticketsBeforeAccept = baselineTickets.length
    const resolved = await waitTicket(triggerId)
    const tickets = await listTickets()
    report.steps.replay = {
      accept: { status: replay.status, duplicate: replay.body?.duplicate, itemStatus: replay.body?.item?.status },
      probe,
    }
    report.steps.ticket = {
      triggerId,
      decision: resolved.decision === undefined ? undefined : {
        id: resolved.decision.id, kind: resolved.decision.kind, reasons: resolved.decision.reasons, triggerIds: resolved.decision.triggerIds,
      },
      ticketId: resolved.ticketId,
      ticketRow: tickets.find(item => item.id === resolved.ticketId),
      storedTicketId: readWhisper()?.ticketId,
      waitedMs: resolved.waitedMs,
      ticketsBeforeAccept,
      ticketsAfter: tickets.length,
    }
    // reconcile 是一趟轮询：工单先出来，悄悄话记录里的 ticketId 要下一趟才锚上。
    // 等 trace 的 downstream 真的出现 ticket 再落证据（最多 60 秒），别拿「刚派完那一刻」的追溯当结论。
    let trace = await host.api(`/dsh-assistant/api/trace?type=whisper&id=${whisperId}`)
    const traceDeadline = Date.now() + 60_000
    while (Date.now() < traceDeadline) {
      const refs = refsOf(trace.body).downstream ?? []
      if (refs.some(item => item.startsWith('ticket:'))) break
      await sleep(2_000)
      trace = await host.api(`/dsh-assistant/api/trace?type=whisper&id=${whisperId}`)
    }
    report.steps.trace = { status: trace.status, ...refsOf(trace.body) }
    console.log(`== 工单：${resolved.ticketId ?? '缺'}（${Math.round(resolved.waitedMs / 1000)}s）决策=${resolved.decision?.kind ?? '缺'} 工单数 ${ticketsBeforeAccept}→${tickets.length}`)

    report.selfCheck = {
      acceptHasTriggerId: typeof triggerId === 'string' && triggerId !== '',
      ticketCreated: resolved.ticketId !== undefined,
      replayDidNotAddTicket: tickets.length === ticketsBeforeAccept + 1,
      hostJudgedDuplicate: probe?.second?.body?.outcome === 'duplicate',
      traceFiveKeys: fiveKeys.every(key => report.steps.trace.keys.includes(key)),
      traceDownstreamHasTicket: (report.steps.trace.downstream ?? []).some(item => item.startsWith('ticket:')),
    }
  } else {
    const goal = await host.post('/dsh-assistant/api/goals', {
      action: 'upsert',
      input: { statement: 'E7 验收：目标到期也要落工单', successCriteria: ['工单出现'], estimateMinutes: 30 },
    })
    const goalId = goal.body?.item?.id
    if (goalId === undefined) throw new Error(`建目标失败：${JSON.stringify(goal.body).slice(0, 300)}`)
    const sessionId = await host.waitSessionId(30_000)
    const schedule = await host.post('/dsh-assistant/api/schedules', {
      action: 'upsert',
      input: {
        kind: 'routine',
        title: 'E7 目标检查',
        // 派工文本要具体到「动哪个文件、改什么」：Eval 对空泛的「检查进展」会判 ignore（run7 实测）。
        instruction: '把 E7 验收结论补进 docs/architecture.md 的派工一节：写明派工走本机受信输入 /orchestrator/api/inputs，并列出需要改的行。',
        timeZone: 'Asia/Shanghai',
        goalId,
        ...(sessionId === undefined ? {} : { adapter: { sessionId } }),
        rule: { type: 'at', at: iso(Date.now() + 15_000) },
      },
    })
    if (schedule.status !== 200) throw new Error(`建安排失败：${JSON.stringify(schedule.body).slice(0, 300)}`)
    const scheduleId = schedule.body.item.id
    report.steps.goal = { goalId, scheduleId, at: iso(Date.now() + 15_000) }
    console.log(`== 目标 ${goalId} / 安排 ${scheduleId}：15 秒后到点派工`)

    let dispatch
    const dispatchDeadline = Date.now() + 120_000
    while (Date.now() < dispatchDeadline) {
      const listed = await host.api('/dsh-assistant/api/state')
      const row = listed.body?.schedules?.find(item => item.id === scheduleId)
      if (row?.delivery?.triggerId !== undefined || row?.delivery?.status === 'blocked') {
        dispatch = { delivery: row.delivery, state: row.state }
        break
      }
      await sleep(2_000)
    }
    const triggerId = dispatch?.delivery?.triggerId
    report.steps.dispatch = dispatch
    console.log(`== 派工：triggerId=${triggerId ?? '缺'} delivery=${dispatch?.delivery?.status ?? '缺'}`)

    const resolved = await waitTicket(triggerId)
    const tickets = await listTickets()
    report.steps.ticket = {
      triggerId,
      decision: resolved.decision === undefined ? undefined : {
        id: resolved.decision.id, kind: resolved.decision.kind, reasons: resolved.decision.reasons, triggerIds: resolved.decision.triggerIds,
      },
      ticketId: resolved.ticketId,
      ticketRow: tickets.find(item => item.id === resolved.ticketId),
      waitedMs: resolved.waitedMs,
      ticketsAfter: tickets.length,
    }
    const trace = await host.api(`/dsh-assistant/api/trace?type=goal&id=${goalId}`)
    report.steps.trace = { status: trace.status, ...refsOf(trace.body) }
    console.log(`== 工单：${resolved.ticketId ?? '缺'}（${Math.round(resolved.waitedMs / 1000)}s）决策=${resolved.decision?.kind ?? '缺'} 工单数 ${baselineTickets.length}→${tickets.length}`)

    report.selfCheck = {
      dispatchUsedHostTriggerId: typeof triggerId === 'string' && /^[0-9a-f]{32}$/.test(triggerId),
      ticketCreated: resolved.ticketId !== undefined,
      traceFiveKeys: fiveKeys.every(key => report.steps.trace.keys.includes(key)),
      traceDownstreamHasTicket: (report.steps.trace.downstream ?? []).some(item => item.startsWith('ticket:')),
      traceUpstreamHasTrigger: (report.steps.trace.upstream ?? []).some(item => item === `trigger:${triggerId}`),
    }
  }

  const failed = Object.entries(report.selfCheck).filter(([, value]) => value !== true)
  report.verdict = failed.length === 0 ? 'pass' : 'unverified'
  if (failed.length > 0) report.notes.push(`未通过项：${failed.map(([key]) => key).join(', ')}`)
  report.hostLogTail = readFileSync(LOG, 'utf8').split('\n').slice(-30)
    .map(line => line.replace(/token=[\w.-]+/g, 'token=<redacted>'))
    .filter(line => line !== '')

  writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`)
  console.log(`== 判定：${report.verdict}；清单 ${REPORT}`)
  console.log(`== 自检 ${JSON.stringify(report.selfCheck)}`)
  if (failed.length > 0) process.exitCode = 2
}

main()
  .catch(error => {
    console.error(`!! E7 派工验收失败：${error?.stack ?? error}`)
    process.exitCode = 1
  })
  .finally(async () => {
    try {
      await host.stopHost()
    } catch (error) {
      console.error(`!! 收尾停宿主失败：${String(error?.message ?? error)}`)
    }
  })
