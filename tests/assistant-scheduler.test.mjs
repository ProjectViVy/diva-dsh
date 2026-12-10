// E1 / DV-ASSIST-009：dsh-assistant 的域、存储、装配与路由。
//
// 契约一致性另有 tests/assistant-contract.test.mjs（同一组断言跑 memory 与 dsh 两个适配器）。
// 这一份管三件契约测试覆盖不到的事：
// 1. 时区算术（下一次/最近一次到期、夏令时缺口与重叠）——纯函数，喂已知样本；
// 2. 存储的原子写与串行队列（并发改不丢写、坏文件不装作没事）；
// 3. `apply(ctx)` 真挂上服务与路由，且轮询定时器 unref + 卸载时清掉（热重载不泄漏）。
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  canonicalTimeZone, clockTime, cronExpression, latestOccurrence, nextOccurrence, parseSlot,
  projectRecord, slotOf,
} from '../plugins/dsh-assistant/scheduler/domain.js'
import { apply, dispatchCommand, readConfig, unavailableScheduler } from '../plugins/dsh-assistant/index.js'
import { AssistantScheduler } from '../plugins/dsh-assistant/scheduler/scheduler.js'
import { createStore, StoreError } from '../plugins/dsh-assistant/scheduler/store.js'

const HOUR = 3_600_000

/* ───────────────────────────── 时区算术（纯函数） ───────────────────────────── */

test('domain：daily / weekly / cron 按指定时区算出下一次', () => {
  const now = Date.parse('2026-11-25T02:00:00.000Z') // 上海 周三 10:00
  assert.equal(nextOccurrence({ type: 'daily', time: '09:00' }, 'Asia/Shanghai', now), '2026-11-26T01:00:00.000Z')
  assert.equal(nextOccurrence({ type: 'daily', time: '18:00' }, 'Asia/Shanghai', now), '2026-11-25T10:00:00.000Z')
  assert.equal(nextOccurrence({ type: 'weekly', weekdays: [1], time: '09:00' }, 'Asia/Shanghai', now),
    '2026-11-30T01:00:00.000Z')
  assert.equal(nextOccurrence({ type: 'cron', expression: '0 9 * * 1-5' }, 'Asia/Shanghai', now),
    '2026-11-26T01:00:00.000Z')
  assert.equal(nextOccurrence({ type: 'every', seconds: 3600 }, 'Asia/Shanghai', now), '2026-11-25T03:00:00.000Z')
  assert.equal(nextOccurrence({ type: 'at', at: '2026-11-25T01:00:00.000Z' }, 'Asia/Shanghai', now), undefined,
    '已经过去的 at 没有下一次')
})

test('domain：夏令时缺口跳过、重叠取较早时刻', () => {
  // 2026-03-08 02:30 纽约不存在（跳 02:00→03:00）
  const before = Date.parse('2026-03-07T12:00:00.000Z')
  assert.equal(nextOccurrence({ type: 'daily', time: '02:30' }, 'America/New_York', before), '2026-03-09T06:30:00.000Z')
  // 2026-11-01 01:30 纽约出现两次，取较早的 EDT（-04:00）
  const fall = Date.parse('2026-10-31T12:00:00.000Z')
  assert.equal(nextOccurrence({ type: 'daily', time: '01:30' }, 'America/New_York', fall), '2026-11-01T05:30:00.000Z')
})

test('domain：最近的到期只取窗口内的最后一个，不连发', () => {
  const floor = Date.parse('2026-11-25T02:00:00.000Z')
  const later = floor + 5 * HOUR
  assert.equal(latestOccurrence({ type: 'every', seconds: 3600 }, 'Asia/Shanghai', later, floor), '2026-11-25T07:00:00.000Z')
  assert.equal(latestOccurrence({ type: 'daily', time: '10:00' }, 'Asia/Shanghai', floor + 5 * 24 * HOUR, floor),
    '2026-11-30T02:00:00.000Z', '窗口内最后一天的那次')
  assert.equal(latestOccurrence({ type: 'at', at: '2026-11-25T03:00:00.000Z' }, 'Asia/Shanghai', later, floor),
    '2026-11-25T03:00:00.000Z')
})

