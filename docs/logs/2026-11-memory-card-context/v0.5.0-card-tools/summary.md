# DV-MEM-007 记忆卡工具 + 常驻提案

- 状态：代码与测试完成，**需重启 3082 载入新代码**
- 日期：2026-11-30
- Scope：`plugins/memory/src/{pending-pins.mjs,tools.mjs,service.mjs,internal.mjs,index.mjs}`、`plugins/memory/README.md`、`tests/{memory-card-tools,memory-pending-pins}.test.mjs`、`tests/actmem-recap.test.mjs`（修过期断言）
- 来源：主人 2026-11-30「手动 pin 应该有（现在有了）。然后模型也可以自己去调用一个提案生成的东西」＋「不用走自动了，多快好省，直接作为提案让人批吧」

## 设计：为什么常驻只能「提议」

`pinned` 是记忆卡里唯一的永久豁免（`targetClarity` 第一行 `return 'vivid'`），
配额只有 5 条。**自动 pin 在这个仓库里被主动删过**——`card-engine.mjs:1773`
记着原因：「一句 "111" 就能占住「永远不会忘的」」。

所以权限被拆成两半：

```
模型  --memory_card_propose_pin-->  pending-pins.json（排队，不生效）
用户  --面板 / 明确指令-------->  decidePin(approved) --> 真正 pin
```

模型拿不到任何直达 pin 的工具。

## 为什么自建账本而不接 Evolution

`records.mjs` 已声明 `CANDIDATE_KINDS` 含 `active_memory → actmem`，但：

- `dream.mjs` 只处理 `skill` / `persona`，`publishOwner` 也只接了 laputa
- **T4（发布前的四项 checks）全仓还没有产出方**，闸门没装好时再加一道口，风险不对称
- DV-EVO-001 的进化链路**真机还没验收过**

自建账本完全隔离；以后 AutoDream 也可以写进**同一份文件**——两份来源、一个队列、
一处审批。

## 已做

1. **`pending-pins.mjs`（新）**：提案账本的纯函数层
   - 理由必填（≥10 字）、同 `recordId` 幂等、已常驻/不存在记录拒绝
   - 30 天标 `stale` 但保留、待办列表有界（20 条）且新在前
   - 已裁决不可翻转（否则一次拒绝能被事后改成批准）
   - 账本损坏降级为空、原子写（temp + rename，0600）
2. **`tools.mjs`（新）**：4 个工具
   `memory_card_recall` / `_remember` / `_forget` / `_propose_pin`
   - `remember` 固定 `scope:'local'`
   - `propose_pin` 明确回「**现在还不是常驻**」
   - `render(_args, value)` 两参形式（仓库里踩过的坑）
3. **`service.mjs`**：`pendingPins` / `proposePin` / `decidePin` 三个方法 + `api.actmem` 门面暴露
4. **`internal.mjs`**：4 条 IPC（`/actmem/pin`、`/actmem/proposals`、`/actmem/propose-pin`、`/actmem/decide-pin`）
5. **`index.mjs`**：`ctx.inject(['tools'])` 接线，`tools`/`inject` 缺失时降级
6. README 新增工具与提案章节

## 本轮抓到的三个真 bug

| # | 症状 | 根因 | 影响 |
| --- | --- | --- | --- |
| 1 | 测试**挂死** | `decidePin` 在 `serial()` 队列内又调 `api.action('pin')`（也排队）→ 等自己 | 生产上任何一次「批准常驻」都会死锁 |
| 2 | 写入的 `scope` 变成 `qq` | `service.mjs` 的 `safeManualPayload` 白名单只认 `bili`/`shared`，`local` 被**静默降级** | 阶段 A 的 `local` 只改了 card-engine，写入口漏了 |
| 3 | `recall` 查不到记录 | 过滤条件写成 `retiredAt === undefined \|\| null`，而实际值是**空字符串** | 所有工具读卡都返回空 |

第 1 个最危险：它是**死锁**，不是报错。已把 `action()` 的实现抽成 `runManualAction`，
让队列内的调用复用内部实现而不是重新入队。

## 验证

- `npm test`：**1807 项 1800 过 0 失败 7 跳过**（阶段 B 结束时 1781/1774，本轮 +26 用例）
- `tests/memory-card-tools.test.mjs` **12/12**（含「提议不改变 pinned」核心断言）
- `tests/memory-pending-pins.test.mjs` **14/14**
- 顺带修了 `tests/actmem-recap.test.mjs` 一条**阶段 A 遗留的过期断言**（scope 仍写 `qq`）

## 未验证

- 3082 真机：4 个工具是否出现、`propose_pin` 的提示语是否足以让模型不滥用
- 面板「待确认常驻」界面**本轮没做**，目前靠 agent 读 `pendingPins()` 给用户听
- 常驻位是否真的被用满（现在卡里 0 条 pinned，还没有真实提案）

## 下一步

阶段 D（recap `facts[]`）未开工；`anchors` 配额保持 5。
