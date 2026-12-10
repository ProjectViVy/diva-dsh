# 来源模块化 × PENS/MSP：能不能把「来源」做成可插拔单元

- 状态：调研记录（**纯文档；未改代码、配置、profile、插件**）
- 日期：2026-12-05 (Asia/Shanghai)
- 触发：主人 2026-12-05「探索一下能不能将 SUPERAGENT→来源本身，做一个模块化。下一批的工作我可能是想要进行一个测试：做 PENS 插件，以 msp 形式接入，diva 本身不再持有插件，而转使用外置来源。这样用户没必要持有一堆的内置预装组件。」
- 我的理解（如偏了请直接纠正）：把 **Superagent 的「来源（Source）」这一层** 从「编进 superagent 的代码」变成「可按需安装/卸载的外部单元」；下一批先拿 PENS 做验证——PEN 以 MSP 节点形式接入，DIVA 仓库不再预装对应插件。
- 前置：`docs/research/pens-design.md`、`docs/research/pen-two-channel-standard.md`、`docs/research/workbench-landscape.md`、`.workspace/pens/docs/DECISIONS.md`（D-018）

---

## 0. 结论（先看这 7 条）

1. **能。而且骨架已经在跑，不是从零设计。** `SourceKind` 是插件契约（`superagent/src/sources/kind.ts:85-113`），`SourceRegistry.register()` 是公开注册点（`superagent/src/sources/registry.ts:20`），Runtime 把 `ctx.orchestrator` 暴露给 Cordis（`superagent/src/app/runtime.ts:51`）。`plugins/dsh-surfcore-adapter` 就是一个**住在 superagent 之外**、却挂上 `surfcore` 来源并渲染进「设置→来源」的现成例子（`plugins/dsh-surfcore-adapter/src/index.mjs:13,36-37`）。架构文档也早已写明方向：后续 Source/Channel 走同一 `SourceKind` 契约接入（`docs/architecture.md:256`）。
2. **但「来源」不是「能力」，这两层不能混。** 来源层只负责：输入事件 → trigger → 工单/线程 → 回复出口 + 在设置里出现一张卡；它**不提供工具、不画卡片、不按 agent 裁剪**。PENS/MSP 首先是**能力面**（工具），其次才可能被包成来源。把两层混成一层，会做出一个「没有卡片、也进不了 Policy」的中间物。
3. **「DIVA 不再持有插件」在分发层已经有一条可走的路，缺的是契约不是机制。** profile 现在 28 个依赖里 27 个是 `link:` 到仓库、只有 `dsh-msp@0.5.0` 是版本依赖（`.artifacts/dsh-home/profiles/superagent-local/package.json:5-32`）；`user-plugins/` 也已经支持源码级外装（`user-plugins/README.md:7-17`）。真正缺：安装记录、版本钉、兼容声明、回滚、离线可用。
4. **PENS 侧的设计已经站在同一页。** PENS D-018 明确「按包的需求选择 Skill / 原生插件 / MCP / MSP」，并「管理它安装的 MSP 节点的生命周期（起停/就绪/健康/日志/更新/移除）」（`.workspace/pens/docs/DECISIONS.md:388-442`、`.workspace/pens/README.md:128-133`）。所以下一批「PEN 以 MSP 节点接入」是顺着 PENS 自己的设计走，不是另起炉灶。
5. **三处不能假装：** ①MSP/MCP 桥接拿不到呈现层（`presentCall`/`presentResult` 在 MCP 工具注册处为零，`deepseek-harness/packages/mcp/mcp-client/src/tools.ts:177`；dsh-msp 同样只注册纯工具）；②MSP 参考实现没有认证/授权（规格原文「no authentication or authorization code at all」，`grants` 仍是 planned，见 `docs/research/pen-two-channel-standard.md:31`）；③**dsh-msp 不注册来源**（其包里 `orchestrator` 零命中），它把 MSP 信号变成「会话上下文注入」，`agent.inject` 且**不唤醒**（`dsh-msp/lib/signals.js:2-15`），不产生工单。
6. **PENS 要成为「来源」，最省的不是改 dsh-msp，而是照 surfcore-adapter 再写一个薄插件**：注册一个 `trusted: true` 的 kind（出站 `channel.send`）+ 让 PENS POST `/orchestrator/api/inputs`（入站）。这条路已经在本仓跑通过一次：surfcore 的 kind 就是 `trusted: true`（`plugins/dsh-surfcore-adapter/src/egress.mjs:270`），入站走 HTTP（`ingress.mjs:9,136`），补丁给 SourceKind 加了 `trusted`，且只允许 trusted 来源提交 inputs（`patches/superagent-input.patch:175-176,446`）。
7. **建议下一步不是「把 Superagent 来源全外置」，而是三步可证伪的测试**（§6）：**T1** PEN 作为 MSP 节点暴露 4 个恒定工具，DSH 只装现成 `dsh-msp`，**仓库零改动**；**T2** 只有当「PENS 事件必须变成工单」时才加薄 source 插件；**T3** 才谈 SDK 化与「新插件不进根仓库」的安装规范。把 20 个内置插件整体搬家（§4-C）现在做，代价与补丁面冲突，不推荐。

