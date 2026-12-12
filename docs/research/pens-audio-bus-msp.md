# 显示面与 MSP STAGE：音频留在 DIVA，显示走 MSP（v0.2.0）

- 状态：设计探讨（**只读；未改代码/配置/profile**）
- 日期：2026-12-12 (Asia/Shanghai)
- 触发：主人 2026-12-12「发声音还是 diva，录音也是。然后显示效果完全走 MSP STAGE。但是要考虑实时问题。但是一定要实时。」
- 修订：**v0.1.2 的「PENS 音频总线」方案被本版取代**（那一版让 PENS 采集/播放音频；本版把音频终端整体归 DIVA，PENS 只做显示面）。旧版留在 `docs/logs/2026-12-pens-unified/v0.1.2-audio-bus/`。
- 前置：[`pens-unified-interface.md`](pens-unified-interface.md)（PENS 单口；§12 的 E1/E2/E3）、[`pens-design.md`](pens-design.md) §8/§16、`desktop-shell/pens/apps/stage-app/README.md`、`plugins/{asr,voice,capability-hub}` 现状

---

## 0. 结论（先看这 8 条）

1. **分工更干净了**：DIVA = 音频终端（麦克风 + 扬声器 + ASR/TTS 引擎 + 大脑）；PENS = 显示面（stage 窗口 + stage 节点 + 策略）；舞台只渲染。
2. **音频不过 MSP**：MSP 只传「显示事件 + 口型时间轴」，带宽从 43KB/s 级降到 ~1KB/s 级。E3（二进制/流式分帧）**可以不做**——这是本版最大的简化。
3. **实时靠「音频时钟 + 时间轴」，不靠逐帧推流**：同一台机器、同一个系统时钟（epoch ms），不需要 ping/pong 校时；DIVA 报告输出设备延迟，舞台按 `t0 + output_latency` 预排，80–120ms 缓冲，插值渲染。
4. **口型数据用包络**（RMS，25–50Hz，每 200ms 批量发一段），viseme 以后有引擎支持再加；表情/状态/字幕是低频事件。
5. **打断归 DIVA**：麦克风和扬声器在同一个宿主里，AEC/VAD 一处解决；检测到打断 → 停 TTS → 发 `stage.stop`。
6. **最大缺口不在 PENS，在 DIVA**：今天录音在 DSH 网页里（`MediaRecorder`），发声只有预览/QQ 投递，**没有常驻的音频终端**。要补一个「DIVA 音频宿主」——这是本线真正的新增件。
7. **音频不依赖 MSP**：舞台崩了、MSP 断了，说话照常；显示掉线就闭嘴回中立，恢复后重新同步。
8. **MSP 只加一个 pattern（`msp/stage`），不加新帧类型**：显示事件全部走现有 `signal` 帧；E1（认证/授权）仍必须先于这条线落地。

---

## 1. 现状（观测）

| 项 | 事实 | 证据 |
| --- | --- | --- |
| 录音 | 在 **DSH 网页**里：`getUserMedia({audio:{echoCancellation,noiseSuppression}})` + `MediaRecorder`，重采样后发 `/dsh-asr/api/asr/transcribe` | `plugins/asr/src/client.js:47,87-97` |
| 发声 | 没有本机扬声器播放：TTS 产出的是 WAV 文件（组件面回 `{path,durationMs,cached}`）；网页预览走 `/dsh-voice/api/voice/preview` 回字节；QQ 走投递链路 | `plugins/voice/src/{internal.mjs,voice-tts.js,http.mjs}` |
| 引擎 | ASR 组件收整段 base64 WAV 或路径；TTS 整段合成；capability-hub 进程内有 `speak/transcribe`；`realtime` 只记参数，WS 管线与回声消除未实现 | `plugins/asr/src/internal.mjs`、`plugins/capability-hub/src/capabilities.mjs:62-67` |
| 舞台 | token HTTP 表演接口（perform/compile/stop/kill/state/audit/pending/receipt）；pens 快照**无麦克风/VAD/音频** | `apps/stage-app/server.mjs` |
| 舞台（新版） | `vivy-dsh/dsh-stage-app` 的 +5819 行含 VAD/WAV/麦克风；未同步进 pens | `TODOLIST.md` DV-PENS-010（记录；本机未核对源码） |
| MSP | JSON 帧，8 字段；`signal` 已是 fire-and-forget；未知帧类型被忽略；无二进制、无流 | `dsh-msp/lib/msp.js`（读码） |
| dsh-msp | 纯客户端；把节点工具投影成 `msp_<node>_<tool>`；signal 注入会话有 2000 字符文本上限 | `dsh-msp/lib/{msp,index,signals}.js`（读码） |

