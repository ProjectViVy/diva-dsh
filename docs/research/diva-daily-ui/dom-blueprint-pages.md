# daily-workbench 原型 DOM 蓝图：F 工作页 / G 任务页 / H 悄悄话

坐标基准：`docs/design/diva-daily-ui/daily-workbench-v1.html`（5502 行，单文件原型）。以下行号均为该文件真实行号。

每个区块的证据有三种，缺一不可：

| 证据 | 位置 | 作用 |
| --- | --- | --- |
| 静态骨架 | HTML `<section class="stage" data-stage="...">` | 容器层级、class、aria、id 挂点 |
| 渲染函数 | `<script>` 内 `renderWork` / `renderTasks` / `renderWhispers` | 重复单元的真实 DOM 形状（静态 HTML 里是空容器） |
| seed 假数据 | `const state = {...}`（3101 起） | 说明每个节点该填哪种字段，数据本身全丢 |

场景切换只有一个机制：`.tab[data-tab]` 与 `.stage[data-stage]` 同名配对，`switchTab` 用 `s.hidden = s.dataset.stage !== tabId` 互斥（3733-3742）。三块页面都不做路由、不做 URL 同步。

---

## F 工作页

静态骨架 2436-2497；渲染 4531-4721；数据 3196-3270。

### F-1 母版原文片段

**F-1a 阶段头 · 2436-2450（verbatim，15 行）**

```html
        <section class="stage" data-stage="work" hidden>
          <div class="stage-bar">
            <div class="stage-meta">
              <strong id="work-summary">工作 · 2 个目标 · 2 张工单</strong>
              <span>·</span>
              <span id="work-running-count">执行 1 次在跑</span>
            </div>
            <div class="stage-actions">
              <button class="btn btn--secondary btn--compact" type="button" id="btn-work-filter" aria-pressed="false">只看在跑</button>
              <button class="btn btn--ghost btn--compact" type="button" id="btn-work-refresh">
                <svg class="od-icon" style="--od-icon-size:13px"><use href="#i-refresh"/></svg>
                <span>刷新</span>
              </button>
            </div>
          </div>
```

**F-1b 主体前半：三节容器 + 目标/工单空面板 · 2452-2480（verbatim，29 行）**

```html
          <div class="pane" id="work-pane">
            <div class="pane-stack" id="work-list-view">
              <div class="sec-group">
                <div class="sec">
                  <h2>目标</h2>
                  <span class="sec-count" id="goals-count">2 个 · 按到期</span>
                </div>
                <div class="panel" id="goals-list"></div>
              </div>

              <div class="sec-group">
                <div class="sec">
                  <h2>工单</h2>
                  <span class="sec-count" id="tickets-count">2 张 · 她派、她做</span>
                </div>
                <div class="panel" id="tickets-list"></div>
              </div>

              <div class="sec-group">
                <div class="sec">
                  <h2>执行 · 回执</h2>
                  <span class="sec-count">只读</span>
                </div>
                <div class="panel" id="exec-list">
                  <div class="crow">
                    <svg class="od-icon" style="--od-icon-size:15px"><use href="#i-clock"/></svg>
                    <h4 class="crow-title">T-2417 第 2 次，21:20 起在跑</h4>
                    <span class="crow-meta">执行 · 19 分钟</span>
                  </div>
```

说明：原文件 2481-2490 是本段 `.crow` 结构完全同构的两条演示记录（`i-check` + `18:30 成功…`，`i-warn` + `20:41 失败一次…`），此处未抄，内容见 F-3 应丢弃清单。

**F-1c 主体后半：列表层收口 + 详情层占位 · 2491-2497（verbatim，7 行）**

```html
                </div>
              </div>
            </div>

            <div class="pane-stack" id="work-detail-view" hidden></div>
          </div>
        </section>
```

**F-1d 渲染：目标重复单元 + 空态 · 4531-4575（verbatim，45 行）**

```js
  function renderWork() {
    const runningCount = state.tickets.filter(t => t.running).length;
    $('#work-summary').textContent = `工作 · ${state.goals.length} 个目标 · ${state.tickets.length} 张工单`;
    $('#work-running-count').textContent = `执行 ${runningCount} 次在跑`;

    const visibleGoals = state.workFilterRunning ? state.goals.filter(g => g.running) : state.goals;
    const visibleTickets = state.workFilterRunning ? state.tickets.filter(t => t.running) : state.tickets;

    $('#goals-count').textContent = `${visibleGoals.length} 个 · 按到期`;
    $('#tickets-count').textContent = `${visibleTickets.length} 张 · 她派、她做`;

    const goalsList = $('#goals-list');
    goalsList.textContent = '';
    if (visibleGoals.length === 0) {
      goalsList.appendChild(el('div', { class: 'empty-state', text: '没有进行中的目标' }));
    } else {
      for (const g of visibleGoals) {
        const doneCount = g.conditions.filter(c => c.done).length;
        const pct = Math.round((doneCount / g.conditions.length) * 100);
        const btn = el('button', { class: 'item-btn', type: 'button', 'data-work-goal': g.id }, [
          el('span', { class: 'ico-tile' }, [svgIcon('i-goal', 16)]),
          el('span', { class: 'item-btn-main' }, [
            el('span', { class: 'item-btn-title', text: g.title }),
            el('span', { class: 'item-btn-sub' }, [
              el('span', { class: 'badge badge--ok', text: g.status }),
              el('span', { text: `到期 ${g.due}` }),
              el('span', { text: '·' }),
              el('span', { text: `归属 ${g.owner}` })
            ]),
            el('span', { class: 'prog-wrap' }, [
              el('span', { class: 'prog-track' }, [
                el('span', { class: 'prog-fill', style: `width:${pct}%` })
              ]),
              el('span', { class: 'source-strip-meta', text: `${doneCount}/${g.conditions.length} (${pct}%)` })
            ])
          ]),
          el('span', { class: 'item-btn-end' }, [
            el('span', { text: g.id }),
            svgIcon('i-chev-r', 14)
          ])
        ]);
        btn.addEventListener('click', () => openWorkDetail('goal', g.id));
        goalsList.appendChild(btn);
      }
    }
```

**F-1e 渲染：工单重复单元 · 4577-4603（verbatim，27 行）**

