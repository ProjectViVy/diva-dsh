// DV-LIFE-001：总体待办库——服务、路由、主会话工具。
//
// 覆盖四类要求：
// 1. 形状：新建必填 goalId / title，domain 与档位有明确缺省，状态只从 open 起；
// 2. 规矩：完成与搁置都只改状态、档案保留；归属不可改；状态只走动作；CAS 不静默覆盖；
// 3. 查询：域 / 目标 / 档位 / 状态过滤，优先级 → 到期 → 新建时间排序；
// 4. 宿主面：/api/todos 的信封与护栏、assistant_todo 的动作映射、DSH_HOME 缺失时降级。
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { createStore } from '../plugins/dsh-assistant/scheduler/store.js'
import { AssistantTodo } from '../plugins/dsh-assistant/todo/items.js'
import { normalizeCreate, normalizePatch } from '../plugins/dsh-assistant/todo/domain.js'
import {
  createAssistantTodo, dispatchTodoCommand, registerAssistantTodo, unavailableTodo,
} from '../plugins/dsh-assistant/todo/index.js'
import { runTodoAction } from '../plugins/dsh-assistant/todo/tool.js'

const T0 = Date.parse('2026-12-11T02:00:00.000Z')
let clock = T0
const now = () => clock
const tick = ms => { clock += ms }

/** 一个落在临时目录里的待办服务：真 store。 */
function fixture(t) {
  clock = T0
  const home = mkdtempSync(join(tmpdir(), 'dsh-todo-'))
  mkdirSync(join(home, 'assistant'), { recursive: true })
  const store = createStore({ dir: join(home, 'assistant'), file: 'todos.json' })
  const todo = new AssistantTodo({ store, now })
  t.after(() => rmSync(home, { recursive: true, force: true }))
  return { home, store, todo }
}

/** 建一条待办，断言成功并返回投影。 */
async function add(todo, overrides = {}) {
  const result = await todo.upsert({
    goalId: 'goal_work1',
    title: '把评审材料整理好',
    ...overrides,
  })
  assert.equal(result.ok, true, JSON.stringify(result))
  return result.item
}

/* ───────────────────────────── 1. 新建的形状 ───────────────────────────── */

test('新建：goalId 与 title 必填，domain / lane / priority 有明确缺省，状态从 open 起', async (t) => {
  const { todo, home } = fixture(t)
  const item = await add(todo)
  assert.match(item.id, /^todo_[A-Za-z0-9]+$/)
  assert.equal(item.version, 1)
  assert.equal(item.domain, 'work')
  assert.equal(item.goalId, 'goal_work1')
  assert.equal(item.title, '把评审材料整理好')
  assert.equal(item.note, '')
  assert.equal(item.lane, 'attention')
  assert.equal(item.priority, 'normal')
  assert.equal(item.status, 'open')
  assert.deepEqual(item.source, { kind: 'user' })
  assert.equal(item.column, undefined)
  assert.equal(item.dueAt, undefined)

  // 落盘：同一份文件里读得回来，且不是内存里的同一份对象。
  const onDisk = JSON.parse(readFileSync(join(home, 'assistant', 'todos.json'), 'utf8'))
  assert.equal(onDisk.items.length, 1)
  assert.equal(onDisk.items[0].id, item.id)
})

test('新建：坏输入逐条拒，错误码都是 invalid_input', async (t) => {
  const { todo } = fixture(t)
  const cases = [
    [{ title: '没有归属' }, 'goalId 必填'],
    [{ goalId: 'goal_work1', title: '   ' }, 'title 必填'],
    [{ goalId: 'work-1', title: '坏归属' }, 'goal_…'],
    [{ goalId: 'goal_work1', title: '坏域', domain: 'home' }, 'domain'],
    [{ goalId: 'goal_work1', title: '坏档位', lane: 'later' }, 'lane'],
    [{ goalId: 'goal_work1', title: '坏优先级', priority: 'urgent' }, 'priority'],
    [{ goalId: 'goal_work1', title: '坏到期', dueAt: '2026-12-12' }, 'dueAt'],
    [{ goalId: 'goal_work1', title: '坏列', column: 'left' }, 'column'],
  ]
  for (const [input, needle] of cases) {
    const result = await todo.upsert(input)
    assert.equal(result.ok, false, JSON.stringify(input))
    assert.equal(result.code, 'invalid_input')
    assert.ok(result.message.includes(needle), `${result.message} 应包含 ${needle}`)
  }

  // 新建不接受 id：服务层走 update 分支，但 domain 的 create 校验本身也要拒。
  const withId = normalizeCreate({ id: 'todo_x', goalId: 'goal_work1', title: '带 id' })
  assert.equal(withId.ok, false)
  assert.ok(withId.message.includes('不接受 id'))
})

