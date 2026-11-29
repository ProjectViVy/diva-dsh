# MCP 宿主侧移植规格（源：dsh-plugin-tool-management 0.23.0 → plugins/dsh-connectors）

只读研究产出。引用格式 `文件:行号`，文件根为
`.workspace/tool-management-ref/package/lib/`（下文省略前缀，只写 `manager.js:…` 这类相对名）。
未看清的一律写 `UNCLEAR`，不猜。

---

## 0. 现状：引擎已经整车拷贝进来了，只缺两个模块

`plugins/dsh-connectors/mcp/engine/` 下 14 个 `.js` 与参考实现**逐字节相同**（已核 hash）：
`mcp/manager.js` = `EE03D8AA…CD9F5`（与 `mcp/manager.js` 全文 2307 行一致）、`host-names.js` =
`AD1C1B8E…BADC`。目录内容：

```
mcp/engine/host-names.js  stale-write.js  catalog-caps.js  compat/runtime-notes.js
mcp/engine/mcp/{manager,patch-yaml,secret-guard,override-blocks,disabled-tools,
                state-section,tool-visibility,restart-marker,loader-token,prompt-shadow}.js
```

因此「移植」不是重写这 2300 行，而是**补宿主接线 + 摘掉无关域**。当前引擎里只有两处 import
指向不存在的文件（其余 import 自洽）：
| 断点 | 谁在引 | 参考实现里它的职责 |
| --- | --- | --- |
| `../hub.js` (→ `hubPath`) | `manager.js:23,313`；`restart-marker.js:23,28` | `$DSH_HOME/tool-management/` 的路径拼接（`hub.js:50-58`），内部还依赖 `skills/homes.js:10-12`（`resolveDshHome`）与 `paths.js` |
| `../memories/index-io.js` (→ `writeFileAtomically`) | `restart-marker.js:22` | 同目录临时文件 + `renameWithRetry` 原子写（`memories/index-io.js:26-39`） |

这两处**不需要**拖进整棵 memories / skills 依赖树：`hubPath(name) = join(DSH_HOME, 'tool-management', name)`
（`hub.js:52-58` + `skills/homes.js:10-12`），`writeFileAtomically` 只有 14 行（`memories/index-io.js:26-39`，
临时名 `.{basename}.dsh-rules-{uuid}.tmp`，rename 走 `renameWithRetry`：最多 6 次、`delayMs*attempt` 退避、
瞬时代码集 `EACCES/EBUSY/EPERM`，`skills/core-util.js:16,61-82`）。建议落成
`mcp/engine/hub.js`（3 行）+ `mcp/engine/atomic-write.js`（约 20 行），**不要**改引擎里任何 import 行
（改了就失去"与上游逐字节可比"的价值）。

目标插件现有接线（可作为新 deps 的落点）：`plugins/dsh-connectors/index.js:27`（`DSH_HOME`）、
`:90`（`ctx.get('tools')`）、`:94-107`（`localGuard` 同源/本机校验）、`:166-173`（`webServer.register`
挂 `/dsh-connectors/api/mcp`）、`mcp.js:19-44`（现存只读清单，将被子系统取代）。

许可与归属：`mcp/engine/mcp/LICENSE` 是上游的 MIT 副本，必须随代码保留；`mcp/engine/` 目录头部
建议加一份 `PROVENANCE.md`（上游包名 + `0.23.0` + 各文件 sha256），否则下次同步无法判断"我们改过哪几行"。

---

## 1. `createMcpManager(deps)`：完整 deps 契约

工厂签名 `createMcpManager(deps)`（`manager.js:136`），入口立即解构 **13 个必需键**
（`manager.js:138`）：

```js
const { readJsonFile, readJsonFileStrict, writeJsonFile, ensurePaths, withWriteLock, message,
        tools, pluginInventory, settings, readPatch, writePatch, memoriesService, wait } = deps;
```

另有 **11 个可选键**（传 `undefined` 时代码走降级分支，`manager.js:143-154`、`445-452`、`1673`、`1699`）。

### 1.1 必需键

| # | key | 期望形状 | manager 在哪儿用、怎么用 | 我们（只有 `ctx.get('tools')` + DSH_HOME、无 session/scope/scene）的替代 |
| --- | --- | --- | --- | --- |
| 1 | `readJsonFile(abs)` | `async → any \| null`，**吞掉一切读错**（不存在/坏 JSON 都是 `null`）（`index.js:3742-3749`） | 备注/设置/已知工具的宽松读：`manager.js:331,402`、`tool-visibility.js:268` | 保留：3 行 `try{JSON.parse(readFile)}catch{return null}` |
| 2 | `readJsonFileStrict(abs)` | `async → {status:'ok',value}\|{status:'missing'}\|{status:'unreadable',error}\|{status:'corrupt',error}`；BOM 先剥（`index.js:3756-3773`） | 停用表/备注/设置的**写前读**：`manager.js:342,413,2211`、`tool-visibility.js:90,303` | 保留，语义不可简化（corrupt vs missing 是安全判据） |
| 3 | `writeJsonFile(abs,data)` | `async`；`JSON.stringify(data,null,2)+'\n'`，`mode:0o600`，走原子写（`index.js:3774-3778`） | 全部侧车落盘：`manager.js:352,429,1503,1524,1839,1969,2200,2218`、`tool-visibility.js:284,377` | 保留；底层换成 §0 的 `atomic-write.js` |
| 4 | `ensurePaths()` | `async → {home, profileDir, profileName, projectPatch, globalPatch, bundlePatch}`，进程内缓存（`index.js:3362-3483`） | 每次补丁读写前都要：`manager.js:178,229,365,770,811,858,881,1176,1263,1544,1748,1886,1935,1988,2188` | **必须重写**：见 §4.1（`settings.prepareDocument()` 那条路径我们没有，但纯 fs 的 profile 探测可原样搬 `index.js:3453-3470`） |
| 5 | `withWriteLock(fn)` | `async → fn()`，**同一条异步链上可重入**（`AsyncLocalStorage`，`index.js:280-288`）；外层还叠跨进程文件锁 `hub-lock`（`index.js:265`） | 所有写路径 + 停用表读改写：`manager.js:366,411,1226,1353,1552,1585,1675,1702,1756,1887,2012,2189,2210` | **必须照抄可重入语义**：`writeNoteUnderLock` 明确"必须在调用方持锁时调用，自己再取锁会自锁"（`manager.js:337-339`），且 `mcpmEdit` 在锁内写侧车（`manager.js:1503`）、`mcpmImport` 整批持一次锁（`manager.js:2012`）。用 `AsyncLocalStorage` 或等价 token；纯 promise 链会死锁。跨进程文件锁可后置（单进程面板场景风险低，但 `$DSH_HOME` 被 web+desktop 共用时是真问题，`index.js:262-264`） |
| 6 | `message(e)` | `(e)=>string`，`e.message ?? e`（`index.js:261`） | 所有错误文案 | 保留（1 行） |
| 7 | `tools` | 宿主 tools 服务：`schemas(): Promise<ToolSchema[]>`（`manager.js:467,929`）、`get(name)`（`tool-visibility.js:639-646`）；**不含** restrict/guard（那两个在 agent scope 上，见 §6） | 枚举 live 工具、算计数、drift 上报、restrict 前过滤 | 保留。注意 `dsh-connectors/mcp.js:22` 现在**同步**调用 `tools.schemas()`，而引擎 `await` 它（`manager.js:467`）—— `await` 对同步返回值无害，但 `UNCLEAR` 我们这版 host 的 `schemas()` 是否返回 Promise，接线时两种都接受 |
| 8 | `pluginInventory` | 宿主服务（`ctx.get('pluginInventory')`，`index.js:245`）：`list(): Promise<{entries:[{entryId, moduleName, enabled, fiberPhase}]}>`。用法见 `manager.js:210-211,838-849,1084-1090`；`entryId` 可能带 `profile:` 前缀，故 `bareEntryId` 取最后一个 `:` 之后（`manager.js:205`） | 判定「loader 里在跑什么」、重启/删除后等 loader 收敛 | **强烈建议保留**：没有它，「已启用但没跑起来」「重启有没有生效」「删掉后是否真被摘除」全部无法回答（`manager.js:1095-1104`、`1686-1693`、`1862-1866`）。若我们的 host 不暴露该服务，则传 `null` → 相关分支整体跳过，`mcpm-restart` 退化成"改两遍补丁 + `wait(1500)`"（`manager.js:1738-1739`），且 `live` 字段永缺 |
| 9 | `settings` | 仅用 `prepareDocument(): Promise<string>`（返回**现存 profile 补丁的绝对路径**）（`index.js:3374-3393`） | 只被 `ensurePaths` 用 | **可整块丢弃**：改用 §4.1 的纯 fs 探测；但必须保留 `index.js:3432-3443` 那三条自检（推导出的 home 存在、其下有 `profiles/`、profile 补丁存在），否则 profile 目录指错会让整页失明 |
| 10 | `readPatch(abs)` | `async → 文件全文`；`FS_NOT_FOUND` 返回 `''`（不是抛）（`index.js:3496-3506`） | 所有读补丁路径 | 保留；用 `readFile` + `ENOENT → ''` |
| 11 | `writePatch(abs,content)` | `async`；**唯一改宿主配置的出口**：`sandboxPolicy.resolve({mode:'danger-full-access'})`（`index.js:3680`）→ 读旧内容 → `checkPatchWrite(previous,content)` 不放行就抛（`3688-3690`）→ 旧内容与新的不同才备份（`3692-3699`）→ 临时文件 `abs+'.'+uuid+'.dsh-tmp'` + `renameWithRetry` 原子替换、失败删临时文件（`3700-3713`） | 19 处调用面（`index.js:3673-3677`） | 保留三层语义：**写前校验**、**动手前备份**、**原子替换**。沙箱策略那行按我们宿主的写权限机制替换（`UNCLEAR` dsh-connectors 的写权限是否需显式升级；引擎里 `writePatch` 是注入的，改它不影响引擎代码） |
| 12 | `memoriesService` | 场景档案引擎：`readArchiveSlice()`（`manager.js:1383,1769`）、`patchIndex(patch)`（`1518,1824`）、可选 `sceneLocks()`（`1783`） | **只**服务于改名换键（`1380-1400`）与删台清引用（`1771-1827`） | **可丢弃**：两处都包在 `try/catch` 里且注释写明失败不影响主流程（`1399`、`1827`）。传 `undefined` 即可（`renaming` 分支会因 `readArchiveSlice()` 抛错而跳过）。**但**：`manager.js:1383` 与 `1518` 直接调用，没有 `?.`，所以必须传一个**空实现对象**（`{readArchiveSlice:async()=>null, patchIndex:async()=>{}}`）或在小改时加守卫；传 `undefined` 会 TypeError（被 `try` 吞掉，但不干净） |
| 13 | `wait(ms)` | `(ms)=>Promise`，参考实现是 `ctx.timeout(ms)`（`index.js:260`） | 轮询等待：`manager.js:225,1694,1739` | 保留（`ms => new Promise(r => setTimeout(r, ms))`） |

