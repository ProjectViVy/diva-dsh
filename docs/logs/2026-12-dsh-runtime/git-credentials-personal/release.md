# 发布与回滚：DV-OPS-023

## 影响面

| 面 | 变化 |
| --- | --- |
| personal 部署（本机） | agent 侧 `git`/`gh` 能读到 macOS 钥匙串里的 GitHub 凭据；`git push` 不再要求用户名 |
| github 部署（配了 GitHub Source） | **无变化**：仍只写 `!gh auth git-credential`，不落平台兜底 |
| 非 macOS 平台 | **无变化**（兜底条件写死 `process.platform === 'darwin'`） |
| 安全边界 | 兜底只在 personal 模式生效，用的是操作者本机钥匙串；`GIT_TERMINAL_PROMPT=0`、`GIT_ASKPASS=''` 未改动，仍不会交互式弹窗 |
| 构建产物 | `superagent/lib/` 重新生成（不入库） |
| 重启要求 | **有**：`writeEnvironment()` 只在启动时写 `worker-gitconfig` |

## 上线

1. `npm run stop && npm start`
2. `grep -c osxkeychain .artifacts/dsh-home/state/superagent-local/worker-gitconfig` → 期望 `1`
3. agent 侧 `git push --dry-run diva main` → 期望 `Everything up-to-date`，不再出现 `could not read Username`

## 回滚

- 代码层：`git checkout patches/superagent-personal.patch` 后 `cd superagent && pnpm run build`（或直接 `npm run setup`）。
- 行为层：即便保留补丁，也可以在部署侧把 GitHub Source 配起来（mode 变 github），此时 personal 分支不再走，行为与上游一致。

## 残余风险

- 钥匙串里的凭据失效时（例如 PAT 被撤销），agent 会重新出现 `could not read Username`——这次的修复保证「有凭据就能用」，不保证「凭据永远有效」。
- 兜底只做了 macOS；Windows（`manager`）与 Linux（`libsecret`/`cache`）未做，属于未覆盖平台。
- `pnpm run setup` 全量重跑没有执行，只单独重建了 superagent；下次全量 setup 会以同一份补丁重建，结果一致。
