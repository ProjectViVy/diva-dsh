# 个人助手共享接口冻结稿（DV-ASSIST-011）

2026-11-25 · 本文件是 E1–E7 的**共同地形**：方法名、字段名、去重键、路由前缀、状态词表为冻结项；
内部存储形状与新增字段可演进，但**改动冻结项必须回传给 Lead 更新本文件**，不许各单自己改契约。
一路一句话：`dsh-assistant` 插件持有个人助手的领域状态与调度门面，页面、主会话工具、Superagent 执行链都只通过这一层读写。

## 1. 所有权与落点

| 东西 | 归谁 | 说明 |
| --- | --- | --- |
| 调度门面 + 目标 + 悄悄话 + 追溯 | 新插件 `plugins/dsh-assistant/`（宿主半身） | 唯一写入方；原子写 + 单写队列 |
| Daily 的配置、简报、洞察 | `plugins/dsh-daily/`（`job.js`/`briefing-worker.js`/`user-insight.js`） | 既有所有者不动；新增文件由 E2 加 |
| Daily 的宿主路由与右栏页签 | `plugins/dsh-daily/index.js`、`client.js` | **集成人（daily-memory）独占**，其他人只提单 |
| 工单、执行、重试、回执 | Superagent（现有 Ticket/Assignment/Effect/Receipt） | 只调用，不重写；上游改动走根仓 `patches/` 且需 Lead 同意 |
| 洞察记忆、长期偏好 | ActMem / Memory Palace / Laputa | 只读或走既有接口，不直接改库 |

上游三仓（`deepseek-harness/`、`superagent/`、`plugins/surfcore/`）只读。**本 Epic 默认不产生 Superagent 补丁**：
目标和建议存在 `dsh-assistant` 自己的库里，需要执行时**只走一条既有入站路径：本机受信输入**——

```
POST /orchestrator/api/inputs        # 头：x-orchestrator-request: 1（同源）
{ sourceId:'local', layer:'person', human:true,
  dedupeKey:'<id>@<version>#<slotISO>', externalEventId:'<同 dedupeKey>',
  payload:{ text:'<instruction>' }, provenance:{ actor:'assistant', note:'personal-assistant' } }
→ { triggerId, outcome:'stored'|'duplicate' }
```

`triggerId` 由宿主派生（`key('input','local',dedupeKey)`），**这就是我们记录里的 triggerId**，跨重启稳定；
`dedupeKey` 用同一个 slot 键，重复提交由宿主判 `duplicate`（幂等不靠我们自己的账）。
`triggerId` 允许暂缺（`degraded`）；`ticketId` 由 Superagent 自己的 Eval 决定产生，`trace` 允许暂时缺失。

**为什么不用 `context.receive` 直发（2026-11-25 E7 实测，冻结理由）**：`context.receive` 送进
`source:'assistant'` 的 Trigger 在 Policy 里走 `machineGate`——该来源没有登记在 `settings.sources`、actor 不是列名 bot，
于是判 `not_human` → `ignore` → **永远不会有工单**（隔离实例证据：trigger 进了、decision `kind='ignore'`、
`reason:[{code:'not_human'}]`、ticket 0 条）。`local` 是本机受信来源（`kind.trusted === true`），Policy 直接放行，
人与机器的区别由 `human`/`layer` 承担——日程提醒与 Evolution 提交任务走的就是这条同路。
`receive` 只作**兜底**：HTTP 通道不可用时记一次尝试并立刻判 `blocked(dependency_missing:orchestrator)`，不假装派工成功。

## 2. 数据落点

```
$DSH_HOME/assistant/
  schedules.json   # 调度业务记录（业务 ID 是主键）
  goals.json       # 持久目标
  whispers.json    # 主动发现 / 建议 / 能力提案
  config.json      # 本插件自己的配置（不接管 dsh-daily 的简报配置）
```

规矩：一次写 = 读最新 → 改 → 原子 rename；同一文件一个写队列，串行；写前校验 `version`（CAS），冲突返回 `version_conflict` 而不是覆盖。
所有记录带 `id`、`version`、`createdAt`、`updatedAt`。ID 用稳定业务 ID（`sch_…` / `goal_…` / `whisper_…`），**永不复用、永不因改期而变**。

## 3. 宿主服务（`ctx.provide` 名字冻结）

