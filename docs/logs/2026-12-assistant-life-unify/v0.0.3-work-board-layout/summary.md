# v0.0.3 工作页：看板降级为布局，卡片搬进助手库

- 条目：DV-LIFE-003（四阶段中的阶段三）
- 时间：2026-12-11 19:46–20:20（Asia/Shanghai）
- 状态：**实现 + 自测完成，待与阶段一/二一起重启验收**

## 为什么改

阶段三之前，同一个看板有两条写路径：网页把卡片写进 `daily/boards/<goalId>.json`，`daily_board` 工具在 3A 之后把卡片写进 `assistantTodo`。工具与页面各信一份，重启到一半就会「工具写的卡，页面看不见；页面删的卡，工具还在」。所以这一阶段的真正目标是**封掉双真相**，顺手把卡片放进总体待办库（生活侧同一件事已经在用）。

## 做了什么

### 3A 数据层

1. `board.js` 升 schema **2**：读 1 与 2，写永远 2；落盘前 `layoutOnly()` 清空 `cards`——看板文件从此只存列。
2. `board-tool.js`：
   - `card_*` 转发 `applyCardCommand` → `assistantTodo.upsert/move/remove`；新卡 `lane:'agent'`、`source:{kind:'agent'}`，不打扰主人；`focus` 回 `{columnId, cardId: todoId}`。
   - `read` 多回一份 `items`（待办 / 持久化的投影）；`listBoards` 的每列条数从两份库现算。
   - `column_remove` 先查库：列里还有条目就 `invalid_input`，不让「删了列、里面那几条也跟着消失」。
   - `applyBoardCommand` 删掉四个卡片分支：只认 `column_*`，`card_*` 明确拒绝（留着就是死分支，看着像写进去了）。
3. 归列规则抽成 `columnIdOfItem`，与页面 `columnOfCard` 同一套（两边各一份，注释互指）。

### 3B 页面

1. `client.js` 新增投影层：`workTodoRowsOf` / `workPersistRowsOf`（白名单、非工作侧与 `dismissed`/`closed` 不进）、`columnOfCard`、`projectBoard`（含 `unplaced` 计数）、`layoutOf`（保存时只发列）。
2. `fetchWorkState` 读 `/state` 的 `todos` / `persists`；缺了按**失败**算，不摆一块「空看板」。
3. `WorkView`：`columns = projectBoard(layout, 目标下的 todos, 目标下的 persists)`；卡片动作全部改调 `/todos`（持久化走 `/persists`）：
   - 加卡：普通列 `lane:'agent'` 待办；「持久化」列多一个必填「到点要它做什么」，空着不加。
   - 改卡：待办改 `title/note`，持久化改 `title/instruction`。
   - 挪卡：进语义列顺手改状态（`done`→`done`、`doing`→`doing`、`todo`→`open`），进自定义列只改归位；拖去「持久化」列被拒（要长期做就新建持久化）。
   - 删卡：待办 `remove`（真删）、持久化 `close`（收起，记录留在库里）。
   - 持久化卡片 `draggable:false`、编辑器里没有移列，按钮文案变「收起这条 / 真的收起」。
4. 列操作（加 / 改名 / 删）仍走 `/boards`，整板 CAS，body 只带 `{id,title,kind,cards:[]}`。
5. 页脚：这块看板没有「持久化」分区时，照实写「有 N 条长期条目没处放」。
6. 写卡片撞版本：提示「这条刚被别处改过」→ 关编辑器 → 重读 `/state`，不让人在过期版本上再点一次。

## 一处计划内取舍

旧 schema 1 看板里的 `cards` 不会迁移进待办库：读得出来但不显示，第一次保存布局时清空。理由是没有自动迁移的准确映射（哪张卡是待办、哪张是持久化、要不要打扰主人，全得人决定），自动猜一个反而是造假。当前 `$DSH_HOME/daily/boards/` 为空，所以实际没有数据损失；以后若有人手上有旧板，卡片还在旧文件里（schema 1 原样），可以照着重录。

## 没做

- 顶部「目标切换器 → 目标列表」：现在是胶囊条（已能切目标），列表式重排在阶段四之后按需要再说，本轮不动。
- 旧卡迁移工具（见上）。
- 阶段四：持久化唤醒器（`scheduleId` 绑定、`run-result` 回写分档、宽口径补偿）。
