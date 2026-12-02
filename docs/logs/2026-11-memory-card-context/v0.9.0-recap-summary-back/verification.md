# 验证：DV-MEM-010

跑在本机 macOS、工作区 `dsh-superagent-template`、Node 由启动器选定。

## 1. 新用例（分区行为）

```bash
node --test tests/memory-card-briefs.test.mjs
```

```
ℹ tests 7
ℹ pass 7
ℹ fail 0
```

覆盖：摘要在简报区且不在 recent；facts 在 recent 且不在简报区；简报限 3、facts 限 10；
超过 `recentDays` 的简报仍在简报区（且不落 recent）；退役/模糊的简报不回流；`bili` 平台
完全不出现 `local` 简报；3 条 200 字简报 + 10 条 facts 渲染后 ≤ 2200 字。

## 2. recap 侧（开关默认值与写卡链路）

```bash
node --test tests/actmem-recap.test.mjs tests/actmem-recap-facts.test.mjs
```

```
ℹ tests 51
ℹ pass 51
ℹ fail 0
```

关键点：「a recap lands in the decaying card…」这条**故意不传 `writeSummaries`**，
用默认值断言 `cardStored: true` 与卡上 `tags:['recap']` 记录——默认值一旦漂走，它会红。

## 3. 记忆相关批量（渲染/隔离/退役/归档）

```bash
node --test tests/memory-card-prompt.test.mjs tests/memory-context-isolation.test.mjs \
  tests/memory-plugin.test.mjs tests/memory-card-tools.test.mjs \
  tests/memory-retired-archive.test.mjs tests/memory-actmem.test.mjs
```

```
ℹ tests 288
ℹ pass 288
ℹ fail 0
```

包括「一条仍然清晰的记忆不会进退役账本」「退色的记忆只追加一次」「被衰减淘汰的记忆带原因退役
并投递」——退役/归档路径没被本轮改动碰到。

## 4. 全量

```bash
npm test
```

```
ℹ tests 1834
ℹ pass 1827
ℹ fail 0
ℹ skipped 7
```

改动前基线（TODOLIST DV-MEM-009 记录）为 1831 项；本轮净增 3（+7 新用例，且另一条并行工作删掉了
一个测试文件）。**0 失败**。

## 5. 真实卡离线渲染（不重启、不写入）

用当前 `.artifacts/dsh-home/memory/data/memory-card.json` 直接渲染 qq 版：

```
chars: 1605 / 2200
briefs 存在: true | 行数: 3
recent 行数: 10 | fuzzy 行数: 4
briefs 前两行: 2026-11-30 六处提交… / 2026-11-30 目标是为 actmem 打通溯源…
```

即：**真实卡上 1605 字，预算 2200 字，简报区自动收进了 3 条历史摘要（无需迁移）**。

## 6. 顺带修复：scheduler 测试的日期腐坏

改动前 `npm test` 有 1 个与本任务无关的失败：

```
✖ 路由：state / schedules 读得到，非本机 Host 与跨站 POST 被拒
  AssertionError: {"ok":false,"code":"invalid_input","message":"at 规则的时刻必须晚于当前时刻"}
  400 !== 200
```

根因：`tests/assistant-scheduler.test.mjs` 的 `upsertBody()` 写死 `at: '2026-12-01T01:00:00.000Z'`。
到 2026-12-02 这个时刻已过去，校验必然 400——**用例每天都会红，与被测行为无关**。
改为 `new Date(Date.now() + 86_400_000).toISOString()`（推一天），并留注释说明为什么不能再写死。

```bash
node --test tests/assistant-scheduler.test.mjs
ℹ tests 16 / pass 16 / fail 0
```

## 未验证

- **真机注入**：需要重启 3082 才会载入新代码；离线渲染证明了渲染结果，不等于插件已加载。
- **真实 recap 写卡**：重启后要触发一次 `/recap` 才能看到新的 `cardStored: true` 与卡上新记录。
- **退役→归档的真实回执**：摘要要等一次模糊（约 7–14 天）才会退役，本轮无法实测，只能靠既有用例。
- `/recap` 命令面仍只有 `last`，摘要的「人可读回看」还没做。
