# v0.1.2 发布记录

- 版本：v0.1.2-audio-bus
- 日期：2026-12-12
- 类型：设计探讨（不构成实施授权）

## 改动范围（文档）

| 路径 | 动作 |
| --- | --- |
| `docs/research/pens-audio-bus-msp.md` | 新建（音频总线设计探讨稿） |
| `docs/logs/2026-12-pens-unified/v0.1.2-audio-bus/{summary,verification,acceptance,release}.md` | 新建 |
| `TODOLIST.md` | L0 决策闸门新增 DV-PENS-012（D15–D21） |

**没有改**：代码、配置、profile、依赖、舞台、ASR/TTS、上游 MSP 仓库。

## 回滚

删除 `pens-audio-bus-msp.md`、`v0.1.2-audio-bus/` 与 TODOLIST 条目即可；无状态迁移。

## 结论摘要

DIVA 引擎 / 舞台纯显示 / PENS 音频总线；MSP 只走 PENS↔DIVA，舞台由 PENS 本地 WS 桥接；E3 第一版 base64 流帧；第一版传音频不做流式识别；E1 先于 E3；回声先半双工。

## 已知风险

- E3 与音频链路全部未实测；工期未估。
- 舞台无可用模型（`$DSH_HOME/live2d/models` 为空），A1 验收前要用户自备模型。
- 新版 stage-app 的麦克风/VAD 代码未在本机核对，同步时需确认不再带入。
