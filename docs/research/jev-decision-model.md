# Jev 决策模型（Decision Model）接入评估

> 2026-12-12 · 主题：把 Jev 作为「记忆卡判定器」的候选模型
> 状态：事实已核对官网（thejevai.com，2026-12-12 抓取）；**中文判定质量与真实 API 调用未实测**
> 相关：[live2d-jev-two-paths.md](live2d-jev-two-paths.md) §3（本地最完整的事实与端点实测）、[omni-modal-external-providers.md](omni-modal-external-providers.md) §JEV、[qwen-platform-model-integration.md](qwen-platform-model-integration.md)

## 0. 一句话

**Jev 不是聊天模型，是「System One 决策模型」**：给一段 state + 若干类型化问题，返回带概率和置信度的结构化答案，不生成自由文本。它正好适配「这一轮该不该单独成卡」这种二选一判定；但**不能替代写卡模型**（摘要、六栏仍要 LLM）。

## 1. 它是什么（官网事实）

| 项 | 事实 |
| --- | --- |
| 本质 | 决策模型，一次前向读入 state，回答 choice / score / noul 三类问题 |
| 输出 | 类型化答案；不产生推理过程、不产生自由文本 |
| 原语 | **choice**：≤255 个选项，返回选中项 + 每项概率 + confidence（0–1）；**score**：2–10 级有序刻度，返回概率加权分；**noul**：yes 概率（0–1） |
| 请求形状 | `POST https://thejevai.com/v1/systemone`，body `{ state, model, questions }`；`questions` 是 map，键名自定并原样回传 |
| state 类型 | 文本、JSON 对象、文本数组；**图像/音频/视频暂不支持**（官网 docs 明说；首页另有 Jev-Omni，是开权重分类器，不在同一 API 边界内） |
| 模型 ID | `typesafe/jev-1.14`（默认）、`typesafe/jev-1.13`、`~typesafe/jev-latest`（别名，带 `~`） |
| 单请求上限 | 8 个问题、32 KiB JSON；并行求值 |
| 上下文 | 本地报告记为 262,144（来源 OpenRouter 文档，未在官网本页核对） |
| 语言 | **非英语输入的准确性需要单独验证**（官网 docs「Know the boundaries」原话） |
| 运营方 | thejevai.com 自称独立运营，与 TypeSafe 无隶属关系；它同时聚合 45 个决策模型（Cloudflare Clef、Perplexity Decider、Liquid D1、Microsoft Decision 等） |

### 1.1 响应形状

```json
{
  "code": 0,
  "data": {
    "result": {
      "answers": {
        "decision": {
          "type": "choice",
          "choice": "skip",
          "probabilities": { "skip": 0.88, "new": 0.12 },
          "confidence": 0.81
        }
      },
      "usage": { "input_tokens": 318, "output_tokens": 34 },
      "elapsedMs": 200
    },
    "creditsUsed": 1
  }
}
```

- `data.result.answers`：按问题键返回
- `data.result.usage`：`input_tokens` / `output_tokens`
- `data.result.elapsedMs`：含校验的端到端时间，不是纯推理时间
- `data.creditsUsed`：API key 请求的扣费；Playground 免费

## 2. 价格与延迟

| 项 | 值（官网 2026-12-12） |
| --- | --- |
| Jev 模型单价 | **630 credits / 1M input tokens**（1.14 / 1.13 / latest 同价） |
| 每请求最低 | 1 credit |
| credits 与美元 | $10 = 100,000 credits；$100 = 1,000,000 credits；一次性包**不过期** |
| 换算 | 1M input tokens ≈ 630 credits ≈ **$0.063** |
| 免费额度 | Playground 对 Jev 模型免费；另有 0 credits/1M 的免费决策模型（如 `perplexity/pplx-decider-v1.3:free`） |
| 延迟 | 官网/第三方实测口径 **70–500ms**（美国西海岸、官方自评；本地未实测） |
| 计费结构 | **按输入计费，输出免费** → 成本由每次重复携带的 state 主导，而不是问题数量 |

**对记忆卡判定的成本**：每轮 state 约 2–4k token，单次 1–3 credits（约 $0.0001–0.0003）。$10 的 10 万 credits 理论上够 3–5 万轮判定，成本可忽略。

## 3. 接入路径（三条，含本地实测结论）

