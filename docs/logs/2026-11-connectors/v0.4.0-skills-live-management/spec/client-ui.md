# MCP 页 UI 契约（移植自 `dsh-plugin-tool-management` v0.23.0）

> 只读研究产物。参考源：`.workspace/tool-management-ref/package/lib/client.js`（1,658,995 字符 / 24,932 行，**非**压缩，原生保留缩进与中文注释）。
> 目标实现：`plugins/dsh-connectors/client.js`（`window.__ModuleLoader__.load`，`require('react')`，`h()`，`.dcon-*`）。
>
> **引证格式**：`client.js@<偏移>` 是「对该文件整体文本的 UTF-16 字符偏移」（`[IO.File]::ReadAllText` 下标），紧随其后的引号内文字是该偏移处的**实际内容**，可据此定位，不依赖行号。行号（`L…`）指上面这份 24,932 行构建，实测稳定，仅作辅助。

---

## 0. 一句话总览

这是一张**单页 Server 清单**，不是卡片网格：页头（标题 + 两组比例统计 + 5 个动作）→ 工具条（搜索 + 层级筛选）→ 按层级分组的**可折叠分组卡片**（`dsm-source`）→ 每台服务一行**两行制列表行**（状态点 / 名称 / 元信息 / 开关 / 详情 + ⋯ 菜单）。所有写操作走**唯一一条 POST 路由**，op 名分派；页面自己 5 秒轮询，没有「刷新」按钮。

---

## 1. 端点与协议（移植的地基）

### 1.1 唯一路由

```
POST  <document.baseURI>/dsh-plugin-tool-management/api
headers: { 'content-type': 'application/json',
           'x-dsh-plugin': 'dsh-plugin-tool-management',
           'x-dsh-token': <可选，宿主配了访问令牌时> }
body:    { "op": "<op 名>", "args": { … } }
```

- 证据：`client.js@711077` → `const MCP_TRANSPORT_OPTIONS = [` 之前紧邻的 `apiCall()` 定义——
  `client.js` L2196–2230：`function apiCall(op, args, skipBootstrap)`、
  `'x-dsh-plugin': 'dsh-plugin-tool-management'`、
  `return fetch(new URL('dsh-plugin-tool-management/api', document.baseURI).toString(), {`（强调「按 `document.baseURI` 解析，不写死 `/`」）。
- 宿主侧同一条路径：`lib/http-api.js` L7 注释 `/** 注册 \`/dsh-plugin-tool-management/api\` 这条精确路由 —— 客户端那一半的唯一入口；\`webServer\` 缺席时不注册。 */`，`kind: 'exact'`，`auth: 'anonymous'`（由插件自己的 fence 判定）。
- **没有 REST 子路径**。不要按 `/mcp/servers`、`/mcp/restart` 之类去设计。
- 返回：`200 {ok:true, ...}` / `403 {ok:false, code:'token-…', error}` / `404 {ok:false, error:'未知操作: <op>'}` / `405` / `413 {error:'请求体过大'}` / `500 {ok:false, error}`。客户端把非 JSON 响应当成 `{ok:false, error:'HTTP <status>'}`（`client.js` L2213-2219）。

> **我们的落点**：现有 `plugins/dsh-connectors/index.js` 已注册 `kind:'prefix', path: MCP_PREFIX` + `createMcpHandler()`，现有前端是 `fetch('/dsh-connectors/api/mcp')`（GET，只读清单，`plugins/dsh-connectors/client.js` L876-886）。移植时**保持 `{op,args}` 单路由形状**（`POST /dsh-connectors/api/mcp`），不要把 op 摊成子路径——否则重试、错误归一、`ok:false` 文案的处理方式会和参考实现分家。

### 1.2 MCP 页实际调用的 op（全部已核对到调用点）

| op | args | 回包（页面读到的字段） | 证据 |
| --- | --- | --- | --- |
| `mcpm-list` | `{}` | `{ok, rows[], paths{global,project,profile}, errors[], warnings[], anyLocked, activeScene, disabledState:'ok'\|'unknown', disabledIssue, patchStamps{level:stamp}}` | L9546 `apiCall(useReveal ? 'mcpm-reveal' : 'mcpm-list', {})` |
| `mcpm-reveal` | `{}` | 同上，但密钥为**明文**（宿主敏感 op，要求带对的令牌） | L9512 注释 `明文视图走独立的 mcpm-reveal op（host 端要求带对的访问令牌），mcpm-list 始终脱敏` |
| `mcpm-settings` | `{}` | `{ok, settings:{pollIntervalMs,…}}` | L9568；轮询间隔 `(settings && settings.pollIntervalMs) \|\| 5000`（L9573） |
| `mcpm-add` | `{serverName, transport, level, url, command, args, headers, env, note}` | `{ok, warning?}` | L9772 `else args.note = payload.note` / L9776 `run(payload.mode === 'edit' ? 'mcpm-edit' : 'mcpm-add', args, 'form', …)` |
| `mcpm-edit` | `{id, serverName, transport, level, url, command, args, headers, env, expectedStamp?}` | `{ok, code:'stale-write'?}` | L9767-9769 |
| `mcpm-note` | `{id, note}` | `{ok}` | L9779（编辑态改过备注后**单独**写一次） |
| `mcpm-remove` | `{id, level}` | `{ok}` | L9968 `run('mcpm-remove', { id: row.id, level: row.level }, …)` |
| `mcpm-restart` | `{id, level}` | `{ok, warnings[]}` | L9900 |
| `mcpm-compact` | `{}` | `{ok, removed:int}` | L9976-9979 |
| `mcpm-disabled-reset` | `{}` | `{ok, forensics?:path}` | L9992-9998 |
| `mcpm-tools` | `{serverName}` | `{ok, tools[{name,description,parameters[{key,type,required,description}],enabled,stale}], disabledState}` | L10019；宿主侧形状见 `lib/mcp/manager.js` L611-627 |
| `mcpm-tools-refresh` | `{serverName}` | `{ok, tools[], warning?}` | L10088-10097 |
| `mcpm-tool-enabled` | `{serverName, tool, enabled}` | `{ok}` | L10067 |
| `mcpm-import` | `{json, conflict?:'overwrite'}` | `{ok, added[], overwritten[], skipped[{id,reason}], warning?}` | L14542-14556 |
| `mcpm-export` | `{dryRun:true}` 或 `{outDir}` | `{ok, json, savedTo?}`（`savedTo` 缺失 = 写盘失败） | L14640 / L14651-14658 |
| `mcpm-parse-patch` | `{text}` | `{ok, rows[]}` | L14513（客户端**不解析 YAML**，见 L14341-14345 注释） |