**关键缺口**：DIVA 今天既没有「不依赖网页的麦克风采集」，也没有「本机扬声器播放」。要落实「录音、发声都在 DIVA」，这两件必须先补——否则这条线无法成立。

---

## 2. 角色与边界

```text
                DIVA（音频终端 + 大脑）
   ┌────────────────────────────────────────────┐
   │ 音频宿主：麦克风采集 + 扬声器播放 + AEC     │
   │ ASR / TTS 引擎（现有插件）                  │
   │ 口型包络计算（从正在播放的样本算 RMS）      │
   └───────────────┬────────────────────────────┘
                   │ MSP STAGE（signal：state / perform / speech / mouth / caption / stop）
                   ▼
   ┌────────────────────────────────────────────┐
   │ PENS · stage 节点（MSP server）             │
   │  策略：谁能驱动、限速、Kill switch、审计    │
   │  桥：本地 WS（带令牌）→ 舞台页面            │
   └───────────────┬────────────────────────────┘
                   │ 本地 WS（JSON 帧 + 口型时间轴）
                   ▼
             舞台页面（纯渲染）
             渲染 / 表情动作 / 口型插值 / 字幕 / 状态
```

| 边界 | 走什么 | 为什么 |
| --- | --- | --- |
| DIVA ↔ PENS stage 节点 | **MSP**（`msp/stage` pattern；全走 `signal` 帧） | 主人指定；数字人显示是「常驻节点」，signal 的 fire-and-forget 正好适合显示帧 |
| PENS stage 节点 ↔ 舞台页面 | **PENS 本地 WS**（带令牌） | 舞台是沙箱页面，没有原始 TCP；页面不需要懂 MSP |
| agent ↔ 舞台 | PENS 的 4 工具（`act`），不直连 stage 节点 | 保持「PENS 单口」；DIVA 是本机可信对端，不是 agent |
| 音频 | **不出 DIVA** | 麦克风/扬声器/AEC 同宿主；MSP 上没有任何音频数据 |

> 一句话：**音频是 DIVA 的本机事务，显示是 MSP 的一次广播。**

---

## 3. 实时问题拆解（这是本设计的核心）

实时 = 音画同步 + 低延迟 + 不漂移。四件事分开处理：

### 3.1 时钟

- 同一台机器 → 同一个系统时钟。消息里带 `t0_epoch_ms`（Date.now()），舞台把它映射成自己的 `performance.now()`，**不需要 ping/pong 校时**。
- 舞台只需要一个映射样本：`t0_local = performance.now() + (t0_epoch_ms - Date.now())`。误差在发送延迟量级（本地 <1ms）。

### 3.2 输出延迟（最容易被忽略）

- 扬声器真正出声比「开始播放」晚一个设备缓冲：有线约 20–40ms，蓝牙 100–300ms。
- DIVA 在 `speech.begin` 里报 `output_latency_ms`（Chromium 的 `AudioContext.baseLatency + outputLatency`，或一次校准）。舞台把所有口型时间轴整体后移这个值。
- **蓝牙不补偿就一定不同步**。第一版可以「蓝牙播放时降级为低精度口型/或提示」。

### 3.3 抖动与缓冲

- 本地回环抖动 <2ms；页面渲染一帧 16.7ms。
- 舞台保留 **80–120ms** 预排缓冲：收到的口型时间轴放在缓冲里，按音频时钟取用；抖动被缓冲吸收。
- 发送端提前 **~200ms** 供料（一个 batch 200ms，下一批提前发）。

### 3.4 容差（验收指标，不是实测）

| 指标 | 目标 |
| --- | --- |
| 音画偏移（口型 vs 实际出声） | ≤ 50ms |
| 秒级抖动（口型开合叫错拍） | ≤ 20ms |
| 10s 漂移 | ≤ 30ms |
| 打断到闭嘴 | ≤ 50ms |
| 口型丢帧 | 不连续 >100ms 即回中立 |

这些是**待测指标**：本机没有任何实现，数字先立在这里，A0 测出来再调。

---

## 4. 数据流

### 4.1 说

