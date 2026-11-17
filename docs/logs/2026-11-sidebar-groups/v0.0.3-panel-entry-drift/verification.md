# 验证：v0.0.3-panel-entry-drift

运行环境：macOS，工作区 `/Users/mastwet-macmini/Desktop/dsh-superagent-template`，DSH 沙箱 `workspace-write`。
`node --test` 会为每个测试文件 spawn 子进程，本沙箱下不可用，因此下面用「直接执行测试文件」取证。

## 1. 插件测试（直接执行，不 spawn）

```
node tests/vivy-sidebar-core.test.mjs   →  9 pass / 0 fail
node tests/vivy-skin-css.test.mjs       → 10 pass / 0 fail
node tests/vivy-tone.test.mjs           →  0 fail
node --check plugins/dsh-vivy-studio/sidebar-core.js
node --check plugins/dsh-vivy-studio/verify-skin.mjs
```

`vivy-sidebar-core.test.mjs` 新增的一条：

```
✔ a panel row is recognised whether or not the shell wraps it
```

它钉住三件事：源码里出现 `panelEntry`（认得包装形状）、用 `[class*="panelRow"]` 找行按钮、从 `nav.children` 收集行；并断言源码里不再有 `:scope > button`。

`vivy-skin-css.test.mjs` 的改动：

```
✔ the header is drawn as a panel row, not as a caption
   — 钉 min-height:32px、padding: 5px calc(var(--dsh-sidebar-row-padding,12px) - var(--dsh-sidebar-paint-inset,3px))
     border-inline: var(--dsh-sidebar-paint-inset,3px)，并显式禁止 min-height:36px / padding:7px 这类硬编码
✔ the member indent tracks the shell row padding instead of assuming it
   — 钉 padding-left: calc(22px - var(--dsh-sidebar-row-padding, 12px))
```

## 2. 故障复现（jsdom，跑真实 `sidebar-core.js`）

`.artifacts/dom-diag.mjs`，只换行形状、脚本不动：

```
--- DSH <= 0.2.1-rc.5  (裸 button 行，旧指针)
  rowsOf() sees        : 7 row(s) 插件,自动化任务,相遇,会话洞察,上下文洞察,记忆,更多
  group headers        : core,tools
  nav attrs            : data-diva-rail=true data-diva-core=expanded data-diva-tools=expanded
--- DSH 0.2.2-rc.3    (行被 div.panelEntry 包住，当前指针，**修改前**)
  rowsOf() sees        : 0 row(s) (none)
  group headers        : (none)
  nav attrs            : data-diva-rail=null data-diva-core=null data-diva-tools=null
  rows marked as members: (none)
```

这就是用户报告的「组织没打理好」。同一脚本在修改后对两种形状都给出一致结果（7 行、两个头、三个成员标记）。

## 3. 行为回归（jsdom，14 项）

`.artifacts/group-behaviour.mjs`，用真实注册顺序（surfcore 10 / superagent 10 / 自动化任务 10 / memory 12 / mempalace 13 / laputa 14 / evolution 15 / dsh-context 20）构造 0.2.2-rc.3 结构的 nav：

```
  ok   two headers inserted among the shell rows — 11 children for 9 rows
  ok   core header sits directly above its first member
  ok   tools header sits directly above its first member
  ok   the More launcher stays after both groups — more 10, tools 8, last 10
  ok   More was not pulled in front of the headers
  ok   core collapses on click — collapsed
  ok   tools stays open
  ok   core header reports aria-expanded=false
  ok   core state persisted
  ok   tools collapses independently
  ok   each group keeps its own state
  ok   the nav settles instead of feeding its own observer — 0 mutation(s)
  ok   an empty group takes its header with it
  ok   and leaves no state attribute behind
all behaviour checks passed
```

最后两条覆盖了「取消固定最后一个工具面板后空组自撤」，以及观察者不会自己触发自己（0 mutation）。

## 4. 真实布局几何（Chrome，oil-ui 截图 + `getBoundingClientRect`）

Playwright 的 chromium 未安装（`chrome-headless-shell-1228` 缺失），`channel: 'chrome'` 又被沙箱拒在 Chrome 的 Crashpad 目录与 ProcessSingleton socket 上，所以改用两段不依赖 Playwright 的取证：

- fixture：DSH 的**源码** `SidebarRoot.module.css`（未 hash 的类名，`grep` 出的 `--dsh-sidebar-*` 就是它定义的）+ 本仓 `theme.css` + 0.2.2-rc.3 行标记 + 真实 `sidebar-core.js`
- 渲染：`oil_ui_shoot`（真实 Chrome），页面内脚本读 `getBoundingClientRect()`

```
rail: false
headHeight: 32        rowHeight: 32
headPad: "5px 9px"    rowPad: "5px 38px 5px 9px"   （38px 是 wide 行的 unpin 让位）
headInset: 12         residentInset: 12            （VIVY心核 与 插件 同缩进）
memberInset: 22                                     （成员比常驻行深一级）
headToolInset: 12                                   （VIVY工具 与 心核 同缩进）
chevronRightGap: 12   headRight: 212               rowRight: 212（头部与行同右缘）
```

窄栏（`root.collapsed`，56px）同一 fixture：

```
headDisplay: "none"     headHeight: 0
rowHeight: 36           memberWidth: 36
residentInset: 10       memberInset: 10     （成员与常驻行同缩进，无我们自己的缩进）
memberGlyphW: 16
```

截图（`VIVY心核` 折叠前后、以及 56px 窄栏）：分组头是行、成员缩进一级、收起后只剩另一个组、窄栏里两个头一起隐藏而成员图标仍在。

## 5. 没验的

- **端内真实像素**：运行实例（PID 45497）内存里是旧脚本，本会话由它托管，未重启；需 `npm run stop && npm start` 后按 `acceptance.md` 走一遍。
- **`verify-skin.mjs` 全量 101 项**：受 Playwright/chromium 缺失限制，未跑。探针本身已按新结构改写并通过 `node --check`。
- **`npm test` 全量**：`node --test` 需要 spawn，本沙箱拒绝；只跑了与本改动直接相关的两个测试文件。
