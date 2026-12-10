# SurfCore「token 预算」与「诊断」— 移植前调研

> **状态：调研完成，未改任何代码。** 本文回答一个问题：surfcore 拆线时，token 预算与诊断这两块
> **哪些必须进 diva 本体、哪些不该进**，以及本土化适配具体适配什么。
>
> 结论与最初的前提不完全一致：不是「两块整体搬」，而是**四个小件**（§6），其中两个是既有能力的
> 重新接线而不是新写。理由见 §2、§3 的实测。
>
> 依据：`plugins/surfcore` @ `7dc3888`（vivy-dsh fork，MIT，见 §1.3）。
> 拆除中：同目录 [`surfcore-purpose-mechanism.md`](surfcore-purpose-mechanism.md)（自主性）、
> [`surfcore-extensions-mechanism.md`](surfcore-extensions-mechanism.md)（可插拔边界）。

---

## 0. 一句话

**「用了多少 token」DSH 已经有了，surfcore 重造了一遍；「花了多少钱、超了怎么办」DSH 没有，
那是要搬的。「能不能诊断」diva 各组件都答得出来，「坏了怎么被人看见」没人管，那才是要搬的。**

---

## 1. 现状盘点

### 1.1 token 预算：五个互不相干的模块

| 模块 | 行数 | 职责 | 外部依赖 | 测试 |
| --- | --- | --- | --- | --- |
| `src/model-prices.js` | 290 | 价目表、峰谷分时、2026/2027 节假日 | **无** | 含在 `test-token-economy.mjs` |
| `src/token-budget.js` | 464 | 额度模型（4 作用域 × 2 单位）、80% 提醒、100% 拦截、提醒落盘每天一次 | **无** | `test-token-budget.mjs` 79 断言 |
| `src/token-guard.js` | 137 | 每日唤醒次数、最小间隔、@ 绕过 | **无**（但语义耦合渠道） | `test-token-guard.mjs` 74 断言 |
| `src/token-ledger.js` | 1193 | 桥接侧账本：snapshot 基线 + 事件折叠 → JSONL | **桥接事件流协议** | `test-token-usage.mjs` 等 |
| `plugins/surfcore/lib/token-budget.js` | 786 | 插件侧采集器：`ctx.on('session/event')` 采全部会话 + 启动回填 | `ctx.sessionController.list()` | `test-token-budget-service.mjs` 40 断言 |
| `plugins/surfcore/lib/token-usage-pure.js` | 134 | 上面那个的纯函数半边（分类归一化、事件折叠） | 同上 | 同上 |

`token-budget.js` / `token-guard.js` / `model-prices.js` 三个文件**一个 import 都没有**（`grep -c "from '\./"` 全是 0），
是真正的纯函数。耦合全部集中在 `token-ledger.js` 和插件侧那 920 行。

### 1.2 诊断：五个用途完全不同的模块

| 模块 | 行数 | 回答什么问题 | 测试 |
| --- | --- | --- | --- |
| `src/gate-events.js` | 208 | 这条故障该 L0 静默还是 L3 紧急停止 | `test-gate-events.mjs` 37 断言 |
| `src/context-telemetry.js` | 245 | 这次唤醒的 prompt 多长、模型是谁、工具调了几次（只观察） | `test-context-telemetry.mjs` 21 断言 |
| `src/owner-audit.js` | 145 | 谁、凭什么权限、做了什么、结果如何 | `test-owner-audit.mjs` |
| `src/dsh-health.js` | 52 | profile 里的 MCP 条目还在不在、会话 preset 是否过期 | — |
| `plugins/surfcore/lib/doctor.js` + `dist/installer/doctor.mjs` | 117 + 97 | 装机体检：Node 版本、SnowLuma 端口、B站 cookie、ffmpeg、bundle 注册 | `test-doctor-snow-state.mjs` 6 断言 |

另有 `billing-report.js`(541) / `context-snapshot.js`(145) / `voice-diagnostics.js`(68) 属于同一片区域但用途更窄。

### 1.3 许可证

