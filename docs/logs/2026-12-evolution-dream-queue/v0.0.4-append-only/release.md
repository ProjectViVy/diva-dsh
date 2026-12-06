# 发布记录 v0.0.4

- 是否发布：**否**（未提交、未推送；v0.0.1–v0.0.4 仍在工作区）
- 不发布原因：等重启验收；提示词切换需要主人决定。

## 发布步骤

1. `npm run stop && npm start`（主人终端）。
2. 面板硬刷新；按 [acceptance.md](acceptance.md)，**先处理提示词**（恢复默认或改写 schema）。
3. 验收通过后再决定提交（可连同 v0.0.1–v0.0.3）：
   - `git -C plugins/dsh-evolution add -A && git -C plugins/dsh-evolution commit -m "fix(dream): keep the queue moving, append one line, and let words about us open a dream"`
   - 根仓 `git add plugins/dsh-evolution tests/evolution.test.mjs tests/evolution-daydream-panel.test.mjs docs/dream.md docs/logs/2026-12-evolution-dream-queue TODOLIST.md` → 一个 `fix(evolution): …` 提交，再 `git push`。

## 发布后必做

- 需要重启的进程：3082。
- 用户可见的变化：梦的提案变成「在人格文件末尾加一行」；「关于你们俩」的话现在也能打开梦。
- 需要回头核对的信号：`dreamed` 的 run 里 `field` 与 `candidateId`；人格面板里候选的正文形状。

## 回滚

- 代码：`git -C plugins/dsh-evolution checkout -- src/ tests/`；根仓 `git checkout -- docs/dream.md`。
- 提示词：AutoDream 页「载入历史版本」→ `d4f92bb9b099`（备份额外存了一份 `.pre-append-rule.md`）。
- 重启一次让回滚生效。
