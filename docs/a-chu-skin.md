# A厨 皮肤

> 2026-12-10。把「日常」面板换下来的那套纸墨赤陶配色收成第三款一等皮肤：`id = a-chu`，显示名 **A厨**，浅色、固定不随系统深浅切换。备注（卡片上一行）是主人的原话：**是a厨，好核心哦！**

## 是什么

日常面板在 2026-12-10 之前带着自己的一套调色（Lumen 式工作台：暖灰纸底、白卡、赤陶强调、衬线分区标题）。那次「跟随 diva 皮肤」把它换成了宿主的 `--dsw-*`，旧配色只剩在 git 历史里。A厨 把那套配色放回外壳级：它不是新设计，是**回收**——画布、卡片、墨色、赤陶、状态色都取旧面板的值，只是铺到整套工作台。

| 角色 | 值 | 旧面板对应 |
| --- | --- | --- |
| 画布 | `#f5f4ed` | `--dl-canvas` |
| 卡片 | `#faf9f5` | `--dl-paper` |
| 次级面 / 三级面 | `#f2f0e8` / `#e8e6dc` | `--dl-paper-2/3` |
| 墨 / 次级 / 三级 | `#141413` / `#5e5d59` / `#7b7973` | `--dl-ink` 系列 |
| 发丝线 | `rgb(20 20 19 / 8–24%)` | `--dl-rule` 系列 |
| 品牌（填充按钮） | `#c96442` | `--dl-accent` |
| 品牌文字 / 链接 | `#a45236` | `--dl-accent-ink` |
| 用户气泡 | `#f7e4dc` / 边 `#ecd2c6` | `--dl-me` |
| 成功 / 警告 / 危险 | `#17803f` / `#7a5c05` / `#b53333` | `--dl-ok/warn/danger` |
| 焦点 | 品牌色（不是旧面板的蓝） | — |

112 个官方 token 全量给齐（与 diva 同构，逐个按语义换色），不是 32 个 token 的覆盖层——注册型调色板在样式表之前落成 body 内联变量，缺一个就会掉回其它皮肤的颜色。

## 风格（不只配色）

- **外壳**：A厨 下主标题回到衬线（旧面板的签名），选中文字是赤陶淡底。这两条挂在 `html[data-dsh-skin="a-chu"]` 下，写在 `dsh-skin-manager` 自己的样板块里；换到别的皮肤整段不生效。
- **日常面板**：A厨 下分区标题改回衬线、二级控件的底色回到 `bg-layer-3`（旧面板的「奶油药丸」）。只有这一条 `--font-display` / `--surface-warm` 的覆盖，其它仍是通用外观（手绘边只在 diva 下有）。
- 不做：不给 A厨 加 diva 的手绘边/水彩/渐变字——那是 diva 的身份，混过来就不是「换下来那套」了。

## 接线

| 位置 | 改了什么 |
| --- | --- |
| `plugins/dsh-skin-manager/src/client.js` | `ACHU_SKIN`（id/name/summary/**note**/preview/accent/112 token）；`CATALOG` 第二位；`SkinTile` 渲染 `skin.note`；A厨 的主标题衬线 + 选中色；intro 文案提一句 |
| `plugins/dsh-skin-manager/src/index.mjs` | `SKIN_IDS` 加 `a-chu`（宿主半身校验；**不改这里，选了也存不下**） |
| `plugins/dsh-skin-manager/verify-skin-manager.mjs` | catalog 断言 7 项；`tokensFrom` 加停止标记（否则 diva 与 A厨 的 token 会串）；A厨 的 base/accent/note/对比度断言；tile 数与备注行断言 |
| `plugins/dsh-daily/client.js` | `html[data-dsh-skin="a-chu"] .dl` 一行：`--font-display` 衬线 + `--surface-warm` 回 layer-3 |
| `plugins/dsh-skin-manager/{README.md,package.json}` | 皮肤表加一行、说明段补 A厨 |

选它的路径：`设置 → 皮肤 → A厨`。选择存在 `$DSH_HOME/skin-manager/preferences.json`，刷新后仍在。

## 验证

- `node --check` 四个文件全 0。
- `verify-skin-manager.mjs` 的源码级断言（不需要浏览器的那一段，`PANEL_URL` 指向死端口即可跑到）：
  catalog 7 项、两个半身 id 一致、6 个注册调色板、A厨 base/accent/note、两套 112 token、对比度：链接 4.96、次级文字 5.98、正文 16.72、白字在赤陶按钮上 3.90（全过阈值）。
- 预览页（把 A厨 token 注入 `full-check.html` 的副本）：1440 与 680 宽，无控制台错误、无横向溢出；与 diva 并排见 `docs/logs/2026-12-a-chu-skin/evidence/compare-diva-vs-achu.png`。
- 未验证：真机（宿主半身改了，必须重启才认这个 id）；皮肤面板七块 tile 与备注行的真机渲染；浏览器段的 verify（要 live token）。
