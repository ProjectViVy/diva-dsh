import test from 'node:test'
import assert from 'node:assert/strict'
import { bindUserInsightTool } from '../plugins/dsh-daily/user-insight-tool.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readConfig, writeConfig, writeJsonAtomic } from '../plugins/dsh-daily/job.js'
import { createUserInsight } from '../plugins/dsh-daily/user-insight.js'

test('only the exact main session receives the tool and revocation denies stale calls', async () => {
  let enabled = false
  let runs = 0
  const main = { session: { id: 'orchestrator-main', header: {} } }
  const others = [
    { session: { id: 'orchestrator-lookalike', header: {} } },
    { session: { id: 'ordinary', header: {} } },
    { session: { id: 'worker', header: { parentSession: 'orchestrator-main' } } },
  ]
  const tools = new Map()
  main.ctx = { tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) } } }
  for (const agent of others) agent.ctx = { tools: { register() { assert.fail('unexpected exposure') } } }
  const ctx = { on() { return () => {} } }
  const registration = bindUserInsightTool({
    ctx, agents: { list: () => [main, ...others] }, masterId: () => main.session.id,
    permitted: async () => enabled, run: async () => ({ ran: ++runs }),
  })
  await registration.refresh()
  assert.equal(tools.size, 0)
  enabled = true
  await registration.refresh()
  const tool = tools.get('understand_user')
  assert.deepEqual(await tool.execute({}, { agent: main }), { ran: 1 })
  await assert.rejects(tool.execute({}, { agent: others[0] }), /主会话/)
  enabled = false
  await assert.rejects(tool.execute({}, { agent: main }), /未开启/)
  await registration.refresh()
  assert.equal(tools.size, 0)
  registration.dispose()
})

/* Mirrors the host validator (deepseek-harness snapshotJsonValue): undefined values, NaN, -0,
 * non-plain objects and cycles are refused before a tool result reaches the model. */
function lossless(value, ancestors = new Set()) {
  if (value === null) return true
  if (typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value) && !Object.is(value, -0)
  if (typeof value !== 'object') return false
  if (ancestors.has(value)) return false
  const proto = Object.getPrototypeOf(value)
  ancestors.add(value)
  const ok = Array.isArray(value)
    ? proto === Array.prototype && Reflect.ownKeys(value).length === value.length + 1
      && value.every(item => lossless(item, ancestors))
    : (proto === Object.prototype || proto === null)
      && Object.keys(value).every(key => lossless(value[key], ancestors))
  ancestors.delete(value)
  return ok
}

test('understand_user returns a lossless payload for gmail and local observations', async t => {
  const root = await mkdtemp(join(tmpdir(), 'insight-tool-wire-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeConfig(root, { userInsight: { allowMainSession: true } })
  // Exactly the shape the owner's file had: gmail observations carry url, local ones carry location.
  await writeJsonAtomic(join(root, 'daily', 'user-insight.json'), {
    version: 1,
    sources: { desktop: { identity: 'desktop', error: false }, gmail: { identity: 'account-1', error: false } },
    items: [
      { id: 'id-gmail', source: 'gmail', identity: 'account-1', key: 'k1', fingerprint: 'f1',
        url: 'https://mail.google.com/mail/#all/one', label: 'Aurora review', text: '观察一' },
      { id: 'id-desktop', source: 'desktop', identity: 'desktop', key: 'k2', fingerprint: 'f2',
        location: 'Design handoff.txt', label: 'Design handoff.txt', text: '观察二' },
    ],
    dismissed: [], ranAt: Date.parse('2026-11-25T00:00:00Z'),
  })
  const insight = createUserInsight({
    root: () => root, readConfig, ready: () => true, desktop: async () => null,
    workspaces: () => [], google: () => ({ account: async () => 'account-1' }), edit: async () => [],
  })
  const main = { session: { id: 'orchestrator-main', header: {} } }
  const tools = new Map()
  main.ctx = { tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) } } }
  const registration = bindUserInsightTool({
    ctx: { on() { return () => {} } }, agents: { list: () => [main] }, masterId: () => main.session.id,
    permitted: async () => true,
    // Same composition as the host wiring in index.js: the tick result plus status().items.
    run: async () => ({ ok: true, changed: true, observations: (await insight.status())?.items ?? [] }),
  })
  try {
    await registration.refresh()
    const tool = tools.get('understand_user')
    const payload = await tool.execute({}, { agent: main })
    assert.equal(lossless(payload), true, 'the tool payload must pass the host lossless-JSON rule')
    assert.deepEqual(Object.keys(payload).sort(), ['changed', 'observations', 'ok'])
    const gmail = payload.observations.find(item => item.source === 'gmail')
    const desktop = payload.observations.find(item => item.source === 'desktop')
    assert.equal(gmail.url, 'https://mail.google.com/mail/#all/one')
    assert.equal(Object.hasOwn(gmail, 'location'), false, 'gmail observation must omit location')
    assert.equal(desktop.location, 'Design handoff.txt')
    assert.equal(Object.hasOwn(desktop, 'url'), false, 'local observation must omit url')
    for (const item of payload.observations) {
      assert.equal(Object.entries(item).some(([, value]) => value === undefined), false, 'no key may hold undefined')
    }
    // The pre-fix mapping spread every key, so a missing one became undefined and the host refused it.
    const legacy = payload.observations.map(({ id, source, url, label, location, text }) => ({ id, source, url, label, location, text }))
    assert.equal(lossless(legacy), false, 'the old shape is exactly what the host rejected')
  } finally {
    registration.dispose()
  }
})
