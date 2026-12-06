# v0.0.1 心流设计定稿：把 surfcore 的自主机制吸收进 diva

- 状态：**设计完成，代码未开始**（本轮无代码交付）
- 范围：`docs/heartflow/`（新建）、`TODOLIST.md`
- 输入：主人 2026-12-05 的两份讨论稿（架构设计 / DivaDSH 实施方案）+ 2026-12-06 一整天的讨论
- 验证：无代码，验证方式是「每条结论都能在仓库里找到对应代码行」，见 `verification.md`
- 回滚：删除 `docs/heartflow/` 即回到讨论稿状态

## 起点

主人给了两份讨论稿，问「看一下这个」。讨论从「心流怎么做」一路走到「surfcore 怎么拆」，
最后落到一个结论：**surfcore 降级为纯渠道层，自主机制吸收进 diva**。

## 为什么不用 surfcore 了

不是上游跑路——查证后上游 `dev` 分支正在做**同一件事**：

- `kernel/purpose/index.js` 开头原文：「移植自旧的 purpose-engine.js（2,303 行），保留它的四个核心思想，去掉所有渠道相关内容」
- 四个核心思想与我们独立读代码得出的完全一致：驱动向量、目标假设、观察账本、闭环反馈

但**不采纳**，因为体量：

| | 文件数 | 行数 |
| --- | --- | --- |
| 本地 HEAD（v0.8.9 + 我们的 fork） | 817 | 217,352 |
| upstream/dev | 452 | **309,984** |
| 其中 `kernel/` 一个目录 | 205 | 22,326 |
| 其中我们真正需要的 | — | **约 800** |

文件数减半、行数涨 42%，因为它是完整重写：旧文件删了，新的按 21 个子系统重组。为 800 行接 22,326 行的 kernel
（连带 store/identity/budget/audit/expression 全套）就是「臃肿」的确切含义。

## 许可证：不需要靠口头许可

上游 `dev` 的 LICENSE 是「SurfCore 非商业使用许可证」，但历史里有一份 **MIT 快照**：

| 提交 | 时间 | LICENSE | kernel 文件数 |
| --- | --- | --- | --- |
| `af0ded7` 新架构硬切 | 11-12 | MIT | 113 |
| `e0c591e` clean 0.8.10-pre-release.1 | 12-01 05:44 | **MIT** | 205 |
| `6a1e87e` Clarify noncommercial | 12-01 06:27 | 非商业 | 205 |

`e0c591e` 是 `dev` 的祖先（`git merge-base --is-ancestor` 已验证）。MIT 不可撤销，且四个目标模块在
`e0c591e` 与 `dev` 之间**逐字节相同**——从哪个取，拿到的东西一样。

先例：`plugins/memory` 就是按 MIT 从 v0.8.6 移植的，LICENSE 与 `e0c591e` 的 MIT 正文逐字相同
（差异仅 CRLF 与后面的第三方合规附录）。

**风险**：`e0c591e` 不在我们自己的 remote 上（`git branch -r --contains` 只返回 `upstream/dev`、
`upstream/pre-release`），上游已把 `main` 清空成 0 文件。所以要**落地时 vendor 下来**，附
`PROVENANCE.md` 记 `e0c591e` + 每文件 sha256，不长期引用上游。

## 本轮产出的文档

| 文件 | 内容 |
| --- | --- |
| `README.md` | 目录 + 13 条已定决策（D1–D13） |
| `design.md` | 一拍生命周期、世界池契约、上下文、会话归属、模型、模块形状、风险、验收 |
| `surfchannel.md` | 渠道层边界（只写职责不写实现）、必须删的三处判断、两级闸门、落盘格式、外发回执 |
| `讨论稿-架构设计.md` / `讨论稿-DivaDSH实施方案.md` | 原始稿归档只读 |

## 讨论中改变的判断

诚实记录，因为改了的地方才是讨论的价值：

1. **「上游跑路」→ 错**。上游在做同一件事，问题只是臃肿。
2. **「世界接入缺一个能表达非文本观测的契约」→ 部分错**。上游 `kernel/senses/schema.js` 有，47 行，
   而且 `kind ∈ ['vision','hearing']` 把**感官通道**与**来源**正确分开了（摄像头是 vision 的一个采集端）。
3. **「要一个 `did` 字段」→ 被主人用短期记忆卡质疑**。查证后：actmem 短期卡主动跳过同会话
   （`temp.mjs:265`）、只认 `source.kind === 'user'`（`index.mjs:491`）、只收问答对
   （`history.mjs:47-67`）——所以是需要的，但**收敛为世界池里的 `kind:'act'`**，不另建合并函数。
4. **「闭包/会话模块渗了渠道身份」→ 误判**。`conversation/index.js` 的 25 处 `channel` 是**不透明字符串**，
   源码原话「铁律：本文件不认识任何渠道名」。按 grep 计数判断是错的。
5. **「骰子只有一颗」→ 有三处**。`skipProbability`（默认 30% 吞消息，模型从没见过）、
   `isDirectedAtAi`（五条正则）、`mustReplyKeywords`（硬编码词表）。
6. **「DSH 有 hooks 可以回提醒」→ 没有**。全仓无插件可订阅的 hook 系统；`hook-protocol` /
   `hooks-claude-code` 是 Claude Code 兼容层（跑别人的 `hooks.json`，事件在 agent 内部）；
   `AgentCancelCause` 的 `kind:'hook'` 是取消原因。等价物是 `agent.send(msg,'next-turn',true)`
   与 `ctx.sessionController.prompt()`。

## 下一步

1. 三个纯函数 + 单测：`pool.mjs`、`parseDecisionReply`、surfchannel 的标注函数。
   零依赖、能离线验证、不需要重启 3082。
2. 离线测「普通 LLM 的决策 JSON 合法率」——`GenerateOptions` 无 jsonSchema 通道，
   合法率是所有接线工作的前提。
3. 接线（时钟 + 闸门 + 分发），默认关闭。

**未做**：任何代码。surfchannel 按 D12 不动。
