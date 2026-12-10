# 验证记录 v0.0.1

> 只写事实：命令、预期、实际。本会话沙箱默认 `workspace-write`；根全量那次按批准用 `danger-full-access` 跑（`node --test` 要为每个文件起子进程，沙箱的管道限制会拒绝）。

| # | 命令 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `node --check plugins/dsh-daily/client.js`、`plugins/dsh-assistant/index.js`、`plugins/dsh-assistant/scheduler/scheduler.js`、`tests/daily-client.test.mjs`、`tests/assistant-scheduler.test.mjs` | exit 0 | 五个文件全 **exit 0**（`all syntax ok`） |
| 2 | `node --test --test-isolation=none tests/daily-client.test.mjs` | 新增 7 例全绿、原有用例不回归 | **72 项 / 68 通过 / 4 跳过 / 0 失败**；新增：`为你推荐：7 条都带标题 / 说明 / 提示词…`、`任务动作矩阵：手动运行只给走派工链的例行 / 自主…`、`计划的写法：五种规则各给一句人话…`、`任务卡把四块分开摆…`、`为你推荐就在列表下面：7 条都在，点一条只把话填进输入框、一个字都不发`、`立即运行：POST 的是 runNow + 版本号…`、`读不到 /state 时：失败块照常，推荐区还在` |
| 3 | `node --test --test-isolation=none tests/assistant-scheduler.test.mjs` | 新增 5 例全绿 | **21 项 / 21 通过 / 0 失败**；新增：`runNow：只校验并拼事件，不写盘…`、`runNow：提醒 / 暂停 / 版本不符 / 不存在 / 没有下次时间都被明确拒绝`、`路由：手动运行走同一条派工链，回的是结算之后的记录`、`路由：派工通道不通时如实记 blocked，不假装跑过`、`门面：runNow 接到了服务层的 runNow…` |
| 4 | `node --test --test-isolation=none tests/daily-*.test.mjs tests/assistant-*.test.mjs tests/assist-e7-real.test.mjs`（14 个文件，逐条列出） | daily 与 assistant 全绿 | **290 项 / 286 通过 / 4 跳过 / 0 失败**（11.6s） |
| 5 | `npm test`（`danger-full-access`，与仓库标准跑法一致：逐文件子进程） | 只有既有已知失败 | **1890 项 / 1879 通过 / 3 失败 / 8 跳过**（77s）。3 条失败与本次无关、本次未改那些文件：`dev-startup`×2（`dev.mjs no longer has the expected runLoop shape`）、`ownership-boundaries`（`memory names MemPalace only in the single component call`）。与 TODOLIST 里记录的既有基线一致 |
| 6 | 逐文件 diff 核对（`git -C plugins/dsh-daily status --short`、`git -C plugins/dsh-assistant status --short`） | 只动预期文件 | daily：`M README.md`、`M client.js`（同仓另有别人未提交的 `index.js/package.json/board.js`，本次未碰）；assistant：`M README.md`、`M index.js`、`M scheduler/scheduler.js` |
| 7 | 最终复核 13:4x：同仓另一会话的行内「工作页看板」改动落进同一个 `client.js` / `tests/daily-client.test.mjs` 之后，重跑 `node --test --test-isolation=none tests/daily-client.test.mjs` | 本次 7 例仍绿、两边不互踩 | **82 项 / 78 通过 / 4 跳过 / 0 失败**（其中看板 10 例属于并行改动；本次新增的 7 例逐条通过） |

> 说明：第 2 行的 72 项是本次改动当时的数字；第 7 行是并行改动合入后的最终复核。两边改的是同两个文件的不同区域，测试同时覆盖。

## 反向 / 边界验证（写在测试里，不是只测正常路径）

- `runNow`「不写盘」：调用前后 `store.snapshot()[0]` 深比较相等；
- `runNow` 拒绝矩阵：提醒（`invalid_input` + 文案含「提醒」）、暂停（文案含 `paused`）、旧版本（`version_conflict`）、不存在（`not_found`）、活跃但无 `nextRunAt`（手改盘才有的坏状态，`invalid_input`）；
- 路由端到端：假 `/orchestrator/api/subject` + `/orchestrator/api/inputs` → `lastRun.outcome='dispatched'`、`delivery.path='assistant'`、`version+1`、一次性 `at` 规则变 `completed`、派工文本就是记录的 `instruction`；
- 通道不通：`200` + `delivery.status='blocked'` + `reason≈orchestrator_unavailable`（不写成功）；
- 动作矩阵：提醒无 `run`、`missed` 只给 `run/remove`、无 id 一个键都不给、`at` 规则才给 `reschedule`；
- 推荐：7 条 id 唯一、提示词经 `uiPickText` 清洗后**原样**存活（不截断）、点击后输入框值等于 prompt 且 `harness.sends.length === 0`；
- 读不到 `/state`：失败块在、推荐区仍 7 条。

## 跑不了的验证

| 项 | 原因 | 何时补 |
| --- | --- | --- |
| 真机 GUI 观感、点按、深浅色、窄栏 | 本会话就跑在宿主进程里，`npm run stop` 会终止这次会话；另外截图通道打 3082 仍被浏览器登录门回 401（与 DV-UI-030 同一原因，见 `docs/logs/2026-12-daily-history-nav/v0.0.1-month-nav/verification.md`） | 主人重启后按 `acceptance.md` A1–A9 人工验收 |
| 真实 orchestrator 的派工回执 | 单测用假 `/orchestrator/api/*` 端点，证明的是「同一条派工链 + 结算口径」，不证明真宿主 Policy 的判定 | 重启后在真机点一次「立即运行」，看卡片「上次执行」与 `/dsh-assistant/api/state` 的 `lastRun/delivery` |
| 「立即运行 → resolveDue → 周期安排原定那次仍会跑」的时序 | 单测只到结算为止，不等第二次到点 | 真机上造一条 `every` 分钟的例行，点一次立即运行后等下一拍 |
| 全量单进程跑法 | `node --test --test-isolation=none "tests/*.test.mjs"` 超过 12 分钟无输出（疑似某套用例依赖进程隔离），已 abort；改用标准 `npm test` 得 #5 | 不需要；标准跑法是逐文件子进程 |

## 计数基线

| 套件 | 改前 | 改后 |
| --- | --- | --- |
| `tests/daily-client.test.mjs` | 65（61 通过 / 4 跳过） | 72（68 通过 / 4 跳过）；并行看板改动合入后 82（78 通过 / 4 跳过） |
| `tests/assistant-scheduler.test.mjs` | 16 | 21 |
| daily + assistant 十四套 | 283 | 290 |
| 根全量 | 1849/1837（12-04 记录） | 1890/1879，3 条既有失败 |
