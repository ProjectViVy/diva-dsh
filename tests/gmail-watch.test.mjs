import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createGoogleConnection } from '../plugins/dsh-connectors/google-connection.js'
import { GOOGLE_SCOPES } from '../plugins/dsh-connectors/google-assistant.js'
import { gmailSourceKind, gmailTrigger } from '../plugins/dsh-connectors/gmail-source.js'

const subject = 'Re: Atlas 评审材料'
const from = 'Reviewer <review@example.com>'
const make = (mailSubject = subject, sender = from) => gmailTrigger('user-1', {
  id: 'message-1', threadId: 'thread-1',
  payload: { headers: [{ name: 'Subject', value: mailSubject }, { name: 'From', value: sender }] },
}, '2026-11-24T08:00:00Z')

test('old source configs default to a 15-minute poll with observation disabled', () => {
  const config = gmailSourceKind.schema.parse({})
  assert.equal(config.pollSeconds, 900)
  assert.equal(config.observeNewMail, false)
  assert.equal(gmailSourceKind.scope(make(), config).observed, false)
  assert.equal(gmailSourceKind.schema.safeParse({ pollSeconds: 59 }).success, false)
  assert.equal(gmailSourceKind.schema.safeParse({ observeNewMail: true }).success, false)
})

test('only matching mail enters the GitHub-style inferred admission row', () => {
  const config = gmailSourceKind.schema.parse({
    pollSeconds: 60, observeNewMail: true, subjectContains: 'atlas 评审', fromAddress: 'REVIEW@example.com',
  })
  const created = make()
  assert.equal(created.human, false)
  assert.equal(created.actor.id, '')
  assert.equal('addressed' in created, false)
  assert.deepEqual(gmailSourceKind.scope(created, config), { listened: true, observed: true, row: 'new-mail' })
  assert.equal(gmailSourceKind.scope(make('别的邮件'), config).observed, false)
  assert.equal(gmailSourceKind.scope(make(subject, 'review@example.com.evil'), config).observed, false)
  assert.equal(gmailSourceKind.policy.rows(config)[0].cells.unlistedUnaddressed, true)
})


test('matchAll lets observation start without any filter and admits every mail', () => {
  const config = gmailSourceKind.schema.parse({ observeNewMail: true, matchAll: true })
  assert.equal(config.matchAll, true)
  assert.deepEqual(config.subjectAny, [])
  assert.deepEqual(config.fromAny, [])
  assert.deepEqual(gmailSourceKind.scope(make('任意标题', 'anyone@example.com'), config), { listened: true, observed: true, row: 'new-mail' })
  assert.equal(gmailSourceKind.scope(make('别的邮件'), config).observed, true)
  assert.equal(gmailSourceKind.policy.rows(config)[0].label.zh, '所有新邮件（不过滤）')
  assert.equal(gmailSourceKind.policy.rows(config)[0].cells.unlistedUnaddressed, true)
  assert.equal(gmailSourceKind.policy.rows(gmailSourceKind.schema.parse({ observeNewMail: true, subjectContains: 'atlas' }))[0].label.zh, '匹配的新邮件')
})

test('exclusions still apply with matchAll on, and the admission row counts them', () => {
  const config = gmailSourceKind.schema.parse({
    observeNewMail: true, matchAll: true,
    excludeSubjectAny: ['促销', 'unsubscribe'], excludeFromAny: ['twitter.com'],
  })
  assert.equal(gmailSourceKind.schema.parse({ observeNewMail: true, matchAll: true }).matchAll, true)
  assert.equal(gmailSourceKind.scope(make('限时促销：最后一天', 'news@shop.example.com'), config).observed, false, 'subject exclusion wins')
  assert.equal(gmailSourceKind.scope(make('随手拍', 'notify@twitter.com'), config).observed, false, 'domain exclusion wins')
  assert.equal(gmailSourceKind.scope(make('NOTIFY@X.com 转发', 'notify@x.com'), config).observed, true, 'x.com is not twitter.com')
  assert.equal(gmailSourceKind.scope(make('评审安排', 'lead@example.com'), config).observed, true)
  assert.equal(gmailSourceKind.policy.rows(config)[0].label.zh, '所有新邮件（排除 3 条）')
  assert.equal(gmailSourceKind.policy.rows(config)[0].cells.unlistedUnaddressed, true)
})

