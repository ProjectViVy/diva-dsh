import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createGoogleConnection, todayRange } from '../plugins/dsh-connectors/google-connection.js'
import { GOOGLE_SCOPES } from '../plugins/dsh-connectors/google-assistant.js'

test('OAuth launches once, validates the loopback callback and retains independent settings across restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'diva-google-'))
  let credential
  let launched
  let opens = 0
  let grantScopes = GOOGLE_SCOPES.join(' ')
  let historyCalls = 0
  const options = {
    dbPath: join(dir, 'test.sqlite'), client: { id: 'test-client', secret: 'test-secret' },
    timeZone: async () => 'Asia/Shanghai',
    credentials: {
      resolve: async () => credential && { value: credential },
      set: async (_, value) => { credential = value },
      unset: async () => { credential = undefined },
    },
    openBrowser: async url => { launched = new URL(url); opens++ },
    fetch: async (url, options) => {
      const path = new URL(url).pathname
      if (path === '/token') {
        if (options.body.get('grant_type') === 'authorization_code') assert.ok(options.body.get('code_verifier'))
        return Response.json({ access_token: 'private', refresh_token: 'refresh', expires_in: 3600, scope: grantScopes })
      }
      if (path.endsWith('/userinfo')) return Response.json({ sub: 'account-1', email: 'test@example.com', email_verified: true })
      if (path.endsWith('/profile')) return Response.json({ historyId: '10' })
      if (path.endsWith('/messages')) return Response.json({ messages: [{ id: 'history' }] })
      if (path.endsWith('/me/history')) {
        historyCalls++
        return Response.json({ historyId: '11', history: [{ messagesAdded: [{ message: { id: 'one' } }] }] })
      }
      if (path.endsWith('/messages/history')) return Response.json({ id: 'history', labelIds: ['INBOX'] })
      if (path.endsWith('/one')) return Response.json({ id: 'one', labelIds: ['INBOX'] })
      if (path.endsWith('/freeBusy')) return Response.json({ calendars: { primary: { busy: [] } } })
      throw new Error('Unexpected API')
    },
  }
  let google = createGoogleConnection(options)
  try {
    await Promise.all([google.start(), google.start()])
    assert.equal(opens, 1)
    assert.equal(launched.searchParams.get('code_challenge_method'), 'S256')
    const callback = new URL(launched.searchParams.get('redirect_uri'))
    callback.searchParams.set('code', 'valid')
    callback.searchParams.set('state', 'wrong')
    assert.equal((await fetch(callback)).status, 400)
    callback.searchParams.set('state', launched.searchParams.get('state'))
    assert.equal((await fetch(callback)).status, 200)
    for (let index = 0; (await google.status()).pending && index < 40; index++) await delay(25)
    assert.equal((await google.status()).account, 'test@example.com')
    const delivered = []
    const source = {
      enabled: () => true,
      report: async () => {},
      receive: async trigger => {
        delivered.push(trigger)
        if (delivered.length === 1) throw new Error('Superagent temporarily unavailable')
        return 'duplicate'
      },
    }
    google.attachSource(source)
    await google.sync()
    assert.equal(delivered.length, 0, 'first-sync history stays quiet')
    await google.sync()
    assert.equal(delivered.length, 1)
    assert.match((await google.status()).gmail.error, /temporarily unavailable/)
    await google.close()
    google = createGoogleConnection(options)
    google.attachSource(source)
    await google.sync()
    assert.equal((await google.status()).gmail.added, 0)
    assert.equal((await google.status()).gmail.error, null)
    assert.equal(delivered.length, 2)
    assert.equal(delivered[0].id, delivered[1].id)
    assert.equal(delivered[1].source, 'gmail')
    assert.equal(delivered[1].human, false)
    assert.equal(historyCalls, 2)
    await google.enable('gmail', false)
    await assert.rejects(google.searchMail('Atlas', 1), /Gmail 已暂停/)
    await assert.rejects(google.readMail('one'), /Gmail 已暂停/)
    await google.checkCalendar()
    assert.equal((await google.status()).gmail.enabled, false)
    assert.deepEqual((await google.status()).calendar.availability.busy, [])
    assert.doesNotMatch(JSON.stringify(await google.status()), /private|refresh/)
    await google.start()
    google.cancel()
    assert.equal((await google.status()).pending, false)
    grantScopes = GOOGLE_SCOPES[1]
    await google.start()
    const partial = new URL(launched.searchParams.get('redirect_uri'))
    partial.searchParams.set('code', 'partial')
    partial.searchParams.set('state', launched.searchParams.get('state'))
    assert.equal((await fetch(partial)).status, 200)
    for (let index = 0; (await google.status()).pending && index < 40; index++) await delay(25)
    assert.equal((await google.status()).calendar.granted, true)
    assert.equal((await google.status()).gmail.granted, false)
    await google.disconnect()
    assert.equal((await google.status()).account, null)
    await assert.rejects(google.searchMail('Atlas', 1), /Gmail 只读权限/)
  } finally {
    await google.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('todayRange follows local midnight through a DST transition', () => {
  const { start, end } = todayRange('America/New_York', Date.parse('2026-03-08T15:00:00Z'))
  assert.equal(new Date(start).toISOString(), '2026-03-08T05:00:00.000Z')
  assert.equal(end - start, 23 * 3600000)
})


test('authorization timeout releases the attempt for retry', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'diva-google-'))
  let launches = 0
  const google = createGoogleConnection({
    dbPath: join(dir, 'test.sqlite'), timeout: 15,
    client: { id: 'test', secret: 'test' }, credentials: { resolve: async () => null },
    openBrowser: async () => { launches++ },
  })
  try {
    await google.start()
    await delay(40)
    assert.equal((await google.status()).pending, false)
    assert.match((await google.status()).authError, /超时/)
    await google.start()
    assert.equal(launches, 2)
  } finally {
    await google.close()
    await rm(dir, { recursive: true, force: true })
  }
})
