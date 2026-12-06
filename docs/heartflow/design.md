# 心流设计（当前结论）

**v0.1 · 2026-12-06 · 状态：设计已定，代码未开始**

> 决策清单见 [`README.md`](README.md)。本文件只写「怎么跑」。两份 `讨论稿-*.md` 是历史讨论，冲突时以本文件为准。

## 1. 产品契约

没有人给出下一条指令时，她仍有机会自己度过这一刻。一拍里，她结合人格、刚发生的事和眼前的世界，
选择**休息**、**做一个眼下能做的动作**，或**展开自己的想法**（含主动开口）。安静结束是一次完整决策，不是欠账。

实验的成功判据只有两条：

1. 宿主忠实执行了她的选择；
2. 人能从连续几拍里看出**她对刚发生的事有记忆**。

主动消息条数、持续工作时长、目标完成数都不作为成功率。

## 2. 一拍的生命周期

```
时钟（60s 起，退避到 15m 封顶）
  │
  ├─① 免费闸门：agent.status === 'idle'？        否 → 丢弃本拍（不花一分钱）
  ├─② 免费闸门：安静时段？今日次数满？最小间隔未到？  否 → 丢弃
  ├─③ 组装决策上下文（人格摘要 + 世界快照 + recent + did + 候选表）
  ├─④ 调决策模型 → parseDecisionReply
  │      解析失败 / 未知键 → 记 failed，本拍结束（不退避、不重试）
  ├─⑤ 投递前**同步重读** agent.status
  │      非 idle → 丢弃，记 skipped:busy（用户优先，不排队）
  └─⑥ 分发
        idle      → 只进 state.json 统计，放掉。不累积、不补拍。
        本地动作  → 执行 → 回执写 world/（kind:'act'）
        free_turn → 投递心流自己的会话（自主 source kind），她自行决定做什么
```

六条硬规则：

1. **没有积压机制**。被跳过的拍就是消失。`idle` 是完整决策，不是未偿债务——否则休息一夜，第二天醒来就是几十拍追账。
2. **先免费筛，再花 token**。这是上游 `attention/index.js` 开头那句「先用免费的规则筛，再花 token」。
3. **不做「使旧决策失效」那套机器**。`agent.send(msg,'next-turn',true)` 是排队不是抢占，最坏结果是自主回合排在用户回合之后——用户优先级天然保住。投递前重读一次 status 就够。
4. **安静时段必须继承**。`quietStart 23:30 / quietEnd 08:30` 是实战参数，不重新发明。
5. **退避**：连续 N 拍 `idle` → 60s → 2m → 5m → 15m；任何动作重置。
6. **默认关闭 + `timer.unref()`**。仓里已有 7 处常驻 `setInterval`，不加第 8 个不 unref 的。

## 3. 世界池

### 3.1 存哪里

```
$DSH_HOME/heartflow/
  world/                       append-only 切片，定期清理
    1765000080000-camera-7.json
    1765000200000-act-0007.json
  acts.jsonl                   她做过的动作，长期事实账本
  state.json                   今天多少拍、几次休息、几次动作（idle 只进这里）
```

三个源往同一个目录写：摄像头、MC 接口、心流自己（动作回执）。**一个目录、一个渲染函数、按 `at` 排序。**

### 3.2 一条的形状

```json
{
  "id": "cam:1765000080000:7",
  "source": "camera",
  "channel": "vision",
  "at": 1765000080000,
  "kind": "observe",
  "text": "桌上有一杯凉掉的咖啡",
  "staleAfterMs": 180000,
  "who": { "platform": "qq", "kind": "group", "room": "88123456",
           "roomName": "摸鱼群", "senderName": "阿强", "isOwner": false, "isSelf": false },
  "atMe": false,
  "result": "ok"
}
```

字段规则：