| 服务 | 方法 | 备注 |
| --- | --- | --- |
| `assistantScheduler` | `list(query)`、`upsert(input)`、`pause(cmd)`、`resume(cmd)`、`cancel(cmd)`、`remove(cmd)`、`runNow(cmd)`、`subscribeDue(handler)`、`resolveDue(event)`、`get(id)` | 见 §4 |
| `assistantWork` | `list(query)`、`get(id)`、`upsert(input)`、`pause(cmd)`、`resume(cmd)`、`complete(cmd)`、`advance(cmd)` | 见 §5 |
| `assistantWhisper` | `list(query)`、`get(id)`、`propose(input)`、`accept(cmd)`、`ignore(cmd)` | 见 §6 |
| `assistantTodo` | `list(query)`、`get(id)`、`upsert(input)`、`move(cmd)`、`complete(cmd)`、`dismiss(cmd)`、`remove(cmd)` | 见 §5.1（2026-12-11 追加；工作与生活共用一份库，`domain` 打标） |
| `assistantPersist` | `list(query)`、`get(id)`、`upsert(input)`、`pause(cmd)`、`resume(cmd)`、`close(cmd)` | 见 §5.2（2026-12-11 追加；只存记录，唤醒器阶段四接） |
| `assistantTrace` | `trace(ref)` | 见 §7，只读 |

命令统一形状：`{id, expectedVersion?, idempotencyKey?, ...}`；结果统一形状：
`{ok: true, item?, created?, version?}` 或 `{ok: false, code, message}`，`code ∈ {invalid_input, not_found, version_conflict, adapter_refused, dependency_missing}`。
**不抛异常当控制流**：调用方只按 `ok`/`code` 分支。

## 4. AssistantScheduler（冻结）

```ts
type ScheduleRecord = {
  id: string                  // sch_… 稳定业务 ID
  version: number             // 每次影响时间/状态的变更 +1
  kind: 'reminder' | 'routine' | 'autonomous'
  title: string
  instruction: string         // 到点要做什么
  timeZone: string            // IANA
  rule:
    | { type: 'at'; at: string }                                  // ISO with offset
    | { type: 'every'; seconds: number }                          // ≥ 60
    | { type: 'daily'; time: string }                             // HH:mm:ss
    | { type: 'weekly'; weekdays: number[]; time: string }        // 1=Mon..7=Sun
    | { type: 'cron'; expression: string }
  status: 'active' | 'paused' | 'cancelled' | 'completed'
  goalId?: string             // 关联目标
  nextRunAt?: string          // ISO；paused/cancelled 为空
  adapter: { kind: 'dsh' | 'memory'; scheduleId?: string; sessionId?: string }
                              // 底层映射，切换实现对账用；sessionId 必填于 kind='dsh'（DSH 投递要绑会话）
  lastRun?: { at: string; ticketId?: string; receipt?: string; outcome?: string }
  consumedSlots: string[]     // 最近 N 个已消费槽位（N=20），去重依据
  missedSlot?: string         // 超窗被标错过时记下那个槽位（页面直接显示，不许从 status 猜）
  state?: 'scheduled'|'paused'|'cancelled'|'succeeded'|'missed'  // §9 安排态投影（存储 status 不变，页面优先读这个）
  overdue?: boolean           // active 且 nextRunAt 已过（仍在 missed 窗口内）：显示「已到期，等待投递」
  delivery?: {                // 到点投递的证据，读不到就说读不到，不许假成功
    path: 'dsh'|'assistant'|'fallback'
    status: 'delivered'|'assumed'|'duplicate'|'filtered'|'blocked'
    reason?: string           // 例如 'no_dispatch_subscriber'、'orchestrator_unavailable'
    at: string
    triggerId?: string
  }
  createdAt: string
  updatedAt: string
}
```

**去重键（冻结）**：`slot = `${id}@${version}#${slotISO}``。
到期事件形状（冻结）：`{ id, version, slot, at, scheduleId? }`。
消费方处理完调用 `resolveDue(`${id}@${version}#${slotISO}`)`：把槽位记进 `consumedSlots`、推进 `nextRunAt`、写 `lastRun`。
**旧版本唤醒必须失效**：`version` 与当前记录不一致 → 事件丢弃（回 `{ok:false, code:'version_conflict'}`），不补偿、不照旧执行。

