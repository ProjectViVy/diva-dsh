# 验证

- 先写后台认证回归，修复前缺少适配模块测试失败；实现后 5/5。覆盖无 Agent 账号认证、实时设置与 Search API 切换、注销/非批准端点走既有凭据规则、其它搜索提供器委托、使用真正 DSH 提供器检查 x-dsh-auth-token 请求头及响应映射/裁剪。
- 相关后台搜索、briefing-worker、job、today 共 **66/66**。证据 `.artifacts/assist-epic/background-search-focused-tests.log`。
- 根回归 **1767 / 1752 通过 / 5 失败 / 10 跳过**；五项为本轮之前即复现的 source-runtime CRLF/LF 断言，证据 background-search-full-tests.log。未修改这些断言或全局 Git 换行配置。
- node --check background-search.js、index.js、source.mjs 与本轮 diff --check 通过。
- 经已有授权重启开发宿主，launcher PID 22384；当前实际端口 3082。日志 `.artifacts/e7-search-fixed-dev.{out,err}.log`，未公开凭据。
- POST /dsh-daily/api/run {kind:digest}，真实模型、真实 Gmail、真实搜索、用户现有兴趣，未放样本结果或改偏好。约 21834ms 完成：run.ok=true，新的 digestRanAt、web=24、mail=5、推荐=6、withBasis=6、warnings=[]、lastError=null。
- 真实证据 `.artifacts/assist-epic/e7-background-search-fixed.json`，E7 总 e7-real.json 追加 followup 保留旧失败，当前16/18、partial。重试辅助脚本复用了 e7-digest-after-topup.json 文件名，充值后旧失败应以 e7-digest-after-topup.log 为准；修复成功有上述独立文件。

限制：实际跑通的是当前 Messages 搜索配置；Search API 切换、注销和自定义端点走自动化协议回归，未替用户修改真实端点或注销账号。没有做浏览器视觉验收，也未等待到第二天的定时执行；手动/定时使用同一 createBackgroundSearch 接线。
