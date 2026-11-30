import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'

import { createEmptyCard, renderMemoryCard, resolveMemoryCardPaths } from '../plugins/memory/src/card-engine.mjs'
import { createMemoryService } from '../plugins/memory/src/service.mjs'
import { createCardPromptProvider, normalizeCardInjectionConfig } from '../plugins/memory/src/card-prompt.mjs'
import { createBridgeHooks } from '../scripts/lib/surfcore-bridge-hooks.mjs'

process.env.DSH_SUBJECT_ID ??= 'subject_00000000-0000-4000-8000-000000000001'

function record(id, conversationKey, { source = 'qq-group', text = id } = {}) {
  const groupId = conversationKey.startsWith('group:') ? conversationKey.slice('group:'.length) : ''
  const isPrivate = conversationKey.startsWith('private:')
  return {
    id, source, sourceId: id, subjectId: 'subject_00000000-0000-4000-8000-000000000001', revision: 1,
    provenance: {}, relations: {}, platform: 'qq', scope: 'qq', kind: 'event', title: id, text, detail: '',
    tags: [], importance: 50, importanceReasons: [], clarity: 'clear', pinned: false, createdAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(), decaySteps: 0, recallCount: 0, speaker: '', groupId, private: isPrivate,
    manual: false, sensitive: false, botReply: '', isSelf: false, conversationKey,
    isOwner: false, isInitial: false, firstMet: false,
  }
}

function makeCard(...records) {
  const card = createEmptyCard()
  card.records = records
  return card
}

test('QQ rendering isolates groups and applies only configured closed sharing circles', () => {
  const card = makeCard(
    record('群 101 的约定', 'group:101'),
    record('群 202 的计划', 'group:202'),
    record('私聊 303 的事', 'private:303', { source: 'qq-private' }),
  )
  const isolated = renderMemoryCard(card, { platform: 'qq', conversationKey: 'group:101' })
  assert.match(isolated, /群 101 的约定/)
  assert.doesNotMatch(isolated, /群 202 的计划|私聊 303 的事/)

  const shared = renderMemoryCard(card, {
    platform: 'qq', conversationKey: 'group:101',
    config: { sharing: { circles: [{ name: '同圈', groups: ['101', '202'] }] } },
  })
  assert.match(shared, /群 101 的约定/)
  assert.match(shared, /群 202 的计划/)
  assert.doesNotMatch(shared, /私聊 303 的事/)
})

test('only the owner private conversation can read explicitly allowed group memories', () => {
  const card = makeCard(
    record('主人私聊的事', 'private:999', { source: 'qq-private' }),
    record('其他私聊的事', 'private:303', { source: 'qq-private' }),
    record('白名单群的事', 'group:101'),
    record('被拒绝群的事', 'group:202'),
  )
  const options = {
    platform: 'qq', conversationKey: 'private:999',
    config: { sharing: { privateReadsGroups: true, privateGroupIds: ['101'] } },
    runtimeSharing: {
      ownerPrivateKey: 'private:999', privateAllowedGroups: ['101', '202'], privateDeniedGroups: ['202'],
      allowAllWhenEmpty: false,
    },
  }
  const ownerText = renderMemoryCard(card, options)
  assert.match(ownerText, /主人私聊的事/)
  assert.match(ownerText, /白名单群的事/)
  assert.doesNotMatch(ownerText, /其他私聊的事|被拒绝群的事/)
  assert.match(ownerText, /群里的近况（仅主人私聊可见）/)

  const otherText = renderMemoryCard(card, { ...options, conversationKey: 'private:303' })
  assert.match(otherText, /其他私聊的事/)
  assert.doesNotMatch(otherText, /主人私聊的事|白名单群的事|被拒绝群的事/)
})

test('memory service requires a valid QQ conversation key and maps prompt agents through SurfCore sessions', async t => {
  const parent = resolve('.artifacts/test-tmp')
  mkdirSync(parent, { recursive: true })
  const stateDir = mkdtempSync(join(parent, 'memory-context-isolation-'))
  t.after(() => rmSync(stateDir, { recursive: true, force: true }))
  const dataDir = join(stateDir, 'data')
  mkdirSync(dataDir, { recursive: true })
  const paths = resolveMemoryCardPaths(dataDir)
  const card = makeCard(
    record('群 101 的记忆', 'group:101'),
    record('群 202 的记忆', 'group:202'),
    record('私聊 303 的记忆', 'private:303', { source: 'qq-private' }),
  )
  writeFileSync(paths.json, JSON.stringify(card))
  writeFileSync(join(stateDir, 'config.json'), JSON.stringify({ memoryCard: { enabled: true }, cardInjection: { enabled: true } }))
  const qqConfigFile = join(stateDir, 'surfcore', 'config.json')
  mkdirSync(join(dirname(qqConfigFile), 'state'), { recursive: true })
  writeFileSync(qqConfigFile, JSON.stringify({ ownerQQ: '999', allow: { groups: ['101', '202'] }, deny: { groups: [] }, allowAllWhenEmpty: false }))
  writeFileSync(join(dirname(qqConfigFile), 'state', 'sessions.json'), JSON.stringify({ sessions: { 'group:101': 'session-a', 'group:202': 'session-b' } }))

  const service = createMemoryService({ stateDir, qqConfigFile, biliMemory: { neutralizeEntries: items => items } })
  t.after(() => service.dispose())
  assert.equal(await service.context('qq'), '', 'an unscoped QQ context must never use the global card')
  const groupA = await service.context('qq', 'group:101')
  assert.match(groupA, /群 101 的记忆/)
  assert.doesNotMatch(groupA, /群 202 的记忆|私聊 303 的记忆/)
  assert.equal(service.cardPromptConversationKey('session-a'), 'group:101')
  assert.equal(service.cardPromptConversationKey('unknown-session'), '')
  assert.match(service.cardPromptText('qq', 'group:202'), /群 202 的记忆/)

  const provider = createCardPromptProvider({
    resolveConversationKey: agent => service.cardPromptConversationKey(agent?.id),
    read: (platform, key) => service.cardPromptText(platform, key),
    fingerprint: (platform, key) => service.cardPromptFingerprint(platform, key),
    config: () => normalizeCardInjectionConfig({ enabled: true }),
  })
  assert.match(provider.text({ id: 'session-a', session: { header: {} } }), /群 101 的记忆/)
  assert.match(provider.text({ id: 'session-b', session: { header: {} } }), /群 202 的记忆/)
  assert.equal(provider.text({ id: 'unknown-session', session: { header: {} } }), '')
})

