# v0.0.1-source-sync DSH / Superagent / SurfCore fork 同步

- 状态：源码同步与正常启动验收通过；SurfCore 发布清单和 Windows 专用 audit 仍有独立遗留项。
- 范围：DSH / Superagent / SurfCore fork 指针，SurfCore runtime transform，QQ 记忆隔离，DSH rc.3 插件兼容，第三方插件安装与注册。
- 上游同步：DSH 固定到 `dsh-v0.2.2-rc.3`；Superagent 与 `origin/main` 一致；SurfCore `origin` 是 `vivy-dsh/surfcore`，原仓库为 `upstream`。
- SurfCore fork：基于 v0.8.9，分支 `feat/surfcore-fork-wip-20261117`，tip `7dc388860bd0952f8647638c15e1bc10e03bdd41`；未改 fork `main`、未打 tag 或发布。根 pins / gitlink 指向该 tip，`patchVersion=8`，锚点补丁保留 `sourceSha256` 漂移校验。
- QQ 记忆隔离：memory context、prompt provider、目的材料和 bridge 缓存均按 `conversationKey` 过滤；agent 映射缺失、非法 key 或服务离线时 fail closed。群圈共享、主人私聊共享仍沿用显式配置。
- DSH rc.3 插件：`dsh-continual-harness` 与 `dsh-laputa` 的 peer/runtime 依赖已更新；Continual Harness 在 rc.3 上 typecheck、build、689 项测试通过；Laputa 在 rc.3 上 peer check、typecheck、build、281 项测试通过。
- 第三方插件：`dsh-oil-ui@0.4.13` 与 `dsh-context@0.83.1` 位于 `third-party/` 并保持 tag pin。检查器现在验证 package 声明的运行时依赖是否可解析；主 `npm run setup` 会自动安装、构建并注册第三方插件。发现并修复 oil-ui 缺 `yaml` 运行时依赖导致的导入失败。
- 完整 setup：`npm run stop && npm run setup` 成功；DSH build gates 8/8、Superagent build、SurfCore 安装及 13 个 SnowLuma SDK 源文件补丁、本地组件、third-party build/register 均完成。
- 测试：根 `npm test` 为 1427 项，1425 通过、0 失败、2 跳过；QQ session bridge 定向测试 5/5；third-party 检查套件 16/16。
- 启动验收：`npm start` 后 profile `superagent-local` 正常运行；`npm run status` 的 runtime / SurfCore / voice / relay / models 等为 ready，`errors` 为空；启动日志没有插件导入或激活告警。面板保持运行。
- SurfCore audit：修正本机 `start.bat` 的 CRLF 工作树行尾后，该 guard 通过且子模块状态干净。完整 audit 为 150/153；余下 `test-console-encoding.mjs`（macOS 没有 `chcp`）、`test-update-apply-result.mjs`（macOS 没有 `powershell`）以及 `test-release-manifest.mjs`（fork HEAD 的发布清单与 758 个跟踪文件不一致，报告 27 个问题）。
- 未做真实 QQ / B站账号闭环或 GUI 操作；记忆隔离由双群、双私聊、map 缺失和离线用例覆盖。
- 本轮没有提交根仓，也没有提交或推送 SurfCore；保留工作区原有改动与暂存状态。

## 下一步

发布 fork 前需在 `vivy-dsh/surfcore` 工作分支刷新 `release/install-manifest.json` 并再次验证；Windows runner 补跑依赖 `chcp` / PowerShell 的 audit。启动器本机可正常启动，当前运行实例保持开启。
