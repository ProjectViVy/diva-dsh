# E5a 验证记录

环境：Windows / Node v24.14.1 / 仓库 `C:\Users\Administrator\Desktop\diva-dsh`，`DSH_HOME=.artifacts/dsh-home`，真实面板 3082 全程未动。

## 1. 语法

```powershell
node --check plugins/dsh-assistant/shared/links.js
node --check plugins/dsh-assistant/whisper/domain.js
node --check plugins/dsh-assistant/whisper/whispers.js
node --check plugins/dsh-assistant/whisper/index.js
node --check plugins/dsh-assistant/work/domain.js
node --check plugins/dsh-assistant/work/goals.js
node --check plugins/dsh-assistant/index.js
```

结果：7 个文件全部 exit 0（无输出）。

## 2. 定向用例

```powershell
node --test --test-timeout=60000 tests/assistant-whisper.test.mjs
```

结果：`tests 15 / pass 15 / fail 0 / cancelled 0 / skipped 0 / exit 0`，覆盖：

- 发现只认 Gmail 线程 + 摘要 + 时间齐全；非 Gmail、缺摘要、缺时间都跳过；
- 无证据 `propose` → `invalid_input`；同 `dedupeKey` 两轮只一条且合并证据；
- `always` 抑制同一事实、`once` 只影响本条；
- accept 同键重放 `duplicate:true`、receive 只调一次；已接受后换键也不再派；
- 依赖缺席 → `blocked / dependency_missing:orchestrator`，恢复后同键重试成功；
- decisions `triggerIds→ticketId` 回写、二次对账不再涨版本；
- 同一决策两轮只提一条；
- Evolution 不可用 → `blocked / evolution_unavailable`，探针恢复后 reconcile 回 `new`；
- 能力提案 accept 后 reconcile 回写 `candidateId`；
- 已接受不能忽略；
- 投影不外泄 `idempotency` / `triggerId` / `evolutionRequestId`；
- GET 按 `createdAt` 倒序；POST accept/ignore/propose 信封；`/state` 带 `whispers`；本机 host / 同源 / 会话护栏；未知动作 400、错误子路径 404；
- 最小假件没有 `effect` 也不炸；坏 `whispers.json` 明确 `dependency_missing`。

```powershell
node --test --test-timeout=60000 tests/assistant-work.test.mjs
```

结果：`tests 23 / pass 23 / fail 0`。新增的「信封：complete/advance 顶层字段优先，input 回退兼容（契约 §8）」1 项通过；原 22 项不回退。

```powershell
node --test --test-timeout=60000 tests/assistant-contract.test.mjs tests/assistant-scheduler.test.mjs tests/assistant-task.test.mjs tests/assistant-trace.test.mjs tests/assistant-work.test.mjs tests/assistant-whisper.test.mjs
```

结果：`tests 107 / pass 107 / fail 0 / cancelled 0 / skipped 0 / exit 0`。

## 3. 变异检查

```powershell
node .artifacts/assist-epic/e5a-mutation-check.mjs
```

结果：`变异检查通过 10 条：每条规矩都有用例兜底`。逐条（破坏 → 对应定向用例变红）：

| # | 破坏 | 变红的用例 |
| --- | --- | --- |
| 1 | 没有证据也收下 | `propose：没有证据拒收` |
| 2 | 同 dedupeKey 仍新增一条 | `propose：没有证据拒收` |
| 3 | 已接受后换键会再派一次 | `accept：同一幂等键重放` |
| 4 | blocked 原因泛化成 `dependency_missing` | `accept：依赖缺席` |
| 5 | 不认 decisions 的 triggerIds | `reconcile：decisions 的 triggerIds` |
| 6 | 不过滤非 Gmail 线程 | `reconcile：同一决策两轮只提一条` |
| 7 | `evolution_unavailable` 不可恢复 | `blocked：Evolution` |
| 8 | 拿到候选不回写 | `capability accept` |
| 9 | always 不写抑制集合 | `propose：always` |
| 10 | GET 改成正序 | `装配：GET 倒序` |

## 4. 隔离实例（真宿主）

```powershell
node .artifacts/assist-epic/e5a-isolated-host.mjs
```

- 独立 `DSH_HOME=.artifacts/dsh-assist-verify-home-e5`、独立 profile `assist-verify-e5`、独立端口 **3093**；3082 未碰。
- 启动日志：`dsh web: http://127.0.0.1:3093/?token=…`，pid 写入 `.artifacts/assist-epic/e5-host.pid`。
- 实测（`.artifacts/assist-epic/e5-isolated.out`）：

| 检查 | 结果 |
| --- | --- |
| 匿名 `GET /api/whispers` | **401**（护栏生效） |
| 带 token 登录 | **303**，拿到 Cookie |
| `GET /api/state` | **200**，`adapter:"dsh"`，`whispers:0`，`schedules:0` |
| `POST /api/whispers propose`（带 gmail 证据） | **200**，`id:"whisper_dcbd30520bc3"`，`duplicate:false` |
| 同 `dedupeKey` 再 propose | `duplicate:true`，列表仍 1 条 |
| `GET /api/whispers` | **200**，1 条 |
| `POST accept`（`id@v1`） | **200**，`item.status:"accepted"`（真 orchestrator `receive` 回 `stored`） |
| 同键重放 | **200**，`duplicate:true` |
| propose 第二条 → `ignore always` | **200**，`status:"ignored"` |
| 同 dedupeKey 再 propose | `suppressed:true`、`duplicate:true`，不再新增 |
| `GET /orchestrator/api/decisions?limit=1` | **200**，1 条（本次 accept 派工留下的决策） |
| 最终 `/api/state` | `whispers:2`，状态 `ignored/accepted` |
| 收尾 | `taskkill` 后 `127.0.0.1:3093` 连接被拒（端口已关），日志无 `!!` |

## 5. 全量回归

```powershell
node --test --test-timeout=60000 tests/*.test.mjs
```

结果：`tests 1740 / pass 1730 / fail 0 / cancelled 0 / skipped 10 / exit 0`（E4 全量是 1722 项，本轮新增悄悄话 15 项 + 工作信封 1 项 = 16 项；总数比 1722+16 多 2 项，是同期其他队友并行新增的用例，不是本层改坏）。

## 6. 未验证

- 真实 Gmail 源 → 新决策 → whisper 的活链路（隔离实例没有真实 Gmail 源）；
- 真实 Evolution refine 的 HTTP 往返（只测了接口形状与假适配器）；
- 真实决策落定 → ticketId 回写（隔离实例有决策无真实工单）。
