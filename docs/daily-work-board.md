# 工作页看板（每目标一块，Trello 式）

> 状态：2026-12-09 实现（DV-UI-032）；2026-12-10 加工具面 `daily_board`（DV-UI-033）。
> 产品决定由主人 12:0x–12:36 拍板；实现面在
> `plugins/dsh-daily/{board.js,board-tool.js,index.js,client.js}`，验收见 `docs/logs/2026-12-daily-work-kanban/`
> 与 `docs/logs/2026-12-daily-board-tool/`。

## 1. 决定

- **目标 = 看板（epic）**。工作页顶部是目标切换器；选中一个目标就在下面展开它的看板。
- **卡片 = 故事（story）**。看板默认四列：**待办 / 进行中 / 持久化 / 已完成**（`col_todo/col_doing/col_persistent/col_done`），可追加自定义分区。
- **支持新建目标**：原话 + 完成条件（≥1 条，契约 §5），创建后自动选中它的新看板。
- **工单 / 执行 · 回执占位全部退役**：工作页不再摆「未接入」；单目标的最近运行与关联安排在「目标详情」里。

## 2. 目标状态 vs 卡片列

两套词分开：

| 层 | 词表 | 谁管 |
| --- | --- | --- |
| 目标生命周期 | `active / paused / done / blocked` | `dsh-assistant` 目标引擎（`GoalRecord`） |
| 卡片（story）分类 | 待办 / 进行中 / 持久化 / 已完成 + 自定义 | 工作页看板 |

- 卡片拖进「已完成」**不会**把目标置 done；完成目标仍要「目标详情」里逐条勾满成功条件（契约 §5 守卫不变）。
- 目标 done/paused 时看板仍可整理（看板是规划层，不是目标状态机的一部分）。
- 「持久化」列的语义：长期、反复做、不急着结束的事；只是列名，不改变卡片行为。

## 3. 数据归属与取舍

**选择**：看板单独存放，一个目标一个文件：

```
$DSH_HOME/daily/boards/<goalId>.json
```

**备选**：在 `GoalRecord` 上加 `board` 字段，通过 `/dsh-assistant/api/goals` 读写。少一个存储和路由，但代价是 `GET /state`（任务页、悄悄话页也读它）与 `assistant_goal` 的 list 会带上所有目标的全部卡片，最多 200 张/目标；还要改已冻结契约的投影与目标状态机。

**依据**：看板是「工作」页自己的规划层；目标引擎（`plugins/dsh-assistant`）零改动，列表上下文不膨胀。看板与目标按 `goalId` 软关联；当前没有目标删除 API，孤儿文件无害，回滚代码时数据保留。

## 4. 文件与 schema

```json
{
  "schema": 1,
  "goalId": "goal_…",
  "version": 3,
  "updatedAt": "2026-12-09T04:10:00.000Z",
  "columns": [
    { "id": "col_todo", "title": "待办", "kind": "todo", "cards": [
      { "id": "card_…", "title": "先做第一件事", "note": "" }
    ] },
    { "id": "col_doing", "title": "进行中", "kind": "doing", "cards": [] },
    { "id": "col_persistent", "title": "持久化", "kind": "persistent", "cards": [] },
    { "id": "col_done", "title": "已完成", "kind": "done", "cards": [] }
  ]
}
```

- `kind`：`todo / doing / persistent / done / custom`；自定义列 `custom`。
- `id` 形状：`col_[A-Za-z0-9-]{1,48}`、`card_[A-Za-z0-9-]{1,64}`、目标 `goal_[A-Za-z0-9-]+`。
- 上限：12 列、200 张卡、列标题 40 字、卡标题 200 字、备注 1000 字；POST 体 512 KB，文件读取 1 MB。
- 文件不存在 = 种子看板（`version: 0`、`persisted: false`），**读不写盘**；第一次保存才建文件。原子写、mode 0o600。

## 5. 接口（都挂在 `/dsh-daily/api` 前缀，守卫沿用既有 handler）

| 方法/路径 | 请求 | 成功 | 失败 |
| --- | --- | --- | --- |
| `GET /boards?goalId=goal_…` | — | `{ok:true, board, persisted}` | 400 `invalid_input`；503 `dependency_missing` |
| `POST /boards` | `{goalId, expectedVersion, columns}` | `{ok:true, board, created}` | 400 / 409 `version_conflict` / 503 |

