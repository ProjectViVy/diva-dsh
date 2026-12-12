# 验证：`daily_board` 补 `goal_create`

## 命令与结果（2026-12-11 18:4x，本机沙箱 workspace-write）

| 命令 | 结果 |
| --- | --- |
| `node --check plugins/dsh-daily/board-tool.js` | exit 0 |
| `node --check plugins/dsh-daily/index.js` | exit 0 |
| `node tests/daily-board-tool.test.mjs`（实现前） | **2 fail / 22 pass**：`goal_create` 未被处理（`ok:false`，`dependency_missing` / `invalid_input`），红在功能缺失而非笔误 |
| `node tests/daily-board-tool.test.mjs`（实现后） | **24/24 pass / 0 fail** |
| `node tests/daily-board.test.mjs` | **15/15 pass / 0 fail** |
| `node tests/daily-client.test.mjs` | **98 项 / 94 pass / 4 skip / 0 fail**（未改客户端，回归确认） |

## 覆盖到的契约

1. happy path：`statement` 与 `successCriteria` 原样交给 `assistantWork.upsert`，返回 `{ok:true, goalId, goal:{id,statement,status,successCriteria}}`；不需要 `goalId`。
2. 服务缺失：`ctx.get('assistantWork')` 为 `undefined` → `dependency_missing`，不抛、不写半条目标。
3. 输入不合格：缺原话 / 缺条件 / 条件只有空白 → `invalid_input`，且三次都没打到服务。
4. 服务拒绝：服务回 `invalid_input` 时原样透出，不包装成成功。

## 未验证

- **3082 真机**：`board-tool.js` 是宿主常驻代码，旧进程里没有 `goal_create`；要主人在外部终端 `npm run restart`，重启后由主会话实际调用一次才算端到端。
- 全量 `npm test` 未跑：本机沙箱下 `node --test` 的 runner 会撞命名管道限制（既有问题，见 TODOLIST 多条记录）；本轮按改动面跑了 board-tool / board / client 三套 + 两个 `node --check`。
