# 清单核对：日历 / 全局工具 / 配置（REQ-034～043 + CAL-01～08）

> **口径**：`原型` 指 `.artifacts/dsh-home/attachments/v1/files/28/28c01433…/index.html`（5502 行）；`client.js` 指 `plugins/dsh-daily/client.js`（实测 **4881** 行，任务书写的 4563 已过期）；`connectors` 指 `plugins/dsh-connectors/`。
> **清单原文不在仓库**：`docs/` 下搜不到 `REQ-0xx`/`CAL-0x` 任一编号，故「清单断言」列取自 task-14 的转述；转述与原文若有出入，以原文为准。
> 本次只读：读文件、`Select-String`、`Get-Content`；未改代码、未跑测试、未重启。

## 结论先行

- **18 项里：已有 1、部分 5、没有 12。** 已有的是 REQ-043（OAuth 在 connectors，不在 daily）；部分的是 REQ-036 / 039 / 041 / 042 与 CAL-08；其余 12 项现状一片空白。
- **日历整块为零**：`client.js` 全文 `dialog` / `showModal` **0 命中**、`keydown|metaKey|ctrlKey` 仅 1 处（输入框 Enter 发送，2409-2413）、`data-ds-dark-theme|prefers-color-scheme` **0 命中**。原型那四个 dialog（月历 / Cmd+K / 六路配置 / 上下文预览）在本仓库一个也没有。
- **三处最可能踩坑的判断**：①「六路」名单清单写错了（写的是原型那六路，实现是另一套六路）；②「锁死单月」是原型的病，不是后端的病（`/today?date=` 接任意日期）；③OAuth 不是「待确认」，而是「已建成、缺引导」。
- **最大的结构性缺口不在条目里**：现状**没有浮层基座**（无 dialog、无 backdrop、无抽屉遮罩），追溯面板是页面内嵌。任何月历 / 搜索 / 预览都要先造这一层。

| 类别 | 已有 | 部分 | 没有 |
| --- | --- | --- | --- |
| REQ-034～043（10 项） | 1（043） | 4（036 / 039 / 041 / 042） | 5（034 / 035 / 037 / 038 / 040） |
| CAL-01～08（8 项） | 0 | 1（08） | 7 |
| 合计 18 | 1 | 5 | 12 |

---

## 表一：REQ-034～043

