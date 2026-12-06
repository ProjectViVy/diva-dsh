# v0.0.2 空梦不再吃掉 12 小时窗口

- 状态：代码与测试完成，**待重启 3082 载入**（v0.0.1 的 A 已经由本次重启载入）
- 范围：`plugins/dsh-evolution/src/dream.mjs`（`dreamGate` 的 12h 判定）、`plugins/dsh-evolution/tests/dream.test.mjs`（+1 例断言组）、`docs/dream.md`
- 验证：插件 37/37；用真实账本离线复算 10:30 的 gate 由 `cooldown` 变 `eligible`；手动梦已在真机跑通（见下）
- 未验证：重启后的自动做梦节拍（12:33 那次）
- 下一步：主人再重启一次；之后空梦 2 小时即可再梦
- 回滚：`git -C plugins/dsh-evolution checkout -- src/dream.mjs tests/dream.test.mjs`；根仓 `git checkout -- docs/dream.md`

## 问题

v0.0.1 验收时（10:30 重启）发现：08:22 那次**空梦之后，面板仍显示「冷却中（12 小时）」**，下一次要等到 20:22 —— 与 `docs/dream.md` 写的「空冷却 2 小时」、以及 `dreamGate` 注释里「空梦不占它刚清掉的窗口」都不符。

## 根因

`settle()` 对**所有非失败结局**都写 `lastCompletedAt`，空梦/`skipped` 另外再写 `lastEmptyAt`（两个时间戳相同）。`dreamGate` 的顺序是：

```
cooldown_empty（2h，读 lastEmptyAt） → 退避 → cooldown（12h，读 lastCompletedAt） → …
```

2 小时一过，`cooldown_empty` 失效，紧接着的 12 小时判定用同一个时间戳把它重新关掉 —— **短冷却被长冷却吃掉**。单测里构造的 `lastEmptyAt` 状态没有同时带 `lastCompletedAt`，所以一直是绿的。

## 改了什么

1. `dreamGate` 新增 `empty`/`spent`：只有当**最近一次完成晚于最近一次空梦**（即真的出过提案）时，才吃 12 小时窗口；空梦/跳过走 2 小时。
2. 单测补上真实形状（completed 与 empty 同一时刻）：3 小时前的空梦 → `eligible`；3 小时前的出提案梦 → `cooldown`。
3. `docs/dream.md` 的触发表把「一次完整的梦 12 小时」改成「**出了提案** 12 小时；空梦/跳过 2 小时，不占 12 小时窗口」。

## 影响面

- 行为差异只在「上一次是空梦/跳过、且已过 2 小时」这一格：从继续等 12 小时变成可以再梦。
- 出过提案的梦仍是 12 小时冷却；失败仍是指数退避（逻辑未动）。
- 账本字段与语义不变（`settle` 仍同时写两个时间戳，改的是判定）。
- 需要重启 3082 才生效；重启前当前进程仍按旧的 12 小时走（下一次自动梦 22:33）。

## 未验证

- 重启后 12:33（手动梦之后 2 小时）那次自动梦是否真的触发。
- 插件 reload 后 effect 定时器行为未变（未动调度代码）。

## 备注

- 10:33 已用面板的「现在做一次梦」手动跑了一次，真机验证了 v0.0.1 的 B：读到 **6 会话 / 33 条** 12-02~05 的原话，3.6 秒，`empty`，无候选。梦话见 verification.md。
