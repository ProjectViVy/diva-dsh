# 验证 v0.0.1（设计稿）

本轮无代码，验证方式：**每条结论都能在仓库里找到对应代码行**。

## 一、surfcore 体量（决策依据）

```
$ git -C plugins/surfcore ls-tree -r --name-only upstream/dev | wc -l
452
$ git -C plugins/surfcore ls-tree -r --name-only HEAD | wc -l
817
$ git archive upstream/dev | tar -xO | wc -l
309984
$ git archive HEAD | tar -xO | wc -l
217352
```

`kernel/` 22,326 行 / 205 文件；其中我们要的四个子系统：
`purpose` 305、`attention` 252、`closure` 100、`conversation` 293。

## 二、许可证时间线

```
$ git -C plugins/surfcore log -1 --format='%ci' e0c591e
2026-12-01 05:44:48 +0800
$ git -C plugins/surfcore show e0c591e:LICENSE | head -1
MIT License
$ git -C plugins/surfcore show 6a1e87e:LICENSE | head -1
SurfCore 非商业使用许可证
$ git -C plugins/surfcore merge-base --is-ancestor e0c591e upstream/dev && echo "是 dev 祖先"
是 dev 祖先
```

四个目标模块在 `e0c591e` 与 `upstream/dev` 之间：
`purpose/index.js`、`attention/index.js`、`closure/index.js`、`conversation/index.js` —— **全部「完全相同」**。
附属 `purpose/clock.js`、`purpose/materials.js`、`attention/turn-guard.js`、`conversation/summary.js`、
`senses/schema.js`、`senses/errors.js` —— 同样完全相同。合计 **10 文件 / 902 行**。

MIT 正文 21 行与 `plugins/memory` 所用的 v0.8.6 LICENSE 逐字相同（差异仅为 CRLF）。

```
$ git -C plugins/surfcore branch -r --contains e0c591e
  upstream/dev
  upstream/pre-release
```
→ **不在我们自己的 remote 上**，落地时必须 vendor。

## 三、上游 dev 在做同一件事

```
$ git -C plugins/surfcore show upstream/dev:kernel/purpose/index.js | head -8
/**
 * 目的机制：她自己想说点什么
 * ============================================================================
 * 移植自旧的 purpose-engine.js（2,303 行），保留它的**四个核心思想**，
 * 去掉所有渠道相关内容（旧文件里有按渠道分支的判断）。
```

## 四、三处替模型做判断的代码

| 结论 | 位置 | 证据 |
| --- | --- | --- |
| 随机骰子 | `bridge.js:13505-13516` | `skipProb` 默认 0.3，`Math.random() < skipProb` → `silentContext`，`continue`，模型未见 |
| 正则判定 | `bridge.js:12392-12406` | `isDirectedAtAi` 五条正则 |
| 关键词表 | `bridge.js:981` | `mustReplyKeywords: ['deepseek','小鲸鱼','大肥鱼','鲸鱼','d指导','在吗']` |

## 五、actmem 短期卡为什么不覆盖 `did`

| 结论 | 位置 | 证据 |
| --- | --- | --- |
| 跳过同会话 | `temp.mjs:265` | `if (entry.sessionId === sessionId) continue` |
| 只认 user 来源 | `index.mjs:491` | `if (event.data?.source?.kind !== 'user') return` |
| 只收问答对 | `history.mjs:47-67` | `recentExchanges` 配对 user/assistant |

## 六、DSH 没有插件可用的 hook 系统

```
$ grep -rn "hook" packages/core/agent/src/runtime-types.ts
（无）
```

`packages/experimental/{hook-protocol,hooks-claude-code,hooks-codex}` 是 Claude Code / Codex 兼容层，
事件为 `PreToolUse` / `Stop` / `SessionStart` 等 agent 内部时刻；`AgentCancelCause` 的
`kind: 'hook'` 是取消原因。等价物：

- `agent.send(message, 'next-turn', true)` —— 投递并唤醒（`agent-loop/src/agent.ts:171-178`，排队非抢占）
- `ctx.sessionController.prompt({ sessionId, mode: 'queue', content })` —— surfcore 生物钟在用
  （`scheduler.js:593`）

## 七、世界抽象：上游已有，且分法正确

`kernel/senses/schema.js`（47 行）：

- `kind ∈ ['vision','hearing']` —— **感官通道**，不是来源
- `mediaIds` 1..4（vision）/ 1（hearing）
- `frames` 毫秒时间戳，严格递增
- `state ∈ ['queued','running','done','failed','unknown']`，`memoryState` 含 `unknown`
- `fingerprint = sha256(规范化 input)`

`unknown` 与 egress 账本的 `['attempting','uncertain','sent']` 是同一思想：承认「我不知道成没成」。

## 八、决策模型现状

```
$ ls plugins/capability-hub/src/adapters/
dashscope-asr.mjs  dashscope-tts.mjs
$ grep -n "decision" plugins/capability-hub/src/http.mjs
（无）
```

`decision` 只有**声明**（`capabilities.mjs:10` 的 `CAPABILITIES` 数组含 `decision`，
`capabilities.mjs:47` 的 `CAPABILITY_SPECS.decision` 默认 `decision-model-preview`），
无 adapter、无 `/decision` 路由、无调用方。→ 首版实际走降级路径。

## 九、LLM 无结构化输出通道

`packages/llm/llm/src/types.ts:564-606` 的 `GenerateOptions` 全部字段：
`provider / model / reasoningEffort / messages / system / tools / toolHistory / temperature /
maxTokens / stop / signal / sessionId / purpose`。

**没有 jsonSchema / responseFormat。** → 解析容错是唯一防线。

## 十、文档落地

```
$ ls docs/heartflow/
README.md  design.md  surfchannel.md  讨论稿-架构设计.md  讨论稿-DivaDSH实施方案.md
```

原始两份讨论稿字节数未变（8439 / 9750），仅复制未修改。

## 未验证

- 真实 LLM 的决策 JSON 合法率（未测，属下一步）
- 世界池在真实摄像头/MC 源下的表现（无源）
- 独立 session 投递在真机的可见性（未实现）
