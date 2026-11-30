# 发布记录 — DV-MEM-003

## 变更面

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-actmem-recap/src/index.mjs` | `rememberRecap` 调用传入 `sessionId: String(session.id)` |
| `plugins/dsh-actmem-recap/src/remember.mjs` | 形参接收 + body 转发 `sessionId`（带溯源注释） |
| `plugins/memory/src/service.mjs` | `safeManualPayload('add')` 放行 `sessionId`，形状校验 `/^[A-Za-z0-9_-]{1,128}$/` |
| `plugins/memory/src/card-engine.mjs` | 新增导出 `sessionAnchor()`；`addManualMemory` 接受 `sessionId` 并落 `provenance.externalId` |
| `tests/memory-provenance.test.mjs` | 新增 9 条 |
| `tests/actmem-recap.test.mjs` | 新增 1 条锚点断言 |

## 新增公开契约

```js
// plugins/memory/src/card-engine.mjs
export function sessionAnchor(sessionId) → 'session:<id>' | undefined
```

**输入容忍**：`session-abc` / `session:session-abc` 都归一成 `session:session-abc`。
**拒绝**：空串、空白、含空格/冒号/`..`、超过 128 字符、非字符串 → `undefined`（不抛错）。

## 数据形状

卡片记录新增（可选）：

```jsonc
"provenance": {
  "source": "manual",
  "at": "2026-11-30T08:50:00.000Z",
  "externalId": "session:session-21a00f3a-f529-47b1-914f-52043253baa7"
}
```

**无 schema 版本变更，无迁移**：
- 缺失 `externalId` 或 `manual:<hash>` → 一切照旧
- 历史记录不补、不改

## 兼容性

| 面 | 影响 |
| --- | --- |
| 既有调用方（不传 `sessionId`） | 行为**完全不变** |
| 历史记录 | 不动 |
| 卡片渲染 / 可见性判断 | 不受影响（`externalId` 不参与过滤） |
| 全文搜索 | **未开启**，本部署仍是 `openAt: never` |
| `conversationKey` | 明确不动（有 `group:`/`private:` 分区语义） |

## 不涉及

- DSH 上游、SurfCore 子模块：未触碰
- `session-query-sqlite` 配置：未改（全文搜索保持关闭）
- 历史数据迁移：不做，也做不到

## 未提交

按仓库纪律，等主人说提交才提交。
