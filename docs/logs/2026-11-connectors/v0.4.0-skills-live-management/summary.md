# v0.4.0 dsh-connectors：技能页接真实管理，MCP 页全量移植参考插件

## 一句话

「技能与连接器」面板里，「技能」不再是演示条目：清单来自宿主技能注册表，两个开关写回 `SKILL.md` 的
`disable-model-invocation` / `user-invocable`，查看/编辑/新建/复制、删除（移入回收站）只落在 `$DSH_HOME/skills`；
默认只列「我的技能」，工具栏多一个「显示系统级技能（n）」按钮把内置 / 项目 / 插件注册的只读技能展开。
「MCP」不再是我手写的只读清单，而是**把参考插件的 MCP 引擎逐字节搬进来**（MIT），再补宿主接线与本仓的页面：
服务器条目直接写 `cordis.patch.yml`，启停 / 逐工具开关 / 重启 / 导入导出都真正生效，**MCP 标签始终保留在选择栏里**。

主人原话：
- 2026-11-27 10:47：「技能与连接器版块，技能方面需要具备有真实管理的能力……可以把这个插件的代码移植到我们现有的技能与连接器版块。」
- 2026-11-27 11:11：「MCP 现在目前还是占位符。请替代为真实，如果没有接则不显示。SKILL 要加一个显示系统级 skill 的按钮。」
- 2026-11-27 11:45：「MCP没见？但是选择栏必须要有啊。」——按这句改成 MCP 标签常驻、空态在页内，不藏入口。
- 2026-11-27 11:5x：「MCP你也不能这么写。你还是全量移植别人插件里面的实现吧，别瞎猜瞎做了。」——按这句推翻我手写的
  只读归组实现，改为搬运 `dsh-plugin-tool-management@0.23.0` 的 MCP 引擎（owner 同轮在选项里选了「原样搬运它的 MCP 引擎」）。

## 方案与依据（多·快·好·省）

**技能侧最简方案**：读宿主已有的唯一真相，不建第二份状态。

- `ctx.get('skills').snapshot()` 是宿主合并后的目录（工作区 `.dsh/skills`、`.agents/skills`、`$DSH_HOME/skills`、随包、插件运行时注册）。
  上游没有启停 API，但每次加载都重读文件、watcher 会刷新目录，所以启停 = 改两个 frontmatter 键；其余写操作限定在
  `$DSH_HOME/skills` 这唯一可写根，插件与随包技能保持只读、给「复制为我的技能」出口。

**MCP 侧最简方案（推翻前稿）**：不自己猜 MCP 语义，搬参考实现。

- 我上一稿手写的「从 `tools.schemas()` 按 `mcp__<server>__<tool>` 归组」只能读、不能管；而 owner 要的是真实管理。
  自己按猜测重写 MCP 会有三类必踩坑：补丁方言、重启两段写的崩溃窗口、密钥打码入库 —— 参考插件为这三件事各写了一整套护栏。
- 所以：`plugins/dsh-connectors/mcp/engine/**` 与 `dsh-plugin-tool-management@0.23.0` 的 `lib/` 对应文件**逐字节一致**
  （sha256 已核对），只补两个断链的相对路径垫片（`engine/hub.js`、`engine/memories/index-io.js`）与一个新写的宿主适配层
  `mcp/host.js`；许可证副本在 `mcp/LICENSE`（MIT）。
- 不搬：场景锁定（`scene/*`）、会话作用域租约、访问令牌（`loader-token` / `prompt-shadow`）、它那 24 个模型工具。
  这些在本仓没有对应产品线，搬进来只是负担；页面随之不出现「显示密钥」「临时运行 · N 个对话」「全部关闭」这类控件。
- 保留的护栏：写补丁前备份（每份留 5 份，文件名与引擎的重启收尾正则一致）、`insert:` 块 + 归属注释、重复 loader id 守卫、
  打码值拒绝写回、`mcp-restart-state.json` 标记 + 启动时按备份反推恢复、逐工具停用的「看不见（`tools.restrict`，agent 作用域）
  + 调不到（`tools.guard`）」两侧。

**备选（已否）**：① 只读展示 MCP —— owner 明确要真实管理；② 装那个 npm 插件 —— 要版本豁免（它要 `>=0.2.3-alpha.2`，
本仓 `0.2.1-rc.5`）并连带 7 个用不到的标签页；③ 完全自研等价实现 —— 会重复它的三类护栏，且必然与上游分叉。

