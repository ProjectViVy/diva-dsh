# E3 状态：交付摘要

**归属**：host-orchestration（宿主侧）｜**依赖**：E1（task-1，已验收）｜**页面接入**：daily-memory（E3b，读同一份 `/state`）
**范围**：DSH 适配器正式落地、主会话工具、提醒单路径、派工去重、自主排期选窗、无窗失败可见。

## 做了什么

1. **提醒单路径**：`kind='reminder'` 的到期**不发派工事件**，只做三件事——读底层投递回执
   （`delivery.path='dsh'`）、底层已推进但没留回执时记 `assumed`、超宽限 `graceMs`（默认 5 分钟）
   仍无回执才兜底一次（`delivery.path='assistant'`）。兜底没有订阅者时记
   `blocked/no_dispatch_subscriber`，宁可让 `/state` 说清失败，也不假装成功。
2. **派工**：`routine` / `autonomous` 到期 → `assistant` 源入站（`sources.register` + `context.receive`）
   → Superagent 决策与工单。触发 ID `assistant:<槽位键>`，槽位键是 `业务ID@版本#带偏移的ISO时刻`，
   跨重启稳定；重放由 Superagent 回 `duplicate`，我照实记 `duplicate`。
3. **会话归属**：显式 → 工具调用方会话 → 页面回落到用户可见主会话（`orchestrator-` 前缀且无
   `header.parentSession`）→ 都没有就 `adapter_refused` 且**不建底层任务**。
4. **自主排期选窗**：`dispatch/window.js` 纯函数（25 行 `earliestFreeSlot` 语义照抄，不 import 别的插件）；
   无可行窗是确定失败（`adapter_refused` + `details.conflicts`：哪段被哪些忙碌块吃掉、剩几分钟）。
5. **投影**：`status` 保持存储态（不破坏 E3b 页面既有映射），新增 `state`（契约 §9 安排态）、
   `overdue`（已到期等投递）、`delivery`（投递证据）、`planBlocked`、`windows`/`durationMinutes`。
6. **主会话工具** `assistant_schedule`：create/list/pause/resume/cancel，create 带 id+expectedVersion 即改期。

## 与冻结契约的关系

- 路由前缀 `/dsh-assistant/api`、信封 `{action,id?,expectedVersion?,at?,input?}`、错误码词表**未改**。
- 新增只是**加字段**（`state`/`overdue`/`delivery`/`planBlocked`/`windows`）与**新增源**（`assistant`）：
  E3b 页面不需要改就能继续读（`status` 语义没动）；要显示「已到期，等待投递」时读 `overdue`。
- 契约 §9 的两套词（安排态/执行态）由 lead 冻结后照做：调度层只出安排态，
  `waiting/running/failed_*` 留给 E4/E5 按真实工单回填。

## 测试

| 文件 | 项数 | 结果 |
| --- | --- | --- |
| `tests/assistant-task.test.mjs`（新增，E3） | 18 | 18 过 / 0 挂 |
| `tests/assistant-contract.test.mjs`（E1，按 kind 路由更新 5 处） | 26 | 26 过 / 0 挂 |
| `tests/assistant-scheduler.test.mjs`（E1，假 scope 补 `effect`） | 14 | 14 过 / 0 挂 |
| 三个文件一起 | 58 | 58 过 / 0 挂 / exit 0 |

E3 要求的五个用例都有具体断言：改期（旧槽位 `version_conflict` 且不派工）、暂停/恢复（E1 契约 +
工具用例）、重启（新实例读同一目录，旧槽位不重放）、无窗（`adapter_refused` + 冲突时段）、
提醒只通知一次（含重启后重放，不只同进程内）。

## 未验证（诚实清单）

- 真实 DSH **投递回执**链路没在真宿主上跑出来：隔离实例里提醒都排在未来，没等到真的到点；
  `delivery.path='dsh'` 目前由契约测试的假适配器回执证明。
- 兜底路径在真宿主上没触发过（需要底层真的漏投），只有单元测试覆盖。
- `daily`/`weekly`/`cron` 与 DSH 自己在夏令时边界的差异仍可能差一次（E1 已记，未变）。
- 自主排期的忙碌块由调用方每次带上（E4 接真实日历后改成从日历读）。
- 真实 profile `superagent-local` **尚未注册本插件**，需要停面板再 `npm run setup:dsh-assistant`；
  3082 是 lead 与主人正在用的宿主，**我没动**。
