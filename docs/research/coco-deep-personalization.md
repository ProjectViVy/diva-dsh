# Coco / Deep Personalization 精读：桌面主动智能体的「何时出手」

> 精读日期：2026-12-08 ｜ 触发：主人转发中文导读《[主动智能体] 英伟达&OpenAI爆火论文-Coco》，要求「去找这篇文章看一下，不用改项目代码」
> 口径：**只读**。本轮未改任何代码、未装包、未碰 profile；只读 arXiv 全文与三个官方仓/项目页。
> 依据：
> - 论文全文（27 页 + 提示词附录）：[arXiv:2611.13457](https://arxiv.org/abs/2611.13457) / [HTML v1](https://arxiv.org/html/2611.13457v1)
> - 项目页（含图表与结论摘要）：[nvlabs.github.io/deep-personalization](https://nvlabs.github.io/deep-personalization/)
> - 代码：[NVlabs/deep-personalization](https://github.com/NVlabs/deep-personalization)（研究方法 + OSWorld-Persona）、[collaborative-agents/coco](https://github.com/collaborative-agents/coco)（桌面端集成，Apache-2.0）
> - 本文只回答两件事：**导读里哪些说法要修**、**哪些设计值得 diva 借**。

---

## 0. 一句话结论

Coco 的价值不在「让 agent 更主动」，而在**把「主动」拆成一个可训练、可撤销、可在本地跑的二分类问题**：
观察者只输出「现在该不该出手」这一个比特，外加三行给记忆用的文本；长期偏好不写在系统提示里，而是从
「点了 / 没点 / 忽略 / 后来又去开了 ChatGPT」这些隐式信号里，演化成一份**人能读、能改**的规则清单。

对我们最有用的一条：**观察者必须自己产出 observation，而不只是 yes/no——这个副作用会让它的判断本身变准**
（去掉结构化输出只留决策，9B 上 F1 从 0.483 → 0.305）。

---

## 1. 导读的 5 处需要修的地方

主人转发的那份中文导读方向正确、数字基本正确，但有以下偏差，引用前建议改掉。

| # | 导读原话 | 原文事实 |
| --- | --- | --- |
| 1 | 「英伟达、斯坦福和麻省理工**等**机构」 | 作者 8 人，机构是 **NVIDIA / Stanford / MIT / OpenAI**。Huizi Mao 标注 "work done at NVIDIA"。NVIDIA 主导（Song Han 组 + NVlabs 出品） |
| 2 | 「**首字延迟缩短 1.7 倍**」 | 原文 *TTFT improves **more than 1.7×***，即**变快 1.7 倍**。「缩短 1.7 倍」在中文里不成话，且把方向说反了半句 |
| 3 | 「**从第 1 天的** 0.199 升至**第 7 天的** 0.515」 | 原文只说 *rising from 0.199 to 0.515 **during the study period***，**没有**标第 1 天 / 第 7 天这两个端点。第 1 天的可核事实是另一条：**10 人里有 6 人当天 F1 为 0**（冷启动） |
| 4 | 「3,279 条标注」 | 论文正文 3,279，**官方项目页写 3,259**。这是他们自家材料的不一致；引用论文数字并注明即可，不必当成事实硬点 |
| 5 | 「**爆火**论文」 | 不可验证。可核时间线是：2026-11-10 提交 v1（11-09 UTC），与我读到的时间相隔不到一个月 |

其余全部对得上：6,558 关键帧 / 108 sessions；四个画像（Automation First、Eager Hands-on、Learning-oriented、Reserved Drafts）；
Vanilla macro F1 0.1175–0.1861；适配后各底模最好成绩 0.3485–0.4832（相对 2.4–3.0×）；9B + Coco-PE = 0.4832；
去掉历史上下文后 9B 的 Coco-LoRA 从 0.455 → 0.285；KV 命中率 26.7%→45.2%；帧筛选阈值 τ = 8000（RGB MSE）。

---

## 2. 论文实际做了什么（按可迁移价值排序）

### 2.1 双角色拆分：Observer 只决定「要不要出手」，Execution 只负责「出手做什么」

```
s_t（截图+时间戳） ──┐
                     ├─→ Observer Agent O ──→ (y_t, h_t)
h_{t-1}（个性化上下文）┘     输出 4 字段 JSON：
                              observation / user_intent / rationale / need_support(yes|no)
                             
y_t = 1 → 唤醒 Execution Agent（基于 pi，带 computer-use / browser-use），
          把 h_t 作为初始上下文，并把长期记忆 M 作为**可检索工具**交给它多轮查询
y_t = 0 → 继续沉默观察
```

拆分的两个理由，都不是「工程整洁」：

1. **隐私边界**：原始画面只进本地 Observer，云端只拿文本摘要。论文明确承认这只是**部分**解决——
   Execution Agent 用云端大模型时，检索到的上下文仍会离开设备（附录 A）。
2. **可替换**：Observer 可以配 Claude Code / Codex / pi 这类已有 harness，不必重造执行侧。

### 2.2 观察—命题二部图（记忆不是向量库，是有据可查的图）

- 顶点两类：带时间戳的 observation `{o_1..o_T}`、更高层的用户命题 `{p_1..p_N}`（沿用 GUM，General User Model）。
- 每条命题 `p_i` 挂着**支撑它的 observation 边**；新命题先检索 top-k 相似旧命题，判 IDENTICAL / SIMILAR / UNRELATED，
  再决定新建还是合并，合并时同步更新证据集。
- 每条命题带 `confidence`(1–10 证据强度) 与 `decay`(1=短时上下文, 10=持久) 两个自评字段，提示词里明确要求
  「**不要把屏幕上看到的内容当成持久偏好**」。
- 检索两个原语：**时间近邻** + **语义相关**，`h_t = 最近 k 条 observation + 最相关 k 条命题`。

记忆基准（Qwen-3.5-9B 造记忆，GPT-5.5 / Claude Sonnet 4.6 / Kimi-K3 作答）：

| 记忆方案 | LoCoMo | LongMemEval | BEAM-100K | BEAM-1M |
| --- | --- | --- | --- | --- |
| 无外部记忆（GPT-5.5） | 0.9364 | **0.9440** | 0.5811 | 0.5121 |
| Mem0（GPT-5.5） | 0.7734 | 0.7220 | 0.6750 | 0.6257 |
| Coco（GPT-5.5） | 0.9513 | 0.8220 | 0.7500 | 0.6786 |
| 无外部记忆（Claude Sonnet 4.6） | 0.9162 | **0.9040** | 0.5394 | 0.3840 |
| Coco（Claude Sonnet 4.6） | 0.9448 | 0.7520 | 0.8375 | 0.8329 |
| Coco（Kimi-K3） | 0.9565 | 0.8340 | 0.7194 | 0.7253 |

**关键条件**：LongMemEval 那一列，**Coco 输给不挂记忆的原生长上下文**——因为那批对话本来就塞得进窗口。
二部图的价值在「窗口装不下」之后才出现（BEAM-1M 最明显：0.384 → 0.833）。别把这张表读成「记忆模块全面更优」。

### 2.3 隐式反馈闭环：把「沉默不是安全的」写进算法

反馈信号三档：

| 信号 | 判定 | 风险 |
| --- | --- | --- |
| 用户点了「Help me with this」/ 点赞 | 正样本 r=1 | 直接 |
| 点踩 / 直接关掉弹窗 | 负样本 r=0 | 直接 |
| **他沉默、但后来自己重复同一操作 / 卡住 / 去开了 ChatGPT** | **回溯判定为「之前的漏报」** | 推断，非确认 |

第三档是整个方法能走出「越学越不敢说话」退化解的关键。提示词（附录 B.3）写得很克制：
「后来去开 ChatGPT 是**曾经存在机会**的证据，但**不能**把每次 AI 工具使用都算漏报；必须能证明这是可复用的高价值需求，
且**在触发时刻就已经可推断**」；并明确「**永远不要仅凭沉默推断用户偏好**」。

拿到 `r_t` 后，用同一个本地模型对错误样本做 self-reflection，产出修正后的 `o'_t`，得到数据集
`D = {(s_t, h_{t-1}, o'_t)}`，再走两条低成本路径之一：

- **Coco-PE（提示词演化）**：照 ACE 的 generate→reflect→curate，维护一份 bullet 形式的规则记忆。
  上限 **50 条**，超了按效用淘汰；每批 8 例、至多 8 张截图；curator 每批至多 8 个 add/update/delete 操作。
  **产物是自然语言，人能读能改**——真机研究里还专门加了一步 "Final Organization Prompt" 把它整理成分节的
  `when_to_support / when_to_stay_silent / how_to_support / general`，就是为了让用户能审阅。
- **Coco-LoRA**：LLaMAFactory，rank 32 / α 64 / dropout 0，冻结视觉编码器，全线性层（MoE 含 expert + router），
  lr 1e-5（Qwen）/ 5e-5（Nemotron），1 epoch。每个画像一份独立 adapter。

**两者谁更好取决于底模**：Qwen 两个尺寸上 PE 更强（0.483 vs 0.455；0.433 vs 0.314），Nemotron 上 LoRA 更强（0.349 vs 0.321）。
不是「PE 全面优于 LoRA」，是「能改提示词就别动权重」。

### 2.4 本地部署：两个真正省算力的设计

- **变化感知帧筛选**：把键鼠动作对齐到截图；保留首尾帧，中间帧只有与**最近保留帧**的 RGB MSE > τ(8000) 才留；
  被丢掉的帧上的动作**顺延记到下一张**保留帧（保住交互语义）。效果：
  KV cache 命中率 27.1%→45.2%（RTX 5090）/ 26.7%→45.2%（DGX Spark），TTFT 提升 >1.7×。
- **观察优先调度**：观察与用户可见推理是前台；轻量修订任务在**用户闲置 1 分钟**后才有资格跑，
  完整适配等到更长闲置或用户主动关掉观察的「睡眠模式」；适配是**有界、可 checkpoint、低优先级、随时被抢占**的，
  被抢占后从最近 checkpoint 续跑。顺带的好处是观察请求共享稳定前缀，KV 常驻不被适配请求冲掉。

真机延迟（含累积上下文 + 学到的偏好）：RTX 5090 + Qwen-3.5-9B → TTFT 1.22s / 端到端 2.84s / KV 命中 29.23%；
DGX Spark + Qwen-3.5-35B-A3B-FP8 → TTFT 2.83s / 端到端 7.52s / KV 命中 27.92%。
**对齐的是「多秒窗口」，不是「每一次键鼠」——这是设计决策，不是性能妥协。**

### 2.5 交互设计（比数字更值得抄的部分）

- **渐进披露**：先给一个小弹窗，只说「这儿有个机会」+ 一个「Help me with this」按钮，**全文不展开**；
  用户不点就等于一次负反馈；不交互会自动消失。
- **常驻形态是头像而非窗口**：可移动、可隐藏、隐藏时降级为角落通知，不占工作区。
- **三种主动入口 + 三种被动入口**：点头像 / ⌘⇧Space 带截图 / "Hey Coco" 语音；主动侧只有一个比特。
- **偏好页可审阅**：能看到学到什么、支撑它的例子、改完要**经过用户批准才生效**，并记录最近一次更新时间。
  （真机研究期间**故意关掉编辑**，好让评估只反映自演化结果——这个细节说明他们自己也知道两者会打架。）

### 2.6 实验中最该被记住的两条

1. **适配后误报率是上升的**：Vanilla 的 FA 仅 0.0359–0.0857，因为几乎不开口（recall 0.08–0.19）；
   Coco 适配后 FA 升到 0.123–0.249。论文写得诚实：这是从「近乎沉默」转向「主动介入」的必然代价。
   **评价主动智能体不能只看 F1，要看它把沉默当不当安全区。**
2. **Coco-PE 打赢了 Oracle Persona**：Qwen 上 0.4832 vs 0.3932、0.4334 vs 0.2713。
   合成数据时用的那份「标准画像」是上限假设，而真实反馈学出来的规则更好——
   说明「从隐式反馈学」不是拿不到标注时的补救，它本身可以强于事先写好的画像。

真机一周（10 人，RTX 5090 跑 Qwen-3.5-9B + Coco-PE）：macro F1 proxy **0.199 → 0.515**；
学到的边界逐步细化：Day2「看到 TODO 就能帮，技术输出要闭嘴」→ Day5「正在填 TODO 时帮，滚动通读全文时别打扰」
→ Day7「补生成空白时欢迎，整合已核实内容时自己来」。**偏好不是「帮我处理文档」，而是「取决于正在做的是哪一类工作」。**

---

## 3. 值得 diva 借的（按「不借会不会出事」排序，本轮不动手）

### P0 · 结构同源，且已被实验证明有效

1. **观察者必须产出结构化 observation，不能只输出决策比特**。
   `Coco(Decision Only)` 变体 F1：0.4832→0.3045（9B）、0.4334→0.1993（35B）、0.3211→0.2529（Nemotron）。
   「让观察者顺带写点东西」不是日志需求，是**判断质量的正则化**。
   → 与我们的既有决定（频道只注入世界上下文、是否行动交给心流决策）同构；差别只在于我们目前少了
   「让决策者先把自己的观察写下来」这一步。

2. **沉默不是安全的**。只吃显式点赞/点踩必然退化成「少开口、少挨骂」。
   他们用「事后重复操作 / 卡住 / 转去别的 AI」作为**漏报**的回溯信号——这正是我们「不靠签到、不靠愧疚留人」
   那条原则在算法层面的镜像：**不惩罚沉默，但也不奖励沉默**。

### P1 · 兼容我们的记忆卡 / 规则审阅路线

3. **可读的 bullet 规则优先于不可读的 adapter**。Coco-PE 产物是 ≤50 条自然语言规则，可分节、可审阅、可回滚；
   LoRA 那套在轻薄本上基本不可行（需要单卡常驻 + 训练引擎 CTI）。这与我们记忆卡的「模型只能提议、人批准」
   是同一套权力结构。

4. **命题必须能追溯到 observation**。二部图的核心不是图，是**「每条结论都挂着证据 id」**——
   这正是我们 `memory_fact` / 记忆卡要注意的：命题与证据分离，改一条命题知道该动哪些证据。

5. **confidence / decay 两个自评字段**。低成本的「这条推断有多硬、能活多久」，比只存一句话更抗漂移。

### P2 · 部署与成本，暂时只做记录

6. **帧筛选用 MSE 阈值而非「有变化就全留」**，且**动作顺延不丢**。若将来做桌面观察，这是省 token 的第一刀。
7. **适配只能在用户闲置时做，且有界可抢占**。任何时候不得让「学习」挤掉「观察」。
8. **别把「连续适应」当纯收益**：会固化偶然习惯（附录 A 自陈）；需要 inspect / edit / forget / reset 四个动作。

### 明确不该抄的

- **不要在只有云端模型的情况下照搬这套**：Observer 的价值一部分来自「本地」，云端观察者会把隐私风险
  从「有界」推到「无界」，而论文的隐私论证恰恰建立在「原始画面不出本机」之上。
- **不要把 F1 当唯一指标**：误报率上升是他们主动选择的方向，配套的是渐进披露（少打扰）而非「少开口」。
- **不要把 LongMemEval 那列当反面证据**：它是记忆模块的**适用边界**，不是缺陷。

---

## 4. 与本仓其它研究的关系

| 已有文档 | 关系 |
| --- | --- |
| [`surfcore-purpose-mechanism.md`](surfcore-purpose-mechanism.md)（自主性） | Coco 是「自主性放在何时出手、不放在做什么」的极端分工样本；我们那条「频道注入上下文、行动交给心流」与它是同一分界，但 Coco 给出了该分界**为什么有效**的量化证据（§3-1） |
| [`personal-assistant-loop.md`](personal-assistant-loop.md) / [`personal-assistant-loop-v2.md`](personal-assistant-loop-v2.md) | 对应「谁来决定要不要说话」这一环；Coco 的隐式反馈三档可直接映射到我们的事件面 |
| [`agent-memory-wiring-and-representations.md`](agent-memory-wiring-and-representations.md) | 二部图的「命题←证据」边可与 MemPalace / `memory_fact` 的 subject-predicate-object + 有效期对照 |
| [`diva-daily-ui/`](diva-daily-ui/)、[`companion-mode-and-fish-tone.md`](companion-mode-and-fish-tone.md) | 渐进披露（先说有机会、点了才展开）与我们的 UI 打扰预算直接相关 |

---

## 5. 未验证 / 不确定

- **未复现任何实验**。本文所有数字来自论文与项目页，**未在本机跑过** OSWorld-Persona、未下载模型、未编译 CTI。
- **导读说的「开源了数据构建流程和桌面端代码」为真**，但两仓用途不同：
  `NVlabs/deep-personalization` 是研究方法（含 benchmark 构建），`collaborative-agents/coco` 是桌面产品集成（Apache-2.0）。
  后者 README 写着支持 macOS / Windows 安装包，但**本地模型部署只列 Linux + NVIDIA 驱动 580+ + Container Toolkit**
  （RTX 5090 / RTX PRO 6000 / DGX Spark）——用托管模型不受此限。
- **3,259 vs 3,279 的标注数不一致未查明原因**（论文 §5.1 vs 项目页），引用时按论文数并注明。
- **「爆火」无法验证**；arXiv 的引用与下载数据我没有查。
- 论文的 AI Use Statement 自陈「用 LLM 辅助代码与数据标注，并**用 Coco 本身辅助撰写论文**」——这点罕见且诚实，
  但也意味着论文的某些措辞可能经过他们自己的 agent 润色，引用具体措辞时注意。

---

## 6. 参考

- 论文：[arXiv:2611.13457](https://arxiv.org/abs/2611.13457)（v1，2026-11-10）｜ [HTML 全文](https://arxiv.org/html/2611.13457v1)（提示词集中在附录 B，真要实现时直接看这里）
- 项目页：[nvlabs.github.io/deep-personalization](https://nvlabs.github.io/deep-personalization/)
- 代码：[NVlabs/deep-personalization](https://github.com/NVlabs/deep-personalization)、[collaborative-agents/coco](https://github.com/collaborative-agents/coco)、引擎 [mit-han-lab/cti-engine](https://github.com/mit-han-lab/cti-engine)
- 数据：[HuggingFace collaborative-agents](https://huggingface.co/collaborative-agents)（OSWorld-Persona）
- 上游记忆组件：[GeneralUserModels/gum](https://github.com/GeneralUserModels/gum)