**投递单路径（冻结，E7 真宿主已证）**：
- `kind='reminder'`：**只**由 DSH 原生 schedule 投递（到点把 prompt 投进绑定会话），`delivery.path='dsh'`；本插件的 tick 只做 `observe()` 回执、`resolveDue` 标记与漏投兜底，**不从 assistant 源再发一次**。
- `kind='routine'|'autonomous'`：**不建 DSH schedule**，靠本插件 `tick()` 轮询到期 → 只走 assistant 源派工，`delivery.path='assistant'`。代价：到期精度 = `pollMs`（5–30s），写进 README 与页面说明，不装作秒级。
- 两种都只允许一条通知/派工路径；重复槽位回 `duplicate`，`delivery.status='duplicate'`，不再下发。

- `list(query)`：`{status?, kind?, goalId?, dueBefore?, limit?}` → `{items: ScheduleRecord[]}`，按 `nextRunAt` 升序（空值在后）。
- `upsert(input)`：有 `id` 且存在 = 更新（`expectedVersion` 必填，变了就 `version_conflict`）；无 `id` = 新建。**改期也走 upsert**：写新 `rule`，`version+1`，旧底层任务删除/替换。
- `pause`：`status='paused'`、清 `nextRunAt`、删底层 DSH 任务（若存在）、保留记录与映射（`adapter.scheduleId` 置空但留痕）。
- `resume`：必须给 `at` 或可重算的 `nextRunAt`；重建底层任务、`version+1`、`status='active'`。
- `cancel`：`status='cancelled'`，删底层任务，保留记录供追溯。
- `remove(cmd)`：先卸底层任务，再把记录从库里摘掉（**不留档**，owner 2026-11-27 追加）；已经不在是幂等成功 `{ok:true, deleted:false}`；底层卸不掉就不删记录。
- `runNow(cmd)`（owner 2026-12-09 追加）：把**当前** `nextRunAt` 那一个槽位立刻派工一次。只做校验并返回 `{item, event}`，**不写盘**；结算仍由派工器调 `resolveDue`（所以「手动跑」与「到点跑」是一条路）。条件：`status='active'`、`kind≠reminder`、`nextRunAt` 存在、`expectedVersion` 对得上，否则回冻结错误码。一次性安排结算为 `completed`；周期安排的下一次按规则从此刻重算（原本未到的那次仍在原地，会照常再跑）。
- `subscribeDue(handler)`：返回 `unsubscribe`。**错过槽位**：超过 `missedWindowHours`（默认 24）的错过槽位只标 `missed` 不进事件；窗口内最多补发**最近一个**，不连发。
- 换实现：`adapter.kind='memory'` 的假适配器必须与 DSH 适配器跑同一组契约测试（`tests/assistant-contract.test.mjs`），证明调用方只依赖本契约。

## 5. assistantWork（目标，冻结字段）

```ts
type GoalRecord = {
  id: string                  // goal_…
  version: number
  statement: string           // 用户原话，不改写
  successCriteria: string[]   // 至少一条才算「可完成」
  dueAt?: string
  allowedWindows?: Array<{ days: number[]; startTime: string; endTime: string; timeZone: string }>
  estimateMinutes?: number
  progress: Array<{ at: string; note: string; ticketId?: string; artifactRef?: string }>
  status: 'active' | 'paused' | 'done' | 'blocked'
  blockedReason?: string
  nextCheckAt?: string
  lastRun?: { at: string; ticketId?: string; outcome?: string }
  scheduleIds: string[]       // 该目标下的安排，改期时只动这些
  createdAt: string
  updatedAt: string
}
```

规矩：**成功条件未满足不得置 `done`**；一次执行结束只 `advance(progress)`，是否完成由 `complete(cmd)` 显式判定（可带 `satisfied: string[]` 逐条勾）。
跨会话与重启续办：只要记录在盘上且 `status='active'`，重启后自动恢复（不依赖会话内 goal）。

## 5.1 待办 TodoRecord（2026-12-11 追加，DV-LIFE-001）

```ts
type TodoRecord = {
  id: string                    // todo_… 稳定业务 ID
  version: number
  domain: 'work' | 'life'       // 域标签：决定去工作页还是生活页（两边同一份库）
  goalId?: string               // 归属目标；work 域必填，life 域可空（空 = 归入「其他想法」）
  title: string
  note: string                  // 空串表示没有备注
  lane: 'attention' | 'approval' | 'agent'   // 档位：attention/approval 进 Today，agent 不进
  priority: 'high' | 'normal' | 'low'
  status: 'open' | 'doing' | 'done' | 'dismissed'
  column?: string               // 工作看板列 id（col_…）；生活侧不填
  dueAt?: string                // 带显式偏移的 ISO 时刻
  remindScheduleId?: string     // 阶段一 B：到期提醒绑定的 sch_…
  reminderBlocked?: string      // 绑不到主会话时的原因，页面照实说，不假装会响
  source: { kind: 'user' | 'persist' | 'agent'; ref?: string }
  createdAt: string
  updatedAt: string
}
```

