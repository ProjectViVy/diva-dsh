# EPIC · 日常板块全量切换到母版 UI（v0.13.0）

> 状态：待批准。批准后**一次性做完**再重启，不再分批交付。
> 母版：`docs/design/diva-daily-ui/daily-workbench-v1.html`（只读，sha256 见该目录 README）。
> 蓝图：`docs/research/diva-daily-ui/dom-blueprint-shell.md`（外壳/对话/Today/对话框/sprite）、
> `dom-blueprint-pages.md`（工作/任务/悄悄话）。两份原文均机器逐字节校验过。

## 一次性完成的范围

**做完这些才算交付**：日常主面板的四页正文 + 对话框族 + 窄宽/深色 + 测试收口，全部按母版结构，
一次重启后真面板逐项验收通过。中间状态只有「测试绿」和「截图」，**不再有「半成品给你看一屏」**。

**明确不做**（母版有、我们没有数据源，一律显式「未接入」而不是造）：新闻抓取、工单列表、
任务后端、优先级提升、候选提案、跨源推理、OAuth 引导、手动新建表单、日历图例/筛选、
母版里的假预览弹窗内容与假对话。

---

## EPIC 分解

| Story | 内容 | 关键交付 |
| --- | --- | --- |
| S1 ✅ | 皮肤流水线 | `scope-css.mjs`（`--emit-client`/`--check`）、`SKIN_CSS` 内联、`APP_CSS` 胶水段 |
| S2 ✅ | 外壳 + 左栏 | `.app-shell`/`.mobile-bar`/`main.desk`/`section.chat`/`composer`/四页签 |
| S3 | Today 面板 | `.pane#today-pane` + 日期条 + `.history-banner` + 5 个 `.sec-group` |
| S4 | stage 机制 | 四个 `.stage[data-stage]` 预置 + `hidden` 互斥 + `aria-controls` 对齐 |
| S5 | 工作页 | `.pane` 下两个 `.pane-stack`（列表/详情），目标卡 + 推进 + 条件勾选 |
| S6 | 任务页 | `.tbl` 表格（行首勾选、行可点 + 内层按钮 stopPropagation） |
| S7 | 悄悄话 | `div.wh` 三态决策机 + `.ev-list` 依据（两级忽略保真） |
| S8 | 对话框族 | 追溯抽屉 / 月历（`/days`）/ ⌘K / 个人助手，全部 `.claude-dialog` |
| S9 | 窄宽 + 深色 | `segmented` 单栏（已做）+ 深色 token 核对 + ≤640 排版 |
| S10 | 测试收口 | 断言迁 `data-dl` 钩子 + 4 条守护测试 + 变更清单 |
| S11 | 验证 + 交付 | 一次重启 + 真面板 10 项 + 截图 + 日志四件套 |

S1/S2 已完成且已跑绿（113 过 / 0 失败 / 4 跳过），本轮基线从 S3 开始。

---

## S3 · Today 面板（最重的一块）

**范围**：`TodayView` 整个重写；`DailyPage` 传参不变。

**结构**（按蓝图 C-1/C-2/C-3）：

- 容器：`.pane#today-pane` > `.pane-stack`
- 非今日：`.history-banner`（文案「正在回溯历史台账」+ `btn btn--ivory btn--compact` 回到今天）
- 失败：**不用 `alert-banner`**（母版 Today 里没有）。用 `.panel` 内一行 `.row--lead` + `.badge--danger`
  写原因，并列 `btn btn--secondary btn--compact`「重新读一次」；**不出现**空态句。
- 五个 `.sec-group`（顺序固定）：
  1. `#group-need` 需要注意 —— `.row--lead`（首条）+ `.crow`（其余），计数 `3 条 · 2 要人 · 1 留意`
  2. `#group-next` 接下来 48 小时 —— `.crow` 行
  3. `#group-brief` 她的简报 —— 时间线 `ul.tl > li`
  4. `#group-news` 每日新闻 —— `article.news-item`；无数据源 → 区块保留、`.sec-count` 写「未接入」
  5. `#group-learn` 想了解 —— `.insight`（`insight-link` + `p` + `insight-why`）；无洞察源 → 「未接入」