| 路径 | 端点 | 结论 |
| --- | --- | --- |
| A. thejevai.com 直连 | `POST /v1/systemone` | 官网文档路径；需要该站 API key；响应/计费以该站为准（第三方聚合站） |
| B. OpenRouter Decisions | `POST https://openrouter.ai/api/alpha/decisions` 或 `/api/v1/systemone` | 本地 2026-11-07 无密钥实测：`/api/alpha/chat/completions` 404，其余 401（存在但要鉴权）→ **能用，但不是 OpenAI chat 形状** |
| C. pi-ai 自带分类器 | `typesafe-system-one`，模型 `jev-latest`，baseURL `https://api.typesafe.ai/v1/` | 协议已在 `@earendil-works/pi-ai` 里；但 DSH 的 `dsh-llm-pi-ai` 只调度 chat 模型，分类器被排除（`src/catalog.ts:171`）→ **今天没有宿主消费端** |

**关键约束**：三种路径都**不是 chat/completions**。DSH 的 `ctx.llm.stream` 是 chat 流式接口，接不了 Jev。要用 Jev，必须写一个独立的 HTTP 客户端（决策器模块自己发请求），或先给 DSH 补「分类器消费端」插件。

### 3.5 世界网关的决策插槽（本仓库的正式路径）

仓库里 `plugins/capability-hub`（**世界网关**）本来就有一个 `decision` 能力插槽，主人 2026-12-12 定下规则：
**决策模型版块只接两家供应商——通义千问（`qwen-token-plan`）与 TypeSafe（`typesafe`）**。本轮已落地：

| 项 | 值 |
| --- | --- |
| 接入点白名单 | `CAPABILITY_SPECS.decision.allowedKinds = ['qwen-token-plan', 'typesafe']`；registry 保存时拒绝其它 kind，面板下拉也只列这两家 |
| TypeSafe 基址 | `https://api.typesafe.ai`，凭据引用 `TYPESAFE_API_KEY` |
| TypeSafe 适配器 | `src/adapters/typesafe-system-one.mjs`：`POST /v1/systemone`，`Authorization: Bearer`，body `{model, state, questions}` → `{model, answers, usage}` |
| 预制候选 | `typesafe`：`jev-latest`、`jev-1.14`；`qwen-token-plan`：`decision-model-preview` |
| 调用面 | `POST /dsh-capability-hub/api/decision`（HTTP）与进程内 `capabilityHub.decide('decision', {state, questions})` |
| 状态 | qwen-token-plan 的 `decision-model-preview` **还没有验证过的调用形状**，如实返回 `501 NO_ADAPTER`，不猜端点 |

官方文档（`docs.typesafe.ai/api/system-one`）的请求形状与我们落地的一致；`thejevai.com` 是第三方聚合站（独立运营，非 TypeSafe 官方），不是首选路径。

## 4. 对记忆卡决策器的映射

### 4.1 两档判定

```json
{
  "model": "typesafe/jev-1.14",
  "state": {
    "turn": { "status": "aborted", "complete_reply": false },
    "user": "这个东西不要放心流。而是一个actmem自带的决策器。",
    "assistant": "……（被打断，未说完）",
    "previous_card_gist": "讨论短会话记忆卡合并机制……",
    "skipped_turns": ["turn 4"]
  },
  "questions": {
    "decision": {
      "type": "choice",
      "instructions": "这一轮是否应该单独生成一张记忆卡？",
      "criteria": {
        "skip": "寒暄、确认、被打断、无新信息；内容留给下一张卡综合",
        "new": "有实质信息、新决定、新事实或需要留痕的工作"
      }
    }
  }
}
```

### 4.2 映射规则

| 判定 | 动作 |
| --- | --- |
| `skip`（含被打断、寒暄、无信息） | 不写 ActMem 卡、不写宫殿条目；raw 照写；内容由下一张卡综合（历史窗口已含） |
| `new` | 正常写卡（ActMem 卡 + 宫殿条目 + cards.jsonl） |
| confidence 低（例如 < 0.6） | 按保守策略 **`new`**：多一张卡只是噪音，漏一张是记忆缺口 |
| 判定失败 / 超时 / 401 / 402 | 同样回退 `new`，把失败写进 `failures.jsonl`，不伪装成 skip |

**不用的部分**：`score` / `noul` 暂不需要；`noul` 可以作为备选——直接问「这一轮是否有值得长期记住的信息？」，精度损失可接受，响应更简单。

### 4.3 为什么适配

- 判定本身是「有界选择题」，正是决策模型的强项；LLM 做这件事要一次完整生成，贵且慢。
- 输出概率可直接当门控阈值，代码可分支——不需要再解析自然语言。
- 输入计价 + 输出免费，判定这种短输出场景成本结构最优。

## 5. 风险与未验证（必须先看清）

