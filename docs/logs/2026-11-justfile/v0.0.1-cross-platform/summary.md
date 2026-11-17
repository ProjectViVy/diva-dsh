# v0.0.1-cross-platform Justfile 与 dev runner

- 状态：新增 `scripts/dev.mjs`，补齐 Justfile 的默认帮助和 `dev` 入口。
- 开发循环复用 DSH 自带的 `pnpm run dev:web` 构建与监听；监听就绪后，根入口以前台方式启动项目真实 profile `superagent-local`，参数经 Node 参数数组转发。
- 修复启动失败：上游 dev:web 默认启动 `web` profile；本机该 profile 的 `cordis.patch.yml` 是旧的顶层映射，不符合 DSH 数组格式。开发入口现绕开它，使用根仓库配置的 `superagent-local`。
- PowerShell 兼容：Windows 使用 Justfile 的 PowerShell shell；入口本身通过 `process.execPath` 调用本地 pnpm ESM 程序，不经 shell shim。
- `superagent-local` 的 boot-free `--dump-config` 检查通过；未修改或删除 `.artifacts` 里的旧 `web` 配置。
- 未增加依赖。按用户此前要求没有启动真实服务器；macOS 上复用构建产物验证了 watcher 启动及 SIGINT 收尾。完整构建、前台服务和 Windows 实机尚待验收。
