import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizeConfig, readConfig, writeConfig } from '../plugins/dsh-daily/job.js'
import { createUserInsight } from '../plugins/dsh-daily/user-insight.js'

test('old config enables user insight and explicit false survives normalization', () => {
  assert.equal(normalizeConfig({}).config.userInsight.enabled, true)
  assert.equal(normalizeConfig({ userInsight: { enabled: false } }).config.userInsight.enabled, false)
})

test('first run waits for onboarding, observes three scoped sources and hides dismissed and disconnected items', async t => {
  const root = await mkdtemp(join(tmpdir(), 'user-insight-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const desktop = join(root, 'Desktop')
  const workspace = join(root, 'project')
  await Promise.all([mkdir(desktop), mkdir(workspace)])
  await writeFile(join(desktop, 'Design handoff.txt'), 'private file body')
  await writeFile(join(workspace, 'README.md'), '# Project Aurora\nprivate file body')
  let now = Date.parse('2026-11-25T00:00:00Z')
  let ready = false
  let account = 'account-1'
  let readCount = 0
  let edits = 0
  await writeConfig(root, { userInsight: { workspaceIds: ['project'] } })
  const insight = createUserInsight({
    root: () => root, readConfig, now: () => now, ready: () => ready,
    desktop: async () => desktop, workspaces: () => [{ id: 'project', path: workspace, title: 'Project' }],
    google: () => ({
      account: async () => account,
      searchMail: async () => ({ messages: readCount++ ? [] : [{
        id: 'one', subject: 'Aurora review', receivedAt: new Date(now - 1).toISOString(), url: 'https://mail.google.com/mail/#all/one',
      }] }),
    }),
    edit: async evidence => {
      edits++
      assert.doesNotMatch(JSON.stringify(evidence), /private file body/)
      return evidence.map(item => ({ ref: item.ref, text: '观察 ' + item.label }))
    },
  })
  await insight.tick()
  assert.equal(readCount, 0)
  ready = true
  await insight.tick()
  const first = await insight.status()
  assert.deepEqual(Object.keys(first.sources).sort(), ['desktop', 'gmail', 'workspace:project'])
  assert.ok(first.items.some(item => item.url === 'https://mail.google.com/mail/#all/one'))
  assert.ok(first.items.some(item => item.text.includes('Project Aurora')))
  assert.ok(first.items.some(item => item.text.includes('Design handoff.txt')))
  // understand_user returns these very objects; a key holding undefined is rejected by the host
  // ("value is not lossless JSON") even though JSON.stringify would silently drop it.
  for (const item of first.items) {
    assert.equal(Object.entries(item).some(([, value]) => value === undefined), false, 'no key may hold undefined')
    assert.equal(Object.hasOwn(item, 'url'), item.source === 'gmail', 'gmail items carry url, local items do not')
    assert.equal(Object.hasOwn(item, 'location'), item.source !== 'gmail', 'local items carry location, gmail items do not')
  }
  await insight.dismiss(first.items.find(item => item.url).id)
  assert.equal((await insight.status()).items.some(item => item.url), false)
  now += 86400000
  await insight.tick()
  assert.equal(edits, 1, 'unchanged local files and empty increment do not invoke the editor')
  account = null
  assert.equal((await insight.status()).items.some(item => item.source === 'gmail'), false)
  await writeConfig(root, { userInsight: { enabled: false } })
  now += 86400000
  await insight.tick()
  assert.equal(readCount, 2)
})

test('an in-flight result cannot commit after the switch is disabled', async t => {
  const root = await mkdtemp(join(tmpdir(), 'user-insight-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const desktop = join(root, 'Desktop')
  await mkdir(desktop)
  await writeFile(join(desktop, 'project.txt'), '')
  let started, finish
  const waiting = new Promise(resolve => { started = resolve })
  const insight = createUserInsight({
    root: () => root, readConfig, ready: () => true, desktop: async () => desktop,
    edit: async evidence => {
      started()
      await new Promise(resolve => { finish = resolve })
      return [{ ref: evidence[0].ref, text: 'late result' }]
    },
  })
  const running = insight.tick()
  await waiting
  await writeConfig(root, { userInsight: { enabled: false } })
  insight.cancel()
  finish()
  await running
  assert.deepEqual((await insight.status()).items, [])
})

test('explicit main-session runs bypass the timer and respect the independent opt-in', async t => {
  const root = await mkdtemp(join(tmpdir(), 'insight-manual-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const desktop = join(root, 'Desktop')
  await mkdir(desktop)
  let clock = Date.parse('2026-11-25T00:00:00Z')
  const insight = createUserInsight({
    root: () => root, readConfig, now: () => clock, desktop: async () => desktop,
    edit: async items => items.map(item => ({ ref: item.ref, text: item.label })),
  })
  assert.equal((await insight.tick({ manual: true })).reason, 'disabled')
  await writeConfig(root, { userInsight: { allowMainSession: true } })
  await insight.tick()
  await writeFile(join(desktop, 'new-project.txt'), '')
  clock += 60000
  await insight.tick()
  assert.equal((await insight.status()).items.length, 0)
  await writeConfig(root, { userInsight: { enabled: false, allowMainSession: true } })
  assert.deepEqual(await insight.tick({ manual: true }), { ok: true, changed: true })
  assert.equal((await insight.status()).items[0].text, 'new-project.txt')
})
