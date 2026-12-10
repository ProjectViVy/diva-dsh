# 交付清单：DV-UI-036「A厨」皮肤

## 文件

| 文件 | 状态 | 说明 |
| --- | --- | --- |
| `plugins/dsh-skin-manager/src/client.js` | 改 | `ACHU_SKIN`（112 token + note）+ catalog 第二位 + 备注行渲染与样式 + A厨 主标题衬线 / 选中色 + intro |
| `plugins/dsh-skin-manager/src/index.mjs` | 改 | `SKIN_IDS` 加 `a-chu`（**宿主半身，重启才生效**） |
| `plugins/dsh-skin-manager/verify-skin-manager.mjs` | 改 | catalog 7 项；`tokensFrom` 加停止标记；A厨 的 base/accent/note/对比度断言；tile 数与备注行断言 |
| `plugins/dsh-skin-manager/README.md` | 改 | 皮肤表、说明段、tile 数 |
| `plugins/dsh-skin-manager/package.json` | 改 | description 提两个一等调色板 |
| `plugins/dsh-daily/client.js` | 改 | 一行 `html[data-dsh-skin="a-chu"] .dl`：衬线分区标题 + 奶油二级控件 |
| `docs/a-chu-skin.md` | 新 | 设计文档（角色→取值、风格层、接线、验证） |
| `docs/logs/2026-12-a-chu-skin/` | 新 | 四件套 + 证据（预览页、1440/680 截图、diva vs A厨 并排） |
| `TODOLIST.md` | 改 | 新增 DV-UI-036 |

## 生效方式

1. 宿主半身（`SKIN_IDS`）改了：**必须重启** `npm run stop && npm start`（代理不能在自己的宿主里重启，会连会话一起被杀）。
2. 重启后 Ctrl+F5；`设置 → 皮肤 → A厨`。
3. 选择写在 `$DSH_HOME/skin-manager/preferences.json`，刷新后仍在。

## 不是本次改动

- 没碰 diva / vivy 的调色与 `dsh-vivy-studio` 的 theme.css。
- 没给 A厨 做深色版、没还原旧面板的蓝色焦点环（原因见 `summary.md`）。
- 没动宿主其它路由、没有新依赖。

## 提交时注意

- `plugins/dsh-skin-manager` 与 `plugins/dsh-daily` 都是 submodule：根仓库会看到两个指针脏，**只 stage 本次改动涉及的指针**（`submodule-pointer-discipline`）。
- 子模块内建议提交信息：`feat(skin-manager): add the A厨 skin recovered from the daily panel`。
- `.artifacts/tmp/` 里的生成脚本（token 置换、chips 预览）不入库；`docs/logs/.../evidence/full-achu.html` 是取证副本，随日志一起交。

## 回滚

只撤 A厨：删 `ACHU_SKIN` 与其 catalog 行、`SKIN_IDS` 的 `a-chu`、verify 的三组断言与 `docs/logs`；日常那一行 `[data-dsh-skin="a-chu"]` 留着也无害（没有皮肤会用这个 id）。
