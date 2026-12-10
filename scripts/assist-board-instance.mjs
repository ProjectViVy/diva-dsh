#!/usr/bin/env node
/**
 * 个人助手看板实例（给视觉验收用）：隔离 profile + 独立 home + 独立端口，播种一份可看的样本数据，
 * 起好后**保持运行**，把带 token 的地址打印出来。
 *
 * 与 `assist-e7-rehearsal.mjs` 的分工：
 * - 那个脚本是**一次性取证**，跑完就杀；
 * - 这个脚本是**常驻看板**，样本数据用 HTTP + 存储注入播种，脚本可重放（`--fresh` 重建）。
 *
 * 两条隔离手段（只在本脚本里，不代表真宿主行为）：
 * 1. 强杀后清 `<home>/state/<profile>.lock`：superagent 用 proper-lockfile（stale 30s），`taskkill /F`
 *    不走清理；真宿主是 `npm run stop` 优雅退出，不需要人工删锁。
 * 2. 播种「被 reconcile 改掉」的样本时直接写 `$DSH_HOME/assistant/*.json`（文档里会注明哪些是注入的）。
 *
 * 用法：
 *   node scripts/assist-board-instance.mjs            # 复用现有 home（数据在就只重启）
 *   node scripts/assist-board-instance.mjs --fresh    # 重建 home 并重新播种
 *   node scripts/assist-board-instance.mjs --stop     # 停掉并清锁（视觉验收之后用）
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

import { createIsolatedHost } from './lib/isolated-host.mjs'

const ROOT = process.cwd()
const PORT = 3097
const PROFILE = 'assist-board'
const HOME = join(ROOT, '.artifacts', 'dsh-board-home')
const SOURCE_HOME = process.env.DSH_HOME_REAL ?? join(ROOT, '.artifacts', 'dsh-home')
const SOURCE_PROFILE = join(SOURCE_HOME, 'profiles', 'superagent-local')
const PROFILE_DIR = join(HOME, 'profiles', PROFILE)
const OUT = join(ROOT, '.artifacts', 'assist-epic')
const LOG = join(OUT, 'board-host.log')
const PID_FILE = join(OUT, 'board-host.pid')
const MANIFEST = join(OUT, 'board-manifest.json')
const PLUGIN = join(ROOT, 'plugins', 'dsh-assistant')
const ASSISTANT = join(HOME, 'assistant')

const fresh = process.argv.includes('--fresh')
const stopping = process.argv.includes('--stop')
const iso = ms => new Date(ms).toISOString()
const sleepMs = sleep

/* ───────────────────────────── 隔离实例（与派工验收共用一份实现） ───────────────────────────── */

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
  assistantConfig: ASSISTANT,
})
const { base, prepareHome, writeConfig, startHost, stopHost, killOrphans, api, post } = host
const { readSessionId, waitSessionId } = host

/** 目标播种与动作都走契约 §8 的信封。 */
const goalsApi = body => post('/dsh-assistant/api/goals', body)
const schedules = body => post('/dsh-assistant/api/schedules', body)
const whispersApi = body => post('/dsh-assistant/api/whispers', body)

/* ───────────────────────────── 存储注入（文档化） ───────────────────────────── */

function readStore(file) {
  const path = join(ASSISTANT, file)
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { schema: 1, items: [] }
}

function writeStore(file, document) {
  mkdirSync(ASSISTANT, { recursive: true })
  writeFileSync(join(ASSISTANT, file), `${JSON.stringify(document, null, 2)}\n`)
}

/** 注入/更新一条记录（按 id）。 */
function upsertStore(file, record) {
  const document = readStore(file)
  const index = document.items.findIndex(item => item.id === record.id)
  if (index === -1) document.items.push(record)
  else document.items[index] = record
  writeStore(file, document)
  return record
}

/* ───────────────────────────── 播种 ───────────────────────────── */

/** sessionId 拿到就显式指定；拿不到就不带，服务端按页面路径回落主会话（e7 段 1 验过）。 */
const adapterOf = sessionId => (sessionId === undefined ? {} : { sessionId })

