import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import test from 'node:test'

import {
  MAX_PENDING_LISTED, MIN_REASON_CHARS, PENDING_PINS_FILE, STALE_AFTER_DAYS,
  createPendingPinStore, normalizeLedger, validateReason, PendingPinError,
} from '../plugins/memory/src/pending-pins.mjs'

function makeStore(t, { start = Date.parse('2026-11-30T00:00:00.000Z') } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'pending-pins-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  let clock = start
  const store = createPendingPinStore({ stateDir: dir, now: () => clock })
  return { dir, store, advance: ms => { clock += ms }, setClock: at => { clock = at } }
}

const goodReason = '大湿要求重启必须他手动执行，这是长期约束'

test('a proposal is queued as pending and never touches the card', t => {
  const { store } = makeStore(t)
  const { proposal, created } = store.propose({ recordId: 'mem_a', reason: goodReason, proposedBy: 'session-1' })
  assert.equal(created, true)
  assert.equal(proposal.status, 'pending')
  assert.equal(proposal.recordId, 'mem_a')
  assert.equal(proposal.decidedAt, null)
  assert.equal(store.pending().total, 1)
})

test('proposing the same record twice is idempotent, not a second row', t => {
  const { store } = makeStore(t)
  const first = store.propose({ recordId: 'mem_a', reason: goodReason })
  const second = store.propose({ recordId: 'mem_a', reason: '另一条理由也应该被挡掉' })
  assert.equal(first.created, true)
  assert.equal(second.created, false)
  assert.equal(second.proposal.id, first.proposal.id)
  assert.equal(store.pending().total, 1)
})

test('a reason is mandatory and must be substantive', t => {
  const { store } = makeStore(t)
  assert.throws(() => store.propose({ recordId: 'mem_a', reason: '' }), /PIN_REASON_REQUIRED|至少/)
  assert.throws(() => store.propose({ recordId: 'mem_a', reason: '   ' }), /PIN_REASON_REQUIRED|至少/)
  assert.throws(() => store.propose({ recordId: 'mem_a', reason: '有用' }), /PIN_REASON_REQUIRED|至少/)
  assert.equal(validateReason(goodReason), goodReason)
  assert.equal(validateReason(`  ${goodReason}  `), goodReason)
})

test('not-found and already-pinned records are refused with their own codes', t => {
  const { store } = makeStore(t)
  const notFound = (() => { try { store.propose({ recordId: 'mem_x', reason: goodReason, recordExists: false }) } catch (e) { return e } })()
  assert.ok(notFound instanceof PendingPinError)
  assert.equal(notFound.code, 'PIN_RECORD_NOT_FOUND')

  const already = (() => { try { store.propose({ recordId: 'mem_y', reason: goodReason, isPinned: true }) } catch (e) { return e } })()
  assert.ok(already instanceof PendingPinError)
  assert.equal(already.code, 'PIN_ALREADY_PINNED')
})

test('an empty record id is refused', t => {
  const { store } = makeStore(t)
  assert.throws(() => store.propose({ recordId: '   ', reason: goodReason }), /PIN_RECORD_REQUIRED/)
})

test('deciding an approval records the decision and reports the record id', t => {
  const { store } = makeStore(t)
  const { proposal } = store.propose({ recordId: 'mem_a', reason: goodReason })
  const decided = store.decide({ id: proposal.id, decision: 'approved', decidedBy: 'owner' })
  assert.equal(decided.recordId, 'mem_a')
  assert.equal(decided.proposal.status, 'approved')
  assert.ok(decided.proposal.decidedAt)
  // 裁决过的不再出现在待办里。
  assert.equal(store.pending().total, 0)
})

test('a rejection keeps the record unpinned and is not replayable', t => {
  const { store } = makeStore(t)
  const { proposal } = store.propose({ recordId: 'mem_a', reason: goodReason })
  store.decide({ id: proposal.id, decision: 'rejected' })
  assert.equal(store.pending().total, 0)
  assert.throws(
    () => store.decide({ id: proposal.id, decision: 'approved' }),
    /PIN_PROPOSAL_DECIDED/,
    'a decided proposal must not be re-decided — otherwise rejection could be flipped later',
  )
})

