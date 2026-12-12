# v0.1.3 发布记录

- 版本：v0.1.3-diva-audio-stage-msp
- 日期：2026-12-12
- 类型：设计修订（不构成实施授权）

## 改动范围（文档）

| 路径 | 动作 |
| --- | --- |
| `docs/research/pens-audio-bus-msp.md` | 重写为 v0.2.0：DIVA 音频终端 / 显示走 MSP STAGE / 实时拆解 / 同步算法 / 消息表 / 测量计划 / D22–D28 |
| `docs/research/pens-unified-interface.md` | §6.4 桌宠与 ASR-TTS 两行改为「不进 PENS」；§12.2 E3 改为「本线不需要」；§12.4 加音频终端归 DIVA；D14 改为「音频是否跨 MSP」 |
| `docs/logs/2026-12-pens-unified/v0.1.3-diva-audio-stage-msp/{summary,verification,acceptance,release}.md` | 新建 |
| `TODOLIST.md` | DV-PENS-012 更新为 D22–D28、结论、卡点、下一步、日志 |

**没有改**：代码、配置、profile、依赖、舞台、ASR/TTS、上游 MSP。

## 回滚

恢复 `pens-audio-bus-msp.md` 为 v0.1.2 版本（可从本日志目录与 git 历史取），恢复 unified 报告的四处与 TODOLIST 条目即可；无状态迁移。

## 结论摘要

音频终端（mic/speaker/AEC/引擎）归 DIVA；PENS 只做显示面；MSP 只传显示事件与口型时间轴（`msp/stage`，全走现有 signal 帧，不加新帧类型）；实时靠音频时钟 + 200ms 批量 + 80–120ms 缓冲；最大缺口是 DIVA 还没有常驻音频宿主。

## 已知风险

- 全部实时指标未测；容差（≤50ms）是目标不是现状。
- Chromium `outputLatency`、AEC、蓝牙延迟未验证。
- 舞台无可用模型；A1 前需用户自备。
- DIVA 音频宿主的权限/自启/资源占用未定（D22）。
