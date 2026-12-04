# 验证（C1）

## 已跑（2026-12-03 22:0x，本机）

| 命令 | 结果 |
| --- | --- |
| `tsc -p tsconfig.json --noEmit` | **exit 0** |
| `vitest run --no-file-parallelism` | **680 passed / 1 skipped / 2 failed**（共 683） |
| 2 条失败 | `logfile.spec.ts` 与 `plugin.spec.ts` 的 `mode 0600` 断言 —— Windows 返回 `0o666`，与本次改动无关（此前已在 HEAD 上复现过） |
| `tsc -p tsconfig.build.json` | **exit 0**，`lib/types/index.js` 已含 `default('native')`，`lib/types/coordinator.js` 已含 `stampEvidence` / `resolvedSubjectId` |

新增用例：

- `skill staging contract > stamps the session tail as evidence instead of asking the model for ids`：tool 路径、无 requestId/refs 时由宿主盖章，`approval: pending`、`evidenceRefs[0].id` 匹配 `event:<64hex>`、且 `store.applyRefinement` 未被调用（只 staging）。
- `skill staging contract > lets the automatic gate stage a skill too`：`source: 'automatic'` 不再被拒，同样进入 staging。

## 未验证

- **真机没跑过**：需 `npm run stop && npm start` 后在新会话里触发一次精炼（G1/G2）。
- Route A 的缓存命中率（G2 的一部分）。
- 自动 gate 的真实触发（G3）。
- 面板尚未改动，因此「白日梦」tab 现在仍指向旧的 daydream 窗口数据（C2 处理）；`evolution` 侧的 `/dream*` 路由仍在（C3 删除）。
