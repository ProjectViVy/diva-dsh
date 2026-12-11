# DV-EVAL-002 核心记忆 LongMemEval 工作台

评测 CLI、两种只读工具、题级隔离历史导入、对照和官方评分入口已实现。真实 ActMem 退役交接和极简 agent 的本地模型协议冒烟通过。新增 OpenDesign 答题和自定义 judge，复用源码 provider 及凭据。官方单题、20 题及 500 题成绩待跑。向量基线需通过本地 embedding 实测，当前冒烟的归档检索走关键词模式。

首道官方题通过数据导入与向量索引。接入本机 7892 代理后，OpenDesign 返回答案并命中证据，DeepSeek 自定义 judge 复评分判对。真实样本触发的重复内容哈希冲突已在评测导入端修复。

100 题三组对照的 10 批均已跑完。题目从官方 S 按题型及拒答类别轮转选取。答题与评分均走 OpenDesign 的 DeepSeek V4.1 Flash 和 7892 代理。核心记忆 68/98，无记忆 18/100，Oracle 88/100，共返回 300 条答案，无执行失败。两条关键词回退按向量基线口径排除。完整汇总见 `.artifacts/eval/pilot100-deepseek-7892/report.md`。
