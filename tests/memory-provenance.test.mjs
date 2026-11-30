import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import test from 'node:test'

import { addManualMemory, createEmptyCard, sessionAnchor } from '../plugins/memory/src/card-engine.mjs'
import { createMemoryService } from '../plugins/memory/src/service.mjs'

process.env.DSH_SUBJECT_ID ??= 'subject_00000000-0000-4000-8000-000000000001'

const SESSION = 'session-21a00f3a-f529-47b1-914f-52043253baa7'

async function makeService(t) {
  const dir = mkdtempSync(join(tmpdir(), 'provenance-'))
  const service = createMemoryService({ stateDir: dir })
  t.after(async () => { await service.dispose(); rmSync(dir, { recursive: true, force: true }) })
  return { dir, service }
}

test('a session id becomes a `session:` anchor, with or without the prefix', () => {
  assert.equal(sessionAnchor(SESSION), `session:${SESSION}`)
  assert.equal(sessionAnchor(`session:${SESSION}`), `session:${SESSION}`)
  // 幂等：已经带前缀的不会被加上第二层。
  assert.equal(sessionAnchor(`session:${SESSION}`), sessionAnchor(`session:${sessionAnchor(SESSION)}`.replace(/^session:session:/, 'session:')))
})

test('a malformed or missing session id yields no anchor instead of throwing', () => {
  for (const bad of ['', '   ', '../evil', 'has space', 'with:colon', 'a'.repeat(200), null, undefined, 42, {}]) {
    assert.equal(sessionAnchor(bad), undefined, `expected undefined for ${JSON.stringify(bad)}`)
  }
})

test('addManualMemory records the anchor in provenance.externalId', () => {
  const card = createEmptyCard()
  addManualMemory(card, { text: '带溯源的记忆', scope: 'local', sessionId: SESSION })
  const record = card.records[0]
  assert.equal(record.provenance.externalId, `session:${SESSION}`)
  assert.equal(record.provenance.source, 'manual')
})

test('without a session id the legacy hash anchor is kept, unchanged', () => {
  const card = createEmptyCard()
  addManualMemory(card, { text: '没有溯源的记忆', scope: 'local' })
  const record = card.records[0]
  assert.match(record.provenance.externalId, /^manual:[0-9a-f]+$/, 'legacy callers keep the content-hash anchor')
})

test('a rejected session id falls back to the legacy anchor rather than failing the write', () => {
  const card = createEmptyCard()
  addManualMemory(card, { text: '形状不对的会话 id', scope: 'local', sessionId: '../etc/passwd' })
  assert.equal(card.records.length, 1, 'the memory is still written')
  assert.match(card.records[0].provenance.externalId, /^manual:/)
})

test('two recaps from the same session both carry the same anchor', () => {
  const card = createEmptyCard()
  addManualMemory(card, { text: '第一轮简报', scope: 'local', sessionId: SESSION })
  addManualMemory(card, { text: '第二轮简报', scope: 'local', sessionId: SESSION })
  assert.equal(card.records.length, 2)
  assert.deepEqual(
    card.records.map(record => record.provenance.externalId),
    [`session:${SESSION}`, `session:${SESSION}`],
  )
})

test('the service passes a valid sessionId through and drops an invalid one', async t => {
  const { service } = await makeService(t)
  await service.action('add', { scope: 'local', text: '经由 service 写入的带溯源记忆', sessionId: SESSION })
  const withAnchor = (await service.snapshot()).records.find(record => record.text.includes('经由 service 写入'))
  assert.equal(withAnchor.provenance.externalId, `session:${SESSION}`)

  await service.action('add', { scope: 'local', text: '经由 service 写入的坏溯源记忆', sessionId: 'not a valid id!' })
  const bad = (await service.snapshot()).records.find(record => record.text.includes('坏溯源记忆'))
  assert.match(bad.provenance.externalId, /^manual:/, 'an invalid id must not be written')
})

test('the anchor roundtrips through the card file, so a restart does not lose it', async t => {
  const { dir, service } = await makeService(t)
  await service.action('add', { scope: 'local', text: '重启后仍要能查到会话的记忆', sessionId: SESSION })
  const stored = (await service.snapshot()).records.find(record => record.text.includes('重启后仍要能查到'))
  assert.equal(stored.provenance.externalId, `session:${SESSION}`)

  // 重新开一个 service 读同一份盘上数据，模拟重启。
  const reopened = createMemoryService({ stateDir: dir })
  t.after(() => reopened.dispose())
  const reread = (await reopened.snapshot()).records.find(record => record.text.includes('重启后仍要能查到'))
  assert.equal(reread.provenance.externalId, `session:${SESSION}`)
})

test('a session anchor is never written into conversationKey', async t => {
  const { service } = await makeService(t)
  await service.action('add', { scope: 'local', text: '不该污染会话 key 的记忆', sessionId: SESSION })
  const stored = (await service.snapshot()).records.find(record => record.text.includes('不该污染会话 key'))
  // conversationKey 有自己的 `group:` / `private:` 分区语义；DSH 的 session id
  // 落在那套规则之外，写进去会破坏可见性判断。
  assert.ok(!String(stored.conversationKey ?? '').includes('session-'), `conversationKey was polluted: ${stored.conversationKey}`)
})
