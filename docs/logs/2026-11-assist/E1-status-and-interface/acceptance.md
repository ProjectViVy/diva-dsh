# 验收对照（DV-ASSIST-009 / E1）

三项交付：**A 取证**、**B 接口**、**C 可替换证明**。每项都给出可复核的证据位置与命令。

## A. 取证：状态 → 恢复动作 → 回执/Effect

真实状态库 `.artifacts/dsh-home/state/superagent-local/orchestrator.sqlite`（**只读** select，未写库）：

```
trigger 9 · decision 5 · disposition 9 · thread 3 · context_snapshot 3
ticket 1 · effect 0 · outbox 0
decision.kind: "accept"=1  "ignore"=4        decision.strength: "explicit"=1  "inferred"=4
```

| 状态（契约 §9 词） | 支持的恢复动作 | 回执 / Effect 映射 | 证据等级 |
| --- | --- | --- | --- |
| `succeeded` | `open_source`、`inspect` | 回执落在 assignment：`startedAt`、`deliveredAt`、`report.state='ready'`；输入侧 `inputs[].readAt` + `inputs[].deliveredTo`（=assignment id）。**effect 0 行**，这条链上没有 Effect/outbox 记录。 | **(a) 真实历史只读**：ticket `c0674ee29a6bff721e5989ed8f556710`，`ended={at:2026-11-12T19:22:51.874Z,by:'executor',outcome:'completed'}`，assignment `572dff139983faf5edc5feeda75f0584`，decision `daba0c3f19944f313250908690e50493`（accept，reason `explicitRouted`，strength explicit） |
| `waiting` | `inspect`、`open_source`、`cancel`（人不跟进就一直 `idle`，没有自动重试） | 没有投递回执（尚未 `delivered`） | **(c) 源码可证**：`src/core/stage.ts:9-21`（`report==='waiting'` → `{stage:'idle'}`）、`src/core/model.ts:349`（`waitsForPerson` 只认 `blocked`/`failed`）；**(b) 夹具造件**：`.artifacts/assist-epic/e1-fixtures/waiting.json`；真实历史 **0 条** |
| `failed_retryable` | `retry`、`reschedule`、`cancel` | `effect` 行上的 `attempts` / `error` / `due` / `last_attempt_at` / `state`；退避 `[2000, 60000]` ms；`FAILURES_BEFORE_ERROR = 3` 次后才升级为错误；重试成功才写回执 | **(c) 源码可证**：`src/app/effects.ts:7`（`FAILURES_BEFORE_ERROR = 3`）、`effects.ts:70`（`retry = [2000, 60_000]`）、`src/core/stage.ts:24-26`（`canRetry` = 未结束且「等人」或有投递失败）；**(b) 夹具造件**：`.artifacts/assist-epic/e1-fixtures/failed-retry.json`（effect 表真实 0 行，只能造件） |

**为什么「失败重试」只能是造件**：真实库里 `effect` 与 `outbox` 都是 0 行 —— 这台机器上从未有 Effect 排队或投递回执落库。这一点必须说清，不能拿源码推断冒充真实样本。

样本（真实历史）的链条：`trigger b12bd350… → decision daba0c3f… (accept/explicit) → ticket c0674ee2… → assignment 572dff13… → report ready + deliveredAt`。注意真实数据里 **origin.triggerId 与 ticket.inputs 的 trigger 不同**（`b12bd350…` vs `0f932390…`），这是本轮之外已记录的既有缺陷，不是 E1 引入的。

## B. 接口（`assistantScheduler`）

| 方法 | 语义 | 覆盖用例 |
| --- | --- | --- |
| `list(query)` | `{status?,kind?,goalId?,dueBefore?,limit?}` → `{ok,items}`，`nextRunAt` 升序、空值在后 | 两适配器「list/get 的过滤与排序」 |
| `get(id)` | 单条，缺失 `not_found` | 同上 |
| `upsert(input)` | 无 `id` 建、有 `id` 改（必带 `expectedVersion`）；改期换底层任务、`version+1`、业务 ID 不变 | 「新建…业务 ID」「改期升版本…」 |
| `pause` / `resume` / `cancel` | 见 summary 的 deviation 段 | 「pause 删底层任务…」「已过期的 at 规则不能恢复…」「cancel 保留记录…」 |
| `subscribeDue` / `resolveDue(slot)` | 事件形状 `{id,version,slot,at,scheduleId?}`，槽位键 `id@version#slotISO`；重放/旧版本一律 `version_conflict` | 「到点事件形状固定，消费后推进并去重」 |
| `tick()` / `start()` / `stop()` | 轮询投影；全进程 `unref()`，卸载可清 | 「轮询：定时器 unref…」「错过窗口…」 |

错误码只用契约 §5 的五个：`invalid_input` / `not_found` / `version_conflict` / `adapter_refused` / `dependency_missing`。命令**不抛异常**（`dependency_missing` 承接存储或底层服务不可用）。路由信封保持 E3b 已冻结的 `{action,id?,expectedVersion?,at?,input?}`，额外只多一个 `resolveDue` 用的 `slot`；前缀 `/dsh-assistant/api` 未动。

## C. 可替换证明

同一份契约测试 `tests/assistant-contract.test.mjs` 跑两遍：

- **memory 适配器**：纯内存，不落任何底层任务（也是无 `schedule` 服务时的降级档）。
- **dsh 适配器**：底下是照 DSH `ScheduleService` 服务面写的测试替身（`create` / `delete` / `catalog`，含 session 绑定校验与「底层自己推进下一次」的模拟）。

两遍断言**逐条相同**（26 项），说明调用方（页面、主会话工具、测试）看不出实现差别。另有隔离实例用**真 DSH 宿主**跑通同一套门面（端口 3091，见 verification §4），证明不是只有替身能过。

契约测试里专门守住三条关键语义：
1. 改期后旧槽位 `version_conflict`、记录不被改动（不是补偿执行）；
2. 同一槽位在 `resolveDue` 之前不重复发事件；
3. 消费后优先采用底层调度器给的 `scheduledAt`（`fake.fire` 把 DSH 的下一跳改成 +2h，断言取的是它）。

## D. 发现的契约出入（交付给 lead 定，未擅自改契约）

1. **状态词表**：契约 §9 给了 8 个状态（`scheduled|waiting|running|succeeded|failed_retryable|failed_terminal|cancelled|missed`），但**没有 `paused`**；而我的存储状态是 `active|paused|completed|cancelled`（`paused` 是 `pause` 命令的直接结果，绕不开）。
   建议：存储保留 4 个内部状态，投影里加一个派生的展示状态，按 §9 词表输出（`active+未来时刻→scheduled`、`active+已到期未消费→running`、`completed→succeeded`、超窗→`missed`、派工失败→`failed_retryable`/`failed_terminal`、`cancelled→cancelled`），并把 `paused` 补进 §9。需要 lead 确认后再动投影字段（E3 页面要读）。
2. **`waiting` 的归属**：§9 的 `waiting` 在执行链里指 `report.state='waiting'`（`stage.ts` 归为 `idle`），而我这一层的记录不会自己进入 `waiting` —— 它要靠 E4/E5（目标/派工）回填。E3 若要在页面显示 `waiting`，需要先把派工状态落到记录上；E1 不擅自加字段。
3. **`adapter.sessionId`** 已在契约 §4 补齐（我已经按"缺失即 `invalid_input`"实现）。

## 结论

A/B/C 三项按上面证据成立；D 里两条是语义层面的出入，**建议 lead 定完 §9 再让 E3 读投影**，否则页面会拿到与契约不一致的状态词。