- 每个 `.sec` 内：`h2` + `.sec-count` + `.sec-end` 里的 `tog-btn`（`aria-controls` 指向 `.panel` id），
  折叠记忆沿用 `dl.day.collapse.<id>`。
- 三个动作按钮（梳理一次 / 生成简报 / 刷新）放进 `.sec-end` 或页头 `.pane` 顶行，按母版 `.btn--primary`
  与 `.btn--secondary` 的层级；**不加母版没有的按钮**。
- 「问 Diva」保留为 `deliverUiPick`，挂在 `.sec-end` 的 `btn--ghost btn--compact`。

**数据映射**（全部来自现有 `/today`，零后端改动）：

| DOM | 数据 |
| --- | --- |
| `.sec-count`（need） | `brief.attention` 条数、要人/留意分项 |
| `.row--lead` / `.crow` | `attentionNodes(item)` → 标题 + 依据 + `.badge--danger`（要人）/`badge--warn`（留意） |
| `.crow`（next） | 48h 窗口内到期项（`/state` 已有） |
| `ul.tl > li` | `brief.digest` |
| `.sec-count`（brief） | 上次梳理时间 |

**DOD**：非今日显示 `.history-banner` 且四区只读；失败态可重试且不冒充空态；各区计数与真实条数一致；
折叠状态刷新后保持；`node --test tests/daily-client.test.mjs` 中对 Today 的断言改到 `data-dl` 钩子后全绿。

---

## S4 · stage 机制

**范围**：`DailyPage` 渲染层。四个 `<section class="stage" data-stage="today|work|task|whisper">` 全部预置，
`hidden` 属性互斥；`.tab[data-tab]` 与 `data-stage` 同键；补 `aria-controls`/`id`。

**为什么现在做**：S5/S6 的详情是同一 page 内的第二个 `.pane-stack`，靠 `hidden` 互斥；机制不先统一会各写一套。

**DOD**：四页签切换不重建组件（输入框内容、滚动位置保留）；追溯面板压上来时原页 `hidden`；
`byHook('stage')` 恒为 4。

---

## S5 · 工作页

**范围**：`WorkView` + `renderGoalItem` / `renderGoalDetail` 的呈现层。

- `.pane#work-pane` > `.pane-stack#work-list-view`（列表）/ `.pane-stack#work-detail-view`（`hidden`）
- 列表：`.panel` + `.crow`（目标标题、`.crow-meta` 状态/到期/归属、进度条、`G-8 ›`）
- 详情：`.det-sec-title` + `.rule-list`（条件勾选）+ 现有动作（推进/暂停/恢复/完成）
- 工单区：保留「未接入」占位（母版有、我们没有 `/tasks`）

**DOD**：目标详情里勾选条件 → 推进 → 列表状态同步；暂停/恢复/完成的幂等键行为不变；返回列表用返回键。

---

## S6 · 任务页

**范围**：`TasksView` 从行卡片改 `.tbl` 表格。

- `.tbl-wrap` > `.tbl`；`thead` 标题/状态/到期/归属；行首 `.tbl-check-col` + `.inline-check`
- **双层点击**：`<tr>` 可点（打开详情），内层按钮 `stopPropagation`
- 行内动作：改期（upsert）、暂停、恢复、取消；筛选「只看未完成」+ 排序按到期
- 详情：`.pane-stack#task-detail-view`（`hidden`），`ticketId` 非空时才给「去工作页」按钮

**DOD**：勾选完成不改行数；点行开详情、点按钮只触发按钮；改期真实写回；空表给一句真话。

---

## S7 · 悄悄话

**范围**：`WhisperView` → `div.wh` 列表单元（**不是** `.crow`）。

- 每项：`.wh-top`（`h3` + 类型）+ `p`（正文）+ `.ev-list`（依据：`.ev-item > span.k + span.v`）+ `.wh-act`
- 三态：未决（接受/忽略）→ 软忽略（撤销/确认永久忽略）→ 已决（仅 `.wh-result`，`data-tone` warn/mute）
- 页签计数 `.tab-cnt` 用真实未决条数，0 时隐藏

**DOD**：两级忽略各走一次真实请求；忽略后计数减一；依据区字段名不翻译、原样呈现。

---

## S8 · 对话框族

四个 `.claude-dialog` + `.dlg-shell/head/body/foot`：