`plugins/surfcore` 是 **vivy-dsh fork**（`git remote -v`：origin `vivy-dsh/surfcore`、upstream `Mieksido/surfcore`），
`LICENSE` 是 **MIT**（Copyright (c) 2026 Derpyu520 and qq-bridge / QSH contributors），HEAD `7dc3888`。

**这比心流简单。** 心流要从上游 MIT 快照取用，得先论证 `e0c591e` 早于换证 `6a1e87e`；
这里是我们自己的 fork，MIT 从未变过，**复制进新插件不涉及取用论证**，只需在 `PROVENANCE.md` 记来源 commit。

---

## 2. token 预算：DSH 已经有什么，重造了什么

### 2.1 DSH 有权威计量

`@deepseek-ai/dsh-token-meter` 提供 `ctx.get('tokenMeter')`（`packages/llm/token-meter/src/index.ts:99`），
以及 `tokenUsage` projection——**整条会话日志的权威累计桶**，compaction 与分页都不影响它
（`packages/llm/token-meter/src/usage-projection.ts:111`，`stateVersion: 2`）。

### 2.2 surfcore 的 1193 行在重造这件事

`token-ledger.js` 文件头自己写明了两条前提：总量取 `session/follow` 的 `projections.values.tokenUsage`，
逐轮明细靠折叠 `assistant/message` 与 `assistant/attempt` 的 usage，用 `(turn, step, retry)` 幂等覆盖。
**这正是 DSH projection 已经做完的折叠**（`usage-projection.ts` 的 `apply` 对 `llm/retry-started` 的处理一模一样）。

它多做的唯一一件事是「把折叠结果落成 JSONL 并且能按会话/按天切」——因为桥接是**独立进程**，
看不到 `ctx.get('tokenMeter')`。**diva 的插件跟宿主同进程，这个理由不成立。**

> 结论：`token-ledger.js` **不搬**。要逐轮明细就注册自己的 projection 单元，
> 或者直接读 `sessionProjections.snapshot()`。

### 2.3 DSH 没有的两件事

**(a) DSH 不做任何货币换算。** `model-prices.js` 文件头记着：「DSH 自身不做任何货币换算
（`dsh-llm-pi-ai` 明写 "no consumer reports spend"），provider 只回 token 数」。
所以 `model-prices.js` 那 290 行是**唯一不可替代的资产**。

**(b) DSH 没有额度闸门。** 80% 提醒、100% 拦截、提醒落盘保证每天只弹一次（`takeAlert` 在**返回时**就写盘，
不等用户点确认——这条是为了 DSH 重启后不重弹），全部是 surfcore 独创。

### 2.4 一个真实的现存缺口：后台调用不计账

我逐个查了 diva 里所有直接调 LLM 的地方：

| 调用点 | 频率 | 现在记不记账 |
| --- | --- | --- |
| `plugins/dsh-heartflow/index.js:151` | 每拍一次（默认关；开启后 60s 起） | **不记** |
| `plugins/dsh-actmem-recap/src/index.mjs:437` | 每次 recap 一次 | **不记**（拿到了 `usage` 但只留在返回值里） |
| `plugins/dsh-continual-harness/src/complete.ts` | 每次 planner / benchmark 一次 | **不记** |

这些都不在会话日志里，`tokenUsage` projection **看不见它们**。
心流 `docs/heartflow/design.md` §11 已经把「心跳烧 token 不进账本」列为已知风险，原文：
「`tokenMeter` 面向会话；后台调用需自行 `recordExternalUsage`（surfcore 的做法）。不记就看不见账单。」

**surfcore 的 `recordExternalUsage()` 就是为这件事写的**（原本服务于桌宠直接调 llm 的场景）。
插件侧 `token-budget.js` 里它已经把「没有 session/event 可采的回合」这条路径打通了。
这是真正该带走的一小块。

> 补注（2026-12-07 施工中）：另一个会话正在拆桌宠，已把 `recordExternalUsage` 的默认
> `sessionId` 从 `'pet-chat'` 改成 `'external'`、注释里的「桌宠」改成「插件内」。方向一致，
> 搬的时候直接取改后的版本。

