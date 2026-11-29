# PEN 渠道分界：内部服务注入 / 外部 MCP / MSP 候选第三渠道

- 状态：调研记录（**纯文档，未改代码、未装依赖**）
- 日期：2026-11-19 (Asia/Shanghai)
- 前置：[`pens-design.md`](pens-design.md)（4 恒定工具 + 五族适配器）、[`pens-preresearch-insights.md`](pens-preresearch-insights.md)、[`workbench-landscape.md`](workbench-landscape.md) §10
- 触发：主人 2026-11-19 的连续四条判断——
  1. 「mcp 又太臃肿，本来 mcp 是为了让外部接内部的，实际上这玩意完全可以走内部」；
  2. 「pens 两套规范，在 dsh 内部的话可以走内部工具定义，外部才看 mcp」；
  3. 「mcp 接到某个中间件，然后再接原生 dsh 工具定义？」；
  4. 「分两部分走。一部分，内部的，用于 dsh 插件和宿主通信（多一层组织管理）。第二部分，外部的，可能以后要接打游戏能力之类的」。
- 追加：2026-11-19 下午，主人给出 MSP（Model Sensing Protocol）并判断「pens 提供原生支持」。
  核实后记为**候选第三渠道**（§5），不写成「已支持」——理由见该节。
- 性质：**对既有设计的修正**，不是新设计。本文只回答「哪条渠道、为什么、边界在哪、证据是什么」。

---

## 0. 结论（先看这 7 条）

1. **渠道的分界是进程边界，不是「内部 / 外部」这种方位词。** MCP 的成本来自**跨进程**（能力协商、传输、schema 双重表述、生命周期握手），不来自「面向外部」。同进程的能力走内部工具定义，跨进程的走 MCP。依据：`dsh-mcp-client` 的真实实现与 `pens-design.md` §15.4 的原始理由（三家宿主必须跨进程）——首发只接 DSH 时那条理由不成立。

2. **「MCP → 中间件 → 原生工具定义」在 DSH 里已经存在，不需要新写。** `packages/mcp/mcp-client/src/tools.ts:177` 就是 `ctx.tools.register(definition)`；README 原文「its tools use names such as `mcp__github__create_issue`」。所以这条路是**配置**，不是实现。

3. **但经 MCP 桥接拿不到呈现层。** `tools.ts` 里没有 `presentCall` / `presentResult` / `presentationMeta`（实测 grep 为空）。MCP 工具在对话里只能是一段文本，画不出卡片。这是内部渠道不可替代的唯一理由，也是「复杂小组件必须走内部」的硬依据。

4. **内部渠道的组织层有现成模板，不必发明。** `plugins/capability-hub/src/index.mjs:25` 的 `ctx.provide('capabilityHub', { speak, status })` + `plugins/voice/src/index.mjs:30` 的 `ctx.inject(['capabilityHub'], …)` 就是「注册表 + 目录 + 策略」的形状，且**提供方卸载时消费方自动置空**。

5. **PENS 原来那套状态机在内部渠道上是多余的。** DSH 自带 `packages/jobs`（作业：注册 / 等待 / 读取 / 取消，归属发起它的 agent session）与 `packages/schedule`（时钟：定时投递，跨重启存活）。租约可退化为 `ScopeKey` + `restrict`，时钟退化为 `schedule`，作业退化为 `jobs`。**内部不需要再建一套**，这正是「不能复杂化」的落点。

6. **两套规范必须共用一份能力描述。** 否则就是两套语义漂移。渠道只决定**怎么装载**，不决定**能力是什么**。

7. **MSP 是候选第三渠道，不是「PENS 原生支持」。** 它的**形状**（mesh + 租约 + push + task 语义）比 MCP 更适合 PENS，且已经占住了 PENS 原稿自称是空白的那个位置（`pens-preresearch-insights.md` I-5「生态里没人做过租约过期与抢占」）。但它的**现状**是 alpha、参考实现没有任何认证/授权代码、官网宣称的 DSH 适配器仓库 404。所以：**借它的语义，不把它当依赖。** 详见 §5。

