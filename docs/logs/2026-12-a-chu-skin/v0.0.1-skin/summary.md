# DV-UI-036 交付摘要：「A厨」皮肤

## 需求（主人 2026-12-10 10:02）

「我们换下来的这套皮肤也挺好看的其实。可以做一个主题吗？主要是配色和风格。名字就叫做A厨就好，备注：是a厨，好核心哦！」
10:14 拍板：走「整套：配色 + 风格」。

## 改了什么

| 件 | 改动 |
| --- | --- |
| `plugins/dsh-skin-manager/src/client.js` | 新增 `ACHU_SKIN`（id `a-chu`、light pinned、112 token 全量、`note` 字段）；`CATALOG` 第二位；tile 渲染备注行（`.dsm-skin-note`）；A厨 下外壳主标题回衬线 + 选中色赤陶；intro 提一句 A厨 |
| `plugins/dsh-skin-manager/src/index.mjs` | `SKIN_IDS` 加 `a-chu`（宿主半身校验；不改这一行，选择存不下来） |
| `plugins/dsh-skin-manager/verify-skin-manager.mjs` | catalog 7 项 / 6 个注册调色板；`tokensFrom` 加停止标记（diva 与 A厨 相邻，否则两套 token 会串成一个 map）；A厨 的 base/accent/note/对比度断言；tile 数与备注行断言 |
| `plugins/dsh-daily/client.js` | 一行 `html[data-dsh-skin="a-chu"] .dl`：`--font-display` 回衬线、`--surface-warm` 回 `bg-layer-3` |
| `plugins/dsh-skin-manager/{README.md,package.json}` | 皮肤表加 A厨 一行、说明段补 A厨、描述改成「两个一等调色板 + vivy + 四个移植」 |
| `docs/a-chu-skin.md`（新） | 设计文档：来源、角色映射、风格层、接线位置、验证 |

## 关键决定

1. **回收，不是新造**：所有颜色都从旧日常面板那套 Lumen 值来（画布 `#f5f4ed`、卡 `#faf9f5`、墨 `#141413`、赤陶 `#c96442`、状态色原样），只把语义角色搬到外壳级的 112 个 token 上。
2. **全量 112 token**：与 diva 同构，避免「32 token 覆盖层」在外壳里留下别的皮肤的颜色。
3. **风格只做两处**：外壳主标题衬线 + 日常分区标题衬线/奶油药丸。diva 的手绘边、水彩、渐变字不搬过来——那是 diva 的身份。
4. **备注逐字**：主人原话「是a厨，好核心哦！」作为 `note` 字段，渲染在卡片名字下面；verify 里有一条断言挡手滑。
5. **浅色固定**：和 diva 一样 `scheme: "light"`，不跟系统深浅；A厨 的旧面板本来也只有一套亮色。

## 未做 / 限制

- 深色版没做（旧面板有深色 token，但这次只回收亮色；要做是下一件事）。
- 旧面板的蓝色焦点环没有还原：焦点统一走品牌色，避免同一个壳里两套焦点语义。
- 宿主半身改了 `SKIN_IDS`，**必须重启宿主**才认 `a-chu`；只 Ctrl+F5 不够。
- 全量 `npm test` 没跑（本机沙箱 spawn 限制，与近期几轮相同）。
