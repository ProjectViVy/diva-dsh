# 验收清单 — DV-MEM-009

迁移那半已经跑过并复核；下面 A 段是**面板**，需要重启 3082 + 硬刷新浏览器。

## A. 面板「待确认常驻」

- [ ] **A1** `npm run stop && npm start`（新路由在 `http.mjs`，纯 Node 侧，不重启不注册）
- [ ] **A2** 浏览器硬刷新（`Cmd+Shift+R`）后进「记忆」→「记忆卡」页，应看到新卡片 **常驻提案**
  - 期望：`待批 0 条 · 已常驻 0/5`
  - 若显示「读取失败：…」，把错误文本发我；多半是 `pendingPins()` 首次调用建账本时权限/路径问题
- [ ] **A3** 让 agent 调一次 `memory_card_propose_pin`（或你自己在会话里说「把某条设为常驻」），再刷新页面
  - 期望：出现一条提案，含理由、`记忆 mem_xxx`、提议时间
  - 期望：**卡里那条记录此时仍是普通状态**（`pinned` 仍为 0）——提案不等于常驻
- [ ] **A4** 点「批准常驻」
  - 期望：提示「已批准为常驻」，卡片计数变 `已常驻 1/5`，提案从列表消失
  - 期望：该记录在记录列表里出现常驻标记，清晰度不再衰减
- [ ] **A5** 再提一条并点「拒绝」
  - 期望：提案消失、记录**没有**变常驻；账本状态是 `rejected`，不能重复裁决
- [ ] **A6** 常驻满 5 条后，「批准常驻」按钮应置灰

## B. 会话锚点（重启后新写入才生效）

- [ ] **B1** 重启后让 agent 调一次 `memory_card_remember`，然后：
  ```sh
  node -e "const c=require('./.artifacts/dsh-home/memory/data/memory-card.json');
  const r=c.records.filter(x=>String((x.provenance||{}).externalId||'').startsWith('session:'));
  console.log('带 session 锚点:', r.length); console.log(r.slice(-1)[0]?.provenance);"
  ```
  **期望**：至少 1 条，锚点形如 `session:session-<uuid>`
- [ ] **B2** 用该 uuid 反查原话（这是不变式的最终检验）
  ```sh
  node -e "const {readFileSync}=require('fs');
  const s=readFileSync('.artifacts/dsh-home/sessions/--Users-mastwet-macmini-Desktop-dsh-superagent-template--/session-<uuid>/events.jsonl','utf8');
  console.log(s.split('\n').length,'events');"
  ```
  **期望**：能读到该会话事件，且里面有写入这条记忆的那一轮

## C. 迁移结果的观感（已执行，只需确认）

- [ ] **C1** 记忆卡页「记录」数应为 **63**（62 local + 1 qq），不是 4
- [ ] **C2** 新会话里注入的「最近记得的」不应再是空/极短；`memory-card-prompt-qq.md` 保持 4 KB 量级
- [ ] **C3** 若觉得历史简报占了太多注入预算，告诉我，我可以把这条迁回的记录标成低权重（`importance` 下调），但**不会**再改 scope

## 不用验的

- 迁移脚本的回滚路径：`--revert` 需要一份备份，逻辑与 `--apply` 同源，已读过代码；真回滚会覆盖现卡，没有理由为验收去动它
