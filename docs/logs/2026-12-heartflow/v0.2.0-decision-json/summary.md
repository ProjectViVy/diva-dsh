# v0.2.0 阶段 B：决策合法率实测 + 题面组装

- 状态：**代码与测量完成；宿主未改动；结论 `proceed`**
- 范围：`plugins/dsh-heartflow/src/flow/{prompt.mjs,measure.mjs}`、`plugins/dsh-heartflow/scripts/measure-decision.mjs`、2 个根仓测试文件、`docs/heartflow/measurement.md`、design/README/TODOLIST/插件 README
- 验证：`node --test tests/heartflow-*.test.mjs` **109/109**；`npm test` **1928 用例 / 1921 通过 / 0 失败 / 7 跳过**；真实模型 45 次调用
- 回滚：删两个新模块、脚本与两个测试文件；`docs/heartflow/measurement.md` 与 design 的三处改动 `git checkout`

## 做了什么

阶段 A 的 `decide.mjs` 只做了「解析」这一半，`design.md` §7 里它叫「题面组装 + `parseDecisionReply`」。
要测合法率就必须有真实题面，否则测的是随手写的探针，数字搬不到代码上。所以先补齐题面，再测。

| 文件 | 行数 | 职责 |
| --- | --- | --- |
| `src/flow/prompt.mjs` | 174 | 题面措辞与预算；世界快照原样透传、候选表必含退路、超预算先砍历史 |
| `src/flow/measure.mjs` | 253 | 合法率分类、选择分布、分组统计、阈值判定（全纯函数） |
| `scripts/measure-decision.mjs` | 298 | 唯一不纯的东西：拿真实模型跑固定夹具，不进 `npm test` |

测试：`tests/heartflow-prompt.test.mjs`（16 例）+ `tests/heartflow-measure.test.mjs`（24 例），
heartflow 全套从 69 → **109** 例。

## 最重要的发现：一句安慰话把选择锁死了

第一轮测出来是 **45/45 全部合法**——然后是 **45/45 全部选了 `idle`**。

合法率 100%，行为是死的。查下来是我自己写的题面：

```
看下面你此刻能感觉到的这些东西，从候选里选一个，决定这一刻做什么。
安静地过完这一刻是完整的选择，不是欠账；也不必每次都开口。   ← 这一句
```

本意是让她别有压力。实际效果是**替她做了决定**。同模型、同温度、同情境，只改这一句，各跑 40 次：

| 题面 | `idle` | `free_turn` |
| --- | --- | --- |
| 含那句「不是欠账」 | **98%**（39/40） | 3%（1/40） |
| 删掉那一句 | **30%**（12/40） | 70%（28/40） |

这是本轮唯一真正重要的结果。它和 D1「回不回、做什么完全由模型决定」正面冲突：
题面若在暗示「安静更好」，模型的选择就不是自由选择，而是被措辞引导的结果。
讽刺的是，我写下这句正是为了实现 D1。

**落到代码上的三条**：

1. `DECISION_SYSTEM` 删掉该句，并在注释里写明**为什么不能加**（附这组数字）；
2. `measure.mjs` 新增**选择分布**与**退化判定**（单一选择 ≥95% 即 `needs-repair`）——
   没有它，100% 合法会把「她永远选 idle」报成完美好消息，**这是本轮最大的测量盲区**；
3. `design.md` §10 加一条风险：题面措辞是会影响行为分布的配置，改动必须重测分布。

## 最终数字

`deepseek-v4.1-flash` @ `anthropic-messages`，温度 0.7，并发 1，5 情境 × 3 档 `max_tokens` × 3 次 = 45 次：

| 指标 | 值 |
| --- | --- |
| 合法率 | **45/45 = 100%** |
| 选择分布 | `free_turn` 30 : `idle` 15（67% : 33%，未退化） |
| 延迟 | p50 **2.05s** · p95 **3.09s** · max **4.30s** |
| 单次平均 token | 输入 29 · 输出 108 |

五情境的选择各有差异（`act-unknown` 偏 `idle` 6/9、`empty-pool` 全 `free_turn` 9/9），
这是好信号：说明她在读世界，不是在读题面。

## 第二个发现：`no-text` 是静默失败

探索阶段测到：`max_tokens` 太小（150/200/300）时，提供方返回

```
content: []   stop_reason: "end_turn"   usage.output_tokens = 恰好等于上限
```

**正文一个字都没有，`stop_reason` 却报 `end_turn`。** 任何信 `stop_reason` 的健康检查都会把它算成成功。

`max_tokens=100` 时又只吐出 `{"choice`（半截）。

所以 `classifyRun` 把三件事分开：

| code | 谁的问题 | 阶段 C 处置 |
| --- | --- | --- |
| `no-text` / `truncated` | **我们的配置** | 提高预算，**不进退避**（不是她的决定） |
| `invalid-json` / `bad-shape` / `unknown-choice` / `empty` | 模型没按契约 | 记 `failed`，不重试、不计入连续 `idle` |
| `http` / `net` | 传输层 | 记 `failed`，退避 |

**`maxTokens` 下限取 512**（256 档实测 1/15 失败，512 档 0/15），实际正文只要 ~108 token，
余量全部留给思考块。

## 一个计划外的修正：`thinking` 维度是假的

初版脚本把 `thinking: off/low/max` 当变量，但那只是**记在证据里，没真发出去**——
等于往文件里写了一个不存在的自变量。

更根本的问题：线上层面 `thinking:{type:'disabled'}` 确实有效（实测 6 token 就出正文），
但 **DSH 走不到这条路**——`GenerateOptions` 没有 thinking 字段，`llm-pi-ai` 把
`reasoningEffort:'off'` 翻译成「省略 reasoning」（`adapter.ts:154-157`），省略 = 用提供方默认 = 照样思考。

测一个真实系统做不到的配置，数字搬不到代码上。所以改成测**唯一真正能调的旋钮** `max_tokens`，
而那个数字是直接可用的。

## 结论

| 判据 | 结果 | |
| --- | --- | --- |
| 合法率 ≥ 95% | 100.0% | ✅ |
| 无 `no-text` / `truncated` | 0 次 | ✅ |
| 选择分布未退化 | 67:33 | ✅ |
| 延迟不约束间隔 | p95 3.09s ≪ 60s | ✅ |

**`verdict = proceed`**。阶段 C 可以开工，且**不需要**「按形状重问」兜底
（那本来是给 `needs-repair` 准备的）。

延迟这一条顺带把 `design.md` §2.1 的隐忧消掉了：**不需要为延迟改 60s 间隔**。

## 未验证（不得当作已验证）

1. **单次快照**：一个模型、一个温度、45 次、一天。换模型或调温度都要重测。
2. **夹具是短题面**：真实运行时题面更长（人格摘要 + 更长世界快照 + recent），
   `max_tokens` 余量是按短题面测的。**阶段 C 必须加 `no-text` 自检告警。**
3. **只测了「给不给合法选择」，没测「选得对不对」**——后者是体验评估（design §11.3）。
4. `capability-hub` 的 `decision` 插槽仍不存在，**测的就是降级路径**。
5. 真机独立 session、长会话压缩：与本题无关，属阶段 C。

## 已知遗留的设计债（不变）

`docs/architecture.md` §17 不变量 5「每个自主行为都有 Superagent Ticket 和可追踪的准入依据」
与心流「模型直接选择、不经 Ticket」在文字上冲突。**阶段 C 开工前必须先请主人定**：
改架构文档措辞，还是心流改成产 Trigger。
