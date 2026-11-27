# E7 派工闭环：交付摘要

**归属**：host-orchestration（宿主侧派工与追溯）｜任务：task-19（P0 闭环缺口）
**范围**：把「目标到期 / 悄悄话 accept」的派工从 `context.receive` 改成本机受信输入 `POST /orchestrator/api/inputs`，让它们真的在 Superagent 里落下工单；追溯与去重跟着换成宿主的 triggerId。

## 为什么改

E7 场景 2b（`.artifacts/assist-epic/e7-scenario2b.json` 第 6c 段）实测：派工走 `context.receive` 时，Trigger 的 `source:'assistant'` 在 Policy 的 `machineGate` 里被判 `not_human` → decision `kind:'ignore'` → **trigger 1 条、工单 0 条**。也就是说之前「派工成功」只是我方回执成功，宿主那边什么都没发生。

契约 §1 已改成：派工只走本机受信输入（`local` 是 `trusted:true` 的既有来源，日程与 Evolution 都走它），human / machine 的区分由 `human` 与 `layer` 承担，而不是由来源字符串承担。

## 改了什么

1. **`plugins/dsh-assistant/dispatch/inputs.js`（新）**：本机受信输入客户端。
   - 请求体按契约 `{subjectId, sourceId:'local', layer:'person', human:true, dedupeKey, externalEventId, payload:{text}, provenance:{actor:'assistant', note}}`，头 `x-orchestrator-request: 1`。
   - `subjectId` 必填，取自 `GET /orchestrator/api/subject`（`payload.subjectId ?? payload.binding.subjectId`），拿不到就不发半条请求。
   - 失败分类：400 的 `source_not_trusted` / `subject_mismatch` / `invalid` → 我方 `adapter_refused`（原始码保留）；连不上或 5xx → `dependency_missing` / `orchestrator_unavailable`。
2. **`plugins/dsh-assistant/dispatch/index.js`**：主路径改用上面的客户端；`triggerId` **一律用宿主返回的那个**（不再自造 `assistant:<slot>`）；`outcome:'duplicate'` → `delivery.status='duplicate'`，不重派；失败 → `path='fallback' / status='blocked' / reason=…`，不假装成功。
3. **`whisper/`**：`dispatch` 成为主路径，`context.receive` 降为旧装配兜底；悄悄话记录里存宿主 triggerId。
4. **`work/goals.js`**：reconcile 从 `delivery.triggerId` 取触发 ID（契约变了之后自造 ID 已经不存在）。
5. **`trace/`**：`trigger` 引用用宿主 triggerId，`upstream` 能按它查到 decision / ticket。

## 最重要的发现：悄悄话一直在悄悄走旧 receive

改完之后隔离实例里「accept 成功、工单 0 张」仍然复现，而工单号又确实是从宿主拿的——追下去发现：`createAssistantWhisper` 这个工厂**没有把 `dispatch` 往下传**，服务里 `this.dispatch` 始终是 `undefined`，于是每一条悄悄话都静默回退到旧 `receive`：

- 页面上看：`status:'accepted'`、有 `triggerId`（自造的 `assistant:whisper:<id>@<version>`），一切正常；
- 宿主那边：`source:'assistant'` → `not_human` → `ignore` → 0 工单。

这类「参数没传下去、失败路径看起来完全正常」的 bug 靠集成测最难抓。修法：工厂把 `dispatch` 与 `receive` 都往下传（`whisper/index.js`），并补两条回归测试：

- **缺 dispatch 不报错才是 bug**：装配里有 `dispatch` 时，`receive` 若被调用必须抛错（测试里把它写成 throw，一旦回退立刻红）；
- **只有通道不可用才兜底**：`dependency_missing` + 有 `receive` → 兜底并记录；宿主 400 → 不兜底，记为 `blocked` 且原因写成 `adapter_refused:<原始码>`。

## 与冻结契约的关系

- 入站通道、请求体、错误码、五键追溯形状都按契约原文，没有新增路由。
- `human:true` + `layer:'person'` 的语义是「本机受信输入 = 用户授权助手发起」，没有为了过测试把它翻成 `human:false`（那会退回 `not_human`）。
- 追溯里 `effect` / `outbox` 仍按「永久不可读」处理：进 `missing` 但不把整条链标成 `degraded`。

## 未做

- **真宿主未跑**（3082 是主人的窗口，Lead 明确留到主会话窗口里验）。
- 真模型简报、真宿主「目标→安排→工单→追溯」整链：留窗口。
