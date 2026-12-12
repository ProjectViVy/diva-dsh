# PENS 唯一对外接口：能力模型 × 传输 × 交付（综合方案）

- 状态：调研 + 综合方案（**只读；未改代码 / 配置 / profile**）
- 日期：2026-12-12 (Asia/Shanghai)
- 触发：主人 2026-12-12 原话——「PENS-design 第一版本，和 msp 那条线是有区别的。因为事实上 msp 那边未来也要去支持桌宠，支持 asr-tts，支持 mcp。更何况 mcp 本身可能就已经支持 skill 同步了。你先去洞察一下各方面的差异，然后为我出一个综合方案，甚至可能只有 pens 作为对外接口。」
- 前置：[`pens-design.md`](pens-design.md)（2026-11-11，4 恒定工具/五族/壳）、[`pen-two-channel-standard.md`](pen-two-channel-standard.md)（2026-11-19，渠道分界 + MSP 候选）、[`source-modularization-and-pens-msp.md`](source-modularization-and-pens-msp.md)（2026-12-05，T1）、`desktop-shell/pens/docs/DECISIONS.md`（D-001…D-018，更新到 2026-11-27）
- 方法：本仓代码与文档；已装 `dsh-msp@0.5.0` 读码（纯客户端，无服务端）；MCP 官方规范与扩展页（访问日 2026-12-12，标版本）；DSH 源码只读。外部内容只作事实来源，未运行任何节点、未连任何 MCP server。
- **修订 v0.1.1（2026-12-12）**：主人确认「MSP 协议我们在维护，想要什么可以加」。§0.6、§7、§8 K2、§9 D9 已就地更新，新增 §12「MSP 扩展清单」与 D12–D14。

---

## 0. 结论（先看这 8 条）

1. **两条线不是同一层，不能当天平两端称。** PENS v1 设计的是「agent 看到什么」（4 恒定工具、深度分级、观察压缩、租约/权限、桌面壳）；MSP 线设计的是「本机进程怎么被看见、被推送、被直连」（租约、信号、长连、任务词表）。它们被写成两种「地基」，才会互相觉得对方缺东西。

2. **桌宠、ASR/TTS、skills 三者都超出「工具调用」的形态。** 桌宠要 Surface（窗口/呈现/穿透），ASR-TTS 要 Service（会话/流/预算/凭据），skills 要 Bundle（安装/版本/回滚）。两条线都只有「工具」这一类——**这是「都不够用」的真正原因，不是协议选错。**

3. **MCP 在 2026-07-28 版已把扩展变成一等公民**：MCP Apps（`io.modelcontextprotocol/ui`，Stable，2026-01-26）、Tasks（`…/tasks`，Beta）、Skills（`…/skills`，Beta；SEP-2640 已 Final，规范页更新 2026-11-23）。**但宿主实现极稀缺**：DSH 的 mcp-client 只支持 tools + resources；官方 Skills 实现名单里没有 Codex / Claude Code / DSH（只有 ChatGPT、Cherry Studio、MCP Inspector、fast-agent、Microsoft Agent Framework 标注 Partial）。

4. **MSP 现状比 PENS 台账记的更窄。** `dsh-msp@0.5.0` 是**纯客户端**：不监听端口、不写声明、不处理入站 `tool_call`。所以「PEN 以 MSP 接入」= PENS 侧从零写服务端；MSP manifest 实际只消费 `tools[]`（`resources`/`prompts` 字段存在但从不读），没有音频/UI/技能分发原语；零认证（reachability = trusted）。

5. **推荐 C 方案：PENS 单口。** 对外只有 PENS 一个产品面；内部一份能力描述、四类能力、三条传输（DSH 原生 / MSP 本机 / MCP 跨宿主）；租约、权限、审计、事件、安装全部在 PENS 判定。MSP 与 MCP 都降为管子。

6. **MSP 可以扩，但只扩传输级原语（v0.1.1 修订）。** 主人 2026-12-12 确认 MSP 由我们维护。仍不建议把产品语义塞进协议：应加的是**安全（认证/授权/actionClass）**与**长任务正式化**，按需再加**流式分帧**与**资源/技能清单**；桌宠/ASR-TTS/skills 仍归 PENS 能力类别，MCP 只在「导入期」出现。详见 §12。

7. **技能分发不能押 MCP Skills。** 它的语义是「服务器发布 + 按需读取 + 完整性校验」，**不是安装**；宿主覆盖太差。PENS 应当是技能的唯一真源，按宿主能力三档交付：DSH 原生 provider / MCP resources（宿主支持时）/ 文件安装（其余宿主）。安装记录、版本、回滚归 PENS（D-018）。

8. **分期按「先契约、后传输」**：P0 能力契约 + DSH 原生壳 + 一个 Ability（stage/桌宠）+ 一个 Service（TTS）；P1 PENS 作为 MSP 节点（T1 验收 A1–A7）+ ASR；P2 MCP 跨宿主壳 + 技能分发 + PENS-CENTER 真连接；P3 多 Ability（游戏族）/ MCP Apps / LAN。拍板前不写实现。

---

## 1. 口径与限制

| 项 | 本文口径 |
| --- | --- |
| 「对外接口」 | agent / 宿主能看到并调用的那一个面。不是传输协议，也不是 UI |
| 「能力」 | 能被 agent 或人使用的一件事，按用途分四类：Ability / Service / Bundle / Surface（§5.2） |
| 「传输」 | 承载能力的管道：DSH 原生（同进程）、MSP（本机常驻进程）、MCP（跨进程/跨宿主）、HTTP（面板/组件） |
| 「就绪」 | 有接口形状 + 有验收判据 + 有失败语义；不是「有想法」 |
| 证据分级 | **观测**（命令输出/代码行）、**文档**（本仓或官方文档原文）、**推断**（由前两者推出）、**未核实**（单列 §9） |
| 外部版本 | MCP 规范 `2026-07-28`；MCP Apps Stable（2026-01-26）；Tasks/Skills Beta；`dsh-msp@0.5.0`（2026-11-23）；DSH mcp-client `0.2.2-rc.5` |
| 未做 | 没跑 MSP 节点、没连 MCP server、没改任何代码/配置/profile、没装依赖 |

