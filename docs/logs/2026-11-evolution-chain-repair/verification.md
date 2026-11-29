# 验证记录

## 1. 编译产物漂移的实测

```
$ cd plugins/dsh-continual-harness
$ ./node_modules/.bin/tsc -p tsconfig.build.json --outDir /tmp/ch-build
$ diff -rq lib/types /tmp/ch-build | grep -c differ
99          # 44 个 .js 里 11 个实质不同
```

关键差异（旧 `lib` vs 当前 `src` 编译结果）：

```
$ grep -n "input.subjectId" lib/types/skill-owner.js
305:  if (!input.subjectId || !input.ticketId || ...)      # 旧
$ grep -n "input.subjectId" /tmp/ch-build/skill-owner.js
305:  if (!input.subjectId || !input.requestId || ...)     # 新
```

`dsh-laputa` 同样：

```
$ diff lib/types/candidates.js /tmp/laputa-build/candidates.js
< || ![input.ticketId, input.subjectId, input.summary].every(...)
> || ![input.requestId, input.subjectId, input.summary].every(...)
< if (prior.ticketId !== input.ticketId || ...
> if (prior.requestId !== input.requestId || ...
```

重建后两者 `diff -rq` 均为 0 处不同。

## 2. 生产 Dream 日志里那条错误

`dream-f45a3946-4a6c-4a00-a644-93e6b9fd4993`（`dream_c7c7a641` 那次手动精炼）：

```
seq=61  dream_refine plan   → 成功，冻结 6 张事实卡 / 33 覆盖 / 1 候选
seq=62  tool/result (isError)  Error: Fact card #0 cites "event:2033 event:519…" : not a frozen ref id
seq=66  dream_refine plan   → 重投（修好 ref 格式）
seq=67  tool/result (isError)  Error: Candidate requires subject, ticket, idempotency and original evidence references
seq=71  dream_refine status → phase: blocked, candidates: []
seq=76  dream_refine plan   → 改成空候选（放弃）
seq=77  tool/result (isError)  Error: Plan is frozen; create another authorized request to change it
```

`seq=67` 就是 stale `lib` 里的旧契约。journal 侧一致：

```
$ jq '.runs[-1]' manifest.json
{ "phase": "blocked", "lastError": "Dream run did not finish before its deadline",
  "plan": { "factCards": 6, "coverage": 33, "candidates": 1 }, "candidates": [] }
```

候选**计划里有一个**、`candidates: []` 说明 staging 一个都没成功。

## 3. 修复后：候选能被接收（层内端到端）

用 `dream.mjs:439` 逐字节相同的 payload 喂真实 `SkillOwner`：

```
$ node /tmp/e2e-evolution.mjs
PASS stageCandidate accepted the dream payload
  candidateId: ddd9f119-4beb-4cdc-ac53-33e6f43c3f71
  bound to request: dream_c7c7a641-17ab-4242-84fe-1c9910b377a0
  status: staged
  pending (visible to human panel): 1
  idempotent re-delivery: true
```

`pending()` 是面板待批区的数据源——候选确实进得去，且重投幂等。

## 4. `DV-TEST-013` 的误判如何被证伪

带着 live `DSH_HOME` 跑那 4 个用例（**这是我做错的一步**）：

```
$ DSH_HOME=<live> vitest run tests/plugin.spec.ts -t "never writes assets"
 Tests  4 failed
```

同一条命令去掉 `DSH_HOME`：

```
$ env -u DSH_HOME vitest run tests/plugin.spec.ts -t "never writes assets"
 Tests  4 passed
```

差别只能是环境变量。随后在 live journal 里找到它刚造出来的东西：

```
$ jq '.requests[-1]' manifest.json
{ "id": "dream_3178cd6f-7fa6-4dc8-a071-98d39e7e6cd7", "mode": "manual",
  "status": "running", "sessionId": "manual-gate",
  "agentSessionId": "dream-784d534e-6ace-497e-ad83-67c1e6a57304",
  "createdAt": "2026-11-29T15:46:43.661Z",
  "snapshot": { refs: 9661, sessions: 38 } }
```

`sessionId: manual-gate` 就是用例里的 `stubAgent('manual-gate')`。结论确定：不是产品语义问题，是测试继承了环境。

修好后带 live `DSH_HOME` 重跑：

```
$ DSH_HOME=<live> vitest run tests/plugin.spec.ts -t "Dream control plane"
 Tests  5 passed | 22 skipped
```

且 journal 里 `running/launching` 计数回到 0、`dream-*` 会话目录仍是 5 个（无新增）。

## 5. 污染清理（可审计）

发现即处理，全部先备份：

| 对象 | 处理 | 备份 |
| --- | --- | --- |
| `dream_3178cd6f-…`（journal 请求） | `status: running → timed_out`，`lastError` 写明是测试泄漏 | `/tmp/manifest.backup.1795967260.json`（31 MB） |
| 对应 run `run_4c59d739-…` | `phase: planning → blocked` | 同上 |
| `sessions/…/dream-784d534e-…/` | 移出 live 会话目录 | `/tmp/stray-dream-784d534e/` |
| `actmem-recap/temp.jsonl` 中 3 行 Dream 提示词 | 删除并校验剩余行 JSON 合法 | `/tmp/temp.backup.1795967261.jsonl` |

清理后核对：`running/launching = 0`；`temp.jsonl` 24 行全部可解析、`dream-` 行 0；`recaps.jsonl` 与 `mempalace/memories.db` 中 dream 相关记录本来就是 0（未受影响）。

## 6. 回归

```
根仓                     1770 项 / 1763 过 / 0 失败 / 7 跳过      （基线 1766）
dsh-continual-harness     690 / 690 / 0 失败                     （此前 685/689，4 红）
dsh-laputa                287 / 287 / 0 失败 / 0 unhandled error  （此前 7 unhandled）
dsh-evolution             33 / 33 / 0 失败
actmem-recap              37 / 37 / 0 失败                        （此前 34，本轮 +3）
```

新增用例：
- `a Dream, worker or orchestrator session never reaches the temporary card`
- `isInternalSessionId names exactly the automation prefixes`
- `a legacy Dream row already on disk is dropped, not left poisoning readers`
- `a vendored plugin build older than its source is reported stale`
- `fails closed when DSH_HOME is set but no Evolution runtime answers`

## 7. 顺带修掉的测试噪音

`dsh-laputa` 的 `tests/index.spec.ts` 与 `tests/internal.spec.ts` 用 `webServer: {}` / 缺 `port` 的假对象；`registerComponentInternal` 读 `port` 后抛错，成为 unhandled rejection，而 287 条断言照样全过。补 `port: 3082` 后 error 归零。

## 8. 收尾发现：清理漏了一处，已补

第一轮清理只把 stray 请求标成 `timed_out`，没有退掉它顺手写下的 `lastAttemptAt`。该字段是 Dream 冷却的锚点（`dreamGate` 取 `lastCompletedAt` 与 `lastAttemptAt` 中较晚者），于是：

```
被污染：lastAttemptAt = 2026-11-29T15:46:43Z  → 冷却到期 11-30 23:46
真实值：lastAttemptAt = 2026-11-29T01:49:16Z  → 冷却到期 11-30 09:49
```

即我的测试让下一次 AutoDream 无端推迟了 14 小时。已按备份 `/tmp/manifest.pre-restore.*.json` 与最后一条真实请求（`dream_c7c7a641`，`createdAt` 11-29T01:49:16Z）恢复。

**教训**：清理一条被误写入的记录时，要一并检查它顺带推进过的聚合字段（时间锚点、计数、水位），不能只看记录本身。
