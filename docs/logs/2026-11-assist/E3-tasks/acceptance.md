# E3 验收对照

Epic E3 行（`docs/superpowers/plans/2026-11-25-assistant-epic.md`）逐条对照。

## 交付项

| 要求 | 落地 | 证据 |
| --- | --- | --- |
| DSH 适配器正式落地 | `scheduler/adapters/dsh.js` 增 `observe()`（回执/status/scheduledAt）；`arm/disarm/next` 保持 | 契约 26 项对 dsh/memory 各跑一遍；隔离实例真建出 `schedule-19d982b7…` |
| Superagent 主会话入口（工具） | `dispatch/tool.js` `assistant_schedule`，只挂主会话 | `assistant-task.test.mjs`「工具：create 把调用方会话写进 adapter.sessionId」 |
| 任务页共用同一契约 | 页面 `POST /schedules` 与工具都走 `assistantScheduler`；`/state` 是同一份投影 | 路由用例「页面读到的就是工具写的那一条」；隔离实例 `/state` 三条 |
| 一次提醒只通知 | 提醒不发事件，只认底层回执；兜底一次 | 「提醒：到点不发派工事件」「宽限内没回执就兜底一次，同一槽位绝不通知两遍」 |
| 周期例行到点派工 | 到期事件 → `assistant` 源入站 | 「派工：周期例行到点派给源入站，触发形状与去重键固定」 |
| 自主排期按允许时段扣忙碌块选窗 | `dispatch/window.js`（`earliestFreeSlot` 语义） | 「选窗：跳过忙碌块…」；隔离实例 `nextRunAt = 忙碌块结束` |
| 改期/暂停/恢复/重启/无窗 各有确定结果与可见文案 | 改期 `version_conflict` 挡旧唤醒；无窗 `adapter_refused` + 冲突原因；重启后旧槽位不重放 | 5 个专测 + 隔离实例 502 文案 |
| 到期去重：业务 ID+版本+槽位 | `slotOf`/`parseSlot`，`consumedSlots` 落盘 | 契约「到点事件形状固定，消费后推进并去重」；「重启后重放旧槽位不再通知」 |

## 验收命令

- `node --test tests/assistant-task.test.mjs` → **18/18**
- `node --test tests/assistant-contract.test.mjs tests/assistant-scheduler.test.mjs tests/assistant-task.test.mjs` → **58/58，exit 0**
- `node .artifacts/assist-epic/e3-isolated-host.mjs` → **exit 0**，端口 3092（已关）
- 全部改动文件 `node --check` → 12/12 通过
- 未提交 git；未改上游三仓；未改 `plugins/dsh-daily/**`；未动 3082

## 页面接入契约（给 daily-memory / E4b）

页面**不用改**就能继续工作（`status` 语义未变），要显示新信息时读这些字段：

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `state` | `scheduled|paused|cancelled|succeeded|missed` | 契约 §9 安排态；建议替代页内 `scheduleStateOf` 的推导 |
| `overdue` | `true`（仅到期未投递时出现） | 显示「已到期，等待投递」，**不要显示 running** |
| `delivery` | `{path,status,reason?,at,triggerId?}` | 投递证据：`path=dsh` 原生 / `assistant` 派工 / `fallback` 兜底失败；`status=delivered|assumed|duplicate|filtered|blocked` |
| `planBlocked` | `{code,message,conflicts,at}` | 自主排期消费后重选窗失败的原因 |
| `windows` / `durationMinutes` | 数组 / 整数 | 自主排期的允许时段与单次时长 |

动作信封不变；页面 POST `upsert` **不需要**带 `adapter.sessionId`，宿主会回落到主会话，
找不到时回 `502 adapter_refused`（页面把 `message` 原样显示即可）。

## 剩余风险

1. 真宿主上没有跑到「提醒真的到点并被 DSH 投递」那一刻（隔离实例里的提醒都排在未来），
   `delivery.path='dsh'` 只在契约测试的假适配器上验过回执解析。
2. E4 的 `work/` 模块当前 6 项失败（assist-goals 进行中），与 E3 无关，但会让全量不是全绿。
3. 真实 profile 还没注册本插件，E7 统一验收时才会在 3082 上生效（需 lead 决定重启窗口）。
