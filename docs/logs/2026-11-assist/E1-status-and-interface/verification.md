# 验证

2026-11-25 · 全部在本机工作树真跑；**未重启 3082、未提交 git、未改上游三仓**。隔离实例用独立 `DSH_HOME` + 端口 **3091**，跑完即停。

## 1. 本轮批次（交付锚点，只跑我这两个文件）

```
node --test tests/assistant-contract.test.mjs
```
**26 项 / 26 过 / 0 挂 / 0 跳过 / exit 0**（6916 ms）。这份文件把同一组契约对 `memory` 与 `dsh` 两个适配器各跑一遍。

```
node --test tests/assistant-scheduler.test.mjs
```
**14 项 / 14 过 / 0 挂 / 0 跳过 / exit 0**（764 ms）。

两个文件合计 **40 项全绿**。改动文件 `node --check` 全过（`index.js`、`scheduler/domain.js`、`scheduler/store.js`、`scheduler/scheduler.js`、`adapters/{dsh,memory}.js`、`tests/assistant-{contract,scheduler}.test.mjs`、`scripts/setup-dsh-assistant.mjs`）。

## 2. 全量回归

```
node --test tests/*.test.mjs
```
**1641 项 / 1631 过 / 0 挂 / 10 跳过 / exit 0**。lead 开工基线：1577 / 1567 / 0 / 10 / exit 0 —— 测试数 +64（我的 40 项 + 队友新增），挂 0、跳过数不变。

**如实记一条插曲**：第一次跑全量时，`tests/daily-client.test.mjs` 里有 2 项红（任务页「改期/暂停/取消」按钮顺序与「成功后要重新读 state」）。那是队友正在写的 E3b 文件，我正好撞上中间态；单独复跑该文件 **78 / 74 过 / 0 挂 / 4 跳过**，随后全量复跑 **0 挂**。不是我的回归，也不是既有已知失败。

## 3. 变异检查（证明用例真的守着这些行为）

`.artifacts/assist-epic/mutation-check.mjs`：逐个把关键行为改坏、跑上面两个文件、再恢复原文件。

| 变异 | 结果 | 红的用例 |
| --- | --- | --- |
| 删掉 `resolveDue` 的版本比对 | fail=4 | 两个适配器各自的「改期升版本…旧槽位不生效」 |
| `pause` 不清底层句柄 | fail=2 | 两个适配器的「pause 删底层任务…」 |
| 忽略错过窗口（超窗也发事件） | fail=2 | 两个适配器的「错过窗口只标 missed…」 |
| 定时器不 `unref()` | fail=1 | 「轮询：定时器 unref，stop 与插件卸载都清掉」 |
| 槽位键去掉版本 | fail=6 | 槽位键拼装/旧槽位/重放类用例 |

基线 fail=0，**5/5 被用例抓住**。

## 4. 隔离实例（真 DSH 宿主，端口 3091）

`.artifacts/assist-epic/e1-isolated-host.mjs`：复制 `profiles/superagent-local` 成 `assist-verify`（`node_modules` 全是 link，重建成本低），独立 `DSH_HOME=.artifacts/dsh-assist-verify-home`，profile 内 `port: 3091`，拉起真宿主 → 打真 HTTP → 自动杀进程。**3082 全程未动**（`npm run status` 前后都是 `manually_stopped`）。

```
== 凭据：匿名请求 → 401（护栏生效）；带 token 登录 → 303
== GET /dsh-assistant/api/state → 200
{ "ok": true, "adapter": "dsh", "schedules": [] }
== POST upsert → ok=true
item.id = sch_79d9c60a7482, version=1, status=active
adapter = { kind: "dsh", scheduleId: "schedule-095e2be3-6951-462c-969f-c8e872c9b114", sessionId: "session-e1-verify" }
nextRunAt = 2026-11-24T23:09:38.435Z（= 建单时刻 +1h，DSH 自己算的）
== GET /dsh-assistant/api/schedules?status=active → {"ok":true,"count":1}
== POST pause → status=paused, version=2, lastScheduleId=schedule-095e2be3-…（底层已删、句柄留痕）
== POST cancel → status=cancelled, version=3
```

日志尾部 `dsh web: http://127.0.0.1:3091/?token=…` 正常，无异常栈。收尾确认端口 3091 已关闭、进程已退出。

**这说明**：插件能在真宿主里被 profile patch 挂载、`ctx.provide` 生效、`ctx.get('schedule')` 取到真服务（`adapter: dsh` 不是降级档）、真建出 DSH 任务、两条路由在真护栏下工作。

## 5. 存储与并发

`store：并发修改串行执行，一个都不丢` —— 20 个 `mutate` 并发 push，落盘 JSON 得到 20 条且 id 无重复（串行队列 + 原子 rename）。
`store：坏文件明确报错` —— 写坏 `schedules.json` 后 `snapshot()` 抛 `StoreError('store_unavailable')`，门面把命令映射成 `dependency_missing`（宿主问题不冒充调用方输入问题）。

## 6. 接线脚本

```
node scripts/setup-dsh-assistant.mjs --check
→ dsh-assistant is not registered yet; run "npm run stop && node scripts/setup-dsh-assistant.mjs && npm run start". exit 1
```
检查逻辑可用；**真实 profile 尚未注册**（需要停面板，3082 由 lead/E7 收口）。挂载能力已由第 4 节的隔离 profile 证明。

## 7. 未验证（不许当成已验证）

- 真实投递：合成 `sessionId` 只是让 `schedule.create` 成功，**到点投进真实会话没验**（E7）。
- `daily/weekly/cron` 与 DSH 时区实现在夏令时边界是否逐分钟一致：没对账（本插件优先用 DSH 的 `scheduledAt`）。
- 切换实现后的底层孤儿任务清理：未实现。
- 页面端到端（E3b）不在本轮范围。
