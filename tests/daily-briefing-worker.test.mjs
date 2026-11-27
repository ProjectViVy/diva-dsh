import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createJob, readBrief, writeConfig } from '../plugins/dsh-daily/job.js'
import { runBriefingWorker } from '../plugins/dsh-daily/briefing-worker.js'
import { readUserInsight } from '../plugins/dsh-daily/user-insight.js'

const start = Date.parse('2026-11-24T00:30:00Z')
const day = 86400000
const mail = { id: 'new-mail', subject: 'Budget approval due today', snippet: 'Please reply before noon', receivedAt: new Date(start - 60000).toISOString(), url: 'https://mail.google.com/mail/#all/thread-1' }
const config = { maxItems: 5, language: 'en', length: 'short', topics: ['AI', 'Dev', 'Design'] }
const selected = { provider: 'fixture', model: 'fixture' }

function model(output) {
  return async function* (request) {
    if (request.tools) {
      assert.deepEqual(request.tools.map(tool => tool.name), ['collect_daily_sources'])
      yield { type: 'block-end', block: { type: 'tool-call', name: 'collect_daily_sources', arguments: '{}' } }
    } else {
      assert.match(JSON.stringify(request.messages), /Budget approval due today/)
      yield { type: 'text-delta', text: JSON.stringify(output) }
    }
  }
}

test('worker calls the connected sources, edits both sections and preserves canonical links', async () => {
  const calls = []
  const result = await runBriefingWorker({
    started: start, since: start - day, timeZone: 'Asia/Shanghai', config,
    selection: selected, stream: model({ attention: [{ ref: 'mail-1', why: 'Requires a reply today', severity: 'high', url: 'https://invented.invalid' }], digest: [{ ref: 'web-1', summary: 'New release', why: 'Matches AI interest' }, { ref: 'web-99', summary: 'Invented' }] }),
    google: {
      availability: async () => ({ gmail: true, calendar: true }),
      async searchMail(query, limit) { calls.push(['gmail', query, limit]); return { messages: [mail] } },
      async calendar(dayStart, zone) { calls.push(['calendar', dayStart, zone]); return [{ start: start + 3600000, end: start + 7200000 }] },
    },
    async search({ query }) { calls.push(['web', query]); return { sources: [{ title: 'Release notes', url: 'https://example.com/releases#top', snippet: 'Published today' }] } },
  })
  assert.deepEqual(calls[0], ['gmail', 'in:inbox after:' + (start - day) / 1000 + ' before:' + (start / 1000 + 1), 15])
  assert.deepEqual(calls[1], ['calendar', start, 'Asia/Shanghai'])
  assert.equal(calls.length, 5)
  assert.equal(result.attention[0].source.url, mail.url)
  assert.equal(result.attention[0].why, 'Requires a reply today')
  assert.ok(result.attention.some(item => item.source.type === 'calendar' && item.evidence.includes('09:30')))
  assert.equal(result.digest.length, 1)
  assert.equal(result.digest[0].url, 'https://example.com/releases')
  assert.equal(result.digest[0].why, 'Matches AI interest · 来自你关注的主题：AI', '没有洞察时依据就是显式兴趣')
  assert.deepEqual(result.digest[0].basis, { kind: 'interest' })
  assert.deepEqual(result.warnings, [])
  assert.equal(result.complete, true)
})

