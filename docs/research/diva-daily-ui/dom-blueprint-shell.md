# 外壳 + 对话 + Today + 对话框族 + 图标 sprite · DOM 蓝本

- 源文件（只读，未修改）：[daily-workbench-v1.html](../../design/diva-daily-ui/daily-workbench-v1.html)，5502 行
- 本文只覆盖 5 块：A 外壳、B 左栏对话、C Today 面板、D 对话框族、E 图标 sprite。Work / Task / Whisper 三个 stage 的内部只做「外壳如何装页」的描述，不展开。
- 只写结构与数据落点，不复述 CSS；样式由另一支脚本移植。所有行号对应当前源文件。

---

## A. 外壳

### A-1 母版原文 · `body` 起点 → `.mobile-bar`（2046、2048-2072、2074-2113）

`<body>` 本身无属性（2046）。它下面顺序固定为三件东西：`svg.sprite`（2048-2072，见 E）、`div.app-shell`（2074-2610）、4 个 `<dialog>` + `div.toast`（2612-2727），`</body>` 在 5501。

```html
<!-- 2074-2079 -->
<div class="app-shell">
  <!-- Narrow-viewport switcher -->
  <header class="mobile-bar">
    <span class="brand-wrap">
      <span class="brand-heart-box" aria-hidden="true">
        <svg class="brand-heart" viewBox="0 0 32 32" fill="none">
```

> 省略 2080-2102：心形 SVG 内部（`<defs>` 里 `dh-m-body` / `dh-m-rim` / `dh-m-shine` 三个渐变的 stop 列表 + 5 条 path/ellipse 造型）。这是可整体照搬的静态品牌资产，不含结构信息。

```html
<!-- 2103-2113 -->
      </span>
      <span class="brand-mark">diva<span class="brand-mark-dot">.</span></span>
    </span>
    <div class="segmented" role="group" aria-label="视图切换">
      <button type="button" data-mobile-switch="chat" aria-pressed="true">对话</button>
      <button type="button" data-mobile-switch="ledger" aria-pressed="false">台账</button>
    </div>
    <button class="btn btn--secondary btn--compact" type="button" data-open-settings aria-label="打开个人助手配置">
      <svg class="od-icon" style="--od-icon-size:14px"><use href="#i-gear"/></svg>
    </button>
  </header>
```

### A-2 母版原文 · `main.desk` / `section.chat` / `header.chat-head`（2115-2161）

```html
<!-- 2115-2118 -->
  <main class="desk" id="desk" data-mobile-pane="chat">
    <!-- ── Left 50%: Conversation ─────────────────────────────── -->
    <section class="chat" aria-label="和 Diva 对话">
      <header class="chat-head">
```

> 省略 2119-2147：第二个心形 SVG，与 2077-2105 完全同构，只有渐变 id 前缀由 `dh-m-*` 换成 `dh-d-*`（避免同页 id 冲突）。照搬时保留「每个实例一套唯一渐变 id」这个做法。

```html
<!-- 2148-2161 -->
        <span class="brand-sub">日常助手</span>
        <div class="chat-head-end">
          <span class="badge badge--ok" id="state" role="status">在线</span>
          <button class="btn btn--secondary btn--compact" type="button" id="btn-cmd-open" title="全局检索与快速跳转 (Ctrl/⌘ + K)">
            <svg class="od-icon" style="--od-icon-size:13px"><use href="#i-search"/></svg>
            <span>检索</span>
            <kbd>⌘K</kbd>
          </button>
          <button class="btn btn--secondary btn--compact" type="button" id="btn-new-chat" title="开启新一轮对话">
            <svg class="od-icon" style="--od-icon-size:13px"><use href="#i-plus"/></svg>
            <span>新建聊天</span>
          </button>
        </div>
      </header>
```

### A-3 母版原文 · `section.ledger` / `.tabs` / `.stages` / `.stage` 开头（2283-2338）

```html
<!-- 2283-2338 -->
    <section class="ledger" aria-label="助手台账">
      <div class="tabs" role="tablist" aria-label="台账视图">
        <button class="tab" type="button" role="tab" aria-selected="true" data-tab="today">Today</button>
        <button class="tab" type="button" role="tab" aria-selected="false" data-tab="work">工作</button>
        <button class="tab" type="button" role="tab" aria-selected="false" data-tab="task">任务</button>
        <button class="tab" type="button" role="tab" aria-selected="false" data-tab="whisper">
          <span>悄悄话</span>
          <span class="tab-cnt" id="whisper-badge">3</span>
        </button>
        <div class="tabs-end">
          <button class="btn btn--secondary btn--compact" type="button" data-open-settings>
            <svg class="od-icon" style="--od-icon-size:14px"><use href="#i-gear"/></svg>
            <span>个人助手</span>
          </button>
        </div>
      </div>

      <div class="stages">
        <!-- ── Stage: Today ─────────────────────────────────── -->
        <section class="stage" data-stage="today">
          <div class="stage-bar">
            <div class="stage-meta">
              <div class="date-nav" role="group" aria-label="切换或浏览日程">
                <button class="date-step-btn" type="button" id="btn-prev-day" aria-label="前一天" title="前一天">
                  <svg class="od-icon" style="--od-icon-size:13px"><use href="#i-chev-l"/></svg>
                </button>
                <button class="date-picker-btn" type="button" id="btn-open-calendar" data-open-calendar title="打开 11 月日程总览">
                  <svg class="od-icon" style="--od-icon-size:13px"><use href="#i-cal"/></svg>
                  <span id="today-date-label">11 月 25 日 · 周三</span>
                  <svg class="od-icon" style="--od-icon-size:11px"><use href="#i-chev"/></svg>
                </button>
                <button class="date-step-btn" type="button" id="btn-next-day" aria-label="后一天" title="后一天">
                  <svg class="od-icon" style="--od-icon-size:13px"><use href="#i-chev-r"/></svg>
                </button>
              </div>
              <span id="today-source-summary">3 条需关注 · 4 条新闻</span>
              <span>·</span>
              <span id="today-last-run">上次梳理 21:14</span>
            </div>
            <div class="stage-actions">
              <button class="btn btn--primary btn--compact" type="button" id="btn-digest">
                <svg class="od-icon" style="--od-icon-size:13px"><use href="#i-spark"/></svg>
                <span>梳理一次</span>
              </button>
              <button class="btn btn--secondary btn--compact" type="button" id="btn-make-brief">
                <svg class="od-icon" style="--od-icon-size:13px"><use href="#i-doc"/></svg>
                <span>生成简报</span>
              </button>
              <button class="btn btn--ghost btn--compact" type="button" id="btn-refresh-today">
                <svg class="od-icon" style="--od-icon-size:13px"><use href="#i-refresh"/></svg>
                <span>刷新</span>
              </button>
            </div>
          </div>

          <div class="pane" id="today-pane">
            <div class="pane-stack">
```

