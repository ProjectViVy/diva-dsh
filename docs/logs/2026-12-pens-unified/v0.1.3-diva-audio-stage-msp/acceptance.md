# v0.1.3 验收

性质：设计修订。验收 = 新架构自洽、实时问题有可执行答案、决策能一句话拍。

## A. 文档

| # | 检查 | 通过判据 |
| --- | --- | --- |
| A1 | `pens-audio-bus-msp.md` v0.2.0 §0 | 八条结论可独立读懂；明确说明取代 v0.1.2 |
| A2 | §2 边界 | DIVA=音频终端、PENS=显示面、舞台=纯渲染；音频不出 DIVA |
| A3 | §3 实时拆解 | 时钟/输出延迟/抖动缓冲/容差四件分开，容差表是「待测目标」不是实测 |
| A4 | §4 数据流 | 说/听/打断/空闲四条链路完整；字幕、表情、口型各有来源 |
| A5 | §5 消息表 | `msp/stage` 的 state/perform/speech/mouth/caption/stop/status 字段、频率、失败语义齐全 |
| A6 | §6 同步算法 | 时间映射、插值、漂移判定、重同步、停止行为都写了 |
| A7 | §8 音频宿主 | 四个候选项与推荐（隐藏 Electron 渲染器）有代价与 AEC 前提 |
| A8 | §10 测量 | A0–A3 步骤、指标、通过线可执行 |
| A9 | §11 D22–D28 | 每题有选项 + 推荐；旧 D15–D21 标注作废 |
| A10 | 一致性 | `pens-unified-interface.md` 的 §6.4/§12.2/§12.4/D14 已同步，不再说「PENS 管音频」 |

## B. 主张抽查

| # | 主张 | 复核 |
| --- | --- | --- |
| B1 | 录音在 DSH 网页 | `plugins/asr/src/client.js:47,87-97`（getUserMedia + MediaRecorder） |
| B2 | 发声无本机播放 | `plugins/voice/src/voice-tts.js` 返回文件路径；组件面无播放端点；预览走 HTTP 字节 |
| B3 | 实时语音管线未实现 | `plugins/capability-hub/src/capabilities.mjs:62-67` 注释 |
| B4 | 舞台无音频 | `apps/stage-app/server.mjs` 无麦克风/VAD/播放 |
| B5 | MSP 不需要新帧类型 | `dsh-msp/lib/msp.js` 的 signal 帧已存在；`stage` 消息全走 signal |

## C. 主人动作

- 「按推荐来」= D22① D23① D24① D25① D26① D27①+③ D28①。
- 想改哪条直接说，例如「D24 要逐帧实时推」「D22 用原生 Node 音频」。
- 拍板前不写 DIVA 音频宿主 / stage 节点 / 舞台改造 / MSP pattern 实现；E1 认证先于本线。

## 未验证

同主文档 §12（时钟、outputLatency、AEC、蓝牙、渲染性能、两条 perform 入口合并、权限模型、模型缺失）。
