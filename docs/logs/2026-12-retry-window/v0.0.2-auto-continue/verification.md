# 验证

## 命令与结果

| 命令 | 结果 |
| --- | --- |
| `node user-plugins/dsh-retry-window/test.mjs` | **10 / 10 过** |
| `node scripts/setup-user-plugins.mjs --check` | **全部就绪**（主人 20:20:02 已注册，profile 的 `dependencies` 与 `dsh.profile.bundles` 都含 `dsh-retry-window`） |

自检覆盖的 10 条：

| 场景 | 期望 | 结果 |
| --- | --- | --- |
| 没有 resolved provider 策略 | 交回宿主，不等待 | 过 |
| `mode: always` | 交回宿主 | 过 |
| 失败码 `AUTH` | 交回宿主 | 过 |
| `maxRetries: 0` | 交回宿主 | 过 |
| 已记重试 0 / 1 / 4 次（预算 5） | 交回宿主 | 过 |
| 已记重试 5 次 | 等 `waitMs`（实测 ≥25ms，配 30ms）→ 返回 `undefined` 结束本轮；**本轮落定前不入队**，落定后恰好入队 1 条 `role:user` / `content:[{type:'text',text:'继续'}]` / `source:{kind:'user'}` / 有 id 的消息 | 过 |
| 已有待跑轮次（`inbox.nextTurn` 非空） | 仍然补一条「继续」（否则那条待跑消息在错误路径下会滞留） | 过 |
| 等待中取消 | 立即返回、不入队 | 过 |
| 传入已取消的 signal | 不等待、不入队 | 过 |
| `waitMs` 为 0 / 负数 / NaN / Infinity / 字符串 | 加载时抛错 | 过 |

## 源码级证据（关键假设）

| 假设 | 证据 |
| --- | --- |
| `followup` = 入队 next-turn 并唤醒 driver | [agent.ts:171-186](<deepseek-harness/packages/core/agent-loop/src/agent.ts:171>) |
| 失败轮会经 `throwError` 抛出，走不到 turn 内的 `hasPending` 分支 | [agent.ts:408-432](<deepseek-harness/packages/core/agent-loop/src/agent.ts:408>)、[agent.ts:266-272](<deepseek-harness/packages/core/agent-loop/src/agent.ts:266>) |
| 轮内 `followup` 不设 latch，只能靠 driver 自己 claim；因此必须等落定 | [agent.ts:235-245](<deepseek-harness/packages/core/agent-loop/src/agent.ts:235>) |
| `whenIdle()` 在本轮 driver 结束时才 resolve，且不会自等待死锁（调用方不 await） | [agent.ts:247-264](<deepseek-harness/packages/core/agent-loop/src/agent.ts:247>) |
| 用户消息只要求 `id`/`role`/`source.kind`/`content`，`source.kind` 允许任意非空串 | [session/src/index.ts:337-363](<deepseek-harness/packages/core/session/src/index.ts:337>) |
| 预算用尽后执行器把决定交给下游（`next()`），默认 5 次 | [llm-retry/src/index.ts:212-220](<deepseek-harness/packages/llm/llm-retry/src/index.ts:212>)、[retry-policy.ts:21](<deepseek-harness/packages/llm/llm/src/retry-policy.ts:21>) |

## 未被测试覆盖

1. **没有真机跑过整条链**（5 次失败 → 20 秒 → 本轮结束 → 自动「继续」→ 新轮真的发出去）。要造这个场景得让上游真挂，会动主人的配置。
2. **没有执行重启**：20:20:04 起的宿主进程加载的是 0.0.1，`npm run stop && npm start` 之后才是 0.2.0（重启由主人执行）。
3. 轮内 `followup` 会滞留这一点是从源码推出来的（`throwError` 抛出 + `wakeRequested` 不 latch），没有写宿主测试去证明；因此本版用 `whenIdle` 绕开，而不是依赖「轮内入队也能被收走」。
4. 极端情况：从 fork/续跑继承的历史里若已有同 turn/step/provider 的 `llm/retry`，计数偏高，可能提前进入窗口（只影响早晚，不影响正确性）。
