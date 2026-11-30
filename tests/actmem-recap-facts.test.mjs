import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEFAULT_MAX_FACTS, FACT_DEFAULT_IMPORTANCE, FACT_MAX_CHARS,
  normalizeFact, parseRecap,
} from '../plugins/dsh-actmem-recap/src/parse.mjs'
import { RECAP_INSTRUCTION } from '../plugins/dsh-actmem-recap/src/prompt.mjs'
import { factTitle, rememberFacts } from '../plugins/dsh-actmem-recap/src/remember.mjs'

const SESSION = 'session-21a00f3a-f529-47b1-914f-52043253baa7'
const recapWith = facts => parseRecap(JSON.stringify({ summary: '一份简报', next_action: null, facts }))

test('a fact without a usable source_turn is dropped, not guessed', () => {
  // 这是防编造的主闸门：模型给不出「来自第几轮」就说明它多半在推测。
  for (const bad of [undefined, null, '', 'three', 0, -1, 1.5, {}]) {
    assert.equal(normalizeFact({ text: '某条事实', source_turn: bad }), undefined,
      `source_turn=${JSON.stringify(bad)} must be dropped`)
  }
  assert.deepEqual(normalizeFact({ text: '某条事实', source_turn: 3 }), {
    text: '某条事实', importance: FACT_DEFAULT_IMPORTANCE, sourceTurn: 3,
  })
})

test('a fact without text is dropped', () => {
  for (const bad of [undefined, null, '', '   ', 42, {}]) {
    assert.equal(normalizeFact({ text: bad, source_turn: 1 }), undefined)
  }
})

test('importance is clamped into 1-100 and defaults to 60', () => {
  assert.equal(normalizeFact({ text: 'x', source_turn: 1 }).importance, FACT_DEFAULT_IMPORTANCE)
  assert.equal(normalizeFact({ text: 'x', source_turn: 1, importance: 0 }).importance, 1)
  assert.equal(normalizeFact({ text: 'x', source_turn: 1, importance: 500 }).importance, 100)
  assert.equal(normalizeFact({ text: 'x', source_turn: 1, importance: 73.6 }).importance, 74)
  assert.equal(normalizeFact({ text: 'x', source_turn: 1, importance: 'nope' }).importance, FACT_DEFAULT_IMPORTANCE)
})

test('an overlong fact is truncated to the cap', () => {
  const long = '事'.repeat(FACT_MAX_CHARS + 50)
  const parsed = recapWith([{ text: long, source_turn: 1 }])
  assert.equal(parsed.facts[0].text.length, FACT_MAX_CHARS)
  assert.equal(parsed.truncated, true)
})

test('facts are capped at DEFAULT_MAX_FACTS, keeping the first ones', () => {
  const many = Array.from({ length: DEFAULT_MAX_FACTS + 4 }, (_, index) => ({ text: `事实 ${index}`, source_turn: index + 1 }))
  const parsed = recapWith(many)
  assert.equal(parsed.facts.length, DEFAULT_MAX_FACTS)
  assert.equal(parsed.facts[0].text, '事实 0')
})

test('a missing or malformed facts field yields an empty list, never a failure', () => {
  for (const shape of [undefined, null, 'nope', 42, {}]) {
    const parsed = recapWith(shape)
    assert.deepEqual(parsed.facts, [], `facts=${JSON.stringify(shape)} should degrade to []`)
    assert.equal(parsed.summary, '一份简报', 'the summary still survives')
  }
})

test('one bad fact does not poison the rest of the batch', () => {
  const parsed = recapWith([
    { text: '好的事实', source_turn: 2 },
    { text: '缺轮次', },
    { text: '另一条好的', source_turn: 5 },
  ])
  assert.deepEqual(parsed.facts.map(fact => fact.text), ['好的事实', '另一条好的'])
})

test('the prompt tells the model the facts rules and the source_turn requirement', () => {
  assert.match(RECAP_INSTRUCTION, /facts 要求/)
  assert.match(RECAP_INSTRUCTION, /source_turn/)
  // 防编造的核心句：只写用户明说或确认过的。
  assert.match(RECAP_INSTRUCTION, /明说或确认过/)
  // 并且明确「进度不属于 facts」。
  assert.match(RECAP_INSTRUCTION, /进度/)
})

