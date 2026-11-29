# 后台简报账号搜索接线修复

已实现并在真实宿主验收通过。后台无需存活的 Agent/Session，也能显式复用已登录 DeepSeek 账号搜索。真实一次简报：web=24、mail=5、推荐 6 张，basis 6/6、warnings=0，约 21.8 秒。

根因：原生提供器只在发起会话 provider=deepseek-account 时请求账号 token，后台直接 web.search 无此上下文，退到未配置的 DEEPSEEK_API_KEY。充值未解决这层接线。

最简方案：在 dsh-daily 内建立后台适配层，读取实时 web/search 设置，复用 DSH 原生 Messages/Search API 提供器，显式交账号服务 resolveToken 校验目的端点。不伪造会话，不复制网络协议，不保存 token。备选是改 DSH 全局认证规则，影响更广，未采用。

未完成事项不属本次搜索修复：E7 输入串旧工单、悄悄话 trace 缺 ticket；Epic 保持 partial（16/18）。全量仍有五项 source-runtime CRLF/LF 断言失败，未宣称绿色。
