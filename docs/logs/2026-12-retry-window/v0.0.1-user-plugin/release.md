# 交付

## 改动

| 文件 | 改动 |
| --- | --- |
| `user-plugins/dsh-retry-window/package.json` | 新插件包（`main: ./index.js`、`dsh.bundle.patch`） |
| `user-plugins/dsh-retry-window/cordis.patch.yml` | `insert` 一行，`config.waitMs: 20000` |
| `user-plugins/dsh-retry-window/index.js` | 插件本体：`agent/request-error` 监听 + 可取消等待 + 计数判据 |
| `user-plugins/dsh-retry-window/test.mjs` | 自检 8 条（不入 `npm test`） |
| `user-plugins/dsh-retry-window/README.md` | 判据表、痕迹、停止条件、装卸命令 |
| `docs/logs/2026-12-retry-window/v0.0.1-user-plugin/` | 本交付记录 |
| `TODOLIST.md` | 新增 NOW 条目，状态 `waiting-user`（等重启注册） |

`user-plugins/*` 被 `.gitignore` 排除，根仓库只跟踪 `user-plugins/README.md`；本插件源码不进主仓 git，符合该档位约定。

## 生效

```sh
npm run stop
npm run setup:user-plugins   # 注册 link:<...>/user-plugins/dsh-retry-window 并写进 bundle 列表
npm start
```

三步之后插件才真正挂载；只建目录不注册不会生效（`--check` 会一直报「未注册」）。

## 回滚

```sh
npm run setup:user-plugins -- --remove dsh-retry-window   # 只注销，源码保留
```

要彻底不要了再删目录；profile 会回到没有这个 bundle 的状态。回滚后如果这次注册顺带动了别的用户插件 link，`--check` 会列出来。

## 未提交

本轮改动未提交，按仓库规矩等主人确认。