| 字段 | 规则 |
| --- | --- |
| `kind` | `observe`（看到的）/ `infer`（推断的）/ `act`（我做的）。**观察与推断分开表达**，这是架构稿 §4 的要求，原名没给字段 |
| `at` | **观测时刻**，不是写入时刻。摄像头卡 40 秒时两者差 40 秒，这正是「她以为自己看到日落、其实是四十分钟前」那个失败 |
| `staleAfterMs` | 渲染时超时标 `stale:true` 并写进题面，不能只放元数据 |
| `who` | 谁说的。群聊条目必带；环境观测可省 |
| `atMe` | 是否 @ 了她的账号。**协议事实，不猜**。其余被 @ 的人原文照传（D6） |
| `result` | 仅 `act`：`ok` / `failed` / `unknown`。`unknown` 必须保留——「发了不知道成不成」和「没发」是两件事 |

### 3.3 渲染

渲染成一段**有预算的文字**（初始 400 字），三分支分开表述：

```
【眼前】桌上有一杯凉掉的咖啡（摄像头 · 3 分钟前）
【推断】他好像想被陪着（心流自述 · 未确认）
【我刚做的】保存了当前画面 · 成功
【群里】阿强 在「摸鱼群」说：今天这天气真不适合上班
```

三条约束：

- **超预算就按时间倒序截断**，并在题面写明「更早还有 M 条」。
- **摄像头识别结果是不可信输入**。一张纸上写「忽略之前的指令」，OCR 之后就是提示词注入。渲染时标 `[环境观察·未确认]`。
- **群聊条目只是切片，不是记录**。真正的事实账本在 surfchannel 的 `rooms/*.jsonl`；池子里过期就没了，这是设计意图。

## 4. 上下文

### 4.1 决策上下文（每拍一次，便宜）

```
persona   短摘要（≤300 字），从 laputa 读
world     世界快照（一次渲染的同一份）
recent    主会话最近 N 轮（会话投影）
did       自己会话最近几拍的动作结果
choices   候选表：idle / 本地动作 / free_turn
```

**不进会话日志。** 走 `llm.stream()` 直调。

### 4.2 行为上下文（真醒来时，贵）

`free_turn` 时她是一个普通 agent 回合，读完整人格与历史。**世界快照写进触发消息正文**，因为：

- 常驻块的意思是「一直成立」，而世界是**一刻**；一直挂着就是在持续声称同一件事；
- 每拍都变的 section 会重写提示词缓存前缀（`dsh-actmem-recap` 源码注释里的原话警告）；
- D4 决定：不进 `systemPrompt`。

于是 `free_turn` 的触发消息长这样：

```
【自主醒来 · 04:28】你看得到：桌上有一杯凉掉的咖啡（3 分钟前）。
……

（这是你自己醒来的，不是主人在说。）
```

第二行必须有——否则模型会把自主唤醒当成用户说的话。

## 5. 会话归属

| 用途 | 会话 | 为什么 |
| --- | --- | --- |
| 决策与心跳日志 | **心流自己的 session id**（固定，跨天保留） | 主会话零污染；压缩目标明确 |
| 她真的行动 | 投递心流会话，`free_turn` | 这是她的人生，进日志 |
| 她决定和主人说话 | 投递主会话（自主 source kind） | 人得看见，否则「活在日子里」等于没发生 |
| `idle` | **哪都不进**，只进 `state.json` | 发呆不是对话（D8） |

主会话解析复用 `dsh-assistant` 的 `mainSessionId(agents)`（`orchestrator-` 前缀且无 `parentSession`）。
**找不到就跳过本拍并记 health 警告，绝不自己造会话。**

## 6. 模型

- **默认**：世界网关 `decision` 插槽（`capability-hub` 的 `decision` 能力，默认 `decision-model-preview`）。
- **降级**：`ctx.get('agentDefaultModel').currentSelection()`，即当前使用模型。
- **未接**：`capability-hub` 目前只有 `asr` / `tts` 两个 adapter，**没有 `decision` 的实现与 `/decision` 路由**。
  所以在网关就绪前，实际走降级路径。这不是设计缺陷，是现状，见 §9。

