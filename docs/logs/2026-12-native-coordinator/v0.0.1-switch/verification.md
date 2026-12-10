# 验证

## 已跑（2026-12-03 19:2x，本机）

| 命令 | 结果 |
| --- | --- |
| `plugins/dsh-continual-harness/node_modules/.bin/tsc -p tsconfig.json --noEmit` | **exit 0**（`noUnusedLocals` / `exactOptionalPropertyTypes` 全过） |
| `vitest run` | **678 passed / 1 skipped / 2 failed**（共 681） |
| 同上，`--no-file-parallelism` 复跑 | 同样是那 2 条，稳定复现 |
| 把 `src/index.ts` `git stash` 回 HEAD 后只跑这两个文件 | **同样 2 条失败** → 证明与本次改动无关 |

## 两条失败（平台问题，非本次引入）

- `tests/logfile.spec.ts > creates fresh files with mode 0o600`
- `tests/plugin.spec.ts > wires the default file log … with mode 0600`

Windows 上 `statSync(...).mode & 0o777` 返回 `0o666`（438），断言期望 `0o600`（384）。是 POSIX 权限断言在 Windows 的已知差异。

## 未验证

- **真机加载**：`coordinator: native` 需要重启宿主后才会生效，且尚未在真实会话里跑过一次 planner。
- `native` 路径下 `resolveContextWindow` 走 `ctx.get('llm').resolveModelInfo`，类型检查通过但在真实 provider 上的返回形状未实测。
- 自动 gate（`registerHarnessDriver`）从未在任一部署跑过，本次只是接线，行为未验证。
