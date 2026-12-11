# DV-EVAL-007 Pi Agent 端到端工作台

真实的 Pi CLI 装载固定提交的 pi-mempalace 扩展，模型自行决定是否查记忆和使用何种查询。答题和评分共用 Diva 的 OpenDesign 凭据、DeepSeek V4.1 Flash 和本机 7892 代理。

冒烟验证找回预存口令。另取 Diva 第 1 批的一道可答题和一道拒答题，Pi 两题均调用原版记忆工具，经同一 rubric 评分为 1/2，Diva 对应为 2/2。

DV-EVAL-008 的 10 批已经全部评分。启用原版启动记忆注入的 Pi 答对 88/100，Diva 补读版 82/100。跨会话题为 12/15 对 7/15，时间推理为 12/14 对 10/14，拒答为 12/14 对 13/14。完整报告在 `.artifacts/eval/pilot100-pi-mempalace-7892/report.md`。
