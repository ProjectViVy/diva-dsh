# 发布记录 v0.1.0

- 是否发布：**是**（根仓 + 三个子仓本地提交；未推送远端，等主人决定）
- 不发布原因：—

## 发布步骤

1. 重启面板（**必须**，`lib/` 是启动时载入的）：
   ```
   npm run stop && npm start
   ```
   > 注意：不要在跑着自己会话的 3082 里直接执行 `npm run stop` —— 会把宿主停掉、会话当场断。要么交给主人执行，要么先确认目标进程里不包含当前会话。
2. Ctrl+F5 刷新页面。
3. 观察下一次 AutoDream：设置面板 → 进化 → AutoDream 设置应显示自动检查；命中冷却后会在 15 分钟内看到新的 `自动精炼 …` 会话。

## 发布后必做

- **需要重启的进程**：3082（`dsh-continual-harness`、`dsh-laputa`、`dsh-actmem-recap` 三者都改了）。
- **用户可见的变化**：
  - 进化面板的「待批技能候选」不再永远为空；人格提案同理。
  - 新会话的临时记忆卡里不再出现「主人：Use the diva-dream skill…」。
- **需要回头核对的信号**：
  - 启动日志里 `skipping profile bundle` 应为 0 条。
  - 下一次 Dream 跑完后，`~/.artifacts/dsh-home/harness/skill-owner/candidates/` 应出现目录（此前永远是空）。
  - 若仍失败，先看错误是不是 `Candidate requires subject, ticket…` —— 那说明 `lib` 没重建成功。

## 推送（等主人确认）

```bash
git -C plugins/dsh-actmem-recap push origin HEAD
git -C plugins/dsh-continual-harness push origin HEAD
git -C plugins/dsh-laputa push origin HEAD
npm run ... # 根仓 gitlink 更新后再推根仓
```

三个子仓都在 detached HEAD 或非默认分支上，推送前需要确认目标分支。
