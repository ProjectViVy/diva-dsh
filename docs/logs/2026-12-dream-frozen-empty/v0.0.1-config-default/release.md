# 交付

## 改动

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-evolution/src/dream.mjs` | `DreamJournal.read()` 合并 `DREAM_DEFAULTS`；`boundSnapshot()` 对残缺 config 回落默认上限 |
| `plugins/dsh-evolution/tests/dream.test.mjs` | 新增 2 条用例（旧 manifest 补默认并写回 / 残缺 config 仍能 bound），import 增加 `boundSnapshot` |
| `docs/logs/2026-12-dream-frozen-empty/v0.0.1-config-default/` | 本交付记录 |

插件仓（`plugins/dsh-evolution`）与根仓的 submodule 指针**未提交**，等主人确认后再提交。

## 生效方式

代码改动随进程加载，需要 `npm run stop && npm start`。journal 的数据迁移不需要手工操作：重启后第一次 tick 写 `lastCheck` 时会把补齐后的完整 config 持久化。

## 回滚

- 代码：`git -C plugins/dsh-evolution checkout -- src/dream.mjs tests/dream.test.mjs`（或反向 `git revert` 修复提交）。
- 数据：本次没有改写任何线上 journal；服务启动后只会补键，不会删除或改变既有设置值。

## 兼容性

- 旧 journal（4 键 config）与全新 journal 都走同一条 `read()`，行为一致。
- `config()` 的入参校验仍然只接受 `DREAM_DEFAULTS` 里存在的键，面板保存逻辑不变。
