# 交付清单：关于她改成选择器（v0.0.2）

## 文件

| 文件 | 状态 | 说明 |
| --- | --- | --- |
| `plugins/dsh-daily/client.js` | 改 | `.about-grid` → `.about-body`；`.segmented.about-switch` 三列 + `aria-selected` 选中态；`.about-col[hidden]` 让位；`AboutView` 改成 `useState` + tabpanel（三块常驻）；新增 `ABOUT_SECTIONS` / `ABOUT_DEFAULT`；focus.tab=task 自动切栏；删 ≤760 的「三栏堆一列」；测试探针补两个常量 |
| `tests/daily-client.test.mjs` | 改 | 三栏骨架用例改写成选择器版；新增「默认只开任务 + 点哪开哪」「focus 跟随」两例；渲染探针抽 `drainPage` / `renderWith`（`render` 行为不变） |
| `plugins/dsh-daily/README.md` | 改 | 关于她一节改成分选择器版；补默认栏与 focus 跟随；「这一列」→「这一栏」 |
| `docs/design/diva-daily-ui/full-check.html` | 改 | 关于她摆拍段换成 hero + 选择器 + 三块 panel；新增 `?about=` 与点击切栏；CSS 由 `preview.mjs` 同步 |
| `docs/design/diva-daily-ui/{skin-preview,shell-check}.html` | 改（自动） | `preview.mjs` 同步 CSS（两页没有关于她 DOM，只换样式块） |
| `docs/logs/2026-12-daily-about-life/v0.0.2-about-switch/` | 新 | 本目录：summary / verification / acceptance / release |
| `docs/logs/2026-12-daily-about-life/evidence/switch/` | 新 | 亮色三栏 + 深色 + 680 窄栏 + 拼图 |
| `TODOLIST.md` | 改 | DV-UI-037 条目加本轮修订行 |

## 顺手修的一处（并行写入的中间态，不是本轮功能）

`SKIN_CSS` 注释里用反引号包了 `.bub`，反引号在模板字符串里是结束符，文件一度**不可解析**。改成不加反引号的写法，语义不变。详见 `verification.md` §3。

## 不是本次改动

- 没有动 `plugins/dsh-daily/{index.js,board.js,board-tool.js,job.js,sources.js,package.json}`，没有动 `plugins/dsh-assistant`。
- 没有动宿主路由、数据结构、存储；没有新工具、没有新 schema、没有新依赖。
- 没有动上游三仓（`deepseek-harness/`、`superagent/`、`plugins/surfcore/`）。
- 没有改任何 `--dsw-*` token 的定义；没有新增配色。
- 没有删 `TasksView` / `renderTaskDetail` / `WhisperView` / `LifeView` 的任何代码。

## 并行与提交注意

- **本轮与另一个会话同时在改 `plugins/dsh-daily/client.js` 和 `tests/daily-client.test.mjs`**（10:4x–10:5x）。对方同期在改：档案带发丝线、头像 80px、名称 28px、占位徽标、生活页计数、聊天气泡样式、页头副标题撤除（连带一条用例）。
- 本轮只做定点编辑，没有覆盖对方改动，但没有做文件级快照 —— 因为中途快照会把对方正在写的版本钉死。回滚走下面的「按处还原」。
- `plugins/dsh-daily` 是 submodule：根仓库会看到子模块指针脏。**只 stage 本次相关的子模块指针**，别把并行会话的其它改动顺手带上（`submodule-pointer-discipline`）。
- 子模块内提交信息建议：`feat(daily): switch about-her from three columns to a segmented selector`。
- 未自动提交：等主人说提交。

## 回滚（按处还原，六处）

1. `client.js` CSS：把 `.about-body` / `.about-col[hidden]` / `.segmented.about-switch` 三条规则删掉，恢复 `.dl .about-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--space-4);align-items:start;min-width:0}`；`@container (max-width:780px)` 那段末尾恢复 `.dl .about-grid{grid-template-columns:minmax(0,1fr)}`。
2. `client.js`：`segmented` 的 `[aria-pressed="true"]` 规则去掉并行的 `[aria-selected="true"]` 选择器。
3. `client.js`：删 `ABOUT_SECTIONS` / `ABOUT_DEFAULT` 两个常量与探针里的同名两项。
4. `client.js`：`AboutView` 恢复成三栏版（`column()` + `taskColumn` + `.about-grid`），去掉 `useState` / `useEffect`。
5. `tests/daily-client.test.mjs`：三条「关于她」用例恢复成一条三栏骨架断言（旧文在 `git diff` 里能看到），`renderWith` / `drainPage` 可留（不改 `render` 行为）。
6. `full-check.html`：关于她摆拍段恢复三栏 + `about-grid`，删 `?about=` 与点击切栏那几行；改完跑 `node docs/design/diva-daily-ui/preview.mjs`。

提交级回滚：`git -C plugins/dsh-daily revert <commit>`（只回滚本子模块这一笔）。
