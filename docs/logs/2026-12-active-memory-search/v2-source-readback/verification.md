# 验证记录

- 主动搜索回归 2/2 通过。补读用例在旧逻辑下失败，在新逻辑下取回 20 个全局候选之外的原话。跨主体、错误话题及敏感记录未进入工具正文。MemPalace 四层检索和 LongMemEval 测试共 10/10 通过，隔离 Harness 冒烟通过。SQLite 查询计划显示实际使用主体和溯源表达式索引。
- 旧题回放覆盖 7 道目标错题、9 条人工核对的事实。新版新增显示 6 条，分别来自 6 道题。两道计数题各补回一条，剩余事实仍缺。糖类偏好原话未补回。最终回放在 `.artifacts/eval/source-readback-lx2vU0/report.json`。
- 86 道开发题的 Any@5、All@5、Precision@5 为 83/86、78/86、29.07%。30 道留出题为 30/30、28/30、30.00%。两组保持原改版指标。逐题证据在 `.artifacts/eval/active-search-replay-6wUkN3/`。
- MemPalace 与 LongMemEval 联跑 134 通过、30 失败。用同一工作树禁用补读且移除表达式索引时，133 通过、31 失败，差异只有新增回归。完整日志在 `.artifacts/eval/source-readback-focused*.log`。审计脚本仍读取近期移除的 `recall/inject.mjs`，以 ENOENT 中止。
- 根仓测试按 60 秒单测超时复跑，2,030 通过、70 失败、62 取消、8 跳过。日志位于 `.artifacts/eval/source-readback-npm-bounded.log`。
- 第一次固定源码对照中，7 道可答题从 1/7 到 4/7，3 道拒答从 3/3 到 2/3。掉分题把资深软件工程师的事实用于软件工程经理。配对证据在 `.artifacts/eval/source-readback-paired-lz8iP0/paired-grades.json`。
- 补读正文增加核对实体、角色和时间范围，以及区分历史估算的提示。最终复验的可答题为 2/7 对 2/7，拒答为对照 2/3、补读 3/3。补读组修复了摄影课和角色拒答题，同组页数题的首次查询改写后未命中正确来源。配对打分见 `.artifacts/eval/source-readback-paired-UKCPSn/paired-grades.json`。
- 全量复跑使用小样本验过的插件源码快照，逐题复制 81/100 版保存的 ActMem 和 MemPalace 状态到新的隔离目录，复用索引。答题和评分仍使用 DeepSeek V4.1 Flash，OpenDesign 经 7892 代理。十批题号、数据集与官方评分脚本摘要和上一版核对一致。
- 已核对 100 道题全部回答、评分，且题号各出现一次。正确 82 题，上一版同题 81 题。拒答两版 13/14，来源证据命中两版 96/100。知识更新 11→12，偏好 10→11，时间推理 9→10，多会话 9→7，其余类别持平。
- 第六批子进程提前结束，缺失的 3 道题由同一源码和同一输入补跑，均完成评分。原始失败记录、补跑结果、汇总报告和配对数据在 `.artifacts/eval/pilot100-source-readback-7892/`。正式宿主重启后的表现仍待验收。
