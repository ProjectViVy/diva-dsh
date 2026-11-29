# E4b · 工作页接入格式（E5 / E6 照这份抄）

工作页是「个人助手」右栏的第二个数据页（第一个是 E3b 的任务页）。数据全部来自
`GET /dsh-assistant/api/state` 的投影，动作全部走 `POST /dsh-assistant/api/goals`。
页面自己不存真相，每次打开/动作后重读；没有假数据。

## 1. 五段（与 E3b 相同，不另起一套）

| 段 | 符号 | 说明 |
| --- | --- | --- |
| 调接口 | `assistCall(path, body?)` | 永不抛；失败回 `{ok:false, code, message, status}`，`no_host`/`unreachable` 是「没连上」而不是「没数据」 |
| 读一页 | `useAssistPage(load)` | `{view:{state:'loading'|'ready'|'failed', data, error}, refresh}` |
| 页骨架 | `AssistFrame` | 标题、说明、刷新、三态；`empty` 由页面自己判，骨架不猜 |
| 投影 | `goalRowsOf(body)` | 白名单收字段；契约不符回 `null`（= failed），缺键按空只用于宿主还没补的键 |
| 动作 | `goalCommand` / `runGoalAction` | 回 `{ok, code, message}`，页面把 code+message 落在那个目标上 |

工作页 = `WorkView`，列表与详情是同一个组件的两个渲染分支（`openId` 是本页 state，
不是路由）。列表只画投影里真实存在的字段；详情才展开成功条件、进度、关联安排、最近运行。

## 2. 读取与宽容规则

```text
GET /dsh-assistant/api/state → { ok, adapter, schedules:[], goals:[], whispers? }
```

- `schedules` 缺失 / 非数组 → **失败**（工作页要用它反查关联安排，读不到就是坏投影）；
- `goals` 缺失 → 按空数组（E4 宿主上线前 `/state` 还没有这个键，Lead 已约定）；
- `goals` 存在但不是数组 → **失败**（契约不符，不拿空列表冒充）；
- 半条记录（没有 `id` 或没有 `statement`）不画，也不让整页失败。

目标投影只留：`id, version, statement, status, successCriteria[], dueAt,
nextCheckAt, blockedReason, progress[{at,note,ticketId,artifactRef}],
lastRun{at,ticketId,outcome}, scheduleIds[]`。状态词只认
`active|paused|done|blocked`，认不出来是 `unknown`（不猜、不给动作）。

## 3. 完成闸门（硬规矩）

契约 §5：成功条件未满足不得置 `done`。页面把它做成**按钮存在性**而不是禁用：

- 成功条件逐条勾选（勾选只存在本组件 state，刷新即重来，不假装已保存）；
- 勾满 → 出现「完成」，POST `{action:'complete', id, expectedVersion, satisfied:[...]}`；
- 没勾满 → 不出现「完成」，写一句 `还差 N 条才能完成：「第一条」「第二条」…`；
- 成功条件为空 → 只有一句「没有写成功条件，按契约不能标完成」，不摆按钮。

## 4. 动作矩阵（页面决定，契约 §9 只冻结了安排态/执行态）

| 目标状态 | 动作 |
| --- | --- |
| `active` | 推进（要一句说明）、暂停、完成（勾满才出现） |
| `paused` | 恢复 |
| `blocked` | 恢复（回 `active`；`blockedReason` 不删，改标题为「上次卡住的原因：」） |
| `done` | 无（只读，追溯另开） |
| 未知 | 无 |

不支持的动作**不渲染**（不是置灰）。动作成功后一律 `refresh()` 重读，避免拿旧
`version` 再发一次得到 `version_conflict`。

- 暂停/恢复：`{action:'pause'|'resume', id, expectedVersion}`
- 完成：`{action:'complete', id, expectedVersion, satisfied:string[]}`
- 推进：`{action:'advance', id, expectedVersion, note}`，`note` 去空格为空时**不发**，只报错。

## 5. 互跳（工作 ↔ 任务，同页 state，不开路由/窗口）

`DailyPage` 持有 `focus: {tab, id} | null`：

- `openSchedule(id)` → `focus = {tab:'tasks', id}` + `setTab('tasks')`；
- `openGoal(id)` → `focus = {tab:'work', id}` + `setTab('work')`；
- 用户自己点页签时 `setFocus(null)`，不留旧落点。

两个页面都通过 props 拿 `focus`：

- 任务页：关联目标渲染成可点按钮 → `onOpenGoal(goalId)`；`focus.tab==='tasks'` 且 id 相同
  的那一行加 `.dl-focus`，并在有 DOM 时 `scrollIntoView({block:'nearest'})`（假宿主没有 DOM 就跳过）；
- 工作页：`focus.tab==='work'` 时用 effect 把该目标 `openId` 打开成详情；详情里的每条关联安排
  是「打开任务页」按钮 → `onOpenSchedule(schedule.id)`。

## 5.1 追溯入口（E6b 已接）

任务行与目标详情各有一个「追溯」键：任务行传 `{type:'schedule', id}`，详情头传
`{type:'goal', id}`，都走 `DailyPage` 的 `openTrace`，在同页的追溯面板里打开
（不加新页签）。详见 `E6b-trace-page/integration.md`。

## 6. 安排态词表（与契约 §9 对齐）

`scheduleStateOf(row, now?)`（`now` 只为测试注入，默认 `Date.now()`）：

- `active` + 有未来 `nextRunAt` → `scheduled`；
- `active` + `nextRunAt` 已过、且没被标错过 → 仍是 `scheduled`，另由
  `scheduleOverdueOf(row)` 给 `overdue`，任务行写「已到期，等待投递」（**不用 `running`**）；
- `active` + 没有未来槽位、`missedSlot` 非空 → `missed`；
- `paused` → `paused`；`cancelled` → `cancelled`；`completed` → `succeeded`；其余 → `unknown`。

`missedSlot` 已进 `scheduleRowsOf` 投影：任务行直接显示「错过的槽位：…」，不从 `status` 猜。
一个记录可以既错过过某个槽位、又有未来的下一次——那种情况按 `scheduled` 渲染（照常给
暂停/取消）并同时显示错过的槽位，避免把还活着的安排锁成只读。这条读法见 E5b 的 summary
「契约判断」第 2 条，等 Lead 裁决。

## 7. E4 宿主实现清单（照着补即可）

1. `POST /api/goals` 支持 `pause|resume|complete|advance|upsert`，字段与第 4 节一致；
2. `complete` 校验 `satisfied` 与 `successCriteria` 对齐，未满足回 `422` + `code`（如
   `criteria_unmet`），**不得**静默置 `done`；
3. `advance` 追加一条 progress（`at/note`，可选 `ticketId/artifactRef`），空 note 回 `400`；
4. `GET /state` 带上 `goals` 与 `whispers`（缺失时页面按空，但前端不该长期靠宽容）；
5. `version` 冲突回 `409 code:'version_conflict'`，页面会重读并显示这条 code；
6. `/state` 的每条安排带上 `missedSlot`（超窗被标的那个槽位），页面不再靠 `status` 猜；
7. `blocked` 目标支持 `resume`：回 `active`，`blockedReason` 保留在记录上（页面当历史显示）。