## 13:2x 追加：概览页整理（owner：「概览的UI有点乱，检查修复一下」）

先用独立预览（`.oil-ui/connectors-overview/`，React UMD + 假 `fetch`，载荷按真实接口形状构造）截图体检，量到的问题：

1. 页头状态胶囊被塞进 `h3` 里，加 `margin-left:auto` + `flex-wrap` → 被压成 16px 宽、文字溢出页头右侧被裁；
2. 同一套 `.dcon-dot` 既当页头胶囊又当 MCP 行的 8px 裸点，后一条规则把胶囊压成 8px（文字照样溢出卡片）；
3. MCP 页的 `.dcon-kv{font-family:monospace;word-break:break-all}` 是全局面板规则，概览的「当前条目」也被套上等宽字并断词
   （PENS 一格把「线」单个字挤到下一行）；
4. 卡片在网格里被拉伸到同高，但操作区跟着内容走 → 同一行的「进入 X」按钮高低不齐，且 kv 的底边与操作区上边线叠成两条线；
5. 页头数字与页签徽标口径不一：技能徽标算全部 5 条（含只读系统级），MCP 徽标只在打开过 MCP 页后才从 0 变 2（`mcpStats` 那时才拉）；
6. 「能力说明」那张通栏卡把每类的 boundary 重复一遍，页面拉长一屏；底部还有一条「新建连接器（预览）/ 恢复默认示例」演示栏。

修法（都落在 `client.js`，HTML/引擎一行未动）：

- 页头改两列 `dcon-head-row`：左标题块、右状态条（`justify-content:flex-end`，胶囊 `flex:none`），窄窗口整体换行不压字；
- 裸点改名 `.dcon-led`，胶囊留 `.dcon-dot`；`.dcon-card-head h4{min-width:0}`；
- kv 的等宽规则收进 `.dcon-mcp .dcon-kv`（MCP 页根加 `dcon-mcp`），概览回到正文 12px；
- `.dcon-card>.dcon-actions{margin-top:auto}` 把按钮钉到卡片底；卡片内 kv 去掉底边，只留操作区那条线；
- 数字统一到 `categoryStats()` / `counts`：技能只计「我的」（与技能页默认视图一致），MCP 用 `total`；面板挂载时先拉一次
  `mcpm-list`，不打开 MCP 页也有真实数字；
- 删掉「能力说明」通栏卡，把「新建连接器（预览）」做成第六格虚线格（五类卡片在两列里正好剩一格），概览页不再有底部栏；
- 顺带把 10.5px 的徽标/页签计数提到 11px（截图工具的「文字 <11px」提示清零）。

预览证据：`.oil-ui/connectors-overview/{before-overview,final-overview,tab-mcp,tab-skills,final-narrow}.png`
（1024 宽、700 窄两档，浅色主题；**不是宿主里的真实面板**，深色主题与真实宿主宽度未验）。

## 13:4x 追加：PENS 页改成占位版（owner 口述规格）

owner 原话（要点）：「PENS 首先有一个客户端，但是脱离客户端也能使用。所以，一个是显示 PENS-CENTER 连接状态，二是显示
PENS 现在分成两块，一个叫做 bundle（套件），一个叫做 ability（能力）。显示一个连接的能力清单。目前来说依然暂时不需要接入。
直接做UI占位继续。」

按这句把 PENS 从「通用分类卡片」换成一页专用占位：

- 顶部信息条写清「有独立客户端、脱离客户端也能用；本页是占位」；
- `PENS-CENTER` 卡片：状态胶囊「未连接」+ 客户端「未检测到（非必需）」+ 运行方式「本地客户端 / 脱离客户端独立运行」+
  最近心跳「—」+ **禁用的**「检测连接（占位）」按钮（disabled + title 说明没有接入实现）；
- 下面两列：左「套件 bundle」（3 个：写作 / 研究 / 舞台，各带能力数与「未加载」），右「能力 ability」（5 项：
  改写段落、提纲生成、网页摘录、舞台动作、语音播报，每项带所属套件、`action_class` 与所需授权，状态「待接入」）；
- 这两块的数据在 `client.js` 的 `PENS_BUNDLES` / `PENS_ABILITIES`，能力同时派生 `PENS_ITEMS` 喂给概览计数（PENS 5 项、0 启用），
  概览与页签徽标因此一致，不再用两条旧的 Stage App / CDP 演示条目；
- PENS 页同样去掉了预览底栏（没有可写的演示数据，留「新建 / 恢复示例」只会误导）。

