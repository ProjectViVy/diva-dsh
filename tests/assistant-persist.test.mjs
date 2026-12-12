// DV-LIFE-002：持久化库——服务、路由、主会话工具。
//
// 本阶段只验记录本身：建 / 改 / 停 / 启 / 收，不涉及唤醒器（阶段四）。
// 覆盖：必填与缺省、归属不可改、状态只走动作、CAS、排序、路由护栏、工具映射、降级。
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { createStore } from '../plugins/dsh-assistant/scheduler/store.js'
import { AssistantPersist } from '../plugins/dsh-assistant/persist/items.js'
import { normalizeCreate, normalizePatch } from '../plugins/dsh-assistant/persist/domain.js'
import {
  createAssistantPersist, dispatchPersistCommand, registerAssistantPersist, unavailablePersist,
} from '../plugins/dsh-assistant/persist/index.js'
import { runPersistAction } from '../plugins/dsh-assistant/persist/tool.js'

const T0 = Date.parse('2026-12-11T02:00:00.000Z')
let clock = T0
const now = () => clock
const tick = ms => { clock += ms }

function fixture(t) {
  clock = T0
  const home = mkdtempSync(join(tmpdir(), 'dsh-persist-'))
  mkdirSync(join(home, 'assistant'), { recursive: true })
  const store = createStore({ dir: join(home, 'assistant'), file: 'persists.json' })
  const persist = new AssistantPersist({ store, now })
  t.after(() => rmSync(home, { recursive: true, force: true }))
  return { home, store, persist }
}

async function add(persist, overrides = {}) {
  const result = await persist.upsert({
    goalId: 'goal_work1',
    title: '每周看一次 Epic',
    instruction: '看看这周有没有新的免费游戏',
    ...overrides,
  })
  assert.equal(result.ok, true, JSON.stringify(result))
  return result.item
}

/* ───────────────────────────── 1. 形状 ───────────────────────────── */

test('新建：goalId / title / instruction 必填，缺省有明确值，状态从 active 起', async (t) => {
  const { persist, home } = fixture(t)
  const item = await add(persist)
  assert.match(item.id, /^persist_[A-Za-z0-9]+$/)
  assert.equal(item.version, 1)
  assert.equal(item.domain, 'work')
  assert.equal(item.goalId, 'goal_work1')
  assert.deepEqual(item.policy, { include: [], exclude: [] })
  assert.deepEqual(item.cadence, { minHours: 12, maxHours: 168 })
  assert.equal(item.status, 'active')
  assert.deepEqual(item.history, [])
  assert.equal(item.nextWakeAt, undefined, '本阶段不排期：不假装有下次唤醒')
  assert.equal(item.scheduleId, undefined)

  const onDisk = JSON.parse(readFileSync(join(home, 'assistant', 'persists.json'), 'utf8'))
  assert.equal(onDisk.items.length, 1)
  assert.equal(onDisk.items[0].id, item.id)
})

test('新建：坏输入逐条拒', async (t) => {
  const { persist } = fixture(t)
  const cases = [
    [{ title: '没目标', instruction: '看' }, 'goalId 必填'],
    [{ goalId: 'goal_work1', title: '没指令' }, 'instruction 必填'],
    [{ goalId: 'goal_work1', title: '  ', instruction: '看' }, 'title 必填'],
    [{ goalId: 'work', title: '坏目标', instruction: '看' }, 'goal_…'],
    [{ goalId: 'goal_work1', title: '坏域', instruction: '看', domain: 'home' }, 'domain'],
    [{ goalId: 'goal_work1', title: '坏节奏', instruction: '看', cadence: { minHours: 30, maxHours: 10 } }, 'cadence'],
    [{ goalId: 'goal_work1', title: '坏节奏2', instruction: '看', cadence: { minHours: 0, maxHours: 10 } }, 'cadence'],
    [{ goalId: 'goal_work1', title: '坏唤醒', instruction: '看', nextWakeAt: '2026-12-12' }, 'nextWakeAt'],
    [{ goalId: 'goal_work1', title: '坏策略', instruction: '看', policy: { include: '不是数组' } }, 'policy'],
  ]
  for (const [input, needle] of cases) {
    const result = await persist.upsert(input)
    assert.equal(result.ok, false, JSON.stringify(input))
    assert.equal(result.code, 'invalid_input')
    assert.ok(result.message.includes(needle), `${result.message} 应包含 ${needle}`)
  }
  const withId = normalizeCreate({ id: 'persist_x', goalId: 'goal_work1', title: 't', instruction: 'i' })
  assert.equal(withId.ok, false)
  assert.ok(withId.message.includes('不接受 id'))
})

