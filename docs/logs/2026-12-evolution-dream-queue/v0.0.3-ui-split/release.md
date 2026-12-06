# 发布记录 v0.0.3

- 是否发布：**否**（纯前端；未提交、未推送；v0.0.1–v0.0.3 仍在工作区）
- 不发布原因：等重启与硬刷新后的真机验收。

## 发布步骤

1. `npm run stop && npm start`（主人自己的终端；agent 侧执行会杀掉当前会话）。
2. 面板硬刷新，按 [acceptance.md](acceptance.md) 过 A1–A4。
3. 验收通过后再决定提交（连同 v0.0.1 / v0.0.2）：
   - `git -C plugins/dsh-evolution add src/dream.mjs src/client.js tests/dream.test.mjs scripts/seed-cursors.mjs && git -C plugins/dsh-evolution commit -m "fix(dream): keep the queue moving, use the short cooldown, and split the two chains"`
   - 根仓 `git add plugins/dsh-evolution tests/evolution.test.mjs tests/evolution-daydream-panel.test.mjs docs/dream.md docs/logs/2026-12-evolution-dream-queue TODOLIST.md` → 一个 `fix(evolution): …` 提交，再 `git push`。

## 发布后必做

- 需要重启的进程：3082（客户端 bundle 在启动时生成 rev）。
- 用户可见的变化：左栏多一个「AutoDream」tab；「白日梦」页不再出现人格链的内容。
- 需要回头核对的信号：`GET /` 里 `dsh-evolution/client.js&rev=` 与重启前不同；AutoDream 页两次梦都在。

## 回滚

- 代码：`git -C plugins/dsh-evolution checkout -- src/client.js`；根仓 `git checkout -- tests/evolution.test.mjs tests/evolution-daydream-panel.test.mjs docs/dream.md`。
- 无需动账本。
- 重启一次让回滚生效。