const seeded = []

async function seed() {
  const sessionId = readSessionId()
  console.log(`== 播种开始（主会话 ${sessionId ?? '未找到'}）`)
  const now = Date.now()

  // 1) 目标 A：active，3 条成功条件。
  const goalA = await goalsApi({
    action: 'upsert',
    input: {
      statement: '周五前把评审材料准备好',
      successCriteria: ['评审大纲写完', '关键数据补到最新', '评审会时间已确认'],
      dueAt: iso(now + 3 * 86_400_000),
      estimateMinutes: 90,
    },
  })
  seeded.push({ what: '目标 A（active，3 条成功条件）', id: goalA.body?.item?.id, via: 'POST /api/goals' })

  // 2) 目标 B：先建再暂停（blockedReason 用注入补历史，见 phase2）。
  const goalB = await goalsApi({
    action: 'upsert',
    input: { statement: '把 B 站的收藏整理成清单', successCriteria: ['清单导出', '重复项合并'] },
  })
  const goalBId = goalB.body?.item?.id
  if (goalBId !== undefined) {
    await goalsApi({ action: 'pause', id: goalBId, expectedVersion: goalB.body.version })
    seeded.push({ what: '目标 B（paused）', id: goalBId, via: 'POST /api/goals + pause' })
  }

  // 3) 安排：未来一条（scheduled）。
  const future = await schedules({
    action: 'upsert',
    input: {
      kind: 'routine', title: '周四晚整理评审材料', instruction: '把评审大纲的第一版写出来',
      timeZone: 'Asia/Shanghai', rule: { type: 'at', at: iso(now + 6 * 3_600_000) }, adapter: adapterOf(sessionId),
    },
  })
  seeded.push({ what: '安排（scheduled，6 小时后）', id: future.body?.item?.id, via: 'POST /api/schedules' })

  // 4) 安排：建好就暂停（paused）。
  const toPause = await schedules({
    action: 'upsert',
    input: {
      kind: 'routine', title: '每天早上的材料检查', instruction: '看一遍材料齐不齐',
      timeZone: 'Asia/Shanghai', rule: { type: 'every', seconds: 86_400 }, adapter: adapterOf(sessionId),
    },
  })
  const pauseId = toPause.body?.item?.id
  if (pauseId !== undefined) {
    await schedules({ action: 'pause', id: pauseId, expectedVersion: toPause.body.version })
    seeded.push({ what: '安排（paused）', id: pauseId, via: 'POST /api/schedules + pause' })
  }

  // 5) 提醒：真到点投递一次（页面能看见「已投递」的 delivery）。
  const reminder = await schedules({
    action: 'upsert',
    input: {
      kind: 'reminder', title: '到点提醒：把评审会约上', instruction: '现在去约评审会时间',
      timeZone: 'Asia/Shanghai', rule: { type: 'at', at: iso(now + 20_000) }, adapter: adapterOf(sessionId),
    },
  })
  seeded.push({ what: '提醒（20 秒后真投递）', id: reminder.body?.item?.id, via: 'POST /api/schedules' })

  // 6) 安排：到点派工，给「追溯」页一条能点开的链条（真实 ticket/decision）。
  const dispatched = await schedules({
    action: 'upsert',
    input: {
      kind: 'routine', title: '检查：评审材料还缺什么', instruction: '看看评审材料还缺哪些，给出一句结论',
      timeZone: 'Asia/Shanghai', rule: { type: 'at', at: iso(now + 30_000) }, adapter: adapterOf(sessionId),
    },
  })
  seeded.push({ what: '安排（30 秒后派工，供追溯）', id: dispatched.body?.item?.id, via: 'POST /api/schedules' })

  // 7) 悄悄话：new + 3 条 evidence。
  const whisper = await whispersApi({
    action: 'propose',
    input: {
      // 服务端的 kind 词表是 finding / suggestion / capability（契约 §6）。
      kind: 'finding',
      title: '评审材料里有两处引用需要换来源',
      body: '第 2 页引用的那份数据是去年的，建议换成上周的版本；第 5 页的图注里链接失效了。',
      evidence: [
        { sourceType: 'gmail', ref: 'thread:19a1c2', quote: '请把第 2 页的数据换成本周的', at: iso(now - 5_400_000) },
        { sourceType: 'calendar', ref: 'event:review-2026-11-27', quote: '评审会 11/27 15:00', at: iso(now - 3_600_000) },
        // sourceType 词表冻结：gmail / calendar / goal / schedule / ticket / user。
        { sourceType: 'user', ref: 'drive:review-draft-v3', quote: '图注链接已失效', at: iso(now - 1_800_000) },
      ],
      dedupeKey: 'board:whisper:evidence',
      // action.kind 词表冻结：create_ticket / create_goal / create_schedule / propose_capability。
      action: { kind: 'create_schedule', payload: { title: '把评审会约上' } },
    },
  })
  seeded.push({ what: '悄悄话（new，3 条 evidence）', id: whisper.body?.item?.id, via: 'POST /api/whispers propose' })

  return { sessionId, goalA: goalA.body?.item?.id, goalB: goalBId, reminderAt: iso(now + 20_000) }
}