test('an unknown proposal id and a bogus decision are both refused', t => {
  const { store } = makeStore(t)
  assert.throws(() => store.decide({ id: 'pin_nope', decision: 'approved' }), /PIN_PROPOSAL_NOT_FOUND/)
  const { proposal } = store.propose({ recordId: 'mem_a', reason: goodReason })
  assert.throws(() => store.decide({ id: proposal.id, decision: 'maybe' }), /PIN_DECISION_INVALID/)
})

test('stale proposals are flagged but kept on disk', t => {
  const { store, advance } = makeStore(t)
  const { proposal } = store.propose({ recordId: 'mem_a', reason: goodReason })
  advance((STALE_AFTER_DAYS + 1) * 24 * 60 * 60 * 1000)
  const listed = store.pending()
  assert.equal(listed.total, 1)
  assert.equal(listed.stale, 1)
  assert.equal(listed.proposals[0].id, proposal.id)
  assert.equal(listed.proposals[0].stale, true)
})

test('the pending list is bounded and newest-first', t => {
  const { store, advance } = makeStore(t)
  for (let index = 0; index < MAX_PENDING_LISTED + 5; index += 1) {
    store.propose({ recordId: `mem_${index}`, reason: goodReason })
    advance(1000)
  }
  const listed = store.pending()
  assert.equal(listed.total, MAX_PENDING_LISTED + 5)
  assert.equal(listed.proposals.length, MAX_PENDING_LISTED)
  // 最新的在最前。
  assert.equal(listed.proposals[0].recordId, `mem_${MAX_PENDING_LISTED + 4}`)
})

test('a corrupt ledger degrades to empty instead of throwing or replaying approvals', t => {
  const { dir, store } = makeStore(t)
  mkdirSync(join(dir), { recursive: true })
  writeFileSync(join(dir, PENDING_PINS_FILE), '{ not json', 'utf8')
  assert.equal(store.pending().total, 0)
  // 仍然可写：一次成功入队会把文件重建成合法 JSON。
  const { created } = store.propose({ recordId: 'mem_a', reason: goodReason })
  assert.equal(created, true)
  const onDisk = JSON.parse(readFileSync(join(dir, PENDING_PINS_FILE), 'utf8'))
  assert.equal(onDisk.version, 1)
  assert.equal(onDisk.proposals.length, 1)
})

test('normalizeLedger drops malformed rows and keeps the first of a duplicate id', () => {
  const ledger = normalizeLedger({
    version: 99,
    proposals: [
      { id: 'p1', recordId: 'm1', reason: '第一条有效理由够长了', status: 'pending' },
      { id: 'p1', recordId: 'm2', reason: '重复 id 应被丢弃', status: 'pending' },
      { id: '', recordId: 'm3', reason: '缺 id', status: 'pending' },
      { id: 'p2', recordId: '', reason: '缺 recordId', status: 'pending' },
      { id: 'p3', recordId: 'm4', reason: '', status: 'pending' },
      null,
      'nope',
      { id: 'p4', recordId: 'm5', reason: '未知 status 归一为 pending', status: 'weird' },
    ],
  })
  assert.equal(ledger.version, 1)
  assert.deepEqual(ledger.proposals.map(item => item.id), ['p1', 'p4'])
  assert.equal(ledger.proposals[1].status, 'pending')
  assert.equal(normalizeLedger('garbage').proposals.length, 0)
  assert.equal(normalizeLedger(null).proposals.length, 0)
})

test('writes are atomic — no temp file is left behind', t => {
  const { dir, store } = makeStore(t)
  store.propose({ recordId: 'mem_a', reason: goodReason })
  const leftovers = readFileSync(join(dir, PENDING_PINS_FILE), 'utf8')
  assert.match(leftovers, /"version": 1/)
  assert.ok(existsSync(join(dir, PENDING_PINS_FILE)))
  // 目录里只有账本本身，没有 .tmp 残留。
  assert.deepEqual(readdirSync(dir).filter(name => name.includes('.tmp')), [])
})

test('MIN_REASON_CHARS is the threshold actually enforced', () => {
  assert.equal(MIN_REASON_CHARS, 10)
  assert.throws(() => validateReason('x'.repeat(MIN_REASON_CHARS - 1)), /至少/)
  assert.equal(validateReason('x'.repeat(MIN_REASON_CHARS)), 'x'.repeat(MIN_REASON_CHARS))
})
