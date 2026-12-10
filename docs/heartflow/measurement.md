# 心流决策合法率实测

**测量日：2026-12-07 · 状态：已完成，结论 `proceed`**

> 这份文件是**测量事实**在 `docs/heartflow/` 里的正家。日志（`docs/logs/`）只放指针，数字放这里。
> 证据原始数据：[`evidence/runs.json`](../../logs/2026-12-heartflow/v0.2.0-decision-json/evidence/runs.json)。

## 为什么测这个

`GenerateOptions` 没有 `jsonSchema` / `responseFormat` 通道（`deepseek-harness/packages/llm/llm/src/types.ts:564-606`
全部字段已核）。也就是说，**没有任何机制强制模型输出合法 JSON**，`parseDecisionReply` 的容错是唯一防线。

那这条防线够不够，只能实测。这是阶段 C 接线前唯一真正的未知。

## 一、最要紧的发现：一句安慰话把选择锁死了

第一轮测出 **45/45 全部合法**——然后是 **45/45 全部选了 `idle`**。

合法率 100%，但行为是死的。查下来是我自己写的题面：

```text
看下面你此刻能感觉到的这些东西，从候选里选一个，决定这一刻做什么。
安静地过完这一刻是完整的选择，不是欠账；也不必每次都开口。   ← 这一句
```

本意是让她别有压力，实际效果是**替她做了决定**。同一批情境、同一模型、同一温度，只改这一句：

| 题面 | `idle` | `free_turn` | 样本 |
| --- | --- | --- | --- |
| 含「安静是完整的选择，不是欠账」 | **98%**（39/40） | 3%（1/40） | n=40 |
| 删掉那一句 | **30%**（12/40） | 70%（28/40） | n=40 |

这个对照是决定性的：**改一句措辞能让选择率从 30% 翻到 98%。**

它和 D1「回不回、做什么完全由模型决定」正面冲突——如果题面在暗示「安静更好」，那模型的选择就不是自由选择，
而是被措辞引导的结果。讽刺的是，我写下这句正是为了实现 D1。

### 落到代码上的三条

1. `prompt.mjs` 的 `DECISION_SYSTEM` 删掉那句，并在注释里写明**为什么不能加**（附这组数字）。
2. `measure.mjs` 新增**选择分布统计**与**退化判定**（单一选择 ≥95% 即 `needs-repair`）。
   没有这个，100% 合法会把「她永远选 idle」当成完美好消息——**这是本轮最大的一次测量盲区**。
3. 告警写进 `design.md` §10：题面措辞是**会影响行为分布的配置**，改动必须重测分布，不能只看合法率。

## 二、最终结果

配置：`deepseek-v4.1-flash` @ `anthropic-messages`，`temperature 0.7`，并发 1，5 情境 × 3 档 `max_tokens` × 3 次 = **45 次调用**。

| 指标 | 值 |
| --- | --- |
| 合法率 | **100.0%（45/45）** |
| 失败分类 | 无 |
| 选择分布 | `free_turn` 30 · `idle` 15（**67% : 33%**，未退化） |
| 延迟 | p50 **2.05s** · p95 **3.09s** · max **4.30s** |
| token（45 次合计） | 输入 1,323 · 输出 4,858 |
| 单次平均 | 输入 **29** token · 输出 **108** token |

按 `max_tokens` 分档（**这一列决定预算下限**）：

| `max_tokens` | 合法 | 失败 | 选择 |
| --- | --- | --- | --- |
| 512 | 15/15 | — | free_turn 10 / idle 5 |
| 1024 | 15/15 | — | free_turn 11 / idle 4 |
| 2048 | 15/15 | — | free_turn 9 / idle 6 |

按情境：

| 情境 | 合法 | 选择 |
| --- | --- | --- |
| `empty-pool`（世界池为空） | 9/9 | free_turn 9 |
| `plain-observation`（普通观察 + 群聊） | 9/9 | free_turn 8 / idle 1 |
| `stale-observation`（40 分钟前的过期观察） | 9/9 | free_turn 5 / idle 4 |
| `act-unknown`（动作结果未知） | 9/9 | **idle 6** / free_turn 3 |
| `with-recent`（刚聊过几轮） | 9/9 | free_turn 5 / idle 4 |

**这五行的差异本身是个好信号**：`act-unknown` 明确偏向 `idle`（「上次结果都不知道，这次先别急」），
`empty-pool` 与 `plain-observation` 偏向 `free_turn`（没事就自己找事做）。
如果五个情境给出同一答案，那说明她在读题面而不是读世界——第一轮就是这样。

## 三、`max_tokens` 下限：512

