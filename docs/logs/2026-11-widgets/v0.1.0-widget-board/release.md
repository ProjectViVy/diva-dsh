# v0.1.0 小组件板 · 发布

- 形态：新插件 + 两处既有插件的小改 + 一处启动器登记 + 一份 `.gitmodules` 条目。
  不上架 npm、不改 profile 里的端口/模型/凭据。
- 交付物：
  - `plugins/dsh-widgets/`（独立 git 仓，首个提交 `aa68dff`；gitlink 已 stage）
  - 根仓：`.gitmodules`（多一节）、`scripts/lib/component-setup.mjs`（多一行登记）
  - `plugins/dsh-daily/client.js`：删任务页签 + 任务空态
  - `plugins/dsh-vivy-studio/sidebar-core.js`：工具分组白名单加 `小组件|widgets`
  - `tests/widgets-{store,client,api}.test.mjs`（新，44 项）
  - `tests/daily-client.test.mjs`、`tests/vivy-sidebar-core.test.mjs`、`plugins/dsh-vivy-studio/verify-skin.mjs`（跟着改断言）
  - `docs/logs/2026-11-widgets/v0.1.0-widget-board/`（本目录）
  - 证据：`.artifacts/widgets-shots/`（截图 + report.json）、`.artifacts/widgets-*.mjs`
    （验证脚本：建隔离 profile、起实例、截图、端到端事件）
- 影响面：左栏多一行「小组件」（在 VIVY工具 里）；日常右栏少一个「任务」页签；新增
  `/dsh-widgets/api/*` 六条本机路由；新增 `$DSH_HOME/widgets/` 目录。
- **要重启一次**：宿主 `index.js` 改了，profile 也多了依赖与 bundle 条目。客户端
  `client.js` 只需刷新，宿主需要重启。
- profile 接线**已经做完了**（不用你再跑 `setup:components`）：`plugin_manager install_bundle`
  注册，`inspectComponents` 复核 `missing: []`、`componentCutoverReady: true`，
  `bundles` 末位有 `dsh-widgets`，`node_modules/dsh-widgets` 指向真实目录。
  **一个坑**：`install_bundle` 的 `link:` 要写**绝对路径**，写相对路径会被按 profile 目录
  解析成 `profiles/<name>/plugins/dsh-widgets`（不存在），于是报
  `cannot resolve profile bundle`——第一次就是这么失败的。
- 没做的：不联网（框里）；内置小件不可删；日常的任务数据源没有替代品（小组件是新的落点，
  但还没有「任务」这块卡）。

## 回滚

```powershell
# 1) 撤销既有插件的改动
git checkout -- plugins/dsh-daily/client.js plugins/dsh-vivy-studio/sidebar-core.js `
  scripts/lib/component-setup.mjs tests/daily-client.test.mjs tests/vivy-sidebar-core.test.mjs `
  plugins/dsh-vivy-studio/verify-skin.mjs

# 2) 摘掉子模块与登记
git rm --cached plugins/dsh-widgets
git checkout -- .gitmodules
npm run stop
npm run setup:components      # 会把 profile 里失效的 dsh-widgets 依赖清掉
npm start
```

`$DSH_HOME/widgets/`（用户自己加的小组件与状态）不会被回滚删掉——那是用户数据，
要清就手动删。

## 顺手记下的事实

- **macOS 上 Bash 起的 Chrome 起不来**：`Failed to create a ProcessSingleton` /
  `Failed to create socket directory`，即使 `--user-data-dir` 指到项目内、即使
  `mkdtemp` 出的全新目录。沙箱拦的是 Chrome 建 IPC socket 那一步。所以浏览器验证全部走
  宿主 `oil_ui_shoot`（它有自己的启动路径，能起），playwright 直连被这条路挡住。
  记下来省得下次再试。
- **`oil_ui_shoot` 的 `--steps` 不支持 `reload`**：用 `key F5`。
- **`--steps` 不支持跨 iframe 的选择器**（`iframe >> #id`），所以框内交互靠「放一个会把
  结果画在自己身上的探针小件」来取证，而不是点框里的按钮。
