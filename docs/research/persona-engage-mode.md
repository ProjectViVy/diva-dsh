# 人格按会话激活（「和她一起」）：可行性调研

- 状态：调研结论，**未改任何代码 / 配置 / profile**
- 日期：2026-12-12 (Asia/Shanghai)
- 触发：主人 2026-12-12 03:5x「以后不是所有的会话都默认注入人格数据，mempalace 不用拔掉。在《寻找真心之旅》右侧加一个小按钮叫「和她一起」，这样的会话激活后才会加载人格数据。同时在进入正式聊天的顶部出现一个提示（她正在做）。已经开始的会话不允许再修改。」
- 取证：本仓 `plugins/dsh-laputa`、`plugins/dsh-vivy-studio`、`plugins/dsh-mempalace`、`plugins/memory`、`plugins/dsh-daily`、`superagent/`、`patches/`、运行中 profile `.artifacts/dsh-home/profiles/superagent-local/`、DSH 检出 `deepseek-harness/`、运行态 Slot/Service 探针（`cordis_inspect_*`，2026-12-12 03:5x–04:1x）

## 0. 结论

1. **能做，而且不需要改 DSH 本体、不需要改 profile YAML、不需要新插件包。** 人格注入本来就是「每个 Agent 一份、每次装配重算」的结构：`agent.ctx.inject(['systemPrompt'])` + `text: () => cache.promptText()`（`plugins/dsh-laputa/src/adapter.ts:78-82`、`:36`），DSH 装配时会把空文本的 section 直接丢掉（`deepseek-harness/packages/core/system-prompt/src/index.ts:343`）。所以「这个会话不注入人格」= 那个 provider 返回 `''`，是既有代码路径，不是新机制。
2. **「已开始的会话不允许再修改」有现成判据，不用自己数消息。** DSH 的会话摘要位 `blank` 的定义就是「会话还没开始（没有任何一轮跑过）」（`deepseek-harness/packages/api/session-controller/tests/session-list-blank.host.spec.ts:2,77-88`），客户端 `useSessions()`/`useSession()` 里就有；宿主侧等价判据是日志里有没有 `turn/start`。开关只在 `blank` 时可写，首轮之后宿主返回 409。
3. **按钮贴标题右侧没有原生插槽，只有两条路**：① DOM 注入（`品牌词由 CSS ::before 画出`，所以右侧只有 DOM 一条路；`plugins/dsh-vivy-studio/brand.js` 已经在同一个子树里插 5 个感叹号，有先例）；② 换落点，用原生空列表位 `conversation.hero.options`（标题下方那行、右对齐，当前零占用）。两者都能被同一份宿主 API 驱动，取舍只是「位置忠实度 vs 类名耦合」。
4. **顶部提示用原生位就能做**：`conversation.session.header.actions`（列表、标题旁、当前零占用、`replaceRisk: none`）放一个 chip；不新增整宽横幅（DSH 没有对话区横幅插槽，要走 `shell.overlay` 自绘）。
5. **记忆不受影响**：`mempalace` 的 `mempalace:policy` 段与房间目录 context、`plugins/memory` 的记忆卡 context 都挂在**宿主级** `ctx.inject(['systemPrompt'])` 上（`plugins/dsh-mempalace/src/index.mjs:100-119`、`plugins/memory/src/card-prompt.mjs:179-187`），与人格是两个独立 provider。关人格不动它们。
6. **推荐方案 B（laputa 自持「按会话开关」）**，不推荐走「新建 agent preset」（方案 A）：A 要把 137 行的 `standard` 组合整份复制（`deepseek-harness/packages/bundle/web-app/presets/standard.patch.yml:1-137`，默认值在 `web-app/cordis.patch.yml:617-620`），preset 是**替换**组合而不是加标签（`agent-preset-registry/src/composition-inventory.ts:43`：没有指名 preset 的会话组合的是默认 preset），复制一份就多一份随 DSH 升级漂移的 YAML；而「和她一起」要的只是人格开/关，不是换一整套工具面。
7. **有一个必须先处理的问题：迁移。** 上线后若「无记录 = 关」，本会话（以及所有 12-12 之前的历史会话）会在下一轮**中途丢掉人格**——前缀变了、语义也断。必须有老会话规则（推荐「创建时间早于切换点 → 视为已激活」，见 D3）。
8. **代价估计**：宿主 ~120 行（存储 60 / 闸门 25 / 路由 35）+ 客户端 ~150 行（按钮 + chip + 取数）+ 单测 ~150 行；零 YAML、零 profile 改动；验证要 `npm run restart` + Ctrl+F5。