test('include mode: any keyword or sender hits, both dimensions must hold together', () => {
  const config = gmailSourceKind.schema.parse({
    observeNewMail: true,
    subjectAny: ['评审', '合同'],
    fromAny: ['example.com', 'boss@other.example'],
  })
  assert.equal(gmailSourceKind.scope(make('Atlas 评审材料', 'someone@example.com'), config).observed, true, 'keyword + domain')
  assert.equal(gmailSourceKind.scope(make('合同待签', 'boss@other.example'), config).observed, true, 'keyword + exact sender')
  assert.equal(gmailSourceKind.scope(make('周报', 'boss@other.example'), config).observed, false, 'sender hit but no keyword')
  assert.equal(gmailSourceKind.scope(make('评审材料', 'nobody@elsewhere.example'), config).observed, false, 'keyword hit but no sender')
  assert.equal(gmailSourceKind.scope(make('促销评审', 'news@shop.example.com'), gmailSourceKind.schema.parse({
    observeNewMail: true, subjectAny: ['评审'], excludeSubjectAny: ['促销'],
  })).observed, false, 'exclusion wins over inclusion')
})

test('exactly one of matchAll, a keyword or a sender is required to enable watching', () => {
  const enabled = extra => gmailSourceKind.schema.safeParse({ observeNewMail: true, ...extra }).success
  assert.equal(enabled({}), false, 'nothing set: still rejected as before')
  assert.equal(enabled({ subjectContains: '   ' }), false, 'blank keyword is not a filter')
  assert.equal(enabled({ fromAddress: '   ' }), false, 'blank sender is not a filter')
  assert.equal(enabled({ matchAll: false }), false, 'explicitly off is not a filter either')
  assert.equal(enabled({ matchAll: true }), true)
  assert.equal(enabled({ subjectContains: 'atlas' }), true)
  assert.equal(enabled({ fromAddress: 'review@example.com' }), true)
  assert.equal(enabled({ subjectAny: ['atlas'] }), true, 'list form enables watching too')
  assert.equal(enabled({ matchAll: false, excludeSubjectAny: ['促销'] }), false, 'exclusions alone cannot replace an include condition')
  assert.equal(gmailSourceKind.schema.safeParse({ subjectContains: 'atlas' }).success, true, 'watch disabled keeps accepting filters')
  assert.equal(gmailSourceKind.schema.safeParse({ matchAll: 'yes' }).success, false, 'matchAll must be a boolean')
  assert.equal(gmailSourceKind.schema.safeParse({ matchAll: true, topic: 'x' }).success, false, 'unknown fields are still rejected')
})

test('filter lists are bounded and sender conditions accept an email or a domain only', () => {
  const bad = extra => gmailSourceKind.schema.safeParse({ observeNewMail: true, ...extra }).success
  assert.equal(bad({ subjectAny: ['x'.repeat(101)] }), false, 'keyword cap')
  assert.equal(bad({ subjectAny: ['ok', ''] }), false, 'empty item is not a keyword')
  assert.equal(bad({ subjectAny: Array.from({ length: 13 }, (_, index) => 'k' + index) }), false, 'item cap')
  assert.equal(bad({ fromAddress: 'not-an-address' }), false, 'legacy sender is validated the old way')
  assert.equal(bad({ fromAny: ['not an address'] }), false, 'sender list validates too')
  assert.equal(bad({ fromAny: ['mail.example.com'] }), true, 'bare domain is a valid sender condition')
  assert.equal(bad({ subjectAny: ['评审'], excludeSubjectAny: ['评审'] }), false, 'same keyword cannot be both kept and dropped')
  const parsed = gmailSourceKind.schema.parse({ observeNewMail: true, subjectAny: ['  评审  ', '评审'] })
  assert.deepEqual(parsed.subjectAny, [{ text: '评审' }], 'trimmed and deduplicated')
  assert.equal(gmailSourceKind.schema.parse({ filterPreference: '  ' }).filterPreference.length > 0, true, 'blank preference falls back to the default sentence')
})