```js
    const ticketsList = $('#tickets-list');
    ticketsList.textContent = '';
    if (visibleTickets.length === 0) {
      ticketsList.appendChild(el('div', { class: 'empty-state', text: '没有正在执行的工单' }));
    } else {
      for (const t of visibleTickets) {
        const badgeCls = t.running ? 'badge badge--accent' : 'badge';
        const btn = el('button', { class: 'item-btn', type: 'button', 'data-work-ticket': t.id }, [
          el('span', { class: 'ico-tile' }, [svgIcon('i-ticket', 16)]),
          el('span', { class: 'item-btn-main' }, [
            el('span', { class: 'item-btn-title', text: t.title }),
            el('span', { class: 'item-btn-sub' }, [
              el('span', { class: badgeCls, text: t.status }),
              el('span', { text: t.meta }),
              el('span', { text: '·' }),
              el('span', { text: `归属 ${t.owner}` })
            ])
          ]),
          el('span', { class: 'item-btn-end' }, [
            el('span', { text: t.id }),
            svgIcon('i-chev-r', 14)
          ])
        ]);
        btn.addEventListener('click', () => openWorkDetail('ticket', t.id));
        ticketsList.appendChild(btn);
      }
    }
```

**F-1f 详情：卡头 + 成功条件 · 4657-4698（verbatim，42 行）**

```js
    const card = el('article', { class: 'panel det-card' }, [
      el('div', { class: 'det-top' }, [
        backBtn,
        el('div', { class: 'od-row', style: '--od-gap:8px' }, [
          askBtn,
          el('span', { class: 'badge badge--plain mono', text: item.id })
        ])
      ]),
      el('div', {}, [
        el('h2', { class: 'det-title', text: item.title }),
        el('div', { class: 'det-meta', style: 'margin-top:8px' }, [
          el('span', { class: item.running ? 'badge badge--ok' : 'badge', text: item.status }),
          item.due ? el('span', { text: `到期 ${item.due}` }) : el('span', { text: item.meta }),
          el('span', { text: '·' }),
          el('span', { text: `归属 ${item.owner}` }),
          item.created ? el('span', { text: `· ${item.created}` }) : null
        ])
      ])
    ]);

    if (kind === 'goal' && item.conditions) {
      const doneCount = item.conditions.filter(c => c.done).length;
      const condTitle = el('h3', { class: 'det-sec-title', text: `成功条件 ${doneCount}/${item.conditions.length}` });
      const ul = el('ul', { class: 'conds' });
      item.conditions.forEach((cond) => {
        const cb = el('button', {
          class: 'cond-btn',
          type: 'button',
          role: 'checkbox',
          'aria-checked': String(cond.done)
        }, [
          el('span', { class: 'cond-box' }, cond.done ? [svgIcon('i-check', 11)] : []),
          el('span', { class: 'cond-text', text: cond.text })
        ]);
        cb.addEventListener('click', () => {
          cond.done = !cond.done;
          renderWork();
        });
        ul.appendChild(el('li', {}, [cb]));
      });
      card.appendChild(el('div', {}, [condTitle, ul]));
    }
```

**F-1g 详情：关联 kv + 引用 · 4700-4720（verbatim，21 行）**

```js
    if (item.links && item.links.length) {
      const dl = el('dl', { class: 'kv' });
      for (const l of item.links) {
        dl.appendChild(el('dt', { text: l.k }));
        dl.appendChild(el('dd', { text: l.v }));
      }
      card.appendChild(el('div', {}, [
        el('h3', { class: 'det-sec-title', text: '关联与上下文' }),
        dl
      ]));
    }

    if (item.quote) {
      card.appendChild(el('div', { class: 'quote' }, [
        item.quote.text,
        el('time', { text: item.quote.time })
      ]));
    }

    detailView.appendChild(card);
    if (focusBack) backBtn.focus();
```

### F-2 class 清单

`stage` `stage-bar` `stage-meta` `stage-actions` `btn` `btn--secondary` `btn--compact` `btn--ghost` `od-icon` `pane` `pane-stack` `sec-group` `sec` `sec-count` `panel` `item-btn` `ico-tile` `item-btn-main` `item-btn-title` `item-btn-sub` `item-btn-end` `badge` `badge--ok` `badge--accent` `badge--plain` `mono` `prog-wrap` `prog-track` `prog-fill` `source-strip-meta` `empty-state` `crow` `crow-title` `crow-meta` `det-card` `det-top` `det-title` `det-meta` `det-sec-title` `od-row` `conds` `cond-btn` `cond-box` `cond-text` `kv` `quote`

### F-3 结构 vs 假内容

**骨架（必须照搬）**

1. `section.stage[data-stage="work"][hidden]` → `.stage-bar` + `.pane#work-pane`。`.stage-bar` 内固定两槽：`.stage-meta`（标题 + 分隔点心 + 副计数）与 `.stage-actions`（筛选按钮带 `aria-pressed`，刷新按钮带图标）。筛选/刷新是原型的本地状态，移植时按钮骨架保留、行为换真实。
2. `.pane` 下**并列两个 `.pane-stack`**：`#work-list-view` 与 `#work-detail-view[hidden]`，靠 `hidden` 互斥（4629-4631）。这是「列表 → 详情钻取」的唯一结构，没有弹窗、没有二级路由。
3. 列表层固定**三节**且顺序固定：目标 / 工单 / 执行·回执。每节都是同一个三段式：`.sec-group` > `.sec`（`h2` + `.sec-count`）+ `.panel`。新增数据维度时不要新造节壳，复用这个三段式。
4. 目标与工单的重复单元是**整卡可点的 `button.item-btn`**，卡片内部四段固定：`.ico-tile`（图标）→ `.item-btn-main`（标题 / 副行 / 可选进度）→ `.item-btn-end`（id + 右向箭头）。`data-work-goal` / `data-work-ticket` 是行标识钩子，必须保留。
5. 进度是**三点结构**：`.prog-wrap` > `.prog-track` > `.prog-fill[style="width:N%"]`，旁边配 `.source-strip-meta` 的 `3/5 (60%)` 文本。数值不能只靠色条，必须有文本。
6. 执行·回执是**另一种单元 `.crow`**：图标 + `h4.crow-title`（一行人类可读摘要）+ `span.crow-meta`（右侧元信息）。它是纯只读，**不含任何按钮**，与 `item-btn` 不同类，不能混用。
7. 详情是 `article.panel.det-card`，内部顺序：`.det-top`（返回按钮 + `.od-row` 动作组）→ 标题块（`h2.det-title` + `.det-meta`）→ 若干个「`h3.det-sec-title` + 内容」分区。分区内容是 `ul.conds`（成功条件）或 `dl.kv`（关联与上下文）或 `.quote`（原话）。
8. 详情分区按条件出现：成功条件只对 `goal` 出现（4677）；`links` 为空则整节不渲染（4700）；`quote` 同理（4712）。空数据不占位。
9. 返回列表后把焦点还给刚才那一行（4637-4646 先把 id 存下再 `focus()`）。这是可访问性骨架，不是装饰。
10. 筛选态与详情态互斥：切筛选时强制退出详情（4726-4730）。