规矩（每条都有测试）：

- **完成与搁置只改状态**：`complete` → `done`、`dismiss` → `dismissed`，记录不删；Today 点掉的只是「要你办」这一层，档案仍在库里。重复同态是幂等成功，不 `+version`。
- **归属不可改**：`domain` / `goalId` 是身份，更新补丁里出现即拒；要换归属就新建一条。
- **状态只走动作**：`move`（工作看板挪列，可带 `open/doing/done`）、`complete`、`dismiss`；更新补丁不许写 `status`，否则完成守卫会被绕过。
- **并发不覆盖**：带 `expectedVersion` 且对不上回 `version_conflict`。
- **不存游离的工作条目**：`domain='work'` 必须给 `goalId`；生活侧留空是合法的，页面把它归到「其他想法」这个视图兜底分组（不占一个假目标）。

落点 `$DSH_HOME/assistant/todos.json`（与 `goals.json` / `schedules.json` 同目录、同一套原子写 + 单写队列）。
`GET /dsh-assistant/api/todos` 支持 `domain`、`goalId`、`lane`（逗号分隔）、`status`（逗号分隔）、`limit`；
`POST` 信封 `{action, id?, expectedVersion?, input?}`，动作 `add|update|move|complete|dismiss|remove|list`。

## 5.2 持久化 PersistRecord（2026-12-11 追加，DV-LIFE-002）

```ts
type PersistRecord = {
  id: string                    // persist_… 稳定业务 ID
  version: number
  domain: 'work' | 'life'
  goalId?: string               // work 域必填；life 域可空（空 = 归入「其他想法」视图分组）
  title: string
  instruction: string           // ≤2000：到点要它做什么
  policy: { include?: string[]; exclude?: string[]; decide?: string }   // 看什么 / 不看什么 / 什么算重要
  cadence: { minHours: number; maxHours: number }   // 下次该排多远的上下界
  nextWakeAt?: string           // 它自己排的下次唤醒；本阶段只是意向，不真唤醒
  scheduleId?: string           // 阶段四：绑定的 autonomous 安排
  lastRun?: { at: string; outcome: string; summary?: string }
  history: Array<{ at: string; outcome: string; produced?: object }>
  status: 'active' | 'paused' | 'closed'
  createdAt: string
  updatedAt: string
}
```

规矩：

- **归属不可改**：`domain` / `goalId` 只在新建立时定；补丁里出现即拒。
- **状态只走动作**：`pause` / `resume` / `close`；`closed` 是终态，要重新开始请新建一条。
- **本阶段不排期**：服务不建任何定时，`nextWakeAt` 只是它自己写的意向；页面按有没有值显示「未排期」，不写「下次会自己醒」。唤醒器在阶段四接上（届时 `scheduleId` 才有值）。
- **节奏有边界**：`1 ≤ minHours ≤ maxHours ≤ 720`（整数小时），缺省 12–168。

落点 `$DSH_HOME/assistant/persists.json`（与 goals / todos / schedules 同目录）。
`GET /dsh-assistant/api/persists` 支持 `domain`、`goalId`、`status`（逗号分隔）、`limit`；
`POST` 信封同上，动作 `add|update|pause|resume|close|list`。

## 6. assistantWhisper（悄悄话，冻结字段）

```ts
type WhisperRecord = {
  id: string                  // whisper_…
  version: number
  kind: 'finding' | 'suggestion' | 'capability'
  evidence: Array<{ sourceType: 'gmail'|'calendar'|'goal'|'schedule'|'ticket'|'user'; ref: string; at?: string; quote?: string }>
  title: string
  body: string
  action?: { kind: 'create_ticket' | 'create_goal' | 'create_schedule' | 'propose_capability'; payload?: object }
  status: 'new' | 'accepted' | 'ignored' | 'blocked'
  blockedReason?: string      // 外部依赖未满足时的具体原因，必填于 status='blocked'
  dedupeKey: string           // 同一事实的合并键（来源 + 对象 + 事实版本）
  ticketId?: string
  candidateId?: string        // Evolution 候选
  createdAt: string
  updatedAt: string
  decidedAt?: string
}
```

