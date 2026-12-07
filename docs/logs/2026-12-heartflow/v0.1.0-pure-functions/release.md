# 发布 v0.1.0（阶段 A 纯函数）

## 文件清单

### 新仓 `vivy-dsh/dsh-heartflow`（`d326289`，已推送）

| 文件 | 行数 | 说明 |
| --- | --- | --- |
| `package.json` | 13 | **刻意不带 `dsh` 字段** —— 不会被 setup 注册进 profile |
| `LICENSE` | 21 | MIT，版权归 ProjectViVy / diva-dsh contributors（**不是**上游署名：本仓未复制上游代码） |
| `README.md` | — | 包内说明：现在有什么、三条不该简化的规矩、还没有什么 |
| `PROVENANCE.md` | — | 上游快照档案 + 六个文件 sha256 + LICENSE 差异更正 |
| `src/world/entry.mjs` | 152 | 条目形状契约 |
| `src/world/ledger.mjs` | 137 | 账本尾部读 + 按 id 去重 |
| `src/world/pool.mjs` | 335 | 世界池追加 / TTL / 渲染 / 清理 |
| `src/flow/decide.mjs` | 127 | `parseDecisionReply` |

### 根仓

| 文件 | 改动 |
| --- | --- |
| `.gitmodules` | 新增 `plugins/dsh-heartflow` |
| `plugins/dsh-heartflow` | submodule 指针（gitlink，指向 `d326289`） |
| `tests/heartflow-entry.test.mjs` | 新增，15 用例 |
| `tests/heartflow-ledger.test.mjs` | 新增，13 用例 |
| `tests/heartflow-pool.test.mjs` | 新增，25 用例 |
| `tests/heartflow-decide.test.mjs` | 新增，16 用例 |
| `docs/heartflow/design.md` | §7 模块清单加 `entry`/`ledger`、`contract.mjs` 改「推迟」并写依据、725 行实测、§8.1 purpose 221 行 |
| `docs/heartflow/README.md` | 「尚未复制任何上游源码行」+ 725 行 + 六个目标文件 |
| `AGENTS.md` | §0：26→27 submodule、20→21 自有仓、第三方 3→2 并说明 `dsh-oil-ui` 已非 submodule |
| `TODOLIST.md` | DV-FLOW-001 状态改 `doing` + 阶段 A 交付 + 设计债一行 + LICENSE 说法更正 |
| `docs/logs/2026-12-heartflow/v0.1.0-pure-functions/` | 本目录四件套 |

## 提交拆分建议

两笔。第一笔是插件本身（含 submodule 指针），第二笔是文档与日志：

```sh
# 1
git add .gitmodules plugins/dsh-heartflow tests/heartflow-*.test.mjs
git commit -m "feat(heartflow): scaffold the plugin and land the pure world/ledger/decision contracts"

# 2
git add docs/heartflow/design.md docs/heartflow/README.md AGENTS.md TODOLIST.md \
        docs/logs/2026-12-heartflow/v0.1.0-pure-functions
git commit -m "docs(heartflow): record stage A delivery and correct three stale upstream numbers"
```

`plugins/dsh-heartflow` 自己的提交已经推送（`d326289`），不需要再提交。

## 不要 stage 的东西

工作区里还有别人留下的改动，**与本批无关，不要顺手带上**：

```
 M scripts/surfcore-loader.mjs
 M tests/surfcore-integration.test.mjs
 m plugins/dsh-laputa
 m plugins/dsh-skin-manager
?? docs/logs/2026-12-dsh-home-bleed/
?? docs/logs/2026-12-evolution-dream-queue/v0.0.6-test-home-isolation/
?? docs/logs/2026-12-skin-appearance-removal/
?? docs/heartflow/复审-综合架构设计.md
?? docs/logs/2026-12-heartflow/v0.0.2-review-archive/
?? docs/logs/2026-12-heartflow/v0.0.3-design-v02/
?? tests/skin-manager-appearance.test.mjs
```

（最后三行里的 `复审-*` 与 `v0.0.2`/`v0.0.3` 是**前两轮**心流文档的未提交改动；
如果要一起提交，建议单独一笔 `docs(heartflow): archive the third-party review and apply the accepted findings`。
本批的日志目录 `v0.1.0-pure-functions/` 不要和它们混在一笔里。）

## 回滚

```sh
# 只撤本批
git rm --cached plugins/dsh-heartflow
rm -rf plugins/dsh-heartflow
git checkout -- .gitmodules
rm tests/heartflow-*.test.mjs
rm -rf docs/logs/2026-12-heartflow/v0.1.0-pure-functions

# 远端仓（独立存在，不会自动消失）
gh repo delete vivy-dsh/dsh-heartflow --yes
```

文档改动的回滚：`git checkout -- docs/heartflow/design.md docs/heartflow/README.md AGENTS.md TODOLIST.md`。

## 风险提示

1. **`.gitmodules` 变更会触发 `desktop-electron.yml`** —— 那个 workflow 的 `paths` 过滤含
   `.gitmodules`，所以**推送后会在 Windows 上跑一次 Electron 打包**。这不会破坏什么，
   但会消耗 CI 时间；如果不想要，推送时可以注明。这是已知的、可接受的副作用。
2. **新仓是 public**。仓里没有任何密钥、没有模型资产、没有上游源码——许可与来源已在
   `PROVENANCE.md` 说明。若将来 vendor 上游文件，那份文件必须更新后再推。
3. **host 未重启、未 setup**：本批不需要，也刻意没做。接线批次才需要。

## 版本

`0.1.0`：第一个有代码的版本。语义上它是「契约完成」，不是「功能可用」——
没有 `index.js`，所以它现在还不会自己动。
