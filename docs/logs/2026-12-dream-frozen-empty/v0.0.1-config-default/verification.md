# 验证

## 命令与结果

| 命令 | 结果 |
| --- | --- |
| `node plugins/dsh-evolution/tests/dream.test.mjs` | **37 项 / 37 过 / 0 失败**（改动前 35 项，新增 2 条） |
| `node plugins/dsh-evolution/tests/dream-tool.test.mjs` | 8 / 8 过 |
| `node plugins/dsh-evolution/tests/daydream.test.mjs` | 8 / 8 过 |
| `node plugins/dsh-evolution/tests/compact-manifest.test.mjs` | 3 / 3 过 |
| `node .artifacts/tmp/verify-dream-fix.mjs`（真实 journal 副本） | config 补全 7 键；真实快照能 bound，见下 |

`node --test` 在本机 Windows 沙箱下报 `Error: spawn EPERM`（沙箱拒绝子进程），按文件直接 `node <file>` 执行，等价于 `node --test` 的用例集合。

## 逐项证据

| 修复 | 用例 |
| --- | --- |
| R1 `read()` 补默认 | `a journal written before a setting existed reads it as the default and persists the fill`——写入只含 4 键的旧形状 manifest，读出后 `maxSessions/maxRefs/emptyCooldownHours` 等于 `DREAM_DEFAULTS`，`cooldownHours` 保持 24；再 `update` 一次后磁盘文件含 `maxRefs` |
| R2 `boundSnapshot` 兜底 | `a partial config still bounds material instead of slicing every session to nothing`——残缺 config 下 8 个会话被 bound 到 6 个 / 300 条，第 6 个 `truncated` 且 `remaining = 100` |

## 真实 journal 副本（不改线上文件）

脚本把 `.artifacts/dsh-home/evolution/dream/subject_9a005bfc-…/manifest.json` 复制到临时 home，用修改后的 `DreamJournal` 读：

```json
{
  "configKeys": ["enabled","cooldownHours","emptyCooldownHours","minSessions","minPrimaryEvents","maxSessions","maxRefs"],
  "config": { "enabled": true, "cooldownHours": 24, "emptyCooldownHours": 2, "minSessions": 5, "minPrimaryEvents": 10, "maxSessions": 6, "maxRefs": 300 },
  "defaultsMissing": [],
  "source": { "request": "dream_c7c4b723-…", "sessions": 60, "refs": 17861 },
  "bounded": { "sessions": 1, "refs": 300, "truncated": 1 }
}
```

读前该 journal 的 config 只有 4 个键；读后 7 个，`defaultsMissing` 为空。用 11-27 的真实快照跑 `boundSnapshot`，得到 300 条（首个大会话自己就吃满上限，标 1 个 truncated），不再是 0。

## 未被测试覆盖

- **线上进程尚未重启**：3082 仍跑旧代码，本次改动对运行中的 AutoDream 还没生效。
- 重启后的一次真实（手动）精炼没跑，见 [验收清单](acceptance.md)。
- 「Session 以 completed 结束但没提交 plan」的结算缺口没有修，只记录，所以主动验证也没做。