---

## 1. 渠道分界：为什么是进程边界

### 1.1 MCP 到底为什么贵

| 成本项 | 同进程 | 跨进程（MCP） |
| --- | --- | --- |
| 调用 | 一次函数调用 | 序列化 → 传输 → 反序列化 |
| 定义同步 | 注册即有 | `tools/list` 拉取 + 代际交换 |
| 生命周期 | `ctx.inject` 条件满足即挂 | 连接建立 + 能力协商 + 探活进程 |
| 失败语义 | 抛异常 | 连接断开 / 超时 / 部分失败 |

`dsh-mcp-client` 用两阶段交换（fetch 后 swap）来保证「要么全代、要么没有」，这段复杂度是**为跨进程付的**。同进程不需要它。

### 1.2 反过来说，内部也不是白拿

内部渠道要求 PEN 拥有一个 **DSH 插件外壳**，而外壳绑定 DSH 的 `tools` 服务签名。DSH 当前是 `0.2.2-rc.3`，签名仍会变。所以：

| | 内部渠道 | 外部渠道（MCP） |
| --- | --- | --- |
| 能力面 | 最宽（工具 + 呈现 + 作用域 + 条件启用） | 窄（工具 + 文本结果） |
| 升级抗性 | 绑 DSH 版本 | 协议稳定 |
| 跨宿主 | 不能 | 能（Codex / Claude / pi） |

**内部这条更快更强，代价是绑宿主。** 这与「首发只接 DSH」是自洽的取舍，不是缺陷。

---

## 2. 第一部分：内部渠道（DSH 插件 ↔ 宿主）

### 2.1 三个现成机制，各管一件事

| 机制 | 解决什么 | 真实位置 |
| --- | --- | --- |
| `ctx.provide(key, value)` / `ctx.inject([key], cb)` | **服务**：插件之间、插件与宿主之间的内部通信与组织层 | `capability-hub` / `voice` |
| `ctx.tools.register(definition, options?)` | **能力面**：模型可调用的工具，返回精确 disposer | `see-now` / `mcp-client` |
| `ctx.slots.register(...)` | **呈现面**：把 UI 挂到宿主槽位 | `dsh-widgets` / `dsh-daily` |

三者是**正交**的：一个插件可以只提供（provide）不注册工具，也可以注册工具但不提供。PEN 内部渠道通常三样都要。

### 2.2 组织层该长什么样（照 `capability-hub`）

```js
// 提供方：组织层只做登记、查找、裁决；真正的能力在适配器里
export function apply(ctx) {
  const registry = createRegistry({ file: … })   // 装了什么
  const catalog  = createCatalog(ctx)            // 每个能力的描述
  const invoke   = createInvoke({ registry, ctx })  // 唯一执行入口

  ctx.provide('pen', { catalog, invoke, status })
}
```

```js
// 消费方：等组织层就绪才挂，组织层卸载时自动置空
ctx.inject(['pen'], child => {
  pen = child.pen ?? undefined
  return () => { pen = undefined }
})
```

`capability-hub` 源码注释里的这句是最有力的依据，它论证的正是「内部不走 HTTP」：

> 同进程的插件走这里，不走 HTTP：服务端请求没有浏览器会话，打自己的 HTTP 面必然被会话校验拒掉。HTTP 面留给面板与调试，两边共用同一份实现。

### 2.3 内部渠道白拿的四个能力

这些是**同进程独有**的，外部渠道给不了，文档里必须如实写，不能假装两条渠道等价：

| 能力 | 怎么来的 | 外部渠道 |
| --- | --- | --- |
| **卡片呈现** | `ToolDefinition.presentCall/presentResult` → `ToolCallView` / `ToolResultView` | ❌ 只有 `ContentBlock[]` |
| **按 agent 裁剪** | `ScopeKey` + `ctx.tools.restrict({ allow, deny })` | ❌ |
| **条件启用** | `register(def, { when: ctx => … })` 按步判定 | ❌ |
| **惰性定义** | `deferLoading: true`（省每轮 token） | ❌ |