test('old single-value configs are folded into the new lists without losing meaning', () => {
  const config = gmailSourceKind.schema.parse({ pollSeconds: 60, observeNewMail: true, subjectContains: 'atlas', fromAddress: 'REVIEW@example.com' })
  assert.deepEqual(config, {
    pollSeconds: 60,
    observeNewMail: true,
    matchAll: false,
    subjectAny: [{ text: 'atlas' }],
    fromAny: [{ address: 'review@example.com' }],
    excludeSubjectAny: [],
    excludeFromAny: [],
    filterPreference: '评估对用户高价值的，忽略任何营销和社交媒体通知。',
    filterUpdatedAt: '',
    filterReason: '',
    filterWarnings: [],
  })
  assert.equal(gmailSourceKind.scope(make('Atlas 评审', 'review@example.com'), config).observed, true)
  assert.equal(gmailSourceKind.scope(make('Atlas 评审', 'wrong@example.com'), config).observed, false, 'sender filter still applies')
  assert.equal(gmailSourceKind.scope(make('别的邮件', 'review@example.com'), config).observed, false, 'subject filter still applies')
  assert.equal(gmailSourceKind.policy.rows(config)[0].label.zh, '匹配的新邮件')
  assert.equal(gmailSourceKind.schema.safeParse({ observeNewMail: true }).success, false, 'old rejection message path is unchanged')
})