test('domain：槽位键拼装与解析、记录投影不泄露内部字段', () => {
  const record = { id: 'sch_abcdef012345', version: 3 }
  const slot = slotOf(record, '2026-11-27T02:00:00.000Z')
  assert.equal(slot, 'sch_abcdef012345@3#2026-11-27T02:00:00.000Z')
  assert.deepEqual(parseSlot(slot), { id: 'sch_abcdef012345', version: 3, slotISO: '2026-11-27T02:00:00.000Z' })
  assert.equal(parseSlot('sch_x@0#2026-11-27T02:00:00.000Z'), undefined, '版本至少 1')
  assert.equal(parseSlot('sch_x@1#not-a-time'), undefined)
  assert.equal(parseSlot(42), undefined)

  const projected = projectRecord({
    id: 'sch_abcdef012345', version: 1, kind: 'reminder', title: 't', instruction: 'i',
    timeZone: 'UTC', rule: { type: 'every', seconds: 60 }, status: 'active', nextRunAt: '2026-11-25T03:00:00.000Z',
    adapter: { kind: 'memory', scheduleId: 'mem-1' }, consumedSlots: ['a'], createdAt: 'x', updatedAt: 'y',
    missedSlot: '2026-11-25T02:00:00.000Z',
    handlers: new Set(), emitted: new Set(), __private: 'x',
  })
  // `missedSlot` 是契约 §4 冻结的字段（页面要显示「错过的那一次」），已经不是内部字段了。
  assert.equal(projected.missedSlot, '2026-11-25T02:00:00.000Z', 'missedSlot 是投影字段')
  assert.equal('handlers' in projected, false, '运行期集合不投影给调用方')
  assert.equal('emitted' in projected, false, '去重集合不投影给调用方')
  assert.equal('__private' in projected, false, '随便挂的私有字段不投影给调用方')
  assert.deepEqual(projected.consumedSlots, ['a'])
})

test('domain：时间与时区校验只认确定写法', () => {
  assert.equal(canonicalTimeZone('Asia/Shanghai'), 'Asia/Shanghai')
  assert.equal(canonicalTimeZone('UTC'), 'UTC')
  assert.equal(canonicalTimeZone('Mars/Olympus'), undefined)
  assert.equal(canonicalTimeZone(' asia/shanghai'), undefined)
  assert.equal(clockTime('09:00'), '09:00:00')
  assert.equal(clockTime('09:00:30.500'), '09:00:30')
  assert.equal(clockTime('24:00'), undefined)
  assert.equal(cronExpression('0 9 * * 1-5').text, '0 9 * * 1-5')
  assert.equal(cronExpression('*/15 9-17 * * 1-5').text, '*/15 9-17 * * 1-5')
  assert.equal(cronExpression('0 0 31 2 *').text, '0 0 31 2 *', '语法合法但永不匹配的规则照样接住')
  assert.equal(cronExpression('0 9 * *'), undefined)
  assert.equal(cronExpression('99 9 * * *'), undefined)
})

/* ───────────────────────────── 存储 ───────────────────────────── */

test('store：并发修改串行执行，一个都不丢', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-assistant-store-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createStore({ dir })
  await Promise.all(Array.from({ length: 20 }, (_, index) => store.mutate(items => { items.push({ id: `n${index}` }) })))
  const document = JSON.parse(readFileSync(join(dir, 'schedules.json'), 'utf8'))
  assert.equal(document.items.length, 20)
  assert.deepEqual(new Set(document.items.map(item => item.id)).size, 20)
  assert.equal(document.schema, 1)
})

