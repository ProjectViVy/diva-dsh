---
name: vivy-module-dev
description: Use when building, extending or reviewing a VIVY/DIVA module panel under plugins/ — the page skeleton (header, tabs, cards), the numbers (type scale, spacing, control heights), the left-sidebar entry and its group, or judging whether an existing panel (MSP, a new plugin, a third-party one) matches the product look. Covers the panel standard, the sidebar group rules and the new-module checklist.
metadata:
  author: diva-dsh
  role: development-standard
---

# 写一个 VIVY 模块

**什么时候用**：新增 `main` 面板、改现有面板的排版、加/改左栏入口、决定新面板归哪一组、
评审一个「看起来不像 DIVA」的面板（MSP 就是反例）。
**什么时候不用**：只改文案、只改业务逻辑不动版式、纯服务端插件（没有 `main` / `sidebar.panellist` 注册）。

**规范只有一个执行面，就是这个文件**。数字写在这里；为什么这么定、候选方案与决策记录在
`docs/research/vivy-module-ui-and-sidebar-standard.md`（读它是为了改数字，不是为了开工）。
判据的执行面是代码与测试：`plugins/dsh-vivy-studio/sidebar-core.js`、`tests/vivy-sidebar-core.test.mjs`、
`tests/vivy-skin-css.test.mjs`。三者冲突时，**以测试与代码为准，回来改这里**。

**四条落地手段**：这个技能（怎么写）· `node scripts/new-panel.mjs`（生成骨架，别手打）·
`tests/vivy-module-standard.test.mjs`（漏登记分组或新面板没骨架就红）· `AGENTS.md` §7 的
`module-standard` 规则（开工前必读本技能）。

## 四条硬规矩（违反就不是 DIVA 的面板）

1. **版式必须落在类名上**：状态、间距、颜色都走 CSS 类 + `--dsw-*` token。不许把一整套样式写成
   JS 对象直接进 `style`（`dsh-msp` 就是这么写的：皮肤盖不上、主题抓不到、评审也看不出层级）。
2. **三态共用同一组类名**：`empty`（虚线框居中）、`alert`（`role="alert"` 的错误条）、`loading`（`hint` 文案或 `aria-busy`）。
   现状里空态做对了，加载态三份各写各的——新面板不要再加第四种写法。
3. **不重定义 `--dsw-*`**：112 个 `--dsw-alias-*` / `--dsw-specific-*` 归 `dsh-vivy-studio`（`theme.css`）与
   `dsh-skin-manager`；面板只能**读**它们，需要语义别名时按 §2 的映射块用自己的前缀（`--mp-`、`--mz-`…）。
4. **主面板必须同时有左栏入口**：`main`（keyed）+ `sidebar.panellist`（id/order/label）两处注册，
   **并在 `sidebar-core.js` 登记归属**（见 §4）。只注册 `main` 的面板在端内打不开。

## 1. 面板骨架

```
main.<prefix>-panel            height:100% · flex column · overflow:hidden · 13.5px/1.55
├─ header.<prefix>-head        kicker(10.5/700/大写/0.14em) · h1(19/660) · sub(12/次级色/max 660)
│                             右侧：状态点簇 / 动作按钮 · 底边 1px 品牌色渐变 · flex:none
├─ div.<prefix>-tabs           role=tablist · 横向可滚（隐藏滚动条）· roving tabIndex + ←→
│    └─ button.<prefix>-tab    role=tab · 12.5/500 · 激活 .on = 650 + 底边 2px 品牌色 + aria-selected
└─ div.<prefix>-body           滚动体：padding 14px 20px 26px · scrollbar-gutter:stable
     └─ div.<prefix>-panel      内容栈：max-width 1060px · margin 0 auto · gap 13
          └─ section.<prefix>-card  padding 13px 15px 15px · radius 12 · border 1px border-l2
                                    background bg-layer-1 · shadow 0 1px 2px rgba(16,24,40,.04)
                                    .<prefix>-card-title  14/660（右侧可放动作，space-between）
                                    .<prefix>-card-note   12/次级色
```

### 规格表（照抄，不要重新发明）

