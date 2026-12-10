# DV-UI-035 交付摘要：日常面板跟随 diva 皮肤 + 修三处图标名

## 需求（主人 2026-12-10 08:26）

「统一日常版块的视觉设计语言：跟随主 diva 皮肤，并修复一批图标显示不出来的按钮。」
08:52 拍板：走「皮肤对齐 + diva 大表面」（token 全接 `--dsw-*`，diva 下再加品牌字、水彩画布、大表面手绘边；控件尺寸与布局不动）。

## 改了什么

| 件 | 改动 |
| --- | --- |
| `plugins/dsh-daily/client.js` | ① `--dl-*`（56 个）改成 `var(--dsw-alias-*, diva 兜底)`，深色块同样处理；② 新增「皮肤桥」：母版那套 `--bg/--surface/--fg/--muted/--meta/--border/--accent/--success/--warn/--danger/--ring-*/--font-*/--focus-*/--elev-raised/--scrim` 也接到同一批 token；③ 新增 diva 专属层（`html[data-dsh-skin="diva"]`）：`.brand-mark` 楷体 + 渐变裁字、水彩铺到 `.app-shell` 并让栏位透出、气泡改白卡、「我」的气泡读皮肤气泡 token、输入条白底珊瑚边、`.panel` / `dialog` / `.history-banner` 手绘边；④ 三个按钮的图标名 `plus/chev/send` → `i-plus/i-chev/i-send`；⑤ `AssistantShell` 补 `<Sprite/>` |
| `tests/daily-client.test.mjs` | 新增一例「sprite：每个 use 都有 symbol，字面量也都是已知 id」：扫 `icon('…')` 字面量、`SOURCE_ICON` / `CMD_ICON` 两张表，再渲染整页核对 `<use href="#x">` 与同树 `<symbol id="x">`；另断言日常页有 `#i-plus` / `#i-send`、`AssistantShell` 挂了 Sprite |
| `plugins/dsh-daily/README.md` | 视觉那一节改写成 token 桥 + diva 专属层的说法，并链到设计文档 |
| `docs/daily-skin-alignment.md`（新） | 为什么要改、两层机制、映射表、状态文字掺墨的实测比值、手绘层范围、图标根因、验收 |
| `docs/design/diva-daily-ui/*.html` | 三张快照页注入 `<style id="diva-skin-tokens">`（亮色 + 深色两套 diva token），让预览在没有 skin-manager 时也能看到真实结果 |
| `docs/logs/2026-12-daily-visual-unify/` | 本轮证据：改前 / 改后截图 + 拼图 |

## 关键不变量

1. **只换皮，不动骨架**：布局、字号阶梯、信息密度、交互、数据来源、路由一行没改；改的是变量定义与新增的两层覆盖。
2. **面板不重定义 `--dsw-*`**：只读；没有 token 的环境（预览页、无皮肤的宿主）落到 diva 兜底值，行为与改前一致。
3. **diva 层不绑死皮肤**：整层挂在 `html[data-dsh-skin="diva"]` 下，切到 vivy 就整层失效；`--diva-*` 全部带同值兜底。
4. **状态文字守 AA**：皮肤的状态色是状态色不是正文色（`#2f9e6b` 在纸面 3.32:1、`#d94a4a` 4.11:1），所以文字按「皮肤色 × 墨」掺到 4.5 以上（成功 4.83/4.57，警告 5.19/4.90，危险 5.15/4.90）；色相不变。
5. **焦点不再用蓝色**：`--dl-focus` / `--focus-border` / `--focus-ring` 全部走品牌色（环 35% 透明），`outline-offset:2px` 保留，焦点可见性不靠颜色也能看出。
6. **图标回归有测试**：写错名字（把 `ICON` 的键当 sprite id）或删 symbol 都会红。

## 并行与备份

另一个会话（DV-UI-033 悄悄话搬迁）在 08:30–08:49 改同一个文件；本轮在它最后一次写入（08:49:31）之后落。改前已备份到 `.artifacts/backups/daily-visual-unify-20261210-085234/`（client.js / tests / README）。

## 独立视觉评审（第一轮，2026-12-10 09:0x）

派了一个全新的看图子代理，按「像不像同一套皮肤、只允许换视觉层」评审，交回 7 条。确认并修掉的 4 条：

1. **`.dl-chat` 是死选择器**（blocker）：运行时左栏是 `.chat`，`.dl-chat` 只有 CSS。第一版把「对话卡手绘面」挂在 `.dl-chat` 上，等于没做。改法见下：聊天栏本来不是卡，走「画布透出 + 白气泡」，不再硬套卡面。
2. **水彩被不透明子层盖住**：`.dl` 上的 `background-image` 被 `.chat/.ledger/.tabs/.chat-head` 的实色背景整块遮住。改为把水彩铺到 `.app-shell`，diva 下这几层的背景改透明。
3. **品牌字真机会回落衬线**：皮肤 WenKai 子集只有 `DIVA` 等 48 字，没有小写 `diva`，而 `--diva-letter` 的兜底是 macOS 楷体名。改为面板自己带一只跨平台楷体栈（KaiTi / 楷体 在 Windows 上命中），再把 `Diva Lettering` 与 Georgia 兜在后面。
4. **用户气泡没吃到气泡 token**：`.msg--me .bub` 读的是 `--surface-warm`，`--dl-me` 只被废弃的 `.dl-bubble` 用。改为基类直接读 `--dl-me` / `--dl-me-line`（任何皮肤都跟自己的气泡色）。

同批顺手收的 1 条：二级控件的米色药片比纸面亮太多——`--surface-warm` 从 `bg-layer-3` 降到 `bg-layer-2`。

没修的 2 条（记录理由）：
- **两个铅笔色调并存**（页头/页签用中性 token 线，卡片用 diva 暖线）：diva 外壳本身也是这个分工（发丝线走 token，手绘面走 `--diva-rule`），不是错。
- **浮层没有遮罩**：预览页用 `open` 属性开弹窗，`::backdrop` 不画；真宿主走 `showModal()`，遮罩在（`--scrim` 已接到 `bg-mask-1`）。属于预览取证的限制，真机验收确认。

## 未做 / 限制

- 没碰 `--diva-*` 之外的皮肤专属资产：品牌心 SVG（`BrandHeart`）的渐变停点仍是原型的赤陶色，没改成珊瑚——它是一件品牌画，改动收益小于风险。
- 没做 `.dl-wordmark`：它只有 CSS、DOM 里用的是 `.brand-mark`，所以规则挂在后者上；`.dl-wordmark` 保持原样（死规则，不删是不扩大改动面）。
- 没跑全量 `npm test`：本机沙箱里 `node --test` 的 spawn 会被命名管道拦下，只有进程内隔离的套件能跑；改动面只在插件客户端。