---

## 1. 口径与限制

**「来源模块化」在本报告的定义**：不重新构建 superagent、不改宿主代码，仅通过安装/卸载一个外部包，就能让一个来源出现在「设置→来源」，可启停、可配置、可被 Policy 准入；卸载后配置保留但显示「未安装」，不崩。

**方法**：只读仓库与已安装产物；官方代码优先；每条结论带 `路径:行号`。**未做**：真机 MSP 节点（当前 `msp_status` 的 `peers`/`a2a`/`discovered` 全为空）、PENS 实机、任何安装/卸载动作。外部项目结论沿用既有调研口径，不重新抓网。

**限制**：
- `msp_status` 显示 `nodesDir=C:\Users\Administrator\.msp\nodes`、零节点；没有节点就无法验证工具发现/租约/长任务，只能读 dsh-msp 源码判断形状。
- dsh-msp 是第三方 npm 包（0.5.0，MIT），不是我们的仓；任何「改 dsh-msp」都算外部依赖变更，本轮不评估其内部质量，只看接口。
- 「DIVA 不再持有插件」的最终形态取决于分发方式和用户安装体验，本报告只给可走的路与代价。

---

## 2. 现状：三层要分开看

```
┌ 分发层（谁把代码放进 profile） ─────────────────────────────┐
│ plugins/ 子模块 · third-party/ · user-plugins/ · npm/catalog │
└───────────────────────────┬─────────────────────────────────┘
                            │ 装载为 DSH 插件（bundle）
┌ 能力层（怎么到模型手里） ──┴─────────────────────────────────┐
│ 内部插件：ctx.tools.register + presentCall + restrict + when │
│ MSP/MCP  ：每次注册一个纯工具，无呈现/无裁剪/无审批          │
└───────────────────────────┬─────────────────────────────────┘
                            │ 事件 / 线程 / 工单
┌ 来源层（Superagent SourceKind） ─────────────────────────────┐
│ schema/fields/health/scope/channel/threadContext/policy      │
│ 注册点 ctx.orchestrator.sources.register(kind)               │
└──────────────────────────────────────────────────────────────┘
```

### 2.1 分发层：仓库持有 vs 外部安装

| 事实 | 证据 |
|---|---|
| 仓 `.gitmodules` 25 个 submodule（AGENTS.md 记 26，差一个未追） | `.gitmodules`（25 个 `[submodule]`） |
| `componentPackages()` 固定 20 个包，`setup` 自动接线 | `scripts/lib/component-setup.mjs:176-202` |
| profile 30 个 bundle；28 个依赖 = **27 个 `link:` + 1 个版本依赖 `dsh-msp@0.5.0`** | `.artifacts/dsh-home/profiles/superagent-local/package.json:5-32,34-69` |
| 第三档 `user-plugins/` 不钉 tag、不进 `componentPackages()`、不进根仓 git | `user-plugins/README.md:7-17` |
| 外部 npm bundle 安装已有先例：`dsh-msp@0.5.0` 装进 profile 并 applied | `TODOLIST.md:342-348`（DV-PLUGIN-001） |

