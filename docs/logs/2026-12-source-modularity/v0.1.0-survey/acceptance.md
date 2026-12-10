# 验收：来源模块化 × PENS/MSP 调研

本轮是「只调研」，验收对象是**报告能不能支撑拍板**，不是产品功能。不跑测试（无代码改动）。

## A. 报告验收

- [x] **A1 结论先行**：`docs/research/source-modularization-and-pens-msp.md` §0 共 7 条，每条可独立读懂。
- [x] **A2 每条判断有出处**：§2/§3/§5 的关键结论都带 `路径:行号`；没有「应该」「大概」当结论。
- [x] **A3 三层分开**：分发层 / 能力层 / 来源层各自给证据，并明确「来源≠能力」（§2.4）。
- [x] **A4 方案可选**：A/B/C/D 四案都写了是什么/怎么接/代价/风险；C 明确不推荐并给理由（与 15 个补丁面冲突）。
- [x] **A5 卡点可对应**：K1–K8 每条对应到候选方案，且 K1/K2/K3 是「不能假装」的硬约束。
- [x] **A6 可证伪的下一步**：T1/T2/T3 各有验收 A1–A7 / B1–B5 / 前置条件与否决条件。
- [x] **A7 决策清单**：D1–D8 都有选项、推荐、影响面；「按推荐来」有明确展开。
- [x] **A8 未验证单列**：§9 六条，不混进结论；verification.md 末尾另有「未能验证」。

## B. 只读纪律

- [x] B1 未改 `plugins/`、`scripts/`、`superagent/`、`deepseek-harness/`、profile、`.artifacts/` 数据、依赖。
- [x] B2 未安装/卸载任何插件，未重启宿主。
- [x] B3 写入只落在 `docs/`、`docs/logs/`、`TODOLIST.md`。

## C. 待拍项（不验收即不算交付）

- D1 先做哪层（推荐能力面 T1 先行）
- D2 来源形态（推荐 A：独立插件包；T3 再 SDK 化）
- D3 PEN 工具面（推荐 4 恒定）
- D4 审批/安全归属（推荐 DSH guard + PENS 授权，不信 MSP grants）
- D5 事件语义（推荐先只做工具）
- D6 分发方式（推荐先 `user-plugins/`，稳定后 npm + 版本钉）
- D7 是否动 dsh-msp（推荐不动）
- D8 第一个 PEN（推荐 `stage-app`）

## D. 拍板后第一步（给执行者）

1. 在 `.workspace/pens` 侧写最小 MSP 服务端（TCP + HELLO/ACK + manifest + tool_call + ping/pong + 30s 续租），暴露 4 工具。
2. 本机 `msp_status` 应看到节点 + `msp_<node>_pens_*` 四个工具。
3. 按报告 §6 T1 的 A1–A7 走一遍；A7 的两个限制（无卡片、无审批）如实记录，不当作 bug。
4. T1 通过前**不动** dsh-msp、不改 profile、不往根仓加插件。