### A-4 `.stage` 如何装各页

`.stages`（2300-2607）里是 4 个 `<section class="stage">`，每个 stage 与一个 `.tab[data-tab]` 一一对应，键名相同：

| 页 | data-stage / data-tab | 行号 | `.pane` | pane 内部 |
| --- | --- | --- | --- | --- |
| Today | `today` | 2302-2433 | `#today-pane` 2338 | 一个 `.pane-stack`（2339-2431）装 history-banner + 5 个 `.sec-group` |
| 工作 | `work` | 2436-2497 | `#work-pane` 2452 | 两个 pane-stack：`#work-list-view`(2453，可见) / `#work-detail-view`(2495，`hidden`) |
| 任务 | `task` | 2500-2544 | `#task-pane` 2517 | 两个 pane-stack：`#task-list-view`(2518) / `#task-detail-view`(2542，`hidden`) |
| 悄悄话 | `whisper` | 2547-2606 | 无 id 的 `.pane` 2562 | 一个 `.pane-stack` |

两条结构性规律，移植时必须保留：

1. **切换靠 `hidden` 属性，不靠重渲染**：`switchTab()`（3733-3742）先给所有 `.tab` 写 `aria-selected`，再 `s.hidden = s.dataset.stage !== tabId`。所以 4 个 stage 必须全部预先存在、非当前页带 `hidden`（DOM 里 work/task/whisper 就是 `hidden`）。
2. **列表 / 详情 = 同一 stage 内两个并列 `.pane-stack`**（work、task 有，today 除外），详情栈是空的，由 JS 渲染；不要另开 stage 或另开路由。
3. 窄屏用 `.segmented` 切左右两栏：`setMobilePane()`（3744-3750）只改 `#desk` 的 `data-mobile-pane` 与按钮 `aria-pressed`，DOM 不增删。

**Class 清单（只列名）**
`app-shell`、`mobile-bar`、`brand-wrap`、`brand-heart-box`、`brand-heart`、`brand-mark`、`brand-mark-dot`、`segmented`、`btn`、`btn--secondary`、`btn--compact`、`btn--primary`、`btn--ghost`、`od-icon`、`desk`、`chat`、`chat-head`、`brand-sub`、`chat-head-end`、`badge`、`badge--ok`、`ledger`、`tabs`、`tab`、`tab-cnt`、`tabs-end`、`stages`、`stage`、`stage-bar`、`stage-meta`、`stage-actions`、`pane`、`pane-stack`、`date-nav`、`date-step-btn`、`date-picker-btn`。

**属性契约（照搬）**
`aria-label`（`和 Diva 对话` / `助手台账` / `台账视图` / `视图切换` / `切换或浏览日程`）、`role="group|tablist|tab|status"`、`aria-selected`、`aria-pressed`、`aria-hidden="true"`（两个 brand-heart-box 与 sprite）、`data-mobile-pane`（`chat`/`ledger`）、`data-mobile-switch`、`data-tab`、`data-stage`、`data-open-settings`。

**结构 vs 假内容**

| 保留（骨架） | 丢弃（假内容） |
| --- | --- |
| `.app-shell > header.mobile-bar + main.desk` 的两段式 | — |
| `.brand-wrap > .brand-heart-box + .brand-mark` 三层嵌套、`.brand-mark-dot` 单独包 `.` | 字标文案 `diva.` 保留为品牌资产，不作数据 |
| 心形 SVG 双实例 + 各自唯一渐变 id | 渐变色值、path 属于资产，随资产走（不在这里判断） |
| `#desk[data-mobile-pane]` + `.segmented` 两个按钮 | — |
| `.tabs` 里 4 个 `.tab[data-tab]` + `.tabs-end` | `#whisper-badge` 的 `3`（写死的计数） |
| 每个 stage 的 `.stage-bar > .stage-meta + .stage-actions` | `在线`、`11 月 25 日 · 周三`、`3 条需关注 · 4 条新闻`、`上次梳理 21:14` |
| work/task 的 list-view + detail-view 双栈 | `工作 · 2 个目标 · 2 张工单`、`执行 1 次在跑`、`任务 · 5 条在列`、`2 条今天到期`、`悄悄话 · 3 条等你决定`、`永久忽略的 2 条不再提`（全是写死数字） |

**真数据该填在哪**

- `.stages` 不是重复单元；固定 4 个 stage。
- `.tab-cnt` 是唯一的计数槽：文本 = 待决悄悄话条数，为 0 时应由 JS 清空/隐藏（当前 DOM 无此逻辑，属新增判断）。
- 每个 `.stage-bar` 的「摘要 span」是计数/时间槽位（today 用 `#today-source-summary`、`#today-last-run`；其余三个 stage 用无 id 的 `<strong>` + `<span>`，移植时建议补稳定 id）。
- 真实业务数据一律不进 stage-bar，只进 `.pane > .pane-stack`。

