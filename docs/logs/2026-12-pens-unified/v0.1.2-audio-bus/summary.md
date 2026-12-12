# PENS 音频总线 · 汇总（v0.1.2）

- 日期：2026-12-12 (Asia/Shanghai)
- owner：lead ｜ 性质：设计探讨（**零代码/配置/profile 改动**）
- 触发：主人 2026-12-12「把 asr tts 数据流设计进 pen 系统……diva 已有 asr tts 服务器，舞台纯显示……pens 负责数据传输，我想走 msp。探讨一下。」

## 做了什么

1. 核实现状：舞台（pens 快照）无麦克风/VAD/音频代码，只有 token HTTP 表演接口；ASR 组件收整段 base64 WAV 或路径；TTS 组件返回文件路径；capability-hub 进程内有 `speak/transcribe`；dsh-msp 帧是 JSON、无流、64MiB 上限、30s 调用超时。
2. 定分工：DIVA 保留引擎与凭据；舞台纯显示（渲染 + 播放 + 口型 + 字幕）；PENS 新增音频总线（Service）负责会话、采集、分块、路由、预算、审计、停。
3. 定传输边界：MSP 只走 PENS ↔ DIVA 语音节点（`diva-voice`）；PENS ↔ 舞台用 PENS 自己的本地 WS（浏览器无原始 TCP），舞台只收 PCM。
4. 设计 E3 第一版：`stream_open / stream_data / stream_end / stream_cancel`，base64 负载，20ms 分块（16k/mono/PCM16 → 640B → base64 ≈854B，50 帧/s ≈43KB/s）；manifest 用 `patterns` 协商；二进制帧等测量。
5. 写清能力边界：第一版传「音频分块」，不是「流式识别」；ASR 仍是请求-响应，TTS 仍是整段合成后分块下发；partial/首字延迟需要引擎改造，单独立项。
6. 舞台纯显示清单：剥离麦克风/VAD/WAV/三封信箱的音频部分；保留渲染、表演 API、播放、Analyser 口型、字幕。
7. 风险：回声（第一版半双工）、半开连接（PENS 节点要自己发心跳）、权限（E1 先于 E3）、隐私（按键说话 + 录音指示 + 不落盘）。

## 交付物

- `docs/research/pens-audio-bus-msp.md`（主文档：现状/角色/三条数据流/线格式/会话权限/舞台/节点/风险/分期/D15–D21/未验证）
- 本日志目录四件套
- `TODOLIST.md` 新增 DV-PENS-012（决策闸门）

## 结论一句话

**MSP 是引擎与运行时之间的线，不是舞台的线；第一版先把「音频能安全地从麦到引擎、从引擎到舞台」跑通，流式识别与全双工另立。**

## 下一步

等主人拍 D15–D21（可只回「按推荐来」）。拍板前不写 MSP server / 音频总线 / 舞台改造。E1（认证）必须先于 E3 落地，否则音频流等于给任意本机进程开麦。
