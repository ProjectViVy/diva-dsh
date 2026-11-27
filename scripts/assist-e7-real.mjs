// E7 真宿主验收跑批（3082）：跨会话续办 / 工单闭环 / 简报依据。
//
// 用法：
//   node scripts/assist-e7-real.mjs --token=<面板 token>   # 或等 launcher 写日志后省略 token
//   node scripts/assist-e7-real.mjs --focus=goal|whisper|digest|all
//
// 规矩：
// 1. 仅在用户明确授权后执行；只读写 HTTP，不起停进程、不改配置。只创建 E7 验收样本，不接受既有建议。
//    结束后取消测试安排、暂停测试目标（目标服务没有 cancel）；accepted 建议和工单保留作证据。
//    triggerId 为内部锚点，仅只读当前 DSH_HOME 下本轮样本记录，不改存储、不放宽产品投影。
// 2. 每一步都记 HTTP 状态与关键字段；失败不抛成空结论，写进 `steps[].ok=false` 再继续下一步。
// 3. 优先 DIVA_E7_TOKEN，其次 --token；否则从最新 dev/launcher 日志最后一条地址读取。登录失败即停止，不重启。
// 4. 输出 `.artifacts/assist-epic/e7-real.json`；不打印 token。

import { readFileSync, existsSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'

const ROOT = process.cwd()
const ARTIFACTS = join(ROOT, '.artifacts')
const OUT = join(ARTIFACTS, 'assist-epic', 'e7-real.json')
const BASE = (process.argv.find(item => item.startsWith('--base=')) ?? '--base=http://127.0.0.1:3082').split('=')[1]
const FOCUS = (process.argv.find(item => item.startsWith('--focus=')) ?? '--focus=all').split('=')[1]
const EVAL_WAIT_MS = Number((process.argv.find(item => item.startsWith('--eval-wait=')) ?? '--eval-wait=180000').split('=')[1])

const steps = []
const cleanupRecords = []
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const nowIso = () => new Date().toISOString()
const at = ms => new Date(Date.now() + ms).toISOString()

/** 从最新 launcher 日志里取「最后一条」dsh web 行——旧 token 会 401。 */
function tokenFromLogs() {
  if (process.env.DIVA_E7_TOKEN) return process.env.DIVA_E7_TOKEN
  const explicit = process.argv.find(item => item.startsWith('--token='))
  if (explicit !== undefined) return explicit.slice('--token='.length)
  const dir = ARTIFACTS
  if (!existsSync(dir)) return undefined
  const files = readdirSync(dir).filter(name => /^(?:vivy-dsh-.*|.*dev.*)\.log$/.test(name))
  const newest = files
    .map(name => ({ name, at: statSafe(join(dir, name)) ?? 0 }))
    .sort((left, right) => left.at - right.at)
    .pop()
  if (newest === undefined) return undefined
  const text = readFileSync(join(dir, newest.name), 'utf8')
  const matches = [...text.matchAll(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=([\w.-]+))/g)]
  return matches.length === 0 ? undefined : matches[matches.length - 1][2]
}

function statSafe(file) {
  try {
    return statSync(file).mtimeMs
  } catch {
    return undefined
  }
}

let cookie = ''

async function login(token) {
  const response = await fetch(`${BASE}/?token=${encodeURIComponent(token)}`, { redirect: 'manual' })
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : []
  const joined = cookies.map(part => part.split(';')[0]).join('; ')
  if (joined === '') throw new Error(`登录失败：HTTP ${response.status} 没有 Set-Cookie`)
  cookie = joined
  return { status: response.status, cookieCount: cookies.length }
}

/** 调面板 API（同源 + 会话 cookie）。 */
async function api(path, init = {}) {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    signal: AbortSignal.timeout(300_000),
    headers: {
      accept: 'application/json',
      ...(cookie === '' ? {} : { cookie }),
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(init.headers ?? {}),
    },
  })
  const text = await response.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    body = { raw: text.slice(0, 300) }
  }
  return { status: response.status, body }
}

/** Superagent 管理面需要同源标记。 */
const panel = (path, init = {}) => api(path, { ...init, headers: { 'x-orchestrator-request': '1', ...(init.headers ?? {}) } })

function record(step, result, extra = {}) {
  const entry = { step, ok: result?.ok === true, at: nowIso(), ...extra, result }
  steps.push(entry)
  const flag = entry.ok === true ? 'PASS' : 'FAIL'
  console.log(`[${flag}] ${step}${extra.note === undefined ? '' : ` — ${extra.note}`}`)
  return entry
}

