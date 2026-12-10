# DV-UI-039 验证记录

**跑的时间**：2026-12-10 10:57–11:0x（Asia/Shanghai）
**改动面**：`plugins/dsh-daily/client.js`（CSS + `ChatPane` 两处 JSX）、`tests/daily-client.test.mjs`、
`docs/design/diva-daily-ui/{full-check,skin-preview,shell-check}.html`（CSS 同步 + 聊天样例）

## 1. 源码级

| 命令 | 结果 |
| --- | --- |
| `node --check plugins/dsh-daily/client.js` | **0**（改后；中途因并行会话的注释反引号红过一次，非本轮引入） |
| `node docs/design/diva-daily-ui/preview.mjs` | 同步 3 页，`CSS 137857 字节` |
| `node docs/design/diva-daily-ui/preview.mjs --check` | **校验通过：3 个页面都与 client.js 一致** |

## 2. 测试

`node tests/daily-client.test.mjs`（沙箱里 `node --test` 会 spawn EPERM，按旧例直接跑文件）：

```
ℹ tests 98
ℹ pass 94
ℹ fail 0
ℹ skipped 4
```

- 本轮 **+3 例**：`聊天气泡：14px / 1.7…`、`聊天栏不摆快捷键…`、`页头状态是点加字…`；
- 改 **1 例**：`左栏是对话：品牌、状态、输入条…` 里那条「页头副标题是『日常助手』」改成
  「副标题已撤」——主人这轮要简约，副标题是主动撤的，断言跟着改，不是放宽；
- 改前基线（DV-UI-038 记录）93 项 / 89 通过 / 4 跳过 / 0 失败；当前数字含并行会话 DV-UI-037 的用例。

模块门禁：

| 命令 | 结果 |
| --- | --- |
| `node tests/vivy-module-standard.test.mjs` | **10 / 10 通过** |
| `node tests/vivy-sidebar-core.test.mjs` | **26 / 26 通过** |

## 3. 渲染与截图（静态快照页，同一段对话）

| 图 | 说明 |
| --- | --- |
| `evidence/before-same.png` | 改前样式 + 同一段对话（旧 CSS 取自 `.artifacts/backups/daily-chat-tidy-20261210-105248/client.js`） |
| `evidence/after-chat.png` | 改后，760px 容器、2x |
| `evidence/after-chat-dark.png` | 改后深色（我的气泡是暖棕，不是亮粉） |
| `evidence/after-wide.png` | 1440 宽双栏 |
| `evidence/after-narrow480.png` | 480 窄栏（页头只剩状态与两枚动作，无溢出） |
| `evidence/compare-before-after.png` | 改前 / 改后并排 |

`oil_ui_shoot` 每张都是「检查通过：没有控制台错误、横向溢出或加载失败的图片」。
改前那张有 1 条可读性提示（`kbd.kbd-hint`「⌘K」10.5px < 11px）——正是这轮要撤掉的东西，改后不再出现。

真机：`http://127.0.0.1:3082` 截图命中 **401**（`evidence/live-3082.png`），未取得活页面证据。

## 4. 反向验证（变异测试，不碰线上那份 `client.js`）

同一份文件正有并行会话在写，所以不就地改再改回来；做法是把 `client.js` 与
`tests/daily-client.test.mjs` 各拷一份到 `.artifacts/scratch/mutants/<变异名>/`（测试副本里
读取路径改成同级 `./client.js`），对副本做「改回去」的变异，再跑那份测试：

| 变异 | 结果 |
| --- | --- |
| `a-bubble-16px`：`.dl .bub` 的 `font-size` 改回 `var(--text-base)` | ✖ `聊天气泡：14px / 1.7…`——`气泡正文落在 14px 这一档` |
| `b-status-badge`：页头状态改回 `badge badge--ok / --warn` | ✖ `页头状态是点加字…`——`状态要用 chat-status 这一族` |
| `c-kbd-back`：`检索` 后面加回 `h('kbd', {className:'kbd-hint'}, '⌘K')` | ✖ `聊天栏不摆快捷键…`——`「kbd-hint」应该已经退场` |

三个变异各自只打红自己那一例，说明这三条断言不是空转的。
两份变异快照还额外红了一例无关的 `「关于她」：停在日记时…`——那是取快照时并行会话
正在写 `client.js`（快照里的客户端与测试不同步）；同一条在**线上这份文件的实跑里是绿的**
（见 §2 的 94 通过 / 0 失败），与本轮改动无关。

## 5. 未验证

1. 真宿主 3082 的观感与点按（401 门）；改的是客户端，Ctrl+F5 即加载，不用重启。
2. `A厨` 皮肤下我的气泡颜色（只做了 token 推算，见 `summary.md`）。
3. 长会话滚动、`fold-btn` 折叠段、空态（`.dl-note`）未逐张出图。
4. 全量 `npm test`：本机沙箱 spawn 限制（`node --test` EPERM），按旧例只跑相关套件。
