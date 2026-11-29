# 本地 DSH 0.2.2-rc.5 兼容性与安装

已将原项目中的正式 DSH 从 `0.2.2-rc.3` 升级到 npm 官方 `latest` 的 `0.2.2-rc.5`（`9c2670d3b`），保留现有 profile 与数据。3082 已启动，核心服务就绪，26 个 bundle 在现有 profile 中登记。

GitHub 的 `0.2.3-alpha.2` 属于 npm 的 `alpha` 渠道。其要求 Node 24.22.3 或 26.13.1 起，本机 Node 26.11.0 满足 rc.5 的 Node 要求。

正式 `npm run setup` 已完成 DSH、Superagent 及核心依赖构建，在 See Now 补丁步骤遇到现有本地 CSS 改动。保留该改动，核验 19 个本地组件已齐，单独完成第三方和私有插件安装步骤，再启动正式实例。此前独立上游副本的旧 DSH 安装按用户新要求结束。

未验证：新版 DeepSeek 搜索真实请求及外部模型调用，未进行浏览器视觉验收。若从这份带本地 CSS 改动的工作区再跑一键安装，See Now 的补丁检查仍会命中冲突。

[DSH rc.5 发布说明](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.2-rc.5) · [Alpha.2 发布说明](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.2)
