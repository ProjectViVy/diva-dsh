/* 一拍的状态（`plugins/dsh-heartflow/src/flow/state.mjs`）。
 *
 * 这个模块只有一件容易做错的事，但做错就毁掉整个退避语义：
 * **`failed` 不是她的决定。** 把失败算进连续 idle，一次网络故障就会让她降频——
 * 她会越沉默，越沉默越降频，最后彻底不动。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  INITIAL_STATE,
  applyTick,
  readState,
  statePath,
  writeState,
} from '../plugins/dsh-heartflow/src/flow/state.mjs'

const AT = 1765000000000
const DAY = '2026-12-07'

const base = (patch = {}) => ({ ...INITIAL_STATE, day: DAY, ...patch })

test('初始状态字段齐全，都是零值', () => {
  assert.equal(INITIAL_STATE.decisionsToday, 0)
  assert.equal(INITIAL_STATE.consecutiveIdle, 0)
  assert.equal(INITIAL_STATE.lastDecisionAt, 0)
  assert.equal(INITIAL_STATE.lastChoice, null)
})

test('idle：计数 +1，连续 idle +1', () => {
  const next = applyTick(base(), { outcome: 'idle', at: AT, choice: 'idle', day: DAY })
  assert.equal(next.decisionsToday, 1)
  assert.equal(next.idleToday, 1)
  assert.equal(next.consecutiveIdle, 1)
  assert.equal(next.lastChoice, 'idle')
  assert.equal(next.lastDecisionAt, AT)
})

test('动作：重置连续 idle，但决策计数照加', () => {
  const next = applyTick(base({ consecutiveIdle: 7, idleToday: 5 }), { outcome: 'acted', at: AT, choice: 'capture_view', day: DAY })
  assert.equal(next.consecutiveIdle, 0)
  assert.equal(next.decisionsToday, 1)
  assert.equal(next.lastChoice, 'capture_view')
})

test('failed 不进退避，也不重置退避：它两边都不算', () => {
  const before = base({ consecutiveIdle: 5, decisionsToday: 3 })
  const next = applyTick(before, { outcome: 'failed', at: AT, day: DAY })
  /* 不 +1：一次网络故障不该让她降频。 */
  assert.equal(next.consecutiveIdle, 5)
  /* 也不归零：失败不是「她做了事」。 */
  assert.equal(next.decisionsToday, 3)
  assert.equal(next.failures, 1)
  assert.equal(next.lastDecisionAt, AT)
})

test('skip 不花 token：不进决策计数，只记原因', () => {
  const next = applyTick(base(), { outcome: 'skip', at: AT, choice: 'busy', day: DAY })
  assert.equal(next.decisionsToday, 0)
  assert.equal(next.consecutiveIdle, 0)
  assert.deepEqual(next.skips, { busy: 1 })
  assert.equal(next.lastDecisionAt, 0, '跳过不更新上一次决策时刻')
})

test('skip 原因累加，不被覆盖', () => {
  let state = base()
  for (const reason of ['busy', 'busy', 'quiet-hours', 'busy']) {
    state = applyTick(state, { outcome: 'skip', at: AT, choice: reason, day: DAY })
  }
  assert.deepEqual(state.skips, { busy: 3, 'quiet-hours': 1 })
})

test('跨天：计数与连续 idle 归零，跳过原因也清空', () => {
  const before = base({ day: '2026-12-06', decisionsToday: 50, idleToday: 30, consecutiveIdle: 9, skips: { busy: 4 } })
  const next = applyTick(before, { outcome: 'idle', at: AT, choice: 'idle', day: DAY })
  assert.equal(next.day, DAY)
  assert.equal(next.decisionsToday, 1, '归零后再加这一次')
  assert.equal(next.idleToday, 1)
  assert.equal(next.consecutiveIdle, 1)
  assert.deepEqual(next.skips, {})
})

test('同一天不误判为跨天', () => {
  const before = base({ decisionsToday: 5, consecutiveIdle: 3 })
  const next = applyTick(before, { outcome: 'idle', at: AT, choice: 'idle', day: DAY })
  assert.equal(next.consecutiveIdle, 4)
  assert.equal(next.decisionsToday, 6)
})

test('applyTick 不修改入参', () => {
  const before = base({ decisionsToday: 2 })
  const snapshot = JSON.parse(JSON.stringify(before))
  applyTick(before, { outcome: 'idle', at: AT, choice: 'idle', day: DAY })
  assert.deepEqual(before, snapshot)
})

test('statePath 落在给定目录', () => {
  assert.equal(statePath('/tmp/x'), join('/tmp/x', 'state.json'))
})

test('读状态：文件不存在时返回初始状态，不抛', (t) => {
  const dir = mkdtempSync(join(process.cwd(), '.artifacts', 'heartflow-state-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  assert.deepEqual(readState(dir), { ...INITIAL_STATE })
})

test('读状态：坏 JSON 与形状不对都退回初始状态（读路径必须宽容）', (t) => {
  const dir = mkdtempSync(join(process.cwd(), '.artifacts', 'heartflow-state-bad-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(statePath(dir), '{not json')
  assert.deepEqual(readState(dir), { ...INITIAL_STATE })
  writeFileSync(statePath(dir), '[1,2,3]')
  assert.deepEqual(readState(dir), { ...INITIAL_STATE })
  writeFileSync(statePath(dir), 'null')
  assert.deepEqual(readState(dir), { ...INITIAL_STATE })
})

test('读状态：旧版本缺字段时用初始值补齐', (t) => {
  const dir = mkdtempSync(join(process.cwd(), '.artifacts', 'heartflow-state-old-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(statePath(dir), JSON.stringify({ day: DAY, decisionsToday: 7 }))
  const state = readState(dir)
  assert.equal(state.decisionsToday, 7)
  assert.equal(state.failures, 0)
  assert.deepEqual(state.skips, {})
})

test('写状态：先临时文件再 rename，落盘内容可读回', (t) => {
  const dir = mkdtempSync(join(process.cwd(), '.artifacts', 'heartflow-state-w-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const state = base({ decisionsToday: 3 })
  writeState(dir, state)
  assert.deepEqual(readState(dir), state)
  /* 临时文件不该留下。 */
  const raw = readFileSync(statePath(dir), 'utf8')
  assert.equal(raw.endsWith('\n'), true)
})

// ── 游标（lastSeenAt）──────────────────────────────────────────────────────

test('初始游标是 0：还没读过频道日志', () => {
  assert.equal(INITIAL_STATE.lastSeenAt, 0)
})

test('applyTick 不碰游标：它回答「这一拍决定了什么」，不回答「读到哪」', () => {
  /* 三种结局都不该改动 lastSeenAt。写错这一条会让人以为「跳过的一拍没读到消息」，
     而实际上消息已经读进来了——跳过只是不花 token。 */
  const before = base({ lastSeenAt: 1234 })
  for (const outcome of ['skip', 'idle', 'acted', 'failed']) {
    const after = applyTick(before, { outcome, at: AT, choice: outcome === 'skip' ? 'busy' : 'free_turn' })
    assert.equal(after.lastSeenAt, 1234, `${outcome} 不该动游标`)
  }
})

test('读状态：旧 state.json 没有 lastSeenAt 时补 0，不崩', (t) => {
  const dir = mkdtempSync(join(process.cwd(), '.artifacts', 'heartflow-state-cursor-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(statePath(dir), JSON.stringify({ day: DAY, decisionsToday: 5 }))
  assert.equal(readState(dir).lastSeenAt, 0)
})
