# E4b · 验收对照

对应任务：task-9（DV-ASSIST-004/007 工作页部分，E4b）。

| 要求 | 做法 | 证据 |
| --- | --- | --- |
| 新增工作页签，与 today/tasks 并列 | `TABS` 加 `{id:'work',label:'工作'}`（Today / 工作 / 任务 / 悄悄话）；`DailyPage` 里 `tab==='work' ? h(WorkView, {focus, onOpenSchedule}) : null` | 「整页是两栏」断言 4 个 tab；「四个 tab 各自渲染」 |
| 目标列表：原话、状态、截止、进度摘要、下次检查、最近成果引用 | `renderGoalItem` + `latestOutcomeOf`（artifactRef → ticketId → lastRun） | 「列表照投影画…」逐字段断言 |
| 详情：成功条件逐条、进度时间线、关联安排、最近运行 | `renderGoalDetail`；关联安排用 `/state.schedules` 按 `goalId` 反查 | 「详情：成功条件逐条列…」 |
| 动作：pause/resume/complete/advance | `goalCommand` → `POST /api/goals`；成功后 `refresh()` | 「暂停与恢复各发自己的 POST」「推进…」「完成…」 |
| 完成闸门：勾不满不给完成、明确说缺哪几条 | `completeReady = criteria.length>0 && remaining.length===0`；未满只渲染 `还差 N 条才能完成：「…」` | 「完成键只在…」断言按钮不存在 + 文案点名 + 勾满后 POST 带 `satisfied` |
| 目标 ↔ 任务互跳，同一 `DailyPage` state，不开窗口/路由 | `focus` state + `openGoal`/`openSchedule`；任务行关联目标可点，工作详情安排可点 | 「互跳」两条用例：tab 切换 + `.dl-focus` 命中 + 详情自动打开 |
| 三态区分（loading/failed/ready），空态「还没有目标」 | `useAssistPage` + `AssistFrame`；空只由宿主返回的空列表触发 | 「三态…」用例 |
| 无假数据 | 页面无示例目标；空态文案只在 `goals.length===0` 时出现；不允许缺字段就编 | 同上；纯函数用例的宽容/失败边界 |
| 复用 E3b 接入格式 | `assistCall` / `useAssistPage` / `AssistFrame` / 白名单投影 / 动作返回 `{ok,code,message}` 原样复用，工作页只加自己的投影与视图 | 代码结构；integration.md 第 1 节 |
| 页面测试覆盖三态 / 动作分发 / 完成闸门 / 互跳 | 11 条新用例 | `node --test tests/daily-client.test.mjs` → 89/85/0/4，exit 0 |
| `node --check` 通过 | — | client.js 与测试文件都 exit 0 |
| 不回归 daily-client | E3b 的 78 条原样全绿（含 4 skip） | 同上输出；批量 168/164/0/4 |
| 不提交 | 未 `git commit`，未动 `plugins/dsh-assistant/**`、`index.js` 路由 | `git status`：`plugins/dsh-daily`（子模块指针）+ `tests/daily-client.test.mjs` |

## 偏差（需 Lead 认一下）

1. **假 React 从「全局钩子下标」改成「按组件隔离」**（`tests/daily-client.test.mjs`
   的 `storeOf/enter/runEffects`）。不改的话，「工作 → 任务」这种父不变、子换人的
   切页会把上一页的 state 读成这一页的（实测直接崩在 `rows.length`）。这属于测试基建，
   对产品代码零影响，E3b 78 条原样通过；后续 E5/E6 切页也应该受益。
2. **`scheduleActionsOf` 改从安排态推动作**（`row.status` → `scheduleStateOf(row)`），
   为的是和契约 §9 冻结的词表一致、两个页面共用一套。E3b 的行为与文案没变
   （已安排/已暂停/已取消/已完成），78 条测试没改断言就过了。
3. **`satisfied` / `note` 放在 POST 顶层**，而不是包进 `input`：§5 的
   `complete(cmd)` 说的是 `satisfied: string[]`，§8 的信封枚举没列它。已在
   summary 第「契约冲突」条请 Lead 冻结，宿主实现前不影响页面。
