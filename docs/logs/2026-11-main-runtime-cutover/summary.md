# 正式 3082 切换到主仓

此前重启命令在 `.artifacts/upstream-checkout/` 执行。系统监听 PID 28081 的 cwd 确认在该副本内。本轮用副本自己的控制记录停止它，端口释放后从主仓 `main` 启动。

切换使用副本的最新运行数据和主仓的包登记，保留 53 份会话日志。主仓切换前的数据在 `.artifacts/backups/main-cutover.5l6u76ig/`，原部署副本数据也仍在。已将 root 工作区实际使用的 DSH rc.5 与 gitlink 和启动器版本校验对齐。主仓 profile 的现行 27 个 bundle 全部登记。

DV-SETUP-002 的启动器行为仍待独立处理。Gmail 没有 Google OAuth 客户端配置。
