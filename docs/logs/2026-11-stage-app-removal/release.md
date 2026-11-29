# 交付记录

## 提交

| 仓库 | 提交 | 内容 |
| --- | --- | --- |
| 根仓 | `2cedf6f` | `fix(superagent)` 失败的调度规则不再吞掉整趟 due |
| 根仓 | `53985da` | `fix(ui)` SurfCore 面板顶栏改从品牌 token 派生 |
| 根仓 | `bd2804d` | `test(actmem)` 补齐 recap 契约覆盖 |
| 根仓 | `991ebc4` | `docs(research)` PEN 渠道分界、记忆接线、语音路径 |
| 根仓 | `fcc9112` | `test` vad / stage-hear / 记忆上下文隔离 |
| 根仓 | `a39714d` | `docs(logs)` 皮肤、同步、切换与 assistant-loop 交付记录 75 份 |
| 根仓 | `ed1e62b` | `chore(git)` 忽略 `artifacts/` 与 `*.tmp.mjs` |
| 根仓 | `ead5be3` | `docs(todolist)` 记 DV-OPS-017 |
| 根仓 | `fc5947e` | **合并 `diva/main`**（532 文件 / +61451） |
| 根仓 | `6a96e26` | `test` 两个套件对齐 rc.5 |
| 根仓 | `bce4db3` | **退役 stage-app 与其桥** |
| `plugins/dsh-vivy-studio` | `f1436a1` | 侧栏去掉 `相遇` 行 |
| `plugins/dsh-assistant` | `ef17bc0` | whisper 装配透传注入时钟 |
| `vivy-dsh/dsh-stage-app` | `7737bff` | +5819 行：VAD / WAV / 三信箱 / 麦克风 / 交互 / 面板 |

推送到 `feat/sidebar-panel-entry-on-upstream`（如 `dsh-vivy-studio`）的在表内已注明分支。

## 推送

| 远端 | 分支 | 前 → 后 |
| --- | --- | --- |
| `diva`（ProjectViVy/diva-dsh） | `main` | `6a96e26..bce4db3` |
| `origin`（AgentFederation/dsh-superagent-template） | `main` | `6a96e26..bce4db3` |
| `plugins/dsh-vivy-studio` | `feat/sidebar-panel-entry-on-upstream` | 新建 → `f1436a1` |
| `plugins/dsh-assistant` | `main` | `f62c42f..ef17bc0` |
| `vivy-dsh/dsh-stage-app` | `main` | `828bf5c..7737bff` |

无强推。两个远端最终同点，`main` 三方一致。

## 移除清单

- `stage-app/` 子模块（gitlink + `.gitmodules` 条目 + `.git/config` 段）
- `plugins/dsh-live2d/` 子模块及其 `componentPackages` 条目
- `tests/{vad,stage-hear,live2d}.test.mjs`（直连 stage-app 源码）
- 侧栏 `KEEP` 白名单里的 `相遇`（`sidebar-core.js` + `verify-skin.mjs`）

## 备份（可回滚）

`.artifacts/backups/stage-app-removal-20261129-091255/`

- `dsh-stage-app.bundle` — 4.6M，全历史，含 `7737bff`
- `dsh-live2d-full.bundle` — 19K，全历史

还原：`git clone <bundle> <dir>`。远端 `vivy-dsh/dsh-stage-app` 同样保留全部历史。

## 回滚方式

新增 revert 提交，不改写历史：

- 整体退役：`git revert bce4db3`
- 只撤销退役、保留合并：把 `main` 指回 `6a96e26`
- 子仓：`dsh-vivy-studio` → `5668d15`；`dsh-assistant` → `f62c42f`

## 下一步（留给下一次）

1. 主人 `npm run stop && npm start`，让 3082 载入本轮代码；Ctrl+F5 后确认侧栏 `相遇` 已退场、无死 bundle 告警。
2. PENS 的 `apps/stage-app` 仍是 39 文件旧快照——要同步本轮这 5819 行，需另做一次快照更新（本轮口径是只移除接线）。
3. `dsh-vivy-studio` 的 `feat/sidebar-panel-entry-on-upstream` 分支该不该合回 main，待主人定。
