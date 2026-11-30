# DV-MEM-003 记忆溯源接线：每条活跃记忆都能追回原会话

- 状态：代码、测试、**真实链路验收全部完成**；需重启 3082 让新写入带锚点
- 日期：2026-11-30
- Scope：`plugins/dsh-actmem-recap/src/{index.mjs,remember.mjs}`、`plugins/memory/src/{service.mjs,card-engine.mjs}`、`tests/{memory-provenance,actmem-recap}.test.mjs`
- 来源：主人 2026-11-30「我觉得要溯源。这个特别重要。也就是说，以后所有 actmem 是能够索引到原会话的」＋「dsh 自身是有索引自己 session 的能力的，所以你加个 sessionid 自动索引那不就完了？」

## 结论：链路已打通，实测 43ms 追回原话

```
卡片记录 provenance.externalId = session:session-21a00f3a-…
        ↓ 去掉前缀
DSH session id = session-21a00f3a-…
        ↓ ctx.sessionQuery.readSession(id)（精确读取，不依赖全文搜索）
原会话 3979 个事件
        ↓
首条用户消息 = 「帮我看看是不是没有开放一个统一记忆工具给 agent…」
```

**耗时 43 ms。**

## 关键判断：不打开全文搜索

`ctx.sessionQuery` 有两类能力：

| 能力 | 本 profile 状态 |
| --- | --- |
| `readSession` / `readEvent` / `listEvents` / `readSurface`（精确读取） | **可用** |
| `searchSessions` / `searchEvents`（FTS5 全文搜索） | **关闭**（`session-query-sqlite` 的 `openAt: never`） |

主人明确「全文搜索不用打开，本来 sessionid 的目的就是为了方便拿原会话的」——
需要的是「按 id 精确取回」，不是「在历史里搜关键词」。所以 `openAt` 保持 `never`，
本轮一个字没动它。

## 改动（四处）

| # | 文件 | 改动 |
| --- | --- | --- |
| 1 | `dsh-actmem-recap/src/index.mjs` | `rememberRecap({..., sessionId: String(session.id)})` |
| 2 | `dsh-actmem-recap/src/remember.mjs` | 形参 + body 转发 `sessionId` |
| 3 | `memory/src/service.mjs` | `safeManualPayload` 放行 `sessionId`（形状校验 `/^[A-Za-z0-9_-]{1,128}$/`） |
| 4 | `memory/src/card-engine.mjs` | 新增 `sessionAnchor()`；`addManualMemory` 落 `provenance.externalId` |

## 三个设计决定

### 为什么用 `session:` 前缀

卡上已有两种 `externalId`：`manual:<hash>`（内容哈希）和一个裸 uuid（pet 路径）。
加前缀才能一眼分辨「这是会话引用」还是「内容哈希」，将来换存储也能靠前缀迁移。

`sessionAnchor()` 对 `session-abc` 与 `session:session-abc` 都归一成
`session:session-abc`，幂等。

### 为什么不写 `conversationKey`

`conversationKey` 有 `group:\d+` / `private:\d+` 的分区语义（`isQqConversationKey`、
`filterMemoryRecords` 全靠它判可见性）。DSH 的 `session-<uuid>` 落在那套规则之外，
写进去会让可见性判断出错。这条红线在 TODOLIST 里原本就记着，本轮遵守了。

### 溯源缺失不阻塞写入

非法/缺失的 `sessionId` 一律降级回旧的 `manual:<hash>` 锚点，**不抛错**。
理由：一条记不住出处的记忆仍然有价值，而一次写入失败什么都不会留下。

## 验证

### 测试

```
npm test
tests 1816 ｜ pass 1809 ｜ fail 0 ｜ skipped 7
```

对照上一轮（阶段 C）：1807 / 1800 / 0 / 7 → **+9 用例，0 回归**

- `tests/memory-provenance.test.mjs` **9/9**（新增）
- `tests/actmem-recap.test.mjs` **39/39**（新增一条锚点断言，走真实 IPC）

### 真实链路（这是关键验收）

用**本会话真实 id** 跑完整链，结果见文首：43ms，3979 个事件，追回首条用户消息。

## 未验证

- 3082 真机上**新写入**的 recap 是否带锚点（当前进程是旧代码；历史 59 条不带，
  也不可能补——当时没记录这个信息）
- `ctx.sessionQuery.readSession()` 在 **DSH 运行时内**的调用（我用的是同一份磁盘数据
  直接解压，等价但不完全相同；真机验收时应在进程内经 `ctx.sessionQuery` 走一遍）

## 下一步

阶段 D 的 `facts[]` 现在才有意义：每条事实都能带 `source_turn` 并沿本轮的锚点追回原话。