## 1. 口径与限制

- 「人格数据」在本报告里的定义 = **laputa 贡献的那两段 prompt section（`laputa:persona`、引导安装段）与 `laputa_init` 工具**（`plugins/dsh-laputa/src/adapter.ts:26-52,78-93`）。记忆（mempalace 房间目录、ActMem 记忆卡）、`AGENTS.md` 项目指令、工具权限都不算，也不动。
- 「激活」= 单个会话维度的开关，写入宿主侧存储，**按 sessionId 生效**；不是 profile 级 `enabled`，也不是全局设置。
- 「正式聊天」= 已有首轮之后的对话视图；空会话仍是 hero。
- 只读轮：没有跑任何构建/测试（本轮未改代码），所有 DSH 侧结论来自源码 + 运行态探针；标注为「未验证」的单列在 §7，不混进结论。

## 2. 现状盘点（证据）

### 2.1 人格是怎么进来的

| 事实 | 证据 |
| --- | --- |
| 每个 top-level Agent 创建时各装一份；agent 销毁即释放 | `plugins/dsh-laputa/src/adapter.ts:72-101`（`ctx.agents.list()` + `agent/created` + `agent/disposed`） |
| section 文本是**函数**，每次装配重算 | `plugins/dsh-laputa/src/adapter.ts:29-39`（`text: () => cache.promptText()`），注册于 `:78-82`，order = `DEPLOYMENT_PERSONA_PREFIX + 1/+2` |
| 空文本 section 会被丢弃，不留空壳 | `deepseek-harness/packages/core/system-prompt/src/index.ts:343`（`filter(section => section.text.length > 0)`） |
| 未初始化时改为注入「引导安装」段 + `laputa_init` 工具 | `plugins/dsh-laputa/src/cache.ts:242-247`、`adapter.ts:88-93`、`src/tool.ts` |
| 插件级开关 `enabled` 默认 false，本机 profile 置 true | `plugins/dsh-laputa/src/index.ts:37-55,77`、`.artifacts/dsh-home/profiles/superagent-local/cordis.patch.yml:62-66` |
| 只给 top-level，且排除 `dsh-superagent-worker` preset | `plugins/dsh-laputa/src/top-level.ts:22,30-34` |
| 面板 API 前缀 `/dsh-laputa/api`，已有 `register(route)` 帮手 | `plugins/dsh-laputa/src/http.ts:26,33,215` |
| 已有测试面：adapter / http / index / config / cache | `plugins/dsh-laputa/tests/{adapter,http,index,config,cache}.spec.ts` |

**推论**：闸门放在 provider 里（返回 `''`）就够，而且不需要在创建时决定——按钮可以在创建之后再点，因为文本是**每轮重算**的。这正是「激活后（首轮前）才加载人格」最省的位置。

### 2.2 记忆为什么不用拔

| 事实 | 证据 |
| --- | --- |
| `mempalace:policy` 段 + 房间目录 context 挂在宿主级 `ctx.inject(['systemPrompt'])`，只按 `context.agent` 是否有值 / 是否子 agent 决定文本 | `plugins/dsh-mempalace/src/index.mjs:100-119` |
| ActMem 记忆卡也是宿主级 `systemPrompt.context` | `plugins/memory/src/card-prompt.mjs:179-187` |
| laputa 之外没有第三处人格来源（vivy-tone 只换 superagent 提示词的中文，不含人格） | `plugins/dsh-vivy-tone/cordis.patch.yml` 头注释、`docs/architecture.md` §17 invariant 4 |