| REQ | 清单断言（转述） | 原型实况 | 现状覆盖 | 结论与缺口 |
| --- | --- | --- | --- | --- |
| **REQ-034** 类 Google Calendar 双栏月视图弹窗 | 「原型已有」：`<dialog>` 内 6×7 网格 + 右侧 Inspector | **完整**。`<dialog id="dlg-calendar">` 2613-2642；`.cal-layout` 双列 `1.55fr / minmax(260px,1fr)`（CSS 1710-1715）；42 格手算（3812-3823）；三行结构 = 工具栏 2626-2633 / 星期行 2634-2636 / 网格 2637 → Inspector 2639 | **没有**。`client.js` 无任何 dialog/浮层（`dialog\|showModal` 0 命中）；右栏仍是 Today / 工作 / 任务 / 悄悄话四页；无 `.cal-*` 样式 | 全缺，且**无可复用基座**。要做月历先造弹窗层；直接照原型 CSS 搬（1710-1923）是最省的一条路 |
| **REQ-035** 选中日期 Inspector 概括 + 一键切日 | 「原型已有」 | **完整**。徽标三态「今天·实时台账 / 未来排期 / 历史简报已归档」3893-3894；概括 3904-3907；事件列表 3909-3926；简报引文 3928-3933；底部按钮文案随日切换「回到当前实时 Today 视图 / 切到 X 月 X 日台账视图」3935-3946 | **没有**。Today 头部只有三个动作按钮（梳理一次 / 生成简报 / 刷新，2478-2500），页面无「选中某日」概念，`state` 里没有 selectedDate | 缺。Inspector 是月历的附属品，随 REQ-034 一起做；「一键切日」的落点（Today 提升到某日）现在也不存在（见 CAL-08） |
| **REQ-036** 跨月翻页 + 任意年月日选择器 | 「原型锁死单月」；要补跨月翻页与年月日选择器 | **断言成立**。`TODAY_ISO='2026-11-25'` 2732；月标题写死「2026 年 11 月」2627（连 `aria-label` 也是 2637）；42 格硬编码 2026-10-26…2026-12-06（3813-3822）；切日边界 `iso<'2026-11-01' \|\| iso>'2026-11-30'` 直接 toast 拒绝 3956-3959；前/后日按钮到 11-01/11-30 即 `disabled` 3993-3994。工具栏里没有月份/年份控件（2626-2633 只有标题 + 图例） | **部分**。后端 `/today?date=` 接受任意 `YYYY-MM-DD`（index.js:394-396，正则 64；`readCards` 只按日期拼文件名 263-268）；前端只传 `todayKey()`（client.js:4610、4741） | **缺的是前端选择器与翻页，不是后端能力。** 清单若把「锁死」算到后端，是误判；反过来，后端已经能任意日期取数，这是白捡的（见「漏掉」§2） |
| **REQ-037** 事件下钻 + 图例筛选 + 键盘导航 | 「原型已有」三项 | **半成品（只有图例，且不可点）**。图例三项 2628-2632（关键日程/待决/已生成简报）纯说明；事件在 Inspector 里是 `<time>`+`<span>` 3916-3921，无 click、无 href；键盘：格是 `<button>`（3864）可 Tab，但全文 keydown 只有 tab 条 3759、Cmd 输入 5271、全局 5287、输入框 5472 —— 日历网格**没有**方向键/roving tabindex | **没有**（连日历都没有） | 三项全缺。「图例筛选」在原型里也只是图例，不是筛选器；照原型做等于照搬一个不可点的假控件 |
| **REQ-038** 全局检索 `⌘K` / `Ctrl+K` | 「原型已有」 | **完整**。`#dlg-cmd` 2645-2662（`role=listbox` 2657、kbd 提示 2658-2659）；全局组合键 `(metaKey\|\|ctrlKey)&&key==='k'` 5287-5294（开着则反向关）；条目四类命令 + 任务/目标/工单/悄悄话/新闻/日档 5169-5227；纯子串匹配 5232；上下键循环 + `scrollIntoView` 5260-5285；空态文案 5238 | **没有**。`client.js` 唯一键盘处理是输入框 Enter 发送（2409-2413）；无检索入口、无条目索引 | 缺。与 REQ-034 同属「浮层 + 键盘」这一层，一起做比分开做省一半 |
| **REQ-039** 六路数据源管理 + 异常自愈（重连扫描） | 「原型已有」；清单六路 = **Gmail / Calendar / TODOLIST / 工单 / 提案 / 定时** | **完整（演示态）**。`#dlg-settings` 2665-2707；六路数据来自 `state.channels` 3188-3195（gmail / cal / todo / ticket / proposal / cron）；每路标题 + 状态徽标（异常 / 已读 N / 已暂停）+ 描述 + switch 5100-5119；顶部时区告警条 +「重连并扫描」2674-2679 → `fixTimezoneAndScan` 5128-5144；底部「立刻扫一次」2703 → 5146-5153 | **部分**。实现六路 = `todolist/tickets/proposals/schedules/todos/goals`（job.js:24、33-39；README 51-60；`daily/config.json` 实键一致）；面板六个 checkbox + 说明「六路都只读…关掉哪一路」client.js:3095-3106 / `PANEL_SOURCES` 2668-2675；每路失败进 `warnings`（job.js:461-465）→ 前端一句「有 N 个源没读到」（2534-2537）；恢复只有「立即扫描一次」（3022）；连续失败 N 次自动暂停且**不重试**（README 67，`paused` 语义） | **名单不符**（详见「说错」§1）。缺逐源状态徽标、缺「重连」这类逐源自愈动作、缺「读了多少条」。Gmail/Calendar 在实现里走 `briefing-worker` → 产物 `workerAttention`，与这六个开关**不同源**（job.js:432-434 把两者合并展示） |
| **REQ-040** 通用上下文预览弹窗（邮件/日程/新闻/洞察统一壳） | 「原型已有」 | **完整**。`#dlg-preview` 2710-2725；四种 block（meta/quote/bullets/note）3698-3716；静态注册表 3442-3483（含 `review-cal`、三则 insight）；新闻动态 key `news-item:<id>` 3660-3691（命中未读时顺手标已读 3665-3669）；底部行动作 3719-3722 | **没有统一壳**。只有页面内嵌的追溯面板（`.dl-trace*` CSS 545-558，非浮层、无遮罩）；邮件/日程/新闻一律外链（`link` 2532，仅 https） | 缺。现状是「点开就跳站外」，没有「预览一眼再决定」的中间态 |
| **REQ-041** 暗色 + `≤960` 单栏（对话/台账分段器）+ `≤639` | 「原型已有」 | **完整**。暗色 `[data-mode="dark"]` 167-168 + 设置开关 2694-2697 / `toggleDarkMode` 5155-5163；960：`.mobile-bar` 244-252 → `display:flex` 2004、`.desk` 单列 2005、**`data-mobile-pane` 二选一显示** 2006-2007、聊天头压缩 2009-2014、日历双列改单列 2022-2024；639：内边距 24→12、`<kbd>` 隐藏、`.row` 三列改两列、日历格 88→62px（2026-2043） | **部分（最接近"没有"的一项）**。暗色 **0 分支**（`data-ds-dark-theme\|prefers-color-scheme` 0 命中，宿主 `theme.css:198` 的暗色覆盖不到 `.dl`）；单栏在 **940px**（client.js:380，`.dl-app` 一列 + `.dl-ctx{min-height:420px}`），收紧在 **680px**（562-563）；**没有**对话/台账分段器（`.dl-app` 基础是 `1.5fr / 1fr` 两列，137），窄屏只是上下堆叠；`prefers-reduced-motion` 有（564） | 三段三样都不对：断点数值不同（940/680 vs 960/639）、分段器缺失、暗色零分支。暗色可只抄原型 167-199 一组变量，是三项里最便宜的 |
| **REQ-042** 任务与目标手动新建/编辑入口 | 「需要入口」（转述未标原型已有） | **没有**。全文唯一的「新建」是新建聊天 2156；任务/目标页只有筛选与勾选（`prototype-inventory` §6.3 亦列为未接后端按钮） | **部分，缺口在页面层**。后端齐：`/schedules` POST `upsert` 可建（dsh-assistant/index.js:315-335，325-331 专门给页面创建补主会话）；目标 `upsert` 走 dispatch（work/index.js:155）；模型工具 `assistant_schedule`（dispatch/tool.js:46）、`assistant_goal` 的 create/update（work/tool.js:60、74-75）。前端：任务页只有「改期 / 恢复」表单（client.js:3493-3525），动作枚举仅 resume（3382）与 upsert（3394，针对既有行）；目标页只有 pause/resume/advance/complete | 能建，但只能靠主会话说句话或改既有行；页面上没有「新建」按钮与表单。清单若写「后端已有」——**对**；若写「原型已有」——**错**，原型也没有 |
| **REQ-043** 数据源首次接入 OAuth 授权与本地配置引导 | 「待确认」 | **没有**（`#dlg-settings` 只有开关、时区条、主题开关；全文无「授权 / OAuth / 连接 Google」字样） | **已有，但在 connectors**。`POST /connect`（connectors/index.js:140）→ 本机回环 OAuth：随机 `state` + PKCE、`server.listen(0,'127.0.0.1')`、系统浏览器打开 consent、回调校验 state/code、userinfo 验 `email_verified`、refresh token 存宿主 credentials（google-connection.js:138-217，令牌换发 102-108）；面板有「连接并授权 Google」「请在系统浏览器中完成授权」「断开」「暂停/启用」「立即同步/检查今日忙闲」（connectors/client.js:563-598）；scope 只读 `gmail.readonly` + `calendar.freebusy`（google-assistant.js:3-6） | **不是待确认，是「已建成、缺引导」。** 缺三样：①daily 六路面板里没有「去连接 Gmail/Calendar」的入口；②仓库里没有 `google-client.json`（glob 0 命中），只能靠 `DIVA_GOOGLE_CLIENT_ID/SECRET`（connectors/index.js:47-49），缺一个即 `configured=false`、按钮禁用并提示「当前安装缺少 Google OAuth 桌面客户端配置」（client.js:571）；③没有「怎么申请桌面客户端」的步骤页（只有 README 一段） |