test('store：坏文件明确报错，不假装是空库', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-assistant-store-bad-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'schedules.json'), '{ this is not json')
  const store = createStore({ dir })
  assert.throws(() => store.snapshot(), StoreError)
  const scheduler = new AssistantScheduler({
    store,
    adapter: { kind: 'memory', arm: async () => ({ ok: false, code: 'adapter_refused' }) },
  })
  const result = await scheduler.list({})
  assert.equal(result.ok, false)
  assert.equal(result.code, 'dependency_missing', '存储坏了是宿主问题，不是调用方的输入问题')
})

/* ───────────────────────────── 插件装配与路由 ───────────────────────────── */

/**
 * 用假 ctx 把 `apply(ctx)` 真跑一遍，接一个真 HTTP 服务。
 * 只实现插件实际用到的面：logger / get / provide / effect / inject + webServer.register。
 */
async function mount(t, { rejection = () => false, config } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'dsh-assistant-host-'))
  if (config !== undefined) {
    mkdirSync(join(home, 'assistant'), { recursive: true })
    writeFileSync(join(home, 'assistant', 'config.json'), JSON.stringify(config))
  }
  const before = process.env.DSH_HOME
  process.env.DSH_HOME = home

  const routes = []
  const effects = []
  const provided = new Map()
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    get(name) {
      if (name === 'webServer') return ctx.webServer
      return name === 'connection' && rejection !== null ? { requestRejection: req => rejection(req) } : undefined
    },
    provide(name, service) { provided.set(name, service) },
    effect(callback, label) { effects.push({ callback, label }); return () => {} },
    // 真 Cordis 的 scope 有 effect/get：假 scope 也要给，否则插件里 scope.effect 会凭空抛错。
    inject(_names, callback) {
      const scope = { get: name => ctx.get(name), effect: (cb, label) => ctx.effect(cb, label) }
      return callback(scope)
    },
  }
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    const route = routes.find(item => url.pathname === item.path || url.pathname.startsWith(`${item.path}/`))
    if (route === undefined) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"ok":false}'); return }
    return route.handler(req, res)
  })
  ctx.webServer = {
    port: 0,
    register(route) {
      routes.push(route)
      return () => { const index = routes.indexOf(route); if (index >= 0) routes.splice(index, 1) }
    },
  }
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  ctx.webServer.port = server.address().port

  apply(ctx)
  const scheduler = provided.get('assistantScheduler')
  assert.ok(scheduler, '插件必须提供 assistantScheduler 服务')

  t.after(async () => {
    for (const { callback } of effects) {
      try { (await callback())?.() } catch {}
    }
    scheduler.stop()
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
    if (before === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = before
    rmSync(home, { recursive: true, force: true })
  })

  const url = path => `http://127.0.0.1:${ctx.webServer.port}${path}`
  const call = async (path, { method = 'GET', body, origin, host } = {}) => {
    if (host !== undefined) {
      // 自定 Host 头得自己发：fetch 不允许改 Host。
      return new Promise((resolve, reject) => {
        const req = request({ host: '127.0.0.1', port: ctx.webServer.port, path, method, headers: { host } }, res => {
          const chunks = []
          res.on('data', chunk => chunks.push(chunk))
          res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') }))
        })
        req.on('error', reject)
        if (body !== undefined) req.write(body)
        req.end()
      })
    }
    const response = await fetch(url(path), {
      method,
      ...(body === undefined ? {} : { body }),
      headers: {
        ...(origin === undefined ? {} : { origin }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
    })
    return { status: response.status, body: await response.json() }
  }
  return { scheduler, call, home, effects, routes }
}

const upsertBody = (overrides = {}) => JSON.stringify({
  action: 'upsert',
  input: {
    kind: 'reminder', title: '提醒交材料', instruction: '提醒主人交材料',
    // `at` 规则必须是「未来时刻」；写死日期会在当天过期（2026-12-02 实测：上一个写死的
    // 2026-12-01 一过零点，这套用例就开始以 400 失败）。按当前时间往后推一天，免得再烂一次。
    timeZone: 'Asia/Shanghai', rule: { type: 'at', at: new Date(Date.now() + 86_400_000).toISOString() },
    adapter: { sessionId: 'session-host' },
    ...overrides,
  },
})

test('装配：服务名与降级门面', async (t) => {
  const kit = await mount(t, { config: { adapter: 'memory' } })
  assert.equal(kit.scheduler.adapterKind, 'memory')
  const denied = unavailableScheduler('no home')
  assert.equal((await denied.list({})).code, 'dependency_missing', '没有落点时所有命令都是 dependency_missing')
  assert.equal(typeof denied.subscribeDue(() => {}), 'function')
})

test('路由：state / schedules 读得到，非本机 Host 与跨站 POST 被拒', async (t) => {
  const kit = await mount(t, { config: { adapter: 'memory' } })
  const state = await kit.call('/dsh-assistant/api/state')
  assert.equal(state.status, 200)
  assert.equal(state.body.ok, true)
  assert.equal(state.body.adapter, 'memory')

  const created = await kit.call('/dsh-assistant/api/schedules', { method: 'POST', body: upsertBody() })
  assert.equal(created.status, 200, JSON.stringify(created.body))
  assert.equal(created.body.ok, true)
  assert.match(created.body.item.id, /^sch_/)

  const listed = await kit.call('/dsh-assistant/api/schedules?status=active')
  assert.equal(listed.body.items.length, 1)

  const paused = await kit.call('/dsh-assistant/api/schedules', {
    method: 'POST', body: JSON.stringify({ action: 'pause', id: created.body.item.id }),
  })
  assert.equal(paused.body.item.status, 'paused')

  const unknown = await kit.call('/dsh-assistant/api/schedules', { method: 'POST', body: JSON.stringify({ action: '简洁' }) })
  assert.equal(unknown.status, 400)
  assert.equal(unknown.body.code, 'invalid_input')

  const foreign = await kit.call('/dsh-assistant/api/state', { host: 'evil.example' })
  assert.equal(foreign.status, 403)

  const crossSite = await kit.call('/dsh-assistant/api/schedules', { method: 'POST', body: upsertBody(), origin: 'http://evil.example' })
  assert.equal(crossSite.status, 403)
  assert.equal(crossSite.body.message, '跨站请求被拒绝')

  const missing = await kit.call('/dsh-assistant/api/nope')
  assert.equal(missing.status, 404)
})

test('路由：会话未通过验证时拒绝，超 64 KB 的体被拒', async (t) => {
  const kit = await mount(t, { config: { adapter: 'memory' }, rejection: () => 403 })
  const rejected = await kit.call('/dsh-assistant/api/state')
  assert.equal(rejected.status, 403)
  assert.equal(rejected.body.message, '会话未通过验证')

  const other = await mount(t, { config: { adapter: 'memory' } })
  const big = await other.call('/dsh-assistant/api/schedules', {
    method: 'POST', body: JSON.stringify({ action: 'upsert', input: { title: 'x'.repeat(70 * 1024) } }),
  })
  assert.equal(big.status, 413)
  assert.equal(big.body.code, 'invalid_input')
})

test('路由：请求体不是 JSON 时回 400 而不是 500', async (t) => {
  const kit = await mount(t, { config: { adapter: 'memory' } })
  const broken = await kit.call('/dsh-assistant/api/schedules', { method: 'POST', body: '{oops' })
  assert.equal(broken.status, 400)
  assert.equal(broken.body.code, 'invalid_input')
})

/* ───────────────────────────── 轮询：unref 与清理 ───────────────────────────── */

test('轮询：定时器 unref，stop 与插件卸载都清掉', async (t) => {
  const kit = await mount(t, { config: { adapter: 'memory', pollMs: 60_000 } })
  const poll = kit.effects.find(entry => entry.label.includes('due polling'))
  assert.ok(poll, '轮询投影必须挂在 ctx.effect 上，卸载才会清')
  const dispose = poll.callback()
  assert.equal(kit.scheduler.polling, true)
  assert.equal(kit.scheduler.timer.hasRef(), false, 'unref：不许拖住进程退出')
  dispose()
  assert.equal(kit.scheduler.polling, false, '插件卸载必须清 timer（热重载不泄漏）')
  assert.equal(kit.scheduler.timer, undefined)
})

test('轮询：start 幂等，重复 start 不叠定时器', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-assistant-poll-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const scheduler = new AssistantScheduler({ store: createStore({ dir }), adapter: { kind: 'memory', arm: async () => ({ ok: false }) } })
  t.after(() => scheduler.stop())
  scheduler.start()
  const first = scheduler.timer
  scheduler.start()
  assert.equal(scheduler.timer, first)
  scheduler.stop()
  scheduler.stop()
})

/* ───────────────────────────── 配置 ───────────────────────────── */

test('配置：缺省 dsh，未知值退回默认，非法数值退回默认', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-assistant-config-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  assert.deepEqual(readConfig(home), { adapter: 'dsh', pollMs: 30_000, missedWindowHours: 24 })
  mkdirSync(join(home, 'assistant'), { recursive: true })
  writeFileSync(join(home, 'assistant', 'config.json'), JSON.stringify({ adapter: 'memory', pollMs: 10, missedWindowHours: -1 }))
  assert.deepEqual(readConfig(home), { adapter: 'memory', pollMs: 30_000, missedWindowHours: 24 })
  writeFileSync(join(home, 'assistant', 'config.json'), 'not json')
  assert.equal(readConfig(home).adapter, 'dsh')
})