---

## 2. 差异盘点

### 2.1 三份东西各自回答什么

| | **PENS v1**（`pens-design.md`，2026-11-11） | **MSP 线**（`pen-two-channel-standard.md` §5 + `source-modularization…`，2026-11-19/12-05） | **MCP 现状**（2026-07-28 规范 + 扩展） |
| --- | --- | --- | --- |
| 回答的问题 | agent 怎么用外部应用的能力 | 本机常驻进程怎么被发现、被推送、直连 | 跨进程/跨宿主的通用能力协议 |
| 传输假设 | MCP 是「线」，PEN 是「插头」（后修正：跨进程 MCP / 同进程原生） | 运行时讲 MSP；MCP 只在导入期出现 | 传输无关（stdio / streamable HTTP / WS），扩展要双方声明 |
| 工具面 | 4 个恒定工具 + schema 按需拉（防 8.9k / 26.8k token/轮） | 每节点每工具自动投影为 `msp_<node>_<tool>`（工具面线性涨，MSP 自己列为 open question #4） | tools + resources + prompts（DSH 只实现前两者） |
| 发现与在场 | `core.json`（pid/port/token）+ 自举；租约在总线内 | `~/.msp/nodes/<id>.json` 声明 + 续租 + 30s 过期 + 3s 轮询 | 配置里一行（或 URL），无自动发现 |
| 推送 | 没有主动唤醒（MCP 是拉取模型），靠 job/轮询 | `signal` 广播（不保留、无回执），可注入会话 | Events 扩展（Beta）；通知（progress/list_changed） |
| 长任务 | `job`（id/progress/cancel） | `msp/task` 词表（规格 ✅），但 dsh-msp 里是启发式句柄+轮询 | Tasks 扩展（Beta，5 态，Claude Code 已支持） |
| 呈现 | 桌面壳（托盘/HUD/管理面）+ SPA + DSH 原生卡片 | 无（signal 只能变成会话里一行文本） | MCP Apps（会话内沙箱 iframe），**不能做桌宠/悬浮窗** |
| 技能 | Bundle 安装（D-018：Skill / 原生插件 / MCP / MSP 四选） | 只有 A2A Agent Card 里 `skills[]` 的**声明**，无分发 | Skills 扩展（Beta）：`skills/list|get` + `resources/read`，完整性校验，**不是安装** |
| 音频 | 帧/制品（路径 + sha256），无流式约定 | 只能整块 base64/URL；A2A 二进制被摘要成 `[binary …]`；无音频类型 | `audio` content block（base64 整块），**无标准流式**（SEP-2998 提案中） |
| 鉴权 | 四级权限（agent × app × action_class × depth）+ 审计 + 人审 | **零认证**（trust = reachability），dsh-msp 只有本地 include/exclude | OAuth 扩展；审批是宿主职责 + elicitation（MRTR） |
| 生命周期 | core 自举 + 空闲自杀 + 单实例锁 | 应用自己跑 server、自己写声明、自己续租 | 宿主 spawn（stdio 会话即死）或常驻 HTTP |
| 跨宿主 | MCP 3/4 原生 + CLI 4/4 | 只有 DSH（dsh-msp 客户端） | Claude Code / Codex 原生，pi 0.99+ 内置 |
| 实现现状 | 零代码（设计提案） | dsh-msp 0.5.0 已装；**无 server**；PENS 零 MSP 实现 | 规范与扩展已发；宿主覆盖差（见 §0.3） |

### 2.2 关键差异（不是清单，是判断）

1. **工具面 vs 邻居面。** PENS v1 的 4 工具是为了控制 agent 的 token 与认知负担；MSP 的每节点每工具是为了让「邻居」原样可见、不需要中心。两者目标不同，**谁都不是对方的超集**：MSP 的直连/推送是 PENS v1 缺的；PENS 的固定面/租约/权限是 MSP 缺的。

2. **PENS v1 把「传输」写死成 MCP，是它最大的历史包袱。** 它的四工具、深度、观察压缩、桌宠壳都成立；不成立的是「MCP 是唯一的线」。2026-07 版的 MCP 反而证明了这一点：协议在变重（extensions、tasks、apps、skills），而**宿主实现跟不上**。

3. **MSP 线的「MCP 只在导入期出现」与 PENS v1 的「MCP 是线」正面冲突。** 但这条冲突可以裁决：**MCP 是跨宿主的唯一现实通道**（Codex/Claude/pi 都吃），**MSP 是本机常驻进程的发现与推送通道**。两者不是替代关系，是不同边界。

4. **MSP 线低估了自己的门槛。** 它说「PENS 侧实现最小 MSP 服务端」，但没写清：dsh-msp 只实现了客户端，**协议的服务端语义只能靠客户端代码反推**；MANIFEST_UPDATE 是整份替换、无增量；同 node_id 多声明后写覆盖；断开不清工具、租约到期才清。这些都要在 PENS 实现里显式定。

5. **MCP 线的「技能同步」是真的，但不是 PENS 需要的那种。** 官方 Skills 扩展解决的是「服务器指导 agent 怎么用它自己的工具」；它按需读、不落盘、不版本化、不安装。PENS 要解决的是「同一套技能装到四个 harness，能卸、能回滚」——这是 Bundle，不是 MCP。

