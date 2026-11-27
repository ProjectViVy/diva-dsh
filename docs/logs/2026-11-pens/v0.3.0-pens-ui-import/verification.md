# 验证记录 v0.3.0

> 全部在 2026-11-22 01:2x–01:4x（Asia/Shanghai）本机执行，命令输出为准。

## 一、导入一致性

| # | 检查 | 方法 | 结果 |
| --- | --- | --- | --- |
| 1 | 源文件存在 | `Get-ChildItem` 源目录 | `index.html` 48,561 B、`main.cjs` 1,121 B、`package-win.cjs` 1,129 B、`package.json` 330 B |
| 2 | 字节一致 | `Get-FileHash -Algorithm SHA256` 源 vs 副本 | 4/4 一致（`index.html`、`main.cjs`、`package-win.cjs`、`package.json`） |
| 3 | `package.json` 唯一改动 | 原文对读 | `name`：`pens-demo`→`pens-ui`；`description`：`PENS desktop demo`→`PENS desktop UI`；其余字段未动 |
| 4 | 排除项未入库 | `git add -A --dry-run` | 只列 6 个新文件 + 2 个改动文件；`node_modules/`、`dist/` 被新 `.gitignore` 命中 |
| 5 | 未带入 Open Design 元数据 | 目录对比 | `.file-versions/`（8 份 HTML）、`.od-frames/`、`.od-skills/`、`index.html.artifact.json` 均未复制 |

## 二、静态与渲染

| # | 检查 | 方法 | 结果 |
| --- | --- | --- | --- |
| 6 | 壳脚本语法 | `node --check main.cjs` / `package-win.cjs` | 均通过 |
| 7 | 无外部请求 | 正则扫 `index.html`：`https?://`、`fetch(`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`sendBeacon` | 0 命中；只有 1 个内联 `<script>`，无 `<link>`/外链 `<script src>` |
| 8 | 真实渲染 | Chrome `--headless=new --disable-gpu --window-size=1440,900 --virtual-time-budget=3000 --screenshot` | 成功，`ui-desktop.png` 340,952 B；画面含「PENS 你的灵感空间」、四页标签、四个常用应用、「安装应用」、右栏「正在运行 / 小工具」 |
| 9 | 应用数量与实现面 | 正则扫 `renderApp` | 16 个入口：12 个有实现（notes/calendar/reminders/files/photos/draw/clock/calculator/reading/focus/contacts/settings），4 个占位（digitalhuman/voice/game/sudoku → 「这个应用还在准备中」） |
| 10 | 持久化键 | 正则扫 `localStorage` | `pens-notes`、`pens-tasks`、`pens-contacts`、`pens-sidebar`；相册/文件列表仅在内存 |

## 三、仓库与远端

| # | 检查 | 方法 | 结果 |
| --- | --- | --- | --- |
| 11 | 提交 | `git commit` | `8208303`，8 文件、+476/−1 |
| 12 | 推送 | `git push origin main` | `4bcfa7e..8208303 main -> main` |
| 13 | 远端内容 | GitHub raw 拉 `apps/pens-ui/package.json`、仓库 README | 内容与本地一致（`name: pens-ui`、Applications 新条目在线） |
| 14 | 工作树干净 | `git status` | `## main...origin/main`，无脏文件 |

## 四、未验证（不得当成已完成）

1. **Electron 窗口无语义验证**：源 `node_modules/electron/dist/electron.exe` 不存在，本机也没有全局 electron；`npm install` 与 `npm start` 都没跑。
2. 交互未点：翻页、笔记自动保存、日历、`localStorage` 跨重启恢复、搜索与安装弹窗。
3. `npm run package:win` 未跑，`dist/PENS-win32-x64` 与 zip 未重新生成（源目录里那份是 2026-11-22 0:29 的旧产物，507.7 MB，未导入）。
4. 「数字人 / 语音伙伴 / 小游戏 / 数独」是占位文案，不是功能；与 `apps/stage-app/` 无任何连接。