/* ───────────────────────── 门面命令（POST body → 服务方法） ───────────────────────── */

test('门面：action=remove 是接上 delete 的第五个动作，不是拼错的 cancel', async () => {
  /* 门面是一张白名单表：接到不存在的动作上，页面会得到 invalid_input 而不是静默失败。
     这里用「只记调用」的替身，断言的是**路由到哪个方法、带了哪些字段**。 */
  const calls = []
  const stub = {
    upsert: async (input) => { calls.push({ op: 'upsert', input }); return { ok: true } },
    pause: async (command) => { calls.push({ op: 'pause', command }); return { ok: true } },
    resume: async (command) => { calls.push({ op: 'resume', command }); return { ok: true } },
    cancel: async (command) => { calls.push({ op: 'cancel', command }); return { ok: true } },
    remove: async (command) => { calls.push({ op: 'remove', command }); return { ok: true, deleted: true } },
    resolveDue: async (slot) => { calls.push({ op: 'resolveDue', slot }); return { ok: true } },
  }
  const result = await dispatchCommand(stub, { action: 'remove', id: 'sch_abc123def456', expectedVersion: 3 })
  assert.equal(result.ok, true)
  assert.deepEqual(calls, [{ op: 'remove', command: { id: 'sch_abc123def456', expectedVersion: 3 } }],
    'remove 必须把 id 与 expectedVersion 原样交给服务层（CAS 少了版本号就等于关掉护栏）')
  const unknown = await dispatchCommand(stub, { action: 'delete' })
  assert.equal(unknown.code, 'invalid_input')
  assert.match(unknown.message, /remove/, '报错文案要把 remove 列出来，否则下一个人会以为没有这个动作')
})

