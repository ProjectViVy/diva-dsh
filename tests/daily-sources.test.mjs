/* 个人助手的六路只读扫描（plugins/dsh-daily/sources.js）。
 *
 * 每条源都单独验两件事：**读到什么**，以及**读不到时说了什么**。后者比前者重要：
 * 401、库没建、文件还没写，这三种都不能被当成「0 条」——右栏会因此说「今天没事」。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import {
  parseTodolist,
  resolveRepoRoot,
  fetchTickets,
  readProposals,
  parseSchedule,
  readProjections,
  collect,
} from '../plugins/dsh-daily/sources.js'

const NOW = new Date('2026-11-23T02:00:00Z').getTime() /* 上海 10:00 */

function scene() {
  const root = mkdtempSync(join(tmpdir(), 'daily-sources-'))
  return root
}

async function withScene(run) {
  const root = scene()
  try {
    return await run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const TODOLIST = [
  '# 待办事项',
  '',
  '## NOW',
  '',
  '- [ ] **DV-ASSIST-001 个人助手闭环** `sev-P1`',
  '  状态: waiting-user（复研已交付）｜ owner: 本会话',
  '  目标: 把配置面板与每日扫描接上',
  '  开始: 2026-11-23 16:41',
  '- [x] **DV-OLD-002 已经做完的**',
  '  状态: done',
  '- [ ] **DV-UI-022 某个界面活**',
  '  状态: doing',
  '  子项不是条目：- [ ] 嵌套',
  '',
  '## 活跃',
  '',
  '- [ ] **DV-LATER-003 不在 NOW 块里**',
  '  状态: waiting-user',
].join('\n')

test('TODOLIST：只收 NOW 块里未完成的粗体条目，带上状态与证据行号', () => {
  const items = parseTodolist(TODOLIST)
  assert.deepEqual(items.map((item) => item.key), ['todolist:DV-ASSIST-001', 'todolist:DV-UI-022'])
  const first = items[0]
  assert.equal(first.severity, 'high')
  assert.equal(first.source.type, 'todolist')
  assert.equal(first.source.id, 'DV-ASSIST-001')
  assert.match(first.why, /把配置面板/)
  assert.match(first.evidence, /^TODOLIST\.md:5$/)
  const second = items[1]
  assert.equal(second.severity, 'normal')
  assert.equal(second.why, '状态：doing')
})

test('TODOLIST：状态写着 done 的即使复选框没勾也不收；没有 NOW 块返回空', () => {
  const items = parseTodolist('# 待办\n\n## NOW\n\n- [ ] **DV-X-001 假装没做完**\n  状态: done\n\n## 活跃\n')
  assert.deepEqual(items, [])
  assert.deepEqual(parseTodolist('# 别的文件\n'), [])
})

test('根目录：配置优先，其次才轮到 cwd 与 DSH_HOME 的上两级', () => {
  const root = mkdtempSync(join(tmpdir(), 'daily-repo-'))
  try {
    const repo = join(root, 'repo')
    mkdirSync(repo, { recursive: true })
    writeFileSync(join(repo, 'TODOLIST.md'), '# x\n', 'utf8')
    assert.equal(resolveRepoRoot({ root, configured: repo }), repo)
    const missing = join(root, 'nope')
    assert.equal(resolveRepoRoot({ root, configured: missing, cwd: missing, env: {} }), null)
    assert.equal(resolveRepoRoot({ root, configured: '', cwd: repo, env: {} }), repo)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('工单：向宿主自己要 person 阶段的单子，带闸门头；非 200 / 抛错都要说清楚', async () => {
  const asked = []
  const fetchImpl = async (url, init) => {
    asked.push({ url, init })
    return {
      ok: true,
      status: 200,
      json: async () => ({ items: [{ id: 'c0ffee', title: '等你选一个方案', summary: '两个方案都行', updatedAt: '2026-11-23T01:00:00.000Z' }] }),
    }
  }
  const { items, warnings } = await fetchTickets({ origin: 'http://127.0.0.1:3082', fetchImpl })
  assert.equal(asked[0].url, 'http://127.0.0.1:3082/orchestrator/api/tickets?state=person&limit=100')
  assert.equal(asked[0].init.headers['x-orchestrator-request'], '1')
  assert.deepEqual(warnings, [])
  assert.equal(items[0].key, 'ticket:c0ffee')
  assert.equal(items[0].severity, 'high')
  assert.equal(items[0].source.id, 'c0ffee')

  const denied = await fetchTickets({ origin: 'http://127.0.0.1:3082', fetchImpl: async () => ({ ok: false, status: 403 }) })
  assert.deepEqual(denied.items, [])
  assert.match(denied.warnings[0].reason, /403/)

  const broken = await fetchTickets({ origin: 'http://127.0.0.1:3082', fetchImpl: async () => { throw new Error('ECONNREFUSED') } })
  assert.match(broken.warnings[0].reason, /ECONNREFUSED/)

  const noOrigin = await fetchTickets({ origin: null, fetchImpl })
  assert.match(noOrigin.warnings[0].reason, /origin/)
})

test('提案：取每个提案的最新版本，只看 proposed/validated；库不存在要单独说', async () => {
  await withScene(async (root) => {
    const dbPath = join(root, 'evolution.db')
    const missing = await readProposals({ dbPath })
    assert.deepEqual(missing.items, [])
    assert.match(missing.warnings[0].reason, /没建/)

    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(dbPath)
    db.exec(`CREATE TABLE proposal (id TEXT, version INTEGER, state TEXT, summary TEXT,
      candidate_kind TEXT, owner_kind TEXT, created_at TEXT)`)
    const insert = db.prepare('INSERT INTO proposal VALUES (?, ?, ?, ?, ?, ?, ?)')
    insert.run('p-a', 1, 'rejected', '旧版本', 'skill', 'skill_owner', '2026-11-20T00:00:00Z')
    insert.run('p-a', 2, 'proposed', '新版本：把错误处理存成技能', 'skill', 'skill_owner', '2026-11-22T00:00:00Z')
    insert.run('p-b', 1, 'validated', '已验证，等发布', 'persona', 'laputa', '2026-11-21T00:00:00Z')
    insert.run('p-c', 1, 'published', '已发布', 'skill', 'skill_owner', '2026-11-21T00:00:00Z')
    db.close()

    const { items, warnings } = await readProposals({ dbPath })
    assert.deepEqual(warnings, [])
    assert.deepEqual(items.map((item) => item.key).sort(), ['proposal:p-a@2', 'proposal:p-b@1'])
    const validated = items.find((item) => item.key === 'proposal:p-b@1')
    assert.equal(validated.severity, 'high')
    assert.match(validated.why, /等你发布/)
  })
})

test('定时任务：只收 active 且 48 小时内到期的；逾期标 high', () => {
  const raw = {
    tables: {
      tasks: {
        'schedule-overdue': {
          sessionId: 'session-a',
          status: 'active',
          record: { id: 'schedule-overdue', title: '该发的那条', scheduledAt: '2026-11-23T01:00:00.000Z' },
        },
        'schedule-soon': {
          sessionId: 'session-b',
          status: 'active',
          record: { id: 'schedule-soon', title: '今天到期的', scheduledAt: '2026-11-24T00:00:00.000Z' },
        },
        'schedule-far': {
          status: 'active',
          record: { id: 'schedule-far', title: '下周的', scheduledAt: '2026-12-01T00:00:00.000Z' },
        },
        'schedule-done': {
          status: 'inactive',
          record: { id: 'schedule-done', title: '已经送过的', scheduledAt: '2026-11-23T01:00:00.000Z' },
        },
      },
    },
  }
  const items = parseSchedule(raw, { now: NOW })
  assert.deepEqual(items.map((item) => item.key), ['schedule:schedule-overdue', 'schedule:schedule-soon'])
  assert.equal(items[0].severity, 'high')
  assert.match(items[0].why, /逾期|到期/)
  assert.equal(items[1].severity, 'normal')
  assert.equal(items[0].source.sessionId, 'session-a')
})

test('定时任务：窗口 48 小时——24–48h 内的到期项出现，超过 48h 的不出现', () => {
  const raw = {
    tables: {
      tasks: {
        'schedule-30h': {
          sessionId: 'session-c',
          status: 'active',
          record: { id: 'schedule-30h', title: '一天半后到期', scheduledAt: '2026-11-24T08:00:00.000Z' },
        },
        'schedule-48h': {
          status: 'active',
          record: { id: 'schedule-48h', title: '刚好 48 小时', scheduledAt: '2026-11-25T02:00:00.000Z' },
        },
        'schedule-49h': {
          status: 'active',
          record: { id: 'schedule-49h', title: '差一小时就超窗', scheduledAt: '2026-11-25T03:00:00.000Z' },
        },
      },
    },
  }
  const items = parseSchedule(raw, { now: NOW })
  assert.deepEqual(items.map((item) => item.key), ['schedule:schedule-30h', 'schedule:schedule-48h'],
    '24–48h 内的收下，正好 48h 的边界也收，超过 48h 的丢掉')
  assert.equal(items[0].severity, 'normal')
  assert.match(items[0].why, /48 小时/)
  assert.equal(items[0].source.sessionId, 'session-c')
})

function projection(sessionId, rows) {
  return { record: { rows } }
}

test('会话投影：todo 只收 in_progress 且每会话最多 3 条；goal 只收未结束的', async () => {
  await withScene(async (root) => {
    const dir = join(root, 'projections')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'session-busy.json'), JSON.stringify(projection('session-busy', {
      todos: { val: [
        { content: '正在做的一', status: 'in_progress' },
        { content: '正在做的二', status: 'in_progress' },
        { content: '正在做的三', status: 'in_progress' },
        { content: '还有第四', status: 'in_progress' },
        { content: '做完了', status: 'completed' },
        { content: '还没开始', status: 'pending' },
      ] },
      goal: { val: { current: { goal: { id: 'goal-1', objective: '把闭环接上', phase: 'active' } } } },
    })))
    writeFileSync(join(dir, 'session-done.json'), JSON.stringify(projection('session-done', {
      todos: { val: [] },
      goal: { val: { current: { goal: { id: 'goal-2', objective: '已经完成的目标', phase: 'complete' } } } },
    })))
    writeFileSync(join(dir, 'session-broken.json'), '{坏', 'utf8')

    const { todos, goals, warnings } = await readProjections({ dir, wantTodos: true, wantGoals: true })
    assert.equal(todos.length, 3, '每会话封顶 3 条')
    assert.ok(todos.every((item) => item.source.sessionId === 'session-busy'))
    assert.ok(todos.every((item) => item.source.type === 'todos'))
    assert.deepEqual(goals.map((item) => item.key), ['goal:session-busy'])
    assert.match(goals[0].why, /进行中/)
    assert.match(warnings[0].reason, /1 个会话投影读不了/)
  })
})

test('collect：一路读不到只丢自己一条 warning，别的照常；严重度高的排前面', async () => {
  await withScene(async (root) => {
    const repo = join(root, 'repo')
    mkdirSync(repo, { recursive: true })
    writeFileSync(join(repo, 'TODOLIST.md'), TODOLIST, 'utf8')

    const noisy = await collect({ root, types: ['todolist', 'tickets'], repoRoot: repo, now: NOW, origin: null })
    assert.equal(noisy.items.length, 2)
    assert.equal(noisy.items[0].severity, 'high')
    assert.equal(noisy.counts.todolist, 2)
    assert.ok(noisy.warnings.some((warning) => warning.source === 'tickets'), '工单读不到要留一条')

    const onlyTodo = await collect({ root, types: ['todolist'], repoRoot: repo, now: NOW })
    assert.equal(onlyTodo.warnings.length, 0, '没选中的源不该被跑')
    assert.equal(onlyTodo.items.length, 2)
  })
})