- `propose`：同 `dedupeKey` 且已有 `new`/`accepted` 记录 → 合并证据、不新增条目。
- `accept({id, idempotencyKey})`：**先持久登记幂等键再派工**；重复调用（含崩溃重放、双击）返回**同一个** `ticketId`/`candidateId`，`duplicate: true`。
- `ignore({id, idempotencyKey, scope:'once'|'always', reason?})`：`always` 时按 `dedupeKey` 抑制后续同类；`once` 只影响这一条。
- 证据必须来自真实来源；没证据不许 `propose`（`invalid_input`）。

## 7. assistantTrace（只读投影）

`trace({type:'goal'|'schedule'|'whisper'|'ticket', id})` →
`{node, upstream: Ref[], downstream: Ref[], missing: string[], degraded: boolean}`，`Ref = {type, id, label, at?, state?}`。
**五个键在任何成功响应里都必须存在**（数组可为空），缺一个按失败算。
`Ref.type` 词表（冻结）：`goal`、`schedule`、`whisper`、`ticket`、`decision`、`trigger`、`assignment`、`receipt`、`artifact`、`source`、`effect`、`outbox`；词表外的值原样透传，页面不猜。
`missing` 用段名（如 `'ticket'`、`'decision'`、`'work'`）。
规矩：查询**不写盘**；缺引用（老记录、已删工单）进 `missing` 并 `degraded: true`，**仍返回可读的已有字段**，不抛错、不空白。
工单/回执状态从现有入口现读；读不到就是 `state:'unknown'`，不猜。
恢复操作复用既有面板接口（`POST /orchestrator/api/tickets/:id/retry|stop`，成功形状 `{retried:true}`/`{stopped:true}`，失败带 `code`，例如 `notRetryable`），不新造第二套。

## 8. 路由与页面（前缀冻结）

```
/dsh-assistant/api/state           GET    一次读全量投影（schedules/goals/whispers/来源状态）
/dsh-assistant/api/schedules       GET / POST(upsert|pause|resume|cancel|remove|runNow)
/dsh-assistant/api/goals           GET / POST(upsert|pause|resume|complete|advance)
/dsh-assistant/api/whispers        GET / POST(accept|ignore|propose)
/dsh-assistant/api/todos           GET / POST(add|update|move|complete|dismiss|remove|list)
/dsh-assistant/api/persists        GET / POST(add|update|pause|resume|close|list)
/dsh-assistant/api/trace?type&id   GET
```

与 `dsh-daily` 同款护栏：只认本机 host、非 GET 要求同源、过 `connection.requestRejection`；POST 体上限 64 KB。

**POST 信封（冻结）**：`/schedules` 与 `/goals` 用 `{action, id?, expectedVersion?, at?, input?}`：
`{"action":"upsert","input":{…}}` / `{"action":"pause"|"resume"|"cancel"|"remove"|"runNow","id":"sch_…","expectedVersion":3,"at?":"ISO"}`；
目标额外允许顶层 `{satisfied?: string[], note?: string}`（`complete` 必带 `satisfied` 覆盖全部成功条件，`advance` 带 `note`）。
`/whispers` 用 `{"action":"accept"|"ignore"|"propose","id":"whisper_…","idempotencyKey":"…","scope?":"once"|"always"}`。
响应就是服务结果本身（`{ok,…}`）加对应 HTTP 状态码（400/404/409/502/503 由 `code` 决定）。
**`runNow` 的响应（owner 2026-12-09 追加）**：路由把事件交给派工器、等队列排空后重读记录再回包——`200 {ok:true, item}` 里的 `item` 是**结算之后**的投影（带 `lastRun`/`delivery`），不是「已提交」的猜测；版本没变（被别的改动抢先）回 `409 version_conflict`。

**GET 响应形状（冻结）**：`/state` → `{ok:true, adapter:'dsh'|'memory'|'none', schedules:[ScheduleRecord], goals:[GoalRecord], whispers:[WhisperRecord], todos:[TodoRecord], persists:[PersistRecord], problems?:[]}`（`todos` 与 `persists` 为 2026-12-11 追加，只加键不改旧键）；
`/schedules` → `{ok:true, items:[ScheduleRecord]}`；`/goals` → `{ok:true, goals:[GoalRecord]}`；`/whispers` → `{ok:true, whispers:[WhisperRecord]}`；
`/trace` → 服务结果（§7 五键必在）再叠 `subject?`、`delivery?`（schedule 入口）、`chain{source?,decision?,ticket?,retries[],receipts[],artifacts[]}`、`recover[]`（既有面板操作的路径描述）、`upstream`（面板可达性自检）；不带 `type/id` = 自检。
**契约不符（缺数组/缺 §7 五键/非对象）在页面层按失败算，不按空算**。