/**
 * 等引擎自己把「提醒投递」「派工」跑完（各 30 秒内），把它们变成看板上的成品数据。
 * @param {{reminderAt: string}} context 播种上下文。
 */
async function waitEngine(context) {
  const deadline = Date.now() + 90_000
  let reminderOk = false
  let dispatchedOk = false
  while (Date.now() < deadline) {
    const state = (await api('/dsh-assistant/api/state')).body
    const items = state.schedules ?? []
    const reminder = items.find(item => item.kind === 'reminder' && item.title.includes('到点提醒'))
    const dispatched = items.find(item => item.title.includes('还缺什么'))
    reminderOk = reminder?.delivery?.status === 'delivered'
    dispatchedOk = dispatched?.delivery?.triggerId !== undefined
    if (reminderOk && dispatchedOk) break
    await sleepMs(2_000)
  }
  console.log(`== 引擎跑完：提醒投递=${reminderOk} 派工=${dispatchedOk}（提醒定在 ${context.reminderAt}）`)
  return { reminderOk, dispatchedOk }
}

/**
 * 第二阶段注入（重启后生效）：这些样本**必须**写存储——服务没有「把状态改成 missed/blocked」的入口。
 * 每一条都在清单里标 `injected: true`，看板验收时能区分「引擎产生」与「播种注入」。
 */
