# 本机启动验收

## 已完成

1. 停止运行实例后执行 `npm run setup`；DSH 8/8 build gates、Superagent build、SurfCore setup、memory palace、Continual Harness、Laputa、SurfCore adapter、本地组件和第三方插件均完成。
2. `npm run setup:third-party -- --check` 退出 0；`dsh-context@0.83.1` 与 `dsh-oil-ui@0.4.13` 均已构建并注册。检查器会报告缺失的运行时依赖，setup 会按锁文件补装。此前启动日志中的 `yaml` 导入错误已消失。
3. DSH rc.3 插件验证：Continual Harness 689 项通过；Laputa 281 项通过。版本 peer range 已覆盖当前 DSH rc.3。
4. QQ 记忆隔离自动化覆盖两个群、两个私聊、可配置群共享、缺 session mapping fail closed、purpose memory key 和 memory service 离线边界。
5. 根 `npm test`：1427 项 / 1425 pass / 0 fail / 2 skip。
6. `npm start` 启动 `superagent-local`，`npm run status` 显示核心健康项 ready、`errors` 为空；面板进程保持运行。启动日志未出现插件导入或激活警告。

## 仍需单独处理

- SurfCore `npm run test:audit` 为 150/153。fork HEAD 的 `release/install-manifest.json` 有 27 个 hash/文件集问题，需要在 fork 工作分支刷新并提交后才能通过 `test-release-manifest.mjs`。
- `test-console-encoding.mjs` 调用 Windows `chcp`，`test-update-apply-result.mjs` 调用 Windows PowerShell；在 macOS 上不可执行，需 Windows runner 复验。
- 未用真实 QQ / B站账号走完整消息闭环，也未进行 GUI 点击验收；这些不影响本机服务进程启动结论。

详细命令输出与边界见 `verification.md`。
