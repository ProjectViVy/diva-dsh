# 验证

## 复现（改动前，真实状态副本）

现场 `.artifacts/dsh-home/laputa`：head = r4（`RELATIONSHIP.MD` 9 行），草稿 = r2 的 5 个文件 + 主人手写的 `REDLINE.MD`（18 行）。

对副本调 `publishDraft`（等价于点「发布草稿」）：

```
publish ok -> r5
RELATIONSHIP lines after: 7
LINES SILENTLY DELETED: [
  "- 他会采纳我提的改法（「按你的建议再来一个版本吧」）……",
  "- 他在关键处会把决定摊开来一起讨论，不是通知我结果，也不替我定形状……"
]
```

`assertDraftNotStale` 放行，因为它只判「草稿整份恰好等于某个旧版本」，而这份草稿等于任何版本都不是。

同一现场那条 pending 候选 `dba6e53e…` 的面板 diff（改动前）：

```
candidate base = 3 | reviewedAgainst = 4 | rebased = true
diff  RELATIONSHIP.MD +1 -1        ← 审阅者看到的是一行被删
```

批准后 live 实际是 10 行、两行都在。即：**显示假删除，真实不删除**；而随后一次「发布草稿」才真的删。

## 改动后（同一份真实状态副本）

```
head r4 | RELATIONSHIP lines: 9
draft RELATIONSHIP lines: 7
V1 PASS: 发布被拒 -> persona_draft_stale | RELATIONSHIP.MD in the draft is still r2, but the current revision is r4
   head 仍是 r4 | RELATIONSHIP lines: 9
V4 cand b77e30bc | rebased [] | merged [] | conflict [] | diff RELATIONSHIP.MD +1 -0
V4 cand dba6e53e | rebased ["RELATIONSHIP.MD"] | merged ["RELATIONSHIP.MD"] | conflict [] | diff RELATIONSHIP.MD +1 -0
```

批准那条候选（V5）：

```
V5 decide -> approved | rebased ["RELATIONSHIP.MD"] | merged ["RELATIONSHIP.MD"] | draftSynced true
   head r5 | RELATIONSHIP 10 lines
   lines deleted by approval: []
   draft == live ? true | draft RELATIONSHIP lines: 10
```

再按一次「发布草稿」（此时草稿里还有主人手写的 REDLINE，属合法前进编辑）：

```
MISSION.MD       lines 6  -> 6  | 丢失行: []
IDENTITY.MD      lines 19 -> 19 | 丢失行: []
RELATIONSHIP.MD  lines 10 -> 11 | 丢失行: []
REDLINE.MD       lines 2  -> 18 | 丢失行: []
DREAM.MD         lines 10 -> 10 | 丢失行: []
DARK.MD          lines 10 -> 10 | 丢失行: []
final head r6
```

REDLINE 2 → 18 是主人手写内容被发布，不是删除；六个文件零丢失行。

## 单测

```
$ cd plugins/dsh-laputa && npx vitest run
 Test Files  17 passed (17)
      Tests  302 passed (302)
```

290（改动前基线）+ 12 新增。

## 反向对照

把 `mergeLineChange` 换回旧的整文件语义重跑：

```
× replays only the proposal's own lines when the owner changed a different line
× refuses two proposals that change the same line
× replays a one-line append when the same proposal would otherwise conflict
× replays disjoint line edits instead of refusing the whole file
× treats a missing final newline as the same line, not as a rewrite of it
× returns null rather than a partial script when the diff cannot finish
Tests  6 failed | 296 passed (302)
```

两向都被抓住：不相交的改动**该合却拒**（3 条），以及**合并语义本身**（换行、截断、同基追加）。恢复后 302/302。

## 静态检查

```
$ npx tsc -p tsconfig.json --noEmit      # 无输出
$ npm run lint
src/revision.ts:1138:75: warning unicorn(no-new-array)   ← 既有，位于未改动的 lineDiff
$ npm run build                          # 通过，lib/types 重新生成
```

## 根仓全量

```
$ npm test
ℹ tests 2118
ℹ pass 2066
ℹ fail 45
```

去重后 46 条失败名（去掉耗时）与**回退本次改动后的基线逐字相同**：

```
$ comm -13 baseline.txt after.txt   # 新增失败
$ comm -23 baseline.txt after.txt   # 消失的失败
（两者皆为空）
```

失败全部落在 `surfcore-*` / QQ / B站 / 桥接那批（其他会话正在进行的 surfcore 拆除），无一条涉及 laputa / persona / candidate。

根仓 laputa 相关单跑：

```
$ node --test tests/laputa-panel.test.mjs tests/laputa-setup.test.mjs tests/ownership-boundaries.test.mjs
ℹ tests 44   pass 44   fail 0
```