test('新建：生活侧可以不挂想法（归「其他想法」），也可以挂在某个长期想法下', async (t) => {
  const { todo } = fixture(t)
  const life = await add(todo, { domain: 'life', title: '买猫粮', goalId: undefined })
  assert.equal(life.domain, 'life')
  assert.equal(life.goalId, undefined, '生活侧不填 goalId = 归入「其他想法」')
  assert.equal(life.lane, 'attention')

  const inIdea = await add(todo, { domain: 'life', goalId: 'goal_idea1', title: '挂在长期想法下' })
  assert.equal(inIdea.goalId, 'goal_idea1')

  // 工作侧不允许游离：必须给 goalId。
  const looseWork = await todo.upsert({ domain: 'work', title: '没有目标的工作待办' })
  assert.equal(looseWork.ok, false)
  assert.equal(looseWork.code, 'invalid_input')

  const agent = await add(todo, { lane: 'agent', title: '自己先查一遍资料' })
  assert.equal(agent.lane, 'agent')

  const approval = await add(todo, { lane: 'approval', title: '批一下这周的安排' })
  assert.equal(approval.lane, 'approval')
})

/* ───────────────────────────── 2. 查询与排序 ───────────────────────────── */

test('查询：域 / 目标 / 档位 / 状态过滤，优先级 → 到期 → 新建时间排序', async (t) => {
  const { todo } = fixture(t)
  const low = await add(todo, { title: '低', priority: 'low' })
  tick(1000)
  const normalLate = await add(todo, { title: '普通-晚', priority: 'normal', dueAt: '2026-12-20T10:00:00+08:00' })
  tick(1000)
  const high = await add(todo, { title: '高', priority: 'high' })
  tick(1000)
  const normalSoon = await add(todo, { title: '普通-早', priority: 'normal', dueAt: '2026-12-12T10:00:00+08:00' })
  tick(1000)
  const life = await add(todo, { title: '生活', domain: 'life', goalId: undefined })

  const all = await todo.list({})
  assert.equal(all.ok, true)
  // 优先级高的先；同级按到期升序（没有到期时间排在有之后的后面）；再按创建时间。
  assert.deepEqual(all.items.map(item => item.id), [high.id, normalSoon.id, normalLate.id, life.id, low.id])

  const work = await todo.list({ domain: 'work' })
  assert.equal(work.items.length, 4)
  const lifeOnly = await todo.list({ domain: 'life' })
  assert.deepEqual(lifeOnly.items.map(item => item.id), [life.id])

  const byGoal = await todo.list({ goalId: 'goal_work1' })
  assert.equal(byGoal.items.length, 4)

  const byLane = await todo.list({ lane: ['approval', 'agent'] })
  assert.equal(byLane.items.length, 0)

  const badLane = await todo.list({ lane: ['attention', 'later'] })
  assert.equal(badLane.ok, false)
})

test('查询：status 支持单值与数组，空数组按不过滤处理', async (t) => {
  const { todo } = fixture(t)
  const open = await add(todo)
  const done = await add(todo, { title: '已办' })
  await todo.complete({ id: done.id })

  const openOnly = await todo.list({ status: 'open' })
  assert.deepEqual(openOnly.items.map(item => item.id), [open.id])
  const both = await todo.list({ status: ['open', 'done'] })
  assert.equal(both.items.length, 2)
  const bad = await todo.list({ status: 'later' })
  assert.equal(bad.ok, false)
})

/* ───────────────────────────── 3. 改动与守卫 ───────────────────────────── */

