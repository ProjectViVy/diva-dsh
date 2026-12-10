# 发布：闭环验证实验调研（只读，无代码）

## 范围

- 新增 `docs/research/diva-closed-loop-eval.md`。
- 新增本日志目录四件套。
- `TODOLIST.md` 决策闸门新增 `DV-EVAL-001`（waiting-user）。
- **未改**：任何 `plugins/`、`scripts/`、profile、`.artifacts/` 数据、依赖。

## 交付物

| 文件 | 内容 |
|---|---|
| `docs/research/diva-closed-loop-eval.md` | 结论 → 口径 → 现状盘点 → 根因 R1–R6 → 方案 S1–S5 → 卡点 G1–G7 → 决策 D1–D7 → 最小第一步 → 参考 → 未核实 |
| `docs/logs/2026-12-closed-loop-eval/v0.0.1-survey/summary.md` | 结论与关键观测 |
| `.../verification.md` | 25 条取证命令与输出 |
| `.../acceptance.md` | 报告验收与待拍项 |
| `TODOLIST.md` | `DV-EVAL-001` 决策闸门条目 |

## 与既有结论的关系

- 不推翻 `harness_benchmark` 的既有设计（它是「单次 refinement 的 A/B 回归」）；本报告指出它**覆盖不到** diva 的两条闭环，建议新写会话级执行器而不是扩展它（S4）。
- 与 `docs/evolution-chain-gaps.md` 缺口 3/4 一致：效果测量与 validation 生产者仍为零。
- 与 `docs/research/assistant-agent-gap.md` D7 的关系：那条 D7 是「塞 5 条用例」，本报告说明**只塞用例不够**，执行器形状要先换。

## 下一步

主人拍 D1–D7 → 若 D1=A，按报告 §7 建 `scripts/eval/` 与首批 5 条夹具；先手动跑，不进定时。