**含义**：机制存在；**「DIVA 持有插件」不是技术约束，是我们选的装配方式**（唯一真相 + 补丁共同演进的结果）。要变成「外置来源」，需要另建安装记录/版本钉/回滚，而不是改架构。

### 2.2 能力层：内部工具 vs MSP/MCP

| 维度 | 内部插件工具 | MSP/MCP 桥接工具 |
|---|---|---|
| 注册 | `ctx.tools.register(definition)`，返回精确 disposer | 同左，但 definition 由远端 manifest 生成（`mcp-client/src/tools.ts:177`） |
| 卡片呈现 | `presentCall`/`presentResult` 可用 | **不可用**（MCP 注册处无这两个字段；dsh-msp 也只注册纯工具） |
| 按 agent 裁剪 | `ScopeKey` + `ctx.tools.restrict({allow,deny})` | **无**（dsh-msp 只有全局 `includeNodes`/`excludeNodes`） |
| 条件启用/惰性 | `when` / `deferLoading` | 无 |
| 工具数量 | 随插件固定 | **随节点 × 工具线性涨**，命名 `msp_<node>_<tool>` |

dsh-msp 的取舍（源码原文）：工具名带节点前缀防撞；**断开不等于摘除**，只有租约过期才摘；`MANIFEST_UPDATE` 动态增删（`dsh-msp/lib/index.js:10-19`、`README.md:77-100`）。

### 2.3 来源层：契约已经开放，只是没人当插件发

- 契约：`SourceKind` 声明 `kind/title/description/schema/fields/facts/health`，可选 `scope`、`channel`（`allowed/send/link`）、`threadContext`、`find`、`repliesTo`、`policy`、`refreshLabels`、`environment`（`superagent/src/sources/kind.ts:85-113`）。
- 注册：`sources.register(kind)` 返回 disposer；同 id 重复注册直接抛错；health 名字冲突拒绝；卸载时释放 health（`registry.ts:20-35`）。
- 宿主：`ctx.orchestrator` 是 `SourceHost`，给 kind 一个受控上下文 `SourceContext`（`receive/state/threads/tickets/triggers/notify/report`），**来源拿不到数据库，只能走宿主接口**（`superagent/src/sources/host.ts:23-66`）。
- 现成外部范例：surfcore-adapter 在**自己的插件**里注册 kind（`index.mjs:36-37`），出站走 `channel.send`（`egress.mjs`），入站走 `POST /orchestrator/api/inputs`（`ingress.mjs:9,136`），kind 标 `trusted: true`（`egress.mjs:270`）。
- 面板零成本：`settingsView` 用 `registry.instances()` 生成来源卡与字段（`superagent/src/app/views/settings.ts:30-37`）；未安装的 kind 会以 `installed:false` 出现并显示提示（`registry.ts:45-49`；`superagent/src/client/source.tsx:40-49`）。
- 准入：带 `trusted: true` 的来源，其 inputs 不需要发送者白名单（`patches/superagent-input.patch:283-293,390-391`）；没有 `trusted` 也没有 `policy` 的来源**不会出现在策略页签**（`superagent/src/client/eval.tsx:142`），其 trigger 的准入就成问题——这是外部来源最容易踩的坑。

**含义**：来源模块化的「接口层」已完成 ~80%：注册、面板、健康、启停、卸载保留配置都有。缺的是**契约的对外形态**（类型导出、版本声明、契约测试）与**分发/安装记录**。

### 2.4 一句话

> 「来源」= 入站事件与出站通道的适配器；「能力」= 模型能调用的动作面。PENS 的 Ability 属于后者。要让 PENS 成为来源，需要多一层映射（事件语义、线程、去重、Policy），不是加个配置就行。

---