test('门面：降级门面上也有 remove（没 DSH_HOME 时是 dependency_missing，不是 undefined）', async () => {
  const denied = unavailableScheduler('没有 DSH_HOME')
  assert.equal(typeof denied.remove, 'function', '少了这个方法，页面删除会 TypeError')
  const result = await denied.remove({ id: 'sch_abc123def456' })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'dependency_missing')
})

/* ───────────────────────── 手动运行（runNow） ───────────────────────── */

/** 一个够调度器单独跑的内存台：真 store + 假适配器 + 固定时钟。 */
function runNowBench(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-assistant-runnow-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createStore({ dir })
  const adapter = {
    kind: 'memory',
    arm: async () => ({ ok: true, scheduleId: 'mem-1' }),
    disarm: async () => ({ ok: true, deleted: true }),
    next: async () => undefined,
  }
  /* 固定时钟：周期规则算出来的下一次不会随跑测试的时间漂。 */
  const now = Date.parse('2026-12-09T02:00:00.000Z')
  return { store, scheduler: new AssistantScheduler({ store, adapter, now: () => now }) }
}

const routineBody = (over = {}) => ({
  kind: 'routine',
  title: '整理今天要跟进的事',
  instruction: '把今天的邮件和待办过一遍。',
  timeZone: 'Asia/Shanghai',
  rule: { type: 'daily', time: '09:00' },
  ...over,
})

