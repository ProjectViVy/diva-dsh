# 验证

## 跑过的

| 命令 | 结果 |
| --- | --- |
| `node --check`（`todo/domain.js`、`todo/items.js`、`todo/tool.js`、`todo/index.js`、`dsh-assistant/index.js`、`dsh-daily/client.js`） | 6 个文件全 0 |
| `node tests/assistant-todo.test.mjs` | **15 / 15 pass** |
| `node tests/daily-client.test.mjs` | **101 项 / 97 pass / 4 skip / 0 fail**（改前 98/94/4/0，新 +3 例） |
| `node tests/assistant-contract.test.mjs` | **30 / 30 pass**（`/state` 加 `todos` 后未破契约） |

`assistant-todo` 覆盖：新建必填与缺省、九种坏输入、排序（优先级 → 到期 → 新建时间）、域/目标/档位/状态过滤、补丁禁用归属与状态、CAS 冲突、`move`、完成/搁置幂等且档案保留、`remove` 幂等、坏 JSON → `dependency_missing`、工具动作映射、路由信封与护栏（本机 host / 同源 / 坏 JSON / 会话拒绝 401 / 未知路径 404）、`DSH_HOME` 缺失降级、`dispatch` 信封。

`daily-client` 新增三例：待办进「需要注意」并点掉后消失（断言 POST 体是 `{action:'complete', id}`）；审批档给「同意 / 不用」且否决走 `dismiss`；待办接口失败时出现「待办没读到」并带原因。

## 反向验证

拆掉 `TodayView` 里 `needRows` 的 `...todoRows` → `daily-client` **2 红**（「待办要进需要注意」「审批项也要进需要注意」），恢复后回到 97/101。说明合流那两例真的钉住了行为，不是摆设。

## 没跑

- 根全量 `npm test`：本机 `node --test` 撞 Windows 沙箱命名管道限制（EPERM），按仓库既有做法用单文件直跑代替。
- 真机截图 / 真页面点按：宿主 3082 仍是旧进程，新路由要重启才注册；现在打开页面 Today 会显示「待办没读到：HTTP 404 / 未知操作」，这是预期，不是缺陷。

## 未验证（重启后要看的）

1. `assistantTodo` 服务与 `/dsh-assistant/api/todos` 在真宿主可用（单测只覆盖了假 ctx 的装配）。
2. `assistant_todo` 工具出现在主会话工具表、模型按 schema 调通。
3. 真页面视觉：行高、徽章、窄栏、深色；与既有派生项混排是否好读。
4. 工作侧待办真机没有目标可挂（live `goals.json` 只有一条 paused 的 E7 目标），验收先走生活侧 `goalId` 为空的条目；工作侧等阶段二/三的目标列表。
5. 历史日期下待办不显示（按设计只画今天），真机上没有被验证过一眼。
