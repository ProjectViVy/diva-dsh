# 心流（Heartflow）

> 没有人给出下一条指令时，Diva 仍有机会自己度过这一刻。
>
> 本目录是心流的设计正家。`讨论稿-*.md` 是 2026-12-05 的两份原始讨论稿，**归档保留、不再修改**；
> 本文件与 `design.md`、`surfchannel.md` 才是当前结论。两者冲突时以本目录的当前文档为准。

## 目录

| 文件 | 是什么 | 状态 |
| --- | --- | --- |
| [`design.md`](design.md) | 心流本体设计：一拍怎么跑、世界池契约、会话归属、模型与频率 | 当前（v0.3，含阶段 A 代码与阶段 B 实测） |
| [`measurement.md`](measurement.md) | **测量事实**：决策合法率、延迟、token、题面措辞的影响 | 当前（2026-12-07 实测） |
| [`surfchannel.md`](surfchannel.md) | 渠道层（surfchannel）设计：只写边界与职责，**不写实现** | 当前，待展开 |
| [`复审-综合架构设计.md`](复审-综合架构设计.md) | 2026-12-06 第三方复审（含 C1–C12 差异表、原版行为环考古） | **归档只读，不替代权威设计** |
| [`讨论稿-架构设计.md`](讨论稿-架构设计.md) | 2026-12-05 原始讨论稿 · 架构 | **归档只读** |
| [`讨论稿-DivaDSH实施方案.md`](讨论稿-DivaDSH实施方案.md) | 2026-12-05 原始讨论稿 · 实施方案 | **归档只读** |

## 一句话

心流只做三件事：**一个时钟触发、组装一拍决策上下文、把选中的事交给宿主执行。**
它不持有记忆、不持有渠道、不持有记忆库；那些各自有主。

## 已定决策（2026-12-06）

按拍板顺序，每条都是主人的决定，不是推断：

| # | 决策 | 说明 |
| --- | --- | --- |
| D1 | 回不回、做什么，**完全由模型决定** | 删掉 `skipProbability` 随机骰子、`isDirectedAtAi` 正则判定、`mustReplyKeywords` 关键词表 |
| D2 | 允许她**主动开新话题**，不只是回复 | 发出去即不可撤回，详见 `design.md` §风险 |
| D3 | 世界池是**文件**，不是内存服务 | `$DSH_HOME/heartflow/world/`，append-only |
| D4 | 世界快照**不进** `systemPrompt` 常驻上下文，也**不进**正常对话 | 只有两个出口：决策上下文、`free_turn` 触发消息正文 |
| D5 | 群聊**完整落盘**到本地文件 | `rooms/*.jsonl`，由 surfchannel 持有（append-only）；**游标 `lastSeenAt` 归心流**，频道只按区间 `factsSince(since, {until, limit})` 吐，自己不记「读到哪」 |
| D6 | 上下文**必须标注是谁说的** | `atMe` 必标；其他被 @ 的人原文照传，不单独标注 |
| D7 | **独立 session id** 做决策与日志 | 只有真的行动时才投递主会话；测试阶段 |
| D8 | `idle` **不进会话日志** | 只进 `state.json` 统计，避免会话被「我休息了」灌满 |
| D9 | 模型：默认用**世界网关决策插槽**，降级用当前默认模型 | 见 `design.md` §模型 |
| D10 | **一个心流只服务一个人** | 不为多主体复用 |
| D11 | B站生物钟**暂不动** | 等 surfcore 专门拆线、设计成型再说 |
| D12 | surfchannel **暂不动代码**，只写设计 | 因为可能引入新的 IM 渠道插件，形状未定 |
| D13 | 心跳**默认关**，60s 起，退避到 15m | 含安静时段；`.unref()` 不拖进程 |
| D14 | 心流**是完全独立的心跳**，不挂在任何别的时钟上 | 它不是「定时任务」：心跳就是它活着这件事本身。所以不借 `dsh-assistant` 的 30s 轮询、不借 Superagent 的 2s 泵 |
| D15 | 别人的时钟只能从**世界池**进来 | 日程到期、外部事件一律写池子等下拍看到，**不绕开心跳另开回合**。这样全仓只有心流一个节拍源（见 `design.md` §4.3） |
| D16 | `dsh-assistant` 的日程线**最终改到世界池** | 现在不动它（阶段 C 只让心流独立跑通），改线以世界池入口为准 |
| D17 | 心流**不走 Ticket** | Ticket/`worker-<id>` 是一次性执行容器；心流是常驻的一个人。它不产生对外任务，只决定这一刻怎么活 |