test('runNow：只校验并拼事件，不写盘；槽位就是当前的 nextRunAt', async (t) => {
  const { store, scheduler } = runNowBench(t)
  const created = await scheduler.upsert(routineBody())
  assert.equal(created.ok, true, JSON.stringify(created))
  const before = JSON.parse(JSON.stringify(store.snapshot()[0]))

  const result = await scheduler.runNow({ id: created.item.id, expectedVersion: created.item.version })
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(result.event.slot, `${created.item.id}@${created.item.version}#${created.item.nextRunAt}`)
  assert.equal(result.event.at, created.item.nextRunAt)
  assert.equal(result.event.version, created.item.version)
  /* 结算是派工器的事：这一步写入任何东西都会让「没派出去」变成假成功。 */
  assert.deepEqual(store.snapshot()[0], before, 'runNow 本身不许改记录')
})

test('runNow：提醒 / 暂停 / 版本不符 / 不存在 / 没有下次时间都被明确拒绝', async (t) => {
  const { store, scheduler } = runNowBench(t)
  const reminder = await scheduler.upsert(routineBody({ kind: 'reminder', adapter: { sessionId: 'session-host' } }))
  assert.equal(reminder.ok, true, JSON.stringify(reminder))
  const denied = await scheduler.runNow({ id: reminder.item.id, expectedVersion: reminder.item.version })
  assert.equal(denied.code, 'invalid_input')
  assert.match(denied.message, /提醒/)

  const routine = await scheduler.upsert(routineBody())
  assert.equal(routine.ok, true, JSON.stringify(routine))
  const stale = await scheduler.runNow({ id: routine.item.id, expectedVersion: routine.item.version + 5 })
  assert.equal(stale.code, 'version_conflict')

  await scheduler.pause({ id: routine.item.id, expectedVersion: routine.item.version })
  const paused = await scheduler.runNow({ id: routine.item.id })
  assert.equal(paused.code, 'invalid_input')
  assert.match(paused.message, /paused/)

  assert.equal((await scheduler.runNow({ id: 'sch_nope' })).code, 'not_found')

  /* 活跃但没有 nextRunAt 是坏状态（手改盘才会出现）：拒绝，不去猜一个时间跑。 */
  const live = await scheduler.upsert(routineBody({ title: '坏记录' }))
  assert.equal(live.ok, true, JSON.stringify(live))
  await store.mutate((items) => {
    const record = items.find(item => item.id === live.item.id)
    delete record.nextRunAt
  })
  const broken = await scheduler.runNow({ id: live.item.id })
  assert.equal(broken.code, 'invalid_input')
  assert.match(broken.message, /没有下次时间/)
})

