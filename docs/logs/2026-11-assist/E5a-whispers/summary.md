# E5a 悄悄话宿主（DV-ASSIST-012）

2026-11-25 · 个人助手的「悄悄话」半身：**带真实证据的发现 `assistantWhisper`** 落在 `plugins/dsh-assistant/whisper/`，页面经 `/dsh-assistant/api/whispers` 读倒序消息流、发 `accept` / `ignore`；接受先持久登记幂等键再派工，重复点击/重放只出一张工单；外部依赖不满足时给**具体** blocked 原因，恢复后自动回到 `new`。

## 结论

- **存储**：`$DSH_HOME/assistant/whispers.json`，复用 E1 的单文件存储（串行写队列 + 临时文件原子 rename + 0600）；坏文件明确报 `dependency_missing`，不假装空库。永久忽略键单独放在 `whisper-ignored.json`（同款 store，避免给 E1 存储加 meta 特例）。
- **发现来源**：轮询 `GET /orchestrator/api/decisions?limit=50`（头 `x-orchestrator-request: 1`），只对**来自 Gmail 线程**（`decision.thread` 以 `gmail:` 开头）且**摘要、时间齐全**的决策提 `kind:'finding'`；`evidence[]` = `{sourceType:'gmail', ref:thread, at, quote:preview}`，`dedupeKey='decision:'+decisionId`。两轮同一条决策只有一条 whisper；证据变了只合并证据、不新增。
- **接受幂等**：`accept({id,idempotencyKey})` 先在记录里落一条 `idempotency` 账（`pending`），再派工；重放同键或已接受后再点都回 `duplicate:true`，不产生第二个 trigger。触发 ID 固定 `assistant:whisper:<id>@<version>`。
- **工单锚点**：`reconcile()` 用 `shared/links.js`（与 E4 共用一份）把 decisions 的 `triggerIds→ticketId` 回写到 `whisper.ticketId`；已锚定的不重复写、不涨版本。
- **blocked 具体原因**：`dependency_missing:orchestrator` / `gmail_not_connected` / `evolution_unavailable` / `scope_filtered`，不泛化成 failed；依赖探针恢复后 reconcile 把 `blocked → new` 并清掉原因（`scope_filtered` 不可恢复，保持原状）。
- **忽略**：`ignore({scope:'once'})` 只改这一条；`scope:'always'` 另把 `dedupeKey` 写进永久抑制集合，之后同一事实不再 propose（返回 `suppressed:true`）。已接受的不许忽略。
- **能力提案**：`kind:'capability'` 的 accept 走既有 `POST /dsh-evolution/api/dream/refine`（带 instructions + 证据 + 主会话 sessionId），拿到请求 ID 后由 reconcile 轮询 `GET /dsh-evolution/api/dream`，按 `run.requestId` 命中候选并回写 `candidateId`；接口不可用 → `blocked / evolution_unavailable`。**零改动 evolution 插件**。
- **宿主面**：`ctx.provide('assistantWhisper')`；`GET/POST /dsh-assistant/api/whispers`（护栏同 E1：只接受本机 host、非 GET 同源、`connection.requestRejection`、POST 体上限 64 KB）；`/state` 追加 `whispers` 数组（最小追加，任一列表不可用仍回 `problems`）。

## 改动

