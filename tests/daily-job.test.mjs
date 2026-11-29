/* 个人助手作业（plugins/dsh-daily/job.js）：配置、状态、到点判定、失败语义。
 *
 * 这一层最容易出的错不是崩溃，而是「悄悄用了错的默认值」或者「把失败记成成功」。
 * 所以每个用例都盯着一件具体的事：越界的配置必须被拒绝、边界的日期必须按
 * 时区算、连续失败第 N 次必须暂停、手动跑一次必须绕过暂停但不绕过单飞。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import {
  DEFAULTS,
  SOURCE_TYPES,
  normalizeConfig,
  zoneParts,
  localDate,
  localClock,
  minutesOf,
  isScanDue,
  nextScanAt,
  configPath,
  statePath,
  briefPath,
  readConfig,
  writeConfig,
  readState,
  writeState,
  readBrief,
  cleanupBriefs,
  createJob,
  startDailyJob,
} from '../plugins/dsh-daily/job.js'

const AT = new Date('2026-11-23T02:00:00Z') /* Asia/Shanghai 10:00 */

function scene() {
  const root = mkdtempSync(join(tmpdir(), 'daily-job-'))
  mkdirSync(join(root, 'daily'), { recursive: true })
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

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

test('默认值就是面板上推荐的那一份，六路数据源里 goal 默认关', () => {
  const { config, problems } = normalizeConfig(undefined)
  assert.deepEqual(problems, [])
  assert.equal(config.enabled, true)
  assert.equal(config.timeZone, 'Asia/Shanghai')
  assert.equal(config.attention.everyMinutes, 15)
  assert.deepEqual(Object.keys(config.attention.sources), [...SOURCE_TYPES])
  assert.equal(config.attention.sources.goals, false)
  assert.equal(config.attention.sources.todos, true)
  assert.equal(config.digest.at, '08:30')
  assert.equal(config.digest.missed, 'skip')
  assert.equal(config.failure.maxConsecutive, 3)
  assert.equal(config.retentionDays, 30)
  assert.deepEqual(config.paths, { repoRoot: '' })
})

test('越界与坏类型都进 problems，同时保留一份能用的回退值', () => {
  const { config, problems } = normalizeConfig({
    enabled: 'yes',
    timeZone: 'Mars/Olympus',
    attention: { everyMinutes: 300, sources: { todolist: 'on', goals: true } },
    digest: { at: '8:3', days: 'weekly', missed: 'later', maxItems: 99, language: 'fr', length: 'long', topics: ['只有一条'] },
    failure: { maxConsecutive: 0 },
    retentionDays: 0,
    paths: { repoRoot: 42 },
  })
  assert.ok(problems.length >= 11, '该拦的都要拦：实际 ' + problems.length + ' 条\n' + problems.join('\n'))
  assert.ok(problems.some((row) => /everyMinutes/.test(row)))
  assert.ok(problems.some((row) => /topics 至少 3 条/.test(row)))
  assert.ok(problems.some((row) => /timeZone/.test(row)))
  /* 回退值是「能跑」的：类型对、范围对，不把坏值原样带下去。 */
  assert.equal(config.enabled, true)
  assert.equal(config.timeZone, 'Asia/Shanghai')
  assert.equal(config.attention.everyMinutes, 15)
  assert.equal(config.attention.sources.todolist, true)
  assert.equal(config.attention.sources.goals, true, '布尔值本身有效，照用户写的留')
  assert.equal(config.digest.at, '08:30')
  assert.equal(config.retentionDays, 30)
  assert.equal(config.paths.repoRoot, '')
})

test('配置写坏值不落盘；写对值能原样读回来', async () => {
  await withScene(async (root) => {
    const rejected = await writeConfig(root, { attention: { everyMinutes: 999 } })
    assert.equal(rejected.ok, false)
    assert.ok(rejected.problems.length > 0)
    assert.equal(existsSync(configPath(root)), false, '被拒绝的配置不能留下文件')

    const accepted = await writeConfig(root, { enabled: false, attention: { everyMinutes: 30, sources: { goals: true } }, digest: { topics: ['性能', '界面', '发布'] } })
    assert.equal(accepted.ok, true)
    const disk = JSON.parse(readFileSync(configPath(root), 'utf8'))
    assert.equal(disk.enabled, false)
    assert.equal(disk.attention.everyMinutes, 30)
    assert.equal(disk.attention.sources.goals, true)
    assert.deepEqual(disk.digest.topics, ['性能', '界面', '发布'])

    const reread = await readConfig(root)
    assert.equal(reread.present, true)
    assert.deepEqual(reread.problems, [])
    assert.deepEqual(reread.config, accepted.config)
  })
})

test('没有配置文件 = 默认值 + present:false；坏 JSON 也回默认值，不当成故障', async () => {
  await withScene(async (root) => {
    const missing = await readConfig(root)
    assert.equal(missing.present, false)
    assert.deepEqual(missing.problems, [])
    assert.deepEqual(missing.config, normalizeConfig(DEFAULTS).config)

    writeFileSync(configPath(root), '{不是 JSON', 'utf8')
    const broken = await readConfig(root)
    assert.deepEqual(broken.config, normalizeConfig(DEFAULTS).config)
  })
})

test('原子写不留临时文件', async () => {
  await withScene(async (root) => {
    await writeState(root, { lastScanAt: AT.getTime(), consecutiveFailures: 2, paused: true, lastError: 'x' })
    const names = readdirSync(join(root, 'daily'))
    assert.deepEqual(names, ['state.json'], '只应有目标文件，不该剩 .tmp')
    const state = await readState(root)
    assert.equal(state.lastScanAt, AT.getTime())
    assert.equal(state.consecutiveFailures, 2)
    assert.equal(state.paused, true)
  })
})

test('日期与时刻按配置的时区算，不跟宿主 TZ 走', () => {
  const lunch = new Date('2026-11-23T16:30:00Z') /* 上海已经是次日 00:30 */
  const parts = zoneParts(lunch)
  assert.equal(parts.date, '2026-11-24')
  assert.equal(parts.hour, 0)
  assert.equal(parts.minute, 30)
  assert.equal(localDate(lunch), '2026-11-24')
  assert.equal(localClock(lunch), '00:30')
  assert.equal(localDate(lunch, 'UTC'), '2026-11-23')
  assert.equal(minutesOf('08:30'), 510)
  assert.equal(minutesOf('坏值'), 0)
})

test('到点判定：没扫过算到点，差一分钟不算', () => {
  const everyMinutes = 15
  const config = { attention: { everyMinutes } }
  assert.equal(isScanDue(config, { lastScanAt: null }, AT.getTime()), true)
  assert.equal(isScanDue(config, { lastScanAt: AT.getTime() }, AT.getTime()), false, '刚扫完不该再到点')
  assert.equal(isScanDue(config, { lastScanAt: AT.getTime() - 14 * 60_000 }, AT.getTime()), false)
  assert.equal(isScanDue(config, { lastScanAt: AT.getTime() - 15 * 60_000 }, AT.getTime()), true)
  assert.equal(nextScanAt(config, { lastScanAt: AT.getTime() }), AT.getTime() + 15 * 60_000)
  assert.equal(nextScanAt(config, { lastScanAt: null }), null)
})

test('产物保留期只删 daily/ 里过期的日期文件，today/ 一个都不动', async () => {
  await withScene(async (root) => {
    mkdirSync(join(root, 'today'), { recursive: true })
    writeFileSync(join(root, 'daily', '2026-01-01.json'), '{}', 'utf8')
    writeFileSync(join(root, 'daily', '2026-11-20.json'), '{}', 'utf8')
    writeFileSync(join(root, 'daily', 'state.json'), '{}', 'utf8')
    writeFileSync(join(root, 'today', '2020-01-01.json'), '{}', 'utf8')

    const removed = await cleanupBriefs(root, 30, '2026-11-23')
    assert.equal(removed, 1)
    const left = readdirSync(join(root, 'daily')).sort()
    assert.deepEqual(left, ['2026-11-20.json', 'state.json'])
    assert.ok(existsSync(join(root, 'today', '2020-01-01.json')), 'today/ 不归作业管')
  })
})

/** 一份能交差的假产物：只断言形状，内容不重要。 */
function item(overrides = {}) {
  return {
    key: 'todolist:DV-X-001',
    title: '一件要人决定的事',
    why: '状态：waiting-user',
    severity: 'high',
    source: { type: 'todolist', id: 'DV-X-001' },
    evidence: 'TODOLIST.md:11',
    ...overrides,
  }
}

test('扫一次：写过 daily/<日期>.json、更新状态、产物能按白名单读回来', async () => {
  await withScene(async (root) => {
    const calls = []
    const job = createJob({
      root,
      now: () => AT.getTime(),
      sources: {
        collect: async (input) => {
          calls.push(input)
          return { items: [item(), item({ key: 'ticket:1', source: { type: 'tickets', id: '1' } })], warnings: [] }
        },
      },
    })
    const result = await job.scan()
    assert.equal(result.ok, true)
    assert.deepEqual(calls[0].types, SOURCE_TYPES.filter((type) => DEFAULTS.attention.sources[type] !== false))
    assert.equal(calls[0].root, root)

    const brief = await readBrief(root, '2026-11-23')
    assert.equal(brief.attention.length, 2)
    assert.equal(brief.error, null)
    assert.equal(brief.digest.length, 0)

    const state = await readState(root)
    assert.equal(state.lastScanAt, AT.getTime())
    assert.equal(state.consecutiveFailures, 0)
    assert.equal(state.paused, false)

    const tick = await job.tick()
    assert.equal(tick.ok, false)
    assert.equal(tick.skipped, 'not-due')
  })
})

test('产物读回来只留白名单字段，超长截断、超量封顶', async () => {
  await withScene(async (root) => {
    const rows = []
    for (let index = 0; index < 60; index += 1) {
      rows.push(item({ key: 'k' + index, title: '标'.repeat(300), secret: '不该出现' }))
    }
    writeFileSync(briefPath(root, '2026-11-23'), JSON.stringify({
      ranAt: '2026-11-23T02:00:00.000Z',
      attention: rows,
      digest: [{ title: '简报', summary: 'x', url: 'javascript:alert(1)' }],
      warnings: [{ source: 'tickets', reason: 'HTTP 403' }, { src: 'bad' }],
      extra: '丢掉',
    }), 'utf8')

    const brief = await readBrief(root, '2026-11-23')
    assert.equal(brief.attention.length, 40)
    assert.equal(brief.attention[0].title.length, 120)
    assert.equal('secret' in brief.attention[0], false)
    assert.equal('extra' in brief, false)
    assert.equal(brief.digest[0].url, '', 'javascript: 不当链接交出去')
    assert.equal(brief.warnings.length, 1, '缺字段的 warning 丢掉')
  })
})

test('坏产物与坏日期都当「今天还没扫过」（null），不抛错', async () => {
  await withScene(async (root) => {
    assert.equal(await readBrief(root, '2026-11-23'), null)
    writeFileSync(briefPath(root, '2026-11-23'), '{坏', 'utf8')
    assert.equal(await readBrief(root, '2026-11-23'), null)
    assert.equal(await readBrief(root, '../etc/passwd'), null)
  })
})

test('扫描失败：状态记一次，第三次自动暂停，手动跑一次能把它救回来', async () => {
  await withScene(async (root) => {
    let fail = true
    const job = createJob({
      root,
      now: () => AT.getTime(),
      sources: {
        collect: async () => {
          if (fail) throw new Error('库里被锁了')
          return { items: [item()], warnings: [] }
        },
      },
    })
    for (let round = 1; round <= 3; round += 1) {
      await assert.rejects(() => job.scan({ force: true }), /库里被锁了/)
      const state = await readState(root)
      assert.equal(state.consecutiveFailures, round)
      assert.equal(state.paused, round >= 3)
      assert.match(state.lastError, /库里被锁了/)
    }
    const tick = await job.tick()
    assert.equal(tick.skipped, 'paused')

    fail = false
    const rescued = await job.scan({ force: true, trigger: 'manual' })
    assert.equal(rescued.ok, true)
    const state = await readState(root)
    assert.equal(state.consecutiveFailures, 0)
    assert.equal(state.paused, false)
    assert.equal(state.lastError, null)
  })
})

test('开关关掉时定时 tick 不跑，手动跑仍然可以（人点的那一下算明示）', async () => {
  await withScene(async (root) => {
    await writeConfig(root, { enabled: false })
    const calls = []
    const job = createJob({
      root,
      now: () => AT.getTime(),
      sources: { collect: async () => { calls.push(1); return { items: [], warnings: [] } } },
    })
    const skipped = await job.tick()
    assert.equal(skipped.skipped, 'disabled')
    assert.equal(calls.length, 0)
    const forced = await job.scan({ force: true })
    assert.equal(forced.ok, true)
    assert.equal(calls.length, 1)
  })
})

test('单飞：上一轮没跑完，第二次扫直接说 busy', async () => {
  await withScene(async (root) => {
    let release = null
    const job = createJob({
      root,
      now: () => AT.getTime(),
      sources: {
        collect: () => new Promise((resolve) => {
          release = () => resolve({ items: [], warnings: [] })
        }),
      },
    })
    const first = job.scan({ force: true })
    for (let wait = 0; wait < 100 && release === null; wait += 1) await settle()
    assert.notEqual(release, null, '第一次扫应该已经进到 collect')
    const second = await job.scan({ force: true })
    assert.equal(second.skipped, 'busy')
    release()
    await first
  })
})

test('status：给人看的字段都在，且不暴露内部对象', async () => {
  await withScene(async (root) => {
    const job = createJob({ root, now: () => AT.getTime(), sources: { collect: async () => ({ items: [], warnings: [] }) } })
    await job.scan({ force: true })
    const status = await job.status()
    assert.equal(status.ok, true)
    assert.equal(status.enabled, true)
    assert.equal(status.paused, false)
    assert.equal(status.everyMinutes, 15)
    assert.equal(status.lastScanAt, new Date(AT.getTime()).toISOString())
    assert.equal(status.nextScanAt, new Date(AT.getTime() + 15 * 60_000).toISOString())
    assert.deepEqual(status.problems, [])
    assert.equal(typeof status.running, 'boolean')
    assert.equal(Object.keys(status).includes('sources'), false)
  })
})

test('startDailyJob：挂到 appReady、启动先跑一次、之后每分钟问一次；重复启动不叠表', async () => {
  const ticks = []
  const timers = []
  const identity = 'daily-job-test-' + Math.random()
  const ctx = {
    get(name) {
      if (name === 'appReady') return { onReady: (fn) => { ready.push(fn); return () => {} } }
      if (name === 'sessionPersistence') return { identity }
      return undefined
    },
    effect: (fn) => { fn() },
  }
  const ready = []
  const job = { tick: async () => { ticks.push(1); return { ok: true } }, scan: async () => ({ ok: true }), status: async () => ({ ok: true }) }
  startDailyJob(ctx, job, {
    timer: (fn, ms) => { timers.push({ fn, ms }); return { unref() {} } },
    clear: () => {},
  })
  assert.equal(ready.length, 1, '必须等 appReady，不在 apply 里就抢跑')
  assert.equal(ticks.length, 0, 'ready 之前一次都不该跑')
  ready[0]()
  assert.equal(timers.length, 1, '只起一个表')
  assert.equal(timers[0].ms, 60_000)
  await settle()
  assert.equal(ticks.length, 1, '启动立刻跑一次')
  ready[0]()
  assert.equal(timers.length, 1, '同一个 identity 重复启动不叠表')
})

test('startDailyJob：没有 appReady 就安静地什么都不做', () => {
  const result = startDailyJob({}, { tick: async () => {}, scan: async () => ({}), status: async () => ({}) })
  assert.equal(typeof result, 'function')
})

test('digest survives attention scan and reopens with a separate outcome', async () => {
  await withScene(async (root) => {
    await writeConfig(root, { digest: { topics: ['Atlas', 'Gmail', 'Calendar'] } })
    const options = {
      root, now: () => AT.getTime(),
      sources: { collect: async () => ({ items: [], warnings: [] }) },
      search: async ({ query }) => ({ sources: [{ url: 'https://example.com/story', title: query, snippet: 'Update' }] }),
    }
    const job = createJob(options)
    assert.equal((await job.digest({ force: true })).ok, true)
    await job.scan()
    const brief = await readBrief(root, localDate(AT))
    assert.equal(brief.digest.length, 1)
    assert.equal(brief.digest[0].url, 'https://example.com/story')
    const restarted = createJob({ ...options, search: async () => { throw Error('offline') } })
    assert.equal((await restarted.digest({ force: true })).ok, false)
    assert.equal((await restarted.status()).digest.lastError, 'offline')
    assert.equal((await readBrief(root, localDate(AT))).digest.length, 1)
  })
})

test('default config with zero topics round-trips when enabling the main insight tool', () => {
  const read = normalizeConfig({})
  assert.deepEqual(read.config.digest.topics, [])
  read.config.userInsight.allowMainSession = true
  const saved = normalizeConfig(read.config)
  assert.deepEqual(saved.problems, [])
  assert.equal(saved.config.userInsight.allowMainSession, true)
})