async function listTickets() {
  const rows = new Map()
  for (const state of ['open', 'ended']) {
    const listed = await panel('/orchestrator/api/tickets?limit=1000&state=' + state)
    if (listed.status !== 200 || !Array.isArray(listed.body?.items)) {
      throw new Error(`读取工单失败：HTTP ${listed.status}，不能当成空列表`)
    }
    for (const row of listed.body.items) rows.set(row.id, row)
  }
  return [...rows.values()]
}

function storedWhisper(id) {
  const root = process.env.DSH_HOME ?? join(ARTIFACTS, 'dsh-home')
  const stored = JSON.parse(readFileSync(join(root, 'assistant', 'whispers.json'), 'utf8'))
  return (Array.isArray(stored) ? stored : stored.items ?? []).find(row => row.id === id)
}

async function waitTicketFor(triggerId, timeoutMs = EVAL_WAIT_MS) {
  const startedAt = Date.now()
  let decision
  while (Date.now() - startedAt < timeoutMs) {
    const decisions = await panel('/orchestrator/api/decisions?limit=200')
    if (decisions.status !== 200 || !Array.isArray(decisions.body?.items)) throw new Error(`读取决策失败：HTTP ${decisions.status}`)
    const items = decisions.body.items
    decision = items.find(item => Array.isArray(item.triggerIds) && item.triggerIds.includes(triggerId)) ?? decision
    if (decision?.ticketId !== undefined) return { ticketId: decision.ticketId, decision, waitedMs: Date.now() - startedAt }
    const tickets = await listTickets()
    for (const row of tickets) {
      const detail = await panel('/orchestrator/api/tickets/' + encodeURIComponent(row.id))
      if (detail.status !== 200) throw new Error('读取工单详情失败：HTTP ' + detail.status)
      if (detail.body?.inputs?.some(item => item.triggerId === triggerId)) {
        return { ticketId: row.id, decision, match: 'ticket_input', waitedMs: Date.now() - startedAt }
      }
    }
    await sleep(3_000)
  }
  return { ticketId: undefined, decision, waitedMs: Date.now() - startedAt }
}

const refsOf = body => ({
  keys: body !== null && typeof body === 'object' ? Object.keys(body) : [],
  node: body?.node === undefined ? undefined : `${body.node.type}:${body.node.id}`,
  upstream: Array.isArray(body?.upstream) ? body.upstream.map(item => `${item.type}:${item.id}`) : undefined,
  downstream: Array.isArray(body?.downstream) ? body.downstream.map(item => `${item.type}:${item.id}`) : undefined,
  missing: Array.isArray(body?.missing) ? body.missing.map(item => `${item.type}:${item.id}`) : undefined,
  degraded: body?.degraded,
})

