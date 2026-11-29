import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_TOPIC_LIMIT, normalizeCorrections, projectPreferences } from '../plugins/dsh-daily/preference.js'

/* 夹具里的观察都是英文短句，方便断言「原句进了检索主题」时不带中文断句干扰。 */
const observation = (id, text, source = 'desktop') => ({ id, source, label: text, text })
const insight = (items, dismissed = []) => ({ version: 1, sources: {}, items, dismissed, ranAt: null })

test('没有洞察也没有纠正时，投影就是配置里的主题：同序同值，依据是显式兴趣', () => {
  const result = projectPreferences({ interests: ['AI 产品', 'Rust', '界面'] })
  assert.deepEqual(result.topics.map(item => item.text), ['AI 产品', 'Rust', '界面'])
  assert.deepEqual(result.topics.map(item => item.basis), [{ kind: 'interest' }, { kind: 'interest' }, { kind: 'interest' }])
  assert.deepEqual(result.excluded, [])
  assert.equal(result.topics.length, DEFAULT_TOPIC_LIMIT)
})

test('被否定（dismiss）的观察不再参与选题，而且不变成主题级排除', () => {
  const dismissedId = 'a'.repeat(64)
  const active = 'b'.repeat(64)
  const result = projectPreferences({
    interests: [],
    insight: insight([observation(dismissedId, '使用者可能在做招聘系统'), observation(active, '在使用 dsh-daily 插件')], [dismissedId]),
  })
  assert.deepEqual(result.topics.map(item => item.text), ['在使用 dsh-daily 插件'])
  assert.equal(result.topics[0].basis.kind, 'insight')
  assert.equal(result.topics[0].basis.id, active)
  assert.deepEqual(result.excluded, [], '观察级否定不等于长期偏好：不产生任何排除')
  assert.doesNotMatch(JSON.stringify(result), /招聘/, '被否定的观察一句话都不能漏进产物')
})

test('没有显式兴趣时，有效洞察自己就能选题（并带 id 与来源当依据引用）', () => {
  const result = projectPreferences({
    interests: [],
    insight: insight([observation('c'.repeat(64), '维护一个 DSH 插件项目', 'gmail'), observation('d'.repeat(64), '关注 Live2D 模型接入', 'desktop')]),
  })
  assert.deepEqual(result.topics.map(item => item.text), ['维护一个 DSH 插件项目', '关注 Live2D 模型接入'])
  assert.deepEqual(result.topics[0].basis, { kind: 'insight', id: 'c'.repeat(64), source: 'gmail' })
})

test('显式兴趣优先占位：三条兴趣占满上限时洞察不挤进来，两条时洞察排在兴趣之后', () => {
  const full = projectPreferences({
    interests: ['AI', 'Rust', '界面'],
    insight: insight([observation('e'.repeat(64), '维护一个 DSH 插件项目')]),
  })
  assert.deepEqual(full.topics.map(item => item.basis.kind), ['interest', 'interest', 'interest'])

  const roomForOne = projectPreferences({
    interests: ['AI', 'Rust'],
    insight: insight([observation('f'.repeat(64), '维护一个 DSH 插件项目')]),
  })
  assert.deepEqual(roomForOne.topics.map(item => item.basis.kind), ['interest', 'interest', 'insight'])
  assert.equal(roomForOne.topics[2].basis.id, 'f'.repeat(64))
})

test('显式纠正排在兴趣与洞察前面，并带上时间与原话当依据', () => {
  const result = projectPreferences({
    interests: ['AI'],
    insight: insight([observation('1'.repeat(64), '关注招聘资讯')]),
    corrections: [{ at: '2026-11-25T04:00:00.000Z', topics: ['数据平台'], text: '我其实在做数据平台' }],
  })
  assert.equal(result.topics[0].text, '数据平台')
  assert.deepEqual(result.topics[0].basis, { kind: 'correction', at: '2026-11-25T04:00:00.000Z', text: '我其实在做数据平台' })
  assert.deepEqual(result.topics.slice(1).map(item => item.text), ['AI', '关注招聘资讯'])
})

test('exclude 是长期偏好：兴趣与提到它的观察都被挡住，且给出排除依据', () => {
  const result = projectPreferences({
    interests: ['招聘资讯', 'AI'],
    insight: insight([observation('2'.repeat(64), '关注招聘资讯与团队扩张')]),
    corrections: [{ at: '2026-11-25T04:00:00.000Z', exclude: ['招聘资讯'], text: '以后别给我推荐招聘资讯' }],
  })
  assert.deepEqual(result.topics.map(item => item.text), ['AI'])
  assert.deepEqual(result.excluded, [{
    text: '招聘资讯',
    basis: { kind: 'correction', at: '2026-11-25T04:00:00.000Z', text: '以后别给我推荐招聘资讯' },
  }])
})

test('冲突以最新显式表达为准：旧的排除可被新的点名撤销，反过来的新排除压过旧点名', () => {
  const revived = projectPreferences({
    interests: [],
    corrections: [
      { at: '2026-11-20T00:00:00.000Z', exclude: ['播客'] },
      { at: '2026-11-25T00:00:00.000Z', topics: ['播客'] },
    ],
  })
  assert.deepEqual(revived.topics.map(item => item.text), ['播客'])
  assert.equal(revived.topics[0].basis.at, '2026-11-25T00:00:00.000Z')
  assert.deepEqual(revived.excluded, [])

  const dropped = projectPreferences({
    interests: ['播客'],
    corrections: [
      { at: '2026-11-20T00:00:00.000Z', topics: ['播客'] },
      { at: '2026-11-25T00:00:00.000Z', exclude: ['播客'] },
    ],
  })
  assert.deepEqual(dropped.topics, [])
  assert.deepEqual(dropped.excluded.map(item => item.text), ['播客'])
})

test('纯函数：不改输入、同样输入同样输出；limit 与坏条目都不抛', () => {
  const interests = ['AI', 'AI', 'Rust']
  const snapshot = insight([observation('3'.repeat(64), '维护插件')], ['4'.repeat(64)])
  const corrections = [{ at: 'not-a-date', topics: ['数据'], exclude: [''] }, null, '坏', { topics: '不是数组' }]
  const before = JSON.stringify({ interests, snapshot, corrections })
  const first = projectPreferences({ interests, snapshot: undefined, insight: snapshot, corrections, limit: 2 })
  const second = projectPreferences({ interests, snapshot: undefined, insight: snapshot, corrections, limit: 2 })
  assert.equal(JSON.stringify({ interests, snapshot, corrections }), before)
  assert.deepEqual(first, second)
  assert.equal(first.topics.length, 2)
  assert.deepEqual(first.topics.map(item => item.text), ['数据', 'AI'])
  assert.deepEqual(projectPreferences({ interests: ['AI'], limit: 0 }).topics, [])
  assert.deepEqual(projectPreferences({}).topics, [])
  assert.deepEqual(normalizeCorrections('不是数组'), [])
})

test('纠正条目内的主题去重并裁到 40 字；没有 at 的纠正按最旧处理', () => {
  const long = '很长'.repeat(60)
  const normalized = normalizeCorrections([
    { topics: ['AI', 'ai', long] },
    { at: '2026-11-25T00:00:00.000Z', topics: ['AI'] },
  ])
  assert.equal(normalized[0].at, Date.parse('2026-11-25T00:00:00.000Z'))
  assert.equal(normalized[1].at, null)
  assert.deepEqual(normalized[1].topics, ['AI', long.slice(0, 40)])
})
