import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'

import { createMemoryService } from '../plugins/memory/src/service.mjs'
import {
  CARD_CONTEXT_NAME, CARD_CONTEXT_ORDER, cardInjectionAllowed, createCardPromptProvider,
  normalizeCardInjectionConfig, registerCardPrompt,
} from '../plugins/memory/src/card-prompt.mjs'

process.env.DSH_SUBJECT_ID ??= 'subject_00000000-0000-4000-8000-000000000001'

const agent = (header, id = 'session-test') => ({ id, session: { header } })
const enabled = extra => normalizeCardInjectionConfig({ enabled: true, ...extra })
const provider = options => createCardPromptProvider({ resolveConversationKey: current => current?.id ? 'group:1' : '', ...options })

test('card injection is off by default and excludes only subagents', () => {
  const off = normalizeCardInjectionConfig()
  assert.equal(off.enabled, false)
  assert.equal(off.platform, 'qq')
  assert.equal(off.excludeSubagents, true)

  const config = enabled()
  assert.equal(cardInjectionAllowed(agent({ agentPreset: 'standard' }), config), true)
  assert.equal(cardInjectionAllowed(agent({ agentPreset: 'dsh-superagent-worker' }), config), true)
  // 主 Session 的提示词是 complete 的，runtime context 是它唯一能拿到卡的面。
  assert.equal(cardInjectionAllowed(agent({ agentPreset: 'dsh-superagent-router' }), config), true)
  assert.equal(cardInjectionAllowed(agent({ agentPreset: 'standard', origin: 'subagent' }), config), false)
  assert.equal(cardInjectionAllowed(agent({ agentPreset: 'standard', delegationDepth: 1 }), config), false)
  assert.equal(cardInjectionAllowed(undefined, config), false)
})

test('subagent exclusion is configurable and unknown platforms fall back to qq', () => {
  const config = normalizeCardInjectionConfig({
    enabled: true, platform: 'bili', excludeSubagents: false,
  })
  assert.equal(config.platform, 'bili')
  assert.equal(cardInjectionAllowed(agent({ agentPreset: 'standard', origin: 'subagent' }), config), true)
  assert.equal(cardInjectionAllowed(agent({ agentPreset: 'dsh-superagent-router' }), config), true)
  assert.equal(normalizeCardInjectionConfig({ enabled: true, platform: 'nope' }).platform, 'qq')
  assert.equal(normalizeCardInjectionConfig({ enabled: 'yes' }).enabled, false)
})

test('the provider stays silent while disabled, for excluded agents, and on empty cards', () => {
  let reads = 0
  const cardProvider = provider({
    read: () => { reads += 1; return '【记忆卡】内容' },
    config: () => normalizeCardInjectionConfig(),
  })
  assert.equal(cardProvider.text(agent({ agentPreset: 'standard' })), '')
  assert.equal(reads, 0)

  const on = provider({
    read: () => { reads += 1; return '' },
    config: () => enabled(),
  })
  assert.equal(on.text(agent({ agentPreset: 'standard' })), '')
  assert.equal(reads, 1)
  assert.equal(on.text(agent({ agentPreset: 'standard', origin: 'subagent' })), '')
  assert.equal(reads, 1, 'an excluded agent must not render the card')
})

test('the context text is re-rendered on content change, not on rewrite', () => {
  let reads = 0
  let text = '【记忆卡】第一版'
  let stamp = '1:1'
  const cardProvider = provider({
    read: () => { reads += 1; return text },
    fingerprint: () => stamp,
    config: () => enabled(),
  })
  const who = agent({ agentPreset: 'standard' })
  assert.equal(cardProvider.text(who), '【记忆卡】第一版')
  assert.equal(reads, 1)

  // 同一次指纹 + 同一份内容：直接吃缓存，不再读卡。
  assert.equal(cardProvider.text(who), '【记忆卡】第一版')
  assert.equal(reads, 1)

  // 写者无条件重写了文件（指纹变了）但内容没变：内容判据让它保持稳定。
  stamp = '2:2'
  assert.equal(cardProvider.text(who), '【记忆卡】第一版')
  assert.equal(reads, 2)

  text = '【记忆卡】第二版'
  stamp = '3:3'
  assert.equal(cardProvider.text(who), '【记忆卡】第二版')
})

test('switching the injected platform re-renders even when the source is untouched', () => {
  let reads = []
  let platform = 'qq'
  const config = () => normalizeCardInjectionConfig({ enabled: true, platform })
  const cardProvider = provider({
    read: value => { reads.push(value); return `【记忆卡·${value}】` },
    fingerprint: () => '1:1',
    config,
  })
  const who = agent({ agentPreset: 'standard' })
  assert.equal(cardProvider.text(who), '【记忆卡·qq】')
  platform = 'bili'
  assert.equal(cardProvider.text(who), '【记忆卡·bili】')
  assert.deepEqual(reads, ['qq', 'bili'])
})

test('a failing read degrades to no injection and recovers afterwards', () => {
  const warnings = []
  let failing = true
  const cardProvider = provider({
    read: () => { if (failing) throw new Error('卡损坏'); return '【记忆卡】恢复' },
    config: () => enabled(),
    warn: message => warnings.push(message),
  })
  const who = agent({ agentPreset: 'standard' })
  assert.equal(cardProvider.text(who), '')
  assert.equal(warnings.length, 1)
  failing = false
  assert.equal(cardProvider.text(who), '【记忆卡】恢复')
})

