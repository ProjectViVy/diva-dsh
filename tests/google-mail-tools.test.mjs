import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGoogleAssistant } from '../plugins/dsh-connectors/google-assistant.js'
import { registerGoogleMailTools } from '../plugins/dsh-connectors/google-mail-tools.js'

test('Gmail search forwards a bounded query and returns citations without fetching full bodies', async () => {
  const google = createGoogleAssistant({
    token: async () => 'test',
    fetch: async raw => {
      const url = new URL(raw)
      if (url.pathname.endsWith('/messages')) {
        assert.equal(url.searchParams.get('q'), 'subject:Atlas newer_than:1d')
        assert.equal(url.searchParams.get('maxResults'), '3')
        return Response.json({ messages: [{ id: 'abc' }] })
      }
      assert.equal(url.searchParams.get('format'), 'metadata')
      return Response.json({
        id: 'abc', threadId: 'thread', internalDate: '1795507200000',
        payload: { headers: [{ name: 'Subject', value: 'Atlas review' }] },
      })
    },
  })
  const messages = await google.searchMail('subject:Atlas newer_than:1d', 3)
  assert.equal(messages[0].subject, 'Atlas review')
  assert.equal(messages[0].id, 'abc')
  assert.match(messages[0].url, /^https:\/\/mail\.google\.com\//)
  assert.equal('body' in messages[0], false)
})

test('Gmail read extracts the plain body of a multipart message and ignores attachments', async () => {
  const encode = text => Buffer.from(text).toString('base64url')
  const google = createGoogleAssistant({
    token: async () => 'test',
    fetch: async raw => {
      assert.equal(new URL(raw).searchParams.get('format'), 'full')
      return Response.json({
        id: 'abc', payload: { parts: [
          { mimeType: 'text/html', body: { data: encode('<p>HTML version</p>') } },
          { mimeType: 'text/plain', body: { data: encode('评审材料已齐') } },
          { mimeType: 'text/plain', filename: 'attachment.txt', body: { data: encode('private attachment') } },
        ] },
      })
    },
  })
  const message = await google.readMail('abc')
  assert.equal(message.body, '评审材料已齐')
})

test('only the main Superagent session receives the two Gmail tools, including an existing agent', async () => {
  const listeners = new Map()
  const tools = new Map()
  const main = { session: { id: 'orchestrator-test', header: {} }, ctx: { tools: {
    register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) },
  } } }
  const other = { session: { id: 'worker-test', header: {} }, ctx: { tools: {
    register() { assert.fail('Gmail is not registered to a worker') },
  } } }
  const ctx = { get: () => ({ list: () => [other, main] }), on: (event, listener) => { listeners.set(event, listener); return () => listeners.delete(event) } }
  const stop = registerGoogleMailTools(ctx, {
    searchMail: async (query, limit, signal) => ({ query, limit, forwardedSignal: Boolean(signal) }),
    readMail: async () => { throw new Error('请先连接 Google 并授予 Gmail 只读权限') },
  }, async () => ({ sourceInstalled: true, evaluationMode: 'observe' }))
  listeners.get('agent/created')({ agent: main })
  assert.deepEqual([...tools.keys()], ['gmail_search', 'gmail_read_message', 'gmail_watch_status'])
  const result = await tools.get('gmail_search').execute({ query: 'Atlas' }, { signal: new AbortController().signal })
  assert.deepEqual(result, { query: 'Atlas', limit: 5, forwardedSignal: true })
  await assert.rejects(tools.get('gmail_read_message').execute({ id: 'abc' }, {}), /Gmail 只读权限/)
  assert.deepEqual(await tools.get('gmail_watch_status').execute(), { sourceInstalled: true, evaluationMode: 'observe' })
  stop()
  assert.equal(tools.size, 0)
})
