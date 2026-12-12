# PENS 单口方案调研 · 汇总

- 版本：v0.1.0-survey
- 日期：2026-12-12 (Asia/Shanghai)
- owner：lead ｜ 性质：只读调研 + 综合方案（**零代码/配置/profile 改动**）
- 触发：主人 2026-12-12「PENS-design 第一版和 msp 那条线是有区别的……出一个综合方案，甚至可能只有 pens 作为对外接口」

## 做了什么

1. 重读三条设计线：`pens-design.md`（2026-11-11）、`pen-two-channel-standard.md`（2026-11-19）、`source-modularization-and-pens-msp.md`（2026-12-05），以及 PENS 台账 D-001…D-018。
2. 读码已装 `dsh-msp@0.5.0`：线格式（4 字节长度 + JSON）、HELLO/ACK、tool_call/tool_result、signal、manifest_update、ping/pong、A2A；确认它**是纯客户端**（不监听、不写声明、不处理入站）。
3. 读码 DSH mcp-client 0.2.2-rc.5：只支持 tools + resources；无 prompts/tasks/apps/skills/audio/elicit；无 `presentCall/presentResult`（落回通用卡片）。
4. 核实 MCP 2026-07-28 与官方扩展：Skills（Beta，SEP-2640 Final）、Tasks（Beta）、MCP Apps（Stable）、Events（Beta）；官方 Skills 实现名单只有 5 个 Partial（ChatGPT、Cherry Studio、MCP Inspector、fast-agent、Microsoft Agent Framework），没有 Codex/Claude Code/DSH。
5. 盘点本仓三条能力面：桌宠（PENS 卫星窗 + stage-app）、ASR/TTS（组件 HTTP + 令牌，模型侧零工具）、skills（`ctx.skills` 多根 + skill-owner provider + `~/.agents/skills` 25 项 + 跨 harness 零代码）。

## 结论（8 条，详见报告 §0）

1. PENS v1 与 MSP 线不在同一层：一个设计「agent 看到什么」，一个设计「本机进程怎么被看见/推送」。
2. 桌宠、ASR-TTS、skills 都超出工具形态，需要 Surface / Service / Bundle 三类——两条线都没有。
3. MCP 2026-07 已有官方 Apps/Tasks/Skills 扩展，但宿主覆盖极差；DSH 只吃 tools+resources。
4. dsh-msp 0.5.0 纯客户端、manifest 只消费 tools、无音频/UI/技能、零认证。
5. 推荐 **PENS 单口（C 方案）**：一份能力描述、四类能力、三条传输（DSH 原生 / MSP 本机 / MCP 跨宿主）。
6. MSP 不扩协议：桌宠/语音/技能是 PENS 能力；MCP 只在导入期出现。
7. 技能不能押 MCP Skills：PENS 当唯一真源，按宿主能力三档交付，安装/版本/回滚归 PENS。
8. 分期「先契约后传输」：P0 契约 + DSH 原生壳 + stage/桌宠 + TTS；P1 MSP 节点（T1）；P2 MCP + 技能 + PENS-CENTER；P3 游戏族。

## 交付物

- `docs/research/pens-unified-interface.md`（主报告：差异盘点 / 旧结论复核 / 候选 A–C / 推荐方案 / 卡点 K1–K11 / 决策 D1–D11 / 未验证 8 条）
- 本日志目录四件套
- `TODOLIST.md` 的 L0 决策闸门新增条目（DV-PENS-011）

## 未验证（摘要）

MCP Skills 在 Codex/Claude Code 的实际可用性、DSH 消费 PENS skill provider、PENS MSP 服务端工作量、桌宠语音闭环延迟、MCP Apps 在 DSH 渲染、MSP 多节点真实行为、技能四根去重。全部未测，报告中单列。

## 下一步

等主人拍 D1–D11（可只回「按推荐来」）。拍板前不写 implementation。