占位不含任何写操作：不连 CENTER、不读客户端、不写补丁与文件；数据全是这一页里的示例。

## 改动清单

- `plugins/dsh-connectors/http-util.js`（新）：`HttpError`、`send`、`readJsonBody`。
- `plugins/dsh-connectors/skills.js`（新）：frontmatter 读写、`createSkillsManager`（list/toggle/read/write/create/remove/copy/find）、
  `createSkillsHandler`、`SKILLS_PREFIX`。删除 = 整个目录/文件 rename 到 `$DSH_HOME/connectors/trash/skills/<时间戳>-<名字>/` + `manifest.json`。
- `plugins/dsh-connectors/mcp/engine/**`（新，14 + 1 个文件）：搬来的引擎 + `boot/reconcile.js`；`hub.js`、`memories/index-io.js`、
  `atomic-write.js` 是本仓补的垫片。
- `plugins/dsh-connectors/mcp/host.js`（新）：把引擎需要的 `ensurePaths / readPatch / writePatch / readJsonFile(Strict) /
  writeJsonFile / withWriteLock（AsyncLocalStorage 可重入）/ message / wait / tools` 接到本仓；补齐停用表四态读（`missing` 而非
  `absent`，否则全新安装会被当成「读不出来」→ 所有 MCP 工具被拒）、补丁备份命名（`cordis.patch.yml.profile-<name>.bak-<14 位>`）、
  启动对账 `reconcileMcpRestart`。
- `plugins/dsh-connectors/mcp.js`（重写）：单路由 `POST {op, args}` → `mcpm-*` 分派；`GET` 只做只读自查（op 表 + 补丁路径）。
- `plugins/dsh-connectors/index.js`：两条前缀路由 + 共用 `localGuard`；`inject` 加 `tools`；`tools.guard` 注册执行侧拦截；
  `agent/created` / `agent/disposed` + 启动扫一遍把停用表应用到每个 agent 作用域；teardown 依次释放。
- `plugins/dsh-connectors/client.js`：技能页（`SkillsView` / `SkillRow` / `CreateSkillModal`，钩子提到早退之前）；
  MCP 页重写为移植版（页头统计 + 搜索/层级筛选 + 按层级分组的可折叠行 + 状态点/徽章 + 新增/编辑/详情/重启/删除/导入/导出/
  整理补丁/全部启用 + 详情里的逐工具开关与「上次运行时」标记 + 停用表损坏横幅与「重置停用表」；5 秒自轮询、无刷新按钮）。
- `plugins/dsh-connectors/{package.json,README.md}`：`files` 补 `mcp/` 与 `mcp.js`；README 的 MCP 节改写为「搬来的引擎 + 许可 + 接口」。
- `tests/connectors-mcp.test.mjs`（重写）：引擎真跑（增/列/启停/逐工具/删）、拒绝未知 op 与坏参数、POST 路由分派、
  全新安装不是「停用表损坏」、**被打断的重启能从补丁备份恢复**；`tests/connectors-skills.test.mjs`（加）：宿主接线 + `tools.guard` 拒绝；
  `tests/connectors-client.test.mjs`（改）：MCP 页发 `{op:'mcpm-list'}` 并渲染真实行。

## 边界与没做的事

- 只写 `$DSH_HOME/connectors/mcp/`（侧车 + 备份）与 profile / 全局两张 `cordis.patch.yml`；`deepseek-harness/`、Superagent、SurfCore 一行未动。
- 没做 SSE：参考引擎的 transport 只有 `stdio` / `streamable-http` 两支，手写 `transport: sse` 会被改成 `streamable-http`；
  要支持得自己加第三分支，本轮不加。
- 没接参考插件的 `pluginInventory` / `compat` 面板 / 审计流水 / 场景档案；因此「亮/灭」判定只用补丁 + 工具注册表，
  重启 op 不等待 loader 反映（参考实现靠 `pluginInventory` 轮询，这里没有那个服务）。
- 回收站没有「恢复」按钮（本轮未做；文件都在 `trash/skills/<stamp>-<name>/payload`，可手动还原）。
- `runtime` 技能的 `invocation` 来自注册者，面板不可改（没有文件）。
- **真机未验证**：宿主在 13:0x 已重启过（`$DSH_HOME/connectors/mcp/` 已由新 `host.js` 建出），页面能拉到真实数据；
  但 `acceptance.md` 的 A/B/C 三组还没有逐条勾选，概览改动只过了独立预览，没有在真实面板里看深色主题与真实宽度。
