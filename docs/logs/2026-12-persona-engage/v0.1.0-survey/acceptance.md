# 人格按会话激活 · 验收

性质：纯文档交付。验收 = 报告能独立读懂 + 决策可拍 + 每条证据可追。

## A. 报告结构（读）

| # | 检查 | 通过判据 |
| --- | --- | --- |
| A1 | 打开 `docs/research/persona-engage-mode.md` | §0 八条结论可独立读懂，不必先读别的文档 |
| A2 | §2 现状盘点 | 每条事实带 `路径:行号`；人格 / 记忆 / hero / 插槽 / blank / preset 六面齐全 |
| A3 | §3 候选 | B（推荐）/ A（preset）/ C（全局或首轮门）都有「代价 / 风险」 |
| A4 | §4 卡点 | K1–K6 每条能对到 §3 的方案或 §5 的决策 |
| A5 | §5 决策清单 | D1–D8 有选项 + 推荐 + 影响面；可一句话「按推荐来」 |
| A6 | §6 实施落点 | 只写面与文件，不含代码；明确「不做」清单 |
| A7 | §7 验证计划 | 单测 / 反向验证 / 真机 / 视觉四段都有可执行判据 |
| A8 | §8 未验证 | 单列 7 条，不混进结论 |

## B. 关键主张抽查（可复核）

| # | 主张 | 复核方式 |
| --- | --- | --- |
| B1 | 空文本 section 会被丢弃 | `deepseek-harness/packages/core/system-prompt/src/index.ts:343` |
| B2 | 人格是每 Agent 一份、每轮重算 | `plugins/dsh-laputa/src/adapter.ts:29-39,78-82,115-116` |
| B3 | 关人格不影响记忆 | `plugins/dsh-mempalace/src/index.mjs:100-119`、`plugins/memory/src/card-prompt.mjs:179-187`（都是宿主级独立 provider） |
| B4 | 标题右侧没有插槽 | `EmptyHero.tsx:137-158` + 探针 `Slots.listSubTree`（`conversation.hero.brand.mark` 在标题左） |
| B5 | 两个可用空位 | 探针：`conversation.hero.options` 0 占用、`conversation.session.header.actions` 0 占用，`standardProps` 含 `sessionId` |
| B6 | 「已开始」= 跑过一轮 | `api/session-controller/tests/session-list-blank.host.spec.ts:2,77-88` |
| B7 | preset 是替换组合，不是标签 | `agent-preset-registry/src/composition-inventory.ts:43` + `standard.patch.yml` 137 行 |
| B8 | 方案 A 的锁定归 DSH | 探针 `agentPresets.select` 契约：*before a session starts its first turn* |
| B9 | superagent 只抢 master/工单 | `superagent/src/app/sessions.ts:122-131` |

## C. 主人的动作

- 只回「按推荐来」= D1 C、D2 A、D3 A、D4 A、D5 A、D6 A、D7 A、D8 A。
- 或逐条改：「D1 选 B」「D3 改 B」等。
- 拍板前不应出现实现代码；若看到 laputa 的 `engagement.*`、`/engagement` 路由、hero 按钮被提前写，属违反本轮闸门。

## D. 实施后（拍板再执行）的验收要点

留给下一版日志，先记判据：

- 空会话点「和她一起」→ 首轮 prompt 无 `laputa:persona`；未点的空会话同样无人格；老会话仍有人格；已开始会话 POST 得 409。
- 顶部 chip 只在已激活会话出现；两处 UI 与宿主真值一致（不乐观更新）。
- 记忆仍在（mempalace 房间目录 + 记忆卡）。
- 重启后状态不丢；1440 亮/暗 + 460 窄屏无溢出。

## 未验证

同报告 §8 七条。其中 B4/B5 是探针与源码结论（未真机点过按钮），B6 只有 DSH 测试用例佐证（未在真实会话上逐例比对）。