1. **追溯抽屉**：`TracePanel` 从内联面板改成对话框；五键（复制要点/标记看过/转任务/转目标/关闭）行为不变
2. **月历**：`cal-*` 42 格 + `data-cal-iso`；`GET /days?month=` 真数据；跨月、点选切日、回到今天；
   `/days` 不可用时降级成「历史翻阅」列表
3. **⌘K**：`cmd-*` 面板，键盘 ↑↓/Enter/Esc；只跳已有实体，不新增数据
4. **个人助手**：`AssistantPage` 换 `.panel`/`.sec` 结构，邮件筛选表单逻辑不动

**DOD**：四者都能 Esc 关、焦点回原处；月历 42 格与真实天数一致；⌘K 在假宿主（无 `addEventListener`）不报错。

---

## S9 · 窄宽 + 深色

- `segmented` 单栏切换已做；补 ≤640 时 `.sec` 计数换行、`.tbl` 横向滚动、对话框全宽
- 深色：`body[data-ds-dark-theme] .dl` 皮肤块已在 `SKIN_CSS` 里；逐页核对没有白块、没有低对比
- 断点按容器宽度（`.dl` 上 `container-type: inline-size`），不按视口

**DOD**：1440/1280/900/680 × 亮/暗八张截图，无横向溢出、无白块。

---

## S10 · 测试收口

- 结构断言全部改认 `data-dl` 钩子（`byHook`），只对纯函数与行为保留原有断言
- 四条守护：① `--check` 皮肤一致 ② `APP_CSS` 每条选择器以 `.dl` 开头 ③ 母版 sha256 未变
  ④ 六类钩子（table-row / goal-row / whisper / sec / stage / dialog）在渲染后都存在
- 变更清单：每一处从「类名全等」改成「钩子/类成员」的断言，在交付日志里逐条写原因

**DOD**：`node --test tests/daily-client.test.mjs` 全绿；用例数与断言总数记录在 `verification.md`。

---

## S11 · 验证 + 交付（一次性收尾）

1. `node --check plugins/dsh-daily/client.js`
2. `node docs/design/diva-daily-ui/scope-css.mjs --check`
3. `node --test tests/daily-client.test.mjs`（记录数字）
4. `npm test`（记录基线，不宣称全绿）
5. **一次** `npm run stop && npm start`，然后真面板 10 项：
   双栏骨架｜页签与计数｜日期条翻日 + 回到今天｜三区可读（need/next/brief）｜任务表格 + 行内改期｜
   目标详情勾选推进｜悄悄话两步忽略｜追溯对话框五键｜⌘K 键盘走通｜680 单栏 + 深色
6. `GET /dsh-api/dsh-daily/days?month=2026-11` 真请求校验（重启后才活）
7. 截图 1440/1280/900/680 亮 + 1440/680 暗，与母版同区域并排图各一张
8. `docs/logs/2026-11-daily/v0.13.0-ui-full-switch/` 四件套 + `TODOLIST.md` 收尾

**DOD**：以上 8 条全过；任何一条不过，状态记 `blocked` 并写清卡在哪一步，不写「应该没问题」。

---

## 执行纪律

- **单写者**：`client.js` 与 `tests/daily-client.test.mjs` 只有主线写；子代理只写 `docs/**`、截图。
- **不留死代码**：每换掉一个组件，旧的函数与对应 `APP_CSS` 规则同批删除（S3–S8 各删一次）。
- **测试每个 Story 结束都绿**：允许一个 Story 内先红后绿，但不允许跨 Story 累积红。
- **回滚**：`git checkout -- plugins/dsh-daily/client.js tests/daily-client.test.mjs`；皮肤可重生成，无数据迁移。
- **风险**：宿主全局类名撞车（`.btn`/`.tab`/`.panel`）→ 皮肤以 `.dl` 前缀压制，S9 抽查计算样式；
  母版 16px 正文在 1.5:1 面板里偏大 → 只在必要时单点缩两个衬线标题，并记日志。

## 工作量

S3 ≈ 一轮；S4+S5 ≈ 一轮；S6+S7 ≈ 一轮；S8 ≈ 一轮；S9+S10+S11 ≈ 一轮。每轮结束时测试绿、有截图，
但**只有最后才重启**；中间不给你看半成品。