test('bridge context cache and IPC request are keyed by QQ conversation', async t => {
  const parent = resolve('.artifacts/test-tmp')
  mkdirSync(parent, { recursive: true })
  const home = mkdtempSync(join(parent, 'memory-context-bridge-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  mkdirSync(join(home, 'memory'), { recursive: true })
  mkdirSync(join(home, 'surfcore', 'state'), { recursive: true })
  writeFileSync(join(home, 'memory', 'runtime.json'), JSON.stringify({ baseUrl: 'http://127.0.0.1:3082', token: 'a'.repeat(64) }))
  writeFileSync(join(home, 'surfcore', 'state', 'sessions.json'), JSON.stringify({ sessions: { 'group:101': 'session-a', 'group:202': 'session-b' } }))
  const requests = []
  const hooks = createBridgeHooks({ home, log() {}, fetchImpl: async (url, options = {}) => {
    if (url.endsWith('/dsh-memory/internal/health')) return new Response('{"ok":true}')
    if (url.endsWith('/dsh-memory/internal/context/qq')) {
      const body = JSON.parse(options.body)
      requests.push({ method: options.method, body })
      return new Response(JSON.stringify({ ok: true, text: `记忆:${body.conversationKey}` }))
    }
    return new Response('{"ok":true}')
  } })
  t.after(() => hooks.stopMemoryOutbox())

  assert.equal(hooks.memoryContextCached('qq'), '', 'missing conversation key fails closed')
  assert.equal(hooks.memoryContextCached('qq', 'bogus'), '', 'invalid conversation key fails closed')
  await hooks.awaitMemoryContext('qq', 'group:101')
  assert.equal(hooks.memoryContextCached('qq', 'group:101'), '记忆:group:101')
  await hooks.awaitMemoryContext('qq', 'group:202')
  assert.equal(hooks.memoryContextCached('qq', 'group:202'), '记忆:group:202')
  assert.deepEqual(requests, [
    { method: 'POST', body: { conversationKey: 'group:101' } },
    { method: 'POST', body: { conversationKey: 'group:202' } },
  ])
})

// ── DV-MEM-005：归队简报落位与投递 ───────────────────────────────────────────
// 简报的历史形态是 `scope:'qq', source:'manual', conversationKey:''`，
// 它命中了私聊分支的 `record.source === 'manual'` 被无条件排除，
// 于是「写进卡里」和「读得到」成了两件事。这一组测试钉死新语义。

function localRecap(id = '归队简报 · 2026-11-30 01:17 · 第 3 轮') {
  const base = record(id, '')
  return {
    ...base, scope: 'local', platform: 'local', manual: true, tags: ['manual', 'recap'],
    importance: 45, source: 'manual', private: false,
  }
}

test('a local recap is visible in every local conversation, including private and keyless', () => {
  const card = makeCard(localRecap(), record('群 101 的约定', 'group:101'))
  for (const conversationKey of ['private:1136523089', 'group:101', '']) {
    const text = renderMemoryCard(card, { platform: 'qq', conversationKey })
    assert.match(text, /归队简报/, `local recap must be visible for "${conversationKey}"`)
  }
})

test('a local recap never reaches the Bilibili context', () => {
  const card = makeCard(localRecap(), record('B站的公开记忆', 'group:101', { source: 'bili-dynamic' }))
  const bili = renderMemoryCard(card, { platform: 'bili' })
  assert.doesNotMatch(bili, /归队简报/, 'local records are machine-scoped and must never cross platforms')
})

test('a local record still honours its own conversation key when it has one', () => {
  const scoped = { ...localRecap('绑定 101 的本机记录'), conversationKey: 'group:101' }
  const card = makeCard(scoped)
  assert.match(renderMemoryCard(card, { platform: 'qq', conversationKey: 'group:101' }), /绑定 101 的本机记录/)
  assert.doesNotMatch(renderMemoryCard(card, { platform: 'qq', conversationKey: 'group:202' }), /绑定 101 的本机记录/)
})

test('a keyless QQ record from another session stays hidden when no key resolves', () => {
  // 隔离语义没有被放宽：只有 local 才享受「无 key 也可见」。
  const card = makeCard({ ...record('无归属的 qq 记录', ''), scope: 'qq', platform: 'qq' })
  assert.doesNotMatch(renderMemoryCard(card, { platform: 'qq', conversationKey: '' }), /无归属的 qq 记录/)
})
