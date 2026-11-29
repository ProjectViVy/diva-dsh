# diva.「日常」现状盘点 · 页面 / 骨架 / 样式来源 / 真实数据面

> **调查对象**：`plugins/dsh-daily/client.js`（实测 **4881 行**，不是任务书里的 4563 行——文件已增长）、`plugins/dsh-daily/index.js`（502 行）、`plugins/dsh-vivy-studio/sidebar-core.js`（290 行）、`plugins/dsh-vivy-studio/theme.css`（1083 行），以及 daily 调用到的 `plugins/dsh-assistant/*`（`index.js` + `work/index.js` + `whisper/index.js`）、`plugins/dsh-connectors/index.js`。
> **读法**：`read` 分批通读 + `grep` 定位。`client.js` 全文分区读完：1–130（头/图标/文案）、131–569（`CSS` 常量全文）、571–1043（genui 清洗）、1044–1483（genui 渲染）、1484–2147（会话接线 / Markdown / 沙箱 iframe）、2148–2443（左栏 ChatPane）、2444–2592（Today + briefSpec）、2593–3152（个人助手配置面板）、3153–3620（AssistFrame / 任务页）、3621–4012（工作页）、4013–4272（悄悄话）、4273–4590（Today spec + 追溯）、4591–4881（页签 / DailyPage / 注册）。
> **纪律**：本文件只盘点，不含改法；不改任何代码；行号为真实行号；凡推断均显式标注「推断」。
> **证据口径**：本机 `$DSH_HOME = .artifacts/dsh-home`，真实数据快照见 §4.5。

## 结论先行

1. **当前水平：一个"数据接线正确、视觉自成一体的浅色工作台"，不是半成品也不是成品设计。** 四个页签 + 配置面板 + 追溯面板全部有真实宿主路由、有白名单投影、有空/错/加载三态中的多数；代码里已经没有假卡、假任务、演示数据（`client.js:4275-4277` 记录了 2026-11-15 删除验证期示例）。它的问题是**产品层缺组件**（进度、徽标、下钻、键盘、计数），不是"接不上数据"。
2. **改版最大的成本不在视觉，在样式与结构的绑定方式。** 全部样式是 `client.js:126-569` 的一个 CSS 字符串（444 行），定义过 **265 个 `.dl-*` 类名**；`tests/daily-client.test.mjs`（3444 行、用 20 行假 React 跑组件）里断言了 **74 个不同的 `dl-*` 类名、186 处引用**。改 DOM 结构 = 必须同步改测试。
3. **换肤换不动它：daily 与外壳主题零耦合。** 全文件对 `--dsw-*` / `--vivy-*` / `--diva-*` 的引用数为 **0**（grep 无命中）；它自带 39 个 `--dl-*` token（`client.js:135` + `1406`），且**没有深色模式分支**（grep `data-ds-dark-theme`、`prefers-color-scheme` 均无命中），而 `theme.css:198-330` 给外壳做了完整的深色覆盖。
4. **数据面是这页最扎实的部分，可以整段保留。** 前端只用 8 类宿主接口：`/dsh-daily/api/{today,config,status,run,user-insight/dismiss}`、`/dsh-assistant/api/{state,schedules,goals,whispers,trace}`、`/dsh-connectors/api/google/mail-filter`、`/orchestrator/api/tickets/:id/retry`。字段投影全是白名单纯函数（`cardsOf`/`briefOf`/`scheduleRowsOf`/`goalRowsOf`/`whisperRowsOf`/`traceOf`），有测试覆盖，**换 UI 不需要碰它们**。
5. **可以直接被新 UI 替换的层**：`TodayView` + `todaySpec`/`briefSpec`、`TasksView` + `renderScheduleRow`、`WorkView` + `renderGoalItem`/`renderGoalDetail`、`WhisperView` + `renderWhisperRow`、`TracePanel`、`AssistantPage` 全部 JSX，以及 `CSS` 字符串整体。
6. **不该动的层**：左栏 `ChatPane`/`useMainSession` 的会话接线（`retain`/`beginSubmission`/`foldThread`/折叠分界存 `localStorage`，`2148-2343`）、`genui` vendored 渲染器（左栏气泡里 `dsh-ui` 围栏靠它，`612-1483`）、宿主路由与投影函数。
7. **一句话**：把 `client.js` 上部的 `CSS`、中部的五个页面渲染函数、以及两处 `<style>` 注入（`2692`、`4818`）换掉，就是一个不碰数据、不碰会话、不碰宿主的新界面；剩下的工作集中在"补组件"和"重写 74 个被测试锁定的类名"。

---

## 1. 页面与入口

### 1.1 两个 `main` 面板

| 面板 | `main` key | 组件 | 注册行 | 左栏入口 | 图标 |
| --- | --- | --- | --- | --- | --- |
| 日常（工作台） | `daily` | `DailyPage`（`4727`） | `client.js:4858` | `id: 'daily'`、`order: -5`、label `日常`（`4865-4870`） | `DailyIcon` 咖啡杯（`4825-4844`） |
| 个人助手（配置面） | `assistant` | `AssistantPage`（`2846`） | `client.js:4862` | `id: 'assistant'`、`order: 17`、label `个人助手`（`4871-4876`） | `AssistantIcon` 罗盘（`3135-3152`） |

- 两个面板耦合方式：同一个插件、同一个 factory，共用顶部 `CSS` 常量；`AssistantPage` 通过 `AssistantShell`（`2689-2693`）自己再注入一份 `<style data-plugin="dsh-daily">`，因为 `<style>` 只挂在 `DailyPage` 的返回里（注释见 `2685-2688`）。
- 插件自述：`id: 'dsh-daily'`（`client.js:30`）、`return { apply, inject, name: 'dsh-daily' }`（`4879`）、`inject = ['slots']`（`34`）；宿主半边 `export const name = 'dsh-daily'`（`index.js:39`）。
- 装载方式：`plugins/dsh-daily/cordis.patch.yml` 只有一条 `insert: - id: dsh-daily`；`package.json` 的 `dsh.bundle.patch` 指向它，`dsh.client.platform = "web"`。

### 1.2 右栏四个页签

页签不是路由，是 `DailyPage` 的组件 state：

```js
const [tab, setTab] = useState('today');   // client.js:4729
const TABS = [                              // client.js:4594-4599
  { id: 'today',   label: 'Today' },
  { id: 'work',    label: '工作' },
  { id: 'tasks',   label: '任务' },
  { id: 'whisper', label: '悄悄话' },
];
```

| 页签 | 组件 | 入口行 | 数据源 |
| --- | --- | --- | --- |
| Today | `TodayView`（`2444`） | `4802-4811` | `GET /dsh-daily/api/today?date=` |
| 工作 | `WorkView`（`3946`） | `4812` | `GET /dsh-assistant/api/state` |
| 任务 | `TasksView`（`3535`） | `4813` | `GET /dsh-assistant/api/state` |
| 悄悄话 | `WhisperView`（`4224`） | `4814` | `GET /dsh-assistant/api/whispers` |

页签条的注册形状：`role="tablist"` + `aria-label="上下文"`（`4790`），每个按钮 `role="tab"`、`data-active`、`aria-selected`（`4791-4799`）。**没有 `role="tabpanel"`、没有 `aria-controls`、没有方向键处理**（见 §5 第 5 条）。

### 1.3 面板内的第三层：追溯面板

追溯不是第五个页签，是叠在页签内容之上的同页详情面板：`const [trace, setTrace] = useState(null)`（`4781`）；非空时 `.dl-ctx-page` 加 `data-hidden="true"` 整页藏起来、`TracePanel` 顶上（`4801`、`4815-4817`），CSS 是 `.dl-ctx-page[data-hidden="true"]{display:none}`（`541-542`）。页面组件不卸载，所以返回后选中状态还在（注释 `4779-4780`）。

### 1.4 左栏入口与「VIVY工具」白名单

