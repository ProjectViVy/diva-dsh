# 闭环验证实验：现状与根因（只读调研）

## 触发

主人 2026-12-03：
> 探索一下能不能建立一个实验来不断验证 diva 产品闭环问题。比如说，设定一个编程任务，主要研究记忆方面和进化能力。先看现有条件。……记忆方面测试原版 mempalace，mem0，memU 等框架，进化方面主要选择 hermes 和 prime-agent 作为对照。需求为探查现状，查明根本原因，写报告。

## 结论先行

1. **可做，且不需要新系统**：隔离实例 + 脚本化多轮 + 文件/端点断言即可，1–2 天、零新依赖（L0）。
2. **一次性和 mem0 / memU / hermes / prime-agent 横比不成立**：四家三种形态（记忆库 / 宿主 sidecar / 完整 harness），模型与 embedding 都不同；只能做「同宿主同模型只换部件」的消融，或「各自相对自身基线」的提升。
3. 现状的根因是**测不了**，不是没测：现成 A/B（`harness_benchmark`）的执行器是「一次 completion + 静态 harness 概览」，且绑定本机并不存在的 `harness_state.json`；diva 的进化产物在 skill-owner 版本目录 → A/B 两侧概览都是空。
4. 三个硬卡点顺序：无会话级执行器 → 无判据/遥测 → 材料量级不足；另有 embedding 未启用、headless 无凭据、Windows spawn 受限三个缺件。
5. 推荐 D1=A（先做 L0）、D3=5 条场景、D4=脚本断言为主；mem0 / memU 与 hermes / prime-agent 放 L1 / L2。

## 关键观测（全部来自运行态）

| 项 | 数值 |
|---|---|
| 记忆卡 | 150 条 / 272 KB；退役账本 92 行；`cardInjection.enabled=true` |
| MemPalace | 归档 92 行 + 知识提交 8 条；本地 384 维向量 |
| 白日梦 | 5 个窗口 = 4 noop + 1 failed（`Connection error.`），候选 0 |
| AutoDream | 24 请求 = 6 completed / 1 empty / 9 timed_out / 7 submitted / 1 failed；20 run；1 次产出候选（未发布） |
| 技能 | 1 个 live 版本（`diva-research-to-decision`，2026-11-11 批准） |
| 效果遥测 | `harness_state.json`、`usage.events.jsonl` 均不存在 → 注入计数 0 |
| 基准用例 | `harness_benchmark status` → 0 用例 / 0 快照 / 0 run |

## 交付

- 报告：`docs/research/diva-closed-loop-eval.md`（结论、现状、根因 R1–R6、方案 S1–S5、卡点 G1–G7、决策 D1–D7、最小第一步、未核实）。
- 本日志四件套。

## 未验证

见报告 §9 七条：BFF 发消息方法名、headless 挂 diva 插件、mem0 embedding 路径、memU / hermes 版本、真实成本、dream manifest 是否已压缩。

## 下一步

等主人拍 D1–D7（可只回「按推荐来」）。拍板前不写 `scripts/eval/`、不动 profile、不装 mem0 / memU、不启 embedding 插槽。
