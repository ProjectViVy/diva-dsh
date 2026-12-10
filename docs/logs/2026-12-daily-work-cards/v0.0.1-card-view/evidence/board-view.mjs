/**
 * 工作看板「卡片视图」静态渲染：给截图验收用，不进仓库。
 * 直接跑插件源码里的 WorkView，假 fetch 摆目标与看板；不启宿主、不需要登录。
 *
 *   node harness/board-view.mjs
 *
 * 产出 harness/board-cards.html（卡片视图，全展开）、
 *      harness/board-cards-folded.html（待办与已完成收起）、
 *      harness/board-board.html（原看板视图）。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'C:/Users/Administrator/Desktop/diva-dsh';
const OUT = join('C:/Users/Administrator/Desktop/diva-dsh/.artifacts/dsh-home/state/superagent-local', 'harness');
const source = readFileSync(join(ROOT, 'plugins/dsh-daily/client.js'), 'utf8');

/* ── 假宿主 ─────────────────────────────────────────────────────────────── */
let captured = null;
const stored = new Map();
const fakeWindow = {
  __ModuleLoader__: { load(spec) { captured = spec; } },
  localStorage: {
    getItem: (key) => (stored.has(key) ? stored.get(key) : null),
    setItem: (key, value) => { stored.set(key, String(value)); },
    removeItem: (key) => { stored.delete(key); },
  },
};
globalThis.document = { head: { appendChild() {} }, createElement: () => ({ setAttribute() {}, remove() {} }) };

/* ── 假 React（够 WorkView 用；组件路径隔离 hook 槽位）──────────────────── */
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
    const same = Array.isArray(previous) && Array.isArray(deps)
      && previous.length === deps.length && deps.every((dep, at) => Object.is(dep, previous[at]));
    if (same) return;
    effectDeps.set(key, Array.isArray(deps) ? deps.slice() : undefined);
    pendingEffects.push({ key, fn });
  },
  useSyncExternalStore(subscribe, read) { return read(); },
};

const runPackage = new Function('window', 'document', source);
runPackage(fakeWindow, globalThis.document);
const mod = captured.factory((name) => (name === 'react' ? fakeReact : {}));

/* ── 摊平（抄 tests/daily-client.test.mjs 的组件路径版）──────────────────── */
function flatten(node) {
  const out = [];
  const walk = (current, path, inherited = null) => {
    if (current === null || current === undefined || typeof current === 'boolean') return;
    if (Array.isArray(current)) {
      current.forEach((item, at) => walk(item, `${path}[${at}]`, inherited));
      return;
    }
    if (typeof current !== 'object') return;
    if (typeof current.type === 'function') {
      const name = current.type.name || 'anon';
      const saved = [componentPath, cursor, refCursor, effectCursor];
      componentPath = `${path}/${name}`;
      cursor = 0; refCursor = 0; effectCursor = 0;
      try {
        const props = current.props?.children === undefined && current.children !== undefined
          ? { ...current.props, children: current.children }
          : current.props;
        walk(current.type(props), componentPath);
      } finally {
        [componentPath, cursor, refCursor, effectCursor] = saved;
      }
      return;
    }
    const nearest = current.props?.className ?? inherited;
    current.ancestorClass = inherited;
    out.push(current);
    (current.children ?? []).forEach((child, at) => walk(child, `${path}/${at}`, nearest));
  };
  walk(node, '', null);
  return out;
}

