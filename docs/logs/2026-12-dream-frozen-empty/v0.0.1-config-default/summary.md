# 自动精炼冻结空快照（旧 manifest 缺 maxRefs → NaN 切片）

## 现象

2026-12-03 01:08 的自动精炼会话「自动精炼 2026-12-03 01:08」（`dream-2946f3de-e180-40be-a8b9-87d802e5e980`）跑完 7 步后如实报告：

> **Blocked — the request's frozen material is empty. No plan submitted, no candidates staged.**

主人在 02:35 报「01:18 的自动精炼反馈有问题」。面板上该 run 一直显示「精炼中 / 综合材料中」，不自行推进。

## 时间线（本地时间）

| 时间 | 事件 |
| --- | --- |
| 12-02 13:57 | `f3e22e6` 上线：新增 `maxSessions/maxRefs/emptyCooldownHours` 默认值，引入 `boundSnapshot` |
| 12-03 01:08:47 | 定时检查判 `eligible`（62 会话 / 18096 条一手证据），创建 `dream_28792417`，冻结 `{sessions: [], refs: []}` |
| 01:08:49 | 启动精炼会话「自动精炼 2026-12-03 01:08」 |
| 01:08–01:10 | `claim` 返回 `refs: 0, sessions: []`；`evidence` 返回 `{"sessions": []}`；`baseline` 正常 |
| 01:10:04 | 空 plan 被拒：`Plan needs factCards/coverage/candidates arrays and at least one coverage id` |
| 01:10:16 | 模型写出受阻结论，`turn/end` 以 **completed** 结束（不是 error） |
| 01:10–03:19 | run 停在 `planning`，请求 `running`，每 15 分钟 tick 被 `in_progress` 挡住 |
| 03:19:35 | deadline 后被 `maintain()` 结算为 `timed_out`/`blocked`，`consecutiveFailures = 1` |

## 根因

`DreamJournal.read()` 直接返回磁盘上的 `config`，不与 `DREAM_DEFAULTS` 合并（`src/dream.mjs:88`）。这份 journal 写于新默认值上线之前，config 只有 4 个键：

```json
{ "enabled": true, "cooldownHours": 24, "minSessions": 5, "minPrimaryEvents": 10 }
```

于是 `boundSnapshot()` 里：

```js
if (sessions.length >= config.maxSessions || taken >= config.maxRefs) break   // undefined 比较 → false
const slice = own.slice(0, Math.max(config.maxRefs - taken, 0))               // Math.max(NaN, 0) → NaN
```

`slice(0, NaN)` 是空数组 → `if (!slice.length) continue` → **62 个会话全部被跳过**，快照被冻结成 0 会话 / 0 条证据。

已单独复现：`Math.max(undefined - 0, 0) === NaN`，`[1,2,3].slice(0, NaN)` 返回 `[]`。

**为什么以前没事**：11-26、11-27 那两次请求的快照是完整的（57 会话/16714 条、60 会话/17861 条），因为 `boundSnapshot` 那时还不存在。本次是它上线后的第一次真正自动精炼。

## 空快照之后为什么必然死锁

1. `planDefect()` 要求 `coverage` 至少一条（`src/dream.mjs:369`），而空快照里没有任何 ref 可以进 coverage——模型没有合法路径结算成 `completed_empty`。
2. `startDreamWatcher` 只在 `turn/end` 的 `reason.kind === 'error'` 时结算（`src/dream.mjs:943`）。这次结束原因是 `completed`，所以 run 不结算，白占唯一精炼名额 2 小时，最后被记成「运行超时」——这也是面板反馈看起来不对的另一半原因。

## 修复

1. `DreamJournal.read()`：读出后 `config = { ...DREAM_DEFAULTS, ...(value.config ?? {}) }`。旧 journal 自动补齐缺键，下一次写盘即持久化迁移（tick 每 15 分钟会写 `lastCheck`）。
2. `boundSnapshot()`：对残缺/非法 config 回落默认上限，挡在最后一个门之前，不让任何调用方把一次精炼切成 0 条。
3. 新增两条用例：旧形状 manifest 读默认并写回；残缺 config 仍能 bound 出最多 6 会话 / 300 条并正确标 `truncated`。

不改的东西：用户自己调过的 `cooldownHours: 24 / minSessions: 5 / minPrimaryEvents: 10` 原样保留（合并是「缺才补」）。

## 影响面

- 本次消费：8425 入 / 1242 出 / 45696 缓存 tokens，一次空跑。
- 修复前每轮自动精炼都会空跑并失败退避（24h → 24h → 48h…），`consecutiveFailures` 还会持续累加。
- 该 journal 的 config 会在重启后第一次 tick 时自动补齐，无需手改数据。

## 遗留（不在本次范围）

- **Session 正常结束但没提交 plan 时不结算**：watcher 只处理 error，所以「模型撞上连接错误后放弃」或「模型提前收尾」都会表现为 2 小时后「运行超时」。建议单独一条：`turn/end` 为非 error 时，若 run 仍无 `planDigest` 且 Session 已不再活跃，按「Session 未提交计划」结算。
- **bound 的配额被首个大会话吃满**：真实 11-27 快照（60 会话/17861 条）按 `maxRefs=300` 只装进 1 个会话（300 条，剩 100 条标 truncated）。这是 `f3e22e6` 既有的设计选择，不是本次 bug，但会让「跨会话综合」很难发生。
- `node --test` 在本机 Windows 沙箱下 `spawn EPERM`，测试只能按文件直接 `node <file>` 执行（见 verification）。
