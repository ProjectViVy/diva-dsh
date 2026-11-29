# v0.13.0 日常左栏输入条：聚焦只有一个框，且不再是红框

- 状态：已交付（服务端已热加载，无需重启）
- 范围：`plugins/dsh-daily/client.js` 的一条样式块 + `tests/daily-client.test.mjs` 一条回归用例
- 验证：`node --test tests/daily-client.test.mjs` 59 项 55 过 0 失败 4 跳过；`tests/daily-today.test.mjs` 一并 80/76/0/4；`npm test` 1602 项 1593 过 0 失败 9 跳过；真 Chrome 聚焦前/后 3 倍截图 + 像素量算（见 verification.md）
- 未验证：窄窗 <1080px；深色/其他 skin（daily 自带固定浅色调色板，不随 skin 变）；键盘 Tab 进入时的观感（只实测了点击）
- 下一步：无
- 回滚：把 `.dl-composer-pill:focus-within` 与 `.dl-composer-pill .dl-input:focus-visible` 两条规则恢复为
  `border-color:var(--dl-accent);box-shadow:0 0 0 3px rgb(228 96 62/.14)` 与删掉后一条；或 `git checkout -- plugins/dsh-daily/client.js`

## 这次修的是什么

主人 2026-11-18 报：diva 左侧栏进入的「日常」板块，输入框**点击之后**有红色框标，而且**内外两个边框**。

两个独立原因叠加：

1. **两层聚焦**。`.dl :focus-visible`（优先级 0,2,0）给焦点里的 `textarea` 自己画了
   `outline:2px solid var(--dl-accent)`，而 `.dl-input{outline:none}` 只有 0,1,0，压不住它；
   外面 `.dl-composer-pill:focus-within` 又给胶囊画了一圈边框 + 光晕。于是内外各一个框。
2. **红得不对**。内层那个 outline、外层那圈光晕都是 `--dl-accent`（珊瑚红 `#e4603e`）。
   在这页里珊瑚红是发送键与 error callout 的颜色，聚焦不是失败态，用它当框标语义错位。

## 改法（最简方案 + 一个备选）

**采用**：聚焦只留胶囊这一层，`.dl-composer-pill:focus-within` 的边框从珊瑚红换成墨色发丝线
（`--dl-ink-2`，对纸面 5.31:1），外围 3px 光晕换成中性淡光并与原来的 `--dl-shadow-sm` 合并；
再加一条 `.dl-composer-pill .dl-input:focus-visible{outline:none}`（0,3,0，稳压通用规则），
把内层那个框关掉。不动 `.dl :focus-visible` 本身——按钮、页签仍要有键盘焦点。

**备选（未采用）**：反过来，留 textarea 的 outline、去掉胶囊那层。弃用理由：胶囊才是这页
「输入框」的边界（14px 圆角），去掉它以后焦点框会变成胶囊内部一个 6px 圆角的小方框，层级更乱；
而且 `outline-offset:2px` 的小框贴在 14px 圆角里会显得歪。

依据：只改两条声明 + 一条覆盖规则，不加新 token、不加 JS、不动 DOM；`--dl-ink-2` 本来就在调色板里，
和整页「纸面 + 发丝线」的语言一致。