/* ── 样本数据 ───────────────────────────────────────────────────────────── */
const goal = {
  id: 'goal_demo', version: 1, statement: '把「日常 → 工作」做成一块能推动事的目标看板',
  successCriteria: ['看板与列表都可用', '卡片能移列', '完成条件勾满才能结项'],
  status: 'active', progress: [], scheduleIds: [],
};
const columns = [
  {
    id: 'col_todo', title: '待办', kind: 'todo',
    cards: [
      { id: 'card_1', title: '整理本周要验收的三个页面', note: '月历、任务页、看板；逐条对照 acceptance。' },
      { id: 'card_2', title: '给卡片视图补窄栏排版', note: '' },
    ],
  },
  {
    id: 'col_doing', title: '进行中', kind: 'doing',
    cards: [
      { id: 'card_3', title: '工作看板视图切换：看板 / 卡片', note: '卡片视图要把持久化与进行中放在最前，待办与已完成可收起。' },
    ],
  },
  {
    id: 'col_persistent', title: '持久化', kind: 'persistent',
    cards: [
      { id: 'card_4', title: '每天收一遍目标看板，把卡往右推', note: '长期、反复做；这张卡不会做完，只换归属。' },
      { id: 'card_5', title: '保持 DSH 与插件的接线可复现', note: '' },
    ],
  },
  {
    id: 'col_done', title: '已完成', kind: 'done',
    cards: [
      { id: 'card_6', title: '四列 Trello 看板与新建目标', note: '' },
      { id: 'card_7', title: 'agent 可管理的 daily_board 工具', note: '' },
    ],
  },
  { id: 'col_custom', title: '本周', kind: 'custom', cards: [{ id: 'card_8', title: '重启后按验收清单过一遍', note: '' }] },
];

const board = { goalId: goal.id, version: 1, columns, updatedAt: '2026-12-10T00:00:00.000Z' };

