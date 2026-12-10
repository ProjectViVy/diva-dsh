# 部署

## 改动落在哪

全部在子模块 `plugins/dsh-laputa`（未提交）：

```
 src/candidates.ts        | 132 +++++++++++++++++++---------
 src/client.js            |  35 ++++++++-
 src/revision.ts          | 195 ++++++++++++++++++++++++++++++++--------
 tests/candidates.spec.ts | 111 +++++++++++++++++++++++----
 tests/revision.spec.ts   |  84 +++++++++++++++++++++++++-
```

另有 `vitest.config.ts` + `tests/isolate-home.ts` 是**其它会话**留下的，本次未碰、未 stage。

## 需要重启

- `lib/` 已用 `npm run build` 重建（该目录被 `.gitignore` 排除，不随 git 走）。
- 宿主是常驻进程，**必须重启 3082 才会加载**新 `lib/`。重启由主人执行：
  `npm run stop && npm start`。
- **不要在建档会话里执行**——会杀掉会话自身。

## 怎么确认新代码真的生效

```bash
cd plugins/dsh-laputa
node -e 'const r=require("./lib/types/revision.js");console.log(typeof r.mergeLineChange, typeof r.replayOneLineAppend)'
# 期望：function undefined
```

`replayOneLineAppend` 已删除；若仍打印 `function`，说明 `lib/` 没重建或宿主缓存了旧模块。

## 回滚

改动未提交，直接丢弃即可：

```bash
cd plugins/dsh-laputa
git checkout src/revision.ts src/candidates.ts src/client.js tests/candidates.spec.ts tests/revision.spec.ts
git status --short          # 应只剩 vitest.config.ts / tests/isolate-home.ts
npm run build               # 让 lib/ 回到旧实现
```

如果已经重启过，回滚后需要再重启一次才会退回旧行为。

## 数据影响

- 代码本身不动 `.artifacts/dsh-home/laputa` 的任何文件；现场仍然是 head r4 + 草稿停在 r2。
- 重启后第一次点「发布草稿」会被**拒绝**（这是正确行为）。若想继续，先按 `acceptance.md` A3 同步草稿。
- 本次验证全程在 `mkdtemp` 副本上跑，真实人格目录一次都没被写过。