### 2.5 「唤醒配额」不属于本体

`token-guard.js` 那 137 行看着像预算，实际是**渠道闸门**：它按 `private:` / `group:` 前缀分档
（`maxWakesPerDay` vs `privateMaxWakesPerDay`），还有 `replyCheckFree`（回复后回访不占次数）。
这些判据只在「渠道决定要不要开一个回合」时成立。

按 `docs/heartflow/surfchannel.md` 的划界标准——**能在不读语义的前提下从协议或元数据得出的，归渠道**——
唤醒配额属于 surfchannel，**不进本体**。

---

## 3. 诊断：检查项几乎全部作废

### 3.1 现有检查项清单（`lib/doctor.js` 的 `buildInstallChecks`）

Node 版本 ≥ 22.13、统一配置是否生成、SnowLuma 端点与 token、白名单群/私聊、桥接源码在不在、
DSH profile 里有没有注册 surfcore bundle、控制台令牌有没有生成。

**这些一条都不适用于 diva。** 它们回答的是「我这套 QQ 机器人装好了没有」。
diva 要回答的是「我的记忆和世界能力现在还能不能用」。

### 3.2 diva 各组件已经答得出来

| 组件 | 已有的状态出口 | 字段 |
| --- | --- | --- |
| MemPalace | `service.mjs:465` `statusSnapshot()`，HTTP `/status` 暴露（`src/http.mjs:99`） | `state` `models` `embedding` `recall` `retirement` `diagnostics` `paths` `spaces` `missing_in_active_space` `fts` |
| 世界网关 | `capability-hub/src/speak.mjs:123` `createStatus()`，**进程内** `ctx.capabilityHub.status(能力名)` | `{capability, ready, error?, model?, kind?}` |
| 进化 | `src/http.mjs:287` `/status` | — |
| 人格 | `src/http.ts:299` `/status` | — |
| 语音 | `/asr/status` + 三步自检（服务/合成/发送前置） | `stages[]` |
| `dsh-see-now` | `src/settings-api.mjs:159` `/status` | — |

**关键事实：不是「能不能诊断」，是「诊断结果往哪汇」。** MemPalace 的诊断只渲染在它自己的设置页
（`src/client.js:911` 那张「诊断」卡）；`capabilityHub.status()` 只有消费者主动调它才有输出。
没有任何一处能把「记忆坏了」和「世界能力坏了」汇到同一张面上。

### 3.3 也没人负责「坏了要被人看见」

这是 `gate-events.js` 那 208 行在做的事，而且它是**唯一零依赖、可直接搬**的：

- `classifyGateEvent()`：把「发生了什么」映射成 L0–L3，**级别不属于闸门**，同一个闸门会因重复次数、
  是否正在跑回合、影响面而升级；
- `dedupeKey` + `ackByDedupe()`：故障恢复后自动确认旧告警（SnowLuma 断线重连成功那条就是这么用的）；
- 轮转失败不丢数据、`safeEvidence()` 自动脱敏 token/secret/password 类键。

`safeEvidence` 里这条尤其值得留：

```js
if (/token|secret|password|authorization|cookie|api[-_]?key/i.test(key)) { out[key] = '********'; continue; }
```

### 3.4 一个已知的坑，不要继承

`src/dsh-health.js:18` 的 `checkProfileMcp(home)` 默认扫 `path.join(home, '.dsh', 'profiles')`，
而本模板的 `DSH_HOME` 指向 `.artifacts/dsh-home`——**它一直在扫真实的 `~/.dsh`**。
这条已经记为 `DV-OPS-026`，实测在 `gate-events.jsonl` 里写了 3 条 L2「缺 MCP」误报。

上游 `27d8f97` 加了 `profilesRoot` 参数，但**没有任何调用方传它**，所以补丁没生效。
**本土化时不要照抄这个文件**；如果要检查 profile，路径必须从 `DSH_HOME` 推。

### 3.5 `decision` 插槽只有声明

`capability-hub` 的 `decision` 插槽：有声明、**没有适配器、没有 `/decision` 路由、没有调用方**。
心流唯一的降级路径就是靠它（`docs/heartflow/design.md` §11 第 1 行已记）。
诊断面上应该把这条显式画成「未实现」，而不是「未就绪」——两者修法不同。

