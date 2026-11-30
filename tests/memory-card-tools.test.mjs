import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import test from 'node:test'

import { createMemoryService } from '../plugins/memory/src/service.mjs'
import { createCardTools, applyCardTools } from '../plugins/memory/src/tools.mjs'

process.env.DSH_SUBJECT_ID ??= 'subject_00000000-0000-4000-8000-000000000001'

async function makeService(t) {
  const dir = mkdtempSync(join(tmpdir(), 'card-tools-'))
  const service = createMemoryService({ stateDir: dir })
  t.after(async () => { await service.dispose(); rmSync(dir, { recursive: true, force: true }) })
  return { dir, service }
}

const tool = (defs, name) => {
  const found = defs.find(definition => definition.name === name)
  assert.ok(found, `${name} should be registered`)
  return found
}

test('the four card tools exist with complete schemas', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  assert.deepEqual(defs.map(definition => definition.name), [
    'memory_card_recall', 'memory_card_remember', 'memory_card_forget', 'memory_card_propose_pin',
  ])
  for (const definition of defs) {
    assert.equal(definition.parameters.type, 'object')
    assert.equal(definition.output.schema.type, 'object')
    assert.equal(typeof definition.output.render, 'function')
    assert.equal(typeof definition.execute, 'function')
    // 回归：DSH 调用 render(exec.arguments, value)——参数在前、值在后。
    assert.deepEqual(
      definition.output.render({ any: true }, { text: `rendered:${definition.name}` }),
      [{ type: 'text', text: `rendered:${definition.name}` }],
      `${definition.name} 的 render 没有按 (args, value) 取值`,
    )
  }
  // 老工具名不得混进来（mempalace 的四个是另一个层面的事）。
  for (const retired of ['memory_card_pin', 'memory_card_update', 'memory_card_merge']) {
    assert.ok(!defs.some(definition => definition.name === retired), `${retired} should not exist`)
  }
})

test('remember writes a local-scoped entry and recall reads it back', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  const written = await tool(defs, 'memory_card_remember').execute(
    { text: '大湿要求重启必须他手动执行，不要让 agent 在会话里跑', importance: 75 },
    {},
  )
  assert.match(written.text, /已记下/)

  const recalled = await tool(defs, 'memory_card_recall').execute({ query: '重启' }, {})
  assert.match(recalled.text, /手动执行/)
  assert.equal(recalled.data.count, 1)

  const records = (await service.snapshot()).records
  const stored = records.find(record => record.text.includes('手动执行'))
  assert.equal(stored.scope, 'local', 'card tools must write local scope, never the QQ board')
  assert.equal(stored.platform, 'local')
  assert.equal(stored.importance, 75)
})

test('remember stamps the calling session, so the entry traces back to that conversation', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  const sessionId = 'session-21a00f3a-f529-47b1-914f-52043253baa7'

  const written = await tool(defs, 'memory_card_remember').execute(
    { text: '这条要能查回原会话' },
    { agent: { id: sessionId } },
  )
  assert.equal(written.data.sessionId, sessionId)

  const stored = (await service.snapshot()).records.find(record => record.text.includes('查回原会话'))
  assert.equal(
    stored.provenance.externalId,
    `session:${sessionId}`,
    '模型写入的卡必须带 session 锚点，否则溯源不变式在这条路径上是空的',
  )
})

test('remember degrades to a content hash when no usable session id is available', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)

  // 没有 exec（夹具或别处直接调用）：不该抛错，退回历史的 `manual:<hash>`。
  await tool(defs, 'memory_card_remember').execute({ text: '没有会话上下文的写入' }, {})
  const fallback = (await service.snapshot()).records.find(record => record.text.includes('没有会话上下文'))
  assert.match(fallback.provenance.externalId, /^manual:/)

  // 形状不合法的 id 一律丢掉，绝不能凭它编出一个假锚点。
  await tool(defs, 'memory_card_remember').execute(
    { text: '会话 id 形状不对的写入' },
    { agent: { id: 'bad id with spaces/' } },
  )
  const bogus = (await service.snapshot()).records.find(record => record.text.includes('形状不对'))
  assert.match(bogus.provenance.externalId, /^manual:/)
})