6. **桌宠把三条线都逼到墙角。** 它要有窗口（MCP 给不了）、要有常驻与推送（MCP 弱、MSP 强）、要能被 agent 用少数动作控制（PENS 4 工具合适）、要有语音闭环（谁都没有流式音频）。**它恰好证明：能力类别必须多于一「工具」。**

### 2.3 桌宠 / ASR-TTS / skills 在两条线里的落点

| 需求 | PENS v1 的落点 | MSP 线的落点 | 结论 |
| --- | --- | --- | --- |
| **桌宠窗口**（透明/置顶/穿透/热键/托盘） | 桌面壳 §16（外挂式，M1 起）；但**只说了壳，没说桌宠是哪种 Ability** | 无（MSP 不渲染） | 必须由 PENS 壳拥有；今天 `desktop-shell/main.cjs:456-490` 只有 `alwaysOnTop`，全仓无 `transparent`/`setIgnoreMouseEvents`/`globalShortcut`（观测） |
| **桌宠动作**（表情/动作/说话/停止） | 4 工具 + profile（`pens_act`） | 节点工具（每动作一条） | 用 PENS 4 工具；stage-app 的 token HTTP 已支持 `perform/stop/kill/audit`（`apps/stage-app/README.md` 接口表），只缺工具桥 |
| **ASR/TTS** | 服务形态未被建模（只写了「观察/制品」） | 同步工具 + 整块 base64（64MiB 帧上限、30s 调用超时） | 需要 Service 类：请求-响应 + 会话/预算 + 产物路径；实时语音只能本地 WS，不进 agent 契约 |
| **skills** | Bundle 安装（D-018 四选一） | A2A Card 声明（无安装） | 用 Bundle；MCP Skills 只作为对支持它的宿主的额外交付面 |
| **MCP 导入** | 「传输用 MCP」（即它就是 MCP） | 「MCP 只在导入期出现」，要写适配器 | 采纳 MSP 的「导入期」原则：MCP server → PENS Ability，agent 只见 PENS |

---

## 3. 旧结论复核（哪些仍成立、哪些已过期）

| 旧结论 | 出处 | 复核 |
| --- | --- | --- |
| 4 恒定工具 + schema 按需 | `pens-design.md` §0.1 | **仍成立**，且被 MCP 自己的「工具爆炸」问题再次证明（MSP 定位文档 open question #4） |
| 「传输用 MCP，语义用 PEN」 | `pens-design.md` §0.7 | **已修正两次**：先按进程边界分内部/外部（`pen-two-channel-standard.md` §0.1），现在再按边界分三传输；MCP 不再唯一 |
| 「MCP 拿不到呈现层」 | `pen-two-channel-standard.md` §0.3 | **部分过期**：DSH 实现层仍成立（无 `presentCall/presentResult`，落回通用卡片）；协议层已被 MCP Apps 推翻（会话内 iframe） |
| 「MSP 只借语义、不当依赖」 | `pen-two-channel-standard.md` §5.6 | **部分过期**：`dsh-msp@0.5.0` 已装进 profile、工具可用（本次会话 `msp_status` 可见）。但协议仍是 alpha、无认证，且只有客户端 |
| 「官网 DSH 适配器 404，不能引用」 | 同上 §5.4 | **过期**：现在装的就是 `dsh-msp` 0.5.0，能注册工具；但它只是客户端 |
| 「MSP 原生支持 PENS」 | 同上 §5 | **不成立**：dsh-msp 是纯客户端，无 server；无音频/UI/技能 |
| 「MSP 的租约/push 是 PENS 空白」 | `pens-preresearch-insights.md` I-5 | **成立**，且桌宠/语音正是需要它的地方（presence + 推送） |
| 「技能靠安装」 | PENS D-018 | **仍成立**，但 MCP 现在多了一种「服务式技能」交付；PENS 要同时支持两种，而不是二选一 |
| 「面板推迟到有真实需求」 | `pens-design.md` §13 / D-005 | **过期**：面板已经是产品面（`desktop-shell/pens`），桌宠是它的第一个真实需求 |
| 「dsh-msp 不写声明、不监听」 | 本次读码 | **新事实**：MSP 网络里看不到 dsh-msp 的租约；它只是出站客户端 |

---

## 4. 为什么「桌宠 / ASR-TTS / skills」在两条线里都别扭

一句话：**它们不是工具，是一条有状态的、人的东西。** 具体地：

- **桌宠** = 一个窗口（Surface）+ 一组动作（Ability）+ 一条语音闭环（Service）+ 一个安装/生命周期（Bundle）。MCP 只能给「会话内 iframe」，MSP 只能给「命令与公告」，PENS v1 只给了壳和 4 工具——三样都只覆盖一部分。
- **ASR/TTS** = 有预算、有凭据、有缓存、有审计的服务；跨进程时 TTS 今天只给文件路径（`voice-tts.js:97-179`），ASR 只收整段 WAV（`plugins/asr/src/internal.mjs`）。把「一段文本 → 一个音频文件」塞进 tool result 可以，但**实时双向**塞不进任何一条协议（MCP 无标准流式、MSP 无音频原语）。
- **skills** = 安装物，不是调用物。MCP Skills 扩展发布的是「怎么用这个 server」的说明，不是「装到 Codex 的目录里」；MSP 的 A2A Card 只有声明。真正的安装、版本、回滚，两条线都没有。

**推论**：综合方案不能是「选 PENS 还是选 MSP」，而是「把能力类别补上，把传输降级为可插拔」。

---

## 5. 候选方案

### A. 只做 PENS/MCP（PENS v1 原路）

