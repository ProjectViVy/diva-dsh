# MCP 可见性 / 侧车 / 配置编辑层 移植规格

源：`dsh-plugin-tool-management@0.23.0`（`C:\Users\Administrator\Desktop\diva-dsh\.workspace\tool-management-ref\package\lib\`）
目标：`plugins/dsh-connectors`（`inject = ['webServer','connection','credentials','agents','tools']`，`index.js:15`；MCP 域只用到 `tools` 与 `agents`）
只读研究产出，不涉及代码改动。

**引用约定**

| 写法 | 指向 |
| --- | --- |
| 裸文件名（如 `tool-visibility.js:24`） | 参考实现的 `lib/` 根：即 `…\tool-management-ref\package\lib\mcp\tool-visibility.js:24`；`index.js` 指 `lib\index.js` |
| `harness:packages/…:1105` | 本仓只读 checkout `deepseek-harness/` |
| `engine:…` | `plugins/dsh-connectors/mcp/engine/`（已搬进来的副本） |

未在源码里写明或无法核实的，一律写 `UNCLEAR`，不猜。

---

## 0. 现状（已核事实，含对同目录 `host-manager.md` 的更正）

快照时间 2026-11-27 12:05（**同仓正在并行接线**，下列状态会继续变化；每次接手前重跑一遍比对）。
`plugins/dsh-connectors/mcp/engine/` 内逐文件 sha256 与参考实现的比对：

| 文件 | 状态 |
| --- | --- |
| `mcp/disabled-tools.js` `override-blocks.js` `secret-guard.js` `patch-yaml.js` `tool-visibility.js` `state-section.js` `restart-marker.js` `manager.js` | **逐字节相同** |
| `boot/reconcile.js` | **逐字节相同**（`reconcile.js:1-152`） |
| `host-names.js` `catalog-caps.js` `stale-write.js` `compat/runtime-notes.js` | **逐字节相同** |
| `hub.js` | **重写**：hub 根 `tool-management/` → `connectors/mcp/`，并改成 `setHubHome()` 显式注入 DSH_HOME（`engine:hub.js:1-38`） |
| `atomic-write.js` | **新增**（参考实现里 `writeFileAtomically` 在 `memories/index-io.js` 内，无独立模块） |
| `memories/index-io.js` | **新增 7 行垫片**，只为让 `restart-marker.js:22` 的 import 保持逐字节（`engine:memories/index-io.js:7` 再导出 `atomic-write.js`） |
| `mcp/loader-token.js` | **不存在**（对应 §7 结论：单域不需要） |
| `mcp/prompt-shadow.js` | **不存在**（对应 §7 结论：可选） |

engine 内相对 import 实测**全部解析成功**，无断点。所以这一层不需要再搬代码，缺的是**接线**：
`plugins/dsh-connectors/mcp/host.js:1-193`（deps 适配 + `createMcpManager` + `dispatch`）与
`index.js:108-109,185-192,195-211`（构造、HTTP 路由、`agent/created|disposed` 订阅与预热）。
`mcp.js` 已从只读清单改成 `{op,args}` 分派门面（`mcp.js:10-41`），op 表取 `host.manager.ops`。
接线里已实测到 7 处与参考契约不符的行为（§10-1…§10-7）加 1 处与参考同形、无需修的时序记录（§10-8），
其中第一条（`'absent'` vs `'missing'`）会让全新安装下**所有 MCP 工具被永久判为停用**。

补一条对同目录文档的更正：`spec/host-manager.md:16-19` 把 `loader-token.js` / `prompt-shadow.js`
也列进 engine（实际没有），`:22-26` 说 `restart-marker.js` 仍 import `../memories/index-io.js`
是**对的**（当时被改成 `../atomic-write.js`，现已改回逐字节 + 垫片方案）。

---

## 1. `createToolVisibility(deps)`

工厂：`tool-visibility.js:24`，返回对象 `tool-visibility.js:863-883`。模块本身**不订阅任何事件**，
也不碰 `ctx`：它只导出 `attachAgent` / `detachAgent` / `applyToolRestrictions` / `scheduleToolRestrictions`，
订阅由接线方（`index.js:7112-7123`、`7129-7134`、`7306-7320`）负责。移植时这一区别必须保留，
否则会把「谁的 scope」写死进模块。

### 1.1 deps：12 个必需键 + 5 个可选键

必需（全部是无条件调用，缺一个就是 TypeError）：

| key | 形状 | 用处 | 我们的替代 |
| --- | --- | --- | --- |
| `SIDECAR_TTL_MS` | `number`，参考值 `3000`（`manager.js:306`） | 停用表/已知工具缓存 TTL（`tool-visibility.js:41,265`） | 直接传 3000 |
| `MCP_DISABLED_TOOLS_FILE` | `'mcp-disabled-tools.json'`（`manager.js:309`） | 停用表文件名（`tool-visibility.js:90,177,239,377`） | 同名 |
| `MCP_KNOWN_TOOLS_FILE` | `'mcp-known-tools.json'`（`manager.js:310`） | 已知工具侧车文件名（`tool-visibility.js:268,284`） | 同名 |
| `mcpSidecar(name)` | `→ 绝对路径`（`manager.js:313`） | 侧车落点（同上各行） | `engine:hub.js:31` 的 `hubPath(name)` |
| `readJsonFile(abs)` | `async → any \| null`，**吞掉一切错误**（`index.js:3742-3749`） | 宽松读已知工具（`tool-visibility.js:268`） | 5 行 |
| `readJsonFileStrict(abs)` | `async → {status:'ok',value}\|{status:'missing'}\|{status:'unreadable',error}\|{status:'corrupt',error}`，先剥 BOM（`index.js:3756-3773`） | 停用表写前读（`90,303`） | 原样搬，**语义不可简化** |
| `writeJsonFile(abs,data)` | `async`，`JSON.stringify(…,null,2)+'\n'`，`mode:0o600`，原子写（`index.js:3774-3778`） | 全部侧车落盘（`239,284,377`） | `engine:atomic-write.js:29-39` |
| `ensurePaths()` | `async`；本模块**只用副作用**（`283,355`），不读返回值 | 确保目录存在 | `mkdir(dir,{recursive:true})` 即可 |
| `withWriteLock(fn)` | `async → fn()`，同一异步链**可重入**（参考实现用 `AsyncLocalStorage`：`index.js:274-288`；本模块三处调用 `218,302,356`） | 侧车读-改-写互斥 | 必须带重入，见 §1.7 与 `host.js:37-52` 的做法 |
| `message(e)` | `→ string`（`index.js` 内的 `message()`） | 报错文案（`191,224,236,242,380,684-703`） | `e?.message ?? String(e)` |
| `tools` | 工具服务（**插件级捕获**，用于 `schemas()` / `get()`） | `516-522,639-645,726,746,765` | `ctx.get('tools')`（见 §2.4 的例外） |
| `normalizeKnownTools(raw)` | `→ Array<{name,description?}>`，去重排序（`manager.js:39-57`） | 已知工具归一（`274`） | 从 `manager.js` 一起带过来（已 vendored） |

可选（`undefined` 就走降级分支，全部是会话/场景/工具表域的接缝，MCP 单域移植**建议全部不传**）：

| key | 语义 | 位置 |
| --- | --- | --- |
| `pluginHiddenTools()` | 同步返回「兼容页关掉的自家工具」并入同一份 deny | `464-470`、`612-618`、`803-809` |
| `carrierHiddenTools(agent)` | 同步或 `Promise`；「官方等价物在场就让位」逐 agent 名单 | `481-491`、`558-566` |
| `sessionMcpOverlay(agent, registered)` | 异步；`{deny?, allow?}`，allow 可从全局名单里**减** | `572-583` |
| `sessionToolTableOverlay(agent)` | 同步或异步；同上，工具表域 | `493-507`、`586-598` |
| `isPluginToolName(name)` | 仅用于「deny 里混进非本插件工具」的警告 | `665-674` |

### 1.2 返回面（19 个方法，`tool-visibility.js:863-883`）

| 方法 | 语义要点 |
| --- | --- |
| `readDisabledTools(force?)` | 兼容出口：`ok`/`missing` 返回表，`corrupt`/`unreadable` **抛** `DisabledToolsUnavailableError`（`145-158` 的注释写明了为什么保留它：让「没接状态的消费者」至少 fail-closed 而不是读到空表） |
| `readDisabledToolsResult()` | 返回四态读结果 `{status, value?, error?, warnings?}`，带 TTL 缓存、单飞、epoch 防旧读覆盖（`95-144`） |
| `disabledToolsState()` | `'ok' \| 'unknown'`；首次读完成前也是 `unknown`（`46-51`） |
| `disabledToolsIssue()` | `'corrupt' \| 'unreadable' \| null`（`52-55`） |
| `disabledToolsForensicPath()` | 取证副本路径或 `null`（`868`） |
| `ensureDisabledToolsForensics()` | 只在表不可用时复制一份取证副本（`195-201`） |
| `resetDisabledTools()` | 只在不可用时允许重置为空表，并 bump epoch（`210-248`） |
| `readKnownMcpTools/writeKnownMcpTools/mutateKnownMcpTools` | `mcp-known-tools.json` 读/TTL 写/读-改-写（`263-308`） |
| `mergeLiveToolsInto(server, names)` | 把当前枚举到的 live 工具并进已知表（`309-346`） |
| `mcpmToolEnabled(args)` | 逐工具/整台开关写入口（`347-386`） |
| `attachAgent(agent)` / `detachAgent(agent)` | 上线装层（先同步后异步）/ 下线撤层（`716-740`） |
| `applyToolRestrictions()` | 重算全局名单并逐 agent 重装（`741-841`） |
| `scheduleToolRestrictions()` | 300ms 去抖（`842-849`） |
| `setDisabledToolsCache` / `disabledToolsSnapshot()` | 给块外三个写路径用的缓存句柄；`disabledToolsSnapshot()` 同步无 I/O，供守卫热路径读（`880-881`） |
| `disposeVisibility()` | 撤所有层、清全部登记（`850-862`） |

### 1.3 「disabled」到底怎么被强制：**只用 per-agent `restrict`，从来不是全局**

参考实现的设计结论写在 `tool-visibility.js:387-397`：官方 `restrict()` 要求 **scoped context**，
插件级 ctx 调用必抛；因此「装到每个 agent 作用域上」是唯一可行解，逐 agent 各一层
（`restrictAgent`，`555-707`）。`applyToolRestrictions` 里对 `deps.tools.restrict` 只做一次
**能力探测**（`746-756`），并不在插件作用域调用它。

本仓的行为与这条结论完全一致：`harness:packages/core/tools/src/index.ts:1105-1109` 直接抛
`tools.restrict() requires a scoped context (agent.ctx)`。所以移植时**不存在**「全局 deny 一次搞定」
的选项；`harness:packages/core/tools/src/index.ts:1105` 的签名注释里也明说了设计理由。

两条半边（`tool-visibility.js:25-29`）：

- 可见性半边 = `agent.ctx.tools.restrict({ deny })`（每 agent 一层，可 `dispose()` 撤）；
- 执行半边 = 插件级 `tools.guard(fn)`（全局生效，不需要 scope），实现在接线层
  （`index.js:7168-7239`），不在本模块内。

### 1.4 事件与订阅方（谁订阅、订阅什么、为什么）

| 事件 | 订阅方 | 调用 | 作用 |
| --- | --- | --- | --- |
| `agent/created` | 接线层 | `attachAgent(payload.agent)`（`index.js:7112-7113`） | 新 agent 装层 |
| `agent/disposed` | 接线层 | `detachAgent(payload.agent)`（`index.js:7130`） | 撤层，防残留 |
| `tools/change` | 接线层 | `scheduleToolRestrictions()`（`index.js:7306`） | 工具集变化后重算 |
| 启动期 | 接线层 | `agents.list()` 逐个 `attachAgent`（`index.js:7136-7150`） | 覆盖本功能上线前就活着的 agent |
| 启动预热 | 接线层 | `mcp.warmUp()` = 先 `readDisabledToolsResult()` 再 `applyToolRestrictions()`（`manager.js:2223-2226`、`index.js:7089-7104`） | 首轮工具表之前建立 ok/unknown |

本仓对应事实：`agent/created` 是 **serial** waterfall，宿主 `await this.ctx.serial(...)` 完成后才放行
排队的第一条提示词（`harness:packages/core/agent/src/index.ts:552-556`、
`harness:packages/core/agent/src/runtime-types.ts:261`）；`agent.ctx` 是 agent 作用域上下文
（`runtime-types.ts:173-174`）；插件作用域注册的监听器**能收到所有 agent 的** `agent/created`
（未打 tag 的监听器在 `harness:packages/core/scope/src/index.ts:158-181` 里被放行）。
`tools/change` 的声明在 `harness:packages/core/tools/src/index.ts:209`，emit 在
`index.ts:834-837`（`ScopedLayers` 的 onChange）。

### 1.5 装层算法与必须保留的状态量

`tool-visibility.js:398-435` 的 8 个状态量各有不可省的职责，逐条对应一个真实的失效模式：

- `appliedNamesKey`（`400`）+ `appliedByAgent`（`408`）：名单未变就返回，把每次 `tools/change`
  变成一次廉价判等 —— 没有它，装层自身发出的 `tools/change` 会自激（`818-825` 的注释记录了
  现场表现：对话里反复播报「工具已更新」）。
- **绝不无条件 `liftRestriction`**（`822-829`）：`lift` 会连带删掉 `appliedByAgent` 的键，
  下一轮判等必然失配 → 拆了又装 → 无限循环。重装只在 `restrictAgent` 里「键不同才 lift」（`650`）。
- `epoch`（`435`）+ `mine !== epoch` 检查（`556,599-600`）：异步算名单期间若又来了新一轮重放或
  agent 已下线，旧结果作废，否则会用旧名单盖掉新层。
- `reportedRestrictFailures`（`420`，去重逻辑 `695-705`，上限 200 条 `699-700`）：失败路径没有
  「键相同就跳过」的保护，而 `tools/change` 空闲态能到十几~17.8 次/秒（`693`、`758-759`），
  不去重会刷爆日志。
- `registeredNames`（`404`）：多个 agent 复用同一份 `schemas()` 枚举结果（`723-727`）。
- `syncDenyNamesFor`（`452-524`）+ `installSyncRestriction`（`530-547`）：`agent/created` 里**同步**
  装第一层，赶在宿主组装首轮工具表之前（`716-721` 与 `525-529` 的理由）。判据本身必须同步可得，
  只有真正异步的（MCP 会话覆盖）留给随后的 `restrictAgent`。
- unknown 态（`761`、`786-788`、`605-607`）：停用表读不出来时 deny 全部已注册 `mcp__*`，
  且**会话 allow 不得把它们减掉**。

### 1.6 restrict 不可用时的三种行为（都要如实上报，不能静默）

| 情形 | 行为 | 位置 |
| --- | --- | --- |
| 全局 `tools` 上没有 `restrict` | `noteRuntime({id:'mcp-tool-visibility', fallback:'inform-only'})` 后整条返回 | `746-756` |
| `agent.ctx.tools` 缺失或没有 `restrict` | 名单非空时同上上报（`inform-only`）；名单为空直接返回 | `620-635` |
| `restrict` 抛错 | 同一 note **且** `console.warn`（键 = agent+名单+原因 去重） | `676-706` |
| `schemas()` 枚举失败 | note `schemas-failed` 后返回，这一轮不摘任何工具 | `771-784` |

三处文案都明确写着「执行侧拦截仍然生效」——因为 guard 无论可见性成功与否都在拦（`677-678`）。
`noteRuntime` / `clearRuntimeNote` 来自 `engine:compat/runtime-notes.js`（`tool-visibility.js:21` 的 import）。
`UNCLEAR`：`noteRuntime` 在宿主侧具体呈现为什么 UI（不在本 9 文件范围内）。

### 1.7 参考契约的接线骨架（用于核对我们的 `mcp/host.js` + `index.js`）

同仓已有实现（`plugins/dsh-connectors/mcp/host.js:1-193`、`index.js:108-109,195-211`），
形状与此骨架基本一致；**已实测的偏差全部在 §10**，这里只留一份「契约长什么样」的对照。

```js
// index.js（apply 内）
const tools = ctx.get('tools')                       // 插件级：给 schemas()/get()/guard 用
const vis = createToolVisibility({
  SIDECAR_TTL_MS: 3000,
  MCP_DISABLED_TOOLS_FILE: 'mcp-disabled-tools.json',
  MCP_KNOWN_TOOLS_FILE: 'mcp-known-tools.json',
  mcpSidecar: (name) => hubPath(name),
  readJsonFile, readJsonFileStrict, writeJsonFile,   // 见 §1.1（status 用 'missing'，不是 'absent'）
  ensurePaths: async () => { await mkdir(hubRoot(), { recursive: true }) },
  withWriteLock, message, tools, normalizeKnownTools,
})
// 执行侧（全局，不需要 scope）
ctx.effect(() => tools.guard((exec) => { /* 见 §2.3 */ }), 'dsh-connectors: mcp guard')
// 预热：参考实现**不 await**（index.js:7090-7103），首层在微任务之后才装上（§10-8）
vis.readDisabledToolsResult().then(() => vis.applyToolRestrictions())
// 生命周期
ctx.effect(() => ctx.on('agent/created', ({ agent }) => vis.attachAgent(agent)), '…')
ctx.effect(() => ctx.on('agent/disposed', ({ agent }) => vis.detachAgent(agent)), '…')
ctx.effect(() => ctx.on('tools/change', () => vis.scheduleToolRestrictions()), '…')
for (const agent of ctx.get('agents')?.list() ?? []) vis.attachAgent(agent)   // 参考：7136-7139
```

---

## 2. 本仓 `tools.restrict` / `tools.guard` 的精确签名与最小正确用法

### 2.1 签名（文件 + 行）

`harness:packages/core/tools/src/index.ts`

| API | 行 | 签名 |
| --- | --- | --- |
| `restrict` | `1105` | `restrict(filter: ToolRestriction): () => void` |
| `ToolRestriction` | `701-706` | `{ readonly allow?: readonly string[]; readonly deny?: readonly string[] }` |
| `guard` | `1144` | `guard(guard: ToolGuard): () => void` |
| `ToolGuard` | `724-732` | `(execution: Readonly<ToolExecution>) => string \| undefined` |
| `schemas` | `1268` | `schemas(scope?: ScopeKey): ToolSchema[]`，**同步**，深拷贝 |
| `get` | `1238` | `get(name: string, scope?: ScopeKey): ToolDefinition \| undefined`，**同步** |
| `register` | `1071` | `register(definition: ToolDefinition): () => void` |
| `ToolExecution` | `394` | 继承 `ToolExecutionInput`：`{ callId, rootCallId?, name, schema?, arguments, agent?, parent?, signal }`（`327-353`） |

`tool-visibility.js` 里的 `await deps.tools.schemas()`（`726`、`765`）在本仓是同步方法，
`await` 无害，但**不要**据此认为它是异步的。

### 2.2 `restrict` 的硬性语义（每一条都会让「装不上」变成「整份名单失败」）

1. **必须有 scope**：`scopeOf(this.ctx) === undefined` → 抛 `requires a scoped context (agent.ctx)`
   （`1106-1109`）。
2. **空 filter 抛错**：`allow` 与 `deny` 都缺省 → 抛 `tools.restrict({}) is a no-op`（`1112-1114`）。
3. **未知名字整份抛错**：`restrictableNames` 里查不到 → 抛 `names unknown global tool(s) …`（`1122-1126`）。
   注意它**不是**跳过那一个 —— 一个过期名字就让所有工具重新出现在工具表里（`tool-visibility.js:636-638`
   记录了这条）。
4. **保留名不可点名**：`run_code`（`1119-1121`）。
5. **只裁「继承来的」工具**：`view()` 里 inherited 逐个过 `layer.admits(name)`（`1195-1209`），
   而**本层注册在过滤之后并入、不受限制**（`1210-1216`）；设计理由见 `1171-1176` 的注释
   （「a restriction filters what a scope inherits … and never what its OWN layer registers」）。所以只能裁全局/祖先作用域注册的工具。
6. **叠加而非替换**：多个 restriction 取交集（`701-702`、`1127-1132`）；重装必须「先 dispose 旧的」
   （`tool-visibility.js:440-451`），否则越叠越多。
7. **装/撤都发 `tools/change`**：`layers.effect` 默认 `notify: true`（`harness:packages/core/scope/src/store.ts:226-266`，
   emit 在 `harness:packages/core/tools/src/index.ts:834-837`）—— 这正是 §1.5 去抖与判等的存在理由。
8. `restrictableNames` 取自**继承面**（`harness:…/tools/src/index.ts:1194-1206`），与「当前是否已被别的
   限制摘掉」无关；`tools.get(name)`（无 scope）看的是全局视图，被限制摘掉的名字仍然 `!== undefined`
   （`tool-visibility.js:514-523` 正是依赖这一点）。

### 2.3 最小正确用法：把 N 个 MCP 工具从**每个** agent scope 藏掉，并拒绝调用

```js
// (1) 执行侧：插件作用域注册一次，全局生效，热路径只读内存快照
ctx.effect(() => ctx.get('tools').guard((exec) => {
  const name = String(exec?.name ?? '')
  if (!name.startsWith('mcp__')) return undefined          // 只管 MCP 域
  if (state() === 'unknown') return 'the MCP disabled-tools table is unreadable: every MCP tool is refused for now'
  return isToolDisabledIn(snapshot(), name) ? 'this MCP tool has been switched off' : undefined
}), 'dsh-connectors: disabled mcp tool guard')