### 1.2 可选键（全部可删，删了就走降级分支）

| key | 参考形状 | 用途（行号） | 不传的后果 |
| --- | --- | --- | --- |
| `listToolVisible` | `(agent)=>boolean` | 状态段尾句是否点名 `mcp_manager_list`（`manager.js:145`） | 默认 `true`（`state-section.js:274`） |
| `controlVisible` | `(agent)=>boolean` | 同上（控制面工具）（`manager.js:146`） | 默认 `true`（`state-section.js:275`） |
| `catalogCaps` | `()=>{mcp:number,…}` | 状态段条数上限（`manager.js:148`；厂值 `catalog-caps.js:11-21`，`mcp:50`） | 用 `state-section.js` 的 `DEFAULT_MCP_MAX_ENTRIES` |
| `sessionHiddenServer` | `(agent,serverName)=>boolean` | 本会话隐藏整台（`manager.js:151`） | 无会话层 → 不隐藏 |
| `sessionToolVerdictFor` | `(agent)=>(server,tool)=>'allow'\|'deny'\|undefined` | 逐工具会话判定（`manager.js:153`） | 无覆盖 |
| `pluginHiddenTools` | `()=>string[]` | 与 MCP 停用名单**合并成一次** `restrict`（`manager.js:447`） | 只 restrict MCP 名单 |
| `carrierHiddenTools` | `(agent)=>Promise<string[]>` | 有官方等价物时让位（`manager.js:448`） | 不叠加 |
| `isPluginToolName` | `(name)=>boolean` | 观测日志判自家工具，避免刷屏（`manager.js:449`；`tool-visibility.js:665-673`） | 不刷那行 warn |
| `sessionMcpOverlay` | `(agent,registered)=>Promise<{deny?,allow?}>` | 会话层 deny 追加 / allow 回拨（`manager.js:450`） | 无会话层 |
| `sessionToolTableOverlay` | `(agent)=>Promise<{deny?,allow?}>` | 模型工具表按对话走（`manager.js:451`） | 同无 |
| `bootId` | `()=>string` | 重启标记区分"本轮启动"与"上个进程"（`manager.js:1673,1699`） | 只剩重启中断收尾失效（见 §7-3），其余正常 |

**给移植方的结论**：最小可用 deps 集合 = 上表 13 项中的
`readJsonFile / readJsonFileStrict / writeJsonFile / ensurePaths / withWriteLock / message / tools /
readPatch / writePatch / wait`（10 项）+ 两个空桩（`pluginInventory: null`、`memoriesService: {readArchiveSlice,patchIndex}`）。
若不做「重启后自动收尾」和「运行态显示」，`pluginInventory` 可以不接。

---

## 2. 返回面：signature / 返回形状 / 错误码 / 功能映射

返回对象见 `manager.js:2231-2306`，三块：`ops`（19 个）、`stateCatalog`（4 个方法）、23 个直出函数。
**注意**：返回面比 ops 大得多——很多出口是给同插件其它域用的（`manager.js:11-14`），移植时可只留 ops。

### 2.1 ops（`{op, args}` 协议入口，`manager.js:2233-2252`）

