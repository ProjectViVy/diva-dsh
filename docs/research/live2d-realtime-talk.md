# 让她在我说话时动起来：实时口型管线的可行性调研

- 问题：agent 输出文本（未来还有 TTS 音频）时，Live2D 角色能否**实时**跟着动？
- 范围：只调研可行性与路线，不动功能代码。
- 结论：**可行，而且不需要反解任何协议——用进程内事件就够了。**

---

## 1. 三行结论

1. DSH 进程内有逐块的助手输出事件，带**逐字文本增量**：`ctx.on('agent/assistant-stream', …)` → `frame.type === 'chunk'` → `chunk.type === 'text-delta'`。
2. 我们那个 `dsh-live2d` 插件**本来就在这个进程里**，手里已经有 `ctx` 和舞台的 HTTP 客户端——订阅一下就能把吐字实时推给舞台。
3. 真正要新建的不是传输，而是舞台侧的**「持续状态」通道**（现在的 `/api/perform` 是排队播整段计划，语义不对）。

---

## 2. 三条路线，为什么选第一条

| 路线 | 能不能拿到「当前这条会话」的逐字输出 | 工作量 | 判定 |
| --- | --- | --- | --- |
| **A. 进程内插件订阅 Cordis 事件** | 能，事件就在本进程里 | 小：订阅 + 限流 + 舞台加一个通道 | **选它** |
| B. 外部连 `/api/remote.mux` WebSocket | 能，但要走 `$events` 这个内部转发流 | 大：要复刻鉴权与 Typert Remote 订阅协议 | 备选 |
| C. `dsh --profile acp` | **不能** | — | 排除 |

关于 C 要特别说清，因为它长得最像「标准方案」：ACP 是**服务端模式**（"Serve automation clients over Agent Client Protocol stdio"），一个外部自动化客户端连上来**驱动一条新会话**。它不能用来旁观一条已经跑着的会话。我们要的是后者，所以它不适用。

---

## 3. 证据

### 3.1 事件存在，且是逐块的

`packages/core/agent/src/runtime-types.ts:128` 起：

```ts
export type AssistantStreamFrame =
  | { type: 'start';  attemptId; revision; turn; step }
  | { type: 'chunk';  attemptId; revision; index; time; chunk: StreamChunk }
  | { type: 'end';    attemptId; revision; index; outcome }
```

`packages/llm/llm/src/types.ts:470` 起，`StreamChunk` 里就有文本：

```ts
| { type: 'text-delta';      index: number; text: string }
| { type: 'reasoning-delta'; index: number; text: string }   // 思考过程，单独一类
| { type: 'tool-call-delta'; index: number; id; name?; argumentsDelta: string }
```

所以「我正在吐第 N 个字」这件事是可观测的，粒度是 token 级。

### 3.2 消费方式就是一行 `ctx.on`

`packages/api/session-controller/src/history.ts:54`：

```ts
ctx.on('agent/assistant-stream', ({ agent, frame }) => {
  let stream = this.assistantStreams.get(agent.session.id)   // ← 会话身份从这里拿
  …
}, { global: true })                                          // ← 必须 global，否则收不到别的会话
```

两个关键点：
- **会话身份**是 `agent.session.id`，可以做「只动舞台绑定那条会话」。
- 回调是同步的、在进程内，**没有网络往返**——这是实时性的来源。

### 3.3 我们已经有落点

- 插件：`plugins/dsh-live2d/src/index.mjs`，`export const inject = ['tools']`，`apply(ctx)` 里已有 `ctx`。
- 舞台客户端：`plugins/dsh-live2d/src/stage-client.mjs`（带 token、连 `127.0.0.1:5462`）。
- 舞台服务端：`stage-app/server.mjs`，已有 `/api/perform`（排队编译整段计划）、`/api/pending`（长轮询 `wait=25000`，新任务**立刻**返回）、`/api/state`、`/api/stop`、`/api/kill`。
- 引擎：`stage-app/stage/motion-engine.mjs` 的 `MotionEngine.play()` 是**替换**语义，`tick()` 每帧采样轨迹。
- `talk` 动作种类已存在但很粗：`performance-compiler.mjs:463` 用 `0.15 + 0.48·|sin(k·2.31)|` 在 8Hz 上造伪随机包络，和实际说的话无关。

---

## 4. 推荐架构