`sidebar-core.js` 不注册入口，它只把 React 已经渲染好的 `sidebar.panellist` 行**分组**：读每行的 `aria-label` 决定归属（`88`、`99`），插自己的表头（`143-166`），写 `data-diva-group` / `data-diva-rail` / `data-diva-core` / `data-diva-tools`（`240-253`），状态存 `localStorage`（`64-81`）。

| 常量 | 行 | 作用 | 与「日常」的关系 |
| --- | --- | --- | --- |
| `NAV` | `29` | `nav[class*="panelList"]` | 分组作用域 |
| `GROUPS` | `36-39` | `core`=VIVY心核 / `tools`=VIVY工具 | 两组表头 |
| `KEEP` | `47` | `^(插件\|plugins\|自动化任务\|…\|相遇\|日常\|更多\|more)$` | **`日常` 在保留名单里**：不折进任何组，留在「插件」上方 |
| `TAIL` | `50` | `^(更多\|more)$` | 更多永远是列表末行 |
| `TOOL` | `54` | `^(上下文洞察\|…\|个人助手\|assistant…\|技能与连接器\|…)$` | **`个人助手` 是 VIVY工具 的成员**，靠这个白名单进组 |
| `RAIL_MAX_WIDTH` | `58` | nav ≤ 80px 视为 rail | rail 布局下表头 `display:none`（`theme.css:1055-1057`） |

分组相关的样式在 `theme.css:991-1077`（`.diva-core-head` / `.diva-core-chevron` / `[data-diva-rail]` / `[data-diva-core="collapsed"]`）。**这一段是外壳 chrome，与 daily 自己的 `.dl-*` 样式没有交集。**

### 1.5 一句话层级

```
sidebar.panellist
├── 相遇 (dsh-live2d, order -10)          ← 保留行
├── 日常 (dsh-daily, order -5)            ← main key = 'daily' → DailyPage
│     ├── 左栏 ChatPane（Superagent 主会话）
│     └── 右栏 4 页签 + 追溯覆盖层
├── 插件 / 自动化任务 …（外壳行）
├── VIVY心核（表头）
└── VIVY工具（表头）
      └── 个人助手 (dsh-daily, order 17)  ← main key = 'assistant' → AssistantPage
```

---

## 2. 每个页面的 DOM 骨架与组件

### 2.1 共用外壳（`DailyPage` 返回，`4785-4818`）

```
div.dl                                   ← 39 个 --dl-* token 的挂载点
└── div.dl-app                           ← grid: 1.5fr / 1fr，gap 18，padding 22（137）
    ├── section.dl-chat                  ← 左栏
    └── aside.dl-ctx                     ← 右栏
        ├── header.dl-ctx-head
        │   └── div.dl-tabs[role=tablist]
        └── div.dl-ctx-scroll            ← 唯一滚动的右栏容器（207）
            ├── div.dl-ctx-page[data-hidden]
            │   └── {页签组件}
            └── TracePanel（trace !== null 时）
```

版式常量（全部硬编码在 CSS 字符串里）：两栏 `minmax(0,1.5fr) minmax(0,1fr)`、`gap:18px`、`padding:22px`（`137`）；≤940px 单栏且右栏 `min-height:420px`（`380`）；≤680px 内边距降到 12px（`563`）。

### 2.2 左栏 `ChatPane`（`2201-2422`）

| 区块 | DOM | 行 | 组件 |
| --- | --- | --- | --- |
| 页头 | `section.dl-chat > header.dl-chat-head` | `2346-2362` | `span.dl-wordmark`（`diva` + 珊瑚句点 `143-144`）、`span.dl-thread-pill[data-live]`（在线/处理中/未接上）、`div.dl-head-actions`（新建聊天 / 停止） |
| 消息流 | `div.dl-thread` | `2364-2395` | 空态 `div.dl-empty.dl-empty--chat`（`2366-2369`，带重试按钮）、折叠条 `div.dl-fold > button.dl-fold-btn`（`2371-2377`）、`div.dl-msg[.dl-msg--me][.dl-msg--ui] > div.dl-bubble`（`2319-2343`）、待发气泡 `.dl-bubble--pending`（`2387-2388`）、打字指示 `.dl-typing` 三点（`2390-2393`）、错误行 `.dl-msg-error[role=alert]`（`2395`） |
| 输入 | `div.dl-composer > div.dl-composer-pill` | `2397-2421` | `textarea.dl-input.dl-input--area`（rows=1、Enter 发送、Shift+Enter 换行）、`button.dl-send`（30×30 圆角方块） |

一个气泡里可以混三种内容（`2319-2343`）：纯文本走 `renderMarkdown`（`1815`，手写 Markdown：标题/列表/表格/引用/代码/链接，`1571-1839`）；```dsh-ui 围栏走 vendored `renderSpec`（`1869-1883`、`1470-1481`）；```html 围栏走沙箱 iframe——但 `FREE_HTML_UI = false`（`1841`），这条目前**关闭**，HTML 围栏按纯文本显示。

### 2.3 Today（`TodayView`，`2444-2508`）

DOM 骨架：

```
div.dl-view
├── div.dl-today-bar
│   ├── span.dl-today-label      ← "今天的界面 · 结构化卡片"（2461）
│   ├── button.dl-today-refresh  ← 梳理一次（2480-2488）
│   ├── button.dl-today-refresh  ← 生成简报（2489-2493）
│   └── button.dl-today-refresh  ← 刷新（2494-2500）
├── div.dl-assist-msg[data-tone] ← 扫描结果一行（2474-2476）
├── {loading ? div.dl-today-days.dl-today-days--loading : null}   ← 3 张骨架卡（2462-2468）
├── div.dl-today-days > renderSpec(briefSpec(brief))              ← 个人助手两区（2471-2473）
└── div.dl-today-days > renderSpec(todaySpec(data))               ← worker 的卡 + 历史（2507）
```

- **「需要注意 / 想了解」两区**都是 genui spec，不画 card、不画 divider（原因写在注释 `2513-2514`）：`row([text(h3 '需要注意'), badge('个人助手','accent')])`（`2518`）→ 空/错误/每条 attention（`2519-2539`）→ `text(h3 '想了解')`（`2540`）→ 简报状态与每条推荐（`2541-2552`）。
  - attention 每条渲染成：`row([badge(严重度), text(title,'h3')])` + `text(why,'body')` + `text(来源 · 证据 · 到期,'caption')` + 可选的 `link('打开邮件'/'打开日历')`（`2525-2532`）。
  - 严重度文案 `SEVERITY_LABEL = {high:'要人', normal:'留意', low:'有空再看'}`（`2568`）；来源文案 `SOURCE_LABEL`（`2569-2578`）。
- **worker 的卡**（`todaySpec`/`daySection`，`4296-4319`）：每天一个 `divider{label:'11 月 16 日'}` 分区头 + 每张卡一个 `card{title, items:[body, ...nodes]}`（`4308`）。今天没卡 → 一句 `TODAY_EMPTY_TEXT = '今天还没有要注意的事情哦！'`（`4279`、`4316`）。历史只画有卡的日子（`4633-4644`）。
- 状态族：
  - 加载：3 张 shimmer 骨架卡（`.dl-skel-card`，`180-186`），`aria-busy="true"`。
  - 空：一句 muted 文本；`brief === null` 时另有「今天还没有梳理过。点上面的「梳理一次」」。
  - **失败：没有独立表现。** `fetchToday` 任何异常/非 200/`ok!==true` 都返回 `null`（`4703-4725`），`DailyPage` 于是把 `state` 设成 `'failed'`（`4743`），但 `TodayView` 只读了 `today.data === null && today.state === 'loading'`（`2446`）——**`'failed'` 从未被渲染分支消费**。结果：宿主没起 / 路由 500 / 网络断，页面显示的是「今天还没有要注意的事情哦！」+「今天还没有梳理过」，与真实的"今天确实没内容"完全一样。
  - 禁用：三个按钮在 `loading || scanning` 时 disabled（`2485`、`2491`、`2498`），`.dl-today-refresh:disabled{opacity:.45}`（`172`）。