## 3. PENS / MSP 现状

| 事实 | 证据 |
|---|---|
| PENS 的设计：Bundle 按包选择 Skill/原生插件/MCP/MSP；Ability = MSP 节点，生命周期由 PENS 管；**节点运行状态与 harness 挂载分开记录** | `.workspace/pens/docs/DECISIONS.md:388-442` |
| PENS 已声明「MSP 支持」是产品方向，不是已实现 | `.workspace/pens/README.md:123-133`（「Neither is packaged as a PEN yet, and no PENS runtime loads them.」） |
| PENS 仓当前**没有 MSP 节点实现**：`node_id` / `msp/nodes` 零命中 | `.workspace/pens/` 全仓 grep |
| dsh-msp 0.5.0 已装、自报 3 个工具（`msp_status`/`msp_call_wait`/`msp_a2a`）+ 每节点工具；当前零节点 | `msp_status` 输出（peers/a2a/discovered 全空）；`TODOLIST.md:342-348` |
| 节点声明形状：`<nodesDir>/<node_id>.json` 的 `endpoint.address.host/port` + `timestamp`；30s 未续租视为不存在 | `dsh-msp/lib/msp.js:146-165` |
| 工具清单来自握手/`MANIFEST_UPDATE`，不是声明文件 | `dsh-msp/lib/msp.js:11,272-274`；`README.md:88-90` |
| MSP 信号 → 会话上下文：`user/message` + `form:"notice"`，`agent.inject`，**只 inject 不唤醒**，不产生工单 | `dsh-msp/lib/signals.js:2-15` |
| MSP 安全：参考实现无认证/授权，`grants` planned | `docs/research/pen-two-channel-standard.md:31,277-301` |

**含义**：今天做「PEN 以 MSP 接入」，PENS 侧要自己实现 MSP 服务端（TCP + 握手 + manifest + tool_call + ping/pong + 声明续租）。没有现成可依赖的 server（`msp-ts` 未发布、`msp-py` 仅 alpha）。这是 T1 的主要成本项。

---

## 4. 候选方案（来源处到底模块化到什么程度）

### A. 保持 Superagent 内建，外部来源 = 独立插件包（现状可用的最省路径）

- **是什么**：内置 github/feishu/local 不动；新来源一律做成独立 DSH 插件包，导出 `apply(ctx)`，`inject:['orchestrator']`，在 `ctx.effect` 里 `sources.register(kind)`。
- **怎么接**：新包放 `user-plugins/`（私有）或发 npm；profile 装 bundle；宿主重启生效。
- **代价**：几乎为零（照 surfcore-adapter 的形状）；一个新来源 ≈ 200–400 行 + 测试。
- **风险**：每个外部作者都要手抄 `SourceKind` 形状（类型没从包导出）；superagent 升级后形状漂移只能等运行时报错；`trusted`/`policy` 这类关键语义容易漏。
- **证据**：surfcore-adapter 就是这条路；`superagent/package.json` 的 exports 只有 `.`/`client`/`github-watch`/`feishu-watch`，**没有** `./sources/kind`。

### B. 抽「来源 SDK」：类型导出 + 注册助手 + 兼容声明 + 契约测试

- **是什么**：`dsh-superagent` 增加 `./sources/kind`（或独立 `@diva/source-sdk`）导出 `SourceKind`/`SourceHost`/`Localized` 类型；提供 `registerSource(ctx, kind)`（内含 `ctx.effect` + 健康条目检查 + 版本校验）；kind 增加 `compatibility: { dsh, superagent }`，注册时不满足就**明确拒绝**而不是静默错位。
- **怎么接**：外部包 `import type { SourceKind } from 'dsh-superagent/sources/kind'`；CI 跑一份契约测试夹具。
- **代价（估算）**：2–3 天（导出面 + helper + 契约测试 + 文档）；维护一条对外兼容承诺。
- **风险**：把内部类型变成公共 API，之后改动要背兼容；需要 one-version policy 与升级说明。
- **证据**：`kind.ts` 现在是内部文件；`superagent/package.json` 未导出；`docs/architecture.md:256` 要求「同一 SourceKind 契约」，但没有对外形态。