// ── 场景 1：跨会话续办（目标 + 安排 + 改期后旧唤醒不生效）────────────────────
async function runGoal() {
  const state0 = await api('/dsh-assistant/api/state')
  record('1a 宿主装配（/dsh-assistant/api/state）', state0.body, {
    note: `HTTP ${state0.status} adapter=${state0.body?.adapter} goals=${state0.body?.goals?.length} schedules=${state0.body?.schedules?.length} whispers=${state0.body?.whispers?.length}`,
    ok: state0.status === 200 && state0.body?.ok === true,
  })

  const created = await api('/dsh-assistant/api/goals', {
    method: 'POST',
    body: JSON.stringify({
      action: 'upsert',
      input: {
        statement: 'E7 验收：只读核对架构文档端口示例',
        successCriteria: ['返回端口示例的只读核对报告，不修改任何文件'],
        dueAt: at(3 * 24 * 3600_000),
      },
    }),
  })
  const goal = created.body?.item
  if (goal?.id) cleanupRecords.push({path:'/dsh-assistant/api/goals',action:'pause',id:goal.id})
  record('1b 建目标（原话不改写）', created.body, {
    note: `HTTP ${created.status} ${goal?.id} status=${goal?.status}`,
    ok: created.status === 200 && created.body?.ok === true && goal?.statement === 'E7 验收：只读核对架构文档端口示例',
  })
  if (goal === undefined) return

  const firstAt = at(60 * 60_000)
  const scheduled = await api('/dsh-assistant/api/schedules', {
    method: 'POST',
    body: JSON.stringify({
      action: 'upsert',
      input: {
        kind: 'reminder',
        title: 'E7 验收：核对端口示例',
        instruction: '仅只读核对 docs/architecture.md 里的端口示例，返回报告；禁止修改文件或配置、禁止重启服务、禁止联网。',
        timeZone: 'Asia/Shanghai',
        rule: { type: 'at', at: firstAt },
        goalId: goal.id,
      },
    }),
  })
  const schedule = scheduled.body?.item
  if (schedule?.id) cleanupRecords.unshift({path:'/dsh-assistant/api/schedules',action:'cancel',id:schedule.id})
  record('1c 建安排并挂目标', scheduled.body, {
    note: `HTTP ${scheduled.status} ${schedule?.id} version=${schedule?.version} nextRunAt=${schedule?.nextRunAt}`,
    ok: scheduled.status === 200 && schedule?.goalId === goal.id,
  })
  if (schedule === undefined) return

  // 改期：同 id + expectedVersion → version+1，旧槽位必须不生效。
  const movedAt = at(2 * 60 * 60_000)
  const moved = await api('/dsh-assistant/api/schedules', {
    method: 'POST',
    body: JSON.stringify({
      action: 'upsert',
      input: {
        id: schedule.id,
        expectedVersion: schedule.version,
        kind: 'reminder',
        title: 'E7 验收：核对端口示例',
        instruction: '仅只读核对 docs/architecture.md 里的端口示例，返回报告；禁止修改文件或配置、禁止重启服务、禁止联网。',
        timeZone: 'Asia/Shanghai',
        rule: { type: 'at', at: movedAt },
        goalId: goal.id,
      },
    }),
  })
  const movedItem = moved.body?.item
  record('1d 改期（version+1）', moved.body, {
    note: `HTTP ${moved.status} version ${schedule.version}→${movedItem?.version} nextRunAt=${movedItem?.nextRunAt}`,
    ok: moved.status === 200 && movedItem?.version === schedule.version + 1,
  })

  const oldSlot = `${schedule.id}@${schedule.version}#${schedule.nextRunAt}`
  const replay = await api('/dsh-assistant/api/schedules', {
    method: 'POST',
    body: JSON.stringify({ action: 'resolveDue', slot: oldSlot }),
  })
  record('1e 重放旧唤醒被拒（409 version_conflict）', replay.body, {
    note: `slot=${oldSlot} HTTP ${replay.status} code=${replay.body?.code}`,
    ok: replay.status === 409 && replay.body?.code === 'version_conflict',
  })

  // 这里只校验状态投影；测试槽位远于验收窗口，最后取消，避免意外触发真实任务。
  const state1 = await api('/dsh-assistant/api/state')
  const goalRow = (state1.body?.goals ?? []).find(item => item.id === goal.id)
  const scheduleRow = (state1.body?.schedules ?? []).find(item => item.id === schedule.id)
  record('1f 页面投影（目标 + 安排各一行）', state1.body, {
    note: `goal.status=${goalRow?.status} schedule.state=${scheduleRow?.state} nextRunAt=${scheduleRow?.nextRunAt}`,
    ok: goalRow !== undefined && scheduleRow !== undefined && goalRow.status === 'active',
  })

  const trace = await api(`/dsh-assistant/api/trace?type=schedule&id=${encodeURIComponent(schedule.id)}`)
  const refs = refsOf(trace.body)
  record('1g 追溯（五键齐全）', trace.body, {
    note: `HTTP ${trace.status} keys=${refs.keys.length} upstream=${JSON.stringify(refs.upstream)} degraded=${refs.degraded}`,
    ok: trace.status === 200 && ['node', 'upstream', 'downstream', 'missing', 'degraded'].every(key => key in (trace.body ?? {})),
  })

  return { goalId: goal.id, scheduleId: schedule.id, firstAt, movedAt }
}

