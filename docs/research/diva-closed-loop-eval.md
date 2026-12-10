# diva-dsh 闭环验证实验：现状、根因与方案（只读调研）

> 2026-12-03。**只读调研**，未改代码、配置、数据、依赖。
> 触发：主人「探索一下能不能建立一个实验来不断验证 diva 产品闭环问题……记忆方面测原版 mempalace / mem0 / memU，进化方面对照 hermes 和 prime-agent……探查现状，查明根本原因，写报告」。
> 配套：`docs/evolution-chain-gaps.md`（进化链路缺口）、`docs/autodream-cadence.md`（节拍与失败模式）、`docs/research/assistant-agent-gap.md`（D7 评测决策）。

---

## 0. 结论

1. **能做，而且不需要新系统。** 用现成的隔离实例（`scripts/lib/isolated-host.mjs`）+ 脚本化多轮消息 + 文件/端点断言，就足以把「记忆闭环」和「进化闭环」变成可重复实验。这一层（L0）1–2 天可落地、零新依赖，是**唯一现在就能做、且能回答「闭环通没通」**的一层。
2. **一次性做「和 mem0 / memU / hermes / prime-agent 横比」不成立。** 这四家与本仓不同构：记忆库 vs 宿主 sidecar vs 完整 harness，各自依赖不同模型与 embedding。直接横比测到的是「宿主 + 模型 + 工具集」的复合差，不是记忆或进化的能力差。可做的只有两种：**同一宿主、同一模型、只换被测部件**（消融），或**各自相对自身基线的提升**。
3. 现状不是「没测过」，是**测不了**。唯一现成的 A/B（`harness_benchmark`）把评测实现成「一次 completion + 静态 harness 概览」，且绑定 continual-harness 的 `harness_state.json`——本机该文件不存在（观测：`harness/` 下只有 `runtime.json` 与 `skill-owner/`），而 diva 的进化产物落在 skill-owner 版本目录。**推断**：两侧概览都会是空，A/B 必然无效。
4. 三个硬卡点按顺序：**无会话级执行器**（形状）→ **无判据/遥测**（效果）→ **材料量级不足**（统计）。另有三个环境缺件：embedding 插槽未启用、headless 不读存储凭据、Windows 沙箱拒绝子进程管道。
5. 推荐：D1 选 A（先做 L0），D3 先 5 条场景，D4 脚本断言为主；mem0 / memU 与 hermes / prime-agent 放到 L1 / L2，等 L0 有了基线再谈。

---

## 1. 口径与限制

- 本仓「闭环」口径沿用 `docs/research/assistant-loop-reference-map.md`：感知 → 记住 → 判断 → 动手 → 回来报告 → 人批准或纠正。本报告只覆盖其中两环：
  - **记忆闭环**：写入 → 衰减 → 归档 → 召回 → 使用 → 更正/遗忘；
  - **进化闭环**：证据 → 候选 → 验证 → 审批 → 发布 → 生效 → 效果 → 反馈。
- 「验证」= 可重复执行 + 有判据 + 记录留痕；不是「跑一次看着对」。
- 方法：只读本仓源码与运行态数据 + 一手页面（`web_fetch`）。本机 `web_search` 不可用（DeepSeek 搜索端点 `fetch failed`），社区数字只作线索并标日期。
- 本机 `git` 在沙箱内不可用（管道被拒），版本以文件、manifest 与 PyPI 页面为准。
- 未核实项单列 §9，不混进结论。

---

## 2. 现状盘点

### 2.1 记忆侧（观测）

三层结构，全部有真实数据落盘（`$DSH_HOME = .artifacts/dsh-home`）：

