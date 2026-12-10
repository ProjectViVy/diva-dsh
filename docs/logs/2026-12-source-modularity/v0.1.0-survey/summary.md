# 来源模块化 × PENS/MSP 调研（只读）

## 触发

主人 2026-12-05：
> 探索一下能不能将 SUPERAGENT→来源本身，做一个模块化。下一批的工作我可能是想要进行一个测试：做 PENS 插件，以 msp 形式接入，diva 本身不再持有插件，而转使用外置来源。这样用户没必要持有一堆的内置预装组件。

## 结论先行

1. **能，而且骨架已经在跑**：`SourceKind` 是插件契约，`ctx.orchestrator.sources.register()` 是公开注册点；`plugins/dsh-surfcore-adapter` 就是「仓库外来源」的现成范例（不属于 superagent 却挂上 `surfcore` 来源、自动出现在设置面板）。
2. **「来源」不是「能力」**：来源层只做输入事件→trigger→工单/线程→回复出口；不提供工具、不画卡片、不按 agent 裁剪。PENS/MSP 首先是能力面，其次才是来源候选。
3. **「不再持有插件」缺的是分发契约，不是机制**：profile 28 个依赖 = 27 个 `link:` + 1 个版本依赖（`dsh-msp@0.5.0`）；`user-plugins/` 已支持源码级外装。缺安装记录、版本钉、兼容声明、回滚。
4. **PENS 侧已同页**：D-018 明确按包选 Skill/原生插件/MCP/MSP，并管理 MSP 节点生命周期；但 PENS 仓目前**没有任何 MSP 节点实现**。
5. **三处不能假装**：MSP 工具无呈现层；MSP 参考实现无认证/授权（grants planned）；dsh-msp **不注册来源**，信号只 `agent.inject` 成会话上下文、不唤醒、不产生工单。
6. **建议下一步**：T1 先证「PEN 以 MSP 节点暴露 4 个恒定工具」（仓库零改动）；T2 只在「事件必须成工单」时加薄 source 插件；T3 才做 SDK 与分发规范。把 20 个内置插件整体搬家（C）现在不划算。

## 关键取证（详见 verification.md）

| 项 | 事实 |
|---|---|
| 来源契约 | `superagent/src/sources/kind.ts:85-113`；注册 `registry.ts:20`；宿主 `host.ts:23-66` |
| 外部来源范例 | `plugins/dsh-surfcore-adapter/src/index.mjs:36-37` + `ingress.mjs:9` + `egress.mjs:270`（`trusted: true`） |
| 面板零成本 | `superagent/src/app/views/settings.ts:30-37`；未安装态 `client/source.tsx:40-49` |
| 外部来源坑 | 无 `policy` 的 kind 不进策略页签（`client/eval.tsx:142`）；trusted 来源免白名单（补丁 `:283-293`） |
| 能力面无呈现 | `mcp-client/src/tools.ts:177`（无 `presentCall/presentResult`） |
| MSP 现状 | 已装 `dsh-msp@0.5.0`，`msp_status` 零节点；节点＝声明文件 + 30s 租约 + 握手 manifest |
| 分发现状 | `.gitmodules` 25 个 submodule；`componentPackages()` 20 个包；profile 30 bundle |
| PENS 设计 | `.workspace/pens/docs/DECISIONS.md:388-442`（D-018）；README「Neither is packaged as a PEN yet」 |

## 交付

- 报告：`docs/research/source-modularization-and-pens-msp.md`（结论 7 条、三层现状、PENS/MSP 现状、方案 A–D、卡点 K1–K8、测试 T1–T3、决策 D1–D8、参考、未验证）。
- 本日志四件套。
- `TODOLIST.md` 决策闸门：`DV-DOC-024`（waiting-user）。

## 未验证

见报告 §9：PENS 侧 MSP 服务端工作量、`msp_call_wait` 真机长任务、外部 kind 的 revision/重装表现、`.gitmodules` 25 vs AGENTS 26 的差额、工具面 token 实测、租约/错误语义未在真节点复现。

## 下一步

等主人拍 D1–D8（可只回「按推荐来」）。拍板前不写 PENS 侧 MSP、不装/卸任何插件、不动 profile、不改 dsh-msp。