**假内容（必须丢弃）**

1. `#work-summary` 文本 `工作 · 2 个目标 · 2 张工单`（2439）——写死计数，真实来源是 4533。
2. `#work-running-count` 文本 `执行 1 次在跑`（2441）——写死，真实来源是 4534。
3. `#goals-count` `2 个 · 按到期`（2457）、`#tickets-count` `2 张 · 她派、她做`（2465）——写死，真实来源 4539-4540。
4. `.sec-count` 里的常量标签 `只读`（2473）——不是数据，但它声明的「这一节不可操作」要保留为静态标签。
5. 三条 `.crow` 演示记录（2476-2490）：`T-2417 第 2 次，21:20 起在跑` / `18:30 成功，T-2411 改了 3 个文件` / `20:41 失败一次：截图脚本超时`——全丢，改由真实执行/回执事件填充。
6. `el('div', { class: 'empty-state', text: '没有进行中的目标' })`（4545）与 `'没有正在执行的工单'`（4580）——两条演示文案，保留 `.empty-state` 结构，文案换真实空态说明。
7. 目标/工单 seed（3197-3269）全部丢弃：`G-8`/`G-9`、`T-2417`/`T-2411`、`把 daily 的三层纸色并成一套 token`、`本地模型评测补齐 30 条样本`、`到期 11-28`、`归属 我`、`11-21 立`、`成功条件` 的 5 条与 4 条、`links` 的 `任务`/`工单`/`最近`/`根据`/`依据`/`卡点`/`状态`/`改动`/`回执`、`quote` 的两句。
8. 演示动作：`data-ask-prompt` 的整段话术模板（4651）在移植时不能照抄成固定文案，必须由真实对象 id/标题拼装；`btn-work-filter` 的 `aria-pressed="false"` 只是初值，不是真实筛选态。
9. 工单标题自带 id（`T-2417 日报 worker 改读时区`，3245）与 `.item-btn-end` 已显示 id（4568）重复——演示层的双写，标题里不要再拼 id。
10. `i-goal` / `i-ticket` / `i-clock` / `i-check` / `i-warn` 的选择规则由状态决定，图标 id 保留，但哪个状态配哪个图标属于演示映射，真实状态集合变了要重配。

### F-4 真数据落点

| 重复单元 | 字段 → 节点 |
| --- | --- |
| 目标卡 `button.item-btn[data-work-goal]` | 目标标题 → `.item-btn-title`；状态 → `.item-btn-sub > span.badge.badge--ok`；到期 → 第 2 个 `span`；归属 → 第 4 个 `span`；完成比 → `.prog-fill[style.width]` 与 `.source-strip-meta` 文本（同一份分子/分母）；目标 id → `.item-btn-end > span` |
| 工单卡 `button.item-btn[data-work-ticket]` | 标题 → `.item-btn-title`；状态 → `.item-btn-sub > span.badge`（运行中 `badge--accent`，其余 `badge`）；派出时间/摘要 → 第 2 个 `span`；归属 → 第 4 个 `span`；工单 id → `.item-btn-end > span` |
| 执行/回执行 `.crow` | 一行摘要 → `h4.crow-title`；类型·时长/条数 → `span.crow-meta`；状态图标 → 前置 `svg.od-icon > use[href]` |
| 详情 `article.panel.det-card` | `.det-title` ← 标题；`.det-meta` ← 状态/到期（或摘要）/归属/创建时间，段间用 `·` 分隔的独立 `span`；`h3.det-sec-title` 文案带分子分母（成功条件 `3/5`）；`ul.conds > li > button.cond-btn[role=checkbox][aria-checked]` ← 每条条件一行，`.cond-text` 是文案、`aria-checked` 与 `.cond-box` 内是否有勾同时表达状态；`dl.kv` ← 每个 k/v 一对 `dt`/`dd`；`.quote` ← 原话文本 + `time` |

计数类落点唯一：页头三个计数（目标数、工单数、在跑数）与两节 `.sec-count` 都从同一份集合长度派生，不要在卡片里另写死数字。

---

## G 任务页

静态骨架 2500-2544；渲染 4742-4920；数据 3271-3366。

### G-1 母版原文片段

**G-1a 阶段头 · 2500-2515（verbatim，16 行）**

```html
        <section class="stage" data-stage="task" hidden>
          <div class="stage-bar">
            <div class="stage-meta">
              <strong id="task-summary">任务 · 5 条在列</strong>
              <span>·</span>
              <span id="task-due-today">2 条今天到期</span>
            </div>
            <div class="stage-actions">
              <button class="btn btn--secondary btn--compact" type="button" id="btn-task-sort">按到期</button>
              <button class="btn btn--secondary btn--compact" type="button" id="btn-task-mine" aria-pressed="false">只看我</button>
              <button class="btn btn--ghost btn--compact" type="button" id="btn-task-refresh">
                <svg class="od-icon" style="--od-icon-size:13px"><use href="#i-refresh"/></svg>
                <span>刷新</span>
              </button>
            </div>
          </div>
```

**G-1b 表格骨架 + 空态 + 说明带 + 详情占位 · 2517-2544（verbatim，28 行）**

