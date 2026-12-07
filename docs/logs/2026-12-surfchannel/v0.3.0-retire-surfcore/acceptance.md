# 验收清单 · surfcore 启动接线全量切断

- 提交：`cb056ee`（切断启动链）+ `8addba7`（桌面打包与 shim 退役）
- 范围：`scripts/{vivy-dsh,setup,setup-components,setup-surfcore,setup-surfcore-adapter}.mjs`、`scripts/lib/{source,desktop-bundle}.mjs`、profile

## 目标达成的判据

**`npm start`、`npm run setup`、`npm run setup:components`、桌面打包，都不再初始化、构建、注册、携带或校验 surfcore。**

## 逐项验收

| 检查 | 结果 |
|---|---|
| profile `dependencies` 含 surfcore | ❌ 无 |
| profile `bundles` 含 surfcore | ❌ 无（共 25 个 bundle） |
| profile `node_modules` 残留 surfcore / adapter | ❌ 0 处 |
| 启动器 import surfcore 模块 | ❌ 无（`vivy-dsh.mjs` 里只在注释提到） |
| `configureStaticSurfcore` 运行期调用 | ❌ 0 处 |
| `ensureStaticSurfcoreBundle` 运行期调用 | ❌ 0 处 |
| 桌面打包规格含 surfcore | ❌ 0 / 24 |
| `DIVA_DESKTOP_BUNDLES` 含 surfcore | ❌ 无 |
| `node scripts/vivy-dsh.mjs status` | ✅ 正常输出 |
| `npm test` | ✅ 1972 / 1920 过 / 45 失败，**与基线逐字相同** |
| 失败集合与基线对比 | ✅ `diff` 无输出，完全一致 |

## 关键修复：一个既有 bug

`desktop-bundle.mjs` 里 `ensureStaticSurfcoreBundle(root)` 的**调用在、import 已丢**（早先清理留下的悬空调用）。
留着它，每次桌面打包会直接 `ReferenceError`。本次连调用带两个 builder 模块一起清掉。

## 隔离而非删除（可回滚）

`.artifacts/retired-20261208T053555/`：
- `surfcore-panel-only.mjs`
- `surfcore-static.client.js`
- `surfcore-panel-only.test.mjs`

profile 备份：`.artifacts/backups/surfcore-profile-20261208T053428/`

## 回滚

```bash
git revert 8addba7 cb056ee
cp .artifacts/backups/surfcore-profile-20261208T053428/* .artifacts/dsh-home/profiles/superagent-local/
cp .artifacts/retired-20261208T053555/* scripts/lib/   # 按原路径放回
```

## 明确保留

- `plugins/surfcore/` 目录本身（本轮只切接线，目录作为回滚与参考）
- `.artifacts/surfcore-dismantle-backup-20261207-152811/client.js`（你指定的 UI 参考）
- `scripts/surfcore-loader.mjs`、`scripts/lib/surfcore-*.mjs`（确认不在运行链上，属后续清理批次）

## 这一批带来的验证优势

切断后有了一条干净的验收基线：

> **`npm test` 全绿 + 面板有数据 ⇒ 一定是新代码在跑。**

在此之前无法排除「surfcore 在偷偷干活」，现在可以了。这是后续搬状态层、端点、主循环时最关键的前提。
