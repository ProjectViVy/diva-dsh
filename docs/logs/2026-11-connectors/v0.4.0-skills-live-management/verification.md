# v0.4.0 验证记录

被测代码在本轮工作区内：`plugins/dsh-connectors/{skills,mcp,http-util,index,client}.js` + `mcp/engine/**` + `mcp/host.js`。
以下命令全部在本机实际执行过（Windows / Node v24.14.1）。`node --test tests/*.test.mjs` 的多文件并行 runner 在本沙箱会以
EPERM 拒绝子进程管道，因此按文件逐个 `node tests/<file>.test.mjs` 跑（同一套 `node:test`，不跳过用例）。

## 1. 语法

| 命令 | 结果 |
| --- | --- |
| `node --check plugins/dsh-connectors/skills.js` | 通过 |
| `node --check plugins/dsh-connectors/mcp.js` | 通过 |
| `node --check plugins/dsh-connectors/mcp/host.js` | 通过 |
| `node --check plugins/dsh-connectors/mcp/engine/mcp/manager.js` | 通过 |
| `node --check plugins/dsh-connectors/mcp/engine/boot/reconcile.js` | 通过 |
| `node --check plugins/dsh-connectors/index.js` | 通过 |
| `node --check plugins/dsh-connectors/client.js` | 通过 |

引擎搬运完整性：`engine/**` 与 `.workspace/tool-management-ref/package/lib/**` 对应文件逐字节一致（另用
`node -e "import('./plugins/dsh-connectors/mcp/engine/mcp/manager.js')"` 确认整条 import 链能解析）。

## 2. 连接器自身用例

| 文件 | 结果 | 覆盖 |
| --- | --- | --- |
| `tests/connectors-skills.test.mjs` | **11 / 11** | 注册表 + 磁盘合并、可写根判定、frontmatter 改写、各种 4xx、create/copy/delete（manifest）、路由分发、**宿主插件真的注册出 skills + mcp 两条受保护前缀**、**`tools.guard` 只注册一次且真的拒绝停用工具** |
| `tests/connectors-mcp.test.mjs` | **6 / 6** | 引擎真跑：新增（写 `insert` 块 + 归属注释 + 默认停用）→ 列表（工具计数来自注册表、env 打码、`mcpm-reveal` 取明文）→ 整台启停 → 逐工具开关（`isToolDisabled` 两口径）→ 删除清干净；拒绝未知 op / 非法 serverName / 非法 url / 缺 id；`POST {op,args}` 分派与 `GET` 自查、`PUT` 405；**全新安装的停用表是 `ok` 不是 `unknown`**；**备份文件名能被重启收尾正则认出**；**被打断的重启能在下次启动按备份恢复** |
| `tests/connectors-client.test.mjs` | **5 / 5** | 契约（package/patch/inject 含 `tools`）、面板与侧栏注册、六类域壳（无网调用、MCP 标签始终在）、技能页真数据 + 系统级技能默认收起/按钮展开、**MCP 页真的发 `{op:'mcpm-list', args:{}}` 并把补丁行渲染成「1/1 已启用 / 2/2 个工具 / 已启用 · 2 个工具 + 工具 chips」** |

`connectors-client` 的测试替身本轮再修一处：MCP 页是子组件，`render()` 只跑顶层，必须先 `collectText` 触发子组件挂载
（其 effect 才会发请求），再等一拍、再渲染，否则断言看到的是永久的「正在读取」。

## 3. 旁路回归（改到共用代码的部分）

| 文件 | 结果 |
| --- | --- |
| `tests/google-mail-tools.test.mjs` | 3 / 3 |
| `tests/google-connection.test.mjs` | 3 / 3 |
| `tests/google-assistant.test.mjs` | 4 / 4 |
| `tests/gmail-filter-plan.test.mjs` | 18 / 18 |
| `tests/gmail-watch.test.mjs` | 10 / 10 |
| `tests/vivy-sidebar-core.test.mjs` | 8 / 8 |
| `tests/component-boundaries.test.mjs` | 2 / 2 |
| `tests/contracts.test.mjs` | 6 / 6 |
| `tests/ownership-boundaries.test.mjs` | 13 / 13 |

合计连接器 **22** 条 + 旁路 **67** 条，全过；没有把失败用例改成跳过。

## 4. 本轮修掉的三处接线缺陷（由 `spec/host-visibility.md` 指出，均已加回归用例）

