# 发布：来源模块化 × PENS/MSP 调研（只读，无代码）

## 范围

- 新增 `docs/research/source-modularization-and-pens-msp.md`。
- 新增本日志目录四件套。
- `TODOLIST.md` 决策闸门新增 `DV-DOC-024`（waiting-user）。
- **未改**：任何 `plugins/`、`scripts/`、`superagent/`、`deepseek-harness/`、profile、`.artifacts/` 数据、依赖。

## 交付物

| 文件 | 内容 |
|---|---|
| `docs/research/source-modularization-and-pens-msp.md` | 结论 7 条 → 口径 → 三层现状 → PENS/MSP 现状 → 方案 A–D → 卡点 K1–K8 → 测试 T1–T3 → 决策 D1–D8 → 参考 → 未验证 |
| `docs/logs/2026-12-source-modularity/v0.1.0-survey/summary.md` | 结论与关键取证 |
| `.../verification.md` | 35 条读取与工具输出 |
| `.../acceptance.md` | 报告验收 A1–A8 + 只读纪律 B1–B3 + 待拍项 |
| `TODOLIST.md` | `DV-DOC-024` 决策闸门条目 |

## 与既有结论的关系

- **不推翻** `docs/research/pen-two-channel-standard.md` 的渠道分界（进程边界、MSP 三处不能依赖）；本报告把它推进到「来源层怎么模块化」，并指出 dsh-msp **不注册来源**这一层缺口。
- **补上** `docs/research/pens-design.md` 与 PENS D-018 之间的缺口：PENS 侧已有「按包选 MSP、管节点生命周期」的设计，但仓里没有任何 MSP 节点实现，也没有「PENS 如何成为 Superagent 来源」的映射。
- **与 `docs/architecture.md:256` 一致**：后续来源走同一 `SourceKind` 契约；本报告补充了「契约已开放、缺对外 SDK 与分发记录」。
- **与 `TODOLIST.md:326`（widgets 改走 PENS）同向**：能力不进 DIVA 内置，改由外部提供；本报告给出了最小可证伪路径。

## 下一步

主人拍 D1–D8（可只回「按推荐来」）→ 若 D1=D1①、D8=①，先在 PENS 侧做 `stage-app` 的最小 MSP 节点（4 工具），DSH 侧零改动；按 T1 的 A1–A7 验收。拍板前不动代码、不装/卸插件、不重启。