## 上游渊源

- 心流借鉴 surfcore 在 **MIT 许可期内**（`upstream e0c591e`，2026-12-01 05:44）公开的 kernel 纯逻辑：
  `kernel/purpose/`、`kernel/attention/turn-guard.js`、`kernel/closure/`、`kernel/conversation/`、`kernel/senses/schema.js`。
  **目前尚未复制任何上游源码行**——已落地的四个模块（`entry` / `ledger` / `pool` / `decide`）是本仓新写的，
  只借了「动作结果分三态」这一个思想。逐文件 sha256 与许可差异见 `plugins/dsh-heartflow/PROVENANCE.md`。
- 该快照早于上游换成「非商业使用许可证」（`6a1e87e`，同日 06:27）。MIT 不可撤销，且六个目标文件在
  两个快照之间**逐字节相同**。逐文件清单与 sha256 见 `plugins/dsh-heartflow/PROVENANCE.md`。
- 不采纳上游 `dev` 分支整体：452 文件 / 309,984 行，其中 `kernel/` 22,326 行，我们要的实测 **725 行**
  （purpose 221 + turn-guard 64 + closure 100 + conversation 200 + summary 93 + senses 47）。

## 关于复审文档

`复审-综合架构设计.md` 是外部复审意见，**不是新增批准**：它自己开头就写明「不替代仓库 `docs/heartflow/`
的权威设计」，正文里的「建议」「待决」也不代表主人同意。保留它的价值有三点：

1. **C1–C12 差异表**把定稿与旧稿的每一处不一致都列了出来，比正文叙述更适合逐条核对；
2. **§11 原版行为环考古**（`kernel/nexus/ring/`、`kernel/reflex/policy.js`）是本目录没做过的调研，
   其中「复杂目标交给普通 Agent、不另建长期目标状态机」的取舍应当吸收进 `design.md`；
3. 它对 `design.md` 的几处指正（见下）是真问题。

**已核实成立的指正（已在 `design.md` v0.2 改掉）**：

| 编号 | 内容 | 处置 |
| --- | --- | --- |
| C1 | `kernel/purpose/` 的 `select` 用评分替模型选目的 | 已改。§7.1 把 `purpose.mjs` 切成两半：只吸收驱动向量/目标假设/观察账本/闭环反馈**四个数据结构**，`select`/`fire`/`planNextFire` 不搬 |
| C5 | `acts.jsonl` 与 `world/` 双写的去重、先后、恢复未定义 | 已补 §3.3：先写账本再写投影、按 `id` 去重、崩溃只信账本、`unknown` 用 `supersedes` 追加 |
| C7 | 免费闸门「否 → 丢弃」措辞歧义 | 已改为①②两级闸门，明确「任一禁止条件成立即跳过」 |
| C9 | `design.md` §3.2 的 `observe` 示例带 `result:"ok"`，字段表却写「仅 `act`」 | 已拆成两个示例（observe 不带、act 必带），字段表加「带 `result` 属格式错误」 |
| C11 | 退避 N、日上限、最小间隔、计数语义未定 | 已补 §2.1 参数口径表：N=3、重置时机、只计 `idle`、日上限 96 等 |

**已核实不成立、不采纳的指正**：

| 编号 | 复审主张 | 为什么不采纳 |
| --- | --- | --- |
| C6（部分） | 把 `turn-guard` 与 `closure` 并列为「规则抢夺模型选择权」 | `turn-guard.js` 只有 `{windowMs, maxPerWindow, minGapMs, now}`，**纯节流零语义**，可放心吸收；只有 `closure` 的 `CLOSING_RE` 词表有冲突风险 |
| C2（备选方案） | 「有必要时在宿主入口补最小活动版本及认领」 | `Agent` 只有 `status: 'idle' \| 'running'`，**没有 `activityVersion` / `turnSeq`**。要拿到版本就得改上游或写 patch，撞红线 1。现状只有两条路：接受排队语义，或接受这个窗口 |
| §14 措辞 | 称 MIT 快照「早于非商业许可证切换」是「仓库验证记录称」 | 那是 `git merge-base --is-ancestor e0c591e upstream/dev` 验证过的**事实**，且四个目标文件 byte-identical。不应降级为传闻 |
