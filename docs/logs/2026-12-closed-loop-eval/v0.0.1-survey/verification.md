# 验证记录（只读调研）

本轮无代码改动，验证 = 取证命令与读取路径。均在本机一次执行，时间 2026-12-03 17:2x–17:5x。

| # | 命令 / 读取 | 预期 | 实际 |
|---|---|---|---|
| 1 | `harness_benchmark status` | 显示 store 状态 | `cases: [] snapshots: [] recent_runs: []` → 0 用例 |
| 2 | 读 `TODOLIST.md` `## NOW` | 当前任务 | DV-EVO-007 A 已修待重启；与本调研无冲突 |
| 3 | `Get-ChildItem .artifacts/dsh-home` | 运行态布局 | 有 memory / mempalace / harness / evolution / profiles / sessions |
| 4 | `memory/data/memory-card.json` 解析 | 记录数 | 150 条；`meta.actmem.subjectId=subject_9a005bfc…` |
| 5 | `memory-card-full-stats.json` | 全量统计 | `records: 150, counts: {qq:115, other:35}` |
| 6 | `memory-card-full.jsonl` / `memory-card-retired.jsonl` 行数 | — | 150 / 92 |
| 7 | `memory/config.json` | 注入开关 | `cardInjection.enabled = true` |
| 8 | `mempalace/config.json` | 召回配置 | 文件不存在 → 全默认；`memories.db` 1.86 MB + WAL 3.8 MB |
| 9 | `node:sqlite` 读 `mempalace/memories.db` | 归档量 | `memories = 92`、`knowledge_commits = 8` |
| 10 | `evolution/daydream/<subject>/manifest.json` 解析 | 窗口与判决 | 5 窗口：4 noop + 1 failed（`daydream: model call failed: Connection error.`），候选 0 |
| 11 | `evolution/dream/<subject>/manifest.json` 解析 | 请求与 run | 24 请求（6 completed / 1 completed_empty / 9 timed_out / 7 submitted / 1 failed）；20 run；manifest 62.8 MB |
| 12 | 同一 manifest 的候选 | 是否产出 | 仅 11-27 的 `run_186da075` 有 1 个 skill 候选，run 最终 `blocked`（超时） |
| 13 | `harness/skill-owner/owner-state.json` | live 版本 | 1 个（`diva-research-to-decision` v1） |
| 14 | `harness/skill-owner/decisions/*.json` | 决策 | 1 条 approved（`actor=panel`，2026-11-11） |
| 15 | `harness/harness_state.json` / `usage.events.jsonl` | 是否存在 | 均不存在 |
| 16 | `$DSH_HOME/skills` | 用户技能 | 4 个（card-guide / diva-dream / more-faster-better-economical / vivy-module-dev），**不含** `diva-research-to-decision`（该技能从 skill-owner versions 加载，见本次会话 skill 资源路径） |
| 17 | `node --version` / `python --version` / `uv --version` | 运行时 | 24.14.1 / 3.13.12 / 0.11.7 |
| 18 | `capability-hub/registry.json` slots | embedding 状态 | `embedding => enabled=false`（qwen3.7-text-embedding）；asr/tts 已启用 |
| 19 | profiles `cordis.patch.yml` | 模型路由 | `opendesign/deepseek-v4.1-flash`（`apiKeyEnv: OPENDESIGN_API_KEY`）+ `qwen4-max` |
| 20 | `scripts/lib/isolated-host.mjs` | 隔离能力 | 复制 profile（含 node_modules junction）+ 独立 home/端口 + token 登录 + HTTP + taskkill |
| 21 | `scripts/lib/source.mjs:41`、`:190-213` | 启动原语与 BFF 调用形状 | `sourceRuntimeInvocation` 从源码起 DSH；`POST /api/<method>` 带 `{type:'client-request', rpcId, method, payload}` 可用（`workspace/create` 已示范） |
| 22 | `deepseek-harness/docs/cli-help.md:100-135` | headless 能力 | `--json` NDJSON、`--session-id` 续跑、`--permission-mode`、`--add-dir`；headless 不读存储凭据 |
| 23 | `plugins/dsh-continual-harness/src/evaluate.ts:306-405` | 执行器形状 | 单次 completion：`complete(EXECUTOR_SYSTEM_PROMPT, statement + overviewForPrompt(state))` |
| 24 | `docs/evolution-chain-gaps.md` | 已知缺口 | 缺口 3（效果测量）、缺口 4（validation 零生产者）与本次观测一致 |
| 25 | `docs/research/assistant-agent-gap.md` | D7 评测决策 | 2026-11 已拍板「先塞 5 条 harness_benchmark 用例，半天」，至今 0 用例 |

## 未能验证

- `git` 在 Windows 沙箱内不可用（管道被拒）：未取本仓与参考仓的 tag / HEAD。
- `web_search` 不可用（DeepSeek 搜索端点 `fetch failed`）：外部结论来自 `web_fetch` 一手页面。
- 未执行任何模型调用；成本数字按 dream manifest 实测外推。
