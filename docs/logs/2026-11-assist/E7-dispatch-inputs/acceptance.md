# E7 派工闭环：验收要点

验收对象：`task-19`。证据：`.artifacts/assist-epic/e7-dispatch-inputs.json`（`verdict=pass`）+ 两份原始清单 `e7-dispatch-whisper.json` / `e7-dispatch-goal.json`。

## 一、通道（契约 §1）

- 派工只走 `POST /orchestrator/api/inputs`，请求体 `{subjectId, sourceId:'local', layer:'person', human:true, dedupeKey, externalEventId, payload:{text}, provenance:{actor:'assistant', note}}`，头 `x-orchestrator-request: 1`。验收看：隔离实例里宿主返回了 32 位十六进制 triggerId（`1a1e143e…`、`1f8e243b…`），我方记录与回执里用的就是这两个值。
- `duplicate` 不重派：同幂等键再 accept → `duplicate:true` 且工单数不变；同 dedupeKey 直打 inputs 两次 → 两次都 `outcome:'duplicate'`，`triggerId` 不变。
- 兜底不伪装：通道不可用 → `path='fallback' / status='blocked' / reason='orchestrator_unavailable'`；宿主 400 → `adapter_refused:<原始码>` 原样带回。

## 二、闭环（真的落工单）

| 路径 | 触发 | 决策 | 工单 | 用时 |
| --- | --- | --- | --- | --- |
| 悄悄话 accept | `1a1e143eb3c21be2509866b3e670d2a8` | `accept`（`86a31ef6…`） | `14713d614ceff90440f836518a4e7a4d` | **12.1 s** |
| 目标到点派工 | `1f8e243be029894d902b23af68cd21d9` | `accept`（`8a9be1ee…`） | `a9d02c3b162d02cf7484862e1cb63cb9` | **12.3 s** |

工单数：悄悄话那条 0→1，重放后仍 1；两条路各 1 张，不是同一张。

## 三、追溯（契约 §7）

- 五键 `node / upstream / downstream / missing / degraded` 在两种响应里都是自有键（另有 `ok/subject/chain/type/id/missingSegments/panel`，不冲突）。
- 悄悄话：`downstream` 含 `ticket:14713d61…`；`missing=['decision']`、`degraded:true` 如实（悄悄话记录只锚了 ticketId）。
- 目标：`upstream` 含 `trigger:1f8e243b…`（就是派工拿到的那个），`downstream` 含 `decision:8a9be1ee…`、`ticket:a9d02c3b…`、`assignment:fd188d99…`；`effect` / `outbox` 永久不可读，进 `missing` 但不因此把整条链标成「坏了」。

## 四、测试

`node --test tests/assistant-*.test.mjs` → **117 / 117 通过**，分项见 `verification.md`。

本轮最关键的一条：悄悄话那条「有 dispatch 时 receive 必须抛错」的用例——它证明的是**主路径真的被走到**，而不只是「accept 返回 200」。这个 bug（`createAssistantWhisper` 没传 `dispatch`）在修复前会让用例直接红。

## 五、已知限制（不是本轮能修的）

1. **宿主一趟 Eval pass 只评一条 trigger**：两条派工同时排队时，另一条可能长时间没有决策行（run7 悄悄话成、目标 `ignore`；run8 正好相反）。这是宿主调度节奏，我方没有绕，也没有伪造决策。
2. **`GET /orchestrator/api/tickets` 在 Eval 忙时偶发返回空 `items`**：早期版本据此报过「工单 0 张」的假结论；现在非 200 直接抛错，不再把失败当空列表。判「有没有落单」以 decision 行带出的 `ticketId` + 工单详情页为准。
3. **Eval 是 LLM 判断**：同样一句话可能被判 `ignore`（「材料不在本工作区」「已直接用日程工具办好」）。验收样本必须写成能落到本仓库文件的具体指令；否则看到的是「内容不够可执行」，不是通道失败。
4. **真宿主未跑**：本轮只在隔离实例（3098）验证；3082 是主人的窗口，留给主会话一次性验完。

## 六、结论

本机侧派工闭环成立：dispatch → 宿主受信输入 → Eval → decision `accept` → 工单，且去重由宿主承担、追溯可用宿主 triggerId 反查。**真宿主上的同一结论待主人窗口验证。**
