# E4 验收对照

2026-11-25 · 按 lead 交办的 E4a 条目逐条对照证据；测试名就是 `tests/assistant-work.test.mjs` 里的用例名。

## A. 交付件

| 要求 | 证据 | 结论 |
| --- | --- | --- |
| `plugins/dsh-assistant/work/` 模块 | `work/domain.js` / `work/goals.js` / `work/tool.js` / `work/index.js` | 已交 |
| 目标存储 `$DSH_HOME/assistant/goals.json`，原子 rename、单写队列、`expectedVersion` CAS | 复用 `scheduler/store.js`；`坏 goals.json：明确报错不假装空库，也不覆盖原文件`；`目标更新：expectedVersion 必填、冲突拒绝、状态不能经 upsert 绕过` | 已验 |
| 坏文件明确报错、绝不假装空库 | 同上；错误码 `dependency_missing`，原文件字节不变（测试比对内容） | 已验 |
| 服务 `assistantWork`（`ctx.provide`） | `装配：assistantWork 服务、/api/goals 信封与护栏、/state 带 goals`；隔离实例 `/state` 返回 `adapter:'dsh'` 且服务在 | 已验 |
| `list/get/upsert/pause/resume/complete/advance` 按契约 §3+§5 | 同一文件 22 项覆盖七个方法；`信封：dispatchGoalCommand 覆盖五个动作与未知动作` | 已验 |

## B. 生命周期硬规矩

| 要求 | 证据 |
| --- | --- |
| `statement` 存用户原话、不改写 | `目标：原话原样保存…`：带尾随空格的原话直接拒收（不替用户 trim）；存下的句子逐字符相等 |
| `successCriteria` ≥ 1 | 同用例：缺条件回 `invalid_input`；重复条件也拒 |
| **成功条件没被显式判定满足，绝不 `complete`** | `complete：成功条件未逐条覆盖不得完成…`：缺一条/多一条都 `invalid_input`；满足后 `done` 且不可再改；变异检查第 1 条证明去掉守卫用例必红 |
| 一次执行只计一次进度 | `advance：进度与 lastRun，工单只计一次，幂等键重放同一结果`：同 ticketId 二次 advance 回 `duplicate:true`；终结回写改写同一条，不追加 |
| 重启后 `active` 目标仍可续办 | `重启续办：新实例读同一目录，active 目标仍可继续回写`；工单锚点用例用新实例认领重启前落盘的 `pendingTriggers` |

## C. 路由与工具

| 要求 | 证据 |
| --- | --- |
| `GET /dsh-assistant/api/goals` → `{ok:true,goals:[…]}` | `装配…` 用假宿主调路由；隔离实例真 HTTP 200 |
| `POST` 信封 `{action,id?,expectedVersion?,input?}`（另收 `idempotencyKey`；`complete`/`advance` 另认**顶层** `satisfied`/`note`，`input.*` 作兼容回退） | `信封…` 与「信封：complete/advance 顶层字段优先，input 回退兼容（契约 §8）」；隔离实例 upsert/advance/409 |
| 护栏同 `index.js`：仅本机、非 GET 同源、`connection.requestRejection` | `装配…` 与 `装配：会话未通过验证时 /api/goals 拒绝`；隔离实例匿名 401、跨站 403（夹具） |
| 404/405/503 边界 | `装配…`：`/goals/extra` 404、PUT 405、无 `DSH_HOME` 503 |
| `/state` 带 `goals`（最小追加） | `装配…`：`goals` 为数组且含刚建目标；任一列表失败进 `problems`，其它字段不变 |
| `assistant_goal` 只绑 `orchestrator-*` 主会话，`agent/disposed` 释放 | `工具：只绑主会话，动作映射，agent/disposed 释放` |
| 最小假件（无 `effect`、无工具注册面）不炸 | `装配：最小假件没有 effect / 工具注册面也不炸`（lead 转 E3 报的健壮性问题） |

## D. 回写、续排与锚点

| 要求 | 证据 |
| --- | --- |
| 记录 `ticketId` 到 `lastRun`/`progress` | 手动快路径 `advance({ticketId})`；自动路径 `工单锚点：从决策 triggerIds 自动挂 ticketId…`（写 `lastRun.ticketId`；终结才写 progress） |
| `lastRun.outcome` 按真实工单状态 | `回写：running 只更新 outcome…`、`回写：失败终结也续排…`；`domain：工单状态投影按契约 §9 词表…` |
| 条件未满足 → `assistantScheduler.upsert` + `nextCheckAt`，不误标完成 | `回写…` 两条：`succeeded`/`failed_terminal` 都续排、`status` 保持 `active`、`progress` 只有一条 |
| 等待外部不续排、不记进度 | `回写：失败终结也续排；等待外部不续排、不记进度` |
| 派工后 `triggerId` 落 pending（持久化、重启能续） | `pendingTriggers` 写进 `goals.json`（测试直接读文件）；新实例仍能认领 |
| 命中决策 → 挂 `ticketId`；没有就下轮再看；没派工 → `skipped` + `reason` | 三条锚点用例；`skipped` 走续排，不无限挂起 |
| 幂等键重放同一结果 | `advance…`：重放带 `duplicate:true`、版本不变 |

## E. 与 lead 裁决的偏差

1. **物化归 E4**：按 lead 2026-11-25 裁决长期保留 `materializeWindows`；非法输入回 `invalid_input` 并点名第几条（原来 `RangeError` 路径已消除，测试与变异都钉住）。
2. **`skipped` / `reason` 是扩展字段**：契约 §9 执行词表没有它们，仅表示「决策明确没派工」，内部触发续排；不投影给页面。
3. **dismiss 不能从 HTTP 视图精确区分**：`decisionView` 不含 `dismissed`，用 `ignore`/`unavailable` 且无 ticket 视为没派工；要精确需改上游视图（只读，不在本轮）。
4. **`pendingTriggers` 不投影**：内部账，页面不暴露触发 ID。
5. **降级可见**：没有 `allowedWindows` 时 `routine` + 一次性 `at`，安排说明与日志写明「一次性检查，不是自主选窗」。
6. **`package.json` 的 `./work` export / `files` 未加**：不在写范围，当前无运行时依赖；请 lead 决定是否补。

## F. 未验证

- 真实派工 → 决策 → ticketId 的活链路（隔离实例历史为空，`decisions` 返回 0 条）。
- 真实 DSH 底层暂停/恢复失败分支（E1 契约测试覆盖；E4 只收 `problems`）。
- 3082 真实面板与 profile 注册（红线，交给 lead/E7）。
