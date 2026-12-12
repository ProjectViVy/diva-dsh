# PENS 单口方案调研 · 发布记录

- 版本：v0.1.0-survey
- 日期：2026-12-12
- 类型：调研 + 综合方案（不构成实施授权）

## 改动范围（只有文档）

| 路径 | 动作 |
| --- | --- |
| `docs/research/pens-unified-interface.md` | 新建（主报告） |
| `docs/logs/2026-12-pens-unified/v0.1.0-survey/{summary,verification,acceptance,release}.md` | 新建 |
| `TODOLIST.md` | L0 决策闸门新增 DV-PENS-011（指回本报告） |

**没有改**：代码、配置、profile、依赖、submodule、`.artifacts/` 下的运行态；没有装/卸插件；没有跑 MSP 节点或 MCP 连接。

## 回滚

删掉上述四个新文件与 `docs/logs/2026-12-pens-unified/` 目录、移除 TODOLIST 条目即可；没有迁移、没有写入宿主状态。

## 结论摘要

推荐 PENS 单口：一份能力描述、四类能力（Ability/Service/Bundle/Surface）、三条传输（DSH 原生 / MSP 本机 / MCP 跨宿主）；MSP 不扩协议、MCP 只在导入期出现；技能三档交付、账本归 PENS。等主人拍 D1–D11。

## 已知风险

- 报告中的 MCP 扩展状态基于官方页（访问日 2026-12-12），客户端矩阵与 Claude Code 文档存在冲突，已列未核实。
- MSP 协议结论多来自 dsh-msp 0.5.0 读码；规格原文未在本机，租约/心跳细节未实测。
- 工时只有 T1 的 3–5 天估算（引用既有文档），其余未估算。
