import assert from 'node:assert/strict'
import { test } from 'node:test'

test('Gmail advances its cursor only after committing each page, and deduplicates repeated IDs', async () => {
  const { createGoogleAssistant } = await import('../plugins/dsh-connectors/google-assistant.js')
  const seen = []
  const google = createGoogleAssistant({
    token: async () => 'test',
    fetch: async (url) => {
      const path = new URL(url)
      if (path.pathname.endsWith('/history')) {
        const list = id => ({ messagesAdded: [{ message: { id, labelIds: ['INBOX'] } }] })
        return Response.json(path.searchParams.has('pageToken')
          ? { historyId: '9', history: [list('a'), list('b')] }
          : { historyId: '8', nextPageToken: 'next', history: [list('a')] })
      }
      return Response.json({ id: path.pathname.split('/').at(-1), labelIds: ['INBOX'] })
    },
  })
  assert.equal(await google.syncInbox('5', async message => { seen.push(message.id) }), '9')
  assert.deepEqual(seen, ['a', 'b'])
  await assert.rejects(google.syncInbox('5', async () => { throw Error('disk full') }), /disk full/)
})

test('planner subtracts busy blocks and preserves the requested duration', async () => {
  const { earliestFreeSlot } = await import('../plugins/dsh-connectors/google-assistant.js')
  const window = [{ start: 100, end: 400 }]
  assert.deepEqual(earliestFreeSlot(window, [{ start: 110, end: 200 }, { start: 150, end: 240 }], 100), { start: 240, end: 340 })
  assert.equal(earliestFreeSlot(window, [{ start: 160, end: 350 }], 100), null)
})

test('an expired cursor requests a bounded baseline and marks messages for quiet backfill', async () => {
  const { createGoogleAssistant } = await import('../plugins/dsh-connectors/google-assistant.js')
  const google = createGoogleAssistant({
    token: async () => 'test',
    now: () => 864000000,
    fetch: async (url) => {
      const path = new URL(url)
      if (path.pathname.endsWith('/history')) return new Response('', { status: 404 })
      if (path.pathname.endsWith('/profile')) return Response.json({ historyId: '999' })
      if (path.pathname.endsWith('/messages')) {
        assert.equal(path.searchParams.get('q'), 'after:259200')
        assert.equal(path.searchParams.get('maxResults'), '50')
        return Response.json({ messages: [{ id: 'one' }] })
      }
      return Response.json({ id: 'one' })
    },
  })
  const messages = []
  assert.equal(await google.syncInbox('old', async (message, options) => messages.push({ message, options })), '999')
  assert.deepEqual(messages, [{ message: { id: 'one' }, options: { backfill: true } }])
})

test('calendar queries only freeBusy for the primary calendar', async () => {
  const { createGoogleAssistant } = await import('../plugins/dsh-connectors/google-assistant.js')
  const google = createGoogleAssistant({
    token: async () => 'test',
    fetch: async (url, options) => {
      assert.equal(url, 'https://www.googleapis.com/calendar/v3/freeBusy')
      assert.equal(options.method, 'POST')
      assert.deepEqual(JSON.parse(options.body).items, [{ id: 'primary' }])
      return Response.json({ calendars: { primary: { busy: [
        { start: '2026-11-24T10:00:00Z', end: '2026-11-24T11:00:00Z' },
      ] } } })
    },
  })
  const start = Date.parse('2026-11-24T10:00:00Z')
  assert.deepEqual(await google.busyBetween(start, start + 7200000), [{ start, end: start + 3600000 }])
})
