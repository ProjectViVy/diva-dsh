# 验证

## 复现

一个临时用例（已删）连批两条同基提案：

```
A -> approved
B threw: proposal base revision is no longer current
```

A 产生 revision 3 后，B（基线 2、改的是另一个文件）被 `publishCandidate` 的 `expectedBaseRevision === current.revision` 拦下。

## 单测

```
$ cd plugins/dsh-laputa && npx vitest run
 Test Files  17 passed (17)
      Tests  290 passed (290)
```

新增/改写：

- `approves a proposal made against an older revision by replaying only its own change`：
  提案把 `IDENTITY.MD` 从 `identity` 改成 `reviewed identity`；期间主人发布了自己的修改 → r2 = `identity + owner edit`。
  批准后 → r3 = `reviewed identity + owner edit`，`rebased: ['IDENTITY.MD']`，`ownerRef.revision = 3`（**只换提案自己的那一行，主人新增的文字保留**）。
- `replays a one-line append when the same proposal would otherwise conflict`：
  两条同基追加提案都批准，头版本最终是 `identity\n- 第一条\n\n- 第二条\n`（各自原样追加，不互相顶掉）。
- `refuses when a draft edit changes a file the proposal leaves alone`：
  提案只改 IDENTITY.MD，草稿里 DARK.MD 被改过 → 批准仍拒绝（`draft changed`），头版本不变、候选保持 pending。
- `detail()` 对今天的版本出 diff 并给出 `rebased` 标记（同第一个用例断言）。

## 构建

```
$ cd plugins/dsh-laputa && npm run build
> tsc -p tsconfig.build.json   # 退出 0
```

## 未跑

- 真机重启后的批准（那条被拒的 IDENTITY 提案 `e244560e…`）。
- 一次提案改多个文件的混合场景。
- 面板界面对 `rebased` 的文案（API 已给字段，客户端未加展示）。
