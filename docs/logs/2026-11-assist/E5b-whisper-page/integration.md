# E5b · 悄悄话页接入格式（E6 照这份抄）

悄悄话页是「个人助手」右栏的第三个数据页。它**不走 `/state`**，读自己那条
`GET /dsh-assistant/api/whispers`，动作 `POST` 同一路径；页面不存真相，每次打开/动作后重读。

## 1. 五段（与 E3b/E4b 同一套，不另起）

| 段 | 符号 | 本页用法 |
| --- | --- | --- |
| 调接口 | `assistCall(path, body?)` | 原样复用；`no_host` / `unreachable` 是「没连上」，不是「没数据」 |
| 读一页 | `useAssistPage(fetchWhisperState)` | `{view, refresh}`；load 回 `{state,data,error}` |
| 页骨架 | `AssistFrame` | 标题「悄悄话」、副注「共 N 条」、刷新、三态 |
| 投影 | `whisperRowsOf(body)` | 白名单收字段；`whispers` 不是数组回 `null`（= failed） |
| 动作 | `whisperCommand` / `runWhisperAction` | 回 `{ok, code, message}`；成功再带 `duplicate/ticketId` |

## 2. 读取与宽容规则

```text
GET /dsh-assistant/api/whispers → { ok:true, whispers:[WhisperRecord] }
```

- `whispers` 缺失或非数组 → **失败**（契约 §8「缺数组按失败算」）；不拿空列表冒充，
  因为「她还没注意到任何事」和「宿主坏了」是两件事。
- `ok:false` → 失败，显示 `code：message`。
- 空数组 → 空态「还没有悄悄话。她注意到什么、想改什么，会先放到这里。」
- 半条记录（没有 `id` 或没有 `title`）不画，也不让整页失败。
- 一条记录都没有 `evidence` → **照常画**，但在依据位置写「这条没有依据。」
  （契约 §6：没证据不许 `propose`，所以这是异常记录，页面必须说出来，不能补来源）。

投影只留：`id, version, kind, title, body, evidence[{sourceType,ref,at,quote}],
status, blockedReason, ticketId, candidateId, createdAt, decidedAt`。
`kind` 只认 `finding|suggestion|capability`，`status` 只认 `new|accepted|ignored|blocked`，
认不出来都是 `unknown`（不猜、不给动作）。没有 `ref` 的依据直接从列表里去掉（不算证据）。

## 3. 幂等键（硬规矩）

```text
idempotencyKey = `${id}@v${version}`
```

只由「哪一条 + 第几版」决定，**不含时间、随机数、点击次数**。所以：

- 双击同一个按钮 → 同一个键；
- 切到别的页签再回来点 → 同一个键；
- 刷新后 `version` 没变 → 同一个键；
- 页面从不自己生成新键，也不在成功后"换个键再派一次"。

宿主回 `{ok:true, duplicate:true, ticketId}` 时页面写「已经派过同一张工单：tkt_…」，
**不说**「已接受，派出的工单：…」。`duplicate:true` 但没有 `ticketId` 就只说前半句。

## 4. 动作矩阵（§9 未冻结，本页定，写进 summary 请 Lead 认）

| 状态 | 动作 |
| --- | --- |
| `new` | 接受、忽略一次、永久忽略 |
| `blocked` | 忽略一次、永久忽略（派不出工单，但能清掉） |
| `accepted` | 无（显示 `ticketId` / `candidateId`，追溯另开） |
| `ignored` | 无 |
| `unknown` | 无 |

不支持的动作**不渲染**（不是置灰）。POST 体：

```json
{"action":"accept","id":"whisper_…","idempotencyKey":"whisper_…@v3"}
{"action":"ignore","id":"whisper_…","idempotencyKey":"whisper_…@v3","scope":"once"}
{"action":"ignore","id":"whisper_…","idempotencyKey":"whisper_…@v3","scope":"always"}
```

成功与失败都 `refresh()`：避免拿着旧 `version` 再发一次；失败把 `code：message`
落在那一行，且清掉上一条成功提示。

## 5. 依据（E6 的落点）

- 默认收起，按钮「查看依据（N 条）」；展开画 `来源类型 · ref · 时间 · 「引文」`。
- 来源类型词表：`gmail/calendar/goal/schedule/ticket/user` → Gmail / 日历 / 目标 /
  安排 / 工单 / 你自己；认不出来就画原词，不翻译成假名字。
- 每条记录带 `data-trace-id="whisper:<id>"`。**E6b 已经把「追溯」按钮挂上去了**：
  操作区最后一颗键 → `openTrace({type:'whisper', id})` → 打开同页的追溯面板（见
  `E6b-trace-page/integration.md`）。§7 trace 路由落地前，面板会如实显示「读取失败」。

## 6. E5 宿主实现清单（assist-goals 照着补）

1. `GET /dsh-assistant/api/whispers` → `{ok:true, whispers:[…]}`，字段照 §6；
2. `POST /whispers` 收 `{action, id, idempotencyKey, scope?}`；`scope` 缺省按 `once`；
3. **`accept` 先持久登记幂等键再派工**：同一个 `idempotencyKey` 第二次进来不许再派一张，
   回同一个 `ticketId` 且 `duplicate:true`；
4. `ignore(scope:'always')` 按 `dedupeKey` 抑制后续同类；`once` 只影响这一条；
5. `status='blocked'` 必须带 `blockedReason`（未连接 / 未授权 / 缺能力），文案给页面原样显示；
6. 没有 `evidence` 的 `propose` 回 `400 invalid_input`（页面侧只是把老记录标出来）；
7. 动作成功/失败都用 `code` 决定 HTTP 状态（404/409/502/503），页面只读 `code`+`message`。

## 7. 与任务页/工作页互跳

悄悄话页暂不互跳（没有可跳的对象）。`accepted` 记录的 `ticketId` 会在 E6 里变成
「打开工单/追溯」的入口；在 E6 落地前它就是一行字，不做成假链接。