### 2.4 工作（`WorkView`，`3946-4011`）

```
div.dl-view.dl-assist-page                     ← AssistFrame（3228-3257）统一骨架
├── div.dl-assist-head
│   ├── span.dl-assist-title        ← "工作"
│   ├── span.dl-assist-sub          ← "调度实现：dsh"（4001）
│   └── button.dl-assist-refresh    ← 刷新
└── 三态之一
    ├── div.dl-sched-state          ← loading："正在读取…"（3231-3232）
    ├── div.dl-sched-state[data-tone=bad]  ← failed：标题 + code:message + 重试（3233-3239）
    ├── div.dl-sched-state[data-tone=empty] ← 空态一句话（3240-3242、4004）
    └── ul.dl-goal-list > li > button.dl-goal-item   ← 列表（3765-3782）
        或 div.dl-goal-detail                        ← 详情（3941-3942）
```

- 列表行（`renderGoalItem`，`3758-3782`）：整行是一个 `<button>`，内含 4 行——`row(statement + 状态 pill)`、`meta(截止 / 下次检查)`、`meta(进度 N 条 · 最近…)`、`meta(最近成果)`。
- 详情（`renderGoalDetail`，`3785-3943`）：`head(← 目标 + 原话 + 追溯 + 状态 pill)`、`meta`、`blockedReason`、**成功条件逐条 checkbox**（`3836-3845`）、`还差 N 条才能完成`（`3847-3852`）、动作按钮（`advance/pause/resume/complete`，`3797-3809`、`3854-3861`）、推进输入框（`3869-3893`）、**进度时间线**（`3899-3910`）、**关联安排**（`3912-3930`）、**最近运行**（`3932-3939`）。
- 状态族：loading / failed / empty / ready 四态由 `AssistFrame` 统一（`3228-3257`）；动作级错误落在行上（`3887`、`3895-3897`）；提交中按钮文案变 `…`（`3809`）。
- 「完成」按钮**只在成功条件勾满时出现**（`3854`），勾选只活在本地 state（`3951`、`3983-3987`），刷新即丢。

### 2.5 任务（`TasksView`，`3535-3589`）

```
div.dl-view.dl-assist-page                     ← 同一个 AssistFrame
├── dl-assist-head（标题 "任务" + "调度实现：…" + 刷新）
└── ul.dl-sched-list > li.dl-sched-item
    ├── div.dl-sched-row        ← span.dl-sched-name + span.dl-assist-pill.dl-sched-pill
    ├── div.dl-sched-when       ← "下次：11-25 20:29" + span.dl-sched-zone
    ├── div.dl-sched-overdue    ← "已到期，等待投递"（可选，3473-3475）
    ├── div.dl-sched-missed     ← "错过的槽位：…"（可选）
    ├── div.dl-sched-goal       ← "关联目标：<button.dl-sched-link>"（可选）
    ├── p.dl-sched-note         ← 行级错误（可选）
    └── div.dl-sched-actions    ← 动作按钮矩阵 + button「追溯」
        或 div.dl-sched-form   ← 改期/恢复的 datetime-local 表单（3503-3525）
```

- 动作矩阵（`scheduleActionsOf`，`3341-3354`）：`scheduled → [reschedule?, pause, cancel]`；`paused → [resume, cancel]`；其余**一个按钮都不渲染**（不是 disabled）。`reschedule` 仅当 `rule.type==='at'` 且 instruction/kind/timeZone 齐全（`3347`）。
- 状态词（`SCHEDULE_STATE`，`3263-3270`）：已安排 / 已暂停 / 已取消 / 已完成 / 已错过 / 未知状态，各带 tone。
- 状态族：与工作页同一套 `AssistFrame`；空态文案「还没有任何安排。她接下任务之后，这里会按下次时间列出来。」（`3584`）。
- 交互：从工作页跳来时用 `document.querySelector('[data-focus="true"]')` + `scrollIntoView`（`3545-3554`）；`.dl-focus` 套一圈珊瑚色（`514`）。

### 2.6 悄悄话（`WhisperView`，`4224-4271`）

```
ul.dl-whisper-list > li.dl-whisper-item[data-trace-id][data-status]
├── div.dl-whisper-head   ← span.dl-whisper-kind[data-kind] + span.dl-whisper-title + 状态 pill
├── p.dl-whisper-body
├── div.dl-whisper-meta   ← 提出/处理时间、工单、候选
├── p.dl-whisper-blocked  ← blocked 时显示 blockedReason 原文（4185-4188）
├── 依据区：div.dl-whisper-evidence-block
│      ├── button「查看依据（N 条）」/「收起依据」
│      └── ul.dl-whisper-evidence > li.dl-whisper-evidence-row（来源 + ref + 时间 + 引文）
├── p.dl-sched-note       ← 行级错误
└── div.dl-whisper-actions ← 接受 / 忽略一次 / 永久忽略 + 追溯
```

- 类型只有三种（`WHISPER_KIND`，`4027`）：发现 / 建议 / 能力提案；`capability` 有独立配色（`523`：紫底紫字）。
- 动作矩阵（`4096-4101`）：`new → [accept, ignore_once, ignore_always]`；`blocked → [ignore_once, ignore_always]`；其余无。
- 幂等键 `id + '@v' + version`（`4091-4093`），宿主回 `duplicate:true` 时照实说"已经派过同一张工单"（`4246-4251`）。
- 状态族：`AssistFrame` 三态；空态「还没有悄悄话。她注意到什么、想改什么，会先放到这里。」（`4266`）。

### 2.7 追溯（`TracePanel`，`4536-4589`）

同一个 `AssistFrame`，多一个 `back`（`4575`，"← 返回"）。内容：`section.dl-trace-node`（类型 + 标题 + 状态 pill + id/time）→ 可选降级块 `section.dl-trace-degraded`（`4519-4533`）→ `上游：这条是怎么来的` → `下游：怎么执行的`（`4588-4589`），两段都是 `ol.dl-trace-list > li.dl-trace-ref`。只有 `type==='ticket' && state==='failed_retryable'` 的引用给「重试」按钮（`4425-4427`、`4496-4504`）。

### 2.8 个人助手配置面板（`AssistantPage`，`2846-3132`）

```
div.dl > div.dl-assist > div.dl-assist-inner（max-width 760，居中，423）
├── div.dl-assist-head  ← span.dl-assist-title「个人助手」+ sub + span.dl-assist-pill[data-tone]
├── p.dl-assist-msg / ul.dl-assist-problems
├── section.dl-assist-card 「总览」     3004：开着 checkbox、上次/下次扫描、consecutiveFailures、lastError、三个按钮（立即扫描 / 生成推荐 / 保存）
├── section.dl-assist-card 「了解用户」 3027：两个 checkbox + 工作区多选 + 主会话工具状态句 + insight 结果列表（不准确按钮）
│   └── MailFilterCard               3055（**嵌在这张卡里**，自己又是一个 section.dl-assist-card，2734-2844）
├── section.dl-assist-card 「每日任务」 3057：扫描间隔、简报时刻、日子、错过策略、每天几条、语言
├── section.dl-assist-card 「内容偏好」 3080：兴趣主题 textarea、简报长度
├── section.dl-assist-card 「数据源」   3095：六路 checkbox（PANEL_SOURCES 2668-2675）
├── section.dl-assist-card 「失败与保留」3109：自动暂停阈值、保留天数
└── section.dl-assist-card 「记忆（只读）」3116：三格 dl-assist-mem（记忆卡条数 / 最近 recap / 自动召回）
```

