# v0.5.0 数字人接线：独立子窗 + 真舞台

- 状态：done（已提交并推送：`4e302ec` `f5640a6` `81780fa` `dfe964f`，`main` = `dfe964f`）
- 开始：2026-11-22 01:37 ｜ 完成：2026-11-22 02:05 ｜ owner: lead
- 目标（主人原话）：数字人版块实际接线；点击后弹出完全独立的子窗口，里面运行这个数字人；去掉现在的所有占位，只留真实的 stage-app；子窗与母窗尽可能完全独立以优化性能。

## 做了什么

| 位置 | 改动 |
| --- | --- |
| `index.html` | 删掉语音伙伴/小游戏/数独三个占位与应用内「准备中」分支、游戏页；13 项 / 3 页；数字人走 `launch()` → `window.pens.openStage()`；`停止` 调 `closeStage()`；正在运行列表照旧 |
| `preload.cjs` | 新增：只暴露 `openStage` / `closeStage` 两个 IPC |
| `main.cjs` | 用绝对路径加载面板；注册 stage IPC；退出时停舞台进程 |
| `stage-session.cjs` | 新增：起舞台进程（空闲端口 + 每会话随机令牌 + `STAGE_MODELS`）、就绪探测、复用、停止 |
| `stage-window.cjs` | 新增：数字人 BrowserWindow（独立 session partition、sandbox、无 preload、禁导航、`backgroundThrottling:false`、标题固定「数字人」） |
| `apps/stage-app/server.mjs` | 迁到 `apps/` 后默认路径失效：模型默认改 `<stage-app>/models`，档案缓存改 `.cache/stage-profiles`，令牌落盘改 `.cache/dsh-home` |
| `apps/stage-app/.gitignore` | 新增 `/models/`、`/.cache/` |
| `apps/stage-app/README.md` | 同步默认路径 |
| `package-win.cjs` | 打包白名单补 preload/stage 三个模块 + `apps/stage-app/`；排除 models、`.cache`、Hiyori、Cubism Core |
| `tools/smoke/` | 新增冒烟测试（真 Electron，点入口、量帧率、点停止） |
| `README.md` / `docs/UI.md` / `docs/DECISIONS.md` | 结构、运行方式、D-010 |

## 关键发现（环境）

- 本会话 shell 是**提权**的（High Mandatory Level），Electron 必须 `--no-sandbox`；不写则 0x80000003 崩。
- 本会话 `%APPDATA%` 对进程**不可写**（ACL 沙箱），Electron 默认 userData 起不来，0xC0000005 崩；加 `--user-data-dir=<可写目录>` 即正常。普通桌面会话不会遇到这两条。
- Electron 里 `process.execPath` 是 electron.exe，直接 spawn 跑 `server.mjs` 不会变成 node：子进程必须带 `ELECTRON_RUN_AS_NODE=1`，并且不把宿主的 `NODE_OPTIONS` 传下去。
- 本机第二个 `electron.exe --version` 会崩，但 `--no-sandbox --user-data-dir=…` 下正常——即上面两条的组合症状，不是二进制损坏（zip SHA-256 与 `checksums.json` 一致）。

## 资产（本地，未入库）

从 `Desktop/diva-live2d/public/assets/live2d/` 复制到 stage-app 本地目录，两者都被 `.gitignore` 挡住：

- `vendor/live2dcubismcore.min.js`（207,155 B，专有许可）
- `models/Haru/`（3.72 MB，测试用模型）

## 未验证

- 正常（非提权、`%APPDATA%` 可写）桌面下的 `npm start` 未跑。
- `npm run package:win` 未跑，打包白名单只是按逻辑改了。
- 缺模型/缺 Core 时的页面表现未实测（本机两者都在）。
- 子窗里的鼠标交互（摸头/拖动/缩放）没有在 Electron 里点过；stage-app 自带的 `tap-check` 也没跑。
- 面板窗口在 Electron 里右侧出现滚动条（Chrome 同尺寸没有），未修。

## 回滚

`git checkout -- index.html main.cjs package-win.cjs README.md docs/` + 删新增文件；stage-app 侧 `server.mjs` 与 `.gitignore`/README 一并 checkout。日志四件套留档。
