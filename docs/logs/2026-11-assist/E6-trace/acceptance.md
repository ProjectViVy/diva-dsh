# E6 验收对照

Epic E6 行逐条对照。

| 要求 | 落地 | 证据 |
| --- | --- | --- |
| 从**任务**（安排）查到完整链 | `type=schedule`：记录 → `delivery.triggerId` → 面板 `decisions` 反查 → 工单详情 → 五段拼装 | 「追溯：安排 → 触发 → 决定 → 工单 → 重试 → 回执 → 成果」；隔离实例 `upstream.panel:"ok"` 证明面板真读得通 |
| 从**工单**查到完整链 | `type=ticket` 直接读工单详情 | 同上用例的 `type=ticket` 分支 + 路由用例 |
| 从**工作/悄悄话**查到 | `type=goal|whisper`：E4/E5 未接时 `degraded:true` + `missing`；`assistantWork` 在就先给记录 | 「目标/悄悄话未落地时降级返回」；隔离实例 goal 不存在 → 明确 `not_found` |
| 来源（邮件/交办/定时）、决定、工单、重试、回执、成果六段都在 | `chain.source/decision/ticket/retries/receipts/artifacts`；`delivery` 另给 | 全链用例逐段断言（含 `readAt`、`report.summary`、`ref`） |
| 旧记录缺引用仍可打开 | 四种缺段各有确定降级：`dispatch` / `trigger` / `ticket` / `orchestrator:panel` | 四个降级用例 + 隔离实例 `tkt_does_not_exist` |
| 复用既有恢复操作，不新造 | `recover[]` 只列既有 `POST /orchestrator/api/tickets/:id/{retry,stop}` | 全链用例 `recover.map(label) === ['retry','stop']`；工单 404 时仍给 |
| 查询不改任何数据 | 只 GET；无 fs 写；无 resolveDue/retry | 面板调用全 GET；`schedules.json` 字节与 mtime 不变；`POST /trace` → 405 |

## 验收命令

- `node --test tests/assistant-trace.test.mjs` → **10/10，exit 0**
- `node --test` 四个 assistant 文件 → **68/68，exit 0**
- `node --test tests/*.test.mjs` → **1705 / 1695 过 / 0 挂 / 10 跳过 / exit 0**
- `node .artifacts/assist-epic/e6-isolated-host.mjs` → **exit 0**（端口 3093 已关；3082 未动）
- 未提交 git；未改上游三仓；未改 `plugins/dsh-daily/**` 与 `work/**`

## 页面接入契约（给 daily-memory）

```
GET /dsh-assistant/api/trace?type=schedule|ticket|goal|whisper&id=<id>
GET /dsh-assistant/api/trace                     → 自检（决定要不要显示追溯入口）
```

响应（`ok:true`）：

```json
{
  "ok": true, "type": "schedule", "id": "sch_…",
  "degraded": false, "missing": ["effect", "outbox"],
  "subject": { …本插件记录投影… },
  "delivery": { "path": "assistant", "status": "delivered", "triggerId": "assistant:…" },
  "chain": {
    "source":    { "kind": "trigger", "triggerId": "…", "at": "…", "source": "assistant", "preview": "…", "thread": "…" },
    "decision":  { "id": "dec_…", "…": "面板 decisionView 原样" },
    "ticket":    { "id": "tkt_…", "title": "…", "stage": "…", "label": "…", "ended": {…}, "channels": […] },
    "retries":   [ { "attempt": 1, "state": "failed", "startedAt": "…", "report": { "state": "failed", "summary": "…" }, "ref": "dsh-worker:…" } ],
    "receipts":  [ { "kind": "trigger", "at": "…", "delivered": true, "readAt": "…", "deliveredTo": "…" } ],
    "artifacts": { "summary": "…", "at": "…", "state": "progress", "refs": [ { "attempt": 2, "ref": "dsh-worker:…" } ] }
  },
  "recover": [ { "method": "POST", "path": "/orchestrator/api/tickets/tkt_…/retry", "label": "retry" }, … ]
}
```

渲染建议：

1. **按 `missing` 决定显示什么**：`missing` 里的段显示「暂无/缺引用」一行说明，**不要留白、不要报错**；
   `effect`/`outbox` 永远是「读不到」，不要显示成「没有」。
2. `degraded:true` 时先渲染 `subject` / `delivery` / 已有段，再在链尾显示 `reason`（如果有）。
3. `recover[]` 是**既有**面板操作的路径描述：点了就照常调它，页面不要另造操作。
4. 时间字段都是 ISO 字符串；`delivery` 直接显示 E3 的「投递路径 + 状态」。

## 剩余风险

1. 真宿主上没有跑到一张**真实工单**的完整链（隔离 home 里 0 张已结束工单）：段字段按面板视图源码写的，真机对账在 E7。
2. 目标/悄悄话两段要 E4/E5 落地后接线（当前 `degraded`）。
3. `--test-force-exit` 下该测试文件会有 libuv 断言（强杀副作用），正常跑 exit 0；E7 用正常命令即可。
