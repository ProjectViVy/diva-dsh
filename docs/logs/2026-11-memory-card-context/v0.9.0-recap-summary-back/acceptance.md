# 验收：DV-MEM-010

前置：`npm run stop && npm start`（两个插件都是常驻进程，不重启不生效），并记下 `npm run status` 报出的端口。

## A1 注入不再超预算

```bash
wc -m .artifacts/dsh-home/memory/data/memory-card-prompt-qq.md   # 字符数，不是字节
grep -c "^## 最近的归队简报" .artifacts/dsh-home/memory/data/memory-card-prompt-qq.md
```

期望：

- 字符数 **≤ 2200**（离线渲染实测 1605；重启后真实卡可能略有出入）
- 出现 `## 最近的归队简报`，且该板块下最多 3 行 `- `

## A2 老摘要自动归位，无需迁移

打开记忆面板（或看 `memory-card-prompt-qq.md`）：

- 「最近的归队简报」里是最近 3 条 `归队简报 · …` 记录
- 「最近记得的」里是 facts（`记忆 · … 第 N 轮`），不再混着摘要
- 已退役的 49 条旧摘要**不出现**（它们 `retiredAt` 有值）

期望：`grep -c "归队简报" memory-card-prompt-qq.md` = 3。

## A3 新摘要落卡（关键的一项）

在任意会话执行 `/recap`，然后：

```bash
tail -n 1 .artifacts/dsh-home/actmem-recap/recaps.jsonl | grep -o '"cardStored":[a-z]*'
```

期望：`"cardStored":true`（重启前是 `false`），且命令回复里的头部出现「已入记忆卡」。
同时卡上应新增一条 `tags: ['manual','recap']`、`importance: 45`、`title` 以 `归队简报 · ` 开头的记录。

## A4 facts 仍照旧

同一次 recap 若模型给出了 `facts[]`：

- 卡上新增 `tags: ['manual','fact','recap']` 的记录，带 `provenance.externalId = session:<id>`
- 这些记录出现在「最近记得的」，**不出现在**「最近的归队简报」

## A5 退役通道没被动过

这条只能等：摘要 importance 45，约 7–14 天变模糊后退役。

- `memory-card.json` 里该记录的 `retiredAt` 被写上
- `memory-card-retired.jsonl` 追加一行（同 id 只一次）
- `memory/archive-outbox/receipts.jsonl` 出现对应 `archive_id` 的回执
- 宫殿 `memories` 表出现 `source='actmem-archive'` 的新行

本轮只验证前两步的**前提**：`npm test` 里 `memory-retired-archive` 的 3 条用例仍绿（已验，288/288）。

## 判定

A1–A4 全过 → 本轮 done；A5 转为观察项，写进下一条目的「未验证」。

任何一项不过：先看 `npm run status` 是否真的重启成功，再按 `release.md` 第 1 层回滚（只关 `writeSummaries`），
不要在没有回执的情况下宣称归档成功。