| op | args | 成功返回 | 失败/边界 | 功能 |
| --- | --- | --- | --- | --- |
| `mcpm-list` | 无 | `{ok:true, rows[], disabledState:'ok'\|'unknown', disabledIssue, paths:{project,global,home,profile}, patchStamps:{project?,global?}, errors[], warnings[]}`（`1152-1162`） | 单层补丁读失败 → `errors` 记一行，仍 `ok:true`（`895-900`） | 清单（**打码**） |
| `mcpm-reveal` | 无 | 同上，**明文** env/headers/url（`538-540`、`508-524` 的 `reveal` 分支） | 同上 | 清单（明文；参考实现把它单列成 op 以便挂 token 门禁，`533-537`） |
| `mcpm-note` | `{id, note}` | `{ok:true, notes:{id:note}}`（`341-359`） | `缺少 id`；`MCP 备注文件损坏\|不可读，已拒绝保存：…`；`备注保存失败: …` | 备注（编辑/新增同用） |
| `mcpm-settings` | `{}` 或 `{set:true, pollIntervalMs?, toolDescriptionMaxLength?, requireConfirmForModelRuleWrite?, requireConfirmForModelSubagentRun?}` | `{ok:true, settings:{…}}`（`407-437`） | `MCP 设置文件损坏\|不可读，已拒绝保存：…`；`设置保存失败: …` | 设置（写入夹在 2000–60000 / 0–2000，`370-371,383-397`） |
| `mcpm-tool-enabled` | `{serverName, tool, enabled}` | `{ok:true, serverName, disabled:string[]}`（`tool-visibility.js:347-385`） | `serverName 不合法`／`tool 名称不合法`（正则 `^[A-Za-z0-9_-]{1,32}$` / `{1,128}`，`350-353`）；`{ok:false, code:'mcp-disabled-unreadable', error:…}`（`360-365`）；`保存失败: …` | 逐工具开关 |
| `mcpm-tools` | `{serverName}` | `{ok:true, tools:[{name,description,enabled,parameters:[{key,required,type,description?}],stale?}], disabledState, disabledIssue}`（`545-628`） | `serverName 不能为空`；`schemas()` 抛错 → `{ok:false,error:message(e)}`（`550-555`） | 单台工具预览/勾选 |
| `mcpm-tools-refresh` | `{serverName}` | 同 `mcpm-tools`，可加 `warning`（`642-761`） | 30s 超时：`等待超时：X 在 30 秒内没有注册任何工具（…）`（`735`）；`未找到服务器: X`（`672`）；`该服务器不驻留在补丁文件（level=…）…`（`674`） | 刷新（服务器未跑时临时启用，事后恢复，`681-760`） |
| `mcpm-add` | `{serverName, transport?, level?, url?, headers?, command?, args?, env?, enabled?, note?}` | `{ok:true, row:{id,serverName,transport,level,disabled}, warning?}`（`1175-1261`） | `serverName 需为 1-32 位 [A-Za-z0-9_-]`（`1181`）；`serverName "X" 已存在`（`1185`）；`url 需为 http(s):// 开头的地址`（`1206`）；`URL 里的 userinfo / 查询串 / 片段是打码占位符（新增条目没有原值可恢复）…`（`1211-1213`）；`command 不能为空`（`1220`）；`读取补丁失败: `／`写入补丁失败: `（`1232,1248`） | 新增 |
| `mcpm-edit` | `{id, level, serverName, transport, url/headers 或 command/args/env, expectedStamp?}` | `{ok:true, warning?}`（`1540`） | `缺少 id`；`未找到条目 X`；两条校验同上；`serverName "X" 已被其他服务占用`（`1277`）；**并发**：`{ok:false, code:'stale-write', current:{stamp}, error:'文件已在别处被修改，本次保存没有写入。请重新加载后再改，或选择覆盖保存。'}`（`stale-write.js:15,41-58`；调用点 `manager.js:1309-1311`）；`读取补丁失败，无法校验是否被并发修改：X`（`1319`）；层级迁移回滚文案（`1413,1424,1446`）；`逐工具停用项迁移失败（改名已回滚）: …`（`1509`）；`运行时快照迁移失败（改名已回滚）: …`（`1534`） | 编辑（含改名、跨层迁移） |
| `mcpm-set-enabled` | `{id, level:'global'\|'project', enabled}` | `{ok:true}`（`1575`） | `缺少 id 或 level`（`1548`）；`未找到条目 X`（`1550`） | 整台启停 |
| `mcpm-set-all` | `{enabled, level?}` | `{ok:true, enabled, changed:string[]}` 或 `{ok:true, …, partial:true, warning:'部分层级未能改写：…'}`（`1630-1634`） | 全失败：`{ok:false, error:'所有补丁都未能改写：…', changed}`（`1633`） | 批量启停 |
| `mcpm-restart` | `{id, level}` | `{ok:true}` 或 `{ok:true, warning}`（`1745`） | `缺少 id 或 level`；`未找到条目 X`；warnings：`loader 未在 5 秒内停用/重新启用该服务`、`重启等待窗口内该服务被重新启用…`、`恢复重启前状态失败（该服务可能停留在停用态）：…`（`1692,1710,1725,1735`） | 重启 |
| `mcpm-remove` | `{id, level}` | `{ok:true, warning?}`（`1871`） | `缺少 id 或 level`；warnings：`宿主 loader 清单未在 5 秒内摘除该条目…`、`已同步摘掉 N 个场景档案里对它的引用（…）`、`场景 … 已锁定，档案里对它的引用保留未动…`、`MCP 停用表不可读，未清理…`（`1833,1865,1868,1870`） | 删除 |
| `mcpm-compact` | 无 | `{ok:true, removed:number, ids:{id:n}, files:string[]}`（`1885-1921`） | 无（读失败的层当空串 `1895-1897`） | 整理补丁覆盖块 |
| `mcpm-disabled-reset` | 无 | `{ok:true, forensics:string, issue:'corrupt'\|'unreadable'}`（`tool-visibility.js:246`） | `停用表当前可读（未损坏 / 未不可读），重置入口只在状态异常时可用；未改动任何东西`（`227`）；取证失败文案（`tool-visibility.js:191,199`；`manager.js:1170`） | 恢复入口（**仅**损坏时可用） |
| `mcpm-export` | `{outDir?, dryRun?}` | `{ok:true, json, savedTo:string\|null}`（`1951-1952,1985`） | `导出目录需为绝对路径`（`1955`）；`落盘失败：…`（`1983`，**带 json**） | 导出 |
| `mcpm-import` | `{json, conflict?:'overwrite'}` | `{ok:true, added[], overwritten?[], skipped:[{id,reason}], warning?}`（`2145`） | `JSON 解析失败: …`（`1995`）；`导入内容格式不正确：需要数组或 { rows: [...] }`（`1999`）；逐条 reason：`条目不是对象`、`serverName 非法: X`、`serverName 已存在`、`id 已存在`、`覆盖旧条目失败（已回滚）: …`、`写入失败（已回滚）: …`、`URL 里的 userinfo / 查询串 / 片段是打码占位符，且没有原值可恢复…`（`270,274,2045,2049,2060,2094,2129`） | 导入 |
| `mcpm-parse-patch` | `{text}` | `{ok:true, rows:[{id,disabled,config}]}`（`2162`） | `没有内容`（`2158`）；`内容过长（N 字符，上限 200000）…`（`2159-2161`，上限常量 `134`） | 导入弹窗的 YAML 片段解析（纯字符串，`2155-2164`） |

### 2.2 直出函数（`manager.js:2253-2306`），按功能标注

