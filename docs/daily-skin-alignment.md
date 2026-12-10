# 日常面板跟随 diva 皮肤

> 2026-12-10。范围：`plugins/dsh-daily` 的两个主面板（日常、个人助手）的视觉层，以及聊天区三个图标缺失的按钮。只改 `client.js` 的 CSS 常量与少数组件，不动布局、字号阶梯、信息密度、交互与数据。

## 为什么

日常面板是本仓唯一没有接皮肤的面板：全文件 `--dsw-*` 出现 **0 次**（其余 12 个插件都读这套 token），它自带两套硬编码调色——`--dl-*`（APP_CSS，56 个）与母版带来的 `--bg / --surface / --accent …`（SKIN_CSS，约 20 个）。

结果是整块面板和三处都对不上 diva 外壳：

| 项 | 日常面板（改前） | diva 皮肤 |
| --- | --- | --- |
| 画布 | `#f5f4ed` 暖米 | `#fffdfa` 纸白 |
| 强调 | `#c96442` 赤陶 | `#ea5560` 珊瑚；文字品牌色 `#cf3f63` |
| 标题 | Anthropic Serif 衬线 | 无衬线（手写贴字只用在品牌字上） |
| 焦点环 | `#3898ec` 蓝 | 品牌色 |
| 表面 | 统一圆角 + 模糊投影 | 不均圆角、铅笔边、无模糊的墨影 |

## 机制：两层，互不牵连

1. **皮肤无关层（必须）**：把两套变量的**定义**改成 `var(--dsw-alias-*, 现值兜底)`。规则一行没改，换皮肤 / 切深浅色自动跟随；没有 token 的环境（预览页、无皮肤的宿主）落到兜底值，行为不变。
2. **diva 专属层（可选）**：只在 `html[data-dsh-skin="diva"]` 下生效，用 `var(--diva-*, 兜底)` 读皮肤自己的手绘套件。切到别的皮肤时整层不生效，退回第 1 层的通用外观。

不重定义 `--dsw-*`，也不让面板依赖 `--diva-*` 才能看（两处都有兜底）。

## 映射（摘要）

| 日常变量 | 皮肤 token | 说明 |
| --- | --- | --- |
| `--dl-canvas` | `bg-base` | 画布 |
| `--dl-paper` / `-pure` / `-2` / `-3` | `bg-layer-1` / `bg-overlay` / `-2` / `-3` | 四层面 |
| `--dl-ink` / `-2` / `-3` | `label-primary` / `-secondary` / `-tertiary` | 文字三级 |
| `--dl-rule` / `-soft` / `-strong` | `border-l1` / `l2` / `l3` | 发丝线 |
| `--dl-accent` / `-on` / `-ink` / `-wash` / `-line` | `brand-primary` / `label-primary-foreground` / `brand-text` / `interactive-bg-hover-accent` / `state-business-tertiary` | 品牌 |
| `--dl-me` / `-line` | `specific-bubble` / `specific-bubble-highlight` | 用户气泡 |
| `--dl-ok` / `-warn` / `-danger` | `state-success-primary` ×72% 墨 / `state-warn-label` ×84% 墨 / `state-error-primary` ×84% 墨 | 状态**文字**；掺墨是为了守住 AA（见下） |
| `--dl-*-bg` / `-line` | `state-*-tertiary` / 主色 20–28% 透明 | 状态底与线 |
| `--dl-focus`、`--focus-border`、`--focus-ring` | `brand-primary`（环 35% 透明） | 焦点不再用蓝色 |
| `--bg / --surface / --fg / --muted / --meta / --border / --accent / --success / --warn / --danger / --ring-*` | 同上同源 | SKIN_CSS 那套原样桥接；`--surface-warm` 取 `bg-layer-2`（比 layer-3 更淡，二级控件的米色药片感因此降下去） |
| `--font-display` / `--font-body` | `--dsw-font-family` | 标题回到无衬线；手写只给品牌字 |
| `--elev-raised` / `--scrim` / skeleton | 墨色 / mask token | 投影与遮罩跟墨色走 |

状态文字为什么掺墨：diva 的 `state-*` 是状态色，不是正文色——`#2f9e6b` 在纸面只有 3.32:1、`#d94a4a` 4.11:1，直接当 12px 文字用会掉到 AA 以下。掺入 `label-primary` 后实测：成功 4.83 / 4.57（纸面 / 次层面），警告 5.19 / 4.90，危险 5.15（纸面）——三项都过 4.5。色相不变，深浅跟着皮肤。