| 项 | 规格 |
| --- | --- |
| 根字号 / 行高 | 13.5px / 1.55，系统字体栈（`-apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`） |
| 内容列宽 | `max-width:1060px; margin:0 auto` |
| 滚动体留白 | `padding:14px 20px 26px`；`scrollbar-gutter:stable` |
| 字号阶梯 | 19 / 14 / 13.5 / 12.5 / 12 / 11.5 / 11 / 10.5 |
| 间距阶梯 | 13（卡片间距）/ 8（卡内块）/ 7（行内）/ 6（图标与字）/ 4（字段内） |
| 圆角 | 卡片 12 / 控件 8 / 徽章 999 |
| 输入、下拉、文本域 | 高 **31px**、12.5px、radius 8、`border-l3`、focus = `box-shadow:0 0 0 3px` 品牌 16%（不是 outline） |
| 按钮 | 高 **31px**、padding 0 12px、12px/550、radius 8；三变体 primary / danger / quiet；focus-visible 2px 品牌 outline |
| 状态点 | 7px 圆点 + 3px 外环 + 11px 文字（ok / warn / bad） |
| 徽章 | radius 999、11px、四色变体 |
| 卡片标题 | 14px / 660；说明 12px / 次级色 |
| 空态 | `1px dashed border-l3` + radius 10 + 居中 12px 三级色 |
| 断点 | `@media (max-width:760px)`：页面头改纵向、字号下调一档、按钮 30px、统计列两列 |

## 2. token 映射块（整段复制，前缀换成本插件自己的）

```css
.<prefix>-panel{
  --<p>-line:var(--dsw-alias-border-l2,rgba(127,127,127,.24));
  --<p>-line-strong:var(--dsw-alias-border-l3,rgba(127,127,127,.4));
  --<p>-brand:var(--dsw-alias-brand-primary,#2f6fed);
  --<p>-ok:var(--dsw-alias-state-success-primary,#1a7f4b);
  --<p>-warn:var(--dsw-alias-state-warn-primary,#a86a00);
  --<p>-bad:var(--dsw-alias-state-error-primary,#c43b3b);
  --<p>-fg:var(--dsw-alias-label-primary,#1f2329);
  --<p>-fg2:var(--dsw-alias-label-secondary,rgba(0,0,0,.64));
  --<p>-fg3:var(--dsw-alias-label-tertiary,rgba(0,0,0,.46));
  --<p>-bg:var(--dsw-alias-bg-base,#fff);
  --<p>-bg1:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.04));
  --<p>-bg2:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08));
}
```

这 12 个变量在 8 个插件里被逐字复制过，别改 fallback 的值：换皮肤时它们就是兜底。

## 3. 三态与错误

- **空态**：`<div class="<p>-empty">还没有…</div>`（虚线框），不要写「（空）」这种裸括号。
- **错误**：`<div class="<p>-alert danger" role="alert">` + 一句人话 + 重试/关闭按钮；不要只用红字提示。
- **加载**：`aria-busy="true"` + `hint` 文案；第一次加载不要闪空态。
- 写到这两个类名里的文字都算产品文案，要和页面其它文案同一语气。

## 4. 左栏入口与分组（最容易错的地方）

侧栏只有**三段**：常驻行、两个组，以及**不合组的野生行**：

| 区域 | 放什么 | 判据 |
| --- | --- | --- |
| 常驻行（在两组之上） | `日常`(-5)、`插件`(0)、`自动化任务`(10)，`更多` 在两组之后 | `sidebar-core.js` 的 `KEEP` + 结构性识别（见下） |
| `VIVY心核` | 产品面板：SurfCore、Superagent、记忆卡片、surfchannel、记忆宫殿、人格、进化、我看到了 | 命中 `HEART` 或图标声明 `data-vivy-group="heart"` |
| `VIVY工具` | 工具面板：个人助手、技能与连接器、上下文洞察、MSP | 命中 `TOOL` 或图标声明 `data-vivy-group="tools"` |
| 野生行 | 谁都没认领的面板 | 上面都不命中：不带头、不加行标记、不折叠、也不搬动 |

**判据优先级**（脚本 `sidebar-core.js`）：

1. **声明**：行内任意元素（通常就是你的图标 `<svg>`）带 `data-vivy-group="heart|tools"` —— 最高优先级，语言无关；
2. **结构**：行按钮带 `aria-haspopup="menu"` → 认作 `更多`；宽栏下整行没有取消固定按钮 → 认作固定面板行（`插件`）；
3. **标签白名单**：`HEART` / `TOOL` / `KEEP` 的中英文字面量（窄栏没有取消固定按钮时也靠它）；
4. **都不命中 → 野生**。2026-12-11 起心核也**不再是兜底**：没进白名单就没有组。

**位置不参与判据**（2026-12-11 起）。`order` 只决定插件之间的先后；脚本把**有组**的行搬进
它自己的组块（`sidebar-core.js` 的「成员列表的规范顺序」那一段），所以：

