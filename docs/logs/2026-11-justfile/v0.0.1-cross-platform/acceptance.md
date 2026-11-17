# 验收记录

- 根目录 `Justfile` 内容与用户给定的 PowerShell / POSIX 配方一致。
- `just` 默认帮助现在可执行，`tests/dev-runner.test.mjs` 验证帮助不会启动服务。
- `scripts/dev.mjs` 复用 DSH 官方 `dev:web` 构建和 watcher，再使用 `superagent-local` 前台启动项目服务；默认不读取坏格式的 `web` profile。
- `superagent-local --dump-config` 通过；macOS 上复用构建产物验证了 watcher 启动和 SIGINT 收尾。完整构建、前台服务及带服务的 Ctrl+C 等待用户手动验收，Windows runner 尚未实机执行。
