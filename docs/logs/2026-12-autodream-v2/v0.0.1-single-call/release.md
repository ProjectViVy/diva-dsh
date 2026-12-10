# 交付物与回滚（v0.0.1）

未提交任何仓库。以下为改动清单，供回滚与提交时对照。

## dsh-evolution

新增：
- `src/dream.mjs`（触发、gate、证据、一次调用、校验、落候选、账本）
- `src/dream-prompt.mjs`（默认提示词、文件/版本、占位符校验）
- `tests/dream.test.mjs`（32 例）

修改：
- `src/index.mjs`：`inject` 3→6（+`workspaceRegistry`/`sessionPersistence`/`appReady`）；创建 `dream` 服务；`startDreamSchedule`；把 `dream` 传给 HTTP
- `src/http.mjs`：`registerEvolutionHttp(..., { dream })`；四条 `/dream*` 路由；`RECORD_STATUS` 增 7 个 `DREAM_*` 码
- `src/client.js`：新增 `DreamPromptCard`；`DaydreamTab` 增「最近的梦」卡与手动按钮；页脚归档文案改「旧实现，只读」；顺手修掉一处 `function DaydreamTab(...) {` 的换行错乱

## dsh-laputa

- `internal.mjs`：`POST /candidates/stage` 恢复转发；`/candidate/decide` 改为显式 `LAPUTA_APPROVAL_PANEL_ONLY`
- `src/domain.ts`：`PROPOSAL_FILES` + 错误码 `proposal_field_forbidden`
- `src/candidates.ts`：`stage()` 加四字段白名单
- `tests/internal.spec.ts`（重写）、`tests/candidates.spec.ts`（+4 例）

## 根仓库

- `docs/dream.md`（设计正家）
- `docs/autodream.md`：顶部加「现行实现见 dream.md」
- `docs/architecture.md`：§19 增一行链接
- `docs/logs/2026-12-autodream-v2/v0.0.1-single-call/{summary,verification,acceptance,release}.md`
- `tests/evolution-daydream-panel.test.mjs`：4 例扩到 9 例，改掉两处过期断言（页脚文案、面板只读的说法）
- `TODOLIST.md`：DV-EVO-012

**未改动**：`plugins/dsh-evolution/retired/`（旧执行器原样归档）、`$DSH_HOME/evolution/dream/*/manifest.json`（只读历史）。

## 回滚

按影响面从小到大：

1. **只停这条链**：`POST /dsh-evolution/api/dream/config {"enabled": false}`，或改 `dream.json` 的 `config.enabled=false`。技能进化、已发布人格版本都不受影响。
2. **退回内置提示词**：删 `<subject>/prompt.md`（面板「恢复默认」等价）；`versions/` 与 `dream.json` 是纯数据，可保留。
3. **彻底回退代码**：恢复 `plugins/dsh-evolution/src/{index.mjs,http.mjs,client.js}` 与 `tests/evolution-daydream-panel.test.mjs`，删除 `dream.mjs`/`dream-prompt.mjs`/`tests/dream.test.mjs`；恢复 `plugins/dsh-laputa/{internal.mjs,src/domain.ts,src/candidates.ts}` 与其两个 spec。若只回退 laputa，记得同时关掉 `dream.enabled`，否则每次做梦都会记 `failed`。
4. 已批准的人格提案不会随代码回退撤销——用 Laputa 面板的历史回滚撤销。

## 数据位置

- 账本：`$DSH_HOME/evolution/dream/<subjectId>/dream.json`
- 提示词：同目录 `prompt.md`；历史 `versions/<ISO>-<digest12>.md`（保留 20）
- 旧归档：同目录 `manifest.json`（只读，不新增）
- 候选：`$DSH_HOME/laputa/…/candidates/<digest>.json`（Laputa 既有布局，未改）