| 层 | 载体 | 现状 |
|---|---|---|
| 活跃记忆 | `memory/data/memory-card.json` | 150 条 / 272 KB；`retired.jsonl` 92 行；`cardInjection.enabled = true`（每轮以 runtime context 注入） |
| 长期归档 | `mempalace/memories.db`（SQLite + sqlite-vec） | 92 行归档、8 条知识提交；本地 384 维向量（Xenova all-MiniLM-L6-v2），可离线 |
| 召回/注入 | MemPalace 语义召回 + 记忆卡常驻 | `mempalace/config.json` 不存在 → 全默认（topK=4 / min 0.4 / 1.2s 超时）；云端 embedding 插槽 `enabled=false` |

可观测面：`/dsh-memory/api/card`、`/dsh-mempalace/api/search`、`memory-card-full.jsonl`、`retired.jsonl`、`archive-outbox/receipts.jsonl`。
缺的面：**没有「注入命中 / 回答是否用到」的记录**。卡片注入不写日志；mempalace recall 只把文本塞进上下文，不记命中率。→「记忆有用吗」今天无法回答。

### 2.2 进化侧（观测）

| 部件 | 真实运行态 |
|---|---|
| 白日梦（高频小步） | `evolution/daydream/<subject>/manifest.json`：**5 个窗口 = 4 noop + 1 failed（模型 `Connection error.`）**，候选 0 |
| AutoDream（低频跨会话） | `evolution/dream/<subject>/manifest.json`（62.8 MB）：**24 个请求 = 6 completed / 1 completed_empty / 9 timed_out / 7 submitted / 1 failed**；20 次 run；只有 1 次产出候选（11-27，run 最终 blocked，未发布） |
| 技能审批/发布 | skill-owner：**1 个 live 版本**（`diva-research-to-decision` v1，2026-11-11 面板批准）；另有 4 条历史决策在 `.trash-acceptance-*` |
| 效果遥测 | `harness/harness_state.json` **不存在**；`harness/usage.events.jsonl` **不存在** → 注入计数 0 条 |
| 验证记录 | `evolution.db` 四表零生产者（`DV-EV-020` 已拍板删除生产者）；`POST /validation` 零调用方 |

一句话：进化链路跑得起来，但**只闭环过一次（1 个技能发布），且没有任何「发布之后是否更好」的测量**。`docs/evolution-chain-gaps.md` 的缺口 3 / 4 至今成立。

### 2.3 评测设施（本仓已有）

- **`harness_benchmark`**（`plugins/dsh-continual-harness`）：动作 `new / add-case / freeze / capture-reference / run / status`；用例 = statement + rubric/criteria。执行器是**单次 completion**，输入 `overviewForPrompt(snapshot.state)`（`src/evaluate.ts:306-405`）；候选 = 捕获快照 + 该 refinement 的增量（`README.md:192-195`）。**store 为空：0 用例 / 0 快照 / 0 run**（`harness_benchmark status` 实证）。
- **隔离实例**：`scripts/lib/isolated-host.mjs`（290 行）已具备「复制 profile（含 `node_modules` junction）→ 独立 `DSH_HOME` + 独立端口 → 从日志取 token 登录 → HTTP 驱动 → taskkill + 清目录锁」。**这是现成的实验底座**，`scripts/assist-e7-inputs.mjs` 已在真宿主上用过。
- **启动原语**：`sourceRuntimeInvocation()`（`scripts/lib/source.mjs:41`）从源码起 DSH；Web BFF 可 `POST /api/<method>`（`ensureRootWorkspace` 已示范调用形状，`source.mjs:190-213`）。
- **无头 profile**：`dsh --profile headless "task"`，`--json` 输出 NDJSON 事件、`--session-id` 续跑（`deepseek-harness/docs/cli-help.md:100-135`）。**但它不挂 diva 插件，且不读存储凭据**（同文件 headless 凭据说明）。

### 2.4 对照组：能拿到的形态（一手页面 + 本地克隆，2026-12-03）

