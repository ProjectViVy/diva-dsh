# E7 派工闭环：验证记录

命令均在本仓库根目录执行；隔离实例端口 **3098**，全程未动 3082（3082 是主人的真宿主）。

## 1. 单元 / 契约测试

```
node --test tests/assistant-*.test.mjs
ℹ tests 117
ℹ pass 117
ℹ fail 0
```

分项（逐文件跑，同样全绿）：

| 文件 | tests | pass | fail |
| --- | --- | --- | --- |
| `assistant-contract.test.mjs` | 26 | 26 | 0 |
| `assistant-scheduler.test.mjs` | 14 | 14 | 0 |
| `assistant-task.test.mjs` | 21 | 21 | 0 |
| `assistant-trace.test.mjs` | 13 | 13 | 0 |
| `assistant-whisper.test.mjs` | 19 | 19 | 0 |
| `assistant-work.test.mjs` | 24 | 24 | 0 |

本轮新增/改动的用例：

- `assistant-whisper`：`派工：accept 走本机受信输入（dispatch），triggerId 用宿主返回的那个；receive 只在通道不可用时兜底`、`派工：dispatch 报通道不可用且还有 receive 时才兜底；宿主 400 不兜底、如实 blocked`。第一条把 `receive` 写成 `throw`，**一旦悄悄话回退到旧路径就立刻红**——这正是那个静默回退 bug 的回归闸。
- `assistant-trace`：`五键在任何成功响应里都在`（schedule / 降级 / ticket / whisper / 无服务五种响应逐个查 `node/upstream/downstream/missing/degraded` 是自有键，且 `missing` 每项都是 Ref）、`id 不按格式拒`（宿主对非 `whisper_` 前缀的 id 报 400 时，追溯回落到 `service.list`，真找不到才 `not_found`）。
- `assistant-task`：请求体逐字段断言（`subjectId/local/person/human:true/provenance`）、400×3 → `adapter_refused:<原始码>` 且保留原始 message、无端口 / 无 subject / 端口不通 → `dependency_missing` + `orchestrator_unavailable`。

## 2. 隔离实例验证（两条路各起一次）

产物：`.artifacts/assist-epic/e7-dispatch-{whisper,goal}.json`；合并清单 `.artifacts/assist-epic/e7-dispatch-inputs.json`（`verdict=pass`，11 项自检全 `true`）。
脚本：`scripts/assist-e7-inputs.mjs --focus=whisper|goal [--fresh]`；起停复用 `scripts/lib/isolated-host.mjs`（隔离 home、独立 profile，连 `node_modules` 一起复制、junction 重建）。

### 2.1 悄悄话 accept → 工单

| 项 | 值 |
| --- | --- |
| accept 响应 | HTTP 200，`item.status='accepted'` |
| 记录里的宿主 triggerId | `1a1e143eb3c21be2509866b3e670d2a8` |
| decision | `86a31ef6b5ef6a987b29de595e5b7ad1`，`kind='accept'` |
| 工单 | `14713d614ceff90440f836518a4e7a4d`，**12.1 秒**出单 |
| 工单总数 | 0 → 1 |
| 重放（同幂等键再 accept） | `duplicate:true`，工单数仍 1 |
| 同 dedupeKey 直打 inputs ×2 | 两次都 `{triggerId:'1a1e143e…', outcome:'duplicate'}`（宿主自己的幂等说了算） |
| 追溯 | `node=whisper:whisper_e17f831921ab`；`upstream=['source:gmail:thread:e7-inputs-1']`；`downstream=['ticket:14713d61…', …]`；`missing=['decision']`、`degraded:true`（悄悄话只锚了 ticketId，decision 段缺，如实给） |

自检 6/6：`acceptHasTriggerId, ticketCreated, replayDidNotAddTicket, hostJudgedDuplicate, traceFiveKeys, traceDownstreamHasTicket`。

### 2.2 目标到点派工 → 工单

| 项 | 值 |
| --- | --- |
| 安排 | `sch_6d7de3beba6a`（`kind:'routine'`，`goalId=goal_a05cb493ef07`，`at=+15s`） |
| 派工回执 | `path='assistant'`、`status='delivered'`、`triggerId=1f8e243be029894d902b23af68cd21d9`、`dedupeKey=sch_6d7de3beba6a@1#2026-11-25T02:30:14.321Z` |
| decision | `8a9be1ee9bb34bdaaff0ad3da783c206`，`kind='accept'` |
| 工单 | `a9d02c3b162d02cf7484862e1cb63cb9`，**12.3 秒**出单 |
| 追溯 | `node=goal:goal_a05cb493ef07`；`upstream=['schedule:sch_6d7de3beba6a','trigger:1f8e243b…']`；`downstream=['decision:8a9be1ee…','ticket:a9d02c3b…','assignment:fd188d99…']`；`missing=['source','effect','outbox']`、`degraded:true` |

自检 5/5：`dispatchUsedHostTriggerId, ticketCreated, traceFiveKeys, traceDownstreamHasTicket, traceUpstreamHasTrigger`。

### 2.3 为什么分两次跑

实测宿主**一趟 Eval pass 只评一条 trigger**。两条塞进同一次运行时（run7 / run8）：

- run7：悄悄话成、目标那条只有一条 `ignore` 决策；
- run8：目标成、悄悄话那条到关闭实例都没有决策行。

两种顺序互为正反，说明是 Eval 的调度节奏，不是派工通道问题。因此两条路各起一次实例单独验，证据分别落盘后合并；没有为了「一次跑绿」放宽任何断言。

（顺带记录一个反例，防止后人误读：Eval 是 LLM 判断，同样的话在早期 run3 / run4 被判过 `ignore`——理由分别是「材料不在本工作区」「已直接用日程工具办好，无需工单」。所以验收样本必须写成能落到本仓库文件的具体指令，否则拿到的是「内容不够可执行」而不是「通道失败」。）

## 3. 兜底路径（不出实例也能看）

- 通道不可用：`delivery.path='fallback' / status='blocked' / reason='orchestrator_unavailable'`，且 `blocked(dependency_missing:orchestrator)`；测试 `本机受信输入通道缺席时记 fallback/blocked` 覆盖。
- 宿主 400：`delivery.reason` 保留宿主的原始码（如 `adapter_refused:source_not_trusted`），页面看得出是哪一条被拒；悄悄话侧同样把原始码写进 `blockedReason`。

## 4. 未验证（留给主人窗口）

- 真宿主（3082）上的派工落单：本轮只在隔离实例上验，**没有在真宿主跑过**。
- 真模型简报（`POST /dsh-daily/api/run {kind:'digest'}` → `/today` 的 `digestStats` / `basis`）。
- 真宿主「目标→安排→工单→追溯」整链。
