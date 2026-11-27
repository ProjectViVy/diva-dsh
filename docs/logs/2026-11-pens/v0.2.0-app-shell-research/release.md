# 发布记录 v0.2.0

- 是否发布：否（纯文档调研，没有可发布的运行物）
- 不发布原因：本轮只读调研；按 `diva-research-to-decision` 的纪律，拍板前不写实现

## 发布步骤

无。文档进仓库即可读；若需要给外部看，推 `diva-dsh` 的文档提交即可。

## 发布后必做

- 需要重启的进程：无（3082、stage-app、插件都没碰）
- 用户可见的变化：仓库多一份 `docs/research/pens-app-shell.md`
- 需要回头核对的信号：
  - 拍板 D1 后：M0 demo 是否量出 `§6 D8` 的七个数字，尤其「透明窗 + 60fps + 多显示器」这一组的 CPU/GPU
  - 若选 Tauri：先核对 `tauri-apps/tauri#15947`、`#16341`、`#13906` 是否已关闭，再决定是否还要走一遍同样的透明窗验证
  - 若选 Electron：直接复用 `deepseek-harness/apps/desktop` 的 electron-builder/updater 链路，别新造打包脚本
