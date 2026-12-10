# dsh-retry-window：重试预算用尽后等 20 秒再跑

## 触发

主人 19:25：「加一个用户插件：如果模型触发了 5 次重试，则等待 20 秒再次重试，重新触发重试。因为现在上游 API 不太稳定。这个放 user-plugins 就好。」

## 现状（已核实，非推测）

| 事实 | 位置 |
| --- | --- |
| 供应商重试策略默认 normal，`maxRetries = 5`，可重试码 `EMPTY_RESPONSE / RATE_LIMIT / SERVER / TIMEOUT / TRANSPORT`，退避 500ms→10s、抖动 0.1 | [retry-policy.ts:21-29](<deepseek-harness/packages/llm/llm/src/retry-policy.ts:21>) |
| 本 profile 的 `llm-pi-ai` 没有配 `retryPolicy`，即用默认 5 次 | [profile cordis.patch.yml](.artifacts/dsh-home/profiles/superagent-local/cordis.patch.yml) 内无 `retryPolicy` |
| 预算用尽（或失败码不可重试）后，执行器 `return next()`，本轮最终抛 `LlmError` 结束 | [llm-retry/src/index.ts:212-220](<deepseek-harness/packages/llm/llm-retry/src/index.ts:212>) |
| 恢复点在 `agent/request-error` waterfall；任一监听器返回 `{kind:'retry'}`，循环就重跑同一 step | [agent.ts:554-569](<deepseek-harness/packages/core/agent-loop/src/agent.ts:554>) |
| 每次重试在等待前先落盘 `llm/retry`（含 turn/step/provider/retry） | [llm-retry/src/index.ts:184](<deepseek-harness/packages/llm/llm-retry/src/index.ts:184>) |
| `step/start` 每 step 只写一次，重试不会重置 step 号 | [agent.ts:350-368](<deepseek-harness/packages/core/agent-loop/src/agent.ts:350>) |

结论：默认行为就是「5 次退避后本轮失败」。缺的只是第 6 次以后的机会。

## 方案（最简 + 一个备选）

**采用**：一个 user plugin，在 `agent/request-error` 上多挂一个监听器。

```
policy 缺失 / mode=always / 失败码不可重试        → next()（交回宿主）
本 step 已记的 llm/retry 次数 < policy.maxRetries → next()（退避还没跑完）
否则：等 waitMs（默认 20000，可被 signal 中断）→ return { kind: 'retry' }
```

判据取自会话日志里当前 step 的 `llm/retry` 计数，而不是「监听器排在执行器后面」：

- 它同时等价于「执行器已经放弃」——执行器只在预算用尽或码不可重试时才交给下游；
- 因此**不依赖插件加载顺序**（bundle 顺序、服务注入等待都会影响 `ctx.on` 的注册先后）；
- `llm-retry` 没挂载时计数恒为 0，插件自动惰性，不会把一个普通失败变成 20 秒等待。

**备选（不采用）**：给 provider 配 `retryPolicy: always`。它确实能无限重试，但节奏是 500ms→10s 指数退避，不是「先给 5 次快重试、再每 20 秒一次」；而且它改的是 profile 配置（`npm run setup` 会重渲染），不是一处可独立装卸的插件。

**计数口径**：我们自己的等待**不写** `llm/retry`，所以执行器的计数停在 `maxRetries`；之后每次失败都命中同一条件，等于 20 秒一次的持续重试，直到成功或被取消。这是主人要的「重新触发重试」，也是有意的取舍：上游长期不可用时这一轮会一直开着，需要人取消或停插件。

## 边界

- 不改宿主任何代码（`deepseek-harness/` 只读）；不写 profile（注册走 `setup:user-plugins` 的公开命令）。
- 不写会话日志、不产生模型可见内容；痕迹只有 `$DSH_HOME/logs/` 里本次等待的 warn/info。
- 不可重试码（如 `AUTH`）仍然立刻失败——不会把一个配错的密钥变成无限 20 秒循环。
- `mode: always` 的 provider 本来就无限重试，本插件让位。
