# 验收清单 — DV-MEM-003

重启 3082 后逐项打勾。

## A. 新写入带锚点

- [ ] **A1** `npm run stop && npm start`
- [ ] **A2** 在任意会话里触发一次简报：`/recap`
- [ ] **A3** 读卡上该条的锚点：
  ```sh
  node -e "const c=require('./.artifacts/dsh-home/memory/data/memory-card.json');
  const r=c.records.filter(x=>(x.tags||[]).includes('recap')).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  console.log(r.title); console.log(r.provenance.externalId);"
  ```
  **期望**：`session:session-<uuid>`（旧记录是 `manual:<hash>`）

## B. 能追回原话（这才是验收点）

- [ ] **B1** 取 A3 那个锚点，去掉 `session:` 前缀得到裸会话 id
- [ ] **B2** 在宿主进程内经 `ctx.sessionQuery.readSession(id)` 读它 ——
  或在 shell 里等价验证：
  ```sh
  SID=<裸会话 id>
  zstd -dc .artifacts/dsh-home/sessions/*/$SID/session.v4.jsonl.zstd | head -5
  ```
  **期望**：能看到那次对话的真实事件，不是摘要
- [ ] **B3** 找到其中的用户消息，确认内容与当时说的一致

> 本地已用本会话 id 实测：**43ms、3979 个事件、追回首条用户消息**。

## C. 不破坏既有数据

- [ ] **C1** 历史 59 条记录仍是 `manual:<hash>`，卡片照常渲染、照常可读
- [ ] **C2** `npm test` 全绿（1816 项，1809 过，7 跳过）

## D. 红线

- [ ] **D1** 新记录的 `conversationKey` **不包含** `session-`：
  ```sh
  node -e "const c=require('./.artifacts/dsh-home/memory/data/memory-card.json');
  console.log(c.records.filter(r=>String(r.conversationKey||'').includes('session-')).length);"
  ```
  **期望**：`0`

## 已知限制

- [ ] **E1** 历史记录**无法**补锚点（当时没记录会话 id），它们的 `externalId`
  只是内容哈希。这不是 bug，是信息从未存在过。

## 回滚

```sh
git checkout -- plugins/dsh-actmem-recap plugins/memory \
  tests/actmem-recap.test.mjs
rm -f tests/memory-provenance.test.mjs
```
