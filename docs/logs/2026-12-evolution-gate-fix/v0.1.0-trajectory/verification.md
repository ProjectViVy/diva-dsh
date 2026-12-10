# 验证记录

## fork 侧（`plugins/dsh-continual-harness`，分支 `fix/tail-biased-trajectory`，提交 `c813914`）

| 命令 | 结果 |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `npx tsc -p tsconfig.build.json` | exit 0（`lib/` 已重建，用于真实会话回放） |
| `npx vitest run --no-file-parallelism` | **682 passed / 40 files**（改前基线 680） |
| `npx oxlint src tests` | 无输出 |
| 根仓 `node --test tests/evolution.test.mjs tests/evolution-daydream-panel.test.mjs tests/harness-*.test.mjs` | **28 pass / 0 fail** |

### 反向对照（证明新测试抓得住旧行为）

```
git stash push src/store.ts src/driver.ts src/audit.ts
npx vitest run tests/store.spec.ts tests/driver.spec.ts --no-file-parallelism
→ 7 failed | 63 passed
git stash pop   # 恢复后 682/682 全绿
```

## 上游侧（`/tmp/harness-upstream`，`jasen215/dsh-continual-harness@0432de6` + 补丁，提交 `d7347ee`）

| 命令 | 结果 |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `npx vitest run --no-file-parallelism` | **672 passed / 37 files**（上游基线 667） |
| `npx oxlint src tests` | 无输出 |
| 反向对照（回退 `src/{store,driver}.ts`） | `tests/store.spec.ts` **5 failed / 37 passed** |

### 一处必须先解决的编译冲突（已处理）

直接把 fork 的 `store.ts`/`driver.ts` 整体覆盖到上游 → `TS2307`（`./skill-owner.ts` 不存在）
与 `TS2353`（`render()` 的 `kinds` 上游没有）。结论：**fork 与上游的 store.ts 不是同一份代码**，
必须逐片段移植。最终只移植轨迹相关函数与 `driver.ts` 的 compaction 守卫。

`staged` 那两处若带上去会报 `TS2367`：上游 `approval` 联合类型是
`'not-required' | 'approved' | 'rejected'`，**没有 `pending`**，且上游没有技能暂存路径。

## 真实会话回放（用重建后的 `lib/types/store.js`）

回放脚本模拟 surface 的 `append`/`replace` 语义，在**每次 gate 触发的时刻**截断事件流：

| 会话 | 修复前 | 修复后 |
| --- | --- | --- |
| `session-6e58a761` | 6,000 字 / 逐字层 0 行 / 注入噪声 39% | 11,997 字 / 逐字层 71 行 / 注入噪声 0 |
| `session-0a4a6004` | 522 字 | 4,239 字 |

## 未验证

- **真机未验**：`lib/` 已重建，但宿主未重启，修复后的 gate 一次都没真跑过。重启是主人的操作（会话内 `npm run stop` 会杀掉本会话）。
- 修复后 gate 是否**真的会 approve** —— 无对照数据。本修复只保证「喂对了」，不保证「判对了」。
- 输入从 6,000 涨到 12,000 上限后的真实模型延迟未测（单次 `complete` deadline 是 120s）。
- 上游 PR 是否被接受。
