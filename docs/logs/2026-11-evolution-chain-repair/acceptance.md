# 验收步骤 v0.1.0

> 用户视角：点哪里、看什么、什么算通过。

## 前置

1. 重启面板并刷新：
   ```
   npm run stop && npm start
   ```
   然后 Ctrl+F5。
2. 确认启动日志里 `skipping profile bundle` 为 0 条。

## 步骤

### A. 临时记忆卡不再出现做梦内容

1. 随便开一个新会话，看注入的【临时记忆卡】块。
   - 预期：任何条目都不会以「主人：Use the diva-dream skill…」开头。
   - 实测：<留空>
2. 对照：`/Users/mastwet-macmini/Desktop/dsh-superagent-template/.artifacts/dsh-home/actmem-recap/temp.jsonl` 里应没有任何 `dream-` 行。
   - 实测：<留空>

### B. 技能候选真的能进面板

1. 等下一次 AutoDream（冷却 24 小时；或临时把 `cooldownHours` 调小）。
2. Dream 会话跑完后，打开 设置 → 进化。
   - 预期：「待批技能候选」里出现条目（此前永远为空）。
   - 实测：<留空>
3. 直接查盘（不用等面板）：
   ```
   ls ~/Desktop/dsh-superagent-template/.artifacts/dsh-home/harness/skill-owner/candidates/
   ```
   - 预期：至少一个目录。
   - 实测：<留空>

### C. 人格提案

1. 若某次 Dream 产出 persona 候选，设置 → 人格 的提案页应能看到。
   - 预期：有条目，且批准后 revision 递增。
   - 实测：<留空>

## 不通过时怎么反馈

- 若是候选仍为空：先贴 Dream 会话最后一屏的 `dream_refine status` 输出，以及 `harness/skill-owner/candidates/` 是否为空。
- 若报 `Candidate requires subject, ticket…`：说明 `lib` 没重建，跑 `npm run setup --force` 后重启。
- 若临时记忆卡仍出现 `diva-dream`：贴那一行原文与 `temp.jsonl` 对应行。
