# DV-MEM-011 recap 生命周期四修：面板取数、空闲补简报、内部会话过滤、temp 写侧退役

- 状态：代码、测试、文档完成；**需重启 3082 载入新代码**（面板另需硬刷新）
- 日期：2026-12-02
- owner：lead
- Scope：`plugins/memory/src/{service.mjs,client.js}`、`plugins/dsh-actmem-recap/src/{index.mjs,temp.mjs,README.md,cordis.patch.yml}`、`tests/{actmem-recap,actmem-temp-retire,memory-actmem}.test.mjs`、`TODOLIST.md`、本日志目录
- 来源：主人 2026-12-02「我看最后一条：记忆 · 2026-12-02 09:31 · 第 3 轮，这个好像是我们改之前的，改之后好像确实是一条都没进」

## 先把误判拆掉

那句话是**两个不同的问题叠在一起**：

1. **写入没坏**。`recaps.jsonl` 里 18:39 那条 `cardStored: true`，卡上同时落了 3 条 facts + 1 条摘要，是数组第 83–86 条。
2. **面板取错了数**。`snapshot().records` 按 `firstMet → pinned → importance → createdAt` 排序，而 `client.js` 直接 `slice(0, 5)` 当「最近记忆」——于是第 5 条正好是 `记忆 · 09:31 · 第 3 轮`（importance 75），看上去像「09:31 之后一条都没进」。
3. **确实有一段没进**：20:59–21:21 的 27 轮会话产出 **0 份简报**，内容只停在临时卡的 24 小时窗口里——这不是写入失败，而是**调度从没被触发**。

## 四件修复

| # | 根因 | 改法 |
| --- | --- | --- |
| R1 | 「最近记忆」取的是重要度前 5 | `service.snapshot()` 增加 `recent`（按 `createdAt` 倒序 5 条），`client.js` 改用它；`records` 的排序不动（列表分页靠它） |
| R2 | 判据只挂在 `turn/end`，「说完就走」永远轮不到 | 加空闲扫描 `sweepIdle`（`sweepIntervalMs` 默认 60s，0 关闭）：原有三条门槛 + 新增「最后一条对话已停 `delayMs`」+ 「距上次尝试 ≥ `delayMs`」（失败节流） |
| R3 | 内部会话只挡在临时卡外，没挡在 recap 外 | 触发口补 `isSubagentSession` / `isInternalSessionId` 守卫；`orchestrator-*` 已写进卡的 6 条历史保留不删 |
| R4 | temp 已覆盖条目读侧退役、写侧留盘（112 条里 70 条） | `tempStore.append()` 收 `isCovered`；压实条件加「已覆盖 ≥ 32 条」，过滤时删掉已覆盖条目 |

**关键一点**：R4 的读、写两侧共用 `index.mjs` 里同一个 `coveredByRecap` 闭包。两边各写一份判据，迟早漂成两个「已退役」的定义。

## 行为边界

- 扫描**不新增语义**：与下一个 `turn/end` 会做的事完全一样，只是不再要求「先说一句话」。
- `lastAttemptAt` 是新增的节流：没有它，一个持续失败的会话会每 60 秒打一次模型。
- 重启后 `sessions` 为空，扫描只覆盖**本进程内观察过**的会话；首个 `turn/end` 仍只播种基线，不会立刻补旧会话。

## 未做

- 不改「记忆列表」分页顺序、不动卡片的衰减/归档契约
- 不删历史已写入的 4 条 `orchestrator-*` 之外的内部会话简报（需单独数据操作）
- 不新增 `/recap list` 之类的读取入口
- 不改 `delayMs` / `minCompletedTurns` / `minTurnsBetweenRecaps` 默认值

## 下一步

重启 3082（面板另需硬刷新）→ 按 `acceptance.md` 过 A1–A4。
