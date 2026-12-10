# 交付

## 改动

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-evolution/src/dream.mjs` | `request()` 去重谓词由排除式（`!== 'filtered'`）改为可复用状态白名单；failed/timed_out 允许重建 |
| `plugins/dsh-evolution/tests/dream.test.mjs` | 新增 2 条用例（failed 后同证据重建 / launch 失败后重试不再钉死） |
| `docs/logs/2026-12-dream-retry-reuse/v0.0.1-dead-request-rebuild/` | 本交付记录 |
| `TODOLIST.md` | DV-EVO-007 状态更新 |

插件仓与根仓 submodule 指针**未提交**，等主人确认后再提交。

## 生效方式

代码随进程加载：需要主人 `npm run stop && npm start`。无数据迁移、无配置变化。

## 回滚

`git -C plugins/dsh-evolution checkout -- src/dream.mjs tests/dream.test.mjs`。线上 journal 未被本轮改写。

## 兼容性

- 活请求与已完成请求的去重行为不变；单飞门（in_progress）、自动精炼冷却/退避不变。
- 旧 journal 里已有的 failed/timed_out 请求无需清理：下一次同证据点击自然新建。
