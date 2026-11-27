# 交付

新增插件 background-search.js 并接入 index.js、加入 package.files；源码启动器 localEnvironment 提供两个已构建 DSH 原生模块路径，供独立插件解析。不安装依赖、不改上游三仓、不改用户搜索设置或模型路由。普通会话工具继续使用既有 DSH 提供器。

已按主人「允许你重启自己处理」的既有授权重启并完成真实验收；未新增目标、安排、悄悄话或工单。无 git stage/commit。

回退范围：恢复 index.js 原 search 包装、移除本轮 background-search.js 引入/package.files 项及 localEnvironment 的两个 DIVA_DSH_SEARCH_*_MODULE 项。保留其它同文件历史改动，禁止整文件回退。