---

## 表二：CAL-01～08

| CAL | 规格 | 原型实况（含行号） | 现状覆盖（含行号） | 结论 |
| --- | --- | --- | --- | --- |
| **CAL-01** 日期导航（前 / 后 / 今天） | Today 页能前后翻日、回到今天 | **完整**。`#btn-prev-day`/`#btn-next-day`/`#btn-back-today` 3968-3970；`selectTodayDate` 3954-3966；日期标签 `#today-date-label` 3992；翻到头 `disabled` 3993-3994；非今天显示历史/未来横幅 3996-4003 | **没有**。Today 头部三个按钮全是动作（2478-2500），无日期控件；`todayKey()` 单值（4610），`fetchToday(todayKey())`（4741） | 前端缺；后端已支持任意日期（index.js:394-402），补的是纯前端 |
| **CAL-02** 月历双栏 | 左网格 + 右 Inspector 双栏 | **完整**。`<dialog class="claude-dialog--wide">` 2613；`.cal-layout` 1710-1715（1.55fr / minmax(260px,1fr)）；`.cal-main` 1716-1723（`border-right`）；≤960 变单列 2022-2024 | **没有** | 全缺 |
| **CAL-03** 年月导航 | 可翻月、跳任意年月日 | **没有**。工具栏只有写死标题 2627 + 图例 2628-2632；唯一的「跳」是「定位今天 11-25」2618 → 3949-3952 | **没有**。后端 `/today?date=` 任意日期（index.js:394-396）、`HISTORY_LIMIT=14`（54、286-304）可支撑，前端无控件 | 原型与现状都没有；这是清单真正的新增项，不是回归项 |
| **CAL-04** 日期格（今日高亮 / 简报绿点 / ≤2 胶囊 / +N） | 四件套 | **完整**。今日 → `.is-today` 3838 + `.cal-cell.is-today .cal-num` 背景 accent 1818-1821；简报绿点 `.cal-brief-mark`（6px 圆点 + `--success`，CSS 1822-1828；判定 `rec.briefMeta && iso<=TODAY`）3842-3844；胶囊 `events.slice(0,2)` 3848，四档 tone 3849-3852（CSS 1834-1861）；`+N 项 · {briefMeta}` 脚注 3857-3862；跨月 `is-out` 3813-3822 / 3827-3831 | **没有** | 全缺。四件套里唯一有真实数据支撑的是「+N」与绿点（`daily/<date>.json` 有 `attention`/`digestRanAt`），胶囊需要日历事件源——目前只有 `calendar.freebusy` 忙闲，没有事件标题与 tone（推断：做胶囊要新接口） |
| **CAL-05** 图例与键盘 | 三色图例 + 方向键导航日期格 | **半成品**。图例 2628-2632 三色齐（关键日程/待决/已生成简报），但纯展示、不可筛选；网格 `role="grid"` + `aria-label` 2637，格子是 `<button>` + `aria-selected` 3864-3869，但**无**方向键、无 roving tabindex（keydown 仅 3759 / 5271 / 5287 / 5472） | **没有** | 图例可照搬；键盘要自己设计（原型没做） |
| **CAL-06** Inspector | 选中日期的概括面板 | **完整**。3886-3947：徽标三态 3893-3894、日期 `--font-display` 22px 3900-3901、当日概括 3904-3907、事件（N）3909-3926、简报引文 3928-3933、主按钮 3935-3946 | **没有** | 全缺；与 REQ-035 同一件事 |
| **CAL-07** 事件下钻 | 点事件看到详情（邮件 / 工单 / 简报） | **没有**。Inspector 里事件就是 `<time>` + `<span>` 3916-3921，无 click；日历内唯一可交互是格子本身（3876-3879 只切 `calendarFocusDate`） | **没有**。现状的可下钻只有 Today 的 attention 外链（`link` 2532，`source.url` 仅 https）与追溯面板；没有「日历事件」这一对象 | 原型也没有——别把原型当基线，这是新增 |
| **CAL-08** 历史回溯联动 | 从日历切某日 → Today 提升到那天 | **完整**。3935-3946：按钮 → `selectTodayDate(data.iso)` → `closeDialog('dlg-calendar')` → `switchTab('today')`；Today 侧横幅 3996-4003 说清「正在回溯/预览」，`#group-news`/`#group-learn` 按是否为今天分别隐藏 4005-4006 | **部分（只有"读"，没有"联"）**。后端：`/today?date=` 任意日期 + `listHistory` 倒序 14 天（index.js:54、284-309、399-402）；前端：历史被拍成一条 divider + 卡片（`todaySpec` 4314-4317、`daySection` 4296-4310），**不可点、不能提升为当天视图**，也没有「回到今天」 | 历史读得到，联不动。它同时是 CAL-08 与 REQ-035 的缺口 |

