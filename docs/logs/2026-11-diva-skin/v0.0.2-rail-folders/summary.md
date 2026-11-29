# v0.0.2-rail-folders 收起态：心核/工具改成文件夹，内容在右侧出卡

- 状态：done（**待重启验收**）
- 范围：`plugins/dsh-vivy-studio/sidebar-core.js`、`theme.css`、`verify-skin.mjs`、`tests/vivy-sidebar-core.test.mjs`、`tests/vivy-skin-css.test.mjs`、`TODOLIST.md`、本目录
- 验证：见 `verification.md`（皮肤单测 11/11、sidebar-core 20/20、`npm test` 1658 项 1649 过 0 失败 9 跳过；隔离实例 3099 真 Chrome + `verify-skin.mjs` **121 断言全过**）
- 未验证：3082 真面板重启后的观感（本轮改的是启动期注入的 CSS 与脚本，**需重启**）；深色皮肤下的卡片观感；其余四个 oh-dsh 调色板
- 回滚：`git -C plugins/dsh-vivy-studio checkout -- sidebar-core.js theme.css verify-skin.mjs`，`git checkout -- tests/vivy-sidebar-core.test.mjs tests/vivy-skin-css.test.mjs`；再 `npm run stop && npm start`

## 主人报的问题

「收起侧边栏的状态下，左侧的视觉混乱。请优化一下 diva 的主题，让收缩模式下，心核和工具板块归并整理功能依然可用，具体可以表现为，点击了之后在右侧出现，被归纳整理的内容。」

## 根因

`[data-diva-rail="true"] > .diva-core-head { display: none }`——观测到收起态（rail）时，两个分组标题**直接消失**。
于是 11 个面板图标（心核 7 + 工具 2 + 常驻若干）挤成一列没有任何标注的字形：分组存在过，但收起后等于不存在，
这正是「视觉混乱」的来源。分组功能并没有坏，是它在 rail 下被整段关掉了。

## 改了什么

1. **rail 下标题变成「文件夹」**：保留 36×36 的方形槽（沿用 shell 自己的 rail 几何），字形居中，
   右下角一个 5px 纸角标；打开时槽位压深、角标转成品牌色。标题的 caption 与 chevron 在 rail 下隐藏
   （36px 里放不下），但三个子元素仍然保留，宽版布局不用重建 DOM。
2. **成员在 rail 下退到卡片里**：`[data-diva-rail="true"] > .diva-core-row { display: none }`，
   列里只剩两个文件夹 + 常驻行——这就是「归并整理」在收起态的样子。
3. **卡片出现在右侧**：`#diva-group-pop`，`position: fixed`、`z-index: 900`（低于 shell 自己的
   menu/toast 1100），挂在 `<body>` 上（侧栏每一层祖先都会裁切 overflow）。尺寸与位置由脚本按
   **文件夹自己的 box** 量出来（`left = folder.right + 6`），并夹在窗口内；内容超过窗口高度时卡片自己滚动。
   卡片用的是 shell 的浮层语言：`--dsw-alias-bg-overlay` + `--dsw-elevation-prominent` + `--dsw-radius-md`，
   条目 `:focus-visible` 用 `--dsw-focus-ring-width`。
4. **点成员 = 点 shell 自己的那一行**：卡片里每个条目调用 `rowButtonOf(row).click()`，
   选中态、active 面板、面板槽全部仍归 React 管，卡片不持有任何状态。选完卡片自动收起。
5. **一个文件夹同时只开一张卡**，点另一个文件夹是「接管」而不是叠第二张；Esc 关闭并把焦点还给文件夹；
   点卡片外关闭。**rail 里开卡不写 `localStorage`**——那张开合偏好只属于宽版。
6. **卡片在宽度变化时不销毁**：宽版下 `display: none` 藏起来，`popOpen` 保留；
   退回 rail 时原样回来。（最初的实现一遇到宽版 pass 就 `popOpen = null`，导致卡「刚开就没」，见下。）
7. **单实例保护**：脚本开头 `if (globalThis.__DIVA_SIDEBAR_CORE__ === true) return`。

## 中途抓到的两个真 bug（都不是「应该没问题」）

1. **卡一开就没**。真 Chrome 里点文件夹，卡出现又立刻消失；jsdom 单测却是绿的。
   逐层插桩（给每条 `popOpen = null` 打标）后定位：`open === null` 分支无条件清 `popOpen`，
   而**宽版 pass 里 `open` 永远是 null**（宽版根本不找文件夹）。于是任何一次 incidental 的宽版 pass
   ——滚动、取消固定、shell 自己 re-render——都会把 rail 刚开的卡清掉。
   现在该分支只在 rail 下清理，宽版只 `hidePop`。
2. **脚本被跑了两遍**。同一张 nav 上两个 `diva-core-head`、两份独立的 `popOpen`，互相把对方的卡关掉。
   直接原因在 `verify-skin.mjs`：它把注入的脚本**再插一次**（页面本身已经跑过一遍）。
   这是测试工具的 bug，不是皮肤 bug——但它暴露了产品侧的真实脆弱点：脚本不幂等。
   两头都修了：`verify-skin` 不再重复注入，`sidebar-core.js` 加了单实例保护。

另外顺手修了 `verify-skin.mjs` 三处**早已存在、与本次改动无关**的失效断言：
- `groups: every resident row sits above the first group` —— 名字说「都在分组上方」，代码测的却是
  「都在第一个标题之后」；而 `日常`（dsh-daily，order −5）按设计就在分组**上方**。断言与设计互相矛盾，
  改成测真正的不变式：**没有常驻行被夹在分组成员中间**。
- `newSession` 探针用 `[class*="newSession"]` 抓到了第一个 span，而样式表刻意只作用于
  `button[class*="newSession"]`（注释里写着原因）——探针改成匹配 button。
- 分组字体探针用 `nav > button.panelRow`，DSH 0.2.2 之后所有行都包在 `panelEntry` 里，探针匹配不到任何东西，
  比较对象是 null，断言静默失效——改成与 `groupProbe` 相同的「包没包都能读」写法。
- 另：rail 检查之后再检查 diva 的 hero/composer，因为前面的「点成员」步骤把主页面切到了插件面板，hero 不在了；
  现在测完把主页面点回来。

## 取舍（多·快·好·省）

- **最简方案**：在已有的 DOM 增强里加一层「rail = 文件夹」语义 + 一张 body 上的固定卡，复用 shell 的 token 与浮层语言。
- **备选（未采纳）**：rail 下把图标按分组加分隔线/小标题。只有 36px 宽，放不下任何文字；且不满足主人要的
  「点击之后在右侧出现」。另一种是给分组做独立路由页，等于给一个导航动作开一个页面，重且偏。
- **依据**：改动只落在一个自有文件的 DOM 增强 + 一个样式表；不加依赖、不改上游、不加第二套设计语言。
  选择始终走 React 自己的行按钮，所以没有第二份选中状态要同步。
