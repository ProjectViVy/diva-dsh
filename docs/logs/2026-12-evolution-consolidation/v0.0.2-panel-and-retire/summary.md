# C2 + C3：面板降级、引擎退役与断线修复

## C2（面板降级）

| 件 | 改动 |
| --- | --- |
| `src/http.mjs` | 新增 `GET /daydream` → `{ gate, refinements, live, archive }`；删除 `/dream`、`/dream/config`、`/dream/requests`、`/dream/refine`、旧 `/daydream/config` |
| `src/harness.mjs` | 新增 `readRefinements`（合并全局与各会话的 `refinements.jsonl`）、`readLiveSkills`（`owner-state.json`）、`readArchive`（两个归档目录的请求/窗口计数） |
| `src/client.js` | TABS 收敛为「概览 / 白日梦 / 全部待批 / 审批 / 条目 / 精炼记录 / 会话 / 基准 / 设置」；删除 `DreamTab`/`DreamRun`/旧 `DaydreamTab`；新「白日梦」三卡（运行状态 / 最近精炼 / 已发布技能）+ 归档脚注 |
| 测试 | 删 `evolution-dream-client`、`evolution-daydream-client`；新增 `evolution-daydream-panel`（4 例）；`evolution.test.mjs` 改为新 TABS 顺序 + 三个新读取函数的单测 |

## C3（引擎退役与拔线）

| 位置 | 处理 |
| --- | --- |
| `plugins/dsh-evolution/src/{dream,dream-session,dream-tool,daydream}.mjs` 与两个测试 | **移动**到 `retired/autodream/`、`retired/daydream/`（含 `retired/README.md`：原因、原路径、复活方式、数据位置） |
| `plugins/dsh-evolution/src/index.mjs` | 删除服务/launcher/调度/watcher；`inject` 从 11 项收缩为 `webServer, connection, configEditor` |
| `plugins/dsh-evolution/cordis.patch.yml` | 删除 `dsh-autodream-preset` 整块 |
| `plugins/dsh-continual-harness/src/dream-adapter.ts` + 其测试 | 移动到 `retired/` |
| `plugins/dsh-continual-harness/src/index.ts` | 删除 `coordinator` 配置与分支，native 无条件装配，自动 gate 无条件注册 |
| `plugins/dsh-continual-harness/src/{coordinator,coordinator-types}.ts` | 删除只服务 Dream 桥的 `dreamRequest` 字段与 `executionSummary` 分支 |
| `plugins/dsh-continual-harness/src/skill-owner-runtime.ts` | **发现并修复断线**：staging 前对 `evolution /dream/authorize` 的 IPC 调用删除；改由 owner 的 subject / request / evidence / baseline 校验 |
| `plugins/dsh-continual-harness/src/tool.ts` | 工具描述里 "creates one Dream refinement Session" 改为 native 语义 |
| `plugins/dsh-laputa/internal.mjs` | 人格 staging 改为**显式拒绝**并说明退役，只读路由保留 |
| `plugins/dsh-assistant/whisper/{index,whispers}.js` | **发现并修复断线**：`/dream/refine` 改为 `evolution_retired` 明确拒绝（不再伪装成 `evolution_unavailable`）；`status()` 改读 `/daydream` |
| 根仓 | `scripts/dream-refine.mjs` → `scripts/retired/`；Dream 时代五个测试 → `tests/retired/`；E7 脚本删除 `/dream/refine` 调用并标记退役 |

## 有意保留

- `$DSH_HOME/evolution/{dream,daydream}/` 历史数据：原地只读，面板归档卡统计它们。
- `records.mjs` 的 `DERIVED_ONLY_SOURCES` 仍含 `dream`：历史 evidence 行的来源标签仍可查询、仍参与"至少一条原始证据"校验。
- `PROJECT_SKILLS` 仍含 `diva-dream`：技能本体加退役提示后保留，等下一步决定是改写还是移除。
- `compact-manifest.mjs` 与测试：只维护历史 manifest，不依赖已归档代码。