| 对象 | 版本 / 许可 | 运行形态 | 与本仓的关系 |
|---|---|---|---|
| 原版 mempalace（pi-mempalace） | 0.2.1，MIT | TS / pi 扩展，进程内 SQLite + sqlite-vec；**自带 LongMemEval raw 脚本**（R@5 95.8% vs 官方 96.6%，R@10 98.2%） | 本仓 `dsh-mempalace` 数据层就是它的移植 → **检索指标可复用**；但它只能在 pi 里跑 |
| mem0 | **2.2.1**（PyPI），Apache-2.0 | Python SDK / REST / 托管；**必须有 LLM + embedding**（默认 gpt-5-mini + text-embedding-3-small） | 是「记忆库」，不是 agent。官方 92.5 LoCoMo / 94.4 LongMemEval 明说含**托管版专有优化，OSS 不可等值复现** |
| memU | Apache-2.0，PyPI `memu-cli`（版本未核实） | Python sidecar：读宿主会话日志 + 改宿主指令文件；适配器只覆盖 Codex / Claude Code / Cursor / OpenClaw / **Hermes Agent** / WorkBuddy / pi | **不支持 DSH**：接入等于新写 HostSpec；本地模式仍需 embedding key |
| hermes-agent | NousResearch，MIT；本地克隆 `.workspace/hermes-agent` | Python；`run_agent.py` + **`batch_runner.py`（JSONL 数据集并行跑、断点续跑、轨迹与工具统计）** + `evals/`；Windows 原生安装；`~/.hermes`（SOUL.md / state.db） | 完整 harness，自带批跑入口 → **最省事的进化对照** |
| prime-agent | **0.10.7**（2026-12-01），MIT | Rust + Python；**A2A 服务（127.0.0.1:7800，可编程驱动）**；`/refine` 持续精炼 + 快照回滚 | 完整 harness；A2A 让它能被脚本驱动，但要它自己的模型登录 |

### 2.5 环境与缺件（观测）

- 运行时：node 24.14.1 / python 3.13.12 / uv 0.11.7（够跑 Python 对照组）。
- 模型：唯一路由 `opendesign/deepseek-v4.1-flash`（+ `qwen4-max`），key 走 `OPENDESIGN_API_KEY`。
- embedding 插槽 `enabled=false`（`qwen3.7-text-embedding`）→ mem0 / memU 要另配凭据。
- headless 不读 `.credentials.yaml`（web 存的 key 在 headless 用不了）。
- Windows 沙箱拒绝子进程管道 → `node --test` 全量与任何「捕获子进程输出」的评测器都跑不了。

---

## 3. 根因（为什么到今天还没有闭环验证）

**R1 执行器形状错（决定性）。** 唯一现成 A/B 的执行器是一次模型调用，输入是静态 harness 概览（`src/evaluate.ts:306-405`）。记忆闭环需要「会话 A 写 → 会话 B 读 → 回答里用到」；进化闭环需要「候选 → 发布 → 下一会话加载 → 任务变好」。这两件事都不是「在一份静态概览上答一道题」。**形状不对，所以现有 A/B 对两条闭环都不成立**——不是用例写少了，是写多少都没用。另有一条同类问题：A/B 的参照快照取自 continual-harness 的 store，而 diva 的进化产物在 skill-owner 版本目录（`harness/skill-owner/versions/`）——即使填了用例，被测对象也不在快照里。

**R2 判据缺位。** 记忆侧无命中/使用记录；进化侧 `usage.events.jsonl` 不存在、validation 零生产者。没有判据时，任何「改好了」都只能靠观感（`docs/evolution-chain-gaps.md:60-66` 已写明）。

**R3 材料量级不足。** 150 条记忆 / 92 条归档 / 8 条知识 / 24 次 dream / 5 个白日梦窗口 / 1 个已发布技能。即使全部跑通，也只能证明机制通不通，证明不了「更好」；且真实样本里失败占多数（9 次超时、1 次模型连接失败），直接拿真实历史跑会先复现故障。