// (2) 可见性：逐 agent，必须经「该 agent 的 ctx」取 tools，不能用插件级引用
function applyFor(agent, denyFromTable) {
  const scoped = agent?.ctx?.get('tools')                  // ★ 作用域来源在这里
  if (!scoped || typeof scoped.restrict !== 'function') return reportNoRestrict()
  const deny = denyFromTable.filter((n) => {               // ★ 必须先剃掉不存在的名字
    try { return tools.get(n) !== undefined } catch { return false }
  })
  if (deny.length === 0) return
  const dispose = scoped.restrict({ deny })                 // 返回撤层函数，重装前必须调用
  registry.set(agent, dispose)
}
```

五条不能省的约束，逐条对应上面 §2.2：

1. `agent.ctx.get('tools')`（或 `agent.ctx.tools`）——**不能**把 `apply()` 早期 `ctx.get('tools')`
   捕获的引用传给 `restrict()`。Cordis 服务是 traceable 代理，方法调用时把 `this.ctx` 重绑成
   **调用方**的 ctx（`harness:vendor/cordis/src/utils.ts:116-125`、`165-176` 的
   `if (prop === tracker.property) return ctx`；`Service` 的 `tracker.property === 'ctx'` 见
   `harness:vendor/cordis/src/service.ts:46-55`；`ctx.get` 也走同一个包装
   `harness:vendor/cordis/src/reflect.ts:233-235`）。插件级捕获的代理其 ctx 未打 scope tag
   → `restrict()` 必抛 `requires a scoped context`（`tools/src/index.ts:1106-1109`）。
2. `deny` 里每个名字都要先在**无 scope 的全局视图**验存在（`tools.get`），否则整份名单抛错。
3. 重装前 dispose 旧层，否则限制叠加（`tool-visibility.js:440-451`）。
4. 名单为空时不要调 `restrict`（会因空 filter 抛错，`1112-1114`；参考实现 `539-540`、`651-654`
   也是「空 = 只 lift」）。
5. 装层会触发 `tools/change` → 必须有 §1.5 那套「键相同即返回」，否则自激。

### 2.4 「每个 agent scope」在本仓的可行边界（必须先接受的两条限制）

- MCP 工具只有在**全局层**注册时才可被裁（§2.2-5）。`mcp-client` 支持每实例一服务器，且
  `serverName` 命名空间按注册作用域隔离（`harness:packages/mcp/mcp-client/src/index.ts:43-47`），
  因此**挂在某个 agent 作用域下的 mcp-client 实例，其工具落在该 agent 自己的 layer**：
  对它 `restrict` 既点不出名字（不在 `restrictableNames`），也裁不掉（本层注册豁免）。
  这类工具只能靠 guard 拦。`UNCLEAR`：参考实现是否意识到这点（它的注释只讨论全局层，
  `host-names.js:26-37`）。
- 工具公开名可能带哈希后缀：`mcp__<serverName>__<rawName>` 在出现非法字符或超 64 字符时会被
  归一化并追加 12 位 sha256（`harness:packages/mcp/mcp-client/src/tools.ts:48-54,81-87`）。
  参考实现用**字符串拼接**还原公开名（`tool-visibility.js:250-257`），再用 `registered.has(name)`
  过滤（`810`）—— 被归一化的工具会被静默滤掉，于是「停用了却仍可调用」。逐工具的 deny 名单
  **必须**从 `schemas()` 枚举出的真实公开名生成（`*` 通配那条走前缀匹配，`794-797`，不受影响）。
  `serverName` 为 `[A-Za-z0-9_-]{1,32}`（`mcp-client/src/index.ts:40`），不会引入非法字符。

---

## 3. `disabled-tools.js`：纯函数 + 四态策略

无 import（`disabled-tools.js:1-9`），可逐字节 vendored。导出 5 个：

| 导出 | 行 | 语义 |
| --- | --- | --- |
| `isUnsafeKey(key)` | `13-15` | 是否 `__proto__` / `constructor` / `prototype`（`9`） |
| `emptyDisabledTools()` | `17-19` | `Object.create(null)`，避免 `__proto__` 赋值改原型 |
| `cloneDisabledTools(map)` | `24-34` | 只保留「字符串数组」，丢保留键；**不能用 `Object.assign({}, map)`**（`22-23`） |
| `classifyDisabledTools(raw)` | `50-86` | 合法 JSON 的结构校验，返回 `{status:'ok',value,warnings}` 或 `{status:'corrupt',error}` |
| `DisabledToolsUnavailableError` | `88-97` | `(status, detail)`，`status ∈ 'corrupt' \| 'unreadable'` |

`mcp-disabled-tools.json` 形状（`tool-visibility.js:90,250-257,786-798`）：

```json
{ "<serverName>": ["<toolName>", "*"] }
```

- 顶层必须是对象；每值必须是数组；元素必须是非空字符串；服务器名非空、≤128、无控制字符
  （`35-43`、`51-74`）。任一违反 → `corrupt`。
- 元素 `*` = 整台停用（`tool-visibility.js:790-798`、`disabled-tools.js:75`）。
- 元素是字符串但**不匹配** `^[A-Za-z0-9_-]{1,128}$`（`10-11`）→ **原样保留 + 记 warnings**，
  不升级为整表损坏（`75-78` 与文件头 `5-7` 的理由：合法但不认识的名字不该把全部 MCP 工具一起禁掉）。
- 重复元素去重（`79-80`）；空数组的服务器**不进结果**（`82-83`）。

四态与损坏策略（这张表是安全控制，**读失败不能退化成空表**）：

| 状态 | 来源 | 处理 |
| --- | --- | --- |
| `missing`（ENOENT） | `index.js:3762-3763` | 唯一可当空表的情形 |
| `ok` | `3766-3768`（先剥 BOM） | 用 `classifyDisabledTools` 分类 |
| `corrupt`（JSON 坏 / 结构坏） | `3770-3772` + `classifyDisabledTools` | `unknown`：所有已注册 `mcp__*` 进 deny（`786-788`），守卫 fail-closed（`manager.js:2268-2274`），先落取证副本（`tool-visibility.js:169-201`，`copyFile` 不 `rename`），只允许 `resetDisabledTools` 改回空表（`210-248`） |
| `unreadable`（权限/IO） | `3761-3765` | 同 corrupt |

`unknown` 的对外表现固定为：`disabledToolsState()==='unknown'`、`disabledToolsIssue()==='corrupt'|'unreadable'`、
deny 全集、`isToolDisabled` 对任何 `mcp__*` 返回 `true`（`manager.js:2268-2274`）。

---

## 4. `patch-yaml.js`：唯一的 YAML 出口

头部声明「所有 MCP 写路径的**唯一** YAML 出口」（`patch-yaml.js:1-8`）；纯字符串运算，不碰 ctx/fs。

### 4.1 完整导出 API

| 导出 | 行 | 签名与语义 |
| --- | --- | --- |
| `buildInsertBlock(row)` | `13-77` | `row: {id, serverName, transport, url?, headers?, command?, args?, env?, toolCallTimeoutMs?}` → `string`。生成 `# dsh-plugin-tool-management:server:<id>` 标记行 + `- insert:` + 子条目 |
| `buildDisableBlock(id, disabled)` | `79-86` | 生成顶层启停覆盖块：`# dsh-plugin-tool-management:disable\|enable:<id>` + `- id:` + `name:` + `  disabled: true\|false` |
| `parseRows(content)` | `255-289` | → `{ rows: [{id, name, disabled, config, managed}] }`；只收 `name === MCP_CLIENT_MODULE` 的 insert 行（`270-271`、`281-282`） |
| `insertEntryIds(content)` | `240-253` | → `string[]`，**全部** insert 子条目 id（不筛模块名；重复 id 拦截用，`manager.js:158-167`） |
| `splitLines(content)` | `292` | → `string[]`（`\r?\n`） |
| `spliceRanges(lines, ranges)` | `500-506` | 按 `[start,end)` 区间删行后 `joinLines`；区间合并、越界夹紧 |
| `removeEntryAll(content, id)` | `508-516` | 删该 id 的 `server`/`disable`/`enable` 三类标记块 + insert 块（**逐子条目**）+ 无标记的纯覆盖块 |
| `removeMarked(content, id, op)` | `518-520` | 只删指定 `op`（`'server'\|'disable'\|'enable'`，正则拼接，`411-415`）的标记块 |
| `appendBlock(content, block)` | `522-529` | 追加块；文件是 `[]` 时**顶替**它（否则 `[]` + 内容 = 非法形状） |