```
我生成文字
  └─ Cordis: agent/assistant-stream (chunk: text-delta)     ← 进程内，无延迟
       └─ dsh-live2d 插件：过滤会话 → 合并窗口(~50ms) → 音节切分
            └─ POST /api/talk  { op: start|text|end, text }  ← 本机 HTTP，新增轻通道
                 └─ 舞台：talk 状态机（持续层，不是一次性动画）
                      └─ 每帧写入 ParamMouthOpenY + 头身微动
```

要点：

1. **talk 是状态，不是动作**。`start` 打开，`text` 增量推进，`end` 收尾回落。这和现在「生成一条 20 秒的固定轨迹然后播完」是两种东西。
2. **口型按音节推进，不按墙钟**。每收到一个汉字/音节就推进一次开合相位；字停了嘴就停——这样即使我的输出速度在变，嘴也不会空转。
3. **思考增量单独处理**（`reasoning-delta`）：可以驱动「若有所思」的轻动作，或者干脆不理。别把思考当成说话，否则角色会一直动个不停。
4. **工具调用增量（`tool-call-delta`）不该让嘴动**。只有 `text-delta` 才算「在说话」。

---

## 5. 要新建的东西（清单）

| 项 | 位置 | 说明 |
| --- | --- | --- |
| 实时通道 `/api/talk` | `stage-app/server.mjs` | 不进队列、不编译整段计划；`start/text/end` 三个 op，幂等 |
| talk 状态机 | `stage-app/stage/` 新模块 | 持续层；每帧写口型；`end` 后 ~0.3s 回落 |
| 音节包络 | 同上，纯函数 | 汉字≈一个音节；标点收口；`？`/`！` 给重音；可单测 |
| 订阅 + 限流 | `plugins/dsh-live2d/src/` | 合并窗口 ~50ms；单次推送 ≤1 个音节的增量 |
| 会话过滤 | 同上 | 只动「舞台绑定的那条会话」，否则别的会话也会让她张嘴 |
| 参数所有权 | `stage-app/stage/stage.mjs` | 口型归 talk 层；表演/手势播放期间口型不被抢写（见上一轮的 `suppressed` 思路） |
| 引擎 `append` | `motion-engine.mjs` | 播着的时候追加点头/表情而不重置 `elapsed`（否则每次追加口型都会断） |

传输本身不用新建：`/api/pending` 是长轮询，新任务立刻到达，延迟不在网络。

---

## 6. 口型源：文字还是音频

两条都走同一个通道，区别只在「谁决定张嘴幅度」。

- **文字驱动**：按音节推相位。不需要音频，立刻可用；天花板是「看着像在说话」，不是「对得上声音」。
- **音频驱动（有 TTS 时的正解）**：舞台play这段音频，用 `AnalyserNode` 取 RMS 包络写 `ParamMouthOpenY`。这是唯一能让嘴和声音真正对齐的做法，并且顺带解决「说到一半被打断」的问题（停音频即停嘴）。

**未决**：TTS 目前在哪一环产出？
- 在浏览器/舞台侧产出 → 直接吃 RMS，最准。
- 在 QQ 桥接侧产出（语音消息）→ 舞台听不到，需要把音频也推给舞台播放+分析，否则只能退回文字驱动。
- 还没接 → 先文字驱动，把 `talk` 的口型源做成可替换的接口，将来换 RMS 不改上层。

---

## 7. 风险与坑（都是踩过的或必然踩的）

1. **频率**：token 增量可能每秒几十次，每次 HTTP 一个请求会把开销放大。必须在插件侧合并（~50ms 窗口），合并后单次只推进一个音节。
2. **多会话**：`{ global: true }` 会收到所有会话的事件。不过滤就会出现「我在别的会话里干活，舞台上的她却在动」。
3. **时序**：我生成文字时大湿还没看到消息（QQ 是整段发出）。角色会「先说话后出现字幕」。这是产品判断，不是 bug——但要知道自己在选什么。
4. **舞台不可见**：标签页切走后渲染被节流，长轮询仍会取任务。talk 状态要能「落后但不错乱」，恢复时按当前状态续上，而不是补播。
5. **Cubism 每帧还原参数**：写口型必须挂在每帧的注入点（`updateNaturalMovements` 那条），这点已经在 `stage.mjs` 与 `scan-parts` 里反复验证过。
6. **别依赖 rAF 当计时器**：之前遮罩那次已经证明，合成事件会把 rAF 和定时器一起冻住。talk 的时间推进要用真实时钟。

---

## 8. 一句话

**拦路的不是传输，是语义**：现在这条管线只会「播一整段」，而说话是「持续的、可中断的、速率在变的状态」。把 `talk` 从动作改成状态，剩下的事进程内事件都已经备好了。