test('新建：生活侧可留空；工作侧不许游离', async (t) => {
  const { persist } = fixture(t)
  const life = await add(persist, { domain: 'life', title: '看 Epic', instruction: '看', goalId: undefined })
  assert.equal(life.domain, 'life')
  assert.equal(life.goalId, undefined)

  const loose = await persist.upsert({ domain: 'work', title: '没目标的', instruction: '看' })
  assert.equal(loose.ok, false)
  assert.equal(loose.code, 'invalid_input')
})

/* ───────────────────────────── 2. 查询与排序 ───────────────────────────── */

test('查询：域 / 目标 / 状态过滤；active 先、同状态按下一次唤醒升序', async (t) => {
  const { persist } = fixture(t)
  const late = await add(persist, { title: '晚', nextWakeAt: '2026-12-20T10:00:00+08:00' })
  tick(1000)
  const soon = await add(persist, { title: '早', nextWakeAt: '2026-12-12T10:00:00+08:00' })
  tick(1000)
  const noWake = await add(persist, { title: '没排期' })
  tick(1000)
  const paused = await add(persist, { title: '暂停的' })
  await persist.pause({ id: paused.id })
  const life = await add(persist, { domain: 'life', goalId: undefined, title: '生活', instruction: '看' })

  const all = await persist.list({})
  assert.deepEqual(all.items.map(item => item.id), [soon.id, late.id, noWake.id, life.id, paused.id])
  assert.equal((await persist.list({ domain: 'life' })).items.length, 1)
  assert.equal((await persist.list({ goalId: 'goal_work1' })).items.length, 4)
  assert.equal((await persist.list({ status: 'paused' })).items.length, 1)
  assert.equal((await persist.list({ domain: 'home' })).ok, false)
})

/* ───────────────────────────── 3. 改动与守卫 ───────────────────────────── */

test('更新：改标题 / 指令 / 策略 / 节奏 / 唤醒；归属与状态不许改', async (t) => {
  const { persist } = fixture(t)
  const item = await add(persist)
  const updated = await persist.upsert({
    id: item.id,
    expectedVersion: 1,
    title: '每周看一次 Epic 和 Steam',
    policy: { include: ['Epic', 'Steam'], exclude: ['手游'], decide: '有免费的就提醒我' },
    cadence: { minHours: 6, maxHours: 72 },
    nextWakeAt: '2026-12-12T10:00:00+08:00',
  })
  assert.equal(updated.ok, true, JSON.stringify(updated))
  assert.equal(updated.item.title, '每周看一次 Epic 和 Steam')
  assert.deepEqual(updated.item.policy.include, ['Epic', 'Steam'])
  assert.equal(updated.item.policy.decide, '有免费的就提醒我')
  assert.deepEqual(updated.item.cadence, { minHours: 6, maxHours: 72 })
  assert.equal(updated.item.nextWakeAt, '2026-12-12T10:00:00+08:00')

  const cleared = await persist.upsert({ id: item.id, expectedVersion: 2, nextWakeAt: null })
  assert.equal(cleared.item.nextWakeAt, undefined, 'null 是清空，不是存成 null')

  for (const patch of [{ domain: 'life' }, { goalId: 'goal_other' }, { status: 'paused' }]) {
    const result = await persist.upsert({ id: item.id, expectedVersion: cleared.item.version, ...patch })
    assert.equal(result.ok, false, JSON.stringify(patch))
    assert.equal(result.code, 'invalid_input')
  }
})

test('更新：expectedVersion 对不上回 version_conflict', async (t) => {
  const { persist } = fixture(t)
  const item = await add(persist)
  await persist.upsert({ id: item.id, expectedVersion: 1, title: '第一改' })
  const stale = await persist.upsert({ id: item.id, expectedVersion: 1, title: '旧改' })
  assert.equal(stale.code, 'version_conflict')
  assert.equal((await persist.get(item.id)).item.title, '第一改')
})

test('暂停 / 恢复 / 收起：幂等，收起是终态', async (t) => {
  const { persist, home } = fixture(t)
  const item = await add(persist)

  const paused = await persist.pause({ id: item.id })
  assert.equal(paused.item.status, 'paused')
  const pausedAgain = await persist.pause({ id: item.id })
  assert.equal(pausedAgain.item.version, paused.item.version, '同态再暂停不 +version')

  const resumed = await persist.resume({ id: item.id })
  assert.equal(resumed.item.status, 'active')

  const closed = await persist.close({ id: item.id })
  assert.equal(closed.item.status, 'closed')
  const resumeClosed = await persist.resume({ id: item.id })
  assert.equal(resumeClosed.ok, false)
  assert.equal(resumeClosed.code, 'invalid_input')

  const onDisk = JSON.parse(readFileSync(join(home, 'assistant', 'persists.json'), 'utf8'))
  assert.equal(onDisk.items.length, 1, '收起不删记录')
})

/* ───────────────────────────── 4. 工具与路由 ───────────────────────────── */