test('recall filters by keyword and honours the limit', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  await tool(defs, 'memory_card_remember').execute({ text: '甲项目用 SQLite 存归档' }, {})
  await tool(defs, 'memory_card_remember').execute({ text: '乙项目用 Postgres 存指标' }, {})
  const hit = await tool(defs, 'memory_card_recall').execute({ query: 'sqlite' }, {})
  assert.equal(hit.data.count, 1)
  assert.match(hit.text, /SQLite/)
  const limited = await tool(defs, 'memory_card_recall').execute({ limit: 1 }, {})
  assert.equal(limited.data.count, 1)
  const none = await tool(defs, 'memory_card_recall').execute({ query: '不存在的词' }, {})
  assert.equal(none.data.count, 0)
})

test('forget removes a normal entry', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  await tool(defs, 'memory_card_remember').execute({ text: '这条待会儿会被遗忘掉' }, {})
  const before = (await service.snapshot()).records.find(record => record.text.includes('待会儿会被遗忘'))
  assert.ok(before)
  await tool(defs, 'memory_card_forget').execute({ id: before.id }, {})
  const after = (await service.snapshot()).records.find(record => record.id === before.id)
  assert.equal(after, undefined, 'forgotten entries leave the card')
})

test('propose_pin queues a proposal and leaves the record unpinned', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  await tool(defs, 'memory_card_remember').execute({ text: '大湿不喜欢被叫真名，朋友都叫他大湿' }, {})
  const record = (await service.snapshot()).records.find(item => item.text.includes('不喜欢被叫真名'))
  assert.equal(record.pinned, false)

  const proposed = await tool(defs, 'memory_card_propose_pin').execute(
    { id: record.id, reason: '这是一条长期成立的称呼偏好，值得永远记住' },
    {},
  )
  assert.match(proposed.text, /等待用户批准/)
  assert.match(proposed.text, /现在还不是常驻/)

  // 核心断言：提议不改变 pin 状态。
  const still = (await service.snapshot()).records.find(item => item.id === record.id)
  assert.equal(still.pinned, false, 'a proposal must never pin by itself')

  const listed = await service.pendingPins()
  assert.equal(listed.total, 1)
  assert.equal(listed.proposals[0].recordId, record.id)
})

test('propose_pin requires a substantive reason and a real record', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  await tool(defs, 'memory_card_remember').execute({ text: '随便一条记忆' }, {})
  const record = (await service.snapshot()).records[0]

  await assert.rejects(
    () => tool(defs, 'memory_card_propose_pin').execute({ id: record.id, reason: '有用' }, {}),
    /PIN_REASON_REQUIRED/,
  )
  await assert.rejects(
    () => tool(defs, 'memory_card_propose_pin').execute({ id: 'mem_does_not_exist', reason: '一个不存在的记忆也要有足够长的理由' }, {}),
    /PIN_RECORD_NOT_FOUND/,
  )
})

test('proposing the same record twice does not duplicate the queue', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  await tool(defs, 'memory_card_remember').execute({ text: '一条会被重复提议的记忆' }, {})
  const record = (await service.snapshot()).records[0]
  const first = await tool(defs, 'memory_card_propose_pin').execute({ id: record.id, reason: '第一次提议，理由必须足够长才行' }, {})
  const second = await tool(defs, 'memory_card_propose_pin').execute({ id: record.id, reason: '第二次提议，理由必须足够长才行' }, {})
  assert.match(first.text, /已提交常驻提案/)
  assert.match(second.text, /已经有.*待批准/)
  assert.equal((await service.pendingPins()).total, 1)
})

