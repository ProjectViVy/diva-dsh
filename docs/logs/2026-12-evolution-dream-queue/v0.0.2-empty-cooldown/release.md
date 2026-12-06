# 发布记录 v0.0.2

- 是否发布：**否**（内部修复；未提交、未推送；与 v0.0.1 改动仍未提交）
- 不发布原因：等重启验收；本轮只动 `plugins/dsh-evolution` 工作区与根仓 `docs/dream.md`、日志、TODOLIST。

## 发布步骤

1. `npm run stop && npm start`（在主人自己的终端执行；agent 侧执行会杀掉当前会话）。
2. 面板硬刷新，按 [acceptance.md](acceptance.md) 验 12:33 那次自动梦。
3. 验收通过后再决定提交（连同 v0.0.1 一起）：
   - `git -C plugins/dsh-evolution add src/dream.mjs tests/dream.test.mjs scripts/seed-cursors.mjs && git -C plugins/dsh-evolution commit -m "fix(dream): keep the queue moving and let an empty dream use the short cooldown"`
   - 根仓 `git add plugins/dsh-evolution docs/dream.md docs/logs/2026-12-evolution-dream-queue TODOLIST.md` → 一个 `fix(evolution): …` 提交，再 `git push`。

## 发布后必做

- 需要重启的进程：3082。
- 用户可见的变化：空梦之后不再显示 12 小时冷却；自动链 2 小时后就能再试。
- 需要回头核对的信号：12:33 后 `runs` 是否 +1；空梦后 `lastCheck.reason` 是否为 `cooldown_empty` 并在 2 小时后转 `eligible`。

## 回滚

- 代码：`git -C plugins/dsh-evolution checkout -- src/dream.mjs tests/dream.test.mjs`；根仓 `git checkout -- docs/dream.md`。
- 无需动账本（本次没有改数据）。
- 重启一次让回滚生效。
