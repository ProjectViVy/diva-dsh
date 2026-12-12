/**
 * surfchannel 面板的客户端契约（不碰真实浏览器）。
 *
 * 这层最容易「看起来对」：页签画出来了、按钮也在，但保存发错了字段、令牌被预填、
 * 世界页停止轮询后还在持续请求、切页没清掉定时器。所以这里用假 React + 假 fetch
 * 真跑 `SurfchannelPage`，把「点了以后发了什么、多久拉一次、切页是否停」断言掉。
 *
 * 假 React 只实现本面板用到的东西：createElement / Fragment / useState / useEffect。
 * 钩子按调用顺序编号（和 React 的规则一致），效果按依赖数组决定是否重跑——这样
 * 「切页 → clearInterval」这类行为才测得到。
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

/* ── 夹具 ────────────────────────────────────────────────────────────────── */

const OVERVIEW = {
  ok: true,
  root: 'C:/tmp/surfchannel',
  watch: { fileExists: true, count: 2, file: 'watch-history.jsonl' },
  align: { links: 1, candidates: 0 },
  qq: { conversations: 1, total: 5, fileExists: true },
  allow: { available: true, groups: ['88123456'], private: [], denyGroups: [], denyPrivate: [], allowAllWhenEmpty: false },
  bili: { available: true, usedToday: 1 },
};
const WATCH = {
  ok: true,
  fileExists: true,
  items: [
    { at: '2026-12-01T10:00:00Z', bvid: 'BV1aa411c7mG', title: '早的', mode: 'meta' },
    { at: '2026-12-07T10:00:00Z', bvid: 'BV1bb411c7mH', title: '晚的', mode: 'frames' },
  ],
};
const ALIGN = {
  ok: true,
  links: [{ id: 'al_1', identities: { qq: { id: '123', name: '阿强' }, bili: { id: '987', name: '强哥' } } }],
  candidates: [],
};
const QQ = {
  ok: true,
  conversations: [{ key: 'group:88123456', count: 2, lastIncomingAt: 1765000000000 }],
  allow: { available: true, groups: ['88123456'], private: [], denyGroups: [], denyPrivate: [], allowAllWhenEmpty: false },
};
const SETTINGS = {
  ok: true,
  root: 'C:/tmp/surfchannel',
  generatedAt: 1765000000000,
  sources: [
    {
      id: 'qq', title: 'QQ（SnowLuma）', state: 'configured', stateDetail: '', file: 'C:/tmp/surfchannel/qq/config.json',
      writable: true, writableReason: '',
      fields: [
        { key: 'httpUrl', type: 'text', label: '网关 HTTP 地址', value: 'http://127.0.0.1:3000' },
        { key: 'wsUrl', type: 'text', label: 'WebSocket 地址（留空推导）', advanced: true, value: '' },
        { key: 'accessToken', type: 'password', label: '访问令牌', hasValue: true },
        { key: 'allow.groups', type: 'list', label: '群白名单（一行一个群号）', value: ['88123456'] },
        { key: 'allow.private', type: 'list', label: '私聊白名单（一行一个 QQ 号）', value: [] },
        { key: 'deny.groups', type: 'list', label: '群黑名单', advanced: true, value: [] },
        { key: 'deny.private', type: 'list', label: '私聊黑名单', advanced: true, value: [] },
        { key: 'allowAllWhenEmpty', type: 'switch', label: '未配置白名单时放行', value: false },
      ],
      facts: [{ label: '房间', value: '1' }],
      notes: ['白名单只管「发去哪」。'],
    },
    {
      id: 'bili', title: 'B站', state: 'configured', stateDetail: '', file: 'C:/tmp/surfchannel/bili/credentials.json',
      writable: true, writableReason: '', revision: 3,
      fields: [{ key: 'biliSend', type: 'switch', label: '允许 B站 私信出站', value: false }],
      facts: [], notes: [],
    },
    {
      id: 'web', title: '联网搜索', state: 'unwired', stateDetail: '未接线', file: '',
      writable: false, writableReason: '没有可写的配置入口。', fields: [], facts: [], notes: [],
    },
  ],
  sourceInstance: { available: true, revision: 1, enabled: true },
  tools: {
    available: true, agents: 1, sessionId: 'orchestrator-abc',
    items: [
      { id: 'outbox', group: '频道出站（回复路径，不是工具）', label: '回复经 surfchannel 来源投递', name: 'surfchannel.channel.send', state: 'ready', detail: '网关 http://127.0.0.1:3000' },
      { id: 'mcp-qq_send_group_message', group: 'QQ MCP 工具面', label: '发群消息', name: 'mcp__snowluma__qq_send_group_message', state: 'closed', detail: '0/1 个活动会话可见' },
    ],
    notes: ['工具清单在会话建立时固定。'],
  },
};
const WORLD = {
  ok: true,
  generatedAt: 1765000000000,
  window: { id: '24h', label: '最近 24 小时', since: 0, available: true },
  windows: [
    { id: 'pending', label: '自心流上次召回', available: false, reason: '心流还没有状态文件' },
    { id: '15m', label: '最近 15 分钟', available: true, reason: '' },
    { id: '1h', label: '最近 1 小时', available: true, reason: '' },
    { id: '24h', label: '最近 24 小时', available: true, reason: '' },
    { id: 'all', label: '全部（最近 N 条）', available: true, reason: '' },
  ],
  windowSource: '按时间窗',
  totals: { facts: 2, rooms: 1, admitted: 2, skipped: 0, more: false },
  rooms: [{ room: 'group:88123456', count: 2, admitted: 2, skipped: 0, lastRecvAt: 1765000001000 }],
  entries: [
    { room: 'group:88123456', at: 1765000000000, recvAt: 1765000000001, senderName: '阿强', atMe: true, admitted: true, reason: '', media: 0, text: '第一句', truncated: false },
    { room: 'group:88123456', at: 1765000001000, recvAt: 1765000000002, senderName: '阿强', atMe: false, admitted: true, reason: '', media: 0, text: '第二句', truncated: false },
  ],
  snapshot: '【群里】阿强 在「group:88123456」说：第一句（@ 了你）\n【群里】阿强 在「group:88123456」说：第二句',
  snapshotDropped: 0,
  snapshotNote: '按窗口聚合渲染，不是某一刻的池子内容。',
};