**注册表里存在、但本页已不再调用**（别照抄成死控件）：`mcpm-set-enabled`、`mcpm-set-all`（`lib/op-registry.js` L53-54）。二者已被「全局意图」`scope-intent-set` / 会话层 `scope-set` 取代，页面里只剩注释提到它们（L9677）。同理 `mcpm-inspect`（「检查」）**已被整条移除**，L10004-10013 有明确说明（「MCP 的检查功能可以移除，作用不大」）——**不要**移植任何「检查/体检」按钮或结果面板。

---

## 2. 页面结构

### 2.1 页头（`PageHead`）

```
MCP                                        ← 硬编码字面量 'MCP'（L10644 title: 'MCP'）
管理 MCP：新增、启停、重启，以及工具级开关。   ← mcp.desc
[7/9 服务] [42/48 工具]                      ← 两组「比例」统计，不是单值
                        [新增][导入][导出][整理补丁][全部启用|全部停用]
```

- 统计两组都是 **`分子/分母`**：`[summary.enabled + '/' + summary.total, mt('mcp.stat.total')]`、`[summary.tools + '/' + summary.toolsTotal, mt('mcp.stat.tools')]`（`client.js@796027` 与 `@796107`；标签为 `服务` / `工具`）。口径：`total = rows.length`、`enabled = rows.filter(rowOnInLayer).length`、`tools = Σ 本层可用工具数`、`toolsTotal = Σ 真实注册工具数`（L10157-10170）。**缓存里「上次见过」的工具名不计入分母**（L10155-10156）。
- 动作区顺序与权重固定（L10653-10670）：`新增`（实底 `dsm-btn`）→ `导入`（`dsm-btn-secondary`）→ `导出`（`dsm-btn-secondary`）→ `整理补丁`（`dsm-btn-quiet`，`title` = `清掉补丁文件里已经不起作用的旧开关记录（每台服务的启用/停用状态不变）`）→ 批量启停（`dsm-btn-quiet`，文案在 `全部启用` / `全部停用` 之间按「是否全开」切换）→ `全部关闭`（`dsm-btn-danger-outline`，**仅当有租约时出现**）。
- 禁用规则：`新增`/`导入`/`整理补丁` 在场景锁定时置灰；`导出` 是只读动作，只随 `loading` 置灰（L10654-10659）。

### 2.2 工具条与提示区

- 搜索框：`placeholder` = `搜索服务名称、地址或命令`，`aria-label` = `搜索服务`（L10684）。匹配字段：`serverName / id / url / command / transport`（L10149）。
- 层级筛选 `SourceSelect`：`全部级别` / `全局` / `应用级` / `已加载`（L9204-9209）；选 `已加载` 时**换成分组**：只剩一个「已加载」组，组内只放 `live.enabled && live.phase==='active'` 的行（L10186-10195）。
- 提示区四类，自上而下（L10687-10696）：
  1. 操作回执 `Notice`（`ok` 4 秒自动消失，`warn`/`err` 常驻到下一次操作，L9576-9583）；
  2. `state.error`（列表读失败）；
  3. `读取补丁告警：` + `errors.join('；')`（`mcp.err.warnings`）；
  4. `warnings.join('；')`；
  5. `disabledState === 'unknown'` 时**带动作**的横幅：文案 `mcp.disabled.unknown` + 右侧 `重置停用表` 按钮（L10694-10696）。

### 2.3 列表：分组卡片 + 两行制行

```
┌ 全局                          [3]  ~/.dsh/cordis.patch.yml      ← 可折叠（aria-expanded），点标题翻转
│  ● github    [4 个工具] [备注：这份要 sudo]                    ⚠ …hint    ( ●)  [详情] [⋯]
│  ● filesystem [2/3 个工具]
└
┌ 应用级                        [2]  profiles/*/cordis.patch.yml
…
```

- 分组容器 `section.dsm-source` > `div.dsm-source-head` > `button.dsm-source-head-main`（`aria-expanded`，整头可点）+ 标题 + `span.dsm-count`（**只放数字，不带量词**，L10385 注释「分组头只留数字」）+ `span.dsm-path`（`title` 全路径）。折叠态由 `collapsed[group.key]` 控制，**有搜索词时强制展开**（`const open = collapsed[group.key] !== true || !!normalizedQuery`，L10374）。
- 分组顺序：`全局 → 应用级 → 已加载`（注释：全局在外层，L10188-10192）；组内顺序**直接用服务端到达顺序**（服务端已按 `level rank + localeCompare(serverName)` 排好，`lib/mcp/manager.js` L1123-1131）。**已启用的行置顶只在本页首次挂载时算一次**，5 秒轮询换数据不重排（`mcpRank`，L10199-10203）。
- **两行制，没有表头行**（L10388 注释「表头已随两行制拆除（REDESIGN §3.4 没有表头行）」）。行的组成：

| 位置 | 内容 | 证据 |
| --- | --- | --- |
| 行首状态点 | 圆点，`title` = 当前状态文案（未开时 = `未启用`） | L10310-10325 |
| 名称 | `row.serverName` | L10326 |
| 名称右侧标签 | 仅 `row.duplicate` 时：`重复 id`（`dsm-tag dsm-tag-off`） | L10327 |
| 第 2 行元信息 | ① 层级筛选=已加载时显示该行层级名；② 工具数；③ `备注：` + 备注（`title` 放全文、`dsm-listrow-meta-desc` 省略号收缩） | L10266-10271 |
| 右侧开关 | `启停服务 <serverName>`（`label` 供无障碍） | L10357-10365 |
| 行内动作 | `详情`（常驻，`dsm-btn-quiet`）+ `⋯` 菜单（`「<name>」的更多操作`） | L10287-10302 |
| 第 3 行（仅异常时） | `⚠ ` + hint | L10329-10331 |