test('failed source is visible, good sources survive, and a failed run cannot advance the cursor', async t => {
  const root = await mkdtemp(join(tmpdir(), 'daily-worker-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  let now = start
  const calls = []
  let fail = false
  const worker = async ({ started, since }) => {
    calls.push([started, since])
    return {
      attention: fail ? [] : [{ key: 'gmail:new-mail', title: mail.subject, source: { type: 'gmail', url: mail.url } }],
      digest: [], warnings: fail ? [{ source: 'Gmail', reason: '暂时不可用' }] : [], complete: !fail,
    }
  }
  const job = createJob({ root, worker, sources: { collect: async () => ({ items: [{ key: 'local', title: 'Local', source: { type: 'todolist' } }], warnings: [] }) }, now: () => now })
  assert.equal((await writeConfig(root, { enabled: true })).ok, true)
  await job.tick()
  assert.equal((await job.status()).digest.lastCompleteAt, new Date(start).toISOString())
  await job.scan({ force: true })
  fail = true
  now += 3600000
  assert.equal((await job.digest({ force: true })).ok, true)
  assert.equal((await job.status()).digest.lastCompleteAt, new Date(start).toISOString())
  const brief = await readBrief(root, '2026-11-24')
  assert.equal(brief.attention.find(item => item.source.type === 'gmail').source.url, mail.url)
  assert.ok(brief.attention.some(item => item.key === 'local'))
  assert.deepEqual(brief.warnings, [{ source: 'Gmail', reason: '暂时不可用' }])
  assert.deepEqual(calls, [[start, start - day], [now, start]])
})

test('a Google failure does not stop browsing and source data cannot create a new destination', async () => {
  const result = await runBriefingWorker({
    started: start, since: start - day, timeZone: 'Asia/Shanghai', config,
    selection: selected,
    stream: async function* ({ tools }) {
      if (tools) yield { type: 'block-end', block: { type: 'tool-call', name: 'collect_daily_sources' } }
      else yield { type: 'text-delta', text: '{"attention":[{"ref":"web-1"}],"digest":[{"ref":"web-1"}]}' }
    },
    google: {
      availability: async () => ({ gmail: true, calendar: false }),
      async searchMail() { throw new Error('private provider response') },
    },
    async search() { return { sources: [{ title: 'Release notes', url: 'https://example.com/releases' }] } },
  })
  assert.equal(result.digest.length, 1)
  assert.equal(result.attention.length, 0)
  assert.equal(result.complete, false)
  assert.deepEqual(result.warnings.map(item => item.source), ['Gmail', 'Google Calendar'])
  assert.doesNotMatch(JSON.stringify(result), /private provider response/)
})

/* ── 三路偏好（E2）：洞察 / 纠正 / 显式兴趣 ───────────────────────────── */

const observation = (id, text, source = 'desktop') => ({ id, source, label: text, text })
const snapshot = (items, dismissed = []) => ({ version: 1, sources: {}, items, dismissed, ranAt: null })
const zh = { maxItems: 3, language: 'zh', length: 'short', topics: ['AI'] }

async function runWithPreferences({ digestConfig = zh, insight, corrections, output = { attention: [], digest: [] }, google } = {}) {
  const queries = []
  const requests = []
  const result = await runBriefingWorker({
    started: start, since: start - day, timeZone: 'Asia/Shanghai',
    config: digestConfig, selection: selected, insight, corrections,
    stream: async function* (request) {
      requests.push(request)
      if (request.tools) yield { type: 'block-end', block: { type: 'tool-call', name: 'collect_daily_sources' } }
      else yield { type: 'text-delta', text: JSON.stringify(output) }
    },
    google: google ?? { availability: async () => ({ gmail: false, calendar: false }) },
    async search({ query }) {
      queries.push(query)
      return { sources: [{ title: 'Result ' + queries.length, url: 'https://example.com/item/' + queries.length }] }
    },
  })
  return { result, queries, requests }
}

test('有洞察时按投影选题：检索用洞察原句，推荐卡 why 与 raw basis 都留依据', async () => {
  const first = 'g'.repeat(64), second = 'h'.repeat(64)
  const { result, queries, requests } = await runWithPreferences({
    insight: async () => snapshot([observation(first, '维护一个 DSH 插件项目', 'gmail'), observation(second, '关注 Live2D 模型接入')]),
    output: {
      attention: [],
      digest: [{ ref: 'web-1', summary: '新版本', why: '与你的项目相关' }, { ref: 'web-2', summary: '插件更新', why: '与观察相关' }],
    },
  })
  assert.deepEqual(queries, ['AI 最新动态', '维护一个 DSH 插件项目 最新动态', '关注 Live2D 模型接入 最新动态'])
  assert.equal(result.digest[0].why, '与你的项目相关 · 来自你关注的主题：AI')
  assert.equal(result.digest[1].why, '与观察相关 · 依据对你的观察：维护一个 DSH 插件项目')
  assert.deepEqual(result.digest[1].basis, { kind: 'insight', id: first, source: 'gmail' })
  assert.deepEqual(result.digest.map(item => item.basis.kind), ['interest', 'insight'])
  const payload = JSON.parse(requests.find(request => !request.tools).messages[0].content[0].text)
  assert.deepEqual(payload.interests, [{ topic: 'AI', type: 'interest' }, { topic: '维护一个 DSH 插件项目', type: 'insight' }, { topic: '关注 Live2D 模型接入', type: 'insight' }])
  assert.deepEqual(payload.excluded, [])
})

test('被否定的观察不参与选题，也不以任何形式回到简报', async () => {
  const dismissedId = 'i'.repeat(64), kept = 'j'.repeat(64)
  const { result, queries } = await runWithPreferences({
    digestConfig: { maxItems: 3, language: 'zh', length: 'short', topics: [] },
    insight: async () => snapshot([observation(dismissedId, '在挑选招聘系统供应商'), observation(kept, '维护一个 DSH 插件项目')], [dismissedId]),
    output: { attention: [], digest: [{ ref: 'web-1', summary: '新版本', why: '相关' }] },
  })
  assert.deepEqual(queries, ['维护一个 DSH 插件项目 最新动态'], '没有显式兴趣时只拿有效洞察选题')
  assert.doesNotMatch(JSON.stringify(result), /招聘/)
  assert.equal(result.digest[0].basis.kind, 'insight')
  assert.equal(result.digest[0].basis.id, kept)
})

test('显式纠正压过显式兴趣与洞察，并在 why 里写明是哪次纠正', async () => {
  const { result, queries, requests } = await runWithPreferences({
    corrections: [{ at: '2026-11-24T20:00:00Z', topics: ['数据平台'], text: '我其实在做数据平台' }],
    insight: async () => snapshot([observation('k'.repeat(64), '关注招聘资讯')]),
    output: { attention: [], digest: [{ ref: 'web-1', summary: '新版本', why: '相关' }] },
  })
  assert.deepEqual(queries, ['数据平台 最新动态', 'AI 最新动态', '关注招聘资讯 最新动态'])
  assert.equal(result.digest[0].why, '相关 · 依据你的纠正「我其实在做数据平台」')
  assert.deepEqual(result.digest[0].basis, { kind: 'correction', at: '2026-11-24T20:00:00.000Z', text: '我其实在做数据平台' })
  const payload = JSON.parse(requests.find(request => !request.tools).messages[0].content[0].text)
  assert.equal(payload.interests[0].type, 'correction')
})

test('长期排除写进 excluded 通知编辑模型，单来源失败仍产卡并留 warnings', async () => {
  const { result, requests } = await runWithPreferences({
    corrections: [{ at: '2026-11-24T20:00:00Z', exclude: ['招聘资讯'], text: '以后别给我推荐招聘资讯' }],
    google: {
      availability: async () => ({ gmail: true, calendar: true }),
      async searchMail() { throw new Error('邮件暂时读不到') },
      async calendar() { throw new Error('日历暂时读不到') },
    },
    output: { attention: [], digest: [{ ref: 'web-1', summary: '新版本', why: '相关' }] },
  })
  assert.equal(result.digest.length, 1, 'Google 两路都失败，公开搜索仍出卡')
  assert.deepEqual(result.warnings.map(item => item.source), ['Gmail', 'Google Calendar'])
  assert.equal(result.complete, false)
  const payload = JSON.parse(requests.find(request => !request.tools).messages[0].content[0].text)
  assert.deepEqual(payload.excluded, ['招聘资讯'])
})

test('作业层：写盘产物带依据、被否定的观察一句都不进 brief、单源缺口进 warnings', async t => {
  const root = await mkdtemp(join(tmpdir(), 'daily-preference-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const dismissedId = 'm'.repeat(64), kept = 'n'.repeat(64)
  await mkdir(join(root, 'daily'), { recursive: true })
  await writeFile(join(root, 'daily', 'user-insight.json'), JSON.stringify(snapshot([
    observation(dismissedId, '在挑选招聘系统供应商'),
    observation(kept, '维护一个 DSH 插件项目', 'gmail'),
  ], [dismissedId])), 'utf8')
  const saved = await writeConfig(root, { enabled: true, digest: { topics: [] } })
  assert.equal(saved.ok, true)

  const job = createJob({
    root,
    sources: { collect: async () => ({ items: [], warnings: [] }) },
    hasPersonalSources: () => true,
    now: () => start,
    worker: input => runBriefingWorker({
      ...input, selection: selected, insight: () => readUserInsight(root),
      stream: async function* (request) {
        if (request.tools) yield { type: 'block-end', block: { type: 'tool-call', name: 'collect_daily_sources' } }
        else yield { type: 'text-delta', text: '{"attention":[],"digest":[{"ref":"web-1","summary":"新版本","why":"相关"}]}' }
      },
      google: {
        availability: async () => ({ gmail: true, calendar: true }),
        async searchMail() { throw new Error('邮件暂时读不到') },
        async calendar() { throw new Error('日历暂时读不到') },
      },
      async search({ query }) {
        return { sources: [{ title: 'Result', url: 'https://example.com/item', snippet: query.slice(0, 10) }] }
      },
    }),
  })
  const run = await job.digest({ force: true })
  assert.equal(run.ok, true)
  const file = JSON.parse(await readFile(join(root, 'daily', '2026-11-24.json'), 'utf8'))
  assert.equal(file.digest.length, 1)
  assert.match(file.digest[0].why, /依据对你的观察：维护一个 DSH 插件项目/)
  assert.deepEqual(file.digest[0].basis, { kind: 'insight', id: kept, source: 'gmail' })
  assert.deepEqual(file.workerWarnings.map(item => item.source), ['Gmail', 'Google Calendar'])
  assert.doesNotMatch(JSON.stringify(file), /招聘/, '被否定的观察不得以任何形式回到产物')
  assert.equal((await readBrief(root, '2026-11-24')).digest[0].why, file.digest[0].why)
})

test('洞察读不到时不拖垮简报：退回配置主题、照常出卡，缺口进 warnings', async () => {
  const { result, queries } = await runWithPreferences({
    insight: async () => { throw new Error('insight file unreadable') },
    output: { attention: [], digest: [{ ref: 'web-1', summary: '新版本', why: '相关' }] },
  })
  assert.deepEqual(queries, ['AI 最新动态'])
  assert.equal(result.digest.length, 1)
  assert.equal(result.digest[0].why, '相关 · 来自你关注的主题：AI')
  assert.deepEqual(result.warnings.at(-1), { source: '用户洞察', reason: '读取失败' }, '缺口进 warnings，排在来源缺口之后')
})

test('空结果不是成功：早退要留 warning 与 stats，而不是静默返回空推荐', async () => {
  let modelCalls = 0
  const result = await runBriefingWorker({
    started: start, since: start - day, timeZone: 'Asia/Shanghai', config,
    selection: selected,
    stream: async function* (request) {
      modelCalls += 1
      if (request.tools) yield { type: 'block-end', block: { type: 'tool-call', name: 'collect_daily_sources' } }
    },
    google: {
      availability: async () => ({ gmail: true, calendar: false }),
      async searchMail() { return { messages: [] } },
    },
    async search() { return { sources: [] } },
  })
  assert.equal(result.attention.length, 0);
  assert.equal(result.digest.length, 0);
  assert.equal(result.complete, false, '空结果不能算完成');
  assert.deepEqual(result.stats, { mail: 0, web: 0, topics: ['AI', 'Dev', 'Design'] });
  assert.deepEqual(result.warnings.map(item => item.source), ['Google Calendar', 'digest'], '日历没连上不算失败来源，一样要说');
  assert.match(result.warnings[1].reason, /搜索 0 条、邮件 0 条/);
  assert.equal(modelCalls, 1, '只发计划调用，不进入编辑调用');
});

test('模型失败要带上 code 与 message，不再只给一句固定文案', async () => {
  await assert.rejects(
    runBriefingWorker({
      started: start, since: start - day, timeZone: 'Asia/Shanghai', config,
      selection: selected,
      stream: async function* () {
        yield { type: 'finish', reason: { kind: 'error', failure: { code: 'INVALID_CREDENTIAL', message: 'the API key resolved from OPENDESIGN_API_KEY is blank' } } };
      },
      google: { availability: async () => ({ gmail: false, calendar: false }) },
      async search() { return { sources: [] } },
    }),
    (error) => {
      assert.match(error.message, /^简报模型调用失败（INVALID_CREDENTIAL：/);
      assert.match(error.message, /OPENDESIGN_API_KEY is blank/);
      return true;
    },
  );
  await assert.rejects(
    runBriefingWorker({
      started: start, since: start - day, timeZone: 'Asia/Shanghai', config,
      selection: selected,
      stream: async function* () { yield { type: 'finish', reason: { kind: 'error' } }; },
      google: { availability: async () => ({ gmail: false, calendar: false }) },
      async search() { return { sources: [] } },
    }),
    /^Error: 简报模型调用失败$/,
  );
});

test('空推荐写进 lastError；readBrief 放行 basis 与 digestStats', async t => {
  const root = await mkdtemp(join(tmpdir(), 'daily-empty-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const worker = async () => ({
    attention: [], digest: [], stats: { mail: 0, web: 0, topics: ['AI'] },
    warnings: [{ source: 'digest', reason: '邮件与搜索都没有结果，本次没有生成推荐（搜索 0 条、邮件 0 条）' }],
    complete: false,
  })
  const job = createJob({ root, worker, sources: { collect: async () => ({ items: [], warnings: [] }) }, now: () => start })
  assert.equal((await writeConfig(root, { enabled: true })).ok, true)
  const run = await job.digest({ force: true })
  assert.equal(run.ok, true)
  const status = await job.status()
  assert.match(status.digest.lastError, /搜索 0 条、邮件 0 条/, '空结果要留下事实');
  const brief = await readBrief(root, '2026-11-24')
  assert.deepEqual(brief.digestStats, { mail: 0, web: 0, topics: ['AI'] })
  assert.equal(brief.digest.length, 0)
  assert.deepEqual(brief.warnings.map(item => item.source), ['digest'])
})

test('readBrief：digest 行放行 basis（只认 kind/text/id），多余字段不投影', async t => {
  const root = await mkdtemp(join(tmpdir(), 'daily-basis-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'daily'), { recursive: true })
  await writeFile(join(root, 'daily', '2026-11-24.json'), JSON.stringify({
    version: 1,
    digest: [{
      title: 'T', summary: 'S', why: '来自你关注的主题：AI', url: 'https://example.com/a',
      source: { label: 'example.com' },
      basis: { kind: 'interest', text: 'AI', id: 'obs-1', extra: 'drop-me' },
    }],
    digestStats: { mail: 3, web: 2, topics: ['AI'] },
  }))
  const brief = await readBrief(root, '2026-11-24')
  assert.deepEqual(brief.digest[0].basis, { kind: 'interest', text: 'AI', id: 'obs-1' })
  assert.equal('extra' in brief.digest[0].basis, false)
  assert.deepEqual(brief.digestStats, { mail: 3, web: 2, topics: ['AI'] })
})