---

## 4. 本土化适配：具体适配什么

| 维度 | surfcore 的口径 | diva 要改成 |
| --- | --- | --- |
| **作用域** | `qq` / `bili` / `other` / `total` | 保留 `total` 与 `other`；`qq`/`bili` 是渠道概念，等 surfchannel 形状定了再定，本体先不留死 |
| **会话分类** | `agentPreset` 前缀 + `sessions.json` 反查 + `bili-whale` 前缀 | 按 `agentPreset` + `subject_id`；去查 `plugins/_shared/contracts.mjs` 的信封，不自己判 |
| **数据来源** | 桥接 `session/follow` → `token-ledger` 折叠 | `ctx.on('session/event')` + `ctx.get('tokenMeter')` 的 `tokenUsage` projection，**不重造折叠** |
| **后台调用** | `recordExternalUsage()`（桌宠） | 同一入口，消费者改成心流 / recap / harness |
| **诊断检查项** | 装机体检 | 记忆就绪 / 世界能力就绪 / 心流闸门，每项必须带 `fix`（怎么补） |
| **诊断出口** | 自己的控制台页 | 汇总面 + `gate-events` 分级告警，不另设第二个事实源 |
| **路径推导** | `~/.dsh` 兜底（有 bug） | 一律从 `DSH_HOME` 推，**禁止 `.dsh` 兜底**（红线：`DV-OPS-026`） |

### 4.1 「每项检查必须带 fix」这条规矩要保留

`doctor.js` 的 `add(name, level, detail, fix)` 四参数签名，`fix` 是**建议但不隐藏**：

```js
add('Node 版本', nodeEnough(ctx.nodeVersion) ? 'ok' : 'fail',
  `v${ctx.nodeVersion}（需要 ≥ 22.13）`,
  nodeEnough(ctx.nodeVersion) ? '' : 'https://nodejs.org/ 装 LTS 后重开终端');
```

而且它有「只报缺失项、绝不覆盖已有值」的 `doctorFix`——这条在 diva 里同样成立
（`plugins/dsh-capability-hub` 的设置页已经有同类约定）。

### 4.2 价目表里的不确定性要保留

`model-prices.js:53` 自己写着：「官方通常在上一年 11 月公布次年安排；公布后按实际日期替换本表即可。」
`CN_HOLIDAYS_2027` 的**春节段是按农历推定**的（`:58` 原注释「按农历正月初一 2/6 前后连续放假日推定」）。

搬的时候**必须保留这个标注**。缺节假日的表现是**静默高估**：节假日调用被当高峰计价（2 倍），
金额看着偏高但不报错。这是那种「不报错所以永远发现不了」的错误，比崩溃难查得多。

---

## 5. 搬与不搬

| 模块 | 行数 | 处置 | 理由 |
| --- | --- | --- | --- |
| `src/model-prices.js` | 290 | **原样搬** | 零依赖；DSH 不做货币换算；唯一不可替代 |
| `src/token-budget.js` | 464 | **搬机制，重写作用域** | 额度语义（双单位、80/100 双阈值、提醒落盘）是独创 |
| `plugins/surfcore/lib/token-budget.js` 的采集半边 | ~500 | **搬形态** | `session/event` 采集 + `recordExternalUsage` 是缺口处的答案 |
| `src/gate-events.js` | 208 | **几乎原样搬** | 零依赖；L0–L3 分级 + dedupe + ack 是统一出口 |
| `src/token-ledger.js` | 1193 | **不搬** | DSH `tokenUsage` projection 已做完同一件事 |
| `src/token-guard.js` | 137 | **不搬（归 surfchannel）** | 按 `private:`/`group:` 分档，是渠道闸门 |
| `src/dsh-health.js` | 52 | **不搬** | 有路径 bug（`DV-OPS-026`），且 MCP 审计对 diva 无意义 |
| `lib/doctor.js` 的检查项 | 117 | **不搬，只留分层** | 检查项几乎零重叠；留「纯函数判定 + 副作用在外」的形状 |
| `dist/installer/doctor.mjs` | 97 | **不搬** | 装机诊断报告，diva 不需要 |
| `src/context-telemetry.js` | 245 | **参考字段，不搬代码** | 只观察的旁路遥测；字段表可作诊断面参考 |
| `src/owner-audit.js` | 145 | **参考，按需** | 主人特权审计；diva 的审批在 Superagent，先看那边有没有 |

