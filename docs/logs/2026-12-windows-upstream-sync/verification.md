# 验证

- `git submodule status --recursive` 确认 29 个子模块均与根仓指针一致。
- `npm run setup` 退出码 0，DSH 构建 8 项通过，Superagent 构建与第三方插件注册完成。
- 模块标准、路由 overlay、面板脚手架、侧栏、皮肤、组件注册和白日梦徽章共 73 项定向测试通过。
- SurfChannel 的 `npm test` 为 49 通过、2 个测试文件加载失败，错误来自 `@snowluma/sdk` 内的无扩展名导入。使用宿主同款 `tsx/esm` 加载器重跑为 84 项通过、0 失败。
- 最终进程 PID 为 2684，`runtime` 和 `surfchannel` 均为 `ready`，健康表无 `surfcore`。带本机会话访问 `/` 和 `/dsh-surfchannel/api/overview` 均返回 HTTP 200。Gmail 健康项仍报需重新登录。