function injectSamples(context) {
  const now = Date.now()
  const injected = []

  // 1) 一条已错过的安排：`at` 规则 + 过去时刻 + missedSlot（正是 markMissed 写出来的形状）。
  const missedSlot = iso(now - 26 * 3_600_000)
  const missed = upsertStore('schedules.json', {
    id: 'sch_board_missed01', version: 2, kind: 'routine', title: '周三的材料备份（已经错过）',
    instruction: '把材料备份到归档目录', timeZone: 'Asia/Shanghai',
    rule: { type: 'at', at: missedSlot }, status: 'active', nextRunAt: missedSlot, missedSlot,
    lastRun: { at: iso(now - 20 * 3_600_000), outcome: 'missed' },
    adapter: { kind: 'dsh', ...(context.sessionId === undefined ? {} : { sessionId: context.sessionId }) },
    consumedSlots: [], createdAt: iso(now - 30 * 3_600_000), updatedAt: iso(now - 20 * 3_600_000),
  })
  injected.push({ what: '安排（missed，带 missedSlot）', id: missed.id, injected: true })

  // 2) 一条「已到期、等待投递」：到期时刻在过去但还在漏投窗口内 → `overdue:true` + `state:'scheduled'`。
  //    pollMs 调大之后它不会在两拍内被消费掉，正好停在页面要显示的那个态。
  const overdue = upsertStore('schedules.json', {
    id: 'sch_board_overdue1', version: 1, kind: 'routine', title: '该在十分钟前开始的整理',
    instruction: '把待归档的材料过一遍', timeZone: 'Asia/Shanghai',
    rule: { type: 'at', at: iso(now - 10 * 60_000) }, status: 'active', nextRunAt: iso(now - 10 * 60_000),
    adapter: { kind: 'dsh', ...(context.sessionId === undefined ? {} : { sessionId: context.sessionId }) },
    consumedSlots: [], createdAt: iso(now - 20 * 60_000), updatedAt: iso(now - 20 * 60_000),
  })
  injected.push({ what: '安排（overdue：已到期，等待投递）', id: overdue.id, injected: true })

  // 3) 目标 B 的 blockedReason 历史（暂停态会保留原因，服务没有写入口）。
  const goals = readStore('goals.json')
  const goalB = goals.items.find(item => item.id === context.goalB)
  if (goalB !== undefined) {
    goalB.blockedReason = 'dependency_missing:orchestrator'
    goalB.history = [...(goalB.history ?? []), { at: iso(now - 2 * 3_600_000), note: '之前派工失败：orchestrator 不可用' }]
    writeStore('goals.json', goals)
    injected.push({ what: '目标 B（paused + blockedReason）', id: goalB.id, injected: true })
  }

  // 4) 一条 blocked 的悄悄话：原因写 `dependency_missing:orchestrator`（派工路径没起来时的真实取值）。
  const blockedWhisper = upsertStore('whispers.json', {
    id: 'wsp_board_blocked1', version: 1, kind: 'finding',
    title: '这封邮件看起来要你今天就回',
    body: '对方在邮件里说「今天下班前给我结论」，并附了一份对比表。',
    evidence: [{ sourceType: 'gmail', ref: 'thread:19a1f0', quote: '今天下班前给我结论', at: iso(now - 4_000_000) }],
    action: { kind: 'reply', payload: { thread: '19a1f0' } },
    status: 'blocked', blockedReason: 'dependency_missing:orchestrator',
    dedupeKey: 'board:whisper:blocked',
    createdAt: iso(now - 3_600_000), updatedAt: iso(now - 3_500_000),
    history: [{ at: iso(now - 3_500_000), note: '派工失败：orchestrator 不可用' }],
  })
  injected.push({ what: '悄悄话（blocked + dependency_missing:orchestrator）', id: blockedWhisper.id, injected: true })

  return injected
}

/* ───────────────────────────── 主流程 ───────────────────────────── */

