# 验收清单 — DV-MEM-005

重启 3082 后逐项打勾。

## A. 投递链路（Bug B）

- [ ] **A1** `npm run stop && npm start`，确认服务在新进程上
- [ ] **A2** 等一轮对话结束（触发一次 recap），然后看
  `$DSH_HOME/memory/data/memory-card-prompt-qq.md` **不再是 0 字节**
  ```sh
  wc -c .artifacts/dsh-home/memory/data/memory-card-prompt-qq.md
  ```
- [ ] **A3** 该文件里能看到 `【记忆卡` 与 `## 最近记得的`

## B. 落位（Bug A）

- [ ] **B1** 重启后新产生的 recap 记录满足 `scope: 'local'`、`platform: 'local'`
  ```sh
  node -e "const c=require('./.artifacts/dsh-home/memory/data/memory-card.json');
  const r=c.records.filter(x=>(x.tags||[]).includes('recap')).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
  console.log(r[0].title, r[0].scope, r[0].platform);"
  ```
- [ ] **B2** 私聊渲染能看到简报（不再只有 owner 那 1 条）
- [ ] **B3** B 站上下文里**看不到**简报（隐私红线）
  ```sh
  node -e "import('./plugins/memory/src/card-engine.mjs').then(m=>{
    const c=require('./.artifacts/dsh-home/memory/data/memory-card.json');
    console.log(m.renderMemoryCard(c,{platform:'bili'}).length);})"
  ```
  期望：`local` 记录贡献 0 字（只剩 B 站自己的公开记忆）

## C. 隔离没有放宽

- [ ] **C1** 群 101 的私有记录不出现在群 202（`npm test` 已覆盖，真机抽查一次即可）
- [ ] **C2** 子 agent 仍然拿不到卡（`memory-card-prompt` 测试已覆盖）

## D. 已知不会自动发生的事

- [ ] **D1**（需决策）历史 56 条 recap 仍是 `scope: 'qq'`。是否写一次性迁移
  （把 `tags` 含 `recap` 的旧条目改为 `local`）？**未做**，等主人拍板。

## 回滚

改动集中在 5 个源文件，`git checkout` 即可回滚：

```sh
git checkout -- plugins/memory plugins/dsh-actmem-recap \
  tests/memory-context-isolation.test.mjs tests/memory-card-prompt.test.mjs tests/actmem-recap.test.mjs
```

`cardInjection.genericFallback: false` 可在**不**改代码的前提下恢复旧的投递行为。
