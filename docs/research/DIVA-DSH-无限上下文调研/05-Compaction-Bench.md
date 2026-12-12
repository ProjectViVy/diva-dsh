# 05 · Agent Compaction Bench：如何评估压缩有没有让模型退步

- 仓库：https://github.com/NightFrost42/agent-compaction-bench
- 审阅版本：`v0.4.4` / `79daa08c3411bbc62a49eef378ce2a60ec73824a`。

## 一句话
它是评测台，不是压缩器。关键价值是给不同策略跑同题对照，并把总分拆成可复核的变化。

## 它怎么做
1. **同题对照。** 运行器按配置准备题目与评测策略，适配 DSH 会话运行；能否接入取决于插件契约与宿主版本，不是「任意插件即插即用」。
2. **抽样与复现。** 采样器支持固定种子；改变种子是从已有题池换样本，不是生成新题，也挡不住针对整个公开题库调参。
3. **逐题落账。** 执行记录、完成状态与分数可追溯。汇总区分已尝试、已完成、确实触发压缩的集合；当分母或样本不同，不能直接把百分比拼成榜。
4. **配对评分。** `computePairedArmMetrics` 的二元分支分别计保持、退步、救回和两边都失败。带部分分的分支算提升、持平和下降；若想看「掉出满分」，要定义满分后另算，不能拿连续分涨跌冒充满分翻转。

## DIVA 怎么借
- 保留完整上下文基线；同模型、同题、固定工具回放、相同随机条件。记录未触发与未完成，不只挑成功样本。
- 自建「跨窗继续」题：撤回禁令或许可、过旧工具证据、不能重复的操作、归档失败。再增加不用于调参的新题与多次重复。
- 逐题报告：是否实际卸载、是否主动回查、是否读对原文、是否继续正确；成本同时看输入/缓存命中、输出、辅助调用与端到端延迟。通用分可以让一点，不能用救回题抵消断言级硬门失败。
- 示例报告仅展示报告形态，不能当实测；这份文档未执行仓库或模型。

## 源码入口
- [采样](https://github.com/NightFrost42/agent-compaction-bench/blob/79daa08/lib/sampling.mjs)
- [运行器](https://github.com/NightFrost42/agent-compaction-bench/blob/79daa08/lib/session-runner.mjs)
- [配对与满分保留](https://github.com/NightFrost42/agent-compaction-bench/blob/79daa08/lib/metrics.mjs#L114)
- [分开统计触发集](https://github.com/NightFrost42/agent-compaction-bench/blob/79daa08/lib/summarize.mjs#L319)
