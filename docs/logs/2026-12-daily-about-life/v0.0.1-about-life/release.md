# 交付清单：DV-UI-037 日常新增「生活」与「关于她」

## 文件

| 文件 | 状态 | 说明 |
| --- | --- | --- |
| `plugins/dsh-daily/client.js` | 改 | `TABS` 换新四页；`SmileyAvatar` / `AboutView` / `LifeView`；`TasksView compact`；工作 / ⌘K 跳转改落「关于她」；`.about-*` / `.life-*` / `.about-reco` 样式与 ≤760 单列规则；测试探针同步 |
| `tests/daily-client.test.mjs` | 改 | 页签契约换成新四页；新增关于她 / 悄悄话指路 / 生活占位 / 任务详情四条用例；删两条旧页签用例 |
| `plugins/dsh-daily/README.md` | 改 | 页签清单、任务新位置、关于她 / 生活一节、占位与遗留 |
| `docs/design/diva-daily-ui/full-check.html` | 改 | 顶栏 + 页签 + `stage-life` / `stage-about` 摆拍段；CSS 由 `preview.mjs` 同步 |
| `docs/design/diva-daily-ui/skin-preview.html` | 改（自动） | `preview.mjs` 同步 CSS |
| `docs/design/diva-daily-ui/shell-check.html` | 改（自动） | `preview.mjs` 同步 CSS |
| `docs/logs/2026-12-daily-about-life/` | 新 | 本目录：summary / verification / acceptance / release + 截图 |
| `TODOLIST.md` | 改 | 新增 DV-UI-037 与四条遗留 |

## 不是本次改动

- 没有动 `plugins/dsh-daily/{index.js,board.js,board-tool.js,job.js,sources.js,package.json}`，没有动 `plugins/dsh-assistant`。
- 没有动宿主路由、数据结构、存储；没有新工具、没有新 schema；没有新增依赖。
- 没有动上游三仓（`deepseek-harness/`、`superagent/`、`plugins/surfcore/`）。
- 没有改任何 `--dsw-*` token 的定义。
- 没有删除 `TasksView` / `renderTaskDetail` / `WhisperView` 的代码，只换挂载点与壳。

## 并行与提交注意

- 同一文件在 10:18 被 DV-UI-036（A厨皮肤）落过 `html[data-dsh-skin="a-chu"]` 两行；本轮改前备份在 `.artifacts/backups/daily-about-life-20261210-102643/`（client.js / tests / README / full-check.html / TODOLIST.md）。
- `plugins/dsh-daily` 是 submodule：根仓库会看到子模块指针脏。**只 stage 本次改的子模块指针**，别把并行会话留下的其它改动顺手带上（`submodule-pointer-discipline`）。
- 子模块内提交信息建议：`feat(daily): replace task/whisper tabs with life and about-her`。
- 未自动提交：等主人说提交。

## 回滚

- 文件级：把 `.artifacts/backups/daily-about-life-20261210-102643/` 里的五个文件拷回原位，再跑 `node docs/design/diva-daily-ui/preview.mjs` 同步快照页。
- 提交级：`git -C plugins/dsh-daily revert <commit>`（只回滚本子模块这一笔）。