test('路由：手动运行走同一条派工链，回的是结算之后的记录', async (t) => {
  const kit = await mount(t, { config: { adapter: 'memory' } })
  /* 假的编排器：受信输入通路的两个端点（与真宿主同路径）。 */
  kit.routes.push({
    path: '/orchestrator/api/subject',
    handler: (req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ subjectId: 'subj_test' }))
    },
  })
  const submitted = []
  kit.routes.push({
    path: '/orchestrator/api/inputs',
    handler: (req, res) => {
      const chunks = []
      req.on('data', chunk => chunks.push(chunk))
      req.on('end', () => {
        submitted.push(JSON.parse(Buffer.concat(chunks).toString('utf8')))
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ triggerId: 'input_test', outcome: 'stored' }))
      })
    },
  })

  const created = await kit.call('/dsh-assistant/api/schedules', {
    method: 'POST',
    body: JSON.stringify({
      action: 'upsert',
      input: {
        kind: 'routine',
        title: '现在就跑一次',
        instruction: '把今天要跟进的事过一遍。',
        timeZone: 'Asia/Shanghai',
        rule: { type: 'at', at: new Date(Date.now() + 86_400_000).toISOString() },
      },
    }),
  })
  assert.equal(created.status, 200, JSON.stringify(created.body))

  const ran = await kit.call('/dsh-assistant/api/schedules', {
    method: 'POST',
    body: JSON.stringify({ action: 'runNow', id: created.body.item.id, expectedVersion: created.body.item.version }),
  })
  assert.equal(ran.status, 200, JSON.stringify(ran.body))
  assert.equal(ran.body.ok, true)
  assert.equal(ran.body.item.lastRun.outcome, 'dispatched', '派工成功要留证据')
  assert.equal(ran.body.item.delivery.path, 'assistant')
  assert.equal(ran.body.item.version, created.body.item.version + 1, '结算会升版本')
  assert.equal(ran.body.item.status, 'completed', '一次性安排跑完就完成')
  assert.equal(submitted.length, 1, '只派一次')
  assert.equal(submitted[0].payload.text, '把今天要跟进的事过一遍。', '派工文本是记录自己的 instruction')
  assert.equal(submitted[0].provenance.actor, 'assistant')

  /* 页面拿到的就是这条：再读 /state 与回包一致。 */
  const state = await kit.call('/dsh-assistant/api/state')
  const row = state.body.schedules.find(item => item.id === created.body.item.id)
  assert.equal(row.version, ran.body.item.version)
})

test('路由：派工通道不通时如实记 blocked，不假装跑过', async (t) => {
  const kit = await mount(t, { config: { adapter: 'memory' } })
  const created = await kit.call('/dsh-assistant/api/schedules', {
    method: 'POST',
    body: JSON.stringify({
      action: 'upsert',
      input: {
        kind: 'routine',
        title: '通道断了也要说清楚',
        instruction: '把今天要跟进的事过一遍。',
        timeZone: 'Asia/Shanghai',
        rule: { type: 'at', at: new Date(Date.now() + 86_400_000).toISOString() },
      },
    }),
  })
  assert.equal(created.status, 200, JSON.stringify(created.body))

  const ran = await kit.call('/dsh-assistant/api/schedules', {
    method: 'POST',
    body: JSON.stringify({ action: 'runNow', id: created.body.item.id, expectedVersion: created.body.item.version }),
  })
  assert.equal(ran.status, 200, JSON.stringify(ran.body))
  assert.equal(ran.body.item.lastRun.outcome, 'blocked')
  assert.equal(ran.body.item.delivery.status, 'blocked')
  assert.match(ran.body.item.delivery.reason, /orchestrator_unavailable/)
})

test('门面：runNow 接到了服务层的 runNow，报错文案列得出它', async () => {
  const calls = []
  const stub = {
    runNow: async (command) => {
      calls.push(command)
      return { ok: true, item: null, event: { id: 'sch_x' } }
    },
  }
  const result = await dispatchCommand(stub, { action: 'runNow', id: 'sch_abc123def456', expectedVersion: 7 })
  assert.equal(result.ok, true)
  assert.deepEqual(calls, [{ id: 'sch_abc123def456', expectedVersion: 7 }])
  const unknown = await dispatchCommand(stub, { action: 'trigger' })
  assert.equal(unknown.code, 'invalid_input')
  assert.match(unknown.message, /runNow/)

  const denied = unavailableScheduler('没有 DSH_HOME')
  assert.equal(typeof denied.runNow, 'function', '少了这个方法，页面手动运行会 TypeError')
  const missing = await denied.runNow({ id: 'sch_abc123def456' })
  assert.equal(missing.ok, false)
  assert.equal(missing.code, 'dependency_missing')
})