内部实现要点（不是导出，但决定行为）：`yq`（`10`）用 `JSON.stringify`，`yplain`（`11`）只在
`/^[A-Za-z0-9_.:@%+=/-]+$/` 时留裸标量；`splitKV`/`unquote`/`parseEntry`（`91-189`）；
`splitTopBlocks`（`191-207`）；`splitInsertChildren`（`209-228`，只认 4 空格 `    - `）；
`joinLines`（`374-409`，3+ 连续空行折 1，块标量内空行保留，`339-373` 的行掩码）。

### 4.2 它生成的块长什么样

```yaml
# dsh-plugin-tool-management:server:<id>
- insert:
    - id: <id>
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: "<serverName>"
        transport: "stdio"          # 或 "streamable-http"
        command: "…"                # stdio 分支
        args:
          - "…"
        env:
          "KEY": "VALUE"
        toolCallTimeoutMs: 60000    # 仅在有限数且非 0 时写
```

- `transport === 'streamable-http'` 分支写 `url` + `headers`（`23-32`），否则 `command`/`args`/`env`（`33-48`）。
- `toolCallTimeoutMs` 只在 `row.toolCallTimeoutMs && Number.isFinite(Number(...))` 时写，**0 不写**
  （`49-57`；理由：0 会让每次调用立刻超时，`"30s"` 会被写成 `NaN`）。
