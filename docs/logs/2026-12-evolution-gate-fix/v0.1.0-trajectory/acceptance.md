# 重启后验收（由主人执行）

前置：`npm run stop && npm start`（**会话内不能做，会杀掉本会话**），然后硬刷新面板。

## A. 补丁是否真的生效

| # | 检查 | 期望 |
| --- | --- | --- |
| A1 | `grep -c "older characters omitted" plugins/dsh-continual-harness/lib/types/store.js` | ≥ 1（旧的 `showing the first` 应为 0） |
| A2 | `grep -c "trajectoryLine" plugins/dsh-continual-harness/lib/types/store.js` | ≥ 1 |
| A3 | `grep -c "did not fold the history" plugins/dsh-continual-harness/lib/types/driver.js` | ≥ 1 |

## B. gate 行为（要一段真实的长会话）

在一个**新会话**里正常干活，直到满足任一条件：

- 累计 25 个助手轮次（`turnInterval` 默认 25），或
- 发生一次 **成功** 的 compaction（失败的现在不会触发）

| # | 检查 | 期望 |
| --- | --- | --- |
| B1 | `$DSH_HOME/harness/reviews.jsonl` 末尾新增一条 | `trigger` 为 `turn-interval` 或 `compact` |
| B2 | 该条的 `rationale` | **引用的是最近的工作**，不是会话开头的文档/上下文 |
| B3 | 进化 → 白日梦页「运行状态」卡 | 显示该判定、时间与 rationale |

**B2 是这次修复的验收核心**：修复前 rationale 会写
「Only a compaction checkpoint and a completed design-doc edit are visible」——
如果重启后仍然出现这种只描述开头的句子，说明修复未生效或还有第三个缺陷。

## C. 若 gate 命中（产出候选）

| # | 检查 | 期望 |
| --- | --- | --- |
| C1 | `reviews.jsonl` 的 `outcome` | **`staged`**，不是 `failed` |
| C2 | 进化 → 审批页 | 出现该技能候选，可展开 diff |
| C3 | 进化 → 白日梦「已发布技能」 | 只有**批准后**才出现 |

C1 是 fork 专属修复（上游 PR 不含此项）：修复前成功暂存会被记成「执行失败」。

## D. 回滚

代码：`git -C plugins/dsh-continual-harness checkout a7bd542`（回到原版）+ `npm run setup:continual-harness` + 重启。
若 M 版本已合并，也可 `git revert c813914`。

## 已知未验证项

- 修复后 gate 是否真的会 `approve` 一次 —— 无数据，别把「没 approve」直接当成失败。
- 单次 gate 输入会从 6,000 涨到 12,000 上限；若出现 `timed out after 120000ms`，先看是不是这个原因。
