# 交付

## 改动

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-continual-harness/src/index.ts` | 新增 `coordinator: 'dream' \| 'native'`（默认 `dream`）；`native` 恢复原版 `createRefineCoordinator` 构造（含 `skillOwner`、诊断、`requireGlobalApproval`、Route A 宿主快照）并注册 `registerHarnessDriver` |
| `plugins/dsh-continual-harness/README.md` | Config 表加 `coordinator`；`autoRefine` / `auditReviews` 改为"仅 native 生效"；Capabilities 与说明段同步 |
| `plugins/dsh-continual-harness/cordis.patch.yml` | 显式 `coordinator: dream`，附体验档位注释 |
| `docs/logs/2026-12-native-coordinator/v0.0.1-switch/` | 本交付记录 |

三个仓**均未提交**（等主人明确说提交）。

## 备份（动手前后都已就位）

| 仓 | 备份分支 | tag | HEAD |
| --- | --- | --- | --- |
| 根仓 | `backup/pre-native-switch-20261203` | `archive/pre-native-switch-20261203` | `f3e77e8` |
| `plugins/dsh-evolution` | 同上 | 同上 | `f3e22e6` |
| `plugins/dsh-continual-harness` | 同上 | 同上 | `ea1d4e9` |

运行态快照：`.artifacts/backups/pre-native-switch-20261203/`（`evolution/dream`、`evolution/daydream`、`harness`、profile 的 cordis 配置与 package.json、`git-shas.txt`）。

分支与 tag 只在本地，未推送（符合"未说提交就不提交"）。

## 生效方式

需重启宿主：`npm run stop && npm start`。默认配置下行为与改动前完全一致；要体验原版，把 `cordis.patch.yml` 的 `coordinator` 改成 `native` 并按 `acceptance.md` 开体验档位。

## 回滚

1. 运行时回滚（推荐，零风险）：`coordinator` 改回 `dream` + 重启。
2. 代码回滚：`git -C plugins/dsh-continual-harness checkout -- src/index.ts README.md cordis.patch.yml`。
3. 整仓回滚：切到 `backup/pre-native-switch-20261203`。
4. 运行态回滚：把 `.artifacts/backups/pre-native-switch-20261203/` 下的 `dream` / `daydream` / `harness` 拷回 `.artifacts/dsh-home/evolution/` 与 `.artifacts/dsh-home/harness/`。

## 兼容性

- 默认 `dream`：与改动前逐字节等价的行为路径（同一 `createManualDreamCoordinator`）。
- `native`：使用本插件自己的 planner 与 store；技能编辑经 `skillOwner`（与现有一致），但**证据引用尚未盖章**，技能候选可能因缺 `evidenceRefs` 被 owner 拒——属已知缺口，见 `docs/evolution-one-line.md` §3。
