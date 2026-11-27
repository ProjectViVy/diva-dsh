# 验证证据

- 主人先授权限定验收，再明确「允许你重启自己处理」。18:28 按此重启 3082，一次；launcher PID 32664。日志 `.artifacts/e7-dev-real.{out,err}.log`，凭据不复制进文档。
- `.artifacts/assist-epic/e7-real-first-attempt.json` 保留首次脚本结果（5 个失败，含脚本误判）。`.artifacts/assist-epic/e7-real-recheck.json` 是同一建议的只读/API 同键复核；最新 `e7-real.json` 为 partial，18 项 / 15 通过 / 3 失败，`initialResult` 保留改判来源。
- 目标 goal_707a80899ff5；安排 sch_ba7c8653da6b：v1→v2，重放 v1 得 409 version_conflict；trace 五键齐全、upstream 指目标。收尾状态分别 paused / cancelled（目标服务无 cancel，未伪造完成）。
- 唯一新建验收建议 whisper_ccc147146397；内部 triggerId=6ef725f1b388f81eaaf8ff2c1ac94e2e。真实 trigger source=local、human=true，故没有退回 not_human 问题。
- SQLite disposition.fanout=[c0674ee29a6bff721e5989ed8f556710]，这是历史工单；没有本轮 trigger 的新 decision。已读取真实 ticket.inputs 证据保存在 recheck 文件。接受重放 duplicate=true，同 trigger；未创建第二条建议或输入。
- 真实 trace downstream 只有建议状态历史，无 ticket；missing 包含 decision 和 ticket。不能声称完整闭环。
- 真简报 digestRanAt=2026-11-25T10:29:47.604Z；带 date=2026-11-25 的 Today HTTP 200；mail=4、web=0、digest=0，warnings 三条公开搜索读取失败。保留状态/空态，非空推荐与 basis 样本未通过。
- Evolution 本轮 dream_6d100495-d62e-4ef1-b7df-c46bb146cd19，run_42792217-62ba-480e-a0c7-de1082653b87：HTTP 200，completed、0 candidates；证据 e7-real-evolution.json。无批准/发布操作。
- 验收脚本修复：Today 必需 date；digest/digestRanAt/digestStats 正确字段；HTTP 200 ok:false 失败；basis:null 不通过；accepted→ignore 应 409；triggerId 从本轮存储只读获取；工单同时查 open 和 ended；同任务输入串旧工单不能算新建；finally 取消安排/暂停目标。
- 回归先红后绿；最终助手六套+验收脚本 **120/120**，node --check 与本轮文件 diff --check 通过。日志 e7-continuation-final-tests.log。
- 本轮中间全量 **1762 / 1747 pass / 5 fail / 10 skip**；五项 source-runtime 的 CRLF/LF 断言，证据 e7-continuation-full-tests.log。后续只调整验收器日期/事实读取，最终重跑相关 120 项，没有宣称全量绿色。

未验证：公开搜索底层错误码、非空真推荐 basis、本轮 Evolution 候选及其助手反向关联；本轮未做真实浏览器视觉验收。归属及前置修复见 summary.md。


## 充值后重试（2026-11-25 18:44）

主人原话：「我看了一下，好像是没钱了。我刚充钱了，你可以再试试」。仅再次 POST digest，未派新工单、未改配置、未重启。约 8.4 秒完成；run.ok=true、newDigest=true，mail=4/web=0/digest=0，仍有三条公开搜索失败。真实结果 `.artifacts/assist-epic/e7-digest-after-topup.json`。

只读检查：当前托管凭据有 OPENDESIGN_API_KEY，没有 DEEPSEEK_API_KEY；环境与现有 .env 也未发现后者。默认 web.searchProvider=deepseek-official、web-search-deepseek.apiKeyEnv=DEEPSEEK_API_KEY；个人助手后台直接调用 web.search，不带 agents.currentInitiator，因此不进入 DeepSeek Account 会话 token 分支；聊天模型的 opendesign 凭据不会自动复用。

使用实际已构建的 DeepSeekSearchProvider、默认搜索配置和当前托管凭据，按相同后台分支只读复现得到 WEB_PROVIDER_CREDENTIAL_MISSING。证据 `.artifacts/assist-epic/e7-search-credential-probe.json`。这是提供器级复现；宿主 worker 当前仍吞掉异常码，只暴露「读取失败」，不能冒称从该请求直接取到了错误码。当前至少存在独立搜索凭据缺失，充值并不会自动把模型凭据接到搜索。
