# 验收清单 — DV-MEM-007

重启 3082 后逐项打勾。

## A. 工具出现

- [ ] **A1** `npm run stop && npm start`
- [ ] **A2** 模型侧看到 4 个新工具：
  ```
  memory_card_recall / memory_card_remember / memory_card_forget / memory_card_propose_pin
  ```
- [ ] **A3** **没有** `memory_card_pin` 这种直达工具（这是本设计的关键：模型不能自己常驻）

## B. 读写

- [ ] **B1** 让我记一条：「记住：大湿不喜欢被叫真名，朋友都叫他大湿」
  → 应走 `memory_card_remember`，返回「已记下」
- [ ] **B2** 让我查：「你记得关于称呼的什么？」→ 应走 `memory_card_recall`，能查回来
- [ ] **B3** 检查写入的 scope：
  ```sh
  node -e "const c=require('./.artifacts/dsh-home/memory/data/memory-card.json');
  const r=c.records.find(x=>x.text.includes('大湿'));console.log(r.scope,r.platform,r.pinned);"
  ```
  期望：`local local false`

## C. 提案流（核心）

- [ ] **C1** 让我提议常驻：「把刚才那条提议成常驻」
  → 应走 `memory_card_propose_pin`，回「**现在还不是常驻**」
- [ ] **C2** 复查 **pin 没有变**：
  ```sh
  node -e "const c=require('./.artifacts/dsh-home/memory/data/memory-card.json');
  console.log('pinned 条数:', c.records.filter(r=>r.pinned).length);"
  ```
  期望：**仍为 0**
- [ ] **C3** 看提案队列：
  ```sh
  cat .artifacts/dsh-home/memory/data/pending-pins.json
  ```
  期望：`proposals` 里有 1 条 `status: "pending"`
- [ ] **C4** 你说「批准」→ 我调 `decidePin(approved)` → 复查 pinned 变成 1，
  且该条出现在 `## 永远不会忘的`

## D. 拒绝不可翻转

- [ ] **D1** 再提一条，你拒绝 → 再让我批准同一条 → 必须报
  `PIN_PROPOSAL_DECIDED`（一次拒绝不能被事后改成批准）

## E. 常驻保护

- [ ] **E1** 对已常驻那条让我「忘掉它」→ 应被拒绝（`pinned` 必须取消置顶才能遗忘）

## F. 已知不做

- [ ] **F1** 面板没有「待确认常驻」界面——目前靠我读 `pendingPins()` 给你听。
  要界面的话是下一轮的事。

## 回滚

```sh
git checkout -- plugins/memory tests/actmem-recap.test.mjs
rm -f plugins/memory/src/{pending-pins,tools}.mjs tests/memory-{card-tools,pending-pins}.test.mjs
```
