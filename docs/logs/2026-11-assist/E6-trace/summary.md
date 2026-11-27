# E6 状态：交付摘要

**归属**：host-orchestration（查询与路由）｜展示集成：daily-memory｜依赖：E1（已验收）、E3（已验收）
**范围**：从安排/工单/目标/悄悄话任何一条出发，把「来源 → 决定 → 工单 → 重试 → 回执 → 成果」拼回来；缺引用降级显示；全程只读。

## 做了什么

1. **`plugins/dsh-assistant/trace/upstream.js`**：只读面板客户端。护栏照面板自己的规则
   （回环 Host + `x-orchestrator-request: 1`，不需要浏览器 Cookie），**只发 GET**（测试里断言了
   `calls.every(method === 'GET')`）。三个方法：`ticket(id)`、`decisions(limit)`、`ticketByTrigger(triggerId)`。
2. **`plugins/dsh-assistant/trace/index.js`**：五段纯函数（`sourceSegment` / `ticketSegment` /
   `retriesOf` / `receiptsOf` / `artifactsOf`）+ `createTrace({scheduler, upstream, work})`：
   - `type='schedule'`：本插件记录 → `delivery.triggerId` → 面板反查工单 → 拼全链；`delivery` 原样带上（E7 直接读）；
   - `type='ticket'`：直接读工单详情；
   - `type='goal'|'whisper'`：模块未落地时 `degraded:true` + `missing:['work'|'whisper']`，有记录就先给记录，不报错；
   - 所有失败都是**降级**而不是错误：面板挂 → `missing:['orchestrator:panel']`，工单没了 → `missing:['ticket']` 且仍给 `recover[]`。
3. **服务 + 路由**：`ctx.provide('assistantTrace')`；`GET /dsh-assistant/api/trace?type=&id=`（不带参数回自检）；
   `POST` 一律 405——追溯不造第二套恢复操作。路由挂在既有 `/dsh-assistant/api` 前缀下（同一个 handler 分支），
   避免两条前缀路由的匹配顺序歧义。
4. **`tests/assistant-trace.test.mjs`**：10 项，含真 loopback HTTP（假面板）验证护栏头与 `triggerId → ticketId` 反查。

## 与冻结契约的关系

- 路由前缀、信封、错误码不变；新增只读入口 `GET /api/trace` 与服务 `assistantTrace`（契约 §3 已列）。
- `delivery` 字段原样透传 E3 冻结的形状，没有新造字段。
- **不新增恢复操作**：`recover[]` 只是把既有的 `POST /orchestrator/api/tickets/:id/{retry,stop}` 描述给页面。

## 测试

| 文件 | 项数 | 结果 |
| --- | --- | --- |
| `tests/assistant-trace.test.mjs`（新增，E6） | 10 | 10 过 / 0 挂 / exit 0（670ms） |
| assistant 四个文件一起（contract/scheduler/task/trace） | 68 | 68 过 / 0 挂 / exit 0 |

## 刻意不做的事

- 不读 Superagent 的 SQLite：走面板 API，既避开库锁，也复用面板已经整理好的视图；面板挂了就降级。
- 不展示 effect/outbox：面板没有这两个读接口，`missing` 里如实列出（是「读不到」不是「没有」）。
- 不写任何缓存：追溯是纯读，不落盘（有用例断言存储文件字节与 mtime 都没变）。
- 不改 `work/**`：目标段只通过 `ctx.get('assistantWork')` 只读接入。

## 未验证

- 真宿主上没跑过一条**真实**工单的追溯：隔离实例里没有产生决策/工单（要么没派工，要么是提醒）。
  `ticket` / `decisions` 面板响应形状按 `superagent/src/app/views/tickets.ts:56` 与
  `records.ts:204` 的字段写的，真机对账留给 E7。
- 面板 API 的 `effect`/`outbox` 读接口暂时不存在（按缺引用处理，若将来补上要回来改）。
- 目标/悄悄话两段要等 E4/E5 落地后接线（现在是 `degraded`）。