---

## B. 左栏对话

### B-1 母版原文 · `.thread` / `.fold-btn` / `.msg` / `.msg--me` / `.bub` / `.msg-links` / `.ctx-pill`（2163-2188）

```html
<!-- 2163-2188 -->
      <div class="thread" id="thread">
        <div class="thread-inner" id="thread-inner">
          <button class="fold-btn" type="button" id="btn-older-msgs" aria-expanded="false">
            <svg class="od-icon" style="--od-icon-size:12px"><use href="#i-chev"/></svg>
            <span>展开更早的 12 条</span>
          </button>
          <div class="od-stack" id="older-msgs" hidden></div>

          <div class="od-stack" id="active-msgs">
            <div class="stamp"><span>20:56</span></div>
            <div class="msg msg--me">
              <div class="bub"><p>今晚 23:40 那次梳理别跑，时区还没修。</p></div>
            </div>
            <div class="msg">
              <div class="bub"><p>跑不了。定时这一路 21:14 那次就没读到，原因在本机的时区服务，不在你。修完再开，开了也是空跑。</p></div>
              <div class="msg-links">
                <button class="ctx-pill" type="button" data-jump-work="ticket:T-2417">
                  <svg class="od-icon" style="--od-icon-size:12px"><use href="#i-ticket"/></svg>
                  <span>定位工单 T-2417</span>
                </button>
                <button class="ctx-pill" type="button" data-open-settings>
                  <svg class="od-icon" style="--od-icon-size:12px"><use href="#i-gear"/></svg>
                  <span>检查时区服务</span>
                </button>
              </div>
            </div>
```

### B-2 母版原文 · `.bub--wide` 内嵌结果卡 + `.panel.chat-summary-card` + `table.uit`（2225-2257）

```html
<!-- 2225-2257 -->
            <div class="stamp"><span>21:14</span></div>
            <div class="msg">
              <div class="bub bub--wide">
                <p>三点要看。两条卡在 Verge 同一封邮件上，一条是今天到期的 TODOLIST。其余四条我压到「有空再看」。</p>
                <div class="panel chat-summary-card">
                  <div class="panel-header">
                    <span class="source-strip-title">今晚剩下 · 21:14</span>
                    <span class="badge badge--warn">2 条待决</span>
                  </div>
                  <table class="uit">
                    <thead><tr><th>事</th><th>卡在</th><th>到期</th></tr></thead>
                    <tbody>
                      <tr data-jump-task="task-1"><td>Verge 转发答复</td><td class="mut">法务口径</td><td>11-27</td></tr>
                      <tr data-jump-task="task-2"><td>评测会纪要</td><td class="mut">谁写</td><td>今天</td></tr>
                    </tbody>
                    <tfoot><tr><td colspan="3">这两件今晚不落定，明天 09:30 之后都要重讲一遍。</td></tr></tfoot>
                  </table>
                </div>
              </div>
              <div class="msg-links">
                <button class="ctx-pill" type="button" data-jump-tab="whisper">
                  <svg class="od-icon" style="--od-icon-size:12px"><use href="#i-spark"/></svg>
                  <span>处理 3 条悄悄话</span>
                </button>
                <button class="ctx-pill" type="button" data-open-calendar>
                  <svg class="od-icon" style="--od-icon-size:12px"><use href="#i-cal"/></svg>
                  <span>打开月度日程概览</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
```

### B-3 母版原文 · `.composer` / `.quick-prompts` / `.prompt-chip` / `.composer-box` / `.composer-hint`（2259-2279）

```html
<!-- 2259-2279 -->
      <div class="composer">
        <div class="composer-inner">
          <div class="quick-prompts" aria-label="快捷提问建议">
            <button class="prompt-chip" type="button" data-quick-ask="今天每日新闻里哪条和手头工作最相关？">今日新闻重点</button>
            <button class="prompt-chip" type="button" data-quick-ask="Verge 法务口径到了吗？">Verge 法务口径到了吗？</button>
            <button class="prompt-chip" type="button" data-quick-ask="梳理今晚真要人接的事">梳理今晚真要人接的事</button>
            <button class="prompt-chip" type="button" data-quick-ask="时区服务现在怎么修？">时区服务怎么修？</button>
          </div>
          <div class="composer-box">
            <textarea id="say" rows="1" placeholder="和她说点什么…" aria-label="向 Diva 发送消息"></textarea>
            <button class="btn btn--primary btn--compact" type="button" id="btn-send" aria-label="发送消息">
              <svg class="od-icon" style="--od-icon-size:14px"><use href="#i-send"/></svg>
              <span>发送</span>
            </button>
          </div>
          <div class="composer-hint">
            <span>左右双栏实时联动，点击对话胶囊可直接定位右侧详情</span>
            <span class="composer-shortcuts"><kbd>Enter</kbd> 发送 · <kbd>Shift+Enter</kbd> 换行 · <kbd>⌘K</kbd> 检索</span>
          </div>
        </div>
      </div>
```

**Class 清单（只列名）**
`chat`、`thread`、`thread-inner`、`fold-btn`、`od-stack`、`stamp`、`msg`、`msg--me`、`bub`、`bub--wide`、`msg-links`、`ctx-pill`、`od-icon`、`panel`、`panel-header`、`chat-summary-card`、`source-strip-title`、`badge`、`badge--warn`、`uit`、`mut`、`composer`、`composer-inner`、`quick-prompts`、`prompt-chip`、`composer-box`、`composer-hint`、`composer-shortcuts`、`btn`、`btn--primary`、`btn--compact`、`kbd`。

**结构 vs 假内容**