- 新建：`expectedVersion` 缺省或 `0` → 写 `version:1`。
- 更新：必须给 `expectedVersion` 且等于当前版本 → 写 `version+1`；否则不写盘。
- 同一文件的读-改-写走串行队列：两个 POST 同时到，只有一个成功，另一个 409。
- 坏 JSON / 缺字段 / schema 不认识 / `goalId` 与文件名不符 / 超过 1 MB → 明确报错，**不冒充空看板**。

## 5b. 工具面 `daily_board`（2026-12-10）

聊天里管理看板的那双手。三个决定：

| 决定 | 理由 |
| --- | --- |
| 只走 `board.js` 的服务函数 | 看板规则（白名单、上限、原子写）只有一份；网页与工具写不出两种形状 |
| 一次调用改一格，宿主在同一把文件锁里读-改-写（`mutateBoard`） | 模型不用先 GET 再 POST，也不会把网页刚保存的版本覆盖掉；版本照常 `+1`，撞版本仍回 409 |
| 只挂用户可见的顶层会话 | 看板是用户的规划层；子代理 / 委派工人（`parentSession`、`origin:'subagent'`、`delegationDepth`）拿不到 |

动作：`list` / `read` / `card_add` / `card_update` / `card_move` / `card_remove` /
`column_add` / `column_rename` / `column_remove`。`column` 认 id 或标题；`position` 从 1 开始。
`list` 的 goalId 来自只读 `$DSH_HOME/assistant/goals.json`——工具不建目标、不碰 `GoalRecord`。

页面不会自己刷新：工具改完要切换目标或硬刷新工作页才看得到（网页保存同一块看板时会 409 后重读，
数据不丢）。

## 6. 页面行为

- 目标切换条：一枚胶囊一个目标（状态点 + 截断原话）；选中态与任务页「去工作页」的 `focus` 同一枚。
- 看板头卡：目标原话、目标状态徽标、完成条件条数、卡片总数、「目标详情」。
- 列：语义色点 + 标题 + 张数 +「＋ 加卡」+「⋯ 编辑列」；列底「＋ 添加卡片」；末尾「＋ 添加分区」。
- 卡片：标题 + 两行备注；点开就地编辑（标题/备注/保存/取消/← 移列/移列 →/删除 → 二次确认）。
- 拖拽：原生 HTML5 DnD，拖进列或拖到某张卡前；按钮路径覆盖键盘与触屏。
- 三态：目标读取用 `paneBody`；看板读取摆列形骨架、失败摆失败块 + 重试，不摆空四列。
- 新建目标：`DailyDialog` 弹窗；至少一条完成条件；创建失败显示后端 `code：message`，输入保留。

## 7. 失败语义

| 条件 | 行为 |
| --- | --- |
| 保存撞版本 | 409 → 提示「这块看板刚被别处改过，已刷新到最新版本」→ 重读 |
| 看板文件坏/超大/缺字段 | 失败块 + `code：message` + 重试；不显示空四列 |
| 看板读取中 | 列形骨架；不先摆空态 |
| 目标 API 不可达 | 目标失败块；不假装有目标 |
| 删非空列 / 最后一列 | 拒绝 + 说明；不删数据 |
| 新目标条件为空/重复/超 20 条 | 后端原文错误显示，表单保留 |
| 目标 done/paused | 看板仍可整理；状态徽标照实 |

## 8. 非目标

- 看板进 `GoalRecord` / 直接写 `goals.json`；工具只能通过 `daily_board` 改看板，不能建目标、不能改目标状态。
- 卡片截止/负责人/标签/附件/评论/检查清单；跨看板移动；全局搜索。
- 目标删除、看板删除、归档、撤销（卡片删除只有二次确认）。
- 新建目标自动创建调度/工单；完成目标自动把卡片挪到已完成。
- 工作页以外的页面与左栏入口改动。
- 工具改动后的页面实时推送（只靠切目标 / 刷新）。

## 9. 验收挂钩

`docs/logs/2026-12-daily-work-kanban/v0.0.1-kanban/acceptance.md` 的 A1–A12；自动化覆盖
`tests/daily-board.test.mjs` 与 `tests/daily-client.test.mjs` 的「看板 / 工作页」用例。
工具面另见 `docs/logs/2026-12-daily-board-tool/v0.0.1-tool-face/acceptance.md` 的 T1–T8，
自动化覆盖 `tests/daily-board-tool.test.mjs`。
