# v0.0.2 收起态文件夹 · 交付

## 改动的文件

| 文件 | 改了什么 |
| --- | --- |
| `plugins/dsh-vivy-studio/sidebar-core.js` | 单实例保护；rail 下标题变文件夹（`aria-haspopup`/`aria-controls`/`aria-expanded`）；`#diva-group-pop` 卡片的渲染、按文件夹 box 定位、夹在窗口内、Esc/外部点击收起、成员经 shell 行按钮点击；宽版 pass 只藏卡不清状态 |
| `plugins/dsh-vivy-studio/theme.css` | rail 下不再 `display:none` 标题，改成 36px 文件夹槽 + 角标 + 打开/active 态；成员在 rail 下隐藏；卡片与条目的样式（全部走 `--dsw-*` 官方 token，不依赖 `--diva-*`，因此六个皮肤通用） |
| `plugins/dsh-vivy-studio/verify-skin.mjs` | 新增 13 条 rail 卡片断言；去掉重复注入脚本（那是页面与测试各跑一份的根因）；修正三处早已失效的旧断言（常驻行顺序、`newSession` 探针、分组字体探针） |
| `tests/vivy-sidebar-core.test.mjs` | 新增 10 条 jsdom 行为用例，真跑脚本 |
| `tests/vivy-skin-css.test.mjs` | 新增 2 条（rail 标题不得 `display:none`；卡片必须是 shell 浮层） |
| `TODOLIST.md` | DV-UI-026 条目 |
| 本目录 | 四件套 + `evidence/` 4 张截图 |

未提交（按仓库规矩等主人发话）。

## 行为变化（写清楚，免得被当成 bug）

- **rail 下成员图标消失**，换成两个文件夹。这是本次要的「归并整理」：列里不再是 11 个无名字形。
- **rail 下点标题不再是折叠分组**，而是开卡。折叠偏好只属于宽版，rail 不写它。
- **卡里只列文字，不复制面板图标**。原因写在代码注释里：`上下文洞察` 的图标是带 `<mask id>` 的 SVG，
  克隆进卡后 `url(#…)` 会解析到仍藏在 rail 里的原件，渲染成一个实心黑块（第一版就是这样，截图抓到后改掉）。
  而且 rail 已经不显示成员图标了，卡里补图标反而怪。

## 依赖 / 兼容

- 不加依赖、不改上游、不改 profile 接线。纯 `plugins/dsh-vivy-studio` 内的改动。
- 卡片样式全部用官方 alias/specific token（`--dsw-alias-bg-overlay`、`--dsw-elevation-prominent`、
  `--dsw-radius-md`、`--dsw-focus-ring-width`…），没有一处 `--diva-*`，所以 vivy 与四个 oh-dsh 调色板
  会各自跟随——`vivy-skin-css` 的「groups survive every skin」用例把这条钉住了。
- 深色皮肤只做了 token 层面的保证，**没有逐皮肤截图**（见 verification.md 的未验证项）。

## 风险

- 卡片挂在 `<body>` 上靠 `position: fixed` 对齐文件夹。如果 DSH 之后给 shell 顶层加 `transform`
  或 `contain: paint`，`fixed` 会改参照系，卡会错位——这类失效会在 `verify-skin.mjs` 的
  「卡在 rail 右侧」那条断言里直接红出来。
- 文件夹的打开状态是**运行时状态**，刷新就没了（不进 localStorage）。宽版的分组折叠才是持久偏好。
  这是有意的：卡片是「临时看一眼这组有什么」，不是一个要记住的设置。

## 回滚

```sh
git -C plugins/dsh-vivy-studio checkout -- sidebar-core.js theme.css verify-skin.mjs
git checkout -- tests/vivy-sidebar-core.test.mjs tests/vivy-skin-css.test.mjs TODOLIST.md
npm run stop && npm start
```
