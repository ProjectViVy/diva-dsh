# 进化审批面板（Evolution Approval）设计

> **状态：已实现 v0.1.0（2026-12-02），待重启 + 真机验收。** 实现见 §10。
> 上一版"冻结"由主人 2026-12-02「我批准加这个新功能」解除；白日梦与审批面板一起解冻。
>
> 2026-12-02 定稿。
> 相关：[AutoDream 频率分析](autodream-cadence.md) · [Dream 执行器](dream-executor.md) · [AutoDream 与手动 refine](autodream.md)
> 决策来源：主人 2026-12-02「对话、轨迹、上下文、编队右侧加一个『进化审批』；人格面板是全局，
> 编队右侧是单会话；没人批的提案允许被新材料取代」。

## 1. 为什么先做它

整条进化链现在卡在**审批**，不是产出：候选散在两个二级页面（技能在「进化 → 审批」，人格在
「人格 → 提案」），而 `$DSH_HOME/harness/skill-owner/` 至今是空目录 —— 链路从未有一次真实批准。
白日梦上线后候选会变成常流水，藏在二级页面就等于没人批。

所以本面板的目标只有一个：**把"去某个管理页找待批项"降级成"顺手看一眼"**，把审批延迟压到分钟级。

## 2. 三个挂载点，两种作用域

| 挂载点 | 位置 | scope | 覆盖类型 |
| --- | --- | --- | --- |
| 会话标签页「进化审批」 | 对话视图 tab 栏，编队右侧（`conversation.view`, `id: 'evolution'`, `order: 40`） | `session:<当前会话>` | 技能、记忆（**只读展示人格**） |
| 人格面板「进化提案」 | `dsh-laputa` 人格页现有 tab | `global` | 人格 + 技能 + 记忆（全部） |
| 进化面板「审批」 | `dsh-evolution` 现有页 | `global` | 同上，复用同一组件 |

三个挂载点**吃同一份数据、调同一套写接口**，不各写一套列表。

## 3. `scope` 语义（最容易做错的一处）

提案没有"属于哪个会话"这个属性，它有两个候选锚：

| 锚 | 含义 | 能否用于会话过滤 |
| --- | --- | --- |
| `ticket_id` → Dream request 的 `sessionId` | **谁触发的** | ❌ 自动 AutoDream 是 `crossSession: true`，该字段为空 |
| 证据引用 `refs[].sessionId` | **证据来自哪些会话** | ✅ 唯一可用 |

**规则：会话 tab 显示"证据引用了本会话"的提案。**

- 白日梦（单会话窗口）→ 天然只落在触发它的那个会话 tab。
- AutoDream（跨会话）→ 一条候选的证据可能横跨多个会话，于是它**同时出现在这些会话的 tab 里**。
  卡片必须写「证据来自本会话 12 条 / 共 47 条」，不能说成"本会话专属"。
- 在 A 会话批准，B 会话里的同一条立刻显示「已批准（在 A 会话）」而不是消失 —— **状态跨 tab 同步，
  不是三份独立数据**。
- **人格提案不参与会话归因。** 它全局、一次完整替换，且执行者必须是人看着 diff 做决定；
  Laputa 目前也只存 `evidenceIds`（纯 id，不带 `sessionId`），强行归属要么编造要么回查 journal。
  会话 tab 里人格只以"全局还有 N 条人格提案"一句带过。

可用性：技能候选的 `evidenceRefs` 由 `SkillOwner.compactRefs()` 保留 `sessionId`（最多 20 条，
`skill-owner.ts:167`），够用；记忆提案用 DV-MEM-003 的会话锚点（`provenance.externalId` 的
`session:` 前缀）归因，取不到就按全局处理，不猜。

## 4. 聚合接口：读聚合，写分域

新增**只读**聚合接口，挂在 `dsh-evolution`：

```
GET /dsh-evolution/api/approvals?scope=global
GET /dsh-evolution/api/approvals?scope=session:<sessionId>
```

服务端 fan-out 三个 owner，聚合成统一形状。三个来源与现有接口：

