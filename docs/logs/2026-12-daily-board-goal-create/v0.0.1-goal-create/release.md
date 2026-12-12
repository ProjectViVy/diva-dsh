# 发布与回滚：`daily_board` 补 `goal_create`

## 生效条件

| 改动面 | 怎么生效 |
| --- | --- |
| `plugins/dsh-daily/board-tool.js` | `npm run restart`（宿主常驻进程；旧进程里没有 `goal_create`） |
| `tests/` / `docs/` / `README` | 无运行时影响 |
| 页面 | **本轮没动 `client.js`**，不需要额外的 Ctrl+F5；看板读取沿用既有接口 |

**不要由代理自己重启 3082 的主宿主**：那是正在跑本会话的进程，`stop` 会把工具调用一起杀掉。

## 数据

- 不新增文件、不改存储形状：目标仍落 `$DSH_HOME/assistant/goals.json`（目标引擎写），看板仍落 `$DSH_HOME/daily/boards/<goalId>.json`（schema 1）。
- 回滚不需要迁移：删掉新目标没有 API（现状），但空看板文件无害；数据层没有不可逆改动。

## 回滚

1. `git revert` 本轮提交（改 `board-tool.js`、测试、文档）；
2. `npm run restart` 载入旧代码；
3. 旧代码下 `goal_create` 会回到 `unknown tool`，已建的目标与看板数据不受影响（目标引擎本来就能读）。
