# 发布与回滚 · v0.5.0 surfchannel 面板设置 + 世界区块

## 生效方式

同样的三条，缺一条就是旧行为：

1. **依赖与 postinstall**（只在本机依赖目录被动过时需要）：`cd plugins/dsh-surfchannel && npm install`
   ——它会跑 `scripts/patch-snowluma-sdk.mjs`，把 `@snowluma/sdk` dist 里缺的 `.js` 扩展名补上。
   不跑的话下一次重启会 `ERR_MODULE_NOT_FOUND`（整个插件加载失败）。
2. **重启宿主**（必须）：`npm run stop && npm start`。`index.js` 与 `client.js` 都在启动时读入，
   Ctrl+F5 只能刷新页面、换不了代码。
3. **刷新页面**：Ctrl+F5。

## 改动面

- 插件（submodule）：`index.js`、`client.js`、`src/panel/{sources,world}.mjs`、
  `src/channel/{log,allow,qq-core}.mjs`、`src/egress/egress.mjs`、`src/util/files.mjs`、
  `src/align/store.mjs`（改为 re-export）、`scripts/patch-snowluma-sdk.mjs`、`package.json`
  （`postinstall` + `files`）、`package-lock.json`、`README.md`、`tests/*`。
- 根仓：`tests/{surfchannel-client,surfchannel-world-contract,vivy-module-standard}.test.mjs`、
  `TODOLIST.md`、本日志。
- 上游三仓未动；心流代码未动（只新增了根仓的跨仓契约测试）。

## 回滚

按「由外向内」的顺序，任一条都能独立生效：

1. **只回滚面板**：`git -C plugins/dsh-surfchannel checkout <旧提交> -- client.js` → 重启。
   旧 client.js 只读，不碰设置与白名单，回到四页。
2. **只回滚出站白名单**：把 `src/egress/egress.mjs` 的 `channel.allowed` QQ 分支改回
   `return true` → 重启。设置页会变成「保存生效但在出站不拦」，请同时把
   `README.md` §1.3 与面板 notes 改回。
3. **只回滚世界区块/设置端点**：这两个是新增路由，旧面板不会请求它们；只要 client.js
   回滚，`/settings`、`/world` 留着也无副作用。
4. **完全回滚**：`git -C plugins/dsh-surfchannel reset --hard <旧提交> && git -C plugins/dsh-surfchannel clean -fd`
   ——会删掉新增的 `src/panel/`、`src/util/`、`scripts/`、`tests/`；不要在有未提交改动时执行。
5. **数据回滚**：面板写 `qq/config.json` 前会把旧文件复制到 `<状态根>/backups/qq-config-<时间>.json`；
   把它复制回去即恢复。B站 开关走 Superagent 设置，可用其设置页改回。

## 已知影响 / 需要主人知道

- **出站白名单开始真的生效**：QQ 目标不在 allow/deny 结果内时，回复会被判 `channelIgnored`。
  空名单 + 未开「未配置时放行」⇒ 所有 QQ 回复都不发。这是安全侧默认，配置在面板里。
- **接收端仍不按白名单过滤**（只落盘，心流决定理不理）；要不要改，记 `DV-FLOW-007`。
- **SDK 修补是依赖侧 bug 的绕行**：`@snowluma/sdk` 的发布包 dist 缺 `.js` 扩展名，
  不是本仓实现选择；升级依赖后 `postinstall` 会自动重打。
- 联网搜索仍是「未接线」（`DV-PLUGIN-003`），面板如实显示，没有假开关。
- MCP 发送工具在本 profile 未挂载，工具面卡会显示 0/N 可见；这是事实，不是本轮遗漏。