- `headers`/`env` 的键和值都用 `JSON.stringify`（`30`、`46`），所以含 `:`、`#`、引号安全。

### 4.3 强制的 YAML 方言上限（超出就拒绝或保守保留，不猜）

| 限制 | 位置 |
| --- | --- |
| insert 块必须顶格 `- insert:` | `243-245`、`266-267`（`^- insert:`） |
| insert 子条目必须 4 空格 `    - `，键必须 6 空格 | `209-228`、`87-90`（`config` 在 6、子键 8、孙层 10） |
| 覆盖块必须顶格 `- id:`，`name:`/`disabled:` 必须恰好 2 空格 | `override-blocks.js:64-77`（`^- id:` / `^ {2}disabled:`） |
| `disabled` 只认字面 `true`/`false`；其它（含 `!!js`）→ `undefined`（= 未知，不是 false） | `patch-yaml.js:151-160` |
| `unquote` 只处理双引号（走 `JSON.parse`，失败降级 inner）与单引号（`''`→`'`）；裸标量按字符串返回 | `91-121` |
| flow list 只接受「标量列表」`[a, b]`；带引号/嵌套的解析为 `undefined` | `122-149` |
| 值语义：`true`/`false` → 布尔，`/^-?\d+$/` → number，`!!js` 起首 → `undefined`，其余字符串 | `145-160` |
| `joinLines` 把 3+ 连续空行折成 1；块标量（`|`/`>`）内的空行保留 | `374-409`、`339-373` |
| 删完后没有任何行 → 写 `[]`（合法空 patch），而不是空文件 | `405-408` |
| 带非本插件标记的覆盖块不认（marker 正则白名单两个 owner 名） | `411-415`、`override-blocks.js:83` |
| 非「纯块」（除 id/name/disabled 外还有别的顶层键，例如把 `disabled` 塞进 config）**不删** | `override-blocks.js:56-79`、`164-205` |

