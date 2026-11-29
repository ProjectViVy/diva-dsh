> **最新补验：后台搜索账号接线已修复，真实 web=24/mail=5/digest=6、basis 6/6、warnings=0。E7 当前 16/18，仍因输入串旧工单、trace 缺 ticket 保持 partial。** 详见 [搜索修复](../../2026-11-assistant-loop/v0.8.0-background-search-account/summary.md)。

> **2026-11-25 18:38 续接结论：真实宿主已按主人授权重启并完成取证；E7 = partial，禁止关闭 Epic。** 新发现：输入被 local subject 的历史工单订阅吸收，新工单和 trace 回写未成立；真简报 mail=4/web=0/digest=0。详情与 18 项复核结果见 [真实宿主续接](../E7-real-continuation/summary.md)。下文为此前阶段历史，不再把「等重启/拿 token」作为当前阻塞。

# E7 统一验收 · 阶段记录（2026-11-25）

**结论先行**：E1–E6 全部落地，全量测试 **1756 项 / 1745 过 / 1 挂**（`memory-plugin.test.mjs:2408`，既有 Bilibili 网络 flaky，与本次无关）/ 10 跳过；助手六套 **117/117**。E7 三场景在**隔离真宿主**上取了运行证据：场景 1 全绿；场景 2 主干绿、两段余项（6c ticketId 回写、7 Evolution 候选）；场景 3 纠正段全绿、真模型简报段因隔离实例缺 provider 凭据未验证。**E7 期间还抓到一个闭环级缺口并修好：派工此前根本不产生工单**（详见第二节最后一行）。唯一必须回到 3082 的动作，是重启一次宿主后跑真模型简报与真工单链。

## 一、这轮 E7 实际验到了什么

| 场景 | 验收句 | 结论 | 证据 |
| --- | --- | --- | --- |
| 1 跨会话继续 | 交办 → goal + schedule；改期 + 重启 + 重放旧唤醒只有新的生效；结果可追溯；目标未达成仍在推进 | **pass（14/14 步）** | `.artifacts/assist-epic/e7-rehearsal.json` |
| 2 主动发现 | 真邮件 → 带证据 whisper；忽略后不再提；重复接受只有一张工单；可恢复失败可追溯；技能缺口转候选 | **主干 pass / 2 项余** | `e7-scenario2.json`（真 Gmail）、`e7-scenario2b.json`（blocked 恢复） |
| 3 纠正影响明天 | 纠正观察 → 下次简报按纠正后的兴趣；Today 两区符合偏好；单来源失败仍可读 | **纠正段 pass / 简报段 unverified（环境）** | `e7-daily-rehearsal.json` |

### 场景 1（真宿主、真 HTTP、非 mock）
1. 提醒 `at=now+90s`：`scheduledAt 23:24:24.651Z → deliveredAt 23:24:24.698Z`（**47ms**），`/state` 记 `delivery{path:'dsh',status:'delivered',messageId}`；会话里 `[SCHEDULE REMINDER]` **恰好 1 条**，再等两拍仍 1 条。
2. `routine` 单路径：会话里原生提醒 **0 条**、`delivery.path='assistant'`、只派工一次。
3. 同槽位重放 → `delivery.status='duplicate'`，无第二次下发。
4. 改期到 v2 后重启宿主，重放 slotA → **409 `version_conflict`「记录版本是 2，槽位版本是 1」**，未派工。
5. 漏投兜底：`/state` 与 `trace?type=schedule` 都读到 `{path:'fallback',status:'blocked',reason:'no_dispatch_subscriber'}`，`degraded=true`。
6. 目标链：`POST /api/goals`（用户原话原样）→ 带 `goalId` 建安排 → 到期派工 → 目标 reconcile 推进。

### 场景 2
- 真 Gmail 邮件 `1a20fce50e2b0e0e` →（回拨隔离 home 游标 238839→238779）→ 决策 `9a6627b2926b3f13c910871b6f57840c` → `whisper_8cbaf527bb52`，14 秒，证据 `gmail:1c4d984f…` 含引文与时间。
- `ignore(always)` 后重启 + 回拨同一封：记录数不变（不再打扰）。
- 隔离实例（disable `dsh-superagent`）：accept → `503 dependency_missing` → `status='blocked'`、`blockedReason='dependency_missing:orchestrator'`；同 home 换正常 profile 重启 → 15s 内回 `new`；`trace?type=whisper` 的 `downstream` 按时间含 `new → blocked → new → accepted` 四段。
- 余项：**6c** 再 accept 后 `ticketId` 未在窗口内出现——按契约 §1「工单由 Superagent 的 Eval 决定产生，`trace` 允许 `ticketId` 暂时缺失」不算失败，接受为**异步语义**，回写留到真宿主验；**7** `POST /dsh-evolution/api/dream/refine` 真发出，返回 **422 `EVOLUTION_DREAM_REFUSED`**（`Manual refine requires current sessionId or explicit crossSession`），未取得候选。