| # | 风险 | 影响 | 处置 |
| --- | --- | --- | --- |
| R1 | **中文准确性**（官网明说非英语需单独验证） | 短确认可能判错 | **已初步实测**（见 §5.1）：5 例里 4 例方向正确，但「好了」被误判 skip；confidence 普遍偏低（0.12–0.7） |
| R2 | 外部网络依赖 + API key | 本机是否可直连、额度耗尽（402） | 判定器已做「网关失败回退普通模型」；key 走凭据服务，不进仓库 |
| R3 | 决策模型可能把「打断」误判成「有信息」 | 半截回复进卡 | `status=aborted/interrupted` 在本地直接 skip，不交模型判 |
| R4 | thejevai.com 是第三方聚合站，非 TypeSafe 官方 | 价格/可用性/合规以该站为准 | 已改走 TypeSafe 官方 `api.typesafe.ai`；第三方路径仅作备选 |
| R5 | 图像/音视频不在接口边界内 | 未来多模态轮次用不了 | 明确只做文本判定 |

### 5.1 实测：TypeSafe 中文判定（2026-12-12，真 key，`jev-latest` → `jev-1.14.0`）

| 用例 | 判定 | confidence | 期望 | 结论 |
| --- | --- | --- | --- | --- |
| 你好 | skip | 0.12（skip .56 / new .44） | skip | ✅ 方向对，置信度低 |
| 嗯 | skip | 1.00 | skip | ✅ |
| **好了**（上一轮在等重启验收） | **skip** | 0.70（skip .85） | **new** | ❌ **误判**：字面短但语义重，连 `previous_card_gist` 也没救回来 |
| 盘点一下TODOLIST里面有什么 | new | 0.12（new .56） | new | ✅ 方向对，置信度低 |
| 不要放心流，用 actmem 自带决策器…… | new | 0.20（new .60） | new | ✅ |

结论：**方向基本可用，但「短确认 + 上文在等动作」这一类必须本地兜底**（例如：上一张卡在等确认、本轮只有一两个字的肯定 → 判 `new`），不能单靠模型。延迟 233–441ms，单次 415–484 input tokens。

## 6. 与本地已有材料的关系

- [live2d-jev-two-paths.md](live2d-jev-two-paths.md) §3：JEV 事实、三种接法、2026-11-07 无密钥端点实测、计费结构——**本报告的事实基础**。
- [omni-modal-external-providers.md](omni-modal-external-providers.md)：JEV 与百炼/硅基流动「decision-model-preview」「/v1/systemone」的区分；pi-ai 分类器无消费端的结论。
- [qwen-platform-model-integration.md](qwen-platform-model-integration.md)：同一条「只差一个薄消费端」的判断。

**此前没有一份以「决策模型接入记忆卡判定」为主题的报告**；本报告补的是这个缺口。

## 7. 来源

- **TypeSafe 官方文档**：<https://docs.typesafe.ai/api/system-one>（`POST /v1/systemone`、请求/响应、Bearer 鉴权）
- Jev AI 官网（第三方聚合站）：<https://thejevai.com/>（模型、Playground、价格、非英语验证提示）
- 价格：<https://thejevai.com/pricing>（credits、套餐、402 行为；Jev 630 credits / 1M input tokens）
- 关于：<https://thejevai.com/zh/about>（独立运营声明、适用场景）
- 本地实测：`docs/research/live2d-jev-two-paths.md` §3.3（OpenRouter 端点 404/401 表）
- 第三方解读：<https://www.jev-llm.com/blog/jev-speed-cost-calibration-rlcd/>（速度/价格/校准口径，非官方）

## 8. 落地状态与下一步

**已落地（2026-12-12）**：

1. **世界网关的决策插槽**（`DV-WG-002`）：`decision` 版块只接 `qwen-token-plan` 与 `typesafe` 两家；
   TypeSafe 适配器 `plugins/capability-hub/src/adapters/typesafe-system-one.mjs`（`POST /v1/systemone`）；
   调用面 `POST /dsh-capability-hub/api/decision` 与进程内 `capabilityHub.decide('decision', {state, questions})`。
   **已用真 key 跑通**（见 §5.1）。
2. **记忆卡判定器**（`DV-MEM-015`）：`plugins/dsh-actmem-recap/src/decide.mjs` 现在**优先走世界网关的决策插槽**，
   网关没接 / 插槽没启用 / 调用失败时回退普通模型；两档 `skip` / `new`，失败回退 `new`，
   审计写 `decisions.jsonl`（`source: gateway|model`、`confidence`、`fallback`）。

**下一步**：

1. 重启后确认网关的 `decision` 插槽已启用（`TYPESAFE_API_KEY` 已在凭据文件里），看 `decisions.jsonl` 里 `source: "gateway"`。
2. 补「短确认 + 上文在等动作」的本地兜底（§5.1 的「好了」误判）。
3. 若要接千问 `decision-model-preview`，需要先确认它的调用形状（可能也是 `/v1/systemone` 兼容协议，未验证）。