- 状态族：`state==='loading'` 时只渲染标题 + 一行「正在读配置…」（`2964-2969`）；`config===null` 时渲染「读不到配置」pill + 一张解释卡（`2970-2980`）——**这就是它的失败态**，与"配置文件不存在"共用一张画面。
- 保存流程（`2898-2920`）：PUT 失败把 `problems` 逐条列成 `ul.dl-assist-problems`，成功则清空并提示「已保存，设置已生效。」。
- 轮询：`/status` 每 15 秒拉一次（`2877-2884`），只更新 `status`/`memory`，不动 `draft`。
- 表单控件全是手写：`field()`（`2983-2986`）+ `numberInput()`（`2989-2992`）+ 原生 `input/select/textarea`，没有复用任何外壳组件。

### 2.9 状态族总表（"现在到底有没有"）

| 页面 | 加载 | 空 | 失败 | 禁用/忙碌 | 备注 |
| --- | --- | --- | --- | --- | --- |
| Today | ✅ 3 张骨架卡（`2462-2468`） | ✅ 一句话（`4316`） | ❌ **与空态合并**（`2446` 只判 loading） | ✅ 按钮 opacity .45 | 扫描结果的成败用一行 `.dl-assist-msg` 表达（`2474-2476`） |
| 工作 | ✅ 「正在读取…」文字 | ✅ 一句话 | ✅ 标题 + `code：message` + 重试 | ✅ 按钮 `…` / disabled | 行级动作错误落在 `.dl-sched-note` |
| 任务 | ✅ 同上 | ✅ 一句话 | ✅ 同上 | ✅ 同上 | 改期表单有独立校验错误（`3519`） |
| 悄悄话 | ✅ 同上 | ✅ 一句话 | ✅ 同上 | ✅ 同上 | `duplicate` 用 warn tone 区分（`4251`） |
| 追溯 | ✅ 同上 | n/a（`empty:false`） | ✅ 同上 | ✅ 重试按钮 | 降级是独立视觉块，不是错误 |
| 个人助手 | ✅ 标题 + 一行字 | n/a | ⚠️ 借用「读不到配置」 | ✅ 保存/扫描中改文案 | 空配置另有一句 hint（`3025`） |
| 左栏 | ❌ 无骨架 | ✅ 首句 / 新段 / 未接上三套文案 | ✅ 底部红字 + 空态卡 | ✅ 发送/新建 disabled | 接不上会话是独立空态（`2366-2369`） |

---

## 3. 样式来源

### 3.1 `theme.css` 定义了哪些变量（共 149 个自定义属性）

| 组 | 行 | 数量 | 语义 | 举例 |
| --- | --- | --- | --- | --- |
| 品牌调色板 `--vivy-*` | `39-64` | 15 | Fluorite 皮肤的原色与字体栈 | `--vivy-fluorite #2aa8a4`、`--vivy-paper #f4efe6`、`--vivy-card #fbf7f0`、`--vivy-sidebar`、`--vivy-ink`、`--vivy-muted`、`--vivy-line`、`--vivy-serif/display/sans` |
| 外壳语义令牌 `--dsw-alias-*` | `77-196` | 101 | DSH 外壳的全部官方 token（背景/边框/品牌/按钮/标签/Markdown/滚动条/状态/toast/tooltip） | `--dsw-alias-bg-base`、`--dsw-alias-brand-primary`、`--dsw-alias-label-primary/secondary/tertiary`、`--dsw-alias-state-{error,success,warn}-*` |
| 外壳专有令牌 `--dsw-specific-*` | `159-169` + `183-195` | 11 | 外壳组件的专用槽位 | `--dsw-specific-sidebar-fill`、`--dsw-specific-bubble`、`--dsw-specific-menu` |
| 深色覆盖 | `198-330` | — | `body[data-ds-dark-theme]` 整套重映射 | 深色下 `--vivy-fluorite #5fd4cf` 等 |
| diva 皮肤 `--diva-*` | `633-707` | 21 | diva 的渐变身份与"手绘"工具包 | `--diva-gradient`、`--diva-gem`、`--diva-fiber`（纸纤维）、`--diva-watercolor`（三团水彩）、`--diva-rule/lede`、`--diva-wobble-card`（四角不等半径）、`--diva-bang-1..5`（标题五个叹号） |
| 侧栏分组 chrome | `991-1077` | — | `.diva-core-head` 等，只用官方 token | `min-height:36px`、`padding:7px 8px` |

**关键事实：`plugins/dsh-daily/client.js` 对以上任何一组变量的引用数都是 0。** daily 的 `.dl{--dl-*}`（`135`）是自建的第二套 token 体系，`39` 个变量、36 个色值/尺寸全部写死。`theme.css` 换肤、`theme.css:198-330` 的深色、以及 `dsh-skin-manager` 注入的 inline body 变量，**都不会让日常这个面板改变一个像素**。

### 3.2 `client.js` 里的内联 CSS

| 位置 | 内容 | 注入方式 |
| --- | --- | --- |
| `126-569` | 常量 `CSS`，**444 行**，从 `.dl` token 到 `.dl-trace-*` 到两组媒体查询（`562`、`563`）和 `prefers-reduced-motion`（`564`） | `h('style', {'data-plugin':'dsh-daily'}, CSS)`（`4818`，`DailyPage`）+ `AssistantShell`（`2692`，`AssistantPage`） |
| `1886-1935` | 沙箱 iframe 的 CSP（`1886-1888`）、允许的 11 个 `--dl-*` token（`1893-1898`）、iframe 内部基础排版 `UI_FRAME_CSS`（`1921-1935`） | 拼进 iframe 的 `srcdoc` |
| 行内 style 对象 | `style:{width: amount + '%'}`（`1270`）、`style:{'--dl-g-cols': …}`（`1406`）、`gridColumn`（`1412`） | React style prop |

CSS 组织方式：先 `.dl` 定义 39 个 token（`135`）→ 外壳与左栏（`137-343`）→ Markdown（`345-378`）→ 媒体查询（`380`）→ genui `dl-g-*`（`381-419`）→ 个人助手（`421-561`）→ 两条媒体查询 + reduced-motion（`562-564`）。CSS 里被定义过的类名 **265 个**，全部 `dl-` 前缀，无 BEM 之外的嵌套体系，**没有 CSS 变量之外的设计系统**（无 spacing scale、无排版 scale）。

### 3.3 硬编码色值清单（`--dl-*` 之外还写死的部分）

| 行 | 色值 | 用途 | 说明 |
| --- | --- | --- | --- |
| `145-148` | `#dcefe5` `#2f6e4f` `#4cae72` `#f0e2cb` `#c8944a` | 在线 pill 的边框/文字/圆点 | token 已有 `--dl-ok/--dl-warn`，这里另写了一套 |
| `153` | `#cdcac4` | 滚动条 hover | — |
| `181` | `#efede9` `#e5e2dc` | 骨架 shimmer 渐变 | 与 `--dl-rule-soft` 近似但不相等 |
| `187-198` `343` | `#fff` `#33312e` `#d9d6d0` | 主按钮反白 / hover / 禁用 | — |
| `203` `320` | `#ecebe6` | 页签槽、分段控件槽 | 与 `--dl-paper-3 #f1efeb` 不同 |
| `233-235` `250-253` `296-298` `428` `430` `461` `556` | `#dcefe5` `#f0e2cb` `#f5d9d4` | 四种 tone 的边框 | 每个 tone 的底色有 token、边框没有 |
| `249` | `#f4d3c7` | accent badge 边框 | — |
| `274` `278` `394` `401` | `#ecebe7` | 进度条/环形/图表的轨道 | 同一个值写了 4 次 |
| `305` `409` | `#fff` | 头像、步骤圆点文字 | — |
| `313-314` | `#e2e0db` `#fff` | switch 底与滑块 | — |
| `438` `463` `514` | `#f0bfae` `#f0c9c2` | 表单单选 focus、行聚焦环 | — |
| `523` | `#e6ddf2` `#f6f1fb` `#6a4f8a` | 能力提案紫色系 | 唯一一处第四套状态色，**不属于 `--dl-*` 语义** |
| `564` | `#eceae6` | reduced-motion 下骨架底色 | — |

