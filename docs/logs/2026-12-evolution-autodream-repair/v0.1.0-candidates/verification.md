# 验证

## 命令与结果

| 命令 | 结果 |
| --- | --- |
| `node --test plugins/dsh-evolution/tests/*.test.mjs` | **43 项，43 过，0 失败**（改动前 33 项） |
| `npm test`（根仓） | **1826 项，1818 过，7 跳过，1 失败** |
| `node --check plugins/dsh-evolution/src/{dream,dream-tool,index}.mjs` | 全过 |
| `node plugins/dsh-evolution/scripts/compact-manifest.mjs --home .artifacts/dsh-home --dry-run` | 14 个已结算请求，**39,174,801 → 44,172 字节** |

唯一失败的根仓用例是 **预先存在的时间炸弹**，与本次无关：

```
tests/assistant-scheduler.test.mjs:223
  rule: { type: 'at', at: '2026-12-01T01:00:00.000Z' }
```

该时间已经过去，服务端按设计拒绝（`at 规则的时刻必须晚于当前时刻`）。文件自 `8229dcc` 起未改动，本次也没有碰 `plugins/dsh-assistant`。

## 逐项证据

| 修复 | 用例 |
| --- | --- |
| R1 归属推导 | `a card whose refs come from another session is attributed to those refs, not refused`；`a card that genuinely mixes two sessions is refused and names both` |
| R2 短别名 | `short refs resolve without inlining digests: #seq in a card, s<index>#<seq> in coverage` |
| R3 空计划举证 | `an empty plan settles the run without execute and frees the gate`（5 个会话全部有卡）；未举证时由 `planDefect`/`resolvePlanRefs` 的拒绝文案覆盖 |
| 节拍 | `the gate needs new material, and the cycle anchors on completion, failure or an analyzed no-op` |
| 失败退避 | `a failing run backs off: 12h, then 24h, then 48h, and a completion resets the streak` |
| fail-fast | `a Dream Session that reports an error settles its request at once` |
| grace | `an accepted plan that never gets execute stops holding the slot after the grace` |
| 观测 | `a settled run records how much material it had, how much it read and what it settled as` |
| 视野 | `a plan may not target an installed skill name …` + `baseline.catalog` 断言 |
| 快照压缩 | `plugins/dsh-evolution/tests/compact-manifest.test.mjs` 三例（只压已结算、幂等、活的不动） |
| 死代码删除 | `tests/evolution.test.mjs`：`the dead records page is gone while the record read API stays GET-only` |

## 未被测试覆盖

- 真机一次完整精炼，见 acceptance。
- 面板新标签（`completed_empty` / `planned_no_execute` / `cooldown_empty`）只做了静态检查，未在浏览器里看过。

## 2026-12-02 本机部署验证

- journal 压缩了 14 条已结算请求，39,174,801 → 44,172 字节，原文件已备份。
- `node scripts/setup-continual-harness.mjs` 编译与导入均通过。harness 41 个测试文件、681 项全部通过。
- `npm run setup:components` 通过，已安装的 `diva-dream/SKILL.md` 与源码逐字节一致。
- `npm test` 共 1,842 项，1,835 通过、7 跳过、0 失败。
- `npm run status` 显示 3082 上 PID 83969 的 runtime 为 `ready`，面板未认证访问返回 HTTP 401。Gmail 缺 Google OAuth 客户端配置，启动与状态命令因此退出码为 2。
