# 发布记录

本机已重启并加载静态面板。桌面打包清单已改用同一静态包。

保留原 SurfCore 包名和侧栏标识，使旧 profile 可以沿用已有包链接。把动态控制台逐页改成静态副本会保留上游源码锚点和大量失效控件。独立编写五个静态分区即可保留原有导航主题与可读状态。

本机 profile 退役前的 `package.json`、`pnpm-lock.yaml` 和 `cordis.patch.yml` 存于 `.artifacts/backups/surfcore-profile-bcf4e990-4bc1-459a-83f6-3e4d78089808/`。