// ── 场景 2：悄悄话 → 接受 → 真工单；重放不新增 ───────────────────────────────
async function runWhisper() {
  const proposed = await api('/dsh-assistant/api/whispers', {
    method: 'POST',
    body: JSON.stringify({
      action: 'propose',
      input: {
        kind: 'finding',
        title: 'E7 验收：只读核对架构文档端口示例',
        body: '请仅只读核对当前工作区 docs/architecture.md 里的端口示例，与启动脚本对照，返回报告。不预设文档有错。禁止修改任何文件、配置，禁止重启服务、禁止联网。本项是用户已明确授权的一次限定验收任务。',
        dedupeKey: `e7:real:${Date.now()}`,
        evidence: [
          { sourceType: 'user', ref: 'note:e7-real-1', at: nowIso(), quote: '用户授权 E7 限定只读核对，不改文件，不重启' },
        ],
      },
    }),
  })
  const whisper = proposed.body?.item
  record('2a propose（带证据）', proposed.body, {
    note: `HTTP ${proposed.status} ${whisper?.id} evidence=${whisper?.evidence?.length}`,
    ok: proposed.status === 200 && proposed.body?.ok === true,
  })
  if (whisper === undefined) return

  const baselineTickets = await listTickets()
  const before = baselineTickets.length
  const idempotencyKey = `e7-real-accept-${Date.now()}`
  const accepted = await api('/dsh-assistant/api/whispers', {
    method: 'POST',
    body: JSON.stringify({ action: 'accept', id: whisper.id, idempotencyKey }),
  })
  const item = accepted.body?.item
  const triggerId = accepted.body?.triggerId ?? item?.triggerId ?? item?.dispatch?.triggerId ?? item?.delivery?.triggerId ?? storedWhisper(whisper.id)?.triggerId
  record('2b accept（派工受理）', accepted.body, {
    note: `HTTP ${accepted.status} status=${item?.status} triggerId=${triggerId} duplicate=${accepted.body?.duplicate}`,
    ok: accepted.status === 200 && item?.status === 'accepted' && typeof triggerId === 'string',
  })

  const waited = triggerId === undefined ? { ticketId: undefined } : await waitTicketFor(triggerId)
  const after = (await listTickets()).length
  record('2c 真工单落地（闭环）', { ok: waited.ticketId !== undefined }, {
    note: `triggerId=${triggerId} ticketId=${waited.ticketId} waitedMs=${waited.waitedMs} 工单数 ${before}→${after}`,
    ok: waited.ticketId !== undefined && !baselineTickets.some(row => row.id === waited.ticketId)
      && (await listTickets()).some(row => row.id === waited.ticketId),
  })

  const replay = await api('/dsh-assistant/api/whispers', {
    method: 'POST',
    body: JSON.stringify({ action: 'accept', id: whisper.id, idempotencyKey }),
  })
  const replayTickets = (await listTickets()).length
  record('2d 重复接受不新增工单', replay.body, {
    note: `HTTP ${replay.status} duplicate=${replay.body?.duplicate} 工单数 ${after}→${replayTickets}`,
    ok: replay.status === 200 && replay.body?.duplicate === true
      && (replay.body?.triggerId ?? replay.body?.item?.triggerId ?? replay.body?.item?.dispatch?.triggerId ?? storedWhisper(whisper.id)?.triggerId) === triggerId
      && (await listTickets()).filter(row => row.id === waited.ticketId).length === 1,
  })

  let trace
  let refs
  const traceDeadline = Date.now() + 45_000
  do {
    trace = await api(`/dsh-assistant/api/trace?type=whisper&id=${encodeURIComponent(whisper.id)}`)
    refs = refsOf(trace.body)
    if (trace.status !== 200 || (refs.downstream ?? []).includes('ticket:' + waited.ticketId)) break
    await sleep(3_000)
  } while (Date.now() < traceDeadline)
  record('2e 追溯指向工单（五键 + downstream ticket）', trace.body, {
    note: `keys=${refs.keys.length} upstream=${JSON.stringify(refs.upstream)} downstream=${JSON.stringify(refs.downstream)}`,
    ok: trace.status === 200
      && ['node', 'upstream', 'downstream', 'missing', 'degraded'].every(key => key in (trace.body ?? {}))
      && (refs.downstream ?? []).includes('ticket:' + waited.ticketId),
  })

  const refused = await api('/dsh-assistant/api/whispers', {
    method: 'POST',
    body: JSON.stringify({ action: 'ignore', id: whisper.id, idempotencyKey: `e7-real-ignore-${Date.now()}`, scope: 'always' }),
  })
  record('2f accepted 后不能再忽略（动作矩阵）', refused.body, {
    note: `HTTP ${refused.status} code=${refused.body?.code}`,
    ok: refused.status === 409 && refused.body?.code === 'version_conflict',
  })

  return { whisperId: whisper.id, triggerId, ticketId: waited.ticketId }
}

