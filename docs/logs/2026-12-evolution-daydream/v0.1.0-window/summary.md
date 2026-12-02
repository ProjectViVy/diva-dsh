# v0.1.0 白日梦：高频技能小步审阅窗口

> 2026-12-02。主人：「开始做白日梦设计吧，我批准加这个新功能」。
> 设计：[daydream.md](../../../daydream.md)（§11 为实现落点）

## 做了什么

一个**无会话、无工具**的审阅窗口：会话攒够信号后起一次结构化调用，最多产出一条技能候选，进现有「进化 → 审批」。

| 阶段 | 内容 |
| --- | --- |
| 1 底座 | `DreamJournal` 加 `root` 参数（与 AutoDream 共用锁与原子写）；`DaydreamJournal` 独立 manifest；`windowCells` 只取真实对话 + 工具调用的名称/成败 + 工具结果首行（≤200 字） |
| 2 两段式 | ① 判定 `shouldChange/skillId/mode/reason/refs` → ② 生成 `entry/summary`。**no-op 只花 1 次调用**，命中才花 2 次 |
| 3 接缝 A | 窗口先把 `{requestId, skillId, entryDigest, expectedDigest, refs}` 冻进 journal；harness 的 owner 回调不变，evolution 按 `requestId` 前缀分派到 `daydream.authorize` |
| 4 调度 | `turn/end` 计信号（≥10 次工具调用或 ≥3 个用户轮）→ 90s 节流 → 延迟 20s（给 recap 让位）→ 起窗口；用户发言立刻撤掉待发窗口并 abort 在跑窗口；连续 5 个 no-op 节流翻倍；每日上限 |
| 5 可观测 | 窗口记 `{verdict, calls, refs, usage, ms, candidateId}`；`GET /daydream` 看状态，`POST /daydream/config` 改设置（调度器下一次判据即生效） |

## 关键设计点

- **模型路由跟随会话最近一次路由的 provider/model**，不新增配置面。
- **不把 `llm` 加进 inject**：模型服务缺失时只有白日梦静默，整个进化插件照常挂载。
- **`expectedDigest` 取自 owner 的 `/status`**：patch 绑定它读到的版本，否则发布时会被基线冲突拒。
- **归属判定不能只看目录**：已发布的 harness 技能也住在 `$DSH_HOME/skills/`，必须用 owner 的出版物列表区分 user/harness。

## 顺手修掉的回归

上一轮 `baseline.catalog` 把所有 `$DSH_HOME/skills` 目录都标成 `user`，等于让 AutoDream 永远改不了自己发布的技能。本轮改为按 owner `/status` 区分，并把 `catalogEntries()` 与白日梦的 `catalog()` 统一到同一判据。

## 影响

- 技能审阅从「12 小时一次、整库 10k 条」变成「几分钟一次、只看刚过去的几百字」。
- 每次 no-op 的边际成本是一笔百毫秒级的小调用；命中才多一笔。
- 仍然**不自动发布**：候选必须人在面板里看 diff 后批准。

## 未做

- 面板 UI（主人仍要求先不加新界面；候选落在现有审批页）。
- 行为验证（`DV-EV-014` 未决），只做静态校验（JSON 形状、大小上限、技能名规则、引用的 ref 必须来自本窗口）。
- 真机验收（需重启）。