```html
          <div class="pane" id="task-pane">
            <div class="pane-stack" id="task-list-view">
              <div class="sec-group">
                <div class="sec">
                  <h2>任务列表</h2>
                  <span class="sec-count" id="task-list-meta">行首可直接勾选完成，点击标题看卡点</span>
                </div>
                <div class="panel">
                  <div class="tbl-wrap">
                    <table class="tbl">
                      <thead>
                        <tr><th class="tbl-check-col" aria-label="完成状态"></th><th>标题</th><th>状态</th><th>到期</th><th>归属</th></tr>
                      </thead>
                      <tbody id="task-tbody"></tbody>
                    </table>
                  </div>
                  <div class="empty-state" id="task-empty" hidden>
                    <span>当前筛选下没有匹配的任务。</span>
                    <button class="btn btn--secondary btn--compact" type="button" id="btn-task-reset">清除筛选</button>
                  </div>
                </div>
                <p class="source-strip-meta">她做的两条都带工单号，点开详情可直接跳回对应工单的执行与回执。</p>
              </div>
            </div>

            <div class="pane-stack" id="task-detail-view" hidden></div>
          </div>
        </section>
```

**G-1c 渲染：页头计数 + 排序/筛选 + 空态互斥 · 4742-4759（verbatim，18 行）**

```js
  function renderTasks() {
    const dueTodayCount = state.tasks.filter(t => t.due === '今天' && t.status !== '完成').length;
    $('#task-summary').textContent = `任务 · ${state.tasks.length} 条在列`;
    $('#task-due-today').textContent = `${dueTodayCount} 条今天到期`;

    let list = [...state.tasks];
    if (state.taskFilterMine) list = list.filter(t => t.owner === '我');
    if (state.taskSortBy === 'due') {
      list.sort((a, b) => a.dueRank - b.dueRank);
    } else {
      const order = { '进行中': 1, '待办': 2, '完成': 3 };
      list.sort((a, b) => (order[a.status] || 9) - (order[b.status] || 9));
    }

    const tbody = $('#task-tbody');
    tbody.textContent = '';
    const emptyEl = $('#task-empty');
    emptyEl.hidden = list.length > 0;
```

**G-1d 渲染：行重复单元 · 4761-4803（verbatim，43 行）**

```js
    for (const t of list) {
      const isDone = t.status === '完成';
      const badgeCls = isDone ? 'badge' : t.status === '进行中' ? 'badge badge--ok' : 'badge badge--warn';

      const checkBtn = el('button', {
        class: 'inline-check',
        type: 'button',
        role: 'checkbox',
        'aria-checked': String(isDone),
        'aria-label': `切换「${t.title}」完成状态`
      }, isDone ? [svgIcon('i-check', 12)] : []);
      checkBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        t.status = t.status === '完成' ? '待办' : '完成';
        renderTasks();
        showToast(`已更新「${t.title}」为 ${t.status}`);
      });

      const titleBtn = el('button', {
        class: 'task-row-btn',
        type: 'button',
        'data-task-id': t.id,
        text: t.title
      });
      titleBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openTaskDetail(t.id);
      });

      const trClasses = [];
      if (state.selectedTaskId === t.id) trClasses.push('is-sel');
      if (isDone) trClasses.push('is-done');

      const tr = el('tr', { class: trClasses.join(' ') }, [
        el('td', { class: 'tbl-check-col' }, [checkBtn]),
        el('td', {}, [titleBtn]),
        el('td', {}, [el('span', { class: badgeCls, text: t.status })]),
        el('td', { class: 'num', text: t.due }),
        el('td', { text: t.owner })
      ]);
      tr.addEventListener('click', () => openTaskDetail(t.id));
      tbody.appendChild(tr);
    }
```

**G-1e 详情：动作组 + 条件跳转工单 · 4845-4873（verbatim，29 行）**

```js
    const toggleBtn = el('button', {
      class: 'btn btn--secondary btn--compact',
      type: 'button',
      text: task.status === '完成' ? '重新打开' : '标为完成'
    });
    toggleBtn.addEventListener('click', () => {
      task.status = task.status === '完成' ? '待办' : '完成';
      renderTasks();
      showToast(`已更新「${task.title}」状态为 ${task.status}`);
    });

    const askBtn = el('button', {
      class: 'btn btn--ghost btn--compact',
      type: 'button',
      'data-ask-prompt': `帮我拆解一下「${task.title}」现在的卡点和下一步动作。`
    }, [
      svgIcon('i-msg', 13),
      el('span', { text: '问 Diva' })
    ]);

    const headerActions = el('div', { class: 'od-row', style: '--od-gap:8px' }, [askBtn, toggleBtn]);
    if (task.ticketId) {
      const jumpBtn = el('button', { class: 'btn btn--primary btn--compact', type: 'button', text: `查看工单 ${task.ticketId}` });
      jumpBtn.addEventListener('click', () => {
        switchTab('work');
        openWorkDetail('ticket', task.ticketId);
      });
      headerActions.appendChild(jumpBtn);
    }
```

**G-1f 详情：卡头 + 三个分区 · 4875-4916（verbatim，42 行）**

```js
    const badgeCls = task.status === '完成' ? 'badge' : task.status === '进行中' ? 'badge badge--ok' : 'badge badge--warn';
    const card = el('article', { class: 'panel det-card' }, [
      el('div', { class: 'det-top' }, [backBtn, headerActions]),
      el('div', {}, [
        el('h2', { class: 'det-title', text: task.title }),
        el('div', { class: 'det-meta', style: 'margin-top:8px' }, [
          el('span', { class: badgeCls, text: task.status }),
          el('span', { text: `到期 ${task.due}` }),
          el('span', { text: '·' }),
          el('span', { text: `归属 ${task.owner}` }),
          el('span', { text: '·' }),
          el('span', { text: task.created })
        ])
      ]),
      el('div', {}, [
        el('h3', { class: 'det-sec-title', text: '从哪来' }),
        el('div', { class: 'quote' }, [
          task.quote.text,
          el('time', { text: task.quote.time })
        ])
      ])
    ]);

    const dl = el('dl', { class: 'kv' });
    for (const item of task.kv) {
      dl.appendChild(el('dt', { text: item.k }));
      dl.appendChild(el('dd', { text: item.v }));
    }
    card.appendChild(el('div', {}, [el('h3', { class: 'det-sec-title', text: '卡在哪' }), dl]));

    if (task.doneList && task.doneList.length) {
      const ul = el('ul', { class: 'conds' });
      for (const d of task.doneList) {
        ul.appendChild(el('li', {}, [
          el('div', { class: 'cond-btn', style: 'cursor:default' }, [
            el('span', { class: 'cond-box', style: 'background:var(--accent);border-color:var(--accent)' }, [svgIcon('i-check', 11)]),
            el('span', { class: 'cond-text', text: d })
          ])
        ]));
      }
      card.appendChild(el('div', {}, [el('h3', { class: 'det-sec-title', text: '她做过的' }), ul]));
    }
```