/* ── 假宿主 ──────────────────────────────────────────────────────────────── */

function setup(options = {}) {
  const requests = [];
  const payloads = [];
  const intervals = new Map();
  const styles = [];
  let nextIntervalId = 1;
  let responseFor = options.responseFor || (() => undefined);
  const hidden = { value: false };

  /* 假 React：单组件多钩子，钩子按调用顺序编号。 */
  let hookValues = [];
  let hookCursor = 0;
  let dirty = false;
  const effectSlots = new Map();
  let pendingEffects = [];

  const sameDeps = (left, right) => Array.isArray(left) && Array.isArray(right)
    && left.length === right.length
    && left.every((value, index) => Object.is(value, right[index]));

  const createElement = (type, props, ...children) => {
    if (typeof type === 'function') {
      const merged = { ...(props || {}) };
      if (children.length > 0) merged.children = children.length === 1 ? children[0] : children;
      return type(merged);
    }
    return { type, props: props || {}, children };
  };

  const react = {
    createElement,
    Fragment: 'fragment',
    useState(initial) {
      const index = hookCursor++;
      if (!(index in hookValues)) hookValues[index] = initial;
      const set = next => {
        const value = typeof next === 'function' ? next(hookValues[index]) : next;
        if (!Object.is(value, hookValues[index])) {
          hookValues[index] = value;
          dirty = true;
        }
      };
      return [hookValues[index], set];
    },
    useEffect(fn, deps) {
      const index = hookCursor++;
      pendingEffects.push({ index, fn, deps });
    },
  };

  const document = {
    get hidden() { return hidden.value; },
    head: { appendChild(node) { styles.push(node); } },
    createElement: () => ({ setAttribute() {}, remove() {}, textContent: '' }),
  };

  const fetch = async (url, init) => {
    requests.push(String(url));
    if (init && typeof init.body === 'string') {
      try { payloads.push({ url: String(url), body: JSON.parse(init.body) }); } catch { /* 非 JSON 请求体不记 */ }
    }
    const value = responseFor(String(url));
    if (value === undefined) throw new Error(`没有为 ${url} 准备应答`);
    if (value instanceof Error) throw value;
    if (value && value.__httpError) {
      return { ok: false, status: value.status || 500, json: async () => value.body };
    }
    return { ok: true, status: 200, json: async () => value };
  };

  const source = readFileSync(new URL('../plugins/dsh-surfchannel/client.js', import.meta.url), 'utf8');
  let captured = null;
  runInNewContext(source, {
    window: { __ModuleLoader__: { load(spec) { captured = spec; } } },
    document,
    fetch,
    setInterval(callback) {
      const id = nextIntervalId++;
      intervals.set(id, callback);
      return id;
    },
    clearInterval(id) { intervals.delete(id); },
    console,
  });
  const mod = captured.factory(() => react);
  const page = mod.__test.SurfchannelPage;

  function render() {
    hookCursor = 0;
    pendingEffects = [];
    dirty = false;
    return page({});
  }

  let lastTree = null;
  async function flush(rounds = 12) {
    lastTree = render();
    for (let round = 0; round < rounds; round += 1) {
      let ranEffect = false;
      for (const effect of pendingEffects) {
        const previous = effectSlots.get(effect.index);
        if (previous && sameDeps(previous.deps, effect.deps)) continue;
        if (previous && typeof previous.cleanup === 'function') previous.cleanup();
        const cleanup = effect.fn();
        effectSlots.set(effect.index, { deps: effect.deps, cleanup });
        ranEffect = true;
      }
      await new Promise(resolve => setImmediate(resolve));
      if (dirty) {
        lastTree = render();
        continue;
      }
      if (!ranEffect) break;
      lastTree = render();
    }
    return lastTree;
  }

  async function click(tree, label) {
    const node = findNode(tree, candidate => candidate.type === 'button' && textOf(candidate).trim() === label);
    assert.ok(node, `找不到按钮「${label}」`);
    node.props.onClick();
    return flush();
  }

  async function tick() {
    for (const callback of [...intervals.values()]) await callback();
    return flush();
  }

  return {
    mod,
    page,
    requests,
    payloads,
    intervals,
    styles,
    hidden,
    flush,
    click,
    tick,
    setResponder(fn) { responseFor = fn; },
    unmount() { for (const callback of [...intervals.values()]) clearInterval(callback); },
  };
}

