# 交付 · DV-SA-001（router preset delegation overlay）

## 状态

**未提交**。用户说提交才提交；本轮只落工作树。

## 改动

| 文件 | 类型 |
| --- | --- |
| `patches/superagent-router-delegation.patch.yml` | 新增（cordis patch-list overlay） |
| `scripts/lib/source.mjs` | 改：导出 `SUPERAGENT_ROUTER_OVERLAY` |
| `scripts/vivy-dsh.mjs` | 改：start 的参数加 `--patch`（在 `--no-open` 之前）+ 一条 import |
| `tests/superagent-router-overlay.test.mjs` | 新增（6 例） |
| `docs/superagent-router-delegation.md` | 新增 |
| `AGENTS.md` | 改：§1 落点表加一行 |
| `TODOLIST.md` | 改：新增 DV-SA-001，刷新更新时间 |

## 没有改动

- 上游三仓（`deepseek-harness/`、`superagent/`、`plugins/surfcore/`）工作树全是干净的；
  overlay 是启动参数，不进 submodule。
- `patches/superagent-patches.json`（git patch 清单）不动——overlay 不属于它。

## 生效方式

代码/配置都已落地，但**宿主还在用旧启动参数运行**：需要主人在外部终端
`npm run restart`（或 `npm run stop && npm start`），新宿主才会带上 `--patch`。

## 回滚

删掉 `scripts/vivy-dsh.mjs` 里的
`'--patch', join(ROOT, SUPERAGENT_ROUTER_OVERLAY),` 一处，下次启动即恢复原样；
overlay 文件可留着随时再开。无数据变更、无迁移。