### G-2 class 清单

`stage` `stage-bar` `stage-meta` `stage-actions` `btn` `btn--secondary` `btn--primary` `btn--compact` `btn--ghost` `od-icon` `pane` `pane-stack` `sec-group` `sec` `sec-count` `panel` `tbl-wrap` `tbl` `tbl-check-col` `num` `inline-check` `task-row-btn` `is-sel` `is-done` `empty-state` `source-strip-meta` `badge` `badge--ok` `badge--warn` `badge--plain` `mono` `det-card` `det-top` `det-title` `det-meta` `det-sec-title` `od-row` `quote` `kv` `conds` `cond-btn` `cond-box` `cond-text`

### G-3 结构 vs 假内容

**骨架（必须照搬）**

1. `section.stage[data-stage="task"][hidden]` → `.stage-bar` + `.pane#task-pane`；`.pane` 下仍是两个并列 `.pane-stack`（列表 / 详情），互斥机制与工作页完全相同（4827-4829）。
2. 表格是原生 `<table>`，包在 `.tbl-wrap`（横向滚动）里，直接放在 `.panel` 内；`tbody#task-tbody` 为空，行全由 JS 注入。**列序固定 5 列**，第 1 列表头是空 `<th class="tbl-check-col" aria-label="完成状态">`。
3. 行单元 `tr` 的 class 是**状态修饰位**：`is-sel`（当前选中）与 `is-done`（已完成），两者可并存，靠 4790-4792 拼装。
4. 第 1 列是 `button.inline-check[role=checkbox][aria-checked][aria-label="切换「标题」完成状态"]`，勾选图标是子节点而非样式伪元素。
5. 第 2 列是 `button.task-row-btn[data-task-id]`——标题是可点按钮，不是链接；行本身另有点击处理器（4801），所以按钮内必须 `stopPropagation`（4786），勾选按钮同样（4773）。这个「行可点 + 内层按钮可点」的双层点击是结构，必须保留。
6. 空态 `.empty-state#task-empty[hidden]` 与表格**同容器互斥**：`emptyEl.hidden = list.length > 0`（4759）。空态自带复位按钮 `#btn-task-reset`。
7. `.source-strip-meta` 说明带挂在 `.sec-group` 末尾、`.panel` 之外（2538），不是表格的 caption。
8. 详情与工作页共用同一套 `article.panel.det-card` 骨架（`.det-top` / `.det-title` / `.det-meta` / `h3.det-sec-title` 分区）。分区固定三个语义：`从哪来`（`.quote`）、`卡在哪`（`dl.kv`）、`她做过的`（`ul.conds` 只读变体）。
9. 只有存在 `ticketId` 时才追加 `.btn--primary` 的跨页跳转（4866-4873），点击先 `switchTab('work')` 再开详情——这是 F/G 之间的唯一硬连接。
10. 「她做过的」复用了 `.conds > li > .cond-btn`，但用 `div` 而非 `button`、且加 `cursor:default`（4909），表示只读历史条目。这是同构但不可点的变体，不要误接交互。

**假内容（必须丢弃）**

1. `#task-summary` `任务 · 5 条在列`（2503）与 `#task-due-today` `2 条今天到期`（2505）——写死计数，真实来源 4744-4745。
2. `#task-list-meta` 文案 `行首可直接勾选完成，点击标题看卡点`（2522）——操作说明，保留结构但按最终交互重写；它不是数据。
3. `.source-strip-meta` 演示句 `她做的两条都带工单号，点开详情可直接跳回对应工单的执行与回执。`（2538）——写死了「两条」，属演示文案，丢弃。
4. 表头 `标题/状态/到期/归属` 是列名骨架，保留；但列宽/列序若与真实字段不符，以真实字段改名，不要新增列。
5. 5 条任务 seed（3272-3365）全部丢弃：`给 Verge 的转发答复`、`补 16:00 评测会纪要`、`把三层纸色并成一套 token`、`日报 worker 改读时区`、`daily 三处占位空态收口`，以及 `11-27`/`今天`/`11-26`/`11-25`、`dueRank`、`11-25 21:08 建`、`quote`、`kv`（`等`/`截止`/`关联`/`依据`/`卡在哪`/`进度`/`执行`/`归属`）、`doneList` 全部例句。
6. 空态句 `当前筛选下没有匹配的任务。`（2534）与 `#btn-task-reset` 的 `清除筛选`——结构保留，文案按真实筛选维度写。
7. `aria-label` 模板 `切换「${t.title}」完成状态`（4770）——保留模板形状，含义换成真实标题。
8. 演示动作：`data-ask-prompt` 模板（4859）、`showToast` 文案（4776/4853）、`#btn-task-sort` 的按钮文案在 `按到期`/`按状态` 之间互换（4924）、`#btn-task-mine` 的 `aria-pressed` 初值——都是本地假行为的产物，不写进结构说明。
9. 三态排序权重表 `{'进行中':1,'待办':2,'完成':3}`（4752）是实现细节而非结构，排序字段必须换真实优先级（真实数据里可能没有「状态」这个维度）。

### G-4 真数据落点

| 重复单元 | 字段 → 节点 |
| --- | --- |
| 行 `tr.is-sel? .is-done?` | 完成态 → 第 1 列 `button.inline-check[aria-checked]`（同时决定是否含 `svg > use[href="#i-check"]`）；标题 → 第 2 列 `button.task-row-btn` 文本（`data-task-id` = 任务 id）；状态 → 第 3 列 `span.badge`（进行中 `badge--ok` / 待办 `badge--warn` / 完成 无修饰 `badge`）；到期 → 第 4 列 `td.num`；归属 → 第 5 列 `td` 纯文本 |
| 表头 `thead` | 5 个 `th`，第 1 个永远是空 `th.tbl-check-col[aria-label]`，其余是列名 |
| 详情卡 | `.det-title` ← 标题；`.det-meta` ← 状态 / 到期 / 归属 / 创建时间（4 个独立 `span`，`·` 分隔）；`h3.det-sec-title` 三处固定文案；`.quote` ← 来源原话 + `time`；`dl.kv` ← 卡点字段成对 `dt`/`dd`；`ul.conds` ← 已完成动作清单，每条 `.cond-text` |
| 卡头 `.det-top` | 返回按钮固定；`.od-row` 内依次 `问 Diva`（ghost）、完成态切换（secondary）、可选 `查看工单 {ticketId}`（primary，仅 `ticketId` 非空时） |

