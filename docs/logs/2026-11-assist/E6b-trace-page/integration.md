# E6b · 追溯页接入格式（E7 与 E3 宿主照这份对）

追溯是「个人助手」右栏的第四个视图，但**不是第五个页签**：它压在当前页上，从任一条记录打开。
数据 `GET /dsh-assistant/api/trace?type=goal|schedule|whisper|ticket&id=…`；
恢复操作用既有 `POST /orchestrator/api/tickets/:id/retry`，不新造接口。

## 1. 五段（与 E3b/E4b/E5b 同一套）

| 段 | 符号 | 本面板用法 |
| --- | --- | --- |
| 调接口 | `assistCall(path)` | 原样复用；`no_host` / `unreachable` 是「没连上」 |
| 读一页 | `useAssistPage(() => fetchTrace(entry))` | `{view, refresh}` |
| 页骨架 | `AssistFrame`（本轮加了可选 `back`） | 标题「追溯」、副注 `type：id`、刷新、三态、`← 返回` |
| 投影 | `traceOf(body)` | 白名单收 Ref；五键缺一个回 `null`（= failed） |
| 动作 | `retryTicket(id)` | 走上游既有重试口，回 `{ok, code, message}` |

`AssistFrame` 的 `back` 是新增的可选参数：传了才画返回键，其它三页不传，行为不变。

## 2. 读取与契约（E3 宿主必须给这个形状）

```text
GET /dsh-assistant/api/trace?type=goal&id=goal_review
→ { ok:true,
    node:  { type, id, label, at?, state? },
    upstream:   Ref[],
    downstream: Ref[],
    missing:    Ref[],
    degraded:   boolean }
```

- `ok:true` 与五个键缺一个 → 页面按**失败**算（显示 `读取失败（bad_response）` + 缺什么），
  不拿空链冒充「这条没有上游」。§8 的 GET 形状清单里没列 `/trace`，但 §7 冻了这五个字段，
  E3 宿主按上面这个形状回即可。
- `upstream` / `downstream` / `missing` 里的半条引用（缺 `type` 或 `id`）会被丢掉；
  **整条链的顺序由宿主决定**，页面不排序、不按时间重排（和悄悄话「宿主倒序」同一条原则）。
- `state` 是可选字段。执行态用词 `waiting|running|succeeded|failed_retryable|failed_terminal`，
  安排态用词 `scheduled|paused|cancelled|missed|succeeded`；`unknown` 表示「读不到」。
  页面只做显示映射，词表外的词原样画，不猜。

## 3. 降级与 missing（硬要求）

| 宿主给的东西 | 页面怎么画 |
| --- | --- |
| `degraded:true` + `missing:[…]` | 顶部「这条链有断点」+ 逐条「这<单位><类型>的记录找不到了：<label>（<id>）」 |
| `missing` 非空但 `degraded:false` | 同上（missing 非空本身就算降级） |
| `degraded:true` + `missing:[]` | 「宿主标了降级，但没说缺哪几处。」——不编引用 |
| 其它字段 | 照常画，不因为断点就空白 |

缺口文案单位：目标「个」、安排/悄悄话「条」、工单「张」、回执「条」、未知类型「条」。

## 4. 恢复操作（复用既有入口）

```text
POST /orchestrator/api/tickets/:id/retry
headers: { accept, content-type: application/json, x-orchestrator-request: 1 }
body:    {}
→ 200 { retried: true }        // 上游真实形状
  400/404/5xx { error: 'notRetryable', message: … }
```

- 只有 `type==='ticket' && state==='failed_retryable'` 的引用摆「重试」；
  终局失败、成功、运行中、`unknown` 都不摆（不是置灰，是不渲染）。
- 成功：写「已重新派发这张工单，等下一次执行。」并 `refresh()` 重读追溯。
- 失败：把 `code：message` 落在那条引用上，不报成功。
- `x-orchestrator-request: 1` 是上游闸门（缺了 403），必须带；这一条与 `sources.js` 拉工单列表时一致。

## 5. 入口与导航

| 从哪 | 参数 | 位置 |
| --- | --- | --- |
| 工作页目标详情 | `{type:'goal', id}` | 详情头「追溯」键 |
| 任务页安排行 | `{type:'schedule', id}` | 行内动作区（只读记录也留这一个） |
| 悄悄话每条 | `{type:'whisper', id}` | 动作区（接 E5b 的 `data-trace-id` 位置） |
| 执行记录（未落地） | `{type:'ticket', id}` | 等执行记录页，届时同一个 `openTrace` 传进去即可 |

`DailyPage` 持 `trace: {type,id} | null`；打开时把当前页放进 `.dl-ctx-page[data-hidden="true"]`
（`display:none`，组件不卸载），面板画在它后面；`← 返回` 只清 `trace`。

**为什么不加第五个页签**：入口是「从任意一条打开」，独立页签要求用户先记住 id 再切过去；
右栏很窄，四个页签已占满一行；面板还能保住原页的选中状态。代价是面板打开时原页不可见——
将来若要「边看链边点原记录」，把面板改成右侧抽屉即可，宿主接口不变。

## 6. E3 宿主实现清单（host-orchestration 照着补）

1. `GET /dsh-assistant/api/trace?type&id`：只读、不写盘；四类 `type` 都支持；
2. 返回 `{ok:true, node, upstream, downstream, missing, degraded}`，`Ref = {type,id,label,at?,state?}`；
3. 缺引用（老记录、已删工单）进 `missing` 且 `degraded:true`，**仍返回已有字段**，不抛错；
4. 状态从现有入口现读（`/orchestrator/api/tickets/:id`），读不到就是 `state:'unknown'`，不猜；
5. 上游链顺序由宿主给（来源 → 决定 → 目标/安排 → 工单 → 重试 → 回执 → 成果），页面照画。
