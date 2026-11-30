# 验证记录 — DV-MEM-005

## 1. 基线确认（改动前）

用真实卡数据（57 条记录）跑 `filterMemoryRecords`：

| 渲染模式 | 可见数 | 简报可见 |
| --- | --- | --- |
| 私聊 | 1 | ❌ |
| 群聊 | 55 | ✅ |
| 无 key | 0 | ❌ |
| platform=all | 57 | ✅ |

`memory/data/memory-card-prompt-qq.md` = **0 字节**；
`memory/data/memory-card.json` = 57 条、`updatedAt` 2026-11-29T18:48:36Z（写入是活的）。

## 2. 改动后矩阵（模拟 recap 全部改为 local）

```
私聊            可见  57 | 简报可见: ✅
群聊            可见  56 | 简报可见: ✅
无key          可见  56 | 简报可见: ✅
B站            可见   0 | 简报可见: ❌（正确：local 绝不外发）
platform=all  可见  58 | 简报可见: ✅
```

## 3. 抓到的真 bug（回归）

第一版实现把 `local` 判定写在了群分支 `record.source === 'manual'` **之后**：

```js
if (currentGroup) {
  if (record.source === 'manual') return true;   // ← 先命中
  if (record.scope === 'local') { ... }          // ← 永远到不了
}
```

后果：任何带 `conversationKey` 的 `manual`/`local` 记录（例如绑定 `group:101` 的本机记录）
会被放行到**所有**群会话，A 群内容泄漏进 B 群。

被新增测试 `a local record still honours its own conversation key when it has one` 当场抓到
（`actual` 里出现了本不该出现的「绑定 101 的本机记录」），已改为在 `manual` 判定**之前**
先处理 `local`。这条测试保留为回归网。

## 4. 测试结果

### 单文件

| 文件 | 结果 |
| --- | --- |
| `tests/memory-context-isolation.test.mjs` | 8/8（新增 4） |
| `tests/memory-card-prompt.test.mjs` | 11/11（新增 2） |
| `tests/actmem-recap.test.mjs` | 39/39（新增 2） |

### 全量

```
tests 1778
pass  1771
fail  0
skipped 7
```

对照基线（本轮开工前）：1763 过 / 0 失败 / 7 跳过。**+8 项用例，0 回归。**

### 端到端（真实卡数据，无 key 会话）

- 渲染 1953 字，含「归队简报」✅
- 小节：`## 最近记得的 | ## 正在模糊的事`
- B 站渲染：0 条 ✅

## 5. 未验证

- **3082 真机效果**：当前跑的是重启前的旧进程，`memory-card-prompt-qq.md` 该文件
  本轮结束时仍为 0 字节是**预期**的（进程内还是旧代码）
- **历史 57 条 recap 不会自动迁移**：它们的 `scope` 仍是 `qq`，新默认值只影响重启后
  新写入的条目。要不要写一次性迁移，待主人拍板
- QQ 链路（`sessions.json` 只有 1 条映射）按主人说法归入后续大更新，本轮未动
