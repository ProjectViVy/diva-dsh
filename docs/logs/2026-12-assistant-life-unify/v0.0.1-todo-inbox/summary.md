# v0.0.1 总体待办库 + Today 注意区可点

- 条目：DV-LIFE-001（四阶段中的阶段一）
- 时间：2026-12-11 19:10–19:30（Asia/Shanghai）
- 状态：**实现 + 自测完成，待主人重启宿主后验收**

## 做了什么

1. 新增 `dsh-assistant` 的待办域（`plugins/dsh-assistant/todo/`）：
   - `domain.js`：`todo_…` 记录、四组词表（域 / 档位 / 优先级 / 状态）、创建与补丁校验、投影。
   - `items.js`：`AssistantTodo` 服务，落 `$DSH_HOME/assistant/todos.json`，复用调度器的存储（单写队列 + 原子 rename + CAS）。
   - `tool.js`：主会话工具 `assistant_todo`（`add/update/move/complete/dismiss/remove/list`），只绑顶层用户会话。
   - `index.js`：`assistantTodo` 服务、`/dsh-assistant/api/todos` 路由、装配。
2. `/state` 追加 `todos` 数组（只加键，不改旧键）。
3. Today 的「需要注意」改成两段合流：**你要办的**（待办库 `lane ∈ {attention, approval}`、`status ∈ {open, doing}`，可点掉）+ **系统看到的**（原有六路派生项，仍只读）。点掉只改状态、不删记录；待办接口失败时单独说「没读到」，不冒充「今天没事」。
4. 契约文档补 §5.1（TodoRecord）、服务表、路由表、`/state` 形状。

## 与计划的一处偏离

计划写「其他想法」= 固定生活目标 `goal_life_inbox`；实现时发现 `GoalRecord` 的 ID 形状 `goal_[A-Za-z0-9-]+` 不允许下划线，且固定 ID 还得让目标服务专门认领。改成更省的形状：**生活侧待办 `goalId` 可空，空的归「其他想法」这个视图兜底分组**（不占一个假目标）；工作侧仍强制 `goalId`（工作不存游离条目）。形状更小，也避免了一个永远删不掉的系统目标。

## 没做（阶段一 B，可独立切）

待办带 `dueAt` 到期自动绑 `reminder`（`dispatch/session.js` 的 `mainSessionId`）——按计划单列，等阶段四的唤醒链一起验，免得现在先引一条没验过的投递路径。当前 `dueAt` 只做展示（行上写到期）。
