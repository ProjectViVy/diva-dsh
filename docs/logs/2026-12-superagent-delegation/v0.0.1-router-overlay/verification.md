# 验证 · DV-SA-001（router preset delegation overlay）

环境：Windows，Node v24.14.1，仓库根 `C:\Users\Administrator\Desktop\diva-dsh`。

## 1. 新增测试

```
node --test tests/superagent-router-overlay.test.mjs
ℹ tests 6  ℹ pass 6  ℹ fail 0
```

覆盖：overlay 恰好一条 id-targeted entry 且带 `name` 守卫 / 身份字段（id·name·description·order）
与上游逐字一致 / 插件行 id+name 序列 = 上游 + `delegation` 且它在最后 / delegation 组挂
`tool-subagent-control` + `tool-subagent`（`agentPreset: standard`）/ overlay 不在
`superagent-patches.json` / 启动器把 `--patch` 排在 `--no-open` 之前。

## 2. 反向验证（守则有牙）

把 overlay 末尾 delegation 组整段删掉 → 同一测试 **4 pass / 2 fail**，
红的正是「插件行序列缺 delegation」与「找不到 delegation 组」两例；
从备份恢复后 sha256 与恢复前一致（`F4883BFF…F2520839`），复跑回到 **6 pass / 0 fail**。

## 3. 语法

`node --check`：`scripts/lib/source.mjs` 0、`scripts/vivy-dsh.mjs` 0、
`tests/superagent-router-overlay.test.mjs` 0。

## 4. 组合预检（不重启宿主，用 DSH 自己的 `--dump-config`）

```
sourceRuntimeInvocation(ROOT, ['--profile','superagent-local','--patch','patches/superagent-router-delegation.patch.yml','--dump-config'])
→ exit 0，stderr 空，输出 92,222 B
```

- `- id: dsh-superagent-router-preset` 在合成树里**只出现 1 次**（是替换，不是追加）；
- 该 preset 的 `plugins` 末尾是 `delegation` → `tool-subagent-control` + `tool-subagent`
  （`provider: spawn` / `toolName: subagent` / `agentPreset: standard`）；
- 上游原有的 8 个插件行（含 `shell`、`tool-fs`、`tool-jobs`、`compaction`）原样在位。

## 5. 回归

- 根全量 `node --test tests/*.test.mjs`：**1934 tests / 1923 pass / 3 fail / 8 skipped**。
  3 条失败全是既有已知（TODOLIST 里记过同一组）：
  `dev-startup` 两例（Vite 首次构建后才启动 profile / 关机后落地的构建不启动）与
  `ownership-boundaries` 的「memory names MemPalace only in the single component call」。
  本轮改的三个文件与它们无关，未新增失败。
- 顺带跑的模块门禁：`vivy-sidebar-core` 26/26、`vivy-module-standard` 10/10。

## 未验证

1. **真机重启**：宿主仍在旧启动参数上运行，`--patch` 没有进过真实启动路径（组合预检是代理）。
2. 日常会话重启后的真实工具表（预期 31 → 37）与一次真实派工、`send_message` 续跑。
3. 桌面 shell 启动路径（`npm run start:shell` / 打包版）是否复用 `sourceRuntimeInvocation`——没查。
4. 团队任务板 `team_task_*` 的开关（需要该会话的 Team 开关；本轮不默认开）。

## 跑不了/没跑

无。全量测试在本会话（danger-full-access）下能跑，已跑。
