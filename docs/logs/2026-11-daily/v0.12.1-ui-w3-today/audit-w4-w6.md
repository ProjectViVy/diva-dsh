# 审计 — W4/W5/W6 现状（2026-11-26，改代码前先看真实代码）

结论先给：**这三页比计划假设的完整得多**。计划按「原型 43 个 REQ」推的缺口，实际代码里大半已经存在，只是长得旧（老 `.dl-goal-*` / `.dl-sched-*` 样式），不是能力缺失。所以 W4–W6 的性质从「建功能」变成「换皮 + 补两三个真空缺」。

## W4 工作页（`WorkView` `4304`、`renderGoalItem` `4116`、`renderGoalDetail` `4143`）

已有的（不是我做的新东西，读代码确认）：

- 目标列表 ↔ 详情两栈，`openId` 切换，整行是按钮
- 成功条件逐条勾选（本地 `satisfied` 状态），勾不满时给「还差 N 条」提示，勾满且状态 `active` 才出现「完成」
- 动作按状态给：`active → 推进/暂停`、`paused|blocked → 恢复`（`goalActionsOf`）
- 推进要写备注，空备注拦下并给 `invalid_input`
- 完成走 `POST /goals {action:'complete', satisfied:[...]}`，带 `expectedVersion`（乐观锁）
- 关联安排列表（`schedule.goalId` 反查）+「打开任务页」互跳
- 最近运行（`goal.lastRun`，来自 `/state`）+ 追溯入口
- `blockedReason` 恢复后不删，改称「上次卡住的原因」

本轮补的：**工单区 `未接入`**（`.dl-sec` + 计数字样「未接入」+ 一句「现在只能从追溯里看单张工单」）。没有列表数据源就不摆空列表，避免「没有工单」这种假结论。

真正还缺的：视觉统一（四个区块还是老 `.dl-goal-section`，没换成 `.dl-sec` 头）。属可选，不影响可用。

## W5 任务 + 追溯（`TasksView` `3893`、`scheduleActionsOf` `4463` 区、`TracePanel` `4903`）

已有的：

- 改期走 upsert 并保留原字段（测试 `改期走 upsert，带上原字段与新的 at` 已绿）
- 暂停/恢复/取消按状态给按钮，周期安排不给改期（测试已绿）
- 读取中 / 宿主没响应 / 还没有安排 三态分开（测试已绿）
- 追溯五键（upstream / downstream / missing / degraded / …）都在渲，降级块也保留

真正还缺的：

1. `TasksView` 还是行卡片（`.dl-sched-row`），不是表格；没有排序与「只看未完成」
2. `TracePanel` 还是页面内嵌面板，没进 `Dialog` 抽屉
3. 详情三段（从哪来 / 卡在哪 / 她做过）现在靠追溯面板承担，任务行本身没有「为什么」

## W6 悄悄话（`WhisperView` `4591`、`whisperActionsOf` `4463`）

已有的（比计划假设的多）：

- 两步忽略**已经实现**：`ignore_once`（`scope:'once'`）与 `ignore_always`（`scope:'always'`），文案分开（「已忽略这一条」/「已永久忽略，之后不再提」）
- 幂等键 `id@version`，`duplicate:true` 照实说
- `blockedReason` 原文显示，没给就说没给
- 依据可展开，且只来自 `evidence`，空就说「这条没有依据」

真正还缺的：三区切分（她注意到的 / 她按什么写 / 最近处理）+ 未决计数徽章（`.dl-tab-count` 样式在 `228`，但没接数据）。

## 对后续排期的修正

| 原计划 | 修正后 |
| --- | --- |
| W4 建工作页闭环 | 已完成大半，剩视觉统一（可选） |
| W5 建任务表 + 追溯抽屉 | 只剩「表格化 + 排序过滤」「面板进 Dialog」「任务行为什么」三件 |
| W6 建悄悄话三区 | 只剩三区切分 + 计数徽章 |
| W7 月历 | 仍是完整新建（`CalendarDialog`），且 `/days` 重启前 404 要走降级 |
| W8 ⌘K + 单栏 | 仍是完整新建；⌘K 要绕开假宿主的 `addEventListener` 缺失 |

## 断言地图

子代理交付了 `docs/research/diva-daily-ui/test-map.md`（727 条断言逐个定位到 test 名 + 行号，含 `byClass` 全等比较的 97 处落点）。W5 的表格化会打穿 1694/1741/1750/1808/1813，追溯改 Dialog 会打穿 2945 — 这两组必须与代码同提交改，不能拖。