1. 停用表四态读返回 `absent`，引擎契约是 `missing` → 全新安装恒为 `unknown` → `isToolDisabled` 把每个 `mcp__*` 判停用。
   修：`mcp/host.js` 返回 `missing`（并顺手剥 BOM）。用例：`a fresh install is not treated as a corrupt disabled table`。
2. 只有 `tools.restrict`（看不见）没有 `tools.guard`（调不到），而可见性半边在工具名被归一化等情况下必漏。
   修：`index.js` 注册 `tools.guard`，命中停用表即拒。用例：`host plugin registers the guarded skills route…` 里的 guard 断言。
3. 备份文件名 `cordis.patch.yml.bak-<ISO>` 不匹配引擎 `listPatchBackups` 的正则 → 重启收尾永远读不到备份。
   修：改成 `cordis.patch.yml.global.bak-…` / `.profile-<name>.bak-<14 位数字>`。用例：备份正则断言 + `an interrupted restart is reconciled…`。

## 5. 没验的（明确列出）

1. **真机路由**：宿主进程里的路由在 `apply()` 时注册，当前 3082 上跑的仍是旧代码；不重启，`/dsh-connectors/api/mcp`
   还是旧的 GET 只读实现。因此「页面真能拉到数据、写操作真能落补丁」本轮**未验证**。
2. **真实 MCP 服务器**：本 profile 没有 `mcp-client` 条目，只有「空清单 → 空态」与测试替身；没有接过真服务器。
3. **`tools.restrict` 是否真的在本版宿主生效**：可见性半边依赖 `agent.ctx.tools.restrict`（上游 `tools/src/index.ts:1105`
   要求 scoped ctx）。本版 API 存在，但没有在真宿主里观察「停用的工具从模型工具表消失」；执行侧 guard 已单独验证。
4. **重启一条龙的时序**：`mcpm-restart` 在测试里 2.5 s 完成（没有 `pluginInventory` 时不等 loader），真实宿主里
   「强制停用 → 等 loader 反映 → 写回」的完整时序未观察。
5. **启停是否真的影响模型/用户目录**：技能侧只验证了文件层面的写入与删除；watcher 生效后的目录变化需重启后观察。
6. **回收站还原**：只验证了删除后 `payload` 与 `manifest.json` 落盘，没有做还原操作（本轮没有还原入口）。

## 6. 概览整理（2026-11-27 13:2x）

| 检查 | 结果 |
| --- | --- |
| `node --check plugins/dsh-connectors/client.js` | 通过 |
| `tests/connectors-client.test.mjs` | **5 / 5**（新增两条断言：技能页 `dcon-foot` 数量为 0；四个演示页签每个仍有且只有一条底部栏） |
| `tests/connectors-skills.test.mjs` | **11 / 11** |
| `tests/connectors-mcp.test.mjs` | **6 / 6** |
| `tests/component-boundaries.test.mjs` + `tests/contracts.test.mjs` + `tests/ownership-boundaries.test.mjs` | 全过（退出码 0） |
| 独立预览截图（1024 宽 / 700 窄，`?nodiag=1`） | 通过：无控制台错误、无横向溢出、无图片加载失败、**无 <11px 文字提示**；六格等高、按钮底边对齐、状态胶囊完整 |

**没验的**：真实宿主里的概览（宽度由面板容器决定，不是预览的 980px）、深色主题下的对比度、真机上「显示系统级技能」展开后
概览「技能」格是否仍按「我的」计数（预览用假载荷，真实载荷里的 `editable` 已核对过接口实现，但没有在浏览器里看）。

## 7. PENS 占位页（2026-11-27 13:4x）

| 检查 | 结果 |
| --- | --- |
| `node --check plugins/dsh-connectors/client.js` | 通过 |
| `tests/connectors-client.test.mjs` | **5 / 5**：新增断言——PENS 页出现 `PENS-CENTER` / 未连接 / 套件 / 能力 / 写作套件 / 改写段落 / 待接入，且**没有开关、没有底部栏**；MSP 仍保留开关与底栏 |
| 独立预览截图（1024 宽 + 700 窄，`?nodiag=1`） | 通过：无控制台错误、无横向溢出、无 <11px 文字提示；窄容器下套件/能力两列自动落成一列 |

测试替身顺带修一处：`fakeReact.createElement` 原来不把子节点放进 `props.children`，`StatusDot` 这类 `{children}` 组件
在断言里会「丢字」；现在与真 React 一致（单子节点给值、多子节点给数组），不改变任何被测源码。

**没验的**：真实宿主里的 PENS 页、深色主题。占位页本来就没有接入，因此没有「连接 CENTER」这类可验行为。