计数类落点：页头「总条数」与「今天到期数」都从过滤后的列表派生；到期是否为「今天」由真实时间比较决定，不要沿用字符串 `'今天'` 判断。

---

## H 悄悄话

静态骨架 2547-2606；渲染 4948-5086；数据 3367-3415。

**重要事实（与任务书假设不符，以本文件为准）**：悄悄话页**不使用** `.crow` + `.det-sec-title` + `.insight/.insight-why/.insight-link`。它的列表单元是 `.wh`，依据区是 `.ev-list/.ev-item`，分区头是 `.sec > h2`，没有 `det-sec-title`。`.insight` 系列只存在于 Today 页（2402-2430，属另一块范围）。`.crow` 在本页只出现在「最近处理」小节（5039-5043）。详见文末「附」。

### H-1 母版原文片段

**H-1a 阶段头 · 2547-2560（verbatim，14 行）**

```html
        <section class="stage" data-stage="whisper" hidden>
          <div class="stage-bar">
            <div class="stage-meta">
              <strong id="whisper-summary">悄悄话 · 3 条等你决定</strong>
              <span>·</span>
              <span id="whisper-perm-count">永久忽略的 2 条不再提</span>
            </div>
            <div class="stage-actions">
              <button class="btn btn--ghost btn--compact" type="button" id="btn-whisper-refresh">
                <svg class="od-icon" style="--od-icon-size:13px"><use href="#i-refresh"/></svg>
                <span>刷新</span>
              </button>
            </div>
          </div>
```

**H-1b 主体上半：列表节 + 规则折叠节 · 2562-2590（verbatim，29 行）**

```html
          <div class="pane">
            <div class="pane-stack">
              <div class="sec-group">
                <div class="sec">
                  <h2>她注意到的</h2>
                  <span class="sec-count">接受会派工单</span>
                </div>
                <div class="panel" id="whisper-list"></div>
                <p class="source-strip-meta">她只在这三种地方写悄悄话：重复的动作、错过的截止、她判断错的地方。</p>
              </div>

              <div class="sec-group">
                <div class="sec">
                  <h2>她按什么写</h2>
                  <span class="sec-count">三条规则</span>
                  <div class="sec-end">
                    <button class="tog-btn" type="button" aria-expanded="false" aria-controls="sec-rules" aria-label="收起或展开写作规则">
                      <svg class="od-icon" style="--od-icon-size:14px"><use href="#i-chev"/></svg>
                    </button>
                  </div>
                </div>
                <div class="panel" id="sec-rules" hidden>
                  <ol class="rule-list">
                    <li>只在你可能改主意的地方写。已经定死的事不写。</li>
                    <li>每条必须带依据；没有依据就不写。</li>
                    <li>你不决定，就一直留在这里。永久忽略之后不再提。</li>
                  </ol>
                </div>
              </div>
```

**H-1c 主体下半：最近处理节 · 2592-2606（verbatim，15 行）**

```html
              <div class="sec-group">
                <div class="sec">
                  <h2>最近处理</h2>
                  <span class="sec-count" id="recent-wh-count">2 条</span>
                  <div class="sec-end">
                    <button class="tog-btn" type="button" aria-expanded="true" aria-controls="sec-recent-wh" aria-label="收起或展开最近处理">
                      <svg class="od-icon" style="--od-icon-size:14px"><use href="#i-chev"/></svg>
                    </button>
                  </div>
                </div>
                <div class="panel" id="sec-recent-wh"></div>
              </div>
            </div>
          </div>
        </section>
```

**H-1d 渲染：条目头 + 依据区 + 动作行前半 · 4959-5000（verbatim，42 行）**

```js
    for (const w of state.whispers) {
      const card = el('div', { class: 'wh' }, [
        el('div', { class: 'wh-top' }, [
          el('span', { class: 'badge badge--plain', text: w.type }),
          el('span', { text: w.sub }),
          el('time', { text: w.time })
        ]),
        el('h3', { text: w.title }),
        el('p', { text: w.body })
      ]);

      const evList = el('div', { class: 'ev-list', hidden: 'true' });
      for (const item of w.ev) {
        evList.appendChild(el('div', { class: 'ev-item' }, [
          el('span', { class: 'k', text: item.k }),
          el('span', { class: 'v', text: item.v })
        ]));
      }

      const evBtn = el('button', { class: 'btn btn--ghost btn--compact', type: 'button', 'aria-expanded': 'false' }, [
        el('span', { text: `依据 ${w.ev.length} 条` }),
        svgIcon('i-chev', 12)
      ]);
      evBtn.addEventListener('click', () => {
        evList.hidden = !evList.hidden;
        evBtn.setAttribute('aria-expanded', String(!evList.hidden));
      });

      const askBtn = el('button', {
        class: 'btn btn--ghost btn--compact',
        type: 'button',
        'data-ask-prompt': `关于悄悄话「${w.title}」，如果我接受派单，工单范围怎么定最稳妥？`
      }, [
        svgIcon('i-msg', 12),
        el('span', { text: '问 Diva' })
      ]);

      const actRow = el('div', { class: 'wh-act' }, [
        evBtn,
        askBtn,
        el('span', { class: 'gap' })
      ]);
```

**H-1e 渲染：决策按钮分派 + 结果条 + 最近处理 · 5002-5044（verbatim，43 行）**

