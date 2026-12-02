# v0.1.0 修复 AutoDream「产不出候选」

> 2026-12-02。范围：只修残缺，不加新功能（白日梦、审批面板已冻结）。
> 设计：[autodream-cadence.md](../../../autodream-cadence.md) §9 · [evolution-chain-gaps.md](../../../evolution-chain-gaps.md)

本机已完成 journal 压缩、harness 重建、组件安装和重启。真机精炼、候选产出和面板标签观感仍待验收。部署中解除的两个阻塞见 [部署记录](release.md)。

## 根因（实测，不是推断）

把 2026-11-30 那次运行里 **12 次 `plan` 调用**逐条拉出来看：

| 次 | 载荷 | 返回 |
| ---: | ---: | --- |
| 1 | 841 B | 缺 factCards/coverage/candidates 数组 |
| 2 | — | 抄错 digest |
| 3 | 8,279 B | 又缺数组（8 KB 以上再次畸形） |
| 4–11 | 1.0–2.1 KB | **8 次同一类错**：`Fact card #N cites event:X which belongs to session-A, not session-B` |
| 12 | 1.5 KB | 通过：`factCards 2 / coverage 4 / candidates 0` → 立即结案 |

三个结论：

1. **11 次提交全被拒，8 次是"ref 张冠李戴"**——把「记住 id→会话的映射」这项机械工作派给了模型。
2. **一次都没走到候选校验**，12 次的 `candidates` 都是空数组。
3. **空计划是最省事的出口**：工具回 `No candidates: the run is settled here`，SKILL 也说空结果合法。

## 改动

### 1. 计划形状（R1 + R2）

- `dream.mjs`：新增 `refResolver` + `resolvePlanRefs`，替代 `normalizePlanRefs` 的"只修 `event:<seq>:<hex>`"。
  - ref 三种写法：canonical `event:<64 hex>`、卡内 `#<seq>`、任意处 `s<index>#<seq>`；
  - **`factCards[i].sessionId` 变为可选**，按 refs 反查归属；写错只计 `planRepairs` 不拒绝；
  - 只有"一张卡真的混了两个会话"才拒，文案点出两个会话。
- `dream.mjs`：`planDefect` 删掉"缺 sessionId / 属于别的会话"两条检查。
- `dream-tool.mjs`：`claim`/`evidence` 返回会话 `index`；`evidence` 首页提示三种写法。
- `skills/diva-dream/SKILL.md`：重写 Ref discipline 与 plan 示例。

### 2. 空计划要举证（R3）

- plan 新增可选 `deferred: [{sessionId, reason}]`。
- `candidates` 为空时，快照里每个会话必须"有卡"或"有 deferred 且 reason 非空"，否则拒绝并列出缺的会话。
- 结算改为新 phase **`completed_empty`**，工具回话删掉"settled，不需要 execute"那句诱导文案。

### 3. 六项接口修复

| # | 修法 |
| --- | --- |
| 1 | 载荷改短别名（见 §1） |
| 2 | 空计划不推迟长周期：新增 `emptyCooldownHours`（默认 2），`dreamGate` 用 `lastFailedAt` 替代 `lastAttemptAt` 作锚点，失败按 `12h × 2^(n-1)` 退避、上限 7 天，成功即复位 |
| 3 | 新增 `failSession()` + `startDreamWatcher()`：Dream 会话 `turn/end` 带 error 时 ≤1 tick 内把 run 标 `blocked`、释放会话 |
| 4 | `planAt` + `DREAM_EXECUTE_GRACE_MS`（5 分钟）：`staging`/`planned` 超时未 `execute` → `planned_no_execute`，不再占 2 小时 |
| 5 | 删 `Read all of it before planning`，`DEFAULT_REFS` 30 → 80 |
| 6 | settle 时 `stripSnapshot`；新增 `scripts/compact-manifest.mjs`（备份 + dry-run + apply + revert） |

额外两处顺手修：早退闸门不再用 `{refs: []}` 的 0 覆盖 `lastCheck` 统计；已结算请求的重复调用回"Dream run already settled"而不是"not running"。

### 4. 产率可观测（`T1a`）

`run.metrics = {sessions, refs, refsRead, coverage, candidates, deferred, steps, tokens, elapsedMs, outcome}`：

- `steps`：工具每次调用 +1，随请求体下传（被拒的 plan 不落盘，所以由下一次成功调用带上计数）；
- `refsRead`：工具按页累加；
- `tokens`：结算时读会话日志累加 `assistant/message.data.usage`（实测那次 87 条合计 input 312,075 / cacheRead 14,274,176 / output 17,448）；日志不可读时 **不写，不编 0**。
- 面板 `DreamRun` 展开多一行：`会话 6 · 读 312/312 条 · 覆盖 6 · 候选 2 · 87 步 · …`

### 5. 判断视野（缺口 1）

- `dream.mjs` 新增 `knownSkills()`（60 秒缓存，只读 `$DSH_HOME/skills/*/SKILL.md` 的目录名与 description 首行）；
- `baseline` 返回 `catalog`，`dream-tool` 透出；
- `planDefect` 拒绝"候选 skillId 命中已安装技能"——这条以前会在**人批准之后**才被 `skill-owner.ts:313` 拒，白批一次人。

### 6. 节拍与有界

- `DREAM_DEFAULTS`：`cooldownHours 24→12`、`minSessions 5→1`、`minPrimaryEvents 10→5`，新增 `maxSessions 6`、`maxRefs 300`、`emptyCooldownHours 2`。
- 新增 `boundSnapshot()`：按各会话最早未消费 ref 的时间 FIFO，收满 6 会话 / 300 refs 即止，截断的会话标 `truncated/remaining`。
- 面板为 `completed_empty` / `completed_no_execute` / `planned_no_execute` / `cooldown_empty` / 超时补了中文标签。

### 7. 删除死接线（`DV-EV-020` 选 B）

- 删 `plugins/dsh-continual-harness/src/owner-candidates.ts`、其 spec、根仓 `tests/harness-owner-candidates.test.mjs`；
- 删 `coordinator-types.ts` 里对 `OwnerCandidateReport` 的 type import 与字段；
- 删面板「进化记录」页（`RecordsTab` + 两个只剩它用的辅助函数 + tab 项与 render 分支）。
- **保留** `records.mjs`、`CANDIDATE_OWNERS` 与 `/records`、`/evidence`、`/proposal`、`/publication` 只读路由：那是契约词汇与只读存储，不是死接线。测试从"面板能浏览"改为"页面已删除、只读接口仍在"。

## 影响

- 8/11 的拒绝类别消失（归属由工具推导）；计划载荷从 8.3 KB 降到短别名级别。
- 一次运行的输入有界（≤6 会话 / ≤300 refs），模型能在预算内读完整个快照，空计划因此才成为一个有意义的结论。
- 失败不再占槽 2 小时，也不再让"0 候选"变成当天唯一的机会。
- manifest 不再每次增长 2–4 MB；存量用脚本压（dry-run 实测 35 MB → 44 KB）。

## 未做 / 遗留

- 真机验收（需重启 3082）：见 [acceptance.md](acceptance.md)。
- `setup:continual-harness` 必须在面板停止时跑；本轮只改了源码，`lib/` 仍是旧的（其中的 `owner-candidates.js` 已无引用，不影响运行）。
- `consumed` 只增不减（约 8 MB/年量级），未清；记在 `DV-EVO-003`。
- 白日梦、审批面板按主人 2026-12-02 的决定冻结，未动。
