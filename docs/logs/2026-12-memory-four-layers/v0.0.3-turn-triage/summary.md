# 记忆卡分诊：往后合并（skip / new）

日期：2026-12-12 ｜ 条目：DV-MEM-015 ｜ 状态：实现 + 46 例测试完成，待重启 + Ctrl+F5 验收

## 为什么要加

主人 04:0x：每轮都成卡对短会话不友好——「你好」也占一张卡；被打断的轮次也会写。
要求**全部做往后合并**：不单独成卡的轮次，内容由**下一张卡**综合；判定器放 ActMem 自己这里（不碰心流）；
先用普通模型，Jev 的 key 之后再接；本轮顺手测「判定失败回退」。

## 先纠正一个事实

动手前查了会话日志（解出 160 帧）与 `actmem-recap` 账本，主人说「打断不生成卡」，实际是三件事：

| 层 | 实际 |
| --- | --- |
| 触发 | `turn/end` 有，`reason.kind = aborted`（日志 seq 210），recap 照常跑 |
| 卡 | **生成了**（`recaps.jsonl` turn 4 有记录，gist 正确） |
| 界面 | 看不到（打断轮半截回复不渲染尾部卡位） |
| raw | **写错了**：turn 4 的 raw 记成了 turn 3 的原文（`recentExchanges` 在打断轮凑不成一对，退回去把上一轮又写一遍） |

所以这次除了分诊，还修了 raw 这个真 bug。

## 做了什么

**`src/decide.mjs`（新）** —— 判定器，两档 `skip` / `new`：

- `normalizeDecideConfig()`：`enabled` / `provider` / `model` / `maxTokens: 200` / `timeoutMs: 20000` / `contextTurns: 3`；
  `provider` / `model` 留空 = 跟会话当前路由。
- `buildDecidePrompt()`：本轮状态 + 他的原话 + 我的回复（标注「被打断，不是完整结论」）+ 上一张卡摘要 + 未成卡轮次。
- `parseDecision()`：只认 `{"decision":"skip|new","why":"…"}`；空 / 非 JSON / 未知值 / 多余键各有明确 `code`。
- `decideTurn()`：`reason.kind !== 'completed'` **不花模型调用**直接 skip；判定失败（超时、调用失败、解析失败）
  **回退 `new`**，带 `fallback: true` 与失败码——失败不伪装成 skip。

**`src/index.mjs`**

- `onSessionEvent` 读 `turn/end` 的 `reason.kind` 作为 `status`，传进 `run`。
- `generateAndStore` 在 `auto` 路径先分诊；skip 时：写 `cards.jsonl` 墓碑、`recaps.jsonl` 记 `trigger:'skip'`、前移覆盖游标、
  不写 ActMem 卡与宫殿条目。`decisions.jsonl` 每轮记一条审计（`decision` / `fallback` / `code` / `elapsedMs`）。
- `store` 加 `latestCard()`（跳过 skip 记录找最近真卡）与 `recentSkips()`（给下一张卡提示要综合哪几轮）。
- **`thisTurnExchange()`（新，导出）**：按 `turn/start` 定位本轮，取 `user/message`（`source.kind === 'user'`）与
  `assistant/message`（`turn` 匹配、带 `interrupted`）。`captureRaw` 改用它；没有 `turn/start` 的旧日志退回原行为。

**`src/cards.mjs`** —— `appendSkipRecord()` 墓碑（同轮只写一次）；读模型放行 `skipped: true` 且带 `turn` 的行。

**`src/client.js`** —— 精确匹配到墓碑就静默（不显示、不白等 45 秒）；正常卡照旧。

**`src/prompt.mjs`** —— 写卡提示加「未成卡的轮次」段：被打断的回复不是结论；前后说法以最后为准，gist 里写「更正：…」。

**`src/raw.mjs`** —— 记录可带 `interrupted: true`，下游能分辨半截回复。

文档：`README.md` 新章「分诊：往后合并」+ 失败模式 + 配置；`cordis.patch.yml` 补 `decide.*` 注释。

## 取舍

- **不回头改旧卡**（不 update、不 forget）：往后合并的全部含义是「让下一张卡综合」，旧卡是历史留痕。
- **判定失败回退 `new`**：错判成 skip 的代价是漏记忆，错判成 new 的代价只是一张噪音卡。两边不对称，所以往 new 偏。
- **普通模型先跑**：默认跟会话路由，不新增依赖；Jev 的 key 到了只需填 `decide.provider` / `decide.model`，
  接入评估见 `docs/research/jev-decision-model.md`。
- **打断轮不花调用**：`aborted` / `interrupted` 直接 skip，内容留给下一张卡。

## 没做

- Jev / 决策模型接入（等 key；接入评估已出）。
- 「同话题滚动合并」（只留最新一张）：先看 skip 能不能把噪音压下去，不做多余机制。
- 宫殿条目的删除：只读归档，只增不减，这是产品定位。