| 出口 | 签名/返回 | 谁在用（功能） | 移植建议 |
| --- | --- | --- | --- |
| `readDisabledTools(force?)` | `async → 表`；坏表抛 `DisabledToolsUnavailableError`（`tool-visibility.js:151-158,88-96`） | 场景引擎 | 留在引擎里，op 层不必用 |
| `readDisabledToolsResult(force?)` | `async → {status:'ok',value,warnings}\|{status:'missing'}\|{status:'corrupt',error}\|{status:'unreadable',error}`（`tool-visibility.js:95-144`） | 清单/预览/守卫 | **保留**（四态是安全核心） |
| `disabledToolsState()` / `disabledToolsIssue()` | `'ok'\|'unknown'` / `'corrupt'\|'unreadable'\|null`（`46-55`） | 守卫热路径、清单 | 保留 |
| `readKnownMcpTools(force?)` | `async → {server:[{name,description?}]}`（`tool-visibility.js:264-281`） | 未运行服务器的兜底 | 保留 |
| `readNotes(force?)` | `async → {loaderId: string}`（`328-335`） | 清单 `notes` 字段 | 保留 |
| `readPluginSettings(force?)` | `async → settings`（`398-406`） | `mcpm-tools` 描述截断（`556`） | 保留 |
| `mcpmListView()` | = `mcpmRowsWithNotes(false)`（`530-532`） | 注入段/状态段 | 保留 |
| `mcpmRowsWithNotes(reveal)` | `async → 同 mcpm-list`（`501-528`） | 状态段数据源 | 保留 |
| `configuredServerNames()` | `async → string[]`，只读补丁（`769-789`） | 切分候选、对账 | 保留 |
| `configuredServerStates()` / `…Detailed()` | `async → [{serverName,disabled}]` / `+ {complete:boolean}`（`796-856`） | 会话覆盖、兼容页 | 可删（无会话层） |
| `patchServerRows()` | `async → [{id,serverName,level,disabled}]`（`858-879`） | 场景联动/对账 | 可删 |
| `isToolDisabled(name)` | `(name)=>boolean`；`unknown` 时 `mcp__*` 一律 `true`（`2268-2274`） | **执行侧守卫**（`index.js:7206`） | 保留（若做逐工具拦截） |
| `disabledToolSummary()` | `{servers, tools, state, issue}`（`2276-2289`） | 功能总览 | 可删 |
| `writeDisabledTools(entries,{reason})` | `async`，锁内 strict 读 + 取证 + 写 + 缓存 + 重排（`2186-2204`） | 场景进出 | 可删（`reason:'scene-apply'/'scene-restore'` 是场景语义，`2187,2192`） |
| `updateNotes(mutate)` | `async`，锁内读改写（`2209-2221`） | 场景备注 | 可删 |
| `warmUp()` | `async`，首读停用表 + 应用限制（`2223-2226`） | `apply()` 启动 | **保留**（否则 `disabledToolsState()` 首读前是 `unknown`，见 §7-5） |
| `scheduleToolRestrictions()` / `applyToolRestrictions()` | 同步排程 / `async` 应用（`tool-visibility.js:741-850`） | 可见性半边 | 见 §6（依赖 scoped ctx） |
| `attachAgent(agent)` / `detachAgent(agent)` | 每 agent 装/撤一层 restrict（`tool-visibility.js:716-739`） | 逐 agent 可见性 | 无 session/scope 系统则退化为 no-op |
| `isRowDisabledPublic(id, level)` | `async → boolean`，每次重新读盘（`1643-1652`，注释 `2295-2296`） | 启动对账 | 保留（重启收尾要用） |
| `effectiveDisabledIn(content,id)` | `(string,id)=>boolean\|null`，纯函数、异常吞成 `null`（`1638-1641,2298-2305`） | 启动对账 | 保留 |
| `dispose()` | 清可见性定时器（`2228-2230`→`tool-visibility.js:851-857`） | 卸载 | 保留（接 `ctx.effect` 的 disposer） |
| `stateCatalog` | `{text(agent), pending(agent), refresh(), warm()}`（`state-section.js:348-356`） | 上下文注入段 | **可删**（注入域功能，`manager.js:139-154` 只是转发） |

### 2.3 功能 → 最小 op 集

- 清单：`mcpm-list`（+ `mcpm-reveal` 若要明文）
- 新增：`mcpm-add`（备注可并进 `note` 参数，`1253-1258`，省一次 `mcpm-note`）
- 编辑：`mcpm-edit`（+ `mcpm-tools` 给勾选区）
- 删除：`mcpm-remove`
- 整台启停：`mcpm-set-enabled`、`mcpm-set-all`
- 逐工具开关：`mcpm-tool-enabled`（+ `mcpm-tools` / `mcpm-tools-refresh` 取名单）
- 导入/导出：`mcpm-import`、`mcpm-export`、`mcpm-parse-patch`
- 重启：`mcpm-restart`（+ `isRowDisabledPublic`/`effectiveDisabledIn` 若做启动对账）
- **备份：manager 没有 backup op**。备份是 `writePatch` 的副作用（`index.js:3692-3699`），列出/清理在
  另一个域：`backups-list` → `{ok:true, files:[{name,level,mtime,size}], total, totalSize}`、
  `backups-clean` → `{ok:true, removed, kept, failedCount?, failedNames?}`（`ops/compat.js:449-473`），
  参数 `{del:{'global':n,'profile:web':n,'legacy':n}}`，`n∈[1,20]` 且非法值一律忽略（`453-465`）。
  移植时这两个 op 必须一并接（或自建），否则"改坏了补丁没有回滚入口"。

---

## 3. 侧车文件（全部在同一个目录）

目录：`join(DSH_HOME, 'tool-management')`（`hub.js:50-58` + `skills/homes.js:10-12`；
`DSH_HOME` 缺省 `~/.dsh`）。参考实现里侧车路径只有一个入口 `mcpSidecar = (name)=>hubPath(name)`
（`manager.js:313`），重启标记走同一个 `hubPath`（`restart-marker.js:27-29`），备份走
`hubBackupDir()` = `<hub>/backups`（`hub.js:60-62`、`index.js:3544-3556`）。**所以想换落点只需改一个函数**
（`mcpSidecar`）——但注意文件名与 `hub.js:23` 的目录清单、`hub.js:84-97` 的旧名迁移表是绑定的。

| 文件 | 形状 / 默认 | 读法 | 损坏处理 |
| --- | --- | --- | --- |
| `mcp-notes.json`（`manager.js:307`） | `{ "<loaderId>": "<非空字符串>" }`；空/非字符串条目在读时丢弃（`316-327`）；**空 note = 删键**（`347-350`）；键按 loader id（改名不丢，`298`） | TTL 3s 缓存（`306,328-335`） | 读：宽松（坏 → 空表）；**写：`readJsonFileStrict`，corrupt/unreadable 直接拒写**，文案 `MCP 备注文件{损坏\|不可读}，已拒绝保存：…`（`342-345`） |
| `mcp-settings.json`（`308`） | `{pollIntervalMs, toolDescriptionMaxLength, requireConfirmForModelRuleWrite, requireConfirmForModelSubagentRun}`；默认 `{5000,0,true,true}`（`372`），夹取 `[2000,60000]` / `[0,2000]`（`370-371,383-397`）。`0` 描述长度 = 全留（`386-387`） | TTL 3s（`398-406`） | 写前 strict 读；corrupt/unreadable → `MCP 设置文件…已拒绝保存：…`（`413-416`） |
| `mcp-disabled-tools.json`（`309`） | `{ "<serverName>": ["<toolName>"…] }`，`"*"` = 整台停用（`manager.js:66-75,561-562`）；serverName ≤128、无控制字符、非原型键；toolName `^[A-Za-z0-9_-]{1,128}$`，`*` 例外（`disabled-tools.js:9-11,35-43,50-86`） | strict 读 + 结构校验 `classifyDisabledTools`（四态，`tool-visibility.js:89-144`） | **missing = 空表；corrupt / unreadable = unknown = fail-closed**（所有 `mcp__*` 拒绝：`tool-visibility.js:46-51`、`manager.js:2268-2274`）。结构错误：（顶层非对象 / 值非数组 / 条目非字符串 / 空名 / proto 键）→ corrupt；**名字不合格式只 warning 并保留**（`disabled-tools.js:44-48,75-78`）。自动取证副本 `<file>.corrupt-<ISO 去冒号点>`，同一份坏文件只复制一次（size+mtime 为键），**copy 不 rename**（`tool-visibility.js:159-194`） |
| `mcp-known-tools.json`（`310`） | `{ "<serverName>": [{name, description?}] }`；`normalizeKnownTools` 丢弃非法名/重复、按 name 排序（`manager.js:39-57`）；空列表读时整键丢弃（`tool-visibility.js:270-278`） | 宽松读 + TTL 3s（`tool-visibility.js:264-281`） | 宽松（坏 → 空表，无告警）；写走 `mutateKnownMcpTools` 的锁内读改写（`301-307`） |
| `mcp-export.json`（`311`） | `{exportedAt:ISO, rows:[{id,serverName,transport,url?,command?,args?,env?,headers?,level,disabled}]}`（`1937-1950`）；**含明文凭据**，POSIX 上 `chmod 0600` 且**不用** `writePatch`（`1959-1977`） | 只写 | 无（写入失败 → `落盘失败：…`，同时仍回 json，`1981-1984`） |
| `mcp-restart-state.json`（`restart-marker.js:25`） | `{v:1, at:number, server:string, level:'global'\|'project', phase:1\|2\|3, pid:number, bootId:string}`（`restart-marker.js:39,56-64`） | `readMcpRestartMarker()` 形状不对一律 `null`（`47-69`）；同步探测 `hasMcpRestartMarker()`（`71-79`） | 读不出 → `null`（不猜）；写失败只 warn（`35-45`）；`clearMcpRestartMarker()` 幂等（`81-83`）；`pidLikelyAlive(pid)`：`pid<=0` 视为**活着**，`EPERM` = 活着（`92-103`） |
| `backups/cordis.patch.yml.<level>.bak-<stamp>` | 见 §4.4 | — | — |

