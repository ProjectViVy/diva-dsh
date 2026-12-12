/**
 * 跨仓契约：surfchannel 的世界区块必须和心流看到的一样。
 *
 * 世界区块刻意复制了心流的两处口径（`entryFromFact` 的字段归一、`describeEntry`
 * 的群聊/私聊行文）。复制是为了让面板不必依赖另一个插件的运行期实现，但复制会漂移，
 * 所以这里用同一批事实同时喂两边，逐字段、逐行对账：
 *
 *   1. 投影：`projectFact(fact).entry` ≡ `entryFromFact(fact)`；
 *   2. 行文：`describeEntryLine(entry)` ≡ `describeEntry(entry).label + body`；
 *   3. 渲染：同一批条目，`renderSnapshot` ≡ `pool.render`（同样的预算与「更早还有」）；
 *   4. 预算常量与 `POOL_DEFAULTS.maxRenderChars` 一致；
 *   5. 空正文两边都拒绝（心流抛 `bad-text`，面板标 `empty-text`）。
 *
 * 任何一项红了，都先确认是「谁改了口径」，再决定改哪一边——不要为了让测试变绿
 * 把两边的断言改松。
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { entryFromFact } from '../plugins/dsh-heartflow/src/world/channel.mjs';
import { POOL_DEFAULTS, createPool, describeEntry } from '../plugins/dsh-heartflow/src/world/pool.mjs';
import {
  SNAPSHOT_BUDGET_CHARS,
  buildWorldPreview,
  describeEntryLine,
  projectFact,
  renderSnapshot,
} from '../plugins/dsh-surfchannel/src/panel/world.mjs';

const AT = 1765000080000;

const fact = (patch = {}) => ({
  v: 1,
  recvAt: AT + 1000,
  at: AT,
  platform: 'qq',
  kind: 'group',
  room: 'group:88123456',
  target: '88123456',
  senderId: '123456789',
  senderName: '阿强',
  messageId: '-2147',
  seq: 77,
  atMe: false,
  quoteTo: '',
  text: '今天这天气真不适合上班',
  media: [],
  ...patch,
});

test('投影与心流 entryFromFact 逐字段一致', () => {
  const cases = [
    fact(),
    fact({ kind: 'private', room: 'private:1136523089', target: '1136523089', senderName: '小满' }),
    fact({ atMe: true }),
    fact({ messageId: '' }),
    fact({ at: undefined }),
    fact({ text: '  前后有空格  ' }),
    fact({ text: `长${'文'.repeat(2500)}` }),
    fact({ senderName: '' }),
  ];
  for (const input of cases) {
    const expected = entryFromFact(input);
    const projected = projectFact(input);
    assert.equal(projected.ok, true, `应当能投影：${JSON.stringify(input).slice(0, 80)}`);
    assert.deepEqual(projected.entry, expected, `与心流不一致：${JSON.stringify(input).slice(0, 120)}`);
  }
});

test('行文与心流 describeEntry 的 label + body 一致', () => {
  const cases = [
    fact(),
    fact({ atMe: true }),
    fact({ kind: 'private', room: 'private:1136523089', target: '1136523089', senderName: '小满' }),
  ];
  for (const input of cases) {
    const entry = entryFromFact(input);
    const expected = describeEntry(entry, { at: entry.at });
    assert.equal(describeEntryLine(entry), `${expected.label}${expected.body}`);
  }
});

test('同一批条目：renderSnapshot 与心流 pool.render 渲染结果逐字相同', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'surfchannel-contract-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pool = createPool({ dir, maxRenderChars: SNAPSHOT_BUDGET_CHARS, ttlMs: Number.MAX_SAFE_INTEGER });
  const inputs = [
    fact({ messageId: '1', at: AT, recvAt: AT + 1, text: '第一条' }),
    fact({ messageId: '2', at: AT + 1000, recvAt: AT + 2, text: '第二条' }),
    fact({ messageId: '3', at: AT + 2000, recvAt: AT + 3, kind: 'private', room: 'private:1136523089', senderName: '小满', text: '私聊的一条', atMe: true }),
  ];
  const entries = [];
  for (const input of inputs) {
    const entry = entryFromFact(input);
    pool.append(entry);
    entries.push(entry);
  }
  const expected = pool.render({ at: AT + 3000, ttlMs: Number.MAX_SAFE_INTEGER, maxChars: SNAPSHOT_BUDGET_CHARS });
  const actual = renderSnapshot(entries, { maxChars: SNAPSHOT_BUDGET_CHARS });
  assert.equal(actual.text, expected);
});

test('快照预算与心流默认值一致', () => {
  assert.equal(SNAPSHOT_BUDGET_CHARS, POOL_DEFAULTS.maxRenderChars);
});

test('空正文：心流拒绝进池，面板也必须标明（不假装她会看到）', () => {
  const empty = fact({ text: '   ' });
  assert.throws(() => entryFromFact(empty), /text 不能为空/);
  assert.deepEqual(projectFact(empty), { ok: false, reason: 'empty-text' });
});

test('到达顺序与观测时刻不一致时，聚合快照仍与 pool.render 相同', (t) => {
  /* 断线补收：先到的可能是更晚说的话。心流按 at 排序渲染，面板也必须如此。 */
  const dir = mkdtempSync(join(tmpdir(), 'surfchannel-contract-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pool = createPool({ dir, maxRenderChars: SNAPSHOT_BUDGET_CHARS, ttlMs: Number.MAX_SAFE_INTEGER });
  const inputs = [
    fact({ messageId: 'late-arrival', at: AT + 2000, recvAt: AT + 1, text: '最后说的、最先到' }),
    fact({ messageId: 'first-said', at: AT, recvAt: AT + 2, text: '最先说的、最后到' }),
    fact({ messageId: 'middle', at: AT + 1000, recvAt: AT + 3, text: '中间说的' }),
  ];
  for (const input of inputs) pool.append(entryFromFact(input));
  const expected = pool.render({ at: AT + 3000, ttlMs: Number.MAX_SAFE_INTEGER, maxChars: SNAPSHOT_BUDGET_CHARS });
  /* 面板拿到的 facts 是 recvAt 升序（到达顺序）。 */
  const facts = inputs.slice().sort((a, b) => a.recvAt - b.recvAt);
  const actual = buildWorldPreview({ facts, window: { id: 'all', label: '全部', since: 0 }, now: AT + 3000 }).snapshot;
  assert.equal(actual, expected);
});
