# 验收步骤 v0.4.0

> 已验收并合入：`main` = `b41adc1`，试验分支已删除。以下步骤留作回看。

## 看什么

- 分支对比：https://github.com/ProjectViVy/pens/compare/main...try/ui-at-root
- 或本地：
  ```
  cd .workspace/pens
  git checkout try/ui-at-root
  ```

## 步骤

1. 看仓库根目录
   - 预期：`index.html`、`main.cjs`、`package-win.cjs`、`package.json`、`.gitignore`、`README.md` 直接在最外层；`apps/` 里只剩 `stage-app/`
   - 实测：
2. 读根 `README.md` 的 `## Layout` 与 `## Running the panel`
   - 预期：一句话说明「面板在根、应用在 apps/」，运行三条命令；并写明面板不是 PEN、没接 stage
   - 实测：
3. 读 `docs/DECISIONS.md` 的 D-009
   - 预期：写清为什么这么放，以及**没解决**什么（壳选型、runtime、core/sdk 落点）
   - 实测：
4. 本地跑（可选，需下载 Electron）
   ```
   npm install
   npm start
   ```
   - 预期：在仓库根就能起面板；工作目录从 `apps/pens-ui` 变成根，界面应完全一样
   - 实测：

## 拍板选项

- **合**：我把分支 fast-forward 进 `main` 并删分支（`8208303..b41adc1`，无冲突）。
- **不合**：保持 `apps/pens-ui/` 现状，删掉试验分支即可，`main` 不动。
- **改着合**：例如「面板留根，但 runtime 以后放 `core/`」——说一句，我按这个再调 README/D-009。

## 提醒

这次只动目录与文档，没动一行 UI 代码：四个文件是纯 rename，渲染逐字节相同。Electron 仍未实跑，D-001 的壳选型也仍未拍。
