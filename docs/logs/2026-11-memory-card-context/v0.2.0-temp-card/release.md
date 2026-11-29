# 发布记录 v0.2.0

- 是否发布：否
- 不发布原因：`dsh-actmem-recap` 是本地源码插件（`private: true`），通过 profile 的 bundle 装载；生效方式是重启本地 DSH 实例。

## 发布步骤

1. `npm run stop`
2. `npm start`
3. `npm run status` 确认实例已起

## 发布后必做

- 需要重启的进程：本地 DSH（`superagent-local` profile）。
- 用户可见的变化：
  - 新会话的 runtime context 多一段 `actmem:temp`
  - 内容从「最近 10 分钟」变成「最近 24 小时」
  - 最近 3 条给全文，其余每轮一行索引（带 8 位短 sessionId）
- 需要回头核对的信号：
  - **黑洞是否归零**（`acceptance.md` C 项，本任务核心指标）
  - 前缀 KV cache 是否因「至多一次改写」出现可观察的下降
  - `temp.jsonl` 增长速率（24 小时窗口下会比 10 分钟窗口大得多）

## 回滚

```bash
git -C plugins/dsh-actmem-recap checkout src/ README.md cordis.patch.yml
cp plugins/dsh-actmem-recap/src/*.mjs ../.artifacts/upstream-checkout/plugins/dsh-actmem-recap/src/
git -C tests checkout actmem-recap.test.mjs
```

然后重启。v1 与 v2 的账本格式兼容（都只追加 `{atMs, sessionId, turn, user, assistant}`），回滚不会损坏已有数据。
