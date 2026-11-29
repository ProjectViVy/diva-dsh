# diva. 日常助手工作台 · 原型逐段盘点

> 调查对象：`.artifacts/dsh-home/attachments/v1/files/28/28c01433ba507697d6953946429ca0fc81afac19919574a3604b7512c956c27d/index.html`
> 规模：5502 行 / 210,672 字节，单文件自包含（内联 CSS 约 2040 行 + 内联 JS 约 2770 行，`<script>` 起于 `index.html:2729`）。
> 读法：全文 5502 行已逐段读完（1–300、300–750、750–1200、1200–1700、1700–2200、2200–2750、2750–3300、3300–3800、3800–4320、4320–4840、4840–5340、5340–5502），无跳读。
> 本文件只做盘点，不含改法；所有行号为真实行号，凡"推断"均显式标注。

## 结论先行

1. **这份原型是什么**：一个「对话流 + 结构化台账」左右各 50% 的单页工作台样板。左侧是真对话壳（消息流、上下文胶囊、输入框），右侧是四个可切换 stage（Today / 工作 / 任务 / 悄悄话），全部由内存里的假数组渲染而成，没有任何网络请求、没有 `fetch`、没有持久化（全文只有 `localStorage` 零次引用）。
2. **能直接复用什么**：①`index.html:8-63` 的 `OD-LAYOUT-PRIMITIVES` @layer（`.od-row/.od-stack/.od-icon` 等，已在本文件中被真实使用，其余多为备用）；②`index.html:66-165` + `168-199` 的完整 token 体系（暖纸三重表面、暖中性四级前景、terracotta 强调、Focus Blue、暗色覆盖整套）；③四个 stage 的 DOM 骨架与组件形态（卡片/表格/进度/时间线/徽标/折叠区/内联勾选/下钻 detail）；④四类 dialog 与 Cmd+K 的交互骨架与焦点归位语义。
3. **不能直接复用什么**：①所有内容 —— Today 的「需要注意」三行、48 小时日程、简报时间线、执行回执、悄悄话三条、预览正文，全部是写死在渲染函数里的字面量，没有一个来自数据（详见 §6）；②日期轴锁死在 `2026-11-25`（`index.html:2732`）且日历只有 11 月（`3954-3959`）；③右侧四个 stage 的数据形状是"为演示好看"设计的，与宿主真实 JSON（`daily/*.json` 的 `attention[{key,title,why,severity,source,evidence}]`、`digest[{title,summary,why,url,source,basis}]`）只有语义对应、字段名几乎不重叠（详见 §5.6）。
4. **最关键的一条**：**四个 stage 里只有 Work、Task、Whisper 是真正数据驱动的**（读 `state.goals/tickets/tasks/whispers`）；**Today 是半写死**，它的 5 个区块里 3 个（需要注意、接下来 48 小时、她的简报）在"今天"这条分支上完全不读数据，只有切到非今天日期时才走 `dayArchive` 的数据分支（`index.html:4008-4022`）。
5. **token 层是干净的**：`:root` 里 60+ 个变量分 9 组，产品层与布局层通过 `@layer` 显式隔离；但存在 14 个"声明了从不使用"的变量（§2.4）和 20 个从未使用的 `od-*` 类（§2.2）。
6. **响应式只做了 2 个断点**：CSS 注释写着 `960 / 639 / 375`（`index.html:2001`），但**全文不存在 `max-width: 375px` 的媒体查询**，375 档是空头承诺。

---

## 1. 外壳与布局

### 1.1 整页 grid 与滚动容器

| 层 | 选择器 | 行号 | 关键声明 | 说明 |
| --- | --- | --- | --- | --- |
| 根壳 | `.app-shell` | `236-242` | `display:grid; grid-template-rows: minmax(0,1fr); height:100dvh` | 默认只有一行；≤960px 时变成 `auto minmax(0,1fr)`（`2003`）给 mobile-bar 腾位 |
| 移动条 | `.mobile-bar` | `244-252` | `display:none` → ≤960 `display:flex`（`2004`） | 仅在 960 以下出现的顶栏 |
| 主分栏 | `.desk` | `280-285` | `grid-template-columns: minmax(0,1fr) minmax(0,1fr); height:100%` | **左右严格 50/50**，两列都 `minmax(0,1fr)` 不会被内容撑破 |
| 左栏 | `.chat` | `445-452` | `grid-template-rows: auto minmax(0,1fr) auto` | 头 / 滚动区 / 输入区三段式；`border-right:1px var(--border-soft)`，≤960 取消（`2008`） |
| 左栏滚动容器 | `.thread` | `565-570` | `overflow-y:auto; overscroll-behavior:contain; padding:24px` | **唯一**可滚的左栏区域（`index.html:2163`） |
| 左栏内容宽 | `.thread-inner` | `571-576` | `max-width:65ch; margin-inline:auto; display:grid; gap:16px` | 65ch 是阅读行长约束 |
| 右栏 | `.ledger` | `776-782` | `grid-template-rows: auto minmax(0,1fr)` | tab 条 + stage 容器；背景 `var(--bg)`（比左栏 `--surface` 深一档） |
| stage 容器 | `.stages` | `841` | `display:grid` | 四个 stage 叠在同一格里，靠 `[hidden]` 切换（`3738-3740`），**不是 display:none 手写**，而由 `index.html:12` 的 `[hidden]{display:none!important}` 保证 |
| 单 stage | `.stage` | `842-846` | `grid-template-rows: auto minmax(0,1fr)` | stage-bar（固定）+ pane（滚动） |
| 右栏滚动容器 | `.pane` | `931-936` | `overflow-y:auto; overscroll-behavior:contain; padding:20px 24px 32px` | 每个 stage 各有自己的 `.pane`（`2338`、`2452`、`2517`、`2562`） |
| 右栏内容宽 | `.pane-stack` | `937-942` | `max-width:720px; margin-inline:auto; display:grid; gap:24px` | 与左栏 65ch 呼应，右栏用 720px 固定上限 |

滚动容器结论：**页面本身永不滚动**（`html,body{height:100%}` `index.html:210`，`.app-shell` 撑满 `100dvh`）。只有 4 个滚动上下文：`.thread`、四个 `.pane`、`.dlg-body`（`1657-1662`）、`.cmd-list`（`1943-1949`）、以及日历弹窗内的 `.cal-main`/`.cal-inspector`（`1716-1723`、`1872-1879`）。

### 1.2 sticky 元素

**全文没有任何 `position: sticky`**（已 grep 确认）。常规做法是用「grid 固定行 + 内部滚动」替代 sticky：

- 左栏 `.chat-head`（`454-462`，`min-height:56px`）是 grid 的 `auto` 行，天然不随 `.thread` 滚走；`.composer`（`702-706`）同理固定在底部。
- 右栏 `.tabs`（`784-794`，`min-height:56px`）与 `.stage-bar`（`847-856`）同样靠 grid 分行固定。
- 唯一的 `position: fixed` 是 toast（`1987-1999`，`right/bottom: 20px; z-index:40`）。
- 其余 `position:absolute` 四处都只为装饰定位：`.sprite`（`231`）、品牌心形光晕 `.brand-heart-box::before`（`480`）、tab 下划线 `.tab[aria-selected="true"]::after`（`816`）、`.rule-list li::before` 序号（`1601`）。

### 1.3 三个响应式断点实际改了什么

**960px（`index.html:2002-2025`）** —— 单栏化 + 手风琴式 pane 切换：

| 变化 | 行号 |
| --- | --- |
| `.app-shell` 加出一行 `auto` 放 mobile-bar | `2003` |
| `.mobile-bar` 显示 | `2004` |
| `.desk` 变单列 | `2005` |
| `.desk[data-mobile-pane="chat"] .ledger{display:none}` / 反向隐藏 `.chat` | `2006-2007` |
| `.chat` 去掉右边框 | `2008` |
| `.chat-head` 压缩：`min-height:44px`、padding 收紧、允许换行 | `2009-2014` |
| 品牌区 `brand-wrap` 与 `brand-sub` 隐藏（只留 mobile-bar 里的品牌） | `2015-2016` |
| 日历弹窗 `cal-layout` 由 1.55fr/1fr 双列变单列，两个滚动区改 `overflow-y:visible` 由外层统一滚 | `2022-2024` |

JS 侧同步：`matchMedia('(max-width: 960px)')`（`5307`），`syncChatHeadLayout`（`5308-5318`）在窄屏时把「展开更早的 12 条」按钮从 `.thread-inner` 里**物理搬到** `.chat-head`，宽屏时搬回。`switchTab`（`3741`）与 `prefillComposer`（`3553`）用 `window.innerWidth <= 960` 决定是否自动切栏。

**639px（`index.html:2026-2043`）** —— 缩边距 + 重排三列行为单列：

| 变化 | 行号 |
| --- | --- |
| `.chat-head/.stage-bar/.tabs` 横向 padding 24→12 | `2027` |
| `#btn-cmd-open` 里的 `<kbd>⌘K</kbd>` 隐藏 | `2028` |
| `.thread/.pane/.composer` 横向 padding 24→12 | `2029` |
| `.row` 由 `36px 1fr auto` 变 `36px 1fr`，`.row-end` 掉到第二列成横向一行 | `2030-2038` |
| `.news-foot` 由横排变纵排左对齐 | `2039` |
| `.composer-hint` 整块隐藏 | `2040` |
| 日历格子压缩：`min-height:88px→62px`，`.cal-pill` 字号 11→10 | `2041-2042` |

**375px** —— **不存在**。CSS 注释（`2001`）与常见三段式写法都暗示应有第三档，实际文件里 `</style>`（`2044`）之前只有 960 与 639 两个查询。`375` 在全文没有作为断点出现。

另有两个无障碍/偏好查询：`prefers-reduced-motion`（`201-206` 全局把 `--motion-*` 归零；`369-371` 停掉 loading 转圈；`534-542` 把心跳动画降级为轻微缩放）。

---

## 2. token 体系

### 2.1 两层归属：全局层 vs 产品层

| 层 | 范围 | 行号 | 归属 |
| --- | --- | --- | --- |
| `@layer od-layout` | `OD-LAYOUT-PRIMITIVES v1`，只放结构（display / flex-grid / overflow / 换行 / 比例 / 几何） | `8-63` | **全局层**。注释明确要求"把它放在第一个 @layer，产品 CSS 在层外自然胜出"（`9`），并用 `:where()` 把特异性压到 0（`15`、`28`、`30`、`56-57`） |
| 层外兜底 | `:root [hidden]:where(:not([hidden="until-found" i])){display:none}` | `62` | 全局层，处理老浏览器不认 `@layer` 时的 `hidden` 兜底 |
| `:root` token 块 | Claude / Anthropic Design System tokens | `66-165` | **产品层**。9 组分色/字/距/角/影/焦点/动效/版心 |
| `[data-mode="dark"]` | 暖炭暗色覆盖 | `168-199` | 产品层，只覆盖颜色类与 `--scrim`、`--elev-raised` |
| `prefers-reduced-motion` | 动效归零 | `201-206` | 产品层 |

