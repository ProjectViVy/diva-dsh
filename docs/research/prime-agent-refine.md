# prime-agent 的精炼（refine）怎么做 —— 与我们 AutoDream 的结构对照

- 状态：只读调研结论（未改任何产品代码）
- 日期：2026-12-03
- 调研对象：`PrimeIntellect-ai/prime-agent`（Rust 实现，main 分支），本地副本 `.workspace/prime-agent/`（`.gitignore` 已排除，不参与构建）
- 缘起：DV-EVO-007 —— 我们的 Dream 会话在 resume 后丢失 `dream_refine` 与工具隔离，需要外部参照判断「隔离该做成什么样」

## 0. 结论

1. **prime-agent 没有「精炼会话」这个用户可见对象。** 精炼是宿主拥有的**短命子会话**（`RlmSpawnKind::Refine`，durable create 上 `runtimeMetadata.kind = "refine"`），settle 即从 roster 退休，一次性、不进用户会话列表（`crates/pa-daemon/src/refine_children.rs:1-13`）。因此**不存在**「用户把精炼会话当普通会话继续」这种状态转移——我们 DV-EVO-007 的故障类型在它的架构里没有落脚点。

2. **它不隔离工具，只隔离权限。** 子会话拿的是**正常工具面**（`bash`/`edit`/`python_repl` 全都在，spawn 请求里根本没有工具白名单字段，`refine_children.rs:116-128`）；约束写在任务提示词里：*「你不能写 harness 条目，也不能 spawn 子代理：由你的父会话应用你的提案。最后一条消息必须只有那个 JSON 对象。」*（`crates/pa-core/src/session_engine/refine.rs:1088-1099`）。**权威在父会话的提交点，不在子会话的工具表。**

3. **状态在磁盘，不在会话实例里。** 精炼产物是 continual harness 的持久状态（session-local 或 global 两份 store）；每次**冷边界**（会话启动、resume、compaction 头部）重新读盘，生成一条 `[harness-digest]` 上下文消息（`crates/pa-core/src/session_engine/harness_digest.rs:1-4`）。resume 只需要能读盘，**不需要复原任何 agent 运行时状态**。

4. **唯一写点集中在提交时刻，且可回滚。** `commit_refinement` 在会话 idle 边界做：加载 store → 逐条校验并应用（`applied_edits[].applied/error`）→ 存盘 → 写审计行 → 追加结果/通知消息（`refine.rs:684-808`）。提案带 `rollback_of`/`rollback_id`，基线快照随提交保存。

5. **失败快速收敛。** 子会话没回复就死 → 立刻报失败并**马上释放精炼槽位**（`CHANGELOG.md:117`）；分支移动/会话销毁 → 丢弃 flights、取消子会话、丢掉已停放的结果（`refine_children.rs:60-88`）。

6. **高频小步，有界。** 触发点：compaction 成功后 + 轮次边界；print 模式先过一道廉价 review（`shouldRefine` JSON，4096 token 上限），daemon 模式直接 spawn（子会话自己「空 edits 就是最省事的正确结论」）；输出上限 32000 token（`crates/pa-core/src/refinement/planner.rs:16-21`、`auto_refine_trigger.rs:1-7`）。

7. **对我们最直接的一条**：我们的隔离做法（`tools.restrict` + 域工具）本身不是错，错在**它被施加为会话实例的运行时状态**；prime-agent 对照说明「权威约束应当落在提交点与持久状态上，而不是落在工具表上」——这正是 DV-EVO-007 方案 C 的方向。

## 1. 完整链路（读代码得到）

```
触发：compaction 后 / 轮次边界 / 用户 /refine / agent 在 REPL 里 await refine.run()
  → 父会话 prepare_refinement()：把轨迹尾部 + 精炼历史 + 两份 store 组装成 planning request（refine.rs:409-437）
  → daemon 在该会话的 RLM 子运行时上 spawn 一个 refine 子会话（refine_children.rs:50-150）
  → 子会话正常干活：可 bash/edit/python_repl，可 rlm.session.messages() 读全史核对证据
  → 子会话最后一条消息 = 提案 JSON
  → 子会话 settle → 结果「停放」在 flight 上（park_refine_child_outcome）
  → 父会话 idle 边界 apply_pending_refine_outcome() → apply_child_refinement()
      → parse_proposal → ready_refinement → commit_refinement
      → 校验 / 应用 / 存盘 / 审计行 / 结果消息 / （有改动时）harness 通知消息
  → 下一次请求：新状态经 [harness-digest] 进入上下文（冷边界重建）
```

关键性质：**子会话的产出只是数据，不是动作**。它能读、能验证、能写文件到工作区，但「改 harness」这个动作只发生在父会话的提交点，且要过 `apply_refinement_plan` 的校验。

## 2. 与我们的逐项对照