### C. 把内置来源全部外置（github/feishu/local 搬成独立包）

- **是什么**：Superagent 只留 registry/engine/policy，内置来源变成 3 个可装可卸的 bundle。
- **怎么接**：像 `feishu-watch` 已经是独立插件条目（`superagent/cordis.patch.yml:7-12`）一样，把每个来源搬到独立包。
- **代价**：周级；且**我们 15 个补丁正好改这些文件**（`patches/superagent-input.patch` 改 runtime/kind/registry，`superagent-personal.patch` 改 github/feishu），搬迁会与补丁面长期冲突。
- **风险**：上游 PR 摩擦、补丁锚点漂移、README/文档同步；收益只是「用户不装就没有」。
- **结论**：**不推荐**。当前收益 < 维护成本。

### D. 让 MSP 成为来源通道（dsh-msp 加 source bridge）

- **是什么**：MSP 信号命中规则后不注入会话，而是转成 `InputEnvelope` → `/orchestrator/api/inputs`；同时注册一个通用 `msp` kind 提供回复出口。
- **怎么接**：改 dsh-msp（第三方，需 fork/PR）或自写一个并行客户端（MSP 客户端 ~200 行，`dsh-msp/lib/msp.js` 即范本）。
- **代价（估算）**：3–5 天 + 长期跟随上游；如果 fork，升级与安全修复自己背。
- **风险**：MSP 无认证，把「任意本地进程的信号」变成「可信工单来源」，等于把 K2 安全洞扩大；语义映射（thread/去重/Policy）也不轻。
- **结论**：**不要作为第一步**。需要事件成工单时，优先 A（自己的薄插件），把 MSP 只当传输。

---

## 5. 卡点（编号对应候选）

| # | 卡点 | 证据 | 对应 |
|---|---|---|---|
| K1 | **无呈现层**：MSP/MCP 工具画不出卡片；PEN 的 UI 不能经工具结果进对话 | `mcp-client/src/tools.ts:177` 无 `presentCall/presentResult`；dsh-msp 只注册纯工具 | A/B |
| K2 | **无认证/授权**：MSP 参考实现没有；dsh-msp 无 grants；能力面接桌面/游戏等于「任意本地进程可调」 | `pen-two-channel-standard.md:31`；`dsh-msp/lib/index.js` 配置只有 include/exclude | A/C/D |
| K3 | **来源层与能力层错位**：PENS Ability 是动作面，SourceKind 是事件/线程/回复；桥接要新写映射 | §2.4；`kind.ts` 无「动作」位置 | A/D |
| K4 | **PEN 侧 MSP 服务端要自己实现**：`msp-ts` 未发布、`msp-py` alpha；dsh-msp 只带客户端 | `dsh-msp/lib/msp.js` 头注释；`pen-two-channel-standard.md:277` | A |
| K5 | **外部来源没有契约的对外形态**：类型未导出、无兼容声明、无契约测试 | `superagent/package.json:11-21`；`kind.ts` 内部 | B |
| K6 | **没有 `trusted`/`policy` 的外部来源可能「挂上了但不产生工单」**：策略页签只显示有 `policy` 的 kind | `client/eval.tsx:142`；`patches/superagent-input.patch:283-293,390-391` | A/B |
| K7 | **「不再持有插件」与唯一真相/补丁冲突**：20 个包、27 个 link 依赖、setup 假设仓库在本地 | `component-setup.mjs:176-202`；profile package.json | C |
| K8 | **工具面随节点线性涨**（如果 PEN 按动作注册工具） | dsh-msp 命名与注册方式；`pens-design.md:0.1`（4 恒定工具的理由：Blender 32 工具 ≈8.9k token/轮） | A/D |

---

## 6. 下一批的最小可证伪测试

> 原则：先证明「外置能力能进 DSH」，再证明「外置事件能进工单」，最后才谈「仓库不再持有插件」。三步各自可独立否决。