/* ── 树工具 ──────────────────────────────────────────────────────────────── */

function nodes(tree, out = []) {
  if (tree === null || tree === undefined) return out;
  if (Array.isArray(tree)) { for (const item of tree) nodes(item, out); return out; }
  if (typeof tree !== 'object') return out;
  out.push(tree);
  if (tree.children) nodes(tree.children, out);
  return out;
}

function textOf(tree) {
  if (tree === null || tree === undefined) return '';
  if (Array.isArray(tree)) return tree.map(textOf).join(' ');
  if (typeof tree !== 'object') return String(tree);
  return (tree.children || []).map(textOf).join(' ');
}

const findNode = (tree, predicate) => nodes(tree).find(predicate);

/* ── 用例 ────────────────────────────────────────────────────────────────── */

test('注册项不变：main 与左栏入口的 key/id/order/label', () => {
  const app = setup();
  const registrations = [];
  app.mod.apply({
    effect(fn) { const dispose = fn(); return () => dispose?.(); },
    slots: {
      inject(_name, callback) { callback(); },
      register(registration, component) { registrations.push({ registration, component }); return () => {}; },
    },
  });
  const main = registrations.find(item => item.registration.name === 'main');
  const side = registrations.find(item => item.registration.name === 'sidebar.panellist');
  assert.equal(main.registration.name, 'main');
  assert.equal(main.registration.key, 'surfchannel');
  assert.equal(side.registration.id, 'surfchannel');
  assert.equal(side.registration.order, 12);
  assert.equal(side.registration.label(), 'surfchannel');
  assert.equal(app.styles.length, 1, '样式应当注入一次');
  assert.match(app.styles[0].textContent, /max-width:1060px/);
  assert.match(app.styles[0].textContent, /--dsw-alias-/);
});

