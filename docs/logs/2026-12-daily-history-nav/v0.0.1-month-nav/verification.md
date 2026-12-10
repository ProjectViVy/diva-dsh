# 验证记录 v0.0.1

> 只写事实：命令、预期、实际。

| # | 命令 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `node --check plugins/dsh-daily/client.js` | exit 0 | `syntax OK`（exit 0） |
| 2 | `node --test --test-isolation=none tests/daily-client.test.mjs` | 新增 5 例全绿、原有用例不回归 | **65 项 / 61 通过 / 4 跳过 / 0 失败**；新增 5 例逐条通过：`月历翻月的纯函数…`、`月历能翻到上个月 / 去年…`、`月历的相邻月格子可以点…`、`月历选一天…`、`更早的记录到底时有月历出口` |
| 3 | `node --test --test-isolation=none tests/daily-today.test.mjs tests/daily-job.test.mjs tests/daily-sources.test.mjs tests/daily-background-search.test.mjs` | 宿主路由/作业/数据源不因客户端改动回归 | **65 项 / 65 通过 / 0 失败 / 0 跳过**（含 `GET /days` 三条） |
| 4 | 反向验证：把 `daysInMonthOf` 的闰年分支改回 `return 28`，跑 `--test-name-pattern="月历翻月的纯函数"` | 测试必须变红 | **1 项 / 0 通过 / 1 失败**：`AssertionError: 闰年二月 29`，`actual '2028-02-28' !== expected '2028-02-29'`；随后已恢复原文并重跑（见 #2） |
| 5 | `git -C plugins/dsh-daily diff --stat` | 只动预期文件 | `README.md 3 +-`、`client.js 128 +, 13 -`；工作树无其他改动 |
| 6 | `git diff --numstat tests/daily-client.test.mjs` | 只加不改 | `155 0`（纯新增，无改写） |

## 跑不了的验证

| 项 | 原因 | 何时补 |
| --- | --- | --- |
| 真机 GUI 截图与点按（`oil_ui_shoot` 打 `http://127.0.0.1:3082`） | 宿主前端有浏览器登录门：首屏要 `?token=<launch token>` 才种 cookie，裸地址回 **401 Unauthorized**。拿到 token 只能读宿主进程 stdout / 配置里的凭据，按红线「凭据不复述、不写进日志」不把它带进会话。证据：`diagnosis/daily-cal-0.png` 与 `diagnosis/daily-cal-0-report.json`（401 那张）。 | 主人硬刷新面板后按 `acceptance.md` 人工验收；若要我自动截图，需要一种不落日志的登录方式（另开隔离实例或宿主提供无凭据的本地预览口），属于另一件事 |
| 680 窄栏 + 深色下的真机排版 | 同上（截图通道被 401 挡住）。CSS 只新增了 `.cal-nav` / `.cal-step-btn` / `.hist-more`，尺寸与 `.date-step-btn` 同档，token 沿用页面既有变量 | 同上一次人工验收里一起看 |
| 根全量 `npm test` | 改动面只有 `dsh-daily` 的浏览器半边与其测试；宿主代码、路由、数据目录一行未动。根全量里的历史 Windows 失败（`dev-startup`×2、`ownership-boundaries` 等）与本次无关，加跑只会增加噪声 | 合并前若要统一跑一遍再跑；不阻塞本次交付 |
| 真实 `/days` 数据下的翻月响应体 | 单测用假宿主回 `{ok:true, days:[]}`，只证明「按新月份重取」这条链路，不证明宿主在那个月真的有数据 | 真机上翻到有 `today/` 文件的月份即可看到点与计数 |

## 反向验证

见上表 #4。另：`shiftMonth` 的越界与坏形状断言也钉在测试里（`2026-13` 不改写、`1000-01` 触底、`9999-12` 触顶），不是只测「正常路径」。
