/**
 * End-to-end injection test.
 *
 * Every piece of the recall path has unit coverage, but until now nothing asserted the
 * whole chain: real `apply()`, a real store, one human message, the real assembly
 * waterfall, and the context that actually reaches the model. Each layer can be green
 * while the block never lands in `assembly.contexts`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { apply } from '../plugins/dsh-mempalace/src/index.mjs'

const SUBJECT = 'subject_00000000-0000-4000-8000-000000000000'

/** Mount the real plugin on a context shaped like the Cordis one DSH provides. */
function mountPlugin(t) {
  const home = mkdtempSync(join(resolve('.artifacts/test-tmp'), 'inject-'))
  const previousHome = process.env.DSH_HOME
  const previousSubject = process.env.DSH_SUBJECT_ID
  process.env.DSH_HOME = home
  process.env.DSH_SUBJECT_ID = SUBJECT

  const handlers = {}
  const child = {}
  const sections = []
  const tools = []
  let apiHandler = null
  const ctx = {
    logger: { warn() {}, info() {}, error() {} },
    on(event, fn) { handlers[event] = fn },
    inject(_deps, fn) {
      fn({
        on(event, fn2) { child[event] = fn2 },
        systemPrompt: { section(definition) { sections.push(definition) } },
        tools: { register(tool) { tools.push(tool) } },
        commands: { register() {} },
      })
    },
    effect() {},
    get(name) { return name === 'connection' ? { requestRejection: () => null } : null },
    webServer: {
      port: 3082,
      register(route) {
        if (!String(route.path).includes('internal')) apiHandler = route.handler
        return () => {}
      },
    },
  }
  apply(ctx, {})

  t.after(() => {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    if (previousSubject === undefined) delete process.env.DSH_SUBJECT_ID
    else process.env.DSH_SUBJECT_ID = previousSubject
    rmSync(home, { recursive: true, force: true })
  })

  async function post(path, body) {
    const req = Readable.from([JSON.stringify(body)])
    Object.assign(req, {
      url: `/dsh-mempalace/api${path}`,
      method: 'POST',
      headers: { host: '127.0.0.1:3082', 'content-type': 'application/json' },
    })
    let status, text
    await apiHandler(req, { writeHead(code) { status = code }, end(value) { text = value } })
    return { status, data: text ? JSON.parse(text) : null }
  }

  return { home, handlers, child, sections, tools, post }
}

/** Seed one memory through the documented public import route. */
async function seed(post, content, { project = 'qq', topic = '记忆卡', timestamp = '2026-10-01T00:00:00.000Z' } = {}) {
  const response = await post('/import', {
    payload: {
      version: 1,
      exportedAt: new Date().toISOString(),
      spaces: [],
      memories: [{
        id: `mem_${Math.abs(hash(content))}`,
        content,
        content_hash: String(Math.abs(hash(`${content}:hash`))).padStart(16, 'e').slice(0, 16),
        project,
        topic,
        source: 'manual-save',
        timestamp,
        session_id: 'session-x',
        importance: 0.8,
        chunk_index: 0,
        parent_id: null,
      }],
      entities: [],
      triples: [],
    },
  })
  assert.equal(response.status, 200)
  return response.data.summary.memories
}

function hash(text) {
  let value = 0
  for (const char of String(text)) value = (value * 31 + char.codePointAt(0)) % 0xffffffff
  return value
}

/** Register a human message, as the plugin's own `session/event` listener would. */
function noteUserMessage(handlers, session, text, seq = 1) {
  handlers['session/event'](session, {
    type: 'user/message',
    seq,
    data: { source: { kind: 'user' }, content: [{ type: 'text', text }] },
  })
}

function emptyAssembly() {
  return { sections: [], contexts: [{ name: 'policy', text: 'policy' }] }
}

const isNative = (() => {
  try { readFileSync(resolve('plugins/dsh-mempalace/node_modules/better-sqlite3/package.json')); return true } catch { return false }
})()

test('one human message lands a recall block in the real assembly', { skip: !isNative && 'native mempalace dependencies are not installed' }, async t => {
  const { handlers, child, tools, post } = mountPlugin(t)
  assert.ok(tools.some(tool => tool.name === 'memory_search'), 'tools must be registered')
  const waterfall = child['system-prompt/assemble']
  assert.equal(typeof waterfall, 'function', 'the waterfall must be registered on the injected child')

  await seed(post, '阶段 C 记忆卡工具已写完，最终确定加四个工具及一个提案通道，模型只能提议常驻不能自己批准。')

  const session = { header: { origin: 'main' }, id: 'sess-1' }
  const agent = { session, delegationDepth: 0 }

  // Without a noted message the plugin contributes nothing.
  const passThrough = await waterfall(emptyAssembly(), { agent }, async () => emptyAssembly())
  assert.equal(passThrough.contexts.length, 1)

  noteUserMessage(handlers, session, '记忆卡加了哪四个工具？')
  const assembled = await waterfall(emptyAssembly(), { agent }, async () => emptyAssembly())
  assert.equal(assembled.contexts.length, 2, 'a recall context must be appended')
  const recall = assembled.contexts.find(context => context.name === 'mempalace:recall')
  assert.ok(recall, 'the context must be named mempalace:recall')
  assert.match(recall.text, /想起的旧事/)
  assert.match(recall.text, /四个工具/, 'the block must carry the memory that answers the question')
  assert.match(recall.text, /不是当前事实/, 'the block must carry its disclaimer')

  // Same message, next step: read from history rather than spend tokens again.
  const second = await waterfall(emptyAssembly(), { agent }, async () => emptyAssembly())
  assert.equal(second.contexts.length, 1, 'the block is injected once per message')

  // Subagents never inherit the injection.
  const subagent = await waterfall(emptyAssembly(), {
    session: { header: { origin: 'subagent' } },
    delegationDepth: 2,
  }, async () => emptyAssembly())
  assert.equal(subagent.contexts.length, 1)

  // An unrelated question must not recall anything.
  noteUserMessage(handlers, session, '今天天气怎么样', 2)
  const offTopic = await waterfall(emptyAssembly(), { agent }, async () => emptyAssembly())
  assert.equal(offTopic.contexts.length, 1, 'off-topic questions must not recall')
})

test('the injected block honours the configured budget and top-K', { skip: !isNative && 'native mempalace dependencies are not installed' }, async t => {
  const { handlers, child, post } = mountPlugin(t)
  for (let index = 0; index < 6; index += 1) {
    await seed(post, `记忆卡召回的第 ${index} 条独立记录，讲的是召回流程与评分。`, {
      timestamp: `2026-10-0${(index % 9) + 1}T00:00:00.000Z`,
      topic: `记忆卡${index}`,
    })
  }
  const session = { header: { origin: 'main' }, id: 'sess-2' }
  noteUserMessage(handlers, session, '记忆卡召回流程与评分是怎么做的')
  const assembled = await child['system-prompt/assemble'](emptyAssembly(), { agent: { session, delegationDepth: 0 } }, async () => emptyAssembly())
  const recall = assembled.contexts.find(context => context.name === 'mempalace:recall')
  assert.ok(recall, 'something must be recalled')
  // Default recallMaxChars is 600; the block must never exceed it by a wide margin.
  assert.ok(recall.text.length <= 600, `block length ${recall.text.length}`)
  const lines = recall.text.split('\n').filter(line => line.startsWith('- '))
  assert.ok(lines.length <= 4, `top-K default is 4, got ${lines.length}`)
})
