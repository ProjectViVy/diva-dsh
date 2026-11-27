/**
 * dsh-daily —— 接线与照搬检查（不碰浏览器）。
 *
 * 这一层的失败方式很安静：`id` 与包名差一个字、槽位名打错、`order` 落错，宿主都不报错，
 * 用户看到的现象只是"左栏没有这一栏"。所以用假的 `window.__ModuleLoader__` 抓 factory，
 * 再用一个二十行的假 React 跑 `apply()` 与组件，把注册形状、页面骨架、三个页签与
 * 几个交互都断言掉。右栏内容按 2026-11-15 删掉示例卡与演示任务之后的空态断言。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// ── 假宿主 ────────────────────────────────────────────────────────────────────

let captured = null;
/* 折叠分界存在 localStorage 里：这里给一个够用的内存版，reset() 会清空它。 */
const stored = new Map();
const fakeWindow = {
  __ModuleLoader__: {
    load(spec) {
      captured = spec;
    },
  },
  localStorage: {
    getItem: (key) => (stored.has(key) ? stored.get(key) : null),
    setItem: (key, value) => { stored.set(key, String(value)); },
    removeItem: (key) => { stored.delete(key); },
  },
};
globalThis.document = { head: { appendChild() {} }, createElement: () => ({ setAttribute() {}, remove() {} }) };

/* 假 React：元素是普通对象；useState/useCallback 有最小可用的实现，
   这样点一下按钮再重跑一次组件就能看到新状态。effect 由 render() 跑；
   依赖数组要真的比对，否则每渲染一次就重新 retain 一次，观察不到 ready 的结果。

   钩子槽按**组件函数**分开（真 React 就是按组件实例隔离）：右栏在 工作/任务 之间
   切页时，父组件不变、子组件换人，用全局下标会把上一页的 state 读成这一页的。 */
const stores = new Map();
const pendingEffects = [];
let active = null;
let dirty = false;

function storeOf(type) {
  if (!stores.has(type)) {
    stores.set(type, { hooks: [], refs: [], deps: [], cleanups: [], cursor: 0, refCursor: 0, effectCursor: 0 });
  }
  const entry = stores.get(type);
  entry.cursor = 0;
  entry.refCursor = 0;
  entry.effectCursor = 0;
  return entry;
}

/** 摊平器进入一个函数组件；返回上一个组件，供退出时还原。 */
function enter(type) {
  const previous = active;
  active = { type, entry: storeOf(type) };
  return previous;
}

/** 模拟一次硬刷新：钩子状态清空，本地存储与假会话不动。 */
function forgetHooks() {
  stores.clear();
  pendingEffects.length = 0;
  dirty = false;
  active = null;
}

/** 卸载一个组件：跑掉它登记的清理函数再丢槽位——「父组件直接卸载」那条路径靠它。 */
function unmount(Page) {
  const entry = stores.get(Page);
  if (entry === undefined) return;
  for (const cleanup of entry.cleanups) {
    if (typeof cleanup === 'function') cleanup();
  }
  stores.delete(Page);
}

/** 造一个够用的假 `<dialog>` 节点：假 React 不挂 ref，焦点/遮罩三条路径要它才能真跑。 */
function fakeDialogNode() {
  const calls = [];
  const node = {
    open: false,
    calls,
    setAttribute: (name) => { calls.push('setAttribute:' + name); node.open = true; },
    removeAttribute: (name) => { calls.push('removeAttribute:' + name); node.open = false; },
    close: () => { calls.push('close'); node.open = false; },
    focusStub: { focus: () => calls.push('focus:auto') },
    querySelector: (selector) => (selector === '[data-autofocus]' ? node.focusStub : null),
  };
  return node;
}

/** 跑掉攒下的 effect；清理函数按各自组件的槽位放，不会串页。 */
function runEffects() {
  for (const { entry, index, fn } of pendingEffects.splice(0)) {
    const previous = entry.cleanups[index];
    if (typeof previous === 'function') previous();
    entry.cleanups[index] = fn();
  }
}

function hooksOf() {
  if (active === null) throw new Error('钩子必须在组件里调用');
  return active.entry;
}

const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  useState(initial) {
    const entry = hooksOf();
    const index = entry.cursor++;
    if (!(index in entry.hooks)) entry.hooks[index] = initial;
    return [entry.hooks[index], (next) => {
      entry.hooks[index] = typeof next === 'function' ? next(entry.hooks[index]) : next;
      dirty = true;
    }];
  },
  useCallback: (fn) => fn,
  useMemo: (compute) => compute(),
  useRef(initial) {
    const entry = hooksOf();
    const index = entry.refCursor++;
    if (!(index in entry.refs)) entry.refs[index] = { current: initial };
    return entry.refs[index];
  },
  useEffect(fn, deps) {
    const entry = hooksOf();
    const index = entry.effectCursor++;
    const previous = entry.deps[index];
    const same = Array.isArray(previous)
      && Array.isArray(deps)
      && previous.length === deps.length
      && deps.every((dep, at) => Object.is(dep, previous[at]));
    if (same) return;
    entry.deps[index] = Array.isArray(deps) ? deps.slice() : undefined;
    pendingEffects.push({ entry, index, fn });
  },
  useSyncExternalStore(subscribe, read) { return read(); },
};

/* 按浏览器脚本执行原文：只提供 window/document，不提供 CommonJS 的 module。
   ModuleLoader 工厂只接收 require，必须直接返回插件导出对象。

   折叠与卡片修复是工厂闭包里的纯函数，宿主用不到它们，所以不在生产对象里开洞；
   这里在源码里把导出对象补一个 `internals`，再照常装配。锚点找不到就让 `patched`
   等于原文（后面 `internals` 断言会立刻炸，不会静默略过）。 */
const source = readFileSync(new URL('../plugins/dsh-daily/client.js', import.meta.url), 'utf8');
const ANCHOR = "return { apply, inject, name: 'dsh-daily' };";
const INTERNALS = "return { apply, inject, name: 'dsh-daily', internals: { foldThread, textBlocks, mainSessionId, splitThread, splitUiFences, FREE_HTML_UI, uiDocument, uiThemeVars, uiPickText, deliverUiPick, setUiPickSink, validateSpec, renderSpec, splitDshUiFences, parseSpecFence, dayHeading, cardsOf, historyOf, briefOf, clockLabel, statusPill, SEVERITY_LABEL, SOURCE_LABEL, ASSIST_API, assistCall, fetchScheduleState, scheduleRowsOf, scheduleActionsOf, scheduleStateOf, scheduleCommand, localInputValue, isoFromLocalInput, TasksView, paneBody, GOAL_STATUS, goalRowsOf, goalActionsOf, goalCommand, fetchWorkState, latestOutcomeOf, goalProgressText, WorkView, scheduleOverdueOf, sortRows, dueTodayOf, WHISPER_KIND, WHISPER_STATUS, evidenceOf, whisperRowsOf, idempotencyKeyOf, whisperActionsOf, whisperCommand, fetchWhisperState, WhisperView, pendingWhisperCount, ignoredWhisperCount, recentWhispersOf, renderWhisperUnit, traceOf, traceRefOf, traceRetryableOf, traceStateOf, traceMissingTextOf, traceDegradedOf, fetchTrace, retryTicket, TracePanel, emptyDigestText, SKIN_CSS, APP_CSS, DailyDialog, calCellsOf, fetchDays, CalendarDialog, cmdItemsOf, CmdPalette, TAKEOVER_KINDS } };";
const patched = source.includes(ANCHOR) ? source.replace(ANCHOR, INTERNALS) : source;
const runPackage = new Function('window', 'document', patched);
runPackage(fakeWindow, globalThis.document);

const mod = captured.factory((name) => (name === 'react' ? fakeReact : {}));

// ── 包与工厂 ──────────────────────────────────────────────────────────────────

test('ModuleLoader 的 id 与导出的 name 都是包名', () => {
  assert.equal(captured.id, 'dsh-daily');
  assert.equal(mod.name, 'dsh-daily');
});

test('inject 只声明 slots', () => {
  assert.deepEqual(mod.inject, ['slots']);
});

// ── 槽位注册 ──────────────────────────────────────────────────────────────────

// ── 假会话服务 ────────────────────────────────────────────────────────────────

/* 左栏现在读的是真会话。这里给一个可改的运行期：列表、事件窗口、会话快照、
   retain 记录与发送记录都放在 harness 上，测试按需摆。 */
const emptyWindow = () => ({ entries: [], hasMore: false, revision: 0, change: { kind: 'replace', entries: [] } });
const emptySnapshot = () => ({ pendingSubmissions: [], running: false, openState: 'open', blank: false, removed: false });

const harness = {
  list: { ids: [], byId: {}, phase: 'ready' },
  window: emptyWindow(),
  snapshot: emptySnapshot(),
  retained: [],
  created: [],
  renamed: [],
  sends: [],
  refreshes: 0,
  refs: 0,
  released: 0,
  abandoned: 0,
  cancels: 0,
  readyError: null,
  createError: null,
};

const fakeSessions = {
  list: { getSnapshot: () => harness.list, subscribe: () => () => {} },
  refresh() {
    harness.refreshes += 1;
    return Promise.resolve();
  },
  /* 建会话：像宿主那样把它加进列表，并给一个可预期的 id。 */
  create(opts) {
    harness.created.push(opts);
    if (harness.createError !== null) return Promise.reject(new Error(harness.createError));
    const id = 'daily-created-1';
    harness.list = {
      ...harness.list,
      ids: [...harness.list.ids, id],
      byId: { ...harness.list.byId, [id]: { id, displayTitle: id, running: false, blank: true } },
    };
    return Promise.resolve(id);
  },
  retain(id, options) {
    harness.retained.push({ id, options });
    harness.refs += 1;
    const binding = {
      sessionId: id,
      session: {
        getSnapshot: () => harness.snapshot,
        subscribe: () => () => {},
        rename(title) {
          harness.renamed.push({ id, title });
          return Promise.resolve({ ok: true, value: { title, seq: 1 } });
        },
        beginSubmission(input) {
          harness.sends.push({ kind: 'begin', input });
          return {
            requestId: 'req-' + harness.sends.length,
            abandon() { harness.abandoned += 1; },
          };
        },
        prompt(content, mode, signal, requestId) {
          harness.sends.push({ kind: 'prompt', content, mode, requestId });
          return Promise.resolve({ ok: true, value: { accepted: true } });
        },
      },
      eventSource: { getSnapshot: () => harness.window, subscribe: () => () => {} },
      ctx: {
        conversation: {
          cancel() { harness.cancels += 1; return Promise.resolve(); },
        },
      },
    };
    return {
      sessionId: id,
      binding,
      ready: harness.readyError === null
        ? Promise.resolve(binding)
        : Promise.reject(new Error(harness.readyError)),
      release() { harness.released += 1; },
    };
  },
};

/* 每个用例从头来：清掉钩子槽、effect、本地存储与假会话运行期。 */
function reset() {
  for (const store of stores.values()) {
    for (const cleanup of store.cleanups.splice(0)) {
      if (typeof cleanup === 'function') cleanup();
    }
  }
  forgetHooks();
  harness.list = { ids: [], byId: {}, phase: 'ready' };
  harness.window = emptyWindow();
  harness.snapshot = emptySnapshot();
  harness.retained = [];
  harness.created = [];
  harness.renamed = [];
  harness.sends = [];
  harness.refreshes = 0;
  harness.refs = 0;
  harness.released = 0;
  harness.abandoned = 0;
  harness.cancels = 0;
  harness.readyError = null;
  harness.createError = null;
  stored.clear();
}

function runApply() {
  const registered = [];
  const injected = [];
  const services = [];
  const ctx = {
    effect: (fn) => fn(),
    inject: (deps, callback) => {
      services.push(deps);
      callback({ sessions: fakeSessions });
    },
    slots: {
      inject: (name, fn) => {
        injected.push(name);
        return fn();
      },
      register: (def, render) => {
        registered.push({ def, render });
        return () => {};
      },
    },
  };
  mod.apply(ctx);
  return { registered, injected, services };
}

test('注册两个主面板与两个左栏入口：日常 + 个人助手', () => {
  const { registered, injected } = runApply();
  assert.deepEqual(injected, ['main', 'main', 'sidebar.panellist', 'sidebar.panellist']);
  assert.equal(registered.length, 4);
});

test('主面板 key 与左栏入口 id 同名：日常一份、个人助手一份', () => {
  const { registered } = runApply();
  const mains = registered.filter((entry) => entry.def.name === 'main');
  const sidebars = registered.filter((entry) => entry.def.name === 'sidebar.panellist');
  assert.deepEqual(mains.map((entry) => entry.def.key), ['daily', 'assistant']);
  assert.deepEqual(sidebars.map((entry) => entry.def.id), ['daily', 'assistant']);
});

test('左栏入口「日常」在「插件」(order 0) 之前；「个人助手」order 17 进 VIVY工具 白名单', async () => {
  const { registered } = runApply();
  const sidebars = registered.filter((entry) => entry.def.name === 'sidebar.panellist');
  const daily = sidebars.find((entry) => entry.def.id === 'daily');
  assert.equal(daily.def.label(), '日常');
  assert.equal(daily.def.order, -5);
  const KEEP = /^(插件|plugins|自动化任务|automation( tasks)?|相遇|日常|更多|more)$/i;
  assert.match('日常', KEEP, '不在白名单里就会被折进 VIVY心核');

  const assistant = sidebars.find((entry) => entry.def.id === 'assistant');
  assert.equal(assistant.def.label(), '个人助手');
  assert.equal(assistant.def.order, 17);
  /* 与 plugins/dsh-vivy-studio/sidebar-core.js 的 TOOL 保持同一份名字：
     两边对不上时，这一行会被折进 VIVY心核，而不是工具组。 */
  const TOOL = /^(上下文洞察|context insights|个人助手|assistant( assistant)?)$/i;
  assert.match('个人助手', TOOL, '「个人助手」必须在 VIVY工具 白名单里');
  assert.match('assistant', TOOL, '英文 label 也要在白名单里');
  assert.doesNotMatch('日常', TOOL, '「日常」是常驻行，不该被折进工具组');
});

// ── 假渲染 ────────────────────────────────────────────────────────────────────

function render() {
  const { registered } = runApply();
  const Page = registered.find((entry) => entry.def.name === 'main').render;
  let nodes = paint(Page);
  /* effect 跑到稳定为止（最多四轮）：effect 里的 setState 会再触发一轮，
     依赖没变的 effect 不会重跑，所以 retain 不会虚高。 */
  for (let pass = 0; pass < 4 && (pendingEffects.length > 0 || dirty); pass += 1) {
    runEffects();
    if (!dirty) break;
    dirty = false;
    nodes = paint(Page);
  }
  return nodes;
}

/* 一次重绘：各组件自己的钩子游标在进入时归零，effect 攒起来交给 render()。 */
function paint(Page) {
  pendingEffects.length = 0;
  const previous = enter(Page);
  const nodes = flatten(Page({}));
  active = previous;
  return nodes;
}

/* retain 的 ready 是 Promise：等它落地才拿得到 binding。 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** 摊平一棵假元素树；函数组件就地展开。 */
function flatten(node) {
  const out = [];
  const walk = (current) => {
    if (current === null || current === undefined || typeof current === 'boolean') return;
    if (Array.isArray(current)) {
      for (const item of current) walk(item);
      return;
    }
    if (typeof current !== 'object') return;
    if (typeof current.type === 'function') {
      /* 真 React 把 children 放进 props；假元素里它是独立数组，展开函数组件时补回去。
         钩子槽按组件隔离：进入时用它自己的槽，退出时把父组件的还回去。 */
      const previous = enter(current.type);
      walk(current.type({ ...current.props, children: current.children }));
      active = previous;
      return;
    }
    out.push(current);
    for (const child of current.children ?? []) walk(child);
  };
  walk(node);
  return out;
}

const byClass = (nodes, className) => nodes.filter((node) => node.props?.className === className);
/** 追溯相关的元素都带基础类，按类成员找。 */
const withClass = (nodes, name) => nodes.filter((node) =>
  typeof node.props?.className === 'string' && node.props.className.split(' ').includes(name));
/** 结构断言找 `data-dl` 钩子：换皮肤改类名时这些断言不用跟着改。 */
const byHook = (nodes, name) => nodes.filter((node) => node.props?.['data-dl'] === name);
/** 页签的结构键是母版自带的 `data-tab`（母版 2285-2291），不是 class 名。 */
const tabsOf = (nodes) => nodes.filter((node) => typeof node.props?.['data-tab'] === 'string');
/** 节容器：`.sec-group` 只带 id（group-*），结构上靠它定位，不再靠类名。 */
const secGroupsOf = (nodes) => nodes.filter((node) => typeof node.props?.id === 'string' && node.props.id.startsWith('group-'));
/** 取某一页自己的节点（假 React 会展开函数组件；非当前页也常驻）。 */
const stageNodes = (nodes, key) => flatten(byHook(nodes, 'stage').find((node) => node.props['data-stage'] === key));
const textOf = (node) => {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'object') return (node.children ?? []).map(textOf).join('');
  return '';
};
const whole = (nodes) => nodes.map(textOf).join(' ');

const click = (element) => {
  dirty = false;
  element.props.onClick?.();
  return dirty;
};

test('整页是两栏：左对话栏 + 右上下文栏', () => {
  const nodes = render();
  assert.ok(byClass(nodes, 'desk')[0], '缺两栏容器');
  assert.ok(byClass(nodes, 'chat')[0], '缺左栏');
  assert.ok(byClass(nodes, 'ledger')[0], '缺右栏');
  assert.equal(tabsOf(nodes).length, 4);
  assert.deepEqual(tabsOf(nodes).map(textOf), ['Today', '工作', '任务', '悄悄话']);
});

// ── 左栏：接 superagent 主会话 ────────────────────────────────────────────────

/** 摆一个「主会话在列表里」的运行期。 */
function withMainSession() {
  harness.list = {
    ids: ['orchestrator-4d18', 'session-other'],
    byId: {
      'orchestrator-4d18': { title: 'dsh-superagent orchestrator', displayTitle: 'Superagent · 主会话' },
      'session-other': { displayTitle: '别的会话' },
    },
    phase: 'ready',
  };
}

test('左栏是对话：品牌、状态、输入条，原型里那段假对话已经退场', async () => {
  reset();
  withMainSession();
  render();
  await settle();
  const nodes = render();
  const all = whole(nodes);
  assert.ok(byClass(nodes, 'chat')[0], '缺左栏');
  assert.ok(byClass(nodes, 'composer')[0], '缺输入条');
  assert.ok(byHook(nodes, 'send')[0], '缺发送键');
  assert.equal(byHook(nodes, 'say')[0].props.placeholder, '和她说点什么…');
  assert.ok(all.includes('diva'), '页头是 diva 字标，不重复侧栏的「日常」');
  assert.ok(all.includes('日常助手'), '页头副标题是母版的「日常助手」');
  assert.ok(!all.includes('主会话'), '页头不再挂「主会话」这种副标题');
  for (const gone of [
    '帮我把下午的评审挪到 15:00', '早上好。今天是 11 月 14 日星期六。',
    '批准改动', '稍后提醒', '已完成 3 个步骤',
  ]) {
    assert.ok(!all.includes(gone), `「${gone}」应该已经退场`);
  }
});

test('没有主会话时是空态，不是空白页，也不会 retain 别人', () => {
  reset();
  const nodes = render();
  assert.equal(harness.retained.length, 0, '认不出主会话就不 retain');
  assert.deepEqual(harness.created, [], '也不自己建会话');
  const all = whole(nodes);
  assert.ok(all.includes('还没有接上 Superagent 主会话'));
  assert.ok(all.includes('重试'));
  assert.equal(byHook(nodes, 'say')[0].props.disabled, true, '接不上时输入框不可用');
});

test('接上主会话：她的话在左、你的话在右，注入上下文与瞬态都不进列表', async () => {
  reset();
  withMainSession();
  harness.window = {
    ...emptyWindow(),
    entries: [
      { type: 'event', event: { type: 'user/message', seq: 1, time: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '在吗' }] } } },
      { type: 'event', event: { type: 'user/message', seq: 2, time: 2, data: { source: { kind: 'inject' }, content: [{ type: 'text', text: '这是注入的上下文' }] } } },
      { type: 'event', event: { type: 'assistant/message', seq: 3, time: 3, data: { message: { content: [{ kind: 'text', text: '在。' }, { kind: 'tool-call', callId: 'c1', name: 'bash', argsRaw: '{}' }] } } } },
      { type: 'transient', event: { type: 'assistant/live-chunk', seq: 4, time: 4, data: { attemptId: 'a', turn: 1, step: 1, chunk: { type: 'text-delta', text: '半句' } } } },
    ],
  };
  render();
  await settle();
  const nodes = render();
  const mine = nodes.filter((node) => node.props && node.props.className === 'msg msg--me').map(textOf);
  const hers = nodes.filter((node) => node.props && node.props.className === 'msg').map(textOf);
  assert.deepEqual(mine, ['在吗']);
  assert.deepEqual(hers, ['在。']);
  const all = whole(nodes);
  assert.ok(!all.includes('这是注入的上下文'), '注入的上下文不是人话');
  assert.ok(!all.includes('半句'), '瞬态 live-chunk 不渲');
  assert.ok(!all.includes('bash'), '工具调用不该出现');
  assert.equal(harness.retained[0].id, 'orchestrator-4d18');
  assert.equal(harness.retained[0].options.source, 'daily');
});

test('发送走 beginSubmission + prompt，带了 requestId', async () => {
  reset();
  withMainSession();
  render();
  await settle();
  let nodes = render();
  byHook(nodes, 'say')[0].props.onChange({ target: { value: '今天天气怎么样' } });
  nodes = render();
  const send = byHook(nodes, 'send')[0];
  assert.equal(send.props.disabled, false);
  await send.props.onClick();
  assert.equal(harness.sends[0].kind, 'begin');
  assert.deepEqual(harness.sends[0].input, { mode: 'queue', text: '今天天气怎么样', attachments: [] });
  assert.equal(harness.sends[1].kind, 'prompt');
  assert.deepEqual(harness.sends[1].content, [{ type: 'text', text: '今天天气怎么样' }]);
  assert.equal(harness.sends[1].requestId, 'req-1');
  assert.equal(harness.abandoned, 0, '发送成功不该 abandon');
});

// ── 新建聊天：只收起显示，会话还是同一条 ──────────────────────────────────────

/** 两轮对话：一问一答。 */
const twoTurns = () => ({
  ...emptyWindow(),
  entries: [
    { type: 'event', event: { type: 'user/message', seq: 1, time: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '早上好' }] } } },
    { type: 'event', event: { type: 'assistant/message', seq: 2, time: 2, data: { message: { content: [{ kind: 'text', text: '早。' }] } } } },
  ],
});

const mineOf = (nodes) => nodes.filter((node) => node.props && node.props.className === 'msg msg--me').map(textOf);
const newChatButton = (nodes) => nodes.find((node) => node.props && node.props.className === 'btn btn--secondary btn--compact' && textOf(node) === '新建聊天');

test('分界只切显示：不晚于分界的收起来，之后的是新的一段', () => {
  const { splitThread } = mod.internals;
  const thread = [
    { key: 'u1', seq: 1, role: 'me', text: 'a' },
    { key: 'a2', seq: 2, role: 'her', text: 'b' },
    { key: 'u5', seq: 5, role: 'me', text: 'c' },
  ];
  const all = splitThread(thread, null);
  assert.equal(all.shown.length, 3, '没有分界时一条都不收');
  assert.equal(all.folded.length, 0);

  const split = splitThread(thread, 2);
  assert.deepEqual(split.folded.map((bubble) => bubble.text), ['a', 'b']);
  assert.deepEqual(split.shown.map((bubble) => bubble.text), ['c']);

  /* 没有 seq 的气泡留在看得见的一侧，不因为分界被误吞。 */
  assert.equal(splitThread([{ key: 'x', role: 'me', text: 'd' }], 2).shown.length, 1);
});

test('「新建聊天」把前面的气泡收起来，会话与发送都不受影响', async () => {
  reset();
  withMainSession();
  harness.window = twoTurns();
  render();
  await settle();
  let nodes = render();
  assert.deepEqual(mineOf(nodes), ['早上好']);

  const button = newChatButton(nodes);
  assert.ok(button, '头部缺「新建聊天」');
  assert.equal(button.props.disabled, false);
  click(button);

  nodes = render();
  assert.deepEqual(mineOf(nodes), [], '旧气泡应该收起来');
  const foldRow = byClass(nodes, 'fold-btn')[0];
  assert.ok(foldRow, '缺折叠行');
  assert.equal(textOf(foldRow), '展开更早的 2 条');
  assert.ok(whole(nodes).includes('新的一段，从这句话开始。'));
  assert.equal(harness.sends.length, 0, '折叠不发送任何消息');
  assert.equal(harness.retained[0].id, 'orchestrator-4d18', '还是同一条 master 会话');
  assert.equal(harness.created.length, 0, '也不新建会话');

  /* 收起之后开口说话：新气泡出现在折叠行下面，旧的一段仍然收着。 */
  const next = twoTurns();
  harness.window = {
    ...next,
    entries: [...next.entries, { type: 'event', event: { type: 'user/message', seq: 9, time: 9, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '换个话题' }] } } }],
  };
  nodes = render();
  assert.deepEqual(mineOf(nodes), ['换个话题'], '新气泡在新的一段里');
  assert.equal(textOf(byClass(nodes, 'fold-btn')[0]), '展开更早的 2 条', '旧的一段仍收着');
  assert.ok(!whole(nodes).includes('新的一段，从这句话开始。'), '有话说之后提示退场');

  click(byClass(nodes, 'fold-btn')[0]);
  nodes = render();
  assert.deepEqual(mineOf(nodes), ['早上好', '换个话题'], '展开后两段都在');
  assert.equal(textOf(byClass(nodes, 'fold-btn')[0]), '收起');
});

test('折叠分界存在本地，刷新之后还收着', async () => {
  reset();
  withMainSession();
  harness.window = twoTurns();
  render();
  await settle();
  click(newChatButton(render()));

  /* 模拟一次硬刷新：钩子清掉，本地存储留着。 */
  forgetHooks();

  render();
  await settle();
  const nodes = render();
  assert.ok(byClass(nodes, 'fold-btn')[0], '刷新后仍应有折叠行');
  assert.deepEqual(mineOf(nodes), [], '刷新后旧气泡仍然收着');
});

test('分界指向已不存在的消息时作废：历史被清空后不吞新的一段', async () => {
  reset();
  withMainSession();
  /* 上一代历史（seq 到 999）留下的分界，新会话只有 seq 1..2。 */
  stored.set('dsh-daily/fold/orchestrator-4d18', '999');
  harness.window = twoTurns();
  render();
  await settle();
  const nodes = render();
  assert.deepEqual(mineOf(nodes), ['早上好'], '过期分界不该把新的一段收起来');
  assert.equal(byClass(nodes, 'fold-btn').length, 0, '不该留一条收着空东西的折叠行');
  assert.equal(stored.has('dsh-daily/fold/orchestrator-4d18'), false, '过期分界从本地抹掉');
});

test('她跑着的时候是「正在输入」，停止键调 cancel', async () => {
  reset();
  withMainSession();
  harness.snapshot = { ...emptySnapshot(), running: true };
  render();
  await settle();
  const nodes = render();
  assert.ok(byClass(nodes, 'bub bub--typing')[0], '缺「正在输入」');
  const stop = nodes.find((node) => node.props && node.props.className === 'btn btn--secondary btn--compact' && textOf(node) === '停止');
  assert.ok(stop, '缺停止键');
  await stop.props.onClick();
  assert.equal(harness.cancels, 1);
});

test('接不上时把原因写出来，重试会再拉一次列表', async () => {
  reset();
  withMainSession();
  harness.readyError = 'connect ECONNREFUSED';
  render();
  await settle();
  const nodes = render();
  const all = whole(nodes);
  assert.ok(all.includes('接不上 Superagent 主会话'));
  assert.ok(all.includes('connect ECONNREFUSED'));
  const retry = nodes.find((node) => node.props && node.props.className === 'btn btn--secondary btn--compact' && textOf(node) === '重试');
  assert.ok(retry, '缺重试键');
  const before = harness.refreshes;
  retry.props.onClick();
  assert.equal(harness.refreshes, before + 1);
});

test('折叠只收文本：推理块丢掉、只有工具调用的步骤不留空泡', () => {
  const { foldThread, textBlocks, mainSessionId } = mod.internals;
  assert.equal(textBlocks([{ kind: 'reasoning', text: '想一下' }, { kind: 'text', text: '答' }]), '答');
  assert.equal(textBlocks([{ type: 'text', text: '人话' }, { type: 'image', attachment: {} }]), '人话');
  assert.equal(textBlocks([{ kind: 'tool-call', callId: 'c' }]), '');
  const feed = {
    entries: [
      { type: 'event', event: { type: 'assistant/message', seq: 9, data: { message: { content: [{ kind: 'tool-call', callId: 'c', name: 'read', argsRaw: '{}' }] } } } },
      { type: 'event', event: { type: 'user/message', seq: 10, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '你好' }] } } },
    ],
  };
  assert.deepEqual(foldThread(feed).map((bubble) => bubble.role + ':' + bubble.text), ['me:你好']);
  assert.equal(mainSessionId({ ids: ['x', 'orchestrator-1'], byId: {} }), 'orchestrator-1');
  assert.equal(mainSessionId({ ids: ['x'], byId: { x: { displayTitle: 'dsh-superagent orchestrator' } } }), 'x');
  assert.equal(mainSessionId({ ids: ['x'], byId: { x: { displayTitle: '别的' } } }), undefined);
});

// ── 自由 UI（2026-11-15 深夜临时停用）：html 围栏不再渲成框，代码与边界都留着 ──
//
// 停用改走 genui 结构化 spec；恢复 = client.js 里 FREE_HTML_UI 改回 true + 硬刷新。
// 停用期的行为是**真行为**，所以下面这条不再 skip：以前用 {skip: !uiOn} 挂半边，
// 结果是 4 条永远跳过、2 条永远跑，S10 把跳过的那 4 条删了（行为已随停用删掉），
// 并在这里钉死「当前是停用态」——恢复功能时这条会红，提醒把用例一起恢复。

const uiOn = mod.internals.FREE_HTML_UI;

test('自由 HTML 通道当前是停用态：恢复要连用例一起恢复（S10 钉住）', () => {
  assert.equal(uiOn, false, 'FREE_HTML_UI 被打开了：把 iframe/CSP 那组用例一起恢复，再删掉这条');
  assert.ok('FREE_HTML_UI' in mod.internals, 'flag 要能从 internals 读到，否则这条自说自话');
});

const assistantOnly = (text) => ({
  ...emptyWindow(),
  entries: [{ type: 'event', event: { type: 'assistant/message', seq: 2, time: 2, data: { message: { content: [{ kind: 'text', text }] } } } }],
});

test('splitUiFences：停用期间整条当文字；打开时切出文字与界面', () => {
  const { splitUiFences } = mod.internals;
  const text = '前一句\n```html\n<p>hi</p>\n```\n后一句';
  assert.deepEqual(splitUiFences('没有围栏').map((s) => s.kind), ['text']);
  if (uiOn) {
    const ok = splitUiFences(text);
    assert.deepEqual(ok.map((segment) => segment.kind), ['text', 'ui', 'text']);
    assert.equal(ok[1].code.trim(), '<p>hi</p>');
    const broken = splitUiFences('前\n```html\n<p>hi</p>');
    assert.deepEqual(broken.map((s) => s.kind), ['text'], '没闭合就当普通文字');
    assert.ok(broken[0].text.includes('<p>hi</p>'), '后面的正文一个字不丢');
  } else {
    const segments = splitUiFences(text);
    assert.deepEqual(segments.map((s) => s.kind), ['text'], '停用期间不出界面段');
    assert.equal(segments[0].text, text, '整条原样当文字');
  }
});


test('停用期间 html 围栏当成原文：不长 iframe，字一个不丢', async () => {
  reset();
  withMainSession();
  harness.window = assistantOnly('给你做了个东西\n```html\n<h1>朝</h1>\n```\n你看看');
  render();
  await settle();
  const nodes = render();
  assert.equal(nodes.filter((node) => node.type === 'iframe').length, 0, '停用期间没有框');
  const all = whole(nodes);
  assert.ok(all.includes('给你做了个东西') && all.includes('你看看'), '围栏外文字照常');
  assert.ok(all.includes('<h1>朝</h1>'), '围栏里的代码当文字留着，不丢');
  assert.equal(nodes.filter((node) => node.props && node.props.className === 'bub bub--wide').length, 0, '没有界面气泡');
});

test('没有围栏的气泡一个 iframe 都不长（不许把普通回复当界面）', async () => {
  reset();
  withMainSession();
  harness.window = assistantOnly('今天还好，就是有点累。');
  render();
  await settle();
  const nodes = render();
  assert.equal(nodes.filter((node) => node.type === 'iframe').length, 0);
  assert.equal(nodes.filter((node) => node.props && node.props.className === 'msg').length, 1);
});

// ── 左栏：dsh-ui 围栏 → genui spec 卡 ────────────────────────────────────────
//
// 2026-11-15 深夜：普通会话里 genui 客户端把 ```dsh-ui 围栏渲成卡，但日常左栏是
// 本插件自己的 React 树，genui 的 DOM 通道看不到它。这里走同一套 code-fence
// 分段，再喂给本文件里与右栏共用的 vendored 渲染器（renderSpec）。

const specFence = (body) => '```dsh-ui\n' + body + '\n```';

test('splitDshUiFences：多段围栏各自成段，没闭合按文字，标签手滑也认', () => {
  const { splitDshUiFences } = mod.internals;
  assert.deepEqual(splitDshUiFences(''), []);
  assert.deepEqual(splitDshUiFences('   '), [], '整条空白不算一段');
  assert.deepEqual(splitDshUiFences('只有话').map((s) => s.kind), ['text']);

  const two = splitDshUiFences('前\n```dsh-ui\n{"items":[]}\n```\n中间\n```DSH-UI>\n{"items":[]}\n```\n后');
  assert.deepEqual(two.map((s) => s.kind), ['text', 'spec', 'text', 'spec', 'text'], '两段围栏各自成段');
  assert.equal(two[1].code.trim(), '{"items":[]}');
  assert.ok(two[2].text.includes('中间'), '围栏之间的文字留着');

  const unclosed = splitDshUiFences('前\n```dsh-ui\n{"items":[]}');
  assert.deepEqual(unclosed.map((s) => s.kind), ['text'], '没闭合就当普通文字');
  assert.ok(unclosed[0].text.includes('{"items":[]}'), '围栏里的字一个不丢');

  assert.deepEqual(splitDshUiFences('```html\n<p>hi</p>\n```').map((s) => s.kind), ['text'], '不认别的语言标记');
});

test('parseSpecFence：坏 JSON 与空卡返回 null；只有一个组件根的 spec 会被包成 items', () => {
  const { parseSpecFence } = mod.internals;
  assert.equal(parseSpecFence('{"items":[]}'), null, '一个节点都不剩 → 降级');
  assert.equal(parseSpecFence('{oops'), null, '坏 JSON → 降级');
  assert.equal(parseSpecFence('[]'), null, '不是对象 → 降级');
  assert.equal(parseSpecFence('{"items":[{"type":"nope"}]}'), null, '全是不认识的类型 → 降级');

  const clean = parseSpecFence('{"title":"今天","items":[{"type":"text","content":"在"}]}');
  assert.equal(clean.title, '今天');
  assert.deepEqual(clean.items.map((node) => node.type), ['text']);

  const bare = parseSpecFence('{"type":"card","title":"单根","items":[{"type":"text","content":"卡里"}]}');
  assert.deepEqual(bare.items.map((node) => node.type), ['card'], '单组件根被包成 items');
});

test('stack 外层换个名字也不退回原文：没标题当 col，有标题当 card', () => {
  const { parseSpecFence } = mod.internals;
  const spec = parseSpecFence(JSON.stringify({
    type: 'stack',
    gap: 12,
    items: [
      { type: 'text', content: '第一条' },
      { type: 'text', content: '第二条' },
    ],
    children: [{ type: 'text', text: '这份 children 不是我们认的字段' }],
  }));
  assert.ok(spec, '不该因为 stack 不认识就整条降级');
  assert.equal(spec.items.length, 1);
  assert.equal(spec.items[0].type, 'col', '没标题的 stack 按 col 收下');
  assert.equal(spec.items[0].gap, 12, 'gap 保留');
  assert.equal(spec.items[0].items.length, 2, 'items 里的子节点照常渲染');
  assert.ok(!('children' in spec.items[0]), '不认的 children 不往渲染器里带');

  const titled = parseSpecFence(JSON.stringify({
    type: 'stack',
    title: '图文卡片能长什么样',
    items: [{ type: 'text', content: '内容' }],
  }));
  assert.equal(titled.items[0].type, 'card', '有标题的 stack 当 card，标题留住');
  assert.equal(titled.items[0].title, '图文卡片能长什么样');

  assert.equal(parseSpecFence('{"type":"mystery","items":[{"type":"text","content":"x"}]}'), null, '真正陌生的根仍然降级');
});

test('assistant 气泡里的 dsh-ui 围栏渲成一张卡：围栏标记不露出来，正文照常', async () => {
  reset();
  withMainSession();
  const spec = '{"title":"今天三件事","items":[{"type":"card","title":"今天","items":[{"type":"list","items":["写作","调试"]}]}]}';
  harness.window = assistantOnly('给你画了一张\n' + specFence(spec) + '\n就这些');
  render();
  await settle();
  const nodes = render();
  const all = whole(nodes);
  assert.equal(byClass(nodes, 'dl-spec').length, 1, '一张卡一个容器（右栏三页也用 .dl-g-root，这里只看左栏）');
  assert.ok(byClass(nodes, 'dl-g-card')[0], '卡里的 card 节点画出来了');
  assert.equal(byClass(nodes, 'dl-g-root-title').map(textOf).join(''), '今天三件事', '根标题不丢');
  assert.ok(all.includes('给你画了一张') && all.includes('就这些'), '围栏外的正文照常');
  assert.ok(!all.includes('```'), '围栏标记本身不该露出来');
  assert.ok(!all.includes('"items"'), 'JSON 原文不该露出来');
  assert.equal(nodes.filter((node) => node.type === 'iframe').length, 0, 'spec 不走 iframe');
  assert.equal(nodes.filter((node) => node.props?.className === 'bub bub--wide').length, 1, '带卡的气泡放宽宽度');
});

test('左栏气泡渲染 Markdown：标题、粗体、列表、代码块、链接', async () => {
  reset();
  withMainSession();
  harness.window = assistantOnly([
    '## 小结',
    '**结论**：先别动，等 `审核` 结果。',
    '- 第一项',
    '- 第二项',
    '```js',
    'const a = 1 < 2;',
    '```',
    '[官网](https://example.com) 和 [坏链](javascript:alert(1)) 与 <script>alert(1)</script>',
  ].join('\n'));
  render();
  await settle();
  const nodes = render();
  const types = nodes.map((node) => node.type);
  assert.ok(types.includes('h2'), '标题');
  assert.ok(types.includes('strong'), '粗体');
  assert.ok(types.includes('ul'), '列表');
  assert.ok(types.includes('pre'), '代码块');
  assert.ok(types.includes('code'), '行内代码');
  const links = nodes.filter((node) => node.type === 'a');
  assert.equal(links.length, 1, '只放行 http(s)/mailto');
  assert.equal(links[0].props.href, 'https://example.com');
  assert.equal(links[0].props.rel, 'noreferrer noopener');
  assert.ok(!types.includes('script'), '原始 HTML 不当元素');
  const all = whole(nodes);
  assert.ok(!all.includes('**'), '粗体标记不露出来');
  assert.ok(!all.includes('`审核`'), '行内代码标记不露出来');
  assert.ok(!all.includes('## 小结'), '标题标记不露出来');
  assert.ok(all.includes('const a = 1 < 2;'), '代码块内容照常');
});

test('多段围栏：一条回复里两张卡各自成卡，中间的文字照常', async () => {
  reset();
  withMainSession();
  harness.window = assistantOnly([
    specFence('{"items":[{"type":"text","content":"第一张"}]}'),
    '中间一句话',
    specFence('{"items":[{"type":"text","content":"第二张"}]}'),
  ].join('\n'));
  render();
  await settle();
  const nodes = render();
  const all = whole(nodes);
  assert.equal(byClass(nodes, 'dl-spec').length, 2, '两条围栏两张卡');
  const cards = nodes.filter((node) => node.props?.className === 'dl-spec');
  assert.deepEqual(cards.map(textOf), ['第一张', '第二张'], '两张卡各自只装自己的内容');
  assert.ok(all.includes('中间一句话'));
});

test('画不出来的围栏降级成原文：卡片没有，字一个不丢', async () => {
  reset();
  withMainSession();
  harness.window = assistantOnly('前\n```dsh-ui\n{"items":[{"type":"unknown-widget","x":1}]}\n```\n后');
  render();
  await settle();
  const nodes = render();
  const all = whole(nodes);
  assert.equal(byClass(nodes, 'dl-spec').length, 0, '不认识的节点不硬画');
  assert.ok(all.includes('前') && all.includes('后'), '围栏外的正文不能被吞');
  assert.ok(all.includes('unknown-widget'), '围栏原文降级成文字摆出来');
  assert.equal(nodes.filter((node) => node.props?.className === 'bub bub--wide').length, 0, '降级不算界面');
});

test('没闭合的 dsh-ui 围栏整条按文字走：不吞后面的正文', async () => {
  reset();
  withMainSession();
  harness.window = assistantOnly('开始\n```dsh-ui\n{"items":[{"type":"text","content":"画不出来"\n后面这句必须还在');
  render();
  await settle();
  const nodes = render();
  const all = whole(nodes);
  assert.equal(byClass(nodes, 'dl-spec').length, 0);
  assert.ok(all.includes('后面这句必须还在'), '围栏没闭合时，后半段的正文一个字都不能吞');
});

test('新节点：table / chart / steps / timeline / code / link 都画得出来', () => {
  const { renderSpec } = mod.internals;
  const tree = renderSpec({
    items: [
      { type: 'table', columns: ['站点', '耗时'], types: ['text', 'num'], rows: [['写', 6], ['调', 3]] },
      { type: 'chart', kind: 'bars', data: [{ label: '写作', value: 6 }, { label: '调试', value: 3 }] },
      { type: 'chart', kind: 'donut', data: [{ label: '甲', value: 2 }, { label: '乙', value: 1 }] },
      { type: 'steps', current: 1, steps: [{ title: '一' }, { title: '二', desc: '现在' }] },
      { type: 'timeline', items: [{ title: '早上', time: '09:00' }] },
      { type: 'code', lang: 'ts', code: 'const a = 1' },
      { type: 'json', value: { a: 1 } },
      { type: 'link', label: '文档', href: 'https://example.com' },
      { type: 'link', label: '坏链接', href: 'javascript:alert(1)' },
    ],
  });
  const nodes = flattenTree(tree);
  assert.equal(byClass(nodes, 'dl-g-table').length, 1);
  assert.equal(nodes.filter((node) => node.type === 'th').length, 2);
  assert.equal(nodes.filter((node) => node.type === 'td').length, 4);
  assert.equal(nodes.filter((node) => node.type === 'td' && node.props?.className === 'dl-g-table-cell dl-g-table--num').length, 2, 'num 列右对齐');
  assert.equal(nodes.filter((node) => node.type === 'th' && node.props?.className === 'dl-g-table-cell dl-g-table--num').length, 1, '表头也跟着列型右对齐');
  const hasClass = (nodes, name) => nodes.filter((node) => typeof node.props?.className === 'string'
    && node.props.className.split(' ').indexOf(name) !== -1);
  assert.equal(hasClass(nodes, 'dl-g-chart--bars').length, 1);
  assert.equal(hasClass(nodes, 'dl-g-chart--donut').length, 1);
  assert.equal(byClass(nodes, 'dl-g-steps').length, 1);
  assert.equal(nodes.filter((node) => node.props?.className === 'dl-g-step dl-g-step--now').length, 1, 'current 标出当前步');
  assert.equal(byClass(nodes, 'dl-g-timeline').length, 1);
  assert.equal(hasClass(nodes, 'dl-g-code').length, 2, 'code 与 json 都是 pre');
  const links = nodes.filter((node) => node.props?.className === 'dl-g-link');
  assert.equal(links.length, 2);
  assert.equal(links[0].type, 'a', 'http(s) 才做成链接');
  assert.equal(links[1].type, 'span', 'javascript: 只当文字');
  assert.ok(!nodes.some((node) => node.type === 'iframe'), '新节点也不走 iframe');
});

// ── 右栏 Today：结构化卡（按天分区）───────────────────────────────────────────
//
// 2026-11-15 深夜（主人「先两条链路保留一下」）：worker 写
// `$DSH_HOME/today/<日期>.json`，`{"cards":[{"title":"…","body":"…"}]}`；宿主一次
// 把今天 + 历史交过来。右栏把「天」映射成已有的 genui 词汇——分区头 = divider 的
// label，卡 = card 的 title + 一句 body——再交给左右栏共用的 renderSpec，
// 不另写第二套渲染器。旧 html 链路还在，开关是 client.js 的 FREE_HTML_UI。

/** 相对今天偏移 N 天的 `YYYY-MM-DD`（用例不绑死某一天）。 */
function stamp(offset) {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return day.getFullYear() + '-'
    + String(day.getMonth() + 1).padStart(2, '0') + '-'
    + String(day.getDate()).padStart(2, '0');
}

/** 解析后一份「今天 + 历史」响应，字段与宿主 index.js 对齐。 */
function dayReply(shape) {
  return { ok: true, json: async () => ({ ok: true, ...shape }) };
}

test('Today 骨架：stage-bar + 一个 pane-stack + 五个 sec-group 按固定顺序', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [], brief: null }));
  try {
    render();
    await settle();
    const nodes = render();
    const pane = withClass(nodes, 'pane').filter((node) => node.props.id === 'today-pane');
    assert.equal(pane.length, 1, 'Today 只有一个 .pane#today-pane');
    /* S4 之后四页常驻：Today 的断言必须按页取节点，别的页也有 .sec / .tog-btn / .stage-bar */
    const bar = withClass(nodes, 'stage-bar')
      .filter((node) => withClass(flatten(node), 'date-nav').length === 1);
    assert.equal(bar.length, 1, '缺 stage-bar 日期条');
    /* 五组是由 SecGroup 组件渲染的：用 flatten（会就地展开函数组件）而不是
       flattenTree（它按设计只摊平已展开的宿主元素）。 */
    const own = flatten([bar[0], pane[0]]);
    assert.equal(withClass(own, 'pane-stack').length, 1, 'Today 只有一个 .pane-stack');
    assert.equal(byHook(own, 'sec').length, 5, '五个 .sec 头行');
    assert.deepEqual(byHook(own, 'sec-count').map((node) => node.props.id),
      ['need-count', 'next-count', 'brief-count', 'news-count', 'learn-count'], '.sec-count 从 need 到 learn 排');
    const order = ['group-need', 'group-next', 'group-brief', 'group-news', 'group-learn']
      .map((id) => own.findIndex((node) => node.props?.id === id));
    assert.deepEqual(order.filter((at) => at >= 0).slice().sort((a, b) => a - b), order, '五组顺序固定且都在');
    for (const btn of withClass(own, 'tog-btn')) {
      const id = btn.props['aria-controls'];
      assert.ok(id, 'tog-btn 必须带 aria-controls');
      assert.ok(own.some((node) => node.props?.id === id && withClass([node], 'panel').length === 1), id + ' 指向的 .panel 不存在');
    }
    assert.ok(withClass(own, 'date-nav')[0], '缺日期条');
    assert.ok(own.some((node) => node.props?.id === 'btn-digest'), '缺「梳理一次」');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('结构化链路：一次请求、worker 卡进简报时间线、不长得像 iframe', async () => {
  reset();
  withMainSession();
  const asked = stubToday(dayReply({
    date: stamp(0),
    cards: [{ title: '九点的评审', body: '带上三页纸。' }],
    html: '<h1>整页 HTML 还在，只是没开</h1>',
    history: [],
  }));
  try {
    render();
    await settle();
    const nodes = render();
    assert.equal(asked.filter((url) => url.startsWith('/dsh-daily/api/today')).length, 1, '两条链路共用一次请求');
    assert.match(asked[0], /^\/dsh-daily\/api\/today\?date=\d{4}-\d{2}-\d{2}$/, '按今天问，日期写成 YYYY-MM-DD');
    assert.equal(nodes.filter((node) => node.type === 'iframe').length, 0, 'FREE_HTML_UI 关着就不长框');
    const brief = flattenTree(nodes.find((node) => node.props?.id === 'group-brief'));
    const items = flattenTree(withClass(brief, 'tl')[0]).filter((node) => node.type === 'li');
    assert.equal(items.length, 1, '一张卡一条 li');
    assert.ok(textOf(items[0]).includes('九点的评审') && textOf(items[0]).includes('带上三页纸。'), '卡里只有标题 + 内容两行');
    assert.equal(byClass(nodes, 'dl-g-divider').length, 0, '不再借按天分区头');
    const all = whole(nodes);
    assert.ok(all.includes('她写的 1 张 · 推荐 0 条'), '头行写她写了几张、推荐了几条');
    assert.ok(!all.includes('今天还没梳理过，这里先空着。'), '有卡就不摆空态');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('历史：更早的记录按天倒序排，点一行就切到那天', async () => {
  reset();
  withMainSession();
  const asked = stubToday(dayReply({
    date: stamp(0),
    cards: [{ title: '今天的', body: '一件' }],
    html: null,
    history: [
      { date: stamp(-1), cards: [{ title: '昨天的', body: '两件' }] },
      { date: stamp(-2), cards: [{ title: '前天的', body: '三件' }] },
    ],
  }));
  try {
    render();
    await settle();
    const nodes = render();
    const { dayHeading } = mod.internals;
    const brief = flattenTree(nodes.find((node) => node.props?.id === 'group-brief'));
    const rows = withClass(brief, 'hist-row');
    assert.equal(rows.length, 2, '两天各一行');
    assert.ok(textOf(rows[0]).includes(dayHeading(stamp(-1), new Date())), '最近的在前');
    assert.ok(textOf(rows[1]).includes(dayHeading(stamp(-2), new Date())), '更早的在后');
    click(rows[0]);
    const after = render();
    assert.equal(
      textOf(after.find((node) => node.props?.id === 'today-date-label')),
      dayHeading(stamp(-1), new Date()),
      '点一行就切到那天',
    );
    await settle();
    assert.ok(asked.some((url) => url.includes('date=' + stamp(-1))), '切过去后要重新读那天');
  } finally {
    delete fakeWindow.fetch;
  }
});

/* 一组注意项：两条要人、一条留意、一条未来 10 小时内到期。 */
const BRIEF_NEED = {
  ok: true,
  ranAt: '2026-11-26T13:14:00.000Z',
  warnings: [],
  attention: [
    { title: 'Verge 法务口径到了', why: '卡着转发答复', severity: 'high', source: { type: 'gmail' } },
    { title: '评测会纪要没人写', why: '今天 16:00 之后过期', severity: 'high', source: { type: 'todolist' } },
    { title: '报销单还差一张票', severity: 'normal', source: { type: 'tickets' } },
    { title: '明早的周会被拉前半小时', severity: 'normal', source: { type: 'calendar' }, due: new Date(Date.now() + 10 * 3600e3).toISOString() },
  ],
  digest: [],
  digestRanAt: null,
};

test('Today 需要注意：要人的是 .row--lead，其余是 .crow，计数按 severity 分项', async () => {
  reset();
  stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [], brief: BRIEF_NEED }));
  try {
    render();
    await settle();
    const nodes = render();
    const need = nodes.find((node) => node.props?.id === 'group-need');
    const inNeed = flattenTree(need);
    assert.equal(withClass(inNeed, 'row--lead').length, 2, '两条要人各占一条 .row--lead');
    assert.equal(withClass(inNeed, 'crow').length, 1, '留意的一条是 .crow');
    const count = inNeed.find((node) => node.props?.['data-dl'] === 'sec-count');
    assert.equal(textOf(count), '3 条 · 2 要人 · 1 留意');
    const next = flattenTree(nodes.find((node) => node.props?.id === 'group-next'));
    assert.equal(withClass(next, 'panel-sub').length, 1, '48h 组首行是 .panel-sub');
    assert.equal(withClass(next, 'crow').length, 1, '只有未来 48h 内到期的那条进 48h 组');
    assert.ok(withClass(next, 'crow-meta--strong')[0], '48h 行的时间用 .crow-meta--strong');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('她的简报：digest 进 ul.tl，更早的记录进 .hist-list，新闻与想了解写未接入', async () => {
  reset();
  stubToday(dayReply({
    date: stamp(0), cards: [], html: null,
    history: [{ date: stamp(-2), cards: [{ title: '前天的一条', body: '正文' }] }],
    brief: {
      ok: true, attention: [], warnings: [], digestRanAt: '2026-11-26T13:14:00.000Z',
      digest: [
        { title: 'ds4 量化掉几个点', url: 'https://example.com/a', summary: '4-bit 掉 6 个点', why: '你问过 3090' },
        { title: 'HMR 为什么只在 dev 生效', url: 'https://example.com/b', summary: '生产包要重打' },
      ],
    },
  }));
  try {
    render();
    await settle();
    const nodes = render();
    const brief = flattenTree(nodes.find((node) => node.props?.id === 'group-brief'));
    const tl = withClass(brief, 'tl');
    assert.equal(tl.length, 1, '简报正文里只有一个 ul.tl');
    assert.equal(flattenTree(tl[0]).filter((node) => node.type === 'li').length, 2, '每条推荐一个 li');
    assert.ok(flattenTree(tl[0]).some((node) => node.type === 'a' && node.props.href === 'https://example.com/a'), '推荐标题可点开');
    assert.equal(withClass(brief, 'hist-row').length, 1, '更早的记录按天一行');
    for (const id of ['group-news', 'group-learn']) {
      const group = flattenTree(nodes.find((node) => node.props?.id === id));
      const count = group.find((node) => node.props?.['data-dl'] === 'sec-count');
      assert.equal(textOf(count), '未接入');
      assert.ok(withClass(group, 'empty-state')[0], id + ' 要给一句为什么');
    }
    assert.equal(withClass(nodes, 'news-item').length, 0, '没有新闻源就不许摆 .news-item');
    assert.equal(withClass(nodes, 'insight').length, 0, '没有洞察源就不许摆 .insight');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('Today 折叠：tog-btn 的 aria-expanded 与 .panel[hidden] 同步，状态记在本地', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [], brief: null }));
  try {
    render();
    await settle();
    const nodes = render();
    const group = flattenTree(nodes.find((node) => node.props?.id === 'group-need'));
    const tog = withClass(group, 'tog-btn')[0];
    assert.ok(tog, '每组要有一个 tog-btn');
    assert.equal(tog.props['aria-expanded'], 'true', '默认展开');
    assert.equal(group.find((node) => node.props?.id === 'sec-need').props.hidden, undefined);
    click(tog);
    const after = flattenTree(render().find((node) => node.props?.id === 'group-need'));
    assert.equal(withClass(after, 'tog-btn')[0].props['aria-expanded'], 'false', '收起后 aria 跟着变');
    assert.equal(after.find((node) => node.props?.id === 'sec-need').props.hidden, true, '收起后 panel 带 hidden');
    assert.equal(fakeWindow.localStorage.getItem('dl.day.collapse.need'), '1', '偏好记在本地');
    forgetHooks();
    render();
    await settle();
    const again = flattenTree(render().find((node) => node.props?.id === 'group-need'));
    assert.equal(withClass(again, 'tog-btn')[0].props['aria-expanded'], 'false', '硬刷新后还是收着的');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('非今日：history-banner 显出来、四个动作键只读，点「回到今天」切回今天', async () => {
  reset();
  withMainSession();
  const asked = stubToday(dayReply({ date: stamp(-1), cards: [], html: null, history: [] }));
  try {
    render();
    await settle();
    click(render().find((node) => node.props?.id === 'btn-prev-day'));
    await settle();
    const nodes = render();
    assert.ok(asked.some((url) => url.includes('date=' + stamp(-1))), '点前一天要重新读那天');
    const banner = nodes.find((node) => node.props?.id === 'history-banner');
    assert.equal(banner.props.hidden, undefined, '非今日要把回溯条显出来');
    assert.equal(textOf(nodes.find((node) => node.props?.id === 'history-banner-text')), '正在回溯历史台账');
    assert.equal(
      textOf(nodes.find((node) => node.props?.id === 'btn-back-today')),
      '回到今天 ' + stamp(0).slice(5),
      '按钮写今天的日期，不是正在看的那天',
    );
    for (const id of ['btn-digest', 'btn-make-brief', 'btn-ask', 'btn-refresh-today']) {
      const button = nodes.find((node) => node.props?.id === id);
      assert.equal(button.props.disabled, true, id + ' 在非今日要禁用');
      assert.equal(button.props.title, '非今日只读：先回到今天', id + ' 要说明为什么不能点');
    }
    click(nodes.find((node) => node.props?.id === 'btn-back-today'));
    await settle();
    const back = render();
    assert.equal(back.find((node) => node.props?.id === 'history-banner').props.hidden, true, '回到今天就收起');
    assert.equal(
      textOf(back.find((node) => node.props?.id === 'today-date-label')),
      mod.internals.dayHeading(stamp(0), new Date()),
    );
  } finally {
    delete fakeWindow.fetch;
  }
});

test('今天没卡：简报区一句空态，历史照常列在「更早的记录」里', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({
    date: stamp(0),
    cards: [],
    html: null,
    history: [{ date: stamp(-1), cards: [{ title: '昨天', body: '还有这一条' }] }],
  }));
  try {
    render();
    await settle();
    const nodes = render();
    const all = whole(nodes);
    assert.ok(all.includes('今天还没梳理过，这里先空着。'), '今天的空态是那句「还没梳理过」');
    assert.ok(!all.includes('今天没有值得推荐的。'), '没梳理过不冒充「今天没有值得推荐的」');
    assert.ok(!all.includes('未来 48 小时没有到期的安排。'), '没梳理过也不冒充「48 小时内没有到期」');
    assert.equal(withClass(nodes, 'hist-row').length, 1, '历史照常列着');
    assert.ok(!all.includes('还有这一条'), '历史卡不进今天的时间线');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('读盘途中给骨架：不把「今天没卡」冒充成结果', async () => {
  reset();
  withMainSession();
  /* 四页常驻后一次渲染会同时发几条请求：release 要把攒下的都放掉，
     只放最后一条的话 Today 会一直停在骨架上。 */
  const pending = [];
  let release = () => {};
  fakeWindow.fetch = () => new Promise((resolve) => {
    pending.push(() => resolve(dayReply({ date: stamp(0), cards: [], html: null, history: [] })));
    release = () => pending.forEach((settleOne) => settleOne());
  });
  try {
    const first = render();
    /* 四页常驻：先取 Today 的 pane 再数，别的页也有骨架与计数。
       五组是 SecGroup 组件渲染的：用 flatten（会就地展开函数组件）才能看到组内节点。 */
    const loadingPane = flatten(first.find((node) => node.props?.id === 'today-pane'));
    assert.equal(withClass(loadingPane, 'is-skel').length, 6, '真在读的三组各摆两条骨架');
    assert.deepEqual(
      byHook(loadingPane, 'sec-count').map((node) => textOf(node)),
      ['读取中', '读取中', '读取中', '未接入', '未接入'],
      '读盘只对真在读的三组写「读取中」，未接入的两组不改口',
    );
    assert.ok(!whole(loadingPane).includes('今天还没梳理过，这里先空着。'), '还没读完，不冒充「今天没卡」');
    release();
    await settle();
    await settle();
    const nodes = render();
    assert.equal(withClass(stageNodes(nodes, 'today'), 'is-skel').length, 0, '读完骨架退场');
    assert.ok(whole(stageNodes(nodes, 'today')).includes('今天还没梳理过，这里先空着。'), '真没卡时才给空态');
    assert.ok(!whole(nodes).includes('今天没有值得推荐的。'), '没梳理过不冒充「今天没有值得推荐的」');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('坏形状当没有：半张卡不画、坏日期的历史整块不出现', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({
    date: stamp(0),
    cards: [{ title: '只有标题' }, { body: '只有内容' }, null, '不是对象'],
    html: null,
    history: [
      { date: '不是日期', cards: [{ title: 'x', body: 'y' }] },
      { date: stamp(-1), cards: [] },
      { date: stamp(-2), cards: [{ title: '  ', body: '  ' }] },
    ],
  }));
  try {
    render();
    await settle();
    const nodes = render();
    assert.equal(withClass(nodes, 'tl').length, 0, '半张卡不进时间线');
    assert.equal(withClass(nodes, 'hist-row').length, 0, '坏日期 / 没卡的日子不列');
    assert.ok(whole(nodes).includes('今天还没梳理过，这里先空着。'), '于是回到空态');
    assert.ok(!whole(nodes).includes('今天没有值得推荐的。'), '没梳理过不冒充「今天没有值得推荐的」');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('Today 失败态：.row--lead + badge--danger + 重试，不冒充空态', async () => {
  reset();
  fakeWindow.fetch = async () => { throw new Error('offline'); };
  try {
    render();
    await settle();
    const nodes = render();
    /* 四页常驻：只看 Today 自己的节点，别的页的失败态不属于这条断言 */
    const own = flattenTree(withClass(nodes, 'pane').filter((node) => node.props.id === 'today-pane')[0]);
    const all = whole(own);
    assert.equal(withClass(own, 'row--lead').length, 1, '失败只有一处 .row--lead');
    assert.equal(byHook(own, 'row').length, 1, '失败那一行也带 data-dl="row"：三种行模板共用行钩子');
    assert.equal(withClass(byHook(own, 'row'), 'row--lead').length, 1, '带钩子的就是那条 .row--lead');
    assert.equal(withClass(own, 'badge--danger').length, 1, '失败要带一处 badge--danger');
    assert.ok(all.includes('这一天的记录没读到'), '要说清没读到');
    const retry = withClass(own, 'btn').find((node) => textOf(node) === '重新读一次');
    assert.ok(retry, '给重试键');
    for (const empty of ['今天还没有梳理过', '今天没有需要注意的事', '今天没有值得推荐的']) {
      assert.ok(!all.includes(empty), '失败不许冒充空态：' + empty);
    }
    assert.equal(byHook(own, 'sec').length, 0, '失败时不画五个 sec 头行');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('dayHeading：卡里不写日期，分区头写「11 月 15 日」这种；跨年才带年份', () => {
  const { dayHeading } = mod.internals;
  const now = new Date('2026-11-15T12:00:00');
  assert.equal(dayHeading('2026-11-15', now), '11 月 15 日');
  assert.equal(dayHeading('2026-01-02', now), '1 月 2 日', '不补零，读起来才像日期');
  assert.equal(dayHeading('2025-12-31', now), '2025 年 12 月 31 日', '别的年份要带上年份');
  assert.equal(dayHeading('不是日期', now), '不是日期', '算不出来就原样摆着，不吞字');
  assert.equal(dayHeading(undefined, now), '');
});

test('cardsOf：nodes 原样留着；非数组当没有；没正文也没 nodes 的卡不留', () => {
  const { cardsOf } = mod.internals;
  const nodes = [{ type: 'badge', label: '仅知悉' }];
  const cards = cardsOf([
    { title: '新卡', body: '正文', nodes },
    { title: '只有图', nodes },
    { title: '坏 nodes', body: '正文', nodes: '不是数组' },
    { title: '空 nodes 没正文', nodes: [] },
    { title: '标题带空白', body: '正文' },
  ]);
  assert.equal(cards.length, 4);
  assert.deepEqual(cards[0], { title: '新卡', body: '正文', nodes });
  assert.deepEqual(cards[1], { title: '只有图', body: '', nodes });
  assert.deepEqual(cards[2], { title: '坏 nodes', body: '正文', nodes: undefined }, '非数组 nodes 当没有');
  assert.deepEqual(cards[3], { title: '标题带空白', body: '正文', nodes: undefined });
});

test('worker 写的卡并进简报时间线：标题 + 正文 + nodes 都画得出来', async () => {
  reset();
  stubToday(dayReply({
    date: stamp(0),
    html: null,
    history: [],
    cards: [
      { title: '九点的评审', body: '带上三页纸。' },
      { title: '带节点的卡', body: '正文', nodes: [{ type: 'text', content: '节点里的字' }] },
    ],
    brief: { ok: true, attention: [], warnings: [], digest: [], digestRanAt: null },
  }));
  try {
    render();
    await settle();
    const nodes = render();
    const brief = flattenTree(nodes.find((node) => node.props?.id === 'group-brief'));
    const items = flattenTree(withClass(brief, 'tl')[0]).filter((node) => node.type === 'li');
    assert.equal(items.length, 2, '两张卡两条 li');
    assert.ok(textOf(items[0]).includes('九点的评审'));
    assert.ok(textOf(items[1]).includes('节点里的字'), 'nodes 仍走 renderSpec');
    assert.ok(!whole(nodes).includes('今天还没梳理过，这里先空着。'), '有卡就不摆空态句');
    assert.ok(!whole(nodes).includes('还没有生成推荐'), '有卡时也不说「还没有生成推荐」');
  } finally {
    delete fakeWindow.fetch;
  }
});

/** 让宿主的 /dsh-daily/api/today 回一份可预期的答案。返回记录请求地址的盒子。 */
function stubToday(reply) {
  const asked = []
  fakeWindow.fetch = async (url) => {
    asked.push(String(url))
    return reply
  }
  return asked
}

test('卡片文档注入主题变量：她写 var(--dl-ink) 就是这页的墨色', () => {
  const { uiDocument } = mod.internals;
  const withVars = uiDocument('<p>hi</p>', '--dl-ink:#123456;--dl-paper:#abcdef');
  assert.ok(withVars.includes(':root{--dl-ink:#123456;--dl-paper:#abcdef}'), '变量要进 :root');
  assert.ok(withVars.includes('var(--dl-ink,#241c16)'), '基础排版要用变量，并留兜底');
  assert.ok(withVars.includes('var(--dl-paper'), '纸色同理');
  assert.ok(withVars.indexOf(':root{') < withVars.indexOf('var(--dl-ink'), ':root 必须在用它的样式之前');
  /* 没有变量时不留空 :root，也不许因此变成坏文档 */
  const bare = uiDocument('<p>hi</p>');
  assert.ok(!bare.includes(':root{'), '采集不到就不写空规则');
  assert.ok(bare.includes('Content-Security-Policy'), '没变量也要有 CSP');
});

test('主题变量采集：拿不到 document 时安静返回空，不抛', () => {
  const { uiThemeVars } = mod.internals;
  assert.equal(typeof uiThemeVars, 'function');
  assert.equal(uiThemeVars(), '', '这段代码也可能在服务端/测试里被调到');
});

test('主题变量采集：从 .dl 的 computed style 抠 token，带尖括号的值丢掉', () => {
  const { uiThemeVars } = mod.internals;
  const values = {
    '--dl-ink': ' #241c16 ',
    '--dl-paper': '#fffdfa',
    '--dl-rule': 'rgb(120 86 62/.35)',
    '--dl-grad': 'linear-gradient(135deg,#ff9538 0%,#ff6f61 100%)',
    '--dl-brand': '</style><script>alert(1)</script>',
  };
  /* 模块加载时就把 document 参数收下了，所以要改同一个对象，不能换新的。 */
  const doc = globalThis.document;
  doc.querySelector = () => ({ nodeName: 'DIV' });
  globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => values[name] ?? '' });
  try {
    const css = uiThemeVars();
    assert.ok(css.includes('--dl-ink:#241c16'), '两头的空格要去掉');
    assert.ok(css.includes('--dl-rule:rgb(120 86 62/.35)'), '带括号和斜杠的值要保住');
    assert.ok(css.includes('--dl-grad:linear-gradient('), '渐变要保住');
    assert.ok(!css.includes('<') && !css.includes('>'), '带尖括号的值必须丢掉，否则能提前闭合 style');
    assert.ok(!css.includes('--dl-paper-3'), '取不到值的 token 不该出现空声明');
  } finally {
    delete doc.querySelector;
    delete globalThis.getComputedStyle;
  }
});

test('卡片按钮：点了只把话填进输入框，一个字都不发出去', () => {
  const { deliverUiPick } = mod.internals;
  render();
  const input = () => render()
    .find((node) => node.props && node.props['data-dl'] === 'say');
  assert.equal(input().props.value, '', '一开始输入框是空的');

  harness.sends = [];
  deliverUiPick('  先做评审  ');
  assert.equal(input().props.value, '先做评审', '两头空白要去掉，话要进输入框');
  assert.equal(harness.sends.length, 0, '点了不能自己发——发不发由人按');

  /* 已经在打字：另起一行，不覆盖 */
  input().props.onChange({ target: { value: '我先说一句' } });
  deliverUiPick('先做评审');
  assert.equal(input().props.value, '我先说一句\n先做评审');
  assert.equal(harness.sends.length, 0);

  /* 空白、非字符串：什么都不做 */
  for (const bad of ['   ', '\n\n', null, 42, undefined, { text: 'x' }]) deliverUiPick(bad);
  assert.equal(input().props.value, '我先说一句\n先做评审', '空话不该改写输入框');
  assert.equal(harness.sends.length, 0);
});

test('卡片按钮送来的话：清洗规则（换行统一、超长截断）', () => {
  const { uiPickText } = mod.internals;
  assert.equal(uiPickText('a\r\nb\rc'), 'a\nb\nc', 'CRLF 与单独的 CR 都要归一');
  assert.equal(uiPickText('  x  '), 'x');
  assert.equal(uiPickText('x'.repeat(600)).length, 500, '截断到 500 字');
  assert.equal(uiPickText(null), '');
  assert.equal(uiPickText(123), '');
});

test('卡片按钮：没有挂接收端时安静丢弃，不抛', () => {
  const { deliverUiPick, setUiPickSink } = mod.internals;
  setUiPickSink(null);
  assert.doesNotThrow(() => deliverUiPick('没人接的话'));
  assert.doesNotThrow(() => setUiPickSink('不是函数'));
  assert.doesNotThrow(() => deliverUiPick('还是没人接'));
});

test('Today 页没有数据时不再有示例卡与演示简报：每个分区只说一句实话', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [], brief: null }));
  try {
    render();
    await settle();
    const nodes = render();
    const all = whole(nodes);
    for (const gone of [
      '今天天气', '每日推荐', '示例数据', '示例封面', '示例配图 · 本地 SVG，不联网',
      '8:00 晨间简报', '三件要紧的事都在这里', '身体信号', '快速打开', '待你确认',
      '接下来的安排', '团队站会', '学校旅行准备', '本地演示 · 所有改动仅保存在当前页面',
    ]) {
      assert.ok(!all.includes(gone), `演示内容「${gone}」应该已经删掉`);
    }
    assert.equal(byClass(nodes, 'dl-g-badge').length, 0, '不借徽标给分区');
    /* 四页常驻：句子断言只在 Today 的 pane 里找，别页的字不算（五组由组件渲染，用 flatten 展开） */
    const own = flatten(nodes.find((node) => node.props?.id === 'today-pane'));
    const ownText = whole(own);
    assert.ok(ownText.includes('今天还没有梳理过'), '没扫过就说没扫过');
    assert.ok(ownText.includes('今天还没梳理过，48 小时内有没有要到期的还看不出来'), '48 小时区同口径说没扫过');
    assert.ok(!ownText.includes('未来 48 小时没有到期的安排'), '没扫过不许说「没有到期的安排」');
    assert.ok(ownText.includes('今天还没梳理过，这里先空着。'), 'worker 那条空态还在');
    assert.ok(!ownText.includes('今天没有值得推荐的。'), '没扫过不冒充「今天没有值得推荐的」');
    assert.equal(byHook(own, 'sec').length, 5, '五个分区头都在');
    assert.equal(withClass(own, 'row--lead').length, 0, '没有数据就没有要人行');
    assert.equal(withClass(own, 'empty-state').length, 5, '每组各一句空态');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('任务页不再有演示任务：假计数与筛选器一起退场，改成问宿主的三态', () => {
  reset();
  /* 四页常驻：任务页在第一次渲染时就挂上并开始读；这里让请求悬着，
     数的是「还没读回来」那一脸，不是等出来的空态。 */
  fakeWindow.fetch = () => new Promise(() => {});
  const nodes = render();
  const tab = tabsOf(nodes).find((node) => textOf(node) === '任务');
  assert.ok(click(tab), '点标签应触发重渲染');
  const next = render();
  const all = whole(next);
  for (const gone of [
    '4 个任务', '2 个进行中或待确认', '新建任务', '4 个结果',
    '把 3 封未读邮件归类', '准备学校旅行清单', '汇总设计评审反馈', '监控机票价格',
    '提示：任务只在本地模拟运行', '她接下任务之后，这里会列出来。',
  ]) {
    assert.ok(!all.includes(gone), `演示内容「${gone}」应该已经删掉`);
  }
  assert.equal(byClass(next, 'dl-g-seg-opt').length, 0, '没有任务就不再摆筛选器');
  assert.equal(byClass(next, 'dl-g-card').length, 0, '任务页不再摆 spec 假卡');
  /* 读取中走 paneBody 的骨架（S6 起不再有 AssistFrame 的「正在读取」）。 */
  assert.equal(withClass(stageNodes(next, 'task'), 'is-skel').length, 2, '任务页先如实说在读取，不摆空态');
});

test('悄悄话页不再是占位：没有宿主就说读不到，不摆演示建议', async () => {
  reset();
  withMainSession();
  delete fakeWindow.fetch;
  let nodes = render();
  await settle();
  nodes = render();
  const tab = tabsOf(nodes).find((node) => textOf(node) === '悄悄话');
  click(tab);
  nodes = render();
  await settle();
  await settle();
  nodes = render();
  const all = whole(nodes);
  /* 四页常驻：这句话要落在悄悄话这一页上，别页的失败态不算它说过了。 */
  const own = whole(stageNodes(nodes, 'whisper'));
  for (const line of ['悄悄话', '宿主没有响应']) {
    assert.ok(all.includes(line), `缺「${line}」`);
  }
  assert.ok(own.includes('宿主没有响应'), '悄悄话页自己要说清读不到');
  assert.ok(!all.includes('这一页还没有做'), '占位已经退场');
  assert.equal(byClass(nodes, 'dl-g-card').length, 0, '不再用 spec 假卡');
});

test('交互：切标签会换页', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [], brief: null }));
  let nodes = render();
  await settle();
  nodes = render();
  assert.ok(whole(stageNodes(nodes, 'today')).includes('今天还没有梳理过'), 'Today 页说清还没扫过');

  /* 四页常驻：任务页在第一次渲染时就读过一次，所以「没有宿主」这一脸要整页重来
     ——只删 fetch 再切页的话，它说的是上一次 404 的结果。 */
  reset();
  withMainSession();
  delete fakeWindow.fetch;
  nodes = render();
  await settle();
  await settle();
  nodes = render();

  const tasksTab = tabsOf(nodes).find((node) => textOf(node) === '任务');
  click(tasksTab);
  nodes = render();
  await settle();
  nodes = render();
  assert.equal(byHook(nodes, 'stage').find((node) => node.props['data-stage'] === 'task').props.hidden, false, '切到任务页');
  assert.ok(whole(stageNodes(nodes, 'task')).includes('宿主没有响应'), '没有宿主时任务页说宿主没响应，不摆空态');

  const whisperTab = tabsOf(nodes).find((node) => textOf(node) === '悄悄话');
  click(whisperTab);
  nodes = render();
  await settle();
  await settle();
  nodes = render();
  assert.equal(withClass(stageNodes(nodes, 'whisper'), 'row--lead').length, 1, '悄悄话页也有自己的读取态');
  assert.equal(byClass(nodes, 'dl-g-card').length, 0, '悄悄话页不再有占位卡');
});

test('四个 stage 全部预置：data-stage 与 data-tab 同键，aria 双向关联', async () => {
  reset(); withMainSession(); stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [], brief: null }));
  try {
    render(); await settle();
    const nodes = render();
    const stages = byHook(nodes, 'stage');
    assert.equal(stages.length, 4, '四个 stage 必须全部预置');
    assert.deepEqual(stages.map((node) => node.props['data-stage']), ['today', 'work', 'task', 'whisper']);
    assert.equal(stages.filter((node) => node.props.hidden !== true).length, 1, '只允许一页可见');
    for (const tab of tabsOf(nodes)) {
      const key = tab.props['data-tab'];
      const stage = stages.find((node) => node.props['data-stage'] === key);
      assert.ok(stage, key + ' 没有对应的 stage');
      assert.equal(tab.props['aria-controls'], stage.props.id, 'tab.aria-controls 指向 stage id');
      assert.equal(stage.props['aria-labelledby'], tab.props.id, 'stage 由 tab 命名');
      assert.equal(stage.props.role, 'tabpanel');
    }
    assert.deepEqual(tabsOf(nodes).map((node) => node.props.id),
      ['tab-today', 'tab-work', 'tab-task', 'tab-whisper'], 'id 用母版键名（task 不是 tasks）');
  } finally { delete fakeWindow.fetch; }
});

test('切页只改 hidden：别的页内容仍在树里，读取也只跑一次', async () => {
  reset(); withMainSession();
  const asked = stubWorkApi();           // /state 有数据，两个页面都能读成功
  render(); await settle(); await settle();
  let nodes = await goto('任务');
  const stages = byHook(nodes, 'stage');
  assert.equal(stages.find((node) => node.props['data-stage'] === 'today').props.hidden, true, '非当前页 hidden');
  assert.equal(stages.find((node) => node.props['data-stage'] === 'task').props.hidden, false);
  assert.equal(withClass(nodes, 'pane').filter((node) => node.props.id === 'today-pane').length, 1,
    'Today 还在树里，只是 hidden');
  const stateCalls = () => asked.filter((entry) => entry.url === '/dsh-assistant/api/state').length;
  const before = stateCalls();
  nodes = await goto('工作');
  nodes = await goto('Today');
  nodes = await goto('任务');
  assert.equal(stateCalls(), before, '来回切页不许重复读 /state');
});

test('paneBody：读取中 / 失败 / 空态三张脸互不冒充', () => {
  const { paneBody } = mod.internals;
  const paint = (options) => flattenTree(paneBody(fakeReact.createElement, options));
  const loading = paint({ view: { state: 'loading', data: null, error: null } });
  assert.equal(loading.filter((node) => (node.props.className || '').split(' ').includes('is-skel')).length, 2);
  assert.equal(loading.filter((node) => (node.props.className || '').split(' ').includes('empty-state')).length, 0,
    '读取中不许摆空态');

  const failed = paint({ view: { state: 'failed', data: null, error: { code: 'no_host', message: '宿主没有响应' } } });
  assert.equal(failed.filter((node) => (node.props.className || '').includes('row--lead')).length, 1);
  assert.ok(textOf(failed[0]).includes('no_host'));
  assert.ok(failed.some((node) => textOf(node) === '重试'), '失败要给重试');

  const empty = paint({ view: { state: 'ready', data: {}, error: null }, empty: true, emptyText: '还没有任何安排。' });
  assert.equal(empty.filter((node) => (node.props.className || '').includes('empty-state')).length, 1);
  assert.ok(textOf(empty[0]).includes('还没有任何安排'));

  const ready = paint({ view: { state: 'ready', data: {}, error: null }, children: { type: 'p', props: {}, children: ['好的'] } });
  assert.ok(whole(ready).includes('好的'));
});

// ── 右栏：genui spec 渲染 ─────────────────────────────────────────────────────

/* 摊平任意假元素树（不展开函数组件），给下面的 spec 断言用。 */
function flattenTree(node) {
  const out = [];
  const walk = (current) => {
    if (current === null || current === undefined || typeof current !== 'object') return;
    if (Array.isArray(current)) { current.forEach(walk); return; }
    out.push(current);
    for (const child of current.children ?? []) walk(child);
  };
  walk(node);
  return out;
}

const depthOf = (node) => {
  let depth = 1;
  let current = node;
  while (current && Array.isArray(current.items) && current.items.length > 0) {
    depth += 1;
    current = current.items[0];
  }
  return depth;
};

test('validateSpec 兜住限额：深度 ≤ 8、节点 ≤ 200、字符串 ≤ 2000', () => {
  const { validateSpec } = mod.internals;

  /* 深度：7 层 row 再套一层文本，最深处正好第 8 层，留下。 */
  const chain = (levels) => {
    let node = { type: 'text', content: '底' };
    for (let index = 0; index < levels; index += 1) node = { type: 'row', items: [node] };
    return node;
  };
  assert.equal(depthOf(validateSpec({ items: [chain(7)] }).items[0]), 8, '第 8 层应该留下');
  /* 8 层 row：文本落在第 9 层被丢掉；装不了东西的容器也跟着消失（与上游一致）。 */
  assert.deepEqual(validateSpec({ items: [chain(8)] }).items, [], '第 9 层往下整条链都不该留下');

  const many = validateSpec({
    items: Array.from({ length: 201 }, (_, index) => ({ type: 'text', content: 'n' + index })),
  });
  assert.equal(many.items.length, 200, '超过 200 个节点应截断尾巴');
  assert.equal(many.items[0].content, 'n0');
  assert.equal(many.items[199].content, 'n199');

  const long = validateSpec({ items: [{ type: 'text', content: 'x'.repeat(2500) }] });
  assert.equal(long.items[0].content.length, 2000, '字符串应截到 2000');
});

test('validateSpec 剔除非法类型与非法字段，兄弟节点照常在', () => {
  const { validateSpec } = mod.internals;
  const clean = validateSpec({
    gap: 999,
    items: [
      { type: 'text', content: '在' },
      { type: 'unknown-widget' },
      { type: 'text' },
      { type: 'progress', value: 999 },
      { type: 'image', src: 'javascript:alert(1)' },
      { type: 'grid', cols: 99, items: [{ type: 'text', content: '格' }] },
      { type: 'text', content: '还在' },
    ],
  });
  assert.deepEqual(clean.items.map((node) => node.type), ['text', 'progress', 'grid', 'text']);
  assert.equal(clean.items[1].value, 100, 'progress.value 夹回 0–100');
  assert.equal(clean.items[2].cols, 12, 'grid.cols 夹到 12');
  assert.equal(clean.gap, 40, 'spec.gap 夹到 0–40');
});

test('坏节点只丢自己：renderSpec 继续渲染兄弟节点', () => {
  const { renderSpec } = mod.internals;
  const tree = renderSpec({
    items: [
      { type: 'text', content: '前' },
      { type: 'nope' },
      { type: 'card', items: [{ type: 'text', content: '卡里' }] },
      { type: 'text', content: '后' },
    ],
  });
  assert.equal(tree.props.className, 'dl-g-root');
  const nodes = flattenTree(tree);
  const texts = nodes.filter((node) => typeof node.props?.className === 'string'
    && node.props.className.indexOf('dl-g-text') === 0).map(textOf);
  assert.deepEqual(texts, ['前', '卡里', '后']);
});

test('四个 tab 各自渲染：Today 走母版五组，任务页与工作页走 /dsh-assistant/api 的三态', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({ date: stamp(0), cards: [{ title: '今天的', body: '一件' }], html: null, history: [] }));
  let nodes = render();
  await settle();
  nodes = render();
  for (const label of ['Today']) {
    const tab = tabsOf(nodes).find((node) => textOf(node) === label);
    assert.ok(tab, `缺「${label}」标签`);
    click(tab);
    nodes = render();
    /* 四页常驻：数 Today 的五组要先落到 #today-pane，别的页也有 .sec 头行；
       五组由 SecGroup 渲染，用 flatten 展开才数得到。 */
    const todayPane = flatten(nodes.find((node) => node.props?.id === 'today-pane'));
    assert.equal(byHook(todayPane, 'sec').length, 5, `${label} 页由母版五组渲染`);
    assert.ok(nodes.some((node) => node.props?.id === 'today-pane'), `${label} 页有自己的 pane`);
    assert.equal(byClass(nodes, 'dl-panel').length, 0, `${label} 页不该再有手写卡片`);
    assert.equal(byClass(nodes, 'dl-chip').length, 0, `${label} 页不该再有手写 chip`);
  }
  for (const [label, key] of [['任务', 'task'], ['工作', 'work'], ['悄悄话', 'whisper']]) {
    const tab = tabsOf(nodes).find((node) => textOf(node) === label);
    assert.ok(tab, `缺「${label}」标签`);
    click(tab);
    nodes = render();
    /* 四页常驻：读取态要按页取，别页的读取态不算这一页的。
       工作页从 S5、任务页从 S6、悄悄话页从 S7 起都走 paneBody（骨架 / 失败块），
       失败态是同一张脸：`.row--lead` + 「没读到」。 */
    const own = stageNodes(nodes, key);
    assert.equal(byClass(nodes, 'dl-g-root').length, 0, `${label}页不再用 spec 假卡`);
    const readState = own.filter((node) => typeof node.props?.className === 'string'
      && node.props.className.split(' ').includes('row--lead'));
    assert.equal(readState.length, 1, `${label}页有自己的读取态`);
    assert.ok(textOf(readState[0]).includes('没读到'), `${label}页说清读不到`);
    assert.equal(byClass(nodes, 'dl-panel').length, 0, `${label}页不该有手写卡片`);
  }
});


/* ── 任务页：/dsh-assistant/api 的三态、动作分发与不可用按钮 ───────────────── */

/* 宿主 `/state` 的投影：一条单次提醒（可改期）、一条周期安排（暂停中）、一条已取消、
   一条已完成。形状照 `docs/personal-assistant-contract.md` §4 的 projectRecord。 */
const SCHEDULE_STATE = {
  ok: true,
  adapter: 'memory',
  schedules: [
    {
      id: 'sch_review', version: 3, kind: 'reminder', title: '把评审材料发给评委',
      instruction: '提醒我把评审材料发给评委', timeZone: 'Asia/Shanghai',
      rule: { type: 'at', at: '2099-12-28T01:30:00.000Z' }, status: 'active',
      nextRunAt: '2099-12-28T01:30:00.000Z', goalId: 'goal_review',
      adapter: { kind: 'memory' }, consumedSlots: [],
      createdAt: '2026-11-25T00:00:00.000Z', updatedAt: '2026-11-25T00:00:00.000Z',
    },
    {
      id: 'sch_mail', version: 2, kind: 'routine', title: '每周整理未回复邮件',
      instruction: '把未回复邮件归成一类', timeZone: 'Asia/Shanghai',
      rule: { type: 'weekly', weekdays: [1], time: '09:00:00' }, status: 'paused',
      adapter: { kind: 'memory' }, consumedSlots: [],
      createdAt: '2026-11-20T00:00:00.000Z', updatedAt: '2026-11-20T00:00:00.000Z',
    },
    {
      id: 'sch_old', version: 1, kind: 'autonomous', title: '整理旧提案',
      instruction: '把三个月前的提案归档', timeZone: 'UTC',
      rule: { type: 'at', at: '2026-11-01T00:00:00.000Z' }, status: 'cancelled',
      adapter: { kind: 'memory' }, consumedSlots: [],
      createdAt: '2026-10-30T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: 'sch_done', version: 5, kind: 'reminder', title: '交季度回顾',
      instruction: '提醒我交季度回顾', timeZone: 'Asia/Shanghai',
      rule: { type: 'at', at: '2026-11-10T09:00:00.000Z' }, status: 'completed',
      adapter: { kind: 'memory' }, consumedSlots: [],
      createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-10T09:00:00.000Z',
    },
    {
      id: 'sch_overdue', version: 2, kind: 'reminder', title: '交水电费',
      instruction: '提醒我交水电费', timeZone: 'Asia/Shanghai',
      rule: { type: 'at', at: '2020-01-01T00:00:00.000Z' }, status: 'active',
      nextRunAt: '2020-01-01T00:00:00.000Z',
      adapter: { kind: 'memory' }, consumedSlots: [],
      createdAt: '2020-01-01T00:00:00.000Z', updatedAt: '2020-01-01T00:00:00.000Z',
    },
    {
      id: 'sch_missed', version: 7, kind: 'routine', title: '每天写日报',
      instruction: '写今日日报', timeZone: 'Asia/Shanghai',
      rule: { type: 'daily', time: '18:00:00' }, status: 'active',
      nextRunAt: '', missedSlot: '2026-11-20T10:00:00.000Z',
      adapter: { kind: 'memory' }, consumedSlots: ['2026-11-20T10:00:00.000Z'],
      createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-21T00:00:00.000Z',
    },
  ],
};

const httpReply = (status, body) => ({ ok: status < 400, status, json: async () => body });

/** 只挂 `/state` 与 `/schedules` 两条；返回按顺序记下的请求。 */
function stubScheduleApi(options = {}) {
  const asked = [];
  /* `stateAfter`：第一次 POST 之后 `/state` 改回这份 body（用来演「删掉之后记录真的不在了」）。 */
  let acted = false;
  fakeWindow.fetch = async (url, init) => {
    asked.push({ url, init });
    if (url === '/dsh-assistant/api/state') {
      const body = acted && options.stateAfter !== undefined
        ? options.stateAfter
        : (options.state === undefined ? SCHEDULE_STATE : options.state);
      return httpReply(options.stateStatus === undefined ? 200 : options.stateStatus, body);
    }
    if (url === '/dsh-assistant/api/schedules' && init !== undefined && init.method === 'POST') {
      acted = true;
      return httpReply(options.actionStatus === undefined ? 200 : options.actionStatus,
        options.action === undefined ? { ok: true, item: { id: 'sch_review' }, version: 4 } : options.action);
    }
    return httpReply(404, { ok: false, code: 'not_found', message: '未知操作' });
  };
  return asked;
}

const tasksView = () => mod.internals.TasksView;

/** 挂载任务页：跑一次读取 effect，等它落地，再画。 */
async function openTasks() {
  reset();
  paint(tasksView());
  runEffects();
  await settle();
  return paint(tasksView());
}

/** 动作后的重绘：动作落地 → 渲染一次以登记刷新 effect → 跑 effect → 等刷新落地 → 画。 */
async function repaintTasks() {
  await settle();
  await settle();
  paint(tasksView());
  runEffects();
  await settle();
  await settle();
  return paint(tasksView());
}

/* S6 起任务行是母版表格行：行钩子 `data-dl="task-row"`，行首 `.inline-check` 与
   标题 `.task-row-btn` 是两层内层按钮（点它们不许连带开详情）。 */
const taskRows = (nodes) => byHook(nodes, 'task-row');
const taskRowOf = (nodes, title) => taskRows(nodes).find((node) => textOf(node).includes(title));
const checkIn = (row) => flattenTree(row).find((node) => node.props?.className === 'inline-check');
const taskTitleOf = (row) => flattenTree(row).find((node) => node.props?.className === 'task-row-btn');
const classed = (node, name) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes(name);
/* 列表与详情同在一个 `.pane` 里（只是 hidden），断言要按栈取，别把两片混成一片。 */
const taskListPanel = (nodes) => flattenTree(nodes.find((node) => node.props?.id === 'task-list'));
const taskDetail = (nodes) => flattenTree(withClass(nodes, 'pane-stack')
  .find((node) => node.props?.id === 'task-detail-view'));
/* 详情卡头的动作段：`btn--secondary` 是状态动作，`btn--primary` 只有「去工作页」。 */
const taskActions = (nodes) => taskDetail(nodes).filter((node) => node.type === 'button' && classed(node, 'btn--secondary'));
const taskPrimary = (nodes) => taskDetail(nodes).find((node) => node.type === 'button' && classed(node, 'btn--primary'));
const postOf = (asked) => asked.find((entry) => entry.url === '/dsh-assistant/api/schedules' && entry.init?.method === 'POST');

/** 点某一行打开详情，返回重画后的节点（行本身也可点，这里走标题那枚按钮）。
    `component` 是这一轮要画的东西（默认任务页组件）；带 props 的用例把自己那层传进来。 */
function openTaskDetail(nodes, title, component) {
  const row = taskRowOf(nodes, title);
  assert.ok(row, `缺「${title}」这一行`);
  click(taskTitleOf(row));
  return paint(component === undefined ? mod.internals.TasksView : component);
}

/** 详情里点「← 任务」回列表。 */
function closeTaskDetail(nodes, component) {
  const back = flattenTree(withClass(nodes, 'det-top')[0]).find((node) => textOf(node) === '← 任务');
  assert.ok(back, '详情卡头缺「← 任务」');
  click(back);
  return paint(component === undefined ? mod.internals.TasksView : component);
}

test('任务页三态分开：读取中 / 宿主没响应 / 还没有安排', async () => {
  /* 读取中：请求永不落地，页面只能说在读取，不能先摆空态。 */
  reset();
  fakeWindow.fetch = () => new Promise(() => {});
  let nodes = paint(tasksView());
  const loading = taskListPanel(nodes);
  assert.equal(withClass(loading, 'is-skel').length, 2, '读盘中摆两条骨架');
  assert.equal(withClass(loading, 'empty-state').length, 0, '读取中不许摆空态');
  assert.equal(taskRows(nodes).length, 0, '读取中不摆数据行');
  assert.equal(whole(nodes).includes('还没有任何安排'), false, '读取中不许冒充空态');
  assert.equal(textOf(nodes.find((node) => node.props?.id === 'task-list-meta')), '读取中', '计数写读取中，不拿 0 冒充');

  /* 失败：fetch 抛了（宿主没响应）。 */
  reset();
  fakeWindow.fetch = async () => { throw new Error('offline'); };
  nodes = await openTasks();
  const bad = withClass(taskListPanel(nodes), 'row--lead')[0];
  assert.ok(bad, '失败态要留住');
  assert.ok(textOf(bad).includes('unreachable'), '失败态要带 code');
  assert.ok(textOf(bad).includes('宿主没响应'), '失败态要说清宿主没响应');
  assert.equal(whole(nodes).includes('还没有任何安排'), false, '失败不是空态');
  assert.ok(nodes.some((node) => textOf(node) === '重试'), '失败态给重试');

  /* 失败：宿主回 ok:false，code 与 message 都要原样显示。 */
  reset();
  stubScheduleApi({ stateStatus: 503, state: { ok: false, code: 'dependency_missing', message: 'DSH_HOME 未设置' } });
  nodes = await openTasks();
  const lines = textOf(taskListPanel(nodes));
  assert.ok(lines.includes('dependency_missing'), '要显示 code');
  assert.ok(lines.includes('DSH_HOME 未设置'), '要显示 message');

  /* 空：宿主说没有安排——和失败是两句话。 */
  reset();
  stubScheduleApi({ state: { ok: true, adapter: 'memory', schedules: [] } });
  nodes = await openTasks();
  const empty = flattenTree(nodes.find((node) => node.props?.id === 'task-empty'));
  assert.ok(textOf(empty).includes('还没有任何安排'), '空态要说清楚还没有安排');
  assert.equal(empty[0].props.hidden, false, '空态要真的显示出来');
  assert.equal(whole(nodes).includes('宿主没响应'), false, '空态不冒充失败');
  assert.equal(taskRows(nodes).length, 0, '空态没有数据行');
  assert.equal(withClass(nodes, 'tbl').length, 1, '空态也保留表头（列名是这张表的说明书）');
  /* 一条都没有时不给「清除筛选」：那时按下它变不出任务来。 */
  assert.equal(empty.some((node) => node.props?.id === 'btn-task-reset'), false, '零行不该有清除筛选键');

  delete fakeWindow.fetch;
});

test('任务页：标题、下次时间、时区、状态、关联目标都来自宿主投影', async () => {
  reset();
  stubScheduleApi();
  let nodes = await openTasks();
  assert.equal(taskRows(nodes).length, 6, '六条记录各画一行');
  const all = whole(nodes);
  assert.ok(all.includes('把评审材料发给评委'));
  assert.ok(all.includes(mod.internals.clockLabel(SCHEDULE_STATE.schedules[0].nextRunAt)), '下一次时间要按本地时刻显示');
  assert.ok(all.includes('Asia/Shanghai'), '时区要显示');
  for (const label of ['已安排', '已暂停', '已取消', '已完成', '已错过']) {
    assert.ok(all.includes(label), `缺状态词「${label}」`);
  }
  /* 列名与行内位置：勾选 / 标题 / 状态 / 到期 / 时区，第 5 列是真实字段不是母版的「归属」。 */
  const columns = flattenTree(withClass(nodes, 'tbl')[0]).filter((node) => node.type === 'th');
  assert.deepEqual(columns.map(textOf), ['', '标题', '状态', '到期', '时区']);
  /* D2（Epic 决策，权威）：勾选列是「在跑 / 已暂停」的开关，列名写「在跑」，不写「完成」也不写「启用状态」。 */
  assert.equal(columns[0].props['aria-label'], '在跑', '勾选列名按 D2 写「在跑」');
  /* 调度实现（`/state` 的 adapter）挂在阶段条的 stage-meta 上，不占版面。 */
  const stageMeta = flattenTree(nodes.find((node) => node.props?.className === 'stage-meta'));
  assert.ok(String(stageMeta[0].props.title).includes('memory'), '页头说清用的是哪个调度实现');
  assert.equal(textOf(nodes.find((node) => node.props?.id === 'task-summary')), '任务 · 6 条在列');
  assert.equal(textOf(nodes.find((node) => node.props?.id === 'task-list-meta')), '6 条 · 按到期');
  assert.ok(textOf(nodes.find((node) => node.props?.id === 'task-due-today')).includes('条今天到期'));
  /* 关联目标从行里挪进了详情（行只有两层点击，不再塞第三个按钮）。 */
  nodes = openTaskDetail(nodes, '把评审材料发给评委');
  assert.ok(textOf(nodes).includes('关联目标：goal_review'), '关联目标要显示');
  delete fakeWindow.fetch;
});

test('任务页：状态矩阵的按钮只有该有的那几枚（已取消/已完成只剩「删除」，周期暂停不能改期）', async () => {
  reset();
  stubScheduleApi();
  let nodes = await openTasks();
  /* 动作矩阵只在详情里落地；列表里只有行首那颗勾选开关。 */
  const labelsIn = (title) => {
    nodes = openTaskDetail(nodes, title);
    const labels = taskActions(nodes).map(textOf);
    nodes = closeTaskDetail(nodes);
    return labels;
  };
  assert.deepEqual(labelsIn('把评审材料发给评委'), ['改期', '暂停', '取消', '删除'], '单次安排：改期/暂停/取消/删除');
  assert.deepEqual(labelsIn('每周整理未回复邮件'), ['恢复', '取消', '删除'], '周期安排暂停后：恢复/取消/删除，没有改期');
  assert.deepEqual(labelsIn('整理旧提案'), ['删除'], '已取消的安排：只剩删除（记录不会自己离开列表）');
  assert.deepEqual(labelsIn('交季度回顾'), ['删除'], '已完成的安排：同样只剩删除');
  /* 已取消/已完成的行首勾选照实按不动（不是画成灰的可点开关）。 */
  nodes = await openTasks();
  assert.equal(checkIn(taskRowOf(nodes, '整理旧提案')).props.disabled, true, '已取消的安排没有可切换的在跑状态');
  /* D2：勾选框不许自称「完成」，宿主状态只作为「为什么按不动」的原因出现。 */
  const cancelledLabel = checkIn(taskRowOf(nodes, '整理旧提案')).props['aria-label'];
  assert.ok(cancelledLabel.includes('这条不能勾选'), '按不动要说清：' + cancelledLabel);
  assert.ok(cancelledLabel.includes('宿主状态是'), '宿主状态当原因引用：' + cancelledLabel);
  assert.ok(!cancelledLabel.includes('没有可切换的在跑状态'), '旧措辞已废');
  assert.equal(checkIn(taskRowOf(nodes, '把评审材料发给评委')).props.disabled, false, '在跑的能暂停');
  /* 不摆 disabled 的按钮：不支持的就不渲染，不是渲染成灰的。
     已取消的那条不是「没有动作」——它有且只有删除，改期/暂停/恢复一个都不许出现。 */
  nodes = openTaskDetail(nodes, '整理旧提案');
  const cancelledActions = taskActions(nodes).map(textOf);
  assert.deepEqual(cancelledActions, ['删除'], '已取消的详情只该有「删除」：' + cancelledActions.join('/'));
  for (const gone of ['改期', '暂停', '恢复', '取消']) {
    assert.equal(cancelledActions.includes(gone), false, '已取消的行不该出现「' + gone + '」');
  }
  delete fakeWindow.fetch;
});

test('任务页：暂停 → POST {action,id,expectedVersion}，成功后重新读一次 state', async () => {
  reset();
  const asked = stubScheduleApi();
  let nodes = await openTasks();
  nodes = openTaskDetail(nodes, '把评审材料发给评委');
  click(taskActions(nodes).find((node) => textOf(node) === '暂停'));
  const next = await repaintTasks();
  const post = postOf(asked);
  assert.ok(post, '暂停要发 POST');
  assert.deepEqual(JSON.parse(post.init.body), { action: 'pause', id: 'sch_review', expectedVersion: 3 });
  assert.equal(asked.filter((entry) => entry.url === '/dsh-assistant/api/state').length, 2, '成功后要重新读');
  assert.ok(whole(next).includes('暂停已提交：把评审材料发给评委'), '成功后要说清提交了什么');
  delete fakeWindow.fetch;
});

test('任务页：动作失败不吞 code/message，落在那一行上并重新读', async () => {
  reset();
  const asked = stubScheduleApi({
    actionStatus: 409,
    action: { ok: false, code: 'version_conflict', message: '记录版本是 4，命令期望 3' },
  });
  let nodes = await openTasks();
  nodes = openTaskDetail(nodes, '把评审材料发给评委');
  click(taskActions(nodes).find((node) => textOf(node) === '暂停'));
  const next = await repaintTasks();
  assert.equal(postOf(asked) !== undefined, true, '失败也发出去了');
  assert.ok(whole(next).includes('version_conflict'), '要显示 code');
  assert.ok(whole(next).includes('记录版本是 4，命令期望 3'), '要显示 message');
  assert.ok(textOf(taskDetail(next)).includes('操作没成功'), '错误落在那张详情卡上');
  assert.equal(withClass(taskDetail(next), 'det-note')[0].props['data-tone'], 'danger', '失败条用危险色');
  assert.equal(whole(next).includes('暂停已提交'), false, '失败不能说成功');
  delete fakeWindow.fetch;
});

test('任务页：删除要两步——第一次点只改文案不发请求，第二次才 POST {action:remove}（切走会复位）', async () => {
  reset();
  const asked = stubScheduleApi();
  let nodes = await openTasks();
  nodes = openTaskDetail(nodes, '整理旧提案');
  const posts = () => asked.filter((entry) => entry.url === '/dsh-assistant/api/schedules');
  const removeOf = (list) => flattenTree(list).find((node) => textOf(node) === '删除');
  assert.ok(removeOf(nodes), '已取消的行要有「删除」键');
  click(removeOf(nodes));
  nodes = paint(tasksView());
  assert.equal(posts().length, 0, '第一次点只是「举枪」：不许发请求（误点不能删数据）');
  const armed = flattenTree(nodes).find((node) => node.props?.['data-remove-armed'] === 'true');
  assert.ok(armed, '第一次点之后要有「已经按过一次」的样子（data-remove-armed）');
  assert.equal(textOf(armed), '确认删除', '文案要变成「确认删除」');
  assert.equal(classed(armed, 'btn--danger'), true, '确认态用危险色，别让人当普通按钮再点');
  assert.equal(posts().length, 0, '改文案这一步也不许顺手发请求');
  /* 复位：切走再回来，键又回到「删除」——举了枪走开就算放弃。 */
  nodes = closeTaskDetail(nodes);
  nodes = openTaskDetail(nodes, '整理旧提案');
  assert.equal(flattenTree(nodes).some((node) => node.props?.['data-remove-armed'] === 'true'), false, '切走要复位');
  assert.ok(removeOf(nodes), '回来后还是「删除」');
  click(removeOf(nodes));
  nodes = paint(tasksView());
  click(flattenTree(nodes).find((node) => node.props?.['data-remove-armed'] === 'true'));
  await repaintTasks();
  const post = postOf(asked);
  assert.ok(post, '第二次点才发请求');
  assert.deepEqual(JSON.parse(post.init.body), { action: 'remove', id: 'sch_old', expectedVersion: 1 },
    '删除的 body 与 pause/cancel 同形，带 expectedVersion（版本不符要能被宿主拦下）');
  delete fakeWindow.fetch;
});

test('任务页：删除成功后列表刷新、详情回列表（不留在一条已经不存在的记录上）', async () => {
  reset();
  const asked = stubScheduleApi({
    action: { ok: true, deleted: true, id: 'sch_old' },
    /* 删完再读 /state：这条真的不在了。 */
    stateAfter: {
      ok: true,
      adapter: 'memory',
      schedules: SCHEDULE_STATE.schedules.filter((item) => item.id !== 'sch_old'),
    },
  });
  let nodes = await openTasks();
  nodes = openTaskDetail(nodes, '整理旧提案');
  click(flattenTree(nodes).find((node) => textOf(node) === '删除'));
  nodes = paint(tasksView());
  click(flattenTree(nodes).find((node) => node.props?.['data-remove-armed'] === 'true'));
  const next = await repaintTasks();
  assert.equal(asked.filter((entry) => entry.url === '/dsh-assistant/api/state').length, 2, '删完要重新读一次');
  assert.equal(withClass(taskDetail(next), 'det-top').length, 0, '删完要回到列表，不留在已经不存在的记录上');
  assert.equal(taskRows(next).some((row) => textOf(row).includes('整理旧提案')), false, '刷新后这条从列表消失');
  assert.ok(whole(next).includes('已删除：整理旧提案'), '要说清删了哪一条');
  delete fakeWindow.fetch;
});

test('任务页：删除失败（version_conflict）走 errors 通道，不假装成功、也不把行藏起来', async () => {
  reset();
  const asked = stubScheduleApi({
    actionStatus: 409,
    action: { ok: false, code: 'version_conflict', message: '记录版本是 4，命令期望 1' },
  });
  let nodes = await openTasks();
  nodes = openTaskDetail(nodes, '整理旧提案');
  click(flattenTree(nodes).find((node) => textOf(node) === '删除'));
  nodes = paint(tasksView());
  click(flattenTree(nodes).find((node) => node.props?.['data-remove-armed'] === 'true'));
  const next = await repaintTasks();
  assert.equal(postOf(asked) !== undefined, true, '失败也是真发出去了');
  assert.ok(textOf(taskDetail(next)).includes('version_conflict'), '要显示 code');
  assert.ok(textOf(taskDetail(next)).includes('记录版本是 4，命令期望 1'), '要显示原因');
  assert.equal(withClass(taskDetail(next), 'det-note')[0].props['data-tone'], 'danger', '失败条用危险色');
  assert.equal(whole(next).includes('已删除'), false, '失败不能说删除成功');
  assert.equal(taskRows(next).some((row) => textOf(row).includes('整理旧提案')), true, '失败不能把记录从列表里抹掉');
  assert.equal(withClass(taskDetail(next), 'det-top').length, 1, '失败还留在详情里，让人看清原因');
  delete fakeWindow.fetch;
});

test('任务页：回包说「已经不在了」照实说，不冒充刚删掉', async () => {
  reset();
  stubScheduleApi({
    action: { ok: true, deleted: false, id: 'sch_old' },
    stateAfter: {
      ok: true,
      adapter: 'memory',
      schedules: SCHEDULE_STATE.schedules.filter((item) => item.id !== 'sch_old'),
    },
  });
  let nodes = await openTasks();
  nodes = openTaskDetail(nodes, '整理旧提案');
  click(flattenTree(nodes).find((node) => textOf(node) === '删除'));
  nodes = paint(tasksView());
  click(flattenTree(nodes).find((node) => node.props?.['data-remove-armed'] === 'true'));
  const next = await repaintTasks();
  assert.ok(whole(next).includes('已经不在了'), '幂等成功要说「已经不在了」：' + whole(next).slice(0, 120));
  assert.equal(whole(next).includes('已删除：'), false, '不是刚删掉的，就别冒充');
  delete fakeWindow.fetch;
});
test('任务页：列表里直接勾选失败也要看得见，不许吞成「什么都没发生」', async () => {
  reset();
  stubScheduleApi({
    actionStatus: 409,
    action: { ok: false, code: 'version_conflict', message: '记录版本是 4，命令期望 3' },
  });
  let nodes = await openTasks();
  const check = checkIn(taskRowOf(nodes, '把评审材料发给评委'));
  click(check);
  const next = await repaintTasks();
  const listStack = next.find((node) => node.props?.id === 'task-list-view');
  const message = flattenTree(listStack).find((node) => node.props?.['data-tone'] === 'bad');
  assert.ok(message, '列表态失败要在列表里说一句，不能只在详情卡里');
  assert.ok(textOf(message).includes('version_conflict'), '要显示 code：' + textOf(message));
  assert.ok(textOf(message).includes('记录版本是 4，命令期望 3'), '要显示原因');
  assert.ok(textOf(message).includes('把评审材料发给评委'), '要说清是哪一条');
  delete fakeWindow.fetch;
});

test('任务页：焦点在内层按钮上按 Enter，不会顺带翻开详情（双层点击的键盘路径）', async () => {
  reset();
  stubScheduleApi();
  let nodes = await openTasks();
  const row = taskRowOf(nodes, '把评审材料发给评委');
  const check = checkIn(row);
  let prevented = 0;
  const key = (target) => row.props.onKeyDown({
    key: 'Enter', target, currentTarget: row, preventDefault: () => { prevented += 1; },
  });
  key(check);
  nodes = paint(tasksView());
  assert.equal(withClass(nodes, 'det-card').length, 0, '内层按钮的 Enter 不该开详情');
  assert.equal(prevented, 0, '行也不该吃掉内层按钮的默认行为');
  key(row);
  nodes = paint(tasksView());
  assert.equal(withClass(nodes, 'det-card').length, 1, '行自己聚焦时 Enter 才开详情');
});

test('任务页：有数据时空态整块藏起来，清除筛选键不出现', async () => {
  reset();
  stubScheduleApi();
  const nodes = await openTasks();
  assert.equal(taskRows(nodes).length > 0, true, '前提：有行');
  const empty = flattenTree(nodes.find((node) => node.props?.id === 'task-empty'))[0];
  assert.equal(empty.props.hidden, true, '有行时空态要 hidden');
  assert.equal(
    flattenTree(nodes.find((node) => node.props?.id === 'task-empty')).some((node) => node.props?.id === 'btn-task-reset'),
    false,
    '没筛空就不该有「清除筛选」',
  );
  /* `hidden` 要真的隐藏：皮肤里 .dl .empty-state{display:grid} 会盖掉它，必须有同权重补丁。 */
  assert.ok(source.includes('.dl .empty-state[hidden]{display:none}'), '缺 .empty-state[hidden] 的显示补丁（假空态会一直挂着）');
  delete fakeWindow.fetch;
});

test('任务页：改期走 upsert，带上原字段与新的 at；周期安排没有改期按钮', async () => {
  reset();
  const asked = stubScheduleApi();
  let nodes = await openTasks();
  nodes = openTaskDetail(nodes, '把评审材料发给评委');
  click(taskActions(nodes).find((node) => textOf(node) === '改期'));
  nodes = paint(tasksView());
  const input = taskDetail(nodes).find((node) => node.type === 'input' && node.props?.type === 'datetime-local');
  assert.ok(input, '改期要能填时间');
  assert.equal(input.props.value, mod.internals.localInputValue('2099-12-28T01:30:00.000Z'), '初值是原来的下一次时间');
  input.props.onChange({ target: { value: '2026-12-01T10:00' } });
  nodes = paint(tasksView());
  click(taskDetail(nodes).find((node) => textOf(node) === '确认改期'));
  await repaintTasks();
  const body = JSON.parse(postOf(asked).init.body);
  assert.equal(body.action, 'upsert');
  assert.equal(body.input.id, 'sch_review');
  assert.equal(body.input.expectedVersion, 3);
  assert.equal(body.input.kind, 'reminder');
  assert.equal(body.input.title, '把评审材料发给评委');
  assert.equal(body.input.instruction, '提醒我把评审材料发给评委');
  assert.equal(body.input.timeZone, 'Asia/Shanghai');
  assert.deepEqual(body.input.rule, { type: 'at', at: new Date('2026-12-01T10:00').toISOString() });
  assert.equal(body.input.goalId, 'goal_review');
  assert.equal('adapter' in body.input, false, 'memory 适配器没有 sessionId 就不带 adapter');
  delete fakeWindow.fetch;
});

test('任务页：时间没填完整时只报错，不发 POST', async () => {
  reset();
  const asked = stubScheduleApi();
  let nodes = await openTasks();
  nodes = openTaskDetail(nodes, '把评审材料发给评委');
  click(taskActions(nodes).find((node) => textOf(node) === '改期'));
  nodes = paint(tasksView());
  const input = taskDetail(nodes).find((node) => node.type === 'input' && node.props?.type === 'datetime-local');
  input.props.onChange({ target: { value: '' } });
  nodes = paint(tasksView());
  click(taskDetail(nodes).find((node) => textOf(node) === '确认改期'));
  nodes = paint(tasksView());
  assert.equal(postOf(asked), undefined, '时间不完整不许派动作');
  assert.ok(textOf(taskDetail(nodes)).includes('时间没填完整'));
  delete fakeWindow.fetch;
});

test('任务页的纯函数：投影白名单、状态矩阵、命令体与契约不符按失败算', () => {
  const rows = mod.internals.scheduleRowsOf(SCHEDULE_STATE);
  assert.equal(rows.length, 6);
  assert.equal(rows[0].status, 'active');
  assert.equal(rows[2].status, 'cancelled');
  assert.equal(rows[4].missedSlot, '', '没被标错过的记录不带槽位');
  assert.equal(rows[5].missedSlot, '2026-11-20T10:00:00.000Z', 'missedSlot 进投影，页面不许从 status 猜');
  assert.equal(rows[0].goalId, 'goal_review');
  assert.equal(rows[0].sessionId, '');
  assert.equal(mod.internals.scheduleRowsOf({ ok: true }), null, '没有 schedules 数组是契约不符，不是空');
  assert.equal(mod.internals.scheduleRowsOf({ ok: true, schedules: {} }), null);

  const active = rows[0];
  assert.deepEqual(mod.internals.scheduleActionsOf(active), ['reschedule', 'pause', 'cancel', 'remove'], '在跑的单次安排：改期/暂停/取消/删除（删除是唯一能真移走的）');
  assert.deepEqual(mod.internals.scheduleActionsOf(rows[1]), ['resume', 'cancel', 'remove'], '暂停中：恢复/取消/删除');
  assert.deepEqual(mod.internals.scheduleActionsOf(rows[2]), ['remove'], '已取消：状态动不了，但有且只有删除（记录的出口）');
  assert.deepEqual(mod.internals.scheduleActionsOf(rows[3]), ['remove'], '已完成：同样只给删除');
  assert.deepEqual(mod.internals.scheduleActionsOf({ ...active, status: 'unknown' }), ['remove'], '未知状态也给删除：删不掉是死路');
  assert.deepEqual(mod.internals.scheduleActionsOf({ ...active, status: 'active', missedSlot: '2026-11-20T10:00:00.000Z', nextRunAt: '' }), ['remove'], '已错过：状态动不了，出口仍是删除');

  /* 周期规则不给改期：下一次由规则决定，改周期是另一件事。 */
  const periodic = { ...rows[0], rule: { type: 'weekly', weekdays: [1], time: '09:00:00' } };
  assert.deepEqual(mod.internals.scheduleActionsOf(periodic), ['pause', 'cancel', 'remove']);

  /* DSH 适配器的记录要把 sessionId 带回 upsert，否则宿主会拒。 */
  const dshRow = { ...rows[0], sessionId: 'ses_42', rule: { type: 'at', at: '2026-12-01T02:00:00.000Z' } };
  const command = mod.internals.scheduleCommand(dshRow, 'reschedule', '2026-12-02T02:00:00.000Z');
  assert.deepEqual(command.body.input.adapter, { sessionId: 'ses_42' });
  assert.deepEqual(mod.internals.scheduleCommand(dshRow, 'resume', '2026-12-02T02:00:00.000Z').body, {
    action: 'resume', id: 'sch_review', expectedVersion: 3, at: '2026-12-02T02:00:00.000Z',
  });
  assert.equal(mod.internals.scheduleCommand(dshRow, 'reschedule', ''), null, '没有 at 就不派改期');
  assert.deepEqual(mod.internals.scheduleCommand(dshRow, 'cancel').body, {
    action: 'cancel', id: 'sch_review', expectedVersion: 3,
  });
  /* 删除与 pause/cancel 同形：body 里只有 action/id/expectedVersion，不多带东西。 */
  assert.deepEqual(mod.internals.scheduleCommand(dshRow, 'remove').body, {
    action: 'remove', id: 'sch_review', expectedVersion: 3,
  });
  assert.deepEqual(mod.internals.scheduleActionsOf(null), [], '空态不发明动作');
  assert.deepEqual(mod.internals.scheduleActionsOf({ ...active, id: '' }), [], '没有 id 就发不出命令，一个按钮都不摆');

  assert.equal(mod.internals.isoFromLocalInput(''), '');
  assert.equal(mod.internals.isoFromLocalInput('不是时间'), '');
  assert.equal(mod.internals.isoFromLocalInput('2026-12-01T10:00'), new Date('2026-12-01T10:00').toISOString());
  assert.equal(mod.internals.localInputValue(''), '');
});

test('任务页骨架：stage-bar + 两个 pane-stack + 表格容器', async () => {
  reset();
  stubScheduleApi();
  paint(tasksView()); runEffects(); await settle();
  const nodes = paint(tasksView());
  assert.ok(withClass(nodes, 'pane').find((node) => node.props.id === 'task-pane'), '缺 .pane#task-pane');
  const stacks = withClass(nodes, 'pane-stack');
  assert.deepEqual(stacks.map((node) => node.props.id), ['task-list-view', 'task-detail-view']);
  assert.equal(stacks[1].props.hidden, true, '详情栈默认 hidden');
  assert.equal(withClass(nodes, 'tbl-wrap').length, 1, '表格要包在 .tbl-wrap 里');
  assert.equal(withClass(nodes, 'tbl').length, 1, '缺 table.tbl');
  assert.ok(nodes.some((node) => node.props?.id === 'task-summary'), '缺 stage-bar 摘要');
  assert.equal(byHook(nodes, 'sec').length, 1, '任务列表一个 sec-group');
});

test('任务表行：行首 inline-check 发 pause，点行开详情，点内层按钮不连带', async () => {
  reset();
  const asked = stubScheduleApi();
  paint(tasksView()); runEffects(); await settle();
  let nodes = paint(tasksView());
  const rows = byHook(nodes, 'task-row');
  assert.equal(rows.length, 6, 'SCHEDULE_STATE 的六条各一行');
  /* 默认「按到期」升序：2020 那张已到期的最先。断言的命令体属于 2099 那条，按标题取行。 */
  const target = rows.find((node) => textOf(node).includes('把评审材料发给评委'));
  assert.ok(target, '缺「把评审材料发给评委」这一行');
  assert.ok(flattenTree(target).some((node) => node.type === 'td'), '行里要有 td');
  assert.ok(taskTitleOf(target), '标题是可点的 .task-row-btn');
  const check = checkIn(target);
  assert.ok(check, '缺行首 .inline-check');
  assert.equal(check.props['aria-checked'], 'true', '在跑的一条要勾上');
  assert.equal(check.props['aria-label'], '暂停「把评审材料发给评委」', '可访问名按当前状态给');
  let stopped = false;
  check.props.onClick({ stopPropagation: () => { stopped = true; } });
  assert.equal(stopped, true, '勾选必须 stopPropagation，不能连带开详情');
  await repaintTasks();
  nodes = paint(tasksView());
  assert.equal(withClass(nodes, 'pane-stack')[1].props.hidden, true, '勾选不该打开详情');
  assert.deepEqual(JSON.parse(postOf(asked).init.body), { action: 'pause', id: 'sch_review', expectedVersion: 3 });
  /* 暂停中的那条：勾选框是空心的，按下去发 resume（D2：勾选只表达在跑/已暂停）。 */
  const paused = checkIn(taskRowOf(nodes, '每周整理未回复邮件'));
  assert.equal(paused.props['aria-checked'], 'false', '已暂停的不勾');
  assert.equal(paused.props['aria-label'], '恢复「每周整理未回复邮件」');
  click(byHook(nodes, 'task-row')[0]);
  nodes = paint(tasksView());
  assert.equal(withClass(nodes, 'pane-stack')[1].props.hidden, false, '点行打开详情');
  delete fakeWindow.fetch;
});

test('任务表行：点标题只开详情一次，行与标题的点击不打架', async () => {
  reset();
  stubScheduleApi();
  let nodes = await openTasks();
  const row = taskRowOf(nodes, '把评审材料发给评委');
  click(taskTitleOf(row));
  nodes = paint(tasksView());
  assert.equal(withClass(nodes, 'pane-stack')[1].props.hidden, false, '点标题打开详情');
  assert.equal(withClass(nodes, 'det-card').length, 1, '只开一张卡，不叠两张');
  const back = flattenTree(withClass(nodes, 'det-top')[0]).find((node) => textOf(node) === '← 任务');
  assert.ok(back, '详情要有返回键');
  click(back);
  nodes = paint(tasksView());
  assert.equal(withClass(nodes, 'pane-stack')[1].props.hidden, true, '返回键回列表');
  delete fakeWindow.fetch;
});

test('任务排序与筛选：按到期/按状态可切，只看在跑不改行数真相', () => {
  const { scheduleRowsOf, scheduleStateOf, sortRows, dueTodayOf } = mod.internals;
  const rows = scheduleRowsOf(SCHEDULE_STATE);
  assert.equal(scheduleStateOf(sortRows(rows, 'state')[0]), 'scheduled', '按状态把在跑的排前面');
  /* 本地时间构造，不依赖跑测试的时区：2099-12-28 09:00 本地 */
  assert.equal(dueTodayOf(rows, new Date(2099, 11, 28, 9, 0, 0).getTime()), 1, '同一天算今天到期');
  assert.equal(dueTodayOf(rows, new Date(2099, 11, 27, 9, 0, 0).getTime()), 0, '不是今天就不算今天到期');
  /* 两种排序都不改宿主给的原数组：真相只有一份。 */
  const before = rows.map((row) => row.id);
  sortRows(rows, 'due');
  sortRows(rows, 'state');
  assert.deepEqual(rows.map((row) => row.id), before, '排序不改原数组');
  /* 按到期：升序，没有下次时间的垫底（取消/完成的记录都排在这些之后）。 */
  assert.deepEqual(sortRows(rows, 'due').map((row) => row.id),
    ['sch_overdue', 'sch_review', 'sch_mail', 'sch_old', 'sch_done', 'sch_missed'], '按到期升序，空值垫底');
});

test('任务页：排序键与「只看在跑」改列表，页头计数始终报真相', async () => {
  reset();
  stubScheduleApi();
  let nodes = await openTasks();
  const key = (id) => nodes.find((node) => node.props?.id === id);
  assert.equal(textOf(key('btn-task-sort')), '按到期', '默认按到期');
  assert.equal(key('btn-task-sort').props['aria-pressed'], 'true');
  assert.equal(key('btn-task-mine').props['aria-pressed'], 'false');
  assert.ok(textOf(taskRows(nodes)[0]).includes('交水电费'), '按到期时最已到期的排最前');

  click(key('btn-task-sort'));
  nodes = paint(tasksView());
  assert.equal(textOf(key('btn-task-sort')), '按状态');
  assert.equal(key('btn-task-sort').props['aria-pressed'], 'false', '按下后「按到期」不再是当前模式');
  assert.equal(textOf(key('task-list-meta')), '6 条 · 按状态');
  assert.ok(textOf(taskRows(nodes)[0]).includes('把评审材料发给评委'), '按状态时在跑的第一条先在');

  click(key('btn-task-mine'));
  nodes = paint(tasksView());
  assert.equal(key('btn-task-mine').props['aria-pressed'], 'true');
  assert.equal(taskRows(nodes).length, 2, '只剩在跑与已到期未投递的两条');
  assert.equal(textOf(key('task-list-meta')), '2 条 · 按状态 · 只看在跑');
  assert.equal(textOf(key('task-summary')), '任务 · 6 条在列', '计数报宿主给的真相，不跟着筛选缩水');
  delete fakeWindow.fetch;
});

test('任务详情：有互跳通道时关联目标是真链接，没有时退成纯文本', async () => {
  reset();
  stubScheduleApi();
  const opened = [];
  const WithGoal = () => mod.internals.TasksView({ onOpenGoal: (id) => opened.push(id), onOpenTrace() {}, onAsk() {} });
  paint(WithGoal); runEffects(); await settle();
  let nodes = paint(WithGoal);
  nodes = openTaskDetail(nodes, '把评审材料发给评委', WithGoal);
  const link = taskDetail(nodes).find((node) => node.props?.className === 'linkish');
  assert.ok(link, '有 onOpenGoal 才画链接');
  click(link);
  assert.deepEqual(opened, ['goal_review'], '点一次跳到那个目标');

  /* 没有通道：同一段文字仍在，但不再是按钮——画一个点了没反应的键就是骗人。 */
  reset();
  stubScheduleApi();
  const Bare = () => mod.internals.TasksView({ onOpenTrace() {}, onAsk() {} });
  paint(Bare); runEffects(); await settle();
  nodes = paint(Bare);
  nodes = openTaskDetail(nodes, '把评审材料发给评委', Bare);
  assert.equal(taskDetail(nodes).some((node) => node.props?.className === 'linkish'), false, '没有通道就不画链接');
  assert.ok(textOf(taskDetail(nodes)).includes('关联目标：'), '没有通道也照样说明这条挂在哪个目标上');
});

test('任务页：筛完为空与真的一条都没有，两句话不互相冒充', async () => {
  /* 只剩下已取消的记录：一条都没在跑，筛完为空。 */
  reset();
  stubScheduleApi({ state: { ok: true, adapter: 'memory', schedules: [SCHEDULE_STATE.schedules[2]] } });
  let nodes = await openTasks();
  click(nodes.find((node) => node.props?.id === 'btn-task-mine'));
  nodes = paint(tasksView());
  const empty = flattenTree(nodes.find((node) => node.props?.id === 'task-empty'));
  assert.equal(empty[0].props.hidden, false, '筛完为空要把空态摆出来');
  assert.ok(textOf(empty).includes('当前筛选下没有任务'), '说清是筛选筛没的');
  assert.ok(textOf(empty).includes('再点一次取消筛选'), '顺手给出路');
  assert.equal(taskRows(nodes).length, 0);
  assert.equal(withClass(nodes, 'tbl').length, 1, '表头还在，列名不跟着消失');
  /* 出路要能真按：母版的「清除筛选」是按钮，不是一句「你再点一次吧」。 */
  const resetKey = empty.find((node) => node.props?.id === 'btn-task-reset');
  assert.ok(resetKey, '筛空时要给「清除筛选」按钮');
  click(resetKey);
  nodes = paint(tasksView());
  assert.equal(nodes.find((node) => node.props?.id === 'btn-task-mine').props['aria-pressed'], 'false', '筛选确实关掉了');
  assert.equal(taskRows(nodes).length, 1, '清掉筛选后那条已取消的安排回到列表');
  delete fakeWindow.fetch;
});

test('任务详情：三节 + 投递原词，ticketId 非空才给去工作页', async () => {
  reset();
  stubScheduleApi({ state: { ok: true, adapter: 'memory', schedules: [
    { ...SCHEDULE_STATE.schedules[0], lastRun: { at: '2026-11-24T01:00:00.000Z', ticketId: 'tkt_3', outcome: '提醒发了但没回执' },
      delivery: { path: 'dsh', status: 'blocked', reason: 'orchestrator_unavailable', at: '2026-11-24T01:00:00.000Z' } },
  ] } });
  paint(tasksView()); runEffects(); await settle();
  let nodes = paint(tasksView());
  click(byHook(nodes, 'task-row')[0]); nodes = paint(tasksView());
  assert.deepEqual(withClass(nodes, 'det-sec-title').map(textOf), ['从哪来', '卡在哪', '她做过的']);
  assert.ok(textOf(nodes).includes('orchestrator_unavailable'), '投递失败原因要原词');
  assert.ok(withClass(nodes, 'quote')[0], '从哪来用 .quote');
  assert.ok(withClass(nodes, 'kv')[0], '卡在哪用 dl.kv');
  assert.ok(nodes.some((node) => textOf(node) === '去工作页'), 'ticketId 非空要有去工作页');
  delete fakeWindow.fetch;
});

test('任务详情：没跑出工单就不给「去工作页」，目标为空时按不动并写清原因', async () => {
  /* 跑出过工单，但这张工单没有关联目标：键保留、按不动、title 说清为什么。 */
  reset();
  stubScheduleApi({ state: { ok: true, adapter: 'memory', schedules: [
    { ...SCHEDULE_STATE.schedules[0], goalId: '',
      lastRun: { at: '2026-11-24T01:00:00.000Z', ticketId: 'tkt_3', outcome: '' } },
  ] } });
  let nodes = await openTasks();
  click(byHook(nodes, 'task-row')[0]);
  nodes = paint(tasksView());
  const primary = taskPrimary(nodes);
  assert.ok(primary, '有工单号就要给去工作页');
  assert.equal(primary.props.disabled, true, '目标为空时按不动');
  assert.equal(primary.props.title, '这张工单没有关联目标，工作页只到目标层');
  /* 没跑过：没有工单号，就没有这个键（不摆一个点了没用的）。 */
  reset();
  stubScheduleApi({ state: { ok: true, adapter: 'memory', schedules: [SCHEDULE_STATE.schedules[0]] } });
  nodes = await openTasks();
  click(byHook(nodes, 'task-row')[0]);
  nodes = paint(tasksView());
  assert.equal(taskPrimary(nodes), undefined, '没跑过就没有去工作页');
  assert.deepEqual(withClass(nodes, 'det-sec-title').map(textOf), ['从哪来', '卡在哪', '她做过的'], '三节照旧');
  delete fakeWindow.fetch;
});

test('scheduleRowsOf 补三个契约字段：lastRun / createdAt / delivery', () => {
  const rows = mod.internals.scheduleRowsOf({ schedules: [{
    id: 'sch_x', version: 1, title: 't', status: 'active',
    createdAt: '2026-11-20T01:00:00.000Z',
    lastRun: { at: '2026-11-24T01:00:00.000Z', ticketId: 'tkt_3', outcome: '成了' },
    delivery: { path: 'dsh', status: 'blocked', reason: 'orchestrator_unavailable', at: '2026-11-24T01:00:00.000Z' },
  }] });
  assert.equal(rows[0].lastRun.ticketId, 'tkt_3');
  assert.equal(rows[0].createdAt, '2026-11-20T01:00:00.000Z');
  assert.deepEqual(rows[0].delivery, { path: 'dsh', status: 'blocked', reason: 'orchestrator_unavailable' });
  const bare = mod.internals.scheduleRowsOf({ schedules: [{ id: 'sch_y', title: 'u', status: 'active' }] })[0];
  assert.equal(bare.lastRun, null, '没给就是 null，不编空对象');
  assert.deepEqual(bare.delivery, { path: '', status: '', reason: '' });
});

test('任务页：assistCall 在没连上宿主时回 no_host，不抛异常', async () => {
  reset();
  delete fakeWindow.fetch;
  const result = await mod.internals.assistCall('/state');
  assert.deepEqual(result.ok, false);
  assert.equal(result.code, 'no_host');
  assert.equal(result.status, 0);
});


/* ── 工作页：目标列表、成功条件闸门、动作与「工作 ↔ 任务」互跳 ─────────────── */

/* 宿主 `/state`：一份带目标的投影。`goals` 形状照契约 §5 的 GoalRecord；
   两条安排仍用上面那份 `SCHEDULE_STATE.schedules`（sch_review 的 goalId 指向 goal_review）。 */
const GOAL_STATE = {
  ok: true,
  adapter: 'memory',
  schedules: SCHEDULE_STATE.schedules,
  goals: [
    {
      id: 'goal_review', version: 4,
      statement: '这个季度把评审流程跑顺',
      successCriteria: ['每周五出一份评审摘要', '两次评审都有回执'],
      dueAt: '2026-12-31T15:59:00.000Z',
      nextCheckAt: '2026-11-27T01:00:00.000Z',
      status: 'active',
      progress: [
        { at: '2026-11-20T02:00:00.000Z', note: '整理出评审清单模板' },
        { at: '2026-11-24T03:10:00.000Z', note: '第一次评审跑通', ticketId: 'tkt_1', artifactRef: 'reports/review-1.md' },
      ],
      lastRun: { at: '2026-11-24T03:10:00.000Z', ticketId: 'tkt_1', outcome: '评审会开完，回执缺一份' },
      scheduleIds: ['sch_review'],
      createdAt: '2026-11-18T00:00:00.000Z', updatedAt: '2026-11-24T03:10:00.000Z',
    },
    {
      id: 'goal_done', version: 9,
      statement: '把年度回顾写完',
      successCriteria: ['初稿交出去'],
      status: 'done',
      progress: [{ at: '2026-11-10T00:00:00.000Z', note: '初稿发了', ticketId: 'tkt_0' }],
      lastRun: null, scheduleIds: [], dueAt: '', nextCheckAt: '',
      createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-10T00:00:00.000Z',
    },
    {
      id: 'goal_paused', version: 2,
      statement: '把周报自动化',
      successCriteria: ['连续两周自动出周报'],
      status: 'paused',
      progress: [], lastRun: null, scheduleIds: [], dueAt: '', nextCheckAt: '',
      createdAt: '2026-11-05T00:00:00.000Z', updatedAt: '2026-11-06T00:00:00.000Z',
    },
    {
      id: 'goal_blocked', version: 1,
      statement: '迁移旧笔记',
      successCriteria: [],
      status: 'blocked',
      blockedReason: '等旧盘接上',
      progress: [], lastRun: null, scheduleIds: [], dueAt: '', nextCheckAt: '',
      createdAt: '2026-11-02T00:00:00.000Z', updatedAt: '2026-11-03T00:00:00.000Z',
    },
    {
      id: 'goal_resumed', version: 6,
      statement: '把旧笔记迁到新盘',
      successCriteria: ['迁移脚本跑过一遍'],
      status: 'active',
      blockedReason: '等旧盘接上',
      progress: [], lastRun: null, scheduleIds: [], dueAt: '', nextCheckAt: '',
      createdAt: '2026-11-02T00:00:00.000Z', updatedAt: '2026-11-04T00:00:00.000Z',
    },
  ],
  whispers: [],
};

/** 只挂 `/state` 与 `/goals` 两条；返回按顺序记下的请求。 */
function stubWorkApi(options = {}) {
  const asked = [];
  fakeWindow.fetch = async (url, init) => {
    asked.push({ url, init });
    if (url === '/dsh-assistant/api/state') {
      return httpReply(options.stateStatus === undefined ? 200 : options.stateStatus,
        options.state === undefined ? GOAL_STATE : options.state);
    }
    if (url === '/dsh-assistant/api/goals' && init !== undefined && init.method === 'POST') {
      /* `action` 是 S5 起新用例的习惯写法，`goal` 是老用例的；两者都认，回包同一个。 */
      const action = options.action === undefined
        ? (options.goal === undefined ? { ok: true, goal: { id: 'goal_review' }, version: 5 } : options.goal)
        : options.action;
      return httpReply(options.actionStatus === undefined ? 200 : options.actionStatus, action);
    }
    return httpReply(404, { ok: false, code: 'not_found', message: '未知操作' });
  };
  return asked;
}

const workView = () => mod.internals.WorkView;

/** 挂载工作页：跑一次读取 effect，等它落地，再画。 */
async function openWork() {
  reset();
  paint(workView());
  runEffects();
  await settle();
  return paint(workView());
}

/** 动作后的重绘：动作落地 → 渲染一次以登记刷新 effect → 跑 effect → 等刷新落地 → 画。 */
async function repaintWork() {
  await settle();
  await settle();
  paint(workView());
  runEffects();
  await settle();
  await settle();
  return paint(workView());
}

/* S5 起目标行是母版 `.crow`，行标识走 `data-dl="goal-row"` 钩子（换皮肤不用跟着改）。 */
const goalItems = (nodes) => byHook(nodes, 'goal-row');
const goalOf = (nodes, text) => goalItems(nodes).find((node) => textOf(node).includes(text));
/* 详情卡头的动作段：`secondary` 是状态动作（推进/暂停/恢复），`primary` 是完成，ghost 是返回与追溯。 */
const detailRow = (nodes) => flattenTree(withClass(nodes, 'od-row')[0] ?? []);
const goalActions = (nodes) => detailRow(nodes).filter((node) => node.type === 'button'
  && String(node.props.className ?? '').split(' ').includes('btn--secondary'));
const completeButton = (nodes) => detailRow(nodes).find((node) => node.type === 'button'
  && String(node.props.className ?? '').split(' ').includes('btn--primary'));
const postOfGoals = (asked) => asked.find((entry) => entry.url === '/dsh-assistant/api/goals' && entry.init?.method === 'POST');

test('目标卡是 .crow：状态、到期、进度文本都在，点开进详情', async () => {
  reset();
  stubWorkApi();
  paint(workView()); runEffects(); await settle();
  let nodes = paint(workView());
  const rows = byHook(nodes, 'goal-row');
  assert.equal(rows.length, 5, '五条目标各占一行 .crow');
  const first = flattenTree(rows[0]);
  assert.ok(textOf(first).includes('这个季度把评审流程跑顺'));
  assert.ok(withClass(first, 'crow-meta')[0], '缺 .crow-meta');
  assert.ok(textOf(first).includes('进行中'), '.crow-meta 里要有状态');
  assert.ok(textOf(first).includes('0/2 (0%)'), '.crow-meta 里要有进度文本');
  assert.equal(rows[0].props.role, 'button');
  click(rows[0]);
  nodes = paint(workView());
  const stacks = withClass(nodes, 'pane-stack');
  assert.equal(stacks[0].props.hidden, true, '打开详情时列表让位');
  assert.equal(stacks[1].props.hidden, false, '详情栈出现');
});

/** 目标那一节的面板：三张脸都套在 `.panel#goals-list` 里，按节取再摊平。 */
const goalsPanel = (nodes) => flattenTree(nodes.find((node) => node.props?.id === 'goals-list'));

/** 详情栈里的内容：列表栈还在树里（只是 hidden），整页 text 会把两片混在一起。 */
const workDetail = (nodes) => flattenTree(withClass(nodes, 'pane-stack')
  .find((node) => node.props?.id === 'work-detail-view'));

test('工作页骨架：stage-bar + 两个 pane-stack + 三节', async () => {
  reset();
  stubWorkApi();
  paint(workView()); runEffects(); await settle();
  const nodes = paint(workView());
  assert.ok(withClass(nodes, 'pane').find((node) => node.props.id === 'work-pane'), '缺 .pane#work-pane');
  const stacks = withClass(nodes, 'pane-stack');
  assert.deepEqual(stacks.map((node) => node.props.id), ['work-list-view', 'work-detail-view']);
  assert.equal(stacks[1].props.hidden, true, '详情栈默认 hidden');
  assert.ok(nodes.some((node) => node.props?.id === 'work-summary'), '缺 .stage-bar 摘要');
  assert.equal(byHook(nodes, 'sec').length, 3, '目标 / 工单 / 执行 三节');
  const tickets = flattenTree(nodes.find((node) => node.props?.id === 'tickets-list'));
  const exec = flattenTree(nodes.find((node) => node.props?.id === 'exec-list'));
  assert.ok(textOf(tickets[0]).includes('未接入'), '工单区必须写未接入');
  assert.ok(textOf(exec[0]).includes('未接入'), '执行·回执也要写未接入');
  assert.equal(withClass(nodes, 'empty-state').length >= 2, true);
});

test('工作页：加载中 / 读取失败 / 空目标 三种脸色都不同，不拿空列表冒充失败', async () => {
  reset();
  fakeWindow.fetch = () => new Promise(() => {});
  let nodes = paint(workView());
  const loading = goalsPanel(nodes);
  assert.equal(withClass(loading, 'is-skel').length, 2, '读盘中摆两条骨架');
  assert.equal(withClass(loading, 'empty-state').length, 0, '读取中不许摆空态');
  assert.equal(goalItems(nodes).length, 0);

  reset();
  stubWorkApi({ stateStatus: 500, state: { ok: false, code: 'store_error', message: '目标库读不到' } });
  nodes = await openWork();
  const bad = withClass(goalsPanel(nodes), 'row--lead')[0];
  assert.ok(bad, '读取失败要红');
  assert.ok(textOf(bad).includes('store_error'), '要看见 code，不只一句「失败」');
  assert.ok(textOf(bad).includes('没读到'), '失败要留一枚「没读到」徽标');
  assert.equal(goalItems(nodes).length, 0, '失败不摆空列表');

  reset();
  stubWorkApi({ state: { ok: true, adapter: 'memory', schedules: [], goals: [] } });
  nodes = await openWork();
  const empty = goalsPanel(nodes);
  assert.ok(textOf(empty).includes('还没有目标。你在主会话里说想做成什么事，她拆成目标后会列在这里。'), '空目标要说「还没有目标」并指出从哪来');
  assert.equal(withClass(empty, 'empty-state').length, 1, '空态只有一句，不摆骨架也不摆失败块');
});

test('工作页：`/state` 还没带 goals 时按空处理，缺 schedules 或 goals 形状不对仍算失败', async () => {
  const { goalRowsOf, fetchWorkState } = mod.internals;
  assert.equal(goalRowsOf(null), null);
  assert.deepEqual(goalRowsOf({ schedules: [] }), [], '没有 goals 键 → 空数组');
  assert.equal(goalRowsOf({ goals: {} }), null, 'goals 存在但不是数组 → 契约不符');

  reset();
  stubWorkApi({ state: { ok: true, adapter: 'memory', schedules: [] } });
  let nodes = await openWork();
  assert.ok(textOf(goalsPanel(nodes)).includes('还没有目标'), 'E4 宿主上线前的工作页应安静显示空，而不是报错');

  reset();
  stubWorkApi({ state: { ok: true, adapter: 'memory', goals: [] } });
  nodes = await openWork();
  const missing = withClass(goalsPanel(nodes), 'row--lead')[0];
  assert.ok(missing && textOf(missing).includes('schedules'), '缺 schedules 仍算失败');

  delete fakeWindow.fetch;
  const failed = await fetchWorkState();
  assert.equal(failed.state, 'failed');
  assert.equal(failed.error.code, 'no_host');
});

test('工作页：列表照投影画原话、状态、到期与进度文本，整行可点', async () => {
  reset();
  const asked = stubWorkApi();
  const nodes = await openWork();
  assert.equal(goalItems(nodes).length, 5, '五个目标都列出来');
  const review = goalOf(nodes, '评审流程');
  const text = textOf(review);
  assert.ok(text.includes('这个季度把评审流程跑顺'), '原话');
  assert.ok(text.includes('进行中'), '状态词');
  assert.ok(text.includes('到期 '), '截止要出现在行上');
  assert.ok(text.includes('0/2 (0%)'), '进度文本：宿主没给 satisfied，只按 0 算');
  assert.equal(review.props.role, 'button', '整行是一个按钮');
  assert.ok(review.props['aria-label'].includes('这个季度把评审流程跑顺'), '整行有 aria-label');
  /* `.crow-meta` 内固定顺序：状态徽标 → 到期 → 进度文本（S6/S7 会照这个顺序插）。 */
  assert.deepEqual(withClass(flattenTree(review), 'crow-meta')[0].children
    .map((child) => child.props.className ?? ''), ['badge badge--ok', '', 'crow-meta--strong']);
  assert.ok(textOf(goalOf(nodes, '年度回顾')).includes('没有截止'), '没填就说没有，不摆占位符');
  assert.equal(asked.filter((entry) => entry.url === '/dsh-assistant/api/state').length, 1, '一次读拿全');
});

test('工作页详情：成功条件逐条列、进度时间线、关联安排、下次检查与最近运行都在', async () => {
  reset();
  stubWorkApi();
  const nodes = await openWork();
  click(goalOf(nodes, '评审流程'));
  const detail = paint(workView());
  /* 列表栈还在树里（只是 hidden），详情里的文本断言按栈取，别拿整页凑。 */
  const own = workDetail(detail);
  const text = textOf(own);
  assert.ok(text.includes('成功条件 0/2'));
  assert.deepEqual(withClass(own, 'cond-text').map(textOf), ['每周五出一份评审摘要', '两次评审都有回执']);
  assert.equal(flattenTree(withClass(own, 'tl')[0]).filter((node) => node.type === 'li').length, 2, '进度时间线按条画');
  assert.ok(text.includes('整理出评审清单模板'));
  assert.ok(text.includes('第一次评审跑通'), '时间线要带最近一条');
  assert.ok(text.includes('tkt_1'), '工单引用');
  assert.ok(text.includes('reports/review-1.md'), '最近成果引用取 artifactRef');
  const kv = withClass(own, 'kv');
  assert.equal(kv.length, 1, '关联的安排用 dl.kv');
  assert.deepEqual(flattenTree(kv[0]).filter((node) => node.type === 'dt').map(textOf), ['把评审材料发给评委']);
  assert.equal(flattenTree(kv[0]).filter((node) => node.type === 'dd').length, 1, 'dt/dd 成对');
  assert.ok(text.includes('评审会开完，回执缺一份'), '最近运行的结果');
  assert.ok(text.includes('下次检查：'), '下次检查从列表行挪进详情');
});

test('目标详情的动作：暂停/恢复/推进各发一次 POST，失败写 code 与原因', async () => {
  reset();
  const asked = stubWorkApi({ actionStatus: 409, action: { ok: false, code: 'version_conflict', message: '版本对不上' } });
  paint(workView()); runEffects(); await settle();
  let nodes = paint(workView());
  click(byHook(nodes, 'goal-row')[0]); nodes = paint(workView());
  click(nodes.find((node) => textOf(node) === '暂停'));
  await repaintWork();
  nodes = paint(workView());
  const post = postOfGoals(asked);
  assert.deepEqual(JSON.parse(post.init.body), { action: 'pause', id: 'goal_review', expectedVersion: 4 });
  const note = withClass(nodes, 'det-note')[0];
  assert.ok(note && note.props['data-tone'] === 'danger', '失败要留一条 det-note');
  assert.ok(textOf(note).includes('version_conflict'));
  assert.ok(textOf(note).includes('版本对不上'));
  /* 错误条解释的是刚才那一按：必须排在标题下面、贴着动作段，不许跑到标题上面去。 */
  const flat = flatten(nodes);
  const noteAt = flat.findIndex((node) => node.props?.['data-tone'] === 'danger');
  const titleAt = flat.findIndex((node) => node.props?.className === 'det-title');
  assert.ok(titleAt >= 0 && noteAt > titleAt, '失败条要排在标题之后');
  assert.ok(withClass(nodes, 'kv')[0], '关联的安排用 dl.kv');
  assert.ok(withClass(nodes, 'tl')[0], '进度时间线');
});

test('目标详情：.det-sec-title + ol.rule-list 勾条件，勾满才给完成键', async () => {
  reset();
  stubWorkApi();
  paint(workView()); runEffects(); await settle();
  let nodes = paint(workView());
  click(byHook(nodes, 'goal-row')[0]);
  nodes = paint(workView());
  assert.ok(withClass(nodes, 'det-card')[0], '缺 .det-card');
  const titles = withClass(nodes, 'det-sec-title').map(textOf);
  assert.ok(titles.some((line) => line.includes('成功条件 0/2')), '小标题要带条件数：' + titles.join('|'));
  const conds = withClass(nodes, 'rule-list');
  assert.equal(conds.length, 1, '成功条件用 ol.rule-list');
  const boxes = withClass(nodes, 'cond-btn');
  assert.equal(boxes.length, 2);
  assert.equal(boxes[0].props['aria-checked'], 'false');
  assert.equal(nodes.some((node) => textOf(node) === '完成'), false, '没勾满不给完成键');
  click(boxes[0]); nodes = paint(workView());
  click(withClass(nodes, 'cond-btn')[1]); nodes = paint(workView());
  assert.equal(withClass(nodes, 'cond-btn').map((node) => node.props['aria-checked']).join(''), 'truetrue');
  assert.ok(nodes.some((node) => textOf(node) === '完成'), '勾满才出现完成键');
});

test('目标进度列表与详情同一个分子：勾满后返回列表也说 2/2', async () => {
  reset();
  stubWorkApi();
  paint(workView()); runEffects(); await settle();
  let nodes = paint(workView());
  click(goalOf(nodes, '评审流程'));
  let detail = paint(workView());
  assert.ok(textOf(detail).includes('成功条件 0/2'), '详情起点 0/2');
  click(withClass(detail, 'cond-btn')[0]);
  detail = paint(workView());
  click(withClass(detail, 'cond-btn')[1]);
  detail = paint(workView());
  assert.ok(textOf(detail).includes('成功条件 2/2'), '详情 2/2');
  const back = flattenTree(withClass(detail, 'det-top')[0]).find((node) => textOf(node) === '← 目标');
  assert.ok(back, '缺返回键');
  click(back);
  nodes = paint(workView());
  const row = byHook(nodes, 'goal-row').find((node) => textOf(node).includes('评审流程'));
  assert.ok(textOf(row).includes('2/2 (100%)'), '列表与详情必须同一个分子：' + textOf(row));
});

test('工作页：完成键只在成功条件逐条勾满时出现，没勾满就说还差哪几条', async () => {
  reset();
  const asked = stubWorkApi();
  let nodes = await openWork();
  click(goalOf(nodes, '评审流程'));
  let detail = paint(workView());
  assert.equal(completeButton(detail), undefined, '没勾满不该有完成键');
  assert.ok(textOf(detail).includes('还差 2 条才能完成'), '要明说还差几条');
  assert.ok(textOf(detail).includes('「每周五出一份评审摘要」'), '要点名还差哪一条');

  const boxes = withClass(detail, 'cond-btn');
  assert.equal(boxes.length, 2);
  click(boxes[0]);
  let next = paint(workView());
  assert.ok(textOf(next).includes('还差 1 条才能完成'));
  assert.equal(completeButton(next), undefined);

  click(withClass(next, 'cond-btn')[1]);
  const ready = paint(workView());
  const done = completeButton(ready);
  assert.ok(done, '勾满之后完成键才出现');
  click(done);
  await repaintWork();
  const body = JSON.parse(postOfGoals(asked).init.body);
  assert.deepEqual(body, {
    action: 'complete',
    id: 'goal_review',
    expectedVersion: 4,
    satisfied: ['每周五出一份评审摘要', '两次评审都有回执'],
  });
});

test('工作页：暂停与恢复各发自己的 POST；done 与 blocked 不摆动作键', async () => {
  reset();
  const asked = stubWorkApi();
  let nodes = await openWork();
  click(goalOf(nodes, '评审流程'));
  let detail = paint(workView());
  assert.deepEqual(goalActions(detail).map(textOf), ['推进', '暂停']);
  click(goalActions(detail).find((node) => textOf(node) === '暂停'));
  detail = await repaintWork();
  assert.deepEqual(JSON.parse(postOfGoals(asked).init.body), {
    action: 'pause', id: 'goal_review', expectedVersion: 4,
  });

  click(detail.find((node) => textOf(node) === '← 目标'));
  nodes = paint(workView());
  click(goalOf(nodes, '周报自动化'));
  const paused = paint(workView());
  assert.deepEqual(goalActions(paused).map(textOf), ['恢复'], '暂停中的目标只给恢复');
  click(goalActions(paused)[0]);
  await repaintWork();
  const posts = asked.filter((entry) => entry.url === '/dsh-assistant/api/goals' && entry.init?.method === 'POST');
  assert.deepEqual(JSON.parse(posts[posts.length - 1].init.body), {
    action: 'resume', id: 'goal_paused', expectedVersion: 2,
  });

  nodes = paint(workView());
  click(nodes.find((node) => textOf(node) === '← 目标'));
  nodes = paint(workView());
  click(goalOf(nodes, '年度回顾'));
  const done = paint(workView());
  assert.equal(goalActions(done).length, 0, '已完成的目标没有动作');
  click(done.find((node) => textOf(node) === '← 目标'));
  nodes = paint(workView());
  click(goalOf(nodes, '迁移旧笔记'));
  const blocked = paint(workView());
  assert.deepEqual(goalActions(blocked).map(textOf), ['恢复'], '卡住也能恢复（契约 §5）');
  assert.ok(textOf(blocked).includes('卡住的原因：等旧盘接上'), '但要说明为什么卡住');
  assert.ok(textOf(workDetail(blocked)).includes('无成功条件'), '空条件的目标在详情里也写「无成功条件」，不写 0/0');
  click(goalActions(blocked)[0]);
  await repaintWork();
  const afterResume = asked.filter((entry) => entry.url === '/dsh-assistant/api/goals' && entry.init?.method === 'POST');
  assert.deepEqual(JSON.parse(afterResume[afterResume.length - 1].init.body), {
    action: 'resume', id: 'goal_blocked', expectedVersion: 1,
  });

  nodes = paint(workView());
  click(nodes.find((node) => textOf(node) === '← 目标'));
  nodes = paint(workView());
  click(goalOf(nodes, '迁到新盘'));
  const resumed = paint(workView());
  assert.ok(textOf(resumed).includes('上次卡住的原因：等旧盘接上'), '恢复后原因留作历史，不抹掉');
});

test('工作页：动作被拒时不改口，把 code 与 message 落在那个目标上并重新读', async () => {
  reset();
  stubWorkApi({ actionStatus: 409, goal: { ok: false, code: 'version_conflict', message: '版本对不上，重读一次' } });
  let nodes = await openWork();
  click(goalOf(nodes, '评审流程'));
  const detail = paint(workView());
  click(goalActions(detail).find((node) => textOf(node) === '暂停'));
  const after = await repaintWork();
  assert.ok(textOf(after).includes('操作没成功（version_conflict）：版本对不上，重读一次'), '错误要落在详情里');
  assert.ok(!textOf(after).includes('暂停已提交'), '失败不能报成功');
});

test('工作页：推进要一句说明，记下才发 advance；空说明只报错不发', async () => {
  reset();
  const asked = stubWorkApi();
  let nodes = await openWork();
  click(goalOf(nodes, '评审流程'));
  let detail = paint(workView());
  click(detail.find((node) => textOf(node) === '推进'));
  detail = paint(workView());
  assert.ok(detail.find((node) => node.props?.type === 'text'), '缺说明输入');
  click(detail.find((node) => textOf(node) === '记下'));
  assert.equal(asked.filter((entry) => entry.url === '/dsh-assistant/api/goals').length, 0, '空说明不发 POST');
  let after = paint(workView());
  assert.ok(textOf(after).includes('写一句这次推进了什么'), '要告诉人缺什么');

  click(after.find((node) => textOf(node) === '推进'));
  let form = paint(workView());
  const input = form.find((node) => node.props?.type === 'text');
  input.props.onChange({ target: { value: '把评审模板发给两位评审' } });
  form = paint(workView());
  click(form.find((node) => textOf(node) === '记下'));
  await repaintWork();
  assert.deepEqual(JSON.parse(postOfGoals(asked).init.body), {
    action: 'advance', id: 'goal_review', expectedVersion: 4, note: '把评审模板发给两位评审',
  });
});

test('目标详情的「问 Diva」把这句话送进输入条（不是假按钮）', async () => {
  reset();
  stubWorkApi();
  const picked = [];
  mod.internals.setUiPickSink((text) => picked.push(text));
  const View = () => mod.internals.WorkView({ onOpenTrace() {}, onAsk: (text) => mod.internals.deliverUiPick(text) });
  paint(View); runEffects(); await settle();
  let nodes = paint(View);
  click(byHook(nodes, 'goal-row')[0]);
  nodes = paint(View);
  const top = withClass(nodes, 'det-top')[0];
  assert.ok(top, '详情打开');
  const ask = flattenTree(top).find((node) => textOf(node) === '问 Diva');
  assert.ok(ask, '有通道就要画「问 Diva」');
  click(ask);
  assert.equal(picked.length, 1, '点一次送一句');
  /* 钉原话：`goalRowsOf` 产的是 `statement`，拼句用错字段会送出「undefined」而不是报错。 */
  assert.ok(picked[0].includes('这个季度把评审流程跑顺'), '问句里要带目标原话：' + picked[0]);
  assert.ok(!picked[0].includes('undefined'), '不许把 undefined 送进输入条');
  mod.internals.setUiPickSink(null);
});

test('没有通道就不画「问 Diva」', async () => {
  reset();
  stubWorkApi();
  const View = () => mod.internals.WorkView({ onOpenTrace() {} });
  paint(View); runEffects(); await settle();
  let nodes = paint(View);
  click(byHook(nodes, 'goal-row')[0]);
  nodes = paint(View);
  const top = withClass(nodes, 'det-top')[0];
  assert.ok(top, '详情打开');
  assert.ok(!flattenTree(top).some((node) => textOf(node) === '问 Diva'), '画了点了没反应才是骗人');
});

test('目标详情返回列表，focus 命中的行带 is-focus', async () => {
  reset();
  stubWorkApi();
  const FocusedWork = () => mod.internals.WorkView({ focus: { tab: 'work', id: 'goal_paused' }, onOpenSchedule() {}, onOpenTrace() {} });
  paint(FocusedWork); runEffects(); await settle();
  let nodes = paint(FocusedWork);
  const hit = withClass(nodes, 'crow').filter((node) => node.props.className.split(' ').includes('is-focus'));
  assert.equal(hit.length, 1, '只有一个目标被高亮');
  assert.ok(textOf(hit[0]).includes('把周报自动化'));
  /* `data-focus` 只在命中那一行出现：每行都写 "false" 会让 [data-focus] 选择器命中全部。 */
  assert.equal(hit[0].props['data-focus'], 'true', '命中行要带 data-focus="true"');
  const others = byHook(nodes, 'goal-row').filter((node) => node !== hit[0]);
  assert.equal(others.filter((node) => node.props['data-focus'] !== undefined).length, 0, '没命中的行不写 data-focus');
  click(byHook(nodes, 'goal-row')[0]);
  nodes = paint(FocusedWork);
  assert.ok(withClass(nodes, 'det-card')[0], '详情打开');
  const back = flattenTree(withClass(nodes, 'det-top')[0]).find((node) => textOf(node) === '← 目标');
  assert.ok(back, '缺返回键');
  click(back);
  nodes = paint(FocusedWork);
  assert.equal(withClass(nodes, 'det-card').length, 0, '返回后详情收起');
  assert.equal(byHook(nodes, 'goal-row').length, 5, '列表回来');
  assert.equal(withClass(nodes, 'pane-stack')[1].props.hidden, true, '详情栈回到 hidden');
});

test('工作页的纯函数：投影白名单、进度文本、最近成果、目标动作矩阵、命令体与半条记录', () => {
  const {
    goalRowsOf, goalActionsOf, goalCommand, scheduleStateOf, goalProgressText, latestOutcomeOf,
  } = mod.internals;
  const rows = goalRowsOf(GOAL_STATE);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[0].successCriteria, ['每周五出一份评审摘要', '两次评审都有回执']);
  assert.equal(rows[0].status, 'active');
  assert.equal(rows[1].status, 'done');
  assert.equal(rows[2].status, 'paused');
  assert.equal(rows[3].blockedReason, '等旧盘接上');
  assert.equal(rows[0].progress[1].artifactRef, 'reports/review-1.md');
  assert.equal(rows[0].lastRun.outcome, '评审会开完，回执缺一份');
  assert.deepEqual(goalRowsOf({ goals: [{ id: 'x' }] }), [], '没有原话的半条记录不画');
  assert.deepEqual(goalRowsOf({ goals: [{ statement: '没有 id' }] }), [], '没有 id 的半条记录也不画');

  /* 进度文本：宿主没回 satisfied，列表只给 0/N；详情把已勾数传进来才涨。 */
  assert.equal(goalProgressText(rows[0]), '0/2 (0%)');
  assert.equal(goalProgressText(rows[0], 1), '1/2 (50%)');
  assert.equal(goalProgressText(rows[0], 2), '2/2 (100%)');
  assert.equal(goalProgressText(rows[3]), '无成功条件', '空条件不给 0/0（按契约本就完不成）');
  /* 最近成果：优先取进度里最后一条带 artifactRef/ticketId 的，再退到 lastRun。 */
  assert.deepEqual(latestOutcomeOf(rows[0]), { text: 'reports/review-1.md', at: '2026-11-24T03:10:00.000Z' });
  assert.deepEqual(latestOutcomeOf(rows[1]), { text: 'tkt_0', at: '2026-11-10T00:00:00.000Z' });
  assert.equal(latestOutcomeOf(rows[2]), null, '没有进度也没有运行结果就是没有');

  assert.deepEqual(goalActionsOf(rows[0]), ['advance', 'pause']);
  assert.deepEqual(goalActionsOf(rows[2]), ['resume']);
  assert.deepEqual(goalActionsOf(rows[1]), []);
  assert.deepEqual(goalActionsOf(rows[3]), ['resume'], '卡住也能恢复（契约 §5）');
  assert.deepEqual(goalActionsOf(rows[4]), ['advance', 'pause'], '恢复后回到 active 的动作');

  assert.deepEqual(goalCommand(rows[0], 'pause'), {
    path: '/goals', body: { action: 'pause', id: 'goal_review', expectedVersion: 4 },
  });
  assert.deepEqual(goalCommand(rows[0], 'advance', '  写完了  '), {
    path: '/goals', body: { action: 'advance', id: 'goal_review', expectedVersion: 4, note: '写完了' },
  });
  assert.equal(goalCommand(rows[0], 'advance', '  '), null, '空说明不编命令');
  assert.equal(goalCommand(rows[0], 'drop'), null);

  assert.equal(scheduleStateOf({ status: 'active', nextRunAt: '2026-11-28T01:30:00.000Z' }), 'scheduled');
  assert.equal(scheduleStateOf({ status: 'active', nextRunAt: '' }), 'unknown', '安排态缺下次时间就认不出来');
  assert.equal(scheduleStateOf({ status: 'paused' }), 'paused');
  assert.equal(scheduleStateOf({ status: 'completed' }), 'succeeded');
});

/** 从整页里点一个页签，等它的页面读完再画。 */
async function goto(label) {
  let nodes = render();
  const tab = tabsOf(nodes).find((node) => textOf(node) === label);
  assert.ok(tab, `缺「${label}」标签`);
  click(tab);
  nodes = render();
  await settle();
  await settle();
  return render();
}

test('互跳：目标详情里点一条安排 → 切到任务页并聚焦那一行', async () => {
  reset();
  withMainSession();
  stubWorkApi();
  render();
  await settle();
  let nodes = await goto('工作');
  click(goalOf(nodes, '评审流程'));
  nodes = render();
  const open = nodes.find((node) => textOf(node) === '打开任务页');
  assert.ok(open, '详情里缺「打开任务页」');
  click(open);
  nodes = render();
  await settle();
  await settle();
  nodes = render();
  const activeTab = tabsOf(nodes).find((node) => node.props['data-active'] === 'true');
  assert.equal(textOf(activeTab), '任务', '应切到任务页');
  const focused = taskRows(nodes).filter((node) => String(node.props?.className ?? '').split(' ').includes('is-focus'));
  assert.equal(focused.length, 1, '只聚焦被点的那一条');
  assert.ok(textOf(focused[0]).includes('把评审材料发给评委'));
  /* `data-focus` 只在命中那一行出现：每行都写 "false" 会让 [data-focus] 命中全部。 */
  assert.equal(focused[0].props['data-focus'], 'true', '命中行要带 data-focus="true"');
  assert.equal(taskRows(nodes).filter((node) => node.props['data-focus'] !== undefined).length, 1, '没命中的行不写 data-focus');
});

test('互跳：任务行上的关联目标 → 切到工作页并直接打开那个目标', async () => {
  reset();
  withMainSession();
  stubWorkApi();
  render();
  await settle();
  let nodes = await goto('任务');
  const row = taskRowOf(nodes, '把评审材料发给评委');
  assert.ok(row, '缺那条挂着目标的安排');
  /* 关联目标挪进了详情：先点标题开详情，再从详情里跳（行本身只负责开详情）。 */
  click(taskTitleOf(row));
  nodes = render();
  const link = flattenTree(withClass(nodes, 'det-meta')[0]).find((node) => textOf(node) === 'goal_review');
  assert.ok(link, '关联目标应是可点的落点');
  click(link);
  nodes = render();
  await settle();
  await settle();
  nodes = render();
  const activeTab = tabsOf(nodes).find((node) => node.props['data-active'] === 'true');
  assert.equal(textOf(activeTab), '工作', '应切到工作页');
  /* 任务页的详情卡还在树里（只是 hidden），按工作页的栈取，别把两页的卡数成两张。 */
  const workDetail = flattenTree(nodes.find((node) => node.props?.id === 'work-detail-view'));
  assert.equal(withClass(workDetail, 'det-card').length, 1, '应直接打开那个目标的详情');
  assert.ok(textOf(nodes).includes('成功条件 0/2'));
  assert.ok(textOf(nodes).includes('这个季度把评审流程跑顺'));
});


/* ── 悄悄话页：消息流、依据展开、接受幂等、忽略一次/永久、受阻原因 ───────── */

/* 宿主 `/whispers` 的投影（契约 §6/§8）：五种状态各一条，其中 accepted 那条没有依据
   （异常记录：页面必须说「这条没有依据」，不造来源）。 */
const WHISPER_STATE = {
  ok: true,
  whispers: [
    {
      id: 'whisper_mail', version: 3, kind: 'finding',
      title: '有 3 封邮件等你回，最早的放了两天',
      body: '都是需要你本人回的：评审时间、报销确认、还有一封房东的。',
      evidence: [
        { sourceType: 'gmail', ref: 'msg_18f2c9', at: '2026-11-23T02:10:00.000Z', quote: '麻烦周三前确认评审时间' },
        { sourceType: 'gmail', ref: 'msg_18f2d1', at: '2026-11-23T03:00:00.000Z' },
      ],
      status: 'new', dedupeKey: 'gmail/mailbox/unreplied@3',
      createdAt: '2026-11-24T01:00:00.000Z', updatedAt: '2026-11-24T01:00:00.000Z',
    },
    {
      id: 'whisper_split', version: 1, kind: 'suggestion',
      title: '「把评审流程跑顺」可以拆成两步',
      body: '先固定模板，再谈回执。',
      evidence: [{ sourceType: 'goal', ref: 'goal_review', quote: '这个季度把评审流程跑顺' }],
      status: 'new', dedupeKey: 'goal/goal_review/split@1',
      createdAt: '2026-11-24T02:00:00.000Z', updatedAt: '2026-11-24T02:00:00.000Z',
    },
    {
      id: 'whisper_cap', version: 2, kind: 'capability',
      title: '想装一个只读的 Gmail 能力',
      body: '现在只能靠你转述邮件，读到原文会准很多。',
      evidence: [{ sourceType: 'user', ref: 'turn_12' }],
      status: 'blocked', blockedReason: 'Gmail 还没连接：缺授权',
      dedupeKey: 'capability/gmail-readonly@1',
      createdAt: '2026-11-23T05:00:00.000Z', updatedAt: '2026-11-23T05:30:00.000Z',
    },
    {
      id: 'whisper_done', version: 5, kind: 'suggestion',
      title: '把周报模板固定下来',
      body: '每周一复用同一张。',
      evidence: [],
      status: 'accepted', ticketId: 'tkt_9', dedupeKey: 'suggestion/weekly-template@1',
      createdAt: '2026-11-20T01:00:00.000Z', updatedAt: '2026-11-20T02:00:00.000Z',
      decidedAt: '2026-11-20T02:00:00.000Z',
    },
    {
      id: 'whisper_quiet', version: 2, kind: 'finding',
      title: '晚上别排会议',
      body: '这周三场会都在 21 点以后。',
      evidence: [{ sourceType: 'calendar', ref: 'evt_77' }],
      status: 'ignored', dedupeKey: 'calendar/meetings/late@1',
      createdAt: '2026-11-22T01:00:00.000Z', updatedAt: '2026-11-22T02:00:00.000Z',
      decidedAt: '2026-11-22T02:00:00.000Z',
    },
  ],
};

/** 只挂 `/whispers`（GET 读、POST 动作）；返回按顺序记下的请求。 */
function stubWhisperApi(options = {}) {
  const asked = [];
  fakeWindow.fetch = async (url, init) => {
    asked.push({ url, init });
    if (url !== '/dsh-assistant/api/whispers') {
      return httpReply(404, { ok: false, code: 'not_found', message: '未知操作' });
    }
    if (init !== undefined && init.method === 'POST') {
      return httpReply(options.actionStatus === undefined ? 200 : options.actionStatus,
        options.action === undefined ? { ok: true, ticketId: 'tkt_9' } : options.action);
    }
    return httpReply(options.listStatus === undefined ? 200 : options.listStatus,
      options.state === undefined ? WHISPER_STATE : options.state);
  };
  return asked;
}

const whisperView = () => mod.internals.WhisperView;

/** 挂载悄悄话页：跑一次读取 effect，等它落地，再画。 */
async function openWhispers() {
  reset();
  paint(whisperView());
  runEffects();
  await settle();
  return paint(whisperView());
}

/** 动作后的重绘：动作落地 → 渲染一次以登记刷新 effect → 跑 effect → 等刷新落地 → 画。 */
async function repaintWhispers() {
  await settle();
  await settle();
  paint(whisperView());
  runEffects();
  await settle();
  await settle();
  return paint(whisperView());
}

/* S7 起单元是母版 `div.wh`（不是 `.crow`），动作键统一是 `button.btn`。 */
const whisperItems = (nodes) => byHook(nodes, 'whisper');
const whisperOf = (nodes, text) => whisperItems(nodes).find((node) => textOf(node).includes(text));
const whisperButtons = (item) => flattenTree(item).filter((node) => node.type === 'button'
  && typeof node.props?.className === 'string'
  && node.props.className.split(' ').includes('btn'));
/** `.wh-act` 右端的决策键：接受 / 忽略（含展开后的两枚）。 */
const whisperDecisionKeys = (item) => {
  const decision = ['接受', '忽略', '只忽略这次', '永久忽略', '取消'];
  return whisperButtons(item).map(textOf).filter((label) => decision.indexOf(label) !== -1);
};
const postOfWhispers = (asked) => asked.find((entry) => entry.url === '/dsh-assistant/api/whispers' && entry.init?.method === 'POST');

test('悄悄话骨架：stage-bar 两种计数 + 三个 sec-group + 规则折叠', async () => {
  reset();
  stubWhisperApi();
  paint(whisperView()); runEffects(); await settle();
  const nodes = paint(whisperView());
  assert.ok(withClass(nodes, 'pane').find((node) => node.props.id === 'whisper-pane'), '缺 .pane#whisper-pane');
  assert.equal(byHook(nodes, 'sec').length, 3, '她注意到的 / 她按什么写 / 最近处理');
  assert.ok(textOf(nodes.find((node) => node.props?.id === 'whisper-summary')).includes('3 条等你决定'),
    '未决 = new 2 + blocked 1');
  assert.equal(textOf(nodes.find((node) => node.props?.id === 'whisper-perm-count')), '1 条已忽略',
    '已忽略 1 条，不许自称永久（R31）');
  const rulesToggle = withClass(nodes, 'tog-btn')[0];
  assert.equal(rulesToggle.props['aria-expanded'], 'false');
  assert.equal(nodes.find((node) => node.props?.id === 'sec-rules').props.hidden, true, '规则默认收起');
  assert.equal(flattenTree(nodes.find((node) => node.props?.id === 'sec-rules'))
    .filter((node) => node.type === 'li').length, 3, '三条规则');

  /* 折叠键要成对：点开 → aria-expanded true + 规则露出；再点 → 一起收回去。 */
  click(rulesToggle);
  let opened = paint(whisperView());
  assert.equal(withClass(opened, 'tog-btn')[0].props['aria-expanded'], 'true');
  assert.equal(opened.find((node) => node.props?.id === 'sec-rules').props.hidden, false, '点开要露出来');
  click(withClass(opened, 'tog-btn')[0]);
  opened = paint(whisperView());
  assert.equal(withClass(opened, 'tog-btn')[0].props['aria-expanded'], 'false', '再点收回');
  assert.equal(opened.find((node) => node.props?.id === 'sec-rules').props.hidden, true, '收回时 hidden 与 aria 同步');
});

test('悄悄话单元是 div.wh：依据字段原样，没依据就说没有', async () => {
  reset();
  stubWhisperApi();
  paint(whisperView()); runEffects(); await settle();
  let nodes = paint(whisperView());
  const units = byHook(nodes, 'whisper');
  assert.equal(units.length, 5, 'WHISPER_STATE 五条各一个单元');
  assert.ok(withClass([units[0]], 'wh')[0], '单元类名必须是 wh，不是 crow');
  const first = flattenTree(units[0]);
  assert.ok(withClass(first, 'wh-top')[0]);
  assert.equal(first.find((node) => node.type === 'h3') !== undefined, true, '.wh-top 里是 h3');
  const toggle = first.find((node) => textOf(node) === '依据 2 条');
  assert.ok(toggle, '依据键要带条数');
  assert.equal(withClass(first, 'ev-list')[0].props.hidden, true, '依据默认收起');
  click(toggle);
  nodes = paint(whisperView());
  const ev = withClass(flattenTree(byHook(nodes, 'whisper')[0]), 'ev-item');
  assert.equal(ev.length, 2, '两条依据各一行');
  const k = flattenTree(ev[0]).find((node) => withClass([node], 'k').length === 1);
  const v = flattenTree(ev[0]).find((node) => withClass([node], 'v').length === 1);
  assert.equal(textOf(k), 'gmail', 'k 是来源原词');
  assert.ok(textOf(v).includes('msg_18f2c9'), 'v 带 ref');
  assert.ok(textOf(v).includes('麻烦周三前确认评审时间'), 'v 带 quote 原文');

  reset();
  stubWhisperApi({ state: { ok: true, whispers: [{ id: 'w0', version: 1, kind: 'finding', title: '没有依据的一条', body: '正文', evidence: [], status: 'new', createdAt: '2026-11-25T01:00:00.000Z' }] } });
  paint(whisperView()); runEffects(); await settle();
  const bare = paint(whisperView());
  assert.ok(textOf(bare).includes('这条没有依据'), '空依据照实说');
});

test('悄悄话页：加载中 / 读取失败 / 空消息流 三种脸色分开，契约不符按失败算', async () => {
  reset();
  fakeWindow.fetch = () => new Promise(() => {});
  let nodes = paint(whisperView());
  /* 读取中走 paneBody 的骨架（S7 起不再有 AssistFrame 的「正在读取」），不摆空态。 */
  assert.equal(withClass(nodes, 'is-skel').length, 2);
  assert.equal(withClass(nodes, 'empty-state').length, 0, '读取中不许摆空态');
  assert.equal(whisperItems(nodes).length, 0);

  reset();
  stubWhisperApi({ listStatus: 500, state: { ok: false, code: 'store_error', message: '悄悄话库读不到' } });
  nodes = await openWhispers();
  const bad = withClass(nodes, 'row--lead')[0];
  assert.ok(bad && textOf(bad).includes('store_error'), '失败要带 code');
  assert.ok(textOf(bad).includes('悄悄话库读不到'), '失败要带原文，不泛化');
  assert.equal(whisperItems(nodes).length, 0);

  reset();
  stubWhisperApi({ state: { ok: true, whispers: [] } });
  nodes = await openWhispers();
  /* 按面板取，不靠树序：同一页的「最近处理」也有一块 empty-state。 */
  const listPanel = nodes.find((node) => node.props?.id === 'whisper-list');
  assert.ok(listPanel, '空态挂在 #whisper-list 面板里');
  assert.ok(textOf(withClass(flattenTree(listPanel), 'empty-state')[0]).includes('还没有悄悄话'), '空态文案');

  reset();
  stubWhisperApi({ state: { ok: true } });
  nodes = await openWhispers();
  const missing = withClass(nodes, 'row--lead')[0];
  assert.ok(missing && textOf(missing).includes('whispers'), '缺 whispers 数组算契约不符，不算空');
});

test('悄悄话页：每条画类型、标题、正文、状态、时间；受阻原因给原文，没依据就照实说', async () => {
  reset();
  stubWhisperApi();
  const nodes = await openWhispers();
  assert.equal(whisperItems(nodes).length, 5, '五条消息各画一个单元');

  const mailUnit = whisperOf(nodes, '有 3 封邮件等你回');
  const mail = textOf(mailUnit);
  assert.ok(mail.includes('发现'), '类型：发现');
  assert.ok(mail.includes('新的'), '状态：新的');
  assert.ok(mail.includes('都是需要你本人回的'), '正文');
  assert.ok(textOf(flattenTree(mailUnit).find((node) => node.type === 'time')).includes('11-24'), '时间用 time 元素');
  assert.equal(textOf(flattenTree(mailUnit).find((node) => node.type === 'h3')), '有 3 封邮件等你回，最早的放了两天', '标题在 h3');

  const cap = textOf(whisperOf(nodes, '只读的 Gmail 能力'));
  assert.ok(cap.includes('能力提案'), '类型：能力提案');
  assert.ok(cap.includes('受阻'), '状态：受阻');
  assert.ok(cap.includes('受阻：Gmail 还没连接：缺授权'), '受阻原因必须是原文，不泛化成「失败」');

  const done = whisperOf(nodes, '周报模板');
  assert.ok(textOf(done).includes('已接受'));
  assert.ok(textOf(done).includes('工单：tkt_9'), '接受过要说工单号');
  assert.ok(textOf(done).includes('这条没有依据'), '没有 evidence 就照实说，不臆造来源');
  assert.ok(textOf(whisperOf(nodes, '晚上别排会议')).includes('已忽略'));
});

test('悄悄话页：依据默认收起，点开才显示来源原词与引用', async () => {
  reset();
  stubWhisperApi();
  let nodes = await openWhispers();
  const mail = () => whisperOf(nodes, '有 3 封邮件等你回');
  assert.equal(withClass(flattenTree(mail()), 'ev-list')[0].props.hidden, true, '默认收起');
  const toggle = flattenTree(mail()).find((node) => node.type === 'button' && textOf(node) === '依据 2 条');
  assert.ok(toggle, '依据键说清有几条');
  assert.equal(toggle.props['aria-expanded'], 'false');
  assert.equal(flattenTree(mail()).some((node) => withClass([node], 'ev-item').length === 1), false,
    '收起时依据行不可见（.ev-list[hidden]）');

  click(toggle);
  nodes = paint(whisperView());
  const expanded = flattenTree(mail());
  const rows = expanded.filter((node) => withClass([node], 'ev-item').length === 1);
  assert.equal(rows.length, 2);
  assert.equal(withClass(expanded, 'ev-list')[0].props.hidden, false);
  assert.equal(expanded.find((node) => node.type === 'button' && textOf(node) === '依据 2 条').props['aria-expanded'], 'true',
    'aria-expanded 与 hidden 同步');
  assert.ok(textOf(rows[0]).includes('gmail'), '来源用原词，不翻译');
  assert.ok(textOf(rows[0]).includes('msg_18f2c9'));
  assert.ok(textOf(rows[0]).includes('「麻烦周三前确认评审时间」'), '引用原样带上');

  /* 收起路径也要成对：再点一次就回去，aria-expanded 与 hidden 一起变。 */
  click(expanded.find((node) => node.type === 'button' && textOf(node) === '依据 2 条'));
  nodes = paint(whisperView());
  const folded = flattenTree(mail());
  assert.equal(withClass(folded, 'ev-list')[0].props.hidden, true, '再点收起');
  assert.equal(folded.find((node) => node.type === 'button' && textOf(node) === '依据 2 条').props['aria-expanded'], 'false',
    '收起后 aria-expanded 回到 false');
  assert.equal(folded.filter((node) => withClass([node], 'ev-item').length === 1).length, 0,
    '收起后依据行不再渲染（与默认收起态一致）');
});

test('悄悄话页：接受带稳定的幂等键，重复回执说「已经派过同一张工单」，不当成功', async () => {
  reset();
  const asked = stubWhisperApi();
  let nodes = await openWhispers();
  const accept = whisperButtons(whisperOf(nodes, '有 3 封邮件等你回')).find((node) => textOf(node) === '接受');
  assert.ok(accept, '新的条目要有接受键');
  click(accept);
  nodes = await repaintWhispers();
  let body = JSON.parse(postOfWhispers(asked).init.body);
  assert.deepEqual(body, { action: 'accept', id: 'whisper_mail', idempotencyKey: 'whisper_mail@v3' });
  assert.ok(textOf(nodes).includes('已接受，派出的工单：tkt_9'));

  /* 刷新后再点一次同一条：宿主还回 new（模拟还没落状态），键必须还是同一个。 */
  const again = whisperButtons(whisperOf(nodes, '有 3 封邮件等你回')).find((node) => textOf(node) === '接受');
  click(again);
  nodes = await repaintWhispers();
  const posts = asked.filter((entry) => entry.url === '/dsh-assistant/api/whispers' && entry.init?.method === 'POST');
  assert.equal(posts.length, 2);
  assert.deepEqual(JSON.parse(posts[1].init.body), body, '切页/刷新后同一个键，不能换一个');
});

test('悄悄话页：宿主说 duplicate:true 时照实说已经派过，不装作又成功了一次', async () => {
  reset();
  stubWhisperApi({ action: { ok: true, duplicate: true, ticketId: 'tkt_9' } });
  let nodes = await openWhispers();
  click(whisperButtons(whisperOf(nodes, '有 3 封邮件等你回')).find((node) => textOf(node) === '接受'));
  nodes = await repaintWhispers();
  const all = whole(nodes);
  assert.ok(all.includes('已经派过同一张工单：tkt_9'), '重复接受要说清楚');
  /* 只审这次动作的反馈条：已接受的旧条目上那句「派出的工单」是它自己的状态，不算这次又说了一遍。 */
  const note = textOf(byClass(nodes, 'dl-assist-msg')[0]);
  assert.ok(note.includes('已经派过同一张工单'), '反馈条说已经派过');
  assert.ok(!note.includes('已接受，派出的工单'), '不能说又派了一次');
});

test('悄悄话：点忽略就地展开两级选择，选中才发请求', async () => {
  reset();
  const asked = stubWhisperApi();
  paint(whisperView()); runEffects(); await settle();
  let nodes = paint(whisperView());
  const labels = (inner) => flattenTree(inner).map(textOf).join('|');
  const firstUnit = () => byHook(paint(whisperView()), 'whisper')[0];

  click(flattenTree(firstUnit()).find((node) => textOf(node) === '忽略'));
  nodes = paint(whisperView());
  assert.equal(asked.filter((entry) => entry.init?.method === 'POST').length, 0, '展开菜单不发请求');
  for (const label of ['只忽略这次', '永久忽略']) {
    assert.ok(labels(byHook(nodes, 'whisper')[0]).includes(label), '缺键：' + label);
  }
  /* 没选之前不许说「已忽略」：那不是状态，是谎。
     注意要摊平再找：`withClass` 只看这一层，单元自身类是 `wh`，直接传单元会恒真。 */
  assert.equal(withClass(flattenTree(byHook(nodes, 'whisper')[0]), 'wh-result').length, 0, '未选之前不摆结果条');
  /* 再点「取消」只是收起菜单：不发请求，这条仍是未决。 */
  click(flattenTree(byHook(nodes, 'whisper')[0]).find((node) => textOf(node) === '取消'));
  nodes = paint(whisperView());
  assert.equal(labels(byHook(nodes, 'whisper')[0]).includes('只忽略这次'), false, '取消要收起菜单');
  assert.equal(asked.filter((entry) => entry.init?.method === 'POST').length, 0, '收起菜单不发请求');
  assert.equal(byHook(nodes, 'whisper')[0].props['data-status'], 'new', '取消之后仍是未决');
  click(flattenTree(byHook(nodes, 'whisper')[0]).find((node) => textOf(node) === '忽略'));
  nodes = paint(whisperView());
  click(flattenTree(byHook(nodes, 'whisper')[0]).find((node) => textOf(node) === '只忽略这次'));
  await repaintWhispers();
  assert.deepEqual(JSON.parse(postOfWhispers(asked).init.body),
    { action: 'ignore', id: 'whisper_mail', idempotencyKey: 'whisper_mail@v3', scope: 'once' });

  reset();
  const again = stubWhisperApi();
  paint(whisperView()); runEffects(); await settle();
  nodes = paint(whisperView());
  click(flattenTree(byHook(nodes, 'whisper')[0]).find((node) => textOf(node) === '忽略'));
  nodes = paint(whisperView());
  click(flattenTree(byHook(nodes, 'whisper')[0]).find((node) => textOf(node) === '永久忽略'));
  await repaintWhispers();
  assert.equal(JSON.parse(postOfWhispers(again).init.body).scope, 'always');

  /* 已决只剩结果条：accepted 无 tone、ignored 是 mute、blocked 是 warn + 原因原文 */
  reset(); stubWhisperApi(); paint(whisperView()); runEffects(); await settle();
  nodes = paint(whisperView());
  const done = byHook(nodes, 'whisper').find((node) => textOf(node).includes('把周报模板固定下来'));
  assert.equal(withClass(flattenTree(done), 'wh-result').length, 1);
  assert.equal(flattenTree(done).some((node) => textOf(node) === '接受'), false, '已决不再给决策键');
  const muted = byHook(nodes, 'whisper').find((node) => textOf(node).includes('晚上别排会议'));
  assert.equal(withClass(flattenTree(muted), 'wh-result')[0].props['data-tone'], 'mute');
  /* 契约没有 scope 字段，「只忽略这次」也落 ignored：状态条不许自称「永久」（R31）。 */
  assert.ok(textOf(muted).includes('已忽略'), '已决说已忽略');
  assert.ok(!textOf(muted).includes('已永久忽略'), '数据撑不起「永久」这个词');
  const blocked = byHook(nodes, 'whisper').find((node) => textOf(node).includes('想装一个只读的 Gmail 能力'));
  assert.equal(withClass(flattenTree(blocked), 'wh-result')[0].props['data-tone'], 'warn');
  assert.ok(textOf(blocked).includes('Gmail 还没连接：缺授权'), '受阻原因原文');
});

test('悄悄话页：忽略一次 / 永久忽略都从「忽略」展开，成功后重读', async () => {
  reset();
  const asked = stubWhisperApi();
  let nodes = await openWhispers();

  /* 展开菜单是组件自己的事，这里只是重画；别把它写成「开菜单」，会让读者以为有本地开关。 */
  const repaint = () => paint(whisperView());
  click(whisperButtons(whisperOf(nodes, '有 3 封邮件等你回')).find((node) => textOf(node) === '忽略'));
  nodes = repaint();
  click(whisperButtons(whisperOf(nodes, '有 3 封邮件等你回')).find((node) => textOf(node) === '只忽略这次'));
  nodes = await repaintWhispers();
  let posts = asked.filter((entry) => entry.url === '/dsh-assistant/api/whispers' && entry.init?.method === 'POST');
  assert.deepEqual(JSON.parse(posts[0].init.body), {
    action: 'ignore', id: 'whisper_mail', idempotencyKey: 'whisper_mail@v3', scope: 'once',
  });
  assert.ok(textOf(nodes).includes('已忽略这一条'));

  click(whisperButtons(whisperOf(nodes, '有 3 封邮件等你回')).find((node) => textOf(node) === '忽略'));
  nodes = paint(whisperView());
  click(whisperButtons(whisperOf(nodes, '有 3 封邮件等你回')).find((node) => textOf(node) === '永久忽略'));
  nodes = await repaintWhispers();
  posts = asked.filter((entry) => entry.url === '/dsh-assistant/api/whispers' && entry.init?.method === 'POST');
  assert.deepEqual(JSON.parse(posts[posts.length - 1].init.body), {
    action: 'ignore', id: 'whisper_mail', idempotencyKey: 'whisper_mail@v3', scope: 'always',
  });
  assert.ok(textOf(nodes).includes('已永久忽略'));
});

test('悄悄话页：受阻的条目不给接受（派不出工单），已接受/已忽略没有动作', async () => {
  reset();
  stubWhisperApi();
  const nodes = await openWhispers();
  const blocked = whisperOf(nodes, '只读的 Gmail 能力');
  assert.ok(whisperDecisionKeys(blocked).includes('忽略'), '受阻只剩忽略');
  assert.ok(!whisperDecisionKeys(blocked).includes('接受'), '受阻不给接受');
  assert.deepEqual(whisperDecisionKeys(whisperOf(nodes, '周报模板')), [], '已接受没有决策键');
  assert.deepEqual(whisperDecisionKeys(whisperOf(nodes, '晚上别排会议')), [], '已忽略没有决策键');
});

test('悄悄话页：动作被拒时不改口，把 code 与 message 落在那条上并重读', async () => {
  reset();
  stubWhisperApi({ actionStatus: 503, action: { ok: false, code: 'unavailable', message: '宿主没接上' } });
  let nodes = await openWhispers();
  click(whisperButtons(whisperOf(nodes, '有 3 封邮件等你回')).find((node) => textOf(node) === '接受'));
  nodes = await repaintWhispers();
  const item = textOf(whisperOf(nodes, '有 3 封邮件等你回'));
  assert.ok(item.includes('操作没成功（unavailable）：宿主没接上'), '错误要落在那一行');
  const noteClasses = flattenTree(whisperOf(nodes, '有 3 封邮件等你回'))
    .filter((node) => node.props?.className === 'det-note');
  assert.equal(noteClasses.length, 1, '错误行用 det-note（S8 要删的是 dl-sched-note）');
  assert.ok(!item.includes('已接受'), '失败不能报成功');
});

test('悄悄话页：读取中与没读到，阶段条只说一次状态，不留孤立的「·」', async () => {
  reset();
  stubWhisperApi();
  /* 还没跑读取：第一次绘制就是读取中。 */
  let nodes = paint(whisperView());
  assert.ok(textOf(nodes.find((node) => node.props?.id === 'whisper-summary')).includes('读取中'), '读盘中要说读取中');
  assert.equal(nodes.some((node) => node.props?.id === 'whisper-perm-count'), false,
    '未知时不给第二段（否则读作「读取中 · 读取中」）');
  assert.equal(flattenTree(withClass(nodes, 'stage-meta')[0]).filter((node) => textOf(node) === '·').length, 0,
    '没有第二段就别留孤立的「·」');

  reset();
  stubWhisperApi({ state: { ok: false, code: 'store_error', message: '悄悄话库读不到' } });
  paint(whisperView()); runEffects(); await settle();
  nodes = paint(whisperView());
  assert.ok(textOf(nodes.find((node) => node.props?.id === 'whisper-summary')).includes('没读到'), '失败要说没读到');
  assert.equal(nodes.some((node) => node.props?.id === 'whisper-perm-count'), false, '失败时也不拿 0 冒充');
});

test('悄悄话页的纯函数：投影白名单、幂等键、动作矩阵、命令体与半条记录', () => {
  const { whisperRowsOf, whisperActionsOf, whisperCommand, idempotencyKeyOf, evidenceOf } = mod.internals;
  assert.equal(whisperRowsOf(null), null);
  assert.equal(whisperRowsOf({ ok: true }), null, '缺 whispers 数组是契约不符');
  const rows = whisperRowsOf(WHISPER_STATE);
  assert.equal(rows.length, 5);
  assert.deepEqual(whisperRowsOf({ whispers: [{ id: 'x' }] }), [], '没有标题的半条记录不画');
  assert.deepEqual(whisperRowsOf({ whispers: [{ title: '没有 id' }] }), [], '没有 id 的半条记录不画');

  assert.equal(rows[0].kind, 'finding');
  assert.equal(rows[2].kind, 'capability');
  assert.equal(rows[2].status, 'blocked');
  assert.equal(rows[2].blockedReason, 'Gmail 还没连接：缺授权');
  assert.deepEqual(rows[3].evidence, [], '空依据就是空，不补来源');
  assert.deepEqual(evidenceOf([{ sourceType: 'gmail' }, { sourceType: 'gmail', ref: '  ' }, null]), [], '没有 ref 的不算依据');
  assert.deepEqual(evidenceOf(undefined), []);

  assert.equal(idempotencyKeyOf(rows[0]), 'whisper_mail@v3', '幂等键只由 id+version 决定');
  assert.equal(idempotencyKeyOf({ ...rows[0] }), 'whisper_mail@v3', '同一条永远同一个键');

  assert.deepEqual(whisperActionsOf(rows[0]), ['accept', 'ignore_once', 'ignore_always']);
  assert.deepEqual(whisperActionsOf(rows[2]), ['ignore_once', 'ignore_always'], '受阻不给接受');
  assert.deepEqual(whisperActionsOf(rows[3]), []);
  assert.deepEqual(whisperActionsOf(rows[4]), []);
  assert.deepEqual(whisperActionsOf({ ...rows[0], status: 'unknown' }), []);

  assert.deepEqual(whisperCommand(rows[0], 'accept'), {
    path: '/whispers', body: { action: 'accept', id: 'whisper_mail', idempotencyKey: 'whisper_mail@v3' },
  });
  assert.deepEqual(whisperCommand(rows[0], 'ignore_always').body, {
    action: 'ignore', id: 'whisper_mail', idempotencyKey: 'whisper_mail@v3', scope: 'always',
  });
  assert.equal(whisperCommand(rows[0], 'drop'), null, '不认识的动作不编命令');

  /* 未决口径（D1 之后）：有决策键的 new + blocked；扩容忽略不再有本地态可算。 */
  const { pendingWhisperCount, ignoredWhisperCount, recentWhispersOf } = mod.internals;
  assert.equal(pendingWhisperCount(rows), 3, 'new 2 条 + blocked 1 条');
  assert.equal(ignoredWhisperCount(rows), 1, '已忽略 1 条');
  assert.deepEqual(recentWhispersOf(rows).map((row) => row.id), ['whisper_quiet', 'whisper_done'],
    '最近处理 = accepted + ignored，按处理时间倒序；blocked 还要决策不进归档');
});

test('页签计数用真实未决数，0 时隐藏', async () => {
  reset(); withMainSession(); stubWhisperApi();
  render(); await settle(); await settle();
  let nodes = render();
  const badge = () => flattenTree(tabsOf(nodes).find((node) => textOf(node).includes('悄悄话')))
    .find((node) => withClass([node], 'tab-cnt').length === 1);
  assert.ok(badge(), '未决 3 条时要有 .tab-cnt');
  assert.equal(textOf(badge()), '3');

  reset(); withMainSession(); stubWhisperApi({ state: { ok: true, whispers: [] } });
  render(); await settle(); await settle();
  nodes = render();
  assert.equal(flattenTree(tabsOf(nodes).find((node) => textOf(node).includes('悄悄话')))
    .filter((node) => withClass([node], 'tab-cnt').length === 1).length, 0, '0 条时隐藏');
});

test('悄悄话页：最近处理只收已决条目，计数用真实条数', async () => {
  reset();
  stubWhisperApi();
  paint(whisperView()); runEffects(); await settle();
  const nodes = paint(whisperView());
  const recent = (id) => nodes.filter((node) => node.props?.id === id)[0];
  assert.equal(textOf(recent('recent-wh-count')), '2 条', 'accepted + ignored');
  const panel = flattenTree(recent('sec-recent-wh'));
  const rows = panel.filter((node) => withClass([node], 'crow').length === 1);
  assert.equal(rows.length, 2, '两条 .crow');
  assert.equal(rows.filter((node) => textOf(node).includes('工单 tkt_9')).length, 1, '接受过的带工单号');
  assert.equal(panel.filter((node) => node.type === 'button').length, 0, '只读行，不给假按钮');

  /* 空的时候说空，不摆两条假历史。 */
  reset();
  stubWhisperApi({ state: { ok: true, whispers: [] } });
  paint(whisperView()); runEffects(); await settle();
  const empty = paint(whisperView());
  assert.equal(textOf(empty.filter((node) => node.props?.id === 'recent-wh-count')[0]), '0 条');
  assert.ok(textOf(empty.filter((node) => node.props?.id === 'sec-recent-wh')[0]).includes('还没有处理过任何一条'));
});

test('任务页：宿主给了 state / overdue 就照读，缺了才从 status 派生', () => {
  const { scheduleStateOf, scheduleOverdueOf, scheduleRowsOf } = mod.internals;
  /* 契约 §4 冻结：页面优先读宿主的 state，不从存储 status 再猜一遍。 */
  assert.equal(scheduleStateOf({ status: 'active', nextRunAt: '2020-01-01T00:00:00.000Z', state: 'missed' }), 'missed', '宿主说错过就是错过');
  assert.equal(scheduleStateOf({ status: 'paused', state: 'scheduled' }), 'scheduled', '宿主说了算');
  assert.equal(scheduleStateOf({ status: 'active', nextRunAt: '2099-01-01T00:00:00.000Z', state: 'weird' }), 'unknown', '词表外不猜');
  assert.equal(scheduleStateOf({ status: 'active', nextRunAt: '2020-01-01T00:00:00.000Z' }), 'scheduled', '宿主没给才派生');
  assert.equal(scheduleStateOf({ status: 'paused' }), 'paused');
  assert.equal(scheduleStateOf({ status: 'completed' }), 'succeeded');

  assert.equal(scheduleOverdueOf({ status: 'active', overdue: true, nextRunAt: '2099-01-01T00:00:00.000Z' }), true, '宿主说已到期就显示');
  assert.equal(scheduleOverdueOf({ status: 'active', nextRunAt: '2020-01-01T00:00:00.000Z', state: 'scheduled' }), false, '宿主给了 state 没给 overdue = 没有');
  assert.equal(scheduleOverdueOf({ status: 'active', nextRunAt: '2020-01-01T00:00:00.000Z' }), true, '没给才派生');

  const rows = scheduleRowsOf({ schedules: [
    { id: 's1', title: '宿主态', status: 'active', state: 'missed', overdue: true },
    { id: 's2', title: '派生态', status: 'paused' },
    { id: 's3', title: '外词', status: 'active', state: 'running' },
  ] });
  assert.equal(rows[0].state, 'missed');
  assert.equal(rows[0].overdue, true);
  assert.equal(rows[1].state, '');
  assert.equal(rows[1].overdue, null);
  assert.equal(scheduleStateOf(rows[2]), 'unknown', '词表外不画成成功');
});

test('任务页：真机上 state 优先——过期但宿主说 missed 就画「已错过」，不摆「已到期」', async () => {
  reset();
  stubScheduleApi({ state: { ok: true, adapter: 'dsh', schedules: [
    { id: 'sch_host_missed', version: 1, kind: 'routine', title: '宿主说错过', status: 'active', state: 'missed', nextRunAt: '2020-01-01T00:00:00.000Z', rule: { type: 'every', seconds: 600 }, adapter: {} },
    { id: 'sch_host_overdue', version: 1, kind: 'reminder', title: '宿主说已到期', status: 'active', state: 'scheduled', overdue: true, nextRunAt: '2099-01-01T00:00:00.000Z', rule: { type: 'every', seconds: 600 }, adapter: {} },
  ] } });
  paint(tasksView());
  runEffects();
  await settle();
  const nodes = paint(tasksView());
  const missed = taskRowOf(nodes, '宿主说错过');
  const overdue = taskRowOf(nodes, '宿主说已到期');
  assert.ok(textOf(missed).includes('已错过'));
  assert.equal(textOf(missed).includes('已到期'), false, '宿主说错过就不摆「已到期」');
  assert.ok(textOf(overdue).includes('已到期，等待投递'), '宿主说已到期就显示');
});

/* ── 浮层基座：母版的 .claude-dialog + .dlg-shell 三段 ─────────────────────── */

test('对话框基座：claude-dialog + dlg-shell 三段，假宿主没有 showModal 也不炸', () => {
  reset();
  const nodes = paint(() => mod.internals.DailyDialog({
    id: 'dlg-calendar',
    title: '日程概括与历史回溯',
    wide: true,
    open: true,
    onClose: () => {},
    children: fakeReact.createElement('div', { className: 'cal-layout' }),
  }));
  const dlg = nodes.find((node) => node.type === 'dialog');
  assert.ok(dlg, '缺原生 dialog');
  assert.equal(dlg.props.className, 'claude-dialog claude-dialog--wide');
  assert.equal(dlg.props['data-dl'], 'dialog');
  assert.equal(dlg.props.id, 'dlg-calendar');
  assert.equal(dlg.props['aria-labelledby'], 'dlg-calendar-title');
  assert.equal(dlg.props['data-open'], 'true');
  assert.ok(nodes.find((node) => node.props?.id === 'dlg-calendar-title'), 'h2 要带 id 给 aria-labelledby');
  /* 三段壳在 dialog 钩子的子树里找：结构靠 data-dl="dialog"，壳的类名只当「带这个类」用。 */
  const shell = withClass(flattenTree(dlg), 'dlg-shell');
  assert.equal(shell.length, 1, '缺 dlg-shell 三段壳');
  assert.equal(withClass(flattenTree(dlg), 'dlg-head').length, 1, '缺 dlg-head');
  assert.equal(withClass(flattenTree(dlg), 'dlg-foot').length, 0, '没传 foot 就不画脚');
  /* 关着的对话框也画壳（内容按需），data-open 跟着走，内容不留在树里。 */
  const closed = paint(() => mod.internals.DailyDialog({
    id: 'dlg-cmd', title: '快速检索', open: false, onClose: () => {},
    children: fakeReact.createElement('div', { className: 'cmd-list' }),
  }));
  assert.equal(closed.find((node) => node.type === 'dialog').props['data-open'], 'false');
  assert.equal(withClass(closed, 'dlg-shell').length, 1, '关着也留壳');
  assert.equal(closed.filter((node) => node.props?.className === 'cmd-list').length, 0, '关着不画内容');
});

test('皮肤里 .dlg-* 也带 .dl 作用域：不许被「以 .dl 开头」蒙混过去', () => {
  const leaks = [];
  const re = /(?:^|\n|,)\s*(\.dlg-[A-Za-z0-9_-]+)/g;
  let hit;
  while ((hit = re.exec(mod.internals.SKIN_CSS)) !== null) leaks.push(hit[1]);
  assert.deepEqual([...new Set(leaks)], [], '.dlg-* 不带 .dl 前缀会污染宿主全局样式');
  /* 顺手守住反方向：皮肤里那把 .dl 当前缀的规则还在（没有把整个作用域弄丢）。 */
  assert.ok(mod.internals.SKIN_CSS.includes('.dl .dlg-shell'), '作用域前缀要真的落在这批类上');
});

test('断点迁容器：皮肤里没有视口断点，只有 760 / 480 两个容器阈值', async () => {
  const { buildSkin } = await import(new URL('../docs/design/diva-daily-ui/scope-css.mjs', import.meta.url));
  assert.equal(typeof buildSkin, 'function', '生成器要导出纯函数，S10 的守护直接用它');
  const built = buildSkin();
  assert.deepEqual(built.report.viewportMedia, [], 'max-width 视口断点要全部改成容器查询');
  assert.deepEqual(built.report.containerSelf, [], '不许把断点作用在容器自己身上');
  /* 960 这一档由 AD7 的 640 上调到 760：容器是面板不是整页，680 宽时 640 仍两栏、右栏 270px。 */
  assert.ok(built.css.includes('@container (max-width: 760px)'), '两栏→单栏阈值 760');
  assert.ok(built.css.includes('@container (max-width: 480px)'), '紧凑排版阈值 480');
  assert.ok(!/@media\s*\(max-width/.test(built.css), '生成物里不许再有视口 max-width 查询');
  assert.ok(mod.internals.SKIN_CSS.includes('@container (max-width: 760px)'), 'client.js 里的皮肤要同步重生成');
  assert.ok(mod.internals.APP_CSS.includes('container-type: inline-size'), '.dl 要当查询容器');
  /* 单栏要落在运行时真会渲染的类上：.desk 才是两栏 grid 的本体（.dl-app 只是历史 CSS）。 */
  assert.match(built.css, /\.dl \.desk\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/,
    '单栏规则要写在 .desk 上，写在没人渲染的类上等于没写');
  /* 宿主吃的是 client.js 内联那份，不是刚算出来的 built.css：两份都要钉。 */
  assert.match(mod.internals.SKIN_CSS, /\.dl \.desk\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/,
    'client.js 内联的皮肤也要把单栏写在 .desk 上');
});

/* 容器自身的断点规则在 @container 里永远不生效，所以生成器会退回视口 @media。
   退回的块必须提到 @container 外面：写在里面就成了「容器窄 且 视口窄」的合取，
   宽窗口 + 窄面板时这条本该按视口生效的规则永远不成立。母版眼下没有这类规则，
   所以用一段 fixture 直接钉生成器行为——不然把整段退回逻辑删掉也能全绿。 */
test('容器自身断点退回视口：@media 留在 @container 外，不是两者的合取', async () => {
  const { scopeCss } = await import(new URL('../docs/design/diva-daily-ui/scope-css.mjs', import.meta.url));
  assert.equal(typeof scopeCss, 'function', '生成器要导出 fixture 入口，测试才能不读母版地验退回逻辑');

  const built = scopeCss('@media (max-width: 960px){\n.dl{ --x: 1 }\n.dl .a{ color: red }\n}\n');
  assert.deepEqual(built.report.containerSelf, ['.dl'], '要认出作用在容器自己（.dl）身上的规则');
  assert.deepEqual(built.report.container, ['960→760'], '面板内的规则仍走容器断点');

  const css = built.css;
  const containerAt = css.indexOf('@container (max-width: 760px)');
  assert.ok(containerAt === 0, '面板内规则还在容器块里');
  assert.ok(css.includes('.dl .a{ color: red }'), '不是容器自身的规则要留在 @container 内');

  const mediaAt = css.indexOf('@media (max-width: 960px)');
  assert.ok(mediaAt > 0, '容器自身的规则要退回 @media，不许丢');
  /* 括号扫描：找到 @container 块的收尾，@media 必须排在外面。 */
  let depth = 0;
  let closeAt = -1;
  for (let i = css.indexOf('{', containerAt); i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        closeAt = i;
        break;
      }
    }
  }
  assert.ok(closeAt > 0, '@container 块没有正常收尾');
  assert.ok(mediaAt > closeAt, `@media 落在 @container 里了（容器块收在 ${closeAt}，@media 在 ${mediaAt}）——那就是合取语义`);
});

/* 深色只跟外壳的 body 属性走：不许嗅探系统偏好（会和宿主外壳打架）。
   断言落在**有 `--dl-canvas` 的那个块**上：SKIN_CSS 里还有母版的 `--bg/--surface` 块，
   按字符串首次出现取会把两边搞混。 */
test('深色只认 body[data-ds-dark-theme] .dl，且四种面色都有 token', () => {
  const css = mod.internals.SKIN_CSS + mod.internals.APP_CSS;
  assert.doesNotMatch(css, /prefers-color-scheme/, '深色不跟随系统，会和宿主外壳打架');
  const marker = 'body[data-ds-dark-theme] .dl{--dl-canvas';
  const at = css.indexOf(marker);
  assert.ok(at > 0, '缺深色 token 块（要么没写，要么没带 --dl-canvas）');
  const body = css.slice(at + 'body[data-ds-dark-theme] .dl{'.length);
  const decls = body.slice(0, body.indexOf('}'));
  for (const token of ['--dl-canvas', '--dl-paper', '--dl-paper-2', '--dl-paper-3', '--dl-ink', '--dl-ink-2', '--dl-ink-3',
    '--dl-accent', '--dl-ok', '--dl-warn', '--dl-danger', '--dl-rule', '--dl-rule-soft']) {
    assert.ok(decls.includes(token), '深色缺 ' + token);
  }
  /* 不是「把背景涂黑」：底暗、字亮，两条都要成立。 */
  const hex = (name) => {
    const hit = new RegExp(name + ':(#[0-9a-fA-F]{6})').exec(decls);
    assert.ok(hit, '深色缺 ' + name + ' 的取值');
    return hit[1];
  };
  const lum = (value) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
    const to = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * to(r) + 0.7152 * to(g) + 0.0722 * to(b);
  };
  assert.ok(lum(hex('--dl-canvas')) < 0.06, '深色的画布要够暗');
  assert.ok(lum(hex('--dl-ink')) > 0.8, '深色的正文要够亮（不是把背景涂黑）');
  const ratio = (lum(hex('--dl-ink')) + 0.05) / (lum(hex('--dl-canvas')) + 0.05);
  assert.ok(ratio > 7, '正文对比度要过 AAA（实测 ' + ratio.toFixed(1) + ':1）');
});

test('深色补漏：表格斑马、对话框脚、月历空格、iframe 都不许留白底', () => {
  const css = mod.internals.APP_CSS;
  const dark = css.slice(css.indexOf('body[data-ds-dark-theme]'));
  for (const sel of ['tbody tr:nth-child(even)', '.dlg-foot', '.cal-cell.is-out', 'iframe']) {
    assert.ok(dark.includes(sel), '深色缺 ' + sel + ' 的兜底');
  }
  /* 表单控件要有 color-scheme:dark，否则下拉箭头与滚动条仍是浅色。 */
  assert.match(dark, /color-scheme:\s*dark/, '表单控件要跟着换配色方案');
});

test('旧浮层基座已清零：Dialog 与 .dl-dialog 规则一起退场', () => {
  const source = readFileSync(new URL('../plugins/dsh-daily/client.js', import.meta.url), 'utf8');
  assert.ok(!source.includes('function Dialog('), 'Dialog 被 DailyDialog 取代');
  assert.ok(!source.includes('.dl-dialog'), '旧浮层 CSS 与类名要同批删');
});

test('窄容器补充排版：表格最小宽度、计数换行、对话框按容器贴边，旧 680 视口断点清零', () => {
  const css = mod.internals.APP_CSS;
  const at = css.indexOf('@container daily (max-width: 640px)');
  assert.ok(at > 0, '缺 640 容器块（要写 @container daily，.dl 才有 container-name: daily）');
  const block = css.slice(at);
  /* 只截到这一块的结尾：后面 480 块、减动效块与深色块不该替它作证。 */
  const end = block.slice(1).search(/\n@(container|media|keyframes)/);
  const only = end > 0 ? block.slice(0, end + 1) : block;
  assert.match(only, /table\.tbl\s*\{[^}]*min-width:\s*520px/, '列要被挤爆前先给最小宽度');
  /* 横滚已有基规则 .dl .tbl-wrap{overflow-x:auto}：窄宽块里再写一遍是重复。 */
  assert.doesNotMatch(only, /\.tbl-wrap\s*\{/, '横滚交给基规则，窄宽块不许重复');
  assert.match(only, /\.sec\s*\{[^}]*flex-wrap:\s*wrap/, '标题与计数在窄宽要换行');
  /* 滚动层不在窄宽块里另写：`.pane` 的 overflow 与 `.pane-stack` 的 min-height 基规则已定，
     窄宽重复一遍是噪音（F8 同一标准）。 */
  assert.doesNotMatch(only, /\.pane-stack\s*\{/, '滚动层高度交给基规则，别在窄宽重写');
  assert.doesNotMatch(only, /\.pane\s*\{[^}]*overflow-y/, '滚动交给基规则的 .pane，别重写');
  /* 卡片内边距基规则已定，窄宽再写一个同值/近值是噪音。 */
  assert.doesNotMatch(only, /\.dl-g-card\s*\{/, '卡片内边距不要在这里再写一遍');
  /* 胶水要落在运行时真的会渲染的类上：.dl-app / .dl-chat / .dl-tabs 这一套是历史 CSS，
     写在这些类上的窄宽规则一条都不会生效（S9 第一版就踩了这个坑）。 */
  assert.doesNotMatch(only, /\.dl-app|\.dl-chat\b|\.dl-ctx\b|\.dl-tabs?\b|\.dl-bubble\b|\.dl-thread\b|\.dl-composer\b/,
    '窄宽胶水不许写给没人渲染的类');
  assert.doesNotMatch(css, /@media\s*\(max-width:\s*680px\)/, '旧视口断点与容器断点不能并存');
  assert.doesNotMatch(css, /@media\s*\(max-width:\s*940px\)/, '同上');
});

/* 选择器特异性：a=id，b=类/属性/伪类，c=元素/伪元素。只够这里用，不追求覆盖 :is() 之类。 */
function specificityOf(selector) {
  const text = selector.trim().replace(/\s+/g, ' ');
  const ids = (text.match(/#[A-Za-z0-9_-]+/g) ?? []).length;
  const classes = (text.match(/\.[A-Za-z0-9_-]+/g) ?? []).length + (text.match(/\[[^\]]*\]/g) ?? []).length
    + (text.match(/:(?!:)[A-Za-z-]+/g) ?? []).length;
  const elements = (text.match(/(^|[\s>+~])[A-Za-z][A-Za-z0-9-]*/g) ?? []).length
    + (text.match(/::[A-Za-z-]+/g) ?? []).length;
  return ids * 10000 + classes * 100 + elements;
}

test('对话框窄宽规则整族都要压过各自基规则（含 --wide），且宽度按容器算', () => {
  /* 基规则来自母版那套皮肤（SKIN_CSS），窄宽胶水在自己的 APP_CSS 里：
     运行顺序是 SKIN_CSS + APP_CSS，但特异性低的规则排在后面也照样输。 */
  const css = mod.internals.APP_CSS;
  const narrowAt = css.indexOf('@container daily (max-width: 640px)');
  assert.ok(narrowAt > 0, '缺 640 容器块');
  const narrowEnd = css.slice(narrowAt).indexOf('\n}\n');
  const narrow = css.slice(narrowAt, narrowAt + narrowEnd);

  const rules = [...narrow.matchAll(/([^\n{}]+)\{[^}]*width:\s*calc\(100cqw - 16px\)/g)]
    .map((hit) => hit[1].trim());
  /* 两条：基础浮层 + `--wide`。第一版只钉了基础那条，`--wide`（旧 551 行）删掉套件仍绿——
     而月历恰好是唯一传 `wide:true` 的浮层（client.js:6157），漏的正是最需要的那条。 */
  assert.equal(rules.length, 2, '基础浮层与 --wide 两条都要按容器宽贴边');
  for (const sel of rules) {
    const base = sel.replace(/\[open\]/g, '');
    assert.ok(mod.internals.SKIN_CSS.includes(base + '{'), '找不到对应基规则：' + base);
    /* 这里钉的是「这一族每一条都赢」：带 [open] 提特异性，并且去掉 .dl 后仍不比基规则低。 */
    assert.ok(specificityOf(sel) > specificityOf(base),
      `窄宽规则(${sel}) 特异性要高于基规则(${base})`);
    assert.ok(specificityOf(sel.replace(/^\.dl\s+/, '')) >= specificityOf(base),
      `去掉 .dl 后(${sel.replace(/^\.dl\s+/, '')})仍要不低于基规则，不然换个写法又会变回死规则`);
    assert.match(sel, /\[open\]/, '[open] 是这条规则不再靠源码顺序取胜的依据');
  }
  assert.ok(rules.some((sel) => sel.includes('claude-dialog--wide')), '--wide 那条要在（月历专用）');
  /* 宽度基准：百分比在 modal 里按初始包含块算，会宽出面板；容器单位才跟着 .dl。 */
  assert.doesNotMatch(narrow, /width:\s*calc\(100% - 16px\)/, '窄宽对话框不许再用 100% 作宽度基准');
});

test('容器查询只写在一个地方：APP_CSS 里不放第二套视口断点', () => {
  const css = mod.internals.APP_CSS;
  const media = [...css.matchAll(/@media\s*\(([^)]*)\)/g)].map((hit) => hit[1]);
  assert.deepEqual(media.filter((q) => /max-width/.test(q)), [], '视口宽度判断归生成器管');
  assert.ok(media.some((q) => /prefers-reduced-motion/.test(q)), '减动效那条要留');
});

test('对话框基座：Esc 与点遮罩两条关路都在，假宿主下不炸', () => {
  const closes = [];
  const Probe = () => mod.internals.DailyDialog({
    id: 'dlg-probe',
    title: '探针',
    open: true,
    onClose: () => closes.push('closed'),
    children: '主体',
  });
  const nodes = paint(Probe);
  const dialog = nodes.find((node) => node.props?.id === 'dlg-probe');
  assert.ok(dialog, '要画出一个 dialog');
  assert.equal(dialog.props['data-open'], 'true');
  assert.equal(typeof dialog.props.onCancel, 'function', 'Esc 走 onCancel');
  assert.equal(typeof dialog.props.onMouseDown, 'function', '点遮罩走 onMouseDown');
  let prevented = 0;
  dialog.props.onCancel({ preventDefault: () => { prevented += 1; } });
  assert.equal(prevented, 1, 'Esc 先 preventDefault，别让原生 cancel 再走一遍');
  /* 点在内容里（target 不是 dialog 自己）不许关。 */
  dialog.props.onMouseDown({ target: { nodeName: 'SPAN' } });
  assert.deepEqual(closes, ['closed'], '只有 Esc 那一下关了');
});

/* 这三条路径以前只有读码证据：假 React 不挂 ref，遮罩的正向分支和两处焦点
   在测试里恒等于空跑——把实现删掉也全绿。现在给组件注入假 dialog 节点，逐条钉住。 */
test('对话框的遮罩与焦点：删掉那几行就会红', () => {
  reset();
  const node = fakeDialogNode();
  const opener = { count: 0, focus() { this.count += 1; } };
  const savedActive = globalThis.document.activeElement;
  globalThis.document.activeElement = opener;
  const closes = [];
  const props = {
    id: 'dlg-probe',
    title: '探针',
    open: false,
    nodeProbe: node,
    onClose: () => closes.push('closed'),
    children: '主体',
  };
  const Probe = () => mod.internals.DailyDialog(props);
  try {
    let nodes = paint(Probe);
    runEffects();
    assert.equal(node.open, false, '关着不动');

    /* 打开：先 setAttribute/showModal，再把焦点从关闭键抢到 [data-autofocus]。 */
    props.open = true;
    paint(Probe);
    runEffects();
    assert.equal(node.open, true, '打开要真的 open');
    assert.deepEqual(node.calls, ['setAttribute:open', 'focus:auto'], 'open 在前、抢焦点在后');

    /* 关闭：焦点还给打开它的那个控件。 */
    props.open = false;
    paint(Probe);
    runEffects();
    assert.equal(node.open, false, '关闭要真的 close');
    assert.equal(opener.count, 1, '关闭后焦点要还给打开者');

    /* 遮罩：target 是 dialog 自己才关，子节点不关。 */
    props.open = true;
    paint(Probe);
    runEffects();
    nodes = paint(Probe);
    const dialog = nodes.find((item) => item.props?.id === 'dlg-probe');
    const baseline = closes.length;
    dialog.props.onMouseDown({ target: { nodeName: 'SPAN' } });
    assert.equal(closes.length, baseline, '点内容不关');
    dialog.props.onMouseDown({ target: node });
    assert.equal(closes.length, baseline + 1, '点遮罩要关');

    /* 卸载：父组件直接卸载（按需挂载的追溯）也要归还焦点。 */
    const restored = opener.count;
    unmount(Probe);
    assert.equal(opener.count, restored + 1, '卸载这条路径也要归还焦点');
  } finally {
    if (savedActive === undefined) delete globalThis.document.activeElement;
    else globalThis.document.activeElement = savedActive;
  }
});

/* ── 月历：42 格、/days 真数据、读不到就退回历史翻阅 ─────────────────────── */

test('月历格子：42 格、周一起、跨月首尾正确，主键是 data-cal-iso', () => {
  const nov = mod.internals.calCellsOf({ year: 2026, month: 11, today: '2026-11-26', selected: '2026-11-26' });
  assert.equal(nov.length, 42);
  assert.equal(nov[0].iso, '2026-10-26', '2026-11-01 是周日，周一起算要垫 6 格');
  assert.equal(nov[41].iso, '2026-12-06');
  assert.equal(nov.filter((cell) => cell.out).length, 12);
  assert.equal(nov.find((cell) => cell.iso === '2026-11-26').isToday, true);
  assert.equal(nov.find((cell) => cell.iso === '2026-11-26').selected, true);
  assert.equal(nov.filter((cell) => cell.isToday).length, 1);
  /* 28 天 + 无前置 + 周一开头的月份：后置要补到 42，不许只有 28 格。 */
  const feb = mod.internals.calCellsOf({ year: 2027, month: 2, today: '2027-02-10', selected: '2027-02-10' });
  assert.equal(feb.length, 42);
  assert.equal(feb[0].iso, '2027-02-01', '2027-02-01 是周一，不垫前置');
  assert.equal(feb.find((cell) => cell.iso === '2027-02-01').out, false);
  assert.equal(feb.at(-1).iso, '2027-03-14');
});

test('月历数据：只认 /dsh-daily/api/days?month=，失败回原因不回空数组', async () => {
  const asked = [];
  fakeWindow.fetch = async (url) => {
    asked.push(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        month: '2026-11',
        days: [{ date: '2026-11-25', cards: 2, attention: 1, digest: 3, brief: true, warn: 0 }],
      }),
    };
  };
  try {
    const ok = await mod.internals.fetchDays('2026-11');
    assert.deepEqual(asked, ['/dsh-daily/api/days?month=2026-11'], '只发这一条，不带别的查询参数');
    assert.equal(ok.error, null);
    assert.equal(ok.days.length, 1);
    assert.deepEqual(ok.days[0], { date: '2026-11-25', cards: 2, attention: 1, digest: 3, brief: true, warn: 0 });
    /* 白名单：多给的字段不出去，缺的按 0/false 补，但不许把整天丢掉。 */
    fakeWindow.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, days: [{ date: '2026-11-02', title: '别画这个' }] }) });
    const lean = await mod.internals.fetchDays('2026-11');
    assert.deepEqual(lean.days, [{ date: '2026-11-02', cards: 0, attention: 0, digest: 0, brief: false, warn: 0 }]);
    /* 404：days 为 null 且带原因——空月与读不到必须能分开。 */
    fakeWindow.fetch = async () => ({ ok: false, status: 404, json: async () => ({ ok: false, error: '没有这个月的档案' }) });
    const bad = await mod.internals.fetchDays('2026-11');
    assert.equal(bad.days, null, '读不到不许冒充「这个月没有记录」');
    assert.ok(String(bad.error).includes('没有这个月的档案'), '失败要带原因');
    fakeWindow.fetch = async () => { throw new Error('offline'); };
    const offline = await mod.internals.fetchDays('2026-11');
    assert.equal(offline.days, null);
    assert.ok(String(offline.error).includes('offline'), '抛错也要带原因');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('月历对话框：42 格画出来，今天的有 is-today，有记录的日子有 pill 与脚注', async () => {
  reset();
  withMainSession();
  const dayIso = stamp(0);
  /* 两条路由共用一个 fetch：/today 给空台账（历史也空），/days 给今天一天有记录。 */
  fakeWindow.fetch = async (url) => {
    if (String(url).startsWith('/dsh-daily/api/days')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          month: dayIso.slice(0, 7),
          days: [{ date: dayIso, cards: 2, attention: 1, digest: 3, brief: true, warn: 0 }],
        }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, cards: [], history: [] }) };
  };
  try {
    let nodes = render();
    await settle();
    nodes = render();
    const opener = nodes.find((node) => node.props?.['data-open-calendar'] !== undefined);
    assert.ok(opener, '日期条上要有一个真能开的月历入口');
    click(opener);
    nodes = render();
    await settle();
    nodes = render();
    const cells = byHook(nodes, 'cal-cell');
    assert.equal(cells.length, 42, '六行七列，一格不少');
    assert.ok(cells.every((cell) => typeof cell.props['data-cal-iso'] === 'string'), '每格都带 data-cal-iso');
    assert.equal(cells.filter((cell) => String(cell.props.className).includes('is-today')).length, 1, '今天只有一格');
    const day = cells.find((cell) => cell.props['data-cal-iso'] === dayIso);
    assert.ok(textOf(day).includes('1 要人'), '要点名真实字段，不编日程标题');
    assert.ok(textOf(day).includes('2 卡'));
    assert.ok(textOf(day).includes('3 推荐'));
    /* 非本月的格子不可点：它们是日历的垫脚石，不是日期。 */
    assert.equal(withClass(cells, 'is-out').every((cell) => cell.type === 'div'), true, '跨月格不许可点');
    assert.ok(textOf(nodes).includes('日程概括与历史回溯'), '头行照母版');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('月历降级：/days 读不到就换成「历史翻阅」列表，给原因与重试', async () => {
  reset();
  withMainSession();
  const history = [{ date: stamp(-2), cards: [{ title: '前天的卡', body: '正文' }] }];
  fakeWindow.fetch = async (url) => {
    if (String(url).startsWith('/dsh-daily/api/days')) {
      return { ok: false, status: 404, json: async () => ({ ok: false, error: '月视图接口没响应' }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, cards: [], history }) };
  };
  try {
    let nodes = render();
    await settle();
    nodes = render();
    click(nodes.find((node) => node.props?.['data-open-calendar'] !== undefined));
    nodes = render();
    await settle();
    nodes = render();
    assert.equal(byHook(nodes, 'cal-cell').length, 0, '读不到月视图就不画空网格');
    const fallback = byHook(nodes, 'cal-fallback')[0];
    assert.ok(fallback, '要换成历史翻阅');
    assert.ok(textOf(fallback).includes(mod.internals.dayHeading(stamp(-2), new Date())), '用真实历史日期');
    /* 卡数走 sibling `.crow-meta`：塞进 `.crow-title` 会跟着 nowrap + ellipsis 被截。 */
    const titles = byClass(nodes, 'crow-title').map(textOf);
    assert.ok(titles.includes(mod.internals.dayHeading(stamp(-2), new Date())), '标题只放日期');
    const metas = byClass(nodes, 'crow-meta').map(textOf);
    assert.ok(metas.includes('1 张卡'), '卡数是独立的一格');
    assert.ok(textOf(fallback).includes('月视图接口没响应'), '原因照原样给');
    assert.ok(textOf(nodes).includes('再试一次'), '失败要给重试');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('月历再打开时右栏回到页面选中的那一天，不留在上次点过的格子', async () => {
  reset();
  withMainSession();
  const today = stamp(0);
  fakeWindow.fetch = async (url) => {
    if (String(url).startsWith('/dsh-daily/api/days')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          month: today.slice(0, 7),
          days: [{ date: today, cards: 2, attention: 0, digest: 0, brief: true, warn: 0 }],
        }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, cards: [], history: [] }) };
  };
  try {
    let nodes = render();
    await settle();
    nodes = render();
    const opener = () => render().find((node) => node.props?.['data-open-calendar'] !== undefined);
    const inspDate = (list) => whole(byClass(list, 'cal-insp-date'));
    click(opener());
    nodes = render();
    await settle();
    nodes = render();
    assert.ok(inspDate(nodes).includes(mod.internals.dayHeading(today, new Date())), '打开时右栏是页面选中的那天');
    const other = byHook(nodes, 'cal-cell')
      .map((cell) => cell.props['data-cal-iso'])
      .find((iso) => iso !== today && iso.slice(0, 7) === today.slice(0, 7));
    assert.ok(other, '本月至少还有另一个可点的格子');
    click(byHook(nodes, 'cal-cell').find((cell) => cell.props['data-cal-iso'] === other));
    nodes = render();
    assert.ok(inspDate(nodes).includes(mod.internals.dayHeading(other, new Date())), '点格子右栏跟着换');
    click(nodes.find((node) => node.props?.['data-close-dialog'] === 'dlg-calendar'));
    nodes = render();
    assert.equal(byHook(nodes, 'cal-cell').length, 0, '关掉就不画格子');
    click(opener());
    nodes = render();
    await settle();
    nodes = render();
    assert.ok(inspDate(nodes).includes(mod.internals.dayHeading(today, new Date())), '再打开要回位到页面选中的那天');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('月历右栏徽标说真话：没有台账就不许穿「已归档」的壳', async () => {
  reset();
  const month = stamp(-40).slice(0, 7);
  const empty = month + '-01';
  const cardsOnly = month + '-02';
  const archived = month + '-03';
  fakeWindow.fetch = async (url) => {
    if (String(url).startsWith('/dsh-daily/api/days')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          month,
          days: [
            { date: cardsOnly, cards: 3, attention: 1, digest: 0, brief: false, warn: 0 },
            { date: archived, cards: 1, attention: 0, digest: 0, brief: true, warn: 0 },
          ],
        }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, cards: [], history: [] }) };
  };
  const badgeAt = async (selected) => {
    /* 每次都是新的组件身份 = 新的钩子槽，三条用例互不串状态。
       effect 不会自己跑：先 runEffects 把 /days 发出去，settle 等回包，再重画两次。 */
    const Only = () => mod.internals.CalendarDialog({ open: true, selected, today: null, onClose: () => {}, onPick: () => {} });
    paint(Only);
    runEffects();
    await settle();
    paint(Only);
    runEffects();
    return byHook(paint(Only), 'cal-focus-badge')[0];
  };

  try {
    const none = await badgeAt(empty);
    assert.equal(textOf(none), '没有台账', '没记录就说没记录');
    assert.equal(String(none.props.className).includes('badge--ok'), false, '不许用「已归档」那枚绿徽');
    const partial = await badgeAt(cardsOnly);
    assert.equal(textOf(partial), '历史台账 · 未生成简报', '有卡没简报就照实说');
    const done = await badgeAt(archived);
    assert.equal(textOf(done), '历史简报已归档', '真有简报才说已归档');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('月历关着就复位：跨月重开的第一帧就是新月份，不闪旧月网格', async () => {
  reset();
  const current = stamp(0);
  const earlier = stamp(-40);
  fakeWindow.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, month: '', days: [] }) });
  const props = { open: true, selected: current, today: null, onClose: () => {}, onPick: () => {} };
  const Only = () => mod.internals.CalendarDialog(props);
  const cellsOf = (nodes) => byHook(nodes, 'cal-cell');
  /* 只在「本月格子」上断言：42 格里有跨月垫脚石（is-out），它们属于别的月份。 */
  const inMonth = (nodes) => withClass(cellsOf(nodes), 'cal-cell').filter((cell) => !String(cell.props.className).includes('is-out'));
  try {
    let nodes = paint(Only);
    runEffects();
    await settle();
    nodes = paint(Only);
    assert.equal(inMonth(nodes)[0].props['data-cal-iso'].slice(0, 7), current.slice(0, 7), '先停在当前月');
    /* 在月历里点另一个格子（把「上次点过的格子」弄脏），再关掉。 */
    const dirty = inMonth(nodes).find((cell) => cell.props['data-cal-iso'] !== current);
    assert.ok(dirty, '本月还有别的格子可点');
    click(dirty);
    paint(Only);
    props.open = false;
    paint(Only);
    runEffects();
    /* 外面把选中日期改到上个月，然后重开：这一帧**不跑 effect**，直接看首帧。 */
    props.selected = earlier;
    props.open = true;
    const first = paint(Only);
    assert.equal(inMonth(first)[0].props['data-cal-iso'].slice(0, 7), earlier.slice(0, 7), '首帧就要是新的月份');
    const selectedCell = inMonth(first).find((cell) => cell.props['data-cal-iso'] === earlier);
    assert.ok(selectedCell, '本月里能找到页面选中的那天');
    assert.equal(selectedCell.props['aria-selected'], 'true', '选中态也直接落在页面当前选中的那天');
  } finally {
    delete fakeWindow.fetch;
  }
});

/* ── ⌘K：只跳已有实体，键盘可达 ─────────────────────────────────────────── */

test('⌘K 条目：只收已有实体（视图 / 历史日期 / 需要注意），不造工单与新闻', () => {
  const items = mod.internals.cmdItemsOf({
    attention: [{ key: 'a1', title: '时区服务没起来' }],
    history: [{ date: stamp(-2), cards: 2 }],
    index: { goals: [], tasks: [], whispers: [] },
  });
  const kinds = items.map((item) => item.kind);
  assert.deepEqual([...new Set(kinds)], ['视图', '日期', '需要注意']);
  assert.deepEqual(items.slice(0, 4).map((item) => item.title), ['Today', '工作', '任务', '悄悄话']);
  assert.ok(items.some((item) => item.title === '时区服务没起来'));
  assert.ok(items.some((item) => item.kind === '日期' && item.title === mod.internals.dayHeading(stamp(-2), new Date())));
  assert.ok(!kinds.includes('工单'), '没有 /tasks 后端，不许造工单条目');
  assert.ok(!kinds.includes('每日新闻'), '没有新闻源，不许造新闻条目');
  /* 缺省：什么都不给时只剩四个视图，面板照常可用，不抛。 */
  const bare = mod.internals.cmdItemsOf({});
  assert.equal(bare.length, 4);
  assert.deepEqual([...new Set(bare.map((item) => item.kind))], ['视图']);
});

test('⌘K 面板：↑↓ 换选中、Enter 执行、空结果给空态', () => {
  const ran = [];
  const props = {
    open: true,
    items: [
      { id: 'tab:work', kind: '视图', title: '工作', icon: 'i-list' },
      { id: 'tab:task', kind: '视图', title: '任务', icon: 'i-list' },
    ],
    onRun: (item) => ran.push(item.id),
    onClose: () => {},
  };
  const preventDefault = () => {};
  /* 组件身份要稳定：每次 paint 传同一个函数，钩子槽才落在同一个 store 上
     （每次传新箭头函数 = 每次都是新组件 = 状态被重置）。 */
  const Panel = () => mod.internals.CmdPalette(props);
  let nodes = paint(Panel);
  const inputOf = (list) => list.find((node) => node.props?.id === 'cmd-input');
  assert.ok(inputOf(nodes), '要有输入框');
  /* 选中态是 state：点完必须重画才读得到，所以每步都重新 paint 一次。 */
  inputOf(nodes).props.onKeyDown({ key: 'ArrowDown', preventDefault });
  nodes = paint(Panel);
  assert.equal(byHook(nodes, 'cmd-item')[0].props['aria-selected'], 'false');
  assert.equal(byHook(nodes, 'cmd-item')[1].props['aria-selected'], 'true');
  inputOf(nodes).props.onKeyDown({ key: 'Enter', preventDefault });
  assert.deepEqual(ran, ['tab:task']);
  nodes = paint(Panel);
  inputOf(nodes).props.onKeyDown({ key: 'ArrowUp', preventDefault });
  nodes = paint(Panel);
  assert.equal(byHook(nodes, 'cmd-item')[0].props['aria-selected'], 'true');

  /* 搜不到：给空态，不留一个空白框。 */
  inputOf(nodes).props.onChange({ target: { value: '报告' } });
  nodes = paint(Panel);
  assert.equal(byHook(nodes, 'cmd-item').length, 0);
  assert.ok(textOf(nodes).includes('没有匹配的日期、条目或视图'), '空结果要说话');
  assert.ok(!textOf(nodes).includes('任务、工单'), '占位符不许答应没有的东西');
});

test('⌘K 在假宿主不注册快捷键也不报错（没有 addEventListener）', async () => {
  reset();
  withMainSession();
  assert.equal(typeof document.addEventListener, 'undefined', '假宿主没有 addEventListener，这条用例守的就是它');
  const nodes = render();
  assert.ok(nodes.some((node) => node.props?.['data-dl'] === 'cmd-open'), '检索入口还在');
  /* 缺口令面板照常能开：键盘进不去，键还在。 */
  click(nodes.find((node) => node.props?.['data-dl'] === 'cmd-open'));
  const opened = render();
  assert.equal(opened.some((node) => node.props?.id === 'dlg-cmd'), true, '点「检索」要把面板开出来');
  await settle();
});

test('⌘K 每次打开都清空上次查询，焦点交给输入框而不是关闭键', () => {
  const props = {
    open: false,
    items: [
      { id: 'tab:work', kind: '视图', title: '工作', icon: 'i-list' },
      { id: 'tab:task', kind: '视图', title: '任务', icon: 'i-list' },
    ],
    onRun: () => {},
    onClose: () => {},
  };
  /* 组件身份稳定，props 是可变的：open 的变化才像真宿主那样驱动重开。 */
  const Panel = () => mod.internals.CmdPalette(props);
  const inputOf = (list) => list.find((node) => node.props?.id === 'cmd-input');
  let nodes = paint(Panel);
  runEffects();
  assert.equal(inputOf(nodes), undefined, '关着不画主体');

  props.open = true;
  nodes = paint(Panel);
  runEffects();
  nodes = paint(Panel);
  assert.ok(inputOf(nodes), '打开要有输入框');
  assert.equal(inputOf(nodes).props['data-autofocus'], true, '要能被 DailyDialog 认成首焦点');

  inputOf(nodes).props.onChange({ target: { value: '工作' } });
  nodes = paint(Panel);
  assert.equal(inputOf(nodes).props.value, '工作');
  props.open = false;
  paint(Panel);
  runEffects();
  props.open = true;
  /* 首帧：不跑 effect 就要是空查询——复位发生在「关」那一侧，不能等打开后的 effect。 */
  nodes = paint(Panel);
  assert.equal(inputOf(nodes).props.value, '', '再打开的第一帧就不许留着上次的查询');
  runEffects();
  nodes = paint(Panel);
  assert.equal(inputOf(nodes).props.value, '', '再打开不许留着上次的查询');
  assert.equal(byHook(nodes, 'cmd-item')[0].props['aria-selected'], 'true', '选中项也回到第一条');

  /* 没有 querySelector 的宿主：组件自己把焦点交给 #cmd-input。 */
  const focused = [];
  const saved = globalThis.document.getElementById;
  globalThis.document.getElementById = (id) => ({ id, focus: () => focused.push(id) });
  try {
    props.open = false;
    paint(Panel);
    runEffects();
    props.open = true;
    paint(Panel);
    runEffects();
    assert.deepEqual(focused, ['cmd-input'], '打开后焦点要落在输入框上，不是关闭键');
  } finally {
    if (saved === undefined) delete globalThis.document.getElementById;
    else globalThis.document.getElementById = saved;
  }
});

test('月历与 ⌘K 两个浮层恒挂：默认 data-open="false"，关着不画主体、不取数', () => {
  reset();
  withMainSession();
  const asked = [];
  fakeWindow.fetch = async (url) => {
    asked.push(String(url));
    return { ok: true, status: 200, json: async () => ({ ok: true, cards: [], history: [], days: [] }) };
  };
  try {
    const nodes = render();
    const dialogs = nodes.filter((node) => node.props?.['data-dl'] === 'dialog');
    for (const id of ['dlg-calendar', 'dlg-cmd']) {
      const dialog = dialogs.find((node) => node.props.id === id);
      assert.ok(dialog, id + ' 要恒挂（壳先就位，开的时候才填内容）');
      assert.equal(dialog.props['data-open'], 'false', id + ' 默认关着');
    }
    assert.equal(byHook(nodes, 'cal-cell').length, 0, '关着不画格子');
    assert.equal(nodes.some((node) => node.props?.id === 'cmd-input'), false, '关着不画输入框');
    /* 「关着不取数」的实证：恒挂的月历不许在关着时就去问 /days。 */
    assert.equal(asked.some((url) => url.startsWith('/dsh-daily/api/days')), false, '关着的月历不取数');
    /* 追溯不恒挂：它的内容依赖 entry，跟着内容一起进出。 */
    assert.equal(dialogs.some((node) => node.props.id === 'dlg-trace'), false, '追溯按需挂载');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('死代码清零：Segmented / pane-switch / data-pane 一个都不剩', () => {
  assert.equal(source.includes('function Segmented'), false, 'Segmented 组件已删（没有调用点）');
  assert.equal(source.includes('.dl-pane-switch'), false, 'pane-switch 样式已删');
  assert.equal(source.includes('.dl-pane-opt'), false, 'pane-opt 样式已删');
  assert.equal(source.includes('data-pane='), false, 'data-pane 三条覆盖已删');
});

/* ── 追溯页：三入口、完整链、降级与 unknown、复用重试 ───────────────────── */

/* 契约 §7 的 trace 投影：节点是目标，上游是「怎么来的」，下游是「怎么执行的」。
   工单那条是 failed_retryable，所以它应该带「重试」；回执那条只读。 */
const TRACE_STATE = {
  ok: true,
  node: { type: 'goal', id: 'goal_review', label: '把评审流程跑顺', at: '2026-11-20T01:00:00.000Z', state: 'active' },
  upstream: [
    { type: 'whisper', id: 'whisper_mail', label: '有 3 封邮件等你回', at: '2026-11-24T01:00:00.000Z', state: 'accepted' },
    { type: 'schedule', id: 'sch_review', label: '把评审材料发给评委', at: '2026-11-23T01:30:00.000Z', state: 'scheduled' },
  ],
  downstream: [
    { type: 'ticket', id: 'tkt_9', label: '固定周报模板', at: '2026-11-24T02:00:00.000Z', state: 'failed_retryable' },
    { type: 'receipt', id: 'rcpt_3', label: '回执', at: '2026-11-24T02:10:00.000Z', state: 'succeeded' },
  ],
  missing: [],
  degraded: false,
};

const TRACE_STATE_DEGRADED = {
  ok: true,
  node: { type: 'goal', id: 'goal_review', label: '把评审流程跑顺', at: '2026-11-20T01:00:00.000Z', state: 'active' },
  upstream: [{ type: 'whisper', id: 'whisper_mail', label: '有 3 封邮件等你回', at: '2026-11-24T01:00:00.000Z', state: 'accepted' }],
  downstream: [{ type: 'ticket', id: 'tkt_9', label: '固定周报模板', at: '2026-11-24T02:00:00.000Z', state: 'unknown' }],
  missing: [{ type: 'ticket', id: 'tkt_gone', label: '' }, { type: 'goal', id: 'goal_old', label: '旧目标' }],
  degraded: true,
};

const TRACE_ENTRY = { type: 'goal', id: 'goal_review' };

const STATE_WITH_TRACE = {
  ok: true,
  adapter: 'memory',
  schedules: SCHEDULE_STATE.schedules,
  goals: GOAL_STATE.goals,
};

/** 只挂 `/state`、`/trace`、orchestrator 的重试口与 Today（DailyPage 会去读）。 */
function stubTraceApi(options = {}) {
  const asked = [];
  fakeWindow.fetch = async (url, init) => {
    asked.push({ url, init });
    if (url.startsWith('/dsh-assistant/api/state')) return httpReply(200, options.state === undefined ? STATE_WITH_TRACE : options.state);
    if (url.startsWith('/dsh-assistant/api/whispers')) return httpReply(200, options.whispers === undefined ? WHISPER_STATE : options.whispers);
    if (url.startsWith('/dsh-assistant/api/trace')) {
      return httpReply(options.traceStatus === undefined ? 200 : options.traceStatus,
        options.trace === undefined ? TRACE_STATE : options.trace);
    }
    if (url.startsWith('/orchestrator/api/tickets/')) {
      return httpReply(options.retryStatus === undefined ? 200 : options.retryStatus,
        options.retry === undefined ? { retried: true } : options.retry);
    }
    if (url.startsWith('/dsh-daily/api/today')) return httpReply(200, { ok: true, cards: [], history: [] });
    return httpReply(404, { ok: false, code: 'not_found', message: '未知操作' });
  };
  return asked;
}

/** 直接挂追溯面板：稳定的一层薄壳，进去时把 entry 交给面板（钩子归这层壳）。 */
function panelOf(entry) {
  return function TraceProbe() {
    return mod.internals.TracePanel({ entry, onClose: () => {} });
  };
}

/** 动作后的重绘：动作落地 → 渲染登记刷新 → 跑 effect → 等落地 → 画。 */
async function repaintPanel(panel) {
  await settle();
  await settle();
  paint(panel);
  runEffects();
  await settle();
  await settle();
  return paint(panel);
}

test('追溯面板：加载中 / 读取失败 / 契约不符都算失败，不拿空白冒充', async () => {
  const panel = panelOf(TRACE_ENTRY);
  reset();
  fakeWindow.fetch = () => new Promise(() => {});
  let nodes = paint(panel);
  assert.equal(withClass(nodes, 'is-skel').length, 2, '读取中给两行骨架，不摆空白');
  assert.equal(withClass(nodes, 'empty-state').length, 0, '读取中不许摆空态');

  reset();
  stubTraceApi({ traceStatus: 500, trace: { ok: false, code: 'store_error', message: '追溯库读不到' } });
  paint(panel);
  runEffects();
  await settle();
  nodes = paint(panel);
  const bad = withClass(nodes, 'row--lead')[0];
  assert.ok(bad && textOf(bad).includes('store_error'), '失败要带 code');
  assert.ok(textOf(bad).includes('追溯库读不到'), '失败要带原文，不泛化');

  /* 缺 degraded（或数组位置给对象）→ 契约不符，按失败算，不画半条链。 */
  reset();
  stubTraceApi({ trace: { ok: true, node: TRACE_STATE.node, upstream: [], downstream: [], missing: [] } });
  paint(panel);
  runEffects();
  await settle();
  nodes = paint(panel);
  const mismatch = withClass(nodes, 'row--lead')[0];
  assert.ok(mismatch && textOf(mismatch).includes('degraded'), '缺 degraded 要按契约不符失败');
});

test('追溯面板：节点、上游来源、下游工单与回执按宿主给的顺序画', async () => {
  const panel = panelOf(TRACE_ENTRY);
  reset();
  const asked = stubTraceApi();
  paint(panel);
  runEffects();
  await settle();
  const nodes = paint(panel);
  const all = textOf(nodes);
  assert.ok(asked.some((entry) => entry.url === '/dsh-assistant/api/trace?type=goal&id=goal_review'), '按 type/id 去问');
  assert.ok(all.includes('把评审流程跑顺'), '节点标题');
  assert.ok(all.includes('goal_review'), '节点 id');
  assert.ok(all.includes('上游：这条是怎么来的'));
  assert.ok(all.includes('下游：怎么执行的'));
  assert.ok(all.includes('有 3 封邮件等你回'), '上游第一条');
  assert.ok(all.includes('把评审材料发给评委'), '上游第二条');
  assert.ok(all.includes('固定周报模板'), '下游工单');
  assert.ok(all.includes('回执'), '下游回执');
  assert.ok(all.includes('失败（可重试）'), '执行态用词表');
  assert.equal(withClass(nodes, 'dl-trace-degraded').length, 0, '没断点就不摆断点块');
});

test('追溯面板：degraded 时把缺的引用逐条点名，已有字段照常显示', async () => {
  const panel = panelOf(TRACE_ENTRY);
  reset();
  stubTraceApi({ trace: TRACE_STATE_DEGRADED });
  paint(panel);
  runEffects();
  await settle();
  const nodes = paint(panel);
  const all = textOf(nodes);
  assert.ok(all.includes('这条链有断点'), '降级要说出来');
  assert.ok(all.includes('这张工单的记录找不到了'), '缺的工单要按类型点名');
  assert.ok(all.includes('这个目标的记录找不到了'), '缺的目标也要点名');
  assert.ok(all.includes('旧目标（goal_old）'), '缺的引用带上已知的 label 与 id');
  assert.ok(all.includes('把评审流程跑顺'), '已有字段照常显示，不空白');
  assert.ok(all.includes('有 3 封邮件等你回'), '上游照常显示');
  assert.equal(withClass(nodes, 'dl-trace-degraded').length, 1);
});

test('追溯面板：宿主标了降级但没给缺哪几处时，只说实话，不编引用', async () => {
  const panel = panelOf(TRACE_ENTRY);
  reset();
  stubTraceApi({ trace: { ...TRACE_STATE, degraded: true, missing: [] } });
  paint(panel);
  runEffects();
  await settle();
  const nodes = paint(panel);
  assert.ok(textOf(nodes).includes('宿主标了降级，但没说缺哪几处'), '缺信息就明说');
  assert.equal(withClass(nodes, 'dl-trace-missing-row').length, 0, '不凭空造缺的引用');
});

test('追溯面板：state 认不出来就画原词，unknown 就写「未知」，不猜成功失败', async () => {
  const panel = panelOf(TRACE_ENTRY);
  reset();
  stubTraceApi({
    trace: {
      ...TRACE_STATE,
      node: { ...TRACE_STATE.node, state: 'unknown' },
      downstream: [{ type: 'ticket', id: 'tkt_9', label: '固定周报模板', state: 'sideways' }],
    },
  });
  paint(panel);
  runEffects();
  await settle();
  const nodes = paint(panel);
  const all = textOf(nodes);
  const pills = withClass(nodes, 'dl-trace-pill').map(textOf);
  assert.ok(pills.includes('未知'), 'unknown 画「未知」');
  assert.ok(pills.includes('sideways'), '不认识的词照原样');
  assert.ok(!all.includes('失败（可重试）'), '不把认不出的状态猜成可重试');
  assert.equal(withClass(nodes, 'dl-trace-retry').length, 0, '状态不明就不给重试键');
});

test('追溯面板：只有失败可重试的工单给「重试」，走既有 orchestrator 入口', async () => {
  const panel = panelOf(TRACE_ENTRY);
  reset();
  const asked = stubTraceApi();
  paint(panel);
  runEffects();
  await settle();
  let nodes = paint(panel);
  const retryButtons = withClass(nodes, 'dl-trace-retry');
  assert.equal(retryButtons.length, 1, '只有 failed_retryable 那一张有重试');
  click(retryButtons[0]);
  nodes = await repaintPanel(panel);
  const post = asked.find((entry) => entry.url === '/orchestrator/api/tickets/tkt_9/retry');
  assert.ok(post, '走既有重试口，不新造');
  assert.equal(post.init.method, 'POST');
  assert.equal(post.init.headers['x-orchestrator-request'], '1', '要带上游闸门头');
  assert.ok(textOf(nodes).includes('已重新派发这张工单'), '成功要说清楚');
  const traceCalls = asked.filter((entry) => entry.url.startsWith('/dsh-assistant/api/trace'));
  assert.ok(traceCalls.length >= 2, '重试后重读追溯');
});

test('追溯面板：重试被拒时说 code 与原因，不报成功', async () => {
  const panel = panelOf(TRACE_ENTRY);
  reset();
  stubTraceApi({ retryStatus: 400, retry: { error: 'notRetryable', message: '这张工单不能再重试' } });
  paint(panel);
  runEffects();
  await settle();
  const nodes = paint(panel);
  click(withClass(nodes, 'dl-trace-retry')[0]);
  const next = await repaintPanel(panel);
  const all = textOf(next);
  assert.ok(all.includes('重试没成功（notRetryable）：这张工单不能再重试'), '错误落在那一行');
  assert.ok(!all.includes('已重新派发'), '失败不能报成功');
});

test('追溯面板的纯函数：投影白名单、半条引用、重试条件、状态词与缺口文案', () => {
  const { traceOf, traceRetryableOf, traceStateOf, traceMissingTextOf, traceDegradedOf } = mod.internals;
  assert.equal(traceOf(null), null);
  assert.equal(traceOf({ ok: true }), null, '缺 node 是契约不符');
  assert.equal(traceOf({ node: TRACE_STATE.node, upstream: [], downstream: [], missing: [] }), null, '缺 degraded 是契约不符');
  assert.equal(traceOf({ ...TRACE_STATE, upstream: {} }), null, '数组位置给了对象是契约不符');

  const projection = traceOf(TRACE_STATE);
  assert.equal(projection.node.id, 'goal_review');
  assert.equal(projection.upstream.length, 2);
  assert.deepEqual(projection.upstream[0], {
    type: 'whisper', id: 'whisper_mail', label: '有 3 封邮件等你回', at: '2026-11-24T01:00:00.000Z', state: 'accepted',
  });
  assert.deepEqual(traceOf({ ...TRACE_STATE, upstream: [{ type: 'goal' }, { id: 'x' }, null] }).upstream, [], '半条引用不画');

  assert.equal(traceRetryableOf({ type: 'ticket', state: 'failed_retryable' }), true);
  assert.equal(traceRetryableOf({ type: 'ticket', state: 'failed_terminal' }), false, '终局不给重试');
  assert.equal(traceRetryableOf({ type: 'ticket', state: 'succeeded' }), false);
  assert.equal(traceRetryableOf({ type: 'goal', state: 'failed_retryable' }), false, '只有工单能重试');

  assert.equal(traceStateOf({ state: 'unknown' }).label, '未知');
  assert.equal(traceStateOf({ state: 'failed_retryable' }).label, '失败（可重试）');
  assert.equal(traceStateOf({ state: 'sideways' }).label, 'sideways', '认不出的词画原词');
  assert.equal(traceStateOf({ state: '' }), null);

  assert.equal(traceMissingTextOf({ type: 'ticket' }), '这张工单的记录找不到了');
  assert.equal(traceMissingTextOf({ type: 'goal' }), '这个目标的记录找不到了');
  assert.equal(traceMissingTextOf({ type: 'whisper' }), '这条悄悄话的记录找不到了');

  assert.equal(traceDegradedOf({ degraded: true, missing: [] }), true);
  assert.equal(traceDegradedOf({ degraded: false, missing: [{ type: 'ticket', id: 'x' }] }), true, 'missing 非空也算降级');
  assert.equal(traceDegradedOf({ degraded: false, missing: [] }), false);
});

test('追溯入口：任务详情、工作目标详情、悄悄话每条都能打开追溯（type 各自对）', async () => {
  const opened = [];
  const onOpenTrace = (entry) => opened.push(entry);

  /* 任务：行里不再挂追溯（一层表格行已经有两层点击），入口在详情卡头，问 schedule。 */
  reset();
  withMainSession();
  stubTraceApi();
  const tasksView = () => mod.internals.TasksView({ onOpenTrace });
  let nodes = paint(tasksView);
  runEffects();
  await settle();
  nodes = paint(tasksView);
  nodes = openTaskDetail(nodes, '把评审材料发给评委', tasksView);
  const rowTrace = flattenTree(withClass(nodes, 'det-top')[0]).filter((node) => textOf(node) === '追溯');
  assert.equal(rowTrace.length, 1, '每条安排的详情都留一个追溯入口');
  click(rowTrace[0]);
  assert.deepEqual(opened[0], { type: 'schedule', id: 'sch_review' });

  /* 工作目标详情：问 goal */
  opened.length = 0;
  reset();
  withMainSession();
  stubTraceApi();
  const workView = () => mod.internals.WorkView({ onOpenTrace });
  paint(workView);
  runEffects();
  await settle();
  nodes = paint(workView);
  click(goalOf(nodes, '把评审流程跑顺'));
  nodes = paint(workView);
  const goalTrace = nodes.find((node) => textOf(node) === '追溯');
  assert.ok(goalTrace, '目标详情要有追溯入口');
  click(goalTrace);
  assert.deepEqual(opened[0], { type: 'goal', id: 'goal_review' });

  /* 悄悄话：每条都留入口，问 whisper（S7 起入口收进 .wh-act，文本就叫「追溯」） */
  opened.length = 0;
  reset();
  withMainSession();
  stubTraceApi();
  const whisperViewWithTrace = () => mod.internals.WhisperView({ onOpenTrace });
  paint(whisperViewWithTrace);
  runEffects();
  await settle();
  nodes = paint(whisperViewWithTrace);
  const units = byHook(nodes, 'whisper');
  assert.equal(units.length, 5, '每条都留一个追溯入口');
  const trace = flattenTree(units[0]).find((node) => node.type === 'button' && textOf(node) === '追溯');
  assert.ok(trace, '缺追溯键');
  click(trace);
  assert.deepEqual(opened[0], { type: 'whisper', id: 'whisper_mail' });
  assert.equal(withClass(nodes, 'dl-whisper-item').length, 0, '旧单元类已经清零');
});

test('追溯面板：开成对话框，关掉后原页还在，页签仍是四个', async () => {
  reset();
  withMainSession();
  const traceAsked = stubTraceApi();
  render(); await settle();
  const nodes = await goto('任务');
  assert.equal(byHook(nodes, 'stage').length, 4, '四个 stage 都在');
  assert.equal(byHook(nodes, 'stage').filter((node) => node.props.hidden !== true).length, 1, '只有当前页可见');
  /* 追溯键已经搬进详情卡头：先开那一行，再点「追溯」。 */
  const row = taskRowOf(nodes, '把评审材料发给评委');
  click(taskTitleOf(row));
  const opened = render();
  click(opened.filter((node) => textOf(node) === '追溯')[0]);
  render();
  await settle();
  await settle();
  const after = render();
  const dialog = after.find((node) => node.type === 'dialog' && node.props.id === 'dlg-trace');
  assert.ok(dialog, '追溯要开成对话框，不再是压进 stage 的内联面板');
  assert.equal(dialog.props['data-dl'], 'dialog');
  assert.equal(dialog.props['data-open'], 'true');
  assert.equal(dialog.props.className, 'claude-dialog', '壳用母版的 .claude-dialog');
  assert.equal(tabsOf(after).length, 4, '页签还是四个，不加追溯');
  /* 计划原文是 `textOf(byHook(nodes,'stage')[0]).length > 0`，但浅层 textOf 对
     组件元素只拿得到空串（stage 的 children 是 <TodayView> 这种元素，不是文本）。
     换成等价且更硬的写法：摊平当前页，那一行确实还在树里。 */
  assert.ok(whole(stageNodes(after, 'task')).includes('把评审材料发给评委'),
    '打开弹窗时原来的页还在，不卸载');
  assert.ok(textOf(after).includes('上游：这条是怎么来的'), '内容照旧');
  assert.ok(after.some((node) => node.props?.['data-close-dialog'] === 'dlg-trace'), '缺关闭键');
  for (const word of ['复制要点', '标记看过', '转任务', '转目标']) {
    assert.ok(!textOf(after).includes(word), `不要凭空造「${word}」键`);
  }
  /* 行级追溯按自己的实体去问：任务的安排行必须是 schedule，别被 goal/ticket 的旁证蒙过去。 */
  assert.ok(
    traceAsked.some((call) => String(call.url).includes('type=schedule')),
    '点安排行的追溯要按 type=schedule 去问',
  );
  /* D6：对话框压在 .dl 内，四个 stage 的 hidden 只由 tab 决定，页面不让位。 */
  assert.equal(byHook(after, 'stage').filter((node) => node.props.hidden !== true).length, 1,
    '开着追溯时也只有当前页可见——别的页本来就该藏着，不是被追溯压的');

  click(after.find((node) => node.props?.['data-close-dialog'] === 'dlg-trace'));
  const closed = render();
  assert.ok(!textOf(closed).includes('上游：这条是怎么来的'), '关掉后内容收起');
  /* 计划写的是「data-open 变 false」，但追溯按需挂载（壳跟着 entry 走）：关掉就是卸载。
     等价且更严：整枚 dialog 已不在树里。 */
  assert.equal(closed.some((node) => node.type === 'dialog' && node.props.id === 'dlg-trace'), false,
    '关掉后追溯对话框整个卸载');
  assert.equal(byHook(closed, 'stage').length, 4, '收起追溯后四页仍常驻');
  assert.equal(tabsOf(closed).length, 4);
});

/* ── 个人助手：面板与 Today 的两区 ──────────────────────────────────────────── */

const ASSIST_CONFIG = {
  version: 1,
  enabled: true,
  timeZone: 'Asia/Shanghai',
  attention: {
    everyMinutes: 15,
    sources: { todolist: true, tickets: true, proposals: true, schedules: true, todos: true, goals: false },
  },
  digest: { at: '08:30', days: 'daily', missed: 'skip', maxItems: 8, language: 'zh', length: 'short', topics: [] },
  failure: { maxConsecutive: 3 },
  retentionDays: 30,
  paths: { repoRoot: '' },
};

const ASSIST_STATUS = {
  ok: true,
  status: {
    enabled: true,
    paused: false,
    everyMinutes: 15,
    lastScanAt: '2026-11-23T02:00:00.000Z',
    nextScanAt: '2026-11-23T02:15:00.000Z',
    consecutiveFailures: 0,
    lastError: null,
    problems: [],
    running: false,
  },
  memory: { cards: 80, cardUpdatedAt: null, lastRecapAt: '2026-11-22T13:40:53.763Z', recallInjectionEnabled: true },
};

/** 邮件筛选接口的默认回包：模式「收全部、排除噪声」，带一条主题与一条发件人排除。 */
const MAIL_FILTER = {
  ok: true,
  connected: true,
  enabled: true,
  revision: 2,
  mode: 'exclude',
  preference: '评估对用户高价值的，忽略任何营销和社交媒体通知。',
  updatedAt: '2026-11-25T12:00:00.000Z',
  reason: '收全部新邮件，只排掉营销与社交通知。',
  warnings: ['「高价值」交给评估阶段，未设包含条件。'],
  config: {
    pollSeconds: 60,
    observeNewMail: true,
    matchAll: true,
    subjectAny: [],
    fromAny: [],
    excludeSubjectAny: [{ text: '促销' }],
    excludeFromAny: [{ address: 'twitter.com' }],
    filterPreference: '评估对用户高价值的，忽略任何营销和社交媒体通知。',
    filterUpdatedAt: '2026-11-25T12:00:00.000Z',
    filterReason: '收全部新邮件，只排掉营销与社交通知。',
    filterWarnings: ['「高价值」交给评估阶段，未设包含条件。'],
  },
};

/** 把四个接口都挂上；每个用例可以只改一段。 */
function stubAssistant(overrides = {}) {
  const asked = [];
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
  fakeWindow.fetch = async (url, init) => {
    asked.push({ url, init });
    const method = (init && init.method) || 'GET';
    if (url.startsWith('/dsh-daily/api/config') && method === 'GET') {
      return reply(200, { ok: true, config: overrides.config || ASSIST_CONFIG, problems: overrides.problems || [], present: true });
    }
    if (url.startsWith('/dsh-daily/api/config')) {
      return reply(overrides.saveStatus || 200, overrides.saveBody || { ok: true, config: overrides.config || ASSIST_CONFIG, problems: [] });
    }
    if (url.startsWith('/dsh-daily/api/status')) return reply(200, overrides.status || ASSIST_STATUS);
    if (url.startsWith('/dsh-daily/api/run')) {
      return reply(200, overrides.runBody || { ok: true, ranAt: '2026-11-23T02:05:00.000Z', attention: 2, warnings: 1 });
    }
    if (url.startsWith('/dsh-connectors/api/google/mail-filter')) {
      if (method === 'POST') return reply(overrides.mailFilterStatus || 200, overrides.mailFilterPost || MAIL_FILTER);
      return reply(overrides.mailFilterGetStatus || 200, overrides.mailFilterGet || MAIL_FILTER);
    }
    return reply(404, { ok: false });
  };
  return asked;
}

function assistantPage() {
  const { registered } = runApply();
  return registered.find((entry) => entry.def.name === 'main' && entry.def.key === 'assistant').render;
}

/** 面板挂载要先跑一次 effect（里面在读接口），等它落地，再画一次。 */
async function openAssistant() {
  reset();
  const Page = assistantPage();
  paint(Page);
  runEffects();
  await settle();
  return { Page, nodes: paint(Page) };
}

/** 子卡片在第一屏之后才挂上（父组件先渲染「正在读配置」），它们的 effect 要再跑一轮。 */
async function openAssistantDeep() {
  const opened = await openAssistant();
  runEffects();
  await settle();
  return { Page: opened.Page, nodes: paint(opened.Page) };
}

const byText = (nodes, text) => nodes.find((node) => textOf(node) === text);

test('个人助手面板：五段都在，状态徽标与只读记忆块说真话', async () => {
  stubAssistant();
  try {
    const { nodes } = await openAssistant();
    const all = whole(nodes);
    for (const section of ['总览', '每日任务', '内容偏好', '数据源', '失败与保留', '记忆（只读）', '邮件筛选']) {
      assert.ok(all.includes(section), '缺这一段：' + section);
    }
    const pill = byClass(nodes, 'dl-assist-pill')[0];
    assert.ok(pill, '缺状态徽标');
    assert.equal(textOf(pill), '运行中');
    assert.deepEqual(byClass(nodes, 'dl-assist-mem').map(textOf).join('|'), '80记忆卡条数11-22 21:40最近一次 recap开自动召回');
    assert.ok(all.includes('10:00'), '上次扫描时间要显示');
    assert.ok(all.includes('5–240'), '间隔的取值区间要写出来');
    assert.ok(all.includes('生成推荐'));
  } finally {
    delete fakeWindow.fetch;
  }
});

test('个人助手：八节都换成 sec + panel，旧卡片壳清零，表单字段原样还在', async () => {
  stubAssistant();
  try {
    const { nodes } = await openAssistantDeep();
    /* 八节 = 总览 / 了解用户 / 每日任务 / 内容偏好 / 数据源 / 失败与保留 / 记忆 / 邮件筛选。 */
    assert.equal(byHook(nodes, 'sec').length, 8, '八节都要挂 sec 钩子');
    assert.equal(byClass(nodes, 'dl-assist-card').length, 0, '旧卡片壳退场');
    /* D3：与 Today / 工作 / 任务 的 SecGroup 同构——钩子挂在 .sec 头行上、计数单独一格、
       .sec-group 只带 id。结构定位走 group id + 钩子，类名只用来判「带这个类」。 */
    const secs = byHook(nodes, 'sec');
    assert.ok(secs.every((sec) => withClass([sec], 'sec').length === 1), 'data-dl="sec" 要挂在 .sec 头行上');
    const groups = secGroupsOf(nodes);
    assert.equal(groups.length, 8, '八组');
    assert.ok(groups.every((group) => group.props['data-dl'] === undefined), '.sec-group 不许再挂 sec 钩子');
    for (const group of groups) {
      const inner = flattenTree(group);
      assert.equal(withClass(inner, 'sec').length, 1, '.sec 头行要在组里（不再自己画 h3）');
      assert.ok(withClass(inner, 'panel').length >= 1, '内容装进 .panel');
    }
    const counts = byHook(nodes, 'sec-count').map((node) => textOf(node));
    assert.equal(counts.length, 8, '每节都要有计数格');
    /* 计数必须是真算出来的：这份夹具是 enabled / 15 分钟 08:30 / 0 主题 / 5 路开 / 连败 3 / 80 卡。 */
    assert.deepEqual(
      [...counts].sort(),
      ['0 个主题', '0 个工作区', '5/6 路', '80 张卡', '已开启', '每 15 分钟 · 08:30', '收全部新邮件，排除噪声', '连败 3 次暂停'].sort(),
      '计数要来自夹具里的真值，不许写死套话',
    );
    const all = whole(nodes);
    for (const section of ['总览', '了解用户', '每日任务', '内容偏好', '数据源', '失败与保留', '记忆（只读）', '邮件筛选']) {
      assert.ok(all.includes(section), '缺这一段：' + section);
    }
    /* 换壳不许动逻辑：筛选表单的输入与两个动作键仍在。 */
    assert.ok(all.includes('收信偏好'), '邮件筛选的偏好框还在');
    assert.ok(all.includes('更新筛选'), '邮件筛选的动作键还在');
    assert.ok(nodes.some((node) => node.type === 'textarea'), '偏好框还是 textarea');
    assert.ok(byClass(nodes, 'dl')[0], '仍然挂 .dl 作用域');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('个人助手面板：邮件筛选说清当前模式与条件，并预填偏好', async () => {
  stubAssistant();
  try {
    const { nodes } = await openAssistantDeep();
    const all = whole(nodes);
    assert.ok(all.includes('邮件筛选'), '缺「邮件筛选」这一段');
    const area = nodes.find((node) => node.type === 'textarea');
    assert.ok(area, '缺偏好文本域');
    assert.equal(area.props.value, MAIL_FILTER.preference, '文本域要预填已存偏好');
    assert.equal(typeof area.props.onChange, 'function');
    assert.ok(all.includes('当前：收全部新邮件，排除噪声'), '要说清现在的模式');
    assert.ok(all.includes('排除主题：促销'));
    assert.ok(all.includes('排除发件人：twitter.com'));
    assert.ok(all.includes('生成时的提醒：「高价值」交给评估阶段，未设包含条件。'));
    assert.ok(all.includes('更新筛选'));
    assert.ok(all.includes('改回不过滤'));
  } finally {
    delete fakeWindow.fetch;
  }
});

test('个人助手面板：点更新筛选 → POST 偏好，回包后说清写了什么，不自己编条件', async () => {
  const applied = {
    ...MAIL_FILTER,
    revision: 3,
    mode: 'include',
    config: {
      ...MAIL_FILTER.config,
      matchAll: false,
      subjectAny: [{ text: '评审' }, { text: '合同' }],
      fromAny: [{ address: 'boss@example.com' }],
      excludeSubjectAny: [],
      excludeFromAny: [],
    },
    plan: { mode: 'include', reason: '按你说的只收评审和合同。', warnings: ['发件人只写了这一个。'] },
  };
  const asked = stubAssistant({ mailFilterPost: applied });
  try {
    const { Page, nodes } = await openAssistantDeep();
    nodes.find((node) => node.type === 'textarea').props.onChange({ target: { value: '只收评审和合同，发件人是 boss@example.com' } });
    const button = byText(paint(Page), '更新筛选');
    assert.ok(button, '缺「更新筛选」按钮');
    click(button);
    await settle();
    const after = paint(Page);
    const post = asked.find((entry) => entry.url.startsWith('/dsh-connectors/api/google/mail-filter') && entry.init?.method === 'POST');
    assert.ok(post, '更新要发 POST');
    assert.deepEqual(JSON.parse(post.init.body), { preference: '只收评审和合同，发件人是 boss@example.com' });
    const all = whole(after);
    assert.ok(all.includes('筛选已写进 Superagent 的 Gmail 来源。'), '成功要给一句话');
    assert.ok(all.includes('当前：只收匹配的新邮件'), '模式要用回包里的，不是本地的');
    assert.ok(all.includes('主题包含：评审、合同'));
    assert.ok(all.includes('发件人包含：boss@example.com'));
    assert.ok(all.includes('模型理由：按你说的只收评审和合同。'));
    assert.ok(all.includes('警告：发件人只写了这一个。'));
  } finally {
    delete fakeWindow.fetch;
  }
});

test('个人助手面板：偏好落不成条件时照实说没改，并列出要补的信息', async () => {
  stubAssistant({
    mailFilterStatus: 422,
    mailFilterPost: {
      ok: false, code: 'preference_too_vague', message: '这句偏好还落不成条件，配置未改动',
      questions: ['「重要」指哪几类邮件？'], warnings: [],
    },
  });
  try {
    const { Page, nodes } = await openAssistantDeep();
    nodes.find((node) => node.type === 'textarea').props.onChange({ target: { value: '只看重要的' } });
    click(byText(paint(Page), '更新筛选'));
    await settle();
    const all = whole(paint(Page));
    assert.ok(all.includes('这句偏好还落不成条件，配置未改动'), '要原样带回宿主的话');
    assert.ok(all.includes('要补的信息：「重要」指哪几类邮件？'));
    assert.equal(all.includes('筛选已写进'), false, '没写成功就不能说写了');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('个人助手面板：改回不过滤 → POST {reset:true}，回包后模式变回不过滤', async () => {
  const asked = stubAssistant({
    mailFilterPost: {
      ...MAIL_FILTER,
      mode: 'all',
      warnings: [],
      config: { ...MAIL_FILTER.config, excludeSubjectAny: [], excludeFromAny: [], filterReason: '已改回不过滤' },
    },
  });
  try {
    const { Page, nodes } = await openAssistantDeep();
    click(byText(nodes, '改回不过滤'));
    await settle();
    const post = asked.find((entry) => entry.url.startsWith('/dsh-connectors/api/google/mail-filter') && entry.init?.method === 'POST');
    assert.ok(post, '撤销要发 POST');
    assert.deepEqual(JSON.parse(post.init.body), { reset: true });
    const all = whole(paint(Page));
    assert.ok(all.includes('已改回不过滤，所有新邮件都会进评估。'));
    assert.ok(all.includes('当前：收全部新邮件，不过滤'));
    assert.equal(all.includes('排除主题：促销'), false, '撤销后不能再显示旧排除项');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('个人助手面板：连接器接口读不到时直说读不到，不摆默认条件', async () => {
  stubAssistant({ mailFilterGetStatus: 404, mailFilterGet: { ok: false, message: '未知操作' } });
  try {
    const { nodes } = await openAssistantDeep();
    const all = whole(nodes);
    assert.ok(all.includes('读不到筛选配置：未知操作'));
    assert.equal(all.includes('当前：收全部新邮件'), false, '读不到时不能假装知道模式');
    assert.ok(all.includes('邮件筛选'), '这一段本身要还在，并说明去哪儿看');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('个人助手面板自带样式与 .dl 作用域：另一个主面板不会替它带 CSS', async () => {
  stubAssistant();
  try {
    const { nodes } = await openAssistant();
    const styles = nodes.filter((node) => node.type === 'style');
    assert.equal(styles.length, 1, '样式必须随这一页一起渲染，否则整页裸奔');
    assert.equal(styles[0].props['data-plugin'], 'dsh-daily');
    assert.ok(textOf(styles[0]).includes('.dl-assist'), '样式里要有面板自己的规则');
    assert.ok(byClass(nodes, 'dl')[0], '根元素要挂 .dl，--dl-* 变量才生效');
    /* 受控控件必须挂 onChange：只挂 onInput 时 React 会把它渲染成只读字段。 */
    const numeric = nodes.filter((node) => node.props && node.props.type === 'number');
    assert.ok(numeric.length >= 3, '数字框应该有好几个');
    assert.ok(numeric.every((node) => typeof node.props.onChange === 'function'), '数字框要能改');
    assert.equal(numeric.some((node) => typeof node.props.onInput === 'function'), false);
    const area = nodes.find((node) => node.type === 'textarea');
    assert.ok(area, '缺兴趣主题文本域');
    assert.equal(typeof area.props.onChange, 'function', '文本域也要能改');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('个人助手面板：改间隔再保存 → PUT 带完整配置，成功后说已保存', async () => {
  const asked = stubAssistant();
  try {
    const { Page, nodes } = await openAssistant();
    const interval = nodes.find((node) => node.props && node.props.type === 'number' && node.props.value === '15');
    assert.ok(interval, '找不到扫描间隔那个输入框');
    interval.props.onChange({ target: { value: '30' } });
    const dirty = paint(Page);
    const save = byText(dirty, '保存修改');
    assert.ok(save, '改过之后按钮应变成「保存修改」');
    click(save);
    await settle();
    const after = paint(Page);
    const put = asked.find((entry) => entry.init && entry.init.method === 'PUT');
    assert.ok(put, '保存应发 PUT');
    const body = JSON.parse(put.init.body);
    assert.equal(body.attention.everyMinutes, 30);
    assert.deepEqual(Object.keys(body.attention.sources).length, 6, '保存要带完整配置，不能只发改过的那一格');
    assert.ok(whole(after).includes('已保存'), '成功要给一句话');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('个人助手面板：保存被拒（400）时逐条列出 problems，不改口说保存了', async () => {
  stubAssistant({
    saveStatus: 400,
    saveBody: { ok: false, problems: ['attention.everyMinutes 要在 5–240 之间', 'digest.topics 至少 3 条'], config: ASSIST_CONFIG },
  });
  try {
    const { Page, nodes } = await openAssistant();
    const interval = nodes.find((node) => node.props && node.props.type === 'number' && node.props.value === '15');
    interval.props.onChange({ target: { value: '300' } });
    click(byText(paint(Page), '保存修改'));
    await settle();
    const all = whole(paint(Page));
    assert.ok(all.includes('attention.everyMinutes 要在 5–240 之间'));
    assert.ok(all.includes('digest.topics 至少 3 条'));
    assert.ok(all.includes('没有保存'));
    assert.ok(!all.includes('已保存，下次扫描生效'), '被拒就不能说保存成功');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('个人助手面板：立即扫描 → POST kind=scan，回来刷新状态并报条数', async () => {
  const asked = stubAssistant();
  try {
    const { Page, nodes } = await openAssistant();
    click(byText(nodes, '立即扫描一次'));
    await settle();
    const post = asked.find((entry) => entry.url.startsWith('/dsh-daily/api/run'));
    assert.ok(post, '应发 POST /run');
    assert.equal(JSON.parse(post.init.body).kind, 'scan');
    assert.ok(whole(paint(Page)).includes('梳理完成：2 条需要注意，1 条源告警'));
  } finally {
    delete fakeWindow.fetch;
  }
});

test('个人助手面板：读不到配置时直说读不到，不摆默认值', async () => {
  fakeWindow.fetch = async () => ({ ok: false, status: 503, json: async () => ({ ok: false, message: 'x' }) });
  try {
    const { nodes } = await openAssistant();
    const all = whole(nodes);
    assert.ok(all.includes('读不到配置'));
    assert.ok(!all.includes('不是 config'), '读不到就是读不到');
    assert.equal(byClass(nodes, 'dl-assist-pill').length, 1);
  } finally {
    delete fakeWindow.fetch;
  }
});

test('Today：需要注意与她要说的都在母版分区里，不借按天分区头、也不摆 worker 的假卡', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({
    date: stamp(0),
    cards: [{ title: 'worker 的卡', body: '内容' }],
    html: null,
    history: [],
    brief: {
      ranAt: '2026-11-23T02:00:00.000Z',
      attention: [{
        key: 'todolist:DV-X-001',
        title: '一件要人决定的事',
        why: '状态：waiting-user',
        severity: 'high',
        source: { type: 'todolist', id: 'DV-X-001' },
        evidence: 'TODOLIST.md:11',
      }],
      warnings: [{ source: 'tickets', reason: '宿主回了 HTTP 403' }],
      error: null,
    },
  }));
  try {
    render();
    await settle();
    const nodes = render();
    const all = whole(nodes);
    assert.ok(all.includes('需要注意'));
    assert.ok(all.includes('想了解'));
    assert.ok(all.includes('一件要人决定的事'));
    assert.ok(all.includes('状态：waiting-user'));
    assert.ok(all.includes('TODOLIST.md:11'));
    assert.ok(all.includes('HTTP 403'), '读不到的源要说出来');
    assert.ok(all.includes('要人'), '高优先级要有徽标');
    assert.equal(byClass(nodes, 'dl-g-divider').length, 0, 'brief 不借按天分区头');
    assert.equal(byClass(nodes, 'dl-g-card').length, 0, 'worker 的卡不再自成一块');
    /* 四页常驻：失败块（`.row--lead`）与时间线（`.tl`）别的页也有，按 Today 自己的面板取。 */
    const needPanel = flattenTree(nodes.find((node) => node.props?.id === 'sec-need'));
    assert.equal(withClass(needPanel, 'row--lead').length, 1, '要人的那条在 .row--lead 里');
    const briefPanel = flattenTree(nodes.find((node) => node.props?.id === 'sec-brief'));
    assert.equal(withClass(briefPanel, 'tl').length, 1, 'worker 的卡进了简报时间线');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('Today：还没扫过时给一句可操作的说明，不冒充「今天没事」', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [], brief: null }));
  try {
    render();
    await settle();
    const all = whole(render());
    assert.ok(all.includes('今天还没有梳理过'));
    assert.ok(all.includes('梳理一次'));
    assert.ok(all.includes('今天还没梳理过，这里先空着。'), 'worker 那条空态还在');
    assert.ok(!all.includes('今天没有值得推荐的。'), '没扫过不冒充「今天没有值得推荐的」');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('Today：扫过但空 → 明说「没有需要注意的事」，与没扫过长得不一样', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({
    date: stamp(0),
    cards: [],
    html: null,
    history: [],
    brief: { ranAt: '2026-11-23T02:00:00.000Z', attention: [], warnings: [], error: null },
  }));
  try {
    render();
    await settle();
    const all = whole(render());
    assert.ok(all.includes('今天没有需要注意的事'));
    assert.ok(!all.includes('今天还没有梳理过'));
  } finally {
    delete fakeWindow.fetch;
  }
});

test('Today 需要注意：没梳理过 vs 梳理过但空，两句话不互相冒充', async () => {
  reset();
  withMainSession();
  /* 三组各说各的：只数这一组，别页与别组的句子不算 */
  const groupText = (id) => {
    const node = render().find((entry) => entry.props?.id === 'group-' + id);
    return whole(flattenTree(node));
  };
  try {
    stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [], brief: null }));
    render();
    await settle();
    const bare = groupText('need');
    assert.ok(bare.includes('今天还没有梳理过'), '没梳理过就说没梳理过');
    assert.ok(!bare.includes('今天没有需要注意的事。'), '没梳理过不许冒充「今天没事」');
    assert.ok(bare.includes('还没梳理过'), '计数与面板同口径');

    reset();
    stubToday(dayReply({
      date: stamp(0), cards: [], html: null, history: [],
      brief: { ranAt: '2026-11-23T02:00:00.000Z', attention: [], warnings: [], error: null },
    }));
    render();
    await settle();
    const scanned = groupText('need');
    assert.ok(scanned.includes('今天没有需要注意的事。'), '扫过但空才说「今天没有需要注意的事」');
    assert.ok(!scanned.includes('今天还没有梳理过'), '扫过就不再说没梳理过');
    assert.ok(!scanned.includes('还没梳理过'), '计数也不再说没梳理过');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('接下来 48 小时：没梳理过时不说「没有到期的安排」，梳理过但空才说', async () => {
  reset();
  withMainSession();
  const nextText = () => {
    const node = render().find((entry) => entry.props?.id === 'group-next');
    return whole(flattenTree(node));
  };
  try {
    stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [], brief: null }));
    render();
    await settle();
    const bare = nextText();
    assert.ok(bare.includes('今天还没梳理过，48 小时内有没有要到期的还看不出来'), '没跑过就说没跑过');
    assert.ok(!bare.includes('未来 48 小时没有到期的安排'), '没跑过不许说「没有到期的安排」');

    reset();
    stubToday(dayReply({
      date: stamp(0), cards: [], html: null, history: [],
      brief: { ranAt: '2026-11-23T02:00:00.000Z', attention: [], warnings: [], error: null },
    }));
    render();
    await settle();
    const scanned = nextText();
    assert.ok(scanned.includes('未来 48 小时没有到期的安排。'), '跑过且 48 小时内真没到期，才说这句');
    assert.ok(!scanned.includes('还看不出来'), '跑过就不再说不确定');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('她的简报：没梳理过 / 没生成推荐 / 生成了但空 / 有 stats 四档各说各的', async () => {
  reset();
  withMainSession();
  const briefText = () => {
    const node = render().find((entry) => entry.props?.id === 'group-brief');
    return whole(flattenTree(node));
  };
  const briefCount = () => {
    const node = render().find((entry) => entry.props?.id === 'group-brief');
    const count = flattenTree(node).find((entry) => entry.props?.['data-dl'] === 'sec-count');
    return textOf(count);
  };
  const phase = async (brief) => {
    reset();
    stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [], brief }));
    render();
    await settle();
  };
  try {
    await phase(null);
    assert.ok(briefText().includes('今天还没梳理过，这里先空着。'), '没梳理过：说还没梳理过');
    assert.ok(!briefText().includes('还没有生成推荐'), '没梳理过不说「还没生成推荐」');
    assert.equal(briefCount(), '还没梳理过', '没梳理过的计数不写「0 条」');

    await phase({ ranAt: '2026-11-23T02:00:00.000Z', attention: [], warnings: [] });
    assert.ok(briefText().includes('还没有生成推荐'), '简报跑过但推荐没生成，就说这句');
    assert.ok(!briefText().includes('今天没有值得推荐的。'), '推荐没生成不许说「今天没有值得推荐的」');
    assert.equal(briefCount(), '还没生成推荐', '推荐没生成时计数不写「0 条」');

    await phase({
      ranAt: '2026-11-23T02:00:00.000Z', digestRanAt: '2026-11-26T13:14:00.000Z',
      digest: [], attention: [], warnings: [],
    });
    assert.ok(briefText().includes('今天没有值得推荐的。'), '真生成过、真没有值得推的，才说这句');
    assert.ok(!briefText().includes('还没有生成推荐'), '生成过就不再说不确定');
    assert.equal(briefCount(), '0 条', '生成过且空才写「0 条」');

    await phase({
      ranAt: '2026-11-23T02:00:00.000Z', digestRanAt: '2026-11-26T13:14:00.000Z',
      digest: [], attention: [], warnings: [],
      digestStats: { mail: 0, web: 2, topics: ['量子计算'] },
    });
    assert.ok(briefText().includes('今天没有值得推荐的（搜索 2 条、邮件 0 条） · 主题：量子计算'), '有 stats 就按 stats 说清楚');
    assert.ok(!briefText().includes('还没有生成推荐'), '生成过就不再说不确定');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('Today 头行跟母版：上次梳理只写时刻，简报头没卡也写「她写的 0 张」', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({
    date: stamp(0), cards: [], html: null, history: [],
    brief: { ranAt: '2026-11-23T21:14:00', attention: [], warnings: [] },
  }));
  try {
    render();
    await settle();
    const nodes = render();
    assert.equal(textOf(nodes.find((node) => node.props?.id === 'today-last-run')), '上次梳理 21:14',
      '只写时刻，日期已经在那条日期条上');
    const brief = whole(flattenTree(nodes.find((node) => node.props?.id === 'group-brief')));
    assert.ok(brief.includes('她写的 0 张 · 推荐 0 条'), '没卡也要写 0 张（D4 字面）');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('briefOf：basis 与 digestStats 都留下，坏形状当没有', () => {
  const { briefOf, emptyDigestText } = mod.internals;
  const brief = briefOf({
    digestRanAt: '2026-11-24T16:05:37.023Z',
    digest: [{ title: 'A', url: 'https://example.com/a', why: 'x', basis: { kind: 'interest', text: '量子计算', id: 'obs-1', extra: 'y' } }],
    digestStats: { mail: 0, web: 2, topics: ['量子计算', 7] },
  });
  assert.deepEqual(brief.digest[0].basis, { kind: 'interest', text: '量子计算' });
  assert.equal('id' in brief.digest[0].basis, false, '界面只认 kind/text');
  assert.deepEqual(brief.digestStats, { mail: 0, web: 2, topics: ['量子计算'] });
  assert.equal(briefOf({ digestStats: 'x' }).digestStats, null);
  assert.equal(emptyDigestText(brief), '今天没有值得推荐的（搜索 2 条、邮件 0 条） · 主题：量子计算');
  assert.equal(emptyDigestText(null), '没有找到合适的推荐。');
});

test('briefOf：坏形状当没扫过，字段按白名单收', () => {
  const { briefOf } = mod.internals;
  assert.equal(briefOf(null), null);
  assert.equal(briefOf('x'), null);
  assert.equal(briefOf([]), null);
  const brief = briefOf({
    ranAt: '2026-11-23T02:00:00.000Z',
    attention: [
      { title: ' 留  ', why: '因为', severity: 'wat', source: { type: 'tickets' }, evidence: 'ticket:1', extra: 'x' },
      { title: '' },
      null,
    ],
    warnings: [{ source: 'a', reason: 'b' }, { source: 'half' }],
    digest: [{ title: '不该被读' }],
  });
  assert.equal(brief.attention.length, 1);
  assert.equal(brief.attention[0].title, '留');
  assert.equal(brief.attention[0].severity, 'normal');
  assert.equal('extra' in brief.attention[0], false);
  assert.equal(brief.warnings.length, 1);
  assert.deepEqual(brief.digest, [], '丢弃缺少有效链接的推荐');
});

/* ── S9 Task 4：八张截图与快照页 ───────────────────────────────────────────────

   八张 = 四个视口 × 浅深两色，文件名是 S10/S11 对账用的固定路径，改规则就是改契约。
   快照页 full-check.html 必须：四页 + 三浮层都在、CSS 已同步（--check 通过），
   截图必须是那页出的图（拿不到快照页就说明有人只放了图没留源）。 */
test('证据：八张深浅截图都在、都超过 20KB，且出图用的快照页四页三浮层齐全', () => {
  const base = new URL('../docs/design/diva-daily-ui/preview-shots/full/', import.meta.url);
  for (const tone of ['light', 'dark']) {
    for (const size of ['1440x900', '1280x900', '900x700', '680x900']) {
      const file = new URL(tone + '/page-' + size + '.png', base);
      assert.ok(existsSync(file), tone + ' 缺 page-' + size + '.png');
      const bytes = statSync(file).size;
      assert.ok(bytes > 20000, tone + '/' + size + ' 只有 ' + bytes + ' 字节，像白图或空页');
    }
  }

  const page = readFileSync(new URL('../docs/design/diva-daily-ui/full-check.html', import.meta.url), 'utf8');
  for (const stage of ['today', 'work', 'task', 'whisper', 'assist']) {
    assert.ok(page.includes('data-fc-stage="' + stage + '"'), '快照页缺 ' + stage + ' 这一页');
  }
  for (const dialog of ['calendar', 'cmd', 'trace']) {
    assert.ok(page.includes('data-fc-dialog="' + dialog + '"'), '快照页缺 ' + dialog + ' 浮层');
  }
  /* 截图必须是"真快照"：CSS 由 preview.mjs 同步进来，不能只留占位。 */
  assert.ok(page.includes('@container (max-width: 760px)'), '快照页没同步 CSS（跑 preview.mjs）');
  assert.ok(page.includes('body[data-ds-dark-theme] .dl{--dl-canvas'), '快照页没同步深色块');
  /* 快照页的 DOM 要跟运行时同一套类名：两栏是 .desk，写 .dl-app 就是照着历史 CSS 摆的假页。 */
  assert.ok(page.includes('class="desk"'), '两栏要用运行时的 .desk');
  assert.ok(!page.includes('class="dl-app"'), '不许照历史 CSS 摆 .dl-app');
});

/* 复审 ②：删 CSS 前 grep 的范围要覆盖「所有渲染同一份皮肤的页面」，不只是运行时源码。
   `.dl-app{display:grid…}` 删掉后 skin-preview.html 仍用它当两栏容器 → 页面静默退化成上下堆叠，
   而 preview --check 只管 CSS 同步、不会报。所以三页一起钉：容器与两栏必须是运行时那套类名。 */
test('三个快照页都用运行时类名摆结构：.desk 两栏，没有 .dl-app 这类历史容器', () => {
  for (const name of ['skin-preview.html', 'full-check.html', 'shell-check.html']) {
    const html = readFileSync(new URL('../docs/design/diva-daily-ui/' + name, import.meta.url), 'utf8');
    assert.ok(html.includes('class="desk"'), name + '：两栏容器要用运行时的 .desk');
    assert.ok(!html.includes('class="dl-app"'), name + '：还在用 .dl-app——那条规则已经删了，页面会退化成上下堆叠');
    assert.ok(!html.includes('class="dl-pane-switch"'), name + '：三段落切换早已删除，别在快照页里留着');
  }
  /* 皮肤预览页还得真的摆出两栏内容：光有容器不算（老 mock 就是容器对了、内容还是历史类名）。 */
  const preview = readFileSync(new URL('../docs/design/diva-daily-ui/skin-preview.html', import.meta.url), 'utf8');
  for (const cls of ['class="chat"', 'class="ledger"', 'class="tabs"', 'class="sec" data-dl="sec"']) {
    assert.ok(preview.includes(cls), 'skin-preview.html 缺 ' + cls + '：跟运行时不同构');
  }
});

/* 复审 ④：上面那组只抽查几个字符串，`class="desk dl-app"` 能一起逃过。改成**全量**——
   页面里出现的每个 class 都必须能在产品侧找到出处（`client.js` 的标记/CSS，或母版那份皮肤），
   否则就是「照历史 CSS 摆的假页」。页面自有的只有顶栏与舞台，白名单写明理由。 */
test('快照页的每个 class 都有产品侧出处：页面不许自带样式类名', () => {
  const read = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8');
  const client = read('../plugins/dsh-daily/client.js');
  /* 注释里会出现历史类名（「.dl-app 之类是历史 CSS，不许再写」），先剥掉再当出处，否则自证清白。 */
  const clientCode = client.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');
  const master = read('../docs/design/diva-daily-ui/daily-workbench-v1.html');
  /* 页面自有类：只存在于 docs 的设计稿页，不参与运行时渲染，也不该进皮肤。
     白名单是**例外清单**，例外只会越加越多——所以每条都写死「在哪个文件的第几行出现、为什么」，
     并由下面的正向断言逐条核对：条目数固定 4、行号里真的有它、它不在产品侧。
     往这里加第五条 = 这条用例先红（复审② 的要求：钉住「必须在页面里真的出现」，堵住塞 dl-legacy 求通过）。 */
  const PAGE_ONLY = new Map([
    ['pv-bar', { page: 'skin-preview.html', line: 2482, why: '皮肤预览页顶栏：浅/深切换按钮' }],
    ['pv-stage', { page: 'skin-preview.html', line: 2490, why: '皮肤预览页舞台：把 .dl 摆到画布中央' }],
    ['fc-bar', { page: 'full-check.html', line: 2521, why: '全页快照顶栏：页签与视口切换，只给截图用' }],
    ['fc-frame', { page: 'full-check.html', line: 2539, why: '全页快照画布框：固定视口尺寸，只给截图用' }],
  ]);
  const known = (token) => clientCode.includes(token) || master.includes(token);

  /* 正向断言：白名单条目数固定，且每条都真的在它声明的文件/行号上出现，并且确实不在产品侧。 */
  const pages = new Map();
  const pageOf = (name) => {
    if (!pages.has(name)) pages.set(name, read('../docs/design/diva-daily-ui/' + name).split(/\r?\n/));
    return pages.get(name);
  };
  assert.equal(PAGE_ONLY.size, 4, '白名单只准这 4 条页面自有类；要加第五条，先想清楚它为什么不进皮肤');
  for (const [token, meta] of PAGE_ONLY) {
    assert.ok(meta.why.length > 0, token + ' 缺「为什么它是页面自有」的理由');
    const lines = pageOf(meta.page);
    const line = lines[meta.line - 1];
    assert.ok(line !== undefined, token + ' 声明的出处行超出了 ' + meta.page + ' 的行数');
    assert.ok(new RegExp('class="[^"]*\\b' + token + '\\b').test(line),
      token + ' 的出处行已偏：' + meta.page + ':' + meta.line + ' 里没有它（改页面就顺手改这条）');
    assert.equal(known(token), false, token + ' 既然在产品侧有出处，就不该进白名单');
  }

  for (const name of ['skin-preview.html', 'full-check.html', 'shell-check.html']) {
    const html = read('../docs/design/diva-daily-ui/' + name);
    const bodyAt = html.indexOf('<body');
    assert.ok(bodyAt > 0, name + ' 没有 <body>');
    const markup = html.slice(bodyAt)
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ');
    const tokens = new Set();
    for (const match of markup.matchAll(/class="([^"]*)"/g)) {
      for (const token of match[1].split(/\s+/)) if (token !== '') tokens.add(token);
    }
    assert.ok(tokens.size > 20, name + ' 只扫到 ' + tokens.size + ' 个 class，扫描器坏了');
    const strangers = [...tokens].filter((token) => !PAGE_ONLY.has(token) && !known(token));
    assert.deepEqual(strangers, [],
      name + ' 里有产品侧找不到出处的 class：' + strangers.join(' ')
      + '（要么是历史 CSS 留下的假页，要么该把它写进皮肤）');
    /* 白名单只对声明的那一页有效：别的页凭空冒出 pv-bar 也要拦。 */
    const borrowed = [...tokens].filter((token) => PAGE_ONLY.has(token) && PAGE_ONLY.get(token).page !== name);
    assert.deepEqual(borrowed, [], name + ' 借用了别页的自有类：' + borrowed.join(' '));
  }
});

/* preview.mjs 默认同步的三个快照页必须装着同一份 CSS。
   shell-check.html 曾从 W1 起一直停在旧 CSS 上（还带当时那版胶水），根因就是
   「一次只同步一页、漏了没人知道」——所以这里拿三页互相比，只要有一页掉队就红。
   不在这里重算 client.js 的模板字符串（转义规则由 preview.mjs 负责），
   只钉「三页一致 + 装着当前这套皮肤」。 */
test('快照页 CSS 同步：三个默认快照页装着同一份 CSS，且是当前这套皮肤', () => {
  const pages = ['skin-preview.html', 'full-check.html', 'shell-check.html'];
  const blocks = new Map();
  for (const name of pages) {
    const html = readFileSync(new URL('../docs/design/diva-daily-ui/' + name, import.meta.url), 'utf8');
    assert.ok(html.length > 10000, name + ' 太小，像占位页');
    /* 页面最后一个 <style> 就是同步进来的那块。 */
    const close = html.lastIndexOf('</style>');
    const open = html.lastIndexOf('<style>', close);
    assert.ok(open > 0 && close > open, name + ' 里找不到最后一个 <style> 块');
    const inline = html.slice(open + '<style>'.length, close);
    assert.ok(inline.length > 90000, name + ' 的 CSS 只有 ' + inline.length + ' 字符，像没同步（跑 preview.mjs）');
    assert.ok(inline.includes('@container (max-width: 760px)'), name + ' 里没有 760 容器断点（跑 preview.mjs）');
    assert.ok(inline.includes('body[data-ds-dark-theme] .dl{--dl-canvas'), name + ' 里没有深色 token 块（跑 preview.mjs）');
    blocks.set(name, inline);
  }
  const base = blocks.get(pages[0]);
  for (const name of pages.slice(1)) {
    assert.equal(blocks.get(name).length, base.length, name + ' 与 ' + pages[0] + ' 的 CSS 长度不同（跑 preview.mjs）');
    assert.ok(blocks.get(name) === base, name + ' 与 ' + pages[0] + ' 的 CSS 内容不同（跑 preview.mjs）');
  }
});

/* S11 的门禁写的就是 preview.mjs --check：默认名单里有一页被删或改名时，
   旧实现打印「跳过」然后退出 0 —— gate 假绿。缺页必须和「过期」一样算失败。 */
test('preview --check 把缺页当失败：跳过与通过不许同一个退出码', async () => {
  const mod2 = await import(new URL('../docs/design/diva-daily-ui/preview.mjs', import.meta.url));
  const { checkOutcome, resolveTargets } = mod2;
  assert.equal(typeof checkOutcome, 'function', '--check 的裁决要能单独测');
  assert.equal(checkOutcome({ stale: 0, missing: 0 }).ok, true, '都最新才算通过');
  assert.equal(checkOutcome({ stale: 0, missing: 1 }).ok, false, '缺页要算失败');
  assert.equal(checkOutcome({ stale: 1, missing: 0 }).ok, false, '过期要算失败');

  const picked = resolveTargets([new URL('../docs/design/diva-daily-ui/full-check.html', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), '/definitely/not-here.html'], null);
  assert.equal(picked.targets.length, 1, '存在的页要进同步名单');
  assert.deepEqual(picked.missing, ['/definitely/not-here.html'], '缺页要被单独点名');

  /* 真跑一次 CLI：仓库现状必须是通的（页齐 + 都最新）。 */
  const run = spawnSync(process.execPath, ['docs/design/diva-daily-ui/preview.mjs', '--check'], { encoding: 'utf8' });
  assert.equal(run.status, 0, `--check 退出码 ${run.status}：${run.stdout}${run.stderr}`);
  assert.match(run.stdout, /校验通过：3 个页面都与 client\.js 一致/, '--check 的成功文案要报清页数');
});

/* F5 真门禁行为：上面那条只证了纯函数与「全绿时退出 0」。把 missingCount 那行删掉，
   纯函数测试照样绿、--check 会打印「缺页」却 exit 0——所以这里真跑 CLI，分两条：
   a) `--page` 点到不存在的页：硬报错、退出非零（连写盘都不做）；
   b) 默认页缺失（缺页走 missingCount → 裁决 → 退出 1）：把 preview.mjs 与 client.js
      拷进一个临时镜像目录，那边的三个默认页自然都不在。 */
test('preview --check 遇到缺页真退出非零（spawn CLI，不看纯函数）', () => {
  const explicit = spawnSync(process.execPath, [
    'docs/design/diva-daily-ui/preview.mjs', '--check',
    '--page', 'docs/design/diva-daily-ui/not-there.html',
  ], { encoding: 'utf8' });
  const out = `${explicit.stdout}${explicit.stderr}`;
  assert.notEqual(explicit.status, 0, `--page 点到缺页还 exit 0：${out}`);
  assert.match(out, /找不到页面|缺页/, '要指出缺的是哪一页');

  /* b) 临时镜像：preview.mjs 按自身位置找 docs/design 与 plugins，所以镜像里三个默认页都缺。 */
  const root = new URL('../.artifacts/sdd/daily-full-switch/S10/', import.meta.url);
  const mirror = new URL('preview-missing-probe-' + process.pid + '/', root);
  mkdirSync(new URL('docs/design/diva-daily-ui/', mirror), { recursive: true });
  mkdirSync(new URL('plugins/dsh-daily/', mirror), { recursive: true });
  try {
    copyFileSync(new URL('../docs/design/diva-daily-ui/preview.mjs', import.meta.url), new URL('docs/design/diva-daily-ui/preview.mjs', mirror));
    copyFileSync(new URL('../plugins/dsh-daily/client.js', import.meta.url), new URL('plugins/dsh-daily/client.js', mirror));
    const gone = spawnSync(process.execPath, ['docs/design/diva-daily-ui/preview.mjs', '--check'], { cwd: fileURLToPath(mirror), encoding: 'utf8' });
    const text = `${gone.stdout}${gone.stderr}`;
    assert.notEqual(gone.status, 0, `默认页缺失还 exit 0（missingCount 没参与裁决）：${text}`);
    assert.match(text, /缺页/, '缺页要单独点名');
    assert.match(text, /3 页缺失/, '三页都不在，要报 3 页缺失');
  } finally {
    rmSync(fileURLToPath(mirror), { recursive: true, force: true });
  }
});

/* F1：窄宽规则的证据必须来自「容器真的 ≤640」的图——1440 视口下八张定死路径的图容器全 >640，
   @container (max-width: 640px) 一次都没触发。这里钉住窄宽那组图和它们的 lint 报告成对存在。 */
test('窄容器证据：容器 ≤640 的图都在，且快照页支持 ?w= 与 ?pane=', async () => {
  const dir = new URL('../docs/design/diva-daily-ui/preview-shots/full/narrow/', import.meta.url);
  const shots = [
    'light-600-stack.png', 'dark-600-stack.png', 'dark-420-stack.png',
    'light-320-stack.png', 'light-240-stack.png',
    'light-600-chat.png', 'dark-600-dialog-trace.png',
    /* 月历是唯一传 wide:true 的浮层（client.js:6157），没有这张图 `--wide` 那条规则就没有影像证据。 */
    'light-600-calendar.png',
  ];
  for (const name of shots) {
    const png = new URL(name, dir);
    assert.ok(existsSync(png), '缺窄宽证据 ' + name);
    assert.ok(statSync(png).size > 20000, name + ' 只有 ' + statSync(png).size + ' 字节，像白图');
    /* 图和 lint 报告要成对：截图证明长这样，报告证明测过什么。 */
    const report = new URL(name.replace(/\.png$/, '-report.json'), dir);
    assert.ok(existsSync(report), name + ' 缺同名 lint 报告');
    const lint = JSON.parse(readFileSync(report, 'utf8'));
    assert.ok(Array.isArray(lint) && lint.length === 1, name + ' 的报告形状不对');
  }

  const page = readFileSync(new URL('../docs/design/diva-daily-ui/full-check.html', import.meta.url), 'utf8');
  assert.ok(page.includes("params.get('w')"), '快照页要支持 ?w= 收窄 .dl，否则触发不了 640 容器块');
  assert.ok(page.includes("params.get('pane')"), '快照页要支持 ?pane=chat 看窄宽单栏的对话页');
  assert.ok(page.includes('data-fc-narrow'), '收窄要有个可断言的标记');
});

// ── S10：断言审查器 ──────────────────────────────────────────────────────────
//
// 结构定位不许靠「类名里有没有某个串」：类是样式，会被改；钩子（data-dl / data-tab / id）
// 才是结构契约。这条用例自己也别被自己抓到——所以查找串是拼出来的，源码里不出现字面量。

test('断言审查：结构定位不用 byClass，改用钩子或母版属性', () => {
  const source = readFileSync(new URL(import.meta.url), 'utf8');
  const STRUCTURAL = [
    'stage', 'sec', 'sec-group', 'panel', 'row', 'crow', 'row--lead', 'tab', 'tbl',
    'wh', 'tab-cnt', 'claude-dialog', 'dlg-shell',
  ];
  /* 不写「首参固定为 nodes」那种整串：第一版就是这么写的，于是首参换成 closed / after 的
     三处（dlg-shell 一条、tab 两条）整串都没被扫到——审查器自己有盲区，等于没有审查器。
     现在只认「byClass( 第一个实参任意, '结构类名'」，首参是谁都拦。
     类名两边拼起来写字面量，避免审查器匹配到自己的源码。 */
  const OPEN = 'byClass' + '(';
  const scan = new RegExp(OPEN.replace('(', '\\(') + '\\s*[A-Za-z_$][\\w$]*\\s*,\\s*\'([^\']+)\'', 'g');
  const hits = [];
  for (const match of source.matchAll(scan)) {
    if (!STRUCTURAL.includes(match[1])) continue;
    const line = source.slice(0, match.index).split('\n').length;
    hits.push(`tests:${line} byClass(<任意首参>, '${match[1]}')`);
  }
  /* 反自欺：扫描器必须真的扫到东西。文件里本来就有几条 byClass(…)（genui 与检视器类名），
     若正则写坏、命中 0，这条自己会红，而不是无声地报 []。 */
  const all = [...source.matchAll(scan)].length;
  assert.ok(all >= 3, '扫描器一条 byClass(…) 都没扫到，正则坏了：' + all);
  /* genui 内部类（.dl-g-* / .dl-spec / .dl-chip 等）不在契约里，不在此列。 */
  assert.deepEqual(hits, [], '这些结构断言要换成 byHook / data-tab / group id；改不动的写进 assertion-migration.md');
});

// ── S10：四条守护 ────────────────────────────────────────────────────────────
//
// 守护的对象是「不可能靠写断言蒙过去」的三件事：皮肤有没有漂、手写胶水有没有漏出
// `.dl` 作用域、母版有没有被顺手改。三条都用生成物/文件本身重算，不看源码里有没有字。

const normCrlf = (text) => text.replace(/\r\n/g, '\n');

/** 抽选择器：递归进 @media / @container / @layer / @supports，跳过 @keyframes / @font-face 与注释，
 *  并跳过字符串里的花括号（content: "{" 之类），否则配平会错位。 */
function selectorsOf(css) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];

  const readBlock = (text, openAt) => {
    let level = 1;
    let cursor = openAt + 1;
    let inString = null;
    const body = [];
    while (cursor < text.length && level > 0) {
      const ch = text[cursor];
      if (inString !== null) {
        if (ch === '\\') { body.push(ch, text[cursor + 1] ?? ''); cursor += 2; continue; }
        if (ch === inString) inString = null;
      } else if (ch === '"' || ch === "'") {
        inString = ch;
      } else if (ch === '{') {
        level += 1;
      } else if (ch === '}') {
        level -= 1;
        if (level === 0) { cursor += 1; break; }
      }
      body.push(ch);
      cursor += 1;
    }
    return { inner: body.join(''), end: cursor };
  };

  const walk = (text) => {
    let prelude = '';
    let at = 0;
    while (at < text.length) {
      const ch = text[at];
      if (ch === '{') {
        const head = prelude.trim();
        const { inner, end } = readBlock(text, at);
        if (/^@(media|container|layer|supports)\b/.test(head)) walk(inner);
        else if (!/^@/.test(head)) {
          for (const one of head.split(',')) if (one.trim() !== '') out.push(one.trim());
        }
        prelude = '';
        at = end;
        continue;
      }
      if (ch === '}') { prelude = ''; at += 1; continue; }
      prelude += ch;
      at += 1;
    }
  };
  walk(flat);
  return out;
}

test('守护①：内联皮肤 = 同进程重算的皮肤 = scoped.css（只有跑生成器才该变）', async () => {
  const { buildSkin } = await import(new URL('../docs/design/diva-daily-ui/scope-css.mjs', import.meta.url));
  const built = buildSkin();
  assert.ok(built.css.length > 40000, '皮肤不可能这么短，疑似抽错区间');
  /* 内联串是模板字符串，首行前多一个换行；母版内容本身不带边缘空行，所以要先把边缘空行削平。 */
  const core = (text) => normCrlf(text).replace(/^\n+/, '').replace(/\n+$/, '');
  /* 宿主吃的是 client.js 里那串内联皮肤；漂了就说明有人手改过它，或者忘了重生成。 */
  assert.equal(core(mod.internals.SKIN_CSS), core(built.css),
    '内联皮肤与母版重算结果不一致：跑 node docs/design/diva-daily-ui/scope-css.mjs --emit-client');
  const onDisk = readFileSync(new URL('../docs/design/diva-daily-ui/scoped.css', import.meta.url), 'utf8');
  assert.equal(core(onDisk), core(built.css),
    'scoped.css 与重算结果不一致：跑 node docs/design/diva-daily-ui/scope-css.mjs --emit-client');
});

test('守护③：母版一个字节都没改（测试里写死的 sha256 与 README 锚点同时对上）', () => {
  const MASTER = '28c01433ba507697d6953946429ca0fc81afac19919574a3604b7512c956c27d';
  const bytes = readFileSync(new URL('../docs/design/diva-daily-ui/daily-workbench-v1.html', import.meta.url));
  const sha = createHash('sha256').update(bytes).digest('hex');
  assert.equal(sha, MASTER, '母版被改了：回滚，或另存 v2 并在 README 补一行');
  const readme = readFileSync(new URL('../docs/design/diva-daily-ui/README.md', import.meta.url), 'utf8');
  assert.ok(readme.includes(MASTER), 'README 锚点表与母版哈希对不上（两边必须同值）');
});

test('守护②：APP_CSS 每条选择器都在 .dl 作用域里（含 @container 内部，对生成物解析）', () => {
  const sels = selectorsOf(mod.internals.APP_CSS);
  assert.ok(sels.length > 200, '选择器抽得太少（' + sels.length + '），先确认 selectorsOf 没抽错');
  const bad = sels.filter((sel) => !sel.startsWith('.dl') && !/^body\[data-ds-dark-theme\]\s+\.dl/.test(sel));
  assert.deepEqual(bad, [], '手写胶水必须挂在 .dl 下（含 @media/@container 内部）');
  /* 关键帧的 0% / from 不许被当成选择器混进来——混进来就说明递归判定坏了。 */
  assert.equal(sels.filter((sel) => /^(\d+%|from|to)$/.test(sel)).length, 0, '关键帧被当成了选择器');
});

test('守护②b：SKIN_CSS 里没有漏掉作用域的 .dl-xxx（S8 那类 bug 的钉子）', () => {
  const sels = selectorsOf(mod.internals.SKIN_CSS);
  assert.ok(sels.length > 300, '选择器抽得太少（' + sels.length + '）');
  const leaked = sels.filter((sel) => /^\.dl[A-Za-z]/.test(sel));
  assert.deepEqual(leaked, [], '.dl 前缀要带空格（.dl .foo）；.dlg-* 这类母版资产要逐个确认');
});

test('守护④：六类钩子在渲染后都在（stage / sec / goal-row / task-row / whisper / dialog）', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({}));
  await settle();
  let nodes = render();
  for (const hook of ['stage', 'sec']) {
    assert.ok(byHook(nodes, hook).length > 0, '缺 data-dl=' + hook);
  }
  /* 三个视图各自取数：直接画视图组件（整页切页的等待链更长，这里只要钩子在场）。
     每个 stub 都整块换掉 fakeWindow.fetch，所以一次只挂一个。 */
  const draw = async (name) => {
    const Page = () => mod.internals[name]({});
    paint(Page);
    runEffects();
    await settle();
    return paint(Page);
  };
  stubWorkApi();
  nodes = await draw('WorkView');
  assert.ok(byHook(nodes, 'goal-row').length > 0, '缺 data-dl=goal-row');
  stubScheduleApi();
  nodes = await draw('TasksView');
  assert.ok(byHook(nodes, 'task-row').length > 0, '缺 data-dl=task-row');
  stubWhisperApi();
  nodes = await draw('WhisperView');
  assert.ok(byHook(nodes, 'whisper').length > 0, '缺 data-dl=whisper');
  /* 浮层钩子：直接画一层打开的对话框。 */
  const Dialog = () => mod.internals.DailyDialog({
    id: 'dlg-guard', title: '守护④', open: true, onClose: () => {},
    children: fakeReact.createElement('p', null, 'body'),
  });
  const opened = paint(Dialog);
  const dlg = byHook(opened, 'dialog');
  assert.equal(dlg.length, 1, '缺 data-dl=dialog');
  assert.equal(dlg[0].props['data-open'], 'true', 'dialog 钩子要跟着开合走');
});

test('窄宽 pane 接管是同一张表：五条入口都在，陌生门类不接管（NEW-4）', async () => {
  const kinds = mod.internals.TAKEOVER_KINDS;
  assert.ok(kinds instanceof Set, 'TAKEOVER_KINDS 要是一张表，别再散成 if');
  for (const kind of ['tab', 'attention', 'whisper', 'goal', 'task']) {
    assert.ok(kinds.has(kind), '缺接管门类 ' + kind + '：点了还停在对话栏');
  }
  assert.equal(kinds.has('day'), false, 'day 走 pickDay 自己的接管，不该混进这张表');
  assert.equal(kinds.has('cmd'), false, '陌生门类不许默认接管');
  /* 表只说「准备接管」，不是事实。第一版把「不可达」钉在 cmdItemsOf 自造入参上（{attention, history}），
     那钉的是函数，不是运行时的调用点——把 index 接进 client.js 的调用，它照样绿（S10 复审 ① 指出）。
     现在分两层钉：调用点源码实参 + 整页开 ⌘K 后条目条数。 */
  const withIndex = mod.internals.cmdItemsOf({
    index: {
      goals: [{ id: 'g1', title: '目标一' }],
      tasks: [{ id: 't1', title: '任务一' }],
      whispers: [{ id: 'w1', title: '悄悄话一' }],
    },
  });
  assert.ok(withIndex.some((item) => item.id === 'goal:g1'), '给了 index 就能产出 goal 条目（表内分支存在的理由）');

  /* 第一层：运行时的调用点。截出 `const cmdItems = cmdItemsOf({ … });` 这段表达式，断言实参里没有 index。
     钉这里而不是钉函数，是因为「有没有传 index」正是 goal/task/whisper 能不能进面板的唯一开关。 */
  const source = readFileSync(new URL('../plugins/dsh-daily/client.js', import.meta.url), 'utf8');
  const at = source.indexOf('const cmdItems = cmdItemsOf(');
  assert.ok(at >= 0, '找不到运行时的 cmdItemsOf 调用点（改名了就把这条一起改）');
  const open = source.indexOf('(', at);
  let depth = 0;
  let end = -1;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '(') depth += 1;
    else if (source[i] === ')') { depth -= 1; if (depth === 0) { end = i; break; } }
  }
  assert.ok(end > open, '调用点的括号没配平，截取失败');
  const callArgs = source.slice(open + 1, end);
  const keys = [];
  for (const match of callArgs.matchAll(/(?:^|[{,\s])([A-Za-z_$][\w$]*)\s*:/g)) keys.push(match[1]);
  assert.deepEqual(keys.sort(), ['attention', 'history'],
    '调用点的实参键变了：现在传的是 ' + keys.join(',') + '。传了 index 就意味着 goal/task/whisper 能进 ⌘K 面板，'
    + '那时「不可达」的说法必须删掉，并给这三支补真行为断言（别再只钉函数）');
  assert.equal(/\bindex\b/.test(callArgs), false, '调用点不许出现 index');

  /* 第二层：整页开 ⌘K，条目数必须恰好是「四页签 + 需要注意条数」。
     这里只 stub 今天那页（stubToday 会整个接管 fetch，工作/任务 stub 会把它顶掉），
     所以「必须是 6 条而不是 4 条」本身就是行为证据；盯 index 的那一层在上面的调用点断言里。 */
  reset();
  withMainSession();
  /* 注意项在 brief 里（client.js 的 cmdItems 取 today.data.brief.attention），不是 day 的顶层字段。 */
  stubToday(dayReply({
    date: stamp(0), cards: [], html: null, history: [],
    brief: { ...BRIEF_NEED, attention: [{ title: '需要注意的第一条' }, { title: '需要注意的第二条' }] },
  }));
  paint(() => null);
  render();
  await settle();
  let nodes = render();
  click(nodes.find((node) => node.props?.['data-dl'] === 'cmd-open'));
  nodes = render();
  const labels = byHook(nodes, 'cmd-item').map((node) => textOf(node));
  const tabCount = withClass(nodes, 'tab').length;
  assert.equal(tabCount, 4, '四个页签：否则下面的条数基线就不对');
  assert.equal(labels.length, tabCount + 2,
    '面板条目数 = 四页签 + 两条需要注意；多出来就是 index 被接进了调用点（goal/task/whisper 进来了）');
  assert.equal(labels.some((text) => text.includes('目标一') || text.includes('任务一') || text.includes('悄悄话一')), false,
    '面板里不许出现目标/任务/悄悄话这类条目：没接 index 之前它们进不来');
  delete fakeWindow.fetch;
});

test('窄宽 pane 接管是行为：对话栏里点检索条目，pane 必须切到台账（NEW-4 的调用那行）', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({ attention: [], history: [] }));
  const deskOf = (list) => list.find((node) => String(node.props?.className ?? '').split(' ').includes('desk'));
  try {
    paint(() => null);
    render();
    await settle();
    let nodes = render();
    assert.ok(deskOf(nodes), '要找到 .desk 容器');
    /* 先站到对话栏（窄宽态的默认位置由本地状态决定，这里显式点一下）。 */
    click(nodes.find((node) => node.props?.['data-mobile-switch'] === 'chat'));
    nodes = render();
    assert.equal(deskOf(nodes).props['data-mobile-pane'], 'chat', '先切到对话栏');
    /* 开 ⌘K 面板，点一个视图条目（tab: 可达，且就在 TAKEOVER_KINDS 里）。 */
    click(nodes.find((node) => node.props?.['data-dl'] === 'cmd-open'));
    nodes = render();
    const item = byHook(nodes, 'cmd-item').find((node) => textOf(node).includes('任务'));
    assert.ok(item, '检索面板里要有「任务」这个视图条目');
    click(item);
    nodes = render();
    assert.equal(deskOf(nodes).props['data-mobile-pane'], 'ledger',
      '点了条目还停在对话栏 = 等于没跳（runCmd 的接管那行被删了就会红在这里）');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('R42：nodeProbe 只有测试传，client.js 里不出现传值（解释注释还在）', () => {
  const source = readFileSync(new URL('../plugins/dsh-daily/client.js', import.meta.url), 'utf8');
  assert.equal(source.includes('nodeProbe:'), false, 'nodeProbe 是测试注入点，产品代码里不许传值');
  assert.ok(source.includes('nodeProbe 是测试用的注入点'), '别把解释删了：下一个人要知道它为什么存在');
});