字号：默认全走 `--dl-fs-*`（11/12/13/13.5/15/22/26），但 **100 处以上直接写 `font-size:Npx`**，其中 `11px` 出现约 20 处（`323`、`340`、`376`、`398`、`408`、`414`、`444`、`456`、`470-471`、`479`、`503`、`505`、`509-510`、`516-517`、`522`、`531`、`543`、`551`、`561`），`11.5px` 20+ 处，另有 `12/12.5/13/13.5/14/15/16.5/18/19/22/30px`（`30px` 见 `259`、`269`）。注释里自定「小字最低 11px」（`133`），实际 `11px` 正贴着这条下限、`11.5px` 才是小字主力；在 100% 缩放下读 `.dl-sched-missed`/`.dl-whisper-at` 这类 11px 小字会偏紧（推断，未在真机 480px 下验证）。

间距：没有任何 spacing token；`padding`/`gap`/`margin` 的单值取值集合是 `1,2,3,4,5,6,7,8,9,10,11,12,13,14,16,18,20,22,24,32`（px）——几乎是连续的一整段数字，说明间距是逐处手调的；卡片内边距同时存在 `16px 17px`（`230`）、`16px 18px`（`432`）、`14px 15px`（`384`、`487`）、`11px 12px`（`465`、`547`）、`12px 13px`（`520`）。

**已定义的类但没有任何规则**（样式与结构脱节的具体证据）：`.dl-g-table-cell`（只在 `1416` 被输出）、`.dl-g-chart--line`（只在 `1115` 被输出；CSS 只写了 `--donut`，`399`）、`.dl-goal-check`（`3776`、`3825`）、`.dl-goal-complete`（`3857`）、`.dl-goal-trace`（`3817`）、`.dl-sched-trace`（`3499`）、`.dl-whisper-trace`（`4217`）、`.dl-assist-page`（`3243`）、`.dl-skel-line--w3`（定义在 `185`，从未输出）。
**已定义但属于死链路的类**：`.dl-today-wrap`（`173`）、`.dl-today-frame`（`174`）、`.dl-today`（`2451`）——都只服务 `FREE_HTML_UI` 分支，而该常量是 `false`（`1841`）。

### 3.4 结论：改一版视觉，改变量够不够？

**不够，而且"改变量"这条路在本页几乎不存在。**

1. **没有可换的变量层**：`.dl{--dl-*}` 定义在组件内部弹出的 `<style>` 里（`2692`、`4818`），既不在 `:root`、也不读外壳 token、更没有 `data-theme` 开关。想换配色只能改 `client.js:135` 这一行字符串；想换字体只能改 `137`（`font-family:inherit`）和 `143`（字标手写 Georgia 栈）。
2. **两条命令链都指向同一个字符串**：`DailyPage` 和 `AssistantPage` 各注入一份同样的 `CSS`，任何 token 改动天然同步，但也意味着**不能给两个面板不同的皮肤**。
3. **结构必须动的地方（改样式解决不了）**：
   - 页签条（`4790-4799`）没有计数徽标位、没有 `tabpanel` 语义；
   - Today 只有一句 muted 空态（`4316`），没有插画/主行动槽位；
   - 任务/工作/悄悄话的空态与失败态是同一个 `.dl-sched-state` 虚线框的两种 tone（`3233-3242`、`459-463`），没有卡片级空态容器；
   - 目标列表与详情是两棵不同的树（`4008-4010`），没有共享的 header/meta 组件；
   - 全页没有进度条/环形/统计卡（`progress`/`stat`/`hero` 只在 genui 渲染器里存在，`1195-1275`，页面自己从不生成这些节点）。
4. **改动会被测试挡住**：`tests/daily-client.test.mjs` 断言 74 个 `dl-*` 类名 / 186 处，重构类名或 DOM 层级必须同步改这 3444 行测试。

**最省的做法（推断）**：保留 `CSS` 作为唯一注入点、保留 `dl-*` 类名作为不改的接口，只在其中替换 token 值与少数块的排版；凡是"加组件"（进度、徽标、空态插画、下钻）都必须动 JSX，因此必然要碰测试。

---

## 4. 【最重要】真实数据面

### 4.1 路由总表（前端实际调用的全部接口）

| # | 方法 | 路径 | 宿主实现 | 前端调用行 | 用途 |
| --- | --- | --- | --- | --- | --- |
| 1 | GET | `/dsh-daily/api/today?date=YYYY-MM-DD` | `plugins/dsh-daily/index.js:394-419` | `4608`、`4707` | Today 页唯一数据源 |
| 2 | GET | `/dsh-daily/api/config` | `index.js:421-425` | `2599`、`2620` | 配置面板读取 |
| 3 | PUT | `/dsh-daily/api/config` | `index.js:427-441` | `2641-2646` | 配置面板保存 |
| 4 | GET | `/dsh-daily/api/status` | `index.js:443-449` | `2600`、`2621`、`2634` | 运行状态 + 记忆摘要（15s 轮询） |
| 5 | POST | `/dsh-daily/api/run` `{kind:'scan'\|'digest'}` | `index.js:460-492` | `2601`、`2654-2660` | 「梳理一次」「生成简报」「立即扫描」 |
| 6 | POST | `/dsh-daily/api/user-insight/dismiss` `{id:64hex}` | `index.js:451-458` | `2947-2949` | 标记一条洞察「不准确」 |
| 7 | GET/POST | `/dsh-connectors/api/google/mail-filter` | `plugins/dsh-connectors/index.js:121-123`（`prefix` 定义在 `12`） | `2725`、`2746`、`2767` | 邮件筛选偏好（自然语言 → 条件） |
| 8 | GET | `/dsh-assistant/api/state` | `plugins/dsh-assistant/index.js:287-305` | `3172`、`3414`、`3721` | 任务页 + 工作页（同一响应含 `schedules`/`goals`/`whispers`） |
| 9 | POST | `/dsh-assistant/api/schedules` | `dsh-assistant/index.js:315-335` | `3376`、`3380-3406`、`3431` | pause / cancel / resume / upsert(改期) |
| 10 | POST | `/dsh-assistant/api/goals` | `plugins/dsh-assistant/work/index.js:26`、`284-293` | `3691-3707`、`3715` | pause / resume / advance / complete |
| 11 | GET/POST | `/dsh-assistant/api/whispers` | `plugins/dsh-assistant/whisper/index.js:21`、`325-344` | `4113`、`4131` | 悄悄话列表 + accept / ignore |
| 12 | GET | `/dsh-assistant/api/trace?type=&id=` | `dsh-assistant/index.js:337-344` | `4430` | 追溯面板 |
| 13 | POST | `/orchestrator/api/tickets/:id/retry` | 上游 orchestrator（复用既有入口，`4443-4459`，带 `x-orchestrator-request: 1`） | `4451-4459` | 可重试工单的「重试」 |

统一守卫（daily）：只认本机 host（`index.js:380`）、非 GET 要求同源（`381`）、`connection.requestRejection`（`384-387`）、`DSH_HOME` 缺失回 503（`390`）。assistant 侧同构（`dsh-assistant/index.js:275-282`）。

### 4.2 `GET /dsh-daily/api/today` 响应 → UI 元素对应

响应形状（`index.js:413-417`）：

```jsonc
{ "ok": true, "date": "2026-11-26",
  "cards":   [ { "title": "...", "body": "可选", "nodes": [ /* genui spec，可选 */ ] } ],
  "html":    "整页 HTML 或 null",            // FREE_HTML_UI=false → 恒不使用
  "history": [ { "date": "2026-11-16", "cards": [ ... ] } ],
  "brief":   { ... } | null }
```

