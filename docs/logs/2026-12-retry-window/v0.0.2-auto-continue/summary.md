# v0.2.0：不再重试，改成自动发一条「继续」

## 触发

主人 20:2x：「我发现这个供应商有点问题。你如果是重试了之后，不发新消息他不会继续，所以需要再修改一个版本：改成，如果 5 次耗尽，就自动触发用户消息发一次继续。」

## 结论

`{ kind: 'retry' }` 在这条链路上是无效动作：它重跑同一个请求，而这个供应商对重发的同一请求不回应。必须让**请求内容变化**——发一条新的用户消息，开新的一轮。

## 改动

| 之前（v0.0.1） | 现在（v0.2.0） |
| --- | --- |
| 预算用尽 → 等 20 秒 → 返回 `{kind:'retry'}` 重跑同一 step | 预算用尽 → 等 20 秒 → 结束本轮 → 本轮落定后 `agent.followup({ role:'user', content:'继续', source:{kind:'user'} })` |

判据（`llm/retry` 计数 ≥ `policy.maxRetries`）保持不变，仍然不依赖监听器顺序。

## 两个必须说清的实现事实

1. **不能在轮内入队。** [agent.ts:408-435](<deepseek-harness/packages/core/agent-loop/src/agent.ts:408>)：失败会经 `throwError()` 直接抛到 driver，`turn()` 里 `if (!this.inbox.hasPending) return false` 那段根本走不到；而 `followup` 在轮内只 `wakeRequested` 标记、不设 latch（[agent.ts:235-245](<deepseek-harness/packages/core/agent-loop/src/agent.ts:235>)），所以轮内入队的消息会滞留，直到下一次有人唤醒。因此插件在等待结束后 `void agent.whenIdle().then(...)`，等 driver 落定再 `followup`，由它 `wakeDriver()` 开新轮。
2. **「你已经说了话就让位」这个想法被否掉了。** 第一版写了「落定后若 `inbox.nextTurn` 非空就跳过」，理由是你的消息本来会开下一轮。但同一条错误路径也会把**你**那条消息留在队列里不唤醒（`followup` 在轮内只置 `wakeRequested`、不 latch，而 `throwError` 让 driver 直接退出），跳过等于让对话停住。所以现在是无条件补一条「继续」：你的消息按 FIFO 先跑，它排在后面开一轮——宁可多一轮，也不卡死。自检里专门留了一条用例守这个。

## 取舍

- 这条自动消息用 `source.kind = 'user'`，会话里看起来就是用户打的「继续」。**这是有意的**：只有新的用户消息能让这个供应商继续；插件日志（warn + info）能区分来源。要改成可区分的注入（`source.kind` 用自定义值、在 UI 里显示成 context 行）是一行的事，但那会让记录里看不出「谁让它继续的」，留给主人定。
- 没有次数上限：上游一直挂时大约每「5 次退避 + 20 秒」自动再来一轮。停的条件是成功、你按停止、或停插件。

## 边界

- 不改宿主代码、不改自带重试策略、不改 profile（注册走 `setup:user-plugins`；主人 20:20:02 已完成注册，见 release.md）。
- 不往会话里写插件自有事件：痕迹只有 `$DSH_HOME/logs/` 的 warn/info 和那条「继续」。