test('六个页签都在，默认停在概况', async () => {
  const app = setup({ responseFor: path => {
    if (path.endsWith('/overview')) return OVERVIEW;
    if (path.endsWith('/watch')) return WATCH;
    if (path.endsWith('/align')) return ALIGN;
    if (path.endsWith('/qq')) return QQ;
    return undefined;
  } });
  const tree = await app.flush();
  const tabs = nodes(tree).filter(node => node.props && node.props.role === 'tab');
  assert.deepEqual(tabs.map(tab => textOf(tab).trim()), ['概况', '世界区块', 'QQ 通道', '观看历史', '身份对齐', '设置']);
  assert.equal(tabs[0].props['aria-selected'], true);
  const text = textOf(tree);
  assert.match(text, /通道概况/);
  assert.match(text, /C:\/tmp\/surfchannel/);
  assert.match(text, /晚的/);
  assert.equal(app.requests.some(url => url.includes('/settings')), false, '没进设置页不该拉设置');
});

test('设置页：按宿主字段渲染；令牌永远是空值、保存只发填写过的令牌', async () => {
  const app = setup({ responseFor: path => {
    if (path.endsWith('/overview')) return OVERVIEW;
    if (path.endsWith('/watch')) return WATCH;
    if (path.endsWith('/align')) return ALIGN;
    if (path.endsWith('/qq')) return QQ;
    if (path.endsWith('/settings')) return SETTINGS;
    if (path.includes('/settings/qq') && path.includes('?')) return undefined;
    return undefined;
  } });
  let tree = await app.flush();
  tree = await app.click(tree, '设置');
  assert.equal(app.requests.some(url => url.endsWith('/settings')), true);

  const tokenInput = findNode(tree, node => node.type === 'input' && node.props.id === 'scv-accessToken');
  assert.ok(tokenInput, '要有令牌输入框');
  assert.equal(tokenInput.props.value, '', '令牌不能预填');
  assert.equal(tokenInput.props.placeholder, '已设置（留空保持不变）');

  const httpInput = findNode(tree, node => node.type === 'input' && node.props.id === 'scv-httpUrl');
  httpInput.props.onChange({ target: { value: 'http://127.0.0.1:3999' } });
  tree = await app.flush();

  // 保存：让 POST 回一个成功体。
  app.setResponder(path => {
    if (path.endsWith('/settings/bili')) return { ok: true, revision: 4, source: SETTINGS.sources[1] };
    if (path.endsWith('/settings/qq')) return { ok: true, backup: 'C:/tmp/backups/qq-config.json', source: SETTINGS.sources[0], tools: SETTINGS.tools };
    if (path.endsWith('/settings')) return SETTINGS;
    if (path.endsWith('/overview')) return OVERVIEW;
    if (path.endsWith('/watch')) return WATCH;
    if (path.endsWith('/align')) return ALIGN;
    if (path.endsWith('/qq')) return QQ;
    return undefined;
  });
  tree = await app.click(tree, '保存');
  const post = app.requests.find(url => url === '/dsh-surfchannel/api/settings/qq');
  assert.ok(post, '保存必须走 POST /settings/qq');

  const qqPayload = app.payloads.find(item => item.url.endsWith('/settings/qq'));
  assert.equal(qqPayload.body.httpUrl, 'http://127.0.0.1:3999');
  assert.equal('accessToken' in qqPayload.body, false, '令牌留空时不该出现在请求体里');
  assert.deepEqual(qqPayload.body['allow.groups'], ['88123456'], '列表按数组提交');
  assert.equal(qqPayload.body.allowAllWhenEmpty, false);

  const text = textOf(tree);
  assert.match(text, /已保存/);
  assert.match(text, /备份/);

  // B站 的保存带上宿主给的 revision，避免无 CAS 覆盖。
  const saveButtons = nodes(tree).filter(node => node.type === 'button' && textOf(node).trim() === '保存');
  assert.ok(saveButtons.length >= 2, 'B站 卡片也要有保存按钮');
  saveButtons[1].props.onClick();
  tree = await app.flush();
  const biliPayload = app.payloads.find(item => item.url.endsWith('/settings/bili'));
  assert.ok(biliPayload, 'B站 保存走 /settings/bili');
  assert.equal(biliPayload.body.biliSend, false);
  assert.equal(biliPayload.body.expectedRevision, 3);
});

