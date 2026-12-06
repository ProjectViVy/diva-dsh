# v0.0.5 提案基线过期不再一律拒绝：只重放提案自己的改动

- 状态：代码、测试、构建完成（`lib/` 已重建）；**需重启 3082 载入**
- 范围：`plugins/dsh-laputa/{src/revision.ts,src/candidates.ts,tests/candidates.spec.ts}`
- 验证：laputa 全量 **290/290**（含新增 3 例）、`tsc` 干净、`npm run build` 通过；evolution 相关 152/152 未受影响
- 未验证：真机上那条被拒的 IDENTITY 提案重启后能否批准
- 回滚：`git -C plugins/dsh-laputa checkout -- src/ tests/` 并重建 lib

## 现象

2026-12-05 13:30 左右，主人在「人格 → 提案」批准第一条（IDENTITY，slogan）后，再批准第二条（RELATIONSHIP）报：

> proposal base revision is no longer current —— 当前人格或草稿可能已改变，请重新生成提案。

两条提案都基于 revision 2；第一条批准产生了 revision 3，第二条的基线就"过期"了。而两条改的是**不同文件**、内容也**不重叠**，本可安全合并。

## 根因

`RevisionStore.publishCandidate` 要求 `expectedBaseRevision === current.revision`，否则抛 `revision_conflict`；决策层 `PersonaCandidates.decide` 无任何重放能力。这是"全有或全无"的保守设计：宁可让人重新生成，也不替人合并。

## 改了什么

1. **新增 `publishCandidateChange`**（revision.ts）：不再要求基线等于头版本，而是把提案**自己的改动**重放到今天的文件上：
   - 提案是「只在原文件末尾追加」（`proposed.startsWith(base)`）→ 追加到**今天文件的末尾**，别人的追加都在，零冲突；
   - 其他改动（替换/删除某些行）→ 这些行必须在今天的文件里**唯一出现**，否则拒绝（"proposal overlaps a newer edit"），绝不猜位置；
   - 提案没碰的文件 → 今天的内容原样保留。
2. **保留两条硬边界**：
   - 未发布的草稿如果在**提案没碰的文件**上被改过 → 拒绝（否则批准后草稿会永远落后）；
   - 决策记录新增 `rebased`（哪些文件被重放）。
3. **`detail()` 改成对标今天的版本出 diff**（`reviewedAgainst` 字段），评审时看到的就是批准会发生的结果；`rebased` 标记该提案需要重放。

## 影响面

- 之前"基版本过期 → 请重新生成"的路径只在**改动本身冲突**时才发生。
- 并发追加同一文件不再互相顶掉：两条都保留。
- 版本仍是线性递增（每次批准一个 revision），历史不可变。
- 只影响人格候选的批准路径；其余 publish / rollback 未动。

## 未验证

- 真机：重启后批准那条 `e244560e…`（IDENTITY，基线 2）是否成功，以及人格面板上「已按今天的版本重放」的展示（面板文案未改，仅 API 字段新增）。
- 跨文件的并发批准只覆盖了"追加 + 替换"两类，混合场景（一次提案改多个文件）未单独造例。
