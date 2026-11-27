# 验收

1. 保持 DeepSeek 已登录，无需另填 DEEPSEEK_API_KEY。
2. 个人助手运行简报，Today 出现推荐卡，依据可读；状态里公开搜索不再统一失败。
3. 本轮真实结果：搜索24条、推荐6张且6/6带依据、邮件5条、警告0。
4. 原生搜索设置仍控制 Messages/Search API、端点、模型、数量；非 DeepSeek 提供器继续经 web.search。
5. 账号凭据必须经 resolveToken(实际端点) 获取；不跨端点、跨环境复用，不写模型上下文、文件或日志；注销后不保留缓存 token。
