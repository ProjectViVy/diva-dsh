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
import { readFileSync } from 'node:fs';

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

   **槽位按组件隔离**：hook 状态以「组件路径」为 key，不是一个贯穿整棵树的全局游标。
   旧版界面几乎只有根组件用 hook，全局游标够用；cadd9dc 重写后每个子视图
   （TodayView / WorkView / TasksView / WhisperView / CalendarDialog / 各对话框）
   都自己 useState，共享游标会让它们互相踩槽位——表现就是某个子组件的 state 读出来是
   `null`（CalendarDialog 里 `view.state` 直接抛 TypeError），而那个 null 与它的代码无关。
   路径用「父组件名 + 在父节点里的序号」拼出来，同一位置重渲染时身份稳定。 */
const hookState = new Map();
const refState = new Map();
const effectDeps = new Map();
const effectCleanups = new Map();
const pendingEffects = [];
let componentPath = 'root';
let cursor = 0;
let refCursor = 0;
let effectCursor = 0;
let dirty = false;
const slotKey = (kind) => `${componentPath}#${kind}#`;
const fresh = (map, key, initial) => {
  if (!map.has(key)) map.set(key, initial);
  return map.get(key);
};

const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  useState(initial) {
    const key = slotKey('s') + cursor++;
    if (!hookState.has(key)) hookState.set(key, initial);
    return [hookState.get(key), (next) => {
      hookState.set(key, typeof next === 'function' ? next(hookState.get(key)) : next);
      dirty = true;
    }];
  },
  useCallback: (fn) => fn,
  useMemo: (compute) => compute(),
  useRef(initial) {
    const key = slotKey('r') + refCursor++;
    return fresh(refState, key, { current: initial });
  },
  useEffect(fn, deps) {
    const key = slotKey('e') + effectCursor++;
    const previous = effectDeps.get(key);
    const same = Array.isArray(previous)
      && Array.isArray(deps)
      && previous.length === deps.length
      && deps.every((dep, at) => Object.is(dep, previous[at]));
    if (same) return;
    effectDeps.set(key, Array.isArray(deps) ? deps.slice() : undefined);
    pendingEffects.push({ key, fn });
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
const INTERNALS = "return { apply, inject, name: 'dsh-daily', internals: { foldThread, textBlocks, mainSessionId, splitThread, splitUiFences, FREE_HTML_UI, uiDocument, uiThemeVars, uiPickText, deliverUiPick, setUiPickSink, validateSpec, renderSpec, splitDshUiFences, parseSpecFence, dayHeading, daySection, todaySpec, cardsOf, historyOf, TODAY_EMPTY_TEXT } };";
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

/* 每个用例从头来：清掉 hook 状态、effect、refs、本地存储与假会话运行期。 */
function reset() {
  for (const cleanup of effectCleanups.values()) {
    if (typeof cleanup === 'function') cleanup();
  }
  effectCleanups.clear();
  hookState.clear();
  refState.clear();
  effectDeps.clear();
  pendingEffects.length = 0;
  cursor = 0;
  refCursor = 0;
  effectCursor = 0;
  componentPath = 'root';
  dirty = false;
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

/* cadd9dc 在这个插件里加了第二个主面板：日常（daily）+ 个人助手（assistant），
   并且各自配一个左栏入口。所以「两个槽位」是注入的**种类**数（main / sidebar.panellist
   各注入一次），注册出来的条目是 4 条，不是 2 条。 */
test('注入 main 与 sidebar.panellist 两类槽位', () => {
  const { injected } = runApply();
  /* 每个面板各自 inject 一次，所以两类各出现两次；断言的是「只有这两类」。 */
  assert.deepEqual([...new Set(injected)], ['main', 'sidebar.panellist']);
  assert.equal(injected.filter((name) => name === 'main').length, 2, '两个主面板各注入一次');
});

test('注册两个主面板 + 两个左栏入口', () => {
  const { registered } = runApply();
  const mains = registered.filter((entry) => entry.def.name === 'main');
  const sidebars = registered.filter((entry) => entry.def.name === 'sidebar.panellist');
  assert.deepEqual(mains.map((entry) => entry.def.key), ['daily', 'assistant'], '两个主面板：日常 + 个人助手');
  assert.deepEqual(sidebars.map((entry) => entry.def.id), ['daily', 'assistant'], '两个左栏入口同名对应');
  assert.equal(registered.length, 4);
});

test('主面板 key 与左栏入口 id 一一同名', () => {
  const { registered } = runApply();
  const mains = registered.filter((entry) => entry.def.name === 'main').map((entry) => entry.def.key).sort();
  const sidebars = registered.filter((entry) => entry.def.name === 'sidebar.panellist').map((entry) => entry.def.id).sort();
  assert.deepEqual(mains, sidebars, '主面板 key 与左栏 id 必须对上，否则点左栏切不过去');
});

test('左栏入口在「插件」(order 0) 之前，且名字在 VIVY 分组白名单里', async () => {
  const { registered } = runApply();
  const sidebar = registered.find((entry) => entry.def.name === 'sidebar.panellist');
  assert.equal(sidebar.def.label(), '日常');
  assert.equal(sidebar.def.order, -5);
  const KEEP = /^(插件|plugins|自动化任务|automation( tasks)?|相遇|日常|更多|more)$/i;
  assert.match('日常', KEEP, '不在白名单里就会被折进 VIVY心核');
});

// ── 假渲染 ────────────────────────────────────────────────────────────────────

/** 取某个主面板的组件：`daily` 是「日常」，`assistant` 是「个人助手」。
    悄悄话整页 2026-12-10 搬进后者，所以两个面板都要能单独摆出来。 */
function pageOf(key) {
  const { registered } = runApply();
  const entry = registered.find((item) => item.def.name === 'main' && item.def.key === key);
  assert.ok(entry, `缺主面板「${key}」`);
  return entry.render;
}

function render(key = 'daily') {
  const Page = pageOf(key);
  return drainPage(() => Page({}));
}

/* paint 一次，再把 effect 排空到「不脏」为止（最多四轮）。
   `render` 渲染整页，`renderWith` 渲染单个组件（「关于她」这类只跟 props 的），两边同一套规矩。 */
function drainPage(paintOnce) {
  let nodes = paint(paintOnce);
  /* effect 跑到稳定为止（最多四轮）：effect 里的 setState 会再触发一轮，
     依赖没变的 effect 不会重跑，所以 retain 不会虚高。 */
  for (let pass = 0; pass < 4 && (pendingEffects.length > 0 || dirty); pass += 1) {
    for (const { key, fn } of pendingEffects.splice(0)) {
      const previous = effectCleanups.get(key);
      if (typeof previous === 'function') previous();
      effectCleanups.set(key, fn());
    }
    if (!dirty) break;
    dirty = false;
    nodes = paint(paintOnce);
  }
  return nodes;
}

/** 只渲染一个组件、只给它这套 props。给「组件自己跟 props 走」的断言用。
 *  走 createElement 而不是直接调函数，`flatten` 才会给它自己的组件路径——
 *  直接调会和根组件共用 `root#s#0` 这个 hook 槽，读到别人的 state。 */
function renderWith(Component, props) {
  return drainPage(() => fakeReact.createElement(Component, props));
}

/* 反复 paint + 排空 effect，直到异步链路全部落地。
   为什么需要它：effect 里常有 `fetch().then(setState)`，而 render() 只在同步的
   effect 排空后返回。数据在第 N 轮 await 之后才 setState，那时 render() 已经返回，
   下一次 render() 会重跑 effect——但 effect 依赖没变就不会再发请求，state 却是上次
   落地的那份，于是「数据到了但界面还是空的」。这里在每一轮 await 之后重画，直到
   没有 pending effect 也不脏为止。 */
async function renderSettled(limit = 40, key = 'daily') {
  let nodes = render(key);
  for (let pass = 0; pass < limit; pass += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const busy = pendingEffects.length > 0 || dirty;
    nodes = render(key);
    if (!busy && pendingEffects.length === 0 && !dirty) return nodes;
  }
  return nodes;
}

/* 一次重绘：hooks 游标归零，effect 攒起来交给 render()。 */
function paint(Page) {
  cursor = 0;
  refCursor = 0;
  effectCursor = 0;
  pendingEffects.length = 0;
  return flatten(Page({}));
}

/* retain 的 ready 是 Promise：等它落地才拿得到 binding。 */
/* 等异步链路落地。旧版一个 tick 够（一次 fetch + 一个 effect）；cadd9dc 之后一屏会
   并行打 config/status/today/days，再各自 setState 触发重绘，再触发下一层 effect——
   单个 setTimeout(0) 只把第一层 Promise 放出来，界面还停在 skeletonRows。
   这里连续让出多个宏任务，直到没有新请求、没有 pending effect、也不脏为止（上限一轮数，
   防死循环）。它不是「多睡一会儿蒙过去」：每轮都检查真的静默了才返回。 */
async function settle() {
  for (let pass = 0; pass < 40; pass += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (pendingEffects.length === 0 && !dirty) {
      /* 再让一拍：确认没有迟到的 setState 把 dirty 重新立起来。 */
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (pendingEffects.length === 0 && !dirty) return;
    }
  }
}

/** 摊平一棵假元素树；函数组件就地展开。
 *
 *  展开一个函数组件时把 `componentPath` 切到它自己的身份上，hook 槽位才跟着走：
 *  父组件渲染到一半去渲染子组件，子组件的 useState 不会挤进父组件的槽位序列。
 *  路径 = 父路径 + 组件名 + 在父节点里的序号；同一位置重渲染时身份稳定，
 *  不同位置不会互相串。 */
function flatten(node) {
  const out = [];
  const walk = (current, path, inherited = null) => {
    if (current === null || current === undefined || typeof current === 'boolean') return;
    if (Array.isArray(current)) {
      /* inherited 必须往下传：briefTree 这类组件 return 的是**数组**，
         数组一穿过就把祖先 class 丢了，`ancestorClass` 于是全是 null。 */
      current.forEach((item, at) => walk(item, `${path}[${at}]`, inherited));
      return;
    }
    if (typeof current !== 'object') return;
    if (typeof current.type === 'function') {
      const name = current.type.name || 'anon';
      const saved = componentPath;
      const savedCursor = cursor;
      const savedRef = refCursor;
      const savedEffect = effectCursor;
      componentPath = `${path}/${name}`;
      cursor = 0; refCursor = 0; effectCursor = 0;
      try {
        /* 真实 React 里 children 就在 props 上；这里元素把它放在平级字段，
           所以展开组件时补进 props——否则签名写 `({ children })` 的组件（SecGroup
           这类面板包装）收到 undefined，面板体渲染为空。只补 props，不经 flatten，
           不会重复展开。 */
        const props = current.props?.children === undefined && current.children !== undefined
          ? { ...current.props, children: current.children }
          : current.props;
        walk(current.type(props), componentPath);
      } finally {
        componentPath = saved; cursor = savedCursor; refCursor = savedRef; effectCursor = savedEffect;
      }
      return;
    }
    /* 记下「最近一个有 className 的祖先」，让断言能问「这个元素在哪个容器里」。
       flatten 是摊平的，没有它就区分不出「简报时间线的 li」和「任务页的 li」——
       只能靠位置切片硬凑，脆且难读。 */
    const nearest = current.props?.className ?? inherited;
    current.ancestorClass = inherited;
    out.push(current);
    (current.children ?? []).forEach((child, at) => walk(child, `${path}/${at}`, nearest));
  };
  walk(node, '', null);
  return out;
}

const byClass = (nodes, className) => nodes.filter((node) => node.props?.className === className);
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

test('整页是两栏：左对话栏 + 右台账栏', () => {
  const nodes = render();
  assert.ok(byClass(nodes, 'desk')[0], '缺两栏容器');
  assert.ok(byClass(nodes, 'chat')[0], '缺左栏');
  assert.ok(byClass(nodes, 'ledger')[0], '缺右栏');
  /* 四个页签。2026-11-18 主人要让「任务」页消失；2026-11-27 请回来；2026-12-10 又按
     主人的新信息架构改成 Today / 工作 / 生活 / 关于她——任务不再占页签，整页搬进
     「关于她」压成窄栏；悄悄话与日记先占位。页签名与顺序本身就是契约。 */
  assert.equal(byClass(nodes, 'tab').length, 4);
  assert.deepEqual(byClass(nodes, 'tab').map(textOf), ['Today', '工作', '生活', '关于她']);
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
  const nodes = await renderSettled();
  const all = whole(nodes);
  assert.ok(byClass(nodes, 'chat')[0], '缺左栏');
  assert.ok(byClass(nodes, 'composer')[0], '缺输入条');
  assert.ok(byClass(nodes, 'btn btn--primary btn--compact')[0], '缺发送键');
  /* 输入框在新版是 composer-box 里那个真 textarea（旧版把 placeholder 挂在盒子上，
     新版挂到 textarea，因为它自己就是可输入元素）。 */
  const input = nodes.find((node) => node.type === 'textarea');
  assert.ok(input, '缺输入框');
  assert.equal(input.props.placeholder, '和她说点什么…');
  /* 页头只剩品牌心 + `diva.` 字标 + 状态 + 两枚动作。
     2026-12-10 主人要「尽可能简约」：cadd9dc 请回来的「日常助手」副标题撤了——
     侧栏入口已经写着日常，页头再说一遍只是占地方。 */
  assert.ok(all.includes('diva'), '页头是 diva 字标');
  assert.ok(!all.includes('日常助手'), '副标题已撤：页头不再复述侧栏入口名');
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
  const deadInput = nodes.find((node) => node.type === 'textarea');
  assert.equal(deadInput?.props.disabled, true, '接不上时输入框不可用');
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
  const nodes = await renderSettled();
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
  let nodes = await renderSettled();
  nodes.find((node) => node.props && node.props['data-dl'] === 'say').props.onChange({ target: { value: '今天天气怎么样' } });
  nodes = render();
  const send = nodes.find((node) => node.props && node.props['data-dl'] === 'send');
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
/* 头部的键在新版统一用 secondary（ghost 留给工具栏）。按文案找，不钉样式。 */
const newChatButton = (nodes) => nodes.find((node) => node.type === 'button' && textOf(node) === '新建聊天');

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
  let nodes = await renderSettled();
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

  /* 模拟一次硬刷新：hooks 与 effect 清掉，本地存储留着。 */
  hookState.clear();
  refState.clear();
  effectDeps.clear();
  pendingEffects.length = 0;
  cursor = 0;
  refCursor = 0;
  effectCursor = 0;
  componentPath = 'root';
  for (const cleanup of effectCleanups.values()) if (typeof cleanup === 'function') cleanup();
  effectCleanups.clear();

  const nodes = await renderSettled();
  assert.ok(byClass(nodes, 'fold-btn')[0], '刷新后仍应有折叠行');
  assert.deepEqual(mineOf(nodes), [], '刷新后旧气泡仍然收着');
});

test('分界指向已不存在的消息时作废：历史被清空后不吞新的一段', async () => {
  reset();
  withMainSession();
  /* 上一代历史（seq 到 999）留下的分界，新会话只有 seq 1..2。 */
  stored.set('dsh-daily/fold/orchestrator-4d18', '999');
  harness.window = twoTurns();
  const nodes = await renderSettled();
  assert.deepEqual(mineOf(nodes), ['早上好'], '过期分界不该把新的一段收起来');
  assert.equal(byClass(nodes, 'fold-btn').length, 0, '不该留一条收着空东西的折叠行');
  assert.equal(stored.has('dsh-daily/fold/orchestrator-4d18'), false, '过期分界从本地抹掉');
});

test('她跑着的时候是「正在输入」，停止键调 cancel', async () => {
  reset();
  withMainSession();
  harness.snapshot = { ...emptySnapshot(), running: true };
  const nodes = await renderSettled();
  assert.ok(byClass(nodes, 'bub bub--typing')[0], '缺「正在输入」');
  const stop = nodes.find((node) => node.type === 'button' && textOf(node) === '停止');
  assert.ok(stop, '缺停止键');
  await stop.props.onClick();
  assert.equal(harness.cancels, 1);
});

test('接不上时把原因写出来，重试会再拉一次列表', async () => {
  reset();
  withMainSession();
  harness.readyError = 'connect ECONNREFUSED';
  const nodes = await renderSettled();
  const all = whole(nodes);
  assert.ok(all.includes('接不上 Superagent 主会话'));
  assert.ok(all.includes('connect ECONNREFUSED'));
  /* 空态的「重试」是新版里唯一一个 secondary 键（其余 ghost 键都是工具入口）。
     按文案 + 可点找它，不再钉具体 class 组合——按钮样式会调，文案不会。 */
  const retry = nodes.find((node) => node.type === 'button' && textOf(node) === '重试');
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
// 下面带选项的用例在停用期间跳过，恢复后自动重新生效。

const uiOn = mod.internals.FREE_HTML_UI;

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

test('打开开关时 html 围栏渲成沙箱 iframe：只给 allow-scripts，srcdoc 里断网', { skip: !uiOn }, async () => {
  reset();
  withMainSession();
  harness.window = assistantOnly('给你做了个东西\n```html\n<h1>朝</h1>\n```\n你看看');
  const nodes = await renderSettled();
  const frames = nodes.filter((node) => node.type === 'iframe');
  assert.equal(frames.length, 1, '一条围栏一个框');
  const { props } = frames[0];
  assert.equal(props.sandbox, 'allow-scripts', '没有 allow-same-origin：它碰不到父页面');
  assert.ok(props.srcDoc.includes('<h1>朝</h1>'), '她的代码原样进 srcdoc');
  assert.ok(props.srcDoc.includes("connect-src 'none'"), 'srcdoc 里断网');
  assert.ok(props.srcDoc.includes('Content-Security-Policy'), 'CSP 得在，否则断网那句是空话');
  const all = whole(nodes);
  assert.ok(all.includes('给你做了个东西') && all.includes('你看看'), '围栏外的文字照常显示');
  assert.ok(!all.includes('```'), '围栏标记本身不该露出来');
  assert.equal(nodes.filter((node) => node.props && node.props.className === 'dl-msg dl-msg--ui').length, 1, '带界面的气泡放宽宽度');
});


test('停用期间 html 围栏当成原文：不长 iframe，字一个不丢', { skip: uiOn }, async () => {
  reset();
  withMainSession();
  harness.window = assistantOnly('给你做了个东西\n```html\n<h1>朝</h1>\n```\n你看看');
  const nodes = await renderSettled();
  assert.equal(nodes.filter((node) => node.type === 'iframe').length, 0, '停用期间没有框');
  const all = whole(nodes);
  assert.ok(all.includes('给你做了个东西') && all.includes('你看看'), '围栏外文字照常');
  assert.ok(all.includes('<h1>朝</h1>'), '围栏里的代码当文字留着，不丢');
  assert.equal(nodes.filter((node) => node.props && node.props.className === 'dl-msg dl-msg--ui').length, 0, '没有界面气泡');
});

test('没有围栏的气泡一个 iframe 都不长（不许把普通回复当界面）', async () => {
  reset();
  withMainSession();
  harness.window = assistantOnly('今天还好，就是有点累。');
  const nodes = await renderSettled();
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
  const nodes = await renderSettled();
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
  const nodes = await renderSettled();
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
  const nodes = await renderSettled();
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
  const nodes = await renderSettled();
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
  const nodes = await renderSettled();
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

test('结构化链路：一次请求、按天分区渲卡、不长得像 iframe', { skip: uiOn }, async () => {
  reset();
  withMainSession();
  const asked = stubToday(dayReply({
    date: stamp(0),
    cards: [{ title: '九点的评审', body: '带上三页纸。' }],
    html: '<h1>整页 HTML 还在，只是没开</h1>',
    history: [],
  }));
  try {
    const nodes = await renderSettled();
    /* 旧版整页只打一条 today；新版同一屏还要 config / status / days / calendar。
       所以「总共只发一次」这个断言已经不代表任何东西，改成真正要保证的两件事：
       today 只问一次（不重复拉），且日期写成 YYYY-MM-DD。 */
    const todayCalls = asked.filter((url) => url.includes('/api/today'));
    assert.equal(todayCalls.length, 1, 'today 只问一次，不重复拉');
    assert.match(todayCalls[0], /^\/dsh-daily\/api\/today\?date=\d{4}-\d{2}-\d{2}$/, '按今天问，日期写成 YYYY-MM-DD');
    assert.equal(nodes.filter((node) => node.type === 'iframe').length, 0, 'FREE_HTML_UI 关着就不长框');
    /* cadd9dc 把 Today 从「整页 genui spec」改成「简报时间线」：日期不进卡片，
       而进 brief-head 的日期行；卡与简报推荐共用同一个 ul.tl。所以断言跟着换位置，
       但「卡里只有标题 + 内容、不重复日期」这条契约没变。 */
    const all = whole(nodes);
    const dayText = mod.internals.dayHeading(stamp(0), new Date());
    assert.ok(all.includes(dayText), 'brief-head 写着日期');
    const lines = byClass(nodes, 'tl')[0];
    if (!lines) {
      const kinds = [...new Set(nodes.map((n) => n.type + (n.props?.className ? '.' + n.props.className : '')))];
      const pane = nodes.filter((n) => n.props?.className === 'pane' || n.props?.className === 'pane-stack');
    }
    assert.ok(lines, '缺简报时间线 ul.tl');
    assert.ok(all.includes('九点的评审'), '卡标题在时间线上');
    assert.ok(all.includes('带上三页纸。'), '卡正文在时间线上');
    assert.ok(!all.includes(mod.internals.TODAY_EMPTY_TEXT), '有卡就不摆空态');
    /* D4：头行固定报「她写的 N 张 · 推荐 M 条」，没卡也写 0 张。 */
    assert.ok(all.includes('她写的 1 张'), '头行报出今天有几张卡');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('历史：按日期倒序往下排，每块开头是那天的分区头', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({
    date: stamp(0),
    cards: [{ title: '今天的', body: '一件' }],
    html: null,
    history: [
      { date: stamp(-1), cards: [{ title: '昨天的', body: '两件' }] },
      { date: stamp(-2), cards: [{ title: '前天的', body: '三件' }] },
    ],
  }));
  try {
    const nodes = await renderSettled();
    const { dayHeading } = mod.internals;
    const all = whole(nodes);
    /* 新版不再把历史铺成「每天一个分隔头 + 卡」，而是收进 hist-list：一行一天，
       写日期 + 张数，点进去才换那天。所以断言换成这个结构。 */
    const histDates = byClass(nodes, 'hist-date').map(textOf);
    assert.deepEqual(histDates, [
      dayHeading(stamp(-1), new Date()),
      dayHeading(stamp(-2), new Date()),
    ], '历史按宿主给的倒序排，一行一天');
    assert.ok(all.includes('更早的记录 · 2 天'), '折叠头写出有几天');
    assert.ok(all.includes('今天的'), '今天那块内容仍然在最上面');
    assert.ok(!all.includes('昨天的两件'), '历史内容不再直接铺在页面上');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('今天没卡：一句「今天还没有要注意的事情哦！」，历史照常往下排', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({
    date: stamp(0),
    cards: [],
    html: null,
    history: [{ date: stamp(-1), cards: [{ title: '昨天', body: '还有这一条' }] }],
  }));
  try {
    const nodes = await renderSettled();
    const all = whole(nodes);
    assert.ok(all.includes(mod.internals.TODAY_EMPTY_TEXT), '今天的空态是那句话');
    /* 新版：今天没卡就在简报体里摆空态，历史仍是 hist-list 里的一行。 */
    const histDates = byClass(nodes, 'hist-date').map(textOf);
    assert.deepEqual(histDates, [mod.internals.dayHeading(stamp(-1), new Date())], '历史那天在列表里');
    assert.ok(all.includes('更早的记录 · 1 天'), '折叠头写出有几天');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('读盘途中给骨架：不把「今天没卡」冒充成结果', async () => {
  reset();
  withMainSession();
  let release = null;
  /* 只有 today 这条挂起，其余接口立刻给空——否则 status/config 也会拿到 today 的形状。 */
  fakeWindow.fetch = (url) => {
    const path = String(url);
    if (!path.includes('/api/today')) {
      return Promise.resolve({ ok: true, json: async () => ({ ok: true, config: null, status: null, memory: null, problems: [], present: false, days: [] }) });
    }
    return new Promise((resolve) => {
      release = () => resolve(dayReply({ date: stamp(0), cards: [], html: null, history: [] }));
    });
  };
  try {
    const first = render();
    /* 新版骨架按「组」摆：每组两条 .crow.is-skel（旧版是三张 dl-skel-card）。
       今天是总是渲染的一块，所以读盘时至少能看到一组骨架。 */
    assert.ok(byClass(first, 'crow is-skel').length >= 2, '读盘时先摆骨架');
    assert.ok(!whole(first).includes(mod.internals.TODAY_EMPTY_TEXT), '还没读完，不冒充「今天没卡」');
    release();
    const nodes = await renderSettled();
    /* 只断言 Today 那一块：其它页（工作 / 任务）在本次 stub 下拿不到自己的数据，
       按设计仍然摆着各自的骨架——它们不退场不是 Today 没读完。 */
    const todayPane = nodes.find((node) => node.props?.id === 'today-pane');
    assert.ok(todayPane, '缺 Today 面板');
    assert.equal(byClass(todayPane.children ?? [], 'crow is-skel').length, 0, 'Today 读完骨架退场');
    /* 空态在新版分四档：没梳理过 / 简报跑过但推荐没生成 / 没值得推的 / 按 stats 说。
       本 stub 没有 brief.digestRanAt，所以走第二档。断言「给了一句空态、且不是空白」，
       不再钉死成 TODAY_EMPTY_TEXT 那一档。 */
    const emptyText = whole(nodes);
    assert.ok(
      emptyText.includes('还没有生成推荐') || emptyText.includes(mod.internals.TODAY_EMPTY_TEXT),
      '真没卡时才给空态（按实际档位）');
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
    const nodes = await renderSettled();
    const all = whole(nodes);
    /* 半张卡不画：只有标题、只有内容、null、非对象都不该出现在时间线上。 */
    assert.ok(!all.includes('只有标题'), '只有标题的卡不画');
    assert.ok(!all.includes('只有内容'), '只有内容的卡不画');
    /* 这份数据里三天历史全都无效：坏日期、空卡、只有空白标题的卡。
       新版历史区只列「真有卡」的日子，所以这三条应当一条都不出现。 */
    const badHeads = byClass(nodes, 'hist-date').map(textOf);
    assert.equal(badHeads.length, 0, '没有有效卡的日子不进历史列表');
    /* 今天没卡 → 空态（按实际档位，不钉成 TODAY_EMPTY_TEXT）。 */
    assert.ok(
      all.includes('还没有生成推荐') || all.includes(mod.internals.TODAY_EMPTY_TEXT),
      '于是回到空态');
  } finally {
    delete fakeWindow.fetch;
  }
});

// ── 月历：翻月 / 翻年 / 选日 ────────────────────────────────────────────────
//
// 2026-12-09（主人「日常版块的历史回溯没办法修改日期，比如说上个月，去年」）：
// 月历的月份原先由选中日派生、工具栏只有一个写死标题、`is-out` 的相邻月格子是
// 不可点的 div，于是「上个月 / 去年」在界面上根本到不了。宿主 `/days?month=` 与
// `/today?date=` 本来就收任意月份与日期——缺的只是控件。

/** 独立的月份算术（故意不复用被测实现，避免自己证明自己）。 */
function monthLabel(month) {
  return month.slice(0, 4) + ' 年 ' + Number(month.slice(5, 7)) + ' 月';
}

function monthsBefore(month, count) {
  let year = Number(month.slice(0, 4));
  let mon = Number(month.slice(5, 7)) - count;
  while (mon <= 0) { mon += 12; year -= 1; }
  return String(year).padStart(4, '0') + '-' + String(mon).padStart(2, '0');
}

const classesOf = (node) => String(node.props?.className ?? '').split(/\s+/).filter(Boolean);
const hasClassOf = (node, name) => classesOf(node).includes(name);
const byId = (nodes, id) => nodes.find((node) => node.props?.id === id);

/** 打开月历并等它落到 ready；返回压平后的节点。 */
async function openCalendar() {
  const closed = await renderSettled();
  const trigger = byId(closed, 'btn-open-calendar');
  assert.ok(trigger, '缺日期条上的「打开月历」按钮');
  click(trigger);
  return await renderSettled();
}

test('月历翻月的纯函数：跨年、日号溢出、越界与坏形状都不炸', () => {
  const { shiftMonth, shiftDateByMonths } = mod.internals;
  assert.equal(shiftMonth('2026-01', -1), '2025-12', '跨年往前');
  assert.equal(shiftMonth('2026-12', 1), '2027-01', '跨年往后');
  assert.equal(shiftMonth('2026-03', -12), '2025-03', '退一年');
  assert.equal(shiftMonth('2026-03', 12), '2027-03', '进一年');
  assert.equal(shiftMonth('2026-13', -1), '2026-13', '月份越界不猜成下一年');
  assert.equal(shiftMonth('不是月份', -1), '不是月份', '坏形状原样返回');
  assert.equal(shiftMonth('1000-01', -1), '1000-01', '触底不再往前');
  assert.equal(shiftMonth('9999-12', 1), '9999-12', '触顶不再往后');
  assert.equal(shiftDateByMonths('2026-03-31', -1), '2026-02-28', '日号超过当月天数取月末');
  assert.equal(shiftDateByMonths('2028-03-31', -1), '2028-02-29', '闰年二月 29');
  assert.equal(shiftDateByMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(shiftDateByMonths('2026-05-15', -12), '2025-05-15', '翻年保留日号');
  assert.equal(shiftDateByMonths('2026-05-15', 12), '2027-05-15');
  assert.equal(shiftDateByMonths('不是日期', 1), '不是日期');
});

test('月历能翻到上个月 / 去年：标题与 /days 请求一起换月', async () => {
  reset();
  withMainSession();
  const asked = stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [] }));
  try {
    let nodes = await openCalendar();
    const thisMonth = stamp(0).slice(0, 7);
    assert.equal(textOf(byId(nodes, 'cal-month-title')), monthLabel(thisMonth), '打开时停在这个月');
    assert.ok(asked.some((url) => url.includes('/api/days?month=' + thisMonth)), '打开要取这个月');

    click(byId(nodes, 'btn-cal-prev-month'));
    nodes = await renderSettled();
    const lastMonth = monthsBefore(thisMonth, 1);
    assert.equal(textOf(byId(nodes, 'cal-month-title')), monthLabel(lastMonth), '‹ 退一个月');
    assert.ok(asked.some((url) => url.includes('/api/days?month=' + lastMonth)), '翻月要重取那个月');

    click(byId(nodes, 'btn-cal-prev-year'));
    nodes = await renderSettled();
    const lastYear = monthsBefore(lastMonth, 12);
    assert.equal(textOf(byId(nodes, 'cal-month-title')), monthLabel(lastYear), '‹‹ 退一年');
    assert.ok(asked.some((url) => url.includes('/api/days?month=' + lastYear)), '翻年也要重取');

    click(byId(nodes, 'btn-cal-next-year'));
    nodes = await renderSettled();
    assert.equal(textOf(byId(nodes, 'cal-month-title')), monthLabel(lastMonth), '›› 再回来');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('月历的相邻月格子可以点：点了就跳到那个月', async () => {
  reset();
  withMainSession();
  const asked = stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [] }));
  try {
    let nodes = await openCalendar();
    const out = byClass(nodes, 'cal-cell is-out').find((node) => typeof node.props?.['data-cal-iso'] === 'string');
    assert.ok(out, '42 格里应有相邻月的格子');
    const iso = out.props['data-cal-iso'];
    const targetMonth = iso.slice(0, 7);
    assert.notEqual(targetMonth, stamp(0).slice(0, 7), '它属于另一个月');
    click(out);
    nodes = await renderSettled();
    assert.equal(textOf(byId(nodes, 'cal-month-title')), monthLabel(targetMonth), '标题跟到那个月');
    assert.ok(asked.some((url) => url.includes('/api/days?month=' + targetMonth)), '并且重取那个月');
    const selected = nodes.find((node) => hasClassOf(node, 'cal-cell') && hasClassOf(node, 'is-selected'));
    assert.ok(selected, '点了那天要落成选中态');
    assert.equal(selected.props['data-cal-iso'], iso);
  } finally {
    delete fakeWindow.fetch;
  }
});

test('月历选一天：Today 转到那天，横幅说明在回溯历史', async () => {
  reset();
  withMainSession();
  const asked = stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [] }));
  try {
    let nodes = await openCalendar();
    click(byId(nodes, 'btn-cal-prev-month'));
    nodes = await renderSettled();
    const cells = nodes.filter((node) => hasClassOf(node, 'cal-cell') && typeof node.props?.['data-cal-iso'] === 'string');
    assert.ok(cells.length >= 28, '这个月要有格子');
    const target = cells.find((node) => node.props['data-cal-iso'].endsWith('-15')) ?? cells[0];
    const iso = target.props['data-cal-iso'];
    click(target);
    nodes = await renderSettled();
    const go = nodes.find((node) => node.type === 'button' && textOf(node).includes('台账视图'));
    assert.ok(go, '缺「切到 X 台账视图」主按钮');
    click(go);
    nodes = await renderSettled();
    assert.ok(asked.some((url) => url === '/dsh-daily/api/today?date=' + iso), '要按选中那天问 /today');
    assert.equal(textOf(byId(nodes, 'today-date-label')), mod.internals.dayHeading(iso, new Date()), '日期条跟着走');
    assert.ok(byId(nodes, 'history-banner'), '非今日要有「正在回溯历史台账」横幅');
    assert.equal(byId(nodes, 'dlg-calendar').props['data-open'], 'false', '挑完要关掉月历');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('更早的记录到底时有月历出口', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({
    date: stamp(0),
    cards: [],
    html: null,
    history: [{ date: stamp(-1), cards: [{ title: '昨天', body: '一条' }] }],
  }));
  try {
    let nodes = await renderSettled();
    const toggle = nodes.find((node) => node.type === 'button' && textOf(node).includes('更早的记录'));
    assert.ok(toggle, '缺「更早的记录」折叠头');
    click(toggle);
    nodes = await renderSettled();
    const more = byId(nodes, 'btn-hist-calendar');
    assert.ok(more, '宿主只带 14 天，列表到底要给一条去月历的路');
    click(more);
    nodes = await renderSettled();
    assert.equal(byId(nodes, 'dlg-calendar').props['data-open'], 'true', '点了要打开月历');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('宿主连不上（fetch 抛错）：不炸、不空白，仍是安静的今天空态', async () => {
  reset();
  withMainSession();
  fakeWindow.fetch = async () => { throw new Error('offline') };
  try {
    const nodes = await renderSettled();
    const all = whole(nodes);
    assert.equal(nodes.filter((node) => node.type === 'iframe').length, 0);
    /* 连不上时交付的是「失败行 + 重试」，不是空白也不是假空态。 */
    assert.ok(all.includes('重试'), '给一条可重试的失败行');
    assert.ok(all.includes('对话'), '整页还在，不是空白页');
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

test('todaySpec：一张卡就是「标题 + 内容」两行，卡里不重复日期', () => {
  const { todaySpec } = mod.internals;
  const spec = todaySpec({
    date: '2026-11-15',
    cards: [{ title: '事件标题', body: '一两句内容' }],
    history: [{ date: '2026-11-14', cards: [{ title: '昨天的标题', body: '昨天的话' }] }],
  }, new Date('2026-11-15T12:00:00'));
  assert.deepEqual(spec.items[0], { type: 'divider', label: '11 月 15 日' });
  assert.equal(spec.items[1].type, 'card');
  assert.equal(spec.items[1].title, '事件标题');
  assert.deepEqual(spec.items[1].items, [{ type: 'text', content: '一两句内容', size: 'body' }]);
  assert.deepEqual(spec.items[2], { type: 'divider', label: '11 月 14 日' });
  assert.equal(spec.items[3].title, '昨天的标题');
  assert.ok(!JSON.stringify(spec).includes('2026-11-15'), '日期只在分区头，卡里不写');
});

test('todaySpec：带 nodes 的卡按「标题 + 正文 + 图」排，正文可省', () => {
  const { todaySpec } = mod.internals;
  const spec = todaySpec({
    date: '2026-11-15',
    cards: [
      {
        title: '带图的新卡',
        body: '一句正文',
        nodes: [
          { type: 'badge', label: '线索级', tone: 'warn' },
          { type: 'chart', kind: 'bars', data: [{ label: '缓存命中', value: 0.5 }] },
        ],
      },
      { title: '只有图', nodes: [{ type: 'text', content: '一句话' }] },
      { title: '旧格式', body: '两行字' },
      { title: '坏 nodes', body: '正文还在', nodes: '不是数组' },
    ],
    history: [],
  }, new Date('2026-11-15T12:00:00'));
  assert.deepEqual(spec.items[0], { type: 'divider', label: '11 月 15 日' });
  assert.deepEqual(spec.items[1], {
    type: 'card',
    title: '带图的新卡',
    items: [
      { type: 'text', content: '一句正文', size: 'body' },
      { type: 'badge', label: '线索级', tone: 'warn' },
      { type: 'chart', kind: 'bars', data: [{ label: '缓存命中', value: 0.5 }] },
    ],
  });
  assert.deepEqual(spec.items[2], { type: 'card', title: '只有图', items: [{ type: 'text', content: '一句话' }] });
  assert.deepEqual(spec.items[3], {
    type: 'card',
    title: '旧格式',
    items: [{ type: 'text', content: '两行字', size: 'body' }],
  }, '没有 nodes 的旧卡行为不变');
  assert.deepEqual(spec.items[4], {
    type: 'card',
    title: '坏 nodes',
    items: [{ type: 'text', content: '正文还在', size: 'body' }],
  }, 'nodes 不是数组时当没有，正文照常');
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

test('带 nodes 的卡真的画出来：徽标 + 强调句 + 小图表同卡，旧格式卡并存', async () => {
  reset();
  withMainSession();
  stubToday(dayReply({
    date: stamp(0),
    cards: [
      {
        title: '两条降价先停在线索级',
        body: '官网原文还没现抓过，数字先记着，不下结论。',
        nodes: [
          {
            type: 'row',
            items: [
              { type: 'badge', label: '线索级', tone: 'warn' },
              { type: 'badge', label: '待核实', tone: 'warn' },
            ],
          },
          { type: 'text', content: '缓存命中 0.5 元 / 百万 tokens', size: 'h3' },
          {
            type: 'chart',
            kind: 'bars',
            data: [{ label: '缓存命中', value: 0.5 }, { label: '单任务', value: 11.16 }],
          },
          { type: 'tabs', tabs: [{ label: '未知节点', items: [] }] },
        ],
      },
      { title: '旧格式卡', body: '还是标题加两行字。' },
    ],
    history: [],
  }));
  try {
    const nodes = await renderSettled();
    const all = whole(nodes);
    /* 新版把「她写的卡」排进简报时间线（li），卡里的 nodes 仍交给 renderSpec 画——
       所以断言从「两张 dl-g-card」改成「时间线上有两张、且 nodes 真画出来了」。 */
    const timeline = byClass(nodes, 'tl')[0];
    assert.ok(timeline, '缺简报时间线');
    /* 只数「挂在简报时间线底下」的 li：flatten 已给每个节点记了最近祖先 class。 */
    const rows = nodes.filter((node) => node.type === 'li' && node.ancestorClass === 'tl');
    assert.equal(rows.length, 2, '带图卡与旧格式卡都在时间线上');
    assert.ok(all.includes('两条降价'), '带图卡的标题在');
    assert.ok(all.includes('线索级') && all.includes('待核实'), '徽标画出来了');
    assert.ok(all.includes('官网原文还没现抓过'), '正文画出来了');
    assert.ok(all.includes('缓存命中 0.5 元 / 百万 tokens'), '强调句画出来了');
    assert.equal(
      nodes.filter((node) => node.props?.className === 'dl-g-chart-row').length,
      2,
      '小图表两条柱',
    );
    assert.ok(!all.includes('未知节点'), '未知节点只丢自己，不连坐整张卡');
    assert.ok(all.includes('旧格式卡'), '旧格式卡也在');
    assert.ok(all.includes('还是标题加两行字。'), '旧格式仍是标题 + 正文两行');
  } finally {
    delete fakeWindow.fetch;
  }
});

/** 让宿主的 /dsh-daily/api/today 回一份可预期的答案。返回记录请求地址的盒子。 */
/* 按路径分发。旧版右栏只打 `/api/today` 一条，所以「所有请求都返回 today」够用；
   cadd9dc 之后右栏同时要 config / status / days / calendar，一条假响应喂四方必然
   形状错位（status 里没有 ok 字段就当场抛）。这里让 today 走调用方给的 reply，
   其余接口给「明确的空」——空是被支持的正常状态，测试断言的仍然是 today 那条链路。 */
function stubToday(reply) {
  const asked = []
  fakeWindow.fetch = async (url) => {
    const path = String(url)
    asked.push(path)
    if (/\.json$/.test(path) || path.includes('/api/today')) return reply
    if (path.includes('/api/config')) {
      return { ok: true, json: async () => ({ ok: true, config: null, problems: [], present: false }) }
    }
    if (path.includes('/api/status')) {
      return { ok: true, json: async () => ({ ok: true, status: null, memory: null }) }
    }
    if (path.includes('/api/days')) {
      return { ok: true, json: async () => ({ ok: true, days: [] }) }
    }
    /* 其余（assistant / calendar / user-insight…）一律给空数组形态，不假装成功业务。 */
    return { ok: true, json: async () => ({ ok: true }) }
  }
  return asked
}

test('worker 写了今天那一页：右栏渲成沙箱 iframe，不摆空态', { skip: !uiOn }, async () => {
  reset();
  withMainSession();
  const asked = stubToday({ ok: true, json: async () => ({ ok: true, html: '<h1>今天三件事</h1>' }) });
  try {
    const nodes = await renderSettled();
    const frames = nodes.filter((node) => node.type === 'iframe');
    assert.equal(frames.length, 1, '右栏 Today 应该有一个框');
    assert.equal(frames[0].props.sandbox, 'allow-scripts', '和左栏同一套边界');
    assert.ok(frames[0].props.srcDoc.includes('今天三件事'), 'worker 的 HTML 原样进 srcdoc');
    assert.ok(frames[0].props.srcDoc.includes("connect-src 'none'"), '框里断网');
    assert.equal(byClass(nodes, 'dl-g-card').length, 0, '有真页面就不再摆空态');
    assert.ok(whole(nodes).includes('worker 写的 HTML'), '标题条要说清这是 worker 写的');
    assert.equal(asked.length, 1, '只问一次');
    assert.match(asked[0], /^\/dsh-daily\/api\/today\?date=\d{4}-\d{2}-\d{2}$/, '按今天问，日期写成 YYYY-MM-DD');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('今天还没人写（404）：只给一句空态，不再摆示例卡', { skip: !uiOn }, async () => {
  reset();
  withMainSession();
  stubToday({ ok: false, status: 404, json: async () => ({ ok: false, message: '还没有人写' }) });
  try {
    const nodes = await renderSettled();
    const all = whole(nodes);
    assert.equal(nodes.filter((node) => node.type === 'iframe').length, 0, '没有内容就不该长框');
    assert.ok(all.includes('自由 HTML 通道开着，今天没有 HTML'), '标题条要说清没有 HTML');
    assert.ok(all.includes(mod.internals.TODAY_EMPTY_TEXT), '空态退回结构化那句');
    for (const gone of ['今天天气', '每日推荐', '示例数据', '示例封面', '8:00 晨间简报', '身体信号', '快速打开']) {
      assert.ok(!all.includes(gone), `示例内容「${gone}」应该已经删掉`);
    }
    assert.equal(byClass(nodes, 'dl-g-badge').length, 0, '不再有「示例」角标');
    assert.equal(byClass(nodes, 'dl-g-stat').length, 0, '不再有假指标');
    assert.equal(nodes.filter((node) => node.type === 'img').length, 0, '不再有示例配图');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('宿主连不上（fetch 抛错）：不炸、不空白，仍是安静的空态', { skip: !uiOn }, async () => {
  reset();
  withMainSession();
  fakeWindow.fetch = async () => { throw new Error('offline') };
  try {
    const nodes = await renderSettled();
    const all = whole(nodes);
    assert.equal(nodes.filter((node) => node.type === 'iframe').length, 0);
    assert.ok(all.includes(mod.internals.TODAY_EMPTY_TEXT), '整页还在，不是空白页');
    assert.ok(!all.includes('示例数据'), '不拿假数据填空白');
  } finally {
    delete fakeWindow.fetch;
  }
});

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

test('Today 页没有数据时不再有示例卡与演示简报：只留一天的空态', async () => {
  reset();
  withMainSession();
  /* 「没有数据」要真的回一份空数据：不给 stub 的话 fetch 直接不可用，
     渲染出来的是失败态，那测的就不是这条。 */
  stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [] }));
  const nodes = await renderSettled();
  const all = whole(nodes);
  for (const gone of [
    '今天天气', '每日推荐', '示例数据', '示例封面', '示例配图 · 本地 SVG，不联网',
    '8:00 晨间简报', '三件要紧的事都在这里', '身体信号', '快速打开', '待你确认',
    '接下来的安排', '团队站会', '学校旅行准备', '本地演示 · 所有改动仅保存在当前页面',
  ]) {
    assert.ok(!all.includes(gone), `演示内容「${gone}」应该已经删掉`);
  }
  assert.equal(byClass(nodes, 'dl-g-badge').length, 0, '不再有「示例」角标');
  assert.equal(byClass(nodes, 'dl-g-stat').length, 0, '不再有假指标');
  assert.equal(nodes.filter((node) => node.type === 'img').length, 0, '不再有示例配图');
  /* 新版空态分四档，这里没数据时是「还没生成推荐」或 TODAY_EMPTY_TEXT 那一档。 */
  assert.ok(
    all.includes('还没有生成推荐') || all.includes(mod.internals.TODAY_EMPTY_TEXT),
    '留下的是一句空态');
  assert.equal(byClass(nodes, 'tl').length, 0, '一张卡都不摆（时间线不画）');
  /* 今天那块的头还在：写着日期与「她写的 0 张」。 */
  assert.ok(byClass(nodes, 'brief-head').length > 0, '今天那块的简报头还在');
});

/* 2026-12-10 主人改信息架构：「将悄悄话版块和任务版块移出，新建一个版块：关于她。」
   页签从 Today / 工作 / 任务 / 悄悄话 改成 Today / 工作 / 生活 / 关于她；任务整页压成
   窄版搬进「关于她」，悄悄话与日记先占位。

   同日 10:4x 主人再改这一页的排布：「三个板块并排有问题，应该有一个选择框位于 diva
   头像和名字下方，切换哪个版块就切换到哪里。」于是三列栅格退役：头像与名字下面一排
   选择器，下面同一位置只开一栏。这条钉选择器的三项、顺序与默认栏。 */
test('「关于她」：默认笑脸头像 + 名字 + 三栏选择器（悄悄话 / 任务 / 日记）', () => {
  const nodes = render();
  const all = whole(nodes);
  assert.ok(byClass(nodes, 'tab').some((node) => textOf(node) === '关于她'), '缺「关于她」页签');
  const panels = nodes
    .filter((node) => node.props?.['data-about'] !== undefined)
    .map((node) => node.props['data-about']);
  assert.deepEqual(panels, ['whisper', 'task', 'diary'], '三栏顺序：悄悄话 → 任务 → 日记');
  const tabsOf = (list) => list.filter((node) => node.props?.['data-about-tab'] !== undefined);
  assert.deepEqual(tabsOf(nodes).map((node) => node.props['data-about-tab']),
    ['whisper', 'task', 'diary'], '选择器三项，顺序与三栏一致');
  assert.deepEqual(tabsOf(nodes).map(textOf), ['悄悄话', '任务', '日记'], '选择器写的是这三栏的名字');
  assert.equal(tabsOf(nodes).filter((node) => node.props['aria-selected'] === 'true').length, 1,
    '同一时刻只有一项是选中的');
  const avatar = nodes.find((node) => node.props?.role === 'img'
    && String(node.props['aria-label'] ?? '').includes('笑脸'));
  assert.ok(avatar, '缺默认笑脸头像');
  assert.ok(all.includes('Diva'), '名字要画出来');
  assert.ok(all.includes(mod.internals.ABOUT_WHISPER_TEXT), '悄悄话栏要写清它现在在哪');
  assert.ok(all.includes('个人助手'), '悄悄话指路要指向个人助手');
  assert.ok(all.includes(mod.internals.ABOUT_DIARY_TEXT), '日记栏要说明还没接数据');
});

/* 三块常驻、非当前块 `hidden`：切栏不重建组件，任务列表与读取都不重跑。
   默认开「任务」（三栏里唯一有真数据的那栏），点了就换，同一时刻只开一栏。 */
test('「关于她」：默认只开「任务」一栏，点选择器切到哪栏就显示哪栏', () => {
  const shown = (nodes) => nodes
    .filter((node) => node.props?.['data-about'] !== undefined && node.props.hidden !== true)
    .map((node) => node.props['data-about']);
  const pick = (nodes, id) => nodes.find((node) => (node.props?.['data-about-tab'] ?? '') === id);

  let nodes = render();
  assert.deepEqual(shown(nodes), ['task'], '默认只开一栏，且是任务');
  assert.equal(mod.internals.ABOUT_DEFAULT, 'task', '默认栏写在常量里，和选择器同源');

  click(pick(nodes, 'whisper'));
  nodes = render();
  assert.deepEqual(shown(nodes), ['whisper'], '点了悄悄话就只开悄悄话');
  assert.equal(pick(nodes, 'whisper').props['aria-selected'], 'true', '选中态跟着走');
  assert.equal(pick(nodes, 'task').props['aria-selected'], 'false', '原来那栏让开');

  click(pick(nodes, 'diary'));
  nodes = render();
  assert.deepEqual(shown(nodes), ['diary'], '点了日记就只开日记');
  assert.equal(nodes.filter((node) => node.props?.['data-about'] !== undefined).length, 3,
    '三块都在，切栏不销毁别的栏');
});

/* 工作页点任务卡「详情」会带着 `focus.tab === 'task'` 跳进来。那时如果人还停在日记或
   悄悄话，选择器必须自己跟过去，否则跳到一栏看不见详情——这条钉那个自动跟随。 */
test('「关于她」：停在日记时带着 focus.tab=task 进来，选择器回到「任务」', () => {
  reset();
  const { AboutView } = mod.internals;
  const shown = (nodes) => nodes
    .filter((node) => node.props?.['data-about'] !== undefined && node.props.hidden !== true)
    .map((node) => node.props['data-about']);
  let nodes = renderWith(AboutView, { focus: null });
  assert.deepEqual(shown(nodes), ['task'], '没有 focus 时是默认栏');
  const pick = (list, id) => list.find((node) => (node.props?.['data-about-tab'] ?? '') === id);

  click(pick(nodes, 'diary'));
  nodes = renderWith(AboutView, { focus: null });
  assert.deepEqual(shown(nodes), ['diary'], '人可以先停在别的栏');

  nodes = renderWith(AboutView, { focus: { tab: 'task', id: 'sch_probe' } });
  assert.deepEqual(shown(nodes), ['task'], 'focus 指向 task，选择器要跟过去');
  assert.equal(pick(nodes, 'task').props['aria-selected'], 'true', '选中态也要跟');
});

/* 悄悄话整页 2026-12-10 搬到「VIVY工具 › 个人助手」；这一轮再把唯一的页签也撤掉，
   内容只剩「关于她 › 悄悄话」里的一句指路。钉三件事：不再是页签、不冒认数据页
   （没有 `#whisper-pane`）、日常不再请求 `/whispers`。 */
test('悄悄话页签已移出：关于她里只留一句指路，日常不再取悄悄话', async () => {
  reset();
  withMainSession();
  const calls = stubAssistant({ whispers: [whisperRow()] });
  try {
    const nodes = await renderSettled();
    const all = whole(nodes);
    assert.ok(!byClass(nodes, 'tab').some((node) => textOf(node) === '悄悄话'), '悄悄话不该再是页签');
    assert.ok(all.includes(mod.internals.ABOUT_WHISPER_TEXT), '关于她要写清悄悄话在哪');
    assert.ok(all.includes('个人助手'), '指路要指向个人助手');
    assert.equal(nodes.filter((node) => node.props?.id === 'whisper-pane').length, 0, '不用数据页的 DOM 契约');
    assert.ok(!calls.some((call) => call.path.includes('/dsh-assistant/api/whispers')), '日常不该再请求悄悄话');
    assert.equal(byClass(nodes, 'tab-cnt').length, 0, '没有未决数可报，徽标不画');
  } finally {
    delete fakeWindow.fetch;
  }
});

/* 「生活」2026-12-11（DV-LIFE-002）：想法列表 → 想法详情（持久化 / 待办两段）。
   「其他想法」是视图分组，不是系统造的目标；持久化没有排期就照实写「未排期」，
   不写「下次唤醒」——唤醒器还在阶段四。 */

function lifeGoal(overrides = {}) {
  return {
    id: 'goal_life1',
    version: 1,
    statement: '每天看一遍 Epic 免费游戏',
    successCriteria: ['知道我领了什么'],
    status: 'active',
    domain: 'life',
    progress: [],
    scheduleIds: [],
    ...overrides,
  };
}

function lifePersist(overrides = {}) {
  return {
    id: 'persist_1',
    version: 1,
    domain: 'life',
    goalId: 'goal_life1',
    title: '每周看一次 Epic',
    instruction: '看看这周有没有新的免费游戏',
    policy: { include: ['Epic 免费游戏'], exclude: [] },
    cadence: { minHours: 12, maxHours: 168 },
    status: 'active',
    history: [],
    ...overrides,
  };
}

function lifeTodo(overrides = {}) {
  return {
    id: 'todo_l1',
    version: 1,
    domain: 'life',
    goalId: 'goal_life1',
    title: '领这个月的免费游戏',
    note: '',
    lane: 'attention',
    priority: 'normal',
    status: 'open',
    source: { kind: 'persist' },
    ...overrides,
  };
}

/** 摆一份 /state；POST /todos 记进 calls。 */
function stubLife(state) {
  const calls = [];
  fakeWindow.fetch = async (url, init = {}) => {
    const path = String(url);
    calls.push({ path, init });
    if (path.includes('/dsh-assistant/api/state')) {
      return { ok: true, status: 200, json: async () => ({ ok: true, adapter: 'dsh', ...state }) };
    }
    if (path.includes('/dsh-assistant/api/todos') && (init.method ?? 'GET') === 'POST') {
      return { ok: true, status: 200, json: async () => ({ ok: true, item: lifeTodo({ status: 'done' }), version: 2 }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, config: null, status: null, memory: null, problems: [], present: false, days: [] }) };
  };
  return calls;
}

function paintLife() {
  cursor = 0;
  refCursor = 0;
  effectCursor = 0;
  pendingEffects.length = 0;
  return flatten(mod.internals.LifeView({}));
}

async function renderLifeSettled(limit = 40) {
  let nodes = paintLife();
  for (let pass = 0; pass < limit; pass += 1) {
    for (const { key, fn } of pendingEffects.splice(0)) {
      const previous = effectCleanups.get(key);
      if (typeof previous === 'function') previous();
      effectCleanups.set(key, fn());
    }
    if (dirty) {
      dirty = false;
      nodes = paintLife();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (pendingEffects.length === 0 && !dirty) return nodes;
  }
  return nodes;
}

test('生活：想法列表只放生活目标 + 「其他想法」，计数按归属算', async () => {
  reset();
  withMainSession();
  stubLife({
    goals: [lifeGoal(), lifeGoal({ id: 'goal_work1', domain: 'work', statement: '工作目标' })],
    persists: [lifePersist(), lifePersist({ id: 'persist_2', goalId: undefined, title: '零散的长期事' })],
    todos: [lifeTodo()],
  });
  try {
    const nodes = await renderLifeSettled();
    const ideas = nodes.filter((node) => node.props?.['data-dl'] === 'life-idea');
    assert.equal(ideas.length, 2, '一个生活想法 + 其他想法；工作目标不进来');
    assert.ok(whole([ideas[0]]).includes('每天看一遍 Epic 免费游戏'), '生活想法排在前面');
    assert.ok(whole([ideas[1]]).includes('其他想法'), '「其他想法」始终在');
    const all = whole(nodes);
    assert.ok(!all.includes('工作目标'), '工作目标不进生活页');
    assert.ok(all.includes('1 条持久化 · 1 条待办'), '想法下计数按归属算');
    assert.ok(all.includes('1 条持久化 · 0 条待办'), '「其他想法」按无归属的算');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('生活：点进想法是「持久化 / 待办」两段，持久化没排期就写「未排期」', async () => {
  reset();
  withMainSession();
  stubLife({ goals: [lifeGoal()], persists: [lifePersist()], todos: [lifeTodo()] });
  try {
    let nodes = await renderLifeSettled();
    const idea = nodes.find((node) => node.props?.['data-dl'] === 'life-idea'
      && node.props?.['data-idea'] === 'goal_life1');
    assert.ok(idea, '要有这一条想法');
    click(idea);
    await settle();
    nodes = await renderLifeSettled();

    const groups = nodes
      .filter((node) => typeof node.props?.id === 'string' && node.props.id.startsWith('group-life-'))
      .map((node) => node.props.id);
    assert.deepEqual(groups, ['group-life-persist', 'group-life-todo'], '顺序：持久化 → 待办');

    const all = whole(nodes);
    assert.ok(all.includes('每周看一次 Epic'), '持久化条目在');
    assert.ok(all.includes('看：Epic 免费游戏'), '策略一句话讲清楚');
    assert.ok(all.includes('未排期'), '没有排期就照实说，不写「下次唤醒」');
    assert.ok(all.includes('领这个月的免费游戏'), '待办条目在');

    const back = nodes.find((node) => node.props?.['data-dl'] === 'life-back');
    assert.ok(back, '详情要能退回列表');
    click(back);
    await settle();
    const listAgain = await renderLifeSettled();
    assert.ok(listAgain.some((node) => node.props?.['data-dl'] === 'life-idea'), '退回来是列表');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('生活：勾掉一条生活待办 → POST complete，不删档案', async () => {
  reset();
  withMainSession();
  const calls = stubLife({ goals: [lifeGoal()], persists: [], todos: [lifeTodo()] });
  try {
    let nodes = await renderLifeSettled();
    const idea = nodes.find((node) => node.props?.['data-dl'] === 'life-idea'
      && node.props?.['data-idea'] === 'goal_life1');
    click(idea);
    await settle();
    nodes = await renderLifeSettled();

    const done = nodes.find((node) => node.props?.['data-dl'] === 'life-todo-done');
    assert.ok(done, '待办行要有「勾掉」');
    click(done);
    await settle();
    await renderLifeSettled();

    const post = calls.find((call) => (call.init.method ?? 'GET') === 'POST');
    assert.ok(post, '要有一次 POST');
    const body = JSON.parse(post.init.body);
    assert.equal(body.action, 'complete');
    assert.equal(body.id, 'todo_l1');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('交互：点页签换视图，四页常驻不重建', async () => {
  reset();
  withMainSession();
  let nodes = await renderSettled();
  /* Today 空态按档位可能不是 TODAY_EMPTY_TEXT（四档说法），所以这里只要求
     「Today 那块有话说」，不钉具体是哪一档。 */
  assert.ok(byClass(nodes, 'panel').length > 0, 'Today 页应当有面板结构');

  const aboutTab = byClass(nodes, 'tab').find((node) => textOf(node) === '关于她');
  assert.ok(aboutTab, '缺「关于她」页签');
  click(aboutTab);
  nodes = await renderSettled();
  const active = byClass(nodes, 'tab').filter((node) => node.props?.['data-active'] === 'true').map(textOf);
  assert.deepEqual(active, ['关于她'], '点到哪一页，哪一页是 active');
  assert.equal(byClass(nodes, 'stage').length, 4, '切页不销毁其它页');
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

/* 这条原本断言「两个 tab 都从 genui spec 渲染，右栏不许有手写卡片 DOM」。
   cadd9dc 把右栏整体改成手写 DOM（.panel / .sec-group / .crow），genui 只在
   「卡里带 nodes」和助手气泡里的 dsh-ui 围栏这两处还上场。所以这条的方向反过来了：
   现在要断言的是「台账各页都是手写结构，且切得过去」。 */
test('台账各页都是手写结构，且点页签能切过去', async () => {
  reset();
  withMainSession();
  const nodes = await renderSettled();
  /* 四页常驻 DOM，非当前页只是 hidden——切页签不重建组件、读取 effect 也不重跑。
     所以「切了以后内容不一样」不是这个设计的契约，真正的契约是：四页都在，
     并且 `data-active` 跟着点走。 */
  assert.equal(byClass(nodes, 'stage').length, 4, '四页常驻，不靠重挂');
  assert.ok(byClass(nodes, 'panel').length > 0, '台账页是手写面板结构');
  for (const label of ['Today', '工作', '生活', '关于她']) {
    const tab = byClass(nodes, 'tab').find((node) => textOf(node) === label);
    assert.ok(tab, `缺「${label}」页签`);
    click(tab);
    const after = await renderSettled();
    const active = byClass(after, 'tab').filter((node) => node.props?.['data-active'] === 'true').map(textOf);
    assert.deepEqual(active, [label], `点「${label}」之后只有它是 active`);
  }
});

/* 输入条聚焦：只画一层，且不是红框。
   两条规则打架是这页最容易回来的 bug——`.dl :focus-visible` 的优先级 (0,2,0)
   高于 `.dl-input{outline:none}` (0,1,0)，焦点一进 textarea，胶囊边框里就再套一个
   2px 实线方框，看着像"两个边框"；珊瑚红又恰好是这一页的发送键/危险色。
   这里不去跑浏览器，只对着样式表断言这三条契约，改回去就红。 */
test('输入条聚焦只画一层，且用的是聚焦 token 而不是珊瑚红', () => {
  const css = source;
  const block = (selector) => {
    const at = css.indexOf(`${selector}{`);
    assert.notEqual(at, -1, `缺规则 ${selector}`);
    return css.slice(at, css.indexOf('}', at));
  };

  /* cadd9dc 重写后输入条是 .composer-box，聚焦改走 --focus-border / --focus-ring
     两个 token。原来的「墨色发丝线 + 中性淡光」是我上一版的主张，新版选了统一的
     蓝色聚焦环——两种都只用一层，这条测的是「只画一层 + 不是珊瑚红」，颜色具体
     取哪个由设计 token 决定，所以这里断言 token 与「不是红」。 */
  const box = block('.dl .composer-box:focus-within');
  assert.match(box, /border-color:\s*var\(--focus-border\)/);
  assert.match(box, /box-shadow:\s*var\(--focus-ring\)/);
  assert.doesNotMatch(box, /--dl-accent/, '聚焦不该用珊瑚红');

  // textarea 自己不再画第二个框（否则就是内层那个 outline）
  assert.match(block('.dl .composer-box textarea:focus'), /outline:\s*none/);

  // 聚焦 token 本身在亮色下确有定义，不是空值
  const token = /\.dl\{[\s\S]*?--focus-ring:\s*([^;]+);/.exec(css);
  assert.ok(token, '缺 --focus-ring 定义');
  assert.notEqual(token[1].trim(), 'none', '--focus-ring 不能是 none');
});

// ── 左栏聊天的排版契约（2026-12-10 主人：简约、不摆快捷键、气泡与字号要合理） ──

/* 这一组挡四件事：
   1) 气泡正文落回 14px / 1.7 —— 原来 16px 比面板里所有字都大，窄栏一句话断三行；
   2) 说话人靠「一个 4px 的角 + 深浅」分开，两边不再是同样的白卡；
   3) 页头与输入条不再摆键帽（⌘K / Enter），也不留快捷键小字行；
   4) 页头状态从一整颗绿徽章收回成「一个点 + 两个字」。 */
test('聊天气泡：14px / 1.7、两边各留一个角、我的气泡读品牌色', () => {
  const rule = (selector) => {
    const at = source.indexOf(`${selector}{`);
    assert.notEqual(at, -1, `缺规则 ${selector}`);
    return source.slice(at, source.indexOf('}', at));
  };

  const bub = rule('.dl .bub');
  assert.match(bub, /font-size:\s*var\(--text-sm\)/, '气泡正文落在 14px 这一档');
  assert.match(bub, /line-height:\s*1\.7/, '14px 的中文行高给 1.7');
  assert.match(bub, /padding:\s*10px 14px/);
  assert.match(bub, /border-radius:\s*14px 14px 14px 4px/, '她的气泡左下留一个角当「嘴」');

  const me = rule('.dl .msg--me .bub');
  assert.match(me, /border-radius:\s*14px 14px 4px 14px/, '我的气泡右下留一个角');
  assert.match(me, /color-mix\(in oklab, var\(--accent\) 14%, var\(--surface\)\)/, '我的气泡读皮肤品牌色，不写死粉');

  /* 皮肤层只许画「她」那一侧：原来写成 .bub，把两边一起刷成白卡，
     谁在说话就只剩左右位置可认。 */
  assert.match(source, /html\[data-dsh-skin="diva"\] \.dl \.msg:not\(\.msg--me\) \.bub\{/);
  assert.doesNotMatch(source, /html\[data-dsh-skin="diva"\] \.dl \.bub\{/, '皮肤层不许再覆盖两侧气泡');

  /* 换人说话多留 6px：间距本身就是「谁在说」。 */
  assert.match(source, /\.dl \.msg \+ \.msg--me,\r?\n\.dl \.msg--me \+ \.msg\{ margin-top: 6px; \}/);

  /* 滚动体与输入条同一组 20px 留白，三段（页头 / 气泡 / 输入条）对齐。 */
  assert.match(rule('.dl .thread'), /padding:\s*var\(--space-4\) var\(--space-5\)/);
  assert.match(source, /\.dl \.composer\{\r?\n  padding: var\(--space-3\) var\(--space-5\)/);
});

test('聊天栏不摆快捷键：没有键帽、没有提示小字行', () => {
  for (const gone of ['kbd-hint', 'composer-hint', 'composer-shortcuts']) {
    assert.ok(!source.includes(gone), `「${gone}」应该已经退场`);
  }
  /* 检索键收敛成「图标 + 检索」：键帽摘掉，全局键仍然可用。 */
  assert.match(source, /icon\('i-search', 14\), h\('span', null, '检索'\)\)/, '检索键后面不该再跟 ⌘K');

  const nodes = render('daily');
  for (const gone of ['kbd-hint', 'composer-hint', 'composer-shortcuts']) {
    assert.deepEqual(nodes.filter((node) => node.props?.className === gone), [], `树上还有 .${gone}`);
  }
});

test('页头状态是点加字，不是一整颗绿徽章', () => {
  assert.match(
    source,
    /'chat-status chat-status--ok' : 'chat-status chat-status--warn'/,
    '状态要用 chat-status 这一族',
  );
  assert.doesNotMatch(source, /'badge badge--ok' : 'badge badge--warn'/, '页头状态不该再是徽章');
  const at = source.indexOf('.dl .chat-status{');
  assert.notEqual(at, -1, '缺 .dl .chat-status');
  const block = source.slice(at, source.indexOf('}', at));
  assert.match(block, /font-size:\s*11\.5px/);
  const dot = source.slice(source.indexOf('.dl .chat-status::before{'));
  assert.match(dot.slice(0, dot.indexOf('}')), /width:\s*6px/, '状态点 6px');
});

// ── 图标：sprite 名必须对得上 ──────────────────────────────────────────────

/* 2026-12-10 的现场：三个按钮把 `ICON` 的键（plus / chev / send）当成了 sprite id，
   `<use href="#plus">` 找不到同树的 `<symbol id="plus">`，图标就是空的——不报错，
   只是看不见。这里同时挡三类：渲染出来的 use 必须有 symbol；字面量必须是已知 id；
   `SOURCE_ICON` / `CMD_ICON` 这两张映射表里的值也必须是已知 id。 */
test('sprite：每个 <use href="#x"> 都有同树的 symbol，字面量也都是已知 id', () => {
  const spriteIds = new Set([...source.matchAll(/\['(i-[a-z0-9-]+)'/g)].map((match) => match[1]));
  assert.ok(spriteIds.size > 20, 'SPRITE_ICONS 没解析出来');

  /* 1) 字面量：icon('i-…') 的每一处都得是 sprite 里有的 id。 */
  const literals = [...source.matchAll(/\bicon\('([a-z0-9-]+)'/g)].map((match) => match[1]);
  assert.ok(literals.length > 20, '没扫到 icon() 调用');
  for (const name of literals) {
    assert.ok(spriteIds.has(name), `icon('${name}') 不是 sprite id，画出来是空的`);
  }

  /* 2) 映射表：SOURCE_ICON / CMD_ICON 的值也得是 id。 */
  for (const table of ['SOURCE_ICON', 'CMD_ICON']) {
    const at = source.indexOf(`const ${table}`);
    const body = source.slice(at, source.indexOf('\n};', at));
    for (const value of [...body.matchAll(/'(i-[a-z0-9-]+)'/g)].map((match) => match[1])) {
      assert.ok(spriteIds.has(value), `${table} 里的 '${value}' 不是 sprite id`);
    }
  }

  /* 3) 渲染出来的 use：日常页里每个 use 都要能在同一棵树里找到 symbol。 */
  const nodes = render('daily');
  const symbols = new Set(nodes.filter((node) => node.type === 'symbol').map((node) => node.props?.id));
  const uses = nodes.filter((node) => node.type === 'use').map((node) => String(node.props?.href ?? ''));
  assert.ok(uses.length > 0, '日常页一个 sprite 图标都没有');
  const orphans = uses.filter((href) => !symbols.has(href.slice(1)));
  assert.deepEqual(orphans, [], `日常页有图标找不到 symbol：${orphans.join('、')}`);
  assert.ok(uses.includes('#i-plus'), '「新建聊天」的加号没画出来');
  assert.ok(uses.includes('#i-send'), '「发送」的纸飞机没画出来');

  /* 4) 个人助手是另一块主面板，它自己的树里必须挂 sprite 母版（挂不上就没有 symbol）。 */
  assert.match(
    source,
    /function AssistantShell[\s\S]{0,400}?h\(Sprite, null\)/,
    'AssistantShell 没挂 <Sprite/>：失败态的警告图标会是空的',
  );
});

// ── 「正在输入」：类名必须真的对得上样式 ────────────────────────────────────

/* 2026-12-10 的现场：聊天在 running 时挂 `bub bub--typing`，样式表里却只有老世代的
   `.dl-typing`。三个 <i> 没有尺寸，气泡只剩 12/16 内边距加一圈描边——用户看到的就是
   一个「什么都没有的白框」。这条对着源码与样式表断言：类名对得上、点有尺寸、动画
   真的有定义、关掉动效时点还在。 */
test('正在输入：bub--typing 的点与动画在样式表里都对得上', () => {
  const css = source;
  const rule = (selector) => {
    const at = css.indexOf(`${selector}{`);
    assert.notEqual(at, -1, `缺规则 ${selector}`);
    return css.slice(at, css.indexOf('}', at));
  };

  // 1) 渲染用的类名就是下面断言的类名：只改一边就红。
  assert.match(source, /className: 'bub bub--typing'/);

  // 2) 气泡里横排三个点，不是一坨空白 inline。
  const bubble = rule('.dl .bub--typing');
  assert.match(bubble, /display:\s*flex/);
  assert.match(bubble, /gap:\s*5px/);

  // 3) 点本身有尺寸和墨色——没有 width/height 就退化成那个白框。
  const dot = rule('.dl .bub--typing i');
  assert.match(dot, /width:\s*6px/);
  assert.match(dot, /height:\s*6px/);
  assert.match(dot, /background:\s*var\(--muted\)/);
  assert.match(dot, /animation:\s*dl-typing/);

  // 4) 三个点错开抬头，@keyframes 也真的定义了。
  assert.match(source, /\.dl \.bub--typing i:nth-child\(2\)\{ animation-delay: \.16s; \}/);
  assert.match(source, /\.dl \.bub--typing i:nth-child\(3\)\{ animation-delay: \.32s; \}/);
  assert.match(source, /@keyframes dl-typing\{/);

  // 5) 关掉动效时点留在原地，只是不呼吸。
  assert.match(
    source,
    /prefers-reduced-motion: reduce\)\{\s*\.dl \.bub--typing i\{ animation: none; opacity: \.55; \}/,
  );

  // 6) 老世代那条已删：留着一个没人匹配的选择器，下一个人还会以为它在生效。
  assert.doesNotMatch(source, /^\.dl-typing\{/m);
});

// ── 任务分区：状态 / 执行时间 / 描述 / 管理 + 为你推荐 ────────────────────────

/* 任务卡的数据来自 `/dsh-assistant/api/state`；这里只造两条最典型的记录：
   一条走派工链的例行安排、一条 DSH 原生投递的提醒。 */
const routineRow = (over = {}) => ({
  id: 'sch_routine000001',
  version: 3,
  kind: 'routine',
  title: '整理今天要跟进的事',
  instruction: '把今天的邮件和待办过一遍，挑出需要我决定的。',
  timeZone: 'Asia/Shanghai',
  rule: { type: 'daily', time: '09:00' },
  status: 'active',
  state: 'scheduled',
  nextRunAt: '2026-12-10T01:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
  lastRun: { at: '2026-12-09T01:00:00.000Z', outcome: 'dispatched' },
  delivery: { path: 'assistant', status: 'delivered' },
  ...over,
});

const reminderRow = (over = {}) => ({
  id: 'sch_reminder000001',
  version: 1,
  kind: 'reminder',
  title: '提醒交材料',
  instruction: '提醒主人交材料，附上截止时间。',
  timeZone: 'Asia/Shanghai',
  rule: { type: 'at', at: '2026-12-10T01:00:00.000Z' },
  status: 'active',
  state: 'scheduled',
  nextRunAt: '2026-12-10T01:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
  lastRun: null,
  ...over,
});

/* 悄悄话记录：形状照 `docs/personal-assistant-contract.md` §6，只造界面真会读的字段。
   2026-12-10 起这一页归「个人助手」，所以下面那组用例都摆 assistant 面板。 */
const whisperRow = (over = {}) => ({
  id: 'whisper_mail000001',
  version: 1,
  kind: 'finding',
  title: '项目管理系列专业人士认证考试证书领取通知',
  body: '证书领取窗口到 12 月 20 日。',
  evidence: [{ sourceType: 'gmail', ref: 'msg_18f2', at: '2026-11-25T02:02:38.000Z', quote: '证书领取通知' }],
  status: 'new',
  dedupeKey: 'gmail:18f2:v1',
  createdAt: '2026-11-25T02:02:38.000Z',
  updatedAt: '2026-11-25T02:02:38.000Z',
  ...over,
});

/* 个人助手面板要读的配置键（`plugins/dsh-daily/index.js` 的默认值同一套）。
   悄悄话块不依赖它——所以另有一条 `config: null` 的用例钉「配置读不到也在」。 */
const assistantConfig = (over = {}) => ({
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
  userInsight: { enabled: true, allowMainSession: false, workspaceIds: [] },
  ...over,
});

/* 让 `/state` 与 `/schedules` 回可预期的答案：`post` 是 POST 的回包。
   `whispers` / `whisperFailure` 供「悄悄话搬进个人助手」那组用例；
   `config` 决定个人助手走正常分支还是「读不到配置」分支（默认 null = 读不到）。 */
function stubAssistant({ schedules = [], post = null, whispers = [], whisperFailure = null, config = null } = {}) {
  const calls = [];
  fakeWindow.fetch = async (url, init) => {
    const path = String(url);
    const body = typeof init?.body === 'string' ? init.body : null;
    calls.push({ path, body });
    if (path.includes('/dsh-assistant/api/state')) {
      return { ok: true, json: async () => ({ ok: true, adapter: 'memory', schedules, goals: [], whispers: [] }) };
    }
    if (path.includes('/dsh-assistant/api/whispers')) {
      if (whisperFailure !== null) {
        return { ok: false, status: 503, json: async () => ({ ok: false, ...whisperFailure }) };
      }
      return { ok: true, json: async () => ({ ok: true, whispers }) };
    }
    if (path.includes('/dsh-assistant/api/schedules')) {
      return { ok: true, json: async () => (post === null ? { ok: true } : post) };
    }
    if (path.includes('/dsh-daily/api/today')) {
      return { ok: false, status: 404, json: async () => ({ ok: false, message: '还没有人写' }) };
    }
    if (path.includes('/dsh-daily/api/config')) {
      return { ok: true, json: async () => ({ ok: true, config, problems: [], present: config !== null }) };
    }
    if (path.includes('/dsh-daily/api/status')) {
      return { ok: true, json: async () => ({ ok: true, status: null, memory: null }) };
    }
    if (path.includes('/dsh-daily/api/days')) {
      return { ok: true, json: async () => ({ ok: true, days: [] }) };
    }
    return { ok: true, json: async () => ({ ok: true }) };
  };
  return calls;
}

// ── 悄悄话 2026-12-10 搬进「VIVY工具 › 个人助手」 ────────────────────────────

/* 搬的是挂载点不是代码：同一份 `WhisperView` 现在挂在个人助手面板里，
   所以断言它「在个人助手里有、在日常里没有」，并且位置在总览之后、了解用户之前。 */
test('悄悄话在个人助手里：总览之后、了解用户之前，消息流 / 依据 / 规则 / 最近处理都在', async () => {
  reset();
  withMainSession();
  stubAssistant({
    config: assistantConfig(),
    whispers: [
      whisperRow(),
      whisperRow({
        id: 'whisper_mail000002',
        version: 2,
        title: 'Sukisu 编译通过',
        status: 'accepted',
        ticketId: 'tkt_0001',
        decidedAt: '2026-11-25T02:29:02.000Z',
      }),
    ],
  });
  try {
    const nodes = await renderSettled(40, 'assistant');
    const all = whole(nodes);
    const at = (id) => nodes.findIndex((node) => node.props?.id === id);
    const bar = nodes.findIndex((node) => node.props?.className === 'stage-bar');
    assert.ok(at('sec-overview') !== -1, '总览块在');
    assert.ok(at('sec-insight') !== -1, '了解用户块在');
    assert.ok(bar !== -1, '悄悄话块在');
    assert.ok(at('sec-overview') < bar, '悄悄话排在总览之后');
    assert.ok(bar < at('sec-insight'), '悄悄话排在了解用户之前');

    /* 数据页的 DOM 契约跟着数据一起搬过来了。 */
    assert.ok(nodes.some((node) => node.props?.id === 'whisper-pane'), '缺 whisper-pane');
    assert.equal(nodes.filter((node) => node.props?.['data-dl'] === 'whisper').length, 2, '两条记录各一条');
    assert.ok(all.includes('项目管理系列专业人士认证考试证书领取通知'), '标题在');
    assert.ok(all.includes('Sukisu 编译通过'), '第二条也在');
    assert.ok(all.includes('她按什么写'), '规则区在');
    assert.ok(all.includes('最近处理'), '最近处理区在');
    assert.ok(all.includes('等你决定'), '计数条在');
  } finally {
    delete fakeWindow.fetch;
    reset();
  }
});

test('配置读不到时，悄悄话照常出现：它不依赖 dsh-daily 的 config', async () => {
  reset();
  withMainSession();
  stubAssistant({ whispers: [whisperRow()] });
  try {
    const nodes = await renderSettled(40, 'assistant');
    const all = whole(nodes);
    assert.ok(all.includes('读不到配置'), '配置那一档还是照实说');
    assert.equal(nodes.filter((node) => node.props?.['data-dl'] === 'whisper').length, 1, '悄悄话不该跟着一起消失');
  } finally {
    delete fakeWindow.fetch;
    reset();
  }
});

test('悄悄话读不到：说没读到 + 错误码 + 重试，不拿空态冒充', async () => {
  reset();
  withMainSession();
  stubAssistant({
    config: assistantConfig(),
    whisperFailure: { code: 'dependency_missing', message: 'DSH_HOME 未设置，悄悄话没有落点' },
  });
  try {
    const nodes = await renderSettled(40, 'assistant');
    const all = whole(nodes);
    assert.ok(all.includes('没读到'), '失败态要显式');
    assert.ok(all.includes('dependency_missing'), '错误码照原文');
    assert.ok(all.includes('DSH_HOME 未设置'), '宿主给的原因照原文');
    assert.ok(!all.includes('还没有悄悄话'), '不许用空态文案冒充失败');
    assert.equal(nodes.filter((node) => node.props?.['data-dl'] === 'whisper').length, 0);
  } finally {
    delete fakeWindow.fetch;
    reset();
  }
});

test('为你推荐：7 条都带标题 / 说明 / 提示词，提示词不超输入框上限', () => {
  const { RECOMMENDATIONS, uiPickText } = mod.internals;
  assert.equal(RECOMMENDATIONS.length, 7, '主人给的示例就是 7 条');
  const ids = new Set();
  for (const item of RECOMMENDATIONS) {
    assert.equal(typeof item.id, 'string');
    assert.ok(item.id !== '' && !ids.has(item.id), `id 必须非空且唯一：${item.id}`);
    ids.add(item.id);
    assert.ok(item.title.trim() !== '', `缺标题：${item.id}`);
    assert.ok(item.desc.trim() !== '', `缺说明：${item.id}`);
    /* 点下去就是这句提示词：它必须原样活到输入框里（清洗后不为空、不截断）。 */
    assert.equal(uiPickText(item.prompt), item.prompt, `提示词会被清洗或截断：${item.id}`);
  }
});

test('任务动作矩阵：手动运行只给走派工链的例行 / 自主，提醒与只读态不给', () => {
  const { scheduleActionsOf } = mod.internals;
  assert.deepEqual(scheduleActionsOf(routineRow()), ['run', 'pause', 'cancel', 'remove']);
  /* 提醒不能手动运行（原生投递单路径），但能改期、暂停、取消、删除。 */
  assert.deepEqual(scheduleActionsOf(reminderRow()), ['reschedule', 'pause', 'cancel', 'remove']);
  /* 同样的 at 规则换成例行：多一个「立即运行」（走派工链）。 */
  assert.deepEqual(scheduleActionsOf(reminderRow({ kind: 'routine' })), ['run', 'reschedule', 'pause', 'cancel', 'remove']);
  assert.deepEqual(
    scheduleActionsOf(routineRow({ rule: { type: 'at', at: '2026-12-10T01:00:00.000Z' } })),
    ['run', 'reschedule', 'pause', 'cancel', 'remove'],
  );
  assert.deepEqual(scheduleActionsOf(routineRow({ status: 'paused', state: 'paused', nextRunAt: undefined })), ['resume', 'cancel', 'remove']);
  /* 错过的一次性安排：能补跑（派工链），其余只剩删除。 */
  assert.deepEqual(scheduleActionsOf(routineRow({ rule: { type: 'at', at: '2026-12-10T01:00:00.000Z' }, state: 'missed' })), ['run', 'remove']);
  assert.deepEqual(scheduleActionsOf(reminderRow({ state: 'missed' })), ['remove']);
  assert.deepEqual(scheduleActionsOf(routineRow({ status: 'cancelled', state: 'cancelled' })), ['remove']);
  assert.deepEqual(scheduleActionsOf({ id: '', kind: 'routine' }), [], '没有 id 就一个键都不摆');
});

test('计划的写法：五种规则各给一句人话，坏形状不猜', () => {
  const { scheduleRuleTextOf } = mod.internals;
  assert.equal(scheduleRuleTextOf({ type: 'daily', time: '09:00' }), '每天 09:00');
  assert.equal(scheduleRuleTextOf({ type: 'weekly', weekdays: [1, 3], time: '18:30' }), '每周一·三 18:30');
  assert.equal(scheduleRuleTextOf({ type: 'every', seconds: 600 }), '每 10 分钟');
  assert.equal(scheduleRuleTextOf({ type: 'every', seconds: 3600 }), '每 1 小时');
  assert.equal(scheduleRuleTextOf({ type: 'cron', expression: '0 9 * * 1-5' }), 'cron 0 9 * * 1-5');
  assert.equal(scheduleRuleTextOf({ type: 'at', at: '2026-12-10T01:00:00.000Z' }).startsWith('单次 '), true);
  for (const bad of [null, {}, { type: 'nope' }, { type: 'weekly', weekdays: [], time: '09:00' }]) {
    assert.equal(scheduleRuleTextOf(bad), '规则没给出', `坏规则不猜：${JSON.stringify(bad)}`);
  }
});

test('任务卡把四块分开摆：状态、下次 / 上次执行、计划、描述、管理', async () => {
  reset();
  withMainSession();
  stubAssistant({ schedules: [routineRow(), reminderRow()] });
  try {
    const nodes = await renderSettled();
    const cards = nodes.filter((node) => node.props?.['data-dl'] === 'task-row');
    assert.equal(cards.length, 2, '两条安排各一张卡');
    const all = whole(nodes);
    for (const label of ['下次执行', '上次执行', '计划', '类型']) {
      assert.ok(all.includes(label), `卡片缺字段「${label}」`);
    }
    assert.ok(all.includes('把今天的邮件和待办过一遍'), '描述要出现在卡上，不只在详情里');
    assert.ok(all.includes('已安排'), '状态徽标在');
    assert.ok(all.includes('还没跑过'), '没跑过就写没跑过，不编结果');

    /* 管理：例行那条有「立即运行」，提醒那条没有（原生投递单路径）。 */
    const runButtons = nodes.filter((node) => typeof node.props?.['aria-label'] === 'string'
      && node.props['aria-label'].startsWith('立即运行「'));
    assert.equal(runButtons.length, 1, '只有派工链上的安排给「立即运行」');
    assert.match(runButtons[0].props['aria-label'], /整理今天要跟进的事/);
  } finally {
    delete fakeWindow.fetch;
  }
});

/* 2026-12-10：任务整页搬进「关于她」压成窄栏，列表 ↔ 详情仍就地切换（不新增浮层）。
   这条钉「点开能看见详情、能返回列表」，防止搬家时把详情那半截落在旧页签里。 */
test('关于她 › 任务：点开详情就地切换，能返回列表', async () => {
  reset();
  withMainSession();
  stubAssistant({ schedules: [routineRow()] });
  try {
    let nodes = await renderSettled();
    const card = nodes.find((node) => node.props?.['data-dl'] === 'task-row');
    assert.ok(card, '缺任务卡');
    click(card);
    nodes = await renderSettled();
    const detail = nodes.find((node) => node.props?.id === 'task-detail-view');
    assert.ok(detail, '缺详情栈');
    assert.notEqual(detail.props.hidden, true, '点开卡片后详情要出来');
    assert.ok(whole(nodes).includes('从哪来'), '详情三节要出来');
    const back = nodes.find((node) => textOf(node) === '← 任务');
    assert.ok(back, '缺返回键');
    click(back);
    nodes = await renderSettled();
    const list = nodes.find((node) => node.props?.id === 'task-list-view');
    assert.ok(list, '缺列表栈');
    assert.notEqual(list.props.hidden, true, '返回后列表要出来');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('为你推荐就在列表下面：7 条都在，点一条只把话填进输入框、一个字都不发', async () => {
  reset();
  withMainSession();
  stubAssistant({ schedules: [] });
  try {
    let nodes = await renderSettled();
    const { RECOMMENDATIONS } = mod.internals;
    const reco = nodes.filter((node) => typeof node.props?.['data-reco-id'] === 'string');
    assert.equal(reco.length, 7, '7 条推荐都要画出来');
    const all = whole(nodes);
    assert.ok(all.includes('为你推荐'), '分区标题在');
    assert.ok(all.includes('不会直接执行'), '要说清点了之后不会直接执行');

    /* 空数据时也在（推荐是静态文案，不靠 /state）。 */
    assert.ok(all.includes('还没有任何安排'), '任务空态照常');

    const first = reco.find((node) => node.props['data-reco-id'] === 'brief');
    assert.ok(first, '缺「每日优先事项简报」');
    click(first);
    nodes = await renderSettled();
    const box = nodes.find((node) => node.type === 'textarea');
    assert.ok(box, '缺输入框');
    assert.equal(box.props.value, RECOMMENDATIONS[0].prompt, '点一下只把提示词填进输入框');
    assert.equal(harness.sends.length, 0, '一个字都没发出去');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('立即运行：POST 的是 runNow + 版本号，回来按投递证据说话', async () => {
  reset();
  withMainSession();
  const calls = stubAssistant({
    schedules: [routineRow()],
    post: {
      ok: true,
      item: routineRow({ version: 4, lastRun: { at: '2026-12-09T05:00:00.000Z', outcome: 'dispatched' }, delivery: { path: 'assistant', status: 'delivered' } }),
    },
  });
  try {
    let nodes = await renderSettled();
    const runButton = nodes.find((node) => node.props?.['aria-label'] === '立即运行「整理今天要跟进的事」');
    assert.ok(runButton, '缺「立即运行」键');
    click(runButton);
    nodes = await renderSettled();

    const posted = calls.filter((call) => call.path.includes('/dsh-assistant/api/schedules')
      && typeof call.body === 'string');
    assert.equal(posted.length, 1, '只发一次命令');
    assert.deepEqual(JSON.parse(posted[0].body), {
      action: 'runNow',
      id: 'sch_routine000001',
      expectedVersion: 3,
    }, 'runNow 必须带版本号（少了版本号等于关掉护栏）');
    assert.ok(whole(nodes).includes('已派工'), '回包说派工成功就写已派工');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('读不到 /state 时：失败块照常，推荐区还在（它不靠任务数据）', async () => {
  reset();
  withMainSession();
  fakeWindow.fetch = async (url) => {
    const path = String(url);
    if (path.includes('/dsh-assistant/api/state')) {
      return { ok: false, status: 500, json: async () => ({ ok: false, code: 'dependency_missing', message: '存储读不到' }) };
    }
    if (path.includes('/dsh-daily/api/today')) {
      return { ok: false, status: 404, json: async () => ({ ok: false }) };
    }
    return { ok: true, json: async () => ({ ok: true }) };
  };
  try {
    const nodes = await renderSettled();
    const all = whole(nodes);
    assert.ok(all.includes('读取失败'), '失败块要在');
    assert.ok(all.includes('为你推荐'), '推荐区不依赖任务数据');
    assert.equal(nodes.filter((node) => typeof node.props?.['data-reco-id'] === 'string').length, 7);
  } finally {
    delete fakeWindow.fetch;
  }
});

/* ── 总体待办（DV-LIFE-001）：Today 的「需要注意」可点 ───────────────────── */

/** 一条待办投影（字段与 `plugins/dsh-assistant/todo/domain.js` 的 projectTodo 同形）。 */
function todoFixture(overrides = {}) {
  return {
    id: 'todo_review',
    version: 1,
    domain: 'work',
    goalId: 'goal_test',
    title: '把评审材料排好',
    note: '先做目录',
    lane: 'attention',
    priority: 'high',
    status: 'open',
    source: { kind: 'user' },
    createdAt: '2026-12-11T00:00:00.000Z',
    updatedAt: '2026-12-11T00:00:00.000Z',
    ...overrides,
  };
}

/**
 * 在 today 的 stub 之上再挂一层 `/dsh-assistant/api/todos`：
 * GET 给列表，POST 记下来并回一条结算后的投影。
 */
function stubTodos(todos, { fail = false } = {}) {
  const calls = [];
  stubToday(dayReply({ date: stamp(0), cards: [], html: null, history: [] }));
  const original = fakeWindow.fetch;
  fakeWindow.fetch = async (url, init = {}) => {
    const path = String(url);
    if (path.includes('/dsh-assistant/api/todos')) {
      calls.push({ path, init });
      if ((init.method ?? 'GET') === 'POST') {
        const body = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, item: todoFixture({ id: body.id, status: 'done' }), version: 2 }),
        };
      }
      if (fail) {
        return {
          ok: false,
          status: 503,
          json: async () => ({ ok: false, code: 'dependency_missing', message: '待办存储读不到' }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, todos }) };
    }
    return original(url, init);
  };
  return { calls };
}

test('Today：待办进「需要注意」，点「知道了」→ POST complete → 行消失（档案仍在宿主）', async () => {
  reset();
  withMainSession();
  const stub = stubTodos([todoFixture()]);
  try {
    const nodes = await renderSettled();
    const pane = nodes.find((node) => node.props?.id === 'today-pane');
    assert.ok(pane, '缺 Today 面板');
    const text = whole([pane]);
    assert.ok(text.includes('把评审材料排好'), '待办要进「需要注意」');
    assert.ok(text.includes('先做目录'), '备注跟着行一起出来');
    assert.ok(text.includes('工作'), '行上标出工作/生活');

    const done = nodes.find((node) => node.props?.['data-dl'] === 'todo-done');
    assert.ok(done, '注意档给「知道了」');
    click(done);
    await settle();
    const after = await renderSettled();
    assert.ok(!whole(after).includes('把评审材料排好'), '点掉之后从列表移除');

    const post = stub.calls.find((call) => (call.init.method ?? 'GET') === 'POST');
    assert.ok(post, '要有一次 POST');
    const body = JSON.parse(post.init.body);
    assert.equal(body.action, 'complete');
    assert.equal(body.id, 'todo_review');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('Today：审批档给「同意 / 不用」两个键，否决走 dismiss；不摆注意档的键', async () => {
  reset();
  withMainSession();
  const stub = stubTodos([todoFixture({ id: 'todo_ok', lane: 'approval', title: '批一下这周的安排' })]);
  try {
    const nodes = await renderSettled();
    assert.ok(whole(nodes).includes('批一下这周的安排'), '审批项也要进「需要注意」');
    assert.ok(nodes.some((node) => node.props?.['data-dl'] === 'todo-approve'), '审批档给「同意」');
    const no = nodes.find((node) => node.props?.['data-dl'] === 'todo-dismiss');
    assert.ok(no, '审批档给「不用」');
    assert.ok(!nodes.some((node) => node.props?.['data-dl'] === 'todo-done'), '审批档不摆注意档的键');

    click(no);
    await settle();
    await renderSettled();
    const post = stub.calls.find((call) => (call.init.method ?? 'GET') === 'POST');
    assert.ok(post, '要有一次 POST');
    assert.equal(JSON.parse(post.init.body).action, 'dismiss');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('Today：待办读不到时单独说实话，不和「没有需要注意的事」混成一句', async () => {
  reset();
  withMainSession();
  stubTodos([], { fail: true });
  try {
    const nodes = await renderSettled();
    const all = whole(nodes);
    assert.ok(all.includes('待办没读到'), '失败要说出来');
    assert.ok(all.includes('待办存储读不到'), '带上宿主给的原因');
  } finally {
    delete fakeWindow.fetch;
  }
});

/* ── 工作看板（DV-UI-032；2026-12-11 起看板只存布局，卡片在助手库）──────────
   看板文件只有列（schema 2），卡片是 `/state` 里 todo_… / persist_… 记录投影到列上。
   所以这一段的假宿主有两份数据：`layout`（列）与 `todos` / `persists`（条目）。 */

/** 看板文件形状：只有列，`cards` 恒为空数组。 */
function layoutFixture({ withCustom = false } = {}) {
  const columns = [
    { id: 'col_todo', title: '待办', kind: 'todo', cards: [] },
    { id: 'col_doing', title: '进行中', kind: 'doing', cards: [] },
    { id: 'col_persistent', title: '持久化', kind: 'persistent', cards: [] },
    { id: 'col_done', title: '已完成', kind: 'done', cards: [] },
  ];
  if (withCustom) columns.push({ id: 'col_custom', title: '本周', kind: 'custom', cards: [] });
  return columns;
}

/** 旧 schema 1 的看板文件：带一张卡。`boardOf` 仍要能读（卡片只是不再显示）。 */
function columnsFixture(withCard = true) {
  return [
    {
      id: 'col_todo', title: '待办', kind: 'todo',
      cards: withCard ? [{ id: 'card_a', title: '先做第一件事', note: '备注一行' }] : [],
    },
    { id: 'col_doing', title: '进行中', kind: 'doing', cards: [] },
    { id: 'col_persistent', title: '持久化', kind: 'persistent', cards: [] },
    { id: 'col_done', title: '已完成', kind: 'done', cards: [] },
  ];
}

/** 工作侧记录：一条待办在「待办」、一条在做、一条持久化。 */
function workTodos() {
  return [
    {
      id: 'todo_a', version: 1, domain: 'work', goalId: 'goal_test',
      title: '先做第一件事', note: '备注一行', lane: 'agent', priority: 'normal', status: 'open',
    },
    {
      id: 'todo_doing', version: 1, domain: 'work', goalId: 'goal_test',
      title: '正在做的', note: '', lane: 'agent', priority: 'normal', status: 'doing',
    },
  ];
}

function workPersists() {
  return [
    {
      id: 'persist_a', version: 1, domain: 'work', goalId: 'goal_test',
      title: '每天看一眼 Epic', instruction: '看有没有免费游戏', status: 'active',
    },
  ];
}

/** 卡片视图用：五列（含一个自定义分区）各摆一条记录。 */
function cardsLayoutFixture() {
  return layoutFixture({ withCustom: true });
}

function cardsRecords() {
  return {
    todos: [
      { id: 'todo_todo', version: 1, domain: 'work', goalId: 'goal_test', title: '待办卡', note: '', lane: 'agent', priority: 'normal', status: 'open', column: 'col_todo' },
      { id: 'todo_doing', version: 1, domain: 'work', goalId: 'goal_test', title: '进行卡', note: '', lane: 'agent', priority: 'normal', status: 'doing', column: 'col_doing' },
      { id: 'todo_done', version: 1, domain: 'work', goalId: 'goal_test', title: '完成卡', note: '', lane: 'agent', priority: 'normal', status: 'done', column: 'col_done' },
      { id: 'todo_custom', version: 1, domain: 'work', goalId: 'goal_test', title: '本周卡', note: '', lane: 'agent', priority: 'normal', status: 'open', column: 'col_custom' },
    ],
    persists: [
      { id: 'persist_a', version: 1, domain: 'work', goalId: 'goal_test', title: '长期卡', instruction: '长期做', status: 'active' },
    ],
  };
}

function workGoal() {
  return {
    id: 'goal_test', version: 1, statement: '把日常工作台换成目标看板',
    successCriteria: ['四列默认'], status: 'active', progress: [], scheduleIds: [],
  };
}

function jsonReply(payload, status = 200, ok = true) {
  return { ok, status, json: async () => payload };
}

/** 假待办库：把页面发的信封落到内存数组，回包形状与宿主一致（含版本冲突）。 */
function applyTodoCall(state, body) {
  if (body.action === 'add') {
    const item = {
      id: 'todo_new', version: 1, status: 'open', createdAt: '2026-12-11T00:00:00.000Z', ...body.input,
    };
    state.todos.push(item);
    return { ok: true, item, created: true, version: 1 };
  }
  const item = state.todos.find((row) => row.id === body.id);
  if (item === undefined) return { ok: false, code: 'not_found', message: '没有这条待办' };
  if (body.expectedVersion !== undefined && item.version !== body.expectedVersion) {
    return { ok: false, code: 'version_conflict', message: `记录版本是 ${item.version}` };
  }
  if (body.action === 'remove') {
    state.todos.splice(state.todos.indexOf(item), 1);
    return { ok: true, deleted: true };
  }
  Object.assign(item, body.input ?? {});
  item.version += 1;
  return { ok: true, item, version: item.version };
}

/** 假持久化库：同上，`add` 要 instruction，`close` 只改状态。 */
function applyPersistCall(state, body) {
  if (body.action === 'add') {
    const item = {
      id: 'persist_new', version: 1, status: 'active', history: [], ...body.input,
    };
    state.persists.push(item);
    return { ok: true, item, created: true, version: 1 };
  }
  const item = state.persists.find((row) => row.id === body.id);
  if (item === undefined) return { ok: false, code: 'not_found', message: '没有这条持久化' };
  if (body.expectedVersion !== undefined && item.version !== body.expectedVersion) {
    return { ok: false, code: 'version_conflict', message: `记录版本是 ${item.version}` };
  }
  if (body.action === 'close') item.status = 'closed';
  else Object.assign(item, body.input ?? {});
  item.version += 1;
  return { ok: true, item, version: item.version };
}

/** 摆一份 `/state`（含 todos / persists）+ 看板布局；POST 都记进 calls，数据就地生效。 */
function stubWork(options = {}) {
  const goal = workGoal();
  const state = {
    board: {
      goalId: goal.id,
      version: 1,
      columns: options.layout ?? layoutFixture(),
      updatedAt: '2026-12-09T00:00:00.000Z',
    },
    todos: options.todos ?? workTodos(),
    persists: options.persists ?? workPersists(),
  };
  const calls = [];
  fakeWindow.fetch = async (url, init = {}) => {
    const path = String(url);
    calls.push({ path, init });
    if (path.includes('/dsh-assistant/api/state')) {
      return jsonReply({
        ok: true, adapter: 'dsh', schedules: [], goals: [goal],
        todos: state.todos, persists: state.persists,
      });
    }
    if (path.includes('/dsh-daily/api/boards') && (init.method ?? 'GET') === 'GET') {
      return jsonReply({ ok: true, board: state.board, persisted: true });
    }
    if (path.includes('/dsh-daily/api/boards')) {
      const body = JSON.parse(init.body);
      state.board = {
        ...state.board, version: state.board.version + 1, columns: body.columns, updatedAt: '2026-12-09T00:00:01.000Z',
      };
      return jsonReply({ ok: true, board: state.board, created: false });
    }
    if (path.includes('/dsh-assistant/api/todos')) return jsonReply(applyTodoCall(state, JSON.parse(init.body)));
    if (path.includes('/dsh-assistant/api/persists')) return jsonReply(applyPersistCall(state, JSON.parse(init.body)));
    if (path.includes('/dsh-assistant/api/goals')) {
      const body = JSON.parse(init.body);
      return jsonReply({ ok: true, item: { id: 'goal_new', ...body.input }, created: true, version: 1 });
    }
    return jsonReply({ ok: true });
  };
  return { calls, goal, state, getBoard: () => state.board };
}

function paintWork(props = {}) {
  cursor = 0;
  refCursor = 0;
  effectCursor = 0;
  pendingEffects.length = 0;
  return flatten(mod.internals.WorkView(props));
}

async function renderWorkSettled(limit = 40) {
  let nodes = paintWork();
  for (let pass = 0; pass < limit; pass += 1) {
    for (const { key, fn } of pendingEffects.splice(0)) {
      const previous = effectCleanups.get(key);
      if (typeof previous === 'function') previous();
      effectCleanups.set(key, fn());
    }
    if (dirty) {
      dirty = false;
      nodes = paintWork();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (pendingEffects.length === 0 && !dirty) return nodes;
  }
  return nodes;
}

const findByText = (nodes, text) => nodes.find(
  (node) => node.type === 'button' && textOf(node) === text,
);

const boardPosts = (stub) => stub.calls.filter(
  (call) => call.path.includes('/dsh-daily/api/boards') && call.init.method === 'POST',
);

const todoPosts = (stub) => stub.calls.filter(
  (call) => call.path.includes('/dsh-assistant/api/todos') && call.init.method === 'POST',
);

const persistPosts = (stub) => stub.calls.filter(
  (call) => call.path.includes('/dsh-assistant/api/persists') && call.init.method === 'POST',
);

/** 卡片视图里的一个分区节点（section 带 data-col）。 */
const cardsSectionOf = (nodes, id) => nodes.find(
  (node) => node.props?.['data-col'] === id
    && typeof node.props?.className === 'string' && node.props.className.includes('wk-col--cards'),
);

/** 卡片节点的标题（测试里要确认它落在哪一列）。 */
const cardByid = (nodes, id) => nodes.find(
  (node) => node.props?.['data-card'] === id,
);

test('看板投影：白名单字段；形状不对回 null（按失败算，不按空算）', () => {
  const { boardOf } = mod.internals;
  const body = {
    ok: true, persisted: true,
    board: { goalId: 'goal_x', version: 2, updatedAt: '2026-12-09T00:00:00.000Z', columns: columnsFixture() },
  };
  const board = boardOf(body);
  assert.equal(board.goalId, 'goal_x');
  assert.equal(board.version, 2);
  assert.equal(board.columns.length, 4);
  assert.equal(board.columns[0].cards[0].extra, undefined);

  const bad = [
    null,
    { board: null },
    { board: { ...body.board, columns: [] } },
    { board: { ...body.board, version: -1 } },
    { board: { ...body.board, goalId: '' } },
    { board: { ...body.board, columns: [{ ...columnsFixture()[0], id: 'todo' }] } },
  ];
  for (const value of bad) assert.equal(boardOf(value), null);
});

test('条目白名单：非工作侧 / 放下的 / 收起的都不进看板；形状不对回 null', () => {
  const { workTodoRowsOf, workPersistRowsOf } = mod.internals;
  assert.equal(workTodoRowsOf(undefined), null);
  assert.equal(workPersistRowsOf('nope'), null);

  const todos = workTodoRowsOf([
    { id: 'todo_a', version: 3, domain: 'work', goalId: 'goal_test', title: '在的', note: '备注', status: 'open', column: 'col_doing', lane: 'agent' },
    { id: 'todo_life', domain: 'life', title: '生活那条', status: 'open' },
    { id: 'todo_off', domain: 'work', title: '放下了', status: 'dismissed' },
    { id: 'todo_bad', domain: 'work', title: '', status: 'open' },
  ]);
  assert.equal(todos.length, 1);
  assert.deepEqual(todos[0], {
    id: 'todo_a', goalId: 'goal_test', title: '在的', note: '备注', status: 'open', column: 'col_doing', version: 3,
  });

  const persists = workPersistRowsOf([
    { id: 'persist_a', version: 2, domain: 'work', goalId: 'goal_test', title: '长期', instruction: '到点做事', status: 'active' },
    { id: 'persist_closed', domain: 'work', title: '收起了', status: 'closed' },
    { id: 'persist_life', domain: 'life', title: '生活', status: 'active' },
  ]);
  assert.equal(persists.length, 1);
  assert.deepEqual(persists[0], {
    id: 'persist_a', goalId: 'goal_test', title: '长期', note: '到点做事', status: 'active', version: 2,
  });
});

test('归列：给了 column 就认它，没给按状态落默认列；持久化只进持久化列', () => {
  const { projectBoard } = mod.internals;
  const projected = projectBoard(
    layoutFixture({ withCustom: true }),
    [
      { id: 'todo_open', title: '待办那条', note: '', status: 'open', version: 1 },
      { id: 'todo_doing', title: '在做那条', note: '', status: 'doing', version: 1 },
      { id: 'todo_done', title: '做完那条', note: '', status: 'done', version: 1 },
      { id: 'todo_custom', title: '本周那条', note: '', status: 'open', column: 'col_custom', version: 1 },
      { id: 'todo_gone', title: '列没了', note: '', status: 'open', column: 'col_nope', version: 1 },
    ],
    [{ id: 'persist_a', title: '长期那条', note: '到点做事', status: 'active', version: 2 }],
  );
  const cardsOf = (id) => projected.columns.find((column) => column.id === id).cards.map((card) => card.id);
  assert.deepEqual(cardsOf('col_todo'), ['todo_open', 'todo_gone'], '列没了就按状态落回待办');
  assert.deepEqual(cardsOf('col_doing'), ['todo_doing']);
  assert.deepEqual(cardsOf('col_done'), ['todo_done']);
  assert.deepEqual(cardsOf('col_custom'), ['todo_custom']);
  assert.deepEqual(cardsOf('col_persistent'), ['persist_a']);
  assert.equal(
    projected.columns.find((column) => column.id === 'col_persistent').cards[0].kind,
    'persist',
    '卡片要知道自己属于哪份库',
  );
  assert.deepEqual(projected.unplaced, { todo: 0, persist: 0 });
});

test('归列：没有持久化分区时条目算「没处放」，页脚照实报数', async () => {
  reset();
  const layout = layoutFixture().filter((column) => column.kind !== 'persistent');
  stubWork({ layout });
  try {
    const nodes = await renderWorkSettled();
    const all = whole(nodes);
    assert.ok(all.includes('没有「持久化」分区'), '页脚要说清为什么少了一条');
    assert.ok(all.includes('1 条长期条目没处放'));
    assert.equal(cardByid(nodes, 'persist_a'), undefined, '没处放的不硬塞进别的列');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('布局保存：只发列（cards 空），版本照旧 +1', () => {
  const { layoutOf } = mod.internals;
  const projected = [
    { id: 'col_todo', title: '待办', kind: 'todo', cards: [{ id: 'todo_a', kind: 'todo', title: 'x' }] },
    { id: 'col_done', title: '已完成', kind: 'done', cards: [] },
  ];
  assert.deepEqual(layoutOf(projected), [
    { id: 'col_todo', title: '待办', kind: 'todo', cards: [] },
    { id: 'col_done', title: '已完成', kind: 'done', cards: [] },
  ]);
});

test('删列纯函数：投影出来的非空列不能删，最后一列也不能删', () => {
  const { projectBoard, removeColumnFromBoard, addColumnToBoard, makeColumn, updateColumnInBoard } = mod.internals;
  const columns = projectBoard(layoutFixture(), workTodos(), workPersists()).columns;
  assert.equal(removeColumnFromBoard(columns, 'col_todo'), null, '非空列');
  assert.equal(removeColumnFromBoard([columns[0]], 'col_todo'), null, '最后一列');

  const empty = projectBoard(layoutFixture(), [], []).columns;
  const added = addColumnToBoard(empty, makeColumn('本周'));
  assert.equal(added.length, 5);
  assert.equal(added[4].kind, 'custom');
  const renamed = updateColumnInBoard(added, added[4].id, { title: '下周' });
  assert.equal(renamed[4].title, '下周');
  const removed = removeColumnFromBoard(renamed, 'col_done');
  assert.equal(removed.length, 4);
});

test('工作页：目标胶囊 + 四列看板，卡片来自待办 / 持久化库；旧占位符全部退役', async () => {
  reset();
  stubWork();
  try {
    const nodes = await renderWorkSettled();
    const all = whole(nodes);
    assert.equal(byClass(nodes, 'wk-board-tab').length, 1);
    assert.equal(byClass(nodes, 'wk-col-title').map(textOf).join('|'), '待办|进行中|持久化|已完成');
    assert.ok(all.includes('先做第一件事'));
    assert.ok(all.includes('正在做的'));
    assert.ok(all.includes('每天看一眼 Epic'));
    assert.ok(all.includes('把日常工作台换成目标看板'));
    assert.ok(all.includes('目标详情'));
    assert.equal(byClass(nodes, 'wk-card').length, 3, '两条待办 + 一条持久化');
    assert.equal(byClass(nodes, 'wk-col-count').map(textOf).join('|'), '1|1|1|0');
    for (const gone of ['工单未接入', '执行回执未接入', '工单与执行未接入']) {
      assert.ok(!all.includes(gone), gone + ' 应该已退役');
    }
  } finally {
    delete fakeWindow.fetch;
  }
});

test('工作页：新目标只发 goal upsert（原话 + 完成条件），创建后选中它', async () => {
  reset();
  const stub = stubWork();
  try {
    let nodes = await renderWorkSettled();
    const open = nodes.find((node) => node.props?.id === 'btn-work-new-goal');
    assert.ok(open, '缺「新目标」按钮');
    click(open);
    nodes = await renderWorkSettled();
    const all = whole(nodes);
    assert.ok(all.includes('目标（原话）'));
    assert.ok(all.includes('完成条件（一行一条）'));

    const areas = nodes.filter((node) => node.type === 'textarea');
    assert.equal(areas.length, 2);
    areas[0].props.onChange({ target: { value: '把日常改成看板' } });
    areas[1].props.onChange({ target: { value: '四列默认\n能新建目标' } });
    nodes = await renderWorkSettled();
    const create = findByText(nodes, '创建目标');
    assert.ok(create);
    click(create);
    nodes = await renderWorkSettled();

    const call = stub.calls.find((item) => item.path.includes('/dsh-assistant/api/goals'));
    assert.ok(call, '缺 goal upsert');
    assert.deepEqual(JSON.parse(call.init.body), {
      action: 'upsert',
      input: { statement: '把日常改成看板', successCriteria: ['四列默认', '能新建目标'] },
    });
    assert.ok(whole(nodes).includes('目标已创建'), '创建成功要有回执');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('工作页：添加分区 → POST 只有列（cards 空），成功立刻出现', async () => {
  reset();
  const stub = stubWork();
  try {
    let nodes = await renderWorkSettled();
    const add = byClass(nodes, 'wk-add-col')[0];
    assert.ok(add, '缺「添加分区」');
    click(add);
    nodes = await renderWorkSettled();
    const input = nodes.find((node) => node.props?.placeholder?.includes('分区名字'));
    assert.ok(input);
    input.props.onChange({ target: { value: '本周' } });
    nodes = await renderWorkSettled();
    const submit = nodes.find(
      (node) => node.type === 'button' && textOf(node) === '添加分区' && node.ancestorClass === 'wk-edit-actions',
    );
    assert.ok(submit);
    click(submit);
    nodes = await renderWorkSettled();

    const call = boardPosts(stub).at(-1);
    assert.ok(call);
    const body = JSON.parse(call.init.body);
    assert.equal(body.expectedVersion, 1);
    assert.equal(body.columns.at(-1).title, '本周');
    assert.deepEqual(body.columns.at(-1).cards, [], '看板不再存卡片');
    assert.deepEqual(byClass(nodes, 'wk-col-title').map(textOf), ['待办', '进行中', '持久化', '已完成', '本周']);
  } finally {
    delete fakeWindow.fetch;
  }
});

test('工作页：卡片编辑保存 → POST 待办库（带版本），标题立刻更新', async () => {
  reset();
  const stub = stubWork();
  try {
    let nodes = await renderWorkSettled();
    const card = cardByid(nodes, 'todo_a');
    assert.ok(card, '缺卡片');
    click(card);
    nodes = await renderWorkSettled();
    const title = nodes.find((node) => node.type === 'input' && node.props?.value === '先做第一件事');
    assert.ok(title, '缺卡片标题输入');
    title.props.onChange({ target: { value: '改过的标题' } });
    nodes = await renderWorkSettled();
    const save = findByText(nodes, '保存');
    assert.ok(save);
    click(save);
    nodes = await renderWorkSettled();

    const body = JSON.parse(todoPosts(stub).at(-1).init.body);
    assert.deepEqual(body, {
      action: 'update', id: 'todo_a', expectedVersion: 1, input: { title: '改过的标题', note: '备注一行' },
    });
    assert.ok(whole(nodes).includes('改过的标题'), '保存后要看到新标题');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('工作页：拖拽把卡片移进目标列 → POST move 带列与状态，页面跟着换列', async () => {
  reset();
  const stub = stubWork();
  try {
    let nodes = await renderWorkSettled();
    const card = cardByid(nodes, 'todo_a');
    card.props.onDragStart({ dataTransfer: { setData() {} } });
    nodes = await renderWorkSettled();
    const columnOf = (list, id) => list.find((node) => node.props?.['data-col'] === id);
    let doing = columnOf(nodes, 'col_doing');
    assert.ok(doing);
    doing.props.onDragOver({ preventDefault() {}, stopPropagation() {} });
    nodes = await renderWorkSettled();
    doing = columnOf(nodes, 'col_doing');
    doing.props.onDrop({ preventDefault() {} });
    nodes = await renderWorkSettled();

    const body = JSON.parse(todoPosts(stub).at(-1).init.body);
    assert.deepEqual(body, {
      action: 'move', id: 'todo_a', expectedVersion: 1, input: { column: 'col_doing', status: 'doing' },
    });
    assert.deepEqual(byClass(nodes, 'wk-col-count').map(textOf).join('|'), '0|2|1|0', '卡片换列后计数跟着变');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('工作页：持久化卡片不能拖、没有移列；删除按钮是「收起这条」', async () => {
  reset();
  const stub = stubWork();
  try {
    let nodes = await renderWorkSettled();
    const card = cardByid(nodes, 'persist_a');
    assert.ok(card);
    assert.equal(card.props.draggable, false, '持久化不挪列');
    click(card);
    nodes = await renderWorkSettled();
    assert.equal(findByText(nodes, '移列 →'), undefined, '持久化没有移列');
    assert.ok(whole(nodes).includes('到点要它做什么'), '编辑器第二栏是 instruction');

    const ask = findByText(nodes, '收起这条');
    assert.ok(ask);
    click(ask);
    nodes = await renderWorkSettled();
    click(findByText(nodes, '真的收起'));
    nodes = await renderWorkSettled();

    const body = JSON.parse(persistPosts(stub).at(-1).init.body);
    assert.deepEqual(body, { action: 'close', id: 'persist_a', expectedVersion: 1 });
    assert.equal(cardByid(nodes, 'persist_a'), undefined, '收起后不再显示');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('工作页：持久化列加卡要填「到点要它做什么」，空着不加', async () => {
  reset();
  const stub = stubWork();
  try {
    let nodes = await renderWorkSettled();
    /* 四列的加卡按钮按列序摆：索引 2 是「持久化」。 */
    click(byClass(nodes, 'wk-add')[2]);
    nodes = await renderWorkSettled();
    const title = nodes.find((node) => node.props?.placeholder?.includes('这件事叫什么'));
    const instruction = nodes.find((node) => node.props?.id === 'new-persist-instruction');
    assert.ok(title, '持久化列的标题输入换了提示语');
    assert.ok(instruction, '持久化列多一个 instruction 输入');

    title.props.onChange({ target: { value: 'Epic 免费游戏' } });
    nodes = await renderWorkSettled();
    click(findByText(nodes, '添加'));
    nodes = await renderWorkSettled();
    assert.equal(persistPosts(stub).length, 0, 'instruction 空着不打服务');
    assert.ok(whole(nodes).includes('不能空'), '要说清缺什么');

    nodes = await renderWorkSettled();
    nodes.find((node) => node.props?.id === 'new-persist-instruction')
      .props.onChange({ target: { value: '看本周免费的是哪几个' } });
    nodes = await renderWorkSettled();
    click(findByText(nodes, '添加'));
    nodes = await renderWorkSettled();

    const body = JSON.parse(persistPosts(stub).at(-1).init.body);
    assert.deepEqual(body, {
      action: 'add',
      input: {
        domain: 'work', goalId: 'goal_test', title: 'Epic 免费游戏', instruction: '看本周免费的是哪几个',
      },
    });
    assert.ok(whole(nodes).includes('Epic 免费游戏'));
  } finally {
    delete fakeWindow.fetch;
  }
});

test('工作页：布局保存撞版本 → 冲突提示 + 自动重读看板', async () => {
  reset();
  const stub = stubWork();
  const original = fakeWindow.fetch;
  try {
    let nodes = await renderWorkSettled();
    fakeWindow.fetch = async (url, init = {}) => {
      if (String(url).includes('/dsh-daily/api/boards') && init.method === 'POST') {
        return jsonReply({ ok: false, code: 'version_conflict', message: '看板版本是 2，命令期望 1' }, 409, false);
      }
      return original(url, init);
    };
    click(byClass(nodes, 'wk-add-col')[0]);
    nodes = await renderWorkSettled();
    const input = nodes.find((node) => node.props?.placeholder?.includes('分区名字'));
    input.props.onChange({ target: { value: '会撞版本的分区' } });
    nodes = await renderWorkSettled();
    click(nodes.find((node) => node.type === 'button' && textOf(node) === '添加分区' && node.ancestorClass === 'wk-edit-actions'));
    nodes = await renderWorkSettled();

    assert.ok(whole(nodes).includes('这块看板刚被别处改过'));
    const reads = stub.calls.filter(
      (call) => call.path.includes('/dsh-daily/api/boards') && (call.init.method ?? 'GET') === 'GET',
    );
    assert.ok(reads.length >= 2, '409 后必须重读看板');
  } finally {
    fakeWindow.fetch = original;
    delete fakeWindow.fetch;
  }
});

test('工作页：卡片写入撞版本 → 关掉编辑器并重读，不让你在过期版本上再点一次', async () => {
  reset();
  const stub = stubWork();
  const original = fakeWindow.fetch;
  try {
    let nodes = await renderWorkSettled();
    fakeWindow.fetch = async (url, init = {}) => {
      if (String(url).includes('/dsh-assistant/api/todos') && init.method === 'POST') {
        return jsonReply({ ok: false, code: 'version_conflict', message: '记录版本是 2' }, 409, false);
      }
      return original(url, init);
    };
    click(cardByid(nodes, 'todo_a'));
    nodes = await renderWorkSettled();
    click(findByText(nodes, '保存'));
    nodes = await renderWorkSettled();

    const all = whole(nodes);
    assert.ok(all.includes('这条刚被别处改过'), '冲突要照实说');
    const reads = stub.calls.filter((call) => call.path.includes('/dsh-assistant/api/state'));
    assert.ok(reads.length >= 2, '冲突后要重读 /state');
    assert.equal(findByText(nodes, '保存'), undefined, '编辑器要关掉');
  } finally {
    fakeWindow.fetch = original;
    delete fakeWindow.fetch;
  }
});

test('工作页：看板读不到 → 失败块 + 重试，不摆空列；目标详情仍可进', async () => {
  reset();
  fakeWindow.fetch = async (url) => {
    const path = String(url);
    if (path.includes('/dsh-assistant/api/state')) {
      return jsonReply({
        ok: true, adapter: 'dsh', schedules: [], goals: [workGoal()], todos: [], persists: [],
      });
    }
    if (path.includes('/dsh-daily/api/boards')) {
      return jsonReply({ ok: false, code: 'dependency_missing', message: '读不到看板文件' }, 503, false);
    }
    return jsonReply({ ok: true });
  };
  try {
    const nodes = await renderWorkSettled();
    const all = whole(nodes);
    assert.ok(all.includes('读取失败'));
    assert.ok(all.includes('dependency_missing'));
    assert.ok(all.includes('目标详情'), '头卡还在，详情可达');
    assert.equal(
      byClass(nodes, 'wk-col').filter((node) => node.props?.['data-col'] !== undefined).length,
      0,
      '失败时不摆假列',
    );
  } finally {
    delete fakeWindow.fetch;
  }
});

test('工作页：/state 里没有 todos 就按失败算，不摆一块「空看板」', async () => {
  reset();
  fakeWindow.fetch = async (url) => {
    const path = String(url);
    if (path.includes('/dsh-assistant/api/state')) {
      return jsonReply({ ok: true, adapter: 'dsh', schedules: [], goals: [workGoal()] });
    }
    if (path.includes('/dsh-daily/api/boards')) {
      return jsonReply({ ok: true, board: { goalId: 'goal_test', version: 1, columns: layoutFixture(), updatedAt: '' }, persisted: true });
    }
    return jsonReply({ ok: true });
  };
  try {
    const nodes = await renderWorkSettled();
    const all = whole(nodes);
    assert.ok(all.includes('读取失败'));
    assert.ok(all.includes('todos / persists'), '说清缺了什么');
    assert.equal(byClass(nodes, 'wk-col-title').length, 0, '失败时不摆空四列');
  } finally {
    delete fakeWindow.fetch;
  }
});

test('工作页：切目标清掉就地编辑草稿，不把卡加到另一块看板', async () => {
  reset();
  const goalA = { ...workGoal(), id: 'goal_a', statement: '目标 A' };
  const goalB = { ...workGoal(), id: 'goal_b', statement: '目标 B' };
  const layouts = {
    goal_a: { goalId: 'goal_a', version: 1, columns: layoutFixture(), updatedAt: '' },
    goal_b: { goalId: 'goal_b', version: 1, columns: layoutFixture(), updatedAt: '' },
  };
  fakeWindow.fetch = async (url, init = {}) => {
    const path = String(url);
    if (path.includes('/dsh-assistant/api/state')) {
      return jsonReply({
        ok: true, adapter: 'dsh', schedules: [], goals: [goalA, goalB], todos: [], persists: [],
      });
    }
    if (path.includes('/dsh-daily/api/boards') && (init.method ?? 'GET') === 'GET') {
      const id = decodeURIComponent(path.split('goalId=')[1] ?? '');
      return jsonReply({ ok: true, board: layouts[id] ?? layouts.goal_a, persisted: true });
    }
    if (path.includes('/dsh-daily/api/boards')) return jsonReply({ ok: true, board: layouts.goal_a, created: false });
    return jsonReply({ ok: true });
  };
  try {
    let nodes = await renderWorkSettled();
    assert.equal(byClass(nodes, 'wk-board-tab').length, 2);
    const add = byClass(nodes, 'wk-add')[0];
    click(add);
    nodes = await renderWorkSettled();
    const input = nodes.find((node) => node.type === 'input' && node.props?.placeholder === '这张卡片要做什么');
    assert.ok(input);
    input.props.onChange({ target: { value: '只属于目标 A 的草稿' } });
    nodes = await renderWorkSettled();

    const tabs = byClass(nodes, 'wk-board-tab');
    click(tabs[1]);
    nodes = await renderWorkSettled();
    assert.equal(byClass(nodes, 'wk-add-form').length, 0, '切目标后不应残留加卡框');
    assert.equal(
      nodes.filter((node) => node.type === 'input' && node.props?.value === '只属于目标 A 的草稿').length,
      0,
      '草稿不能跟着切到另一块看板',
    );
  } finally {
    delete fakeWindow.fetch;
  }
});

/* ── 工作看板 · 卡片视图（2026-12-10）────────────────────────────────────── */

test('卡片视图排序：持久化 → 进行中 → 自定义 → 待办 → 已完成；同档保持原顺序', () => {
  const { cardsOrderOf, isFoldableColumn } = mod.internals;
  assert.deepEqual(
    cardsOrderOf(cardsLayoutFixture()).map((column) => column.id),
    ['col_persistent', 'col_doing', 'col_custom', 'col_todo', 'col_done'],
  );
  assert.deepEqual(cardsOrderOf([]), []);
  assert.deepEqual(
    cardsOrderOf([
      { id: 'col_a', title: 'A', kind: 'custom', cards: [] },
      { id: 'col_b', title: 'B', kind: 'custom', cards: [] },
    ]).map((column) => column.id),
    ['col_a', 'col_b'],
    '同档按原列顺序，不重排',
  );
  assert.equal(isFoldableColumn({ kind: 'todo' }), true);
  assert.equal(isFoldableColumn({ kind: 'done' }), true);
  assert.equal(isFoldableColumn({ kind: 'doing' }), false);
  assert.equal(isFoldableColumn({ kind: 'persistent' }), false);
  assert.equal(isFoldableColumn({ kind: 'custom' }), false);
});

test('工作页：卡片视图纵向大卡按持久化/进行中/待办/已完成排，待办与已完成可收起', async () => {
  reset();
  const records = cardsRecords();
  stubWork({ layout: cardsLayoutFixture(), todos: records.todos, persists: records.persists });
  try {
    const viewButton = (list, id) => list.find((node) => node.props?.id === id);
    let nodes = await renderWorkSettled();
    assert.equal(viewButton(nodes, 'btn-work-view-cards').props['aria-pressed'], 'false');

    click(viewButton(nodes, 'btn-work-view-cards'));
    nodes = await renderWorkSettled();

    assert.equal(stored.get('dl.work.view'), 'cards', '视图选择要存本地');
    assert.equal(viewButton(nodes, 'btn-work-view-cards').props['aria-pressed'], 'true');
    assert.equal(viewButton(nodes, 'btn-work-view-board').props['aria-pressed'], 'false');

    const sections = nodes.filter(
      (node) => typeof node.props?.className === 'string' && node.props.className.includes('wk-col--cards'),
    );
    assert.deepEqual(
      sections.map((node) => node.props['data-col']),
      ['col_persistent', 'col_doing', 'col_custom', 'col_todo', 'col_done'],
      '卡片视图按状态重排，不按存储列序',
    );
    assert.deepEqual(
      nodes.filter((node) => node.props?.className === 'wk-col-title').map(textOf),
      ['持久化', '进行中', '本周', '待办', '已完成'],
    );
    const bigCards = nodes.filter(
      (node) => typeof node.props?.className === 'string' && node.props.className.includes('wk-card--lg'),
    );
    assert.equal(bigCards.length, 5, '五张卡都是大卡片');
    assert.ok(whole(bigCards).includes('长期卡'));
    assert.ok(whole(bigCards).includes('待办卡'));

    /* 只有待办与已完成可收起。 */
    const foldLabel = (prefix, title) => prefix + '「' + title + '」';
    assert.ok(nodes.find((node) => node.props?.['aria-label'] === foldLabel('收起', '待办')));
    assert.ok(nodes.find((node) => node.props?.['aria-label'] === foldLabel('收起', '已完成')));
    assert.equal(nodes.some((node) => node.props?.['aria-label'] === foldLabel('收起', '进行中')), false);
    assert.equal(nodes.some((node) => node.props?.['aria-label'] === foldLabel('收起', '本周')), false);

    click(nodes.find((node) => node.props?.['aria-label'] === foldLabel('收起', '待办')));
    nodes = await renderWorkSettled();
    assert.equal(stored.get('dl.work.fold.col_todo'), '1');
    assert.ok(nodes.find((node) => node.props?.['aria-label'] === foldLabel('展开', '待办')));
    assert.equal(cardsSectionOf(nodes, 'col_todo').children[1].props.hidden, true, '收起后只留列头');

    click(nodes.find((node) => node.props?.['aria-label'] === foldLabel('展开', '待办')));
    nodes = await renderWorkSettled();
    assert.equal(stored.get('dl.work.fold.col_todo'), '0');
    assert.equal(cardsSectionOf(nodes, 'col_todo').children[1].props.hidden, false);

    /* 切回看板：存储列序、无大卡类、无收起开关。 */
    click(viewButton(nodes, 'btn-work-view-board'));
    nodes = await renderWorkSettled();
    assert.equal(stored.get('dl.work.view'), 'board');
    assert.deepEqual(
      byClass(nodes, 'wk-col-title').map(textOf),
      ['待办', '进行中', '持久化', '已完成', '本周'],
    );
    assert.equal(
      nodes.some((node) => typeof node.props?.className === 'string' && node.props.className.includes('wk-card--lg')),
      false,
    );
    assert.equal(nodes.some((node) => node.props?.['aria-label'] === foldLabel('收起', '待办')), false);
  } finally {
    delete fakeWindow.fetch;
  }
});

test('工作页：卡片视图偏好与收起状态刷新后还在；「移列 →」按屏幕上看到的顺序走', async () => {
  reset();
  stored.set('dl.work.view', 'cards');
  stored.set('dl.work.fold.col_done', '1');
  const records = cardsRecords();
  const stub = stubWork({ layout: cardsLayoutFixture(), todos: records.todos, persists: records.persists });
  try {
    let nodes = await renderWorkSettled();
    assert.equal(
      nodes.find((node) => node.props?.id === 'btn-work-view-cards').props['aria-pressed'],
      'true',
      '刷新后还停在卡片视图',
    );
    assert.ok(nodes.find((node) => node.props?.['aria-label'] === '展开「已完成」'), '已完成仍然收着');
    assert.equal(cardsSectionOf(nodes, 'col_done').children[1].props.hidden, true);

    /* 屏幕顺序是 持久化 → 进行中 → 本周 → 待办 → 已完成；待办那张的下一列是「已完成」
       （存储序里它后面是「进行中」），所以按屏幕走会落到 col_done。 */
    const card = cardByid(nodes, 'todo_todo');
    assert.ok(card);
    click(card);
    nodes = await renderWorkSettled();
    click(findByText(nodes, '移列 →'));
    nodes = await renderWorkSettled();

    const body = JSON.parse(todoPosts(stub).at(-1).init.body);
    assert.deepEqual(body, {
      action: 'move', id: 'todo_todo', expectedVersion: 1, input: { column: 'col_done', status: 'done' },
    });
  } finally {
    delete fakeWindow.fetch;
  }
});