```text
人格/agent → DIVA TTS（整段合成）
  → DIVA 音频宿主播放（扬声器）+ 同时算包络
  → MSP signal: stage.speech{begin, t0_epoch_ms, output_latency_ms, duration_ms}
  → MSP signal: stage.mouth{utterance_id, t_audio_ms, step_ms, values[]}（提前 200ms 批量）
  → MSP signal: stage.perform（表情/动作，按剧本或随机）
  → MSP signal: stage.caption（字幕：DIVA 有文本，直接发）
  → 播完：stage.speech{end} → 舞台回中立口型
```

### 4.2 听

```text
DIVA 音频宿主采集（16k/mono，20ms 块）
  → VAD → ASR（整段）→ 文本 → 大脑
  → MSP signal: stage.state{listening/thinking}
  → 识别结束：stage.state{idle}（或 speaking）
```

### 4.3 打断

```text
DIVA 音频宿主（mic+speaker 同进程）做 AEC/VAD
  → 检测到用户说话 → 立即停 TTS 播放
  → MSP signal: stage.stop{reason:"barge-in"}
  → 舞台 50ms 内闭嘴回中立 → stage.state{listening}
```

### 4.4 空闲

`stage.state{idle}` + 可选的低优先级 idle 动作（眨眼、呼吸由舞台自己做；大幅动作才走 `stage.perform`）。

---

## 5. MSP STAGE：消息形状

**不新增帧类型**，全部用现有 `signal`（fire-and-forget，无 reqid，无重传）；manifest 用 `patterns` 声明 `"msp/stage"`，`patternMetadata["msp/stage"]` 写清能力。

| 消息（path） | 方向 | payload | 频率 | 失败语义 |
| --- | --- | --- | --- | --- |
| `stage.state` | DIVA→stage | `{state:"idle"|"listening"|"thinking"|"speaking", since_epoch_ms}` | 变化时 | 丢了就保持上一个状态；`stage.status` 可补 |
| `stage.perform` | DIVA/PENS→stage | `{id, name:"expression"|"motion"|"gesture"|"look", args, duration_ms, priority}` | 按需（≤5/s） | 丢了就少一个动作，不重放 |
| `stage.speech` | DIVA→stage | `{phase:"begin"|"end", utterance_id, t0_epoch_ms?, output_latency_ms?, duration_ms?, reason?}` | 1/句 | begin 丢失 → 舞台拒收后续 mouth（可按 utterance_id 补 begin） |
| `stage.mouth` | DIVA→stage | `{utterance_id, t_audio_ms, step_ms, values:[0..1,...]}` | 5/s（200ms 批量，25–50 点） | 丢一包：插值/回中立；连续丢失 >maxLag 回中立 |
| `stage.caption` | DIVA→stage | `{utterance_id, text, final, t_audio_ms?}` | 每句/每片段 | 丢了少一段字幕，不影响口型 |
| `stage.stop` | DIVA/PENS→stage | `{utterance_id?, reason:"barge-in"|"user"|"panic"}` | 事件 | 重复发无副作用（幂等） |
| `stage.status` | stage 节点对外工具 | 返回 `{state, last_utterance, last_t_audio_ms, received_at_epoch_ms}` | 查询 | 可用于重同步 |

规则：

1. **顺序**：signal 本身不保证顺序，但同一 TCP 连接内按发送顺序到达；`t_audio_ms` 单调，舞台以它为准，不依赖到达顺序。
2. **批量**：mouth 每包 200ms（25–50 个点），5 包/秒；单包 <1KB。**不做 60fps 逐帧推**——抖动会直接变成口型抖动。
3. **背压**：显示数据量小，不做；接收侧缓冲上限 2s，超了丢最旧。
4. **协商**：`manifest.patterns` 含 `msp/stage` 才发；旧节点不发（舞台不渲染口型，只做静态显示）。
5. **鉴权**：E1（`HELLO.payload.auth` token + `actionClass`）；stage 只接受带 `stage.write` 授权的对端；`stage.status` 只读。
6. **限速**：每对端 ≤60 条/秒；mouth 超速直接丢并计数。
7. **不留存**：显示事件不进日志正文（只记元数据）；不落盘。

---

## 6. 音画同步算法（舞台侧）

```text
on stage.speech.begin:
  # 同时拿到 t0_epoch_ms 与 output_latency_ms
  t0_local_ms = performance.now() + (t0_epoch_ms - Date.now())
  audio_now_ms = (performance.now() - t0_local_ms) - output_latency_ms

on stage.mouth:
  store (utterance_id, t_audio_ms → values)

每帧:
  v = interp(values, audio_now_ms)     # 线性插值；过期包丢弃
  mouth = v
  若最新包的 t_audio_ms 落后 audio_now_ms > max_lag_ms(150):
     mouth → 中立（ramp 100ms），并回 stage.status 请求重同步
```

