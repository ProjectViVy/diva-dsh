# 交付

从 `scripts/eval/longmemeval.mjs` 运行。本地输出包括数据指纹、逐题轨迹、官方 hypothesis JSONL 和 Markdown 报告。运行方式见 [工作台说明](../../longmemeval.md)。

OpenDesign 成为默认答题 provider。评分新增 `--judge opendesign`，使用官方 rubric 并记录实际评分模型。

官方长历史导入时，每段使用独立归档标识，保留重复段落及各自的来源。

评测 OpenDesign 路由的可重试错误最多重试 100 次，使用 Harness 的单请求超时与退避策略。

答题和评分支持 `--proxy URL`，配置仅用于评测进程。
