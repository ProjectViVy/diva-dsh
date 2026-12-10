# v0.0.3：重试预算 5 → 10

## 触发

主人 20:44：「5次重试用尽调整到10次吧」。

## 一个必须说清的事实

「5 次」不是插件里的常量，而是 **provider 持有的重试策略**：`retryPolicy` 缺省时 normal 模式
`maxRetries = 5`（[retry-policy.ts:21](<deepseek-harness/packages/llm/llm/src/retry-policy.ts:21>)）。
插件只读解析后的 `policy.maxRetries` 来决定「什么时候算用尽」，并且只能看见执行器已经落盘的
`llm/retry` 次数——执行器停在 5，插件就永远看不到第 10 次。

所以「改成 10」= 改 provider 配置，**插件代码一行不用动**（它自动跟着走）。

## 改动

`.artifacts/dsh-home/profiles/superagent-local/cordis.patch.yml` 的 `llm-pi-ai` 行里，
给 `providers.opendesign` 加：

```yaml
        retryPolicy:
          mode: normal
          maxRetries: 10
```

- 退避仍用默认：500ms 起、指数翻倍、封顶 10s、抖动 10%。
- 只改 `opendesign`（deepseek-v4.1-flash 与 qwen4-max 共用这个 provider 策略），其他 provider 不动。
- 改前备份：同目录 `cordis.patch.pre-retry10.yml`。

## 代价（如实）

- 一次「耗尽」现在要经过 10 次退避：约 0.5+1+2+4+8+10×5 ≈ **65 秒**，再加插件的 20 秒，
  约 **85 秒**才自动发「继续」。比原来的约 45 秒更慢，换来更多次「什么都不用做就恢复」的机会。
- 插件日志会自动写 `spent all 10 retries`（它读的就是 `policy.maxRetries`）。

## 边界

- 插件本体（`user-plugins/dsh-retry-window/`，0.2.0）未改；README 里的「默认 5 次」已更正为本机 10 次。
- 这是 `.artifacts` 下的本机 profile 配置，不进主仓 git；`npm run setup` 会保留已有 profile 配置。