**R4 对照组不同构。** 见 §2.4：mem0 / memU 是记忆库，memU 甚至不支持 DSH；hermes / prime-agent 是完整 harness。要横比必须先回答「什么保持不变」；不回答就等于把宿主、模型、工具集、沙箱的差异一起算进结论。

**R5 关键缺件。** embedding 未启用、headless 无凭据、Windows spawn 受限——这三条决定实验能跑多重、多少钱、在哪跑。

**R6 组织原因。** 评测不属于任何一条交付链的验收条件。证据：`docs/research/assistant-agent-gap.md` 2026-11 已拍板 D7「先塞 5 条 `harness_benchmark` 用例（半天）」，到今天 store 仍是 0 用例。**不是没人知道，是没人被卡住。**

---

## 4. 候选方案

### S1（推荐，L0）会话级场景执行器：只测 diva 自己

**是什么**：脚本层（`scripts/eval/`，不进 profile、不进产品）。每个场景 = 夹具 + 多轮用户消息 + 断言。
**怎么接**：`createIsolatedHost()` 起独立实例（独立 home / 端口，**不碰 3082**）→ 灌夹具 → 逐轮发消息（Web BFF `POST /api/<method>`，或 `headless --session-id`）→ 每轮后读 card / mempalace / manifest / 会话日志 → 断言写 `results.jsonl`。
**代价**：1–2 天；约 10 条断言即可覆盖 M1–M5 与 E1–E3。
**风险**：多轮消息的 BFF 方法名要一次 spike 确认（§9）；每场景 3–5 轮真模型 = 成本（G7）。

### S2（L1）记忆消融：同一 agent、同一模型，只换记忆后端

- M0 全量（现状）
- M1 只卡（关 mempalace 召回）
- M2 只 MemPalace（关卡注入）
- M3 mem0（要 REST 服务 + 薄工具壳 + LLM/embedding）
- M4 memU（要新写 HostSpec，最贵）

**代价**：M0–M2 零代码（只改隔离 home 的配置）；M3 约 2–3 天；M4 不建议现在做。
**风险**：M3 的抽取依赖另一个模型，测到的是「mem0 + 抽取模型」的复合效果，必须记录并接受。

### S3（L2）进化对照：hermes / prime-agent 端到端

同一任务集（JSONL）分别喂给 hermes `batch_runner` 与 prime-agent A2A；比「各自 session 1 → session N 的提升」，而不是互比绝对分。
**代价**：1–2 周（两套 Python 环境 + 模型登录 + 任务集）。
**风险**：模型 / 工具 / 沙箱全不同，结论只能窄化为「这个节拍下，谁的自我改进在没有人工的情况下跑得完」。

### S4 扩展 `harness_benchmark`：不推荐

要让它表达会话，就得同时换执行器与快照来源（还要读到 skill-owner 状态），改造量 ≈ 新写一个 S1，还背上旧契约。

### S5 公开检索数据集：最便宜的「和原版 mempalace 可比」

把 LongMemEval raw 模式灌进隔离实例的 mempalace，跑 R@5 / R@10 / NDCG。**只测检索、不测闭环**，但 0 API 调用、指标与上游同口径（pi-mempalace 已给出 95.8 / 98.2 / 0.884 基线），适合做 S2 的检索层补充。

---

## 5. 卡点（编号 → 对应方案）

- **G1** 无会话级执行器 → S1
- **G2** 无判据/遥测 → S1 先用脚本断言，长期要补注入/命中埋点
- **G3** 材料不足 → S1 用合成夹具，不依赖真实历史
- **G4** 对照组不同构 → S2/S3 先钉「不变量」
- **G5** 缺件三件套（embedding / headless 凭据 / Windows spawn）
- **G6** 旧 A/B 形状不适配 → S4 不做
- **G7** 成本：以本机 dream 实测为参照（11 步 run = 48,945 input + 249,728 cacheRead + 5,100 output），单场景 3–5 轮预计 10–30 万 input tokens → 10 场景 × 2 轮 ≈ 2–6M tokens/批

---