// ── 场景 3：真模型简报（Today 依据 + 空态统计）──────────────────────────────
async function runDigest() {
  const config = await api('/dsh-daily/api/config')
  const date = new Intl.DateTimeFormat('en-CA', {timeZone:config.body?.config?.timeZone ?? 'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  const todayPath = '/dsh-daily/api/today?date=' + date
  const before = await api(todayPath)
  if (before.status !== 200) throw new Error('读取 Today 失败：HTTP ' + before.status)
  const ran = await api('/dsh-daily/api/run', { method: 'POST', body: JSON.stringify({ kind: 'digest' }) })
  record('3a 触发简报', ran.body, { note: `HTTP ${ran.status}`, ok: ran.status === 200 && ran.body?.ok === true })
  if (ran.status !== 200 || ran.body?.ok !== true) return { failed: true, response: ran.body }

  const startedAt = Date.now()
  let today = before
  let changed = false
  while (Date.now() - startedAt < 240_000) {
    await sleep(5_000)
    today = await api(todayPath)
    if (today.status !== 200) throw new Error('读取 Today 失败：HTTP ' + today.status)
    const generatedAt = today.body?.brief?.digestRanAt
    const beforeAt = before.body?.brief?.digestRanAt
    if (typeof generatedAt === 'string' && generatedAt !== beforeAt) {
      changed = true
      break
    }
  }
  const brief = today.body?.brief ?? today.body
  const digestStats = brief?.digestStats ?? brief?.stats
  const items = Array.isArray(brief?.digest) ? brief.digest : []
  const withBasis = items.filter(item => item?.basis && typeof item.basis.kind === 'string' && item.basis.kind.length > 0)
  const warnings = Array.isArray(brief?.warnings) ? brief.warnings : []
  record('3b 简报产出与依据', today.body, {
    note: `changed=${changed} items=${items.length} withBasis=${withBasis.length} digestStats=${JSON.stringify(digestStats)} warnings=${warnings.length}`,
    ok: changed && items.length > 0 && withBasis.length === items.length
      && Number.isFinite(digestStats?.mail) && Number.isFinite(digestStats?.web) && Array.isArray(digestStats?.topics),
  })
  record('3c warnings 字段可读（不代表制造来源失败验收）', { ok: true }, {
    note: warnings.length === 0 ? '本轮没有来源失败，未制造失败（不伪造）' : JSON.stringify(warnings).slice(0, 200),
    ok: true,
  })
  return { digestStats, items: items.length, withBasis: withBasis.length, warnings }
}

async function main() {
  if (!['all','goal','whisper','digest'].includes(FOCUS)) throw new Error('未知 focus，拒绝产生空跑 pass')
  const token = tokenFromLogs()
  if (token === undefined) {
    console.error('没有当前宿主 token：请提供现有终端中的面板地址，通过 DIVA_E7_TOKEN 或 --token= 传入；不要为验收重启宿主。')
    process.exit(2)
  }
  const logged = await login(token)
  console.log(`== base=${BASE} 登录 HTTP ${logged.status}`)

  const summary = {}
  try {
    if (FOCUS === 'all' || FOCUS === 'goal') summary.goal = await runGoal()
    if (FOCUS === 'all' || FOCUS === 'whisper') summary.whisper = await runWhisper()
    if (FOCUS === 'all' || FOCUS === 'digest') summary.digest = await runDigest()
  } catch (error) {
    record('验收异常', {ok:false}, {ok:false, note:String(error.message)})
  } finally {
    for (const cmd of cleanupRecords) {
      try {
        const r = await api(cmd.path, {method:'POST',body:JSON.stringify({action:cmd.action,id:cmd.id})})
        record('清理验收数据 ' + cmd.action, r.body, {ok:r.status===200 && r.body?.ok===true, note:cmd.id})
      } catch (error) {
        record('清理验收数据失败', {ok:false}, {ok:false,note:cmd.id + ': ' + error.message})
      }
    }
  }

  const failed = steps.filter(step => step.ok !== true)
  const verdict = failed.length === 0 && steps.length > 0 ? 'pass' : 'partial'
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, `${JSON.stringify({ generatedAt: nowIso(), base: BASE, focus: FOCUS, verdict, summary, steps }, null, 2)}\n`, 'utf8')
  console.log(`\n== verdict=${verdict} steps=${steps.length} failed=${failed.length}`)
  console.log(`== 清单 ${OUT}`)
  for (const step of failed) console.log(`   FAIL ${step.step}`)
  process.exit(verdict === 'pass' ? 0 : 1)
}

await main()
