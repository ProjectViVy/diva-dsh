# E3 验证记录

日期：2026-11-25｜执行者：host-orchestration｜所有命令在根目录 `C:\Users\Administrator\Desktop\diva-dsh` 跑。

## 1. 语法检查

```
node --check 逐个 12 个改动/新增文件 → checked=12 failed=0
```

## 2. 新用例（E3）

```
node --test tests/assistant-task.test.mjs
→ tests 18 / pass 18 / fail 0 / duration_ms 1029
```

覆盖：会话归属 4 分支、选窗 4 例、自主排期（无允许时段拒绝 / 选进最早空档 / 无窗带冲突原因）、
提醒（不发事件+overdue 可见 / 回执到达记 dsh / 宽限外兜底一次 / 重启后重放不通知 /
无订阅者记 blocked）、派工（触发形状与去重键 / duplicate 照实记 / orchestrator 缺席 blocked 且不重复消费）、
改期旧槽位失效、工具 create/list/pause 与版本冲突、源健康上报、页面 POST 会话回落。

## 3. 既有用例（E1，随 E3 语义更新后）

```
node --test tests/assistant-contract.test.mjs   → tests 26 / pass 26 / fail 0
node --test tests/assistant-scheduler.test.mjs  → tests 14 / pass 14 / fail 0
node --test 三个 assistant 文件一起              → tests 58 / pass 58 / fail 0 / exit 0
```

两处对 E1 用例的**必要**改动（不是放宽断言）：

1. 到期事件的 4 个用例改用 `kind:'routine'`（提醒已定为单路径、不发事件），另在 E3 新增
   `kind:'reminder'` 的专测证明「不发事件」。
2. 假 ctx 的 `inject` 给的 scope 补上 `effect`（真 Cordis 的 scope 有 `effect`/`get`）；
   缺它会让 `work/index.js` 的 `scope.effect` 在测试里凭空抛错，是假件不足，不是插件缺陷。

## 4. 全量回归

```
node --test tests/*.test.mjs
→ tests 1695 / pass 1680 / fail 5 / skipped 10 / exit 1
```

**5 个失败全部在 `tests/assistant-work.test.mjs`（assist-goals 的 E4 宿主模块，task-10 进行中），
不是本轮改动引入**：

```
node --test tests/assistant-work.test.mjs
→ tests 16 / pass 10 / fail 6
RangeError: Invalid time value
    at materializeWindows (plugins/dsh-assistant/work/domain.js:305)
    at AssistantWork.planContinuation (plugins/dsh-assistant/work/goals.js:637)
AssertionError: 主会话必须拿到 assistant_goal   (tests/assistant-work.test.mjs:705)
```

失败点在 `work/` 内部（它们自己的窗口物化与自己工具注册断言），与 `scheduler/`、`dispatch/` 无关；
我的 58 项在同一次全量里全过。对比基线：lead 给的 1641/1631/0（E1 收尾时）→ 现在 1695/1680/5，
新增 54 项来自 E4 队列，5 个失败同源。

## 5. 隔离宿主（真宿主、真 HTTP、端口 3092）

用独立 profile `assist-verify` + 独立 `DSH_HOME=.artifacts/dsh-assist-verify-home` 起真宿主，
**3082 全程未动**（验证前后 `Get-Process -Id 27324` 都在，启动时间 5:11）。

```
node .artifacts/assist-epic/e3-isolated-host.mjs → exit 0
```

| 步骤 | 结果 |
| --- | --- |
| 匿名请求 `/state` | **401**（护栏生效） |
| token 登录 | **303 + Cookie** |
| `GET /state` | **200**，`adapter:"dsh"`，0 条 |
| `POST upsert`（页面路径，**不带会话**） | **200**，会话回落到真主会话 `orchestrator-6431c655…`，底层建出 `schedule-19d982b7…` |
| `POST upsert`（提醒 + 显式会话，1 小时后） | **200**，`state:"scheduled"`，`nextRunAt` 正确 |
| `POST upsert`（自主排期：窗口 02:43–08:43、忙碌 02:43–03:43） | **200**，`nextRunAt = 03:43`（= 忙碌块结束，跳过忙碌） |
| `POST upsert`（无可行窗） | **502 `adapter_refused`**："允许时段里没有能放下这次安排的连续空档" |
| `GET /schedules` | 3 条，字段 `status/state/nextRunAt/adapter.sessionId` 齐全 |
| 取消 3 条 | 全部 `cancelled` |
| 收尾 | 进程已杀，`Get-NetTCPConnection -LocalPort 3092` = 0 条 |

## 6. 红线自查

- 未提交 git（`git status` 里本轮路径均为未跟踪/M 之外的既有改动，无 commit）。
- 未改上游三仓；未改 `plugins/dsh-daily/{index,client}.js`；未改 `plugins/dsh-daily` 任何文件。
- 未启动/重启 3082；只起了隔离实例 3092 并已关闭。
- 日志无凭据（隔离 home 里的 `.env`/`.credentials.yaml` 副本已删）。
