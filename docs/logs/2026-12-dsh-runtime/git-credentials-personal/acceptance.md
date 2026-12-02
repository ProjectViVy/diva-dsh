# 验收：DV-OPS-023

前置：`npm run stop && npm start`（`writeEnvironment()` 只在启动时生成配置）。

## A1 配置里出现兜底

```bash
grep -n "osxkeychain" .artifacts/dsh-home/state/superagent-local/worker-gitconfig
```

期望：命中一行 `helper = osxkeychain`（在 `[credential "https://github.com"]` 段下）。

## A2 agent 侧不再卡认证

在 agent 会话里执行：

```bash
cd /Users/mastwet-macmini/Desktop/dsh-superagent-template
git push --dry-run diva main
```

期望：`Everything up-to-date`（或正常的待推列表），**不再**出现
`fatal: could not read Username for 'https://github.com'`。

## A3 github 部署不受影响（回归）

若把 GitHub Source 配起来（`repository` + `cli`），`worker-gitconfig` 应回到只有
`[credential "https://github.com"] helper = !<gh> auth git-credential`，**没有** osxkeychain 行。

## 判定

A1、A2 通过即算修复；A3 只在本机切换部署形态时验，平时不跑。
