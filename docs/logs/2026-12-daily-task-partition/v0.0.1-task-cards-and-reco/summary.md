# v0.0.1 日常「任务」分区重排 + 为你推荐 + 手动运行（runNow）

- 状态：**部分交付**（代码 + 单测完成；宿主 `dsh-assistant` 与客户端都要重启才生效，真机观感待主人重启后验收）
- 范围：`plugins/dsh-daily/{client.js,README.md}`、`plugins/dsh-assistant/{index.js,README.md,scheduler/scheduler.js}`、`docs/personal-assistant-contract.md`、`scripts/setup-dsh-assistant.mjs`、`tests/{daily-client,assistant-scheduler}.test.mjs`
- 需求（主人 2026-12-09 12:0x）：「任务分区区分状态、执行时间、描述、管理（手动运行、删除）；任务列表下面创建『为你推荐』，这些东西只输入一个提示词到聊天框，不会直接触发某些任务。」
- 验证：`node --check` 5 个文件全 0；`daily-client` **72 项 / 68 通过 / 4 跳过 / 0 失败**（+7 例；同仓并行看板改动合入后最终复核 **82 项 / 78 通过 / 0 失败**，本次 7 例仍绿）；`assistant-scheduler` **21 项 / 21 通过**（+5 例）；daily + assistant 十四套 **290 项 / 286 通过 / 4 跳过 / 0 失败**；根全量 `npm test` **1890 项 / 1879 通过 / 3 失败 / 8 跳过**，3 条失败是既有已知项（`dev-startup`×2、`ownership-boundaries`），本次未动那两处
- 未验证：真机 GUI 观感与点按（要重启；截图通道仍被宿主登录门挡在 401，与 DV-UI-030 同因）、真实 orchestrator 下的派工回执（测试用假 `/orchestrator/api/*` 端点）、深色 / 窄栏排版
- 下一步：主人 `npm run stop && npm run setup:components && npm start` → 按 `acceptance.md` A1–A9 验收（DV-UI-030 的月历验收也搭这次重启，清单分开）
- 回滚：见 `release.md`；`runNow` 不被调用时行为与旧版等价，无数据迁移

## 改了什么

1. **任务列表从表格改成任务卡**（`renderTaskCard`）。一条安排一张卡，四块分开摆：
   - **状态**：`已安排 / 已暂停 / 已取消 / 已完成 / 已错过 / 未知状态`（宿主 `state`，缺时按契约 §9 派生）；
   - **执行时间**：`下次执行`（含「已到期，等待投递」小旗）、`上次执行`（时间 · 结果，没跑过就写「还没跑过」）、`计划`（`每天 09:00 / 每周一·三 18:30 / 每 10 分钟 / cron … / 单次 …`）、`类型 · 时区`；
   - **描述**：安排自己的 `instruction`，2 行截断，全文在详情；
   - **管理**：`立即运行`、`暂停 / 恢复`、`删除`（两步确认）、`详情`。`取消`、`改期`、`追溯`、`问 Diva`、`去工作页` 仍在详情里（每卡 6 个键太挤）。
2. **手动运行（宿主新增 `runNow`）**：`POST /dsh-assistant/api/schedules {action:'runNow', id, expectedVersion}`。
   - `scheduler.runNow` 只校验（`active`、非 `reminder`、有 `nextRunAt`、版本对得上）并返回 `{item, event}`，**不写盘**；
   - 路由把事件交给同一个派工器 → `/orchestrator/api/inputs` → `resolveDue` 结算；等队列排空后重读记录再回包，页面拿到的是**结算之后**的投影；
   - 一次性安排结算为 `completed`；周期安排的下一次按规则从此刻重算（原本未到的那次仍在原地，会照常再跑，卡片「下次执行」照实显示）；派工失败记 `blocked` 并原样报原因；
   - 版本没变（被别的改动抢先）回 `409 version_conflict`，不假装跑过；
   - **提醒类（`reminder`）没有这个键**：它只由 DSH 原生 schedule 投递（契约 §4 单路径），详情里写明原因。
3. **为你推荐**：任务列表下面的静态提示词清单（`RECOMMENDATIONS`，7 条）。点一下只走 `deliverUiPick` → 左栏输入框（聚焦、已有文字则换行追加），**不发送、不派工**；窄栏自动切回「对话」栏；没有输入框通道时渲染成非交互文本，不摆假按钮；`/state` 读不到时照常显示。
4. **动作矩阵**（`scheduleActionsOf`）按 owner 追加后的契约渲染；`missed` 的派工链安排可「补跑一次」。清掉表格时代留下的 `.tbl` / `.inline-check` 死样式与注释。
5. **文档**：契约 §4（服务 + runNow 语义）、§8（路由 + 信封 + runNow 响应）、§9（动作矩阵与词表）；两个插件 README；`setup-dsh-assistant.mjs` 头注释。

## 影响面

- **用户可见**：日常 → 任务页（卡片 + 推荐 + 立即运行）。空数据时仍是安静空态，推荐区照常。
- **数据**：无 schema 变化、无迁移；`runNow` 不预写任何状态（结算仍走既有 `resolveDue`）。
- **接口**：新增一个可选动作 `runNow` 与一个服务方法；其余动作、字段、去重键不变；模型可见工具面（`assistant_schedule` 五动作）未动。
- **生效方式**：宿主代码与客户端都有改动 → **必须重启**（`npm run stop && npm run setup:components && npm start`）。只硬刷新时「立即运行」会收到 404/400 并按失败显示（不静默）。
- **依赖**：无新增依赖、无构建步骤、无新配置。

## 备注

- 立即运行的语义取「消费当前槽位」：与仓库既有 Schedule 面板「手动运行消费当前槽位」同口径，不新造第二条投递通道。
- 周期安排「立即运行」后原定那次仍会跑：这是 `resolveDue` 的既有语义（`nextAfter(now)` 会重算回那个未到时刻），卡片照实显示，不隐藏。
- 详情页动作矩阵里也补了「立即运行」（`renderTaskDetail` 的 `direct` 分支）；`at` 规则的「恢复」仍要选时间，留在详情表单。