- **启动命令 / URL 不上列表行**：L10264 注释明确「启动命令 / URL **不上行**（用户 2026-10-16：`python -m fastgraph` 那串不需要显示）：它是详情弹窗里的字段」。→ 移植时**不要**把 command/url 摆到行里。
- ⋯ 菜单项：`编辑` / `删除`（红）/〔`全部关闭`（红，仅全局层且有租约时，排最后）〕。`删除` 前缀提问见 §3.4。
- 工具数文案（`toolCountText`，L10243-10250）：`liveToolCount <= 0` → **不显示数字**；`enabled < total` → `{enabled}/{total} 个工具`；否则 `{count} 个工具`。

### 2.4 运行状态机（必须逐条照抄判定顺序）

`liveStatus(row)`（L10208-10219），顺序即优先级：

| # | 条件 | 文案 | tone |
| --- | --- | --- | --- |
| 1 | `live.phase === 'failed'` | `启动失败` | bad |
| 2 | 「乐观启动中」且 `live.phase !== 'active'` | `加载中` | busy |
| 3 | `!row.live` | `未加载` | muted |
| 4 | `!live.enabled` | `未启用` | muted |
| 5 | `live.phase && live.phase !== 'active'` | `加载中` | busy |
| 6 | `liveEnabledToolCount === 0` | `无可用工具` | warn |
| 7 | 其余 | `已启用` | ok |

「乐观启动中」= 用户刚把开关拨开时本地记一笔 `Date.now()`，**30 秒 TTL**，相位报回 `active` 即作废（`STARTING_TTL_MS = 30000`，L9826-9846）。理由：新写进补丁的条目在宿主读到前 `row.live` 是空的，不记这一笔就会出现「点了开关先灰几秒才绿」。

`liveHint(row)`（L10221-10235）——**只在有可操作信息时出现**，否则 `null`：

| 条件 | 文案 |
| --- | --- |
| `live.phase === 'failed'` | `启动失败，检查配置后重新尝试` |
| `phase==='active'` 且可用工具 0 且注册工具 0 且 `knownToolCount > 0` | `启动失败，检查配置后重新尝试`（`mcp.live.offlineHint`，**该 key 传了 `{count}` 但文案里没有占位符**） |
| 同上但 `knownToolCount === 0` | `启动失败，检查配置后重新尝试`（`mcp.live.neverHint`，中文与上一条**逐字相同**） |
| `phase==='active'` 且可用 0 但注册>0（都被停用） | `工具全部被停用：当前没有可调用的工具（取消停用即恢复）` |

> 移植提示：中文这三条 hint 是同一句话，语义差别（「曾经连上过」/「从未连上过」）只体现在 key 上。可以只留一个常量，但**不要**改成「快照过期」「未连接」之类自造文案。

### 2.5 空态 / 加载态 / 失败态（`ListStates`）

| 状态 | 文案 | 动作 | 证据 |
| --- | --- | --- | --- |
| loading（`rows` 为空时） | （骨架/加载占位） | — | L10445-10446 |
| error | 顶部错误横幅照旧 + 列表区失败态 | `重试` → `refresh()` | L10447-10448 |
| 有搜索/筛选但无结果 | `没有匹配的服务。` | 清除筛选（清 `query` + `levelFilter`） | L10451-10452 |
| 真空 | `暂无 MCP，点「新增」添加` | — | L10453 |
| 首次读 | `正在加载 MCP 服务…`（`mcp.loading`） | — | 词表 L6720 |

---

## 3. 用户动作全表 + 逐条发送内容

| 按钮 / 入口 | 中文标签 | 发送 | 成功回执 | 失败/告警 |
| --- | --- | --- | --- | --- |
| 页头 | `新增` | 打开表单，`mode:'add'`，不发送 | — | — |
| 页头 | `导入` | 打开导入弹窗（见 §5） | — | — |
| 页头 | `导出` | 打开导出弹窗（见 §5） | — | — |
| 页头 | `整理补丁` | 确认弹窗 → `mcpm-compact {}` | `补丁文件已整理：清掉 {count} 条失效的旧开关记录，服务的启用/停用状态未变`；`removed===0` 时 `补丁文件已经很干净，没有可清理的旧记录` | `操作失败` / 错误串 |
| 页头 | `全部启用` / `全部停用` | 全局层：`scope-intent-set {domain:'mcp', keys:[…未达目标态的 serverName], value:'on'\|'off'}`；会话层：逐台 `scope-set {sessionId, domain:'mcp', key, value}` | `操作成功`（或 `res.warnings.join('；')`） | 无变化时**直接 return，什么都不发**（L9613-9616） |
| 页头（条件出现） | `全部关闭` | `scope-stop-now {domain:'mcp', keys:[…leases]}` | `已全部关闭（{count} 项）。` | — |
| 行开关 | `启停服务` | 全局层：`scope-intent-set {domain:'mcp', keys:[name], value:'on'\|'off'}` | `已全局启用「{name}」。` / `已全局关闭「{name}」。`；若关掉时仍有租约 → `已全局关闭；还有 {count} 个对话在用，连接保持运行（要立即关闭用「全部关闭」）。` | `res.warnings.join('；')` 原样转述 |
| 行 | `详情` | `mcpm-tools {serverName}` 预取工具 | 打开详情弹窗 | 弹窗内 `加载工具失败：` + error |
| ⋯ → | `编辑` | 打开表单，`mode:'edit'`，`stamp = patchStamps[row.level]` | — | — |
| ⋯ → | `删除` | 确认弹窗 → `mcpm-remove {id, level}` | 关闭弹窗 + 列表刷新 | `操作失败` |
| ⋯ →（条件） | `全部关闭` | 确认弹窗 → `scope-stop-now {domain:'mcp', key:name}` | `已全部关闭「{name}」：正在使用它的对话 / 工作区也已关闭。` | — |
| 详情 → | `重启` | `mcpm-restart {id, level}` | `已重启：{name}`；有告警 → `已重启，但有告警：{warning}` | 错误串；loader 行**禁用**（`disabled: busy!==null \|\| row.level==='loader'`），`title` = `重连服务，最长约 11 秒（启用状态不变）` |
| 详情 → | `显示密钥` / `隐藏密钥` | 切换后用 `mcpm-reveal {}`（明文）或 `mcpm-list {}`（脱敏）重读整页 | 弹窗内配置值随之变明文/打码 | 明文被拒时**退回脱敏列表**且不清掉令牌提示（L9551-9554） |
| 详情 → | `刷新工具` | `mcpm-tools-refresh {serverName}` | `已取到 {count} 个工具`；有 `warning` → `操作完成，但加载器有提示：{warning}` | 错误串；`disabled: busy!==null \|\| detail.loading===true` |
| 详情 → 逐工具 | `启停工具` | `mcpm-tool-enabled {serverName, tool, enabled}`（`enabled !== false` 即启用，缺省=启用） | `已启用：{name}` / `已停用：{name}` | `操作失败` |
| 损坏横幅 → | `重置停用表` | 确认弹窗 → `mcpm-disabled-reset {}` | `停用表已重置；所有 MCP 工具恢复可用`；有 `forensics` → `停用表已重置；原文件已取证保留：{path}` | — |