### 2.3 hero 与「寻找真心之旅」

- 标题文字不是 DOM 文本，而是 CSS 画出来的：`[class*="headline"] > [class*="titleGroup"] > span::after { content: "寻找真心之旅" }`（`plugins/dsh-vivy-studio/theme.css:478-492`）。
- 真实 DOM（DSH 检出）：`headline > [fishHitbox(brand.mark 槽位), titleGroup > (标题 span, previewBadge)]`（`deepseek-harness/packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx:137-158`）。
- 标题下方才是「工作区 / preset / 选项」那一行：`ConversationContent.tsx:110-135`（`conversation.hero.options` 右对齐、仅在有 session 时渲染），组装在 `:165-172`。
- **结论：标题右侧没有任何 slot**。`conversation.hero.brand.mark` 是**标题左边**的标记位。
- 同一子树里做 DOM 注入有先例：`plugins/dsh-vivy-studio/brand.js:37-66` 往标题 span 里塞 5 个 `.diva-bang`，并用 `MutationObserver`（`:70-87`）在 hero 重挂载后补回。

### 2.4 可用的插槽（运行态探针，2026-12-12 03:5x）

| 插槽 | kind / scope | 现占用 | 用途判断 |
| --- | --- | --- | --- |
| `conversation.hero.options` | list / session | **0 个** | 标题下方那行右端；原生，最稳 |
| `conversation.hero.brand.mark` | single / root | 空（皮肤用 CSS 隐藏了鲸鱼，改画宝石） | 在标题**左边**，不合用 |
| `conversation.hero.agentPreset` | single / session-maybe | DSH 自己的 preset 选择器 | 不抢 |
| `conversation.session.header.actions` | list / session | 0 个 | **顶部提示**的首选：标题旁，`replaceRisk: none` |
| `conversation.session.header.utilities` | list / session | 1 个（`schedule-catalog`, order -5） | 备选：右对齐 |
| `shell.overlay` | list / root | 额度提示等 | 只有要做整宽横幅才需要 |

两者的 `standardProps` 都含 `sessionId`、`useSession`、`useSessions`、`useSessionAccess`（探针返回），所以客户端能直接读 `blank`，也能拿到 sessionId 去调宿主。

### 2.5 「已开始」的现成判据

- `blank` = 「conversation not started（没有任何一轮跑过）」；命令/计划/标题这类独立事件**不**清掉 blank，只有 `turn/start` 清（`deepseek-harness/packages/api/session-controller/tests/session-list-blank.host.spec.ts:2,77-88`）。
- 客户端已经在用它复用空会话：`summary.blank && summary.cwd === workspace.path …`（`deepseek-harness/packages/client/ui-workspace/src/client/navigation.ts:234-250`）。
- 会话 id 在 hero 阶段通常已经存在（空会话是真会话，可被复用/改名），`openSession` 可用（`navigation.ts:293`；`ctx.sessions.create({agentPreset})` / `retain` / `scope` 的客户面先例见 `docs/research/encounter-chat-and-session.md:81-84`）。

### 2.6 方案 A 的代价（为什么不推荐）

- preset 是**替换**组合：`composition-inventory.ts:43` 的注释就是「没有指名 preset 的会话组合的是这个（默认）preset」；默认值是 `standard`（`web-app/cordis.patch.yml:617-620`），而 `standard` 是 137 行显式声明（`web-app/presets/standard.patch.yml:1-137`）。「只当标签用」的 preset 会丢掉 shell/fs 这些行——worker preset 的注释就是「standard 去掉用不到的」实证（`superagent/cordis.patch.yml` 中 worker preset 段）。
- 载体的形状是有的（`patches/superagent-router-delegation.patch.yml:14-17`），漂移有测试先例（`tests/superagent-router-overlay.test.mjs`），但那是为「工具面不同」付的代价，这里只为一个人格开关付同样代价不划算。
- 另外 superagent 会把它自己的 master/worker 会话强行改回自己的 preset（`superagent/src/app/sessions.ts:122-131`）；普通聊天会话不受影响，但说明 preset 这条轴是「别人的地盘」。