```js
      if (w.decision === null) {
        const accBtn = el('button', { class: 'btn btn--primary btn--compact', type: 'button', text: '接受' });
        accBtn.addEventListener('click', () => acceptWhisper(w));
        const ignBtn = el('button', { class: 'btn btn--secondary btn--compact', type: 'button', text: '忽略' });
        ignBtn.addEventListener('click', () => {
          w.decision = 'soft-ignore';
          renderWhispers();
        });
        actRow.append(accBtn, ignBtn);
      } else if (w.decision === 'soft-ignore') {
        const undoBtn = el('button', { class: 'btn btn--ghost btn--compact', type: 'button', text: '撤销' });
        undoBtn.addEventListener('click', () => {
          w.decision = null;
          renderWhispers();
        });
        const permBtn = el('button', { class: 'btn btn--danger btn--compact', type: 'button', text: '确认永久忽略' });
        permBtn.addEventListener('click', () => permIgnoreWhisper(w));
        actRow.append(undoBtn, permBtn);
      }

      card.append(actRow, evList);

      if (w.decision === 'accept') {
        card.appendChild(el('div', { class: 'wh-result', text: `已接受，已派工单 ${w.dispatchedId}（可在「工作」查看）。` }));
      } else if (w.decision === 'soft-ignore') {
        card.appendChild(el('div', { class: 'wh-result', 'data-tone': 'warn', text: '已暂时忽略。再点一次「确认永久忽略」才会归档不再提。' }));
      } else if (w.decision === 'perm-ignore') {
        card.appendChild(el('div', { class: 'wh-result', 'data-tone': 'mute', text: '已永久忽略，后续梳理不再提及。' }));
      }

      listEl.appendChild(card);
    }

    const recentEl = $('#sec-recent-wh');
    recentEl.textContent = '';
    $('#recent-wh-count').textContent = `${state.recentWhispers.length} 条`;
    for (const r of state.recentWhispers) {
      recentEl.appendChild(el('div', { class: 'crow' }, [
        svgIcon(r.kind === 'accept' ? 'i-check' : 'i-close', 14),
        el('h4', { class: 'crow-title', text: r.title }),
        el('span', { class: 'crow-meta', text: r.time })
      ]));
    }
```

**H-1f 接受后写入工单的字段形状 · 5048-5063（verbatim，16 行）**

```js
    const id = 'T-' + state.nextTicketNum++;
    w.decision = 'accept';
    w.dispatchedId = id;
    state.tickets.unshift({
      id,
      title: `${id} ${w.ticketTitle}`,
      status: '等回执',
      running: true,
      meta: `派于 ${nowHM()}`,
      owner: '她',
      links: [
        { k: '来源', v: `悄悄话 · ${w.type}` },
        { k: '依据', v: w.ev[0] ? `${w.ev[0].k}：${w.ev[0].v}` : '上下文观测' }
      ],
      quote: { text: w.body, time: `悄悄话 · ${w.time}` }
    });
```

### H-2 class 清单

`stage` `stage-bar` `stage-meta` `stage-actions` `btn` `btn--ghost` `btn--primary` `btn--secondary` `btn--danger` `btn--compact` `od-icon` `pane` `pane-stack` `sec-group` `sec` `sec-count` `sec-end` `tog-btn` `panel` `rule-list` `source-strip-meta` `wh` `wh-top` `wh-act` `wh-result` `ev-list` `ev-item` `k` `v` `badge` `badge--plain` `gap` `crow` `crow-title` `crow-meta` `tab-cnt`

### H-3 结构 vs 假内容

**骨架（必须照搬）**

1. `section.stage[data-stage="whisper"][hidden]` → `.stage-bar` + `.pane > .pane-stack`。**本页没有详情层**，只有一个 `.pane-stack`，不做钻取。
2. 三个 `.sec-group` 顺序固定：她注意到的（列表）/ 她按什么写（规则，默认折叠）/ 最近处理（历史）。这是「待决 → 判断标准 → 已决」的固定叙事，不是可换序卡片。
3. 折叠控制统一是 `.sec > .sec-end > button.tog-btn[aria-expanded][aria-controls]`，指向同组内的 `.panel[id]`。全站通用监听在 3771-3780，用 `aria-expanded` 与 `target.hidden` 双向同步。规则节 `aria-expanded="false"` + `.panel[hidden]` 成对，最近处理节 `"true"` + 无 `hidden`。
4. 条目重复单元 `div.wh`，内部顺序固定：`.wh-top`（`.badge.badge--plain` 类型 + 来源子类 `span` + `time`）→ `h3`（标题）→ `p`（正文）→ `.wh-act`（动作行）→ `.ev-list`（依据，默认隐藏）→ `.wh-result`（决策结果条，可选）。
5. `.wh-act` 的按钮顺序是结构：**依据按钮 → 问 Diva → `span.gap`（弹性占位，把决策按钮推到最右）→ 决策按钮 1~2 个**。`.gap` 不能省，省了两个次级按钮会贴在决策按钮上。
6. 依据区是 `.ev-list > .ev-item > span.k + span.v`，默认 `hidden`，由 `evBtn` 的 `aria-expanded` 同步（4982-4985）。依据按钮文案 `依据 N 条` 的 N 必须等于真实条数。
7. 决策是**三态机**，每态对应固定按钮组与固定结果条：

| decision | 动作按钮（`.wh-act` 右端） | 结果条 `.wh-result` |
| --- | --- | --- |
| `null`（待决） | `接受`（btn--primary）+ `忽略`（btn--secondary） | 无 |
| `soft-ignore`（暂缓） | `撤销`（btn--ghost）+ `确认永久忽略`（btn--danger） | `data-tone="warn"` |
| `accept` | 无 | 无 data-tone |
| `perm-ignore` | 无 | `data-tone="mute"` |

   这是两级「忽略」：先软忽略、再永久忽略，中间可撤销。结构上必须保留两级，不能合成一个「忽略」。
8. 「最近处理」复用 `.crow` 只读三件套：图标按 kind 二选一（`i-check` / `i-close`）+ `h4.crow-title` + `span.crow-meta`。
9. 页签徽标 `#whisper-badge`（2290，`span.tab-cnt`）挂在台账 tab 上而非本页内，数量 = 待决数，为 0 时隐藏（4951-4952）。移植时徽标要跨组件到 tab 层。
10. 接受后会把工单写进工作页的数据源（5051-5063），字段形状即 F 页工单卡所需字段：`id/title/status/running/meta/owner/links/quote`。这是 H→F 的数据契约，必须对齐。

**假内容（必须丢弃）**