test('no-filter polling only reads new history and never re-reports the same message id', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'diva-gmail-matchall-'))
  let time = Date.UTC(2026, 10, 24, 8, 0, 0)
  const requests = []
  const received = []
  let historyCalls = 0
  const connection = createGoogleConnection({
    dbPath: join(directory, 'mail.sqlite'),
    client: { id: 'test', secret: 'test' },
    now: () => time,
    credentials: { resolve: async () => ({ value: JSON.stringify({
      id: 'gmail-matchall', email: 'test@example.com', clientId: 'test', scopes: GOOGLE_SCOPES, refresh: 'test',
    }) }) },
    fetch: async raw => {
      const url = new URL(raw)
      requests.push(url)
      const path = url.pathname
      if (path === '/token') return Response.json({ access_token: 'test', expires_in: 3600 })
      if (path.endsWith('/profile')) return Response.json({ historyId: '100' })
      if (path.endsWith('/messages')) return Response.json({ messages: [] })
      if (path.endsWith('/history')) {
        historyCalls++
        return Response.json({
          historyId: '101',
          history: [{ messagesAdded: [{ message: { id: 'm-1', threadId: 't-1', labelIds: ['INBOX'] } }] }],
        })
      }
      if (/\/messages\/m-1$/.test(path)) return Response.json({
        id: 'm-1', threadId: 't-1', internalDate: '1795507200000', labelIds: ['INBOX'],
        payload: { headers: [
          { name: 'Subject', value: '一封没有关键词的邮件' },
          { name: 'From', value: 'Noise <noise@example.com>' },
        ] },
      })
      throw new Error('Unexpected Google request: ' + path)
    },
  })
  try {
    const config = gmailSourceKind.schema.parse({ observeNewMail: true, matchAll: true, pollSeconds: 60 })
    connection.attachSource({
      enabled: () => true,
      pollSeconds: () => 60,
      receive: async trigger => { received.push(trigger); return 'stored' },
      report: async () => {},
    })

    await connection.sync(true)
    const baselineQuery = requests.find(url => url.pathname.endsWith('/messages') && url.searchParams.has('q'))
    assert.ok(baselineQuery, 'the first run still takes one bounded baseline page')
    assert.equal(baselineQuery.searchParams.get('q'), 'after:' + Math.floor((time - 7 * 86400000) / 1000))
    assert.equal(baselineQuery.searchParams.get('labelIds'), 'INBOX')
    assert.equal(received.length, 0, 'baseline backfill is committed without dispatch')

    time += 60000
    await connection.sync(true)
    const firstHistory = requests.filter(url => url.pathname.endsWith('/history'))[0]
    assert.equal(historyCalls, 1)
    assert.equal(firstHistory.searchParams.get('startHistoryId'), '100', 'incremental from the stored cursor')
    assert.equal(firstHistory.searchParams.get('historyTypes'), 'messageAdded')
    assert.equal(firstHistory.searchParams.get('labelId'), 'INBOX')
    assert.equal(firstHistory.searchParams.has('q'), false, 'no-filter mode never adds a full-text rescan')
    assert.equal(received.length, 1)
    assert.equal(received[0].meta.messageId, 'm-1')
    assert.equal(received[0].meta.subject, '一封没有关键词的邮件')
    assert.equal(gmailSourceKind.scope(received[0], config).observed, true, 'the mail matches under no-filter mode')

    time += 60000
    await connection.sync(true)
    const secondHistory = requests.filter(url => url.pathname.endsWith('/history'))[1]
    assert.equal(historyCalls, 2)
    assert.equal(secondHistory.searchParams.get('startHistoryId'), '101', 'cursor advanced to the latest history id')
    assert.equal(received.length, 1, 'the same message id is not reported twice')
    assert.equal((await connection.status()).gmail.added, 0)
    assert.equal(requests.filter(url => url.pathname.endsWith('/messages') && url.searchParams.has('q')).length, 1, 'the baseline page is never repeated')
  } finally {
    await connection.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('Gmail automatic sync honors the saved Source interval and pause', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'diva-gmail-watch-'))
  let time = 1795507200000
  let enabled = true
  let interval = 60
  let polls = 0
  const connection = createGoogleConnection({
    dbPath: join(directory, 'mail.sqlite'),
    client: { id: 'test', secret: 'test' },
    now: () => time,
    credentials: { resolve: async () => ({ value: JSON.stringify({
      id: 'gmail-watch-test', email: 'test@example.com', clientId: 'test', scopes: GOOGLE_SCOPES, refresh: 'test',
    }) }) },
    fetch: async raw => {
      const path = new URL(raw).pathname
      if (path === '/token') return Response.json({ access_token: 'test', expires_in: 3600 })
      if (path.endsWith('/profile')) return Response.json({ historyId: '100' })
      if (path.endsWith('/messages')) return Response.json({ messages: [] })
      if (path.endsWith('/history')) {
        polls++
        return Response.json({ historyId: '101', history: [] })
      }
      throw new Error('Unexpected Google request')
    },
  })
  try {
    connection.attachSource({ enabled: () => enabled, pollSeconds: () => interval, report: async () => {} })
    await connection.sync(true)
    time += 59000
    await connection.sync(true)
    assert.equal(polls, 0)
    time += 1000
    await connection.sync(true)
    assert.equal(polls, 1)
    interval = 120
    time += 60000
    await connection.sync(true)
    assert.equal(polls, 1)
    enabled = false
    time += 120000
    await connection.sync(true)
    assert.equal(polls, 1)
    enabled = true
    await connection.sync(true)
    assert.equal(polls, 2)
    assert.equal((await connection.status()).gmail.error, null)
  } finally {
    await connection.close()
    await rm(directory, { recursive: true, force: true })
  }
})