### 2.2 全局层（od-layout primitive）真实使用情况

**被真实用到 3 个**：
- `.od-row`（`19`）→ `index.html:3897`、`4660`、`4865`、`5097`
- `.od-stack`（`18`）→ `index.html:2169`、`2171`
- `.od-icon`（`37`）→ 全文 60+ 处 `<svg class="od-icon" style="--od-icon-size:Npx">`

**声明了但从未被使用 20 个**：`.od-row-top`(20)、`.od-cluster`(21)、`.od-fill`(22)、`.od-fixed`(23)、`.od-grid`(24)、`.od-stat`(27)、`.od-field`(27)、`.od-cell`(27)、`.od-tile`(29)、`.od-media`/`.od-media-cover`(33-34)、`.od-truncate`(40)、`.od-clamp-2`/`.od-clamp-3`(41-43)、`.od-lines-2`(44)、`.od-keep`(46)、`.od-screen`(49)、`.od-scroll`(50)、`.od-rail` 及其 3 条子规则(53-57)、`.od-spacer`(59)、`.od-touch`(60)。
> 意即：这份原型把完整的 primitive 表**搬进来当基线**，但真正落地的只有行/列/图标三件套。移植时应整表带走（它本身无害且可复用），但不要以为页面已经用了 `.od-screen`/`.od-scroll` 那套骨架。

### 2.3 产品层 token 逐组（`:root`，`index.html:66-165`）

**① Surface 3 层暖纸（`67-70`）**
| 变量 | 值 | 用途（出现位置） |
| --- | --- | --- |
| `--bg` | `#f5f4ed` | 页面底 / 右栏底（`781`）、面板的副标题条（`425`）、`.crow` 区（`1202`）、日历格子（`1778`）、`.ev-list`（`1560`） |
| `--surface` | `#faf9f5` | 卡片面（`.panel` `407`）、左栏底（`450`）、tab 条（`790`）、dialog 面（`1633`）、对话气泡（`651`） |
| `--surface-warm` | `#e8e6dc` | 交互面：hover 底（`344`、`988`、`1208`）、我的气泡（`631`）、分段控件槽（`259`）、徽标底（`379`）、开关关闭态（脱轨时用 `--ring-deep`） |

**② Foreground 4 级暖中性（`72-76`）**
| 变量 | 值 | 用途 |
| --- | --- | --- |
| `--fg` | `#141413` | 正文/标题主墨色 |
| `--fg-2` | `#3d3d3a` | 次级正文（`.row-why` 用 `--muted` 而非它）、按钮字色（`298`）、`.bub` 内文 |
| `--muted` | `#5e5d59` | 元信息、说明文字、icon 默认色 |
| `--meta` | `#87867f` | 最弱一级：已读新闻摘要（`1002`）、`.news-rel`（`1051`） |

**③ Border 2 级（`78-80`）**：`--border:#f0eee6` 用于分隔线（表格、行间、`.panel-header` 下边）；`--border-soft:#e8e6dc` 用于外框（`.panel` 边框 `408`、`.chat` 右边框 `451`、dialog 外环 `1635`）。注意 `--border-soft` 与 `--surface-warm` 同值，语义分流。

**④ Accent terracotta（`82-86`）**：`--accent:#c96442`、`--accent-on:#faf9f5`（强调面上的字）、`--accent-hover` = accent + black 10%、`--accent-active` = accent + black 16%（用 `color-mix(in oklab,...)` 派生，暗色模式下改成 +white 10%/18%，`186-187`）。

**⑤ Semantic（`88-91`）**：`--success:#17a34a`、`--warn:#eab308`、`--danger:#b53333`。只作基元，全部经 `color-mix` 派生软化版。

**⑥ Derived 派生层（`93-105`）**：`--ring-warm:#d1cfc5` / `--ring-deep:#c2c0b6`（1px 描边替代 border，`,0 0 0 1px var(--ring-warm)` 出现在 30+ 处）；`--accent-ink`（accent + black 18%，强调字色）、`--accent-soft`（accent 11% 混 surface，强调软底）；`--success-soft/-ink`、`--warn-soft/-ink`、`--danger-soft/-ink`；`--surface-pure:#ffffff`（ivory 按钮底 `334`）；`--scrim:rgba(20,20,19,.44)`（dialog backdrop `1641`）。

**⑦ Typography（`107-110`）**
| 变量 | 栈 | 用意 |
| --- | --- | --- |
| `--font-display` | `"Anthropic Serif", Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", serif` | 标题、数字标题、新闻标题、`.det-title`——**编辑感靠它**；三个中文衬线兜底说明作者认真考虑了中文排版 |
| `--font-body` | `"Anthropic Sans", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Arial", system-ui, -apple-system` | 正文与控件 |
| `--font-mono` | `"Anthropic Mono", ui-monospace, "JetBrains Mono", Menlo` | `.mono`（`233`）、`kbd`（`435`）、工单号（`4662`） |

**⑧ 字号 8 档（`112-120`）**：`xs 12`、`sm 14`、`base 16`、`lg 20`、`xl 25`、`2xl 32`、`3xl 52`、`4xl 64`。
实际使用只有 4 档：12 / 14 / 16 / 25（`.sec h2` 用它，`1091`）。**`lg(116)`、`2xl(118)`、`3xl(119)`、`4xl(120)` 四档全文零引用**——原型是工具界面，用不到 20px 以上的展示级字号，中间的 18/21/22/24px 全部走了硬编码旁路（见 §2.4）。
行高/字距（`122-124`）：`--leading-body:1.6`（`216` 用在 body）、`--leading-tight:1.15`（`227` 用在 h1-h3）、`--tracking-display:0em`（`228`）。

**⑨ Spacing 8px 基准（`126-134`）**：`1:4 / 2:8 / 3:12 / 4:16 / 5:20 / 6:24 / 8:32 / 12:48`。
`--space-1`…`--space-8` 全部在用；`--space-12:48` **只有定义**。

**⑩ Section 垂直节距（`136-138`）**：`--section-y-desktop:96 / tablet:64 / phone:48` —— **三个变量全文零引用**，是落地页式的遗留（这个原型是满屏工具，没有"区块节距"概念）。

**⑪ Radii（`140-144`）**：`sm 8 / md 12 / lg 16 / pill 9999`。`sm` 用于按钮/小格，`md` 用于面板与 dialog 内卡片，`lg` 用于 dialog，`pill` 用于徽标、开关、进度条、日期格数字。

**⑫ Elevation（`146-149`）**：`--elev-flat:none`（**零引用**）、`--elev-ring:0 0 0 1px var(--border-soft)`（**零引用**）、`--elev-raised:rgba(0,0,0,.05) 0 4px 24px`（用于 `.panel` `409`、dialog `1635`、toast `1998`、选中 tab `277`）。作者实际做法是**用 `box-shadow: 0 0 0 1px` 代替 border**（`--ring-warm`/`--ring-deep`），`--elev-ring` 被这套写法架空。

**⑬ Focus（`151-153`）**：`--focus-ring:0 0 0 3px rgba(56,152,236,.35)`、`--focus-border:#3898ec`。注释写明这是"唯一冷色，纯为可达性"（`151`）。应用点：`:focus-visible`（`230`）、`.btn:focus-visible`（`311`）、`.composer-box:focus-within`（`748-751`）。

**⑭ Motion（`155-158`）**：`--motion-fast:150ms`、`--motion-base:200ms`、`--ease-standard:cubic-bezier(.2,0,0,1)`。`prefers-reduced-motion` 把前两个归零（`201-206`）。三个自定义 `@keyframes` 用 `1.35s/2.2s` 直接写死，不走 token：`diva-heartbeat`（`498-519`）、`diva-heart-aura`（`520-526`）、`diva-heartbeat-gentle`（`527-533`）、`claude-spin`（`368`）。

**⑮ Layout（`160-164`）**：`--container-max:1200`、`--container-gutter-desktop:24 / tablet:16 / phone:12` —— **四个全部零引用**。理由同上：这是个 app shell，没有版心容器。CJK 侧用的是 `.thread-inner{max-width:65ch}`（`572`）与 `.pane-stack{max-width:720px}`（`938`）。

### 2.4 token 层的三类问题（事实陈述）

1. **14 个声明未使用**：`--text-lg`(116)、`--text-2xl`(118)、`--text-3xl`(119)、`--text-4xl`(120)、`--space-12`(134)、`--section-y-desktop/tablet/phone`(136-138)、`--elev-flat`(147)、`--elev-ring`(148)、`--container-max`(161)、`--container-gutter-desktop/tablet/phone`(162-164)。它们明显来自一份"营销站 + 应用"两用的 design system 文件。
2. **暗色模式只覆盖颜色**（`168-199`）：没有覆盖 `--focus-ring`（`#3898ec` 在暖炭底上仍可用，但未声明）、没有覆盖任何几何或动效。`[data-mode="dark"]` 挂在 `<html>` 上（`5157`），不是 `body`。
3. **字号出现硬编码旁路**：`--text-*` 之外还散落 `21px`(`545`、`1256`)、`18px`(`1026`、`1156`、`1309`、`1542`)、`17px`(`1337`)、`24px`(`1449`)、`22px`(`1733`、`1888`)、`20px`(`1652`)、`11px`(`436` 的 `kbd`、`1837` 的 `cal-pill`)、`10px`(`1864` 的 `cal-cell-foot`、`2042` 的 639 断点内 `cal-pill`)。这些是 token 阶梯覆盖不到的中间档 —— 说明 8 档阶梯与真实需求不匹配，落地时应按实测重定档。

---

## 3. 四个 stage

右栏结构固定为：`.tabs`（`2284-2298`，4 个 `role=tab` + 右侧「个人助手」按钮）→ `.stages`（`2300`）→ 四个 `section.stage[data-stage]`。切换逻辑 `switchTab`（`3733-3742`）：改 `aria-selected` + 改 `s.hidden`，窄屏自动切到 ledger。Tab 键盘支持左右箭头循环（`3756-3769`）。

### 3.1 Today（`index.html:2302-2433`）

