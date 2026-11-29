# 验证记录 · v0.11.0 原型应用分析

> 本轮是只读调研：没有改代码、没有跑测试、没有开浏览器截图、没有重启服务。
> 因此本节只记「读了什么、用什么命令核对了什么」，不宣称任何功能已验证。

## 1. 读过的关键路径

| 路径 | 规模 | 用途 |
| --- | --- | --- |
| 附件 `index.html` | 5502 行 / 210,672 B | 原型全量（子代理 12 批逐段读完） |
| `plugins/dsh-daily/client.js` | 4881 行 | 日常全部前端（子代理分区读完） |
| `plugins/dsh-daily/index.js` | 502 行 | 宿主路由与工具 |
| `plugins/dsh-vivy-studio/sidebar-core.js` | 290 行 | 左栏入口与 VIVY工具 白名单 |
| `plugins/dsh-vivy-studio/theme.css` | 1083 行 / 149 个自定义属性 | 外壳 token 与深色覆盖 |
| `.artifacts/dsh-home/{today,daily,assistant}/*.json` | 抽样 | 真实数据形状与稀疏度 |

## 2. 命令与结果

| 命令 | 预期 | 实际 |
| --- | --- | --- |
| `(Get-Content plugins/dsh-daily/client.js).Count` | 与任务书的 4563 对齐 | **4881** —— 任务书数字过期，以 4881 为准 |
| `Select-String -Path tests/daily-client.test.mjs -Pattern 'dl-[a-z-]+'`（统计） | 了解重构会牵动多少断言 | 74 个不同类名 / 186 处引用（测试文件 3444 行） |
| `Get-ChildItem docs/logs -Directory \| Sort LastWriteTime -Descending` | 找最近工作面 | 最新为 2026-11-connectors / 2026-11-assistant-loop / 2026-11-assist |
| `Get-ChildItem plugins/*/client.js`（行数） | 定位日常前端全部落点 | 日常=client.js；个人助手=同文件；左栏=sidebar-core.js |
| grep `data-ds-dark-theme` in `theme.css` | 确认外壳深色触发属性 | `body[data-ds-dark-theme]`（`198-330`） |
| grep `--dl-accent` / `--dl-fs-body` in `client.js` | 确认现状配色与字号 | `--dl-accent:#e4603e`、`--dl-fs-body:13px`（`135`） |

## 3. 未做的取证（必须写清）

- 没有开 Chrome / 没有截图 → 所有排版、密度、对比度的判断都是推断。
- 没有跑 `node --test tests/daily-client.test.mjs`、没有跑 `npm test`。
- 没有核对 `/orchestrator/api/tickets` 的真实响应字段（K2）。
- 没有核对 `user-insight.json` 的 `items` 与「想了解」卡的匹配度（只看了键名）。
- 没有验证把原型 CSS 搬进 `.dl` 作用域后的层叠冲突。

## 4. 与既有结论的偏差

- TODOLIST 与 README 里 `client.js` 的行数（4563 / 4563）已过期，本轮实测 4881。
- `dsh-daily/README.md` 写「右栏是 Today、任务、悄悄话三个页签」，实测是**四个**（今日/工作/任务/悄悄话，`client.js:4594-4599`）。
