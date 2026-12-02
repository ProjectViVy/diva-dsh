# 发布与回滚：DV-MEM-011

## 影响面

| 面 | 变化 |
| --- | --- |
| 用户可见 | 记忆面板「最近记忆」按时间显示最新 5 条（原来按重要度）；空闲会话会自己补一份简报 |
| 写入节奏 | 新增每 60 秒一次的空闲扫描（只读判据，命中才调模型）；失败也按 `delayMs` 节流 |
| 数据 | `temp.jsonl` 下次写入会从 113 行压到约 44 行（删掉 70 条已被 recap 覆盖的原文）；卡片数据不动 |
| 卡内容 | 不再新增 `dream-*` / `worker-*` / `orchestrator-*` 的简报 |
| 重启要求 | **有**：`plugins/memory` 与 `plugins/dsh-actmem-recap` 都是常驻进程；面板另需硬刷新 |

## 上线步骤

1. `npm run stop && npm start`
2. `npm run status` 记端口
3. 硬刷新记忆面板（Cmd+Shift+R）
4. 触发任意一轮对话，让 temp 写入一次，看 `wc -l .artifacts/dsh-home/actmem-recap/temp.jsonl` 是否从 113 降到 40 余行

## 回滚

1. **只关空闲扫描**（不改代码）：profile 配置里设 `sweepIntervalMs: 0`。回到「只在 turn/end 触发」的行为。
2. **回滚代码**：两个子仓各 revert 一个提交 + 根仓 revert（TODOLIST/日志/测试）。`temp.jsonl` 不需要回滚——被删掉的是已覆盖的原文，本来就看不见；如果确实要找回，卡上有对应的简报。

## 已知残余风险

- **扫描与 `turn/end` 可能撞车**：`inFlight` 挡并发，`lastAttemptAt` 挡重试；两个闸都在，最坏情况是同一会话在 60 秒内多算一次轮次门槛。
- **会话引用常驻**：`sessions` Map 现在存 `session` 引用，随会话数增长；与既有 `sessions` 台账同量级，不做淘汰。
- **面板改动依赖硬刷新**：不刷新会看到旧排序，容易再次误判成「没进卡」。
