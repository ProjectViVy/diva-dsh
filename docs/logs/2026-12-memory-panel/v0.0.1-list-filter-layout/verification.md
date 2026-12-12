# 验证（DV-MEM-016）

机器：Windows，项目根 `C:\Users\Administrator\Desktop\diva-dsh`；Node 直跑（本机 `node --test` 多进程 runner 受沙箱 spawn 限制）。

## 1. 测试

```sh
node --check plugins/memory/src/client.js plugins/memory/src/service.mjs scripts/render-panel.mjs   # 0
node tests/memory-plugin.test.mjs                     # 241 例：240 绿 / 1 红（见下「环境失败」）
node tests/memory-actmem.test.mjs                     # 18 / 18
node tests/vivy-module-standard.test.mjs              # 10 / 10
```

新增 6 例（`tests/memory-plugin.test.mjs:3731-3913`）：

| 用例 | 覆盖点 |
| --- | --- |
| `memory list is ordered by time, newest first by default` | 默认 `createdAt` 降序、置顶/重要度不插队；切 oldest 严格升序；importance 档仍可用 |
| `memory list filters by keyword, platform, clarity, archive state and flag` | 五类筛选各自命中、状态行计数跟着变 |
| `memory list names the active filters when nothing matches and can clear them` | 无结果点名筛选值、`清空筛选` 恢复 |
| `memory list marks archived records and counts them in the archive filter` | `已入档` 徽章；归档筛选选项带条数（仅在用 1 / 仅已入档 1） |
| `memory list folds long text per row and expands on demand` | 只有长文出「展开全文」；折叠是类名、正文仍在 DOM；展开/收起切换 |
| `memory list page size changes rows per page and returns to the first page` | 60 条默认 50 → 第 2 页 10 条；切 100 后一页放完且回第 1 页 |

既有用例改动：`memory panel pages large cards…` 的翻页按钮文字从 `记忆上一页/记忆下一页` 改为 `上一页/下一页`（2 处），其余断言不变。

**环境失败（非本轮引入）**：`QQ sync purge refuses a symbolic-link source…` 在 `fs.symlinkSync` 抛
`EPERM`——Windows 沙箱不允许建符号链接，失败发生在测试自己造夹具那一步；本轮没碰 QQ purge 代码，同一原因在改动前也能复现。

## 2. 反向验证（证明新测试有牙）

| 故意改坏 | 结果 |
| --- | --- |
| `LIST_DEFAULTS.sort` 改回 `'importance'` | `memory list is ordered…` 红（顺序变成 11-03 / 11-02 / 11-01） |
| `listMatches` 关掉「仅在用」的 `retiredAt` 判断 | `memory list filters…` 红（归档筛选后 2 条 ≠ 1 条） |
| 两处恢复 | 两条都绿 |

## 3. 静态渲染（真实面板源码 + 合成 fixture）

命令：

```sh
node .artifacts/panel-render/make-memory-fixture.mjs                 # 282 条合成记录（无真实记忆正文）
node scripts/render-panel.mjs --plugin memory --fixture .artifacts/panel-render/memory.fixture.json --out artifacts/panel-render/after/memory.html
node scripts/render-panel.mjs --plugin memory --source .artifacts/panel-render/before-client.js \
  --fixture .artifacts/panel-render/memory.fixture.json --out artifacts/panel-render/before/memory.html
```

改前源码来自 `git -C plugins/memory show HEAD:src/client.js`；改后是工作树 `plugins/memory/src/client.js`。
同一 fixture、同视口，`oil_ui_shoot` 逐张截图（`evidence/*-report.json` 是工具输出）：

| 图 | 视口/状态 | 结果 |
| --- | --- | --- |
| `before-1440.png` | 1440×900，改前 | 首屏是统计/常驻/记录表单，列表在视口外；另报 1 处既有对比度（`26%` 2.28:1，本轮修） |
| `after-1440.png` | 1440×900，改后 | 首屏即工具条 + `共 282 条 · 第 1 / 6 页` + 时间线行，**首行是最新一条（fixture 里 2026-12-12 06:37）**；行是同层分隔线（不再卡片套卡片）；时间在 meta 首位；无控制台错误、无横向溢出 |
| `after-1440-dark.png` | 深色 | 同上；原生勾选框随 `color-scheme` 变深，行与外卡明暗方向与浅色一致 |
| `after-460.png` | 460×980（`report.json` 记录 size=460x980、zoom=1，按 10.5px kicker 实测确认不是缩放图） | 工具条两列、行头不折、正文与标题对齐；无横向溢出 |
| `after-filtered.png` | 关键词「合成」+ 平台 QQ | `筛选后 115 条 · 共 282 条`，首行 2026-11-29，`已入档` 徽章 |
| `after-empty.png` | 关键词「不存在的关键词」 | 空态点名筛选 + 唯一的 `重置筛选`；单页时不再挂翻页器；批量卡紧随其后 |
| `row-zoom.png` | 单行 2 倍裁切 | 折叠三行末尾有 `…`、`展开全文` 是正文末尾的文字按钮、右侧只剩「置顶 / 遗忘」 |