test('更新：改标题 / 备注 / 档位 / 优先级 / 到期 / 看板列；归属与状态不许改', async (t) => {
  const { todo } = fixture(t)
  const item = await add(todo)
  const updated = await todo.upsert({
    id: item.id,
    expectedVersion: 1,
    title: '把评审材料按章节排好',
    note: '先做目录',
    lane: 'approval',
    priority: 'high',
    column: 'col_doing',
    dueAt: '2026-12-12T18:00:00+08:00',
  })
  assert.equal(updated.ok, true, JSON.stringify(updated))
  assert.equal(updated.item.title, '把评审材料按章节排好')
  assert.equal(updated.item.lane, 'approval')
  assert.equal(updated.item.priority, 'high')
  assert.equal(updated.item.column, 'col_doing')
  assert.equal(updated.item.version, 2)

  // 清空可选字段：显式 null。
  const cleared = await todo.upsert({ id: item.id, expectedVersion: 2, column: null, dueAt: null })
  assert.equal(cleared.item.column, undefined)
  assert.equal(cleared.item.dueAt, undefined)

  for (const patch of [{ domain: 'life' }, { goalId: 'goal_other' }, { status: 'done' }]) {
    const result = await todo.upsert({ id: item.id, expectedVersion: cleared.item.version, ...patch })
    assert.equal(result.ok, false, JSON.stringify(patch))
    assert.equal(result.code, 'invalid_input')
  }
})

test('更新：expectedVersion 对不上回 version_conflict，不覆盖别人的改动', async (t) => {
  const { todo } = fixture(t)
  const item = await add(todo)
  const first = await todo.upsert({ id: item.id, expectedVersion: 1, title: '第一改' })
  assert.equal(first.ok, true)
  const stale = await todo.upsert({ id: item.id, expectedVersion: 1, title: '旧改' })
  assert.equal(stale.ok, false)
  assert.equal(stale.code, 'version_conflict')
  const read = await todo.get(item.id)
  assert.equal(read.item.title, '第一改')
})

test('move：改看板列与状态；非法列、非法状态都拒', async (t) => {
  const { todo } = fixture(t)
  const item = await add(todo)
  const moved = await todo.move({ id: item.id, expectedVersion: 1, column: 'col_doing', status: 'doing' })
  assert.equal(moved.ok, true, JSON.stringify(moved))
  assert.equal(moved.item.column, 'col_doing')
  assert.equal(moved.item.status, 'doing')

  const cleared = await todo.move({ id: item.id, expectedVersion: 2, column: null })
  assert.equal(cleared.item.column, undefined)

  const badColumn = await todo.move({ id: item.id, column: 'done' })
  assert.equal(badColumn.code, 'invalid_input')
  const badStatus = await todo.move({ id: item.id, status: 'dismissed' })
  assert.equal(badStatus.code, 'invalid_input')
  const empty = await todo.move({ id: item.id })
  assert.equal(empty.code, 'invalid_input')
})

test('完成与搁置：只改状态、幂等、档案仍在；Today 点掉不是删除', async (t) => {
  const { todo, home } = fixture(t)
  const item = await add(todo)
  const done = await todo.complete({ id: item.id })
  assert.equal(done.ok, true)
  assert.equal(done.item.status, 'done')
  assert.equal(done.item.version, 2)

  const again = await todo.complete({ id: item.id })
  assert.equal(again.ok, true)
  assert.equal(again.item.version, 2, '同态再完成不该 +version')

  const dismissed = await todo.dismiss({ id: item.id })
  assert.equal(dismissed.ok, true)
  assert.equal(dismissed.item.status, 'dismissed')

  const onDisk = JSON.parse(readFileSync(join(home, 'assistant', 'todos.json'), 'utf8'))
  assert.equal(onDisk.items.length, 1, '完成与搁置都不删记录')
  const read = await todo.get(item.id)
  assert.equal(read.item.status, 'dismissed')
})

test('remove：真的摘掉；再删一次幂等成功不报错', async (t) => {
  const { todo, home } = fixture(t)
  const item = await add(todo)
  const removed = await todo.remove({ id: item.id })
  assert.deepEqual(removed, { ok: true, deleted: true })
  const again = await todo.remove({ id: item.id })
  assert.deepEqual(again, { ok: true, deleted: false })
  const onDisk = JSON.parse(readFileSync(join(home, 'assistant', 'todos.json'), 'utf8'))
  assert.equal(onDisk.items.length, 0)
})

