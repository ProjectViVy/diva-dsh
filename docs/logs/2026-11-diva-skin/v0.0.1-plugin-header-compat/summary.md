# v0.0.1-plugin-header-compat diva 皮肤下插件顶部栏不跟随主题

- 状态：done（**待重启验收**）
- 范围：`plugins/{memory,dsh-mempalace,dsh-evolution,dsh-laputa,dsh-see-now}/…/client.js`、`scripts/lib/surfcore-panel.mjs`、`plugins/dsh-vivy-studio/theme.css`、`TODOLIST.md`、本目录
- 验证：见 `verification.md`（`npm test` 1646 项 1637 过 0 失败 9 跳过；SurfCore 集成 25/25；皮肤 CSS 19/19；六个面板改动前后逐像素测量）
- 未验证：3082 真面板重启后的观感（本轮改的是启动期注入的 CSS 与生成文件，**需重启**）；深色皮肤与其余四个 oh-dsh 调色板下的观感（只验了 diva）
- 回滚：`git checkout -- plugins/dsh-vivy-studio/theme.css scripts/lib/surfcore-panel.mjs`，各插件仓 `git checkout -- src/client.js`；再跑一次 `npm run setup:surfcore`（需先 `npm run stop`）恢复生成的适配器客户端

## 主人报的问题

「修一下 diva 主题的不兼容现象，例如在插件中，会发现顶部栏部分不能很好适应主题。」

## 根因（两类，都是**写死的蓝色**）

1. **插件面板顶栏把品牌色写成了字面量**。`memory` / `dsh-mempalace` / `dsh-evolution` / `dsh-laputa` / `dsh-see-now` 五个面板的 `<x>-head` 都是同一条
   `background:linear-gradient(135deg,rgba(47,111,237,.10),rgba(255,122,162,.07) 58%,transparent)`——
   蓝 10% → 粉 5.8% 的 Fluorite（vivy）品牌渐变。它不认识 `data-dsh-skin`，所以切到 diva 之后顶栏仍是冷蓝紫，压在暖白纸面上。
   实测 `#ebeff8`（235,239,248）对 diva 的 `#fffdfa`，一眼能看出是另一套配色。
   同一批字面量还用在 `info` 徽章（`rgba(47,111,237,.35/.1)`）和输入框聚焦环（`rgba(47,111,237,.16)`）上。
2. **两处把「冷色底」写死成了静态 token**：
   - SurfCore：固定（pin）的上游客户端把 `.qbw-head` 的渐变写死在 `plugins/surfcore/…/lib/client.js` 里，是另一种蓝（`rgba(31,111,235,.10)`）。该仓只读，只能走既有的适配层。
   - `dsh-context`：`src/client/styles/base.css` 把 `--lc-canvas` 指向 `--dsw-static-neutral-bluish-75`（静态 token，任何皮肤都改不了它），「上下文洞察」整页因此是冷灰 `#f1f3f5`，而页面其余部分是暖纸。

## 改了什么

1. 五个插件顶栏改成**从 shell 的品牌 token 派生**：
   `linear-gradient(135deg,color-mix(in srgb,var(--<p>-brand) 10%,transparent),color-mix(in srgb,var(--<p>-brand) 5%,transparent) 58%,transparent)`。
   `--<p>-brand` 原本就是 `var(--dsw-alias-brand-primary)`，于是 diva 下是珊瑚、vivy 下是青绿、四个 oh-dsh 调色板下各自跟随——
   一处改动，六个皮肤都对。`info` 徽章与聚焦环同样换成 `color-mix(... var(--<p>-brand) …)`。
2. SurfCore 走**既有维护层** `scripts/lib/surfcore-panel.mjs` 的 `panelShellCss`（不改只读子模块）：给 `.surfcore-panel .qbw-head`
   加一条更具体的规则，渐变改由 `var(--dsw-alias-brand-primary)` 派生。它是生成文件的上游，重新生成后生效。
3. `dsh-context` 不改固定版本的第三方仓，改在皮肤层：diva 规则里把 `.lc-ov-page` 的 `--lc-canvas` 重新指向 `var(--dsw-alias-bg-base)`。
   只改这一个变量，面板自己的排版、间距、描边一概不动。

## 影响面

- 用户可见：diva 下六个面板的顶部栏与页面同属一套暖色；其余皮肤仍显示各自的品牌色（不再统一成蓝）。
- 皮肤无关的那部分（间距、边框、字号、`info` 徽章的语义）未改。
- 重启要求：**是**。`theme.css` 与 SurfCore 适配器客户端都在进程启动时读取/生成，改文件不会热更。
  （五个插件自己的 `client.js` 由服务端按文件读取下发，刷新即可见；本轮已在真实面板上逐面板截图验证过。）

## 为什么不是「把所有蓝色都删掉」

蓝色本身不是错的——vivy 皮肤的品牌就是青绿，四个 oh-dsh 调色板也各有品牌色。错的是**绕过 token 写死一种蓝**。
所以修法是让它们读 `--dsw-alias-brand-primary` 并跟随皮肤，而不是把颜色抹平成同一片灰。