**回执与状态细节（容易漏）**

- 所有写操作走统一 `run()`：进入前 `setMsg(null)` 清旧提示；成功后 `opMsg(res)`（`res.warning` → `Done, but…` 风格的 `mcp.msg.warn`）+ **刷新列表**；失败 `res.error || '操作失败'`（L9585-9599）。
- 行开关（全局层）成功后**不立刻重拉列表**，靠 5 秒轮询跟上（L9879-9889）；会话层开关成功后才 `refresh()`（L9866）。移植若要更跟手，可以照 §2.4 用「乐观启动」记账，而不是每拨一次都整页重读。
- `mcpm-restart` **不走** `run()`：最长约 11 秒，要单独挂 busy 并保留 `warnings`（L9891-9908）。
- 列表刷新有**内容指纹**去重：`JSON.stringify([ok,error,rows,paths,errors,warnings,anyLocked,activeScene,disabledState,disabledIssue,patchStamps])` 不变就不 `setState`，避免每 5 秒整页换对象打断输入与弹窗（L9501-9543）。移植时必须保留这条，否则搜索框打一个字会被轮询吃掉焦点。

---

## 4. 新增 / 编辑服务对话框

标题：新增 = `新增 MCP`；编辑 = `编辑 MCP 服务：` + `row.id`（注意是 **id**，不是 serverName，L10463）。关闭按钮 `关闭`。

**字段顺序（固定）**

| # | label | 控件 | placeholder | 备注 |
| --- | --- | --- | --- | --- |
| 1 | `服务名称` | input | `e.g. github` | 下方 help：`1-32 位 [A-Za-z0-9_-]，补丁里按此名注册` |
| 2 | `传输方式` | **分段控件**（不是下拉） | — | 只有两个按钮，字面量 `streamable-http` / `stdio`（L9210-9213） |
| 3 | `级别` | 下拉 | — | `全局（跨应用：{path}）` / `应用级（仅当前应用：{path}）`，路径回退值 `~/.dsh/cordis.patch.yml` / `profiles/*/cordis.patch.yml` |
| 4 | `服务 URL` | input | `https://host/mcp` | **仅 `streamable-http`**；help：`需以 http(s):// 开头` |
| 5 | `启动命令` | input | `npx -y @modelcontextprotocol/server-github` | **仅 `stdio`** |
| 6 | `参数（空格或换行分隔）` | textarea（小） | `-y\n@modelcontextprotocol/server-github` | 仅 `stdio` |
| 7 | `环境变量（每行 key=value）` | textarea（小） | `GITHUB_TOKEN=xxx` | 仅 `stdio` |
| 8 | `请求头（每行 key=value）` | textarea（小） | `Authorization=Bearer xxx` | **仅 `streamable-http`**，放在 7 之后（L10514-10518） |
| 9 | `备注（可选）` | input + 右侧计数 `N / 300` | `给模型看的决策提示，比如「这台要 sudo 免密」；留空不写` | `maxLength = 300`（`MCP_NOTE_MAX = 300`，L12250）；这一格**新增与编辑都出现**，永远排最末 |

**校验（本地先过三条，与服务端同一套判据，L9734-9749）**

| 判据 | 报错文案（`Notice kind=error`，就在弹窗里） |
| --- | --- |
| `serverName` 不匹配 `/^[A-Za-z0-9_-]{1,32}$/` | `服务名需为 1-32 位字母、数字、下划线或短横线（不能有空格与中文）` |
| `transport === 'stdio'` 且 `command.trim() === ''` | `命令不能为空` |
| `transport !== 'stdio'` 且 `url` 不以 `http://`/`https://` 开头 | `地址需以 http:// 或 https:// 开头` |

- **重名不在本地判**（依赖服务端全量名单，L9738）。宿主回 `serverName "<x>" 已存在`（`lib/mcp/manager.js` L1185）。
- 提交前按传输方式**清空另一侧字段**：`stdio` → `url=''`、`headers=''`；否则 `command/args/env=''`（L9752-9753）。
- 底部主按钮：新增 = `添加`，编辑 = `保存`；`disabled` 条件 = `busy==='form' || !serverName.trim()`（L10533）。
- 幂等 id：宿主按 `'mcp-' + serverName.toLowerCase().replace(/[^a-z0-9-]/g,'-')` 生成（`lib/mcp/manager.js` L277；客户端 `mcpImportIdOf()` 同式）。表单里**没有** id 字段。

**密钥 / 打码行为（必须照抄）**

- 列表视图（`mcpm-list`）**永远脱敏**，打码字形由宿主产生，整串都是 `•`（U+2022）；客户端**不再二次打码**（L9214-9221 明确记了「双重打码」和「解锁后仍看不到明文」两个历史 bug）。
- 表单里若 `env + headers` 匹配 `/•{3,}/`，弹窗顶部挂一条 warn：`该 MCP 服务的密钥已打码，可以直接更改；看原文去详细页点「显示密钥」。`（L10459、L10468）
- 编辑态提交时**打码串不入库**：宿主用补丁里的旧真值顶替（`lib/mcp/secret-guard.ts` 的 `isMaskedValue` 只认「整串都是 `•`」→ 所以我们的实现也不得引入 `****` 之类第二套字形）。
- 密码型 input **不用** `type=password`：明文/打码切换靠 op 与重读，不靠浏览器遮挡。

**草稿与并发冲突**