- **是什么**：PENS 是一个 MCP server（4 工具），MCP 是唯一对外通道；内部用进程/HTTP 接应用。
- **怎么接**：`pens-mcp` 薄壳 + `pens-core`；DSH 用 MCP 客户端接。
- **代价**：DSH 的 MCP 客户端只支持 tools+resources，拿不到 cards/裁剪/事件；ASR/TTS 没有工具面；桌宠窗口与 MCP 无关；MSP 投资作废。
- **风险**：把 PENS 做成「又一个 MCP server」，跨宿主有生态，但丢掉了本机 presence/push 与 DSH 呈现。
- **结论**：不足以承载桌宠/语音，只适合当「跨宿主面」。

### B. 继续双产品（PENS 面板 + MSP 生态）

- **是什么**：PENS 是面板与安装器；每个应用/能力是 MSP 节点；agent 通过 dsh-msp 直接调节点工具。
- **怎么接**：写 PEN 的 MSP server；dsh-msp 自动暴露每节点每工具。
- **代价**：工具面随节点线性涨（`msp_<node>_<tool>`，dsh-msp 无收敛）；无权限、无审计、无技能分发；桌宠窗口仍要另做；Codex/Claude 接不了。
- **风险**：MSP 无认证，能力面一开就是「任意本地进程可控」；工具爆炸直接吃 context。
- **结论**：MSP 适合当本机总线，不适合当唯一产品面。

### C. PENS 单口（推荐）

- **是什么**：对外只有 PENS；内部一份能力描述、四类能力、三条传输；PENS 统一做目录/租约/权限/审计/事件/安装。
- **怎么接**：
  - **DSH**：一个薄插件 `dsh-pens`（注册 4 工具 + 技能 provider + 可选 slots）→ 走 PENS core 的本地 API；
  - **其他宿主**：`pens-mcp`（stdio/HTTP），4 工具 + resources；宿主支持时再导 Skills/Tasks/Apps；
  - **本机应用**：MSP 节点（presence/push）或 PENS 内部适配器（第一方）；
  - **存量 MCP**：导入期适配器（server → PENS Ability），agent 不见原始工具。
- **代价**：要写一个常驻服务与多壳；多一次进程边界（v1 §16.8 已论证：空闲自杀 + 自举可把成本压到「用的时候才在」）。
- **风险**：单点（core 崩则全断）——用「壳显示离线、不假装在线」+ 自举重连处理；权限/审计若做薄，会退化成 B。
- **结论**：**推荐**。它同时满足「只有一个对外产品」「桌宠/语音有家」「MSP 与 MCP 各归其位」。

---

## 6. 推荐方案：PENS 单口

### 6.1 架构

```text
      Codex / Claude / pi / 其他                 DSH（DIVA）
              │ MCP（4 工具 + resources；扩展按能力探测）   │ 原生插件（4 工具 + skill provider + 事件）
              ▼                                    ▼
      ┌──────────────────── PENS（唯一对外接口）────────────────────┐
      │  目录 catalog · 租约 attach · 观察 observe · 动作 act        │
      │  能力四类：Ability / Service / Bundle / Surface              │
      │  治理：权限 / 审计 / 人审 / 凭据引用 / 预算                   │
      │  事件：job 进度 / signal / 会话通知                          │
      └──────┬───────────────┬────────────────┬────────────────────┘
             │ MSP（本机邻居） │ HTTP（第一方）  │ MCP 导入适配器（导入期）
       桌宠/舞台/游戏节点    ASR/TTS/引擎/凭据   存量 MCP server
```

关键点：**图里没有第二样东西直接面对 agent。** 节点、server、进程都藏在 PENS 后面。

### 6.2 能力四类

| 类别 | 是什么 | 例子 | 对 agent 的面 | 生命周期 |
| --- | --- | --- | --- | --- |
| **Ability** | 有动作与观察的应用 | 舞台/桌宠、游戏、Blender | `catalog → attach → observe/act` | 安装 → 启动 → 就绪 → 停止 → 移除 |
| **Service** | 有状态的服务（会话/预算/凭据） | ASR、TTS、实时语音、决策 | 同一组 4 工具，但 `attach` 拿服务租约，`act` 是请求、`observe` 是结果/游标 | 由 PENS 管引擎进程；凭据不落 agent |
| **Bundle** | 安装物 | skills、原生插件、MCP 配置、MSP 节点 | **不暴露为 agent 工具**（人/面板/CLI 操作） | 安装记录 / 版本 / 回滚 |
| **Surface** | 人的呈现面 | PENS 面板、HUD、桌宠窗口、DSH 卡片、MCP App | 不暴露为 agent 工具；按宿主能力探测 | 由壳或宿主渲染 |

> 只用 4 个工具，不加第 5 个：Service 的动作走 `attach + act/observe`，用 `kind` 区分。这是对 v1「4 恒定工具」的保留，也是 MFBE：不新增协议面。

### 6.3 四条硬规则

1. **一份描述，多个导出。** 能力的 schema 是唯一来源（zod 或等价物），导出为 MCP tools/resources、MSP manifest、DSH `ToolDefinition`、面板类型、文档。禁止手写第二份（v1 §17.3）。
2. **传输只是管子。** 权限、租约、审计、事件都在 PENS 判定；MSP 的 `trust = reachability` 不得进入产品边界；MCP 的 elicitation/宿主审批只作第二道闸（v1 §15.4-4）。
3. **能力类别决定协议用法。** 工具只用于 Ability；Service 用会话/流；Bundle 走安装；Surface 走宿主能力探测。任何「把技能塞进工具」「把音频塞进 signal」的做法一律不做。
4. **对外只有 PENS。** agent 看不到节点名、服务器名、进程名；看到的是 PENS 的 catalog 与 4 动词。宿主侧能力不足时**如实降级**（`surface unsupported`），不假装全量（旧仓 bundle 契约 §1.2）。

