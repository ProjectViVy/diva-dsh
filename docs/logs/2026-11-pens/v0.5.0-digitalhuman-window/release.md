# 发布记录 v0.5.0

## 状态

**已提交、已推送。** 2026-11-22 09:3x（Asia/Shanghai），`ProjectViVy/pens` 的 `main`
由 `b41adc1` 快进到 `dfe964f`。

| 提交 | 内容 |
| --- | --- |
| `4e302ec` | `feat: open the digital human in its own window` — 面板入口、preload、stage-session、stage-window、打包白名单 |
| `f5640a6` | `fix: make the stage application self-contained under apps/` — 默认路径、`.gitignore`、README |
| `81780fa` | `docs: record D-010 and the wired panel` — DECISIONS/UI/README |
| `dfe964f` | `test: add an Electron smoke test for the stage window` — `tools/smoke` |

远端复核：`preload.cjs`、`stage-window.cjs`、`apps/stage-app/server.mjs` 均可取（200）；
`apps/stage-app/models/…` 与 `apps/stage-app/vendor/live2dcubismcore.min.js` 均为 404，
说明本地资产没有被推上去。

## 没有入库的东西

- `package-lock.json`（`npm install` 产生，留着未跟踪；要不要纳入由主人定）。
- `apps/stage-app/models/`（本地模型 3.72 MB）、`vendor/live2dcubismcore.min.js`（207 KB）、
  `.cache/`、`node_modules/`、`dist/`。

## 怎么跑

普通（非提权、`%APPDATA%` 可写）终端：

```
cd .workspace/pens
npm install
npm start
```

本会话那种提权 + 受限 `%APPDATA%` 环境要加：

```
npx electron --no-sandbox --user-data-dir=<可写目录> .
```

## 回滚

```
git -C .workspace/pens revert --no-commit dfe964f 81780fa f5640a6 4e302ec
```

四笔都在 `main` 上，可按需只回滚其中一笔。