---

## 清单说错的地方

**1. 「六路」名单错了：清单写的是原型那六路，实现是另一套六路。**
清单（转述）= Gmail / Calendar / TODOLIST / 工单 / 提案 / 定时 —— 这**恰好是原型** `state.channels` 3189-3194 的六条，一个字不差。实现的六路是 `todolist / tickets / proposals / schedules / todos / goals`（job.js:24 `SOURCE_TYPES`、33-39 默认值；README 51-60 六路表；`.artifacts/dsh-home/daily/config.json` 的 `attention.sources` 实键）。差别有三处：①Gmail / Calendar **不在**六路里，而在 connectors（授权/同步）→ `briefing-worker.js`（46-70 读 Gmail 与忙闲）→ 产物 `workerAttention`，再由 `readBrief` 与六路 `attention` **合并**展示（job.js:432-434）；②`todos`（会话待办）与 `goals`（会话目标，**默认关**，config.json）是清单完全没有的两路；③清单的「定时」在原型里指的是「时区服务（tz-daemon）+ 定时扫描」这枚告警（2677、3194），实现里对应两样不同的东西：`schedules` 源（`storages/schedule.json` 里 24h 内到期的项）与 `job.js` 的定时 tick（由 `config.timeZone` 驱动，**没有可重连的时区服务**）。
→ **后果**：按清单去「管理六路」，会做出一个管不到 Gmail/Calendar 的面板；而这两路恰恰是唯一有外链、唯一有原文可点的来源。

