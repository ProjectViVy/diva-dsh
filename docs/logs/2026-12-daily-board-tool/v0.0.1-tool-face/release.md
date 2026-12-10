# 发布与回滚：`daily_board` 工具面

## 生效条件

| 改动面 | 怎么生效 |
| --- | --- |
| `board.js`（`mutateBoard`） | `npm run stop && npm start`（宿主常驻进程，改了不重启不生效） |
| `board-tool.js` + `index.js` 注入 | 同上；旧进程里没有这个工具 |
| `client.js` | **本轮没动**，无需 Ctrl+F5（页面本来就有的动作不变） |
| README / docs / package.json `files` | 无运行时影响（`files` 只影响打包清单） |

**不要由代理自己重启 3082 的主宿主**：那是正在跑本会话的进程，`stop` 会把工具调用一起杀掉。

## 数据

工具不新增文件、不改存储形状：仍然只有 `$DSH_HOME/daily/boards/<goalId>.json`（schema 1）。
唯一的增量是**版本号节奏**——工具写一次 `version +1`，网页拿旧版本保存会 409 后重读（这是既有语义）。
`daily/boards/` 目前为空（还没有用户落过盘），不存在迁移。

## 回滚

1. 删 `plugins/dsh-daily/board-tool.js`。
2. 还原 `plugins/dsh-daily/index.js` 的那 4 行：`import { bindBoardTool }` 与 `apply()` 里的 `scope.inject?.(['agents'], …)` 块。
3. 还原 `plugins/dsh-daily/board.js` 里 `mutateBoard` 那一段（`saveBoard` 之后新增，不牵动其他函数）。
4. `package.json` 去掉 `board-tool.js`；`tests/daily-board-tool.test.mjs` 可一并删。
5. 重启宿主：工具消失，看板数据与页面行为回到 DV-UI-032 版（页面不依赖工具）。
6. 看板数据（`daily/boards/`）是用户数据，回滚代码时保留。

## 验收入口

- 自动化：`node --test tests/daily-board-tool.test.mjs tests/daily-board.test.mjs`
- 真机：见 `acceptance.md` T1–T8；重启后由主人在聊天里使唤一次。
