# 交付 · DV-SA-001 / v0.0.2

## 改了什么

- 新增 `patches/superagent-master-delegation.patch`：让主会话（`Sessions.decorate()` 的 `master` 分支）
  在原有白名单之外保留 preset 供的六个 delegation 工具，且只保留**实际存在**的那些
  （`MAIN_TOOLS.filter(name => agent.ctx.tools.get(name, parent))`），这样没加 overlay 的 profile 不会因
  `tools.restrict()` 抛错而挂掉。
- `patches/superagent-patches.json` 追加该 patch（最后一条，叠在 `superagent-genui.patch` 之后）。
- 重新构建 `superagent/lib`（`node scripts/build-bundle.mjs`）。
- `tests/superagent-router-overlay.test.mjs` +1 例守这层接线。
- `docs/superagent-router-delegation.md` 补「根因：主会话掩码」与新的验收项。

## 没改什么

- 没有动 `superagent/` 上游文件本身（patch 构建时打、构建完撤），`git -C superagent status` 干净。
- 没有动 overlay `patches/superagent-router-delegation.patch.yml`（v0.0.1 的产物仍然是对的）。
- 没有动 profile、没有动数据、没有迁移。

## 怎么回滚

删掉 `patches/superagent-patches.json` 里 `"superagent-master-delegation.patch"` 一行，
再 `node scripts/build-bundle.mjs` + 重启，即恢复「主会话没有 delegation 工具」的原状。
`patches/superagent-master-delegation.patch` 文件留着不影响。

## 提交建议（未提交）

```
fix(superagent): let the main session keep the preset's delegation tools

The router overlay mounted subagent tools, but dsh-superagent's main-session
mask only allowed skill/shell/read/jobs/UI tools, so `subagent`, `list_agents`,
`send_message`, `wait_agent`, `interrupt_agent` and `list_subagent_models`
never reached the 日常 session. A build patch now lists them, filtered to the
ones the profile actually supplies so a profile without the overlay still
starts.
```

一次提交一件事：只带 `patches/superagent-master-delegation.patch`、
`patches/superagent-patches.json`、`tests/superagent-router-overlay.test.mjs`、
`docs/superagent-router-delegation.md`、`docs/logs/2026-12-superagent-delegation/v0.0.2-master-mask/`
与 `TODOLIST.md`；`superagent/lib` 是构建产物，按仓库既有做法不入库。
