# v0.12.0·UI 全面改造 — W0+W1（视觉基座 + 控件/深色/浮层）

## 目标

把 `plugins/dsh-daily/client.js` 的纸墨从「冷白商务」换成母版（`docs/design/diva-daily-ui/daily-workbench-v1.html`）的**暖纸 + 赤陶**，字号标尺抬一档，补齐控件与深色，立起浮层基座。本包不动 JSX 结构、不动测试断言。

## 做了什么

1. **token 行重写**（`client.js:135`，39 → 51 个 token）：canvas `#f5f4ed`、paper `#faf9f5`（新增 `--dl-paper-pure` 给输入/浮层）、ink 四级（`#141413 / #5e5d59 / #87867f` + `--dl-ink-hover`）、rule 三级、accent `#c96442`（赤陶）与 `--dl-accent-on/-line`、语义色改母版系（ok `#17803f`、warn `#7a5c05`、danger `#b53333`）+ 各自 `-line`、`--dl-focus:#3898ec`、`--dl-sp-1..6`、圆角 16/12/8、阴影收敛为「1px 发丝 + 一层轻抬」。
2. **裸值归位**：CSS 段内 24 类硬编码色全部收进 token（含旧 `rgb(31 30 28/…)`、`rgb(228 96 62/…)`、`#ecebe6/#e2e0db/#cdcac4/#f0bfae` 等）；`color:#fff` 归到 `--dl-accent-on`，`background:#fff` 归到 `--dl-paper-pure`。修掉一处自引用 `--dl-violet:var(--dl-violet)`。
3. **字号标尺**：111 处 `font-size` 按 `11→11.5 / 12→13 / 12.5→13 / 13→14 / 13.5→15 / 14→15 / 15→16 / 18→19.5 / 19→21 / 22→24 / 26→28 / 30→32` 一次映射；token 级 caption 11.5 / small 13 / body 14.5 / h3 15 / h2 17 / h1 24 / display 28；行高 1.65→1.62；`.dl-app` gap 18→16、padding 22→20。
4. **控件补全**：`.dl-btn--accent/--secondary/--ghost/--danger/--compact`（`.dl-btn` 保持墨色实心主行动）、`.dl-g-badge` 补 `ok/plain` 两态、`.dl-kbd`、`.dl-switch`、`.dl-sec` + `.dl-sec-head`（可折叠分区头）、`.dl-tab-count`。
5. **浮层基座**：`.dl-dialog`（原生 `<dialog>`，wide/narrow 两档、head/body/foot、backdrop）+ `.dl` 上 `position:relative` + `.dl-toasts` 绝对定位在合成器上方（原来 `fixed;bottom:22` 会飘到宿主窗口上）。
6. **深色**：`body[data-ds-dark-theme] .dl{…}` 一套（bg `#141413`、surface `#1e1e1c`、fg `#faf9f5`、border `#2c2c2a`、accent `#d97757`），只跟外壳属性，不嗅探系统偏好。
7. **三个内部组件**（约 120 行，未接线，W3 起用）：`Dialog`（showModal/Esc/焦点回收，无 showModal 时退化 open 属性）、`ToastHost` + `pushToast`（模块级队列，≤3 条，role=status）、`Segmented`（≤680 单栏切换）。
8. **响应式**：≤680 补 `.dl-pane-switch` 首行（`order:-1`）、对话/台账按 `data-pane` 互斥；≤940 修掉「对话栏塌成一条」——`.dl-chat{min-height:46vh}` + 整栏可滚动。
9. **样式预览页**：`docs/design/diva-daily-ui/skin-preview.html`，从 `client.js` 抽 CSS 注入，含四态样例与浅/深切换，供每期截图复核（非真实面板）。

## 做到哪

W0、W1 代码完成；`tests/daily-client.test.mjs` 113 过 / 0 失败 / 4 跳过（与改动前一致，测试文件一行未动）。三档（1440/1280/900）+ 680 + 深色截图已出并存档。

## 下一步

W3 Today（日期导航、failed 态、分区折叠、48h 区、简报卡、今天值得看、问 Diva 预填）；W2（`/days` 只读路由 + 48h 窗口）并行交给 `host-days`，改动集中在 `index.js`/`sources.js`/两个测试文件。

## 未验证

- 没在真实宿主里看：所有截图来自样式预览页（`skin-preview.html`），不是 `http://127.0.0.1:3082` 的日常面板。真实面板里 `.dl` 的实际宽度、外壳顶栏与深色开关的联动都没实测。
- 没重启宿主（本轮不需要：`client.js` 只改 CSS，硬刷新即可；W2 的路由要等收尾那次重启）。
- 中文观感只在预览页判断过；`tests/daily-client.test.mjs` 只证明结构与类名没被破坏，不证明排版好看。
