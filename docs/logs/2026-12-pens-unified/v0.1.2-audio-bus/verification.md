# v0.1.2 验证

只读设计轮；未改代码/配置/profile；未跑测试；未启动舞台或音频链路。

## 本轮的核对（观测）

| # | 操作 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `grep getUserMedia|AudioContext|WAV|vad|MediaRecorder` on `desktop-shell/pens/apps/stage-app/*` | pens 快照无音频采集 | 仅 `server.mjs:51` 的 `.wav` MIME 映射；无麦克风/VAD |
| 2 | 读 `stage-app/server.mjs` 路由 | 表演接口齐全 | `/api/ping|capabilities|model|profile|catalog|library|perform|compile|state|stop|kill|audit|pending|receipt` |
| 3 | 读 `plugins/asr/src/internal.mjs` | 组件面形状 | `/transcribe` 收 `{audio(base64 WAV)|path|language|source}`；回环 + `x-component-token`；注释写「512KiB 请求体上限」「非 16k/双声道归一」 |
| 4 | 读 `plugins/voice/src/internal.mjs` | 组件面形状 | `/synthesize` 返回 `{ok,...service.synthesize(...)}`；另有 prepare/commit/abort、library、budget、audit |
| 5 | 读 `plugins/voice/src/voice-tts.js` | 合成产物形态 | `synthesizeToFile` 返回 `{path,durationMs,cached}`；注释「X-Duration-Ms / X-Cached」 |
| 6 | 读 `plugins/capability-hub/src/capabilities.mjs` | 能力清单 | `asr/tts/decision/embedding/omni/realtime`；realtime 标 `transport:'websocket'`，注释「WS 管线与回声消除尚未实现」 |
| 7 | 复核 dsh-msp 帧 | 无流/无二进制 | 帧类型 hello/ack/tool_call/tool_result/signal/manifest_update/ping/pong/error/a2a_*；JSON；64MiB 上限；`callTimeoutMs` 30s |

## 未跑

- 没有启动舞台、没有录音、没有接 ASR/TTS（本机 `$DSH_HOME/live2d` 无 `models/`，舞台无可用角色）。
- 没有测 E3 流帧的 CPU/延迟/带宽（无实现）。
- 没有验证舞台页面 WebAudio/WS（沙箱、自动播放策略）。

## 失败与修正

无命令失败。唯一需要注意的口径：`plugins/voice` 的 `synthesize` 组件面返回的是**文件路径**，不是字节；设计里 TTS 下发必须由 PENS/节点读文件再分块，不能假装组件直接给音频流。