**2. 「锁死单月」是原型的病，不是后端的病。**
原型确实锁死：`TODAY_ISO` 2732、月标题 2627、42 格硬编码 3813-3822、切日 guard 3956-3959、按钮边界 3993-3994。但宿主 `GET /dsh-daily/api/today?date=` 接受任意 `YYYY-MM-DD`（index.js:394-396，正则 64），`listHistory` 按日期倒序取 14 天（54、286-309）。清单若据此判断「需要先改后端支持跨月」，会把一天的活写成三天的活。
→ 正确结论：**能力在，控件不在。**

**3. 断点数值与职责被张冠李戴（REQ-041）。**
原型是 `960` 与 `639` 两档（2002、2026），且「对话/台账二选一」的分段器挂在 **960**（`data-mobile-pane` 2006-2007 + `.mobile-bar` 2004），639 只是收紧内边距与三列改两列（2027-2042）。清单把「≤960 单栏（含分段器）」和「≤639」并列，读起来像是两档都各有职责；实现则是 `940`（client.js:380，一列堆叠、无分段器）与 `680`（562-563）。三方（清单 / 原型 / 实现）各说各话，谁也不等于谁。

**4. REQ-043 不是「待确认」——授权流程已建成，缺的是入口与说明。**
`/connect`（connectors/index.js:140）→ `google.start()`（google-connection.js:138-217）：PKCE + 随机 state + `127.0.0.1` 随机端口回调 + 系统浏览器 + userinfo 校验 + refresh token 进宿主 credentials；面板五个动作齐全（connectors/client.js:573-597）。真正的缺口是：daily 六路面板里没有任何一行能把人送到那里；仓库里没有 `google-client.json`（glob 0 命中），只能靠两个环境变量（connectors/index.js:47-49），缺一个 `configured=false`（client.js:571）。
→ 若清单把这条标「待确认」，等于要重做一个已经能用的流程。