### 场景 3
- 面板「不准确」→ `dismissed` 落盘 → 该观察不再进主题投影；`PUT /config` 增「量子计算」→ 前 3 主题全为 `basis.kind='interest'`。
- 单来源失败：把隔离 home 的 `storages/schedule.json` 写坏 → 其余来源仍出 7 条注意项，`warnings` 有 `{source:'schedule',reason:'读不到：Unexpected end of JSON input'}`，页面不空。
- 宿主安排态：到点未投递时 `/state` 给 `state='scheduled', overdue:true`（页面「已到期，等待投递」），不是 `running`。
- **未验证**：真模型简报（隔离实例报 `MISSING_CREDENTIAL: no credential for provider route "opendesign"`，同机直连同一 provider/model/tools 均 200 → 环境问题）；因此 Today「想了解」的 `basis` 与 `digestStats` 空态文案未在真机看到。

## 二、这轮修掉的真 bug（有失败原文）

| 问题 | 现象 | 归处 |
| --- | --- | --- |
| logger 形状错位 | 目标名下有安排到期 → reconcile → `TypeError: this.log is not a function` → **宿主 fatal 退出** | `work/goals.js`、`whisper/whispers.js` 归一 + `index.js` 只适配一次 + 后台轮询兜底 |
| 双通知 | `routine`/`autonomous` 既有 DSH 原生提醒又有 assistant 派工 → 用户看到两条 | 契约 §4「投递单路径」+ `routine` 不建 DSH 任务 |
| 空结果静默 | 邮件与搜索都 0 时 worker 早退，`digest=0`、无 warning、`lastError=null` | 返回 `complete:false` + `stats` + `digest` warning；页面显示「今天没有值得推荐的（搜索 N 条、邮件 M 条）」 |
| 错误被吞 | 简报失败只有一句「简报模型调用失败」 | 透出 `code：message` |
| 依据丢失 | `readBrief` 白名单丢 `basis`，Today 结构上无法带依据 | 放行 `basis{kind,text,id}` + `digestStats` |
| trace 五键缺失 | `trace?type=goal|schedule` 只有 `missing/degraded`，页面红框 `bad_response` | 补齐 `node/upstream/downstream`；页面不放宽白名单 |
| 页面 400 | 工作页「完成」发顶层 `satisfied`，服务端只读 `input.satisfied` | 顶层优先 + `input.*` 回退 |
| **派工被 Policy 忽略（闭环缺口）** | `context.receive` 送进 `source:'assistant'` 的 Trigger 在 `machineGate` 判 `not_human` → `ignore` → **永远不产生工单**；真宿主 `settings.sources` 同样没有该来源，所以不是隔离特例 | 契约 §1 改为走本机受信输入 `POST /orchestrator/api/inputs`（`sourceId:'local'`、`human:true`、`dedupeKey=<slot>`），`receive` 降为兜底 |

派工缺口的现场证据：隔离实例 trigger 1 条、decision `kind:'ignore'`、`reason:[{code:'not_human'}]`、ticket 0 条（`.artifacts/assist-epic/e7-scenario2b.json` → `steps[6c].decisionEvidence`）。**这是本轮最重要的一条发现：此前「accept 返回 ok」「receive 返回 stored」都被当成了成功，但实际上工单从未产生。**

## 三、真机视觉（看板实例 3097，非 3082）

已肉眼核对：Today（注意事项/分区）、工作页（进行中/已暂停 + 截止 + 进度/最近成果）、任务页（已错过 + 错过的槽位、已到期等待投递、已暂停、已完成）、悄悄话页（受阻原因 + 只给忽略一次/永久忽略）、追溯页（安排卡 + 「这条链有断点」+ 缺的引用列名 + 上游/下游无记录如实显示）。480px 下 DSH 外壳收起侧栏，助手面板不进入视口，属宿主外壳行为，本轮未验窄屏面板排版（由 `daily-client` 用例覆盖）。

## 四、还差什么（唯一阻塞项）

1. **重启 3082 一次**（新插件 + 今日改动都是常驻进程）：之后 ① `POST /dsh-daily/api/run {kind:'digest'}` 看是否出推荐、`/today` 行是否带 `basis`、空态是否显示 `digestStats`；② 目标→安排→工单→追溯在真宿主走通（6c 的 ticketId 回写）；③ Evolution 带 `crossSession:true` 再试。
2. 场景 2 的 4c/4d（once vs always）只在单元级验过（17/17），真 Gmail 第二封没产生新决策（线程级去重），如需真链路证据，重启后补一次。

## 五、边界

- 3082 全程未重启、未改动；所有隔离实例（3093/3094/3095/3096/3098/3099）已关停。
- 未提交 git；真实 home 未动；`.artifacts/` 内产物不入库。