function stubFetch() {
  fakeWindow.fetch = async (url) => {
    const path = String(url);
    if (path.includes('/dsh-assistant/api/state')) {
      return { ok: true, status: 200, json: async () => ({ ok: true, adapter: 'dsh', schedules: [], goals: [goal] }) };
    }
    if (path.includes('/dsh-daily/api/boards')) {
      return { ok: true, status: 200, json: async () => ({ ok: true, board, persisted: true }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
}

let latestTree = null;
function paint() {
  cursor = 0; refCursor = 0; effectCursor = 0;
  pendingEffects.length = 0;
  const tree = mod.internals.WorkView({});
  latestTree = tree;
  return flatten(tree);
}

async function settle() {
  let nodes = paint();
  for (let pass = 0; pass < 60; pass += 1) {
    for (const { key, fn } of pendingEffects.splice(0)) {
      const previous = effectCleanups.get(key);
      if (typeof previous === 'function') previous();
      effectCleanups.set(key, fn());
    }
    if (dirty) {
      dirty = false;
      nodes = paint();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (pendingEffects.length === 0 && !dirty) return nodes;
  }
  return nodes;
}

/* ── 元素树 → HTML ──────────────────────────────────────────────────────── */
const esc = (value) => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const VOID = new Set(['input', 'img', 'br', 'hr', 'use', 'path', 'circle', 'stop', 'meta']);
const ATTRS = new Set([
  'id', 'title', 'role', 'type', 'placeholder', 'value', 'href', 'maxlength', 'tabindex',
  'aria-label', 'aria-pressed', 'aria-expanded', 'aria-hidden', 'aria-selected', 'aria-busy', 'aria-controls',
]);

function toHtml(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (Array.isArray(node)) return node.map(toHtml).join('');
  if (typeof node === 'string' || typeof node === 'number') return esc(node);
  if (typeof node.type === 'function') return '';
  const props = node.props ?? {};
  const attrs = [];
  for (const [key, value] of Object.entries(props)) {
    if (key === 'children' || key === 'key' || key === 'ref' || key.startsWith('on')) continue;
    if (key === 'className') attrs.push(`class="${esc(value)}"`);
    else if (key === 'style' && value !== null && typeof value === 'object') {
      attrs.push(`style="${esc(Object.entries(value).map(([name, item]) => `${name}:${item}`).join(';'))}"`);
    } else if (key === 'hidden') { if (value === true) attrs.push('hidden'); }
    else if (key === 'disabled' || key === 'draggable') { if (value === true) attrs.push(key); }
    else if (key === 'data-autofocus' || key.startsWith('data-')) attrs.push(`${key}="${esc(value)}"`);
    else if (ATTRS.has(key.toLowerCase())) attrs.push(`${key.toLowerCase()}="${esc(value)}"`);
  }
  const open = `<${node.type}${attrs.length > 0 ? ' ' + attrs.join(' ') : ''}>`;
  if (VOID.has(node.type)) return open;
  return `${open}${toHtml(node.children ?? [])}</${node.type}>`;
}

const SPRITE = `<svg class="sprite" aria-hidden="true" style="display:none" xmlns="http://www.w3.org/2000/svg">
<symbol id="i-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.4 9.2 12 14.8l5.6-5.6"/></symbol>
<symbol id="i-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5.4v13.2"/><path d="M5.4 12h13.2"/></symbol>
<symbol id="i-refresh" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19.2 12a7.2 7.2 0 1 1-2.4-5.4"/><path d="M19.4 4.6v4.6h-4.6"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.2 4.2L19 7"/></symbol>
</svg>`;

const TABS = `<div class="tabs" role="tablist" aria-label="台账视图">
<button type="button" class="tab" aria-selected="false"><span>Today</span></button>
<button type="button" class="tab" aria-selected="true"><span>工作</span></button>
<button type="button" class="tab" aria-selected="false"><span>任务</span></button>
<button type="button" class="tab" aria-selected="false"><span>悄悄话</span></button>
</div>`;

function pageHtml(tree, title) {
  const body = toHtml(tree);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
/* 静态验收页：只把整页高度与滚动放开，其余版式全用插件自己的 CSS。 */
html,body{margin:0;background:var(--dl-canvas,#f5f4ed)}
.demo{width:min(780px,100%);margin:0 auto;padding:0 0 40px}
.demo .dl{height:auto;min-height:100vh}
.demo .ledger{height:auto;display:block}
.demo .stages{display:block}
.demo .stage{display:block}
.demo .pane{overflow:visible}
</style>
<style>${css}</style></head><body><div class="demo"><div class="dl">${SPRITE}<div class="ledger">${TABS}<div class="stages"><section class="stage" role="tabpanel">${body}</section></div></div></div></div></body></html>`;
}

const cssStart = source.indexOf('const APP_CSS = `');
const cssEnd = source.indexOf('const CSS = SKIN_CSS + APP_CSS;');
const css = new Function('let CSS;' + source.slice(cssStart, cssEnd) + '; CSS = SKIN_CSS + APP_CSS; return CSS;')();
if (cssStart < 0 || cssEnd < 0 || css.length < 1000) throw new Error('CSS 抽取失败');

/* ── 三份静态页 ─────────────────────────────────────────────────────────── */
stored.set('dl.work.view', 'cards');
stubFetch();
await settle();
const cardsTree = latestTree;

stored.set('dl.work.fold.col_todo', '1');
stored.set('dl.work.fold.col_done', '1');
hookState.clear();
refState.clear();
effectDeps.clear();
effectCleanups.clear();
componentPath = 'root';
dirty = false;
await settle();
const foldedTree = latestTree;

stored.set('dl.work.view', 'board');
stored.delete('dl.work.fold.col_todo');
stored.delete('dl.work.fold.col_done');
hookState.clear();
refState.clear();
effectDeps.clear();
effectCleanups.clear();
componentPath = 'root';
dirty = false;
await settle();
const boardTree = latestTree;

writeFileSync(join(OUT, 'board-cards.html'), pageHtml(cardsTree, '工作看板 · 卡片视图'));
writeFileSync(join(OUT, 'board-cards-folded.html'), pageHtml(foldedTree, '工作看板 · 卡片视图（收起）'));
writeFileSync(join(OUT, 'board-board.html'), pageHtml(boardTree, '工作看板 · 看板视图'));
console.log('已写出三份静态页到', OUT);