- 关窗（非提交成功）会**暂存草稿**，再次打开还原；编辑态按 `'mcp:edit:'+id` 分键（L9696-9731）。提交成功不存草稿。
- 保存时带 `expectedStamp = patchStamps[row.level]`；服务端回 `code === 'stale-write'` 时：`setFormModal({...stale:true})`，`Notice(error)` = `文件已在别处被修改：重新加载后再改，或选择覆盖保存。`，并把底部两个按钮换成 `重新加载` / `覆盖保存`（L10529-10531）。`覆盖保存` = 带 `force` 重新提交（不带 `expectedStamp`）。

**删除确认弹窗**：标题 `删除 MCP 服务`，正文 `确定要删除「{name}」？配置将从补丁文件移除、工具立即下线，不可撤销`，主按钮 `删除`（danger）（L10614-10621）。

---

## 5. 详情弹窗与逐工具列表

标题行：`服务详情：` + `serverName`，右侧一枚**描边胶囊**显示 §2.4 的状态文案（不用一整块状态区，L10543-10550）。`wide: true`。

**配置节**（`mcp.detail.config`，右上动作组：`重启` + `显示密钥`/`隐藏密钥`）：

| 行 label | 值 |
| --- | --- |
| `条目 ID` | `row.id` |
| `级别` | `mcp.level.<level>`（全部级别/应用级/全局/已加载 里的对应一个） |
| `传输方式` | `row.transport || '—'` |
| `Loader 登记` | `已登记`（`row.live` 存在）/ `未登记` |
| `服务 URL` | 有则显示 |
| `启动命令` | `command + ' ' + args.join(' ')` |
| `请求头` | `k: v` 逐行（`: ` 分隔） |
| `环境变量` | `k = v` 逐行（` = ` 分隔） |

**运行状态节**：仅当 `hint` 非空（启动失败 / 连上但没工具）才渲染，标题 `运行状态`，正文 hint，tone 为 bad 时用 error 样式、其余 warning（L10571-10575）。状态本身不重复叙述。

**备注节**：标题 `备注（随上下文注入发给模型）`，正文 = `row.notes`；**无备注时也渲染同一块**，只是灰字 `当前没有备注`（L10576-10584，注释写明「没备注也应该有边框」）。**详情页只读**——备注只能在编辑表单里改（L10577-10579）。

**工具节**：标题 `工具（{count}）`（loading 时 count 显示 `…`）+ 右上 `刷新工具`。

工具行（`div.dsm-tool`，停用时追加 `-off` 视觉）：

```
tool_name            [上次运行时]  [N 个对话]                    ( ●)
描述文本（可「展开」/「收起」）
key *   string   desc        ← 每行一个参数：名（required 加 " *"）/ 类型（缺省 "any"）/ 描述
```

- 逐工具开关 `label` = `启停工具 <tool.name>`；`disabled` 条件：`busy!==null || 场景锁定 || 服务器在本层不可见 || 停用表 unknown`（L10428）。
- 三种 `title`（悬停解释为什么灰）：停用表坏 → `停用表状态不可读：这些工具此刻全部不可调用，修复或重置停用表后才能开关。`；服务器在本层隐藏 → `这台服务器在本会话里看不到：先在上面打开它，再拨工具`；全局关着而本层拨开 → `全局关着：打开后仅为这个对话临时运行，全局设置不变。`
- 工具节固定说明文字（工具列表上方）：`停用的工具对模型不可见，改动即时生效`（L10411）。
- 空/错/加载：`正在获取工具列表…` / `加载工具失败：` + error（error 样式，`role="alert"`）/ `该服务暂无已注册工具。`（L10402-10407）。

### 5.1 「被停用」与「上次运行时」

- **被停用的工具**：仍在列表里、开关为关、行加 `dsm-tool-off` 视觉；`mcpm-tools` 会为侧车里记着但当前 schema 里已消失的停用工具**补一条占位行**：`description: '（已停用；描述暂不可用）'`、`parameters: []`（`lib/mcp/manager.js` L594-603）。→ 停用工具**永远不会从列表消失**，否则在界面上再也开不回来。
- **「上次运行时」= `tool.stale === true`**：该工具只存在于 `mcp-known-tools.json` 缓存（服务器此刻没在跑，`schemas()` 里没有它），描述取自缓存，行尾挂 `上次运行时` 标签**明说不是实时数据**（客户端 L10415-10416；宿主 `lib/mcp/manager.js` L605-621）。宿主给这类行的描述缺省值是 `（服务器未运行；这个名字来自上次运行记录）`。
- `stale` 行的 `enabled` 与 live 行同口径（整台停用 `*` 时也报停用），否则同页会自相矛盾（同文件 L614-616）。
- 停用表整表损坏时 `disabledState === 'unknown'`：详情页先挂 `停用表状态不可读：…` 警告条，再**把所有开关锁住**，并且**不把「开着」当默认值**（`globalOn = detailToolsUnknown ? false : tool.enabled !== false`，L10039）。

---

## 6. 导入 / 导出 UI

### 6.1 导入（`mcp.importJson.*`，大弹窗）

标题 `导入 MCP 服务器（补丁片段 / JSON）`；顶部 help：`认 dsh 补丁片段（- insert: 块）与 mcpServers / rows / 裸数组 JSON；提交前核对名字与传输方式。`

- 主输入：`textarea`（14 行），**初始为空**，`placeholder` = `MCP_IMPORT_TEMPLATE`（一段真实补丁片段，两条示例覆盖 stdio 与 streamable-http，名字带 `example` 前缀；见 `client.js@1024020`，L14468-14488）。历史上预填过模板又被回退，理由：「预填让人以为已经填好了」（L14492-14494）——**不要预填**。
- 旁边 `选择文件` 按钮 + 分隔文字 `或粘贴在上面的输入框里`；`accept=".json,.yml,.yaml,.txt"`（L14600-14603）。
- 解析（防抖后）：
  1. 先按 **JSON** 试：`{mcpServers|servers|mcp:{…}}` → `{rows:[…]}` → 裸数组 → 裸映射（每个值都有 `command` 或 `url`）；解析不出 JSON（抛错）则**不是**错误，转 2（L14436-14452）。
  2. 再交宿主 `mcpm-parse-patch {text}` 解析 YAML 补丁片段（客户端不装 `js-yaml`，L14341-14345）。
