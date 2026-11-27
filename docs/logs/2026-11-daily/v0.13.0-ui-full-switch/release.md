# 发布说明 — v0.13.0 日常板块全量切换

## 影响面

| 改动 | 文件 | 是否需重启 |
| --- | --- | --- |
| 皮肤与结构全量切换 | `plugins/dsh-daily/client.js`（413567B `767c903aaf2c92a2`） | **是**（`client.js` 在宿主 boot 时组成，`cache-control: immutable`） |
| 结构断言 / 守护 / 用例迁移 | `tests/daily-client.test.mjs`（306981B `ef45a5774756aacf`） | 否 |
| 皮肤生成器与三页快照 | `docs/design/diva-daily-ui/{scope-css.mjs,scoped.css,preview.mjs,skin-preview.html,full-check.html,shell-check.html}` | 否 |
| 母版（只读，未改） | `docs/design/diva-daily-ui/daily-workbench-v1.html`（210672B `28c01433…c27d`） | 否 |

**没动的**：`plugins/dsh-daily/index.js`（宿主侧 API，mtime 11-26 03:51 未变）、`deepseek-harness/`、`superagent/`、`plugins/surfcore/`、宿主 `theme.css` 与侧栏、`ChatPane`/`useMainSession` 接线。

## 部署

```
npm run stop && npm start
```

**这一次重启已经发生过**：owner 在 2026-11-27 08:08 起过宿主，跑的就是 `client.js 767c903a…`，真机验收也在这份上做的。**再重启一次不会改变行为**，除非下一次要改 `client.js`。

## 回滚

本 Epic 全程零 git 写操作，所以回滚 = 用快照覆盖：

1. 单文件：`.artifacts/sdd/daily-full-switch/S10/base/client.js`（S9 收口态）与 `S10/base/daily-client.test.mjs`。
2. 皮肤与快照：`base/` 里的 `scoped.css`、`skin-preview.html` 覆盖回去，跑 `node docs/design/diva-daily-ui/preview.mjs` 重生成三页。
3. 回滚后必须重跑：`node --check`、`scope-css.mjs --check`、`preview.mjs --check`、`node --test tests/daily-client.test.mjs`。

## 已知遗留

- 第 6 / 7 项真机验收未做（目标推进、悄悄话两步忽略：要改真实数据且没有可造的替代数据，未获授权），理由写进 `acceptance.md`。
- **任务列表里躺着两条 `已取消` 的测试数据**：`E7 验收：核对端口 示例`（早前 E7 造的）与 `[验收] v0.13.0 面板改期测试`（本轮验第 5 项造的）。调度器 `cancel` 是「记录保留供追溯」，没有删除接口；要清得动数据文件，等 owner 拍。
- 全仓 1 条既有红（`memory-actmem`），不是本 Epic 造成，未修未删。
- `kbd.kbd-hint` 10.5px、`span.cal-cell-foot` 10px、`span.dl-trace-ref-*` 2.92:1 三处对比度/字号问题：S9 已登记为**延后项**，真机复核「都还在」。
- 任务页有一行真 schedule `E7 验收：核对端口 示例`（`已取消`），是早前 E7 验收造的测试数据，留在真实列表里容易被误认为占位数据。要不要清，等 owner 拍。
