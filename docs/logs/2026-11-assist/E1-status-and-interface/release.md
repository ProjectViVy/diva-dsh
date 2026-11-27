# 发布说明

2026-11-25 · E1 交付：`plugins/dsh-assistant/`（调度门面）+ 接线脚本 + 两组测试。**不含**页面改动（E3b 由 daily-memory 做）、不含 `assistantWork`/`assistantWhisper`/`assistantTrace`。

## 交付物

```
plugins/dsh-assistant/
  package.json            纯 JS 包，无第三方依赖，dsh.bundle.patch 指向自带 patch
  cordis.patch.yml        insert: dsh-assistant
  index.js                装配 + ctx.provide('assistantScheduler') + /dsh-assistant/api 三路由 + 到期轮询
  scheduler/domain.js     纯函数：时区算术、cron、槽位键、校验、投影（零 IO）
  scheduler/store.js      单文件 JSON：串行写队列 + 原子 rename + 0600
  scheduler/scheduler.js  门面：list/get/upsert/pause/resume/cancel/subscribeDue/resolveDue/tick
  scheduler/adapters/dsh.js     真调度（ctx.get('schedule')）
  scheduler/adapters/memory.js  假实现/降级档
  README.md
scripts/setup-dsh-assistant.mjs   注册 / --check / --remove（面板未停时拒绝）
scripts/lib/component-setup.mjs   +1 行，进 npm run setup:components 默认注册
tests/assistant-contract.test.mjs 26 项（两适配器同组契约）
tests/assistant-scheduler.test.mjs 14 项（域/存储/装配/路由/轮询/配置）
docs/logs/2026-11-assist/E1-status-and-interface/{summary,verification,acceptance,release}.md
```

## 数据与配置（不在仓库里）

```
$DSH_HOME/assistant/schedules.json   # 业务记录（业务 ID 主键）
$DSH_HOME/assistant/config.json      # 可选：{"adapter":"dsh|memory","pollMs":30000,"missedWindowHours":24}
```
升级/回滚都**不动**这两个文件；删掉插件只是不再读写它们。

## 接线（需要停面板，交给 lead/E7 执行）

```
npm run stop
node scripts/setup-dsh-assistant.mjs          # 或 npm run setup:components（含同一行注册）
npm run start
curl -s http://127.0.0.1:<port>/dsh-assistant/api/state   # 期望 {"ok":true,"adapter":"dsh","schedules":[]}
```

注册内容只有三项：`package.json` 依赖 `dsh-assistant: link:.../plugins/dsh-assistant`、`node_modules/dsh-assistant` 链接、`dsh.profile.bundles` 里加 `dsh-assistant`。

## 回滚

```
npm run stop
node scripts/setup-dsh-assistant.mjs --remove
npm run start                       # 或 npm run setup:components 重新生成
```
`$DSH_HOME/assistant/` 保留（历史记录不丢）；要连数据一起清，手动删该目录。启用前的 profile 无本插件时，宿主只是少了 `assistantScheduler` 服务与 `/dsh-assistant/api` 前缀，其它功能不受影响（没有人强制依赖它）。

## 红线遵守

- 上游三仓（`deepseek-harness/`、`superagent/`、`plugins/surfcore/`）**只读**：只读源码与只读 sqlite 探测，没有编辑；没有打 Superagent 补丁。
- **未 git 提交**，未 stage；`plugins/dsh-assistant/` 是新增目录。
- **未启动/重启 3082**；隔离实例用独立 `DSH_HOME` + 端口 3091，跑完已停，端口已关。
- 日志与文档无凭据：隔离实例复制过 `.env`/`.credentials.yaml` 到 `.artifacts/dsh-assist-verify-home`（`gitignore` 覆盖，未提交），验证后未把内容写进任何文档。
- 未改 `plugins/dsh-daily/index.js`、`client.js`。

## 运行期成本

- 轮询默认 30s 一次 `schedules.json` 读取（几十 KB 级），`unref()` 不拖进程；可配置 `pollMs`（最小 1000）。
- 一次命令 = 一次读 + 一次原子写；无后台队列、无额外进程、无内存缓存副本（真相只有文件）。
- 底层 DSH 任务只在需要时建立：`at`/`every`/`daily`/`weekly`/`cron` 一条业务记录对应 0 或 1 条 DSH 任务。

## 已知缺口（下一轮接）

1. **契约 §9 状态词表**：缺 `paused`，且我这层不会自然进入 `waiting` —— 见 `acceptance.md` D 段，等 lead 定稿再做投影（E3 页面要读）。
2. **提醒类只有一条投递路径**（lead 的 E3 约束 1）：当前 `tick()` 对所有 kind 都发 due 事件；E3 要按 kind 分流（reminder 走 DSH 原生投递 + tick 只做标记与漏投兜底，routine/autonomous 走 due → 派工），并补「同一槽位不通知两次」的用例。
3. **派工**（E3 约束 3）：`sources.register('assistant')` + `context.receive(...)`，稳定 triggerId `assistant:<scheduleId>@<version>#<slot>`，重放 `duplicate`。
4. **选窗**（E3 约束 4）：无可行窗口回确定失败并带冲突原因。
5. 切换实现后的底层孤儿任务清理（按 `lastScheduleId` 反查）。
6. 真实投递端到端（E7）。