## diva 专属层做什么

- **品牌字**：运行时品牌字是 `.brand-mark`（`ChatPane` 与窄栏 `mobile-bar` 两处；`.dl-wordmark` 只有 CSS、没有 DOM）。diva 下换成一只**系统楷体栈**（`Kaiti SC / STKaiti / KaiTi / 楷体 / Hannotate SC`），再兜 `Diva Lettering` 与 Georgia，并铺 `--diva-gradient` 渐变裁字。为什么楷体在前：皮肤的 WenKai 子集只收了 `DIVA` 等 48 个字形，没有小写 `d i v a`，逐字回落会落到 Georgia——真机上一行字两种笔。其它皮肤退回 Georgia 与强调色。
- **画布**：水彩（`--diva-watercolor`）铺在 `.app-shell` 上，diva 下把 `.chat` / `.ledger` / `.chat-head` / `.tabs` / `.mobile-bar` 的背景改透明，让同一份暖橙 / 玫红 / 珊瑚光透出来；面板里真正「有面」的东西仍是白卡。
- **白卡与气泡**：`.bub` 改成白卡（`--dl-paper`）+ 暖铅笔边 + 轻微不均圆角；「我」的气泡读皮肤气泡 token（`--dl-me` / `--dl-me-line`，diva 下是玫粉）；输入条 `.composer-box` 白底 + 珊瑚边 + 左右双向色光。
- **大表面**：弹窗 `dialog.claude-dialog` 用 `--diva-wobble-card` 的不均圆角 + 铅笔边 + 无模糊墨影；台账卡 `.dl .panel` 与历史横幅用小幅不均圆角（14×16）。页签、按钮、徽章、表格等控件保持原尺寸与圆角，只换颜色。
- 不做：不改布局、不加动效、不给小卡片套手绘边（密集列表会脏）、不用 `!important`、不碰上游三仓。

## 一处不是手的：聊天栏不是卡

原型里左栏是 `.dl-chat` 一张卡，重建后的运行时是 `.chat` 一块通栏（有自己的 `border-right`），`.dl-chat` 只剩 CSS。第一版把父类选择器写成了 `.dl-chat`，等于什么都没做；评审第一轮抓到，改成「画布透出 + 白气泡」这条路——聊天栏本来就不是卡，硬套卡面会改变布局。

## 图标

| 位置 | 症状 | 原因 | 修法 |
| --- | --- | --- | --- |
| 对话头「新建聊天」 | 无图标 | `icon('plus')` 传的是 `ICON` 的键，sprite 里没有 `plus` | `i-plus` |
| 对话「展开更早」 | 无图标 | `icon('chev')` 同上 | `i-chev` |
| 输入条「发送」 | 无图标 | `icon('send')` 同上 | `i-send` |
| 个人助手失败态 | 警告图标空白 | `AssistantShell` 没挂 `<Sprite/>` 母版 | shell 里补 `<Sprite/>` |

回归：`tests/daily-client.test.mjs` 增加一条「图标名必须是已定义的 sprite」的静态用例（`icon('…')` 字面量、`SOURCE_ICON`、`CMD_ICON` 全查），写错名字或删 symbol 直接红。

## 验收

- `node --check plugins/dsh-daily/client.js`
- `node --test --test-isolation=none tests/daily-client.test.mjs`（沙箱里 `node --test` 会 spawn 子进程、被命名管道拦下；用进程内隔离跑）
- `node tests/vivy-module-standard.test.mjs`、`node tests/vivy-skin-css.test.mjs`
- `node docs/design/diva-daily-ui/preview.mjs` 同步快照页 + 浅色 1440/900/680、深色 1440 对比图
- 真机 Ctrl+F5：四个页签、个人助手、月历 / ⌘K / 追溯三个浮层；三个按钮的图标出现；切到 vivy 皮肤与深色不塌

预览页说明：`docs/design/diva-daily-ui/*.html` 里注入了一块 `<style id="diva-skin-tokens">`，把 diva 的 `--dsw-*`（亮色 + 深色）摆在页面上，这样没有 skin-manager 也能看到真实结果。`preview.mjs` 只覆盖最后一个 `<style>`（生成的 CSS），注入块在它之前，不受影响；`--diva-*` 在这三页里没有定义，走的是同值兜底（手写贴字回落 Georgia）。
