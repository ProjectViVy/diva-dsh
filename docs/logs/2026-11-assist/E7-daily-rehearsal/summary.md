# E7 · 场景 3 预演（纠正之后、真实定时简报）— 交付摘要

对应任务：task-15。这是 Epic 的**预演**，不是新页面：把「用户否定过观察 + 自己加了关注主题」之后
真正跑一次个人助手，看四个前提是否成立。所有证据都由脚本在隔离实例上现场跑出来。

## 1. 怎么跑的

- 脚本：`scripts/daily-e7-rehearsal.mjs`（`node scripts/daily-e7-rehearsal.mjs`）。
- 隔离：独立 `DSH_HOME=.artifacts/dsh-e7-daily-home`、独立 profile `daily-e7`、端口 **3095**；
  真实实例 3082 全程未启动/未触碰。跑完 `taskkill` 收尾（`--keep` 可留）。
- 复制进隔离 home 的东西：`.env`、`.credentials.yaml`（只留 `refs` 段）、`.anonymous-user-id`、
  `connectors/`、`daily/`（config/state/digest-state/user-insight/历史产物）、profile 树；
  **不复制** `harness/runtime.json`（那是真实例的运行时 token）与 `sessions/`。
- 产物：`.artifacts/assist-epic/e7-daily-rehearsal.json`（每步 `ok`、`result`、失败时的 `raw`），
  宿主日志 `.artifacts/assist-epic/e7-daily-host.log`。脚本不打印 token/凭据。

## 2. 四段结论

| 段 | 内容 | 结论 |
| --- | --- | --- |
| 1 | 纠正两条路：面板「不准确」→ dismissed；`config.digest.topics` 增一条 | **通过**（1a–1d） |
| 2 | 真 Google + 真网页 + 真模型，Today 两区 | **未验证**（2b–2f）：隔离实例模型调用报 `MISSING_CREDENTIAL` |
| 3 | 一个来源坏掉，其余照常 + warning 可见 | **通过**（3a–3c） |
| 4 | 宿主 `/state` 的 `state`/`overdue` 真读 | **通过**（4a–4d） |

第 1 段：`POST /dsh-daily/api/user-insight/dismiss {id}` → 200 且磁盘 `dismissed` 里出现该 id；
`projectPreferences` 投影里这条观察的主题**消失**（beforeHas=true → afterHas=false）。
`PUT /dsh-daily/api/config` 把 `digest.topics` 变成 3 条（含新主题「量子计算」），回读一致，
投影前 3 全是 `basis.kind='interest'`。隔离 home 没有观察时种一条**明确标注** `source:'rehearsal'`
的样本，JSON 里 `seeded:true`。

第 3 段：把**隔离 home 的** `storages/schedule.json` 写成坏 JSON（真实 home 不动），
重扫后其余来源仍出 7 条注意项、页面不空；`warnings` 出现 `{source:'schedule', reason:…}`。

第 4 段：建一条 8 秒后到期的提醒（轮询 60 秒，让它停在「到点 / 下次 tick」之间）：
未到点 `state:'scheduled'` 无 `overdue`；到点后 `state:'scheduled'` + `overdue:true`（`status` 仍 `active`）。
页面「宿主给的 `state`/`overdue` 优先，缺了才派生」由单测覆盖（含「过期但宿主说 missed 就画已错过」）。

## 3. 这一段改了什么（都是 E7 现场发现的产品缺口）

1. **模型失败不再只有一句话**（`briefing-worker.js`）：`finish` 的 `failure{code,message}` 拼进错误，
   兜底仍是「简报模型调用失败」。改完第一次重跑就拿到了真原因：
   `简报模型调用失败（MISSING_CREDENTIAL：llm-pi-ai: no credential for provider route "opendesign"…）`。
2. **空结果不再冒充成功**（`briefing-worker.js` + `job.js`）：邮件与搜索都空时不再静默早退——
   worker 返回 `complete:false` + `stats{mail,web,topics}` + 一条
   `{source:'digest', reason:'邮件与搜索都没有结果，本次没有生成推荐（搜索 0 条、邮件 0 条）'}`；
   作业层把「空结果：搜索 N 条、邮件 M 条」写进 `digest-state.lastError`，`lastCompleteAt` 不前进。
3. **`basis` 一路到 Today**（`job.js`）：`readBrief` 的 digest 白名单放行 `basis`（只认 `kind/text/id`）
   与 `digestStats`；页面 `briefOf` 同样只认 `kind/text`。此前 worker 写了依据、投影把它丢了。
4. **推荐区空白要说清查了几条**（`client.js`）：「想了解」为空且有 stats 时显示
   「今天没有值得推荐的（搜索 0 条、邮件 0 条） · 主题：…」，不再只写「没有找到合适的推荐」。

## 4. 需要回真宿主验的两件事

1. **真模型简报**：隔离实例卡在 provider 凭据（同一份 provider/model/tools/reasoning 直连 HTTP 200，
   说明不是网络/key/model 名的问题，是这套隔离 home 里凭据服务不认 `OPENDESIGN_API_KEY`）。
   真宿主那一轮重跑 `/dsh-daily/api/run {kind:'digest'}` 即可判定。
2. **`web.search` 为什么 0 条**：真宿主 `daily/2026-11-25.json` 是 `digest=0`、`warnings=[]`、
   `digestRanAt` 已写——说明走了「邮件与搜索都空」的早退。按契约，provider 没配/不可用会**抛错**
   （会变成 `公开搜索/读取失败` 的 warning），而这里没有 warning，所以定性为
   **(c) 查了但 0 条**：3 个主题（真配置 `topics:[]`，来自 4 条洞察的投影）各查了一次，全空。
   本轮新增的 `digestStats{mail,web,topics}` 会让真宿主下一次跑完后直接把「用了哪些主题、各几条」写进产物，
   不用再靠推断。

## 5. 没做/不在本轮

- `/state` 的 `missedSlot` 缺口不由我补（归宿主编排）；页面继续容忍缺失。
- 3082 真宿主那一轮由 Lead 排窗口；本轮的改动都不需要重启才能被测（隔离实例每次新起）。

## 6. 数字

- `node --check`：`scripts/daily-e7-rehearsal.mjs`、`briefing-worker.js`、`job.js`、`client.js` 全 0。
- `node --test tests/daily-*.test.mjs`：**190 / 186 pass / 0 fail / 4 skipped**，exit 0。
- 预演：**12 / 17 步**，`verdict = {corrections:pass, briefing:unverified, partialFailure:pass, scheduleState:pass}`。