### T1（推荐先做）PEN 作为 MSP 节点，暴露 4 个恒定工具

- **PENS 侧**：实现最小 MSP 服务端（TCP + HELLO/ACK + manifest + tool_call + ping/pong + 30s 续租声明文件），暴露 `pens_catalog` / `pens_attach` / `pens_observe` / `pens_act` 四个工具，内部可先只接一个 Ability（建议 `stage-app`：现成独立进程 + token 保护的本地 HTTP API）。
- **DSH 侧**：**零仓库改动**，只用已装的 `dsh-msp@0.5.0`。
- **验收**：
  - A1 `msp_status` 出现节点，工具名为 `msp_<node>_pens_*`，且恰好 4 个（+ 插件自带的 3 个元工具）。
  - A2 停节点后 ≤30s（租约过期）工具消失；只断 socket 时工具保留，调用如实报「未连接」。
  - A3 四个工具各调一次成功；远端 error 以 **thrown error** 呈现，不被当成空成功。
  - A4 `msp_call_wait` 对 `attach/act` 的长任务可用（等待 + 超时语义）。
  - A5 记录 token 成本：4 工具 vs 每动作一工具的对照（字符数即可，不追求绝对值）。
  - A6 宿主重启后节点自动重连，工具名稳定。
  - A7 如实记录两个已知限制：**没有卡片**、**没有审批**；不当作 bug。
- **估算**：PENS 侧 3–5 天；DSH 侧 0 天。
- **否决条件**：PEN 侧 MSP 服务端成本失控，或工具面在真实会话里不可用 → 退回「内部薄插件」路线（T2 形态但走工具面），不硬上 MSP。

### T2（仅当「PENS 事件必须变成工单」）薄 source 插件

- **形状**：照 `dsh-surfcore-adapter`：注册 `pens` kind（`trusted: true` + 可选 `channel.send` 回 PENS 本地 HTTP）+ PENS POST `/orchestrator/api/inputs`（`x-orchestrator-request: 1`）。
- **验收**：B1 来源出现在「设置→来源」，字段/启停/健康可用；B2 卸载后显示「未安装」且配置保留；B3 同一事件去重、不重复开单；B4 回复能回到 PENS 或原会话；B5 重启后游标不丢。
- **估算**：1–2 天。
- **前置**：T1 已证明外置能力可用，且确实出现「事件要主动找她」的需求；否则不做。

### T3（平台化，不与 T1/T2 捆绑）SDK + 「新插件不进根仓库」规范

- **内容**：B 方案（类型导出 + `registerSource` + `compatibility` + 契约测试）；加安装记录（装了什么、哪个版本、哪些文件/配置、怎么卸）与回滚；决定新能力默认走 `user-plugins/`/npm 还是仓库。
- **前置**：至少有一个真实外部来源（T2）在运行，否则是凭想象造抽象。

### 明确不做的（现在）

- 不把 20 个内置插件搬家（C）。
- 不让 MSP 承担审批/授权（K2）。
- 不指望 MSP 工具画卡片（K1）。
- 不在 T1 通过前改 dsh-msp（D）。

---

## 7. 决策清单（拍板后我再动手）

| # | 问题 | 选项 | 推荐 | 影响面 |
|---|---|---|---|---|
| D1 | 下一批先做哪层 | ①能力面 T1 先行／②来源面 T2 先行／③同时 | **①** | T1 零仓库改动、可独立否决；T2 依赖「事件成工单」的真实需求 |
| D2 | 来源形态 | A 独立插件包／B SDK／C 内置搬家／D MSP 成通道 | **A，T3 再上 B** | A 已被 surfcore 验证；C 与补丁面冲突 |
| D3 | PEN 工具面 | ①4 个恒定工具／②每动作一工具 | **①** | ②会让工具数随应用涨，K8 |
| D4 | 审批/安全归属 | ①DSH 侧 guard／②PENS 侧授权／③两者 | **③（先②保底，T2 时补①）** | MSP 无 grants，不能把审批寄给它 |
| D5 | PENS 事件语义 | ①只做工具，不做事件／②信号注入会话／③进工单 | **①起步；③另立 T2** | ②只是「让她看到」，不产生工作 |
| D6 | 分发方式 | ①`user-plugins/` 本地包／②npm + catalog／③PENS 安装器代装 | **①起步，稳定后②** | ②需要版本钉/兼容声明/回滚 |
| D7 | 是否动 dsh-msp | ①不动／②提 issue/PR／③自写客户端 | **①** | 它是第三方 MIT 包，fork 的成本归我们 |
| D8 | 第一个 PEN | ①`stage-app`／②`diva-vidol`／③Minecraft MSP | **①** | 现成独立进程 + token 本地 HTTP，最适合验证接线 |

