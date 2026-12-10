# 交付

## 改动

| 文件 | 改动 |
| --- | --- |
| `.artifacts/dsh-home/profiles/superagent-local/cordis.patch.yml` | `llm-pi-ai.providers.opendesign` 加 `retryPolicy: { mode: normal, maxRetries: 10 }` + 一行注释 |
| `.artifacts/dsh-home/profiles/superagent-local/cordis.patch.pre-retry10.yml` | 改前备份 |
| `user-plugins/dsh-retry-window/README.md` | 「默认 5 次」→「本机 profile 已设为 10 次」；总时长说明 |
| `docs/logs/2026-12-retry-window/v0.0.3-retries-10/` | 本交付记录 |
| `TODOLIST.md` | `DV-SETUP-004` 记上 10 次预算与配置文件 |

插件代码（`index.js` / `test.mjs` / `cordis.patch.yml` / `package.json`）**未改**，仍是 0.2.0。

## 生效

```sh
npm run stop && npm start
```

一次重启同时生效两件事：0.2.0 的「自动继续」和这次的 10 次预算。

## 回滚

```sh
# 只回退预算（10 → 5）
Copy-Item ".artifacts/dsh-home/profiles/superagent-local/cordis.patch.pre-retry10.yml" `
          ".artifacts/dsh-home/profiles/superagent-local/cordis.patch.yml" -Force
```

或直接把 `retryPolicy` 那三行删掉（缺省即 5 次）。改完同样要重启。

## 未提交

本轮改动未提交：profile 配置在 `.artifacts/` 下、不入库；README 与日志等主人确认后再提交。
