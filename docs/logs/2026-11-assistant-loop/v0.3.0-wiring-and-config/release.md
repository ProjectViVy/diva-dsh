# 发布：v0.3.0 个人助手一期

## 状态

- 代码、测试、文档就绪；**未提交**（本仓库规矩：主人说提交才提交）。
- 运行中的 3082 宿主**仍是旧代码**；本轮没有停服、没有重启。
- 生效需要：`npm run stop && npm start` → 浏览器 Ctrl+F5。

## 改动清单

新增：

- `plugins/dsh-daily/job.js`
- `plugins/dsh-daily/sources.js`
- `tests/daily-job.test.mjs`
- `tests/daily-sources.test.mjs`
- `docs/logs/2026-11-assistant-loop/v0.3.0-wiring-and-config/{summary,verification,acceptance,release}.md`

修改：

- `plugins/dsh-daily/index.js` —— `/today` 带 `brief`；新增 `/config`（GET/PUT）、`/status`、`/run`；`apply` 里起作业
- `plugins/dsh-daily/client.js` —— `AssistantPage`、`AssistantIcon`、Today 两区、`briefOf`/`briefSpec`、扫描按钮、两个槽位注册
- `plugins/dsh-daily/package.json` —— 描述与 `files` 加 `job.js`/`sources.js`
- `plugins/dsh-daily/README.md` —— 补个人助手全章
- `plugins/dsh-vivy-studio/sidebar-core.js:54` —— TOOL 白名单加 `个人助手|assistant`
- `plugins/dsh-vivy-studio/README.md` —— 两处工具组成员说明
- `tests/daily-today.test.mjs`、`tests/daily-client.test.mjs`、`tests/vivy-sidebar-core.test.mjs` —— 补齐断言
- `TODOLIST.md` —— DV-ASSIST-001 状态与下一步

## 新增运行期文件（不在仓库里）

- `$DSH_HOME/daily/config.json`（保存时才生成）
- `$DSH_HOME/daily/state.json`
- `$DSH_HOME/daily/<YYYY-MM-DD>.json`（默认保留 30 天，过期自动清）

## 需要跑的命令

```powershell
npm run stop
npm start
```

插件是子模块，`package.json` 的 `files` 变了，但运行时不按 `files` 白名单加载源码——`job.js`/`sources.js` 与 `index.js` 同目录，`import './job.js'` 直接可用。若之前跑过 `npm run setup:components` 之后又移动过目录，按 README 重跑一次接线即可；本次不需要重装依赖。

## 回滚

1. 删 `plugins/dsh-daily/{job,sources}.js`；
2. 还原 `plugins/dsh-daily/{index,client}.js`、`package.json`、两份 README、`sidebar-core.js` 与三个测试文件（无 git 时可从子模块上游取回）；
3. 删 `$DSH_HOME/daily/`（作业没起来就不会重建，删掉不影响 `today/`）；
4. `npm run stop && npm start`。

回滚不会动 `$DSH_HOME/today/`，也不碰记忆（ActMem / 记忆宫殿）。

## 风险

| 风险 | 现在怎么看 |
| --- | --- |
| 左栏「个人助手」被折进 VIVY心核 | 白名单已加中英两名并有测试；真宿主未看 |
| 面板在窄窗排版崩 | CSS 只有一处 680px 媒体查询；未截图 |
| 首刷几乎为空 | 本地工单/提案/schedule 都空，预计只有 TODOLIST 3 条；空态已分三态 |
| 连续失败 3 次自动暂停后没人知道 | 面板徽标变「已暂停」、状态行给 `lastError`；本轮没有推送/提醒 |
| `node:sqlite` 实验性 | 只在读提案时用，失败退化成一条 warning，不影响其它源 |
| 全量 `npm test` 未复跑 | 沙箱不允许 spawn；改动面的 150 项已过 |


## v0.3.1 回改（2026-11-23 17:40–18:0x）

同上一次性修复，未提交：

- `plugins/dsh-daily/client.js`：新增 `AssistantShell`（`.dl` + `.dl-assist` + 自带 `<style data-plugin="dsh-daily">`），三个分支都走它；数字框与兴趣主题文本域改 `onChange`；五处提示文字由 `--dl-ink-3` 提为 `--dl-ink-2`。
- `tests/daily-client.test.mjs`：新增「自带样式与 .dl 作用域」用例（样式节点、data-plugin、根 `.dl`、受控控件必须挂 onChange）；两处 `onInput` 改 `onChange`。
- 证据：`docs/logs/2026-11-assistant-loop/v0.3.0-wiring-and-config/evidence/{assistant-panel.png,assistant-panel.html}`。

生效方式：**只改了客户端，Ctrl+F5 即可**，不需要 `npm run stop && npm start`；若刷新后仍是裸样式，再重启一次排除宿主缓存。
