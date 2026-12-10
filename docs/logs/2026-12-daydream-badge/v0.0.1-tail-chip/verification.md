# 验证记录 v0.0.1

## 1. 语法

```text
node --check user-plugins/daydream-badge/client.js  → 通过
node --check user-plugins/daydream-badge/index.js   → 通过
```

## 2. 结构检查（只读，不需要停面板）

```text
node scripts/setup-user-plugins.mjs --check

== 用户插件（第三档源码级）：C:\Users\Administrator\Desktop\diva-dsh\user-plugins
  dsh-daydream-badge  [就绪]  C:\Users\Administrator\Desktop\diva-dsh\user-plugins\daydream-badge
  dsh-oil-ui  [就绪]  C:\Users\Administrator\Desktop\diva-dsh\user-plugins\dsh-oil-ui
  dsh-daydream-badge: 未注册 —— npm run stop && npm run setup:user-plugins
```

判定：目录结构、`dsh.bundle.patch`、入口文件三项满足；因为要改 profile，脚本拒绝在面板
运行时注册（符合 `user-plugins/README.md` 的规则）。

## 3. 接口事实核对（只读源码）

| 事实 | 证据 |
| --- | --- |
| slot 名与 owner | `packages/client/ui-chat/src/client/contract/slots.ts:492`：`'conversation.chat.turnTail': { kind: 'list'; scope: 'session'; owner: TurnTailOwnerProps }` |
| session scope 会传 `sessionId` | `ui-deliverables/src/client/Deliverables.tsx` 从同一 slot 的 props 解构 `sessionId` |
| 轮号字段 | `TurnLocation.turn: number`（`ui-conversation/src/client/contract/conversation.ts:105`） |
| 窗口数据 | `plugins/dsh-evolution/src/http.mjs:245` `GET /daydream` → `status()` 含 `config`、`today`、`windows[]`（`turns`、`verdict`、`reason`、`sessionId`） |
| 面板自身也走同一接口 | `plugins/dsh-evolution/src/client.js:8` `const API = '/dsh-evolution/api'` |

## 4. 未验证（真机）

| 项 | 状态 |
| --- | --- |
| 注册后 profile 能加载该 client bundle | 未验证：需要 `npm run stop && npm run setup:user-plugins && npm start` |
| 每轮 tail 出现标签 | 未验证：同上 |
| 15/30/45 秒重读把「待审」转成真实判定 | 未验证：需要一轮达到门槛（3 用户轮或单轮 10 次工具调用） |
| 标签样式与用量行不挤 | 未验证：纯 inline style，没有截图证据 |

## 5. 已知限制

- 仅覆盖白日梦窗口；AutoDream 候选项不在这个标签里。
- 标签只读（`data-daydream-verdict` 便于以后取数），不做批准动作。
