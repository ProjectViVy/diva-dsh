# 交付（C1）

## 改动

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-continual-harness/src/coordinator.ts` | 宿主盖章 `stampEvidence()`、`resolvedSubjectId()`；skill 分支允许 `automatic`、逐条 staging、汇总 candidateId |
| `plugins/dsh-continual-harness/src/coordinator-types.ts` | `AutomaticPlanRequest` 增加 `requestId` / `subjectId` / `evidenceRefs` |
| `plugins/dsh-continual-harness/src/skill-owner.ts` | Dream 文案去化，语义改为"冻结的精炼提交" |
| `plugins/dsh-continual-harness/src/index.ts` | `coordinator` 默认改为 `native` |
| `plugins/dsh-continual-harness/cordis.patch.yml` | 正式配置：native / local / 放开 skill / 全局写人批 / 自动 gate 开（25 轮） |
| `plugins/dsh-continual-harness/README.md` | 默认值与盖章契约 |
| `plugins/dsh-continual-harness/tests/{plugin,coordinator}.spec.ts` | 治理用例改写 + 新增 2 条 staging 用例 |
| `docs/logs/2026-12-evolution-consolidation/v0.0.1-native-engine/` | 本交付记录 |

三仓仍未提交（等主人明确说提交）。

## 生效方式

1. `plugins/dsh-continual-harness` 已用 `tsc -p tsconfig.build.json` 重建（exit 0），`lib/types/*` 含新逻辑。
2. 需重启宿主：`npm run stop && npm start`。
3. 默认行为已切换为 native：`harness_refine` / `/refine` 走本地 planner，自动 gate 打开。

## 回滚

- 运行时：`cordis.patch.yml` 的 `coordinator` 改回 `dream` + 重启（C3 之前该桥仍在）。
- 代码：`git -C plugins/dsh-continual-harness checkout -- src tests README.md cordis.patch.yml`，再重建 lib。
- 整仓：`backup/pre-native-switch-20261203` / tag `archive/pre-native-switch-20261203`。

## 下一步（本计划内）

- **C1 真机验收**（G1/G2）通过后 → **C2 面板降级**（删 AutoDream / 旧白日梦 tab，改读 harness 数据）→ **C3 引擎退役 + 拔线 + 归档** → **C4 文档与状态收口**。
- C1 未过则停在这里讨论，不进入 C2/C3。