test('approving a proposal is the only path that actually pins', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  await tool(defs, 'memory_card_remember').execute({ text: '批准之后才会常驻的一条记忆' }, {})
  const record = (await service.snapshot()).records[0]
  const proposed = await tool(defs, 'memory_card_propose_pin').execute({ id: record.id, reason: '这条记忆确实值得一个永久常驻位' }, {})

  const decided = await service.decidePin({ id: proposed.data.proposal.id, decision: 'approved', decidedBy: 'owner' })
  assert.equal(decided.pinned, true)

  const pinned = (await service.snapshot()).records.find(item => item.id === record.id)
  assert.equal(pinned.pinned, true)
  // pin 只改 pinned/anchor；clarity 由每日衰减维护推到 vivid（targetClarity 第一行
  // `if (record.pinned) return 'vivid'`）。所以这里断言「不会再掉档」而不是「立刻 vivid」。
  assert.equal(pinned.anchor, true)
  assert.ok(['vivid', 'clear'].includes(pinned.clarity), `unexpected clarity ${pinned.clarity}`)
  assert.equal((await service.pendingPins()).total, 0)
})

test('a rejected proposal keeps the record unpinned and cannot be flipped later', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  await tool(defs, 'memory_card_remember').execute({ text: '被拒绝的一条记忆' }, {})
  const record = (await service.snapshot()).records[0]
  const proposed = await tool(defs, 'memory_card_propose_pin').execute({ id: record.id, reason: '这条记忆理由够长但会被用户拒绝' }, {})

  const rejected = await service.decidePin({ id: proposed.data.proposal.id, decision: 'rejected' })
  assert.equal(rejected.pinned, false)
  const record2 = (await service.snapshot()).records.find(item => item.id === record.id)
  assert.equal(record2.pinned, false)

  await assert.rejects(
    () => service.decidePin({ id: proposed.data.proposal.id, decision: 'approved' }),
    /PIN_PROPOSAL_DECIDED/,
    'a rejection must not be silently flipped to approval afterwards',
  )
})

test('a pinned record cannot be forgotten through the tool', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  await tool(defs, 'memory_card_remember').execute({ text: '先常驻再尝试遗忘的记忆' }, {})
  const record = (await service.snapshot()).records[0]
  const proposed = await tool(defs, 'memory_card_propose_pin').execute({ id: record.id, reason: '这条记忆需要先变成常驻再测试遗忘' }, {})
  await service.decidePin({ id: proposed.data.proposal.id, decision: 'approved' })

  await assert.rejects(
    () => tool(defs, 'memory_card_forget').execute({ id: record.id }, {}),
    /pinned|not found/i,
    'pinned entries are permanent and must survive a forget call',
  )
  const still = (await service.snapshot()).records.find(item => item.id === record.id)
  assert.ok(still, 'the pinned entry is still there')
})

test('pendingPins reports the permanent slots already in use', async t => {
  const { service } = await makeService(t)
  const defs = createCardTools(service)
  await tool(defs, 'memory_card_remember').execute({ text: '第一条要常驻的记忆内容' }, {})
  const record = (await service.snapshot()).records[0]
  const proposed = await tool(defs, 'memory_card_propose_pin').execute({ id: record.id, reason: '这条记忆确实值得一个永久常驻位' }, {})
  await service.decidePin({ id: proposed.data.proposal.id, decision: 'approved' })

  const listed = await service.pendingPins()
  assert.equal(listed.pinnedCount, 1)
  assert.equal(listed.pinned[0].id, record.id)
})

test('applyCardTools registers every definition on the context', async t => {
  const { service } = await makeService(t)
  const registered = []
  applyCardTools({ tools: { register: definition => registered.push(definition.name) } }, service)
  assert.deepEqual(registered, [
    'memory_card_recall', 'memory_card_remember', 'memory_card_forget', 'memory_card_propose_pin',
  ])
})