**DOM 骨架**
```
section.stage[data-stage=today]        2302
├─ .stage-bar                          2303
│   ├─ .stage-meta
│   │   ├─ .date-nav  (前/日期/后 三段)  2305-2317
│   │   │   ├─ button#btn-prev-day      2306
│   │   │   ├─ button#btn-open-calendar 2309（= date-picker-btn，data-open-calendar）
│   │   │   └─ button#btn-next-day      2314
│   │   ├─ #today-source-summary        2318   "3 条需关注 · 4 条新闻"
│   │   └─ #today-last-run              2320   "上次梳理 21:14"
│   └─ .stage-actions  #btn-digest(primary) / #btn-make-brief / #btn-refresh-today  2322-2335
└─ .pane#today-pane                     2338
    └─ .pane-stack                       2339
        ├─ #history-banner  (hidden 默认) 2341-2344
        ├─ #group-need   .sec(h2#need-heading + #need-count + .tog-btn) → .panel#sec-need   2347-2358
        ├─ #group-next   .sec(h2#next-heading + #next-count + .tog-btn) → .panel#sec-next   2361-2372
        ├─ #group-brief  .sec(h2"她的简报" + #brief-count + .tog-btn) → .panel#sec-brief     2375-2386
        ├─ #group-news   .sec(h2"每日新闻" + #news-count + .tog-btn) → .panel#sec-news       2389-2400
        └─ #group-learn  .sec(h2"想了解" + #learn-count) → .panel#sec-learn（3 个 .insight 静态）2403-2430
```

**两个渲染分支**（`renderTodayStage` `3987-4023`）

| 分支 | 条件 | 走的渲染函数 | 数据来源 |
| --- | --- | --- | --- |
| 今天 | `iso === TODAY_ISO` | `renderSixChannels` / `renderTodayNeedsLive` / `renderTodayNextLive` / `renderTodayBriefLive` / `renderTodayNews` | **3 个函数全是写死的字面量**；只有新闻与顶栏计数读 `state` |
| 非今天 | 其它日期 | `renderDayArchiveNeeds` / `renderDayArchiveSchedule` / `renderDayArchiveBrief`（+ `renderTodayNews` 若 ≤今天） | 全部读 `dayArchive[iso]` |

分支还会切区块可见性：`#group-news` 在未来日期隐藏（`4005`）、`#group-learn` 只在今天显示（`4006`）、`#history-banner` 非今天显示并改文案（`3997-4003`）、前后日按钮在 `11-01`/`11-30` 边界 disabled（`3993-3994`）。

**组件种类与状态**

| 组件 | 位置 | 状态 |
| --- | --- | --- |
| 日期导航（前/日期钮/后） | `2305-2316`，`.date-nav` `876-915` | 默认 / 首末边界 disabled（`3993-3994`） |
| 历史回溯横幅 | `2341-2344`，`.history-banner` `917-929` | hidden / 历史（accent 软底，文案"正在回溯历史台账："）/ 未来（"正在预览未来日程："） |
| 区块头 + 折叠按钮 | `.sec` `1083-1100` + `.tog-btn` `1102-1114` | 展开（chevron 朝下）/ 收起（`aria-expanded=false` 时 `rotate(-90deg)` `1114`）。折叠逻辑 `3771-3780` |
| 行动行 `.row` | `1116-1191` | 默认 / `--lead`（accent 软底 + 左侧 3px accent 竖条，`1125-1128`） |
| 图标砖 `.ico-tile` | `1130-1144` | 默认 / lead 变体 |
| 徽标 `.badge` | `373-402` | 6 态：默认灰 / `ok` / `warn` / `accent` / `danger` / `plain`（无前置圆点） |
| 折叠子列表 `.sub-toggle` | `1193-1210` | 展开 / 收起（chevron 翻转 `1210`）。两个实例：`later-list`（`4283-4306`）、`older-briefs-list`（`4424-4459`） |
| 紧凑只读行 `.crow` | `1212-1237` | 单态（图标 + 标题 + 右元信息），无 hover 变化 |
| 简报卡 | `.brief-head` `1240-1252` + `.brief-body` `1253-1261` + `.tl` 时间线 `1262-1279` | 单态；刷新后多一条 `data-fresh-brief="1"` 的 li（`4411-4416`） |
| 历史简报列表 `.hist-list/.hist-row` | `1281-1297` | 默认 / hover；点击回溯到该日（`4450`） |
| 见解 `.insight` | `1300-1317` | 单态，标题为按钮（进 preview） |
| 新闻条 `.news-item` | `994-1059` | 默认 / `is-read`（标题转 `--fg-2`、摘要转 `--meta`、未读点消失，`1001-1002`） |
| 新闻筛选条 `.news-filters` | `966-993` | 5 个分类按钮，`aria-pressed` 高亮（`989-993`） |
| 空态 `.empty-state` | `1616-1624` | 4 处：历史无新闻归档（`4037-4041`）、筛选无结果（`4090-4100`）、历史无重点（`4317-4320`）、日程留白（`4376-4380`） |
| 内联 loading | `.btn-loading` `359-371` + `runWithLoading` `4492-4503` | 3 个按钮：梳理/生成简报/刷新（`4505`、`4514`、`4523`） |

**明确没有的状态**：Today 全域**没有"加载中"骨架屏**（数据是同步常量）、**没有"错误"态**（数据源异常只在个人助手弹窗里体现）、**没有禁用态**除了前后日按钮边界。

### 3.2 Work（`index.html:2436-2497`）

**DOM 骨架**
```
section.stage[data-stage=work hidden]   2436
├─ .stage-bar                           2437
│   ├─ .stage-meta  #work-summary / #work-running-count   2439-2441
│   └─ .stage-actions  #btn-work-filter(aria-pressed) / #btn-work-refresh   2443-2449
└─ .pane#work-pane                       2452
    ├─ .pane-stack#work-list-view        2453
    │   ├─ sec"目标"  #goals-count → .panel#goals-list      2454-2460
    │   ├─ sec"工单"  #tickets-count → .panel#tickets-list  2462-2468
    │   └─ sec"执行 · 回执"  #exec-list（3 条 .crow 写死）  2470-2492
    └─ .pane-stack#work-detail-view hidden  2495   ← 下钻容器
```

**组件与状态**

| 组件 | 位置 | 说明 |
| --- | --- | --- |
| 列表行按钮 `.item-btn` | `1320-1362` | 3 列 grid `36px 1fr auto`；hover 变 `--surface-warm` |
| 进度条 `.prog-track/.prog-fill` | `1363-1382` | 5px 高、`max-width:140px`、宽度由 `pct%` 内联写（`4562`）、`transition: width 200ms` |
| 徽标（目标用 `badge--ok` 硬编码） | `4555` | 注意：**不管 `g.status` 是什么都用 ok 绿**（写死在 `4555`） |
| 徽标（工单按 running 变色） | `4583` | `running ? badge--accent : badge` |
| 下钻 detail `.det-card` | `1437-1527` | `.det-top`（返回 + 问 Diva + 工单号）/ `.det-title` / `.det-meta` / 成功条件 `.conds` 可勾 / `.kv` 关联 / `.quote` 原话 |
| 成功条件勾选 `.cond-btn` | `1473-1502` | `role=checkbox` + `aria-checked`；勾上后方块变 accent（`1498-1501`）、文字转 muted（`1502`）。点击即 `cond.done=!cond.done` 并整页重渲（`4691-4694`） |
| 空态 | `4545`（"没有进行中的目标"）、`4580`（"没有正在执行的工单"） | 单行 `.empty-state` 文本，**无操作按钮**（与 Task 的空态不一致） |
| 筛选「只看在跑」 | `4723-4732` | `aria-pressed` 切换 + 同时退出下钻 |
| 执行·回执区 | `2470-2492` | **完全写死的 3 条 `.crow`**，直接写在 HTML 里，不经 JS 渲染 |

**状态覆盖**：默认 / 空（两条）/ 筛选后空 / loading（刷新按钮）/ 下钻（列表 hidden、detail 显示）。**没有**错误态、没有分页、没有骨架。

### 3.3 Task（`index.html:2500-2544`）

**DOM 骨架**
```
section.stage[data-stage=task hidden]   2500
├─ .stage-bar   #task-summary / #task-due-today / #btn-task-sort / #btn-task-mine / #btn-task-refresh  2501-2515
└─ .pane#task-pane                       2517
    ├─ .pane-stack#task-list-view        2518
    │   └─ sec"任务列表" #task-list-meta
    │       └─ .panel → .tbl-wrap → table.tbl
    │           ├─ thead 5 列：空(勾选) 标题 状态 到期 归属   2527-2529
    │           ├─ tbody#task-tbody      2530
    │           └─ #task-empty hidden    2533-2536（文案 + #btn-task-reset）
    │       └─ p.source-strip-meta 说明   2538
    └─ .pane-stack#task-detail-view hidden   2542
```

**组件与状态**

| 组件 | 位置 | 说明 |
| --- | --- | --- |
| 内联勾选 `.inline-check` | `1409-1424` | 20×20、圆角 6px、`role=checkbox`；`aria-checked=true` 时底变 accent（`1421-1424`）。点击 `stopPropagation` 后改状态并重渲（`4772-4777`） |
| 行 `.tbl tbody tr` | `1402-1405` | 3 态：默认 / `is-sel`（accent 软底，`1404`）/ `is-done`（标题删除线 + muted，`1405`）；hover 变 warm |
| 标题按钮 `.task-row-btn` | `1425-1434` | 点击进 detail（`4785-4788`）；整行也绑了点击（`4801`）——**双入口** |
| 状态徽标 | `4763` | 完成=灰 / 进行中=ok / 待办=warn（三态硬编码，`order` 映射也硬编码在 `4752`） |
| 排序按钮 | `4922-4926` | 在「按到期」/「按状态」间切换文案与排序 |
| 只看我 | `4928-4932` | `owner === '我'` 过滤 |
| 空态 | `2533-2536` + `4758-4759` | 唯一**带"清除筛选"按钮**的空态 |
| 下钻 detail | `4815-4920` | 「返回任务列表 / 问 Diva / 标为完成（或重新打开）」+ 可选「查看工单 Tx」（`4866-4873`）；正文三段：`从哪来`（quote）、`卡在哪`（kv dl）、`她做过的`（只读勾选列表，`4905-4916`） |
| loading | 刷新按钮（`4940`） | 仅此一处 |

**状态覆盖**：默认 / 完成（删除线）/ 选中（`is-sel`）/ 空（含复位）/ loading。**没有**错误态、没有分页、没有列排序的其他维度。

### 3.4 Whisper（`index.html:2547-2606`）