页面归属（`client.js` 内的页签/容器由集成人接）：**工作**（每个目标一块看板 + 目标详情；看板数据在 `$DSH_HOME/daily/boards/<goalId>.json`，不进 `GoalRecord`，由 dsh-daily 自己的 `/boards` 路由读写，主会话另可经 `daily_board` 工具按动作改同一份数据）、**任务**（固定时间/状态/操作）、**悄悄话**（固定消息流与操作；**2026-12-10 起挂在「个人助手」面板**——工作/任务在「日常」右栏，悄悄话在 `VIVY工具 › 个人助手` 的总览与「了解用户」之间，日常的悄悄话页签只留一句指路）、**追溯**（从任意一条打开；悄悄话的追溯在「个人助手」面板里）。
按钮的可用性读 §9 状态映射；页面**不缓存结果当真相**，每次打开重读。

## 9. 状态词表与动作映射（E1 用真实样本填满，词表先冻结）

**两套词分开用，不许混**：

1. **执行态**（Ticket/Assignment/Effect/Receipt 的投影，用在执行记录、回执、追溯上）：
   `waiting`（等外部）、`running`（执行中）、`succeeded`、`failed_retryable`、`failed_terminal`。
   每行必须给：判定依据（哪些字段）、允许动作、回执/成果引用取哪里。
2. **安排态**（`ScheduleRecord.status` 的投影，用在任务页/工作页的安排行上）：
   `scheduled`（active 且有 nextRunAt）、`paused`、`cancelled`、`succeeded`（一次性已执行完 → 记录的 completed）、`missed`（错过窗口已标记）。

动作矩阵（冻结；`remove`（2026-11-27）与 `run`（2026-12-09）是 owner 追加的页入口，其余保持冻结）：

| 安排态 | 允许动作 |
| --- | --- |
| scheduled | run（仅 `kind∈{routine,autonomous}`；`reminder` 走原生投递，不给）、pause、cancel、reschedule（仅 `rule.type==='at'`）、remove |
| paused | resume、cancel、remove |
| missed | run（仅 `kind∈{routine,autonomous}`）、remove |
| cancelled / succeeded / unknown | remove |

**安排态派生规则（冻结，调度层自己投影，不许让页面猜）**：存储态只有 `active|paused|cancelled|completed`；
`active` 且 `nextRunAt>now` → `scheduled`；`active` 且 `nextRunAt<=now`（仍在 missed 窗口内）→ `scheduled` + `overdue:true`（页面显示「已到期，等待投递」，**不要用 `running`**）；`paused`→`paused`；`cancelled`→`cancelled`；`completed`→`succeeded`。
**`missed` 只在「没有未来槽位、且曾超窗」时出**：一条周期安排错过一个旧槽位但仍有未来 `nextRunAt`，仍是 `scheduled`（照常可暂停/取消），另起一行显示 `missedSlot`，不把还活着的安排锁成只读。
`running` / `waiting` / `failed_*` 只属于**执行态**，由 E4/E5 按真实 ticket 状态回填；调度层不出这些词，也不猜。

**悄悄话动作矩阵（冻结）**：`new` → accept / ignore(once) / ignore(always)；`blocked` → ignore(once) / ignore(always)（依赖没满足，接受不产生动作，所以不给接受）；`accepted` / `ignored` → 无（只读，追溯另开）。
`/api/whispers` 的 GET 由宿主按 `createdAt` 倒序返回（最新在前），页面不重排。

允许动作词表：`open_source`、`inspect`、`retry`、`run`、`reschedule`、`pause`、`resume`、`cancel`、`remove`、`accept`、`ignore`。
`run` 只对走派工链的安排有意义（`reminder` 只由 DSH 原生投递，页面不摆这个键）；不支持的动作不渲染，不摆点了没用的按钮。

## 10. 验收挂钩（E7）

- 场景 1：交办 → `goal_…` + `sch_…` 出现；改期后 `version+1`，重放旧 `slot` 被丢弃；未满足条件时 `goal` 仍 `active` 且生成了下一次安排。
- 场景 2：邮件 → `whisper_…`（带 evidence）；`ignore(scope:'always')` 后同 `dedupeKey` 不再出现；两次 `accept` 同一 `idempotencyKey` 只有一张工单；能力缺口有 `candidateId`。
- 场景 3：纠正观察 → 下一次简报按纠正后的兴趣选题；单来源失败仍在 warnings，其余结果可读。