| 类型 | 来源 | 现有读接口 | 现有写接口 |
| --- | --- | --- | --- |
| 技能 | `SkillOwner`（`$DSH_HOME/harness/skill-owner`） | `/dsh-continual-harness/api/panel/pending` | `/panel/decide`（需 `expectedBundleDigest` + `confirm: true`） |
| 人格 | `dsh-laputa` 候选目录 | `/dsh-laputa/api/candidates` | `/candidate/decide`（需 `candidateDigest` + `confirm: true`） |
| 记忆 | `pending-pins.json` | `/dsh-memory/api/actmem/proposals` | `/actmem/decide-pin` |

**写路径一律不动**：批准/拒绝仍然打到各自 owner 的原接口，继续满足它们已有的同源校验、
`connection.requestRejection()` 会话校验、摘要绑定与"一次批准只能发布一次"。
聚合接口只读，不新增任何写入口 —— 否则就是第三条发布路径。

聚合接口必须复用 `dsh-evolution/src/http.mjs` 现有的 `allowedHost` / origin / connection 三重检查，
不能被当成一个"方便的内网接口"。

### 降级语义（一个域不能拖垮另一个域）

`dsh-evolution` 的 README 明确要求 Evolution 坏了不能带走别的域，聚合接口必须同样：

- 任何一个 owner 取不到（超时 / 502 / 未挂载）→ 该类型返回 `{ok: false, code, hint}` 的分片，
  其余照常返回，HTTP 仍是 200；
- 响应里带 `partial: true` 与 `failed: ["laputa"]`，UI 在该分组显示"这项暂时取不到（原因）"，
  **不整页报错**；
- 单源超时上限 2 秒（本机 loopback，正常都是毫秒级）；三个源并行取，不串行。

### `source` 枚举从哪来

| 值 | 来源 |
| --- | --- |
| `daydream` | 白日梦窗口产出的候选（`requestId` 以 `daydream_` 开头） |
| `autodream` | Dream 会话产出的候选（`requestId` 以 `dream_` 开头） |
| `manual` | 用户点「手动精炼」或 `harness_refine` 产生的请求 |
| `model` | 记忆卡里模型自己调 `propose_pin` 提出的常驻项（没有 Dream 请求） |

推断规则只有一条：**看 `requestId` 前缀**，取不到就退到 `manual`，不要猜。

### 统一条目形状

```json
{
  "id": "skill:1f2a…|persona:9c3d…|memory:rec_…",
  "kind": "skill | persona | memory",
  "source": "daydream | autodream | manual | model",
  "target": "diva-dream 技能 | IDENTITY.MD | 记忆卡条目标题",
  "summary": "一句话理由",
  "diff": { "added": 12, "removed": 3, "files": ["SKILL.md"] },
  "evidence": { "total": 47, "inThisSession": 12, "sessions": 5 },
  "digest": "审批时要原样回传的摘要（bundleDigest / candidateDigest / recordDigest）",
  "requestId": "dream_…|null",
  "stagedAt": "2026-12-02T01:20:00.000Z",
  "stale": false,
  "status": "pending | staged | superseded | approved | rejected",
  "supersededBy": "skill:…|null"
}
```

`digest` 是整个设计的关键字段：前端把它和列表一起拿到，批准时原样回传，服务端比对不一致就拒绝。
这就是防"看着 A 版批了 B 版"的 TOCTOU 闸门（harness 与 laputa 的写接口本来就要这个参数）。

**记忆类条目只有一种形态**：`propose_pin` 的常驻提案（`pending-pins.json`）。
记忆的日常写入与遗忘由会话模型通过现有四个工具直接完成、不进审批队列——所以面板不会
显示"某条记忆被改写"，这不算漏，是边界（见 [autodream-cadence.md](autodream-cadence.md) §4·记忆边界）。
若将来 ActMem 长出"整理提案"，再按同一形状加一种 `kind`，不要偷偷复用 `memory`。

## 5. 状态机：取代（supersede），不是覆盖（overwrite）

