# 验证

- Pi CLI 0.80.7，pi-mempalace 0.2.1 原版提交 `8395f5443f1679c94e81067f627f572d956ee284`。两边答题使用 DeepSeek V4.1 Flash，走同一 OpenDesign API 槽位。Pi 用其原生 JSON 事件读取答案和工具轨迹。
- 冒烟通过，关闭启动注入后实际调用记忆工具两次并回答测试口令。证据在 `.artifacts/eval/pi-agent-4e5ee9ed-e17c-4170-a7ae-a1e9ff3abe89/`。
- 原版启动注入开启时，两道真实题均有两次记忆工具调用。可答题 `001be529` 两边均判对，拒答题 `031748ae_abs` Pi 把相近职位的人数当成答案而判错，Diva 判对。Pi 评分见 `.artifacts/eval/pi-agent-f9ca5845-6e12-4b5e-ac89-92c3284b4f4a/score-2bbbe89f-e75a-4659-bfd9-670866f29981/`。这两道题用于验证流程。
- 从 Diva 运行记录选择批次与题号、关闭启动注入的另一轮实测中，Pi 调用记忆工具四次，正确找回原话，工具错误为 0。证据在 `.artifacts/eval/pi-agent-ce6ee9ac-08e8-4898-a074-929036f0eb02/`。
- LongMemEval 专项测试 5/5 通过，其中包括共享凭据与可序列化 provider 配置的隔离断言。脚本语法检查通过。全量 Pi 答题对照尚未运行。
- 可答题与拒答题的 Pi 和 Diva 评分 manifest 记录一致的官方 evaluator SHA-256。检查 Pi 运行的 19 个文本产物，未发现凭据原值。
- 根仓 `npm test` 未输出汇总。加超时与强制退出参数复跑，2,052 通过、72 失败、62 取消、8 跳过。结果见 `.artifacts/eval/pi-agent-npm-bounded.log`。
- 全量对照重用 Diva 补读版相同的 10 批题目，已核对共 100 个唯一题号、DeepSeek V4.1 Flash 和同一评分脚本 SHA-256。Pi 使用 OpenDesign 凭据与 7892 代理，每批独立答题和评分，遇到缺失答题时仅重跑缺失题。全量运行目录为 `.artifacts/eval/pilot100-pi-mempalace-7892/`。
- 全量运行退出码 0。逐批复核答题和评分文件，每题各出现一次，各批评分器摘要与 Diva 一致。第九批的两题补跑已合并。Pi 88/100、Diva 82/100，其中仅 Pi 答对 11 道，仅 Diva 答对 5 道。可答题为 76/86 对 69/86，拒答为 12/14 对 13/14。