| 保留（骨架） | 丢弃（假内容） |
| --- | --- |
| `.thread > .thread-inner > [fold-btn, .od-stack#older-msgs[hidden], .od-stack#active-msgs]` 这五层 | `展开更早的 12 条` 里的 `12`（写死计数，改由折叠条数算） |
| `.msg` / `.msg--me` 的「无修饰 = Diva，带 `--me` = 用户」二分 | 全部气泡文案（`今晚 23:40 那次梳理别跑…` 等 8 段） |
| `.bub` 内 `<p>` 承载一句话；`--wide` 允许再嵌一个结果面板 | `.stamp` 的 `20:56` / `21:02` / `21:08` / `21:14`（假时间；时间戳要真实化） |
| `.msg-links > .ctx-pill`（图标 + 文案两段固定） | `data-jump-work="ticket:T-2417"`、`data-jump-task="task-1|task-2"`、`data-preview="verge-mail|review-cal"` 里的假 id（属性名保留，值换成真 id） |
| `.panel.chat-summary-card > .panel-header(.source-strip-title + .badge) + table.uit(thead/tbody/tfoot)` | `今晚剩下 · 21:14`、`2 条待决`、表里两行数据、tfoot 那句结论 |
| `.composer-inner > [quick-prompts, composer-box, composer-hint]` 三段 | 4 条 `prompt-chip` 的示例问题（尤其 `Verge 法务口径到了吗？` 这类把示例数据写进按钮的） |
| `textarea#say` + `#btn-send` | `placeholder="和她说点什么…"` 之外无假数据；`rows="1"` 是初始值，可留 |
| `composer-hint` 的结构 | `左右双栏实时联动，点击对话胶囊可直接定位右侧详情` 是设计说明，属填缝文字，删；快捷键提示可留 |

**真数据该填在哪**

- 重复单元 = `.msg`（挂在 `#active-msgs` 或 `#older-msgs` 两个 `.od-stack` 内，按时间正序追加）。用户消息加 `--me`。
- `.stamp` 是**时间分隔符，不是数据行**：同一分钟的一组消息前只出现一次，与消息一起由渲染器生成，不要当成独立列表项。
- 每条 `.msg` 可有 0..n 个 `.ctx-pill`；胶囊的 `data-*` 就是跳转契约（`data-jump-work` / `data-jump-task` / `data-jump-tab` / `data-preview` / `data-open-calendar` / `data-open-settings`）。
- `.bub--wide` 内嵌面板是「结构化回答」的容器；哪种卡片由内容决定，`table.uit` 只是其中一种，`<tbody>` 才是数据行容器（`<tr>` 逐条，`<td>` 逐列）。
- `.prompt-chip` 的重复单元是按钮本身，`data-quick-ask` 的值 = 点击后填入 `#say` 的原文。
- 滚动锚点：`#thread` 负责滚动，`#thread-inner` 负责内容宽度（5501 行末尾 `thread.scrollTop = thread.scrollHeight`），移植时两层都要留。

---

## C. Today 面板

先纠一处命名：源文件里**没有**「今天值得看」这个区块，实际是「她的简报」（`#group-brief`）+「每日新闻」（`#group-news`）。本文按实际结构写。

另：`alert-banner` **不在 Today 面板里**（全文件只在 2674 的配置对话框中出现一次，见 D），Today 面板内的紧急态用的是 `.row--lead` + `.badge--danger` + `.history-banner`，不要凭空加 banner。

### C-1 母版原文 · `.pane#today-pane` 骨架 + `需要注意` + `接下来 48 小时`（2341-2372）

```html
<!-- 2341-2372 -->
              <!-- Backtracking Banner (shown when viewing non-today dates) -->
              <div class="history-banner" id="history-banner" hidden>
                <span id="history-banner-text">正在回溯历史台账</span>
                <button class="btn btn--ivory btn--compact" type="button" id="btn-back-today">回到今天 11-25</button>
              </div>

              <!-- 1. Needs Attention (Dynamic by selected date) -->
              <div class="sec-group" id="group-need">
                <div class="sec">
                  <h2 id="need-heading">需要注意</h2>
                  <span class="sec-count" id="need-count">3 条 · 2 要人 · 1 留意</span>
                  <div class="sec-end">
                    <button class="tog-btn" type="button" aria-expanded="true" aria-controls="sec-need" aria-label="收起或展开需要注意">
                      <svg class="od-icon" style="--od-icon-size:14px"><use href="#i-chev"/></svg>
                    </button>
                  </div>
                </div>
                <div class="panel" id="sec-need"></div>
              </div>

              <!-- 2. Next 48 Hours / Day Schedule -->
              <div class="sec-group" id="group-next">
                <div class="sec">
                  <h2 id="next-heading">接下来 48 小时</h2>
                  <span class="sec-count" id="next-count">3 条</span>
                  <div class="sec-end">
                    <button class="tog-btn" type="button" aria-expanded="true" aria-controls="sec-next" aria-label="收起或展开日程安排">
                      <svg class="od-icon" style="--od-icon-size:14px"><use href="#i-chev"/></svg>
                    </button>
                  </div>
                </div>
                <div class="panel" id="sec-next"></div>
              </div>
```

> 省略 2374-2400：`#group-brief`（2375-2386）与 `#group-news`（2389-2400）。两者与 `#group-next` 完全同构，只是 `h2` 文案（`她的简报` / `每日新闻`）、`sec-count` 的 id（`brief-count` / `news-count`）与初始文案不同；`#group-brief` 的 `h2` 没有 id。

### C-2 母版原文 · `想了解`（`#group-learn`）+ `.insight` 三个实例（2403-2430）