- 每条预览行：勾选框 + 名字 + `transport` 标签 + `导入后停用` 标签（若 disabled）+ 端点（stdio 拼 `command + args.join(' ')`，否则 `url`）+ `原名：{name}`（被改名时）+ 致命错误 + 若干 notice + 右侧 `将跳过（已存在）`/`将覆盖（已存在）` + `{count} 项密钥/请求头`。
- 传输方式判定**只看有没有 `command`**，不看 `type` 字段（`sse`/`http`/`streamableHttp` 取值太杂，照抄会把 stdio 变成连不上的 http，L14379-14381）；`type` 属被忽略字段。
- 逐条 notice（必须复用文案）：`名字已净化：{from} → {to}`、`批次内重名，已改名：{from} → {to}`、`参数写成字符串，已按空格拆成数组`、`参数形状不认识，已忽略`、`{key} 不是对象，已忽略`、`已忽略未知字段：{keys}`。
- 致命项（不可勾选）：`既没有 command 也没有 url，无法导入`、`地址需以 http:// 或 https:// 开头`。
- 重名处理是**两枚互斥分段按钮**（无 `重名时` 前置标签，靠 `aria-label`）：`跳过重名`（默认）/ `覆盖重名`。
- 有 `secretCount > 0` 的行时挂 warn：`含密钥 / 请求头的条目按明文写入补丁文件；打码串（••••）不入库，沿用补丁里的旧值。`
- 其他提示：`补丁片段解析中…`；`解析失败：{error}`；`没认出可导入的结构：…`；`没有条目：这段内容里没有一条 MCP 服务器`；`这一批 {count} 条，建议分批导入（一次发整批，中途失败不好定位）`（>20 条时）；`已选 {count} 条`；`没有可导入的条目（非法的那几条不能勾选）`。
- 提交按钮文案：`导入 {count} 条`，进行中 `导入中…`，`disabled = busy || chosen.length === 0`。
- body：`{json: JSON.stringify({rows: chosen.map(r => r.payload)})}`，`conflict === 'overwrite'` 时才附 `conflict:'overwrite'`（L14542-14543）。
- 结果：`新增 {added} · 覆盖 {overwritten} · 跳过 {skipped}`；有跳过 → 明细 `跳过明细：{items}`（`id：reason`，`；` 连接）；有 `warning` → 同块追加（L14615-14618）。

### 6.2 导出（`mcp.exportJson.*`，大弹窗）

- 打开即 `mcpm-export {dryRun:true}` **只取 JSON 做预览，不落盘**（L14636-14644）；顶部常驻 warn：
  `导出内容含明文凭据：环境变量与请求头里的密钥原样带出。别把这份 JSON 发到群聊、截图或公开仓库里。`
- 字段：`导出目录`（`export.outDir`）+ 右侧 `浏览…`；默认目录 = 共享的 `defaultIoDir()`。
- 预览：`<pre>` 原样 JSON；已落盘时补一行 `已导出到：{path}`。
- 底部两颗：`导出到目录`（进行中 `导出中…`；`disabled` 含「目录为空」）/ `复制到剪贴板`（成功后 1.5 秒变 `已复制`）。
- 失败文案：`导出失败`、`写入失败：目录不可写或路径不对`（`savedTo` 缺失时**必须**报这句，否则界面会谎称「已导出到…」）。
- 加载文案：`正在读取配置…`。

### 6.3 重启 / 备份类提示（页面直接可见的）

| 场景 | 文案 |
| --- | --- |
| 重启按钮 tooltip | `重连服务，最长约 11 秒（启用状态不变）` |
| 重启成功/带告警 | `已重启：{name}` / `已重启，但有告警：{warning}` |
| 整理补丁说明（弹窗正文） | `清掉同一服务反复启用/停用留下的失效开关记录。`（按钮 `确认整理`） |
| 整理补丁结果 | `补丁文件已整理：清掉 {count} 条失效的旧开关记录，服务的启用/停用状态未变` / `补丁文件已经很干净，没有可清理的旧记录` |
| 重置停用表（弹窗正文） | `停用表当前损坏或不可读。重置会先保留一份取证副本（损坏时），再把停用表写成空表 —— 所有 MCP 工具将恢复可用。`（按钮 `重置`） |
| 重置结果 | `停用表已重置；所有 MCP 工具恢复可用` / `停用表已重置；原文件已取证保留：{path}` |
| 删除确认 | `确定要删除「{name}」？配置将从补丁文件移除、工具立即下线，不可撤销` |
| 全部关闭确认 | `「{name}」会立即关闭，正在使用它的对话 / 工作区也会一并关闭（它们的开关会变成关闭）；之后可以重新打开。`（标题 `全部关闭？`） |
| 备注没写进去 | `服务已保存，但备注没写进去。` |

> 参考实现里**没有**「改完要重启宿主才生效」这条 MCP 页提示（重启只指 `mcpm-restart` 的「重连一台服务」）。「配置改了待重启」那句属于**访问令牌**设置，见 `client.js@303244` 的 `compat.token.pendingRestart`，与 MCP 页无关——**别错误移植**到 MCP 页。

---

## 7. 必须复用的错误 / 状态文案（逐字）

| key | 中文（逐字） | 出现位置 |
| --- | --- | --- |
| `mcp.disabled.unknown` | `MCP 停用表损坏或不可读：所有 MCP 工具已被拒绝调用。请修复文件或重置停用表后重试。` | 页头 warn 横幅（带 `重置停用表` 按钮） |
| `mcp.tools.stateUnknown` | `停用表状态不可读：这些工具此刻全部不可调用，修复或重置停用表后才能开关。` | 详情工具节 + 逐工具开关 tooltip |
| `mcp.err.warnings` | `读取补丁告警：`（后接 `；` 连接的告警串） | 页头 warn |
| `mcp.msg.loadFailed` | `加载失败` | 列表读失败兜底 |
| `mcp.msg.failed` | `操作失败` | 所有写操作失败兜底 |
| `mcp.msg.ok` | `操作成功` | 批量启停 |
| `mcp.msg.warn` | `操作完成，但加载器有提示：{warning}` | 刷新工具带 warning |
| `mcp.msg.noteFailed` | `服务已保存，但备注没写进去。` | 编辑保存后 `mcpm-note` 失败 |
| `mcp.msg.toolsRefreshed` | `已取到 {count} 个工具` | 刷新工具成功 |
| `mcp.msg.restarted` / `mcp.msg.restartWarn` | `已重启：{name}` / `已重启，但有告警：{warning}` | 重启 |
| `mcp.duplicate` | `重复 id` | 行标签（同一 id 出现两次会让宿主组装失败，**必须暴露**） |
| `mcp.tools.loadFailed` | `加载工具失败：`（拼接 error） | 详情工具节 |
| `mcp.importJson.parseError` | `解析失败：{error}` | 导入预览 |
| `mcp.importJson.parseError.shape` | `没认出可导入的结构：需要 dsh 补丁片段（- insert: 块），或 {"mcpServers": {…}}、{"rows": […]}`、数组 | 导入预览 |
| `mcp.exportJson.writeFailed` | `写入失败：目录不可写或路径不对` | 导出 |
| `stale.write.conflict` | `文件已在别处被修改：重新加载后再改，或选择覆盖保存。` | 编辑表单冲突 |
| `undo.done` / `undo.failed` | `已撤销` / `撤销有 {count} 项失败，请刷新后确认` | 批量启停撤销条（见 §8） |

