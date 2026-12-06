# 验证

## 真机：10:30 重启后的 gate

```
任务重启进程 10:30:03 → 首次 tick 10:30:05
journal: lastCompletedAt = 2026-12-05T00:22:54.978Z
         lastEmptyAt     = 2026-12-05T00:22:54.978Z
lastCheck = {at: 2026-12-05T02:30:05.684Z, eligible: false, reason: "cooldown"}
```

08:22 的空梦在 10:22 已过 2 小时短冷却，却因为同一个 `lastCompletedAt` 落进 12 小时分支 → 面板显示「冷却中（一次完整的梦之后默认等 12 小时）」，下一次 20:22。这就是本次修的问题。

## 新判定对真实账本的复算

以 10:33 手动梦之后的账本（`lastEmptyAt = lastCompletedAt = 02:33:29Z`）跑修好的 `dreamGate`：

```
+2h-1m  → cooldown_empty
+2h+1m  → eligible        （旧代码这里会是 cooldown，直到 +12h）
+13h    → eligible
反向对照：completed 比 empty 晚 1h（出过提案）→ +3h 仍是 cooldown
```

## 单测

```
$ node --test plugins/dsh-evolution/tests/*.test.mjs
ℹ tests 37  ℹ pass 37  ℹ fail 0
```

新增断言组（在既有的 gate 用例里）：

```js
const emptyDream = state({ lastCompletedAt: at(T0 - 3h), lastEmptyAt: at(T0 - 3h) })
assert.equal(dreamGate(emptyDream, known(), T0).eligible, true)   // 空梦只吃 2h
const productive = state({ lastCompletedAt: at(T0 - 3h), lastEmptyAt: at(T0 - 6h) })
assert.equal(dreamGate(productive, known(), T0).reason, 'cooldown') // 出提案仍吃 12h
```

## 真机：手动梦（验证 v0.0.1 的队列迁移）

```
POST /dsh-evolution/api/dream/run  {"trigger":"manual"}
→ {ok:true, id:"dream_056a83b2…", outcome:"empty", refs:{sessions:6, messages:33}, ms:3583,
   usage:{input:2781, output:86},
   dream:"梦里没有具体的事，只有几句话反复出现：他让我修，让我别做模块，让我先看效果。我站在一堆没进卡的记忆旁边，想着他说的「实测好用」。醒来时不确定这是不是要改什么。",
   reason:"今天他的话都是任务指令与操作确认，没有任何一句指向我该是谁、该怎么相处或该往哪去。"}
```

- 材料是 **12-02~05**（含本次会话的「修吧」「已经重启了」），不再是 11 月 → v0.0.1 的 B 生效。
- `dream.json`：runs 2、cursors 53；`lastEmptyAt = lastCompletedAt = 02:33:29Z`（旧 gate 会据此再压 12 小时，新 gate 只压 2 小时）。
- 无人格候选（`/dsh-laputa/api/candidates` → `[]`），审批板仍是那 1 条 12-01 的旧技能候选。

## 迁移后的队列（手动梦之后，离线复算）

```
queue: 3 sessions, 50 messages
next batch: 3 sessions, 50 messages, 5 signals
   session-4e99c2f4 n=4  2026-12-02T16:16Z
   session-29fee5bf n=26 2026-12-02T12:57Z   ← 昨晚那段长会话
   session-d0ab4d6c n=20 2026-12-01T23:41Z
```

## 未跑

- 重启后 12:33 的自动梦（要等 2 小时）。
- `npm test` 全量（本轮只碰插件 `dream.mjs`/单测与根 `docs/dream.md`）。


## 重启后的真机结果（12:21 重启）

- 自动梦在 **12:36:32** 触发——距 10:33 那次空梦 2 小时 03 分（旧 gate 会等到 22:33）。**2 小时短冷却恢复，本条修复生效。**
- 那次调用失败：`model-failed: model call failed: Request timed out.`（4 会话 / 51 条，11.6 s，材料仅 4,070 字符，不是载荷过大）。失败按设计退避，游标不动。
- 12:44 手动重试成功：`empty`，4 会话 / 52 条，3.6 s，input 4,530 / output 84；`consecutiveFailures` 归零，`lastFailedAt` 保留。
- 结论：gate 判定正确；12:36 的失败是上游模型一次性超时（本机会话的模型调用同时正常）。
