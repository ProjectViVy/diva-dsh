import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import {
  ContractError, SUBJECT_SCHEMA_VERSION, assertEnvelope, envelope, isSubjectId, normalizeProvenance,
} from '../plugins/_shared/contracts.mjs'

const SUBJECT = 'subject_00000000-0000-4000-8000-000000000000'

const codeOf = (run) => {
  try {
    run()
    assert.fail('expected a ContractError')
  } catch (error) {
    assert.ok(error instanceof ContractError, `expected ContractError, got ${error}`)
    return error.code
  }
}

test('envelope normalizes provenance and keeps unknown fields', () => {
  const result = envelope({
    subjectId: SUBJECT,
    provenance: { source: 'qq', at: '2026-11-03T10:00:00+08:00', externalId: 'msg_1' },
    memoryId: 'mem_1',
  })
  assert.equal(result.memoryId, 'mem_1')
  assert.equal(result.schemaVersion, SUBJECT_SCHEMA_VERSION)
  assert.equal(result.provenance.at, '2026-11-03T02:00:00.000Z')
  assert.equal(result.provenance.externalId, 'msg_1')
})

test('subject ids are subject_ plus a UUID', () => {
  assert.equal(isSubjectId(SUBJECT), true)
  assert.equal(isSubjectId('subject_not-a-uuid'), false)
  assert.equal(isSubjectId(''), false)
})

test('an invalid subject is rejected', () => {
  assert.equal(codeOf(() => envelope({ subjectId: 'x', provenance: { source: 'qq' } })), 'SUBJECT_INVALID')
})

test('provenance requires a source and normalizes timestamps', () => {
  assert.equal(codeOf(() => normalizeProvenance({})), 'PROVENANCE_INVALID')
  assert.equal(codeOf(() => normalizeProvenance({ source: '  ' })), 'PROVENANCE_INVALID')
  assert.equal(codeOf(() => normalizeProvenance({ source: 'qq', at: 'not-a-time' })), 'PROVENANCE_INVALID')
  const normalized = normalizeProvenance({ source: ' qq ', at: '2026-11-03T10:00:00Z' })
  assert.deepEqual(normalized, { source: 'qq', at: '2026-11-03T10:00:00.000Z' })
})

test('a newer schema version is refused', () => {
  assert.equal(codeOf(() => envelope({
    subjectId: SUBJECT,
    schemaVersion: SUBJECT_SCHEMA_VERSION + 1,
    provenance: { source: 'qq' },
  })), 'SCHEMA_UNSUPPORTED')
  assert.equal(codeOf(() => envelope({
    subjectId: SUBJECT,
    schemaVersion: 0,
    provenance: { source: 'qq' },
  })), 'SCHEMA_INVALID')
})

test('assertEnvelope returns the original record', () => {
  const record = envelope({ subjectId: SUBJECT, provenance: { source: 'qq' } })
  assert.equal(assertEnvelope(record), record)
})

test('normalizeProvenance is non-idempotent without `at`, and that limit is documented', async t => {
  // Round 83: omitting `at` fills in "now", so two calls on the same input disagree. That is
  // fine for the current callers (each normalises once and carries the result), but it would
  // silently break any caller that normalises twice and hashes the result. Pin the behaviour
  // and the warning, so a future "let me just call it again" is caught.
  const first = normalizeProvenance({ source: 'actmem' })
  await new Promise(resolve => setTimeout(resolve, 5))
  const second = normalizeProvenance({ source: 'actmem' })
  assert.notEqual(first.at, second.at, '缺 at 时两次结果不同（这是已知且被文档化的行为）')

  // With an explicit `at` it is stable — the form every digest-bearing path must use.
  const explicitA = normalizeProvenance({ source: 'actmem', at: '2026-12-01T00:00:00Z' })
  const explicitB = normalizeProvenance({ source: 'actmem', at: '2026-12-01T00:00:00Z' })
  assert.deepEqual(explicitA, explicitB, '显式 at 时幂等')

  // The warning must be in the source, or the trap returns with the next refactor.
  const source = readFileSync(resolve('plugins/_shared/contracts.mjs'), 'utf8')
  assert.match(source, /NON-idempotent/, '必须写明非幂等')
  assert.match(source, /Pass an explicit `at`/, '必须给出正确用法')

  // The archive sender keeps this safe by normalising once and carrying the result.
  const sender = readFileSync(resolve('plugins/memory/src/archive-out.mjs'), 'utf8')
  assert.match(sender, /provenance = normalizeProvenance\(record\.provenance\)/, '发送方只规范化一次')
  assert.match(sender, /provenance,\n\s*\}/, '规范化结果直接放进 meta，不再重新计算')
})