## 3. 候选方案

### 3.1 方案 B（推荐）：laputa 自持「按会话激活」

**存储**：`$DSH_HOME/laputa/engagement.json`（0600，临时文件 + rename 原子写）

```json
{ "version": 1, "cutover": "2026-12-12T04:00:00+08:00", "sessions": { "session-…": { "at": "…" } } }
```

只记「已激活」；`cutover` 在首次写盘时冻结，用来给老会话兜底（D3）。

**有效值**：`engaged(session) = 有记录 ? true : (session.header.createdAt < cutover)`

**闸门**（`adapter.ts`，约 25 行）：

```ts
scope.systemPrompt.section({ name: PERSONA_SECTION_NAME, order, interpolate: false,
  text: () => engaged(agent.session) ? cache.promptText() : '' })
```

引导安装段同一条件；`laputa_init` 在「切到激活」时再对本会话 `install`（或在 execute 里加一行拒绝守卫）。

**宿主 API**（`http.ts`，复用 `PANEL_PREFIX` 与既有 loopback 校验）：

- `GET /dsh-laputa/api/engagement?sessionId=…` → `{ engaged, locked, cutover }`
- `POST /dsh-laputa/api/engagement { sessionId, engaged }` → `200 { engaged, locked }`；已开始 → `409`；非本机 Host → `403`；未知会话 → `404`

`locked` 由宿主判：日志里有 `turn/start`（或读会话投影 `sessionListMetadata.blank`）即 true。

**客户端**（同一插件包的 `src/client.js`，已有面板前端与 slot 注册经验）：

- 按钮：`conversation.hero.options`（D1 选 A），或 DOM 注入贴标题右侧（D1 选 B）
- 顶部 chip：`conversation.session.header.actions`，`engaged && !blank` 时显示「她正在做」
- 状态取数：挂载时 `GET`，切换动作后以服务端返回为准（不乐观更新）；两处 UI 同源

**优点**：零 YAML、零组合风险、记忆/mempalace 完全不动、开关只影响 prompt 的一段前缀；失败面小（网络失败就退回「没激活」）。**缺点**：锁由我们自己执行（要靠 §2.5 的判据）；状态不在会话日志里（丢文件=丢标记，但历史会话靠 `cutover` 兜底，新会话丢了就退回关闭，安全方向）。

### 3.2 方案 A：新建一个「人格 preset」

`@deepseek-ai/dsh-agent-preset` 声明 `id: dsh-diva`，`plugins` = 复制 `standard` 137 行；`carriesPersona` 改成「只认这个 preset」；「和她一起」调 `agentPresets.select(agent, 'dsh-diva')`——DSH 自己保证「首轮后拒绝再选」（该 Remote 的契约：*Select a preset before a session starts its first turn*）。

**优点**：锁与持久化都归 DSH（记录进会话日志），用户还能在原生 preset 选择器里手动选。**缺点**：137 行 YAML 复制 + 漂移测试；preset 会出现在每个会话的选择器里；客户面能否对「已存在的空会话」调 `select` 未验证（本仓插件目前都是走自己的 HTTP 路由，没有 Remote 调用先例）；`laputa` 的排除逻辑要从「黑名单」改成「白名单」，影响 `dsh-superagent-router`（它今天靠「不在黑名单」拿到人格）。

### 3.3 方案 C：全局开关（不做），或「首轮输入时选」

- 全局开关：等于把 `enabled` 变成设置项，做不到「按会话」，与需求不符。
- 「首轮输入时选」：把按钮做成「发第一句前必须先选」的门，交互更重，且 hero 上的按钮本来就是最轻的入口；不建议。

## 4. 卡点