主人原话是"没人批的提案可以被新材料覆盖"。实现上必须是 **supersede**：

| 场景 | 行为 |
| --- | --- |
| 同目标（同 `skillId` / 同人格文件集）已有未决提案，新材料到来 | 旧提案 → `superseded` 并写 `supersededBy`；新提案入队 |
| 面板展示 | 新卡片注明「取代了 3 小时前那条」，可展开看旧版；旧版**不删除**，进「已处置」 |
| 已批准 / 已拒绝 | 永不改判；要改只能生成新提案（沿用现有 `PROPOSAL_STATES` 与 append-only 记录） |
| 批准时摘要不符 | 拒绝并提示刷新，不自动接受 |

理由：静默替换会让"用户看到的内容"和"实际批准的内容"脱钩，也会让 append-only 的 proposal
版本表失去意义。`PROPOSAL_STATES` 里本来就有 `superseded`，这条路是现成的。

同时把 Dream 侧"空计划"单列 `completed_empty`，**不再消耗 12 小时周期**（见
[autodream-cadence.md](autodream-cadence.md) §7.1 修法 2）。

### 5.1 批准的审计从哪读

批准记录现在分散在三个地方：技能 owner 的 `decisions/`、Laputa 的候选目录、`pending-pins` 的
`decidedBy`。面板要显示"谁、何时、拿哪个摘要批的"，不能三处各写一套读法。

约定一条**只读聚合规则**：每条决定读成 `{entryId, action, decidedAt, decidedBy, digest, publicationId?}`。

- 技能：`SkillOwner.decision(candidateId)`（已是稳定接口，含 `publication`）；
- 人格：`/candidate/decide` 的返回值与候选目录里的最终状态；
- 记忆：`pending-pins` 的 `decidedBy`（面板批准记 `panel`，与模型自批区分）。

三个来源都取不到 `decidedBy` 时显示 `未知`，**不要按"看过的人"猜**。
`evolution.db` 的四张表（evidence/proposal/validation/publication）目前没有运行时生产者，
本面板**不依赖**它们；将来接上再把这里换成记录库的读法，形状不变。

## 6. UI 规格

### 会话标签页

- 标签文案「进化审批」，徽标显示 `scope=session` 的待批数；0 条时数字隐藏。
- 进 tab 拉一次；窗口重新聚焦再拉一次。**不轮询**，不为徽标单开高频请求。
- 分组：`待批（技能）` / `待批（记忆）` / `已处置`；默认展开技能。
- 底部固定一行全局出口：`全局还有 M 条待批 →`（跳到人格面板）。没有这行，用户会永远停在单个
  会话里，看不到别的积压 —— 那和原来"藏在二级页面"是同一个病。

### 卡片

每张卡：来源徽标（白日梦/AutoDream/手动）、类型、目标、`+N/−M`、一句话理由、证据
（`本会话 12 / 共 47`）、时间、30 天陈旧标记、`取代了…` 说明。

按钮：`查看 diff` · `批准` · `拒绝`。

- **没有打开过 diff 不显示批准按钮**（或点了先展开 diff 并要求二次确认）。一键批准在没有 diff
  的卡片上等于盲批。
- 技能允许"同 `skillId`、同来源、≤5 条"的批量接受，前提是每条 diff 都展开过。
- **人格不提供批量批准**，也不在会话 tab 提供批准按钮，只给「去人格面板处理」。
- 已处置条目按时间倒序保留，可看当时的 diff 与决定来源。

### 空态

不要写"暂无"。写三段可操作信息：

1. AutoDream 当前门槛原因（`cooldown` / `insufficient_sessions` / `insufficient_evidence`）与下次检查时间；
2. 白日梦最近一次窗口做了什么（是否 no-op、为什么）；
3. 本会话证据条数与"下次到多少条会触发"。

### 堆积与清理

白日梦一天几十次，**没人批就会一直堆**。现状是"30 天只标不删"，这不够：