| 响应字段 | 前端清洗 | UI 元素 |
| --- | --- | --- |
| `cards[].title` | `cardsOf`（`4618-4630`）要求非空 | `card.title`（`4308`）→ `.dl-g-card-title`（`237`） |
| `cards[].body` | 同上 | `text(body,'body')`（`4306`）→ `.dl-g-text--body`（`218`） |
| `cards[].nodes[]` | 原样交给渲染器（宿主侧已卡 40 节点/6 层，`index.js:56-62`、`192-218`） | `renderSpecNode` 的 24 种节点（见下） |
| `history[].date` | `historyOf`（`4633-4644`）只收 `YYYY-MM-DD` 且有卡的日子 | `divider{label:'11 月 16 日'}`（`4297`、`4282-4288`） |
| `brief`（`null` = 今天还没扫过） | `briefOf`（`4647-4701`）白名单 | 「需要注意」区整体（`2519-2539`） |
| `brief.ranAt` | `briefOf:4677` | caption「上次梳理 11-25 20:29」（`2538`、`clockLabel 2581-2589`，格式是 `MM-DD HH:mm`） |
| `brief.attention[].title` | 非空才收（`4653-4654`） | `text(title,'h3')`（`2526`） |
| `brief.attention[].why` | `trim`（`4659`） | `text(why,'body')`（`2527`） |
| `brief.attention[].severity` | `high\|low\|其余→normal`（`4660`） | `badge(SEVERITY_LABEL[...], tone)`，tone 映射 danger/warn/undefined（`2525-2526`） |
| `brief.attention[].source.type` | 字符串（`4661`） | `SOURCE_LABEL[type]`（`2528`、`2569-2578`） |
| `brief.attention[].source.url` | **只放行 `https://`**（`4662`） | `link('打开邮件'/'打开日历')`（`2532`） |
| `brief.attention[].evidence` | 原样（`4663`） | caption 里的证据段（`2528`） |
| `brief.attention[].due` | 原样（`4664`） | caption 里的「到期 …」（`2528`） |
| `brief.warnings[]` | 必须同时有 `source`+`reason`（`4672`） | caption「有 N 个源没读到：…」（`2534-2537`） |
| `brief.error` | 字符串（`4699`） | `text('上次梳理失败：…','danger')`（`2522`） |
| `brief.digestRanAt` / `digestError` / `digest` / `digestStats` | `4679-4697`；`digest` 只收 https 且 `title/url` 为字符串 | 「想了解」区：`link(title)` + `text(summary)` + `text(why,'caption')`（`2548-2552`）；空推荐用 stats 说清「搜索 X 条、邮件 Y 条」（`2561-2566`） |

`cards[].nodes` 能画的 24 种节点（`GENUI_NODE_REPAIR`，`688-1000`；`renderSpecNode` 分派 `1188-1468`）：`text, badge, stat, hero, progress, divider, list, keyvalue, callout, image, avatar, button, switch, card, col, row, grid, table, chart(bars|line|donut), steps, timeline, code, json, link`。**注意：宿主卡片里的 `button`/`switch`/`segmented` 点不动**——Today 里 `renderSpec` 是以 `handlers = null` 调用的（`2473`、`2507`），渲染器只在 `node.name !== undefined && typeof book.button === 'function'` 时才接回调（`1330`、`1343-1344`、`1358`），所以这些控件渲染出来既没有 `onClick`、也不带 `disabled`：看起来能点，点了没反应（注释 `601` 记录了这是与上游「无 handler 即 disabled」的刻意差异）。

### 4.3 配置 / 状态 / 扫描

**`GET /dsh-daily/api/status`**（`index.js:443-448`；status 来自 `job.js:753-772`，memory 来自 `index.js:143-181`，`userInsight` 来自 `user-insight.js`）：

| 字段 | UI |
| --- | --- |
| `status.enabled` | 「总览」里的「开着」checkbox（`3010`） |
| `status.paused` | `statusPill` → 「已暂停」（danger）（`2679`） |
| `status.consecutiveFailures` | pill「上次失败」+ 文案「连续失败 N 次」（`2681`、`3019`） |
| `status.lastScanAt` / `nextScanAt` | 「上次扫描：…｜下次：…」（`3017-3018`） |
| `status.lastError` | 红字「上次失败：…」（`3020`） |
| `status.running` / `digest.running` | **前端未使用**（后端有，`running` 在 `job.js:769`） |
| `status.digest.*` | 前端只用了 `job.status()` 里的 digest 经由 `/today` 间接体现，配置面板不读 |
| `status.userInsight.{running,error,ranAt,sources,items,workspaces,mainSessionToolVisible}` | 「了解用户」区：时间/错误一句（`2712`）、逐源状态（`2713`）、逐条结果 + 「不准确」按钮（`2714-2719`）、工作区多选（`2695-2705`、`3053`）、主会话工具状态（`3048-3051`） |
| `memory.{cards,lastRecapAt,recallInjectionEnabled}` | 「记忆（只读）」三格（`3118-3129`）；`cardUpdatedAt` 后端有、前端没用 |

**`GET/PUT /dsh-daily/api/config`**（`index.js:421-441`；默认值 `job.js:42-56`）：

| 配置字段 | 控件 | 行 |
| --- | --- | --- |
| `enabled` | checkbox「开着」 | `3009-3012` |
| `attention.everyMinutes` | number 5–240 | `3060` |
| `attention.sources.{todolist,tickets,proposals,schedules,todos,goals}` | 六个 checkbox | `3099-3106`、`2668-2675` |
| `digest.at` | `<input type="time">` | `3061-3064` |
| `digest.days` | select 每天/工作日 | `3065-3068` |
| `digest.missed` | select 跳过/启动补跑 | `3069-3072` |
| `digest.maxItems` | number 3–20 | `3073` |
| `digest.language` | select 中文/English | `3074-3077` |
| `digest.topics[]` | textarea 一行一条 | `3082-3087` |
| `digest.length` | select 短/中 | `3089-3092` |
| `failure.maxConsecutive` | number 1–10 | `3112` |
| `retentionDays` | number 1–365 | `3113` |
| `userInsight.enabled` / `.allowMainSession` / `.workspaceIds[]` | 两个 checkbox + 动态 checkbox 列表 | `3029-3053` |
| `problems[]`（读时校验失败） | `ul.dl-assist-problems` | `3001` |
| `present:false` | hint「还没有配置文件，保存后生成」 | `3025` |

`POST /run` 的响应：`{ok:true, ranAt?, attention, warnings}`（scan）或 `{ok:true, digest, attention, warnings}`（digest），失败 `{ok:false, skipped, message?}`（`index.js:471-491`）。前端把 skip 原因原样说出来：「上一轮还在跑，稍等一会儿再点。」/「这次没跑：…」（`4760`、`2932`）。

### 4.4 `/dsh-assistant/api/*`

**`GET /state`**（`dsh-assistant/index.js:287-305`）返回 `{ok, adapter, schedules[], goals[], whispers[], problems?}`。

| 字段 | 投影函数 | UI |
| --- | --- | --- |
| `adapter` | `fetchScheduleState:3422` / `fetchWorkState:3733` | 标题右侧「调度实现：dsh」（`3581`、`4001`）——直接暴露适配器名 |
| `schedules[].{id,title,version,kind,instruction,timeZone,status,rule,nextRunAt,goalId,missedSlot,state,overdue}` | `scheduleRowsOf`（`3309-3338`） | 任务行（`3466-3525`）、工作详情的「关联的安排」（`3916-3930`） |
| `schedules[].adapter.sessionId` | `3330` | **前端不显示**（只用于改期回写，`3404`） |
| `goals[].{id,version,statement,status,successCriteria,dueAt,nextCheckAt,blockedReason,progress,lastRun,scheduleIds}` | `goalRowsOf`（`3637-3677`） | 工作列表行 + 详情（`3758-3943`） |
| `goals[].progress[].{at,note,ticketId,artifactRef}` | `progressOf`（`3615-3630`） | 进度时间线（`3903-3910`）、「最近成果」（`3739-3751`） |
| `goals[].scheduleIds` | `3671` | **前端不直接用**（改用 `schedules[].goalId` 反查，`3792`） |
| `whispers[]` | 未使用（前端改走 `/whispers`） | — |