不能视作通用 YAML 解析器：`parseRows` 只理解「本模块生成的形状」（`87-90` 的列位假设）。
需要通用解析时参考实现也明确不走「解析后重序列化」（`loader-token.js:6-10` 的理由：会抹掉注释、
改 `!!js` 引号、重排未知键）。

### 4.4 `MCP_CLIENT_MODULE`

`patch-yaml.js:6` 从 `../host-names.js` 导入；值 = `'@deepseek-ai/dsh-mcp-client'`（`host-names.js:8`）。
写侧用在 `buildInsertBlock` 的 `name:` 行（`18`，单引号包裹），读侧作为 `parseRows` 的行过滤条件
（`270-271`、`281-282`）。本仓包名一致：`harness:packages/mcp/mcp-client/src/index.ts:31`
（`export const name = 'mcp-client'`），npm 包名 `@deepseek-ai/dsh-mcp-client`。

### 4.5 结构性兜底（写路径的最后一道）

`buildInsertBlock` 在出口**抛错**而不是静默剔除：env/headers 里还有打码占位符（`69-72`），
或 streamable-http 的 `url` 仍是打码形态（`73-75`）。理由写在 `58-68`：这里是唯一出口，
漏了就说明某个调用点绕过了 `secret-guard.js`，属于代码缺陷，必须吵。

---

## 5. `secret-guard.js`：打码口径

无 import（`secret-guard.js:1-33`）。存在理由是一件真实事故：列表接口返回的 env/headers 值是
打码后的 `••••••`，编辑弹窗预填的就是这个值，「打开编辑 → 改别的字段 → 保存」会把打码值当真值
写回补丁，真密钥永久丢失（`1-13` 的 TAVILY_API_KEY）。URL 是第二种形态（`9-19`）。

### 5.1 哪些键是密钥

**没有逐键白名单**：`env` 与 `headers` 的**每一个值**都打码（`manager.js:490-527` 的
`maskValueMap(row.headers)` / `maskValueMap(row.env)`，第 `513-514` 行），只有两种形态例外。

| 形态 | 处理 | 依据 |
| --- | --- | --- |
| 普通值 | 整值替换为 `••••••`（`MASK_PLACEHOLDER`，`35`） | `66-75` |
| `$VAR` 起首 | 原样保留（间接引用，不是密钥） | `70-71` |
| `/^!!js\s/` 起首 | 原样保留（同上） | `72-73` |
| 空串 | 返回 `''` | `68-69` |
| 键值为空/纯空白 | 不打码；进 `missingSecretKeys`（只报**键名**） | `86-102` |

判据刻意写成「整值替换」而不是「保留前 N 位」：打码判据因此可以是「去空白后全是 `•`」
（`44-47`），不存在把真值误判成打码值的方向（`36-43`）。

**不打码的字段**：`command`、`args`、`cwd`、`serverName`、`id`。`manager.js:509-514` 只处理
`url`/`headers`/`env`。`UNCLEAR`：`command`/`args` 里是否可能承载凭据，这 9 个文件没有任何陈述。

### 5.2 URL 查询串（第二种打码形态）

`maskUrlQuery` 不打 `••••••`，而是把承载凭据的三段换成 `<redacted>` 哨兵（经 URL 序列化后是
`%3Credacted%3E`，`9-11`）：

| 段 | 是否打码 | 依据 |
| --- | --- | --- |
| userinfo（`username`/`password`） | 打 | `12-19`、`202-225` |
| 查询串（`search`，整段替换） | 打 | `202-225` |
| 片段（`hash`） | 打 | `12-19` |
| 路径 / 主机 | **不动**（它们是服务身份，算进来会把真 URL 误判成打码值） | `17-19` |

配套判据/收敛：`isRedactedPart`（`112-121`）、`isMaskedUrl`（`133-164`）、`resolveMaskedUrl`
（`236-244`，无旧值 → 整次拒写）。

### 5.3 env/headers 的收敛（三道闸）

`resolveMaskedKv(next, prev)`（`252-277`）返回 `{value, restored, dropped, alreadyBroken}`：

1. 有旧真值 → 用旧值顶替（用户意图 = 不改这一项）；
2. 无旧真值 → **丢弃该键**（宁可少一个键，也不写假值）；
3. 旧值本身已是打码值 → 额外记 `alreadyBroken`，界面提示「原值已丢失，请重填」。
   文案由 `describeMaskedOutcome`（`285-299`）拼，三类分开说，不混成一句。
   注意 `dropped > alreadyBroken.length` 的条件写法（`293-297`）。

「顶替 + warning」而不是「报错拒绝」的理由：预填值本来就是打码值，拒绝会让每次编辑都失败
（`26-30`）；报错只留给 §4.5 那道结构性兜底。

---

