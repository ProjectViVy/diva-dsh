# E7 场景 2 预演 · 结果

脚本：`scripts/assist-e7-scenario2.mjs`（隔离 profile `assist-e7s2`，独立 `DSH_HOME=.artifacts/dsh-e7-scenario2-home`，端口 3096；3082 未动）
产物：`.artifacts/assist-epic/e7-scenario2.json`、日志 `.artifacts/assist-epic/e7-scenario2.log`

## 结论

| 段 | 结论 | 证据 |
| --- | --- | --- |
| 2/3 真 Gmail → 决策 → 悄悄话 | **pass** | 真实邮件 `1a20fce50e2b0e0e`（Your credit limit offer…）→ 决策 `9a6627b2926b3f13c910871b6f57840c` → `whisper_8cbaf527bb52`，证据 `gmail:1c4d98…`、引文、时间齐全，14s |
| 3b trace 读来源 | **pass** | `trace?type=whisper` 返回 `chain.source`（gmail ref/quote/at）、`chain.decision`、`downstream`；不再是 degraded 占位 |
| 4a ignore(always) 打 new | **pass** | 独立 whisper（`decision:e7-ignore-*`）→ `ignored`，不复用 accept 那条 |
| 4b always 后不再提 | **pass** | 重启 + 回拨同一封邮件，记录数不变，该 dedupeKey 仍只有 1 条 ignored |
| 4c/4d once vs always | **blocked** | 取第二封真实邮件（`1a20d9971bc2eea7`）回拨后 10 分钟内没有出现新决策/新 whisper；`latestMessage(exclude)` 已实现，但 Gmail history 回放没有再次产生该线程的决策（疑似 thread 级去重/历史事件窗口），脚本在 waitFor 超时退出 |
| 5 单工单 | **未跑**（在 4c 之后） | — |
| 6 可恢复失败 + 历史 | **未跑** | history 已实现并投影；trace 的 whisper 分支已映射 downstream，待 orchestrator 停/恢复用例验证 |
| 7 Evolution 候选 | **未跑** | 需真 `POST /dsh-evolution/api/dream/refine`；隔离实例是否启用未验证 |

## 造件标注（json `injected` 同源）

- **真 Gmail / 真网络**：两封邮件 id、决策、whisper、trace 均为真实 Gmail API + 真模型决策。
- **回拨游标**：真实 home gmail 源 cursor 238839 → 238779（邮件 `1a20fce50e2b0e0e`）；第二次 → 238761（`1a20d9971bc2eea7`）。只改隔离 home 的 `connectors/google.sqlite`，并删除对应 `messages` 行；不是伪造邮件。
- **存储/设置注入**：隔离 home 的 settings 快照 `eval.mode=auto`（真实 home 是 `observe`）、gmail 启用/60s/matchAll；其余配置复制真实 home。

## 未验证 / 归属

- 4c/4d、5、6、7 未跑完；4c 的「第二封真实邮件产生新决策」受 Gmail 历史回放与 Superagent 线程去重影响，需换用「真新到邮件」或直接 propose 两条独立证据（后者不算真 Gmail 链路，需标注）。
- 段 6 的 blocked→new→accepted 历史需要真实停/起 orchestrator；trace 已能读 `history`，但本轮没有跑出该状态序列。
- 段 7 未验证 Evolution 是否在隔离实例可用。

## task-17（单元级补测）

- **4c/4d**：`tests/assistant-whisper.test.mjs` 新增 once/always 用例；once 同 dedupeKey 再 propose 生成新条目，always 返回 `suppressed:true` 且列表仍 1 条；history 末条 `ignored`。**单元级 pass，非真 Gmail**。
- **5**：accept 用例补 K1/K2 两次后 `ticketId` 相同、`duplicate:true`、trigger 只派一次。**单元级 pass**；宿主面板工单恰好 1 张未跑。
- **6/7**：**unverified**，本轮未起 3098/3099 隔离实例，无 orchestrator 缺席现场、无真 `/dream/refine`。

## task-17 真宿主补测（3098，隔离 home `.artifacts/dsh-e7-blocked-home`）

产物：`.artifacts/assist-epic/e7-scenario2b.json`（HTTP 原文摘要、history、trace 原文）
注入：仅隔离 profile 的 `cordis.patch.yml` 里 `dsh-superagent` `disabled:true`；whisper 用 HTTP propose（`sourceType:'user'`，非真 Gmail）。

- **6a pass**：orchestrator 缺席时 `accept` → HTTP 503 `dependency_missing`，记录落为 `status='blocked'`、`blockedReason='dependency_missing:orchestrator'`、`history` 末条 blocked。
- **6b pass**：同一 home 换回未 disable 的 profile 重启 → 15s 内回到 `new`，`history` 追加恢复条目（`new→blocked→new`）。
- **6c 按契约记 accepted-async（原 `ok:false` 记录保留）**：再 accept 返回 `ok:true`、`status='accepted'`、history 追加 accepted；`ticketId` 窗口内缺席按契约记为 `degraded`。查库：trigger 表 1 条（`assistant:whisper:whisper_b208aa38fb2b@3`）；decision 存在（`219552dd3a028c3584aa754a0d794399`）但 `kind='ignore'`、`reason=[{code:'not_human'}]`、`ticket` 表 0 条。结论：派工已受理，评估已跑完并主动忽略（assistant 源非 human），**不是决策缺失、不是派工失败、也不是隔离缺模型凭据**；`ticketId` 需真宿主或放开 assistant 源准入后再验。
- **6d pass**：`trace?type=whisper` 的 `downstream` 按时间含 `new → blocked → new → accepted` 四段（原文在 json `trace`）。
- **7 unverified**：真发出 `POST /dsh-evolution/api/dream/refine`，HTTP **422 `EVOLUTION_DREAM_REFUSED`**，错误 `Manual refine requires current sessionId or explicit crossSession`；请求已发出、错误码已留，未打桩，也未拿到候选。`crossSession:true` 重试需再起宿主，本轮未做。

未验证：6c 的 ticketId 回写（决策 kind=ignore/not_human，assistant 源准入问题）；7 的 `crossSession:true` 重试。