**DOM 骨架**
```
section.stage[data-stage=whisper hidden]  2547
├─ .stage-bar  #whisper-summary / #whisper-perm-count / #btn-whisper-refresh   2548-2560
└─ .pane                                   2562
    └─ .pane-stack
        ├─ sec"她注意到的" .sec-count"接受会派工单" → .panel#whisper-list + 说明 p   2564-2571
        ├─ sec"她按什么写" .sec-count"三条规则" + .tog-btn(aria-expanded=false) → .panel#sec-rules hidden
        │   └─ ol.rule-list 三条规则（硬编码）  2583-2589
        └─ sec"最近处理" #recent-wh-count + .tog-btn → .panel#sec-recent-wh  2592-2603
```

**单条悄悄话 `.wh`（`1530-1582`）四段结构**
1. `.wh-top`：`badge--plain`（`w.type`）+ `w.sub` + `<time>`（`4961-4965`）
2. `h3`（`w.title`）+ `p`（`w.body`）（`4966-4967`）
3. `.wh-act` 动作行：`.wh-act .gap` 把按钮推到两端（`1555`）
4. `.ev-list` 证据折叠区（默认 `hidden`，`4970`）+ 可选 `.wh-result` 结果条（`5024-5030`）

**决策状态机（`5002-5030`）** —— 这是全文件唯一真正的状态机：
| `w.decision` | 动作行按钮 | 结果条 | 行号 |
| --- | --- | --- | --- |
| `null` | 接受（primary）/ 忽略（secondary） | 无 | `5002-5010` |
| `'soft-ignore'` | 撤销（ghost）/ 确认永久忽略（danger） | warn 底："已暂时忽略。再点一次「确认永久忽略」才会归档不再提。" | `5011-5019`、`5026-5027` |
| `'accept'` | 无（只剩依据/问 Diva） | success 底："已接受，已派工单 {dispatchedId}" | `5024-5025` |
| `'perm-ignore'` | 无 | mute 底："已永久忽略，后续梳理不再提及。" | `5028-5029` |

**其他状态**：pending 计数写进 tab 徽标（`4950-4952`，为 0 时 `badge.hidden = true`）；`#whisper-summary` 有"已全部处理"分支（`4953`）；"最近处理"区按 `kind==='accept'?'i-check':'i-close'` 换图标（`5040`）。**没有**错误态、没有"加载更多"、没有空列表态（若 `state.whispers=[]`，列表区会是空面板而无空态文案 — `4956-4957` 只清空不兜底）。

---

## 4. 四个 dialog + toast + Cmd+K

### 4.1 Trigger 汇总（事件委托，`index.html:3601-3644`）

| 触发属性 | 动作 | 行号 |
| --- | --- | --- |
| `[data-open-settings]` | `openDialog('dlg-settings')` | `3602-3606` |
| `[data-open-calendar]` | `openDialog('dlg-calendar')` | `3607-3611` |
| `[data-close-dialog="id"]` | `closeDialog(id)` | `3612-3616` |
| `[data-preview="key"]` | `openPreview(key)` | `3617-3621` |
| `[data-jump-tab="t"]` | `switchTab(t)` | `3622-3626` |
| `[data-jump-task="id"]` | `switchTab('task')` + `openTaskDetail(id)` | `3627-3632` |
| `[data-jump-work="kind:id"]` | `switchTab('work')` + `openWorkDetail(kind,id)` | `3633-3639` |
| `[data-ask-prompt="text"]` | `prefillComposer(text)`（填进输入框 + toast） | `3640-3643`、`3549-3556` |

触发点分布：左栏 `.chat-head` 检索钮（`2151`）、对话内 4 个 `.ctx-pill`（`2179`、`2183`、`2197`、`2201`、`2215`、`2245`、`2249`）、右栏 tab 条的「个人助手」（`2293`）、Today 的日期钮（`2309`）、新闻条目与"看摘要"（`4118`、`4126`）、见解标题（`2415`、`2420`、`2425`）、移动条齿轮（`2110`）。

### 4.2 月历总览 `#dlg-calendar`（`2613-2642`，wide 980px）

- **触发**：`data-open-calendar` 全部入口；打开时 `state.calendarFocusDate = state.selectedDate` 再 `renderCalendarModal()`（`3565-3568`）。
- **结构**：`.dlg-head`（标题"日程概括与历史回溯" + `#btn-cal-jump-today"定位今天 11-25"` + 关闭）→ `.cal-layout`（`1710-1715`，`1.55fr / minmax(260px,1fr)`）→ 左 `.cal-main`：`.cal-toolbar`（`2026 年 11 月` 硬编码 `2627` + 三个图例）→ `.cal-weekdays`（一~日）→ `.cal-grid`（**42 格手算**：10-26..10-31 共 6 个 out 格 + 11-01..11-30 共 30 个 + 12-01..12-06 共 6 个 out 格，`3812-3823`）；右 `.cal-inspector` 由 `renderCalendarInspector`（`3886-3947`）渲染。
- **格子内容**：`.cal-num`（今天时底色 accent，`1818-1821`）、至多 2 条 `.cal-pill`（按 `tone` 着色：accent/warn/ok/默认，`3849-3852`）、脚注 `+N 项 · {briefMeta}` 或 `{briefMeta}`（`3857-3862`）、`briefMeta && iso<=TODAY` 时右上 6px 绿点（`3842-3844`）。
- **Inspector 结构**：徽标（今天=accent"今天·实时台账"/未来=warn"未来排期"/历史=ok"历史简报已归档" `3893-3894`）+ 日期（`--font-display` 22px）+ "当日整体概括" + "日程与事件（N）" + 可选简报 quote + 底部主按钮（今天叫"回到当前实时 Today 视图"，其它叫"切到 X 月 X 日台账视图"，`3935-3946`）。
- **关闭语义**：`data-close-dialog` 按钮、点 backdrop（`3591-3593`）、`Esc`（原生 `cancel` 事件 `3594-3598`）、或 inspector 主按钮（切日 + 关闭 + 切 tab，`3940-3944`）。都有**焦点归位 `lastTrigger`**（`3585-3587`）。
- **缺省日期**：`dayArchive` 没登记的日期走 `getDaySummaryObject` 的兜底对象（`3787-3804`），按"过去/未来"给两套不同文案。

### 4.3 全局跳转 `#dlg-cmd`（`2645-2662`，580px）

- **触发**：`#btn-cmd-open` 点击（`5269`）或全局 `Ctrl/⌘+K`（`5287-5294`，同一组合键在开着时反向关闭）。打开时清空输入并渲一次空查询（`3569-3572`），焦点进输入框（`3574-3575`）。
- **结构**：`.dlg-head`（"快速检索与跳转"）→ `.cmd-input-wrap`（搜索图标 + `#cmd-input`）→ `.cmd-list[role=listbox]`（`1943-1949`，`max-height:360px` 内部滚）→ `.dlg-foot`（`↑ ↓ 选择 · Enter 跳转 · Esc 关闭` 的 kbd 提示）。
- **条目来源 `getCmdItems()`（`5169-5227`）**：4 条固定命令（打开日历、立刻梳理、打开六路配置、切换明暗，`5170-5175`）+ `state.tasks` + `state.goals` + `state.tickets` + `state.whispers` + `state.dailyNews` + `dayArchive` 按日倒序展开（每条取 `weekday` 与 `summary`）。每条 = `{kind, icon, title, action}`。
- **检索语义**：空查询取前 12 条（`5232`）；有查询时对 `title` 与 `kind` 做**小写子串包含**匹配（`5232`），不是模糊/分词。
- **键盘**：`ArrowDown/Up` 循环移动 `cmdActiveIdx` 并 `scrollIntoView({block:'nearest'})`（`5271-5285`、`5260-5267`）；`Enter` 执行当前项（`5281-5284`）。
- **空结果**：`.empty-state` "没有找到匹配的任务、工单或日程。"（`5238`）。
- **关闭语义**：右上关闭钮、backdrop、Esc，以及**任一条目执行前先 `closeDialog('dlg-cmd')`**（每条 action 的第一句）。

### 4.4 个人助手配置 `#dlg-settings`（`2665-2707`，580px）

- **触发**：`data-open-settings` 静态三处（移动条 `2110`、聊天胶囊 `2183`、tab 条 `2293`），外加假回复里动态生成的胶囊（`5383` 声明 + `5455` 落到 `data-open-settings`)与 Cmd+K 第二条命令（`5173` 直接 `openDialog`）。打开时先 `renderSettings()`（`3564`）。
- **结构**：
  1. `#dlg-tz-banner` 告警条（`2674-2680`，`.alert-banner` warn 底 `1061-1079`）：文案"定时任务通道未读取到：本机时区服务（tz-daemon）未响应。" + `#btn-fix-tz`「重连并扫描」；`state.tzFixed` 为真后整条 hidden（`5090`）。
  2. 「已接入的数据源」`#settings-sources`（`2682-2685`）—— 由 `renderSettings`（`5089-5126`）逐条渲染 `.cfg-row`：标题 + 状态徽标（`error`→`badge--warn`"异常"；`enabled`→`badge--ok`"已读 N"；否则灰"已暂停" `5099-5102`）+ 描述 + 右侧 `.switch`（`1687-1707`，`aria-checked` 驱动 thumb `translateX(16px)`）。
  3. 「界面外观」：一行 `.cfg-row`「暖炭色暗色模式」+ `#btn-theme-switch`（`2689-2698`）。
  4. `.dlg-foot`：关闭（`data-close-dialog`）+ `#btn-scan-all`「立刻扫一次」（primary）。
- **关闭语义**：关闭钮 / 底部关闭 / backdrop / Esc。数据源开关的即时后果是重渲自己 + `renderSixChannels()`（`5114-5118`），**不关弹窗**。

### 4.5 上下文预览 `#dlg-preview`（`2710-2725`，580px）

- **触发**：`[data-preview="key"]`。key 有两类：
  - **静态注册表** `previews`（`3442-3483`）：`verge-mail`、`review-cal`、`insight-ds4`、`insight-hmr`、`insight-spec`。每条 `{title, blocks[], action?}`。
  - **动态** `news-item:<id>`（`3660-3691`）：先按 id 在 `state.dailyNews` 找（live），找不到再遍历 `dayArchive[*].news`（archive）。命中 live 且未读时**顺手标已读**并重渲 Today（`3665-3669`）。
- **blocks 四种类型（渲染在 `3698-3716`）**：
  | type | 渲染 | 行号 |
  | --- | --- | --- |
  | `meta` | 一排 `.badge.badge--plain`，逐项 | `3699-3701` |
  | `quote` | `.quote` 左 accent 竖条引用块 | `3702-3703` |
  | `bullets` | `ul.tl` 列表，序号用 `0${idx+1}` 生成（>9 会变 `010` — 现有数据最多 3 条，未触发） | `3704-3712` |
  | `note` | 裸 `<p>` | `3713-3714` |
