# v0.3.0 个人助手一期：六路只读扫描 + 配置面上线

- 状态：**已实现，等验收**（代码、测试、文档齐；17:40 主人回「个人助手页面没有样式」→ 已修，见 §回改；真宿主仍未刷新验证）
- 触发：主人 2026-11-23 17:0x「按推荐来」→ 批准 `docs/research/personal-assistant-loop-v2.md` §8 的 D1–D12，走一期
- 范围：`plugins/dsh-daily/{job,sources}.js`（新）、`plugins/dsh-daily/{index,client}.js`、`plugins/dsh-daily/{README.md,package.json}`、`plugins/dsh-vivy-studio/{sidebar-core.js,README.md}`、`tests/daily-{job,sources}.test.mjs`（新）、`tests/daily-{today,client}.test.mjs`、`tests/vivy-sidebar-core.test.mjs`、本日志目录、`TODOLIST.md`
- 验证：`verification.md`；单文件测试 133 过 0 挂；相关面批次 150 项 146 过 0 挂 4 跳过
- 未验证：真宿主 3082 重启后的左栏分组、面板 1280/680 排版、`npm test` 全量（沙箱不许 spawn 子进程）、隔离实例截图（本轮没做）
- 下一步：主人 `npm run stop && npm start` → Ctrl+F5 → VIVY工具 应多出「个人助手」，Today 最上面应出现两区；验收清单见 `acceptance.md`
- 回滚：删 `plugins/dsh-daily/{job,sources}.js`、还原 `index.js`/`client.js`/`sidebar-core.js`/`package.json`/三个测试文件与两份 README；`$DSH_HOME/daily/` 可直接删（作业没起来就不会重建）

## 改了什么

一期只做「零模型」的那半条闭环，按 D1–D12：

1. **作业层 `job.js`**（约 640 行）：配置规范化（`normalizeConfig`，越界逐条进 `problems`）、原子写（tmp + `sync` + `rename`，`dream.mjs:39-83` 的做法）、状态（上次扫描/连续失败/暂停/上次错误）、时区无关的日期与时刻（`zoneParts`/`localDate`/`localClock`）、到点判定、产物白名单读取与截断、保留期清理（只删 `daily/`，`today/` 一个不碰）、`createJob`/`startDailyJob`（`appReady.onReady` + 60s tick + `ctx.effect`，按 identity 去重）。
2. **扫描层 `sources.js`**（约 430 行）：六路只读源——TODOLIST 的 NOW 块、工单 HTTP（`x-orchestrator-request: 1`）、提案库最新版本、定时任务 24h 窗口、会话 todo、会话 goal（默认关）。统一成 `{key,title,why,severity,source,evidence}`；每路读不到产出自己的 `warnings` 条目，**不与「0 条」混同**；标题去掉 `DV-…` 编号，编号进 key/source。
3. **宿主路由 `index.js`**：仍只有一个前缀路由；`/today` 多带一个 `brief`；新增 `GET/PUT /config`、`GET /status`、`POST /run`（`scan` 立刻跑；`digest` 一期 501 且说明是二期）。`inject` 依赖仍是 `['webServer','connection']`（`tests/daily-today.test.mjs` 断言）。作业在 `apply` 里 `createJob` + `startDailyJob`，读不到 `appReady` 就安静不跑。
4. **配置面板 `client.js`**：新增 `AssistantPage`（总览 / 每日任务 / 内容偏好 / 数据源 / 失败与保留 / 记忆（只读）），本地 draft + dirty 标记，后台刷新不覆盖正在编辑的值；保存失败逐条列 `problems`。Today 顶部加「需要注意 / 想了解」两区（`briefSpec`，只用 `row`/`t`/`badge`，不借按天分区头和 worker 的卡），三态分明：没跑过 / 跑了没东西 / 跑挂了；「梳理一次」按钮立刻跑一次。注册 `main key=assistant` 与 `sidebar.panellist id=assistant order=17 label=个人助手`。
5. **左栏分组**：`plugins/dsh-vivy-studio/sidebar-core.js:54` 的 TOOL 白名单加 `个人助手|assistant`，否则它会被折进 VIVY心核。
6. **测试**：新增 `daily-job`（17 项）与 `daily-sources`（8 项）；`daily-today` 补配置/状态/立刻扫/brief 三态（36 项）；`daily-client` 补注册、面板、保存、扫描、brief 三态（68 项）；`vivy-sidebar-core` 补中英标签（8 项）。

## 取舍（最简 + 一个备选 + 依据）

- **装在 `dsh-daily` 里，不新开插件**：作业和产物本来就是「日常」的一部分，多一个插件就多一份接线与一份状态。备选是独立 `dsh-assistant` 插件，依据是 D2——一期没有独立生命周期的理由。
- **产物 `daily/<日期>.json` 与 `today/` 分开**：前者是「我看到了什么」，后者是 worker 的「我给你写了什么」，写者不同、生命周期不同。备选是塞进 `today/` 的 `brief` 字段，但那会让 worker 的写入覆盖产出。
- **失败不重试、连续 3 次暂停**：只读扫描重试没有新信息，暂停比刷日志更诚实。备选是指数退避重试，依据 D7。
- **配置保存即生效、不重启**：tick 每轮重读配置，代价是每次读一个小 JSON。备选是保存后重启作业，依据 D9 与「不替用户重启」。

## 留下的口子

- 一期不调模型，所以 `digest` 恒为空、「想了解」是占位；`POST /run {kind:'digest'}` 回 501 而不是假成功。
- 面板的「记忆（只读）」只有数字与开关，没有 facts（D10 另期）。
- 扫描器不递归 `.artifacts`，不读 ticket 的 `prompt`、不读 TODOLIST 的 `Scope`。


## 回改（2026-11-23 17:40）

主人看过真页面后说「页面UI混乱请修复」，追加澄清：「个人助手页面没有样式」。定位与修复：

- 样式是 `<style data-plugin="dsh-daily">` 挂在 DailyPage 返回里，另一个 main 面板不会连带渲染 → 助手页裸奔；且 `--dl-*` 变量定义在 `.dl` 上，根元素没这个类，补了样式也缺变量。新增 `AssistantShell` 统一包 `.dl` + 自带同一份 CSS，三个分支都走它。
- 顺手修掉受控控件只挂 `onInput` 的问题（React 会渲染成只读字段）：数字框与兴趣主题文本域改用 `onChange`。
- 提示类文字由 `--dl-ink-3` 提到 `--dl-ink-2`，对比度告警 14 → 0。

证据：`evidence/assistant-panel.png`（全页截图）、`evidence/assistant-panel.html`（静态渲染页）；细节在 `verification.md` §7。只改客户端，主人 Ctrl+F5 即可，不需要重启。
