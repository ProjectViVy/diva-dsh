# 交付 v0.0.1 白日梦轮次标签

## 文件

| 文件 | 内容 |
| --- | --- |
| `user-plugins/daydream-badge/package.json` | 包名、`dsh.bundle.patch`、`dsh.client`（platform web、immediately、inject ui-chat/ui-conversation） |
| `user-plugins/daydream-badge/cordis.patch.yml` | 插入一行 `dsh-daydream-badge` |
| `user-plugins/daydream-badge/index.js` | host 入口，空 `apply`（bundle 需要宿主模块） |
| `user-plugins/daydream-badge/client.js` | `conversation.chat.turnTail` 注册 + 标签组件 + 共享缓存 + 延迟重读 |
| `user-plugins/daydream-badge/README.md` | 用法、数据来源、边界、安装/卸载 |
| `docs/logs/2026-12-daydream-badge/v0.0.1-tail-chip/` | 本四件套 |

## 生效方式

```sh
npm run stop && npm run setup:user-plugins && npm start
```

然后浏览器硬刷新（Ctrl+F5）。

## 回滚

```sh
npm run stop && npm run setup:user-plugins -- --remove dsh-daydream-badge && npm start
```

源码保留在 `user-plugins/daydream-badge/`，删目录才彻底移除。回滚只影响标签，不影响白日梦本身。

## 未提交

`user-plugins/*` 被 `.gitignore` 排除，本来就不进主仓 git；本轮没有提交任何主仓文件
（只新增 `docs/logs/` 与 `TODOLIST.md` 条目，按规矩也不提交）。

## 下一步

主人重启注册 → 按 `acceptance.md` B1–B5 验收 → 回填本目录与 `TODOLIST.md`。