test('registerCardPrompt installs one non-interpolated runtime context and no section', () => {
  const contexts = []
  const sections = []
  const scope = {
    systemPrompt: {
      context: context => { contexts.push(context); return () => {} },
      section: section => { sections.push(section); return () => {} },
    },
  }
  const ctx = { inject: (deps, run) => { assert.deepEqual(deps, ['systemPrompt']); run(scope); return { dispose: async () => {} } } }
  const service = {
    cardInjectionConfig: () => ({ enabled: true }),
    cardPromptConversationKey: id => id === 'session-test' ? 'group:1' : '',
    cardPromptText: () => '【记忆卡】来自服务',
    cardPromptFingerprint: () => '0:0',
  }
  registerCardPrompt(ctx, service)
  assert.equal(sections.length, 0, 'the card must not be a system prompt section')
  assert.equal(contexts.length, 1)
  assert.equal(contexts[0].name, CARD_CONTEXT_NAME)
  assert.equal(contexts[0].order, CARD_CONTEXT_ORDER)
  assert.equal(contexts[0].interpolate, false)
  assert.equal(contexts[0].text({ agent: agent({ agentPreset: 'standard' }) }), '【记忆卡】来自服务')
  assert.equal(contexts[0].text({ agent: agent({ agentPreset: 'dsh-superagent-router' }) }), '【记忆卡】来自服务')
  assert.equal(contexts[0].text({}), '', 'diagnostics without an agent get nothing')
})

test('a context without the systemPrompt capability degrades to a warning', () => {
  const warnings = []
  const result = registerCardPrompt(
    { effect: () => {} },
    { cardInjectionConfig: () => ({ enabled: true }), cardPromptText: () => 'x', cardPromptFingerprint: () => '1:1' },
    { warn: message => warnings.push(message) },
  )
  assert.equal(result, undefined)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /记忆卡注入不可用/)
})

test('the live service renders the owner-facing card for injection', async t => {
  const base = resolve('.artifacts/test-tmp')
  mkdirSync(base, { recursive: true })
  const dir = mkdtempSync(join(base, 'card-prompt-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(resolve(dir, 'config.json'), JSON.stringify({ cardInjection: { enabled: true } }))
  const qqConfigFile = join(dir, 'surfcore/config.json')
  mkdirSync(join(dir, 'surfcore/state'), { recursive: true })
  writeFileSync(qqConfigFile, JSON.stringify({ allow: { groups: ['1'] } }))
  writeFileSync(join(dir, 'surfcore/state/sessions.json'), JSON.stringify({ sessions: { 'group:1': 'session-test' } }))
  // neutralizeEntries 存在时从活卡渲染（生产路径），这里 stub 即可。
  const service = createMemoryService({ stateDir: dir, qqConfigFile, biliMemory: { neutralizeEntries: records => records } })
  t.after(() => service.dispose())
  await service.action('add', { text: '主人今天在接 ActMem 注入', scope: 'local', room: '记忆卡', entryId: 'e4k2p', tags: ['card'], raw: true })
  const text = service.cardPromptText('qq', 'group:1')
  assert.match(text, /主人今天在接 ActMem 注入/)
  assert.match(text, /记忆卡/)
  assert.equal(typeof service.cardPromptFingerprint('qq', 'group:1'), 'string')

  const cardProvider = createCardPromptProvider({
    resolveConversationKey: current => service.cardPromptConversationKey(current?.id),
    read: (platform, key) => service.cardPromptText(platform, key),
    fingerprint: (platform, key) => service.cardPromptFingerprint(platform, key),
    config: () => normalizeCardInjectionConfig(service.cardInjectionConfig()),
  })
  assert.match(cardProvider.text(agent({ agentPreset: 'standard' })), /主人今天在接 ActMem 注入/)
  assert.match(cardProvider.text(agent({ agentPreset: 'dsh-superagent-router' })), /主人今天在接 ActMem 注入/)

  // 关掉开关后立刻不再注入，且不读卡。
  writeFileSync(resolve(dir, 'config.json'), JSON.stringify({ cardInjection: { enabled: false } }))
  assert.equal(cardProvider.text(agent({ agentPreset: 'standard' })), '')
})

// ── DV-MEM-005：无 QQ 会话 key 时的投递回退 ─────────────────────────────────
// 修复前：拿不到 `group:`/`private:` key 就 return ''，于是所有非 QQ 会话
// 永远读不到卡（`memory-card-prompt-qq.md` 长期是 0 字节的根因）。
// 修复后：无 key 时以 `conversationKey: ''` 渲染，由 filterMemoryRecords
// 放行无归属的 `local` 记录、继续挡住有会话归属的记录。

test('a keyless session still receives local records, and only those', () => {
  let asked = []
  const generic = createCardPromptProvider({
    resolveConversationKey: () => '',            // 不是 QQ 会话
    read: (platform, key) => { asked.push(key); return '本机记忆' },
    config: () => enabled(),
  })
  assert.equal(generic.text(agent({ agentPreset: 'standard' })), '本机记忆')
  assert.deepEqual(asked, [''], 'renders with an empty conversation key instead of bailing out')

  // genericFallback:false 恢复旧行为（完全不注入）。
  const strict = createCardPromptProvider({
    resolveConversationKey: () => '',
    read: () => { throw new Error('must not read') },
    config: () => enabled({ genericFallback: false }),
  })
  assert.equal(strict.text(agent({ agentPreset: 'standard' })), '')
})

test('genericFallback defaults to on and unknown values do not enable it accidentally', () => {
  assert.equal(normalizeCardInjectionConfig({ enabled: true }).genericFallback, true)
  assert.equal(normalizeCardInjectionConfig({ enabled: true, genericFallback: false }).genericFallback, false)
  assert.equal(normalizeCardInjectionConfig({ enabled: true, genericFallback: 'yes' }).genericFallback, true)
})
