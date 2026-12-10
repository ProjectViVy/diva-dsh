- 状态：已交付
- 范围：本机 `superagent-local` profile 的 `dsh-daydream-badge` 依赖、锁文件和链接。
- 验证：`just dev` 完成 8 项构建检查并启动服务；徽章测试 9 项通过。
- 未验证：登录后聊天页的徽章显示。
- 下一步：DV-EV-023 浏览器验收徽章。
- 回滚：停面板后，用备份恢复 profile 清单、锁文件和原链接目标。

徽章移到 `plugins/dsh-daydream-badge` 后，profile 仍保留指向旧目录的链接，`just dev` 因目标不一致而退出。备份后用 DSH 的插件命令注销旧链接，再登记新版。