## 6. `restart-marker.js`：两段写的崩溃收尾

**文件名/路径**：`mcp-restart-state.json`（`restart-marker.js:25`），`hubPath(...)` 即 hub 根
（`27-29`）。本仓落点因此变成 `$DSH_HOME/connectors/mcp/mcp-restart-state.json`（`engine:hub.js:23,31`）。

**形状**（写入 `35-45`，读取校验 `47-69`）：

```json
{ "v": 1, "at": 1750000000000, "server": "<loader id>", "level": "global|project",
  "phase": 1, "pid": 12345, "bootId": "<本次启动 id>" }
```

读取时逐字段纠偏：`level` 非 `project` → `global`；`phase` 非 2/3 → 1；`at`/`pid` 非有限数 → 0；
`bootId` 非字符串 → `''`；`server` 空或非字符串 → `null`（`52-64`）。

**为什么存在**（`1-18`，`:3-7` 是问题陈述）：`mcpm-restart` 是两段写 —— 阶段 1 强制 `disabled: true`
并落盘，等 loader 反映（上限 `LOADER_STATE_WAIT_MS = 5000` + `wait(1000)`，`manager.js:1655-1656,1685-1695`），
阶段 2 按重启前状态写回。补丁里阶段 1 留下的 `disabled: true` 与「用户主动停用」**完全同形**，
进程在这段窗口里被杀 → 服务器永久停在停用态且无从解释。标记只回答一个问题：这次重启干完了没有。
它**刻意不存**重启前的完整有效状态（`16-18`）：恢复走「重新算」而不是照抄快照。

**何时写/清**：

| 时机 | 动作 | 位置 |
| --- | --- | --- |
| 阶段 1 落盘**之前** | 写 `phase:1`（原子写，best-effort，失败只 warn） | `manager.js:1673`、`restart-marker.js:35-45` |
| 阶段 2 写回**之前**（在 `finally` 里，无论等待段是否抛错） | 写 `phase:2` | `manager.js:1696-1699` |
| 重启流程走完（含恢复失败那条 catch 之后） | 删除 | `manager.js:1740-1744`、`restart-marker.js:81-83` |

`phase:3` 在 `restart-marker.js:11` 的注释里被定义为「已写回」，但 9 个文件里**没有任何代码写 phase 3**
（`manager.js:1673,1699` 只写 1/2）——把 `phase 3` 当作既有行为是错误的；`UNCLEAR`：
是否在未搬进来的 `boot/reconcile.js` 里使用。

**收尾方**（不在本 9 文件内，但决定它有没有用）：`boot/reconcile.js:98-152` 的
`reconcileMcpRestart` 读标记（`99`），`pidLikelyAlive(marker.pid)` 为真就什么都不做（`103-104`），
否则重新算有效状态并清标记（`105-151`）。它**只读 `server`/`level`/`pid` 三个字段，完全不看
`phase`**（`99-152` 全文无 `phase` 引用）—— 所以 `phase:3` 至今只存在于注释里（`restart-marker.js:11`）。
`pidLikelyAlive`（`restart-marker.js:92-103`）：`pid <= 0` **按活着处理**（宁可漏一次自动恢复，
也不在一个未知进程可能持写锁时动它的文件）；`EPERM` = 活着，`ESRCH` = 真没了。
另有同步探测 `hasMcpRestartMarker()`（`71-79`），给不能 `await` 的探测链用
（接线方 `index.js:204-210`、`5900-5905`）。

**恢复口径：重新算，不照抄快照**（`reconcile.js:69-79`）—— 重启前状态从「阶段 1 写之前那份补丁
备份」反推，这也解释了为什么标记刻意不存完整状态（`restart-marker.js:16-18`）。
四条防线缺一条都不自动恢复：标记合法 → pid 已死 → 阶段 1 的停用仍是当前生效值 → 备份里读得出
且与当前不同（`reconcile.js:73-79,99-151`）。

**移植判断**：`restart-marker.js` 与 `boot/reconcile.js` 都已逐字节 vendored 并接线
（`plugins/dsh-connectors/mcp/host.js:149-161`、`index.js:169-173`）。但两者的**备份命名契约对不上**，
导致恢复永远走不到：见 §10-6（比不搬更隐蔽 —— 标记会被写入、被读到、然后每次都判成
`unknown-before` 并保留现场）。

---

## 7. `loader-token.js` / `prompt-shadow.js` / `state-section.js`：各一段

**`loader-token.js`（289 行，零 import）**：对「本插件自己那条 loader 行」的 `config.token` /
`config.tokenDisabled` 做外科手术式文本改写 —— 因为 `cordis.patch.yml` 是人的文件，解析后重序列化
会抹掉注释、改 `!!js` 引号、重排未知键（`6-10`）。两种条目形状都认（0.1.5 的 insert 子条目 4 空格、
0.1.7 的顶层覆盖条目 0 空格，靠同一套「相对缩进」逻辑，`27-32`、`77-121`）；导出
`PLUGIN_LOADER_ID`（`26`）、`scanLoaderRows`（`133-147`）、`readLoaderToken`（`149-171`）、
`rewriteConfigKey`（`185-257`，**未导出**，经 `applyLoaderToken`（`266-268`）/
`applyLoaderTokenDisabled`（`277-279`）暴露）、`buildLoaderOverrideEntry`（`287-289`）。两种写法**只拒绝不改写**：`config:` 是 flow style
（`config: {token: x}`）或缩进不是 6 空格时 `CONFIG_RE` 认不出，会在 `- id:` 后再插一个 `config:`，
同一映射出现重复键会让官方 `js-yaml` **throw** → 下一次 DSH 直接起不来（`17-22`、`32-35`）；
写完前还会自检本条目范围内 `config:` 是否多于一个（`20-22`）。
**MCP 单域移植不需要它**：它服务的是本插件 HTTP API 的令牌门控（`tokenMatches` / `CONFIG_TOKEN`，
`index.js:7336-7341` 的接线），与 MCP 可见性、侧车、补丁编辑都无关。真要搬：文件零依赖，
换掉 `PLUGIN_LOADER_ID` 的默认值即可用；但它改的是 `dsh-connectors` 自己的 loader 行，
本仓的 loader 行形状 `UNCLEAR`（未在本任务范围内核实 `plugins/dsh-connectors/cordis.patch.yml`）。

**`prompt-shadow.js`（128 行，零 import）**：把别的会话的服务器名与 instructions 从**本会话的
系统提示词**里拿掉。做法是官方的同名段遮蔽接缝：在 **agent 作用域**注册与官方同名的段 ——
`mcp-resource-servers`（`12`）与 `mcp:<server>`（`16-18`），其中服务器段正文返回空串，
空文本段在组装阶段被过滤；资源段替换成「只列本会话可见服务器」的等价文本（`30-41`）。
`createMcpPromptShadow(systemPromptOf)` 返回 `{sync, dispose, disposeAll}`（`48-128`），
段序取 `getSectionOrder('MCP_SERVERS')`（`62-64`），同名段已占用时 catch 后保留官方段（`85`）。
本仓前提成立：`systemPrompt.section` 的官方语义是「scoped section shadows a global section with
the same name」（`harness:packages/core/system-prompt/src/index.ts:470-487`），
空文本段确实被过滤（`harness:…/system-prompt/src/index.ts:290-295`），两个段名在本仓也一致
（`harness:packages/mcp/mcp-resources/src/index.ts:60-70`、
`harness:packages/mcp/mcp-client/src/server-context.ts:32-39`）。
**它是「提示词层的隐藏镜像」，但不是必需的**：只有当移植支持「按会话隐藏服务器」时才有意义；
单域移植（只有全局停用表）时隐藏集合恒为空，`sync` 每次都在做无收益的判等。