### 2.4 内部渠道不用重建 PENS 那套状态机

`pens-design.md` 的租约 / 作业 / 时钟是为了**跨进程裁决**。同进程里 DSH 已经给了等价物：

| PENS 概念 | 内部退化为 | 证据 |
| --- | --- | --- |
| 租约（谁在用、独占还是旁观） | `ScopeKey`（agent 作用域）+ `restrict`（可见性） | `tools` 服务签名 |
| 作业（长动作 + 进度 + 取消） | `packages/jobs`：注册 / 等待 / 读取 / 取消，归属发起它的 session | jobs README |
| 时钟（实时 vs 回合制） | `packages/schedule`：定时投递、跨重启存活 | schedule README |
| 权限四级 | `restrict` + `ctx.guard`（单调拒绝） | `tools` 服务签名 |
| 错误码 | 工具异常 + `ToolErrorInfo { name, code, reason }` | `ToolDefinition` |

**结论：内部渠道不再需要 PENS 的状态机。** 保留 `catalog`（有哪些能力）与 `invoke`（唯一执行入口）两个概念即可。

---

## 3. 第二部分：外部渠道（跨进程 / 跨宿主）

### 3.1 它已经实现好了

`dsh-mcp-client` 的 `syncTools()` 做的就是「MCP → 中间件 → 原生工具定义」：

```ts
for (const [publicName, definition] of definitions) {
  disposers.set(publicName, ctx.tools.register(definition))
}
```

- 工具名带命名空间：`mcp__<serverName>__<tool>`；
- 两阶段交换：先 `tools/list` 构建完整下一代，成功后才 dispose 旧的；
- 冲突回滚：注册失败时整代回滚，「either the full generation or none of it」。

**所以主人第 3 条判断（「mcp 接到某个中间件，再接原生工具定义」）不是要设计的东西，是要配置的东西。**

### 3.2 外部渠道的真实适用范围

按 `pens-design.md` 的五族适配器，判断标准是**它跑在哪**，不是它接的是什么：

| 族 | 跑在哪 | 渠道 |
| --- | --- | --- |
| A 模拟器（libretro） | 独立进程 / FFI | **外部**（或 FFI 进 core，看实现） |
| B 浏览器（CDP） | 独立浏览器进程 | **外部** |
| C Mod 框架 | 游戏进程内 | **外部** |
| D UIA / 控件树 | 独立进程 | **外部** |
| E 像素底座 | 独立进程 | **外部** |

也就是说：**「打游戏」这类能力天然全部落在外部渠道**。这与主人的判断一致（「外部可能以后要接打游戏能力」）。

### 3.3 外部渠道的确定缺口

`packages/mcp/mcp-client/src/tools.ts` 里 **没有** `presentCall` / `presentResult` / `presentationMeta`（实测 grep 为空）。后果：

- 外部能力的工具结果只能进对话，**进不了小组件、进不了卡片**；
- 如果某个能力既要在游戏里跑、又要在小组件上显示，它必须**拆成两半**：能力在外部，显示走内部（或用内部渠道做个薄壳转发）。

### 3.4 外部渠道的一个故障爆炸半径

`mcp-client` 的冲突处理是**整代回滚**：

> A conflict on an `mcp__<serverName>__`-qualified name means a foreign registration occupies this server's namespace. Roll back so the model sees either the full generation or none of it.

对照内部渠道：每个工具一个独立 disposer，**可以只失败一个**。所以：**别把几十个能力塞进一个 MCP server**，否则一次命名冲突会全灭。PENS 的「4 个恒定工具」设计在这里反而是优点。

---

## 4. 一份描述，两个渠道

### 4.1 形状

```js
// 能力描述：纯数据，与渠道无关
{
  id: 'pomodoro',
  title: '番茄钟',
  actions: [
    { name: 'start', args: { minutes: 'int' }, permission: 'input' },
    { name: 'stop',  args: {}, permission: 'input' },
  ],
  observe: ['remaining', 'running'],       // 可观测字段
  events: ['focus-finished'],              // 能往外发的事件
  surfaces: ['widget', 'tool'],            // 想在哪些面出现
}
```

