# 验证证据

- `npm view @deepseek-ai/dsh dist-tags --json` 返回 `latest=0.2.2-rc.5`、`next=0.2.2-rc.5`、`alpha=0.2.3-alpha.2`。Git 官方标签与 npm 版本一致。rc.5 要求 Node >=24.9.0，本机为 26.11.0。
- 比对 rc.3 与 rc.5 的源码树。可执行逻辑变更集中在网页搜索、模型拒绝错误分类、远程会话隧道与配置目录表。现有 3 个社区插件的 DSH 版本声明均覆盖 rc.5。升级前启动器、SurfCore 及第三方安装测试合计 70/70。
- 隔离候选按锁文件安装，8 项构建检查全部通过。加载现有 25 个包依赖、26 个 bundle，运行状态正常，面板登录返回 303 并签发会话 Cookie。
- 正式安装完成 DSH 与 Superagent 构建、SurfCore 登记和 Mempalace、Continual Harness、Laputa 及适配器的安装检查。See Now 的反向补丁检查在忽略 `client.js` 时通过，该文件和插件固定提交只差一行主题 CSS。全量补丁检查因该行上下文不同而失败。
- `componentCutoverReady` 为 true，19 个本地组件缺失 0。`setup:third-party -- --check` 核对三个社区插件均已构建并登记，私有插件目录为空。
- 3082 正式进程 PID 4833，runtime、models、surfcore 等为 ready，GitHub 为 paused，错误项为空。面板登录返回 303，小组件面板和日常卡接口在认证后均为 200，响应均为 `ok: true`。
- `npm test` 共 1659 项，1650 过、0 失败、0 取消、9 跳过，退出码 0。递归子模块检查 27 个，缺失或版本不符均为 0。
- 原 profile 和数据备份于项目 .artifacts/backups/dsh-before-rc5.b5RnVMTo，已保留升级前 DSH 提交和启动器脚本。