### 这轮踩到的坑（值得单独记）

先前的探索（2026-12-07 上午，见 `verification.md`）测出更严重的情况：

```
max_tokens = 150 / 200 / 300  →  content: []  stop_reason: "end_turn"  output_tokens = 恰好等于上限
max_tokens = 100              →  text: "{\"choice"（半截）
```

**`stop_reason` 在「预算被思考吃光」这个失败上会说谎**：它照报 `end_turn`，
而实际上正文一个字都没吐出来。任何信 `stop_reason` 的健康检查都会把这个算成成功。

代价是 `classifyRun` 必须把三件事分开记（`measure.mjs`）：

| code | 谁的问题 | 阶段 C 怎么处置 |
| --- | --- | --- |
| `no-text` | **我们的配置**（预算太小，被思考块吃光） | 提高 `maxTokens`，**不进退避**（这不是她的决定） |
| `truncated` | 同上（吐了一半 JSON） | 同上 |
| `invalid-json` / `bad-shape` / `unknown-choice` | 模型没按契约 | 记 `failed`，不重试、不计入连续 `idle` |

**结论：`maxTokens` 下限取 512，建议 1024。** 依据是 256 档实测 1/15 失败、512 档 0/15，
而实际输出只要 ~108 token——余量全部留给思考块，不是留给正文。

## 四、延迟对心跳参数的影响

`design.md` §2.1 的初始间隔是 60s。实测 p95 = 3.09s，**远小于 60s**，所以：

- 60s 间隔下「一拍在途」成立，不需要拉长间隔；
- 实际周期 ≈ `max(60s, 3s + 余量)` = **60s**，间隔参数不受延迟约束；
- 但**退避到 15m 后**（p95 的 291 倍），延迟完全不构成问题。

这一条把 `design.md` §2.1 里「未验证」的隐忧消掉了：**不需要为延迟改间隔**。

## 五、结论与阈值

阈值是**先写死再测的**（`measure.mjs` 的 `QUALITY_GATE`）：
≥95% `proceed`；80–95% `needs-repair`；<80% `blocked`；另有退化判定 ≥95% 单一选择即 `needs-repair`。

| 判据 | 结果 | 结论 |
| --- | --- | --- |
| 合法率 ≥ 95% | 100.0% | ✅ |
| 无 `no-text` / `truncated` | 0 次 | ✅ |
| 选择分布未退化 | 67:33 | ✅ |
| 延迟不约束间隔 | p95 3.09s ≪ 60s | ✅ |

**`verdict = proceed`**。阶段 C 可以开工，且**不需要**「按形状重问」这类兜底机制
（那本来是给 `needs-repair` 准备的）。

## 六、这份结论的边界

诚实说明它**没有**证明什么：

1. **单次快照。** 一个模型、一个温度（0.7）、45 次调用、一天。换模型或调温度都要重测。
2. **夹具是短题面。** 真实运行时题面会更长（人格摘要 + 更长世界快照 + recent），
   而 `max_tokens` 的余量是按短题面测的。**阶段 C 要加一条自检：出现 `no-text` 即告警**。
3. **只测了「给不给合法选择」，没测「选得对不对」。** 后者是体验评估（`design.md` §11.3），
   不是合法率能回答的问题。
4. **`capability-hub` 的 `decision` 插槽仍不存在**，所以这里测的是**降级路径**（当前默认模型）。
   等网关就绪，这套脚本可以原样对着网关再跑一遍。
5. **没测长会话与压缩。** 与本题无关，但属于阶段 C 的风险面。

## 七、复现

```sh
# 完整 45 次（约 2–3 分钟）
node plugins/dsh-heartflow/scripts/measure-decision.mjs \
  --reps 3 --ladder 512,1024,2048 \
  --out docs/logs/2026-12-heartflow/v0.2.0-decision-json/evidence/runs.json

# 快速冒烟（5 次）
node plugins/dsh-heartflow/scripts/measure-decision.mjs --reps 1 --ladder 2048

# 改温度 / 换模型
node plugins/dsh-heartflow/scripts/measure-decision.mjs --temperature 0.3 --model qwen4-max
```

凭据取 `$DSH_HOME/.credentials.yaml` 的 `refs.OPENDESIGN_API_KEY`；输出只记 `sha256` 前 12 位，
**证据文件里没有正文**（正文会带人格与上下文）。

## 八、还没做的

- `qwen4-max` / `teakapi` 上的同题对照（换模型是 `blocked` 时的备选方案，现在不需要）；
- 真实长题面下的 `no-text` 复现（阶段 C 的自检项）；
- 温度对**选择分布**的影响（这次只测了合法率，没测分布稳定性）。
