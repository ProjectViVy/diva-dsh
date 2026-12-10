/**
 * 「正在输入」气泡的静态渲染：给截图验收用。
 * 抽出插件自己的 CSS（不是重画一份），把聊天里那个气泡按真实类名摆进一列消息里。
 * 不启宿主、不需要登录。
 *
 *   node docs/logs/2026-12-daily-typing-bubble/v0.0.1-typing-dots/evidence/typing-view.mjs
 *
 * 产出 artifacts/typing-harness/typing-before.html（删掉本次三条规则的旧状态）、
 *      artifacts/typing-after.html（当前源码）、typing-after-dark.html（深色）。
 * before 与 after 的区别只有本次新增的 .dl .bub--typing 规则 + @keyframes。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'C:/Users/Administrator/Desktop/diva-dsh';
const OUT = join(ROOT, 'artifacts/typing-harness');
const source = readFileSync(join(ROOT, 'plugins/dsh-daily/client.js'), 'utf8');

/* ── 抽 CSS：与 board-view.mjs 同一手法 ─────────────────────────────────── */
const cssStart = source.indexOf('const APP_CSS = `');
const cssEnd = source.indexOf('const CSS = SKIN_CSS + APP_CSS;');
if (cssStart < 0 || cssEnd < 0) throw new Error('CSS 抽取失败');
const css = new Function('let CSS;' + source.slice(cssStart, cssEnd) + '; CSS = SKIN_CSS + APP_CSS; return CSS;')();
if (css.length < 1000) throw new Error('CSS 抽取失败');

/* 旧状态 = 当前 CSS 去掉本次新增的那一段（其余一字不动）。 */
const start = css.indexOf('/* 她还在跑');
const quietAt = css.indexOf('.dl .bub--typing i{ animation: none');
const end = css.indexOf('}', quietAt);
if (start < 0 || quietAt < 0) throw new Error('没找到本次新增的规则，先确认源码');
const beforeCss = css.slice(0, start) + css.slice(end + 1);

/* ── 一列真实的消息：一条我、一条她、一个「正在输入」 ──────────────────── */
const THREAD = `
<div class="msg msg--me">
  <div class="bub"><p>把今天的邮件过一遍，挑出要我做决定的。</p></div>
</div>
<div class="msg">
  <div class="bub"><p>好，我先看未读，再挑出非要你点头的那几封。</p></div>
</div>
<div class="msg">
  <div class="bub bub--typing" title="正在输入…" role="status" aria-label="正在输入…"><i></i><i></i><i></i></div>
</div>`;

const page = (sheet, title, dark) => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>${title}</title>
<style>
/* 只放开静态页的高度与底板，版式全用插件自己的 CSS（--surface-warm 就是左栏聊天底色）。 */
html,body{margin:0;background:var(--dl-paper-2,#fbf6f1)}
.grid{display:flex;gap:0;align-items:flex-start}
.card{width:520px;padding:20px 0 28px;background:var(--surface-warm,#fbf6f1)}
.card h2{margin:0 0 14px;padding:0 22px;font:500 13px/1.4 system-ui,sans-serif;color:var(--muted,#6f6055);letter-spacing:.02em}
.card .thread{background:transparent}
.tag{padding:0 22px 10px;font:400 11px/1.5 ui-monospace,monospace;color:var(--meta,#8d7c70)}
</style>
<style>${sheet}</style></head>
<body${dark ? ' data-ds-dark-theme' : ''}>
<div class="grid"><div class="card"><h2>${title}</h2><div class="tag">${dark ? 'body[data-ds-dark-theme]' : '亮色 · .dl 母版 token'}</div>
<div class="dl"><div class="thread"><div class="thread-inner">${THREAD}</div></div></div></div></div>
</body></html>`;

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'typing-before.html'), page(beforeCss, '修之前：一个什么都没有的白框', false));
writeFileSync(join(OUT, 'typing-after.html'), page(css, '修之后：三个点轮流抬头', false));
writeFileSync(join(OUT, 'typing-after-dark.html'), page(css, '深色下同样是这三个点', true));
console.log('已写出三份静态页到', OUT);
