# 发布说明

2026-11-25 · E4 交付：`plugins/dsh-assistant/work/`（持久目标、结果回写与续排）、`/dsh-assistant/api/goals`、主会话工具 `assistant_goal`、`/state.goals`。**不含**页面实现（daily-memory 的「工作」页由 E3b 做）、不含 E5 whisper。

## 交付物

```
plugins/dsh-assistant/work/
  domain.js      纯函数：投影、字段校验（允许时段逐条点名）、执行态、续排输入、允许时段物化
  goals.js       AssistantWork：list/get/upsert/pause/resume/complete/advance/reconcile/轮询
  tool.js        assistant_goal：只绑主会话，agent/disposed 释放
  index.js       服务 + 路由与护栏 + 工单/决策读取器 + 降级门面
plugins/dsh-assistant/index.js
  apply() 末尾追加 // === E4 goals begin/end 注册块
  /state 追加 goals（任一列表不可用进 problems，其它字段不变）
tests/assistant-work.test.mjs   22 项
docs/logs/2026-11-assist/E4-work/{summary,verification,acceptance,release}.md
```

## 数据与配置（不在仓库里）

```
$DSH_HOME/assistant/goals.json    # 目标记录（业务 ID goal_<12hex> 主键）
$DSH_HOME/assistant/schedules.json # E1 的安排（续排会写 goalId，级联靠它）
$DSH_HOME/assistant/config.json   # 可选：{"adapter":"dsh|memory","pollMs":30000}
```

升级/回滚都不动这两个 JSON；删掉插件只是不再读写它们。`goals.json` 首次写入时由 E1 的存储建目录并 0600。

## 接线

与 E1 同一个插件，不需要额外注册：

```
npm run stop
node scripts/setup-dsh-assistant.mjs      # 或 npm run setup:components（含同一行）
npm start
curl -s http://127.0.0.1:<port>/dsh-assistant/api/state   # 期望 goals:[] 且 adapter 与配置一致
```

## 页面（daily-memory「工作」页）字段契约

- `GET /dsh-assistant/api/goals[?status=active|paused|done|blocked]` → `{ok:true, goals:[…]}`，按 `updatedAt` 降序；无分页参数（服务端上限 500）。
- 一项目标（`projectGoal` 的全部字段）：
  `id`（`goal_<12hex>`）、`version`（CAS 用）、`statement`（用户原话，原样展示）、`successCriteria: string[]`、`dueAt?`、`allowedWindows?: {days:1-7[],startTime:'HH:mm:ss',endTime,timeZone}[]`、`estimateMinutes?`、`progress: {at,note,ticketId?,artifactRef?}[]`、`status: active|paused|done|blocked`、`blockedReason?`、`nextCheckAt?`、`lastRun?: {at, ticketId?, outcome?, reason?}`、`scheduleIds: string[]`、`createdAt`、`updatedAt`。
- `lastRun.outcome` 取契约 §9 执行词表，另加内部态 `skipped`（决策没派工，`reason` 为 `decision_ignore` / `decision_unavailable`）。
- `POST /dsh-assistant/api/goals`，信封 `{action, id?, expectedVersion?, idempotencyKey?, input?}`：
  - `upsert`：`input` 可含 `statement` / `successCriteria` / `dueAt` / `allowedWindows` / `estimateMinutes` / `status?`（只允许 active，其他状态不能绕过）；更新必须带 `id`+`expectedVersion`。
  - `pause` / `resume`：`{action,id,expectedVersion?}`；会级联暂停/恢复该目标的安排，失败进 `problems` 不阻断状态。
  - `advance`：`{action,id,input:{note,ticketId?,artifactRef?},idempotencyKey?}`。
  - `complete`：`{action,id,input:{satisfied:[…]},idempotencyKey?}`；`satisfied` 必须逐条覆盖全部 `successCriteria`。
- 错误码 → HTTP：`invalid_input` 400、`not_found` 404、`version_conflict` 409、`adapter_refused` 422、`dependency_missing` 503；成功一律 200。
- 幂等：`advance`/`complete` 带同一个 `idempotencyKey` 重放返回同一结果（`duplicate:true`，版本不变）；表上限 50 条，按时间淘汰最旧。
- 长度上限：`statement` 2000、条件 20 条×500、允许时段 14 条、进度说明 1000、`artifactRef` 1000、`estimateMinutes` 1–1440。

## 回滚

```
npm run stop
node scripts/setup-dsh-assistant.mjs --remove
npm run start
```

`$DSH_HOME/assistant/` 保留（目标与安排不丢）；要连数据一起清，手动删该目录。启用前没有本插件的 profile 只是少了 `assistantScheduler` / `assistantWork` 两个服务与 `/dsh-assistant/api` 前缀，其它功能不受影响。

## 运行期成本

- 轮询默认 30s：读一次 `goals.json` + 该目标相关的 `schedules.json`；只有存在 `pendingTriggers` 时才额外请求一次 `GET /orchestrator/api/decisions?limit=200`（本机 HTTP，只读）。
- 一次命令 = 一次读 + 一次原子写；无后台队列、无额外进程、无内存副本（真相只有文件）。
- 续排每次只建 0 或 1 条安排；已有 active/paused 安排时认领 `nextRunAt`，不重复建。
- 目标没有允许时段时会打印一条 `info` 日志并在安排说明里写「一次性检查，不是自主选窗」；不是静默降级。

## 红线遵守

- 上游三仓（`deepseek-harness/`、`superagent/`、`plugins/surfcore/`）**只读**：只读源码/路由定义，未编辑、未打补丁。
- **未 git 提交**，未 stage；`plugins/dsh-assistant/` 与 `tests/assistant-work.test.mjs`、`docs/logs/2026-11-assist/E4-work/` 均为未跟踪新增。
- **未启动/重启 3082**；隔离实例用独立 `DSH_HOME` + 端口 3092，跑完已杀，端口已关。
- 未改 `plugins/dsh-daily/`、`plugins/dsh-evolution/`、`plugins/dsh-assistant/scheduler/`；`index.js` 只在约定 E4 块内追加。
- 文档与日志无凭据；隔离实例复制过 `.env`/`.credentials.yaml` 到 `.artifacts/`（gitignore 覆盖，未提交），内容未写进任何文档。

## 已知缺口（下一轮接）

1. **真实派工 → 决策 → ticketId 活链路**未端到端验证（隔离历史为空），留 E7。
2. **dismiss 精确区分**需要上游 `decisionView` 暴露 `dismissed`（上游只读，向 lead 报告）；当前用 `ignore`/`unavailable` 且无 ticket 视为没派工。
3. `package.json` 的 `./work` export 与 `files` 条目未加（不在本轮写范围，运行时无依赖）。
4. 真实 DSH 底层暂停/恢复失败分支只保证收进 `problems`，实际 `adapter_refused` 回归由 E1 契约测试覆盖。
5. 3082 真实面板与 profile 注册仍待 lead/E7 收口。
