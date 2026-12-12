# 验收（重启宿主后）

前置：在**GUI 外的终端**跑 `npm run restart`（会中断当前会话），再 **Ctrl+F5**。

## A. 服务与路由活着

- A1 重启日志里没有 `assistant: ... todo ...` 的装配报错。
- A2 `GET /dsh-assistant/api/todos` 回 `{ok:true, todos:[]}`（空库也是成功，不是 404）。
- A3 `GET /dsh-assistant/api/state` 里出现 `todos` 数组。

## B. 建一条待办（生活侧，不需要目标）

在聊天里说一句，或直接让 agent 调工具：
「加一条生活待办：买猫粮，普通优先级。」

- B1 回包里 `id` 以 `todo_` 开头、`domain: life`、`status: open`、`lane: attention`。
- B2 `$DSH_HOME/assistant/todos.json` 里能读到这条，字段与回包一致。
- B3 页面 **不刷新也会有**（Ctrl+F5 后看）——Today 「需要注意」出现这一条，带「知道了」。

## C. 点掉即移除，档案仍在

- C1 点「知道了」→ 这一行从「需要注意」消失。
- C2 再刷新一次，它没有回来。
- C3 `todos.json` 里那条还在，`status` 变成 `done`（不是被删掉）。
- C4 失败路径：把宿主停掉再点（或用别的窗口点）→ 页面提示「这条没改成：…」，**行不消失**。

## D. 不打扰的那一档

让 agent 建一条 `lane=agent` 的待办（「我自己先查一遍资料」）：
- D1 Today 不出现它。
- D2 `todos.json` 里有，`lane: agent`。

## E. 审批档的两个键

让 agent 建一条 `lane=approval` 的待办：
- E1 Today 出现，带「同意」「不用」两枚键（不是「知道了」）。
- E2 点「不用」→ 行消失，`status` 变 `dismissed`。

## F. 读不到时说实话

临时把 `todos.json` 改成坏 JSON（先备份），刷新页面：
- F1 「需要注意」里出现「待办没读到：…」并带上原因。
- F2 **不是**「今天没有需要注意的事」。
- F3 改回备份文件后恢复正常。
