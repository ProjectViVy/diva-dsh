# v0.1.2 验收

性质：设计探讨稿。验收 = 方案自洽、边界写清、能一句话拍板。

## A. 文档

| # | 检查 | 通过判据 |
| --- | --- | --- |
| A1 | `docs/research/pens-audio-bus-msp.md` §0 | 八条结论可独立读懂 |
| A2 | §2 角色/边界 | 三条边界（PENS↔DIVA=MSP、PENS↔舞台=本地 WS、agent↔PENS=4 工具）清楚 |
| A3 | §3 数据流 | 听/说/停三条链路完整，标了「第一版不是流式识别」 |
| A4 | §4 线格式 | `stream_open/data/end/cancel` 字段齐全；分块大小、seq、背压、协商、超时、不留存都写了 |
| A5 | §6 舞台纯显示 | 剥离清单与保留清单分开；播放/口型归属明确 |
| A6 | §7 节点 | `diva-voice` 包装现有引擎，凭据留在 DIVA；提出可复用 MSP server 库 |
| A7 | §8 风险 | 回声、半开连接、重启、抖动、权限、隐私、跨机都有处置 |
| A8 | §10 D15–D21 | 每题有选项 + 推荐；「按推荐来」可一句话回 |

## B. 主张抽查

| # | 主张 | 复核 |
| --- | --- | --- |
| B1 | pens 舞台无音频采集 | `grep -i "getUserMedia|AudioContext|vad|MediaRecorder" desktop-shell/pens/apps/stage-app` → 仅 `.wav` MIME |
| B2 | ASR 只收整段 | `plugins/asr/src/internal.mjs` 的 `/transcribe` 参数 `audio`/`path` |
| B3 | TTS 返回路径 | `plugins/voice/src/voice-tts.js` 的 `synthesizeToFile` 返回 `{path,durationMs,cached}` |
| B4 | MSP 无流 | `dsh-msp/lib/msp.js` 帧分派无 stream 类型；`signal` 有 2000 字符文本上限 |
| B5 | 浏览器不能直连 MSP | MSP 是 TCP + 4 字节长度帧；沙箱页面只有 HTTP/WS（架构事实，非本仓代码） |

## C. 主人动作

- 「按推荐来」= D15① D16① D17① D18① D19① D20① D21①。
- 想改哪条直接说，例如「D17 要全双工」「D16 拆两个节点」。
- 拍板前不写 MSP server / 音频总线 / 舞台改造；E1 先于 E3。

## 未验证

E3 性能、舞台 WS/WebAudio、AEC、节点包装成本、引擎分块能力、模型缺失、新版 stage-app 的音频代码——见主文档 §11。