### 6.4 逐项映射

| 需求 | 归属 | 形状 | 具体接口 |
| --- | --- | --- | --- |
| 桌宠窗口 | Surface | PENS 壳（Electron）补透明/置顶/穿透/热键/托盘；今天只有 `alwaysOnTop`（`desktop-shell/main.cjs:470`，观测） | 壳加载 `pens://pet` 或 stage URL；窗口状态归壳，不归 agent |
| 桌宠动作 | Ability | `stage-app` 的 token HTTP（`perform/stop/kill/audit/pending`）包装成 `pens_act` 动作 | `expression / motion / gesture / say / stop`；`kill` 需要人审 |
| 桌宠语音闭环 | —（不进 PENS） | 麦克风与扬声器归 DIVA；DIVA 算口型包络，经 MSP STAGE 时间轴驱动舞台；**音频不过 MSP** | 见 [`pens-audio-bus-msp.md`](pens-audio-bus-msp.md) v0.2.0 |
| ASR/TTS | —（归 DIVA 音频终端） | 引擎、凭据、采集、播放都留在 DIVA；PENS 不采集/播放音频，只做显示面 | 同上 |
| skills | Bundle | PENS 唯一真源；三档交付（见 §6.5）；安装记录/回滚 | 面板/CLI 操作；DSH 走 skill provider |
| 存量 MCP | 导入期适配器 | 起 adapter 进程 → 读 manifest → 变成 PENS Ability；agent 不见原始工具 | 适配器本身可以是 MSP 节点（MSP 自家原则） |
| 游戏 | Ability | v1 五族适配器 + profile；`catalog/attach/observe/act` | 沿用 `pens-design.md` §4/§9，不重写 |

### 6.5 技能交付三档（按宿主能力探测）

| 宿主 | 交付 | 依据 |
| --- | --- | --- |
| **DSH** | PENS 插件注册 `ctx.skills` provider（按需发现/读取，不落盘），或安装到 `$DSH_HOME/skills`（现有 `scripts/lib/skills.mjs` 的 `author: diva-dsh` 认领模式） | DSH skill 机制：`packages/skill/skill-filesystem` 多根发现（项目/自定义/用户/bundled）+ watcher；`tool-skill` 是唯一模型入口 |
| **支持 Skills 扩展的宿主** | MCP resources（`skills/list`、`skills/get`、`resources/read`，带 SHA-256/size/frontmatter） | MCP Skills 扩展（Beta）；官方实现名单目前只有 5 个 Partial |
| **其余宿主**（Codex / Claude Code / pi / Hermes） | Bundle 文件安装到各自 skills 目录 + 版本记录 + 回滚 | PENS D-018；今天本仓跨 harness 分发**零代码**（`desktop-shell/pens/README.md:18,50`） |

> 「MCP 已支持 skill 同步」的准确说法：**MCP 服务器可以发布并让客户端按需读取 Agent Skills**（官方 Skills 扩展，Beta）；它不负责安装、版本、回滚。PENS 需要的是后者，所以两者是「交付面 vs 账本」的关系，不是替代。

### 6.6 事件与长任务

| 概念 | PENS | MSP | MCP | DSH 原生 |
| --- | --- | --- | --- | --- |
| 长任务 | `job {id, state, progress, cancel}` | task 词表（规格）但 dsh-msp 是启发式 | Tasks 扩展（Beta，5 态） | `packages/jobs` |
| 推送 | 事件流（WS/SSE）+ 会话通知 | `signal`（不保留） | Events 扩展（Beta）/ 通知 | `agent.inject` / followup / steer |
| 观察 | `cursor + delta + frame` | 无（signal 一行文本） | resources（按需） | 工具结果 |

统一规则：**PENS 的事件是唯一事实**；MSP signal 与 MCP 通知只是它的两条出口；DSH 插件把 PENS 事件转成 `agent.inject`（默认 context，不唤醒）。

### 6.7 安全边界

- PENS 只绑 `127.0.0.1`，启动生成一次性 token 写入 `pens/core.json`（0600）；MCP/CLI/SPA/DSH 插件都从注入处取（v1 §16.7）。
- 权限四级（v1 §8.2）保留；`save/settings/network` 需人审；判定在 PENS，壳只是按钮。
- **MSP 通道单独降权**：无认证，所以默认只读（`catalog/observe`）+ 只在本机白名单节点；写类动作（`save/network/桌面控制`）在 MSP 面默认 `denied`，要显式打开并留审计。这是对「MSP 没有 grants」的补偿，不是修 MSP。
- MCP 面用 elicitation/OAuth 时只作第二道闸，不替代 PENS 判定。

---

## 7. 分期与验收

