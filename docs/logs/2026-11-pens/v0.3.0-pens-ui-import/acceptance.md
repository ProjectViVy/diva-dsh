# 验收步骤 v0.3.0

> 导入已完成并推送。验收 = 你能确认「要的就是这个」，或指出下一步该接什么。

## 前置

- 仓库：https://github.com/ProjectViVy/pens（`main` = `8208303`）
- 目录：`apps/pens-ui/`（6 个文件，约 52 KB）

## 步骤

1. 看目录与说明
   - 预期：`index.html`、`main.cjs`、`package-win.cjs`、`package.json`、`README.md`、`.gitignore`；README 里写明来源是 Open Design 的 `pens-demo`，改了什么、排除了什么
   - 实测：
2. 本地跑一次（需要网络下载 Electron 45.4.1）
   ```
   cd apps/pens-ui
   npm install
   npm start
   ```
   - 预期：出现 1280×900 的 PENS 窗口，标题 `PENS`，无菜单栏，F11 切全屏
   - 实测：
3. 点四页标签与「安装应用」
   - 预期：常用/数字人/游戏/生产力 四页可左右翻；「安装应用」弹窗（文案写「应用商店暂未连接」）
   - 实测：
4. 点「数字人」「语音伙伴」「小游戏」「数独」
   - 预期：都显示「这个应用还在准备中」——这是现状，不是坏掉
   - 实测：
5. 写一条笔记 → 关窗 → 重开
   - 预期：笔记还在（`localStorage`）。**这条是最值得你亲自确认的**，因为本轮没实测持久化
   - 实测：

## 不通过时怎么反馈

- 「要独立仓」「要放 apps 别的名字」「壳不要 Electron」——直接说，我改。
- 如果你要的「整合」是**和 stage-app 联动**（例如数字人页直接起 `apps/stage-app/` 的舞台），那是下一步的活，说一声我开条目。

## 已知偏差

- 设置页写「关于 PENS 1.0」，`package.json` 是 `0.1.0`——没动，原样保留。
- 源目录（AppData 里那份）和它的 507 MB `dist/` 没删，仍在原处。
