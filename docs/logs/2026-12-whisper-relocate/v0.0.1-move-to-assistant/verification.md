# 验证记录 v0.0.1

> 只写事实：命令、预期、实际。全部在本机 `C:\Users\Administrator\Desktop\diva-dsh` 跑。

| # | 命令 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `node --check plugins/dsh-daily/client.js` | exit 0 | `node --check OK`（exit 0）。过程中被它抓出两次真错，见下方「过程事故」 |
| 2 | `node --check tests/daily-client.test.mjs` | exit 0 | `check OK`（exit 0） |
| 3 | `node --test tests/daily-client.test.mjs`（改动前，只改完客户端） | 只应红掉「悄悄话页接的是真数据」这一条 | **86 项 / 81 通过 / 1 失败 / 4 跳过**；唯一失败 = `test at tests\daily-client.test.mjs:1666` `缺 whisper-pane`（预期内：那一页已不再是数据页） |
| 4 | `node --test tests/daily-client.test.mjs`（改完测试） | 全绿，且新用例真的钉住「搬走 / 还在」 | **89 项 / 85 通过 / 0 失败 / 4 跳过**（546 ms）。新用例逐条通过：`悄悄话页已清空：页签还在，只留一句去个人助手的指路，且不再取数`、`悄悄话在个人助手里：总览之后、了解用户之前，消息流 / 依据 / 规则 / 最近处理都在`、`配置读不到时，悄悄话照常出现：它不依赖 dsh-daily 的 config`、`悄悄话读不到：说没读到 + 错误码 + 重试，不拿空态冒充` |
| 5 | `node tests/vivy-module-standard.test.mjs` | 两个面板仍只注册 `main` + `sidebar.panellist`，分组与 order 不变 | **10 项 / 10 通过 / 0 失败** |
| 6 | `node tests/vivy-sidebar-core.test.mjs` | 左栏判据不因这次改动变红 | **26 项 / 26 通过 / 0 失败**（6.6 s） |
| 7 | `npm test`（根全量） | 除既有 3 条已知失败外全绿 | **1919 项 / 1908 通过 / 3 失败 / 8 跳过**（71 s）。3 条失败与本次改动无关：`tests\dev-startup.test.mjs:78 与 :99`（`dev.mjs no longer has the expected runLoop shape`）、`tests\ownership-boundaries.test.mjs:98`（`memory names MemPalace only in the single component call`，实际命中 `plugins\memory\src\index.mjs`）——这两组在 TODOLIST 的 DV-UI-031 / DV-EVO-012 里早已登记为既有失败，本次**没有**碰 `scripts/`、`plugins/memory/` |

## 过程事故（都是 `node --check` 当场抓到的，没进到浏览器）

1. 在 `<style>` 的 CSS 模板字符串里写注释时用了反引号包类名（`` `.pane` ``），把模板字符串提前闭合 → `SyntaxError: Unexpected token '.'`。改成不带反引号的写法。
2. 删页签徽标三行时少删了一个右括号（`h('div.tabs')` 的那一层） → `SyntaxError: missing ) after argument list`（报在 `DailyPage` 的 `h('style'…)` 那行）。补回一个 `)`。

## 跑不了的验证

| 项 | 原因 | 何时补 |
| --- | --- | --- |
| 真机 GUI 观感与点按（`oil_ui_shoot` 打 `http://127.0.0.1:3082`） | 宿主前端有浏览器登录门：裸地址回 **401 Unauthorized**，要 `?token=<launch token>` 才种 cookie；按红线不把 token 带进会话与日志 | 主人 Ctrl+F5 后按 `acceptance.md` A1–A6 人工验收 |
| 680 窄栏 + 深色下的真机排版 | 同上（截图通道被 401 挡住）。CSS 只新增 `.dl-assist .stage-bar` / `.dl-assist .pane` 两条，token 全沿用页面既有变量（`--dl-paper`、`--dl-rule-soft`、`--dl-r-xs`，已在 `client.js:137` 定义） | 同上一次人工验收里一起看 |
| `接受 / 忽略一次 / 永久忽略` 的真宿主回包 | 单测用假 `fetch` 只回读取与失败三态；派工链要在真宿主上才会给出真实 `ticketId` / `duplicate` | A3 里点一次「接受」看回包 |
| 隔离实例（`scripts/assist-board-instance.mjs`）真机跑一遍 | 本次是纯客户端改动，隔离实例同样是 401 登录门；且没有新路由可验 | 不补，验收走真机硬刷新 |

## 反向验证

没有为这次改动专门做「弄坏实现看它变红」的反向验证，理由：本次删掉的那条断言（`whisper-pane` 必须存在）本身就是红色的证据——改动前它红、改动后换成新断言绿，说明这条用例确实盯着「这一页还是不是数据页」这件事。另有一条结构性护栏：新用例断言日常页的请求列表里**没有** `/dsh-assistant/api/whispers`，把 `WhisperView` 挂回日常会立刻变红（已在 #3 那次跑动里以 `缺 whisper-pane` 的形式先红过一次）。
