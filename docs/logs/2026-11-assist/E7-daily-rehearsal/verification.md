# E7 · 验证记录

对应任务：task-15。所有命令都在 `C:\Users\Administrator\Desktop\diva-dsh` 下实际执行。

## 1. 语法

```pwsh
node --check scripts/daily-e7-rehearsal.mjs   # exit 0
node --check plugins/dsh-daily/briefing-worker.js  # exit 0
node --check plugins/dsh-daily/job.js              # exit 0
node --check plugins/dsh-daily/client.js           # exit 0
```

## 2. 单测

```pwsh
node --test tests/daily-*.test.mjs
# ℹ tests 190 / pass 186 / fail 0 / skipped 4，exit 0
```

新增/改动的用例：

| 文件 | 用例 | 断言 |
| --- | --- | --- |
| `tests/daily-briefing-worker.test.mjs` | 空结果不是成功：早退要留 warning 与 stats | `complete:false`、`stats{mail:0,web:0,topics}`、warning `source:'digest'` 且含「搜索 0 条、邮件 0 条」、只发计划调用 |
| 同上 | 模型失败要带上 code 与 message | `简报模型调用失败（INVALID_CREDENTIAL：…）`；无 failure 时退回固定文案 |
| 同上 | 空推荐写进 lastError；readBrief 放行 basis 与 digestStats | `status.digest.lastError` 含「搜索 0 条、邮件 0 条」；`brief.digestStats` 齐 |
| 同上 | readBrief：digest 行放行 basis（只认 kind/text/id） | 多余字段 `extra` 不投影 |
| `tests/daily-client.test.mjs` | briefOf：basis 与 digestStats 都留下，坏形状当没有 | `basis` 只留 kind/text；`digestStats: 'x'` → null |
| 同上 | briefSpec：推荐为空时写清查了几条，不留空白 | 文案「今天没有值得推荐的（搜索 0 条、邮件 0 条） · 主题：AI」 |

页面侧「宿主 `state`/`overdue` 优先」两条旧用例仍在：
`node --test tests/daily-client.test.mjs` → 110 tests / 106 pass / 0 fail / 4 skipped（本批 4 条 skip 是既有的 worker 真模型用例）。

## 3. 预演（隔离实例，端口 3095）

```pwsh
node scripts/daily-e7-rehearsal.mjs
# 12/17 步通过；总判定 FAIL；verdict = corrections:pass, briefing:unverified,
# partialFailure:pass, scheduleState:pass
```

逐步：

| 步 | 结果 | 关键数字 |
| --- | --- | --- |
| 1a 面板「不准确」→ dismissed | ✔ | HTTP 200、`ok:true`、磁盘 `dismissed` 含该 id |
| 1b dismissed 不再产生主题 | ✔ | beforeHas=true → afterHas=false；before/after 都是 8 条上限内 |
| 1c PUT /config 增一条主题 | ✔ | 回读 `topics` 深等于 `['开源大模型','个人知识管理','量子计算']` |
| 1d 新主题进前 3 且依据是 interest | ✔ | 前 3 全是 `kind:'interest'` |
| 2a 六源扫描 | ✔ | attention 7、`warnings=[proposal, schedule]` |
| 2b 真模型简报 | ✖ | `MISSING_CREDENTIAL`（原文见 json `message`），重试 3 次一致 |
| 2c/2d/2e | ✖ | 依赖 digest 行，随 2b 一起未验证 |
| 2f 阻塞点 | ✖ | 记录为 unverified + 环境事实，不是产品逻辑失败 |
| 3a 弄坏一个来源 | ✔ | 目标文件 = 隔离 home 的 `storages/schedule.json` |
| 3b 其余来源仍出结果 | ✔ | attention 7（坏掉的是 schedule 一路） |
| 3c warning 可见 | ✔ | `{source:'schedule', reason:'读不到：Unexpected token …'}` |
| 4a 建 8 秒后到期的提醒 | ✔ | HTTP 200、`state:'scheduled'` |
| 4b 未到点无 overdue | ✔ | `state:'scheduled'`、`overdue` 缺省 |
| 4c 到点未投递带 overdue | ✔ | `state:'scheduled'`、`overdue:true`、`status:'active'` |
| 4d 记 missedSlot 现状 | ✔ | `/state` **没有** `missedSlot`（`hasMissedSlot:false`）→ 已交 host-orchestration |

## 4. 模型失败的排除法（证明不是环境之外的问题）

| 探针 | 命令/方式 | 结果 |
| --- | --- | --- |
| provider 直连（最小请求） | `POST https://amr-link.open-design.ai/v1/responses` + `Bearer <refs.OPENDESIGN_API_KEY>` | 200，1.9 s |
| 带 reasoning high | 同上 + `"reasoning":{"effort":"high"}` | 200，2.1 s |
| 带 `collect_daily_sources` 工具 + 512 tokens + 同一句提示词 | 同上 + `tools:[{type:'function',…}]` | 200，2.9 s，正常返回 `function_call` |
| Node `fetch`（与宿主同运行时） | 同上最小请求 | 200，1.9 s |

结论：网络、key、模型名、请求形状都正常；隔离实例失败点是**凭据服务没把 `OPENDESIGN_API_KEY` 交给 route**，
错误原文已经由改动后的 worker 透出（`MISSING_CREDENTIAL`）。真宿主有凭据，因此这一条只能回真宿主验。

## 5. 未验证

1. 真 Google + 真网页 + 真模型的端到端（隔离实例缺 provider 凭据）。
2. `web.search` 到底查了什么词、各回几条（真宿主下一次跑完读 `digestStats{mail,web,topics}` 即可）。
3. Today 的 digest 行在**真宿主**上带 `basis`（隔离实例没跑到）。
