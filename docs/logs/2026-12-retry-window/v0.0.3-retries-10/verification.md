# 验证

## 命令与结果

| 命令 | 结果 |
| --- | --- |
| `js-yaml` 解析 profile patch（在 `deepseek-harness/` 下跑，那里有这个库） | 8 行；`providers = ['opendesign']`；`retryPolicy = {"mode":"normal","maxRetries":10}`；`models = deepseek-v4.1-flash,qwen4-max` |
| `node user-plugins/dsh-retry-window/test.mjs` | **10 / 10 过**（插件代码未改，确认没被这次配置牵动） |

## 逐项

| 项 | 证据 |
| --- | --- |
| YAML 语法 | 解析通过，`llm-pi-ai` 行仍是 8 行之一，`models` 两个都没丢 |
| 字段落点 | `retryPolicy` 在 `providers.opendesign` 内（provider profile 字段，schema 见 [llm-pi-ai/src/config.ts:207](<deepseek-harness/packages/llm/llm-pi-ai/src/config.ts:207>)、[379](<deepseek-harness/packages/llm/llm-pi-ai/src/config.ts:379>)） |
| 备份 | `.artifacts/dsh-home/profiles/superagent-local/cordis.patch.pre-retry10.yml`（改前原样） |
| 插件无需改 | 插件判据是 `recordedRetries(...) < policy.maxRetries`（[index.js:132](user-plugins/dsh-retry-window/index.js:132)），预算变大即自动变成 10 |

## 未被测试覆盖

1. **重启后是否真的 10 次**：需要一次真实的上游连续失败，看会话里 `llm/retry` 事件的 `retry` 是否到 10、插件日志是否写 `spent all 10 retries`。本轮不制造故障。
2. 配置在宿主启动时才被读取并解析成 `ResolvedRetryPolicy`；不重启不生效——本次重启本来就要做（0.2.0 也还没载入）。