**「停用表」= `mcp-disabled-tools.json`**（宿主侧文件名见 `lib/index.js` L5937 附近的侧车清单）。损坏 / 不可读 → `disabledState:'unknown'` → 执行侧拒绝**所有** `mcp__*` 工具。移植时不要把它弱化成「部分工具不可用」，那句文案是唯一能把用户引到「重置停用表」这颗按钮上的东西。

---

## 8. 参考 UI 里有、我们的面板**不能**抄（会变成死控件）

我们的 `plugins/dsh-connectors` 是「按 profile 读宿主工具注册表」的单层视图，**没有场景 / 作用域层 / 访问令牌**这三套机制。以下控件在当前面板里**没有落点**，直接删掉，不要留灰按钮：

1. **场景锁 / 场景横幅**：`有场景处于锁定状态：MCP / 技能 / 子智能体 / 记忆 / 提示词已整体冻结，先到场景页解锁再修改。`（`lock.banner`）与 `处于「{scene}」场景：依旧可以更改配置，改动会同步档案，退出后状态还原。`（`scene.switch.banner`）都依赖「场景」概念 → 不移植。
2. **层级与级别筛选**：`全局 / 应用级 / 已加载` 三组、`全部级别` 下拉、表单里的 `级别` 字段、（`mcpm.level.*`）。我们只有 profile 一份 → 保留**一个**无标题列表，不摆筛选器；表单不出现「级别」。
   - 注意分组顺序注释里那条 `全局在前` 只对多层成立，单层下没有意义。
3. **意图 / 租约 / 临时运行**：`临时运行 · {count} 个对话`、`临时运行 · {count} 个工作区`、`全局关着：打开后仅为这个对话临时运行，全局设置不变。`、`全局已全部关闭这台服务器：会话层也不能打开它。先在全局重新打开。`、页头与行菜单的 `全部关闭`（`scope-stop-now`）、以及行开关上的 `scoped` 来源染色。→ 我们的开关直接对宿主「启用/停用」，语义更窄，**不要**伪造租约徽章。
4. **会话层 / 逐工具会话覆盖**：会话作用域下写 `scope-set` / `mcpTools` 域；`这台服务器在本会话里看不到：先在上面打开它，再拨工具`。我们无会话上下文 → 逐工具开关只做一次写。
5. **访问令牌 / 显示密钥**：`显示密钥` / `隐藏密钥` 依赖 `mcpm-reveal`（宿主敏感 op，配了令牌才给明文），失败还会落到「去填令牌」提示。我们没有令牌，且**不应**在面板里暴露明文凭据 → **整颗按钮删掉**，配置节只显示打码值。`mcpm-reveal` 也别实现。
6. **批量撤销条**（`UndoBar`）：文案 `本次{action} {count} 个 MCP 服务器，当前共 {enabled} 个启用` + `已撤销`。它按行回写「操作前状态」，与意图/作用域耦合。我们的批量启停若只做单向写且写完立刻重读，可不做撤销；要做就做成**服务端可回滚**的两步，别只留一条文案。
7. **`mcpm-settings` 的设置 UI**：参考页面只**读**它取轮询间隔（`pollIntervalMs`），没有暴露成控件（L9568-9575）。→ 我们也别加「设置」入口，轮询间隔写常量。
8. **「检查 / 体检」**：整条已从参考实现移除（`mcpm-inspect`），见 L10004-10013。**不要**因为「MCP 管理页通常有连通性测试」就补一颗。
9. **`mcp.table.name`（`服务名称与地址`）**：词表里还在，但两行制改版后**已无调用点**（全库只在 i18n 表里出现）。别当成表头去还原。

**可以照抄、且有价值的**：状态机（§2.4）、`重复 id` 标签、`上次运行时` 标签、损坏停用表的横幅 + 重置、导入的「按 command 判传输」与逐条 notice、导出「dryRun 预览 + 显式落盘 + `savedTo` 缺失即报写入失败」、以及内容指纹去重的 5 秒轮询。

---

## 9. 落到 `dcon-*` 的映射建议（最小改动）

- 页面骨架：`dcon-app` / `dcon-head`（标题 `MCP` + 副标题 + `dcon-dots` 两个统计徽章 + `dcon-actions` 五个按钮）/ `dcon-body` > `dcon-inner` > 一张 `dcon-card` 里铺行；行沿用现有 `dcon-item` / `dcon-item-top` / `dcon-item-title` / `dcon-item-main` / `dcon-item-desc`；开关用现成 `dcon-switch`，标签用 `dcon-badge` / `dcon-chip`，提示条 `dcon-warnbox` / `dcon-infobox`，弹窗 `dcon-modal`，表单 `dcon-field` / `dcon-input` / `dcon-textarea` / `dcon-select`。
- 状态点直接复用 `dcon-dot` 的 `ok / warn / bad` 变体，别新造一套颜色。
- 前端状态：`{ loading, error, rows, disabledState, msg:{kind,text}, busy, startingRows{key:ts} }` + `pollIntervalMs=5000` + 指纹去重。
- 宿主半边（`plugins/dsh-connectors/index.js` + `mcp.js`）需要新增：`POST /dsh-connectors/api/mcp` 的 `{op,args}` 分派，op 至少 `mcp-list / mcp-add / mcp-edit / mcp-remove / mcp-restart / mcp-tools / mcp-tool-enabled / mcp-tools-refresh / mcp-import / mcp-export`。**命名去掉 `mcpm-` 前缀**是我们这一侧的取舍，参照参考实现只是为了让语义一一对上；但**回包字段名保持同形**（`rows / paths / disabledState / patchStamps / tools[].stale / added / overwritten / skipped / savedTo`），这样参考文档 §2–§6 的文案可以直接套。
- 写操作要有**前置校验 + 冲突戳**（`expectedStamp`）与「文件已在别处被修改」的三选项（重新加载 / 覆盖保存）——这是参考实现里最值得学的稳健性，不是可选项。

