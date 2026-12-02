# 真机验收（需要主人执行）

```bash
npm run stop
node plugins/dsh-evolution/scripts/compact-manifest.mjs --home .artifacts/dsh-home --apply   # 若 DV-EVO-002 还没压过
node scripts/setup-continual-harness.mjs
npm run setup:components
npm start
```

然后正常聊：用一个会调用工具的会话，攒够 **≥10 次工具调用**（或 ≥3 个用户轮），停手等约 **110 秒**（20 秒让位 + 90 秒节流）。

## 判定

| # | 看什么 | 通过标准 |
| --- | --- | --- |
| W1 | `$DSH_HOME/evolution/daydream/<subjectId>/manifest.json` | 出现窗口记录；`verdict` 为 `noop` / `staged` / `refused` 之一 |
| W2 | 成本 | `noop` 的条 `calls === 1`；`staged` 的 `calls === 2` |
| W3 | 材料边界 | 窗口 `refs` 数量合理（几条到几十条），**没有整段工具输出** |
| W4 | 产出 | 若 `staged`：`harness/skill-owner/candidates/` 出现目录，「进化 → 审批」可见该候选 |
| W5 | 审批 | 批准并发布成功；发布后「条目」里能看到新技能 |
| W6 | 让位 | 用户每发一条消息，都不会立刻冒出窗口 |
| W7 | 退避 | 连续 5 个 `noop` 后，下一次窗口的间隔明显变长（≥3 分钟） |

## 失败时先看

1. `GET /dsh-evolution/api/daydream`：`config.enabled` 是否为真、`today` 是否已到上限；
2. 日志里 `[daydream] window failed: …`：常见是"模型服务不可用"（此时 AutoDream 仍应正常）或"JSON 不合约"；
3. 若候选在审批页点了发布却报基线冲突：说明 owner 的 `expectedDigest` 与磁盘版本不一致，检查是否有别的会话同时发布。

## 已知限制

- 没有 UI：只能在接口与 journal 里看。
- 一次窗口最多一条候选；同技能每天最多 3 条。
- 不做行为验证，面板上如实显示"未验证"。
