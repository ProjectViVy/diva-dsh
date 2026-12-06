# 验证

## 变更前的事实（复查首梦）

- `GET /dsh-evolution/api/dream`：`runs[0] = {id: dream_6054ee9c…, at: 2026-12-05T00:22:54.978Z, trigger: automatic, outcome: empty, refs: {sessions: 6, messages: 19}, ms: 4845, usage: {input: 2581, output: 89}}`，`gate.reason = cooldown_empty`。
- 账本 `$DSH_HOME/evolution/dream/subject_987993fb…/dream.json`：`cursors` 只有 6 个会话（首梦读过的那批，时间跨 11-05~11-30）。
- 离线按 `dream.mjs` 的扫描/定界/信号规则复算：队列 **48 会话 / 441 条原话**（2026-11-01→12-05）。下一批 6 会话 / 13 条 / 1 个信号（可梦）；再下一批 6 会话 / 18 条 / **0 个信号** → `insufficient_signal`，且 skip 不推进 cursors。

## 单测

```
$ node --test plugins/dsh-evolution/tests/dream.test.mjs
ℹ tests 34  ℹ pass 34  ℹ fail 0
  ✔ a quiet batch is marked read so the queue can move on
  ✔ a short tail is left for later instead of being consumed

$ node --test plugins/dsh-evolution/tests/*.test.mjs
ℹ tests 37  ℹ pass 37  ℹ fail 0
```

新增两例钉住边界：①无信号批次返回 `insufficient_signal`、不调模型、cursors 推进到该批最新序号、不设 `lastCompletedAt`；②<5 条的尾巴返回 `insufficient_evidence` 且 cursors 不动。

## 迁移

```
$ DSH_HOME=.artifacts/dsh-home node plugins/dsh-evolution/scripts/seed-cursors.mjs \
    --before 2026-12-02T00:00:00+08:00 --dry-run
…dream.json: 47 sessions before 2026-12-01T16:00:00.000Z, 41 cursor(s) to advance, 6 already stored
dry run — pass --apply to write the journal

$ … --apply
… back up .artifacts/…/dream.json.bak-2026-12-05T01-09-37.422Z; cursors now 47
```

迁移后按同一套规则离线复算：

```
queue after seed: 9 sessions, 82 messages
first batch: 6 sessions, 32 messages, 2 signals, chars 1518
   session-fadf653a n=2  2026-12-05T00:24Z
   session-96937fb7 n=6  2026-12-02T01:41Z
   session-f0ba04e4 n=20 2026-12-02T01:03Z
   session-7ef2f69e n=1  2026-12-01T23:32Z
   session-1bb2c912 n=2  2026-12-03T13:52Z
   session-92cdeed4 n=1  2026-12-02T12:59Z
batch span 2026-12-01T23:32Z → 2026-12-05T01:06Z
```

首批 32 条、2 个信号，覆盖 12-02~12-05；不再有 0 信号批次排在前面。

## 未跑

- 重启后的真实自动做梦（要等 10:23 检查点）。
- 根仓 `npm test` 全量（本轮只改插件内 `.mjs` 与测试，未动根脚本；插件自测全绿）。
- 迁移脚本的 `--revert`（只在当前布局跑过 apply；revert 用同一备份路径，逻辑与 apply 对称）。