**旧名迁移**（只在要接管存量安装时才需要）：`hub.js:67-97` 把
`dsh-plugin-tool-management-*.json` / `skill-mcp-manager-*.json` 搬进 hub 并改名，`migrateHubLayoutSync()`
同步、幂等、只搬不删、绝不覆盖（`hub.js:105-189`，三条纪律 `hub.js:38-42`）。若我们的插件**不接管**
老用户的 `~/.dsh/tool-management/`，这段整块丢弃即可；若接管，必须逐条照抄（它同时决定备份文件
`isPatchBackupName` 的识别口径 `hub.js:99-104`）。

---

## 4. `cordis.patch.yml` 契约

### 4.1 两份文件 = 两个层级

`ensurePaths()` 产出（`index.js:3471-3481`）：

```js
projectPatch = <home>/profiles/<profileName>/cordis.patch.yml   // 参考实现里叫 "project" 层
globalPatch  = <home>/cordis.patch.yml                          // "global" 层
bundlePatch  = <profileDir>/node_modules/dsh-plugin-tool-management/cordis.patch.yml  // 只读凭证，绝不是写点
```

profile 探测顺序（`index.js:3370-3470`）：① `settings.prepareDocument()` 返回的路径若形如
`…/profiles/<name>` → 直接采用（`3384-3389`）；② 否则 `<home>/profiles/{web,headless}/cordis.patch.yml`
（`PROFILE_CANDIDATES`，`host-names.js:178`）；③ 再否则列 `profiles/` 找任意带 patch 的目录
（跳过 `node_modules`，`3453-3468`）；④ 兜底 `profiles/web`（`DEFAULT_PROFILE_NAME`，`host-names.js:180`）。
`<home>` 由 `prepareDocument()` 的目录部分切片（`3376-3392`）。三条自检：home 存在、其下有 `profiles/`、
"profile 形状"必须真有 patch，否则 `noteRuntime('paths.home-derivation')`（`3423-3443`）。
**移植要点**：①我们可以跳过，只保留 ②③④ + 三条自检；②`readPatch` 对 `FS_NOT_FOUND` 返回 `''`
（`3496-3506`），所以"某层没有补丁"是常态，不算错误（`manager.js:775-781` 也是这个口径）。
③层级名在 ops 参数里是字符串字面量 `'global'|'project'`（`manager.js:1547,1779,1265`），
`abs` 选择处处处是 `level === 'global' ? p.globalPatch : p.projectPatch`（`manager.js:230,773,816,1551`）。

### 4.2 一条 `mcp-client` 条目的**精确** YAML 形状

生成器唯一：`buildInsertBlock(row)`（`patch-yaml.js:13-77`）。输出（逐字）：

```yaml
# dsh-plugin-tool-management:server:<id>
- insert:
    - id: <id>
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: "<serverName>"
        transport: "<transport>"
```

`id` 用 `yplain`（`^[A-Za-z0-9_.:@%+=/-]+$` 才裸写，否则 JSON 引号，`patch-yaml.js:11`）；其余字符串
一律 `yq`（`JSON.stringify`，`patch-yaml.js:10`）；`name` 是**单引号**常量 `MCP_CLIENT_MODULE`
= `@deepseek-ai/dsh-mcp-client`（`host-names.js:8`、`patch-yaml.js:18`）。

两种 transport（**只有两种**）：

| transport | 追加的 config 字段 | 行号 |
| --- | --- | --- |
| `streamable-http` | `url: "<url>"`；`headers:` 存在时 `          "<key>": "<value>"`（10 空格缩进的 map） | `patch-yaml.js:23-32` |
| `stdio` | `command: "<command>"`；`args:` 非空时 `          - "<arg>"`；`env:` 非空时 `          "<key>": "<value>"` | `patch-yaml.js:33-48` |

可选第 4 个字段：`toolCallTimeoutMs: <number>`，**只有**能解析成有限数且非 0 才写（`patch-yaml.js:55-57`，
理由 `49-54`）。写入口的校验：serverName `^[A-Za-z0-9_-]{1,32}$`（`manager.js:1180,1274`）、url 必须
`^https?://`（`1205,1281`）、command 非空（`1219,1289`）、`id` 默认 `'mcp-' + serverName.toLowerCase()
.replace(/[^a-z0-9-]/g,'-')`，撞了就 `-2/-3…`（`1182-1191`）；导入时 `id` 允许
`^[A-Za-z0-9_.:@%+=/-]+$`（`279`）。

**SSE：参考实现不支持。** 三个入口都把 transport 二元化：`args.transport === 'stdio' ? 'stdio' :
'streamable-http'`（`manager.js:275,1178,1273`），生成器只认这两个分支（`patch-yaml.js:23,33`）。
手写在补丁里的 `transport: sse` 会被**读**出来（`normalizeRow` 原样取 `cfg.transport`，`manager.js:248`）
并显示，但只要在界面上保存一次就会被改写成 `streamable-http`。若我们的 host 支持 SSE，必须：
①在 `buildInsertBlock` 加分支（写 `url`/`headers`），②把三处二元化改成三分支白名单。
**这是我们这条移植链上第一个必须自己写的改动，不是抄。**（参考实现里 SSE 的字段约定 → `UNCLEAR`，它没有实现。）

### 4.3 插入 / 停用 / 删除

- **插入**：`appendBlock(content, block)` —— 文件是 `[]` 时顶替它，否则 `\s*$` 换成 `'\n'+block+'\n'`
  （`patch-yaml.js:522-529`）；`joinLines` 保证整份文件始终是顶层 YAML 数组，删空时写出 `[]`
  （`patch-yaml.js:374-409`，理由 `403-407`）。
- **停用/启用（覆盖块）**：`buildDisableBlock(id, disabled)`（`patch-yaml.js:79-86`）：

  ```yaml
  # dsh-plugin-tool-management:disable|<enable>:<id>
  - id: <id>
    name: '@deepseek-ai/dsh-mcp-client'
    disabled: true|false
  ```

  语义：补丁按**文件顺序** last-wins，覆盖块只对"此刻已入索引的 id"生效，写在 insert **之前**是 no-op
  —— 解析器照同样口径丢弃（`patch-yaml.js:275-286`）。
  `mcpm-set-enabled`：启用时先 `removeMarked(c,id,'disable')`，若 insert 行自身仍写着 `disabled: true`
  再补一条显式 `disabled: false`（`manager.js:1554-1563`）；停用时先 `removeMarked(c,id,'enable')`，
  **幂等**——已生效为停用就不追加（`1564-1573`，历史教训 `1566-1568`）。`enable` 覆盖块刻意保留：
  那是"默认停用的行能被打开"的机制（`1557`）。
- **删除**：`removeEntryAll(content,id)` = `markerRanges(id,'server|disable|enable')` + `insertBlockRange`
  + `bareOverrideRanges`（`patch-yaml.js:508-516`）。标记注释是定位锚，两种前缀都认：
  `# dsh-plugin-tool-management:…` 与模板上游 `# dsh-mcp-manager:…`（`patch-yaml.js:260,415`；
  `override-blocks.js:83`）——**两个插件设计成共存**。
  `insertBlockRange` 按**子条目**粒度切：只删命中的那条，兄弟留下；整块只剩一条时连 `- insert:` 一起删
  （`patch-yaml.js:446-476`，理由 `438-445`）。`bareOverrideRanges` 只删**纯块**（`readToggleEntry().pure`，
  带 `config` 的手写覆盖块一律保留，`patch-yaml.js:477-497`、`override-blocks.js:56-79`）。
