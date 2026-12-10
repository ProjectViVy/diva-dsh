# 发布

已应用到当前工作区的本地 profile。启动入口是 `just dev`。

备份目录是 `.artifacts/backups/daydream-badge-profile-15fb9865971644a7b9a457533944fc38/`，包含原 `package.json`、`pnpm-lock.yaml` 和旧链接目标。若需还原，先停止服务，再恢复备份中的清单、锁文件和链接。旧链接会恢复修复前的启动报错。