- **行动作**：`data.action.label` 渲成 primary 按钮，`fn` 各自负责"关闭预览 + 切 tab + 下钻 + 必要时预填输入框"（如 `3451`、`3459`、`3467`、`3683-3689`）。
- **关闭语义**：右上关闭 / 底部"关闭" / backdrop / Esc。**注意**：`openPreview` 每次都重建 `#dlg-preview-body` 与 `#dlg-preview-foot` 的 DOM（`3696`、`3719`），而不是模板里那套静态结构 —— 也就是说 `2718-2722` 的初始 DOM 只是占位，运行时会被清空重建。

### 4.6 toast（`1987-1999` + `2727` + `3490-3496`）

- 单个全局 `<div class="toast" id="toast" role="status" aria-live="polite" hidden>`（`2727`），`position:fixed; right:20px; bottom:20px; z-index:40`，深底（`--fg`）浅字（`--surface`）。
- `showToast(msg)`：设文本 → 取消隐藏 → 清旧 timer → **2600ms** 后藏回（`3490-3496`）。没有进场/退场动画，没有排队，后到的直接覆盖前面的。
- 触发点共 14 处：切日（`3964`）、预填输入框（`3555`）、新闻全标已读/重置（`4080`）、派工单（`4263`）、梳理完成（`4510`）、生成简报（`4519`）、同步 Today（`4526`）、任务勾选（`4776`）、任务状态（`4853`）、刷新任务（`4943`）、接受悄悄话（`5070`）、永久忽略（`5078`）、刷新悄悄话（`5084`）、时区重连（`5139`）、六路扫描（`5151`）、切换明暗（`5160`）、范围越界（`3957`）、新对话（`5490`）。

### 4.7 Cmd+K 的两条路径

| 路径 | 行号 | 行为 |
| --- | --- | --- |
| 全局键盘 | `5287-5294` | `(metaKey||ctrlKey) && key==='k'`；已开则关，否则开（并把 `document.activeElement` 记为 `lastTrigger`） |
| 头部按钮 | `5269` | `#btn-cmd-open` → `openDialog('dlg-cmd', currentTarget)` |

两条路径共用 `openDialog` 的焦点策略（`3573-3579`）：`showModal()` 后，cmd 弹窗焦点进 `#cmd-input`，其它弹窗焦点给第一个 `[data-close-dialog]`。

### 4.8 dialog 的通用关闭语义（`3558-3599`）

- `lastTrigger` 模块级变量记录打开前的焦点（`3559`、`3561`）；`closeDialog` 与原生 `cancel` 事件都会把焦点还回去（`3585-3587`、`3594-3598`），且校验 `isConnected`。
- 点 backdrop 关闭：`dialog` 自身收到 click 且 `e.target === dlg`（`3591-3593`）—— 用的是"点击区在 dialog 元素本身（padding 外）"判定。
- `[hidden]` 与关闭态由 `index.html:12-13` 的 `@layer` 规则强制（`dialog:not([open]){display:none!important}`），避免产品 CSS 的 `display` 把关闭态 dialog 又显示出来。

---

## 5. 渲染数据模型（最重要）

> 方法：从 `state`（`index.html:3101-3416`）+ `dayArchive`（`2734-3098`）+ 各 `render*` 函数逐行反推字段读取点。凡是"数据集里声明了但渲染从不读取"的，单独列在 §5.5。凡是写死在渲染函数里的，列入 §6。

### 5.1 Today stage

**5.1.1 顶层读取**

| 字段 | 类型 | 语义 | 读取位置 |
| --- | --- | --- | --- |
| `TODAY_ISO` | `string` 常量 `'2026-11-25'` | "今天"的唯一锚点；所有历史/未来判定都比它 | 声明 `2732`；比较点：`3993-3994`（前后日禁用）、`4005-4006`（news/learn 可见性）、`4017`、`4021`、`4026`、`4032`、`3842`、`3890-3891`；另在 `5214` 用作切日目标 |
| `state.selectedDate` | `string` ISO | Today 当前显示的是哪一天 | `3988`、`3960`、`3566`、`4007` |
| `state.lastRunTime` | `string` `'HH:MM'` | 上次梳理时刻，写进顶栏 | `3983`、`4508`、`5136`、`5148` |
| `state.dailyNews` | `NewsItem[]` | 今天的新闻源（非今天时不用它） | `3975`、`4032`、`4049`、`4077`、`4085` |
| `state.newsFilter` | `string` | 分类筛选当前值（含 `'全部'`） | `4060`、`4085-4087`、`4091`、`4095` |
| `state.laterExpanded` | `boolean` | 「有空再看」是否展开 | `4286`、`4295`、`4302` |
| `state.olderBriefsExpanded` | `boolean` | 「更早的简报」是否展开 | `4428`、`4438`、`4455` |
| `state.briefRefreshedAt` | `string\|null` | 手动生成简报的时刻；非空时多渲一条时间线 | `4397`、`4411`、`4517` |
| `state.tokenTicketDispatchedId` | `string\|null` | 已派出的"纸色硬编码"工单号，非空则按钮禁用并显示"已开单 Tx" | `4236`、`4239`、`4242`、`4244` |
| `state.nextTicketNum` | `number` `2418` | 工单号自增游标 | `4243`、`5048` |
| `state.tickets` | `Ticket[]` | 派单时 `unshift` 新工单进去 | `4245-4257` |
| `state.channels` | `Channel[]` | 派单后同步 `ticket.count` | `4258-4259` |

**5.1.2 `dayArchive[iso]` 日期档案（`index.html:2734-3098`）—— 只在非今天分支或日历中读取**

| 字段 | 类型 | 语义 | 读取位置 | 备注 |
| --- | --- | --- | --- | --- |
| `weekday` | `string`（'周一'…） | 当日星期几 | `4471`、`5222` | 与 `formatDateCN().weekday` 重复，两处来源可能不一致（`4471` 用档案值，其它处用计算值） |
| `summary` | `string` | 当日一句话概括：日历 inspector 的"当日整体概括"、Cmd+K 的日程条目标题 | `3906`（经 `data.summary`）、`5222` | |
| `briefMeta` | `string` | 元标签："她写的 · 11 节" / "未来排期 · 预估" / "目标到期" | `3842`（决定是否画简报绿点）、`3859-3861`（格子脚注）、`3899`（inspector 右上）、`4016`（**顶栏 `#today-source-summary` 实际用的是它，不是 `sourceSummary`**）、`4472` | |
| `lastRun` | `string` | 归档时刻 / '预排中' / '未到' | `4017`（"归档于 X"）、`4471` | |
| `events` | `{time:string, title:string, tone:'accent'\|'warn'\|'ok'\|'plain'}[]` | 当日日程点 | `3847-3853`（格子 pills，只取前 2 条）、`3916-3921`（inspector 全量）、`4367`（计数）、`4384-4389`（日程轨迹） | `tone` → `cal-pill--accent/warn/ok/默认` |
| `needs` | `Need[]`（见下表） | 当日重点事项（历史回顾 / 未来预告） | `4312`（计数）、`4324-4348` | 今天分支不读它（今天用写死的 `renderTodayNeedsLive`） |
| `news` | `NewsItem[]` | 该日已归档新闻 | `4032`、`4043`、`3651-3652`（反向查找） | 仅 `2026-11-22`、`11-23`、`11-24` 有 |
| `briefTitle` | `string` | 简报标题（`.brief-body h3`） | `3928`（inspector quote 内）、`4476` | |
| `briefBody` | `string` | 简报正文 | `3931`、`4477` | |
| `timeline` | `{time:string, bold:string, text:string}[]` | 简报时间线（`bold` 加粗前缀 + `text` 正文） | `4479-4486` | 无则整段不渲（`4479`） |
| `sourceSummary` | `string` | 六路数据源摘要（"6/6 路读到 21 条"） | **无任何读取点** | 见 §5.5 死字段 |

**`Need` 元素字段（`2827-2838` 等）**

| 字段 | 类型 | 语义 | 读取位置 |
| --- | --- | --- | --- |
| `lead` | `boolean` | 是否主行（accent 软底 + 左竖条） | `4331` |
| `icon` | `string` 图标 id（`i-goal`/`i-list`/`i-doc`/`i-mail`/`i-cal`/`i-clock`） | 左侧图标 | `4332`（缺省回落 `i-doc`） |
| `badge` | `string` | 徽标文案（目标/进展/待选/留意/预告/日程/截止/节点） | `4335` |
| `badgeTone` | `'danger'\|'warn'\|'ok'\|'accent'\|其他` | 徽标配色 | `4325-4329` |
| `title` | `string` | 事项标题 | `4336` |
| `why` | `string` | 为什么要管（`.row-why`） | `4338` |
| `meta` | `string` | 来源 + 时间（单串，无结构化拆分） | `4339` |
| `due` | `string` | 节点/截止（可写"11-27"、"明早 09:30"、"11-27 18:00"） | `4342` |
| `askPrompt` | `string` | 点"问 Diva"时填进输入框的整句提问 | `4343` |

**5.1.3 `NewsItem`（`3121-3187` + `2846-2863` 等）—— Today 新闻区与预览共用**

| 字段 | 类型 | 语义 | 读取位置 |
| --- | --- | --- | --- |
| `id` | `string` | 唯一 id，构造 `data-preview="news-item:{id}"` | `4118`、`4126`、`3647`、`3661` |
| `category` | `string` 4 值 | 分类；同时决定徽标配色 | `4109-4113`（配色）、`4158`、`3671`、`4054`（筛选项来源是**硬编码数组**，不是从数据推导） |
| `source` | `string` | 来源名（Anthropic Research / Vite / CSS WG / The Verge） | `4159`、`3671` |
| `time` | `string` `'HH:MM'` | 发布时间 | `4159`、`3671` |
| `readTime` | `string` `'3 分钟'` | 预计阅读时长（字符串，非数字） | `4160`、`3671` |
| `read` | `boolean` | 已读 | `4155`（`is-read` 类）、`4157`（未读点）、`4145`（按钮文案）、`4049`、`3665-3666` |
| `title` | `string` | 新闻标题（`--font-display` 18px） | `4119`、`3681` |
| `summary` | `string` | 摘要正文 | `4163`、`3672` |
| `relevance` | `string` | "关联：目标 G-9" 之类 | `4166`、`3677-3678` |
| `bullets` | `string[]` | 要点列表（预览里渲成 `ul.tl`） | `3674-3676`、`3704-3712` |
| `askPrompt` | `string` | 整句提问 | `4134`、`3687` |

### 5.2 Work stage

