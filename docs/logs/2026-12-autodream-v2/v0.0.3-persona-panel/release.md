# 交付物与回滚（v0.0.3）

未提交任何仓库。

## dsh-laputa

- `src/candidates.ts`：`CandidateInput` 增 `quote?`；候选 payload 增 `createdAt`（stage 时打）与 `quote`（有才存）；`status()` 增 `changedFiles` / `createdAt` / `quote`
- `src/client.js`：`PersonaCandidates` 重写（列表改文件名+时间+状态、详情加原话块、删死字段、证据折叠缩写、diff 改类名渲染、按钮主次）；抽出共用 `diffFiles()` 并在「版本对比」里复用；新增 13 条 CSS（全部读 `--lp-*`）；修首帧 `detail === null` 崩溃
- `tests/candidates.spec.ts`：+2 例（元数据落盘与读出、producer 不给就不编）
- `README.md`：候选段改为「AutoDream v2 走组件通道 stage，仍不写人格文件」，补 `createdAt`/`quote`/`changedFiles`

## dsh-evolution

- `src/dream.mjs`：stage body 带 `quote`；`requestId` 哈希含 quote；`summary` 去掉「人格：<field> · 」前缀（面板标题已写字段）
- `tests/dream.test.mjs`：+3 条断言（quote 透传、summary 无前缀）

## 根仓库

- `docs/logs/2026-12-autodream-v2/v0.0.3-persona-panel/{summary,verification,acceptance,release}.md`
- 诊断与对比图：`docs/logs/2026-12-autodream-v2/v0.0.2-approval-ui/diagnosis/`（before-*）与本目录 `diagnosis/`（after-*、before-after.png）
- `TODOLIST.md`：DV-EVO-012 追加 v0.0.3 段

## 回滚

1. **只回面板**：还原 `plugins/dsh-laputa/src/client.js` 的 `PersonaCandidates` 与 CSS（`git checkout` 不可用，本仓改动未提交，需手工回退或从本日志的 diff 说明倒推）。
2. **回数据字段**：还原 `src/candidates.ts` 的三处（`CandidateInput.quote`、payload 的 `createdAt`/`quote`、`status()` 的三个字段）。已产生的候选里多出来的两个字段会被忽略，不会报错。
3. **回做梦侧**：还原 `dream.mjs` 的 stage body 与 summary 前缀；不影响已 staged 的候选。
4. 已批准的人格提案不随代码回退撤销——用「版本 → 回滚」处理。

## 数据

- 候选：`$DSH_HOME/laputa/.state/<personaId>/candidates/<digest>.json`（新增 `createdAt`/`quote` 两个键）
- 无新增文件、无新目录、无新依赖。
