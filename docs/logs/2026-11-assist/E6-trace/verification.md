# E6 验证记录

日期：2026-11-25｜执行者：host-orchestration｜根目录 `C:\Users\Administrator\Desktop\diva-dsh`

## 1. 新用例

```
node --test tests/assistant-trace.test.mjs
→ tests 10 / pass 10 / fail 0 / exit 0 / duration_ms 670
```

覆盖（逐条对应 E6 验收）：

| 用例 | 验的是什么 |
| --- | --- |
| 追溯段：来源/工单/重试/回执/成果都从面板详情里取 | 五段纯函数取字段正确；没有触发输入时 `source` 为 `undefined` |
| 追溯：安排 → 触发 → 决定 → 工单 → 重试 → 回执 → 成果 | 全链 8 段齐；`degraded:false`；`missing` 只有 `effect`/`outbox`；`delivery` 带上；`recover` 只列既有两条；**面板调用全是 GET 且都带护栏头** |
| 追溯只读：查一遍存储文件一个字节都没变 | 查 `schedule` + `ticket` 后 `schedules.json` 字节与 `mtime` 都不变 |
| 追溯：提醒（DSH 原生投递）不是「缺引用」 | `missing` 不含 `trigger`，`reason` 说明原生投递，投影照给 |
| 追溯：还没派工的安排、旧记录都能打开 | `missing:['dispatch']`；不存在的 id 回 `not_found` |
| 追溯：面板读不到时降级，但已有字段照样给 | `missing:['orchestrator:panel']`，`subject`/`delivery` 仍在；`ticket` 入口 `missing:['ticket']` |
| 追溯：工单 404 / 决策没对上工单 | 前者 `missing:['ticket']` + `recover` 仍给；后者先给 `upstream.decision`；`reason` 说明未被接收 |
| 追溯：目标/悄悄话未落地时降级返回 | `missing:['work']` / `['whisper']`；`assistantWork` 在时先给目标记录 |
| 追溯：非法入口参数与自检 | `invalid_input` 两种；`describe()` 的 types/readOnly/unreadable/panel |
| 路由：GET /api/trace 查得到，POST 拒，面板真 HTTP 打通 | 真 loopback panel（假数据）+ 真 `fetch`：GET 200、POST 405、面板只收到带 `x-orchestrator-request: 1` 的 GET、`ticketByTrigger` 一次请求对上 |

> 注：加 `--test-force-exit` 时文件级会出现一条 libuv 断言（`UV_HANDLE_CLOSING`，进程被强杀时关服务器句柄），
> 无用例失败；不加该参数正常退出 `exit 0`。是强杀副作用，不是用例缺陷——E1 那次也见过同类现象。

## 2. 四个 assistant 文件一起

```
node --test tests/assistant-contract.test.mjs tests/assistant-scheduler.test.mjs \
             tests/assistant-task.test.mjs tests/assistant-trace.test.mjs
→ tests 68 / pass 68 / fail 0 / skipped 0 / exit 0
```

（E1 26 + E3 18 + E6 10 + 14 = 68）

## 3. 全量回归

```
node --test tests/*.test.mjs
→ tests 1705 / pass 1695 / fail 0 / skipped 10 / exit 0
```

开工基线（E3 收尾时同命令）1695/1680/5 → 现在 1695 过 + 10 跳过、**0 挂**：E4 那 5 个失败已由
assist-goals 修掉，我的 68 项与全量其余项同一次运行里全过。

## 4. 隔离宿主（端口 3093，真宿主真 HTTP）

`node .artifacts/assist-epic/e6-isolated-host.mjs` → **exit 0**（3082 全程未动，PID 27324 仍在；3093 已关，0 条连接）

| 步骤 | 结果 |
| --- | --- |
| 匿名 `/state` → 登录 | 401 → 303 |
| `GET /dsh-assistant/api/trace`（自检） | `readOnly:true`，`upstream.panel:"ok"` ← **宿主内真读到了 Superagent 面板 API**（护栏头 + 端口现取都成立） |
| `POST /trace` | **405**（只读） |
| `GET /trace?type=ticket&id=tkt_does_not_exist` | `ok:true, degraded:true, missing:['ticket'], recover:2`（不 500、不空白） |
| `GET /trace?type=schedule&id=sch_nope` | `not_found` |
| `GET /trace?type=goal&id=goal_1` | `not_found`（E4 已装且没这条目标：如实说没有，不假装有链） |
| 真工单全链 | 该隔离 home 里 0 张已结束工单（面板 `tickets?state=ended` 回空），跳过；留 E7 |

## 5. 只读性怎么证的

- 代码层：`trace/upstream.js` 只有 `method: 'GET'`；`trace/index.js` 只调 `scheduler.get`（读）与上游 GET；
  无 fs 写、无 `resolveDue`/`retry`/`requeue`。
- 测试层：面板调用 `calls.every(call => call.method === 'GET')`；存储文件字节 + `mtime` 前后一致。
- 路由层：`POST /api/trace` 回 405。

## 6. 红线自查

- 未提交 git；未改上游三仓；未改 `plugins/dsh-daily/**`；未改 `work/**`（E4 归属）。
- 未起/未重启 3082；E6 未启动任何宿主进程（纯单元 + 进程内 loopback 服务器，端口随机）。
- 日志无凭据。