**`Goal`（`3196-3241`）**

| 字段 | 类型 | 语义 | 读取位置 |
| --- | --- | --- | --- |
| `id` | `string` `'G-8'` | 目标号；列表右侧显示、detail 徽标、Cmd+K kind | `4568`、`4662`、`4619`、`5187` |
| `title` | `string` | 目标标题 | `4553`、`4666`、`5189` |
| `status` | `string` `'进行中'\|'执行中'` | 状态徽标 | `4555`（**硬编码 ok 色**）、`4668` |
| `running` | `boolean` | 是否在跑；参与「只看在跑」过滤与顶栏在跑计数 | `4536`、`4668`（决定 detail 徽标色） |
| `due` | `string` | 到期日 | `4556`、`4669` |
| `owner` | `string` `'我'` | 归属 | `4558`、`4671` |
| `created` | `string` `'11-21 立'` | 立项目期；detail 尾部追加 | `4672` |
| `conditions` | `{text:string, done:boolean}[]` | 成功条件；列表算进度率，detail 可逐条勾 | `4548-4549`（分子分母）、`4560-4565`（进度条）、`4677-4697` |
| `links` | `{k:string, v:string}[]` | 关联与上下文键值对 | `4700-4709` |
| `quote` | `{text:string, time:string}` | 立项目时的一句原话 | `4712-4716` |

**`Ticket`（`3242-3270`）**

| 字段 | 类型 | 语义 | 读取位置 |
| --- | --- | --- | --- |
| `id` | `string` `'T-2417'` | 工单号 | `4584`、`4596`、`4620`、`4651`、`4662`、`5195` |
| `title` | `string` | 工单标题（含号，如 "T-2417 日报 worker 改读时区"） | `4587`、`4666` |
| `status` | `string` `'等回执'\|'已完成'` | 状态徽标 | `4589`、`4668` |
| `running` | `boolean` | 在跑；决定徽标色与「只看在跑」 | `4532`、`4537`、`4583`、`4668` |
| `meta` | `string` | 时间信息（"派于 21:02" / "11-25 18:30"） | `4590`、`4669`（**当无 `due` 时用它顶上**） |
| `owner` | `string` `'她'` | 归属 | `4592`、`4671` |
| `links` | `{k,v}[]` | 关联/卡点/状态 | `4700-4709` |
| `quote` | `{text,time}` | 一句原话（"修完再开，开了也是空跑。" / Diva 20:56） | `4712-4716` |
| ~~`due`~~ | — | **数据集里没有任何工单带 `due`** | `4669` 的 `item.due ?` 分支恒为 false，说明这是为将来预留 |

注意：工单**没有** `conditions`、没有 `created`、没有执行日志字段 —— 右侧"执行 · 回执"区块是 HTML 写死的（`2475-2491`），不由数据渲染。

### 5.3 Task stage

**`Task`（`3271-3366`）**

| 字段 | 类型 | 语义 | 读取位置 |
| --- | --- | --- | --- |
| `id` | `string` `'task-1'` | 任务 id | `4782`、`4791`、`4806`、`4811`、`4818`、`5182`、`3629` |
| `title` | `string` | 任务标题 | `4783`（行内按钮）、`4770`（勾选的 aria-label）、`4859`、`4879`、`5181` |
| `status` | `string` `'待办'\|'进行中'\|'完成'` | 状态徽标 + 是否删除线 + 排序键 | `4743`、`4752-4753`（排序权重表）、`4762-4763`、`4774`、`4848-4851`、`4875` |
| `due` | `string` | 到期展示串（"今天" / "11-27"） | `4743`（**`=== '今天'` 是全文件唯一"今日到期"判定方式，字符串比较**）、`4798`、`4882` |
| `dueRank` | `number` 1/2/3 | **手写的排序权重**（1 最紧），不是从 `due` 计算出来的日期序 | `4750` |
| `owner` | `string` `'我'\|'她'` | 归属；「只看我」筛选依据 | `4748`、`4799`、`4884` |
| `created` | `string` `'11-25 21:08 建'` | 创建时刻 | `4886` |
| `quote` | `{text,time}` | "从哪来"的原话 | `4891-4894` |
| `kv` | `{k,v}[]` | "卡在哪"的键值对（k 是自由标签：等/截止/关联/依据/卡在哪/进度/执行/归属） | `4898-4902` |
| `doneList` | `string[]` | "她做过的"（只读勾选列表，**纯文本数组，无 done 标记**） | `4905-4916` |
| `ticketId` | `string\|null` | 有关联工单时 detail 头部多一个「查看工单 Tx」primary 按钮 | `4866-4873` |

**其他读取**：`state.taskSortBy`（`4749`、`4922-4924`）、`state.taskFilterMine`（`4748`、`4928-4930`、`4935`）、`state.selectedTaskId`（`4791`、`4805`、`4811`）。

**注意字段语义陷阱**：`due` 是**展示字符串**而非 ISO 日期；`dueRank` 才是可排序的序。若宿主想复用，必须显式把"今天"解析为日期，不能沿用字符串比较（否则跨日刷新时"今天"会失效）。

### 5.4 Whisper stage

**`Whisper`（`3367-3411`）**

| 字段 | 类型 | 语义 | 读取位置 |
| --- | --- | --- | --- |
| `id` | `string` `'wh-1'` | 唯一 id（渲染时**未被使用**，仅作数据标识） | 声明 `3369`；渲染无读取 |
| `type` | `string` `'修正'\|'观察'\|'建议'` | 左上徽标 + Cmd+K kind | `4962`、`5059`、`5203` |
| `sub` | `string` | 分类副标（"我判断错的地方" / "重复的动作" / "同义的两条"） | `4963` |
| `time` | `string` `'HH:MM'` | 产生时刻 | `4964`、`5062` |
| `title` | `string` | 一句话结论（h3） | `4966`、`4990`、`5066`、`5076`、`5205` |
| `body` | `string` | 正文（为什么这么说） | `4967`、`5062` |
| `ev` | `{k,v}[]` | 依据列表；条数写进按钮文案 | `4971-4975`、`4979`、`5060` |
| `decision` | `null\|'soft-ignore'\|'accept'\|'perm-ignore'` | **决策状态机**；决定动作行按钮组与结果条 | `4949`、`5002`、`5011`、`5024`、`5026`、`5028`、`5049`、`5074` |
| `ticketTitle` | `string` | 接受后作为新工单标题的后半段（`{id} {ticketTitle}`） | `5053`、`5066` |
| `dispatchedId` | `string`（运行时写入） | 派出的工单号，渲进结果条 | 写 `5050`；读 `5025` |

**其他读取**：`state.permIgnoredCount`（`4954`、`5075`）、`state.recentWhispers[{kind,title,time}]`（`5037-5043`；`5066`、`5076` 写入）、`state.nextTicketNum`（`5048`）、`state.tickets`（`5051`）。

### 5.5 数据集里声明但渲染从不读取的字段（死字段清单）

| 字段 | 声明位置 | 结论 |
| --- | --- | --- |
| `dayArchive[*].sourceSummary` | `2821`、`2869`、`2917`、`3004`、`3045`、`3795`（共 6 处） | **零读取**。顶栏数据源摘要实际用 `briefMeta`（`4016`）。已 grep 全文确认。 |
| `state.mobilePane` | `3103`、写于 `3745` | 只写不读：真正的移动端状态存在 `#desk[data-mobile-pane]` 属性上供 CSS 用（`2006-2007`）。 |
| `state.activeTab` | `3102`、写于 `3734` | 只写不读：真实状态是 `.tab[aria-selected]` 与 `.stage[hidden]`。 |
| `whispers[*].id` | `3369` | 声明但渲染不读（`wh-id` 从未出现在 DOM）。 |
| `goals[*].status` 的语义 | `3200` 给 `'进行中'`、`3223` 给 `'执行中'` | 渲染时两者都套 `badge badge--ok`（`4555`），**状态文案与配色没有映射关系**，属于配色上的偷懒而非死字段。 |

### 5.6 与宿主真实数据的关系（观测 + 推断）

> 以下宿主结构是在本机 `.artifacts/dsh-home/`（即 `$DSH_HOME`）抽样实测得到的键名，不是从原型推断的；**字段映射关系是我做的推断**，标注为「推断」。

**实测：`$DSH_HOME/daily/YYYY-MM-DD.json`**（抽样 `2026-11-25.json`）
`version, attention[], digest[], warnings[], ranAt, durationMs, trigger, error, workerAttention, workerWarnings, digestRanAt, digestStats`
- `attention[i]` = `{key, title, why, severity, source, evidence}`（该日 5 条）
- `digest[i]` = `{title, summary, why, url, source, basis}`（该日 6 条）

**实测：`$DSH_HOME/daily/config.json`** = `version, enabled, timeZone, attention, digest, failure, retentionDays, paths, userInsight`
**实测：`$DSH_HOME/daily/state.json`** = `version, lastScanAt, lastDigestAt, consecutiveFailures, paused, lastError, lastAttemptAt`
**实测：`$DSH_HOME/daily/user-insight.json`** = `version, sources{desktop,gmail 各含 identity,nextAt,cursor,fingerprints,error}, items[{id,source,identity,key,fingerprint,url,label,text}], dismissed, ranAt, error, retryAt`
**实测：`$DSH_HOME/today/YYYY-MM-DD.json`** = `{ cards: [{title, body, nodes:[{type,wrap,items}]}] }`，`nodes[].type ∈ {callout, chart, grid, keyvalue, list, row, steps, table, text, timeline}`（11 张卡抽样）

**推断的映射关系**

