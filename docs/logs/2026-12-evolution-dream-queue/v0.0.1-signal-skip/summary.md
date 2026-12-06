# v0.0.1 无信号批次不再堵死队列，存量游标切到 12-02

- 状态：部分交付（代码与数据已改；**未重启 3082，新代码尚未生效**，等主人重启后按 acceptance.md 验收）
- 范围：`plugins/dsh-evolution/src/dream.mjs`（跳过即推进）、`tests/dream.test.mjs`（+2 例）、`scripts/seed-cursors.mjs`（一次性游标迁移）、`docs/dream.md`（行为与迁移说明）、`$DSH_HOME/evolution/dream/<subject>/dream.json`（已备份）
- 验证：dream 用例 34/34、插件全量 37/37；dry-run/apply 输出见 verification.md；迁移后离线复算队列 48→9 会话、441→82 条
- 未验证：重启后的真实自动做梦（10:23 那次）、提案链路、下一次 `insufficient_signal` 的真实跳过
- 下一步：主人 `npm run stop && npm start`，按 acceptance.md A1–A3
- 回滚：`node plugins/dsh-evolution/scripts/seed-cursors.mjs --revert`；代码 `git checkout plugins/dsh-evolution/src/dream.mjs plugins/dsh-evolution/tests/dream.test.mjs`

## 改了什么

1. **无信号批次算「看过」**：`createDreamService().run()` 在自动模式下被 `insufficient_signal` 拦下时，先把这一批的 cursors 推进到各会话的最新一条原话，再返回 `skipped`。此前 skip 路径只写 `lastCheck`，游标不动 → 每个 15 分钟检查点重扫同一批、永远被它挡住，面板只显示「新的原话里没有纠正或偏好信号」，整条链静默停住。
2. **短尾巴保持不动**：`insufficient_evidence`（<5 条）仍然不推进——那说明整个剩余队列不足 5 条，材料以后还会长；吞掉就真丢了。
3. **一次性游标迁移**：新增 `scripts/seed-cursors.mjs`，把指定切点之前的原话在账本里标成已读。本次切点 **2026-12-02T00:00:00+08:00**，47 个历史会话写入游标（其中 41 条前进），账本从 6 条游标变 47 条；备份 `dream.json.bak-2026-12-05T01-09-37.422Z`。

## 影响面

- 行为变化只在「自动模式 + 批次无信号」这一格：不再原地卡死，代价是这一批原话永远不会再进梦（它们本来也不含纠正/偏好）。
- 队列排序没动，仍是 `docs/dream.md` 的「按会话里最早的新消息排空」；迁移只是把历史欠账清掉，不改变后续顺序。
- 数据变化只写 `dream.json` 的 `cursors`，不动 `runs`、`lastCheck`、人格与候选；迁移脚本 atomic write + 备份，可 `--revert`。
- 需要重启 3082 才会加载新代码；迁移后的账本在重启前就会被下一次 15 分钟检查读到（只影响 `lastCheck` 时间戳，不覆盖 cursors）。

## 未验证

- 重启后第一次自动做梦（约 10:23）：是否按预期读到 12-02~12-05 的 32 条、是否产出提案。
- `insufficient_signal` 跳过是否在真实账本上触发一次（本次只覆盖了单测路径）。
- 迁移脚本只在当前 `session.v4.jsonl.zstd` 布局上跑过；将来 session 文件格式变了，脚本要先改。

## 备注

- 首梦（08:22:54）是正常的 `empty`：6 会话 / 19 条原话、1 次调用、4.8 秒，梦话与理由都已存档。它不是失败，只是材料来自 11 月。
- 本次没有提交，也没有推送；根仓与子仓工作区在改动前是干净的。