---

## 10. 未确认（UNCLEAR，不得凭空补）

- `mcpm-add` / `mcpm-edit` 里 `level` 的**默认值**：客户端 `emptyForm()` 是 `level:'global'`（L9200），但我们的单层投影无此概念 → 由我们自己的宿主决定，参考实现不提供答案。
- `mcpm-settings` 除了 `pollIntervalMs` 还有哪些字段参与界面：客户端只读 `pollIntervalMs`；宿主 `SETTINGS_DEFAULTS` 另有 `toolDescriptionMaxLength`、`requireConfirmForModel*` 等（`lib/mcp/manager.js` L372），但**页面上没有任何控件**。
- `mcpm-export` 的 `{dryRun:true}` 与 `{outDir}` 之外是否还有参数（如 `includeSecrets`）：MCP 导出弹窗只发这两个（L14640 / L14651）。宿主其它域有 `includeSecrets` 概念（`lib/op-registry.js` L288 注释），MCP 这条未在界面出现 → UNCLEAR。
- `PATHS` 三个字段（`global/project/profile`）的**展示顺序**：只在分组头 `dsm-path` 里各用一次，缺省时不渲染；没有「三个一起列」的视图。
- 逐工具 `parameters[].type` 的取值集合：界面直接显示 `param.type || 'any'`，不校验、不枚举 → 由宿主 schema 决定。
- 「备注」是否参与工具停用表/注入段之外的其他通道：本页只见 `备注：` 行、表单、详情三处；`mcpm-note` 只按 `id` 写侧车 → 无更多界面可查。

---

### 附：本文引用的关键偏移速查

| 偏移 | 内容 |
| --- | --- |
| `client.js@710407` | `const emptyForm = () => ({ serverName: '', transport: 'streamable-http', … note: '' })` |
| `client.js@711077` | `const MCP_TRANSPORT_OPTIONS = [` … `{ value: 'streamable-http' …` / `{ value: 'stdio' …` |
| `client.js@760103` | `const isRunning = (row) => !!(row.live && row.live.enabled && row.live.phase === 'active')` |
| `client.js@764314` | `if (row.live && row.live.phase === 'failed') return { text: mt('mcp.live.failed'), tone: 'bad' }` |
| `client.js@774200` | `return React.createElement('section', { key: group.key, className: 'dsm-source' },` |
| `client.js@774754` | `React.createElement('span', { className: 'dsm-count' }, String(groupRows.length)),` |
| `client.js@775067` | `// 表头已随两行制拆除（REDESIGN §3.4 没有表头行；列对齐改由行内两行承担）` |
| `client.js@777230` | `tool.stale ? h('span', { className: 'dsm-tag' }, mt('mcp.tools.stale')) : null` |
| `client.js@778016` | `React.createElement(Switch, { on: detailServerHidden ? false : toolFlag(...).value,` |
| `client.js@778687` | `label: mt('mcp.toggleTool') + ' ' + tool.name,` |
| `client.js@788589` | `title: React.createElement('span', { className: 'dsm-modal-title-row' },` + `mt('mcp.detail.title')` |
| `client.js@789374` | `React.createElement('button', { type: 'button', className: 'dsm-btn dsm-btn-quiet', title: mt('mcp.btn.restart.title'), disabled: busy !== null \|\| detail.row.level === 'loader' …` |
| `client.js@789927` | `configRow(mt('mcp.detail.entryId'), detail.row.id),` |
| `client.js@795737` | `title: 'MCP',`（`PageHead` 的调用从上一行 `React.createElement(PageHead, {` 起） |
| `client.js@796027` | `[summary.enabled + '/' + summary.total, mt('mcp.stat.total')],` |
| `client.js@796234` | `React.createElement('button', { key: 'new', … }, mt('mcp.btn.new'))` |
| `client.js@796530` | `React.createElement('button', { key: 'import', … }, mt('mcp.importJson.btn'))` |
| `client.js@796752` | `React.createElement('button', { key: 'export', … }, mt('mcp.exportJson.btn'))` |
| `client.js@796966` | `React.createElement('button', { key: 'compact', … title: mt('mcp.btn.compact.title') …` |
| `client.js@797426` | `React.createElement('button', { key: 'setall', … bulkAllOn ? mt('mcp.btn.disableAll') : mt('mcp.btn.enableAll'))` |
| `client.js@799232` | `React.createElement('input', { className: 'dsm-control dsm-search', … placeholder: mt('mcp.search.placeholder') …` |
| `client.js@800319` | `state.disabledState === 'unknown' ? React.createElement('div', { className: 'dsm-feedback dsm-warning', …` |
| `client.js@801084` | `jsonImportOpen ? React.createElement(McpJsonImportModal, {` |
| `client.js@1024020` | `var MCP_IMPORT_TEMPLATE = [` |
| `client.js@1027728` | `var args = { json: JSON.stringify({ rows: chosen.map(function (r) { return r.payload }) }) }` |
| `client.js@1031406` | `return h(Modal, { className: 'dsm-modal-lg', title: t('mcp.importJson.title'), …` |
| `client.js@1034036` | `h('button', { type: 'button', className: 'dsm-btn', disabled: busy \|\| !chosen.length, onClick: submit }, …` |
| `client.js@1035265` | `apiCall('mcpm-export', { dryRun: true }).then(…)` |
| `client.js@1035840` | `apiCall('mcpm-export', { outDir: target }).then(…)` |

中文词表原文位于 `client.js` 的 i18n 表（`mcp.*` 共 332 条 key，中英各一份）。定位方式：搜索 `"mcp.desc": "管理 MCP：新增、启停、重启，以及工具级开关。"`——它在 `client.js@426376`，其后连续的 `mcp.*` 段落即整张中文表（`@426376`–`@433919`），英文表在 `@547758` 起。
