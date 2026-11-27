# v0.1.0 技能与连接器插件（一期：纯页面原型）

- 状态：**已实现并完成 profile 接线，待重启验收**
- 触发：用户 2026-11-24「在diva dsh的vivy工具分区下新建一个插件：叫做：技能与连接器，用来管理内置能力，技能，MCP,MSP和PENS。界面风格参考surfcore那个页面，先做纯页面。」
- 范围：`plugins/dsh-connectors/{package.json,cordis.patch.yml,index.js,client.js,README.md,.gitignore}`、`plugins/dsh-vivy-studio/sidebar-core.js`、`scripts/lib/component-setup.mjs`、`tests/connectors-client.test.mjs`、`tests/vivy-sidebar-core.test.mjs`、本日志目录、`TODOLIST.md`

## 设计与取舍（多·快·好·省）

- **最简方案**：新建独立本地插件 `plugins/dsh-connectors`（包名 `dsh-connectors`），服务端 `index.js` 仅提供最小 Cordis 入口（无路由、无存储），客户端 `client.js` 通过 `window.__ModuleLoader__.load` 注册 `main`（`key: 'connectors'`）与 `sidebar.panellist`（`id: 'connectors'`、`order: 18`、标签「技能与连接器」），并在 `dsh-vivy-studio/sidebar-core.js` 的 `TOOL` 白名单登记中英文标签使其归入 **VIVY工具** 分区。
- **备选与舍弃**：放进 `user-plugins/` 或复用 `dsh-daily`/`dsh-vivy-studio` 追加页面。用户明确要求在 VIVY工具 下新建独立插件，且后续二期需接真实能力注册与连接器读写接口，独立插件边界更干净。
- **UI 风格与数据边界**：复用 `scripts/lib/surfcore-panel.mjs` 与 SurfCore `.qbw-*` 的布局骨架（渐变顶栏、状态圆点、固定标签页、可滚动主体、底部状态栏）及 `--dsw-alias-*` 皮肤变量；五大管理域（内置能力、技能、MCP、MSP、PENS）共用数据驱动的 `CategoryView`，所有开关、筛选与「新建连接器（预览）」均仅保存在页面内存中，零后端请求。

## 未验证项

- 真宿主重启（`npm start`）后的实际渲染、侧栏分组落位与 `diva` / `vivy` 皮肤切换观感。
- 窄屏（`<760px`）下的实际折行与滚动体验。
- 全量 `npm test` 未跑（本次只跑了直接受影响的三个测试文件与 `setup:components`）。
