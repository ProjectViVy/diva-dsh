/**
 * 临时卡的「退役」两端一致：读侧按轮次跳过已覆盖条目（`selectTempEntries`），
 * 写侧在压实时把它们真的删掉（`createTempStore().append`）。
 *
 * 现场背景（2026-12-02）：112 条账本里 70 条早已被 recap 覆盖——读侧看不见，
 * 但文件只追加不删，于是「已退役」只是个说法，排查时还会误判。
 */

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { COVERED_PRUNE_MIN, createTempStore } from '../plugins/dsh-actmem-recap/src/temp.mjs'

const NOW = Date.now()
const windowMinutes = 1440

/** 一条账本记录；`turn` 缺省表示无法判定是否被覆盖。 */
const entry = (turn, sessionId = 'session-a') => ({
  atMs: NOW - (100 - (turn ?? 0)) * 1000,
  sessionId,
  ...turn === undefined ? {} : { turn },
  user: `第 ${turn} 轮的提问`,
  assistant: '回答',
})

const writeLedger = (file, entries) => {
  writeFileSync(file, entries.map(item => `${JSON.stringify(item)}\n`).join(''), 'utf8')
}
const readLedger = file => readFileSync(file, 'utf8').split('\n').filter(line => line.length > 0).map(line => JSON.parse(line))

test('covered entries are pruned once the ledger holds enough of them', t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-temp-retire-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createTempStore(dir)

  // 32 条已覆盖（turn 1..32）+ 3 条未覆盖（33..35）+ 1 条无轮次的旧记录。
  const covered = Array.from({ length: COVERED_PRUNE_MIN }, (_, index) => entry(index + 1))
  const live = [entry(33), entry(34), entry(35), entry(undefined)]
  writeLedger(store.file, [...covered, ...live])

  store.append(entry(36), { maxEntries: 200, windowMinutes, isCovered: (_, turn) => turn <= COVERED_PRUNE_MIN })

  const kept = readLedger(store.file)
  assert.equal(kept.filter(item => Number.isInteger(item.turn) && item.turn <= COVERED_PRUNE_MIN).length, 0, '已覆盖条目必须消失')
  assert.deepEqual(kept.map(item => item.turn).sort((a, b) => (a ?? 0) - (b ?? 0)), [33, 34, 35, 36, undefined].sort((a, b) => (a ?? 0) - (b ?? 0)))
  assert.ok(kept.some(item => item.turn === undefined), '无轮次的条目无法证明被覆盖，必须保留')
})

test('below the threshold the ledger is left alone', t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-temp-retire-small-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createTempStore(dir)

  // 5 条已覆盖，远不到 COVERED_PRUNE_MIN：不该因为一次写入就重写整个文件。
  const first = Array.from({ length: 5 }, (_, index) => entry(index + 1))
  writeLedger(store.file, [...first, entry(6)])

  store.append(entry(7), { maxEntries: 200, windowMinutes, isCovered: (_, turn) => turn <= 5 })

  const kept = readLedger(store.file)
  assert.equal(kept.length, 7, '未到阈值时不清理')
  assert.equal(kept.filter(item => item.turn === 1).length, 1)
})

test('the writer keeps working when no coverage predicate is supplied', t => {
  const dir = mkdtempSync(join(tmpdir(), 'actmem-temp-retire-none-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createTempStore(dir)
  writeLedger(store.file, [entry(1), entry(2)])

  store.append(entry(3), { maxEntries: 200, windowMinutes })

  assert.equal(readLedger(store.file).length, 3)
})
