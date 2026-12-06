# 发布记录 v0.0.1

- 是否发布：**否**（内部修复；未提交、未推送）
- 不发布原因：等主人重启验收后决定是否提交；本轮只动 `plugins/dsh-evolution` 一个子仓的工作区与 `$DSH_HOME` 的账本。

## 发布步骤

1. 停止再启动：`npm run stop && npm start`（必须在**主人自己的终端**执行；agent 侧执行会杀掉当前会话）。
2. 面板硬刷新。
3. 按 [acceptance.md](acceptance.md) 走 A1–A4。
4. 验收通过后再决定是否提交：
   - `git -C plugins/dsh-evolution add src/dream.mjs tests/dream.test.mjs scripts/seed-cursors.mjs && git -C plugins/dsh-evolution commit -m "fix(dream): mark a signal-less batch read so the queue cannot stall"`
   - 根仓 `git add plugins/dsh-evolution docs/logs/2026-12-evolution-dream-queue TODOLIST.md` → 一个新的 `fix(evolution): …` 提交，再 `git push`。

## 发布后必做

- 需要重启的进程：3082（`npm run stop && npm start`）。
- 用户可见的变化：白日梦页「已记录的会话」6 → 47；下一次做梦的材料从 11 月变成 12-02~05；不会再有「停在 insufficient_signal 不动」。
- 需要回头核对的信号：10:23 后 `runs` 是否 +1、是否读到 12 月材料；若出提案，确认未批准前人格 revision 仍为 2。

## 回滚

- 账本：`node plugins/dsh-evolution/scripts/seed-cursors.mjs --revert`（恢复该 subject 的最新备份）。
- 代码：`git -C plugins/dsh-evolution checkout -- src/dream.mjs tests/dream.test.mjs`，并删除 `scripts/seed-cursors.mjs`（新文件）。
- 重启一次让回滚生效。
