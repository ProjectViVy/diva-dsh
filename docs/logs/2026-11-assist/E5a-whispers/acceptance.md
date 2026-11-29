# E5a 验收对照

任务：`task-13`（E5a · 悄悄话宿主：propose/accept/ignore + 幂等派工 + blocked 原因 + Evolution 候选回写）。

## 逐条对照

| 验收项 | 结论 | 证据 |
| --- | --- | --- |
| **propose 去重**：同一 decision 两轮只一条 | 通过 | `tests/assistant-whisper.test.mjs`「reconcile：同一决策两轮只提一条…」两轮 `proposed` 1 → 0，列表 1 条；`propose` 同 dedupeKey 第二轮 `duplicate:true` 并合并证据；变异 #2 变红。 |
| **accept 幂等**：重放同键回同一 ticketId、不产生第二个 trigger | 通过 | 同键两次 `duplicate:true`，假 receive 只调 1 次；隔离实例 3093 真宿主同键重放 `duplicate:true`；变异 #3 变红。ticketId 未落定时回 `item.status:accepted`，落定后由 reconcile 回写同一工单。 |
| **ignore once 与 always 差异** | 通过 | once 后同 dedupeKey 可再提（新 id）；always 后同键 `suppressed:true` 不新增；变异 #9 变红。 |
| **blocked 原因可见且可恢复** | 通过 | accept 依赖缺席 → 记录 `blocked / dependency_missing:orchestrator`，GET 投影带 `blockedReason`；依赖恢复后同键重试成功；Evolution 不可用 → `evolution_unavailable`，探针恢复后 reconcile 回 `new` 并清原因；变异 #4、#7 变红。 |
| **能力提案回写 candidateId** | 通过（假 HTTP） | `evolution.refine` 返回 `requestId`，`evolution.status` 返回 `run.requestId + candidates[0].id`，reconcile 后 `candidateId:"cand-7"`；变异 #8 变红。真实 Evolution 只读探测留给未验证项。 |
| **GET 倒序** | 通过 | 夹具三条（时钟 +1000ms）返回「第三/第二/第一」；隔离实例 200；变异 #10 变红。 |
| **变异检查** | 通过 | `.artifacts/assist-epic/e5a-mutation-check.mjs` → 10/10 红。 |
| **node --check** | 通过 | 7 个改动/新增文件全部 exit 0。 |
| **未提交 git** | 遵守 | 本轮全程未执行任何 `git commit` / `git add`。 |
| **写入范围** | 遵守 | 新增 `whisper/**`、`shared/**`、`tests/assistant-whisper.test.mjs`、`docs/logs/.../E5a-whispers/**`；`index.js` 只追加 E5 块与 `/state` 的 `whispers`；`work/**` 只做「抽公共映射」小改（`TRIGGER_PREFIX` 转出 + reconcile 改调 `shared/links.js`），行为由 23 项原用例钉住。未动 `scheduler/**`、`dsh-daily/**`、`dsh-evolution/**` 源码、上游三仓。 |

## 契约 §6/§8 字段对照

`GET /api/whispers` → `{ok:true, whispers:[WhisperRecord]}`，投影字段：`id/version/kind/evidence/title/body/action?/status/blockedReason?/dedupeKey/ticketId?/candidateId?/createdAt/updatedAt/decidedAt?`；无额外内部账。

`POST /api/whispers`：
- `{action:'accept', id, idempotencyKey}` → `{ok:true, item, duplicate, ticketId?, candidateId?}`；
- `{action:'ignore', id, idempotencyKey, scope:'once'|'always', reason?}` → `{ok:true, item, duplicate}`；
- `{action:'propose', input:{kind,title,body?,evidence,action?,dedupeKey}}` → `{ok:true, item, duplicate}` / `suppressed:true`；
- 错误按 `code` 映射 HTTP：`invalid_input 400`、`not_found 404`、`dependency_missing 503`。

`/state` → 同时带 `schedules/goals/whispers`，任一读取失败进 `problems`，不伪造空数组。

## 页面接入确认

- daily-memory 的悄悄话页已按 §6/§8 用 mock 做完（lead 转述）：GET 读 `whispers` 数组、按 `createdAt` 排序、每条显示 kind/title/body/status/blockedReason/ticketId/candidateId/evidence，动作按钮发 `accept` / `ignore(scope)`，幂等键 `id@v<version>`。本宿主返回的字段名、状态词（`new/accepted/ignored/blocked`）、`blockedReason` 原文、`data-trace-id` 所需的 `id` 全部对得上。
- 页面把 `duplicate:true` 如实显示为「已经派过同一张工单」，宿主不会把它伪装成新建。

## 未通过/未验证

- 真实 Gmail 源产生新决策的活链路、真实 Evolution refine、真实 ticketId 回写：见 `summary.md`「未验证」。
- `/state` 的 `whispers` 与 E6 追溯页的联合展示未验证（E6 只接 `assistantWork`，本轮未改 trace）。
