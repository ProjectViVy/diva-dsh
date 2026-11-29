> 最新：后台搜索已修复并真实验证，web=24/mail=5/digest=6、basis 6/6、warnings=0。E7 更新16/18，仍有工单与追溯两项失败。以下为首次续接的历史记录。详见 ../../2026-11-assistant-loop/v0.8.0-background-search-account/summary.md。

# E7 真实宿主验收续接

结论：**partial，不能关闭 DV-ASSIST-011**。鉴权已解除，3082 已按主人最新授权重启一次，18 项验收复核后 15 过、3 失败。失败是新工单未产生、悄悄话 trace 缺 ticket、真简报没有推荐依据样本。

真实问题不再是 token。助手输入使用全局 local subject 线程；它已被旧工单订阅，本次输入被 intake fanout 给旧工单，无新 accept 决策。建议虽 accepted，自己的 ticketId 没回写，trace 断链。隔离实例空库没有旧订阅，因此没有暴露此问题。

真模型简报实际跑完：mail=4、web=0、digest=0，digestStats 与空态错误可读；三条公开搜索读取失败。不能用空列表的 every 判定「所有推荐有 basis」通过。公开搜索失败的具体底层错误尚未取到，不能仅凭账号 202/403 日志断定同源。

Evolution crossSession 请求 HTTP 200，已消除此前 422 的缺参问题；约 198 秒后本轮 run 为 completed、候选数 0。候选链路验收仍 unverified（没有本轮候选样本），不得套用历史候选。

测试安排 cancelled、目标 paused；没有修改既有六条 Gmail 悄悄话，没有发布或批准 Evolution 候选。原始失败报告与复核事实均留存。

下一步归属：派工/InputEnvelope 维护者处理 local 线程隔离（独立建议不得被旧任务订阅吃掉）；助手 owner 补覆盖已有工单情况下的映射和追溯；DSH web/凭据接线维护者诊断真实公开搜索；E7 接手人修复后复验。不把恢复旧工单偷换成「创建新工单」。


18:44 充值后重试仍失败，邮件 4 / 搜索 0 / 推荐 0。提供器级同配置复现为 WEB_PROVIDER_CREDENTIAL_MISSING：默认搜索需 DEEPSEEK_API_KEY，本机只有模型的 OPENDESIGN_API_KEY；后台任务也无 DeepSeek Account 会话发起上下文。下一步为搜索接入可用独立凭据或明确适配用户现有服务，不能把充值成功等同于搜索已连接。原 E7 partial 不变。
