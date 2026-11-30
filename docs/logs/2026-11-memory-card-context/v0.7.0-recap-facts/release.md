# 发布记录 — DV-MEM-008

## 行为变更（需要知会）

**摘要默认不再进记忆卡。**

| 面 | 变更前 | 变更后 |
| --- | --- | --- |
| 记忆卡 | 每轮一条「归队简报」摘要 | **只有 facts**；摘要不进卡 |
| `recaps.jsonl` | 有摘要 | **不变**，仍完整记录 |
| MemPalace 归档 | 有摘要 | **不变** |
| `/recap last` | 可看摘要 | **不变** |
| 注入上下文 | 流水账占满 `recent` 板块 | 事实为主 |

恢复旧行为：`card.writeSummaries: true`（无需改代码）。

## 新增契约

### 模型输出

```jsonc
{"summary": "...", "next_action": "...",
 "facts": [{"text": "...", "importance": 60, "source_turn": 3}]}
```

### 卡片记录（facts）

```jsonc
{
  "source": "manual",
  "scope": "local",
  "tags": ["fact", "recap"],
  "title": "记忆 · 2026-11-30 17:00 · 第 3 轮",
  "importance": 60,
  "provenance": { "source": "manual", "at": "...", "externalId": "session:session-<uuid>" }
}
```

### 配置

| 字段 | 默认 | 含义 |
| --- | --- | --- |
| `card.writeSummaries` | `false` | 摘要是否进卡 |
| `card.maxFacts` | `5` | 一次最多收几条事实 |
| `card.factImportance` | `60` | 模型没给重要度时的缺省 |

## 新增 API

```js
// parse.mjs
export const DEFAULT_MAX_FACTS = 5
export const FACT_MAX_CHARS = 200
export const FACT_DEFAULT_IMPORTANCE = 60
export function normalizeFact(raw, maxChars) → { text, importance, sourceTurn } | undefined

// remember.mjs
export async function rememberFacts({ home, facts, at, sessionId, config }) → { stored, failed, skipped }
export function factTitle({ at, turn }) → string
```

`parseRecap()` 返回值新增 `facts` 字段（**向后不兼容的返回形状变化**，
本仓有断言依赖它，已同步）。

## 兼容性

| 面 | 影响 |
| --- | --- |
| 旧 `recaps.jsonl` 记录 | 无 `facts` 字段，照常可读 |
| 卡上已有的 58 条摘要记录 | **不动**，仍在卡里，仍会按规则衰减 |
| 模型输出不带 `facts` | 降级为空数组，简报照常成功 |
| 面板 / HTTP 路由 | 未改动 |
| 全文搜索 | 未开启，未触碰 |

## 不涉及

- DSH 上游、SurfCore、mempalace：未触碰
- `anchors` 配额：保持 5
- 常驻：facts 不自动 pin，仍走 `memory_card_propose_pin` 人工批准

## 未提交

按仓库纪律，等主人说提交才提交。