- **不做漂移累积**：每次都以音频时钟为准，舞台从不自己积分。
- **不做追赶**：落后就回中立，不加速播放口型（加速比不同步更难看）。
- **重同步**：DIVA 收到 `stage.status` 后从 `last_t_audio_ms + step_ms` 重发一段。

---

## 7. 舞台「纯显示」清单

**保留**：Live2D/VRM 渲染；表情/动作/手势（`stage.perform`）；口型插值（时间轴）；字幕；状态（听/想/说/闲）；眨眼/呼吸等自主动作（本地随机，不需要 MSP）。

**剥离**：麦克风采集、VAD/端点检测、WAV 编解码、扬声器播放、三封信箱里与音频相关的部分。

**新增**（页面侧）：一个很小的 WS 客户端 + 时间轴缓冲 + 插值；约百行。页面**不需要懂 MSP**——它只连 PENS 的 WS。

**表演 API 的去向**：现有 `/api/perform`（token HTTP）保留，由 PENS 调用；MSP 的 `stage.perform` 是另一条入口（DIVA 直发）。两条入口最终都落到同一个内部表演队列，避免两套状态。

---

## 8. DIVA 音频宿主（本线真正的新增件）

现状：录音在网页、播放靠预览/QQ，**没有常驻音频终端**。要「录音/发声都在 DIVA」，需要一个宿主。候选：

| 选项 | 是什么 | 优点 | 代价 |
| --- | --- | --- | --- |
| **A. 隐藏 Electron 渲染器** | DIVA 起一个不可见窗口，`getUserMedia` + `AudioContext` 同页 | **mic+speaker 同进程，Chromium AEC/NS 直接可用**；权限可控；与现有 DSH 桌面壳同栈 | 多一个常驻渲染器（~80MB？未测）；要定权限与自启 |
| B. DSH 网页常开 | 复用现有网页采集与预览 | 零新代码 | 依赖页面常开/前台；后台节流；用户关页就哑 |
| C. 原生 Node 音频 | `naudiodon`/`speaker` 等 | 无窗口、省内存 | 原生依赖、打包/权限/杀软成本；AEC 要自己做 |
| D. 复用 PENS 壳的隐藏渲染器 | 借 PENS 的 Electron 跑音频 | 省一个进程 | **归属错**：音频是 DIVA 的事，PENS 不该碰音频 |

**推荐 A**：它是唯一能同时满足「常驻、AEC 可靠、权限可控、与现有 Electron 栈一致」的选项。B 可作为 A 落地前的临时验证。

**AEC 的前提**：麦克风与扬声器必须在同一个音频会话/进程里，Chromium 的 `echoCancellation` 才有效。A 满足；B 也满足（同一页面）；C 不满足（要自己写 AEC）。

---

## 9. 安全与权限

- **E1 先于本线**：MSP 现在零认证。stage 节点必须校验 token，且 `stage.write` 只授予 DIVA 与 PENS 面板；`stage.status` 只读。
- **限速/防刷**：60 条/秒/对端；`stage.perform` 优先级队列，低优先级可丢。
- **Kill switch**：PENS 面板一键「闭嘴/停止显示」→ 舞台回中立 + 拒绝后续 mouth；DIVA 同时收到（MSP signal 或 PENS 工具返回）。
- **审计**：记「谁在什么时候驱动了什么」（类似 stage-app 的 `/api/audit`），不记音频。
- **隐私**：麦克风只在 DIVA 侧、有录音指示（舞台显示 listening 即等于指示）；音频不落盘；MSP 上没有音频。

---

## 10. 测量计划（「一定要实时」的验收）

| 步骤 | 做什么 | 量什么 | 通过线 |
| --- | --- | --- | --- |
| **A0 合成** | DIVA 播放 10s 节拍音轨（如 1kHz click + 每 500ms 一声），同时发 `stage.speech.begin` + 由音频样本算出的包络 | 舞台在每帧记录 `audio_now_ms` 与实际渲染的口型值；**屏幕录制 + 听声音**对齐，或用 see-now 取帧 | 偏移 ≤50ms，抖动 ≤20ms |
| **A1 真 TTS** | 一句 3–5s 的中文 TTS，整段播放 | 首音到首个口型；10s 内漂移 | 首字 ≤80ms（估），漂移 ≤30ms |
| **A2 负载** | 舞台渲染 30fps + PENS 面板动画时重复 A0/A1 | 丢帧、滞后 | 不劣化超过 20ms |
| **A3 输出设备** | 有线 vs 蓝牙；报/不报 `output_latency_ms` 对比 | 偏移 | 报了就 ≤50ms；不报时能降级提示 |