**5. REQ-042 若标「原型已有」则不成立；REQ-037 的「图例筛选」原型也没有。**
原型全文唯一的「新建」是新建聊天（2156）；任务/目标区没有新建按钮或表单。图例（2628-2632）是说明性的一条静态图例，没有任何筛选语义；键盘导航在日历里根本不存在（keydown 只有 3759/5271/5287/5472 四处，都在别处）。
→ 这两处若按「原型已有」立项，验收时会对着一份不存在的对标物返工。

---

## 清单漏掉但现状已有

**1. 宿主侧一整套路由守卫（清单没有一个字，但它决定了每个新接口怎么写）。**
daily：只认本机 host（index.js:380）、非 GET 强制同源（381）、`connection.requestRejection`（383-387）、`DSH_HOME` 缺失回 503（389-390）。connectors 同构：host 正则 110-112、同源 118-120、会话校验 113-116。新增 `/calendar`、`/day`、`/search` 这类路由必须逐条接上，否则是裸奔的本地接口。

**2. 任意日期读取与 14 天历史回读，后端已经给了。**
`/today?date=`（index.js:394-402）任意 `YYYY-MM-DD`；`HISTORY_LIMIT=14`（54、286-304）；产物按 `retentionDays`（本机 `daily/config.json` = 30，README 44）只清 `daily/` 过期文件。这意味着 CAL-01/03/08 是**纯前端工程**，不需要新接口。

**3. 配置写入是「校验 → 报问题 → 才落盘」，不是静默丢写。**
`normalizeConfig` 逐字段校验，非法值进 `problems` 并回落默认（job.js:111-119 为 sources 一段；PUT 越界回 400 + `problems`，README 76-79）。清单没有这条，但任何新增配置项都应沿用同一套，否则面板会「保存成功、值没生效」。

**4. 六路失败是「降级 + 明说」，不是假数据。**
每路读不到各进一条 `warnings`（job.js:461-465，README 53-60 逐路定义），前端一句话交给用户（client.js:2534-2537）；连续失败 N 次自动 `paused` 且定时 tick 只回 `skipped:'paused'`、**不重试**（README 64-69）。这是 REQ-039「异常自愈」的真实基线——现状能诊断、不会自愈。

**5. `workerAttention` 让「需要注意」实际有 8 类来源，而面板只有 6 个开关。**
`readBrief` 把 `workerAttention`（Gmail/Calendar，briefing-worker 产出）排在六路 `attention` 前面合并，再截 40 条（job.js:432-434）。真实产物佐证：`daily/2026-11-25.json` 的 `attention` 5 条全是 `todolist`，`workerAttention` 6 条全是 `gmail`；`2026-11-26.json` 的 `attention` 5 条全 `todolist`、`warnings:[]`。**清单没写这条合并，任何「六路开关」设计都会漏掉 Gmail/Calendar 的可见性控制。**

**6. 现状数据是「真但稀疏」，删掉的东西不该再加回来。**
`today/2026-11-26.json` 不存在（今天只有空态一句，client.js:4279、4316）；`assistant/schedules.json` 1 条（cancelled）、`goals.json` 1 条（paused）、`whispers.json` 11 条。历史上 2026-11-15 已删掉假任务/假筛选/假计数（`docs/logs/2026-11-daily/v0.6.1-remove-preset-pages/summary.md:15`；`current-inventory` §4.6）。清单若要补「演示态好看」，与本仓库既有纪律冲突（AGENTS.md「不含假数据」）。

**7. 邮件筛选这条链路清单没提，但它是「六路之外」的第七个配置面。**
`GET/POST /dsh-connectors/api/google/mail-filter`（connectors/index.js:121-135），daily 面板已接出「邮件筛选」卡（client.js:2724-2725、2749、2806）。它与六路 checkbox 并列存在但归属不同：一个管「扫什么」，一个管「收进来的邮件怎么筛」。新增「数据源配置」时别把它吞掉。

---

## 一句话收尾

原型给的是「四层弹窗 + 一套演示数据」，现状给的是「一页真数据 + 零浮层」。清单把两边的优点写成了一边，于是 18 项里 12 项「没有」——不是因为难，是因为**浮层、日历、键盘这三样在现状里一个基座都没有**；先把基座立起来，月历与 Cmd+K 才有一半以上是抄原型。
