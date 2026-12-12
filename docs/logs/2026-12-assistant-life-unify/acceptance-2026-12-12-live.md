# 2026-12-12 重启后 live 验收（阶段一 / 二 / 三）

- 宿主：`http://127.0.0.1:3082`，重启后 launcher 日志 `vivy-dsh-superagent-local-20261211-193956-28480.log`
- 判定：**数据与接口 23/23 通过**；浏览器里的排版与点击未由我本人目视（见文末「未验证」）
- 方式：从 launcher 日志取发布地址里的临时 token → `GET /?token=…`（303 + Set-Cookie）换 cookie → 带 cookie 调**页面同款接口**。token 只在探针进程内使用，不打印、不入库；探针在 `.artifacts/tmp/`（gitignore，可重跑）。
- 旁证：本轮会话里 `daily_board` 的工具描述已是新口径（含「删分区前会先查待办库」），说明宿主进程载的是这一轮代码；`/state` 里 `problems: null`。

## A. 页面同款接口（17/17）

| # | 检查 | 结果 |
| --- | --- | --- |
| 1 | 带 token 登录换 cookie | 303 + 1 个 cookie |
| 2 | `GET /state` 带 `todos` / `persists` 两个数组 | 200，keys：`ok,adapter,schedules,goals,whispers,todos,persists` |
| 3 | `/state` 没有 `problems` | null |
| 4 | `POST /todos add` 落 `col_todo`、`status:open`、`domain:work` | 200，`todo_4a4ed389a4a4` |
| 5 | 新待办默认 `lane:attention`（能进 Today） | `attention` |
| 6 | Today 的查询 `lane=attention,approval&status=open,doing` 能查到它 | 200，count=1 |
| 7 | 加卡**没有**写看板文件（`/boards` 仍 `persisted:false`） | 通过 |
| 8 | `move` 改列并改状态 | `col_doing` + `doing` |
| 9 | `complete` 后状态 `done`、记录还在 | 通过 |
| 10 | 完成后 Today 查询里不再出现（点掉即移除） | count=0 |
| 11 | 持久化缺 `instruction` 被拒（`invalid_input` / 400，不留记录） | 通过 |
| 12 | 生活待办可不挂目标（`goalId` 留空） | 200，`domain:life`，无 goalId |
| 13 | `?domain=life` 只回生活侧条目 | count=1，工作侧 0 条 |
| 14 | `remove` 删掉两条探针 | 都 `deleted:true` |
| 15 | 收尾后 `todos` / `persists` 都空 | 0 / 0 |
| 16 | 看板目录仍为空（没为卡片建文件） | `[]` |
| 17 | `todos.json` 落点正常且收尾后为空 | `{schema:1, items:[]}` |

## B. 看板 schema 2 真实写盘（6/6）

用虚构 goalId `goal_probe-layout`（跑完移走，不碰真目标）：

| # | 检查 | 结果 |
| --- | --- | --- |
| 1 | `POST /boards` 接受带 `cards` 的入参 | 200 |
| 2 | 回包里每列 `cards` 已被清空 | `[0,0]` |
| 3 | 落盘文件 `schema: 2` 且 `cards` 为空 | 通过 |
| 4 | 读回来是同一份布局（`persisted:true`、`version:1`） | 通过 |
| 5 | 坏 goalId（`../etc/passwd`）被拒 | 400 `invalid_input` |
| 6 | 探针文件已移出 `daily/boards` | `.artifacts/removed/goal_probe-layout.json.…` |

## 探针留下的东西

- `$DSH_HOME/assistant/todos.json`：本轮新建，`{schema:1, items:[]}`（空）。
- 探针看板文件已移到 `.artifacts/removed/`（可回滚，没删）。
- 没有创建任何 persist 记录；没有动 `goals.json`、`schedules.json`、`whispers.json`。
- 动作全部用 `remove` 收尾，`todos` 回到空——下一次真实使用是干净的。

## 未验证（只能人看）

1. 工作页渲染：四列（待办 / 进行中 / 持久化 / 已完成）+ 三张示例卡，还是「读取失败」块。
2. 真实浏览器里的点击链路：卡片保存、拖拽换列、删除二次确认、持久化列加卡的第二个输入框。
3. 生活页两级（想法列表 → 持久化 / 待办）与 Today 的「知道了」按钮。
4. 窄栏、深色、长标题下的观感。

第 2–4 项在组件层由 `tests/daily-client.test.mjs`（110 例）覆盖；浏览器层需要一次目视。若出现的是空列或红字，按 `v0.0.3-work-board-layout/release.md` 的回滚步骤处理。