## 6. 决策清单（不拍板不实施）

| # | 问题 | 选项 | 推荐 | 影响面 |
|---|---|---|---|---|
| D1 | 先建哪一层 | A：L0 / B：直接 L2 / C：不做 | **A** | A 只动脚本层，零产品风险 |
| D2 | 执行器形态 | A：`scripts/eval/` / B：新插件面板 | **A** | B 要进 profile 与侧栏，收益是「人能在面板点」 |
| D3 | 首批场景集 | A：5 条（记忆 3 + 进化 2）/ B：20 条 | **A** | 20 条先跑不完也看不懂 |
| D4 | 判分 | A：脚本断言为主 + LLM 复核 / B：纯 LLM judge | **A** | B 在无判据时等于把判据外包给同一个模型 |
| D5 | 记忆对照顺序 | A：M1/M2 消融 → mem0 → memU / B：直接 mem0 | **A** | 前两个零依赖，先证明「记忆确实在起作用」 |
| D6 | 进化对照 | A：hermes `batch_runner` → prime-agent A2A / B：只做自身历史 A/B | **A（若做）** | hermes 自带批跑，成本最低 |
| D7 | 运行时机 | A：手动 / B：每日定时 | **A 先手动** | 定时要另建 schedule 且需主人授权 |

---

## 7. 若 D1 = A：最小第一步（可直接开工）

1. `scripts/eval/run.mjs`：封装 `createIsolatedHost`（复用现有实现，不复制粘贴）。
2. 夹具 `evals/scenarios/<id>/`：`turns.jsonl` + `seed/` + `checks.json`。
3. 首批 5 条：
   - **M-1 写入**：一轮里说 3 条可记事实 → 卡里应出现 3 条（断言 records）。
   - **M-2 召回**：新会话问其中 1 条 → 断言注入块 / 回答含该事实，且不含未提过的诱饵。
   - **M-3 归档**：把 1 条改成退色 → 断言 `retired.jsonl` + receipt + 归档行。
   - **E-1 触发**：一段含「用户纠正 + 工具失败」的会话 → 断言白日梦窗口 `verdict != noop`。
   - **E-2 发布生效**：以夹具技能走「候选 → 审批 → 发布」→ 新会话 catalog 含它。
4. 输出 `.artifacts/eval/<run>/results.jsonl` + `report.md`；不进 git、不进 profile。
5. 验收：同一夹具连跑 2 次结论一致；失败时报告能指出是「注入没发生」还是「回答没用上」。

---

## 8. 参考（访问日期 2026-12-03）

- pi-mempalace：<https://github.com/Jabbslad/pi-mempalace>
- mem0：<https://github.com/mem0ai/mem0>；PyPI `mem0ai` 2.2.1
- memU：<https://github.com/NevaMind-AI/memU>
- hermes-agent：<https://github.com/NousResearch/hermes-agent>
- prime-agent：<https://github.com/PrimeIntellect-ai/prime-agent>（CHANGELOG 0.10.7，2026-12-01）
- 本仓：`docs/architecture.md` §9–§11、`docs/evolution-chain-gaps.md`、`docs/autodream-cadence.md`、`docs/research/assistant-agent-gap.md`

---

## 9. 未核实

1. Web BFF 发送用户消息的具体方法名（§7 第 1 步要 spike；调用形状已确认可用）。
2. `headless` profile 挂 diva 插件行的可行性（未做 `--dump-config` 验证）。
3. mem0 OSS 在本机的 embedding 路径（插槽未启用、未配 key，未实测）。
4. memU 当前版本号（README 未标，PyPI 徽章指向 `memu-cli`）。
5. hermes 版本号（`pyproject.toml` 为 0.0.0 动态版本，未取 tag）。
6. 真实成本（G7 按 dream 实测外推，未跑过场景）。
7. 62.8 MB 的 dream manifest 是否已按 DV-EVO-006 的修法压缩（未打开核对）。
