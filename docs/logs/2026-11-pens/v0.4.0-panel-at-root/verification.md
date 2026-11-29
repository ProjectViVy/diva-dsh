# 验证记录 v0.4.0

> 2026-11-22 01:5x–02:0x（Asia/Shanghai），分支 `try/ui-at-root`。

| # | 检查 | 方法 | 结果 |
| --- | --- | --- | --- |
| 1 | 移动是否记为 rename | `git status --short` / `git show --stat` | 5 个 100% rename + `apps/pens-ui/README.md → docs/UI.md` 86% |
| 2 | 内容是否被顺带改动 | `git show --stat`、`git diff main..try/ui-at-root -- index.html main.cjs package-win.cjs package.json` | 四个代码/配置文件的 diff 为空（纯 rename） |
| 3 | 壳脚本语法 | `node --check main.cjs`、`node --check package-win.cjs`（根目录） | 均通过 |
| 4 | 搬完还能不能渲染 | Chrome `--headless=new --disable-gpu --window-size=1440,900 --virtual-time-budget=3000 --screenshot` 打 `file:///…/pens/index.html` | 成功；`ui-at-root.png` 340,952 B |
| 5 | 渲染是否与搬之前一致 | 与 `v0.3.0-pens-ui-import/ui-desktop.png` 比 SHA-256 | **一致**（路径变了，画面未变） |
| 6 | 打包脚本是否仍成立 | 读 `package-win.cjs`：`appFiles` 仍是 `''`、`/index.html`、`/main.cjs`、`/package.json`，`dir: __dirname` 现在是仓库根 | 逻辑成立；`apps/`、`docs/` 会被 ignore 规则排除。**未实际打包** |
| 7 | 根目录清单 | `git ls-files` 取首段去重 | `.gitignore`、`apps`、`docs`、`index.html`、`main.cjs`、`package-win.cjs`、`package.json`、`README.md` |
| 8 | 分支推送 | `git push -u origin try/ui-at-root` | 新分支，`b41adc1`；GitHub 返回 PR 链接 |
| 9 | `main` 是否被动过 | `git log origin/main -1` | 仍是 `8208303`，未动 |

## 未验证

1. Electron 窗口（无二进制、未 `npm install`）。
2. 根目录 `npm start` 的实际启动。
3. `npm run package:win` 的实际产物。
4. 合并后 GitHub 上 README 的渲染（未合，无从验）。