**`state-section.js`（357 行）**：**model-facing 的 MCP 目录段**，数据源是
`createMcpStateCatalog({rows, …})`（`217-357`）与纯渲染函数 `renderMcpStateSection`（`94-215`）。
它列 server 名 + 状态 + **用户备注**（备注才是本项价值：`user hint: ` 前缀，`63`；备注是用户写给
未来模型的决策提示，`6-10`），两档判据全部可验证：①「配了且当前真有未停用的工具」
（`liveEnabledToolCount > 0`）；②「连着但工具全被停用」（`liveToolCount > 0 && liveEnabledToolCount === 0`）
（`12-20`）；原第三档「曾经连上、现在不可用」已删除，代价是那台服务器的备注也一起不到模型眼前
（`20-27`）。上限 `DEFAULT_MCP_MAX_ENTRIES = CATALOG_CAP_DEFAULTS.mcp`（=50，`49`、
`engine:catalog-caps.js:16-17`），备注截断 300（`54`）。`text()` 必须同步返回，所以读盘走
stale-while-revalidate（`45-46`）。
**单域移植不需要它**：它属于注入/提示词层，且尾句直接点名 `mcp_manager_list` 这类本插件没有的工具
（`88-93` 的 `listToolVisible` 前提），采用时要改文案与 deps；不做注入就整块不引。

---

## 8. 可逐字节 vendored vs 必须新写

### 8.1 可以直接 vendored（无 scene / scope / token 依赖）

判定依据：这 9 个文件里，没有任何一个 import 那个插件的 `scenes/`、`scope/`、`token-config.js`、
`scene-linkage.js` 等模块。实际 import 面只有：`../host-names.js`、`../hub.js`、
`../atomic-write.js`、`../compat/runtime-notes.js`、`../catalog-caps.js`、`./secret-guard.js`、
`./override-blocks.js`、`./disabled-tools.js`（20 条相对 import 实测全部解析成功）。

| 文件 | 结论 | 需要的最小改动 |
| --- | --- | --- |
| `disabled-tools.js` | **逐字节** | 无（已 vendored） |
| `override-blocks.js` | **逐字节** | 无（已 vendored；marker 正则里 `dsh-plugin-tool-management\|dsh-mcp-manager` 两个 owner 名是兼容旧标记，可留） |
| `secret-guard.js` | **逐字节** | 无（已 vendored） |
| `patch-yaml.js` | **逐字节** | 无（已 vendored；只依赖 `host-names` + 上述两个） |
| `tool-visibility.js` | **逐字节** | 无（已 vendored）；工作量全在 §1.1 的 12 个 deps 与 §1.4 的订阅 |
| `state-section.js` | **逐字节** | 无（已 vendored）；但属注入层，非本期必需 |
| `restart-marker.js` | **逐字节** | 无（import `../memories/index-io.js` 由 7 行垫片满足，`engine:memories/index-io.js:7`）；落点随 `engine:hub.js:23` 变成 `connectors/mcp/` |
| `prompt-shadow.js` | **可逐字节**（零 import） | 只需新增该文件；属可选项（§7） |
| `loader-token.js` | **可逐字节**（零 import） | 仅 `PLUGIN_LOADER_ID` 默认值；属令牌域，非本期必需 |

### 8.2 必须新写（参考实现里没有现成模块）

| 要新写的东西 | 为什么不能搬 |
| --- | --- |
| `readJsonFile` / `readJsonFileStrict` / `writeJsonFile` | 原文在 `index.js:3742-3778` 的巨型闭包里（`deps` 只为拆文件而存在），未独立成模块 |
| `withWriteLock` | 同上，在 `index.js` 的 apply 闭包内；本插件无同类设施（实测插件源码里没有 `withWriteLock`/`ensurePaths`/`readJsonFileStrict` 任一符号） |
| `ensurePaths` | 原实现返回 6 个补丁路径字段（profile 探测、`settings.prepareDocument()` 那条路），本模块只用副作用，**新写 3 行即可，不要拖那颗树** |
| 事件接线 + 启动扫描 + 预热顺序 | 在 `index.js:7089-7150,7264-7320`，与技能/子代理/场景/令牌共用同一段 apply，不能整段搬 |
| 守卫本体 | 在 `index.js:7168-7239`，除「停用表 + unknown fail-closed」外还混着会话 verdict、`mcp_manager_switch` 的出路文案、工具表、自主记忆总开关；单域移植只保留 §2.3 那两步 |
| `engine/hub.js` | 已重写（`engine:hub.js:1-38`）：hub 根从 `tool-management/` 改成 `connectors/mcp/`，并改成显式 `setHubHome()` 注入 DSH_HOME |
| `mcp/host.js` 的 deps 适配层 | 已写出（`plugins/dsh-connectors/mcp/host.js:1-193`），但有 7 处与参考契约不符 + 1 处时序记录，见 §10 |
| `boot/reconcile.js` 的备份命名契约 | 引擎要求 `cordis.patch.yml.{global\|profile-<name>}.bak-YYYYMMDD-HHMMSS`（`reconcile.js:81-88`），而 `host.js:22-24,80` 写的是 `cordis.patch.yml.bak-<ISO>`；两者必须对齐，见 §10-6 |
| `mcp.js` 的 HTTP 门面 | 已改成 `{op,args}` 分派（`mcp.js:10-41`，op 表取 `host.manager.ops`）。与参考实现的差别：那边的 MCP HTTP 面经 `installHttpApi` 传入整套令牌门控（`TOKEN`、`tokenMatches`、`BOOT_ID`、`markAccepted/unmarkAccepted`、`WRITE_OPS`、`SENSITIVE_OPS`，`index.js:7336-7341`），此处的 `createMcpHandler` 只做方法/体积/JSON 校验（`mcp.js:19-41`）—— 是否需要补门控属安全评审，不在本规格范围内 |
| `manager.js` 的场景耦合（**不在本期 9 文件内，但会挡住接线**） | `engine:mcp/manager.js:1380-1396,1516-1518,1769-1824` 直接调 `memoriesService.readArchiveSlice()/patchIndex()/sceneLocks()`（场景档案）。好消息：三处都用 `try/catch` 吞掉了（`1398-1399`、`1827`、`1850`），所以 `host.js:134-141` 那个会抛错的 `patchIndex` 垫片**不会**让面板 op 失败，只是场景镜像静默不发生 |

---

## 9. 三个最可能踩空的地方（按影响排序）

1. **用插件级 `tools` 引用调 `restrict`** → 必抛 `requires a scoped context`。`restrict`/`section`
   这类「按调用方 scope 生效」的 API 靠 Cordis traceable 代理把 `this.ctx` 重绑成调用方
   （`harness:vendor/cordis/src/utils.ts:165-176`、`reflect.ts:233-235`），所以必须
   `agent.ctx.get('tools')`，并把插件级引用只用于 `schemas()`/`get()`/`guard()`（§2.3-1）。
2. **deny 名单按字符串拼公开名**：`publicToolName` 会在非法字符/超长时归一化并追加 12 位哈希
   （`harness:packages/mcp/mcp-client/src/tools.ts:81-87`），而 `disabledToolNames` 是拼接
   （`tool-visibility.js:250-257`）+ `registered.has` 过滤（`810`）→ 这类工具既不会被隐藏也不会被
   拦截（停用表仍写着它，但匹配不上）。逐工具名单必须从 `schemas()` 的真实公开名派生；
   `*` 通配走前缀匹配（`794-797`）不受影响。