| 文件 | 改了什么 |
| --- | --- |
| `plugins/dsh-assistant/shared/links.js`（新） | 公共映射：触发 ID 前缀与生成、`decisionIndex` / `decisionTicketId` / `decisionSkipReason`、证据合并。E4 与 E5 共用一份。 |
| `plugins/dsh-assistant/whisper/domain.js`（新） | 纯域：ID 前缀、词表、上限、证据/动作/dedupeKey 校验、`projectWhisper`、`findingFromDecision`（缺证据返回 undefined）。 |
| `plugins/dsh-assistant/whisper/whispers.js`（新） | `AssistantWhisper`：list/get/propose/accept/ignore、幂等账、派工与 Evolution 适配、`reconcile()`（发现去重 / 锚工单 / 候选回写 / blocked 恢复）、轮询与单飞。 |
| `plugins/dsh-assistant/whisper/index.js`（新） | E5 装配：服务、`/api/whispers` 路由与护栏、决策/派工/Evolution 的 HTTP 适配、降级门面。 |
| `plugins/dsh-assistant/work/domain.js`、`work/goals.js` | 只做「抽公共映射」的小改：`TRIGGER_PREFIX` 改为从 `shared/links.js` 转出；reconcile 改用 `decisionIndex` / `decisionTicketId` / `decisionSkipReason`，行为不变。 |
| `plugins/dsh-assistant/index.js` | 在 `apply()` 末尾追加 `// === E5 whispers begin/end` 注册块；`/state` 追加 `whispers`，其它字段不改。 |
| `tests/assistant-whisper.test.mjs`（新） | 15 项：发现提取与去重、无证据拒收、幂等重放、依赖缺席 blocked 与恢复、工单锚点、always/once、能力候选回写、投影、GET 倒序、路由护栏、`/state`、最小假件、坏存储。 |
| `tests/assistant-work.test.mjs` | 新增 1 项信封用例（`complete/advance` 顶层字段优先、`input` 回退），总数 23。 |
| `docs/logs/2026-11-assist/E5a-whispers/*`（新） | 本四件套。 |
| `.artifacts/assist-epic/e5a-*.mjs`（不在仓库） | 变异检查与隔离实例脚本，仅取证用。 |

## 与契约/分工的偏差（都经 lead 裁决或属显式扩展）

1. **永久忽略键放在第二个文件**：`whisper-ignored.json`，仍是 E1 的 `createStore`（`items` 为字符串数组）。不把 meta 塞进 `whispers.json`，也不改 `scheduler/**`；代价是多一个同目录小文件。
2. **`action` 字段名冲突**：POST 信封的 `action` 是动作名，悄悄话自身的 `action`（`create_ticket` 等）只在 `input.action` 里读。页面的 `propose` 不经过这条路径，但测试钉住了这个歧义。
3. **无证据不 propose 的边界**：`decisions` 视图没有邮件正文，只用 `preview` 作 `quote`；`preview` 为空或 `at` 缺失就跳过该决策（宁可少提，不编）。
4. **`gmail_not_connected` 目前没有触发点**：发现来源只读 decisions，没有直接连 Gmail；该原因留给后续 Gmail 源接入（blocked 恢复探针已按 `orchestrator.sources()` 里是否有 `gmail` 实现）。
5. **`triggerId` / `idempotency` / `evolutionRequestId` 不投影**：内部账，只有 `ticketId` / `candidateId` 按契约出去。页面拿到的字段正好是 §6 的白名单。
6. **能力提案只提交请求、不发布**：`refine` 返回后候选仍需人工在进化面板批准；`candidateId` 回写的是 Dream run 里的候选，不是已发布产物。
7. **`package.json` 未加 `./whisper` export**：同 E4，插件内部相对路径与页面 HTTP 都不受影响；交给 lead 决定是否补。

## 未验证 / 留给后续

- **真实 Gmail 线程的活链路**没在隔离实例里跑通：隔离宿主历史里 1 条 decisions（来自本次 accept 的派工），但没有真实 Gmail 源产生的新决策；发现去重用夹具测（两轮、非 Gmail、缺摘要）。
- **真实 Evolution refine**只做了接口形状适配：隔离实例没触发 `POST /dsh-evolution/api/dream/refine`（需要 workspace/session 证据），候选回写用假 HTTP 适配器测；`refine` 的 body 以现有 HTTP 实现为准（`instructions` + `sessionId`/`crossSession` + `metadata`）。
- **`ticketId` 的真实回写**依赖一次完整派工落定（决策 → 工单）；隔离实例 accept 后 decisions 里能看到本次派工，但还没等到真实工单，锚点用夹具覆盖。
- **3082 真实面板未重启**（红线）；插件加载与路由只在隔离实例（3093）验证，profile 注册仍待 lead/E7 收口。
