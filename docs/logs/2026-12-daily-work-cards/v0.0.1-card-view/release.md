# 发布与回滚 · DV-UI-034

## 交付内容

| 文件 | 改了什么 |
| --- | --- |
| `plugins/dsh-daily/client.js` | 新增 `readWorkView / writeWorkView / readWorkFold / writeWorkFold / cardsOrderOf / isFoldableColumn`；`WorkView` 增加 `workView`、`folded` 状态与 `switchView / isFolded / toggleFold`；`renderBoardHeader` 加分段控件；`renderBoardBody` 拆出 `renderAddColumnControl` 并分叉卡片视图；`renderBoardColumn` 支持 `wk-col--cards`、收起键、`wk-col-body[hidden]`，`wk-card--lg`；`.wk-*` CSS 与 reduced-motion 调整 |
| `plugins/dsh-daily/README.md` | 工作页与看板一节补「看板 / 卡片」两种视图、排序、收起与 localStorage 键 |
| `tests/daily-client.test.mjs` | `stubWork` 接受列数组；新增卡片视图排序 / 切视图 + 收起 / 偏好恢复 + 移列顺序 3 例 |
| `docs/logs/2026-12-daily-work-cards/v0.0.1-card-view/` | 本日志四件套 + `evidence/`（静态渲染脚本、4 张截图、shoot 报告） |

**没有改**：`board.js`、`index.js`、`board-tool.js`、目标引擎、存储格式、工具面。
`package.json` 版本号未动（插件仍 0.1.0；需要发版时再统一升）。

## 生效方式

这是一次**纯客户端**改动：

1. 不需要 `npm run stop && npm start`；
2. 在 3082 页面 **Ctrl+F5** 硬刷新，加载 `plugins/dsh-daily/client.js` 新内容即可；
3. 切到 日常 → 工作，看板头右侧出现「看板 / 卡片」。

如果刷新后看不到切换控件，先确认浏览器没有拿旧的插件 bundle（硬刷新 / 关掉再开），再看控制台有没有 `client.js` 报错。

## 回滚

- 代码：`git checkout -- plugins/dsh-daily/client.js plugins/dsh-daily/README.md tests/daily-client.test.mjs`（或 revert 本次提交）。
- 日志：删除 `docs/logs/2026-12-daily-work-cards/` 并在 `TODOLIST.md` 移掉 DV-UI-034。
- 本地偏好：`localStorage['dl.work.view']` 与 `dl.work.fold.<columnId>` 是新增键；回滚后旧页面不读它们，留着无害。想清干净可在控制台执行 `Object.keys(localStorage).filter(k => k.startsWith('dl.work.')).forEach(k => localStorage.removeItem(k))`。
- 数据：无迁移、无写盘。回滚不影响任何看板文件。

## 提交

按仓库规则**未自动提交**，等主人验收并说「提交」后再按 `feat(daily): ...` 处理。