- **重复 loader id 守卫**：`duplicateIdsOf` 扫**全部** insert 子条目（不限 MCP 名，`manager.js:158-168`，
  理由 `160-166`），写前比对"新增的重复" → 拒绝：
  `写入会产生重复的 loader id（重复 id 会导致 DSH 无法启动）：…`（`169-175`）；列表里也会亮
  `duplicate` + warning（`1132-1142`，理由 `155-157`）。

### 4.4 备份命名与保留

- 目录 `<hub>/backups/`（`hub.js:60-62`、`index.js:3552`）。
- 名字：`cordis.patch.yml.<tag>.bak-<stamp>`，`tag` = `global` 或 `profile-<名>`（名里
  `[^A-Za-z0-9._-]` 换成 `_`）（`index.js:3545-3551`）。
- `stamp` = `YYYYMMDD-HHMMSS` + **毫秒 3 位** + 进程内序号 3 位（定宽，按名排序 = 按时间排序；
  `index.js:3533-3539`，为什么不能只到秒见 `3524-3532`）。
- 触发点：`writePatch` 里，**旧内容非空且与新内容不同**才备份（`index.js:3691-3694`）；备份失败只
  `notePatchWriteWarning`，写入照常（`3695-3699`）。
- 保留：`KEEP_PATCH_BACKUPS = 5`（`index.js:3522`），**按层级各留 5 份**（剪枝谓词 `3557-3565`；
  层级判定 `backupLevelOf` `3588-3593`，老的无标签备份归 `legacy`）。清单/清理见 `listPatchBackups`
  `3594-3617`、`cleanPatchBackups` `3633-3664`（逐层各删最旧 N 份）。
- 备份文件含**明文** `env`/`headers`/`config.token`：POSIX 上 `mode:0o600`（`3554-3556`），
  这正是 `backups-clean` 存在的理由（`ops/compat.js:446-448`）。

### 4.5 「已启用但没在跑」vs「在跑」

三份独立事实，**不互相覆盖**：

1. **补丁**（控制面）：`row.disabled` = insert 行 flag 与覆盖块合并后的**生效值**
   （`parseRows` last-wins，`patch-yaml.js:255-289`；`effectiveDisabledIn`，`manager.js:1638-1641`）。
2. **loader 清单**（运行面）：`pluginInventory.list()` 里 `moduleName === MCP_CLIENT_MODULE` 的条目
   （`manager.js:1084-1090`），按 `bareEntryId(e.entryId)` 匹配补丁行 id（`1092-1093`）。
3. **工具注册表**（真跑没跑的证据）：`tools.schemas()` 里有没有 `mcp__<server>__*`（`manager.js:923-1073`）。

合并规则（`manager.js:1091-1105`）：
- 补丁行存在且 `disabled: true` → `live = {enabled:false, phase:e.fiberPhase}`，**无视 loader 报的
  `enabled`**（`1095-1101`，理由：开关是真正生效的控制面，`1096-1098`）；
- 否则 `live = {enabled: e.enabled, phase: e.fiberPhase}`（`1100-1101`）；
- 补丁里没有、loader 里有（临时挂载/手写 loader 配置）→ 追加一行 `level:'loader'`、
  `disabled: !e.enabled`、`serverName = e.entryId`（`1103-1104`），这种行**不能被启停/编辑**
  （`mcpm-set-enabled` 只认 `global|project`，`1547`；`mcpm-tools-refresh` 明确拒绝 `level==='loader'`，`673-675`）。
- 三个计数分层（**不要混**，这是踩过的坑 `908-922`）：`liveToolCount`/`liveEnabledToolCount` 只来自 schema
  （`1113-1114`），`knownToolCount` 只来自缓存（`1118`），`toolCount`/`enabledToolCount` 是
  live ∪ 停用表 ∪ 缓存 的并集（`1050-1056,1107-1110`）。
- 等待收敛：`waitFor(pred, 5000, 300)`（`217-227`、`LOADER_STATE_WAIT_MS/POLL_MS` `1655-1656`）。
  **等不到不算失败**，只进 warning（无 pluginInventory 时退化为 `wait(1500)`，`1738-1739`；
  删除后等不到也照实上报，`1861-1866`）。

---

## 5. live 工具怎么推导；未运行时怎么用缓存

### 5.1 命名契约（`host-names.js`）

- `MCP_CLIENT_MODULE = '@deepseek-ai/dsh-mcp-client'`（`8`）
- `MCP_TOOL_PREFIX = 'mcp__'`（`24`）——宿主注册 MCP 工具时定死的前缀，插件十余处按它拼/解析（`9-23`）。
- `splitMcpToolName(fullName, serverNames)`（`90-119`）：返回 `{key:'server/tool', server, tool,
  certain}` 或 `null`。规则：必须以 `mcp__` 开头；在候选集里取**最长**命中
  （`rest.length <= candidate.length+2` 跳过，保证 tool 非空，`101-107`）；一个都没命中 → 退回
  **最后一个 `__`** 切分且 `certain:false`（`111-118`）。
- `serverNameCandidates(...sources)`（`130-147`）：把数组/Set（可迭代）与 Record 的键并成一个 Set。
- `looksLikeMcpPrefixDrift(name)` = `/^mcp[^_]/`（`52-54`）——**刻意排除** `mcp_manager_*` 那一族（`44-51`）。
- `ambiguousServerNames(names)`（`162-176`）→ `{withSeparator:string[], prefixPairs:[a,b][]}`。
- `MCP_RESOURCE_TOOL_NAMES` / `isMcpResourceTool`（`38-42`）三个共享资源工具，守卫侧另判（`index.js:7184-7193`），
  与工具计数无关。

**为什么必须用同一套切分**：执行侧守卫与显示侧曾各写一套（前者取最长已知前缀，后者取最后一个 `__`），
serverName 校验允许含 `__`，于是同一个全名两边给出不同的 `(server,tool)`（`host-names.js:56-88`）。
候选集的选择也不可互换：**守卫**的候选只能是停用表的键（放宽会 fail-open，`69-73`、`manager.js:91-95`）；
**显示**的候选是 补丁真名 ∪ 停用表键 ∪ 已知缓存键（`74-78`、`manager.js:943-945`）。

### 5.2 从 `tools.schemas()` 取数

- 单台：`liveSchemasOf(serverName)` = `await tools.schemas()` 后按 `MCP_TOOL_PREFIX+serverName+'__'`
  前缀过滤（`manager.js:465-469`）——**抛错不吞**，交给调用方翻成 `ok:false`（`458-464`）。
- 单台规范化：`liveToolsOf` 剥前缀、去重、带 `description`、按名排序（`471-483`）。
- 全量（`mcpmList`，`manager.js:928-1080`）：
  1. `seen` 去重全名（`950-953`）；顺手收集 `looksLikeMcpPrefixDrift` 的样本（最多 3 个，`955-956`）。
  2. `splitMcpToolName(fullName, splitCandidates)`；`!parts` 或 server 不合
     `^[A-Za-z0-9_-]{1,32}$` → 丢弃（`957-961`，否则会凭空多出服务器行）。
  3. 累积 `liveNames[server][tool]` 与 `liveTools[server]=[{name,description?}]`（`962-970`）。
- 前缀漂移上报（inform-only）：证据门槛是**≥2 条** `mcp<非下划线>` 工具名 **且** 按本前缀一条都筛不出来
  （`978-991`）；条件不成立就 `clearRuntimeNote`（避免陈旧告警）。
