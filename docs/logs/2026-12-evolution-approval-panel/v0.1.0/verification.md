# 验证

| 命令 | 结果 |
| --- | --- |
| `node --test tests/evolution-approvals.test.mjs` | 8/8 |
| `node --test tests/evolution-approval-board-client.test.mjs` | 5/5 |
| `npm test`（根仓） | **1862 项，1855 过，7 跳过，0 失败** |
| `node --check plugins/dsh-evolution/src/{approvals,http}.mjs` | 通过 |
| `node --check plugins/dsh-laputa/internal.mjs` | 通过 |

## 用例覆盖

| 用例 | 钉住什么 |
| --- | --- |
| 来源按 `requestId` 前缀判定 | `daydream_` / `dream_` / manual 不会互相冒充 |
| 技能行带 digest、证据会话、行级增删 | 面板需要的最小信息集 |
| 会话页只留本会话证据的行，且永不含人格 | 作用域语义不被"看起来相关"污染 |
| 同目标旧候选被标记而非移除 | 取代是标注，不是删除 |
| 记忆提案按 `session:` 锚归因，无锚则全局 | 不猜 |
| 一个 owner 挂掉 → `partial` + 其余照常 | 降级而非整页报错 |
| 会话视图带 `globalTotal` | 底部那行"全局还有 M 条"有数据 |
| 未展开材料时没有批准按钮 | 防盲批 |
| 批准打给对应 owner（记忆走 `/actmem/decide-pin`） | 不存在共享写路径 |
| 客户端注册 `conversation.view`、order 40、传 sessionId | 挂载点不会悄悄退化 |

## 未被覆盖

- `/approvals` 的 HTTP 层（路由 12 行，且依赖真实组件通道）。
- harness `/pending` 是 TS，**未重建 lib 前不生效**；这也是唯一必须停面板的一步。