```html
<!-- 2403-2430 -->
              <!-- 5. Insights -->
              <div class="sec-group" id="group-learn">
                <div class="sec">
                  <h2>想了解</h2>
                  <span class="sec-count" id="learn-count">3 条 · 21:14 生成</span>
                  <div class="sec-end">
                    <button class="tog-btn" type="button" aria-expanded="true" aria-controls="sec-learn" aria-label="收起或展开想了解">
                      <svg class="od-icon" style="--od-icon-size:14px"><use href="#i-chev"/></svg>
                    </button>
                  </div>
                </div>
                <div class="panel" id="sec-learn">
                  <div class="insight">
                    <button class="insight-link" type="button" data-preview="insight-ds4">ds4 的 4-bit 量化在 3090 上掉多少</button>
                    <p>评测里 4-bit 掉 6 个点，长上下文那一档掉得更多；显存从 21G 降到 11G。</p>
                    <div class="insight-why">为什么推给你：<b>你上周问过 3090 够不够跑长上下文。</b></div>
                  </div>
                  <div class="insight">
                    <button class="insight-link" type="button" data-preview="insight-hmr">插件热重载为什么只在 dev 里生效</button>
                    <p>Vite 只在 dev 重建 client bundle；生产包要重打一次才换得掉，跟热重载没关系。</p>
                    <div class="insight-why">为什么推给你：<b>TODOLIST 里「改插件不用重启」还挂着。</b></div>
                  </div>
                  <div class="insight">
                    <button class="insight-link" type="button" data-preview="insight-spec">speculative decoding 的接受率怎么标</button>
                    <p>接受率不是模型属性，取决于草稿模型和目标模型的分布差；测的时候温度要固定。</p>
                    <div class="insight-why">为什么推给你：<b>和「降首字延迟」是同一个问题。</b></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
```

### C-3 `.panel` 里由 JS 渲染的内容（结构参照，非 DOM 原文）

静态 DOM 里 5 个 `.panel` 全空（2357 / 2371 / 2385 / 2399 空，`#sec-learn` 只有 insight）。三种行模板由脚本生成，行号给出以便对齐：

