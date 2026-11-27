# v0.4.0 面板提到仓库根

- 状态：done（`b41adc1` 已 fast-forward 进 `main` 并推送；试验分支已删除）
- 目标：主人 2026-11-22 01:5x「把现在这个 ui 仓库变成主仓库，然后把 stage-app 作为 apps 里面的一个目录。你可以试试看」
- 做法：先在新分支上试、验证、推；主人点头后 fast-forward 进 `main`（`8208303..b41adc1`），删试验分支。

## 结构变化

| 之前 | 现在 |
| --- | --- |
| `apps/pens-ui/index.html` | `index.html` |
| `apps/pens-ui/main.cjs` | `main.cjs` |
| `apps/pens-ui/package-win.cjs` | `package-win.cjs` |
| `apps/pens-ui/package.json` | `package.json` |
| `apps/pens-ui/.gitignore` | `.gitignore` |
| `apps/pens-ui/README.md` | `docs/UI.md`（内容随路径微调） |
| `apps/stage-app/` | 不动 |

全部用 `git mv`，git 记录为 rename（5 个 100%、README→UI.md 86%），历史没断。

## 文档变化

- 根 `README.md`：新增 `## Layout` 与 `## Running the panel`；Applications 只留 stage-app；状态行改成「panel source + first application source」。
- `docs/DECISIONS.md`：D-008 加一行「已由 D-009 移到根」；新增 **D-009**，写清为什么这么放、没解决什么（壳选型、runtime、`core/`/`sdk/` 落点）。
- `docs/UI.md`：原 `apps/pens-ui/README.md`，路径与出处说明同步。

## 验证

- `node --check main.cjs`、`node --check package-win.cjs` 通过。
- 迁移后的 `index.html` 用 Chrome headless 1440×900 渲染：`ui-at-root.png` 340,952 B，与迁移前 `ui-desktop.png` **SHA-256 完全一致**——路径变了，画面一个像素没变。
- 根目录跟踪文件：`.gitignore`、`apps/`、`docs/`、`index.html`、`main.cjs`、`package-win.cjs`、`package.json`、`README.md`；`apps/` 下只剩 `stage-app/`。

## 未验证 / 未做

- Electron 窗口仍未跑（本机没有 electron 二进制；`npm install` 未执行）。
- 根目录 `npm start` / `npm run package:win` 未执行。
- 壳选型（D-001）依旧未拍；D-009 只动目录，不替它下结论。

## 回滚

`git revert b41adc1`（源目录与旧结构在历史里都还在）。
