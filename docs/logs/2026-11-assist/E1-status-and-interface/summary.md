# E1 状态与接口（DV-ASSIST-009）

2026-11-25 · 个人助手第一个宿主半身：**可替换的调度门面 `assistantScheduler`** 落在新插件 `plugins/dsh-assistant/`，页面/主会话工具/测试只依赖契约，底层用 DSH `schedule` 或假实现都行。E1 还交出「状态 → 恢复动作 → 回执/Effect」的取证与偏差声明。

## 结论

- **接口**：`list / get / upsert / pause / resume / cancel / subscribeDue / resolveDue`，业务 ID `sch_<12hex>` 跨改期与重启不变；版本 CAS；槽位键 `id@version#slotISO` 去重；**旧版本唤醒回 `version_conflict`，不补偿执行**。
- **到期语义**：宿主内轮询投影（默认 30s，`unref()` + 卸载清除），超 `missedWindowHours`（默认 24）只标 `missed`，窗口内积压只补最近一个。
- **可替换性**：`tests/assistant-contract.test.mjs` 用同一组断言跑 `memory` 与 `dsh` 两个适配器（26 项×2 适配器 = 26 项含两遍），全部一致通过；`tests/assistant-scheduler.test.mjs` 另测域算术、存储原子写、插件装配、路由护栏、定时器清理。
- **真宿主验证**：隔离实例（独立 `DSH_HOME` + 端口 3091，3082 全程未动）里匿名请求 401、token 登录 303、`/state` 200 且 `adapter: dsh`，`upsert` 真建出 DSH 任务 `schedule-095e2be3-…`，`pause` 删底层并升版本 2，`cancel` 升版本 3。
- **取证**：真实历史只有 1 张已完成 ticket、5 条 decision（accept 1 / ignore 4）、9 条 trigger、**effect 0 行、outbox 0 行** —— 所以「成功」用真实历史（a），「等待」「失败重试」只能夹具造件（b）＋源码可证（c），三种标注见 `acceptance.md`。

## 改动

| 文件 | 改了什么 |
| --- | --- |
| `plugins/dsh-assistant/package.json`（新） | 纯 JS 包，`type: module`，`dsh.bundle.patch` 指向自带 patch；无第三方依赖。 |
| `plugins/dsh-assistant/cordis.patch.yml`（新） | `insert: id/name dsh-assistant` 一行，走 profile patch 挂载。 |
| `plugins/dsh-assistant/scheduler/domain.js`（新） | 纯函数：时区算术（含夏令时缺口/重叠）、cron Vixie 语义、槽位键、规则与时间校验、投影。零 IO。 |
| `plugins/dsh-assistant/scheduler/store.js`（新） | 单文件 JSON 存储：串行写队列、临时文件 + 原子 rename、0600、坏文件报 `StoreError('store_unavailable')`。 |
| `plugins/dsh-assistant/scheduler/scheduler.js`（新） | `AssistantScheduler`：命令语义、版本 CAS、槽位去重、轮询投影、暂停/恢复/取消。 |
| `plugins/dsh-assistant/scheduler/adapters/dsh.js`（新） | 把业务规则翻译成 DSH `schedule.create/delete` 请求；读 `catalog()` 回下一次时间。 |
| `plugins/dsh-assistant/scheduler/adapters/memory.js`（新） | 不落盘的假适配器（也是无 `schedule` 服务时的降级档）。 |
| `plugins/dsh-assistant/index.js`（新） | 装配 + `ctx.provide('assistantScheduler')` + `/dsh-assistant/api` 三路由 + 到期轮询挂 `ctx.effect`。 |
| `plugins/dsh-assistant/README.md`（新） | 契约引用、偏差、到期语义、已知限制。 |
| `tests/assistant-contract.test.mjs`（新） | 26 项：两适配器跑同一组契约。 |
| `tests/assistant-scheduler.test.mjs`（新） | 14 项：域算术、存储、装配、路由护栏、轮询清理、配置。 |
| `scripts/setup-dsh-assistant.mjs`（新） | 注册/检查/卸载；面板未停时拒绝操作。 |
| `scripts/lib/component-setup.mjs` | **只加一行** `['dsh-assistant', join(root,'plugins','dsh-assistant')]`，进默认组件注册。 |

## 与契约的偏差（deviation，契约 §4 只冻结了方法名）

- **pause**：`status='paused'`、清 `nextRunAt`、删底层 DSH 任务、`version+1`；业务记录保留，旧句柄留 `adapter.lastScheduleId`。重复暂停幂等成功（不加版本）。
- **resume**：必须能算出下一次（周期规则按规则重算；`at` 规则可给新 `at`，否则要求原 `at` 仍在未来），重建底层任务、`version+1`。**周期规则拒绝 `at`**（不静默忽略）。
- **cancel**：确认删底层后 `status='cancelled'`、`version+1`；记录保留供追溯；已取消再取消幂等。已完成（`completed`）不允许取消。
- **底层删除失败不半途改记录**：`pause`/`cancel` 返回 `adapter_refused`，记录保持原状，让调用方重试。
- **内容改动不升版本**：`title`/`instruction`/`goalId`/`kind` 变更不动版本；影响时间或状态的改动才升。
- **换适配器要显式对账**：`upsert` 发现 `record.adapter.kind !== 当前 adapterKind` 回 `adapter_refused`，不混写。
- **DSH 适配器要求 `adapter.sessionId`**（契约 §4 已补该字段）：底层 schedule 必须绑会话才能投递。

## 未验证 / 留给后续

- **真实投递端到端**没验：隔离实例里 `schedule.create` 接受的是合成 session id `session-e1-verify`，到点投进真实会话属 E7。
- **`daily/weekly/cron` 与 DSH 的时区实现在夏令时边界是否逐分钟一致**未逐条对账；本插件优先采用 DSH `catalog()` 给出的 `scheduledAt`，读不到才用自己的纯函数兜底。
- 切换实现后**旧底层孤儿任务清理**（用 `lastScheduleId` 反查）未实现。
- `assistantWork` / `assistantWhisper` / `assistantTrace` 未实现（E4/E5/E6 在同一插件的服务面扩展）。
- 真实 profile 的**注册尚未执行**（需要停面板；3082 由 lead/E7 收口），隔离实例已用同一份 patch 证明可挂载。
