# E4 工作层（DV-ASSIST-011）

2026-11-25 · 个人助手的「工作」半身：**持久目标 `assistantWork`** 落在 `plugins/dsh-assistant/work/`，页面经 `/dsh-assistant/api/goals` 读写，主会话经 `assistant_goal` 推进；工单结果按真实状态回写并续排，**成功条件没有被逐条显式判定满足就绝不标 done**。

## 结论

- **目标存储**：`$DSH_HOME/assistant/goals.json`，复用 E1 的单文件存储（串行写队列 + 临时文件原子 rename + 0600）；坏文件明确报 `dependency_missing`，不假装空库、不覆盖原文件。
- **生命周期**：`statement` 原话原样保存（不改写、不替用户 trim）；`successCriteria` 至少一条且去重；`complete` 的 `satisfied` 必须逐条覆盖全部条件，缺一条就 `invalid_input` 并指明缺哪条；`done` 后不可再改。
- **一次执行只计一次**：`advance({ticketId})` 建一条进度；同一工单再 advance 回 `duplicate:true`、版本不变；终结回写改同一条进度的说明，不追加第二行。
- **回写与续排**：`reconcile()` 读真实工单 → `lastRun.outcome` 按契约 §9 词表投影；终结且条件未显式满足 → `assistantScheduler.upsert` 安排下一次并写 `nextCheckAt`，状态保持 `active`。等待外部（`waiting`）不续排、不记进度。
- **工单锚点**：从安排的 `consumedSlots` 收集 E3 派工触发 `assistant:<槽位键>`，持久化到目标的 `pendingTriggers`；每轮读一次 `GET /orchestrator/api/decisions`（`triggerIds`/`ticketId`），命中就挂 `lastRun.ticketId`；决策明确没派工（`ignore` / `unavailable`）记 `lastRun.outcome='skipped'` 并照常续排，不会无限挂起。手动 `advance({ticketId})` 作为 E5 accept 的快路径保留。
- **允许时段物化**：E4 负责把周规则形式的 `allowedWindows` 展开成最近的绝对 `windows`（每周三次、最多 8 条），E3 只吃绝对区间 + `busy` + `durationMinutes` 选窗。非法/缺字段的允许时段回 `invalid_input` 并点名第几条，不抛。没有允许时段时降级为一次性 `routine`，并把这个降级写进安排说明与宿主日志。
- **宿主面**：`ctx.provide('assistantWork')`；`GET/POST /dsh-assistant/api/goals`（护栏同 E1：只接受本机、非 GET 同源、`connection.requestRejection`；POST 信封 `{action,id?,expectedVersion?,idempotencyKey?,input?}`，`complete`/`advance` 另认**顶层** `satisfied`/`note`，`input.*` 只作兼容回退）；`assistant_goal` 只绑 `orchestrator-*` 主会话，`agent/disposed` 释放；`/state` 增加 `goals` 数组（最小追加）。

## 改动

| 文件 | 改了什么 |
| --- | --- |
| `plugins/dsh-assistant/work/domain.js`（新） | 纯函数：目标投影、字段校验（含允许时段逐条点名）、执行态投影、续排输入、允许时段物化（`materializeWindows` 返回结果对象、不抛）。 |
| `plugins/dsh-assistant/work/goals.js`（新） | `AssistantWork`：list/get/upsert/pause/resume/complete/advance、CAS + 幂等、安排级联、`reconcile()` 三段（收触发 → 拉决策锚工单 → 读工单回写续排）、轮询与单飞。 |
| `plugins/dsh-assistant/work/tool.js`（新） | `assistant_goal` 工具（create/update/pause/resume/advance/complete/list），只对主会话可见/可执行。 |
| `plugins/dsh-assistant/work/index.js`（新） | E4 装配：服务、路由与护栏、主会话工具绑定、工单/决策读取器、降级门面。 |
| `plugins/dsh-assistant/index.js` | 只在 `apply()` 末尾追加 `// === E4 goals begin/end` 注册块；`/state` 在已有字段上追加 `goals`，任一列表不可用时返回 `problems`，其它字段不改。 |
| `tests/assistant-work.test.mjs`（新） | 23 项（E5a 收尾补 1 项顶层信封）：生命周期、暂停/恢复级联与重启、回写续排、工单锚点三条、损坏允许时段、存储/信封、工具绑定、装配与最小假件、domain 投影与物化。 |
| `docs/logs/2026-11-assist/E4-work/*`（新） | 本四件套。 |
| `.artifacts/assist-epic/e4-*.mjs`（不在仓库） | 变异检查与隔离实例脚本，仅取证用。 |

