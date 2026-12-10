# 原版执行器接回：`coordinator: dream | native` 开关

## 现象与背景

2026-12-03 下午决定改线：**优先修好从未真正跑过的进化路线**，并把原版（fork 上游 `dsh-continual-harness`）的会话内精炼策略重新接回。主人先要体验，再决定是否让白日梦吞掉它、以及是否退役 AutoDream。

主人问「你之前说有接线拔了，可以也做一个兼容性接回吗？」——本交付就是这条兼容接线。

## 事实核对（与先前说法的一处更正）

- 现在 `apply()` 里：`const coordinator = createManualDreamCoordinator(candidateHome)`，所有 `harness_refine` / `/refine` 都转发给 Evolution 开 Dream 会话；原版 `createRefineCoordinator(...)` 整段被替换。
- **更正**：原版的自动 gate（`registerHarnessDriver`）在导入的上游版本里**也没有接线**——`d270109:src/index.ts` 只 import 了 `DEFAULT_TURN_INTERVAL` / `DEFAULT_COOLDOWN_MS` 两个常量用于配置默认值，从未调用 `registerHarnessDriver`。所以本次不是"恢复"自动触发，而是**补上一条从未接的线**，因此默认关闭、只在 `native` 下生效。
- 原版的 `owner-candidates` 装饰器已在 `ea1d4e9` 按 DV-EV-020（选 B：删除）移除，**不恢复**。

## 改动

| 文件 | 改动 |
| --- | --- |
| `src/index.ts` | 新增配置 `coordinator: 'dream' \| 'native'`（默认 `dream`）；`native` 时恢复原版 `createRefineCoordinator` 构造（Route A 复用宿主请求快照、诊断、`requireGlobalApproval`、`skillOwner` 注入），并在 `native` 下注册 `registerHarnessDriver` |
| `README.md` | Config 表新增 `coordinator`；`autoRefine` / `auditReviews` 由"已忽略"改为"仅 `native` 下生效"；Capabilities 与说明段同步 |
| `cordis.patch.yml` | 显式写出 `coordinator: dream`，并附上体验原版时该开的四项档位（注释形式） |

## 行为

- **默认（`dream`）**：与改动前完全一致，`harness_refine` → Evolution → Dream 会话。
- **`native`**：`harness_refine` / `/refine` 当场走 planner（复用会话请求前缀，吃 prompt cache），写 harness store，技能经 `skillOwner`；`autoRefine.enabled` 控制自动 gate。

## 未做

- 未改 Evolution、未动 Dream 接线、未提交任何仓（等主人明确说提交）。
- 未做证据引用盖章（`evidenceSeqs → event:<digest>`）与 `skill-owner` 授权对象改名——那属于"缝合"阶段，不在本次兼容接回范围。