1. `#whisper-summary` `悄悄话 · 3 条等你决定`（2550）与 `#whisper-perm-count` `永久忽略的 2 条不再提`（2552）——写死计数，真实来源 4953-4954。
2. `.sec-count` 的 `接受会派工单`（2567）——常量说明，可保留为静态标签（它声明了产品的因果），但不要当数据。
3. `.source-strip-meta` 演示句 `她只在这三种地方写悄悄话：…`（2570）——文案属产品规则描述，结构保留、措辞需与真实触发条件一致。
4. `.sec-count` `三条规则`（2576）——写死条数，应随真实规则数变化或删除数字。
5. `ol.rule-list` 三条（2585-2587）——**产品规则文本，不是业务数据**。若真实规则不是这三条，必须整体替换；不要当假数据删成空列表，它是这一节唯一内容。
6. `#recent-wh-count` `2 条`（2595）——写死，真实来源 5037。
7. 3 条悄悄话 seed（3368-3410）全部丢弃：`修正/我判断错的地方/我把答复截止读成了 11-28/…`、`观察/重复的动作/你连续三天在 23:00 后改同一份文档/…`、`建议/同义的两条/TODOLIST 里两条其实是一条/…`，以及每条 `ev` 的 `Gmail`/`TODOLIST` 键值对和 `ticketTitle`。
8. `recentWhispers` 两条（3413-3414）`接受：给日报加一条时区自检` / `永久忽略：把简报改成每周一次`——丢弃。
9. 演示决策结果文案（5025/5027/5029）——三句是结果条的**文案槽位**，结构保留，措辞按真实状态重写；其中 `（可在「工作」查看）` 是跨页指引，若 F 页不存在要一并删。
10. `nextTicketNum: 2418`（3108）与 `'T-' + n` 自增（5048）——假序号生成器，真实工单号由后端给。
11. `data-ask-prompt` 模板（4990）——演示话术，只保留「带对象上下文的提问」这个意图。

### H-4 真数据落点

| 重复单元 | 字段 → 节点 |
| --- | --- |
| 条目 `div.wh` | 类型 → `.wh-top > span.badge.badge--plain`；来源子类 → `.wh-top` 第 2 个 `span`；时间 → `.wh-top > time`；标题 → `h3`；正文 → `p`；依据条数 → 依据按钮内 `span` 文本 `依据 N 条`；依据 → `.ev-list` 内每条一 `.ev-item`，`span.k` 是来源名、`span.v` 是原文摘录；决策态与结果条 → 见 H-3 第 7 条的状态表 |
| 规则节 `#sec-rules` | `ol.rule-list > li` 一规则一 `li`；`.sec-count` 的条数由 `li` 数量派生 |
| 最近处理 `.crow` | 图标 → `use[href]`（接受/忽略二选一）；结论 → `h4.crow-title`；时间 → `span.crow-meta`；`.sec-count#recent-wh-count` 由条数派生 |
| 页签徽标 `#whisper-badge` | 待决数（`decision` 为 `null` 或 `soft-ignore`），0 时 `hidden` |

---

## 附：`.insight` 系列的真实归属（越界记录，仅定位不展开）

任务书把 `.insight` / `.insight-why` / `.insight-link` 归入 H，实际只在 **Today 页「想了解」节**：静态 2402-2430，内容 2413-2429，三条演示条目 2414/2419/2424 结构同构：

```html
                  <div class="insight">
                    <button class="insight-link" type="button" data-preview="insight-ds4">ds4 的 4-bit 量化在 3090 上掉多少</button>
                    <p>评测里 4-bit 掉 6 个点，长上下文那一档掉得更多；显存从 21G 降到 11G。</p>
                    <div class="insight-why">为什么推给你：<b>你上周问过 3090 够不够跑长上下文。</b></div>
                  </div>
```

（verbatim 2414-2418，5 行；2419-2428 是另两条同构条目，内容属假数据。）

它与悄悄话的差别是根本性的：`.insight` 是**纯入口卡片**（标题按钮 + 摘要 `p` + 一句「为什么推给你」），没有依据明细、没有决策按钮；`data-preview` 打开的是预览面板（预览数据在 3461-3480）。所以 H 页不能按 `.insight` 建模，反之 Today 也不能用 `.wh`。Today 页其余结构由另一块负责，此处不展开。

---

## 没能确认的地方

1. **后端字段名与类型**：原型只有前端 `state` 形状（3196-3415），没有 API 契约。真实接口会不会把「成功条件」和「她做过的」放在同一字段、`links` 是否是 `{k,v}` 数组、`decision` 是否真为四态枚举，均无法从原型确认。
2. **进度百分比来源**：`pct` 在渲染时四舍五入算出（4549），无法确认后端是否直接给百分比；若后端给的是权重而非条数，`.prog-fill` 与文本分母必须改用真实口径。
3. **状态枚举全集**：任务只用 `进行中/待办/完成` 三态映射徽标（4763），工单只用 `running` 布尔挑 `badge--accent`（4583）。真实系统是否有 `阻塞/取消/失败` 等状态、如何配色，原型没给。
4. **可访问名称**：三个 `.stage` 都没有 `aria-label` / `aria-labelledby`；`.tab` 与 `.stage` 之间没有 `aria-controls` 关联（2285-2291 仅 `data-tab`）。无法确认移植时是否需要补齐，原型没表态。
5. **详情钻取的可返回性**：F/G 的详情只靠 `hidden` 切换（4629/4827），没有 history、没有 URL 同步、没有 Esc 关闭，也没有移动端返回手势。产品是否要求深链/刷新保持，未确认。
6. **`.pane-stack` 的滚动与高度归属**：原型靠 CSS 处理，`#work-detail-view` / `#task-detail-view` 为空容器，内部只有一张 `det-card`。长详情（多条条件 + 长 kv）是否存在滚动容器、滚在哪一层，本次只读了结构，未在浏览器里验证。
7. **悄悄话是否分页**：`state.whispers` 是有限数组，列表一次全渲染（4959-5033），无分页/虚拟滚动/上拉加载。真实待决数很大时的策略无法从原型确认。
8. **`soft-ignore` 是否计入待决徽标**：4950 把 `null` 与 `soft-ignore` 都算 pending，但 H-3 的状态表里 soft-ignore 已有「撤销 / 确认永久忽略」按钮，即已决策。这是原型自己的口径，是否就是产品语义，未确认。
9. **`.rule-list` 的真实来源**：三条规则是硬编码静态文本（2584-2588），不确定是否应由后端/配置下发。
10. **`#whisper-badge` 归 0 后隐藏**：`badge.hidden = pending === 0`（4952），原型同时把文案改成「已全部处理」。0 条时这一页是否还该可达，未确认。