| 原型字段 | 宿主候选来源 | 匹配度 | 缺口 |
| --- | --- | --- | --- |
| Today「需要注意」`.row` 三元组 | `daily/{date}.json` → `attention[{key,title,why,severity,source,evidence}]` | **高**：`title/why/source` 一一对应；`severity` ≈ 原型 `badgeTone`（danger/warn/ok/accent） | 原型 `icon`、`badge`（文案）、`due`、`askPrompt`、`meta`（"来源 · 时间"合并串）在宿主里都没有对应字段；宿主 `evidence[]` 是结构化证据，原型只在悄悄话里用到类似的东西 |
| Today「每日新闻」`NewsItem[]` | `daily/{date}.json` → `digest[{title,summary,why,url,source,basis}]` | **中**：`title/summary/source` 对得上 | 无 `id`（建议用 `url` 或 `basis` 派生）、无 `category`（原型靠 4 个固定分类做筛选，宿主没有分类字段）、无 `read`（已读状态需另存）、无 `time`/`readTime`/`relevance`/`bullets`/`askPrompt`。`why` ≈ `relevance`，`basis[]` ≈ `bullets[]` |
| Today「她的简报」`.brief-body`（标题 + 正文 + 时间线） | `today/{date}.json` → `cards[{title,body,nodes}]` 里的 `text`/`timeline` 节点 | **中**：`cards[].title` ≈ `briefTitle`，`cards[].body` ≈ `briefBody`，`timeline` 节点 ≈ 原型 `timeline[{time,bold,text}]` | 原型"她写的 · 11 节"、`lastRun`、`briefMeta` 在 `today/*.json` 里没有；宿主是"11 张卡"而不是"1 张简报 + 时间线" |
| 顶栏「上次梳理 21:14」 | `daily/state.json` → `lastScanAt` / `lastDigestAt` | **高** | 需要时间戳 → `HH:MM` 的格式化 |
| 六路数据源健康（个人助手弹窗） | `daily/config.json`（`enabled`、`timeZone`、`paths`）+ `daily/state.json`（`consecutiveFailures`、`lastError`、`paused`）+ `user-insight.json` 的 `sources{desktop,gmail}.error/nextAt` | **中高**：`channels[{id,name,count,status,desc,enabled}]` 是 6 条**固定**通道，宿主实际只有 desktop / gmail / 本地文件几类 | 宿主没有"6 路"这个概念，也没有 `count`（"已读 12"）这种计数；`status:'error'` 只能从 `lastError`/`error` 推导 |
| 「想了解」`.insight` 三条 | `daily/user-insight.json` → `items[{id,source,label,text,url}]` | **中**：`label` ≈ 标题、`text` ≈ 摘要 | 原型"为什么推给你：你上周问过…"这种个性化理由，宿主 `items[]` 无对应字段；原型三条是**HTML 写死**（`2414-2428`），根本没走 `user-insight.json` |
| Work 目标 / 工单 | **宿主无对应文件**（原型虚构了 `goals` / `tickets` 两个集合） | **低** | 需要接工单 API；`conditions[{text,done}]`、`links[{k,v}]`、`quote{text,time}` 是原型自造形状 |
| Task 任务 | **宿主无对应文件**（原型虚构 `tasks`） | **低** | 需要接工单/待办 API；`dueRank`、`doneList[]`、`kv[{k,v}]` 均为自造 |
| Whisper 悄悄话 | **宿主无对应文件**（原型虚构 `whispers`） | **低** | 需接悄悄话 API；`decision` 四态是原型自己定义的状态机 |
| 月历历史回溯 | 无宿主来源（`dayArchive` 是 15 条手工编写的假档案） | **无** | 真实历史要看 `daily/*.json` 与 `today/*.json` 是否按日落盘；原型把"每日档案"当成完整对象（含 `events/needs/news/brief/timeline`），宿主是**分散在三类文件**里 |

---

## 6. 纯演示成分清单（不能当真）

### 6.1 写死在渲染函数里的整块 UI

| 区块 | 行号 | 说明 |
| --- | --- | --- |
| Today「需要注意」全部 3 行 | `4173-4280` | `renderTodayNeedsLive` 里 `el()` 逐字面量构建；标题"Verge 的转发授权，周五前要答复"、"16:00 的评测会，纪要不在这里"、"daily 的三层纸色还挂在两处硬编码"，`why`、`meta`、`due`、`askPrompt` 全是字符串常量 |
| Today「需要注意 · 有空再看」4 条 | `4295-4300` | 四条 `.crow` 字面量（T-2417 / 提案 / OpenBot / 定时） |
| Today「接下来 48 小时」3 条 | `4352-4363` | `renderTodayNextLive` 完全不读 `dayArchive['2026-11-26']`，直接写死"评审会，90 分钟 / 明天 09:30"等 |
| Today「她的简报」整卡 | `4393-4420` | 标题"今天三件事，两件压在同一封邮件上"、正文、3 条时间线全是字面量；`state.briefRefreshedAt` 只影响"多一条 li" |
| 简报「更早的简报 · 39 天 / 最近 3 天」 | `4433`、`4439-4443` | `recentHist` 数组写死 3 条，与 `dayArchive` 内容重复但不共享 |
| Work「执行 · 回执」3 条 | `2475-2491` | 直接写在 HTML 里，无 JS 参与（"T-2417 第 2 次，21:20 起在跑"等） |
| Whisper「她按什么写」三条规则 | `2584-2588` | 静态 `<ol>`，无法从数据生成 |
| Whisper「最近处理」初始 2 条 | `3412-3415` | `recentWhispers` 假数据，之后靠 `unshift` 追加 |
| 每个 stage 的顶栏计数初值 | `2439`、`2457`、`2465`、`2503`、`2505`、`2550`、`2552`、`2318`、`2320`、`2350`、`2364`、`2378`、`2392`、`2406`、`2522` | 首屏 HTML 里就有"2 个目标 · 2 张工单""5 条在列"这类文字，JS 首次渲染会覆盖一部分（`work-summary` `4533`、`task-summary` `4744`、`whisper-summary` `4953`），但 `#next-count`（`4354`）、`#need-count`（`4175`）、`#brief-count`（`4394`）仍由写死值覆盖为另一个写死值 |

### 6.2 整份数据集是假的

- `dayArchive`（`2734-3098`）：15 个日期键（11-03 / 06 / 10 / 12 / 18 / 20 / 21 / 22 / 23 / 24 / 25 / 26 / 27 / 28 / 30）手工编写，字段密度不均 —— 11-25 只有 `summary/events`，11-22~11-24 才有 `needs/news/timeline/sourceSummary/lastRun`，11-26/27 是"未来排期"版。
- `state.dailyNews`（`3121-3187`）：4 条新闻，含具体到 `msg 18f2c`、`legal-ops@verge-partner.example`、`arXiv / Systems` 的伪造来源。**`.example` 域名是对的**（IANA 保留），但内容完全是编的。
- `state.goals`（2 条）、`state.tickets`（2 条）、`state.tasks`（5 条）、`state.whispers`（3 条）、`state.recentWhispers`（2 条）：全部手写。
- `olderExchanges`（`3419-3440`）：4 组共 12 条历史消息，纯字面量。
- `previews`（`3443-3483`）：5 个预览条目（Verge 邮件全文、"评测会"日历、3 条见解），正文是写给演示看的散文。
- 左栏首屏对话（`2172-2254`）：4 个时间戳 + 8 条气泡 + 5 个 `.ctx-pill` 全写在 HTML 里。
- `buildReply`（`5348-5418`）：**关键词 if-else 假回复**，7 个分支（新闻/KV cache/vite/color-mix/署名 → Verge/法务/邮件 → 纪要/评测/16:00 → 时区/定时 → 悄悄话 → 纸色/token/G-8 → 真要人接/今晚）+ 1 个默认兜底。没有任何模型调用。

### 6.3 未接后端的按钮（点了只改内存或只弹 toast）

| 按钮 | 行号 | 实际行为 |
| --- | --- | --- |
| `#btn-digest`「梳理一次」 | `4505-4512` | 420ms 假 loading，然后把 `lastRunTime` 改成当前时刻并重渲；**不发任何请求** |
| `#btn-make-brief`「生成简报」 | `4514-4521` | 同上，只设 `briefRefreshedAt`，简报正文依旧是写死的 |
| `#btn-refresh-today` / `#btn-work-refresh` / `#btn-task-refresh` / `#btn-whisper-refresh` | `4523`、`4734`、`4940`、`5081` | 300–320ms 假 loading + `render*()` 重渲同一份内存数据 + toast |
| `#btn-fix-tz`「重连并扫描」 | `5142-5144` → `5128-5140` | 把 `state.tzFixed=true`、`channels.cron.status='ok'`、`lastRunTime=nowHM()`；**没有真的重启 tz-daemon** |
| `#btn-scan-all`「立刻扫一次」 | `5146-5153` | 只改 `lastRunTime` + toast |
| `#btn-send` / Enter 发送 | `5471-5477` → `5421-5469` | 340ms 后从 `buildReply` 拿固定文案追加一条气泡；`#state` 徽标在"在线 ↔ 梳理中"之间闪一下（`5437-5439`、`5465-5466`） |
| `#btn-new-chat`「新建聊天」 | `5483-5491` | 清空 `#active-msgs` 并插入一条固定欢迎语；**旧消息不是被收进"更早的 12 条"**（文案撒谎：`5487` 说"已收进上方"，实际 `olderExchanges` 是另一份硬编码） |
| `.prompt-chip` 快捷提问 4 个 | `2262-2265`、`5479-5481` | 直接 `sendMessage(文案)` 走假回复 |
| 「开一张工单」 | `4232-4264` | 真的 `unshift` 一条 `state.tickets`（内存里），发号 `T-2418` 起；刷新即消失 |
| 悄悄话「接受」 | `5047-5071` | 同上，发号 + `unshift` 工单 + 写 `recentWhispers`；全在内存 |
| 悄悄话「忽略 / 撤销 / 确认永久忽略」 | `5005-5019`、`5073-5079` | 只改 `w.decision` 与 `permIgnoredCount` |
| 新闻「标为已读 / 标为未读 / 全部标为已读」 | `4141-4152`、`4075-4081` | 只改 `item.read` |
| 任务内联勾选 / detail 标为完成 | `4772-4777`、`4850-4854` | 只改 `task.status` |
| 目标成功条件勾选 | `4691-4694` | 只改 `cond.done`，实时改进度条百分比 |
| 个人助手六路开关 | `5114-5118` | 只改 `ch.enabled`，不发请求 |
| 明暗切换 | `5155-5161` | 改 `<html data-mode="dark">`；**不持久化**，刷新回亮色 |
| 日历"切到 X 月 X 日台账视图" | `3940-3944` | 只改 `state.selectedDate` |

### 6.4 演示专用交互（真实产品不会这样做）