test('工具映射：add / update / pause / resume / close / list', async (t) => {
  const { persist } = fixture(t)
  const added = await runPersistAction(persist, {
    action: 'add', goalId: 'goal_work1', title: '从工具建的', instruction: '看一遍',
  })
  assert.equal(added.ok, true, JSON.stringify(added))
  const id = added.item.id

  const listed = await runPersistAction(persist, { action: 'list', domain: 'work' })
  assert.equal(listed.items.length, 1)

  const paused = await runPersistAction(persist, { action: 'pause', id })
  assert.equal(paused.item.status, 'paused')
  const resumed = await runPersistAction(persist, { action: 'resume', id })
  assert.equal(resumed.item.status, 'active')
  const closed = await runPersistAction(persist, { action: 'close', id })
  assert.equal(closed.item.status, 'closed')

  assert.equal((await runPersistAction(persist, { action: 'later' })).code, 'invalid_input')
  assert.equal((await runPersistAction(persist, { action: 'close' })).code, 'invalid_input')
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

function mount(t, options = {}) {
  const home = mkdtempSync(join(tmpdir(), 'dsh-persist-host-'))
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
  const persist = registerAssistantPersist(ctx, { root: home })
  t.after(() => rmSync(home, { recursive: true, force: true }))
  return { home, routes, services, ctx, persist }
}

test('路由：GET 列表、POST 新建与暂停；host / 同源 / 坏 JSON / 未知路径都对', async (t) => {
  const mounted = mount(t)
  const handler = mounted.routes[0].handler
  assert.equal(mounted.routes[0].path, '/dsh-assistant/api/persists')

  const addRes = fakeResponse()
  await handler(fakeRequest({
    method: 'POST',
    url: '/dsh-assistant/api/persists',
    headers: { host: '127.0.0.1:3082', origin: 'http://127.0.0.1:3082' },
    body: JSON.stringify({ action: 'add', input: { goalId: 'goal_work1', title: '路由建的', instruction: '看' } }),
  }), addRes)
  assert.equal(addRes.status, 200, JSON.stringify(addRes.body))
  const id = addRes.body.item.id

  const listRes = fakeResponse()
  await handler(fakeRequest({
    method: 'GET',
    url: '/dsh-assistant/api/persists?domain=work',
    headers: { host: '127.0.0.1:3082' },
  }), listRes)
  assert.equal(listRes.status, 200)
  assert.equal(listRes.body.persists.length, 1)

  const pauseRes = fakeResponse()
  await handler(fakeRequest({
    method: 'POST',
    url: '/dsh-assistant/api/persists',
    headers: { host: '127.0.0.1:3082', origin: 'http://127.0.0.1:3082' },
    body: JSON.stringify({ action: 'pause', id }),
  }), pauseRes)
  assert.equal(pauseRes.status, 200)
  assert.equal(pauseRes.body.item.status, 'paused')

  const badHost = fakeResponse()
  await handler(fakeRequest({ method: 'GET', url: '/dsh-assistant/api/persists', headers: { host: 'evil.example' } }), badHost)
  assert.equal(badHost.status, 403)

  const crossSite = fakeResponse()
  await handler(fakeRequest({
    method: 'POST',
    url: '/dsh-assistant/api/persists',
    headers: { host: '127.0.0.1:3082', origin: 'https://evil.example' },
    body: '{}',
  }), crossSite)
  assert.equal(crossSite.status, 403)

  const badJson = fakeResponse()
  await handler(fakeRequest({
    method: 'POST',
    url: '/dsh-assistant/api/persists',
    headers: { host: '127.0.0.1:3082', origin: 'http://127.0.0.1:3082' },
    body: '{ 坏',
  }), badJson)
  assert.equal(badJson.status, 400)

  const unknownPath = fakeResponse()
  await handler(fakeRequest({ method: 'GET', url: '/dsh-assistant/api/nope', headers: { host: '127.0.0.1:3082' } }), unknownPath)
  assert.equal(unknownPath.status, 404)
})

test('降级与信封：DSH_HOME 缺失回 dependency_missing；dispatch 能建能列', async (t) => {
  const missing = unavailablePersist('DSH_HOME 未设置，持久化没有落点')
  const denied = await missing.list({})
  assert.equal(denied.code, 'dependency_missing')

  const home = mkdtempSync(join(tmpdir(), 'dsh-persist-create-'))
  mkdirSync(join(home, 'assistant'), { recursive: true })
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const persist = createAssistantPersist({ root: home, now })
  const added = await dispatchPersistCommand(persist, {
    action: 'add',
    input: { goalId: 'goal_work1', title: '信封建的', instruction: '看' },
  })
  assert.equal(added.ok, true, JSON.stringify(added))
  const listed = await dispatchPersistCommand(persist, { action: 'list', status: 'active' })
  assert.equal(listed.items.length, 1)
  assert.ok(readFileSync(join(home, 'assistant', 'persists.json'), 'utf8').includes(added.item.id))
})