async function main() {
  mkdirSync(OUT, { recursive: true })

  if (stopping) {
    await stopHost()
    console.log('== 已停（看板实例）')
    return
  }

  if (fresh) {
    console.log(`== 重建隔离 home：${HOME}`)
    await stopHost()
    // 上一次强杀可能留下还开着文件的宿主子进程：按 pid 文件清一次，删目录带重试。
    await killOrphans()
    rmSync(HOME, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
  prepareHome()
  console.log('== 起宿主（第一阶段：pollMs=5000，让引擎把提醒投递与派工跑完）')
  await startHost()

  const context = fresh || readStore('schedules.json').items.length === 0 ? await seed() : { sessionId: readSessionId(), goalA: undefined, goalB: undefined }
  if (fresh || readStore('schedules.json').items.length > 0) {
    const engine = await waitEngine(context).catch(error => ({ error: String(error.message) }))
    console.log(`== 引擎结果 ${JSON.stringify(engine)}`)
  }

  // 第二阶段：注入必须靠存储的样本 + 把 pollMs 调大，让「已到期」样本停在页面上。
  await stopHost()
  const injected = injectSamples(context)
  writeConfig(3_600_000)
  console.log('== 起宿主（第二阶段：pollMs=3600000，看板常驻）')
  const token = await startHost()
  const tokenUrl = token.startsWith('http') ? token : `${token}`

  // 终检：四个页面要读的数据都在。
  const state = (await api('/dsh-assistant/api/state')).body
  const goalList = (await api('/dsh-assistant/api/goals')).body
  const whisperList = (await api('/dsh-assistant/api/whispers')).body
  const traceId = state.schedules?.find(item => item.delivery?.triggerId !== undefined)?.id
  const trace = traceId === undefined ? undefined : (await api(`/dsh-assistant/api/trace?type=schedule&id=${traceId}`)).body

  const manifest = {
    port: PORT,
    home: HOME,
    profile: PROFILE,
    generatedAt: iso(Date.now()),
    seeded,
    injected,
    engine: { reminderDelivered: state.schedules?.some(item => item.delivery?.path === 'dsh'), dispatched: state.schedules?.some(item => item.delivery?.triggerId !== undefined) },
    counts: { schedules: state.schedules?.length, goals: goalList.goals?.length, whispers: whisperList.whispers?.length },
    trace: trace === undefined ? undefined : { type: 'schedule', id: traceId, degraded: trace.degraded, missing: trace.missing, ticket: trace.chain?.ticket?.id, decision: trace.chain?.decision?.id },
    volatile: [
      '提醒在播种后 20 秒由 DSH 原生投递：`delivery.path=dsh`。它是一次性的，投递完成后状态是 succeeded。',
      '派工那条安排 30 秒后走到 Superagent：`delivery.triggerId` + 追溯链。若 orchestrator 当时没起来，会如实记 blocked，追溯页显示「暂无/缺引用」。',
      '目标 A 的 reconcile 会推进 `nextCheckAt`、并把派工出来的安排挂进 `scheduleIds`——这些数字会随时间变化，不是数据坏了。',
      '「已到期，等待投递」那条（sch_board_overdue1）在 pollMs=3600000 下会一直停在这个态；调回 5000 它会被消费。',
      'missed 那条（sch_board_missed01）与 blocked 悄悄话是**存储注入**的样本（服务没有写入口），形状与引擎自己写出来的一致。',
      'token 只在启动日志与本次控制台输出里，不写进本清单，也不写进 docs。',
    ],
  }
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`)
  // 自检三条：bundle 没被跳过、dsh-daily 路由在、助手路由在。任何一条不过就直接失败，别让 owner 截空页面。
  // 日志是追加写的：只看本次启动之后那一段，别把上一个实例的报错算进来。
  const allLog = existsSync(LOG) ? readFileSync(LOG, 'utf8') : ''
  const hostLog = allLog.slice(Math.min(host.logOffset, allLog.length))
  const skipped = hostLog.split('\n').filter(line => line.includes('skipping profile bundle'))
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
  const daily = await api('/dsh-daily/api/today?date=' + today)
  const assistantState = await api('/dsh-assistant/api/state')
  const checks = {
    noSkippedBundles: skipped.length === 0,
    dailyRoute: daily.status,
    assistantRoute: { status: assistantState.status, adapter: assistantState.body?.adapter },
  }
  console.log(`== 自检：跳过 bundle=${skipped.length} 条；/dsh-daily/api/today=${daily.status}；/dsh-assistant/api/state=${assistantState.status} adapter=${assistantState.body?.adapter}`)
  if (skipped.length > 0) console.log(`!! 被跳过的 bundle：${skipped.map(line => line.trim()).slice(0, 6).join(' | ')}`)
  if (checks.noSkippedBundles !== true || daily.status !== 200 || assistantState.status !== 200 || assistantState.body?.adapter !== 'dsh') {
    throw new Error(`自检没过：${JSON.stringify(checks)}`)
  }
  manifest.selfCheck = checks

  console.log(`== 清单：${MANIFEST}`)
  console.log(`== 看板地址（含 token，只发给 owner）：${tokenUrl}`)
  console.log(`== 计数：schedules=${manifest.counts.schedules} goals=${manifest.counts.goals} whispers=${manifest.counts.whispers}`)
  console.log('== 看板保持运行（视觉验收完用 --stop 收掉）')
}

main().catch(error => {
  console.error(`!! 看板实例失败：${error?.stack ?? error}`)
  process.exitCode = 1
})