test('factTitle carries the turn so a human can see where it came from', () => {
  const title = factTitle({ at: '2026-11-30T09:00:00.000Z', turn: 41 })
  assert.match(title, /第 41 轮/)
  assert.ok(title.length <= 80)
  assert.doesNotMatch(factTitle({ at: '2026-11-30T09:00:00.000Z' }), /第/)
})

// ── 端到端：真组件 IPC + 真记忆服务 ─────────────────────────────────────────

// 起一个真实的 memory 组件 IPC：`registerMemoryInternal` 把路由注册到
// ctx.webServer 并返回清理函数，所以要自己接住它交出来的 handler。
async function openMemoryComponent(t, prefix) {
  const { createServer } = await import('node:http')
  const { createMemoryService } = await import('../plugins/memory/src/service.mjs')
  const { registerMemoryInternal } = await import('../plugins/memory/src/internal.mjs')

  const previousHome = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), prefix))
  process.env.DSH_HOME = home
  process.env.DSH_SUBJECT_ID ??= 'subject_00000000-0000-4000-8000-000000000001'
  const service = createMemoryService({ stateDir: join(home, 'memory'), subject: async () => process.env.DSH_SUBJECT_ID })

  let route
  const server = createServer((request, response) => { void route(request, response) })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const disposeInternal = registerMemoryInternal({
    webServer: {
      port: server.address().port,
      register: ({ handler }) => { route = handler; return () => {} },
    },
  }, home, service)

  t.after(async () => {
    disposeInternal()
    await new Promise(resolve => server.close(resolve))
    await service.dispose()
    process.env.DSH_HOME = previousHome
    rmSync(home, { recursive: true, force: true })
  })
  return { home, service }
}


test('rememberFacts writes each fact as its own card record with the session anchor', async t => {
  const { home, service } = await openMemoryComponent(t, 'recap-facts-')
  const written = await rememberFacts({
    home,
    facts: [
      { text: '朋友都叫他大湿，不要用真名称呼', importance: 80, sourceTurn: 3 },
      { text: '他不允许 agent 在会话里自己执行重启', importance: 75, sourceTurn: 9 },
    ],
    at: '2026-11-30T09:00:00.000Z',
    sessionId: SESSION,
    config: { scope: 'local', timeoutMs: 15_000, maxFacts: 5, factImportance: 60 },
  })
  assert.equal(written.stored, 2)
  assert.deepEqual(written.failed, [])

  const records = (await service.snapshot()).records
  const facts = records.filter(record => (record.tags ?? []).includes('fact'))
  assert.equal(facts.length, 2, 'each fact is its own record, not one merged blob')
  for (const record of facts) {
    // 溯源（DV-MEM-003）：每条事实都能反查回原会话。
    assert.equal(record.provenance.externalId, `session:${SESSION}`)
    assert.equal(record.scope, 'local')
    assert.ok(record.tags.includes('recap'))
    assert.match(record.title, /第 \d+ 轮/)
  }
  assert.deepEqual(facts.map(record => record.importance).sort((a, b) => a - b), [75, 80])
})

test('rememberFacts is idempotent for the same fact text', async t => {
  const { home, service } = await openMemoryComponent(t, 'recap-facts-idem-')
  const options = {
    home, at: '2026-11-30T09:00:00.000Z', sessionId: SESSION,
    config: { scope: 'local', timeoutMs: 15_000, maxFacts: 5, factImportance: 60 },
  }
  const first = await rememberFacts({ ...options, facts: [{ text: '同一条事实', importance: 70, sourceTurn: 1 }] })
  const second = await rememberFacts({ ...options, facts: [{ text: '同一条事实', importance: 70, sourceTurn: 1 }] })
  assert.equal(first.stored, 1)
  assert.equal(second.stored, 0)
  assert.equal(second.skipped, 1, 'a duplicate is skipped, not reported as a failure')
  const count = (await service.snapshot()).records.filter(record => record.text.includes('同一条事实')).length
  assert.equal(count, 1)
})

test('rememberFacts tolerates an empty or absent list', async () => {
  const result = await rememberFacts({ home: '/nonexistent', facts: [], at: new Date().toISOString(), config: {} })
  assert.deepEqual(result, { stored: 0, failed: [], skipped: 0 })
  assert.deepEqual(await rememberFacts({ home: '/nonexistent', facts: undefined, at: new Date().toISOString(), config: {} }),
    { stored: 0, failed: [], skipped: 0 })
})