| 状态 | 保留 | 谁来清 |
| --- | --- | --- |
| 待批（< 30 天） | 全部 | — |
| 待批（≥ 30 天） | 保留，卡片打 `stale` 标记，排序沉底 | 不自动删 |
| `superseded` | 保留最近 20 条/类型，更早的移进「已处置 · 归档」 | 面板下次打开时惰性清 |
| `approved` / `rejected` | 保留 90 天 | 同上 |

原则：**只有 `superseded` 与已处置的可以被惰性清理，待批的永远不自动删**（那是还没做决定的东西）。
清理是"移动 + 折叠"，不是物理删除；`decisions/` 目录下的回执不参与清理。

## 7. 实现落点

| 内容 | 文件 | 说明 |
| --- | --- | --- |
| 聚合读接口 | `plugins/dsh-evolution/src/http.mjs` | 新增 `/approvals`，fan-out 三个 owner，复用现有鉴权三段 |
| 聚合器 | `plugins/dsh-evolution/src/approvals.mjs`（新） | 纯函数：三个 owner 的响应 → 统一形状 + scope 过滤 + supersede 标注 |
| 会话 tab | `plugins/dsh-evolution/src/client.js` | `ctx.slots.register({ name: 'conversation.view', id: 'evolution', order: 40 })` |
| 列表组件 | 同上，抽成同一份 `ApprovalList` | 三个挂载点共用；props 为 `{ scope }` |
| 人格面板接入 | `plugins/dsh-laputa/src/client.js` | 「进化提案」tab 改为吃 `/approvals?scope=global`，默认按人格过滤 |
| 进化面板接入 | `plugins/dsh-evolution/src/client.js` | 「审批」页复用同一组件 |

不要改 `third-party/dsh-context`：它是第三方 submodule，`conversation.view` 只是被它当先例用过，
新 tab 属于我们自己的 `dsh-evolution` 仓。

## 8. 验收

- A1 三个挂载点在同一份数据上显示同样的条目集合（scope 不同只影响过滤）。
- A2 在会话 A 批准后，会话 B 的同一条变「已批准（在 A 会话）」，不消失、不重复。
- A3 伪造 `digest` 批准 → 被拒，条目仍待批。
- A4 同 `skillId` 新候选进来 → 旧条目变 `superseded` 且可展开，新条目可批。
- A5 未展开 diff 时无法批准（或二次确认）。
- A6 人格条目在会话 tab 无批准按钮，只有跳转。
- A7 空态显示 Dream 门槛原因与下次检查时间。
- A8 聚合接口在跨站 origin / 无会话时被拒（与现有路由同等级）。

## 9. 已定与剩余未决

**已定（2026-12-02）**：两个挂载点（人格面板=全局，会话 tab=单会话且按 `refs[].sessionId` 归因）；
会话 tab 不提供人格批准；覆盖改 supersede；记忆只有常驻提案一种形态；聚合接口部分降级。

剩余三条，按默认走：

1. **跨 tab 感知**：默认**不做**"这条别的会话也有"的额外提示——同一条在多个会话 tab 出现本身已经
   说明了这点，再加一行只会让卡片更长。等真的有人误判了再加。
2. **记忆提案的 `digest`**：默认**补**一个内容摘要。不补的话记忆是唯一没有 TOCTOU 保护的入口，
   A3 那条验收对它就不成立。实现上取 `recordId + 条目正文的 sha256` 即可，不改 `pending-pins` 结构。
3. **同一技能被两条线同时改**：默认**各自保留**，不合并成"演进链"。合并需要跨 owner 排序与
   基线推导，收益不抵复杂度；supersede 已经能保证用户不会批到过期的内容。

## 10. 实现落点（v0.1.0）

