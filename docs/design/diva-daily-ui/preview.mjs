#!/usr/bin/env node
/**
 * 刷新设计快照页里的 CSS（零依赖，Node ESM）。
 *
 *   node docs/design/diva-daily-ui/preview.mjs            # 同步所有页并写文件
 *   node docs/design/diva-daily-ui/preview.mjs --check    # 只报告；有页过期则退出码 1
 *   node docs/design/diva-daily-ui/preview.mjs --page docs/design/diva-daily-ui/shell-check.html
 *
 * 来源：plugins/dsh-daily/client.js 里的 `SKIN_CSS` + `APP_CSS` 两个模板字符串
 *       （旧的一段式 `const CSS = ` 仍然兼容）。
 * 目标：每个页面最后一个 <style> 块，其余字节原样保留。
 *
 * 默认同步的页（存在才同步）：skin-preview.html、full-check.html、shell-check.html。
 * 之前只同步一页，结果 shell-check.html 从 W1 起一直停在旧 CSS 上没人发现——
 * 所以现在默认全同步，`--page` 只作单页逃生口。
 *
 * 安全校验：抽出的 CSS 必须含已知 token、花括号配平、无反引号；任一失败就退出，不写文件。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');
const SOURCE = resolve(ROOT, 'plugins/dsh-daily/client.js');

/* 默认同步名单：加新快照页就往这里加一行，别指望谁记得手动跑 --page。 */
const DEFAULT_PAGES = [
  'docs/design/diva-daily-ui/skin-preview.html',
  'docs/design/diva-daily-ui/full-check.html',
  'docs/design/diva-daily-ui/shell-check.html',
].map((path) => resolve(ROOT, path));

const CSS_HEAD = 'const CSS = `';
const SKIN_HEAD = 'const SKIN_CSS = `';
const APP_HEAD = 'const APP_CSS = `';
const STYLE_OPEN = '<style>';
const STYLE_CLOSE = '</style>';

const rel = (path) => relative(ROOT, path).split('\\').join('/');

class PreviewError extends Error {}

function fail(message) {
  console.error(`错误：${message}（未写文件）`);
  process.exit(1);
}

/** 抽一个模板字符串常量的内容：跳过开头反引号，不含结尾反引号+分号。 */
function extractLiteral(clientSource, head) {
  const at = clientSource.indexOf(head);
  if (at < 0) return null;
  const start = at + head.length;
  const end = clientSource.indexOf('`;', start);
  if (end < 0) throw new PreviewError(`${head} 的模板字符串没有结尾反引号+分号`);
  return clientSource.slice(start, end);
}

/** 抽出一个模板字符串常量的内容：跳过开头反引号，不含结尾反引号。 */
function extractCss(clientSource) {
  /* 两段式（SKIN_CSS 生成物 + APP_CSS 手写胶水）按运行时同样的顺序拼起来；
     旧的一段式仍然兼容，免得脚本跟 client.js 的改法互相锁死。 */
  const skin = extractLiteral(clientSource, SKIN_HEAD);
  const app = extractLiteral(clientSource, APP_HEAD);
  if (skin !== null || app !== null) {
    return unescapeTemplate(skin ?? '') + (app ?? '');
  }
  const single = extractLiteral(clientSource, CSS_HEAD);
  if (single === null) throw new PreviewError(`client.js 里找不到 ${CSS_HEAD}／${SKIN_HEAD}`);
  return single;
}

