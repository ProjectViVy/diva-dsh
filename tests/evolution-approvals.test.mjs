// The approval board reads three owners and writes none. These cases pin the fold: which half a
// candidate came from, what a session page may show, and what happens when one owner is down.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  collectApprovals, filterScope, lineDelta, markSuperseded, memoryApprovals, personaApprovals,
  skillApprovals, sourceOf,
} from '../plugins/dsh-evolution/src/approvals.mjs'

const at = iso => new Date(iso).toISOString()
const now = Date.parse('2026-12-02T00:00:00Z')

test('the source is read off the request id, never guessed from the target', () => {
  assert.equal(sourceOf('daydream_abc'), 'daydream')
  assert.equal(sourceOf('dream_abc'), 'autodream')
  assert.equal(sourceOf('manual-1'), 'manual')
  assert.equal(sourceOf(undefined), 'manual')
})

test('a skill candidate carries its own digest, evidence sessions and line delta', () => {
  const [row] = skillApprovals([{
    candidateId: 'c1', skillId: 'diva-x', requestId: 'daydream_1', bundleDigest: 'digest',
    description: 'one line', files: ['SKILL.md'], stagedAt: at('2026-12-01T00:00:00Z'),
    evidenceRefs: [{ id: 'event:a', sessionId: 's1' }, { id: 'event:b', sessionId: 's1' }, { id: 'event:c', sessionId: 's2' }],
    bundle: [{ name: 'SKILL.md', content: '# new\nbody' }],
    baselineBundle: [{ name: 'SKILL.md', content: '# old' }],
  }], now)
  assert.equal(row.id, 'skill:c1')
  assert.equal(row.ownerId, 'c1')
  assert.equal(row.source, 'daydream')
  assert.deepEqual(row.evidence.sessionIds, ['s1', 's2'])
  assert.equal(row.evidence.total, 3)
  assert.equal(row.digest, 'digest')
  assert.deepEqual(row.diff, { files: ['SKILL.md'], added: 2, removed: 1 })
  assert.equal(row.stale, false)
})

test('a session page shows only rows whose evidence cites it, and never personas', () => {
  const skills = skillApprovals([{ candidateId: 'c1', skillId: 'diva-x', evidenceRefs: [{ sessionId: 's1' }], stagedAt: at('2026-12-01T00:00:00Z') }], now)
  const personas = personaApprovals([{ candidateId: 'p1', status: 'pending', evidenceIds: ['event:x'], summary: 'm', proposedAt: at('2026-12-01T00:00:00Z') }], now)
  const other = skillApprovals([{ candidateId: 'c2', skillId: 'diva-y', evidenceRefs: [{ sessionId: 's9' }] }], now)
  const scoped = filterScope([...skills, ...personas, ...other], { sessionId: 's1' })
  assert.deepEqual(scoped.map(row => row.id), ['skill:c1'])
  assert.equal(filterScope([...skills, ...personas], {}).length, 2, 'a global view keeps personas')
})

test('the older of two candidates for one target is marked, not removed', () => {
  const items = [
    { id: 'skill:a', kind: 'skill', target: 'diva-x', stagedAt: at('2026-12-01T00:00:00Z') },
    { id: 'skill:b', kind: 'skill', target: 'diva-x', stagedAt: at('2026-12-01T06:00:00Z') },
    { id: 'skill:c', kind: 'skill', target: 'diva-y', stagedAt: at('2026-12-01T00:00:00Z') },
  ]
  const marked = markSuperseded(items)
  assert.equal(marked.length, 3)
  assert.equal(marked.find(item => item.id === 'skill:a').supersededBy, 'skill:b')
  assert.equal(marked.find(item => item.id === 'skill:b').supersededBy ?? null, null)
  assert.equal(marked.find(item => item.id === 'skill:c').supersededBy ?? null, null)
})

test('a memory pin is attributed to its session anchor when it has one', () => {
  const [anchored, loose] = memoryApprovals([
    { id: 'p1', recordId: 'rec1', reason: 'keep this', proposedAt: at('2026-12-01T00:00:00Z'), provenance: { externalId: 'session:s1' } },
    { id: 'p2', recordId: 'rec2', reason: 'keep that', proposedAt: at('2026-12-01T00:00:00Z') },
  ], now)
  assert.deepEqual(anchored.evidence.sessionIds, ['s1'])
  assert.equal(loose.evidence.sessionIds.length, 0)
  assert.equal(anchored.ownerId, 'p1')
})

test('one owner being down degrades the board instead of failing it', async () => {
  const calls = []
  const payload = await collectApprovals({
    sessionId: undefined,
    now: () => now,
    call: async (name) => {
      calls.push(name)
      if (name === 'laputa') throw new Error('component is unavailable')
      if (name === 'harness') return { pending: [{ candidateId: 'c1', skillId: 'diva-x', evidenceRefs: [{ sessionId: 's1' }], stagedAt: at('2026-12-01T00:00:00Z') }] }
      return { proposals: [{ id: 'p1', recordId: 'rec1', reason: 'keep', proposedAt: at('2026-12-01T00:00:00Z') }] }
    },
  })
  assert.deepEqual(calls.sort(), ['harness', 'laputa', 'memory'])
  assert.equal(payload.partial, true)
  assert.deepEqual(payload.failed, ['laputa'])
  assert.equal(payload.items.length, 2, 'the two healthy sources still render')
  assert.equal(payload.globalTotal, 2)
})

test('the session view also reports how much is waiting globally', async () => {
  const payload = await collectApprovals({
    sessionId: 's1',
    now: () => now,
    call: async name => name === 'harness'
      ? { pending: [
        { candidateId: 'c1', skillId: 'diva-x', evidenceRefs: [{ sessionId: 's1' }], stagedAt: at('2026-12-01T00:00:00Z') },
        { candidateId: 'c2', skillId: 'diva-y', evidenceRefs: [{ sessionId: 's2' }], stagedAt: at('2026-12-01T00:00:00Z') },
      ] }
      : {},
  })
  assert.equal(payload.items.length, 1)
  assert.equal(payload.globalTotal, 2)
})

test('lineDelta counts changed lines without shipping the bodies', () => {
  assert.deepEqual(lineDelta([{ name: 'a', content: 'one\ntwo' }], [{ name: 'a', content: 'one\nthree' }]), { added: 1, removed: 1 })
  assert.deepEqual(lineDelta([], []), { added: 0, removed: 0 })
})