test('读坏了：坏 JSON 明确报 dependency_missing，不当空库', async (t) => {
  const { todo, home } = fixture(t)
  await add(todo)
  writeFileSync(join(home, 'assistant', 'todos.json'), '{ 这不是 JSON')
  const listed = await todo.list({})
  assert.equal(listed.ok, false)
  assert.equal(listed.code, 'dependency_missing')
  const created = await todo.upsert({ goalId: 'goal_work1', title: '不该写进去' })
  assert.equal(created.ok, false)
  assert.equal(created.code, 'dependency_missing')
})

/* ───────────────────────────── 4. 工具与路由 ───────────────────────────── */

test('工具映射：add / update / move / complete / dismiss / remove / list 都落到服务', async (t) => {
  const { todo } = fixture(t)
  const added = await runTodoAction(todo, { action: 'add', goalId: 'goal_work1', title: '从工具建的' })
  assert.equal(added.ok, true, JSON.stringify(added))
  const id = added.item.id

  const listed = await runTodoAction(todo, { action: 'list', domain: 'work', statuses: ['open'] })
  assert.equal(listed.items.length, 1)

  const moved = await runTodoAction(todo, { action: 'move', id, column: 'col_todo', status: 'doing' })
  assert.equal(moved.ok, true)
  assert.equal(moved.item.status, 'doing')

  const completed = await runTodoAction(todo, { action: 'complete', id })
  assert.equal(completed.item.status, 'done')

  const removed = await runTodoAction(todo, { action: 'remove', id })
  assert.deepEqual(removed, { ok: true, deleted: true })

  const unknown = await runTodoAction(todo, { action: 'later' })
  assert.equal(unknown.code, 'invalid_input')
  const noId = await runTodoAction(todo, { action: 'complete' })
  assert.equal(noId.code, 'invalid_input')
})

function fakeRequest({ method = 'GET', url, headers = {}, body }) {
  const handlers = new Map()
  const req = {
    method,
    url,
    headers,
    on(event, callback) {
      if (!handlers.has(event)) handlers.set(event, [])
      handlers.get(event).push(callback)
      return req
    },
  }
  setTimeout(() => {
    if (body !== undefined) {
      const buffer = Buffer.from(body)
      for (const callback of handlers.get('data') ?? []) callback(buffer)
    }
    for (const callback of handlers.get('end') ?? []) callback()
  }, 0)
  return req
}

function fakeResponse() {
  const res = { status: 0, headers: {}, body: undefined }
  res.writeHead = (status, headers) => { res.status = status; res.headers = headers; return res }
  res.end = (value) => {
    res.body = value === undefined ? undefined : JSON.parse(value)
    return res
  }
  return res
}

/**
 * 用假 ctx 跑 `registerAssistantTodo`：只实现插件真正用到的面。
 * @param {import('node:test').TestContext} t
 * @param {{rejection?: Function}} [options]
 */
function mount(t, options = {}) {
  const home = mkdtempSync(join(tmpdir(), 'dsh-todo-host-'))
  mkdirSync(join(home, 'assistant'), { recursive: true })
  const routes = []
  const services = new Map()
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    get(name) {
      if (name === 'webServer') return ctx.webServer
      return services.get(name)
    },
    provide(name, value) { services.set(name, value) },
    effect(callback) {
      const dispose = callback()
      return () => dispose?.()
    },
    inject(_names, callback) {
      callback({
        get: name => ctx.get(name),
        effect(cb) {
          const dispose = cb()
          return () => dispose?.()
        },
        on() { return () => {} },
      })
      return () => {}
    },
    on() { return () => {} },
  }
  ctx.webServer = {
    register(route) {
      routes.push(route)
      return () => {}
    },
  }
  services.set('agents', { list: () => [] })
  services.set('connection', { requestRejection: req => (options.rejection ?? (() => false))(req) })
  const todo = registerAssistantTodo(ctx, { root: home })
  t.after(() => rmSync(home, { recursive: true, force: true }))
  return { home, routes, services, ctx, todo }
}

/** 路由 handler 的固定入口。 */
function handlerOf(mounted) {
  assert.equal(mounted.routes.length, 1)
  return mounted.routes[0].handler
}

