# 发布记录 v0.6.0

## 状态

**已提交、已推送。** 2026-11-22 12:00（Asia/Shanghai），`ProjectViVy/pens` 的 `main`
由 `dfe964f` 快进到 `87764a9`。

| 提交 | 内容 |
| --- | --- |
| `0a19c2b` | `feat: import lobe-vidol as the DivaVidol application` — 上游快照 + `IMPORT.md` |
| `6a42311` | `feat: rename the product to DIVA-OLV and wire DivaVidol into the digital-human page` — 改名、`app-window.cjs`、`vidol-*.cjs`、面板第二张卡、打包白名单 |
| `87764a9` | `test: cover the DivaVidol window end to end` — `tools/smoke-vidol/` |

## 推送时被 GitHub 拦了一次

第一次 push 被 push protection 拒绝：

```
—— OpenRouter API Key ————————————————
  commit: 922b676
  path: apps/diva-vidol/src/features/DebugUI/data.ts:560
```

那是**上游自带的 DebugUI 示例数据**里的一条真实模样的 OpenRouter Key。我们的红线是
「仓库不含密钥」，所以没有走 GitHub 的 unblock 通道，而是：

1. 把那一行改成占位符 `sk-or-v1-REDACTED-BY-DIVA-OLV`；
2. 扫了整个快照（`sk-` / `sk-or-v1-` / `ghp_` / `AKIA` / `AIza` / `xox*` 六种模式），只有这一处；
3. 本地三个提交重写后重新推（`922b676` 从未离开本机，远端没有留下这条历史）。

推送后复核 `raw.githubusercontent.com/.../data.ts`：`apiKey` 为占位符，原 Key 串搜不到。

## 改动清单

改了：`index.html`、`main.cjs`、`preload.cjs`、`package.json`、`package-win.cjs`、`stage-window.cjs`、`README.md`、`docs/DECISIONS.md`、`docs/UI.md`、`apps/diva-vidol/package.json`（多一个 `@emotion/is-prop-valid`）、`apps/diva-vidol/src/features/DebugUI/data.ts`（脱敏）。

新增：`app-window.cjs`、`vidol-session.cjs`、`vidol-window.cjs`、`tools/smoke-vidol/`、`apps/diva-vidol/`（上游 1113 个文件 + `IMPORT.md`）。

未跟踪、不入库：`package-lock.json`（根目录，`npm install` 产生）、`apps/diva-vidol/node_modules/`（1.5 GB）、`apps/diva-vidol/.next/`、`apps/diva-vidol/package-lock.json`（被上游 `.gitignore` 挡住）。

## 没入库的东西

- 根 `package-lock.json`：要不要纳入由主人定。
- DivaVidol 的依赖与构建产物：`.gitignore` 已挡。

## 注意

- `apps/diva-vidol/` 是第三方 Apache-2.0 源码，`LICENSE` 保留；不要 `git add -f` 任何 `node_modules` / `.next`。
- 改名与移植在同一笔提交里（`6a42311`），因为 `index.html` / `package-win.cjs` / `README` 同一批行同时属于两件事；继续拆需要按 hunk 拆，收益不抵成本。

## 回滚

```
git -C .workspace/pens revert --no-commit 87764a9 6a42311 0a19c2b
```
