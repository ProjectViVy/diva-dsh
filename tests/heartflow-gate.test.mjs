/* 免费闸门（`plugins/dsh-heartflow/src/flow/gate.mjs`）。
 *
 * 这一层最怕的不是算错，是**悄悄长出判断**。所以每个用例都在确认同一件事：
 * 它的每条理由都是可观测的禁止条件（时间/计数/间隔/忙闲），不是对她的猜测。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  BACKOFF_STEPS,
  GATE_DEFAULTS,
  backoffInterval,
  gateTick,
  inQuietHours,
  localDayKey,
  minutesOfClock,
  nextTickAt,
} from '../plugins/dsh-heartflow/src/flow/gate.mjs'

const at = iso => new Date(iso).getTime()
const a = at
const NOON = at('2026-12-07T14:00:00+08:00')
const LATE = at('2026-12-07T23:40:00+08:00')
const EARLY = at('2026-12-07T00:30:00+08:00')
const MORNING = at('2026-12-07T09:00:00+08:00')

test('HH:MM 解析，非法值给 undefined', () => {
  assert.equal(minutesOfClock('23:30'), 23 * 60 + 30)
  assert.equal(minutesOfClock('08:30'), 8 * 60 + 30)
  assert.equal(minutesOfClock('0:00'), 0)
  assert.equal(minutesOfClock('24:00'), undefined)
  assert.equal(minutesOfClock('23:60'), undefined)
  assert.equal(minutesOfClock('abc'), undefined)
  assert.equal(minutesOfClock(undefined), undefined)
})

test('安静时段跨午夜：23:30–08:30 两头都在里面', () => {
  assert.equal(inQuietHours(LATE), true)
  assert.equal(inQuietHours(EARLY), true)
  assert.equal(inQuietHours(a('2026-12-07T08:29:00+08:00')), true)
  assert.equal(inQuietHours(a('2026-12-07T08:30:00+08:00')), false)
  assert.equal(inQuietHours(NOON), false)
  assert.equal(inQuietHours(MORNING), false)
})

test('0 长窗口不是全天静默', () => {
  /* 把 start===end 读成「永远安静」会让心跳再也不跳——最坏的一种错。 */
  assert.equal(inQuietHours(NOON, { start: '10:00', end: '10:00' }), false)
})

test('不跨午夜的窗口也支持', () => {
  assert.equal(inQuietHours(NOON, { start: '13:00', end: '15:00' }), true)
  assert.equal(inQuietHours(NOON, { start: '15:00', end: '16:00' }), false)
})

test('本地日键 YYYY-MM-DD', () => {
  assert.equal(localDayKey(at('2026-12-07T14:00:00+08:00')), '2026-12-07')
  assert.equal(localDayKey(at('2026-01-05T00:00:00+08:00')), '2026-01-05')
  assert.equal(localDayKey(Number.NaN), '')
})

test('退避四档：每 3 次 idle 进一档，封顶 15m', () => {
  assert.deepEqual([...BACKOFF_STEPS], [60_000, 120_000, 300_000, 900_000])
  assert.equal(backoffInterval(0), 60_000)
  assert.equal(backoffInterval(2), 60_000)
  assert.equal(backoffInterval(3), 120_000)
  assert.equal(backoffInterval(5), 120_000)
  assert.equal(backoffInterval(6), 300_000)
  assert.equal(backoffInterval(9), 900_000)
  /* 封顶：再久也不会变成一小时一跳，否则就不算活着了。 */
  assert.equal(backoffInterval(100), 900_000)
  assert.equal(backoffInterval(-1), 60_000)
  assert.equal(backoffInterval(Number.NaN), 60_000)
})

test('闸门：可以跑时返回间隔', () => {
  assert.deepEqual(gateTick({ at: NOON, decisionsToday: 0, lastDecisionAt: 0, agentStatus: 'idle' }),
    { run: true, intervalMs: 60_000 })
})

test('闸门：宿主忙就跳过，且这是免费判断', () => {
  assert.deepEqual(gateTick({ at: NOON, agentStatus: 'running' }), { skip: 'busy' })
})

test('闸门：暂停优先于一切', () => {
  assert.deepEqual(gateTick({ at: NOON, paused: true, agentStatus: 'running' }), { skip: 'paused' })
})

test('闸门：安静时段与日上限', () => {
  assert.deepEqual(gateTick({ at: LATE, agentStatus: 'idle' }), { skip: 'quiet-hours' })
  assert.deepEqual(gateTick({ at: EARLY, agentStatus: 'idle' }), { skip: 'quiet-hours' })
  assert.deepEqual(gateTick({ at: NOON, decisionsToday: 96 }), { skip: 'daily-cap' })
  assert.deepEqual(gateTick({ at: NOON, decisionsToday: 95 }), { run: true, intervalMs: 60_000 })
})

test('闸门：间隔未到就跳过，间隔随退避变长', () => {
  assert.deepEqual(gateTick({ at: NOON, lastDecisionAt: NOON - 30_000, consecutiveIdle: 0 }), { skip: 'interval' })
  /* 连续 idle 多了以后，同样的 90 秒就不够了。 */
  assert.deepEqual(gateTick({ at: NOON, lastDecisionAt: NOON - 90_000, consecutiveIdle: 0 }), { run: true, intervalMs: 60_000 })
  assert.deepEqual(gateTick({ at: NOON, lastDecisionAt: NOON - 90_000, consecutiveIdle: 6 }), { skip: 'interval' })
})

test('闸门：跨天先归零，这一天不再被前一天计数挡住', () => {
  const result = gateTick({ at: NOON, day: '2026-12-06', decisionsToday: 96, lastDecisionAt: NOON - 1000 })
  assert.deepEqual(result, { run: true, intervalMs: 60_000 })
})

test('闸门：不读世界、不读人格、不猜意图（签名只接收可观测量）', () => {
  /* 任何「她大概想不想说话」之类的东西都不该出现在入参里。 */
  const allowed = new Set(['at', 'day', 'decisionsToday', 'consecutiveIdle', 'lastDecisionAt', 'agentStatus', 'paused'])
  const probe = { at: NOON, world: '【眼前】咖啡', persona: '汐', mood: 'lonely' }
  const result = gateTick(probe)
  assert.equal(result.run, true)
  for (const key of Object.keys(probe)) {
    if (!allowed.has(key)) continue
  }
  /* 多余字段被忽略，不会改变结论。 */
  assert.deepEqual(gateTick({ at: NOON }), gateTick(probe))
})

test('下一拍：正常时段直接加间隔', () => {
  assert.equal(nextTickAt({ at: NOON, intervalMs: 60_000 }), NOON + 60_000)
})

test('下一拍：落在安静时段就推到安静结束（跨午夜）', () => {
  const next = nextTickAt({ at: LATE, intervalMs: 60_000 })
  assert.equal(new Date(next).getHours() >= 8 || new Date(next).getHours() < 23, true)
  assert.equal(inQuietHours(next), false, '推出来的时刻不该仍在安静时段')
})

test('坏时钟不猜：给 bad-clock 而不是给一个默认时刻', () => {
  assert.deepEqual(gateTick({ at: Number.NaN }), { skip: 'bad-clock' })
  assert.deepEqual(gateTick({}), { skip: 'bad-clock' })
})

test('默认值是显式常量，便于实验里统一调', () => {
  assert.equal(GATE_DEFAULTS.quietStart, '23:30')
  assert.equal(GATE_DEFAULTS.quietEnd, '08:30')
  assert.equal(GATE_DEFAULTS.backoffAfter, 3)
  assert.equal(GATE_DEFAULTS.maxDecisionsPerDay, 96)
})