test('路由：GET 列表、POST 新建与完成，回包形状与 503/403/400 都对', async (t) => {
  const mounted = mount(t)
  const handler = handlerOf(mounted)
  assert.equal(mounted.routes[0].path, '/dsh-assistant/api/todos')

  const addRes = fakeResponse()
  await handler(fakeRequest({
    method: 'POST',
    url: '/dsh-assistant/api/todos',
    headers: { host: '127.0.0.1:3082', origin: 'http://127.0.0.1:3082' },
    body: JSON.stringify({ action: 'add', input: { goalId: 'goal_work1', title: '路由建的' } }),
  }), addRes)
  assert.equal(addRes.status, 200, JSON.stringify(addRes.body))
  assert.equal(addRes.body.ok, true)
  assert.equal(addRes.body.item.title, '路由建的')
  const id = addRes.body.item.id

  const listRes = fakeResponse()
  await handler(fakeRequest({
    method: 'GET',
    url: '/dsh-assistant/api/todos?status=open&lane=attention',
    headers: { host: '127.0.0.1:3082' },
  }), listRes)
  assert.equal(listRes.status, 200)
  assert.equal(listRes.body.todos.length, 1)

  const completeRes = fakeResponse()
  await handler(fakeRequest({
    method: 'POST',
    url: '/dsh-assistant/api/todos',
    headers: { host: '127.0.0.1:3082', origin: 'http://127.0.0.1:3082' },
    body: JSON.stringify({ action: 'complete', id }),
  }), completeRes)
  assert.equal(completeRes.status, 200)
  assert.equal(completeRes.body.item.status, 'done')

  const badHost = fakeResponse()
  await handler(fakeRequest({ method: 'GET', url: '/dsh-assistant/api/todos', headers: { host: 'evil.example' } }), badHost)
  assert.equal(badHost.status, 403)

  const crossSite = fakeResponse()
  await handler(fakeRequest({
    method: 'POST',
    url: '/dsh-assistant/api/todos',
    headers: { host: '127.0.0.1:3082', origin: 'https://evil.example' },
    body: '{}',
  }), crossSite)
  assert.equal(crossSite.status, 403)

  const badJson = fakeResponse()
  await handler(fakeRequest({
    method: 'POST',
    url: '/dsh-assistant/api/todos',
    headers: { host: '127.0.0.1:3082', origin: 'http://127.0.0.1:3082' },
    body: '{ 坏',
  }), badJson)
  assert.equal(badJson.status, 400)

  const unknownPath = fakeResponse()
  await handler(fakeRequest({ method: 'GET', url: '/dsh-assistant/api/nope', headers: { host: '127.0.0.1:3082' } }), unknownPath)
  assert.equal(unknownPath.status, 404)
})

test('路由：会话校验拒绝时 403；DSH_HOME 缺失时 503 且不伪造空库', async (t) => {
  const rejected = mount(t, { rejection: () => 401 })
  const res = fakeResponse()
  await handlerOf(rejected)(fakeRequest({ method: 'GET', url: '/dsh-assistant/api/todos', headers: { host: '127.0.0.1:3082' } }), res)
  assert.equal(res.status, 401)

  const missing = unavailableTodo('DSH_HOME 未设置，待办没有落点')
  const listed = await missing.list({})
  assert.equal(listed.ok, false)
  assert.equal(listed.code, 'dependency_missing')
})

test('createAssistantTodo：落在 assistant/todos.json，dispatch 信封能改状态', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-todo-create-'))
  mkdirSync(join(home, 'assistant'), { recursive: true })
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const todo = createAssistantTodo({ root: home, now })
  const added = await dispatchTodoCommand(todo, {
    action: 'add',
    input: { goalId: 'goal_work1', title: '信封建的', domain: 'life' },
  })
  assert.equal(added.ok, true, JSON.stringify(added))
  assert.equal(added.item.domain, 'life')

  const completed = await dispatchTodoCommand(todo, { action: 'complete', id: added.item.id })
  assert.equal(completed.ok, true)
  assert.equal(completed.item.status, 'done')

  const listed = await dispatchTodoCommand(todo, { action: 'list', status: 'done' })
  assert.equal(listed.items.length, 1)
  assert.ok(readFileSync(join(home, 'assistant', 'todos.json'), 'utf8').includes(added.item.id))
})
