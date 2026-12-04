# 把进化收成一条线：白日梦只当「门」，命中就走精炼会话

- 状态：**已被 DV-EVO-010 取代并执行（2026-12-03）**。最终落点比本文更省：没有"命中后开精炼会话"，
  而是把 native planner 直接接进 continual-harness（会话内一次模型调用 + 宿主盖章证据），
  AutoDream 与旧白日梦窗口引擎整体退役。执行记录见 `docs/logs/2026-12-evolution-consolidation/`。
  本文保留为方案记录。
- 日期：2026-12-03
- 缘起：主人「能不能尽量简化我们现在有的这一条路线？比如说获取更多上下文内容和工具权限？」
- 关联：[autodream-cadence.md](autodream-cadence.md)、[daydream.md](daydream.md)、[prime-agent-refine.md](research/prime-agent-refine.md)、[hermes-agent-review.md](research/hermes-agent-review.md)

## 0. 结论

今天的两条线里，**白日梦的第二段（生成补丁）是纯重复劳动**：它把"改技能"这件事用一次无工具的文本调用重做了一遍，而 AutoDream 已经有一套带工具、带冻结证据、带审批的通道。

所以最小简化不是"给白日梦加更多上下文和工具"，而是**把白日梦的第二段删掉，命中后直接开一次单会话精炼会话**：

```
计数器/节流（保留白日梦现状）
  → 一次轻量判定调用（就是现在的 stage ①，~8k 输入、~3 秒）
     命中 ↓
  → dream.request({ mode:'manual', sessionId, crossSession:false })
      = 现有 launcher + dream_refine + 冻结快照 + plan/execute + 审批面板
```

这样：

- **审查者拿到的上下文和工具 = AutoDream 同款**（`dream_refine` 分页读、plan 提交），不是 8 轮切片、不是两段式 JSON；
- **信任逻辑只剩一套**（`dream.authorize` + 冻结 plan），白日梦的 `authorize` 与 `frozen[]` 可以删；
- **候选生命周期只剩一条**（plan → staging → 审批面板），不会再出现"同一技能两条线各提一版"；
- **常见情况仍然是一次廉价调用**：没命中就结束，成本和今天一样。

## 1. 为什么不是「直接加工具权限」

无会话的 `llm.stream()` 调用**没有工具循环**。要让白日梦自己读文件、跑检查，必须在 DSH 里造出工具运行环境，只有两条路：

| 路 | 代价 |
| --- | --- |
| fork 一个会话（Hermes 式） | DSH 的 fork 是**一等会话**：落盘复制整段前缀、出现在列表、每天 60 个窗口 → 列表与磁盘都爆 |
| 起一次精炼会话（本方案） | 一次命中 ≈ 49 秒 / 约 49k 输入 + 5k 输出（实测 `dream_fd207c06`：1 会话 300 refs、11 步、49 秒） |

命中是低频事件（线上 7 个窗口 0 命中），所以选后者：**贵的那次只在真的要改东西时付**。

## 2. 具体改动

| 件 | 现在 | 改成 |
| --- | --- | --- |
| 触发 | `turn/end` → 计数/节流 → 起窗口 | 不变 |
| stage ①（判定） | `llm.stream()` 出 verdict JSON | **保留**，作为门 |
| stage ②（生成补丁） | 再调一次模型写 `{entry:{content}}`，自己 freeze + 调 `/candidates` | **删除**，改为 `dream.request({ mode:'manual', sessionId, crossSession:false })` |
| 授权 | `daydream.authorize`（对 `frozen[]`） | **删除**，走 `dream.authorize`（对冻结 plan） |
| journal | 独立 `evolution/daydream/<subject>/` | 保留**但只存调度状态**（窗口记录、quiet streak、当日计数），不再存 `frozen[]` |
| 面板 | 白日梦独立 tab（状态/设置/最近窗口） | 最近窗口改为"命中后产生的精炼请求"，与 AutoDream 同一张「请求与运行」卡 |
| internal 分派 | `/dream/authorize` 按 `daydream_` 前缀分派 | **删除**（没有第二条授权路径了） |

预计：`daydream.mjs` 从 470 行降到约 120 行；`internal.mjs` 少一个分支；面板少一整套授权/候选渲染。

## 3. 与现有约束的冲突（需要拍板的点）

1. **单槽位**：AutoDream 有"同一时刻只允许一个精炼"（`in_progress`）。单会话精炼会占用同一个槽位——正在跑的 12h 合成会被挡住。**建议**：允许排队（`in_progress` 时把白日梦命中延后到下一次 tick），不新开并行通道。
2. **证据会被消费**：精炼 run 结算时会把这些 refs 记进 `consumed`，AutoDream 之后不再读它们。这其实是**去重收益**，但会改变"白日梦不消费材料"的现状——需要在验收里明确。
3. **成本上浮**：命中一次从 ~3 秒 ×1 次调用变成 ~50 秒 ×11 步。因为命中率极低，日成本增加可忽略；但如果哪天门变松（阈值调低），成本会立刻放大——**门必须保持严格**。
4. **空转语义**：判定说"无事可记"时不再产生 skill 候选，窗口仍记 `noop`。语义不变。

## 4. 不做的事

- 不引入 fork、不引入新会话类型、不改 DSH。
- 不动 AutoDream 的 12h 节拍与跨会话材料边界。
- 不把两层的"产品分级"合并——白日梦仍是高频门、AutoDream 仍是低频合成；合掉的是**实现**，不是**产品**。

## 5. 验收

- Y1：线上本来会 `noop` 的窗口，成本仍是一次调用、面板仍显示 noop。
- Y2：构造一个真实命中，确认走的是精炼会话（有 `dream_*` 请求、有冻结快照、plan 进审批面板），而不是白日梦自造的候选。
- Y3：窗口记录里不再出现 `candidateId`（候选只由 run 产生）。
- Y4：命中时若已有 run 在跑，不产生第二个 run，窗口记 `deferred`。
- Y5：`internal.mjs` 不再有 `daydream_` 前缀分支；`daydream.authorize` 删除后四套测试仍绿。

## 6. 未验证

- 「49 秒 / 49k 输入」来自一次单会话 run 的实测；命中频率未知（0/7），长期成本只能估算。
- 单会话精炼产出的技能候选质量，与白日梦文本补丁的质量没有对比数据——建议 Y2 时留一次对照。