| 维度 | prime-agent refine | 我们的 AutoDream（现状） |
| --- | --- | --- |
| 精炼体是谁 | 宿主拥有的短命子会话，settle 即退休 | 独立顶层会话（`dsh-autodream` preset），用户在列表里可见、可打开、可「继续」 |
| 工具约束 | **不约束**（normal tool surface） | `tools.restrict({allow:['skill']})` + 域工具 `dream_refine` |
| 权限约束 | 提示词 + 提交点：子会话不能写，父会话应用 | 域工具 + journal 授权（`authorize()` 绑定 requestId/sessionId/status） |
| 约束的持久性 | 权威在提交点，天然不依赖会话实例 | 权威在**运行时工具面**，resume 重建即失效 ← DV-EVO-007 根因 |
| 材料来源 | 本会话轨迹 tail + 需要时读全史；材料在上下文里 | 跨会话冻结快照（1 会话/300 refs 起），必须分页读 |
| 状态落点 | 磁盘 store（global/local 两份），冷边界重建 digest | journal（`evolution/dream/<subject>/manifest.json`） |
| 写点 | 唯一提交点，带审计行与基线快照 | `plan`（冻结候选）+ `execute`（staging），授权逐次校验 |
| 失败收敛 | 子会话死 → 立刻失败并释放槽位 | watcher 监听 `turn/end` error → `failSession`（已修）；但「completed 无 plan」仍等 2h |
| 触发节拍 | compaction + 轮次边界，可重叠（每 flight 一个） | 滚动 12h + 新证据；同时只允许一个（`in_progress`） |

## 3. 为什么两边会做出相反的选择（不是谁对谁错）

- **prime-agent 的材料就在手边**：它审的是「刚发生的一小段轨迹」，模型本来就看得见，不需要专用读取通道，所以可以放开工具、只收紧写权限。
- **我们的材料不在上下文里**：跨会话 300+ 条冻结引用，必须靠 `dream_refine` 分页读、按 ref 建事实卡、再提交计划。**域工具是必需的**，这一点不能照搬 prime-agent。
- 真正该照搬的是**「约束不依赖会话实例」**这一条：把 `register(dream_refine)` 与 `restrict` 从启动闭包搬进 preset 组合，让每次建/恢复会话都从同一条声明得到同一工具面。等价于 prime-agent 的「状态在磁盘、组合在声明里」。

## 4. 对我们修 C 的直接建议

| # | 可借鉴做法 | 落到我们这里的形态 | 代价 |
| --- | --- | --- | --- |
| 1 | 组合声明而非启动注入 | `dsh-autodream` preset 加一行小插件：读 journal 认出本会话的 run → 自己 `register(dream_refine)` + `restrict({allow:['skill']})` | 小；需处理「不是 dream 会话就什么都不做」 |
| 2 | 精炼体不进用户会话列表 | 让 Dream 会话不可从 GUI 续跑（或续跑时明确拒绝并提示用按钮新建） | 中；DSH 侧要支持隐藏/不可续跑的会话，或 evolution 侧拦截 |
| 3 | 提案是数据不是动作 | 已经是这样（`plan` 冻结、`execute` staging），保持 | 无 |
| 4 | 失败立刻收敛释放槽位 | 补上「turn 正常结束但没提交 plan」的收敛路径（DV-EVO-006 遗留） | 小 |
| 5 | 提交点带基线快照与回滚 | 我们已有 `expectedBaseRevision`/`expectedDigest` 与 rollback 候选 | 无 |

**不建议照搬**：把 Dream 的子工具全放开再用提示词约束——我们的材料不在上下文里，放开工具等于给一个能翻文件、能改仓库的 agent 一个「只许写 JSON」的口头约定，比现在的白名单弱得多。

## 5. 未验证 / 限制

- 只读了 Rust 实现（main 分支）的源码与 CHANGELOG，**没有编译、没有跑** prime-agent；「子会话不进用户会话列表」「settle 即退休」来自其源码注释与 registry 语义，未在实例上观察。
- 未读 TUI 侧对 refine 子会话的呈现（`crates/pa-tui/src/custom_message/refinement.rs` 只粗略看过目录）。
- 与 Hermes 的对照见 `docs/autodream-cadence.md` §2（那里是节奏维度），本文只回答「隔离与可恢复性」维度。

## 6. 证据索引

| 结论 | 位置 |
| --- | --- |
| 子会话 + normal tool surface + settle 退休 | `.workspace/prime-agent/crates/pa-daemon/src/refine_children.rs:1-13` |
| spawn 请求无工具白名单 | 同上 `:116-128` |
| 「你不能写 harness，父会话应用你的提案」 | `.workspace/prime-agent/crates/pa-core/src/session_engine/refine.rs:1088-1099` |
| 提交点（apply/存盘/审计/消息） | 同上 `:684-808` |
| 冷边界 digest | `.workspace/prime-agent/crates/pa-core/src/session_engine/harness_digest.rs:1-4` |
| 输出上限与 review 上限 | `.workspace/prime-agent/crates/pa-core/src/refinement/planner.rs:16-21` |
| 触发与 gate 顺序 | `.workspace/prime-agent/crates/pa-core/src/session_engine/auto_refine_trigger.rs:1-7` |
| 子会话死亡立刻收敛 | `.workspace/prime-agent/CHANGELOG.md:117` |
| 分支移动丢弃 flights | `.workspace/prime-agent/crates/pa-daemon/src/refine_children.rs:60-88` |