| # | 卡点 | 影响 | 对策 |
| --- | --- | --- | --- |
| K1 | 标题右侧没有原生插槽 | 按钮位置忠实度 | D1：DOM 注入 / 换落点 / 两者都做 |
| K2 | 冷启动 hero（还没选工作区、没有 sessionId）时按钮无 sessionId 可写 | 按钮在最开头的状态 | 先选工作区再显示，或点击时先建会话（D8） |
| K3 | 宿主侧「已开始」判据要自己算 | 锁的可靠性 | 读日志 `turn/start`（blank 的定义），或经投影读 `blank` |
| K4 | 开关晚于首轮 = 对话中途换前缀 | 语义断裂 + KV 缓存全失效 | **硬要求**：仅 `blank` 可写；老会话必须走 grounded 规则（D3） |
| K5 | `laputa_init` 工具的挂载时机（创建时 vs 切换时） | 未激活会话多一个工具 schema | 切换时对本 Agent 补装，或在 execute 里加守卫 |
| K6 | 两处 UI + 宿主真值可能不一致 | 「看起来开了其实没开」 | POST 成功才改 UI；GET 为准；不做乐观更新 |

## 5. 决策清单（不拍板不实施）

一条条回「按推荐来」即可。

- **D1 按钮落点**
  - A（保守）：`conversation.hero.options`——原生、零耦合、标题下方那行右端。
  - B（忠实）：DOM 注入到 `titleGroup` 标题右侧，复用 `brand.js` 的 MutationObserver；代价是耦合 DSH 类名（皮肤已经这么干）。
  - **推荐 C：先落 A 上线，再把 B 加上做「贴标题」，B 挂掉时 A 仍在。**
- **D2 「人格数据」的边界**
  - A（推荐）：只关 laputa 两段 + `laputa_init`；mempalace 目录、ActMem 记忆卡、`AGENTS.md`、工具权限全留。
  - B：连 ActMem 记忆卡（含「我的使命」那段）一起关；那样「她」基本不剩什么，但要接受人格与记忆分叉。
- **D3 老会话**
  - A（推荐）：`createdAt < cutover` → 视为已激活（不写盘）；之后新建的关。
  - B：全部关闭（本会话下一轮就掉人格，必须在 changelog 里明确）。
  - C：一次性迁移，把已有 `turn/start` 的会话写进 `engagement.json`。
- **D4 空会话能否来回切**：A（推荐）能，首轮前可取消；B 点一次就单向。
- **D5 顶部提示形态与文案**
  - A（推荐）：`conversation.session.header.actions` 里一枚 chip，未开始时也显示（「她正在做」/「她在场」待定），样式同现有 header 控件。
  - B：整宽横幅（要 `shell.overlay` 自绘 + 定位到对话列，代价明显）。
  - C：只在首轮之后显示（hero 阶段只有按钮表态）。
- **D6 存储**：A（推荐）单文件 `engagement.json`；B 每会话一文件（多、但并发写简单）。
- **D7 preset 路线**：A（推荐）本轮不做，先在报告里留口子；B 直接按方案 A 做。
- **D8 无会话时的按钮**：A（推荐）隐藏，先选工作区；B 点击时 `ctx.sessions.create()` 再激活（多一条失败路径）。

## 6. 实施形状（拍板后的落点清单，不是代码）

| 面 | 文件 | 改动 |
| --- | --- | --- |
| 存储 | `plugins/dsh-laputa/src/engagement.ts`（新） | 读/写/原子落盘/cutover 冻结；`engaged(session)` 纯函数（可测） |
| 闸门 | `plugins/dsh-laputa/src/adapter.ts` | section 的 `text` 与工具挂载读 `engaged()` |
| 配置 | `plugins/dsh-laputa/src/index.ts` | 新增可选 `engagement` 段（路径/是否启用），默认开；缺文件即「全关」 |
| API | `plugins/dsh-laputa/src/http.ts` | `GET/POST /engagement`，复用既有 loopback 校验与 `register` 帮手 |
| 客户端 | `plugins/dsh-laputa/src/client.js` | 按钮（hero.options 或 DOM）+ chip（header.actions）+ 取数 |
| 样式 | `plugins/dsh-laputa/src/client.js` 内联 class（或复用皮肤 token） | 小按钮、三态（未激活/激活/已锁定） |
| 测试 | `plugins/dsh-laputa/tests/{engagement,adapter,http,config}.spec.ts` | 见 §7 |
| 文档 | `plugins/dsh-laputa/README.md`、`docs/architecture.md` §17（如有需要） | 写清「默认不注入、按会话激活、记忆不受影响」 |