- `order` 落在另一组区间、或声明与位置不符时，行会被**移动**到它声明的那一组，而不是按位置改判
  （按位置改判会连整组一起吞掉：12-03 的 MSP、12-11 的 `IM机器人` 都是这个坑）；
- 野生行不参与那段排序：它留在 shell 给它的位置，两个组怎么折叠都不影响它。

**注册写法**（两处，缺一不可）：

```js
ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
  { name: 'sidebar.panellist', id: '<id>', order: <n>, label: () => '<中文名>' }, Icon))
ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: '<id>' }, Panel))
```

**声明写法**（推荐，语言无关、改标签也不掉组）：图标组件的根 `<svg ... data-vivy-group="heart">`
或 `"tools"`。

**order 区间（硬规矩，管组内先后与门禁口径）**：

- `VIVY心核` 成员：**10–16**（当前 10/10/10/12/12/13/14/15/16，同值按注册顺序）
- `VIVY工具` 成员：**17–29**
- ≥30 的面板：**必须**声明成 tools（标签进 `TOOL` 或图标带 `data-vivy-group="tools"`），
  否则门禁 `vivy-module-standard` 会先挡——它是产品错误（一个工具被放进了心核），不是渲染错误。
- 标签是本地化的：`HEART`/`TOOL`/`KEEP` 只认中文和英文，所以**新面板请用固定的产品名做标签**
  （如 `MSP`），不要把标签做成会变的翻译串；优先用图标声明。
- 代价说清楚：白名单是**按标签**认的，面板改名而不改白名单，它就从组里掉出去变成野生行。

**每加一个面板，必做三件事**：

1. 给它一个组：图标声明 `data-vivy-group="heart|tools"`，或把标签加进 `sidebar-core.js` 的
   `HEART` / `TOOL`；**不写就是野生行**，不会有人替你兜底；
2. `tests/vivy-sidebar-core.test.mjs` 的 `LABELS` fixture 加同一行，保持 fixture 与线上一致；
3. 跑 `node tests/vivy-module-standard.test.mjs` —— 它检查「注册了左栏入口却没登记分组」、
   「group 与白名单/order 区间对不上」和「新面板没有骨架」。

## 5. 新模块 checklist

- [ ] 起步用脚手架：`node scripts/new-panel.mjs <kebab-name> --title "中文名" --group core|tools`
      （已占用 order 会冲突时按提示改；它只生成骨架，接线仍需手工，见下）
- [ ] `package.json`：`dsh.bundle.patch` + `dsh.client { platform:'web' }` + `files` 覆盖 `src/client.js`
- [ ] `cordis.patch.yml`：按 id 插入本插件
- [ ] `index.js`：宿主入口，路由都在这里（客户端不放业务判断）
- [ ] `src/client.js`：`window.__ModuleLoader__.load({...})`，按 §1 骨架写，注册 `main` + `sidebar.panellist`
- [ ] 侧栏：给它一个组——图标带 `data-vivy-group="heart|tools"`，或标签进 `HEART` / `TOOL`；不写就是野生行。fixture 同步（§4）
- [ ] README：一节「面板」说明入口 id/order/标签与三态行为
- [ ] `scripts/setup-<name>.mjs` 接线 + `scripts/lib/component-setup.mjs` 的 `componentPackages()` 登记
- [ ] `tests/<name>*.test.mjs` 一条：注册项是 `main` + `sidebar.panellist`，且 label/order 符合本节
- [ ] 跑门禁：`node tests/vivy-module-standard.test.mjs`（漏登记分组、无骨架的新面板都会红）
- [ ] 真机验收：宽栏点开、收两组各一次、窄栏文件夹一次、刷新一次

## 6. 反例：MSP 的 10 条（不要这样写）

1. 用 JS 对象做样式（皮肤盖不上、评审看不出层级）
2. 没有页面头（只有一行 16px 标题，缺 kicker / 19px h1 / 状态簇）
3. 没有标签页（整页长滚动 6 段）
4. 容器不限宽、不是 flex 骨架（页面头会跟着内容滚走）
5. 分区套卡片双层盒子（`bg-layer-2` 里再套 `bg-layer-3`）
6. 标题阶梯缺档（没有 19 / 14 / 13.5 / 11.5）
7. 控件两套规格、无 31px 统一高、无 focus 环（全文件 `focus/outline` 命中 0）
8. 三态各写各的（加载=裸文案、空态=「（空）」、错误=红边 section）
9. 状态点是 8px 纯色块，没有文字与外环
10. token 前缀没落进容器，强调色用 `state-business-primary` 而不是 `brand-primary`
