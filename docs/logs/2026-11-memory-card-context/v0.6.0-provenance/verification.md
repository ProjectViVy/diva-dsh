# 验证记录 — DV-MEM-003

## 1. 真实链路验收（核心）

用**本会话真实 id** `session-21a00f3a-f529-47b1-914f-52043253baa7` 跑完整链：

```
① 卡片锚点      : session:session-21a00f3a-f529-47b1-914f-52043253baa7
② 定位到会话目录: session-21a00f3a-f529-47b1-914f-52043253baa7
③ 事件总数      : 3979 ｜ 耗时 43 ms
④ 首条用户消息  : 「帮我看看是不是没有开放一个统一记忆工具给agent进行记忆操作…」
```

第 ④ 行正是本次对话的第一句话 —— **溯源确实回到了原话，不是回到了某个摘要**。

> 取证方式：用与 `ctx.sessionQuery` 同一份磁盘数据（`sessions/<workspace>/<id>/session.v4.jsonl.zstd`）
> 直接解压定位。等价，但不是进程内 API 调用；真机验收应在 DSH 运行时内经
> `ctx.sessionQuery.readSession(id)` 走一遍。

## 2. `sessionAnchor()` 归一化行为

| 输入 | 输出 |
| --- | --- |
| `session-abc-123` | `session:session-abc-123` |
| `session:session-abc-123` | `session:session-abc-123`（不叠前缀） |
| `abc` | `session:abc` |
| `""` / `"   "` | `undefined` |
| `../evil` / `has space` / `with:colon` | `undefined` |
| 200 字符 | `undefined`（超长拒绝） |
| `null` / `42` / `{}` | `undefined` |

## 3. 三个降级路径（都验证过不抛错、不丢记忆）

| 场景 | 行为 | 用例 |
| --- | --- | --- |
| 不传 sessionId | 保留旧 `manual:<hash>` 锚点 | `without a session id the legacy hash anchor is kept` |
| 传非法 sessionId | 记忆**照写**，锚点退回 `manual:` | `a rejected session id falls back to the legacy anchor` |
| 同一会话两轮 recap | 两条记录、同一个锚点 | `two recaps from the same session both carry the same anchor` |

## 4. 红线：不污染 `conversationKey`

```js
test('a session anchor is never written into conversationKey', ...)
  assert.ok(!String(stored.conversationKey ?? '').includes('session-'))
```

`conversationKey` 带 `group:` / `private:` 分区语义，`isQqConversationKey` 与
`filterMemoryRecords` 的可见性判断全靠它。DSH 的 `session-<uuid>` 写进去会破坏隔离。

## 5. 持久化往返

```js
test('the anchor roundtrips through the card file, so a restart does not lose it', ...)
  // 写 → 关掉 service → 用同一目录重开 → 锚点仍在
```

这条覆盖「重启后溯源还在」。

## 6. 端到端（走真实组件 IPC）

`tests/actmem-recap.test.mjs` 里那条 recap→记忆卡的用例是真起回环 HTTP 服务 +
真 memory service 的，新增断言：

```js
assert.equal(stored.provenance.externalId, 'session:session-card')
```

39/39 通过 —— 说明 `sessionId` 从 `index.mjs` 的调用点一路传到了卡上。

## 7. 测试结果

```
npm test
tests 1816 ｜ pass 1809 ｜ fail 0 ｜ skipped 7
```

| 文件 | 结果 |
| --- | --- |
| `tests/memory-provenance.test.mjs` | 9/9（新增） |
| `tests/actmem-recap.test.mjs` | 39/39（+1 断言） |

## 8. 未验证（诚实清单）

- **3082 真机新写入**：当前进程是旧代码，`/recap` 还没在新代码上跑过
- **进程内 `ctx.sessionQuery.readSession`**：我用磁盘等价数据验的，没在 DSH 运行时内调。
  真机验收应补：拿到锚点 → 在宿主进程里调一次 → 打印首条用户消息
- **历史 59 条记录**：不带锚点，且**无法补**——写入当时没有记录这个信息。
  它们的 `externalId` 是内容哈希，只能证明「内容一致」，不能定位会话
