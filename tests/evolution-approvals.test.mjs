// The evolution board approves skill candidates and nothing else. Personas belong to the 人格 panel,
// memory pins to the 记忆卡片 panel — so these cases pin two things: the fold keeps only harness rows,
// and a source that is down degrades to "partial" instead of an empty queue.
import test from 'node:test'
import assert from 'node:assert/strict'
import { collectApprovals, lineDelta, markSuperseded, skillApprovals, sourceOf } from '../plugins/dsh-evolution/src/approvals.mjs'

const at = iso => new Date(iso).toISOString()
const now = Date.parse('2026-12-02T00:00:00Z')

test('the source is read off the request id, never guessed from the target', () => {
  assert.equal(sourceOf('daydream_abc'), 'daydream')
  assert.equal(sourceOf('dream_abc'), 'autodream')
  assert.equal(sourceOf('dream:abc'), 'autodream')
  assert.equal(sourceOf('refine:abc'), 'manual')
  assert.equal(sourceOf(null), 'manual')
})

test('a skill candidate carries its own digest, evidence and line delta', () => {
  const candidate = {
    candidateId: 'c1', skillId: 'reviewed-skill', description: 'Use when testing.',
    bundle: [{ name: 'SKILL.md', content: 'a\nb\nc' }], baselineBundle: [{ name: 'SKILL.md', content: 'a\nb' }],
    evidenceRefs: [{ sessionId: 's1' }, { sessionId: 's1' }, { sessionId: 's2' }],
    bundleDigest: 'd'.repeat(64), requestId: 'daydream_1', stagedAt: at('2026-12-01T00:00:00Z'),
  }
  const [row] = skillApprovals([candidate], now)
  assert.equal(row.id, 'skill:c1')
  assert.equal(row.ownerId, 'c1')
  assert.equal(row.kind, 'skill')
  assert.equal(row.source, 'daydream')
  assert.equal(row.target, 'reviewed-skill')
  assert.equal(row.digest, 'd'.repeat(64))
  assert.deepEqual(row.evidence, { total: 3, sessions: 2, sessionIds: ['s1', 's2'] })
  assert.deepEqual(row.diff, { files: [], added: 1, removed: 0 })
  assert.equal(row.stale, false)
})

test('the older of two candidates for one skill is marked, not removed', () => {
  const rows = skillApprovals([
    { candidateId: 'old', skillId: 's', bundle: [], baselineBundle: [], evidenceRefs: [], stagedAt: at('2026-11-01T00:00:00Z') },
    { candidateId: 'new', skillId: 's', bundle: [], baselineBundle: [], evidenceRefs: [], stagedAt: at('2026-12-01T00:00:00Z') },
  ], now)
  const marked = markSuperseded(rows)
  assert.equal(marked.length, 2)
  assert.equal(marked.find(row => row.ownerId === 'old').supersededBy, 'skill:new')
  assert.equal(marked.find(row => row.ownerId === 'new').supersededBy, null)
})

test('a candidate older than the stale window is labelled, never hidden', () => {
  const [row] = skillApprovals([{ candidateId: 'c', skillId: 's', bundle: [], baselineBundle: [], evidenceRefs: [], stagedAt: at('2026-10-01T00:00:00Z') }], now)
  assert.equal(row.stale, true)
})

test('the board asks exactly one owner', async () => {
  const calls = []
  const result = await collectApprovals({
    call: async (name, path) => {
      calls.push(`${name} ${path}`)
      return { pending: [{ candidateId: 'c1', skillId: 'x', bundle: [], baselineBundle: [], evidenceRefs: [] }] }
    },
    now: () => now,
  })
  assert.deepEqual(calls, ['harness /pending'])
  assert.equal(result.total, 1)
  assert.equal(result.partial, false)
  assert.equal(result.items[0].target, 'x')
})

test('a failed source degrades to partial instead of an empty queue', async () => {
  const result = await collectApprovals({ call: async () => { throw new Error('component is unavailable') }, now: () => now })
  assert.equal(result.ok, true)
  assert.equal(result.partial, true)
  assert.deepEqual(result.failed, ['harness'])
  assert.deepEqual(result.items, [])
  assert.equal(result.total, 0)
})

test('a slow source times out instead of hanging the page', async () => {
  const result = await collectApprovals({ call: () => new Promise(() => {}), now: () => now, timeoutMs: 20 })
  assert.equal(result.partial, true)
  assert.deepEqual(result.failed, ['harness'])
})

test('lineDelta counts changed lines without shipping the bodies', () => {
  const delta = lineDelta([{ name: 'a', content: 'one\ntwo\nthree' }], [{ name: 'a', content: 'one\ntwo' }])
  assert.deepEqual(delta, { added: 1, removed: 0 })
})
