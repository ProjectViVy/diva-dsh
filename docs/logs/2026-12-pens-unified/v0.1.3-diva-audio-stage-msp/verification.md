# v0.1.3 验证

只读设计修订；未改代码/配置/profile；未跑测试；未启动舞台或音频。

## 本轮核对（观测）

| # | 操作 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | grep `getUserMedia|MediaRecorder|mediaDevices` in `plugins/voice/src` | 是否本机播放/采集 | 无命中（命中都在 client.js 的 CSS/文案）；语音插件无播放实现 |
| 2 | 读 `plugins/asr/src/client.js:47,87-97` | 录音在哪 | 在 **DSH 网页**：`getUserMedia({audio:{echoCancellation,noiseSuppression}})` + `MediaRecorder` + `OfflineAudioContext` 重采样 |
| 3 | 读 `plugins/asr/src/internal.mjs` | ASR 接口 | `/transcribe` 收 base64 WAV 或 path；请求-响应 |
| 4 | 读 `plugins/voice/src/{internal.mjs,voice-tts.js}` | 发声在哪 | 组件面回 `{path,durationMs,cached}`；无本机扬声器播放；预览走 HTTP 字节 |
| 5 | 读 `plugins/capability-hub/src/capabilities.mjs:62-67` | 实时语音状态 | `realtime` 只记接入参数；注释「WS 管线与回声消除尚未实现」 |
| 6 | 读 `desktop-shell/pens/apps/stage-app` 路由 | 舞台接口 | 表演/状态/审计齐全；无音频 |
| 7 | 复核 `dsh-msp` signal 限制 | 能否传口型帧 | 协议 signal 是 JSON 帧；dsh-msp 注入会话有 2000 字符文本上限（那是注入层，不是协议），stage 节点自建服务端不受此限 |

## 文档改动

- `docs/research/pens-audio-bus-msp.md` 重写为 v0.2.0（DIVA 音频终端 / 显示走 MSP STAGE / 实时拆解 / 同步算法 / D22–D28）。
- `docs/research/pens-unified-interface.md`：§6.4 两行改为「不进 PENS」；§12.2 E3 改为「本线不需要」；§12.4 加「音频终端归 DIVA」；D14 改为「音频是否跨 MSP」。

## 未做

- 没有测 `AudioContext.outputLatency`、AEC、蓝牙延迟、舞台渲染性能。
- 没有实现任何 stage 节点 / 音频宿主 / 舞台 WS 客户端。
- 没有核对新版 `vivy-dsh/dsh-stage-app` 的麦克风/VAD 代码（本机无该源码，只按 DV-PENS-010 记录）。