---

## 6. 建议的拆法：四个小件

### 6.1 `usage-guard`（约 400 行）

- 价目表（`model-prices.js` 原样）+ 额度模型（`token-budget.js` 机制）+ 跨会话汇总。
- 采集走 `ctx.on('session/event')`，**总量读 `tokenMeter` 的 `tokenUsage` projection，不自己折**。
- 暴露 `recordExternalUsage()` 给后台调用方（心流 / recap / harness）。
- 作用域先只做 `total` + `other`。

### 6.2 `gate-events`（约 200 行）

- 原样搬 `classifyGateEvent` / `safeEvidence` / `dedupeKey` / ack。
- 作为**所有组件上报故障的统一出口**。这是「坏了要被人看见」目前唯一的空缺。

### 6.3 诊断汇总面（不新增检查逻辑）

- 只做「收集」：`mempalace.statusSnapshot()` + `capabilityHub.status()` + 心流闸门状态。
- 每条检查项带 `fix`，沿用 `doctor.js` 的四参数签名。
- 消费方只读、不写；不成为第二个事实源（`docs/architecture.md` §6.1）。
- 面板落点参考 `docs/architecture.md` §15「连接与设置 → …、预算和自动化开关」。

### 6.4 `surfchannel` 保持不动

`token-guard.js` 的 QQ 唤醒配额跟着 surfchannel 走，不进本体（`docs/heartflow/README.md` D12）。

### 6.5 为什么这样切

最简方案是「两块整体搬」（约 2700 行），但那会把 1193 行重复计量和 117 行作废检查项一起带进来。
切成四个小件后每个都能独立验证、独立回退，且 `gate-events`（208 行）能先落地解决真实缺口。
备选是「只搬价目表 + 什么都不建」——但那不解决 §2.4 的后台调用不计账，也不解决 §3.3 的没人报障。

---

## 7. 施工约束

1. **必须复制，不能原地改。** `plugins/surfcore` 是只读子模块（`AGENTS.md` 红线 1），
   `scripts/lib/surfcore-runtime-transform.mjs` 用 243 处锚点做**内存打补丁**并按 `sourceSha256` 校验漂移。
   改子模块源码会在 `npm run setup` 时被覆盖，或直接触发 `SURFCORE_PATCH_DRIFT`（`DV-SETUP-003` 就是这类）。
2. **搬的时候记来源 commit。** 在新插件的 `PROVENANCE.md` 写 `7dc3888` 与逐文件 sha256，
   照 `plugins/dsh-heartflow/PROVENANCE.md` 的格式。
3. **不要继承 `.dsh` 兜底路径。** 见 §3.4。
4. **不要保留 `recordExternalUsage` 的桌宠语义。** 另一个会话正在拆桌宠，默认值已改成 `external`。

---

## 8. 未决

| # | 问题 | 影响 |
| --- | --- | --- |
| Q1 | 作用域要不要保留 `qq` / `bili` 分档 | 决定 surfchannel 形状定下来之前，额度页显示成什么样 |
| Q2 | 诊断汇总面落哪个插件 | 独立新插件 / 进 `dsh-assistant` / 进 `capability-hub`，三者语义都通，需要拍板 |
| Q3 | `context-telemetry` 的旁路遥测要不要一起搬 | 它是唯一能回答「这次唤醒花了多少 prompt」的东西，但和 `tokenUsage` 有重叠 |
| Q4 | `owner-audit` 与 Superagent 审批的关系 | 若 Superagent 已有等价审计，则重复 |
| Q5 | 心流决策调用的记账归属 | 记进 `other` 还是单开一类，影响额度页可读性 |
