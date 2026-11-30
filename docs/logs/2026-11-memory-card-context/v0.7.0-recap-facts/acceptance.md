# 验收清单 — DV-MEM-008

重启 3082 后逐项打勾。

## A. 摘要不再进卡

- [ ] **A1** `npm run stop && npm start`
- [ ] **A2** 触发一次 `/recap`，然后确认**没有新增**「归队简报」记录：
  ```sh
  node -e "const c=require('./.artifacts/dsh-home/memory/data/memory-card.json');
  const r=c.records.filter(x=>(x.tags||[]).includes('recap')&&!x.tags.includes('fact'));
  console.log('摘要记录数:', r.length, '| 最新:', r.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))[0]?.createdAt);
  ```
  **期望**：条数与时间戳**不变**（旧记录仍在，但没有新增）
- [ ] **A3** `/recap last` 仍能看到完整摘要 —— 摘要没有丢，只是不进卡了

## B. facts 进卡

- [ ] **B1** 触发一次 `/recap`（会话里最好有值得记的事实，比如确认一个偏好）
- [ ] **B2** 看卡上的 fact 记录：
  ```sh
  node -e "const c=require('./.artifacts/dsh-home/memory/data/memory-card.json');
  const f=c.records.filter(x=>(x.tags||[]).includes('fact'));
  console.log('fact 条数:', f.length);
  for(const x of f.slice(0,5)) console.log(' ', x.title, '| imp', x.importance, '|', x.provenance.externalId);"
  ```
  **期望**：每条带 `记忆 · … · 第 N 轮` 标题、`session:` 锚点、`importance >= 60`

## C. 溯源仍通

- [ ] **C1** 取 B2 里某条的 `provenance.externalId`，去掉 `session:` 前缀
- [ ] **C2** 用该 id 定位会话，确认能读到原话（同 DV-MEM-003 的 A/B 项）

## D. 防编造闸门

- [ ] **D1** 检查事实里**没有**「本轮已实现…」「测试通过…」这类进度话术：
  ```sh
  node -e "const c=require('./.artifacts/dsh-home/memory/data/memory-card.json');
  const bad=c.records.filter(x=>(x.tags||[]).includes('fact')&&/本轮|已实现|测试(通过|全过)|做到第/.test(x.text));
  console.log('疑似进度混入 facts:', bad.length);"
  ```
  **期望**：`0`（若有，说明提示词还需加强，记进 TODOLIST）

## E. 卡片容量

- [ ] **E1** 观察「最近记得的」是否空出了位置：
  ```sh
  node -e "const c=require('./.artifacts/dsh-home/memory/data/memory-card.json');
  const qq=require('fs').readFileSync('./.artifacts/dsh-home/memory/data/memory-card-prompt-qq.md','utf8');
  console.log('注入卡字符数:', qq.length, '/ 预算 2200');"
  ```
  这是本轮的**核心收益指标**：摘要退出后，注入里应该主要是事实而不是流水账。

## F. 已知剩余风险

- [ ] **F1** 模型可能写出「有轮次号但不是真来自那轮」的 fact。提示词拦不住，
  只能抽查。若发现，记进 TODOLIST 考虑加交叉校验。

## 回滚

```sh
git checkout -- plugins/dsh-actmem-recap tests/actmem-recap.test.mjs
rm -f tests/actmem-recap-facts.test.mjs
```

或只把摘要放回卡（不改代码）：`card.writeSummaries: true`