| 期 | 范围 | 验收（可观察） | 估工 |
| --- | --- | --- | --- |
| **P0 契约 + 单链** | PENS core（单进程、自举）+ `dsh-pens` 原生壳（4 工具 + skill provider）+ 一个 Ability（stage/桌宠）+ 一个 Service（TTS）+ **MSP E1 规格定稿**（认证/授权/actionClass，供 P1 用） | DSH 里 `pens_catalog/attach/observe/act` 可调；桌宠窗口能开、能做表情、能说话；`msp_status` 与 PENS 无关；关掉 DSH 后 PENS 面板仍能开窗；E1 文档含线格式与 `none` 兼容模式 | 未估算（需先拍 D 决策；v1 原文对 M0 估 1–2 周，但那是游戏族） |
| **P1 本机常驻 + 推送** | PENS 作为 MSP 节点（服务端）+ signal → PENS 事件 + ASR 接入 + **E1 落地 + E2 任务正式化**（显式 task 帧、`input_required`、artifact 引用） | T1 A1–A7（`msp_status` 出现 PENS 节点，恰好 4 工具；停节点 ≤30s 工具消失；四个工具各调一次；`msp_call_wait` 长任务；重启自动重连；写类动作在无凭据时被 `denied`）；task 状态与 PENS job 一一对应 | MSP server 3–5 天（`source-modularization…` 估算，未验证）；E1/E2 另计 |
| **P2 跨宿主 + 技能** | `pens-mcp`（4 工具 + resources；扩展按宿主探测）+ Bundle 安装/回滚 + PENS-CENTER 真连接 | Codex/Claude 能调同一 4 工具；技能安装到目标宿主并能卸；connectors 页 PENS 标签从占位变真状态 | 未估算 |
| **P3 多能力 + 游戏族** | 五族适配器、MCP Apps、LAN、MCP 导入适配器 | 一个游戏族到 D1/D2；一个 MCP server 经导入后以 PENS Ability 出现 | 未估算 |

> 分期顺序的理由（MFBE）：**契约与单链是唯一有复用价值的部分**；MSP/MCP 是加法。先做加法会把契约写歪（历史上 v1 与 MSP 两条线就是这么分叉的）。

---

## 8. 卡点（编号，供 D 决策引用）

