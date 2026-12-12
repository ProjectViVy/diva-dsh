# PENS 显示面 × MSP STAGE · v0.1.3（音频归 DIVA）

- 日期：2026-12-12 (Asia/Shanghai)
- owner：lead ｜ 性质：设计修订（**零代码/配置/profile 改动**）
- 触发：主人 2026-12-12「发声音还是 diva，录音也是。然后显示效果完全走 MSP STAGE。但是要考虑实时问题。但是一定要实时。你综合考虑一下。」

## 这次改了什么

**架构翻转**：v0.1.2 是「PENS 采集/播放音频，舞台播声音」；本版是「DIVA 做音频终端（麦克风 + 扬声器 + 引擎），PENS 只做显示面，舞台不出声」。旧版 `v0.1.2-audio-bus` 记录保留，但方案已被取代。

## 结论（8 条，详见 `docs/research/pens-audio-bus-msp.md` v0.2.0）

1. DIVA = 音频终端 + 引擎 + 大脑；PENS = 显示面（stage 窗口 + stage 节点 + 策略）；舞台只渲染。
2. **音频不过 MSP**：MSP 只传显示事件与口型时间轴，带宽 ~1KB/s 级；E3（二进制/流）本线不需要。
3. 实时靠「音频时钟 + 时间轴」：同机同系统时钟（epoch），免 ping/pong 校时；DIVA 报输出延迟，舞台 80–120ms 缓冲 + 插值。
4. 口型用包络（RMS，25–50Hz），200ms 批量发；不逐帧推（抖动直接可见）。
5. 表情/状态/字幕是低频事件；打断由 DIVA 的 AEC/VAD 一处解决，发 `stage.stop`。
6. **最大缺口在 DIVA**：今天录音在 DSH 网页（MediaRecorder），发声只有预览/QQ，没有常驻音频终端；要补「DIVA 音频宿主」（推荐隐藏 Electron 渲染器，mic+speaker 同页才有可靠 AEC）。
7. 音频不依赖 MSP：舞台崩了照样说话；显示掉线回中立，恢复后重同步。
8. MSP 只加 `msp/stage` pattern（全走现有 signal 帧），不加新帧类型；E1 认证仍必须先落地。

## 交付物

- `docs/research/pens-audio-bus-msp.md` 重写为 v0.2.0（含实时拆解、同步算法、消息表、测量计划、D22–D28）
- `docs/research/pens-unified-interface.md` 就地同步：§6.4 桌宠/ASR-TTS 两行、§12.2 E3、§12.4、D14
- 本日志目录四件套
- `TODOLIST.md` DV-PENS-012 更新为 D22–D28

## 决策变化

旧 D15–D21 作废：麦克风归 DIVA（不是 PENS）；舞台不播放音频；E3 不需要；半双工由 DIVA 的 AEC 决定（先按半双工验证）。新 D22–D28：

- D22 音频宿主形态（隐藏 Electron 渲染器）
- D23 口型数据（包络优先）
- D24 时间轴批量 vs 逐帧实时推（批量）
- D25 缓冲与容差（80–120ms，≤50ms 偏移）
- D26 字幕来源（TTS 原文）
- D27 输出延迟/蓝牙（报延迟 + 蓝牙降级提示）
- D28 stage 节点权限（只允许 DIVA 与 PENS 面板）

## 下一步

等主人拍 D22–D28（可只回「按推荐来」）。拍板前不写 DIVA 音频宿主、stage 节点、舞台改造、MSP pattern 实现。
