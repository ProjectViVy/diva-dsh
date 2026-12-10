# DV-UI-034 工作看板「看板 / 卡片」视图切换

> 状态：实现 + 单测 + 静态渲染完成，待主人硬刷新验收（2026-12-10 08:4x）
> 需求原话（12-10 08:23）：「对日常->模式的工作->看板添加一个视图切换。切换后，具体的细项，变成标题+大卡片，纵向排布的样式。主要是持久化和进行中。接着是未开始，最后才是已完成。已完成和未开始允许收缩。」

## 结论

「日常 → 工作」的看板头右侧多了一组「看板 / 卡片」切换。看板保持原来的横向 Trello 列；卡片视图把分区重排成 **持久化 → 进行中 → 自定义 → 待办 → 已完成**，每个分区是一行标题 + 纵向排布的大卡片。待办（未开始）与已完成可按列收起，收起后只留标题、张数与展开键，其余分区常驻。视图与收起都是本地偏好，刷新后还在。

## 形状

- **切换控件**：`.wk-head` 动作区最前面的分段控件 `role=group`，两枚按钮 `aria-pressed` 表示当前视图，`#btn-work-view-board` / `#btn-work-view-cards`；默认看板。
- **卡片视图**：`renderBoardBody` 走 `renderBoardColumn` 的 `wk-col--cards` 变体；分区顺序由纯函数 `cardsOrderOf` 给出（kind 排序，同档保持原列序）。卡片加 `wk-card--lg`（15px 标题、最多 3 行备注、整行宽度），分区头 14px。
- **收起**：只有 `kind=todo|done` 有 `.wk-col-toggle`（`aria-expanded`），收起时 `.wk-col-body[hidden]` 隐藏卡片与「添加卡片」，列头保留张数与「编辑」。默认展开。
- **偏好**：`localStorage['dl.work.view']`（`board|cards`）、`localStorage['dl.work.fold.<columnId>']`（0/1）；读不到按看板 + 展开，不挡住页面。
- **切视图不动数据**：只改排版，不发请求、不改看板版本；「← 移列 / 移列 →」在卡片视图按屏幕上看到的分区顺序走（存储列序仍是宿主那套，保存后由 `cardsOrderOf` 重排显示）。
- **共用功能**：加卡 / 编辑卡 / 拖拽 / 移列 / 编辑或删除分区 / 末尾加分区，两个视图同一套 `boardCtx`，没有第二份实现。

## 没动什么

- 宿主路由与存储：`board.js`、`index.js`、`board-tool.js` 一行未改；看板文件格式、CAS、`daily_board` 工具面不变。
- 目标引擎、`GoalRecord`、记忆与人格：不碰。
- 默认四列标题仍是「待办 / 进行中 / 持久化 / 已完成」；需求里的「未开始」对应「待办」列，不改既有数据。
- 宽屏布局、深色变量、窄栏断点都沿用 `.dl` 既有 token 与类名。

## 验证摘要

- `node --check plugins/dsh-daily/client.js` → 0。
- `tests/daily-client.test.mjs` **89 项 / 85 通过 / 4 跳过 / 0 失败**（最终；08:40 首跑 86 / 82 / 4 / 0，改前 83 / 79 / 4 / 0，本轮新增 3 例；最终数字含并行会话 DV-UI-033 新增的 3 条悄悄话用例，本轮 3 例两次都绿）。
- `tests/daily-board.test.mjs` + `tests/daily-board-tool.test.mjs` + `tests/vivy-module-standard.test.mjs` → **47 / 47 通过**。
- 静态渲染（真实 `WorkView` + 插件 CSS，假 fetch）在 900 与 600 宽、卡片展开/收起与看板三种状态截图；`oil_ui_shoot` 报告无控制台错误、无横向溢出。证据在 `evidence/`。

## 未验证

- 3082 真宿主里的实际观感与点按：客户端改动，Ctrl+F5 即加载新 `client.js`，不需要重启宿主；但本会话没有通过登录门，未在真页面点过。
- 真机 localStorage 跨刷新（单测用内存版 localStorage 覆盖了读回逻辑）。
- 拖拽手感与拖到分区边缘的自动滚动（既有能力，本次未改）。
- 深色主题下的卡片对比度（静态页只截了浅色）。

## 并行会话

本轮进行期间，另一个会话（DV-UI-033，owner `session-b5687d07…`）在同一份 `plugins/dsh-daily/client.js` 与 `tests/daily-client.test.mjs` 里搬「悄悄话」。两边改的是不同区域（看板 vs 悄悄话），没有互相覆盖；08:48 复跑曾撞上它代码已落、测试未同步的 1 条失败，08:52 对方同步后整套回到 85 pass / 0 fail。

## 下一步

主人 **Ctrl+F5** → 日常 → 工作 → 点「卡片」→ 按 `acceptance.md` A1–A8 验收；过了改 done，未提交等主人决定。