「按推荐来」= D1① D2A D3① D4③ D5① D6① D7① D8①。

---

## 8. 参考

- `superagent/src/sources/kind.ts:85-113`（SourceKind 契约）、`host.ts:23-66`（SourceHost/SourceContext）、`registry.ts:20-49,124-131`（注册/卸载/未安装）、`app/runtime.ts:51,109-114`（ctx.orchestrator 与 registered hook）
- `superagent/src/app/views/settings.ts:30-37`（来源卡由 registry 生成）、`client/source.tsx:40-49`（未安装态）、`client/eval.tsx:142`（策略页签只含有 policy 的 kind）
- `patches/superagent-input.patch:175-176,236,283-293,446`（trusted 与 inputs）、`patches/superagent-personal.patch:729`（github/feishu 注册）
- `plugins/dsh-surfcore-adapter/src/{index.mjs:13,36-37,ingress.mjs:9,136,egress.mjs:270}`（外部来源现成范例）
- `superagent/cordis.patch.yml:4-12`（github/feishu 作为独立插件条目）、`superagent/package.json:11-21`（未导出 sources/kind）
- `deepseek-harness/packages/mcp/mcp-client/src/tools.ts:177`（MCP 工具注册，无呈现）
- `.artifacts/dsh-home/profiles/superagent-local/node_modules/dsh-msp/`：`lib/index.js:10-19`（三个取舍）、`lib/msp.js:146-165`（声明/租约）、`lib/signals.js:2-15`（inject 不唤醒）、`README.md:77-100`（工具命名/断线/租约）
- `.artifacts/dsh-home/profiles/superagent-local/package.json:5-32,34-69`（27 link + dsh-msp）
- `scripts/lib/component-setup.mjs:176-202`（20 个内置包）、`user-plugins/README.md:7-17`（三档安装）
- `.workspace/pens/docs/DECISIONS.md:388-442`（D-018：Bundle/Ability/MSP 生命周期）、`.workspace/pens/README.md:123-133`
- `docs/research/pens-design.md`（4 恒定工具 + 五族适配器）、`docs/research/pen-two-channel-standard.md:19-31,277-301`（进程边界、MSP 现状与三处不能依赖）、`docs/research/workbench-landscape.md` §10
- `docs/architecture.md:256`（后续 Source 走同一 SourceKind 契约）
- 访问/取证日期：2026-12-05；`msp_status` 当日快照（零节点）。

## 9. 未验证 / 未核实

1. PENS 侧实现最小 MSP 服务端的真实工作量（只有设计文档，没有任何实现）。
2. dsh-msp 的 `msp_call_wait` 在真实长任务上的三层等待（`TODOLIST.md:348` 记「未验证」）。
3. 外部 kind 注册后，`settings`/`policy` 的 revision 与 `source:` block 在重启/重装后的表现（只读代码推断，未实机）。
4. `.gitmodules` 25 与 AGENTS.md「26 个 submodule」的差额（未追）。
5. 工具面 token 的真实成本（未测；`pens-design.md` 的 8.9k/26.8k 是别家实测，不是本机）。
6. A2/A3 的「≤30s 工具消失」「error 以 throw 呈现」来自源码与 README，未在真节点上复现。