test('设置页：保存失败时显示服务端原因，不回退成空页面', async () => {
  const app = setup({ responseFor: path => {
    /* 顺序要紧：`/settings/qq` 也以 `/qq` 结尾，必须先匹配更具体的路径。 */
    if (path.endsWith('/settings/qq')) {
      return { __httpError: true, status: 409, body: { ok: false, code: 'config_unreadable', message: '配置文件无法解析', hint: '带 force 再保存一次' } };
    }
    if (path.endsWith('/overview')) return OVERVIEW;
    if (path.endsWith('/watch')) return WATCH;
    if (path.endsWith('/align')) return ALIGN;
    if (path.endsWith('/qq')) return QQ;
    if (path.endsWith('/settings')) return SETTINGS;
    return undefined;
  } });
  let tree = await app.flush();
  tree = await app.click(tree, '设置');
  tree = await app.click(tree, '保存');
  let text = textOf(tree);
  assert.match(text, /保存失败/);
  assert.match(text, /配置文件无法解析/);
  assert.match(text, /带 force 再保存一次/);

  const forceButton = nodes(tree).find(node => node.type === 'button' && textOf(node).trim() === '强制覆盖（先备份旧文件）');
  assert.ok(forceButton, '坏文件时应给一个明确的「强制覆盖」动作，而不是只在文案里说 force');

  app.setResponder(path => {
    if (path.endsWith('/settings/qq')) return { ok: true, backup: 'C:/tmp/backups/qq-config.json', source: SETTINGS.sources[0], tools: SETTINGS.tools };
    if (path.endsWith('/settings')) return SETTINGS;
    if (path.endsWith('/overview')) return OVERVIEW;
    if (path.endsWith('/watch')) return WATCH;
    if (path.endsWith('/align')) return ALIGN;
    if (path.endsWith('/qq')) return QQ;
    return undefined;
  });
  forceButton.props.onClick();
  tree = await app.flush();
  const forced = app.payloads.find(item => item.url.endsWith('/settings/qq') && item.body.force === true);
  assert.ok(forced, '强制覆盖必须带上 force:true（宿主才会先备份再写）');
  text = textOf(tree);
  assert.match(text, /已保存/);
});

test('世界页：进入即拉一次；可见时每 2.5 秒轮询；切页清掉定时器', async () => {
  const app = setup({ responseFor: path => {
    if (path.includes('/world')) return WORLD;
    if (path.endsWith('/overview')) return OVERVIEW;
    if (path.endsWith('/watch')) return WATCH;
    if (path.endsWith('/align')) return ALIGN;
    if (path.endsWith('/qq')) return QQ;
    return undefined;
  } });
  let tree = await app.flush();
  tree = await app.click(tree, '世界区块');
  const first = app.requests.filter(url => url.includes('/world')).length;
  assert.equal(first, 1, '切到世界页先拉一次');
  assert.match(textOf(tree), /世界快照/);
  assert.match(textOf(tree), /【群里】阿强/);
  assert.equal(app.intervals.size, 1, '应当挂一个轮询定时器');

  tree = await app.tick();
  assert.equal(app.requests.filter(url => url.includes('/world')).length, 2);

  app.hidden.value = true;
  tree = await app.tick();
  assert.equal(app.requests.filter(url => url.includes('/world')).length, 2, '页面隐藏时不轮询');
  app.hidden.value = false;

  tree = await app.click(tree, '概况');
  assert.equal(app.intervals.size, 0, '切走必须清定时器');
  app.unmount();
});

test('世界页：刷新失败保留上一次数据，并说明数据停在哪一刻', async () => {
  let fail = false;
  const app = setup({ responseFor: path => {
    if (path.includes('/world')) {
      if (fail) return { __httpError: true, status: 500, body: { ok: false, message: '房间目录读不出来' } };
      return WORLD;
    }
    if (path.endsWith('/overview')) return OVERVIEW;
    if (path.endsWith('/watch')) return WATCH;
    if (path.endsWith('/align')) return ALIGN;
    if (path.endsWith('/qq')) return QQ;
    return undefined;
  } });
  let tree = await app.flush();
  tree = await app.click(tree, '世界区块');
  fail = true;
  tree = await app.tick();
  const text = textOf(tree);
  assert.match(text, /刷新失败/);
  assert.match(text, /房间目录读不出来/);
  assert.match(text, /第一句/, '旧快照必须留着，不能闪成空态');
  app.unmount();
});
