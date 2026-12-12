# v0.0.3 两个组都改成白名单：没认领的行一律野生

- 状态：已交付（实现 + 三个门禁全绿 + 2 条反向验证）；**待主人外部终端重启 + Ctrl+F5**
- 取代：同日 `v0.0.1-rehome`、`v0.0.2-placement`（都没上过真机）
- 范围：`plugins/dsh-vivy-studio/{sidebar-core.js,theme.css,verify-skin.mjs,README.md}`、`tests/{vivy-sidebar-core,vivy-module-standard,vivy-skin-css}.test.mjs`、`skills/vivy-module-dev/SKILL.md`
- 验证：`vivy-sidebar-core` **29/29**、`vivy-module-standard` **10/10**、`vivy-skin-css` **11/11**、`node --check` 4 文件 0；反向验证：未知行回落到 heart → 3 红且理由正确
- 未验证：3082 真机（需重启）、窄栏卡片、英/俄界面真机标签、`verify-skin.mjs` 的浏览器段（要真机 + playwright）
- 回滚：`git -C plugins/dsh-vivy-studio checkout -- .`；`git checkout -- tests/vivy-sidebar-core.test.mjs tests/vivy-module-standard.test.mjs tests/vivy-skin-css.test.mjs skills/vivy-module-dev/SKILL.md`

## 需求（主人 19:0x）

> 「不收纳进入 vivy 工具或者是心核，现有逻辑不应该是自动归档到 vivy 心核。心核也需要重新组织。
> 现有的心核，全部加筛选器，标签进 HEART 或图标带 `data-vivy-group="heart"`。让所有的新行全部野生。」

三件事：
1. **心核不再是兜底**，改成显式白名单（`HEART` 或图标声明 `heart`）；
2. **未认领的行保持野生**：不归组、不带头、不加行标记、不折叠、不搬动；
3. 组标识按主人的词改成 `heart`（原来是 `core`）。

## 形状

- `GROUPS`：`heart`（`data-diva-heart`、本地存储键**仍是** `dsh.vivy.sidebar.core.v1`）+ `tools`。
  键不改：那是主人会话里的事实，换名字会让「之前收起的心核」重启后自己展开。
- `HEART = /^(SurfCore|Superagent|记忆卡片|记忆宫殿|人格|进化|我看到了|surfchannel)$/i`，
  与 `TOOL` 对等；两张表都是**按标签**认，所以面板改名必须同步改表，否则会掉成野生行。
- `baseGroupOf` 返回 `null` 表示野生。`sync()` 只把有组的行放进桶与排序序列；野生行不进序列，
  因此不会被搬动，两个组的折叠也不碰它。
- 声明值改成 `heart|tools`（`core` 不再是合法值，写错按「无声明」处理 → 野生）。
- 放置规则（v0.0.2 引入）保留：有组的行被排进各自的块，`order` 与组不符时移动而不是改判。

## 与上一版的关键差异

| | v0.0.2 | v0.0.3 |
| --- | --- | --- |
| 心核成员 | 兜底：不是工具就是心核 | 白名单：`HEART` 或声明 `heart` |
| 未认领的新行 | 归心核、搬进心核块 | **野生**：留在原地，不带头不折叠不搬动 |
| 组标识 | `core` | `heart`（存储键沿用 `core.v1`） |
| 门禁 | 只对 `TOOL`/`KEEP` 对账 | 对 `HEART`/`TOOL`/`KEEP` 三方对账 |

## 影响面

- 左栏：现有 8 个心核成员（含 `surfchannel`）全部在 `HEART` 里，重启后位置不变；`IM机器人` 按
  `MARKS` 归工具、排在工具块首。
- 新装/新注册、又没进白名单的面板：不再被吸进任一组合，而是野生行。这是本轮要的行为，不是回归。
- 数据/配置/依赖：无；`third-party/dsh-im` 与 `pins.json` 未动。

## 备选方案与取舍

- **保留 `core` 标识、`heart` 只做别名**：否。一个组两个名字，下一个读代码的人必须先猜哪个是真的。
- **只改判据、不改进位名**：否。主人明确写了 `data-vivy-group="heart"`，代码与白名单名都该是他的词。
- **野生行主动排到列表末尾**：否。野生 = 不碰；主动排序就又变成「我们替它决定位置」，
  而主人要的正是「没人认领就没人管」。