- 命名歧义上报（inform-only，两条互斥取更具体的）：`prefixPairs` 优先、否则 `withSeparator`
  （`1004-1030`）；**只上报不改行为**（改校验会把存量服务器从"能管"变成"管不了"，`996-999`）。

### 5.3 计数与缓存回写

- `disabledMap` = 停用表（`unknown` 时用空表但把"可调用数"压成 0）（`931-933`、`1055,1065`）。
- `union` = `liveNames` ∪ 停用表单工具名（`*` 除外）∪ `knownCache` → `toolCounts`/`enabledToolCounts`
  （`1033-1056`）。
- `liveToolCounts`/`liveToolNames`/`liveEnabledToolNames` 只来自 live（`1059-1068`），**每轮总是覆盖**
  （`1111-1117`，理由：会话逐工具判定用旧名单会串会话）。
- 回写：先在本地缓存上跑 `mergeLiveToolsInto(knownCache, liveTools)` 只为判断"要不要写盘"，
  真正落盘在锁内对**刚读出的**新鲜表再跑一遍（`1078-1080`，理由 `1074-1077`）。

### 5.4 未运行时（已知工具缓存）

- 兜底位置：`mcpmTools` 在 live + 停用表名单之后，追加 `(await readKnownMcpTools())[serverName]`
  里的名字，`stale:true`、`parameters:[]`，描述缺省文案
  `（服务器未运行；这个名字来自上次运行记录）`，`enabled` 与 live 行同口径（`manager.js:605-621`）。
- 停用但 `schemas()` 里没有的名字也会补一行占位（`594-604`，描述 `（已停用；描述暂不可用）`）。
- 合并口径 `mergeLiveToolsInto`（`tool-visibility.js:327-346`）：**live 见到就整体替换那一台**；
  描述 live 优先、旧的兜底；按名排序；只在 live 非空时替换（掉线的服务器保留上一份）；返回"是否有变化"。
  理由：dhole 升级改名后旧名字永久赖在表里（`310-326`）。
- 缓存只在**真的见到 schema** 时才写入（`manager.js:918-920`），所以 `knownToolCount > 0` 是
  "曾经真的连上过"的证据。

### 5.5 执行侧单工具判定（`isToolDisabledIn`，`manager.js:100-132`）

纯函数、模块级导出。规则：非 `mcp__` → `false`；遍历停用表键，`rest.startsWith(server+'__')` 且
`rest.length > server.length+2` 才算命中；命中任一且该台 `'*'` 或工具在表里 → `true`；
**有命中但都不在表里 → `false`**（`121-122`）；一个候选都没命中 → 用 `splitMcpToolName(name,[])`
的兜底切分再查一次（`123-131`）。对外的 `isToolDisabled` 再加一层：`state==='unknown'` 时
所有 `mcp__*` 直接 `true`（`2268-2274`）。

---

## 6. 哪些是宿主契约、哪些是该插件自己的场景/作用域/令牌特性

### 6.1 忠实移植**必须保留**

| 契约 | 证据 | 丢了会怎样 |
| --- | --- | --- |
| `cordis.patch.yml` 的 YAML 方言与"顶层数组"约束 | `patch-dialect.js:56-75`、`patch-yaml.js:374-409` | 宿主 `loadOptionalPatches` 抛错 → **DSH 起不来** |
| 两个补丁文件的落点语义（global / profile） | `index.js:3471-3476` | 写错层 = 配置不生效或写到别处 |
| `# dsh-…:server|disable|enable:<id>` 标记注释 | `patch-yaml.js:14,80,260,415` | 条目不归管理 → 无法定位/清理，留下孤儿块 |
| `name === '@deepseek-ai/dsh-mcp-client'` | `host-names.js:8`、`patch-yaml.js:18,270` | 解析不到自己的行 |
| `mcp__<server>__<tool>` 前缀 + 唯一切分口径 | `host-names.js:24,90-119` | 停用表/守卫/计数**静默失明**（`host-names.js:9-23`） |
| `tools.schemas()` 的**不受限**视图（插件级） | `tool-visibility.js:387-397`、`manager.js:465-467` | 在 agent scope 里取会自我蚕食（第二次重放把停用项筛掉 → 停用静默复活） |
| `tools.restrict({deny})` **要求 scoped context** | `tool-visibility.js:388-397,542,656` | 插件级 ctx 调用必抛 `requires a scoped context` |
| `tools.guard(fn)` 执行前拒绝 | `index.js:7168-7210`（`isToolDisabled` 在 `7206`） | 只剩"看不见"，工具仍可被调用 |
| `pluginInventory.list()` 的 `{entryId, moduleName, enabled, fiberPhase}` | `manager.js:210-211,1084-1104` | 「已启用但没在跑」「重启生效没」「删干净没」全部无法回答 |
| 写补丁前 **校验 + 备份 + 原子替换** | `index.js:3688-3713`、`patch-dialect.js:83-104` | 一次坏写就是"DSH 起不来 + 无副本可回滚" |
| 写锁**可重入** | `index.js:280-288`、`manager.js:337-339` | 锁内再取锁 → 永不返回（不是报错） |
| `readJsonFileStrict` 四态 + 停用表 fail-closed | `index.js:3756-3773`、`disabled-tools.js:50-86` | 坏文件当空表 = 用户关掉的危险工具重新可调 |

### 6.2 可以整块丢掉（该插件自身的会话/场景/令牌特性）

| 特性 | 证据 | 删除方式 |
| --- | --- | --- |
| 场景档案同步（改名换键、删台清引用、锁定场景） | `manager.js:1380-1400,1769-1827` | `memoriesService` 传空实现；`removedScenes/skippedLockedScenes` 相关 warning（`1867-1870`）自动消失 |
| `writeDisabledTools` / `updateNotes` 两个场景写口 | `manager.js:2186-2221`（`reason:'scene-apply'` 默认值 `2187`） | 不导出即可 |
| 会话层五件套 | `manager.js:143-154,449-451`（`sessionHiddenServer`/`sessionToolVerdictFor`/`sessionMcpOverlay`/`sessionToolTableOverlay`） | 不传 deps，分支自动跳过（`state-section.js:274-313`、`tool-visibility.js:571-607`） |
| 上下文注入状态段 | `manager.js:139-154` + 整个 `state-section.js` | `stateCatalog` 不建、不导出；`refresh()` 调用点（`manager.js:663,745,750,1172`）随之删 |
| `attachAgent`/`detachAgent`/可见性半边 | `tool-visibility.js:387-857` | 无 scope 系统时它们本来就是 no-op（`scopedToolsOf` 返回 `undefined` → `530-533,620-635` 直接 return 并 `noteRuntime('mcp-tool-visibility')`） |
| 模型工具表（`pluginHiddenTools`、`isPluginToolName`、自注册工具集合） | `manager.js:447-449`、`tool-visibility.js:665-673` | 不传 |
| 访问令牌 / `WRITE_OPS` / `SENSITIVE_OPS` / HTTP 路由 | ops 白名单 `index.js:3153`（`createOpWhitelist`）、`request-gate.js` 全文；免令牌出口的存在理由 `manager.js:533-537` | 用 dsh-connectors 自己的 `localGuard`（`index.js:94-107`）+ 前缀路由（`:166-173`） |
| 审计包装 `auditOps` | `index.js:6646-6661` | 换成我们的日志（若有） |
| `mcpm-reveal` 的独立 op 之所以存在，只是为了让明文档能挂 token | `manager.js:533-540` | 可合并进 `mcpm-list` 的 `{reveal:true}` 参数 |
| 目录条数上限 / `catalogCaps` | `catalog-caps.js:11-21`、`manager.js:148` | 随状态段一起删 |

### 6.3 中间地带（可保留但需改）

