# 发布与回滚：工作页看板

## 生效条件

| 改动面 | 怎么生效 |
| --- | --- |
| 宿主路由 `index.js` / `board.js` | `npm run stop && npm start`（新路径在旧进程里回 404） |
| 客户端 `client.js` / CSS | 页面 Ctrl+F5 硬刷新（profile 里是符号链接，不需要重新 setup） |
| `package.json` / README / docs | 无运行时影响 |

**不要由代理自己重启 3082 的主宿主**：那是正在跑本会话的进程。发布动作由主人执行，或先用隔离看板实例（3097）验收。

## 数据

| 路径 | 内容 | 备注 |
| --- | --- | --- |
| `$DSH_HOME/daily/boards/<goalId>.json` | 一块看板（schema 1） | 新目录；没有文件时读接口给种子，第一次保存才建 |
| `$DSH_HOME/assistant/goals.json` | 目标 | 本次不改；新建目标仍由目标引擎写 |

看板文件损坏不会被静默覆盖：读接口回 `dependency_missing`，页面显示失败块 + 重试。要人工修复时先备份再改。

## 回滚

1. 代码：用 `.artifacts/backups/daily-work-kanban-20261209-1240/` 里的 `client.js` / `README.md` / `index.js` / `daily-client.test.mjs` 对照恢复**本次工作页 hunk**；不要 `git checkout -- client.js`（会连 DV-UI-030 月历与 DV-UI-031 任务页一起冲掉）。
2. 删除 `plugins/dsh-daily/board.js`、`tests/daily-board.test.mjs`、`docs/daily-work-board.md`、`docs/superpowers/plans/2026-12-09-daily-work-kanban.md` 即可回到没有看板的版本。
3. 看板数据（`daily/boards/`）是用户数据，回滚代码时**保留**；旧页面不会读它，但重上时还在。
4. 重启宿主 + 硬刷新后旧工作页的列表 / 工单 / 回执占位恢复（代码回滚决定）。

## 验收入口

- 自动化：`node --test --test-isolation=none tests/daily-board.test.mjs tests/daily-client.test.mjs`
- 真机：见 `acceptance.md` A1–A12；隔离实例图在 `evidence/`。