| # | 卡点 | 证据 | 影响 |
| --- | --- | --- | --- |
| K1 | dsh-msp 是纯客户端，PENS 要自写 MSP 服务端；协议服务端语义只能靠客户端读码反推 | `PKG/lib/msp.js`（HELLO/ACK/tool_call/signal/manifest_update）；grep 无 `net.createServer`/`listen(` | P1 的主要成本与风险 |
| K2 | MSP 零认证，signal 可直接注入会话（user 角色） | `dsh-msp/lib/signals.js:135-177`；README「reachable means trusted」 | 写类动作不能走 MSP 裸奔；**E1 落地后可关闭**（§12） |
| K3 | MCP 扩展宿主覆盖极差：DSH 全不支持；Skills 官方实现名单没有 Codex/Claude Code/DSH | 本仓 `mcp-client/README.md`；[client-matrix](https://modelcontextprotocol.io/extensions/client-matrix) | 不能押单一交付；必须按能力探测 |
| K4 | DSH 原生呈现层缺 `presentCall/presentResult`，MCP 工具落回通用卡片 | `packages/mcp/**` grep 为空；`contracts.ts:94-102` | PENS 的卡片/富呈现只能走 DSH 插件，不走 MCP |
| K5 | 桌宠窗口能力缺：`desktop-shell` 无透明/穿透/热键/托盘菜单 | `main.cjs:470` 仅 `alwaysOnTop`；全仓 grep 为空 | Surface 类要补一批窗口能力 |
| K6 | 技能所有权分散：本仓 `$DSH_HOME/skills`、skill-owner provider 虚拟根、`~/.agents/skills` 25 项、genui 双根 | `scripts/lib/skills.mjs`、`skill-owner.ts:412-418`、`~/.agents/.skill-lock.json` | PENS 当唯一真源要迁移与去重策略 |
| K7 | TTS 跨进程只给文件路径，ASR 只收整段 WAV；无流式出口 | `voice-tts.js:97-179`、`asr/src/internal.mjs` | Service 接口要定「字节 vs 路径」与实时边界 |
| K8 | 音频无跨协议流式标准（MCP 无；MSP 无） | SEP-2998 仍 open；MSP manifest 无音频 | 实时语音只能本地 WS，不承诺跨宿主 |
| K9 | 数字人工具桥已删（`plugins/dsh-live2d` 2026-11-29 移除），外部 agent 今天只能自己读 token 拼 HTTP | `TODOLIST.md` DV-PENS 相关条目、`docs/logs/2026-11-stage-app-removal/` | P0 的 Ability 壳是新增代码，不是接线 |
| K10 | PENS 仓现状 = 面板 + 两个应用，无运行时、清单、权限、生命周期、agent 契约 | `desktop-shell/pens/docs/UI.md:111-124` | P0 工作量最大的一块 |
| K11 | PENS 的 stage-app 是旧快照（39 文件，缺 +5819 行 VAD/WAV/麦克风） | `TODOLIST.md` DV-PENS-010 | 桌宠语音闭环前要先同步 |

---

## 9. 决策清单（拍板后我再动手）

| # | 问题 | 选项 | 推荐 |
| --- | --- | --- | --- |
| D1 | 对外形态 | ① PENS 单口（内部多传输）② 双产品（PENS + MSP）③ 只 MCP | **①** |
| D2 | MSP 定位 | ① 本机传输（presence/push）② 独立产品线 ③ 废弃 | **①** |
| D3 | 能力模型 | ① 四类（Ability/Service/Bundle/Surface）② 三类（无 Surface）③ 两类（工具 + 技能） | **①** |
| D4 | 能力归属 | ① 第一方进程内 + 第三方/常驻 MSP 节点（混合）② 全部 MSP 节点 ③ 全部内部模块 | **①**（第三方与长驻用 MSP；第一方紧耦合用内部适配器） |
| D5 | 桌宠归属 | ① PENS 自营（壳 + stage Ability）② DIVA 自营 ③ 独立 app | **①** |
| D6 | ASR/TTS 归属 | ① PENS 定义 Service、引擎可外置（先接 DIVA 的引擎）② 各宿主各接 ③ 引擎搬进 PENS | **①**（引擎迁移另立） |
| D7 | 技能交付 | ① 三档按宿主能力（provider / MCP resources / 文件安装）② 只文件安装 ③ 只 MCP Skills | **①** |
| D8 | MCP 扩展采用节奏 | ① 先 4 工具 + tasks，skills/apps 二阶段 ② 全量追 ③ 不追 | **①** |
| D9 | MSP 协议 | ① 不扩 ② **分批扩**：E1 安全 → E2 任务 →（E3 流 / E4 资源按需）③ 一次全加 | **②**（§12） |
| D10 | 实现语言与仓库 | ① TS 单进程 core（`pens/packages/core`），与面板同栈 ② Go core ③ 内嵌进 DSH 插件 | **①**（v1 §17 已论证） |
| D11 | 首个 Ability | ① stage/桌宠 ② 游戏族 ③ Blender | **①**（现成 token HTTP + 产品面） |
| D12 | MSP 扩展批次 | ① E1 → E2，E3/E4 按需 ② E1/E2/E3/E4 一次全加 ③ 只加 E1 | **①**（先安全，再任务；流与资源看需求） |
| D13 | 扩展落点 | ① 改上游 spec（带 revision + 兼容声明）② 我们自己的 fork ③ 只在 dsh-msp 客户端私加 | **①**（若上游即我们维护；否则②，但语义要与上游对齐） |
| D14 | 音频是否跨 MSP | ① 不跨：DIVA 本机播放，MSP 只传显示时间轴（推荐）② 跨：走 E3 流 ③ 两边都做 | **①**（v0.2.0：舞台只显示，音频终端归 DIVA） |

「按推荐来」= D1① D2① D3① D4① D5① D6① D7① D8① D9② D10① D11① D12① D13① D14①。

**拍板前不写**：PENS core、MSP server、`dsh-pens` 插件、技能安装器、桌宠窗口改造。本轮只到报告与决策闸门。

---

## 10. 参考

**本仓**

- `docs/research/pens-design.md`（2026-11-11，4 工具/五族/壳；§0/§8/§10/§15.7/§16/§17）
- `docs/research/pen-two-channel-standard.md`（2026-11-19，进程边界/两渠道/MSP 候选）
- `docs/research/source-modularization-and-pens-msp.md`（2026-12-05，T1 / D1–D8）
- `desktop-shell/pens/docs/DECISIONS.md`（D-001…D-018，2026-11-27）、`docs/UI.md`
- `desktop-shell/main.cjs:456-490`（桌宠窗口现状）、`apps/stage-app/README.md`（舞台接口）
- `plugins/{asr,voice,capability-hub}`（组件 HTTP / 令牌 / 字节出口现状）
- `.artifacts/dsh-home/profiles/superagent-local/node_modules/dsh-msp/`（0.5.0，读码）
- `deepseek-harness/packages/mcp/mcp-client/README.md`（DSH MCP 能力与限制）

**外部（访问日 2026-12-12）**

- MCP 规范 2026-07-28：<https://modelcontextprotocol.io/specification/2026-07-28>
- Skills 扩展（Beta，SEP-2640 Final）：<https://modelcontextprotocol.io/extensions/skills/overview>、<https://modelcontextprotocol.io/seps/2640-skills-extension>
- MCP Apps（Stable）：<https://modelcontextprotocol.io/extensions/apps/overview>
- Tasks 扩展（Beta）：<https://modelcontextprotocol.io/extensions/tasks/overview>
- 扩展支持矩阵：<https://modelcontextprotocol.io/extensions/client-matrix>
- Anthropic 公告（2026-11-24，Skills over MCP public beta / Tasks / Elicitation GA）：<https://claude.com/resources/articles/skills-over-mcp-tasks-and-more>
- MSP 定位（neighbours, not sockets）：<https://modelsensingprotocol.github.io/msp-site/docs/why-not-mcp/>
- MSP 文档首页：<https://modelsensingprotocol.github.io/msp-site/docs/>

---

## 11. 未验证

1. **MCP Skills 扩展在 Codex / Claude Code 的实际可用性**：官方矩阵未勾，Claude 文章说 Claude/Claude Code 公测默认开——冲突未解。
2. **DSH 消费 PENS 的 skill provider**：`ctx.skills` 的 provider 契约已读，但「PENS 远程 provider」未实现、未测。
3. **PENS MSP 服务端工作量**：只有 `source-modularization` 的 3–5 天估算，未写一行。
4. **桌宠语音闭环**：ASR→TTS→口型的延迟、回声、预算都未测；pens 的 stage-app 还是旧快照。
5. **MCP Apps 在 DSH 的渲染**：DSH 无实现，未测。
6. **MCP 客户端在 Claude Code 的 tasks/扩展表现**：只读文档，未连。
7. **MSP 多节点真实行为**（租约过期、MANIFEST_UPDATE、同 id 冲突）：本机 `~/.msp/nodes` 不存在，全部读码结论。
8. **技能四根去重**：`~/.agents/skills` 由外部安装器写入，本仓无代码，未核对其与 `$DSH_HOME/skills` 的重名策略。

---

## 12. 2026-12-12 修订：MSP 由我们维护（扩展清单）

主人 2026-12-12：「MSP 协议我们在维护，所以的话想要什么我们可以加。」
这一句推翻了 v0.1.0 的 D9 前提（原推荐「不扩协议」）。修订后的原则是：**可以加，但只加传输级原语；能力语义仍归 PENS。** 理由：MSP 是给所有本地应用用的公共层，加进去的每一笔都要被第三方应用承担；PENS 是产品层，变化成本低。**能加 ≠ 该加。**

### 12.1 协议已有的扩展槽

- 帧恒 8 个顶层字段（`type/source/pattern/target/path/reqid/payload/timestamp`）+ 4 字节大端长度 + UTF-8 JSON；未知 `type` 当前客户端静默忽略（`dsh-msp/lib/msp.js`，读码）→ 新帧类型可向后兼容。
- manifest 已有 `patterns` 与 `patternMetadata` 扩展槽，且 `msp/a2a` 已在用 → **用「声明 pattern」的方式加能力，而不是改 8 字段**。
- 协议有 revision（当前 `2026-10-10`）与版本化文档；新能力应以新 revision + capability 声明落地。

### 12.2 应该加的（按优先级）

**E1 安全：认证 + 授权 + 审计钩子（P0，必加）**

- 形状：`HELLO` 可选 `payload.auth = {scheme:'token', token}`；声明文件只写 `auth_required:true` 与 `token_ref`（**不落明文**）；manifest 加 `auth: {mode:'none'|'token', grants[]}`；每个 tool 增加 `actionClass: observe|input|save|settings|network`；错误帧补 `unauthenticated` / `denied`。
- 兼容：`mode:'none'` 保底（本机开发）；用 `patterns:["msp/auth"]` 协商；旧客户端连新节点按 `none` 处理（节点可拒绝写类动作）。
- 解锁：桌宠/语音的写操作可以安全走 MSP；**K2 可关闭**；授权判定仍可交给 PENS（协议只传凭据与 class，策略在应用层）。

**E2 长任务正式化（P1，必加）**

- 规格里已有 `msp/task` 词表，但 `dsh-msp` 是启发式（句柄正则 + 信号词法 + 轮询）。补显式帧：`task_start` / `task_state` / `task_cancel` / `input_required`；payload `{task_id, state, progress, result?, artifacts:[{path,sha256}], input?}`；状态与 MCP Tasks 五态对齐（`working/input_required/completed/failed/cancelled`）。
- 兼容：`patterns:["msp/task"]`；旧客户端回退到 `tool_call` + 轮询。
- 解锁：PENS 的 `job` 与 MSP task 一一对应；舞台表演、下载、渲染不再靠猜。

**E3 流式/二进制分帧（P2，可延后；音频路径已不需要）**

- 形状：`patterns:["msp/stream"]`；`stream_open` / `stream_data` / `stream_end` / `stream_cancel`；4 字节长度 + 小 JSON 头 + 二进制体（chunk 上限、`seq`、`eof`）。
- 何时加：只有确定要接**第三方**媒体节点（音频/视频/屏幕帧）时。2026-12-12 的音频方案（[`pens-audio-bus-msp.md`](pens-audio-bus-msp.md) v0.2.0）把音频终端留在 DIVA、MSP 只传显示时间轴，**本线不需要 E3**。
- 解锁：第三方媒体流；当前没有需求，先不做。

**E4 资源/技能清单（P2，可延后）**

- manifest 的 `resources`/`prompts` 字段当前从不被消费；补 `resources[]`（uri/mime/size/sha256）与 `skills[]`（name/description/entry/files[{path,sha256}]）；请求 `resource_list` / `resource_read`；只服务**内容**，不做安装。
- 何时加：需要本地 agent 客户端（如 dsh-msp）不经 PENS 插件就能取技能内容时。跨宿主已有 MCP Skills 扩展、其余宿主有文件安装，**这是第三条路，不是必须**。

**E5 信号订阅与 payload schema（P2，可延后）**

- manifest `signals[]` 加 `payloadSchema`、`direction`；加 `subscribe`/`unsubscribe`，减少全量广播。
- 解锁：桌宠触摸/注意力事件只发给关心它的客户端；ASR 的 partial transcript 不再广播给所有人。

### 12.3 明确不加的

| 不加 | 理由 |
| --- | --- |
| UI / 渲染 / 像素 / 窗口原语 | 渲染归宿主；协议最多声明「有这个面」，不画 |
| 技能安装 / 版本 / 回滚 | 协议服务内容；账本在 PENS/客户端 |
| 人格 / 记忆 / agent loop | 红线（PENS D-004） |
| 中心 broker / 注册表服务 | 破坏 mesh 的无中心属性；发现继续用租约目录 |
| 每应用的动作集 | 会让工具面爆炸；PENS 的 4 工具是收敛点 |

### 12.4 对 PENS 方案的影响

- **D2 不变**：MSP 仍是本机传输（presence/push/长连），不是产品面。
- **D9 改为分批扩**：E1 → E2 →（E3/E4 按需）；新增 D12–D14。
- **P0 加 E1 规格**（认证/授权/actionClass 的线格式与兼容模式）；**P1 加 E1 落地 + E2**；E3/E4 由第三方媒体/技能需求触发。
- **「PENS 单口」不变**：扩展让管子更能干，不改变「agent 只看到 PENS」。
- **音频终端归 DIVA（2026-12-12，v0.2.0）**：麦克风、扬声器、ASR/TTS 引擎都在 DIVA；PENS 只做显示面，MSP 只传显示事件与口型时间轴。E3 不再为音频服务，见 [`pens-audio-bus-msp.md`](pens-audio-bus-msp.md)。
- **扩展不解决的三件事**：Codex/Claude 不会因此说 MSP（仍要 MCP 面）；桌宠窗口仍要 PENS 壳；技能安装仍归 PENS 账本。

### 12.5 维护形态（新增决策）

- **D13** 扩展落点：改上游 spec（带 revision + 兼容声明）/ 我们自己的 fork / 只在 dsh-msp 客户端私加。推荐「上游即我们维护 → 改上游」，否则 fork 但语义与上游对齐。
- 无论哪种：**旧 `none` 模式必须保留**，否则存量节点与第三方应用会被一次升级打断。
- 版本策略：新增 pattern 即新增能力，`manifest.patterns` 声明；不在旧 pattern 上改语义（避免同版本两种解释）。

