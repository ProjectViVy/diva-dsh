# 交付

## 改动

| 文件 | 改动 |
| --- | --- |
| `user-plugins/dsh-retry-window/index.js` | 预算用尽后不再返回 `{kind:'retry'}`：等 20 秒 → 本轮结束 → `whenIdle` 后 `followup` 一条「继续」；新增 `inbox.nextTurn` 让位检查 |
| `user-plugins/dsh-retry-window/test.mjs` | 自检改到 10 条（新增：落定后才入队、让位、取消不入队） |
| `user-plugins/dsh-retry-window/README.md` | 重写：为什么不是再重试、判据表、两个实现要点、痕迹、停止条件 |
| `user-plugins/dsh-retry-window/package.json` | `0.1.0` → `0.2.0`（行为变更），description 同步 |
| `docs/logs/2026-12-retry-window/v0.0.2-auto-continue/` | 本交付记录 |
| `TODOLIST.md` | `DV-SETUP-004` 更新为 0.2.0 行为 + 新日志目录 |

`cordis.patch.yml` 没变（还是 `waitMs: 20000`）。`user-plugins/*` 被 `.gitignore` 排除，源码不进主仓 git。

## 生效

注册**已经完成**：主人 20:20:02 跑过 `setup:user-plugins`，profile 里已有
`"dsh-retry-window": "link:.../user-plugins/dsh-retry-window"` 和 bundle 条目，20:20:04 起的那个
宿主进程加载的是当时磁盘上的 **0.0.1（retry）版**。0.2.0 是之后写的，所以现在只需要：

```sh
npm run stop
npm start
```

不需要再跑 `setup:user-plugins`（link 没变，跑了也幂等）。

自检：`node user-plugins/dsh-retry-window/test.mjs`，以及 `node scripts/setup-user-plugins.mjs --check` 应打印「全部就绪」。

## 回滚

- 只回退行为：`git -C <插件目录>` 不存在版本控制，所以回滚靠把 `index.js` 换回 v0.0.1 的副本（如需，本目录 `docs/logs/2026-12-retry-window/v0.0.1-user-plugin/summary.md` 记录了当时行为与代码要点）。
- 停用：`npm run setup:user-plugins -- --remove dsh-retry-window`（只注销，源码保留）。

## 未提交

本轮改动未提交，按仓库规矩等主人确认。
