# 发布记录 v0.1.0

- 是否发布：是（推送到 `ProjectViVy/diva-dsh` 的 `main` + 四个子仓的 `main`）
- 不发布原因：—

## 发布步骤

1. 子仓先合并先推（顺序不能反，根指针要指向子仓已有的提交）：

   ```bash
   # 三个可快进的
   git -C plugins/dsh-daily        checkout main && git merge --ff-only origin/wip/2026-12-10-checkpoint && git push origin main
   git -C plugins/dsh-assistant    checkout main && git merge --ff-only origin/wip/2026-12-10-checkpoint && git push origin main
   git -C plugins/dsh-vivy-studio  checkout main && git merge --ff-only origin/wip/2026-12-10-checkpoint && git push origin main

   # 真分叉，必须 merge（不能 ff）
   git -C plugins/dsh-skin-manager checkout main && git merge --no-ff origin/wip/2026-12-10-checkpoint && git push origin main
   ```

2. 根仓合并：

   ```bash
   git merge --no-ff diva/wip/2026-12-10-checkpoint   # 解 4 处冲突，见 verification.md §3
   git commit                                          # chore(merge): bring the 2026-12-10 checkpoint into main
   ```

3. 门禁修复单独一个提交：

   ```bash
   git commit -m "test(standard): register the surfchannel panel and exempt its legacy layout"   # bb36109
   ```

4. 根仓推送：

   ```bash
   git push diva main
   ```

## 发布后必做

- **需要重启的进程**：3082 上的 DSH 宿主 + 全部插件（`npm run stop && npm start`）。**必须主人自己在外部终端做**——会话内重启会杀掉当前会话。要不要顺带 `npm run setup` 由主人定；合并本身没引入新依赖或新 submodule，`setup` 不是必需的。
- **用户可见的变化（重启后才出现）**：
  - 日常面板 = Today / 工作 / 生活 / 关于她 四页签；「工作」是按目标的看板（可切卡片视图）。
  - 设置 → 皮肤里多一个「A厨」（纸墨赤陶，备注「是a厨，好核心哦！」）。
  - Superagent 主会话恢复派工工具；每轮回复底部有白日梦徽章。
  - 左栏 MSP 的归属改由四层判定决定（声明 → 行结构 → 标签白名单 → 位置）。
- **需要回头核对的信号**：
  - 启动日志里 `--patch` 那行没有报错、router preset 只出现一次且 `delegation` 组在末尾。
  - 宿主控制台无 `skipping profile bundle "surfcore"` 之外的新告警。
  - 「日常」四个页签都能切、A厨 选中后刷新仍是 A厨。

## 不做的事（明确）

- **不删** `wip/2026-12-10-checkpoint`（本地与远端都留）。
- **不动** `plugins/surfcore`：它工作区里还有 32 个文件、8 个未推送提交的 fork 本地改动，按主人要求留给他自己处理。这也正是 `npm test` 那 45 条红的来源。
- **不推** `plugins/dsh-continual-harness` 的 `fix/tail-biased-trajectory`、`third-party/dsh-im`——它们已在远端各分支上，与本轮无关。
