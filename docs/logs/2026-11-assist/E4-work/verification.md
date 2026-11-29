# E4 验证记录

2026-11-25 · 全部命令都在 `C:\Users\Administrator\Desktop\diva-dsh` 下真实执行；失败与已知 flaky 照实写。

## 1. 静态检查

```
node --check plugins/dsh-assistant/work/domain.js
node --check plugins/dsh-assistant/work/goals.js
node --check plugins/dsh-assistant/work/index.js
node --check plugins/dsh-assistant/work/tool.js
node --check tests/assistant-work.test.mjs
```

五条全部退出 0（无输出）。

## 2. 本任务测试

```
node --test --test-timeout=60000 tests/assistant-work.test.mjs
```

`tests 23 / pass 23 / fail 0 / skipped 0`，退出 0（E5a 收尾时补了「信封：complete/advance 顶层字段优先，input 回退」1 项——页面按契约 §8 发顶层 `satisfied`，原实现只认 `input.satisfied` 会让「完成」按钮 400）。

覆盖：原话不改写、成功条件必填、`expectedVersion` CAS、状态不能经 upsert 绕过、`advance` 去重与幂等、`complete` 逐条覆盖（变异后必红）、暂停/恢复级联与重启、running 只回写不续排、失败终结也续排、等待不续排、允许时段物化与非法输入点名、决策锚点三条（挂 ticketId / skipped 续排 / 迟到 ticketId）、损坏 `allowedWindows`、坏 `goals.json`、五个动作信封、工具只绑主会话与释放、`/api/goals` 护栏与 `/state` 带 `goals`、最小假件无 `effect`/无工具注册面不炸、domain 投影。

## 3. 同插件全套

```
node --test --test-timeout=120000 tests/assistant-contract.test.mjs tests/assistant-task.test.mjs tests/assistant-work.test.mjs tests/assistant-scheduler.test.mjs tests/assistant-trace.test.mjs
```

`tests 91 / pass 91 / fail 0 / skipped 0 / duration_ms 6049`，退出 0（含 host-orchestration 的 E1/E3 契约与派工测试、E6 trace 计数）。

## 4. 全量回归

```
node --test tests/*.test.mjs
```

两轮：

| 轮次 | tests | pass | fail | skipped | 退出 | 说明 |
| --- | --- | --- | --- | --- | --- | --- |
| 早期（本轮改动前） | 1695 | 1685 | 0 | 10 | 0 | 87.8s，全绿 |
| 最终（含本轮新增与降级可见改动） | 1722 | 1712 | 0 | 10 | 0 | 82.2s，全绿 |

中间一轮（1721 项）只挂了 **已知 flaky** `tests/memory-plugin.test.mjs:2408`「Bilibili network refresh does not block unrelated memory writes」（708ms）；lead 开工时已声明它与本任务无关，最后一次全量该用例已通过。`tests/assistant-*` 无失败。

## 5. 变异检查

```
node .artifacts/assist-epic/e4-mutation-check.mjs
```

把插件与测试复制到临时目录，逐条破坏关键规矩后跑定向用例，**8/8 都变红**：

1. 完成守卫：不检查缺失条件 → `complete：成功条件逐条覆盖` 红；
2. 执行去重：同一 ticketId 重复记进度 → `advance：进度与 lastRun` 红；
3. 幂等：不返回第一次结果 → 同上红；
4. 终结即标 done → `回写：running 只更新 outcome` 红；
5. 锚点：不认决策 `triggerIds` → `工单锚点：从决策 triggerIds 自动挂 ticketId` 红；
6. 物化：不校验非法允许时段 → `续排：损坏的 allowedWindows` 红；
7. 暂停不级联安排 → `暂停/恢复：安排级联` 红；
8. 坏存储当成空库 → `坏 goals.json` 红。

## 6. 隔离实例（真宿主，3092）

```
node .artifacts/assist-epic/e4-isolated-host.mjs
```

独立 `DSH_HOME=.artifacts/dsh-assist-verify-home-e4`、profile `assist-verify-e4`（从 `superagent-local` 复制）、端口 **3092**；脚本自起自停。

| 步骤 | 结果 |
| --- | --- |
| 匿名 `GET /dsh-assistant/api/goals` | **401**（护栏生效） |
| token 登录 | **303** |
| `GET /dsh-assistant/api/state` | **200** `{ok:true, adapter:'dsh', goals:0, schedules:0}`（服务真在） |
| `POST /api/goals` upsert（页面同一信封） | **200** `goal_9eda604b82b1`，version 1 |
| `POST /api/goals` advance | **200**，version 2，progress 1 条 |
| `GET /api/goals?status=active` | **200**，1 条 |
| `GET /api/state` 再取 | 200，`goals:1` 且含刚建目标 |
| `GET /orchestrator/api/decisions?limit=1`（带 `x-orchestrator-request: 1`） | **200**，`items:0`（工单锚点读的就是这条；隔离历史为空） |
| `POST /api/goals` pause 用过期 `expectedVersion:1` | **409** `version_conflict` |
| 收尾 | 进程已杀，`Test-NetConnection 3092` 为 False；3082 全程未动 |

## 7. 未验证（与 summary 一致）

- 真实 source 触发一次 E3 派工、决策落库、E4 自动挂 `ticketId` 的活链路：隔离历史为空，只有夹具覆盖；留给 E7 端到端。
- 真实 DSH `schedule.delete/create` 下暂停/恢复失败分支：E1 契约测试覆盖底层，E4 只把失败收进 `problems`。
- 3082 真实面板未重启、profile 注册未执行（红线；交给 lead/E7）。