**`GET /whispers`**（`whisper/index.js:325-332`）→ `{ok, whispers[]}`：

| 字段 | UI |
| --- | --- |
| `kind ∈ {finding,suggestion,capability}` | `span.dl-whisper-kind[data-kind]`（`4176`）；未知 → 「未分类」（`4145`） |
| `title` / `body` | 标题 + 正文（`4177`、`4179`） |
| `status` | 状态 pill（新的/已接受/已忽略/受阻/未知状态，`4028-4034`、`4178`） |
| `blockedReason` | 红字「受阻原因：…」，空则说「宿主没给原因，去追溯里看。」（`4185-4188`） |
| `evidence[].{sourceType,ref,at,quote}` | 依据折叠区（`4189-4206`）；没有 ref 的依据直接丢（`4051-4052`）；`[]` → 「这条没有依据。」（`4190`） |
| `{createdAt,decidedAt,ticketId,candidateId}` | meta 行（`4180-4184`） |
| `version` | 只用于幂等键（`4091-4093`） |

**`POST /schedules`**（`3374-3410`）：`{action:'pause'|'cancel'|'resume', id, expectedVersion}`；改期发 `{action:'upsert', input:{id, expectedVersion, kind, title, instruction, timeZone, rule:{type:'at',at}, goalId?, adapter?}}`。
**`POST /goals`**（`3689-3710`）：`{action, id, expectedVersion}`；`advance` 带 `note`，`complete` 带 `satisfied[]`。
**`POST /whispers`**（`4104-4114`）：`{action:'accept'|'ignore', id, idempotencyKey, scope?}`。
**`GET /trace`**（`4392-4405`）：`{node, upstream[], downstream[], missing[], degraded}`，`Ref={type,id,label?,at?,state?}`；五个键缺一即整页判失败（`4396-4397`）。

### 4.5 本机真实数据快照（`$DSH_HOME = .artifacts/dsh-home`，2026-11-26 01:48）

| 文件 | 现状 | 对 UI 的影响 |
| --- | --- | --- |
| `today/2026-11-15.json`（882 B）+ `2026-11-15.html`（2653 B） | 有卡的日子 | 历史分区之一 |
| `today/2026-11-16.json`（16954 B） | 多张带 `nodes` 的卡 | 历史分区（含 `table`、`badge` 等真实 genui 节点） |
| `today/2026-11-26.json` | **不存在** | Today 今天分区只显示空态一句话 |
| `daily/config.json` | `enabled:true`、`everyMinutes:15`、六源中 `goals:false` | 配置面板全部有值 |
| `daily/state.json` | `lastScanAt` 有值、`consecutiveFailures:0`、`paused:false` | pill 显示「运行中」 |
| `daily/digest-state.json` | `attemptDate:2026-11-25`、`lastDigestAt` 有值 | 经 `/today` 的 digest 回落逻辑（`index.js:405-412`）带出 11-25 的推荐 |
| `daily/2026-11-26.json` | 5 条 `attention`（severity 3×high、2×normal）、`digest:[]`、`ranAt` 有值 | 「需要注意」区真实渲染 5 条 |
| `daily/2026-11-25.json` | `digest` 6 条、`digestStats{mail:5,web:24,topics:3}` | Today 在 11-26 没有自家 `digestRanAt` 时回落到 11-25 的 6 条推荐 |
| `daily/user-insight.json`（7695 B） | 有洞察记录 | 「了解用户」区有内容 |
| `assistant/schedules.json` | **1 条**，`status:'cancelled'` | 任务页列表 1 行，`scheduleActionsOf` 返回 `[]` → 只有一个「追溯」按钮 |
| `assistant/goals.json` | **1 条**，`status:'paused'`、1 条未满足的成功条件、无 progress | 工作页 1 行；详情可「恢复」，无「完成」，进度时间线空 |
| `assistant/whispers.json`（8969 B） | **11 条**（10 `new`、1 `accepted`），每条 1 条 evidence | 悄悄话页 11 行，10 行有三种动作 |

**推断**：这就是"真实但稀疏"的状态——没有一条数据源是空的，但每一页都只有 1–11 条，所以列表页的**分组、排序、分页、虚拟滚动、批量操作**在当前数据量下都不会暴露，也不会被测试覆盖。

### 4.6 哪些区域**没有真实数据**

| 区域 | 说明 |
| --- | --- |
| Today 的「今天的卡」 | 今天（2026-11-26）没有 `today/<date>.json`；页面显示的是一句空态 + 两个历史分区。历史上限 14 天（`index.js:54`、`286-309`）、单日 50 卡（`57`） |
| Today 的整页 HTML 链路 | `FREE_HTML_UI=false`（`1841`）；`.dl-today-wrap/.dl-today-frame/.dl-today` 是死代码；`html` 字段仍在响应里（`index.js:413`） |
| 卡片里的交互节点 | `renderSpec(..., null, ...)`（`2473`、`2507`）→ 宿主卡片若写 `button`/`switch`/`segmented`，**画得出、点不动** |
| 任务页的动作按钮 | 唯一真实行是 `cancelled`，动作矩阵为空；只有 `scheduled/paused` 才出按钮（`3341-3354`） |
| 工作页的「完成」 | 需要 `successCriteria` 勾满（`3854`），当前目标只有 1 条且未勾 |
| 工作页的进度 | 无任何 `progress` 记录（`goals.json` 的 `progress: []`）；进度只有"N 条"文字，没有进度条/百分比 |
| 悄悄话的「建议 / 能力提案」 | 11 条全是 `finding`；`suggestion`/`capability` 的视觉（`523`）没有真实样本 |
| 追溯面板 | 只有三条路径能打开（目标/安排/悄悄话）；`ticket`/`receipt`/`source`/`decision`/`assignment` 五种类型有映射（`4337-4346`）但没有真实引用链，`degraded`/`missing` 分支（`4519-4533`）没有真实样本 |
| 会话 | 真实主会话存在（`orchestrator-<hash>`，见 `schedules.json` 的 `adapter.sessionId`），左栏历史是真实事件流；但**当前页面的对话内容取决于主会话，不在本盘点取证范围** |

**"占位"判定**：代码里**没有**假数据、假计数、假筛选器（`2438`、`4275-4277` 记录了 2026-11-15 的删除）。真正意义上的"占位"只有三处：①`TODAY_EMPTY_TEXT` 这一句空态；②「免费 HTML」死链路；③`sourceUrl` 只在 Gmail/日历两路存在（`briefing-worker.js:58`、`70`、`207`），其余来源（todolist/tickets/proposals/schedules/todos/goals）**没有 URL，因此点不进原文**——`sources.js:111-320` 只产出 `evidence` 字符串（`TODOLIST.md:11` 之类），前端拿它当 caption 显示，不可点。

### 4.7 宿主给了、前端没用的能力

| 能力 | 宿主侧 | 前端现状 |
| --- | --- | --- |
| `/schedules?status=&kind=&goalId=` 过滤 | `dsh-assistant/index.js:306-314` | 从不用，永远读全量 `/state` |
| `/state` 里的 `whispers` | `dsh-assistant/index.js:294`、`300` | 不用，悄悄话页单独打一次 `/whispers`（`4131`）→ 打开工作/任务各触发一次全量 `/state`（`3414`、`3721`），切页签会重复读 |
| `status.running` / `digest.running` | `job.js:769-770` | 不用，页面自己维护 `scanning` 局部态（`4732`） |
| `memory.cardUpdatedAt` | `index.js:151` | 不用 |
| `goals[].scheduleIds` | `work/goals.js` | 不用（改用反查） |
| `schedules[].adapter.sessionId` | `3330` | 不显示（只用于改期回写，`3404`） |
| `trace` 无参数时返回全局摘要 | `dsh-assistant/index.js:341` | 不用（只在有 `entry` 时打开） |
| 卡片 `nodes` 的 `progress`/`stat`/`hero`/`chart` | 渲染器都支持（`1195-1275`、`1084-1170`） | 页面自己从不生成这些节点；只有 worker 手写卡时才会出现 |