**不做**：不改 `deepseek-harness/`、不改 `superagent/`、不动 profile patch、不新建插件包、不加 preset。

## 7. 验证计划（拍板后执行，本轮未跑）

1. 单测：`cd plugins/dsh-laputa && npm test`（新增 engagement 纯函数、adapter 闸门两态、http 路由 4 种码、config 默认值）。
2. 反向验证：把闸门条件改成恒 true，跑同一批用例应红；恢复即绿（本仓既有做法）。
3. 真机（需 `npm run restart` + Ctrl+F5）：
   - 空会话 → 按钮出现且可点 → 顶部 chip 出现 → 说一句 → 该轮 prompt 里**没有** `laputa:persona`（用 `session_trace` 或日志核对前缀）；
   - 未点的空会话 → 说一句 → prompt 里也没有人格；
   - 已有轮次的会话 → 按钮不可点（hide/disabled），直接 POST 得 409；
   - 本会话（老会话）→ 仍然有人格；
   - 重启后再看：已激活的会话仍激活，未激活的仍关闭；
   - 记忆仍在：mempalace 房间目录、记忆卡照常出现。
4. 视觉：1440 亮/暗 + 460 窄屏，`oil_ui_shoot` 留证据。

## 8. 未验证

- 客户端插件在 `conversation.hero.options` / `conversation.session.header.actions` 里能否直接 `POST` 我们的路由并拿到 `sessionId`（props 里有 `sessionId`，按契约成立；**真机未跑**）。
- 冷启动（没有 sessionId）时 hero 的确切状态（读码像 `sessionId === undefined`，未真机确认）。
- 宿主侧用 `turn/start` 判「已开始」与 DSH `blank` 位是否逐例一致（读测试结论，未在真实会话上比对）。
- DOM 注入的**按钮**（带状态与事件）在 hero 重挂载/React 重渲染下是否稳定：`brand.js` 的先例是纯装饰 span，按钮是第一次。
- 两个标签页同时改同一会话（后写覆盖）的行为。
- 深色/窄栏下 chip 与按钮的观感；`header.actions` 溢出会被裁剪淡出，文案长度要控。
- superagent 的 `agent-preset/selected` 强制重选确认不碰普通会话（读码 `sessions.ts:122-131`，未真机）。

## 9. 参考（本地取证，2026-12-12）

- `plugins/dsh-laputa/src/{adapter,index,cache,top-level,http}.ts`、`tests/*.spec.ts`
- `plugins/dsh-vivy-studio/{theme.css:478-492,brand.js:31-87}`
- `plugins/dsh-mempalace/src/index.mjs:100-119`、`plugins/memory/src/card-prompt.mjs:179-187`
- `deepseek-harness/packages/core/system-prompt/src/index.ts:343`
- `deepseek-harness/packages/client/ui-conversation/src/client/skeleton/{EmptyHero.tsx:137-158,ConversationContent.tsx:110-135,165-172}`
- `deepseek-harness/packages/client/ui-workspace/src/client/navigation.ts:234-250,293`
- `deepseek-harness/packages/api/session-controller/tests/session-list-blank.host.spec.ts:2,77-88`
- `deepseek-harness/packages/preset/agent-preset-registry/src/composition-inventory.ts:43`、`packages/bundle/web-app/presets/standard.patch.yml`、`packages/bundle/web-app/cordis.patch.yml:617-620`
- `superagent/src/app/sessions.ts:122-131`、`superagent/cordis.patch.yml`
- `patches/superagent-router-delegation.patch.yml:14-17`
- `.artifacts/dsh-home/profiles/superagent-local/cordis.patch.yml:62-66`
- 运行态探针：`cordis_inspect_query`（client `Slots.listSubTree`、host `Service.listService`）
- 既有调研：`docs/research/{encounter-chat-and-session.md:77-96,companion-mode-and-fish-tone.md:108-131}`
