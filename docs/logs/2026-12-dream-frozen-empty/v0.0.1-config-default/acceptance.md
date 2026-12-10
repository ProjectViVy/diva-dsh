# 真机验收（需要主人执行）

代码改动在 `plugins/dsh-evolution`，插件与 DSH 都是常驻进程——**必须重启才生效**（重启会断开当前页面，刷新即回）。

```bash
npm run stop && npm start
```

重启后：

1. 打开「进化 → AutoDream」，等一次 15 分钟 tick（或页面上的状态刷新）；
2. 确认 `config` 里出现 `maxSessions: 6 / maxRefs: 300 / emptyCooldownHours: 2`（自动补的默认值），主人自己设的 `24 小时 / 5 会话 / 10 条` 不变；
3. 本轮失败刚把冷却推到 24 小时、`consecutiveFailures = 1`，自动检查不会马上跑——用**「手动精炼」**绕过冷却，验修复即可。

## 判定

| # | 看什么 | 通过标准 |
| --- | --- | --- |
| A1 | journal config | `manifest.json` 里 `config` 从 4 键变 7 键，`cooldownHours/minSessions/minPrimaryEvents` 保持主人设置 |
| A2 | 冻结快照 | 新请求的 `snapshot` 非空（`sessions ≥ 1`、`refs ≥ 1`），不再是 `{sessions: [], refs: []}` |
| A3 | run 观感 | run 展开显示 `会话 N · 读 N/300 条`（N > 0），而不是停在「综合材料中」不动 |
| A4 | 结局 | 会跑完并落到 `completed` / `completed_empty` / `completed_rejected` 之一，不再以「运行超时」收尾 |
| A5 | 空跑不再空跑 | 若这次确实没东西可改，模型应能提交带 fact card 的 `completed_empty`，而不是报「材料为空」 |

## 失败时的定位顺序

1. 先看 `run.metrics`：`refs` 还是 0 → 快照仍空，检查 manifest 的 `config` 是否补上（A1）；
2. `refs` 有、`refsRead` 是 0 → 模型没读，看会话日志里的 `dream_refine` 调用；
3. run 又卡在 `planning` 到超时 → 大概率撞上本轮未修的「Session 未提交 plan 不结算」缺口（见 summary 遗留）。
