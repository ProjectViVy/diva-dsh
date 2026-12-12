# 发布内容与回滚

## 改了哪些文件

**修改（`plugins/dsh-daily/`）**

- `board.js`：`SCHEMA = 2`；新增 `layoutOnly()`，`saveBoard` / `mutateBoard` 落盘前清空 `cards`。
- `board-tool.js`：`applyCardCommand`（卡片 → 助手待办库）、`readBoardItems`、`columnIdOfItem`；`applyBoardCommand` 删掉四个卡片分支、`card_*` 明确拒绝；`listBoards` 条数从服务现算；`execute` 里 `column_remove` 先查库；工具 description 改口径。
- `client.js`：工作页投影层（`workTodoRowsOf`/`workPersistRowsOf`/`columnOfCard`/`projectBoard`/`layoutOf`/`cardInColumns`/`cardWriteError`）；`fetchWorkState` 读 `todos`/`persists`；`WorkView` 卡片读写全部改走 `/todos` / `/persists`；持久化列的加卡表单与卡片编辑器适配；页脚报 `unplaced`；删掉 `makeCard`/`addCardToBoard`/`updateCardInBoard`/`removeCardFromBoard`/`moveCardInBoard` 五个纯函数与导出。
- `README.md`：工作页 / 工具面 / 存储表三处口径（看板只存布局、卡片在助手库）。

**修改（根仓）**

- `tests/daily-board.test.mjs`：更新一条、新增一条（schema 2 清 cards）。
- `tests/daily-board-tool.test.mjs`：纯函数一段重写为 `applyCardCommand` + 假待办服务；三条 `mutateBoard` 改用布局命令；新增 `column_remove` 守卫。
- `tests/daily-client.test.mjs`：工作页一整段重写（布局 fixture + 记录 fixture + 假两份库），17 条。
- `docs/daily-work-board.md`：§1/§2/§2.1 归列规则 /§3/§4 schema 2/§5/§5b/§6/§7。
- `TODOLIST.md`：DV-LIFE-003 状态与验证。

## 接口变化

| 表面 | 变化 |
| --- | --- |
| `GET /dsh-daily/api/boards` | 回包里的列 `cards` 恒为空数组（读 schema 1 旧文件时仍可能是旧卡，页面不使用） |
| `POST /dsh-daily/api/boards` | 落盘只存列；带 `cards` 会被清空（不报错） |
| `daily_board` 工具 | `card_*` 不写看板文件；`read` 多回 `items`；`column_remove` 会先查待办库 |
| 页面 | 卡片增删改走 `/dsh-assistant/api/todos`，持久化走 `/persists`；`/state` 的 `todos`/`persists` 成了必需字段 |

## 需要重启

宿主插件代码（`board.js`/`board-tool.js`/插件注册），必须 `npm run restart`；`client.js` 是随宿主下发的页面脚本，重启后再 Ctrl+F5。

## 回滚

- 代码：`git checkout -- plugins/dsh-daily/board.js plugins/dsh-daily/board-tool.js plugins/dsh-daily/client.js plugins/dsh-daily/README.md tests/daily-board.test.mjs tests/daily-board-tool.test.mjs tests/daily-client.test.mjs docs/daily-work-board.md`。
- 数据：`$DSH_HOME/daily/boards/*.json` 里的 `schema: 2` 文件旧代码读不了（旧代码只认 1 与 ≥1 版本），回滚代码后这些文件会被当成「形状不对」报错。回滚前先把它们改回 `schema: 1` 并给每列补 `cards: []`（或整份移走，让种子四列重新生成）。`todos.json` / `persists.json` 与看板无关，不用动。
- 顺序：先回滚代码，再处理看板文件，最后重启；页面会回到「卡片写看板文件」的旧行为。