/** 生成器写进 client.js 时转义过反斜杠、反引号与 `${`，预览页要还原。 */
function unescapeTemplate(text) {
  return text.replace(/\\([\\`])/g, '$1').replace(/\\\$\{/g, '${');
}

/**
 * 花括号配平：跳过注释与字符串里的括号，避免 content:"{" / data URI 误判。
 * 返回 { depth, minDepth }，depth 为 0 且 minDepth >= 0 才算配平。
 */
function scanBraces(css) {
  let depth = 0;
  let minDepth = 0;
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === '/' && css[i + 1] === '*') {
      const close = css.indexOf('*/', i + 2);
      if (close < 0) throw new PreviewError('CSS 注释未闭合');
      i = close + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length) {
        if (css[j] === '\\') {
          j += 2;
          continue;
        }
        if (css[j] === ch) break;
        j += 1;
      }
      if (j >= css.length) throw new PreviewError('CSS 字符串未闭合');
      i = j;
      continue;
    }
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth < minDepth) minDepth = depth;
    }
  }
  return { depth, minDepth };
}

function validateCss(css) {
  if (css.length === 0) throw new PreviewError('抽出的 CSS 是空的');
  /* 皮肤可能来自旧 token 体系（--dl-canvas）或母版移植（--od-/--bg），两种都认。 */
  const hasTokens = ['--dl-canvas', '--od-', '--bg'].some((token) => css.includes(token));
  if (!hasTokens) throw new PreviewError('抽出的 CSS 里没有任何已知 token，疑似抽错区间');
  if (css.includes('`')) throw new PreviewError('抽出的 CSS 里还有反引号，疑似抽错区间');
  const { depth, minDepth } = scanBraces(css);
  if (depth !== 0 || minDepth < 0) {
    throw new PreviewError(`CSS 花括号不配平（剩余 ${depth}，最深 ${minDepth}）`);
  }
}

/** 找到页面里最后一个 <style> 块，返回 { openEnd, closeStart }（字符下标）。 */
function findLastStyle(page, pagePath) {
  const closeStart = page.lastIndexOf(STYLE_CLOSE);
  if (closeStart < 0) throw new PreviewError(`${rel(pagePath)} 里没有 </style>`);
  const openStart = page.lastIndexOf(STYLE_OPEN, closeStart);
  if (openStart < 0) throw new PreviewError(`${rel(pagePath)} 里没有配对的 <style>`);
  return { openEnd: openStart + STYLE_OPEN.length, closeStart };
}

/** 默认名单里哪些页真的存在。缺页不是「跳过」——`--check` 要把它当失败（见 main）。 */
export function resolveTargets(pages, only) {
  const wanted = only ?? pages;
  const targets = [];
  const missing = [];
  for (const pagePath of wanted) {
    if (existsSync(pagePath)) targets.push(pagePath);
    else missing.push(pagePath);
  }
  return { targets, missing };
}

/** `--check` 的裁决：过期页、缺页都算失败——「跳过」不许和「通过」同一个退出码。 */
export function checkOutcome({ stale, missing }) {
  return { ok: stale + missing === 0, stale, missing };
}

function main() {
  const args = process.argv.slice(2);
  let check = false;
  /* 默认同步全部页；--page 只同步指定那一页（单页逃生口）。 */
  let only = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--check') check = true;
    else if (arg === '--page') {
      const value = args[i + 1];
      if (value === undefined || value.startsWith('--')) fail('--page 需要跟一个页面路径');
      only = [resolve(ROOT, value)];
      i += 1;
    } else if (arg.startsWith('--page=')) {
      only = [resolve(ROOT, arg.slice('--page='.length))];
    } else if (arg === '--help' || arg === '-h') {
      console.log('用法：node docs/design/diva-daily-ui/preview.mjs [--check] [--page <仓库相对路径>]');
      console.log('  把 plugins/dsh-daily/client.js 的 CSS 常量同步进每个快照页最后一个 <style>。');
      console.log(`  默认同步：${DEFAULT_PAGES.map(rel).join('、')}`);
      console.log('  --check  只报告；有页过期或默认名单里的页不存在，都算失败（退出码 1）。');
      console.log('  --page   只同步这一页（单页逃生口）。');
      return;
    } else {
      fail(`未知参数 ${arg}（只支持 --check / --page）`);
    }
  }

  let clientSource;
  try {
    clientSource = readFileSync(SOURCE, 'utf8');
  } catch (error) {
    throw new PreviewError(`读取 client.js 失败：${error.message}`);
  }

  const css = extractCss(clientSource);
  validateCss(css);
  const bytes = Buffer.byteLength(css, 'utf8');

  const { targets, missing } = resolveTargets(DEFAULT_PAGES, only);
  /* 缺页的两种语义：--page 指定的页缺 → 直接报错；默认名单缺页 → 同步模式跳过，
     --check 模式算失败（页被删或改名时 gate 不许假绿）。 */
  for (const pagePath of missing) {
    if (only !== null) fail(`找不到页面 ${rel(pagePath)}`);
    if (!check) console.log(`跳过：${rel(pagePath)}（不存在）`);
  }
  let missingCount = 0;
  if (check) {
    for (const pagePath of missing) {
      console.error(`缺页：${rel(pagePath)} 不在仓库里（删了页就要改 DEFAULT_PAGES）`);
      missingCount += 1;
    }
  }

  let stale = 0;
  for (const pagePath of targets) {
    let page;
    try {
      page = readFileSync(pagePath, 'utf8');
    } catch (error) {
      throw new PreviewError(`读取失败：${error.message}`);
    }

    const { openEnd, closeStart } = findLastStyle(page, pagePath);
    const current = page.slice(openEnd, closeStart);

    if (current === css) {
      console.log(`已最新：${rel(pagePath)}（CSS ${bytes} 字节）`);
      continue;
    }

    if (check) {
      const diff = current.length - css.length;
      const hint = diff === 0 ? '内容不同' : `长度差 ${diff > 0 ? '+' : ''}${diff} 字符`;
      console.log(`未同步：${rel(pagePath)} 需刷新（${hint}；运行 node docs/design/diva-daily-ui/preview.mjs）`);
      stale += 1;
      continue;
    }

    const next = page.slice(0, openEnd) + css + page.slice(closeStart);
    try {
      writeFileSync(pagePath, next, 'utf8');
    } catch (error) {
      throw new PreviewError(`写入失败：${error.message}`);
    }
    console.log(`已同步：CSS ${bytes} 字节 → ${rel(pagePath)}`);
  }

  if (check) {
    const outcome = checkOutcome({ stale, missing: missingCount });
    if (outcome.ok) console.log(`校验通过：${targets.length} 个页面都与 client.js 一致（CSS ${bytes} 字节）`);
    else {
      console.error(`校验失败：${stale} 页需要刷新、${missingCount} 页缺失（共 ${targets.length + missingCount} 页）`);
      process.exit(1);
    }
  }
}

/* 只在被当作脚本直接跑时才执行：测试要 import 上面的 resolveTargets，import 不能顺带写盘。 */
const invoked = process.argv[1] === undefined
  ? false
  : resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invoked) {
  try {
    main();
  } catch (error) {
    if (error instanceof PreviewError) fail(error.message);
    throw error;
  }
}
