# v0.4.0 交付与回滚

## 交付物

| 路径 | 说明 |
| --- | --- |
| `plugins/dsh-connectors/skills.js` | 技能真实管理（宿主注册表 + `SKILL.md` 写入 + 回收站删除 + 复制） |
| `plugins/dsh-connectors/mcp/engine/**` | **搬来的 MCP 引擎**：`dsh-plugin-tool-management@0.23.0` 的 `lib/**` 对应文件逐字节相同（MIT，`mcp/LICENSE`） |
| `plugins/dsh-connectors/mcp/engine/hub.js`、`…/atomic-write.js`、`…/memories/index-io.js` | 三个垫片：换 hub 根、原子写、让引擎的相对 import 不用改 |
| `plugins/dsh-connectors/mcp/host.js` | 宿主适配层：10 项依赖 + 停用表四态读 + 补丁备份 + 启动对账 + op 分派 |
| `plugins/dsh-connectors/mcp.js` | 单路由 `POST {op, args}` → `mcpm-*`；`GET` 只做只读自查 |
| `plugins/dsh-connectors/http-util.js` | `HttpError` / `send` / `readJsonBody` |
| `plugins/dsh-connectors/index.js` | 两条前缀路由 + 共用本机/同源守卫 + `tools.guard` + agent 作用域可见性 |
| `plugins/dsh-connectors/client.js` | 技能页 + MCP 页（移植版：页头统计、分组列表、增删启停、详情逐工具开关、导入导出、停用表损坏横幅） |
| `plugins/dsh-connectors/{package.json,README.md}` | 文件清单（含 `mcp/`）、接口、许可与写边界 |
| `tests/connectors-skills.test.mjs`、`tests/connectors-mcp.test.mjs`、`tests/connectors-client.test.mjs` | 22 条连接器用例 |
| `docs/logs/2026-11-connectors/v0.4.0-skills-live-management/` | 四件套 + `spec/`（三份只读研究：宿主引擎、可见性、客户端契约） |

## 第三方代码与许可

- 来源：`dsh-plugin-tool-management@0.23.0`（`https://github.com/ouli-1242/dsh-plugin-tool-management`），MIT。
- 范围：`mcp/engine/{mcp,boot,compat}/*.js` + `host-names.js` / `stale-write.js` / `catalog-caps.js`。
- 许可证副本：`plugins/dsh-connectors/mcp/LICENSE`。
- 跟进方式：上游升级时按文件 diff 重新搬运；本仓只在 `host.js` 与三个垫片里写自己的逻辑，**不改引擎文件**。

## 生效条件

1. 宿主重启：`npm run stop && npm start`。不重启，两条新路由不存在，页面会停在「正在读取…」。
2. 浏览器 Ctrl+F5：`client.js` 是插件客户端脚本，普通刷新可能吃缓存。
3. 无配置迁移、无数据迁移。MCP 的侧车与备份目录（`$DSH_HOME/connectors/mcp/`）在第一次写操作时自动创建。

## 回滚

- 代码：本轮只有新增文件与就地修改，`git status` 看 `plugins/dsh-connectors/` 与 `tests/connectors-*`，回退这些即可；
  没有改 `deepseek-harness/`、`superagent/`、`plugins/surfcore/`。
- 数据：面板在 `$DSH_HOME/skills`、`$DSH_HOME/connectors/trash/skills`、`$DSH_HOME/connectors/mcp` 下写文件；
  MCP 写操作会改 `cordis.patch.yml`，每次改前都备份到 `$DSH_HOME/connectors/mcp/backups/`（各留 5 份，文件名带层级与时间戳），
  回滚补丁 = 把对应 `.bak-…` 复制回去。
- 回收站不会自动清空，保留多久由 owner 决定。

## 风险

- **写补丁可能让宿主起不来**（缩进 / 重复 loader id）。本轮搬来的护栏：写前备份、`insert:` 块的固定缩进生成器、
  重复 id 守卫、写后归属注释。但真机未验证，第一次正式写之前建议先手抄一份 `cordis.patch.yml`。
- **重启两段写被打断**会让服务器停在停用态。护栏：`mcp-restart-state.json` 标记 + 启动时按备份反推恢复（有用例覆盖）。
  没有 `pluginInventory` 服务，所以重启 op 不等 loader 反映，界面会在下一次轮询时按补丁真值刷新。
- **打码值入库**会不可逆丢掉真密钥。护栏：`mcpm-list` 一律打码、`buildInsertBlock` 末道拒绝写入打码串、编辑态用旧值顶替。
- 技能启停依赖宿主 watcher。watcher 异常时文件已改、目录未刷新，表现为「改完这一轮不生效」，重启宿主可恢复。
- 面板没有鉴权层，只依赖本机 host 检查 + `connection.requestRejection` + 同源 Origin；对外暴露 3082 时不要用面板做管理。
