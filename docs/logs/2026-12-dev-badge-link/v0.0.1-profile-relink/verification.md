# 验证

- 修复前 `just dev --skip-build` 复现 `Existing profile dependency dsh-daydream-badge points elsewhere`，退出码 1。
- `node scripts/setup-user-plugins.mjs --check` 修复前报徽章残留链接，修复后退出码 0。
- 校验新版链接的真实路径、唯一的 bundle 条目以及锁文件指向。对比 profile 备份，忽略徽章条目后清单一致。组件检查的 `missing` 为空。
- `node --test tests/daydream-badge.test.mjs` 通过 9 项，失败 0 项。
- `just dev` 完成 8 项构建检查，输出 `dev: serving profile superagent-local`。状态接口报告 `runtime: ready`。未登录访问面板返回 HTTP 401，确认服务监听。
