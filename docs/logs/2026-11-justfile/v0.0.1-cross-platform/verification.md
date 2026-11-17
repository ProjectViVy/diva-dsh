# 验证记录

执行环境：macOS arm64；just 已安装。

| 命令 | 结果 |
| --- | --- |
| `just --list` | 退出 0；列出 `default` 与 `dev *args` |
| `just --show default` | 正确解析为 `node scripts/dev.mjs --help` |
| `just --show dev` | 正确解析参数转发配方 |
| `node --test tests/dev-runner.test.mjs` | 4 项通过；覆盖帮助、项目默认 profile、显式 profile、watch-only 参数规划 |
| DSH `--profile superagent-local --dump-config` | 退出 0；boot-free profile 解析成功，stdout 丢弃以避免输出配置内容 |
| `node scripts/dev.mjs --help` | 退出 0；显示 build/watch/server 用法和 `superagent-local` 默认值 |
| `just` | 退出 0；默认 recipe 显示帮助 |
| `just --dry-run default` | 输出 `node scripts/dev.mjs --help`，未启动服务 |
| `just --dry-run dev -- --skip-build --port 3088` | 参数正确传给 `scripts/dev.mjs` |
| `node scripts/dev.mjs --no-serve --profile superagent-local` | 在构建前退出并提示 `--no-serve` 不接受 DSH profile 参数 |
| `just dev -- --no-serve --skip-build` | macOS 上 watcher 就绪，向前台进程组发送 SIGINT 后退出码 130，约 0.5 秒后组内无存活进程 |
| `npm test` | 1431 项，1429 通过、2 跳过、0 失败 |
| `git diff --check` | 退出 0 |

`node scripts/vivy-dsh.mjs status` 显示 `pids: []`、`manually_stopped: true`；退出码 1 表示当前服务未运行。完整构建、前台服务和带服务的 Ctrl+C 尚未验证，服务留给用户手动启动。Windows PowerShell runner 未实机验证。旧 `web` profile 文件保持原样；如显式指定 `--profile web`，该文件仍会触发上游格式错误。