## 与契约/分工的偏差（都经 lead 裁决或属显式扩展）

1. **`allowedWindows` 的物化归 E4**（lead 2026-11-25 裁决，长期分工不是过渡）：E3 的 `assistantScheduler.upsert` 对 `kind:'autonomous'` 只收绝对 `windows`；E4 用 `nextOccurrence` 把周规则展开成具体区间，选窗仍由 E3 的 `planWindow` 做。`allowedWindows/estimateMinutes/dueAt` 同时原样带到调度输入里。
2. **`lastRun.outcome='skipped'` 不在契约 §9 的执行词表里**：它表示「决策明确没派工，这次执行没有工单」，不是 Ticket/Assignment 状态；仅作为内部终结观察触发续排。`reason` 也是 `lastRun` 的扩展字段（`decision_ignore` / `decision_unavailable`）。
3. **`pendingTriggers` 不投影**：目标记录里持久化，但不进 `projectGoal`，页面看不到内部触发 ID；规则与 `idempotency` 同档（内部账，重启可续）。
4. **dismiss 无法从 HTTP 视图区分**：`GET /orchestrator/api/decisions` 的 `decisionView`（`superagent/src/app/views/records.ts:196-208`）不返回 `dismissed`，所以用「`kind:'ignore'`/`unavailable` 且没有 `ticketId`」当作明确没派工；`unavailable` 被 dismiss 后下一轮仍会读到（store 不删），因此不会卡在等 ticket 上。要精确区分「dismissed」需要上游视图加字段（上游只读，不在本任务）。
5. **`goalId` 贯通**：续排/暂停/恢复/取消时安排的 `goalId` 都带同一个目标 ID（E1 已支持该字段），让安排级联与 `schedules.list({goalId})` 能对上。
6. **降级可见**：没有 `allowedWindows` 时不是静默用 UTC/默认值，而是 `routine` + 一次性 `at`，并在安排说明与日志里写「一次性检查，不是自主选窗」。
7. **`package.json` 未加 `./work` export 与 `files` 条目**：那不在本轮写范围；插件内部（E6 trace）用相对路径，页面走 HTTP，当前不影响运行；交给 lead 决定是否补。

## 未验证 / 留给后续

- **真实派工 → 决策 → ticketId 的活链路**没在隔离实例里跑通：隔离宿主历史为空，`GET /orchestrator/api/decisions` 返回 0 条；锚点逻辑由夹具测（挂载、跳过、迟到 ticketId、重启续）。要端到端需 E7 用真实 source 触发一次派工。
- **真实 Superagent ticket 状态词表**只按契约 §9 映射（夹具覆盖 `completed/merged/closed/stopped` 与 report 的 `progress/waiting/ready/blocked/failed/dropped`）；真实历史里 ticket 很少，未逐条对账。
- **暂停/恢复级联**在假调度器与真 memory 调度器上都测了；真实 DSH `schedule.delete/create` 下的失败分支（`adapter_refused`）由 E1 的契约测试覆盖，E4 只保证把失败收进 `problems`、不改目标状态。
- **`/state` 的 `goals` 与 E6 `trace`** 同时消费 `assistantWork`；E6 已接 `work: () => ctx.get('assistantWork')`，未联合验证追溯页展示。
- **3082 真实面板未重启**（红线）；插件加载与路由只在隔离实例（3092）验证，profile 注册仍待 lead/E7 收口。
