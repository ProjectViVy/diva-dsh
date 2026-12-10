# 验证

- `node --test tests/surfcore-panel-only.test.mjs tests/proxy-config.test.mjs tests/component-setup.test.mjs` 通过 25 项。
- `npm run stop && npm start` 后 3082 的 runtime 为 ready。Gmail 缺少 Google OAuth 客户端配置，仍返回局部故障退出码 2。启动另报 dsh-heartflow 未注册、独立 SurfChannel 当前启动导入失败。
- Chrome 在 1350px 逐个打开五个分区，核对正文，并在 460px 验证面板无横向溢出。切换期间无旧 API 请求，直接访问两个旧路由均返回 404。
- 检查 profile 清单和锁文件，旧适配器及 QQ 模式依赖已从实际安装中撤掉。旧项目桥接进程已退出。