| 文件 | 内容 |
| --- | --- |
| `plugins/dsh-evolution/src/approvals.mjs`（新） | `sourceOf`、三个 normalizer（skill/persona/memory）、`markSuperseded`、`filterScope`、`collectApprovals`（3 源并行 + 单源 2 秒超时 + `partial` 降级） |
| `plugins/dsh-evolution/src/http.mjs` | `GET /approvals?scope=global\|session:<id>`；整体失败也回 200 + 空列表，页面永远能渲染 |
| `plugins/dsh-evolution/src/client.js` | `ApprovalBoard`；进化面板新 tab「**全部待批**」（`scope=global`，与既有的「审批」区分命名）；`conversation.view` 槽位 `id:'evolution-approvals'`、`order:40`、label「进化审批」（编队右侧，`scope=session:<id>`） |
| `plugins/dsh-continual-harness/src/skill-owner-runtime.ts` | 组件通道加只读 `/pending`（`SkillOwner.pending()`） |
| `plugins/dsh-laputa/internal.mjs` | 既有内部通道加只读 `/candidates`（`candidates.list()`） |
| `memory` | **无需改动**：`GET /actmem/proposals` 本来就在组件通道上 |
| 测试 | `tests/evolution-approvals.test.mjs`（折行/来源/作用域/取代/降级 8 例）；`tests/evolution-approval-board-client.test.mjs`（行渲染、未展开不许批、批准打给对应 owner、部分失败提示、槽位注册 5 例） |

### 与设计的两处偏离

1. **supersede 做在聚合层**，不落任何 owner 的库：owner 没有这个状态，硬加要改状态机与回放；而"基线冲突"已经保证旧候选批准时会失败。UI 文案如实写「若仍批准，发布时会因基线变化被拒」。
2. **会话 tab 仍在会话视图里**，但人格行不参与会话过滤（Laputa 只存 `evidenceIds`，没有 sessionId；强行归属就是造假）。会话页底部显示 `全局还有 M 条待批 →`。

### 2026-12-02 修复：部分失败时的空态

**问题**：harness 的 lib 是旧构建（`/pending` 未编进去），聚合返回 `partial:['harness']`、`total:0`；页面同时显示「部分来源暂时取不到：harness」和「没有待批事项」，两个空态互相打脸。

**修法**：①部分失败时不再说「没有」，改为"这些来源暂时取不到，所以现在无法判断有没有待批事项"，并在提示里明说"没有列出来不代表没有"；②`harness` 取不到时额外给一句可操作提示（停面板后跑 `node scripts/setup-continual-harness.mjs`）；③面板 tab 更名「全部待批」并排到「审批」后面，避免两个 tab 名字几乎一样。

### 2026-12-02 修复：会话 tab 是裸 HTML

**问题**：会话页那个「进化审批」tab 渲染出来只有最基础的 HTML，没有任何样式。

**根因**：面板 CSS（`EVO_CSS`）是作为 `<style>` **渲染在 `.evolution-panel` 里面**的；而 `conversation.view` 的挂载点在对话视图里，完全不在那个子树，既拿不到样式，也拿不到 `--evo-*` 变量。

**修法**：①在 `apply()` 里把 `EVO_CSS + ROW_CSS` 一次性注入 `document.head`（id `dsh-evolution-css`，随 effect 卸载），面板不再自带 `<style>`；②新增 `.evolution-panel.evo-embedded` 变体（`display:block;height:auto;overflow:visible;padding:12px;background:transparent`），会话 tab 用它当容器承载变量；③回归测试断言"样式全局注入"与"嵌入挂载带容器"。

**根因（另一处）**：`plugins/dsh-continual-harness` 是 TS，改了源码必须重建 `lib/` 才生效；本次已直接跑 `pnpm run build` 重建（产物已含 `/pending`），**运行中的进程仍是旧代码，需重启一次**。

### 未验证

- `/approvals` 路由只做了纯函数与客户端两层测试，**没有 HTTP 级测试**（`tests/evolution.test.mjs` 本就不挂路由）。路由本身是 12 行，逻辑都在 `approvals.mjs` 里。
- 真机观感、徽标数字、`conversation.view` 在真实 DSH 会话头的位置。
- harness 的 `/pending` 是 TS 改动，**必须 `node scripts/setup-continual-harness.mjs` 重建 lib 才生效**（要停面板）。
