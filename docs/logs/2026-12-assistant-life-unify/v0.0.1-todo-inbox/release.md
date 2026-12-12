# 发布内容与回滚

## 改了哪些文件

**新增（`plugins/dsh-assistant/todo/`）**

- `domain.js`：记录形状、四组词表、创建/补丁校验、`projectTodo`。
- `items.js`：`AssistantTodo`（`list/get/upsert/move/complete/dismiss/remove`）。
- `tool.js`：`assistant_todo` 工具 + 只绑主会话的绑定器。
- `index.js`：`assistantTodo` 服务、`/dsh-assistant/api/todos`、装配。

**修改**

- `plugins/dsh-assistant/index.js`：import + `registerAssistantTodo` 调用块 + `/state` 加 `todos`。
- `plugins/dsh-daily/client.js`：`TodayView` 接 `todos`/`onSettleTodo`；新增 `renderTodoRow`；`DailyPage` 拉 `/dsh-assistant/api/todos` 并做点掉动作；「需要注意」合流与计数。
- `docs/personal-assistant-contract.md`：§3 服务表、§5.1 TodoRecord、§8 路由与 `/state` 形状。
- `tests/assistant-todo.test.mjs`（新增）、`tests/daily-client.test.mjs`（+3 例）。

## 接口变化（都是新增，不破旧调用方）

| 表面 | 变化 |
| --- | --- |
| 服务 | 新增 `assistantTodo` |
| 路由 | 新增 `GET/POST /dsh-assistant/api/todos` |
| `/state` | 新增 `todos` 数组 |
| 工具 | 新增 `assistant_todo`（只对顶层用户会话注册） |
| 数据 | 新增 `$DSH_HOME/assistant/todos.json` |

## 需要重启

宿主插件代码，必须 `npm run restart`；只 Ctrl+F5 不够（`index.js` 启动时把插件读进内存）。页面改动（`client.js`）Ctrl+F5 即可。

## 回滚

- 代码：`git checkout -- plugins/dsh-assistant/index.js plugins/dsh-daily/client.js docs/personal-assistant-contract.md tests/daily-client.test.mjs`，并删除 `plugins/dsh-assistant/todo/` 与 `tests/assistant-todo.test.mjs`。
- 数据：`$DSH_HOME/assistant/todos.json` 可整份删除或移走——没有任何旧模块读它，删掉不影响 goals / schedules / whispers。
- 顺序：先回滚代码再重启；旧代码不认识 `todos` 键，`/state` 也不会带它。