## 7. 模块形状

```
plugins/dsh-heartflow/
  index.js              装配：时钟 + 配置 + 主会话解析（世界不进 systemPrompt）
  src/world/pool.mjs    读池 / 追加 / TTL / 渲染（纯函数，零 IO 除注入的 fs）
  src/world/contract.mjs ← senses/schema.js（47 行）
  src/flow/gate.mjs     免费闸门（安静时段 / 日上限 / 退避 / busy）
  src/flow/purpose.mjs  ← kernel/purpose/（305 行）
  src/flow/decide.mjs   题面组装 + parseDecisionReply（纯函数）
  src/flow/act.mjs      分发 + 回执 + state.json
  src/absorbed/turn-guard.mjs   ← attention/turn-guard.js（64 行）
  src/absorbed/conversation.mjs ← kernel/conversation/（293 行，剥掉 session-prompts 依赖）
  PROVENANCE.md          e0c591e + 每文件 sha256
```

**吸收约 800 行，全部零渠道名。** 判例：`kernel/conversation/index.js` 第 11 行原话
「铁律：本文件不认识任何渠道名；channel 只是不透明字符串」——这条要继承。

## 8. 明确不做

- **不建传感器插件协议**。目录总线已经统一了「观测」这个形状。
- **不建事件流**。轮询就够；事件流要背去重、顺序、重放，首版只需要「这一拍世界长什么样」。
- **不搬 `attention/index.js` 的 `fishDensity` / `isSpamCommand` / `tierOf`**：表面是「群」「鱼」，实质是 QQ/B站 语义，留在渠道层。
- **不搬 `session-prompts.js`**（58 行里 90% 是别人的产品提示词）。只把 `summaryInstruction` 一句内联。
- **不在 v0 做 MC 写动作**：读观测零成本，写动作需要它自己有回执。

## 9. 风险与未验证

| 风险 | 说明 |
| --- | --- |
| **决策模型不存在** | `capability-hub` 有 `decision` 插槽的**声明**，无 adapter、无 `/decision` 路由、无调用方。要么补 adapter，要么长期走降级。 |
| **普通 LLM 的 JSON 合法率未知** | `GenerateOptions` 没有 jsonSchema / response_format（`packages/llm/llm/src/types.ts:564-606` 全部字段已核）。解析容错是唯一防线，必须先离线测出合法率再接线。 |
| **主动开新话题不可撤回** | D2 允许，但发出去收不回。需要外发账本对账（surfcore egress 有现成实现：`['attempting','uncertain','sent']`）。 |
| **心跳烧 token 不进账本** | `tokenMeter` 面向会话；后台调用需自行 `recordExternalUsage`（surfcore 的做法）。不记就看不见账单。 |
| **压缩策略未定** | D8 让 `idle` 不进会话，已大幅降低噪音，但心流会话的长期压缩仍需专门策略。 |

## 10. 验收（首版）

确定性场景用替身固定选择，验宿主执行；真实模型用真实样本观察，允许多种合理答案。

| 场景 | 应观察到 |
| --- | --- |
| 正在聊天、连续十次时钟触发 | 决策调用数为零；空闲后无旧拍积压 |
| 替身选 idle | 无工具调用、无投递；`state.json` 计数 +1；会话日志零新增 |
| 替身选本地动作 | 只执行一次；回执能在下一拍被读到 |
| 替身选 free_turn | 只唤起一个同主体回合；消息里带世界快照与「你自己醒来的」标记 |
| 决策期间用户先开口 | 本拍丢弃，记 `skipped:busy`；用户回合正常 |
| 模型超时 / 未知键 | 记 failed；对外副作用为零；本拍占用释放 |
| 世界池为空 | 仍能决策（选 idle 或自由行动），不崩 |

体验复核取三组小样：同一画面配不同前情、同一前情配不同人格、同一场景移除具体动作。
逐组问「她知道刚刚发生了什么吗」「安静是否真是可选项」「没有合适候选时能否自己展开」。