3. **`restrict` 整份名单抛错的传染性**：一个过期/未知名字 → 全部工具重新可见
   （`harness:…/tools/src/index.ts:1122-1126`、`tool-visibility.js:636-638`）。必须在**装层前一刻**
   再问一次 `tools.get`（`639-646`，同步段 `514-523` 同理），并且装层失败要有去重上报
   （`692-705`），否则 `tools/change` 十几次/秒会把日志刷爆。

其余两个次要风险：装层自激（`818-829` 的「绝不无条件 lift」，`tools/change` 由 `store.ts:260-262`
在装/撤时都会发）；agent 自己作用域里注册的 MCP 工具无法被 `restrict` 命名或裁掉（§2.4）。

---

## 10. 当前接线的实测偏差（快照 2026-11-27 12:05）

对象：`plugins/dsh-connectors/mcp/host.js:1-193`（deps 适配）与
`plugins/dsh-connectors/index.js:108-109,195-211`（构造与订阅）。按影响排序，每条给出
「与契约的差异 / 后果 / 修法 / 验收」。

### 10-1 `'absent'` 冒充 `'missing'` —— 全新安装下所有 MCP 工具被判为停用（**最严重**）

- 差异：`host.js:107` 返回 `{status:'absent'}`、`:110` 空文件也返回 `'absent'`；契约是
  `{status:'missing'}`（`index.js:3762-3763`）。
- 后果链（四步，全部有据）：`readDisabledToolsOnce` 原样透传状态（`tool-visibility.js:89-93`）→
  `disabledToolsState()` 只把 `ok|missing` 当 ok（`46-51`）→ 于是「侧车文件还没生成」这一**正常初态**
  变成 `unknown`，`manager.isToolDisabled()` 对任何 `mcp__*` 一律返回 `true`
  （`manager.js:2268-2274`，接上 guard 就是「所有 MCP 工具被拒」）→ `publishDisabledToolsNotes`
  走 else 分支，面板永久显示「MCP 停用表不可读」（`56-88`，`67-69`）。
  同时 `applyToolRestrictions` 的 unknown 判据是 `corrupt || unreadable`（`761`），`'absent'` 不命中，
  于是可见性那一半什么都不摘 —— **面板说表坏了、可见性却没反应**，两处口径互相矛盾。
- 修法：ENOENT → `{status:'missing'}`（`tool-visibility.js:50` 与兼容出口 `145-158` 都是按它写的）。
- 验收：删除 `$DSH_HOME/connectors/mcp/mcp-disabled-tools.json` 后启动，`mcpm-list` 的
  `disabledState` 为 `ok`，MCP 工具可见且可调用。

### 10-2 空文件被当成空表（fail-open）

`host.js:110` 把 `text.trim() === ''` 当 `absent`；契约里空文件走 `JSON.parse` 抛错 → `corrupt`
（`index.js:3766-3772`）。修掉 10-1 之后，一次截断/半写就会让所有停用工具**静默复活**。
修法：删掉那一行判断。验收：写入空文件后启动，`disabledToolsIssue()` 为 `corrupt` 且 MCP 工具被拒。

### 10-3 未剥 BOM

`host.js:112` 直接 `JSON.parse(text)`；契约先 `text.replace(/^\uFEFF/, '')`（`index.js:3768`）。
方向安全（fail-closed），但 Windows 编辑器存过的侧车会被判 corrupt、逼用户重置。修法：照抄那一步。

### 10-4 侧车丢了 `0600` 与结尾换行

`host.js:118-121` 是 `writeFileAtomically(path, JSON.stringify(value, null, 2))`；契约是
`…+ '\n'` 且 `{ mode: 0o600 }`（`index.js:3774-3778`，注释明说侧车是私有配置、POSIX 按 0600 落盘）。
修法：补 `'\n'` 与 `{ mode: 0o600 }`（`engine:atomic-write.js:29-39` 已支持 `options.mode`）。
验收：POSIX 下侧车权限为 `-rw-------`。

### 10-5 执行侧没有任何 `tools.guard`

`plugins/dsh-connectors/index.js` 全文无 `guard`。契约是「看不见 **且** 调不到」两侧同时成立
（`tool-visibility.js:25-29`），而可见性半边在三种情况下都会漏：restrict 不可用（§1.6）、
公开名被哈希归一化（§2.4-2）、工具注册在 agent 自作用域（§2.4-1）。
现成判据已在 manager 出口：`isToolDisabled(name)`（`manager.js:2268-2274`，unknown 时对 `mcp__*`
一律 true）与 `disabledToolsState()`（`2255`）。
修法：`ctx.effect(() => ctx.get('tools').guard(fn), '…')`，文案面向模型、不出现插件内部词汇。
验收：把某工具写进停用表后，即使该名字因归一化没被摘掉，调用也返回拒绝理由（而不是执行）。

### 10-6 备份命名与 `reconcile.js` 的期望不一致 → 重启收尾永远 `unknown-before`

`reconcile.js:81-88` 只认 `cordis.patch.yml.global.bak-<yyyymmdd-hhmmss>` 与
`cordis.patch.yml.profile-<name>.bak-<…>`；`host.js:22-24,80` 写入的是
`cordis.patch.yml.bak-<ISO，含 T/Z>` —— 层级标签缺失、时间戳格式不符，两处都不匹配。
于是 `listPatchBackups` 恒为空 → `beforeDisabled === null` → 返回 `unknown-before` 并**保留现场**、
清不掉标记（`reconcile.js:132-136`）。表现：上次重启被打断的服务器一直停在停用态，
每次启动只多一条「读不到重启前状态」的 warn。
修法：`backupPatch` 按 `level` 打上 `.global` / `.profile-<name>` 标签，时间戳改成
`yyyymmdd-hhmmss`（与 `listPatchBackups` 的正则一致）；`writePatch` 每次改前都备份这一点已满足
（`host.js:87-91`），所以「阶段 1 之前那份」必然存在。
验收：手工制造半态（补丁里该条目 `disabled: true` + `mcp-restart-state.json` 里 `phase:1`、
`pid` 填已死进程）→ 重启后该条目回到重启前状态，且标记文件被清掉。

### 10-7 没有 `tools/change` 订阅

`index.js:195-211` 只订阅 `agent/created` / `agent/disposed` 并跑一次预热。
写路径自己会 `applyToolRestrictions`（`tool-visibility.js:382-383`；`mcpmRemove` 也一样，`manager.js:1841`），
所以「面板拨开关」能生效；但**之后**才挂载/卸载的 MCP 实例（`mcp-client` 的 `syncTools` 注册/注销，
`harness:packages/mcp/mcp-client/src/tools.ts:113-160`）不会触发重算。
参考实现靠 `tools/change → scheduleToolRestrictions()`（`index.js:7306-7320`，去抖在
`tool-visibility.js:842-849`）。`host.js:163-192` 目前没转发 `scheduleToolRestrictions`
（manager 出口有，`manager.js:2291`）。修法：补转发 + `ctx.on('tools/change', …)`。

### 10-8 预热不阻塞（**与参考同形，不是偏差**）

`index.js:196-202` 把 `warmUp()` 排进微任务、紧接着同步扫 `agents.list()`；参考实现一模一样：
`mcp.warmUp().catch(...)` **不 await**（`index.js:7090-7103`），随后同步 `agents.list()` 扫一遍
（`7136-7139`）。所以这条不是移植引入的偏差，记在这里只为免下一轮被当成缺陷。
真实影响：`attachAgent` 的同步段在 `desiredNames` 还空时不装层（`tool-visibility.js:539-540`、
`608-619`），首次装层要等预热里那次 `applyToolRestrictions` 完成 —— 两个实现都接受这个窗口。
若要保证「首轮工具表就一定正确」，得把 `warmUp()` 变成 `await`，但本仓 Loader 是否允许
async `apply` 尚未核实（`UNCLEAR`），不建议为这个窗口改动。