- **内部**：`toToolDefinition(capability)` → `ctx.tools.register(...)`，`surfaces` 里的 `widget` 也一并满足（同一进程能画卡）。
- **外部**：`pen-mcp-server` 把同一份描述翻译成 MCP tools，宿主侧 `dsh-mcp-client` 自动变回 `ToolDefinition`；`surfaces` 里的 `widget` **降级为不可用**，必须显式报「这个面在外部渠道不支持」，不能静默省略。

### 4.2 一条硬规则（来自旧仓 bundle 契约）

旧仓 `VIVY-CONTENT-BUNDLES.md` §1.2：

> a build must reject any declared kind it cannot interpret; **it must never report a partially understood bundle as fully active**

对应到本文：**声明了 `surfaces: ['widget']` 而渠道给不了 widget，是拒绝装载，不是降级装载。** 这条比「尽量跑起来」更重要——半懂的东西当全懂用，是最坏的一种失败。

### 4.3 与 `pens-design.md` 的关系

| 原稿内容 | 本记录的处理 |
| --- | --- |
| 4 恒定工具（catalog/attach/observe/act） | **外部渠道保留**（跨进程需要租约与作业）；内部渠道不需要 |
| 五族适配器（A–E） | 保留，但归到外部渠道 |
| D0–D3 深度分级 | 保留，与渠道无关（是能力属性） |
| 观察压缩 / delta | 保留，与渠道无关 |
| 租约 / 权限四级 / 6 错误码 | 外部保留；内部退化为 `ScopeKey` / `restrict` / `guard` / `ToolErrorInfo` |
| 时间模型（实时 vs 回合制） | 内部退化为 `schedule`；外部保留 PENS 时钟 |
| 桌面壳（§16） | 未受影响，是第三个客户端 |
| 「传输用 MCP」（结论 7） | **修正为**：跨进程用 MCP，同进程用内部工具定义 |

---

## 5. MSP：候选第三渠道（2026-11-19 追加）

