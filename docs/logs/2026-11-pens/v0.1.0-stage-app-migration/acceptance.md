# 验收步骤 v0.1.0

> 用户视角：点哪里、看什么、什么算通过。本轮没有运行期界面，验收在 GitHub 仓上做。

## 前置

- 能打开 https://github.com/ProjectViVy/pens
- 已登录的浏览器（公开仓其实不登录也能看）

## 步骤

1. 打开 https://github.com/ProjectViVy/pens ，看 README 的 Project status 与新增的 Applications 段
   - 预期：状态是「Decisions, repository bootstrap, and the first application source.」；Applications 段列出 `apps/stage-app/`，并写明「not packaged as a PEN yet」
   - 实测：
2. 打开 `apps/stage-app/` 目录
   - 预期：能看到 `server.mjs`、`cli.mjs`、`stage/`、`src/`、`data/`、`vendor/`、`README.md`、`package.json`；**没有** `demo/Hiyori/`，**没有** `vendor/live2dcubismcore.min.js`
   - 实测：
3. 点进 `apps/stage-app/README.md`
   - 预期：内容与 `vivy-dsh/dsh-stage-app` 的 README 一致（副标题「一个完全独立的 Live2D 呈现进程。它不知道 DSH 存在」）
   - 实测：
4. 打开 `docs/DECISIONS.md`，看 D-007
   - 预期：写着迁移来源 `vivy-dsh/dsh-stage-app`（`828bf5c3`）、三条「实际成立的事实」（逐字节一致 / 不是 PEN 包 / 专有资产不入库）、以及「diva-dsh 将引用 pens、本机不再保存 dsh-live2d 类资源」标注为方向而非已完成
   - 实测：
5. 在仓里点 Commits，看最近两笔
   - 预期：`feat: import stage-app as the first application`、`docs: record the stage application migration (D-007)`，main 最新为 `4bcfa7e`
   - 实测：

## 不通过时怎么反馈

- 哪一步、看到什么、浏览器地址栏那条 URL；如果文件缺失，指明是哪个路径。
- 如果你希望布局不是 `apps/stage-app/`（比如 `stage-app/` 直接在根、或 `packages/`），现在改名最便宜——一次 `git mv` 就够，告诉我名字即可。
