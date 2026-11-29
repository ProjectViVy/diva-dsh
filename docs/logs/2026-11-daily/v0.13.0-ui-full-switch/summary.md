# v0.13.0·日常板块全量切换（S3–S11）

## 目标

把 `plugins/dsh-daily/client.js` 的日常板块**整体换成**母版高保真原型 `docs/design/diva-daily-ui/daily-workbench-v1.html` 的样子——不是「照着调」，是**全量切换**：母版 CSS 直接进产品，手写 CSS 只做 `.dl` 作用域内的胶水。

## 做了什么

1. **皮肤代管**：母版 CSS 由 `docs/design/diva-daily-ui/scope-css.mjs` 自动加 `.dl` 前缀生成 `scoped.css`，内联成 `SKIN_CSS`（`PORTED-SKIN:BEGIN/END` 之间，生成物、禁手改），后面接手写 `APP_CSS`（每条选择器都以 `.dl` 开头）。`--check` 校验「生成器 ↔ 内联」逐字节一致：**385 条规则 / 55639 字节**。
2. **断点换算**：母版按视口断（960 / 639），我们按容器断（`.dl` 是 `container-type:inline-size`），映射成 **760 / 480**（差 200px 是宿主侧栏）。`.dl` 自身的断点规则不能用 `@container`，生成器把它们退回 `@media` 并**提到容器块外面**（否则两条查询变成「与」关系）。
3. **结构对齐**：`.desk > .chat / .ledger`、`.tabs`（Today / 工作 / 任务 / 悄悄话）、`.stage`、`.pane`、`.sec`（`data-dl="sec"`）、`.row`（`data-dl="row"`）、`.mobile-bar`、`.segmented`；四页 + 三浮层（`DailyDialog` 原生 `<dialog>`、月历、追溯）全部按母版摆。
4. **深色**：`body[data-ds-dark-theme] .dl` 一套 26 个变量（暖炭底 `#141413`，来自 `DESIGN.md`——母版 HTML 本身没有深色块）。
5. **结构断言迁到钩子**：结构断言从「类名全等」迁到 `data-dl` / `data-tab` / 母版属性，迁移清单在 `assertion-migration.md`（12 行逐条 + 「未改动」四类 + 「丢弃的用例」理由）。
6. **四条守护**：① 皮肤三方一致（内联 === `scoped.css` === `buildSkin()`）；② `APP_CSS` 作用域（**递归解析生成物**，不 grep 源码）；③ 母版 sha256 未变；④ 六类 `data-dl` 钩子齐备（四页各取，不是只测 Today）。
7. **收口**：`{skip:!uiOn}` 遗留用例清零（删 4 / 解 2 / 新增 1 条红灯钉子）。

## 做到哪

- `tests/daily-client.test.mjs`：**191 / 191 / 0 / 0**（起点 S3 时 117 过 / 113 通过口径，逐轮涨到 152 → 171 → 178 → 187 → 191，`skipped` 从 4 收成 **0**）。
- `tests/daily-today.test.mjs`：32 / 32。
- 全仓 `node --test tests/*.test.mjs`：1868 / 1861 / 1 / 6 skipped——**唯一那条红不是本 Epic 的**（`tests/memory-actmem.test.mjs:175` 备份时序，文件 mtime 11-09）。
- 真机验收：11 项里 **9 通过、2 部分通过、2 未验证**（见 `acceptance.md`）。**R49 有数了**：窄面板 624 下 `showModal()` 开月历，`dialog` 实测 **608 × 868** = `100cqw − 16px`。**第 5 项**在 owner 批准后造了一条测试 schedule，改期 / 暂停 / 取消逐个点，宿主 `version 1→2→3→4`、`rule.at` 从 `04:12Z` 改到 `07:30Z`、状态 `scheduled→paused→cancelled`，回执与库记录一致。
- 快照与截图：`docs/design/diva-daily-ui/preview-shots/full/`（八张固定图 + narrow 八张 + `full-check.html` / `skin-preview.html` / `shell-check.html` 三页，CSS 105220 字节）。

## 下一步

1. **第 6、7 项**（目标推进、悄悄话两步忽略）要改真实进度与真实未决数，且没有可造的替代数据（造假的等于往真库里塞假数据），等 owner 明确授权。
2. **两条 `已取消` 的测试数据还留在任务列表里**：`E7 验收：核对端口 示例`（早前 E7 造的）与本轮验证用的 `[验收] v0.13.0 面板改期测试`。调度器没有删除接口（`cancel` 是「记录保留供追溯」），要清得走数据文件，等 owner 拍。
3. `git add docs/design/` 与快照入库要不要做，等 owner 拍（本 Epic 全程零 git 写操作）。

## 未验证

- **第 2 项「计数为 0 时整块不渲染」**：当前 18 条未决，构造 0 要把真实未决清干净。
- **第 3 项**：`›` 与「回到今天」未逐个点（`‹` 与横幅已验）。
- **第 8 项**：失败工单「重试」键未点（当前这条没有 ticket 可重试）。
- **第 9 项**：`Ctrl+K` 键盘开合未验（两次尝试都没打开；按钮打开已验，条目内容干净）。
- **母版完整性守护的磁盘级变异从未做过**：母版/README 有写保护（`EPERM`），只有内存级「加单字节重算哈希」的证明（R56）。
- **深色只验了当前宿主**：切到 Deep Current 拍完已切回 diva；没验其它深色皮肤下 `.dl` 的表现。
