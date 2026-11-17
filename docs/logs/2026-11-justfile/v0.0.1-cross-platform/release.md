# 实施与取舍

最简方案是在根仓库新增薄入口：让 DSH 已有的 `pnpm run dev:web -- --no-serve` 独立完成构建和监听，再在 watcher 就绪后用现有 `sourceRuntimeInvocation` 启动 `superagent-local`。备选方案是修补 `.artifacts` 的旧 `web` profile 或改上游 dev-web；前者会改用户状态，后者违反上游只读规则，因此没有采用。未增加依赖，也未改变 `npm start` 的后台服务生命周期。