主人 2026-11-19 给出两个链接并判断「pens 提供原生支持」：
[官方站](https://modelsensingprotocol.github.io/msp-site/)、
[GitHub 组织](https://github.com/ModelSensingProtocol)。
本节记录核实结果。**结论：形状对，现状不能依赖。**

### 5.1 它是什么（读规格原文，不是读官网宣传）

| 项 | 值 | 来源 |
| --- | --- | --- |
| 线格式 | JSON，**8 个固定顶层字段** + 4 字节大端长度前缀 | `docs-site/spec/base-protocol.md` |
| 发现 | 节点写 `~/.msp/nodes/<node_id>.json`（端点 + `timestamp`），**不注册任何中心** | `spec/discovery.md`、`docs/leases.md` |
| 租约 | 每 **10s** 续写 `timestamp`；`now - timestamp > 30s` 视为过期；每 **30s** 轮询兜底 → **崩溃节点最多 60s 消失** | `docs/leases.md` |
| 连接 | 长连 TCP，握手交换 `manifest`；PING **15s**，**45s** 无响应判失联 | `docs/architecture.md` |
| 信号 | 广播、**不保留**（没人听就没了），支持 `*` / `**` 通配 | 同上 |
| 节点 id | `^[a-z0-9_-]+$`；两节点互相发现时按 id 字典序决定谁出站 | 同上 |
| 预设 | `LOCAL_TOOL` / `FULL_PEER` / `LOCAL_AI` / `CLOUD_SERVICE` / `OBSERVER` / `MANUAL_PEER` | 同上 |
| 协议版本 | `2026-10-10`（最新） | 规格页头 |

### 5.2 为什么它的形状比 MCP 更适合 PENS

它的定位文档（`docs-site/docs/why-not-mcp.md`）把理由写得比 PENS 原稿更清楚，而且**正好对应主人上一轮说的「MCP 太臃肿」**：

| MCP | MSP |
| --- | --- |
| hub-and-spoke，模型是中心 | mesh，节点是对等体 |
| 拉取为主 | 拉取 **+ 推送** |
| 在场 = 配置文件里的一行 | 在场 = 一个**能读的租约** |
| 一次调用、一个会话 | 长连 + 心跳 + 多轮/task 语义 |
| 应用之间必须经过模型 | 应用之间直连 |

它指出的两处 MCP 硬伤，**PENS 原稿一处都没解决**：

1. **stdio 把生命周期搞反了**：agent spawn 进程 → 会话结束 → 能力跟着死；而「邻居」要求能力跟着**软件**活。
2. **Streamable HTTP 解决了生命周期，但把发现问题丢回用户**：「还得有人告诉你 `http://127.0.0.1:8721/mcp` 在哪」。
   > 不管 MCP 用什么传输，缺的都是同一个东西：**一个会自己出现和消失的稳定寻址层**。

### 5.3 它已经占住了 PENS 原稿自称的「空白」

`pens-preresearch-insights.md` 的 I-5 原文：

> **生态里没人做过租约过期与抢占**：DSH 有 owner 围栏但无 TTL，Grok 无租约，Alife 的占用标记连 owner 都没有。PENS 的差异化就在这八字段，**这是空白，不是抄写**。

**这条判断现在过时了。** MSP 的租约（文件声明 + 心跳续租 + 过期判定 + 轮询兜底）与 `msp/task` 六状态机（`submitted` / `working` / `input-required` / `completed` / `failed` / `cancelled`，含制品与观察者广播，规格标注 **✅ Implemented**）占的正是这块。

### 5.4 三处不能直接依赖（这是写下来的主要理由）

| 问题 | 证据 | 后果 |
| --- | --- | --- |
| **官网宣称的 DSH 适配器不存在** | 官网 Implementations 列 `github.com/hxh230802/dsh-msp`；实测 `HTTP 404`、API `404` | 不能引用它作为「DSH 已能接 MSP」的证据 |
| **参考实现没有任何认证/授权** | `spec/security.md` §1.1 原文：**「no authentication or authorization code at all, and a successful connection is treated as a trusted peer」**；`grants` 权限表 🔵 planned | 本机同用户够用；**一旦开工具面接游戏/Blender，「任意本地进程都能调那个 tool」**。PENS 的权限四级不是多余的 |
| **要求应用自己改造** | 租约模型的前提是「应用自己跑 server、自己写声明、自己续租」 | libretro / Stellaris / 存量桌面应用**不会**给你写 `~/.msp/nodes/`。PENS 五族适配器面对的正是「不愿改造的存量」，这部分 MSP 帮不上 |

另外两条实现层面的诚实记录：

- **`fallback_to` 与 `conflicts_with` 是死字段**：规格原文「`fallback_to` is only declared and is read by no code anywhere in the repository, so **no automatic fallback happens today**」。引入时不能假设降级会自动生效。
- **生态极早期**：`msp-py` 在 PyPI 只有 `0.1.0a1` / `0.1.0a2`（alpha）；`msp-ts` 零依赖、MIT、`stargazers_count: 0`、最后提交 `2026-10-28`。

### 5.5 因此这条渠道怎么记

```
            PENS 的能力描述（一份）
                     │
     ┌───────────────┼───────────────┬──────────────────┐
  内部渠道         MSP 渠道         MCP 渠道
 (DSH 同进程)    (对等节点)      (跨进程通用)
 卡片/作用域/     长任务+推送+     存量 MCP server
 零开销          邻居发现
```

- **MSP 是渠道，不是基底。** 「PENS 原生支持 MSP」这个说法要等 MSP 自己的认证落地、且有一个真的 DSH 适配器之后才能用。
- **该借的是语义，不是依赖。** 可借三样：① 租约的「续租判活」比 PENS 的 TTL 更省（无需中心）；② `msp/task` 六状态机可以修正 PENS 的作业模型（PENS 原稿的 job 只有 id/progress/cancel，没有 `input-required`）；③ **push 信号**是 PENS 原稿「观察压缩」一直缺的那一半。
- **不要照抄的**：文件式声明（`~/.msp/nodes/` 会让「盘上死文件」与「还活着」永远混淆——它自己的文档也承认这点）、以及「信任边界=可达范围」这个默认。

### 5.6 升级成依赖的三个前提

写清楚，避免以后拍脑袋：

1. MSP 的安全模型从 🔵 planned 变为 ✅（至少 `grants` 可执行）；
2. 出现一个**真实存在**的 DSH 适配器（不是 404 的那个链接），或我们自己写一个并验证；
3. `msp-ts` 至少有一个非零使用量的下游，或我们自己在 `dsh-widgets` / `capability-hub` 这类插件上跑通一次端到端。

三条满足之前，MSP 只出现在本节，不进 profile、不进依赖、不进 bundle 声明。

---

## 6. 没解决的问题（如实列出）

1. **同一份描述的两个渲染器要一起维护。** `toToolDefinition()` 与 `pen-mcp-server` 的 schema 转换是两处代码，字段漂移是现实风险。原稿 §17.3 提过「zod 单一来源」，这里需要同一个做法。
2. **内部渠道的「组织层」边界没定。** `capability-hub` 用 `ctx.provide` 暴露一个对象；PEN 要不要也走 `provide`、还是直接用 `ctx.tools.register` 就够，取决于「是否需要跨插件查找能力」。若只是注册工具，`register` 就够，`provide` 是给别的插件调用的。
3. **小组件作为「面」的归属没定。** 它现在是一个独立插件（`dsh-widgets`）读目录；如果 PEN 要驱动它，需要一条 `provide` 通道，而不是继续让小组件自己读文件。
4. **跨宿主场景下内部渠道直接消失。** 一旦要接 Codex / Claude / pi，只有外部渠道存在；那时「复杂小组件」这类内部能力对其它宿主不可用。这是取舍，不是 bug，但必须写进契约。
5. **`mcp-client` 的整代回滚对「能力包」不友好。** 一个包里的能力是否该共享一个 MCP server 命名空间，还是每个能力一个，没定。

---

## 7. 证据索引

| 结论 | 证据位置 |
| --- | --- |
| MCP 工具被注册成原生工具 | `deepseek-harness/packages/mcp/mcp-client/src/tools.ts:177` |
| 工具名带命名空间 | `packages/mcp/mcp-client/README.md` Summary |
| 两阶段交换 + 整代回滚 | `tools.ts` `syncTools()` 注释 |
| MCP 工具无卡片呈现 | `grep presentCall packages/mcp/mcp-client/src/tools.ts` → 空 |
| 内部服务注入 | `plugins/capability-hub/src/index.mjs:25`、`plugins/voice/src/index.mjs:30` |
| 内部工具注册 | `plugins/dsh-see-now/src/index.js:1660`、`tools` 服务签名 |
| 作业 / 时钟由 DSH 提供 | `packages/jobs/README.md`、`packages/schedule/README.md` |
| bundle 拒绝半懂 | `.workspace` 外：`agent-vivy-archive-` `docs/architecture/VIVY-CONTENT-BUNDLES.md` §1.2 |
| MCP 成本来自跨进程 | `pens-design.md` §15.4（PENS 必须常驻，因三家宿主有沙箱） |
| MSP 租约参数（10/30/30/60s） | `msp-site` `docs-site/docs/leases.md` |
| MSP 线格式（8 字段 + 4 字节长度） | `msp-site` `docs-site/spec/base-protocol.md` |
| MSP `msp/task` 六状态机 ✅ Implemented | `msp-site` `docs-site/spec/patterns/task.md` |
| MSP 参考实现无认证/授权 | `msp-site` `docs-site/spec/security.md` §1.1 |
| MSP 定位论证（stdio 生命周期 / 寻址层缺失） | `msp-site` `docs-site/docs/why-not-mcp.md` |
| DSH 适配器 404 | `https://github.com/hxh230802/dsh-msp` → 404；API 同 |
| msp-py 版本 | PyPI `msp-py` `0.1.0a2`（仅 a1/a2） |
| msp-ts 冷度 | GitHub API `stargazers_count: 0`，`pushed_at: 2026-10-28` |
