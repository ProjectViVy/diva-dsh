# 验收步骤 v0.1.0

> 用户视角：打开文件看哪几段、什么算通过。

## 前置

- 无：纯文档，无需启动任何进程，无需测试数据。
- 打开 `docs/architecture.md`，定位 §8「Superagent 控制主链」。

## 步骤

1. 看 §8.2「通用输入模型」的来源清单。
   - 预期：新增一条「本机受信输入（`sourceId:'local'`）：个人助手派工与日程提醒。」
   - 实测：
2. 看 §8.4 之后新增的 §8.5「派工投递单路径（2026-11-25 E7 验收）」。
   - 预期：第一段写明派工只走 `POST /orchestrator/api/inputs`，请求体含 `sourceId:'local'`、`layer:'person'`、`human:true`；第二段写明为什么不能用 `context.receive`（`not_human` → `ignore` → 无工单）以及 `receive` 仅兜底。
   - 实测：
3. 看 §8.5 末尾「需要改的行」表。
   - 预期：6 行落点（`dispatch/inputs.js`、`index.js`、`whisper/index.js`、`whisper/whispers.js`、契约 §1、本文 §8.2），状态列写清已改/已冻结/本次补。
   - 实测：
4. 抽查任一表内行号（例如 `plugins/dsh-assistant/dispatch/inputs.js:19`）。
   - 预期：`export const INPUTS_PATH = '/orchestrator/api/inputs'`。
   - 实测：

## 不通过时怎么反馈

把「哪一段读起来不对 + 文件/行号 + 你期望的写法」发回来；若行号漂移，附上 `git diff docs/architecture.md` 的相关 hunk。