| 区块 | 重复单元 | 一行/一项的结构 | 生成处 |
| --- | --- | --- | --- |
| 需要注意（今天） | `.row` | `.row[.row--lead] > span.ico-tile + div.row-main(.row-top > span.badge + h3.row-title, p.row-why, div.row-meta > span×3) + div.row-end(span.row-due, div.row-end-btns)` | 4180-4280 |
| 需要注意（压低优先级） | `.crow` | `.crow > svg.od-icon + h4.crow-title + span.crow-meta`，外层 `.sub-toggle` + `#later-list[hidden]` | 4283-4307 |
| 接下来 48 小时 | `.crow` | 首行 `.panel-sub`（两段 span：来源 + 区间），其后每行 `.crow`，时间用 `.crow-meta--strong` | 4352-4363 |
| 她的简报 | `ul.tl > li` | `.brief-head`(strong + span#brief-time + span.brief-tag) + `.brief-body`(h3 + p + ul.tl > li(time + span(b + 文字))) + `.sub-toggle` + `.hist-list > .hist-row` | 4393-4461 |
| 每日新闻 | `article.news-item` | `.news-meta`(未读点 + 分类 badge + 来源·时间 + 阅读时长) + `button.news-title` + `p.news-summary` + `.news-foot`(.news-rel > b + .news-actions > 按钮) | 4025-4170 |

**Class 清单（只列名）**
`pane`、`pane-stack`、`history-banner`、`btn--ivory`、`sec-group`、`sec`、`sec-count`、`sec-end`、`tog-btn`、`panel`、`od-icon`、`insight`、`insight-link`、`insight-why`、`row`、`row--lead`、`ico-tile`、`row-main`、`row-top`、`row-title`、`row-why`、`row-meta`、`row-end`、`row-due`、`row-end-btns`、`badge`、`badge--danger`、`badge--warn`、`sub-toggle`、`sub-toggle-left`、`crow`、`crow-title`、`crow-meta`、`crow-meta--strong`、`panel-sub`、`brief-head`、`brief-tag`、`brief-body`、`tl`、`hist-list`、`hist-row`、`hist-date`、`news-item`、`is-read`、`news-meta`、`news-unread-dot`、`news-title`、`news-summary`、`news-foot`、`news-rel`、`news-actions`、`empty-state`（`empty-state` 见 2533/5238）。`badge--accent` / `badge--ok` / `badge--plain` 用于分类色。

**结构 vs 假内容**

| 保留（骨架） | 丢弃（假内容） |
| --- | --- |
| `.sec-group > .sec > h2 + .sec-count + .sec-end > .tog-btn[aria-controls]`，紧跟 `.panel[id]` 这条固定四件套 | 所有 `.sec-count` 的文案：`3 条 · 2 要人 · 1 留意`、`3 条`、`今天 1 张`、`4 条 · 3 未读`、`3 条 · 21:14 生成` |
| `.tog-btn` 的 `aria-expanded` + `aria-controls` ↔ `.panel` 的 `hidden` 配对（3772-3780 通用折叠逻辑） | — |
| `#group-need` / `#group-next` / `#group-brief` / `#group-news` / `#group-learn` 五个 id | `#group-news`、`#group-learn` 的显隐是**数据驱动**（4005-4006：未来日期藏 news，非今天藏 learn），id 必须保留 |
| `.history-banner[hidden]` + `#history-banner-text` + `#btn-back-today`（回溯态） | `正在回溯历史台账` 的基础文案可留（会被 JS 覆盖），`回到今天 11-25` 的日期是假的 |
| 日期条 `.date-nav > .date-step-btn + .date-picker-btn + .date-step-btn` | `11 月 25 日 · 周三`、`3 条需关注 · 4 条新闻`、`上次梳理 21:14` |
| `.insight > .insight-link + p + .insight-why` 三段（`为什么推给你：` 是结构的一部分） | 3 条 insight 的标题、正文、推荐理由全是演示语料；`data-preview="insight-ds4|insight-hmr|insight-spec"` 是假 key |
| `#sec-next` 首行 `.panel-sub`（来源 + 区间） | `日历 · 只读忙闲`、`11-26 ~ 11-27`（示例区间） |
| `.brief-head` / `.brief-body` / `ul.tl` 三段 | `11 月 25 日`、`周三 · 21:14`、`她写的 · 11 节`、h3 标题、p 正文、3 条 `li` 时间线、`更早的简报 · 39 天` |
| `.hist-row`（`.hist-date` + 文本 + `.badge--plain`） | 3 条历史简报（11-24/11-23/11-22）及其「10 节/9 节/8 节」 |
| `.row` 的 5 段式（图标 / 徽章+标题 / 原因 / 元信息 / 到期+按钮） | 3 条真实感行（Verge / 评测会 / 三层纸色）、`T-2417`、`到期 11-27`、`今天 09:12 建` |
| `.crow` 的三段式（图标 + 标题 + 尾部 meta） | `有空再看 · 4 条`、4 条 crow 内容、`+2 项` 类补数 |
| `.news-item` 的五段式 | 4 条新闻全部字段 |
| `.empty-state`（`当前筛选下没有匹配的任务。`+ 重置按钮）——这条是 UI 空态，保留 | — |

**真数据该填在哪**

- 固定骨架：5 个 `.sec-group` 是常量（区块标题属于 IA，不来自数据）；真实数据只进各自的 `.panel`。
- 重复单元按区块：
  - 需要注意 → `.row`（数组，一条一行；首条加 `--lead` 表示最高优先级）；压低项 → `.crow` 数组包在 `#later-list`。
  - 接下来 48 小时 → `.crow` 数组；`.panel-sub` 是表头（来源 + 时间区间），不是数据行。
  - 她的简报 → 单张简报（非重复），其时间线重复单元是 `ul.tl > li`；历史简报重复单元是 `.hist-row`（`data-iso` 由渲染时绑定点击，DOM 里无属性）。
  - 每日新闻 → `article.news-item` 数组，`is-read` 由 `read` 布尔决定，未读点 `.news-unread-dot` 只在未读时渲染。
  - 想了解 → `.insight` 数组（`data-preview` 指向详情）。
- 计数槽：每个 `.sec-count`（`#need-count` / `#next-count` / `#brief-count` / `#news-count` / `#learn-count`）的文本必须由数据计算。
- 每个区块折叠状态不落库（DOM 默认 `aria-expanded="true"`），保持默认展开。

---

## D. 对话框族

四个 `<dialog>` 全部是 `body` 的直接子元素（在 `.app-shell` 之外，2612-2725），互不嵌套；共用一段三段式骨架：`dialog.claude-dialog > div.dlg-shell > header.dlg-head + 主体 + footer.dlg-foot`。CSS 位于 1627（`dialog.claude-dialog`）、1638（`--wide`）、1641（`::backdrop`）、1642（`.dlg-shell` 三段行布局）。

### D-1 母版原文 · 月历对话框 `#dlg-calendar`（2613-2642）

```html
<!-- 2613-2642 -->
<dialog class="claude-dialog claude-dialog--wide" id="dlg-calendar" aria-labelledby="dlg-calendar-title">
  <div class="dlg-shell">
    <header class="dlg-head">
      <h2 id="dlg-calendar-title">日程概括与历史回溯</h2>
      <div class="dlg-head-actions">
        <button class="btn btn--secondary btn--compact" type="button" id="btn-cal-jump-today">定位今天 11-25</button>
        <button class="btn btn--ghost btn--compact" type="button" data-close-dialog="dlg-calendar" aria-label="关闭日历">
          <svg class="od-icon" style="--od-icon-size:15px"><use href="#i-close"/></svg>
        </button>
      </div>
    </header>
    <div class="cal-layout">
      <div class="cal-main">
        <div class="cal-toolbar">
          <span class="cal-month-title">2026 年 11 月</span>
          <div class="cal-legend">
            <span class="cal-legend-item"><span class="cal-dot"></span>关键日程 / 截止</span>
            <span class="cal-legend-item"><span class="cal-dot cal-dot--warn"></span>待决 / 提醒</span>
            <span class="cal-legend-item"><span class="cal-dot cal-dot--ok"></span>已生成简报</span>
          </div>
        </div>
        <div class="cal-weekdays" aria-hidden="true">
          <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span>
        </div>
        <div class="cal-grid" id="cal-grid" role="grid" aria-label="2026 年 11 月日历"></div>
      </div>
      <aside class="cal-inspector" id="cal-inspector" aria-label="选中日期概括"></aside>
    </div>
  </div>
</dialog>
```

### D-2 母版原文 · ⌘K 面板 `#dlg-cmd`（2645-2662）

```html
<!-- 2645-2662 -->
<dialog class="claude-dialog" id="dlg-cmd" aria-labelledby="dlg-cmd-title">
  <div class="dlg-shell">
    <header class="dlg-head">
      <h2 id="dlg-cmd-title">快速检索与跳转</h2>
      <button class="btn btn--ghost btn--compact" type="button" data-close-dialog="dlg-cmd" aria-label="关闭检索">
        <svg class="od-icon" style="--od-icon-size:15px"><use href="#i-close"/></svg>
      </button>
    </header>
    <div class="cmd-input-wrap">
      <svg class="od-icon" style="--od-icon-size:16px;color:var(--muted)"><use href="#i-search"/></svg>
      <input id="cmd-input" type="text" placeholder="搜索任务、工单、历史日期、悄悄话或操作…" autocomplete="off" aria-label="输入检索关键词" />
    </div>
    <div class="cmd-list" id="cmd-list" role="listbox"></div>
    <footer class="dlg-foot">
      <span class="source-strip-meta"><kbd>↑</kbd> <kbd>↓</kbd> 选择 · <kbd>Enter</kbd> 跳转 · <kbd>Esc</kbd> 关闭</span>
    </footer>
  </div>
</dialog>
```

### D-3 母版原文 · 配置对话框 `#dlg-settings`（2665-2707，含 `alert-banner`）

```html
<!-- 2665-2707 -->
<dialog class="claude-dialog" id="dlg-settings" aria-labelledby="dlg-settings-title">
  <div class="dlg-shell">
    <header class="dlg-head">
      <h2 id="dlg-settings-title">个人助手 · 六路配置</h2>
      <button class="btn btn--ghost btn--compact" type="button" data-close-dialog="dlg-settings" aria-label="关闭">
        <svg class="od-icon" style="--od-icon-size:15px"><use href="#i-close"/></svg>
      </button>
    </header>
    <div class="dlg-body">
      <div class="alert-banner" id="dlg-tz-banner">
        <div class="alert-banner-msg">
          <svg class="od-icon" style="--od-icon-size:14px"><use href="#i-warn"/></svg>
          <span>定时任务通道未读取到：本机时区服务（tz-daemon）未响应。</span>
        </div>
        <button class="btn btn--primary btn--compact" type="button" id="btn-fix-tz">重连并扫描</button>
      </div>

      <div>
        <div class="det-sec-title">已接入的数据源</div>
        <div id="settings-sources"></div>
      </div>

      <div>
        <div class="det-sec-title">界面外观</div>
        <div class="cfg-row">
          <div class="cfg-row-info">
            <span class="cfg-row-title">暖炭色暗色模式</span>
            <span class="cfg-row-desc">从羊皮纸浅色切换为 Anthropic 暖炭暗色外观</span>
          </div>
          <button class="switch" type="button" role="switch" id="btn-theme-switch" aria-checked="false" aria-label="切换暗色模式">
            <span class="switch-thumb"></span>
          </button>
        </div>
      </div>
    </div>
    <footer class="dlg-foot">
      <div class="dlg-foot-end">
        <button class="btn btn--secondary" type="button" data-close-dialog="dlg-settings">关闭</button>
        <button class="btn btn--primary" type="button" id="btn-scan-all">立刻扫一次</button>
      </div>
    </footer>
  </div>
</dialog>
```

### D-4 母版原文 · 上下文预览 `#dlg-preview`（2710-2725）

```html
<!-- 2710-2725 -->
<dialog class="claude-dialog" id="dlg-preview" aria-labelledby="dlg-preview-title">
  <div class="dlg-shell">
    <header class="dlg-head">
      <h2 id="dlg-preview-title">上下文详情</h2>
      <button class="btn btn--ghost btn--compact" type="button" data-close-dialog="dlg-preview" aria-label="关闭">
        <svg class="od-icon" style="--od-icon-size:15px"><use href="#i-close"/></svg>
      </button>
    </header>
    <div class="dlg-body" id="dlg-preview-body"></div>
    <footer class="dlg-foot" id="dlg-preview-foot">
      <div class="dlg-foot-end">
        <button class="btn btn--secondary" type="button" data-close-dialog="dlg-preview">关闭</button>
      </div>
    </footer>
  </div>
</dialog>
```

**Class 清单（只列名）**
`claude-dialog`、`claude-dialog--wide`、`dlg-shell`、`dlg-head`、`dlg-head-actions`、`dlg-body`、`dlg-foot`、`dlg-foot-end`、`cal-layout`、`cal-main`、`cal-toolbar`、`cal-month-title`、`cal-legend`、`cal-legend-item`、`cal-dot`、`cal-dot--warn`、`cal-dot--ok`、`cal-weekdays`、`cal-grid`、`cal-inspector`、`cal-cell`、`cal-cell-top`、`cal-num`、`cal-brief-mark`、`cal-pills`、`cal-pill`、`cal-pill--accent`、`cal-pill--warn`、`cal-pill--ok`、`cal-cell-foot`、`is-out`、`is-today`、`is-selected`、`cal-insp-head`、`cal-insp-date`、`cal-insp-summary`、`cal-insp-list`、`cal-insp-item`、`cal-insp-foot`、`det-sec-title`、`quote`、`od-row`、`cmd-input-wrap`、`cmd-list`、`cmd-item`、`is-active`、`cmd-item-left`、`cmd-item-title`、`cmd-item-kind`、`cfg-row`、`cfg-row-info`、`cfg-row-title`、`cfg-row-desc`、`switch`、`switch-thumb`、`alert-banner`、`alert-banner-msg`、`source-strip-meta`、`empty-state`、`btn` 系列。

**结构 vs 假内容**

| 保留（骨架） | 丢弃（假内容） |
| --- | --- |
| 4 个 `<dialog>` 平级挂在 `body` 上（不嵌进 `.app-shell`）；`aria-labelledby` 指向各自的 `h2` id | — |
| 三段式 `dlg-shell > dlg-head / 主体 / dlg-foot`；只有 settings 与 preview 用 `.dlg-body`，cal 用 `.cal-layout`，cmd 用 `cmd-input-wrap + cmd-list` 顶替主体 | — |
| 关闭路径统一：`data-close-dialog="<dialog id>"`（3582 `closeDialog`） | — |
| `.dlg-head-actions` 只在 cal 出现（`定位今天` + 关闭）；其余三个 head 里只有一个关闭按钮 | `定位今天 11-25` 的日期 |
| `.cal-weekdays` 固定 7 个 span，**周一为第一列** | — |
| `.cal-grid[role=grid]` 为空容器，42 个 `.cal-cell` 由脚本生成（3807-3884：6 前置 + 30 本月 + 6 后置） | `aria-label="2026 年 11 月日历"`、`.cal-month-title` 的 `2026 年 11 月`（月份要由当前日期算） |
| `.cal-cell` 内部三层：`.cal-cell-top(.cal-num + .cal-brief-mark)` + `.cal-pills(.cal-pill--*)` + `.cal-cell-foot` | `+N 项 · 她写的 · 11 节` 这类拼出来的文案，以及 `cal-pill` 里的 `15:40 邮件到` 示例 |
| `.cal-legend` 三项 + `.cal-dot` 三色（语义色图例属结构） | 图例文案可留；色值走样式 |
| `.cal-inspector` 为空的 side 容器（3928-3947 决定是否渲染 `.quote`、末尾 `.cal-insp-foot` 的切换按钮） | 概括正文、事件列表、简报引用全部由选中日期数据生成 |
| `.alert-banner > .alert-banner-msg(图标+span) + 按钮`，`#dlg-tz-banner` 靠 `hidden` 控制（5090） | `定时任务通道未读取到：本机时区服务（tz-daemon）未响应。`（示例错误文案；真实文案来自后端状态） |
| `#settings-sources` 空容器 + `.det-sec-title` 分节标题 | 「六路配置」的 `六` 与 `已接入的数据源` 的实际条数（数据源数量要来自数据） |
| `.cfg-row > .cfg-row-info(.cfg-row-title + .cfg-row-desc) + .switch[role=switch][aria-checked]` | `暖炭色暗色模式`、`从羊皮纸浅色切换为 Anthropic 暖炭暗色外观`（属产品文案，可留但别当数据） |
| `#cmd-input` + `#cmd-list[role=listbox]` + `.cmd-item[role=option][aria-selected]` | `placeholder` 文案可留；`.cmd-item` 内容全由检索结果生成 |
| `.toast[role=status][aria-live=polite][hidden]`（2727） | `hidden` 之外无假内容 |

**真数据该填在哪**

- 月历网格：重复单元 `.cal-cell`，共 42 个；`data-cal-iso`（`YYYY-MM-DD`）是日期主键，`is-out`（非本月）/`is-today`/`is-selected` 是状态类，`aria-selected` 跟随选中态；`.cal-pill` 每天最多 2 个（超出折进 `.cal-cell-foot` 的 `+N`）。
- 月历右栏：`.cal-inspector` 整块由「选中日期」对象渲染，主键同上；内部重复单元 `.cal-insp-item`（`time` + `span`）。
- ⌘K：`.cmd-list` 里重复单元 `.cmd-item`，`role="option"`，`is-active` 跟随键盘索引；空结果是 `.empty-state`。
- 配置：`#settings-sources` 里重复单元 `.cfg-row`（一行一个数据源：名称 + 状态徽章 + 描述 + 开关）；`#dlg-tz-banner` 是条件区块，异常时显示、修复后 `hidden`；`#btn-theme-switch` 的 `aria-checked` 绑定当前主题。

---

## E. 图标 sprite（`svg.sprite`，2048-2072）

23 个 `<symbol>`，全部 24×24 `viewBox`、`fill="none"`、`stroke="currentColor"`、`stroke-width="1.5"`（sprite 根节点带 `aria-hidden="true"`）。引用方式两种：静态 HTML 用 `<use href="#i-x"/>`，脚本用 `svgIcon('i-x', size)`。

id 列表（按出现顺序）：

`i-mail`、`i-cal`、`i-check`、`i-list`、`i-ticket`、`i-doc`、`i-clock`、`i-gear`、`i-plus`、`i-send`、`i-back`、`i-warn`、`i-chev`、`i-chev-r`、`i-chev-l`、`i-spark`、`i-goal`、`i-refresh`、`i-close`、`i-ext`、`i-search`、`i-msg`、`i-news`。

- 结构要点：sprite 必须留在 `body` 顶部、位于 `.app-shell` 之前；`<use>` 的 `href` 用 `#i-*` 片段引用。
- 尺寸不在 sprite 里，由使用处的 `.od-icon` 内联自定义属性 `--od-icon-size` 决定（12/13/14/15/16px 都出现过）——移植时这个变量入口要一起带过去。
- 假内容：无（纯资产）。是否需要一个废弃 id 也别删——本区 23 个都有引用。

---

## 没能确认的地方

1. `diva.` 字标与心形 SVG 是否存在独立设计源文件（Figma / 资产导出）：未查到，只能按 HTML 内联 SVG 整体照搬。两处渐变的 id 前缀（`dh-m-*` / `dh-d-*`）是否还有第三处用法：已确认只有这两处。
2. `.mobile-bar` 与 `.desk[data-mobile-pane]` 的断点：只从脚本 `window.innerWidth <= 960`（3741）与 `(max-width: 960px)`（5307）推断为 960px，未验证 CSS 里是否另有断点。
3. work / task stage 的 list-view 与 detail-view 谁负责滚动、切换时是否重置滚动位置：未展开读这两段渲染逻辑（属另一支范围），本文只记录了双栈结构。
4. 任务要求里提到的「今天值得看」在源文件中不存在（实为「她的简报」+「每日新闻」）；任务要求里提到的 `alert-banner` 在 Today 面板中也不存在（只在配置对话框）。按实际证据记录，未做臆测。
5. `.sec-count` 的初始文案与 JS 写入文案是否一致（例如 `#need-count` 初始 `3 条 · 2 要人 · 1 留意`，`renderTodayNeedsLive` 也写同一句）：可见是硬编码重复，但其余区块是否有同款「静态 + 脚本各写一遍」的重复，未逐一核对。
6. 未验证真实视口下 `.cal-grid` 的 42 格是否一定排成 6×7（依赖 CSS grid 列数定义），本文按脚本注释（3807-3823）与 `.cal-weekdays` 的 7 个 span 认定。