- `restart-marker` + `boot/reconcile`：只服务"重启被打断后自动收尾"，**不含**场景/会话语义
  （`restart-marker.js:1-18`、`reconcile.js:67-152`）。建议保留（§7-3），需要 `bootId` deps 与
  `isRowDisabledPublic`/`effectiveDisabledIn`/`backupDir`/`readBackup` 四个注入点（`index.js:198-199,197`）。
- 加密/打码（`secret-guard.js` 全套）：与宿主无关，但它防的是"真密钥被 `••••••` 覆盖"这类**不可逆数据损失**
  （`patch-yaml.js:58-75`、`manager.js:1321-1351`）。建议整套保留。

---

## 7. 最危险的行为与参考实现的护栏

### 7-1 补丁写坏 → DSH 起不来（最高危）
护栏四层，缺一不可：
1. **写前解析校验**（非对称策略）：只有"改后解析不过 且（无基线 或 改前是好的）"才拒绝
   ——`写入被拒绝：新内容不是合法的补丁列表（…）。官方解析器会因此让 DSH 起不来，已保留原文件与备份。`
   （`patch-dialect.js:83-104`）；改前本来就坏 → 按"复刻过期"放行 + 上报（`89-97`）；
   校验依赖（`js-yaml`）装不上 → 放行 + 上报（`86-87,108-121,157-176`）。
   校验口径：`yaml.load` + `JSON_SCHEMA` + `!!js` 标量类型，且断言"顶层数组、每项是映射"
   （`patch-dialect.js:56-75`，空文件算出 `undefined` 也算解析不过，与官方一致 `65-66`）。
2. **动手前备份**旧内容（`index.js:3691-3699`，失败只 warn）。
3. **原子替换**：同目录 `abs.<uuid8>.dsh-tmp` → `renameWithRetry`，失败删临时文件
   （`index.js:3700-3713`）。
4. **重复 id 守卫**：写前拒绝会引入重复 loader id 的写入（`manager.js:158-175`）。

### 7-2 目录/条目定位错误 → 改到别人的行、删掉兄弟条目
`removeEntryAll` 只按标记 + 结构定位（`patch-yaml.js:411-516`）；`insertBlockRange` 按子条目粒度、
认不出缩进时退回整块（保守方向 `460-466`）；纯块判定认不出就保留（`477-497`）；
`appendBlock` 处理 `[]`（`522-529`）；`joinLines` 保证顶层数组（`374-409`）。

### 7-3 重启写了一半 → 服务器永久停用
`mcpm-restart` 是**两段写**（阶段 1 强制停用 → 等 loader（≈5s）→ 阶段 2 按重启前状态写回，`manager.js:1673-1727`）。
护栏：①阶段标记文件 `mcp-restart-state.json`（`1673,1699`）；②阶段 2 的等待段包 `try/finally`，
恢复写在 `finally`（`1685-1727`）；③轮询等**放在写锁外**（约 11s，锁内等会卡死所有写，`1700-1701`）；
④并发护栏：窗口内被人重新启用 → 以现状为准并警告，绝不按快照改回（`1703-1712`）；
⑤恢复后再比一次 `effectiveDisabledIn(c,id) !== wasDisabled` 才补覆盖块（不补会残留停用，
多补会让补丁线性膨胀，`1714-1722`）；⑥**恢复失败也清标记**（`1740-1744`）；
⑦启动对账 `reconcileMcpRestart` 四道防线（标记存在 → pid 已死 → 阶段 1 的值仍是生效值 →
备份里读得到相反值）（`reconcile.js:73-79,98-152`），且"从备份反推，不存快照"（`restart-marker.js:16-18`）。

### 7-4 打码值入库 → 真密钥不可逆丢失（本仓实测过 `TAVILY_API_KEY`）
护栏：打码形态只有一套（`secret-guard.js`：`MASK_PLACEHOLDER='••••••'` `35`、URL 三段哨兵
`userinfo/查询串/片段` `202-225`）；收口函数 `resolveMaskedKv(incoming,current)` →
`{value,restored,dropped,alreadyBroken}`（`252-277`）、`resolveMaskedUrl` →
`{value,restored,unrecoverable}`（`236-244`，无旧值时**整次拒写**而不是留个"能连上但鉴权失败"的地址，`226-235`）；
调用点：新增 `manager.js:1196-1215`、编辑 `1325-1351`、导入 `2034-2066`；
**最后一道**在生成器里抛错：`拒绝写入：… 的值仍是打码占位符`（`patch-yaml.js:69-75`）；
列表侧主动报"补丁里已是占位符、真值已丢"（`manager.js:1143-1151`）。

### 7-5 停用表读不出来被当成空表 → 危险工具复活
四态只有 `missing` 可当空表（`disabled-tools.js:1-7`）；`unknown` 时：清单 `disabledState:'unknown'`
（`manager.js:1156`）、计数压 0（`1055,1065`）、守卫全拒（`2268-2274`）、`mcpm-tools` 报 `false`
而不是让空表把每行算成"开着"（`manager.js:558-562`）。覆盖前必须取证（`tool-visibility.js:196-201`），
写成功后 bump epoch 防晚到的旧读覆盖新值（`31,114-119,203-209`）。

### 7-6 半态（改名/跨层迁移/改坏一半）
顺序固定"补丁先落 → 侧车后落"，每步留回滚闭包，侧车失败就回滚补丁
（`manager.js:1354-1357,1401-1539`）；跨层迁移留两份原文、第二次写失败还原（`1403-1465`）；
导入覆盖前先把 id 从**两份**补丁里清掉、失败逐份还原（`2067-2131`）。

### 7-7 其他
- `mcp-export.json` **含明文**：`chmod 0600`（`manager.js:1970-1978`）；导出目录必须绝对路径
  （`1953-1956`，相对路径会落到进程 CWD = 猜，`1926-1928`）。
- 导出必须用 `writeJsonFile` **不能**用 `writePatch`：后者跑补丁方言校验（顶层必须是 YAML 数组），
  写 JSON 对象必然被拒，异常被吞 → `savedTo` 恒 null，诊断还错（`manager.js:1959-1966`）。
- `mcpm-tools-refresh` 的"临时启用后恢复"必须把恢复失败**回写进结果**，不能只在 `finally` 里 warn
  （`manager.js:676-693,748-759`，否则用户停用的服务器停在启用态、下次会话真的起进程）。
- 状态段/清单的排序固定：`global → project → loader`，层内按 `serverName.localeCompare`，再按 id
  （`manager.js:1123-1131`）——页面、场景勾选器、模型工具三处必须同一顺序。

---

## 8. 待定（UNCLEAR，需主 Agent 或宿主侧确认）

1. 我们这版宿主 `tools.restrict` 是否只能在 **agent scope** 上调用（参考实现断言"插件级必抛"，
   `tool-visibility.js:388-392`）。若我们连 agent 注册口都没有，逐工具开关只能做到"调不到"、做不到"看不见"，
   必须如实上报（参照 `tool-visibility.js:626-634` 的 note 形态）。
2. `tools.schemas()` 在我们这版是同步还是异步（`dsh-connectors/mcp.js:22` 同步用、`manager.js:467` await）。
3. `fiberPhase` 的取值域与含义（引擎只透传，`manager.js:1100-1104`）—— 我们若也要显示运行相位，得问宿主。
4. 我们写 `<DSH_HOME>/cordis.patch.yml` 与 `profiles/<n>/cordis.patch.yml` 是否需要沙箱策略升级
   （参考实现硬编码 `danger-full-access`，`index.js:3680`）。
5. 是否接管老用户 `<DSH_HOME>/tool-management/` 目录（决定 `hub.js:67-189` 那段迁移要不要抄）。
   **若两个插件同时装**，它们会操作**同一批**补丁行与同一批标记注释（`patch-yaml.js:260,415` 刻意互相识别），
   等于双管理同一条目 —— 需要明确的取舍（换 hub 目录 ≠ 解决，补丁文件只有一份）。
6. SSE transport 的字段约定（参考实现没有实现，见 §4.2）。