lint 只剩 1 类：`p.mp-kicker` 10.5px（`vivy-module-dev` 规格本身规定的 kicker 字号），不修。

## 4. 独立视觉评审

派全新子 Agent 盲审 6 张图（改前/改后/深色/窄屏/筛选/空态），标准＝`vivy-module-dev` 规格 + 现有视觉语言，不打分。
它的结论是「方向对了七成，还不算布局对了」，给出 4 条必改 + 5 条建议。处理如下：

| # | 评审意见 | 处理 |
| --- | --- | --- |
| 必改 1 | 时间排在 meta 末位、位置随前面 token 漂移，时间线读不出来 | **已改**：`<time>` 提到 meta 首位（每行同一条竖线）+ 升到次级色；其余字段用 `· ` 分隔（`2026-11-10 01:09 · [记忆卡] · #2hwcg · 本机 · 清晰 · 重要度 40`） |
| 必改 2 | 每行红色「遗忘」连成竖带，动作区比标题响 | **已改**：`遗忘` 从 danger 降为 ghost（确认弹窗还在，安全性不变）；`展开全文` 移出动作区 |
| 必改 3 | 卡片套行卡（双层盒子）、行与筛选差 2–3px、深色层级反转 | **已改**：列表行改同层行（`mp-list-row`：无底/无圆角、1px 分隔线、hover 用 bg-layer-1），行左缘与筛选控件同一条线；概览里的 `mp-rec` 仍是卡片，不受影响 |
| 必改 4 | 三处口径不一致（`共/当前` 两个数字、`全部分类`、`清空筛选` vs `重置筛选`） | **已改**：默认只显示 `共 N 条`，筛选时 `筛选后 M 条 · 共 N 条`；`全部标记`；空态也统一叫 `重置筛选` |
| 建议 1 | 翻页离手远；0 结果仍显示 `第 1/1 页` | **部分改**：页码移到顶部状态行（`第 X / Y 页`），单页时不再渲染底部翻页器；默认每页仍 50（与主人看到的「1 / 6 页」一致） |
| 建议 2 | 截断没有省略号、末行孤字 | **已改**：折叠处会出 `…`（评审那张图里正文只有 360 字、三行刚好放得下，所以当时看不到省略号；fixture 加长到 900 字后复验）；`text-wrap:pretty` 避免孤字 |
| 建议 3 | 筛选区 225px 高、首屏只露 4 行 | **未改**：筛选就是这轮要的东西，收进「更多筛选」会把核心能力藏起来；已把重置移到状态行、压缩了间距。接受首屏 4 行的代价 |
| 建议 4 | `展开全文` 让右侧按钮组左右跳 | **已改**：`展开全文/收起` 改成正文末尾的 `mp-linkbtn` 文字按钮，右侧固定「置顶 / 遗忘」两项 |
| 建议 5 | 筛选小标题 3.8:1 偏淡 | **未改**：高于工具 3:1 阈值，动它要改全局 `.mp-field` 标签色（会牵连设置页），不在本轮范围 |

评审另有一条**证据质疑**：「after-460 不是真 460 视口，是 1000px 布局缩到 46%」。核对 `report.json`：`size: 460x980`、`zoom: 1`，
且同一次 lint 把 kicker 量成 10.5px（缩放图不会得到真实 CSS 字号）——截图是真 460 视口；评审测到的「4 列筛选 / h1 9px」与图不符
（图为两列、h1 19px），按截图为准。

改完重拍 6 张（`evidence/` 已更新），复跑：`node --test-name-pattern="memory panel|memory list" tests/memory-plugin.test.mjs` **31/31**、
全量 `node tests/memory-plugin.test.mjs` **240 / 241**（唯一红仍是环境符号链接）。

**交付后主人 18:20 的反馈**：他打开面板，第一眼是 `归队简报 · 2026-11-10 09:09 · 第 6 轮`，问「我最新的记忆卡呢」。
核对数据：那张卡没丢，是最早一条；最新一条是 `记忆卡 · 12-12 17:36 #fn49he`（第 6 页最后）。这是默认排序选错方向，
不是数据问题。已把默认改为**最新→最早**（`LIST_DEFAULTS.sort='newest'`，下拉顺序同步），最早→最新保留；
测试 `memory list is ordered by time, newest first by default` 与证据图同步重拍。当前这一轮（18:20）的卡要等本轮结束才写。

## 5. 未验证

- 真机 3082：重启 + Ctrl+F5 后的实际观感与交互（见 `acceptance.md`）。
- 真实 282 条数据上的筛选条数（静态渲染用合成数据，条数分布接近但不是真值）。
- 独立评审只看了静态图：hover/键盘焦点/展开收起的过渡、真实长文在 460 宽的折叠行数未在真机验。