| 交互 | 行号 | 为什么是演示专用 |
| --- | --- | --- |
| 假日历：`2026-11` 全部 42 格手算 | `3811-3823` | 月份写死，没有"上一月/下一月"，标题"2026 年 11 月"也是字面量（`2627`） |
| 日期切换被限制在 11 月 | `3954-3959` | 越界只弹 toast"当前月度档案范围仅展示 2026 年 11 月"，`#btn-prev-day`/`#btn-next-day` 在 11-01/11-30 直接 disabled（`3993-3994`） |
| 假邮件预览 `verge-mail` | `3444-3452` | 整封"邮件"是写好的三段 block，含伪造发件人 `legal-ops@verge-partner.example` |
| 假会议预览 `review-cal` | `3453-3460` | "已结束（只读日历）"是字符串 |
| 假见解详情 | `3461-3482` | 三条"想了解"的正文是散文 |
| 新闻点开即"标为已读" | `3665-3667` | 打开预览顺手改 `read` 并重渲右侧，是演示性的副作用 |
| 「问 Diva」= 预填输入框 | `3549-3556` | 所有 `data-ask-prompt` 按钮都只做"把整句问题填进 textarea + toast"，不发送 |
| Cmd+K 的"日程"条目用 `summary` 当标题 | `5219-5224` | `title` 是 `${日期}（${weekday}）：${summary}` 拼接串，长到会被 `.cmd-item-title` 截断 |
| `.bub--wide` 里的汇总卡片 | `2227-2243` | 对话里嵌一张三列表格（事/卡在/到期），是"展示型对话"的演示手法 |
| 左栏 `.composer-hint` 说明文案 | `2275` | 界面上直接写"左右双栏实时联动，点击对话胶囊可直接定位右侧详情" —— 设计说明混进产品界面 |
| 无持久化 | 全文 | 没有任何 `localStorage`/`sessionStorage`/`fetch`；刷新即回到初始假数据 |

---

## 7. 状态覆盖矩阵（一张表看完"原型到底做了什么状态"）

| 状态 | Today | Work | Task | Whisper | Dialog | 依据 |
| --- | --- | --- | --- | --- | --- | --- |
| 默认 | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| 空 | ✓ 4 处 | ✓ 2 处（无按钮） | ✓ 1 处（含"清除筛选"） | ✗ 无空态兜底 | ✓ cmd 无结果 | `4037`、`4090`、`4317`、`4376`、`4545`、`4580`、`2533`、`5238` |
| 加载中 | ✗（无骨架） | ✗ | ✗ | ✗ | ✗ | — |
| 按钮 loading | ✓ 3 个 | ✓ 1 个 | ✓ 1 个 | ✓ 1 个 | ✓ 2 个（tz / scan-all） | `4492-4503` |
| 禁用 | ✓ 前后日边界 | ✗ | ✗ | ✗ | ✗ | `3993-3994` |
| 禁用（业务） | ✓「开一张工单」派完即禁 | ✗ | ✗ | ✗ | ✗ | `4236` |
| 错误 | ✗ | ✗ | ✗ | ✗ | ✓ 数据源 `status:'error'` → 黄色"异常"徽标 + 告警条 | `3194`、`5099-5102`、`2674-2680` |
| 已读/完成 | ✓ 新闻 `is-read` | ✗ | ✓ 行 `is-done` | ✓ 四态决策 | — | — |
| 选中 | ✓ 日历格 `is-selected` | ✗ | ✓ 行 `is-sel` | ✗ | ✓ tab `aria-selected` | — |
| 折叠 | ✓ 5 个区块 + 2 个子列表 | ✗ | ✗ | ✓ 2 个区块 + 每条证据 | — | `3771-3780` |
| 下钻 | ✗（靠 dialog 代替） | ✓ list↔detail | ✓ list↔detail | ✗（原地展开） | — | — |

**结论**：这份原型的状态设计集中在"勾选 / 折叠 / 下钻 / 决策"四类**可演示的交互态**上，**加载态与错误态几乎空白**（唯一错误态在配置弹窗），首页没有任何"数据还没来"的表达。移植到真实宿主时必须补：stage 级 loading、数据源失败态、空数据兜底（Whisper 目前没有）。

---

## 8. 文件结构地图（按行号，便于后续定位）

| 行段 | 内容 |
| --- | --- |
| `1-7` | `<!DOCTYPE>` / `<head>` / `<title>diva. 日常助手工作台</title>` |
| `8-63` | `@layer od-layout`：OD-LAYOUT-PRIMITIVES v1 |
| `65-165` | `:root` 产品 token（9 组） |
| `167-199` | `[data-mode="dark"]` 暖炭暗色覆盖 |
| `201-206` | `prefers-reduced-motion` → motion token 归零 |
| `208-233` | 基础 reset + 编辑排印（`h1-h3` 用 display 字体）+ `.sprite`/`.tnum`/`.mono` |
| `235-242` | `.app-shell` |
| `244-278` | `.mobile-bar` + `.segmented` |
| `280-285` | `.desk`（50/50） |
| `287-442` | 共享控件：`.btn` 及 7 个变体、`.btn-loading`、`.badge` 6 态、`.panel`/`.panel-header`/`.panel-sub`、`kbd` |
| `444-773` | 左栏：`.chat` / `.chat-head` / 品牌心形（含 3 个 keyframes）/ `.thread` / `.fold-btn` / `.stamp` / `.msg`/`.bub` / `.ctx-pill` / `.uit` 汇总表 / `.composer` / `.prompt-chip` |
| `775-942` | 右栏骨架：`.ledger` / `.tabs`/`.tab`/`.tab-cnt` / `.stages`/`.stage`/`.stage-bar` / `.date-nav` / `.history-banner` / `.pane`/`.pane-stack` |
| `944-1079` | 新闻区（`.news-toolbar`/`.news-filter-btn`/`.news-item` 全族）+ `.alert-banner` |
| `1081-1317` | 区块头 `.sec`/`.tog-btn`、行动行 `.row` 全族、`.sub-toggle`、`.crow`、简报卡、`.hist-list`、`.insight` |
| `1319-1527` | Work/Task 专用：`.item-btn`、`.prog-*`、`.tbl`/`.inline-check`/`.task-row-btn`、`.det-card`/`.det-top`/`.det-title`/`.det-meta`/`.conds`/`.cond-btn`/`.kv`/`.quote` |
| `1529-1624` | 悄悄话 `.wh`/`.ev-list`/`.wh-result`、`.rule-list`、`.empty-state` |
| `1626-1707` | dialog 通用（`dialog.claude-dialog` 及 `--wide`、`.dlg-shell`/`.dlg-head`/`.dlg-body`/`.dlg-foot`）+ `.cfg-row` + `.switch` |
| `1709-1923` | 日历弹窗全族（`.cal-layout`/`.cal-main`/`.cal-toolbar`/`.cal-legend`/`.cal-weekdays`/`.cal-grid`/`.cal-cell`/`.cal-num`/`.cal-pill`/`.cal-inspector`…） |
| `1925-1984` | Cmd+K 面板（`.cmd-input-wrap`/`.cmd-list`/`.cmd-item`…） |
| `1986-1999` | `.toast` |
| `2001-2043` | 响应式：960 + 639（**无 375**） |
| `2044-2072` | 23 个 `<symbol>` 图标（统一 1.5px 描边、`fill:none`、`round` 端点：mail/cal/check/list/ticket/doc/clock/gear/plus/send/back/warn/chev/chev-r/chev-l/spark/goal/refresh/close/ext/search/msg/news） |
| `2074-2113` | `.app-shell` → `.mobile-bar`（含移动版品牌心形 SVG） |
| `2115-2280` | 左栏 DOM：chat-head / thread（4 组对话 + 汇总卡 + 5 个胶囊）/ composer |
| `2282-2608` | 右栏 DOM：tabs（4 tab + 个人助手）/ stages（Today `2302-2433`、Work `2436-2497`、Task `2500-2544`、Whisper `2547-2606`） |
| `2612-2725` | 4 个 `<dialog>`：calendar / cmd / settings / preview |
| `2727` | toast 容器 |
| `2729-3098` | `<script>` 起 → `TODAY_ISO` → `dayArchive`（15 个日期键） |
| `3100-3416` | `state`（19 个标量/引用 + 7 个集合：dailyNews / channels / goals / tickets / tasks / whispers / recentWhispers） |
| `3418-3483` | `olderExchanges`（12 条历史消息）+ `previews`（5 条预览注册表） |
| `3485-3556` | 工具函数：`$`/`$$`、`showToast`、`nowHM`、`formatDateCN`、`shiftISO`、`el`、`svgIcon`、`prefillComposer` |
| `3558-3730` | dialog 管理：`openDialog`/`closeDialog`/backdrop+Esc/全局事件委托/`findNewsById`/`openPreview` |
| `3732-3780` | tab 切换、移动端 pane、折叠按钮 |
| `3782-3970` | 日历：`getDaySummaryObject`/`renderCalendarModal`/`renderCalendarInspector`/`selectTodayDate` + 三个日期按钮绑定 |
| `3972-4528` | Today：`renderSixChannels`/`renderTodayStage`/`renderTodayNews`/`buildNewsItemNode`/3 个写死渲染函数/2 个档案渲染函数/`runWithLoading` + 三个顶栏按钮 |
| `4530-4739` | Work：`renderWork`/`openWorkDetail`/`renderWorkDetail` + 筛选与刷新 |
| `4741-4945` | Task：`renderTasks`/`openTaskDetail`/`renderTaskDetail` + 排序/只看我/重置/刷新 |
| `4947-5086` | Whisper：`renderWhispers`/`acceptWhisper`/`permIgnoreWhisper` + 刷新 |
| `5088-5163` | 设置：`renderSettings`/`fixTimezoneAndScan`/`toggleDarkMode` + 三个按钮 |
| `5165-5294` | Cmd+K：`getCmdItems`/`renderCmdPalette`/`updateCmdActive` + 键盘路由 |
| `5296-5491` | 聊天：`syncChatHeadLayout`/`autoResizeSay`/`buildReply`/`sendMessage` + 四个入口绑定 |
| `5493-5499` | 初始化：`renderTodayStage()` / `renderWork()` / `renderTasks()` / `renderWhispers()` / 滚到底 |

---

## 9. 供后续任务直接使用的三条结论

1. **要复用的骨架**：`app-shell → desk(1fr 1fr) → chat(3 行 grid) / ledger(2 行 grid) → stages → stage(stage-bar + pane)`，加上 `@layer` primitives 与 token 块，这套是**可以整体搬到真实宿主**的（不含任何数据）。它最大的价值是"内滚动、无 sticky、50/50 双栏"这个决定，以及 960 断点下"单栏 + segmented 切 pane"的降级方案。
2. **要重写的数据层**：Today 的 5 个区块需要重新决定"哪些真的来自 `daily/{date}.json`、哪些来自 `today/{date}.json` 的 cards、哪些来自 `user-insight.json`"。原型给出的 `dayArchive` 形状（一份含 events/needs/news/brief 的日期档案）**在宿主里不存在**，宿主是把这些拆到 3–4 个文件的。Work / Task / Whisper 三个 stage 的字段是原型自造，需要对齐到真实工单/悄悄话 API 后再回填。
3. **必须补的状态**：stage 级 loading（现在完全没有）、数据源失败态（现在只在配置弹窗里有）、Whisper 空列表兜底、以及"今天"这个日期的真实来源（现在写死 `2026-11-25`，日期比较全是字符串比较）。