---

## 5. 差距点（"现在缺什么"，12 条）

> 措辞统一为"缺什么"；每条都标明位置与验收口径，便于下一轮逐条核对。

1. **缺 Today 的失败态**：`fetchToday` 的任何异常/非 200 都返回 `null`（`4703-4725`），`DailyPage` 把 `state` 记成 `'failed'`（`4743`），但 `TodayView` 只判 `loading`（`2446`）——`'failed'` 从未进入渲染。**验收**：断网或让 `/today` 回 500 时，页面出现与"今天确实没有卡"不同的画面（错误标题 + 重试按钮）。
2. **缺日期导航**：`/today` 支持任意 `?date=`（`index.js:394-396`），但前端只传 `todayKey()`（`4741`、`4610-4615`）；历史只能往下滚着看（`4317`），没有日期选择器、没有返回今天、没有单日折叠。**验收**：能点进 `history` 的某一天并把它提升为"今天"视图。
3. **缺页面级进度组件**：`progress`/`ring`/`chart` 只在 vendored 渲染器里（`1220-1275`、`1084-1170`），工作页的目标只有"进度 N 条"（`3761-3763`）与一条时间线（`3899-3910`）；任务页没有"今日完成/失败"统计。**验收**：目标详情出现一条可见完成度（成功条件已满足数 / 总数）并带 `role="progressbar"`。
4. **缺页签级计数与状态徽标**：`TABS` 只有 `id/label`（`4594-4599`），页签条渲染只输出文本（`4791-4799`）；页内副标题只有悄悄话页带了「共 N 条」（`4263`），工作/任务页的副标题被 `调度实现：…` 占着（`3581`、`4001`）。用户切页前看不出"悄悄话有几条新的""任务有几条失败"。**验收**：`aria-label` 里带数量，视觉上有徽标位（空时不占位）。
5. **缺键盘可达的页签语义**：有 `role="tablist"`/`role="tab"`/`aria-selected`（`4790-4799`），但没有 `role="tabpanel"`、没有 `aria-controls`/`aria-labelledby`、没有 ←/→/Home/End，也无法用 Tab 在页签间移动（每个都是独立的 tab stop）。**验收**：键盘用户能用左右键切换页签，屏幕阅读器读出「页签 N / 共 4，已选中」。
6. **缺深链与回退**：页签（`4729`）、同页互跳 `focus`（`4775`）、追溯（`4781`）全是组件 state，没有 hash/query；刷新页面一律回 Today。**验收**：`#work`、`#whisper`、`#trace=goal:<id>` 这类地址打开即定位，浏览器回退能关掉追溯层。
7. **缺空态的设计位**：空态是同一个虚线框 `.dl-sched-state`（`459-463`）里的一行灰字（`3240-3242`）；Today 空态是一句 muted 文本（`4316`）；左栏空态是一张 `.dl-empty` 卡片（`324`、`2366-2369`）。三处**都没有插画位、没有主行动按钮**（比如"去主会话说一句""现在扫一次"）。**验收**：空态区域有稳定的图形槽与一个可点的主行动。
8. **缺统一的加载表达**：Today 是三张 shimmer 骨架（`180-186`、`2462-2468`），其余四页只有一行「正在读取…」文字（`3231-3232`），配置面板是一行「正在读配置…」（`2967`）。**验收**：列表类页面在加载时呈现与最终行等高的骨架行，不再出现"文字闪一下再变列表"。
9. **缺列表的组织能力**：任务（`3576-3588`）、工作（`3989-4010`）、悄悄话（`4259-4270`）都按宿主返回顺序平铺，没有分组（按状态/按天）、没有排序、没有筛选（"只看新的"）、没有搜索；宿主已经给了 `/schedules?status=` 过滤能力（`dsh-assistant/index.js:306-314`）却没用。**验收**：悄悄话可切「只看新的」，任务可按状态过滤，且切换不重新拉取全量。
10. **缺深色模式**：`client.js` 无任何 `data-ds-dark-theme` / `prefers-color-scheme` 分支，`--dl-*` 固定浅色（`135`），而外壳有完整深色覆盖（`theme.css:198-330`）。系统切深色时，这个面板是唯一的白块。**验收**：深色下 `.dl` 有第二套 token 值，文字对比度仍 ≥ WCAG AA。
11. **缺与外壳主题的耦合**：daily 不引用任何 `--dsw-*`/`--vivy-*`/`--diva-*`（grep 0 命中），字体靠 `font-family:inherit`（`137`）再加一处硬编码 Georgia 栈（`143`）；边框/圆角/阴影自成一套（`--dl-r*`、`--dl-shadow*`）。**验收**：换皮肤或改外壳圆角时，日常面板的表头/边框跟着变；或显式声明"日常是独立视觉区"并写进设计规范。
12. **缺动效体系**：只有打字三点（`329-333`）、骨架 shimmer（`181-186`）、按钮 120ms 过渡（`187`）、页签 140ms 过渡（`204`）、switch/segmented 140ms（`314`、`321`）；**页签切换、列表增删、详情展开、追溯压层都是瞬间替换**（`4800-4817`），没有进入/离开、没有共享元素过渡。**验收**：切页签与开/关追溯时，内容有可感知的位移或淡入（且 `prefers-reduced-motion` 下自动关闭，`564` 已有该开关）。

> 其他可合并的小问题（不单独计数）：`dl-g-table-cell`/`dl-g-chart--line`/`dl-goal-complete`/`dl-goal-trace`/`dl-sched-trace`/`dl-whisper-trace`/`dl-assist-page` 这 7 个类被输出但无样式；`.dl-skel-line--w3` 定义了从不使用；`#ecebe7` 在 4 处重复定义轨道色；配置面板 7 张卡排在一条长滚动里（`.dl-assist{overflow:auto}`，`422`），没有子页签或锚点导航（`3004-3130`）；三个页面的副标题用法不一致（悄悄话是「共 N 条」，工作/任务是「调度实现：dsh」）；「调度实现：dsh」把适配器名当用户可见文案（`3581`、`4001`）；「今天的界面 · 结构化卡片」是开发期标签（`2461`）；`.dl-assist-hint` 里出现 `dsh-connectors`、`DSH_HOME`、`宿主` 等内部名词（`2749`、`2806`、`2977`）。

---

## 6. 附：核对方式与行号口径

- **行号**：全部来自本次 `read` 的实际输出；`client.js` 总行数实测 4881（`(Get-Content).Count`），与任务书写的 4563 不一致，以 4881 为准。
- **变量计数**：`theme.css` 149 个自定义属性 = `vivy-*` 15 + `dsw-alias-*` 101 + `dsw-specific-*` 11 + `diva-*` 21 + `--vivy-*` 之外的 `--ds-*` 0；`client.js` 的 `--dl-*` 39 个（38 个在 `135`，`--dl-g-cols` 在 `1406` 以 style 注入）。
- **类名计数**：`client.js` 的 CSS 块（`126-569`）里定义过 265 个类名；`tests/daily-client.test.mjs` 断言 74 个不同 `dl-*` 类名、186 处引用（`Select-String`/正则统计）。
- **未做的取证**：没有打开浏览器、没有截图、没有跑测试、没有重启服务（遵守只读约束）。因此**没有**验证真实视口下的排版、对比度、动效手感；凡涉及"读起来紧不紧""有没有闪"的判断均已标「推断」。
- **未纳入**：`plugins/dsh-daily/README.md`、`VENDORED-genui.md`、`preference.js`、`user-insight.js` 的内部实现（本盘点只关心它们对 UI 暴露的字段）；`dsh-assistant` 的调度/领域逻辑。
