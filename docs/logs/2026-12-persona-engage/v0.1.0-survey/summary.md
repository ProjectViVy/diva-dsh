# 人格按会话激活（「和她一起」）· 汇总

- 版本：v0.1.0-survey
- 日期：2026-12-12 (Asia/Shanghai)
- owner：lead ｜ 性质：只读调研（**零代码 / 零配置 / 零 profile 改动**）
- 触发：主人 2026-12-12 03:5x「以后不是所有的会话都默认注入人格数据，mempalace 不用拔掉。在《寻找真心之旅》右侧加一个小按钮叫「和她一起」，这样的会话激活后才会加载人格数据。同时在进入正式聊天的顶部出现一个提示（她正在做）。已经开始的会话不允许再修改。」

## 做了什么

1. 读 laputa 的注入链路：`adapter.ts`（每 Agent 一份 `systemPrompt.section`，`text` 是函数、每轮重算）、`top-level.ts`（只 top-level、排除 worker preset）、`cache.ts`（未初始化改注入引导段）、`index.ts`（`enabled` 开关）、`http.ts`（`/dsh-laputa/api` 帮手与既有 loopback 校验）。
2. 读 DSH 侧两处关键语义：空文本 section 会被丢弃（`core/system-prompt/src/index.ts:343`）；`blank` = 没有跑过任何一轮（`api/session-controller/tests/session-list-blank.host.spec.ts:2,77-88`）。
3. 读 hero 的真实 DOM 与插槽：`ui-conversation` 的 `EmptyHero.tsx` / `ConversationContent.tsx` / `apply.ts`，并用运行态探针列出全部 `conversation.*` 插槽、确认 `conversation.hero.options` 与 `conversation.session.header.actions` 当前零占用、`standardProps` 含 `sessionId` 与 `useSession(s)`。
4. 确认标题文字是 CSS `::after` 画出来的（`theme.css:478-492`），标题右侧没有插槽；同子树 DOM 注入有先例（`brand.js` 的 5 个感叹号 + MutationObserver）。
5. 复核记忆面：mempalace 与 ActMem 记忆卡都是宿主级 provider（`mempalace/src/index.mjs:100-119`、`memory/src/card-prompt.mjs:179-187`），与人格解耦。
6. 评估「改成 agent preset」这条备选：读 preset 声明形状（`patches/superagent-router-delegation.patch.yml:14-17`）、默认 preset 与其 137 行组合（`bundle/web-app/presets/standard.patch.yml`、`web-app/cordis.patch.yml:617-620`）、「没指名 preset 就组合默认 preset」的语义（`agent-preset-registry/src/composition-inventory.ts:43`）、`select` 的「仅在首轮前可写」契约（运行态 `Service` 契约）。
7. 读 superagent 对 preset 的抢占逻辑（`sessions.ts:122-131`），确认它只碰 master / ticket 会话。

## 结论（8 条，详见报告 §0）

1. **能做，且不用改 DSH 本体、不用改 profile、不用新插件包**：人格本来就是「每 Agent 一份、每轮重算」的 provider，关掉 = 返回 `''`。
2. **锁有现成判据**：`blank`（没跑过一轮）；首轮后宿主返回 409，客户端也能直接用 `useSession(s => s.blank)` 禁按钮。
3. **按钮贴标题右侧无原生插槽**：走 DOM 注入（有先例），或退到原生空位 `conversation.hero.options`。
4. **顶部提示原生可做**：`conversation.session.header.actions` 一枚 chip。
5. **记忆不用拔**：mempalace 目录 / ActMem 记忆卡是另外两个 provider，与人格不共享开关。
6. **推荐方案 B**（laputa 自持按会话开关），不推荐新建 preset（方案 A：要复制 137 行组合、多一份升级漂移面、且 preset 是替换组合不是打标签）。
7. **迁移是硬要求**：不加老会话规则，本会话下一轮就会中途掉人格（推荐「创建时间早于切换点 → 视为已激活」）。
8. **代价**：宿主 ~120 行 + 客户端 ~150 行 + 单测 ~150 行；零 YAML；验证要重启 + Ctrl+F5。

## 待主人拍板（D1–D8）

D1 按钮落点（推荐：先原生位、再补 DOM 贴标题）｜D2 人格边界（推荐：只关 laputa 两段 + `laputa_init`）｜D3 老会话（推荐：按 cutover 兜底）｜D4 空会话能来回切（推荐：能）｜D5 提示形态与文案（推荐：标题旁 chip）｜D6 存储（推荐：单文件 `engagement.json`）｜D7 preset 路线（推荐：本轮不做）｜D8 无会话时按钮（推荐：先隐藏）。

## 交付物

- `docs/research/persona-engage-mode.md`（主报告：结论 / 现状证据 / 候选 A–C / 卡点 K1–K6 / 决策 D1–D8 / 实施落点 / 验证计划 / 未验证）
- 本日志目录四件套
