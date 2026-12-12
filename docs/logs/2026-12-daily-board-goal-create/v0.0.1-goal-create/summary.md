# DV-UI-042 交付摘要：`daily_board` 补 `goal_create`

## 需求与判据

主人 2026-12-11 18:36 在「TODOLIST 全量迁移到工作看板」前选择：**先给 `daily_board` 加建目标能力**，不再依赖在浏览器「＋新目标」里点一次。

判据：

1. 主会话在聊天里用 `daily_board` 建目标：收「原话 + 成功条件（至少一条）」，回 `goalId`；
2. 目标仍由目标引擎写 `$DSH_HOME/assistant/goals.json`，看板工具不直接写 `goals.json`、不改目标状态；
3. 失败不半写：输入不合格在工具内拒，服务拒绝原样回 `code`；
4. 权限边界不变：仍只挂用户可见的顶层会话。

## 改了什么

| 件 | 改动 |
| --- | --- |
| `plugins/dsh-daily/board-tool.js` | `BOARD_ACTIONS` 加 `goal_create`（9 → 10 动作）；新增 `createGoal(work, args)` 与 `resolveWork(ctx)`；工具描述与参数 schema 加 `statement` / `successCriteria`；`execute` 在 `goalId` 校验之前分派 `goal_create` |
| `tests/daily-board-tool.test.mjs` | 新增 2 例（24/24）：happy path 原样交参并回 `goalId`；服务缺失 / 缺原话 / 条件为空 / 服务拒绝四态 |
| `docs/daily-work-board.md` | §5b 从三个决定扩成四个（新增「`goal_create` 只走 `assistantWork.upsert`」）；动作清单与说明；§7 失败语义加一行；§8 非目标改写 |
| `plugins/dsh-daily/README.md` | 工具面「九个动作 → 十个动作」；补 `goal_create` 不写 `goals.json` 的说明 |

## 关键不变量

1. **唯一写入方**：建目标只调 `assistantWork.upsert`，工具的 `ctx.get('assistantWork')` 拿不到服务时回 `dependency_missing`，不退回自己写文件。
2. **不半写**：原话 ≤2000、条件 1–20 条且每条 trim 后非空，全部通过才打服务；服务返回的失败码原样透出。
3. **不扩权**：`goal_create` 只建目标；暂停 / 完成仍不在工具面内（走目标详情或 `assistant_goal`）。
4. **绑定不变**：`isManageableAgent` 判据未动，子代理 / 委派工人仍拿不到。

## 未做 / 限制

- 没有去重：同一条原话调两次会建两个目标（由调用方决定是否重试；`idempotencyKey` 不在本轮范围）。
- 工具建完目标后页面不自动刷新：切目标或硬刷新工作页才看得到（既有语义）。
- 本轮没动 `client.js`；「＋新目标」弹窗行为不变。
