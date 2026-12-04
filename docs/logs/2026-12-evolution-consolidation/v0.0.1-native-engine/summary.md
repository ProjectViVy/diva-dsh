# C1：把原生引擎真正打通（授权契约 + 证据盖章 + 自动路径）

## 为什么必须先做这一步

核查发现：**native 路径一条产出都不可能产生**。

- `coordinator.ts:409` 要求 skill 编辑必须带 `requestId` + `subjectId` + `evidenceRefs`，且 `source === 'automatic'` 直接拒绝；
- 而 `tool.ts` / `command.ts` / `driver.ts` **都不传这三个字段**；
- 同时本 fork 只允许写 `skill`（`prompt/memory/subagent` 归 ActMem / Laputa / Superagent）。

⇒ 不补这层，"体验原版"会得出"原版没用"的错误结论。这正是 Dream 契约残留：`evidenceRefs` 原本由 Dream 的冻结快照提供。

## 改动

| 文件 | 改动 |
| --- | --- |
| `src/coordinator.ts` | 新增 `stampEvidence()` 与 `resolvedSubjectId()`；skill 分支改为**宿主盖章**：`requestId = request.requestId ?? refine:<proposal.id>`、`subjectId = env.DSH_SUBJECT_ID ?? 'harness-local'`、`evidenceRefs` 由会话事件 `event:<sha256>` 生成（带 `sessionId`/`seq`/`at`/`eventId`）；**允许 `source: 'automatic'`** 进入 staging；顺带修掉"多个 skill 编辑只 stage 第一个就 return"的缺陷，现在逐个 stage 并汇总 |
| `src/coordinator-types.ts` | `AutomaticPlanRequest` 增加可选 `requestId` / `subjectId` / `evidenceRefs` |
| `src/skill-owner.ts` | 文案去 Dream 化：`requestId` 语义改为"冻结的这次精炼提交" |
| `src/index.ts` | `coordinator` 默认 `dream` → **`native`** |
| `cordis.patch.yml` | 正式配置：`native` / `defaultGlobal: false` / `protectedKinds: []` / `requireGlobalApproval: true` / `autoRefine.enabled: true` + `turnInterval: 25` |
| `README.md` | `coordinator` 默认 `native`；写明"技能编辑一律 staging，引用由宿主盖章" |
| `tests/plugin.spec.ts` | 原「默认不注册自动 gate」的用例改写为「native 下 gate 注册、`autoRefine.enabled: false` 时不触发」；两条 Dream 桥用例显式指定 `coordinator: 'dream'`（C3 删除） |
| `tests/coordinator.spec.ts` | 新增 `skill staging contract` 两例：tool 路径盖章后进入待批；`automatic` 同样可 staging |

## 关键设计决定

1. **证据由宿主盖章，模型不背 id**。沿用 Dream §9 R1 的教训：归属是日志已知的事实，不该让模型记 64 位 hex。
2. **自动路径允许 staging，但发布仍需人批**。`source: automatic` 只到 `stageCandidate`，`publish` 仍要 owner 面板的 recorded decision——不破红线。
3. **`protectedKinds: []` 是显式选择**。默认 `['skill']` 会挡住技能编辑；放开是这次改线的目的，写进配置而不是藏进代码。

## 未验证（交给重启）

- 真机 native 路径（`/refine` 或 `harness_refine`）是否会真的产生 skill 候选；
- Route A 的缓存命中（`cacheReadTokens > 0`）；
- 自动 gate 在真实会话里按 `turnInterval` 触发并写 `reviews.jsonl`。