所有数字都是**待测目标**，不是实测值。测量工具用现有 `see-now`（看屏幕帧）+ 音频文件回放，成本最低。

---

## 11. 决策清单（D22–D28，替换旧 D15–D21）

| # | 问题 | 选项 | 推荐 |
| --- | --- | --- | --- |
| D22 | DIVA 音频宿主形态 | ① 隐藏 Electron 渲染器 ② DSH 网页常开 ③ 原生 Node 音频 ④ 借 PENS 壳 | **①**（唯一同时满足常驻+AEC+权限） |
| D23 | 口型数据 | ① 包络 RMS ② viseme（等引擎）③ 两者 | **①**（先用包络；viseme 后加） |
| D24 | 实时传输 | ① 时间轴批量（200ms/包）② 逐帧实时推（20ms） | **①**（抖动不直接可见；带宽 5 包/秒） |
| D25 | 缓冲与容差 | ① 80–120ms 缓冲、≤50ms 偏移 ② 更激进（20ms 缓冲）③ 更保守（200ms） | **①**（本地回环够用；太激进会抖） |
| D26 | 字幕来源 | ① DIVA 的 TTS 原文（必发）② ASR partial ③ 两者 | **①**（TTS 文本是确定的；ASR partial 等引擎支持） |
| D27 | 输出延迟/蓝牙 | ① 报 `output_latency_ms` 并补偿 ② 不补偿 ③ 蓝牙时降级提示 | **① + ③** |
| D28 | stage 节点权限 | ① 只允许 DIVA 与 PENS 面板 ② 允许任意本地对端 ③ 允许 agent 直连 | **①**（agent 走 PENS 4 工具） |

旧的 D15–D21 作废：D15 麦克风归 PENS → **归 DIVA**；D16 `diva-voice` 节点 → 被「DIVA 音频宿主」取代（节点可能仍需要，但不再是音频通道）；D17 半双工 → 由 DIVA 的 AEC 决定（仍建议先半双工验证）；D18 E3 → **本线不需要**；D19 TTS 整段 → 不变；D20 舞台播放 → **取消，舞台不出声**；D21 隐私 → 由 DIVA 的录音指示承担。

---

## 12. 未验证

1. 同机 epoch 时钟在跨进程下的一致性（理论成立，未测）。
2. Chromium `AudioContext.outputLatency` 在本机 Electron/Chrome 的可用性；蓝牙实测延迟。
3. AEC 效果（隐藏渲染器里 mic+speaker 同页，能否消掉正在播放的 TTS）。
4. 舞台渲染性能：30fps + 口型插值 + 字幕，CPU 占用未测。
5. `stage.perform` 与现有 `/api/perform` 两条入口合并后的行为（未实现）。
6. DIVA 音频宿主的权限模型（Electron 自动授权 vs 系统权限）与自启方式。
7. 在「网页常开」的临时方案里，后台节流对采集/播放的影响。
8. 本机 `$DSH_HOME/live2d/models` 为空，舞台没有可用模型——A1 之前要先解决（用户自备）。

---

## 13. 参考

- 本仓：`docs/research/pens-unified-interface.md`（§12 E1/E2；E3 在本线不需要）、`docs/research/pens-design.md` §8/§16、`docs/research/pens-audio-bus-msp.md` 旧版（v0.1.2，已被本版取代）
- 采集/合成现状：`plugins/asr/src/client.js:47,87-97`、`plugins/voice/src/{internal.mjs,voice-tts.js,http.mjs}`、`plugins/capability-hub/src/capabilities.mjs:62-67`
- 舞台：`desktop-shell/pens/apps/stage-app/{README.md,server.mjs}`、`desktop-shell/main.cjs:456-490`
- MSP：`dsh-msp@0.5.0` 的 `lib/msp.js`（帧/信号/租约）、`lib/signals.js`（注入与 2000 字符上限）、README
- MSP 官方：<https://modelsensingprotocol.github.io/msp-site/docs/>（访问 2026-12-12）
