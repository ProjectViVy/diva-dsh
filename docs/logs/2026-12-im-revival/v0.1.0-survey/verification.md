# 验证记录（v0.1.0-survey）

只写命令、预期、实际。域名/URL 后标访问日期。

| # | 命令 / 来源 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `git -C plugins/surfcore rev-parse HEAD` | 与 pins 一致 | `7dc388860bd0952f8647638c15e1bc10e03bdd41` |
| 2 | `git -C plugins/surfcore log -6 --date=short` | 顶部是 fork 自己的提交 | `7dc3888 2026-11-17 docs: record fork sync validation`，其下 6 条均为 fork 修复 |
| 3 | `git -C plugins/surfcore remote -v` | 指向 fork | `https://github.com/vivy-dsh/surfcore.git` |
| 4 | GitHub API `repos/vivy-dsh/surfcore/branches`（2026-12-03） | 看到分支结构 | `main = 0ce8580`（纯上游 v0.8.9）、`feat/surfcore-fork-wip-20261117 = 7dc3888` |
| 5 | GitHub API `repos/vivy-dsh/surfcore/tags`（2026-12-03） | 有冻结点 | `[]`（**无 tag**） |
| 6 | GitHub API `repos/Mieksido/surfcore/commits?sha=main`（2026-12-03） | 上游 main 已被清空 | `fdd322a 2026-11-30 Archive the legacy architecture and clear main…`，`tree = 4b825dc…`（空树）；父提交 `0ce8580 release: v0.8.9` |
| 7 | GitHub API `repos/Mieksido/surfcore/branches`（2026-12-03） | 归档分支在 | `archive/legacy-main-20261201 = 0ce8580`；`dev = 7876272`；`pre-release = c5a2db9` |
| 8 | GitHub API `repos/Mieksido/surfcore/commits?sha=dev`（2026-12-03） | 新系统存在 | `7876272 Release v0.8.11-dev.1 with in-app update and download progress`；含 `Remove obsolete QQ bridge notice from SurfCore license` |
| 9 | `scripts/lib/surfcore-component-pins.json` 前 12 行 | pin 与子模块一致 | `patchVersion 8`、`commit 7dc3888`、`tag "v0.8.9"`、9 个 `sourceSha256` |
| 10 | `Get-Content .artifacts/dsh-home/surfcore/plugin.log -Tail 40` | 插件当前是否激活 | 末条 `2026-12-02T17:08:40Z 已激活 v0.8.9`（本机 12-03 01:08） |
| 11 | `Get-Content .artifacts/dsh-home/surfcore/config.json` | 平台是否启动 | `"start": { "qq": false, "bili": false }`；无 `snowluma` 段 |
| 12 | `Test-Path .artifacts/dsh-home/surfcore/runtime.json` | 桥接是否跑过 | `False`（文件不存在）；`surfcore-adapter/{runtime.json,ledger}` 各 1 字节 |
| 13 | `Test-Path .artifacts/dsh-home/profiles/superagent-local/node_modules/@xmanrui/dsh-im` | dsh-im 是否装过 | `False`；profile `package.json` 无 `@xmanrui` |
| 14 | `deepseek-harness/package.json` 的 `version` | 本机 DSH 版本 | `0.2.2-rc.5` |
| 15 | `<https://registry.npmjs.org/@xmanrui/dsh-im/latest>`（2026-12-03） | npm 最新版 | `5.10.0`，`compatibility.dsh = 0.2.1-rc.2`，`profiles ["web"]` |
| 16 | `<https://raw.githubusercontent.com/xmanrui/dsh-im/main/package.json>`（2026-12-03） | GitHub main 版本 | `5.11.0`，`compatibility.dsh = 0.2.2-rc.5`，`dshReleases` 含 `0.2.2-rc.5: compatible` |
| 17 | GitHub API `repos/xmanrui/dsh-im/tags`（2026-12-03） | 是否已发 v5.11.0 | 最新 tag `v5.10.0`（无 v5.11.0） |
| 18 | `<https://raw.githubusercontent.com/xmanrui/dsh-im/main/PROACTIVE_DELIVERY.md>`（2026-12-03） | 主动投递/入站契约 | 9 渠道主动投递；`consumeInbound` 仅飞书/Lark（`inboundVersion:1`）；会话同步只投最终回答；HTTP 无鉴权 |
| 19 | `Get-ChildItem plugins/surfcore/src -Filter '*snowluma*'` | 桥接侧有哪些 SnowLuma 文件 | `snowluma-conn.js`（10.5KB，token 自发现）、`mcp-snowluma-safe.js`（91.7KB，QQ 工具面） |
| 20 | `grep qq_[a-z_]+ plugins/surfcore/src/mcp-snowluma-safe.js` | QQ 工具面清单 | 25+ 个：`qq_read`/`qq_reply_and_finish`/`qq_send_burst`/`qq_wait_for_messages`/`qq_set_wake_config`/`qq_close_conversation`/`qq_send_voice`/`qq_send_sticker`/`qq_collect_sticker`/`qq_send_poke`/`qq_get_forward_msg`/`qq_memory_*`… |
| 21 | `plugins/surfcore/plugins/surfcore/README.md` + `README.md` | SnowLuma 是否可分发 | 原文：SnowLuma2 是"第三方专有运行时，不随仓库分发、不打包（EULA §5.4）"，只探测/打开/连接 |
| 22 | `<https://api.github.com/repos/SnowLuma/SnowLuma/branches>`（2026-12-03） | SnowLuma 官方仓库是否还在 | HTTP **404**（与主人"删库"口径一致） |
| 23 | `dsh-im` README（subagent 抓取，2026-12-03） | 渠道与集成面 | 13 个聊天渠道 + AI Office；审批 10 渠道；群记录 6 渠道 × 14 天；扫码新建的飞书/QQ 机器人默认允许所有用户 |

## 本轮未执行的验证（拍板后）

- 装 dsh-im 到隔离 profile、绑 Telegram、跑 A1–A5（报告 §6）。
- fork 分支快进合并 + 打 tag + 改 pins：属于 Q4 拍板后实施，本轮未做。
