# 白日梦轮次标签（dsh-daydream-badge）

## 需求

2026-12-03 07:0x，主人在确认白日梦首次真实运行（面板显示「无事可记」）后提出：

> 我看见在每一轮对话后，有一个用量说明……做个小插件，显示是否进行了 daydream 或者是有提案待审批等。

## 做什么

在 `conversation.chat.turnTail` slot（每轮用量行所在的尾部区域）注册一个只读小标签：

- 本轮被白日梦窗口覆盖 → 显示判定：无事可记 / 1 提案待批 / 已拒绝 / 失败 / 跳过；
- 本轮没有被覆盖 → 「待审」；窗口 20 秒后才开，标签在挂载后 15/30/45 秒各重读一次，自动转成真实结果；
- 白日梦关闭、进化插件不可用时整个标签不显示。

## 为什么放 user-plugins，而不是 plugins/

它是只给自己用、还没定型的 UI 小件，符合 `user-plugins/README.md` 的定位：

| 维度 | 本插件 | 说明 |
| --- | --- | --- |
| 归属 | user-plugins/ | 不进主仓 git、不进 `npm test`、不进 `componentPackages()` |
| 装配 | `npm run setup:user-plugins` | profile 记一条 link，源码留盘 |
| 代码量 | 1 个 client bundle + 1 行 host 入口 | 纯读取，无 host 服务、无写入路径 |

若以后要长期化、给别人复用，再迁到 `plugins/dsh-daydream-badge` + 独立 setup 脚本。

## 设计取舍（多快好省）

- **最简方案（已采纳）**：client-only 插件，复用进化插件**已有**的 `GET /dsh-evolution/api/daydream`，不新增 host 端点、不新增存储、不改白日梦。
- **备选（不采纳）**：自己开 host 侧 HTTP 端点读 journal。多 80 行 host 代码 + 鉴权接线，只为省掉对进化插件公开接口的依赖；而进化插件是本仓自己的组件，接口稳定。
- **数据正确性**：只用窗口的 `turns: [from, to]` 判断覆盖（`from < turn <= to`），不猜「大概跑过」。
- **成本**：每个页面挂载共享一次请求（3 秒 TTL），加最多 3 次延迟重读；不发写请求。

## 未做

- 不在标签上做批准/拒绝动作：批准仍走「进化 → 审批」，避免把决策塞进一个只读装饰件。
- 不显示全局待批总数：聚合三家 owner 的 `/approvals` 较重，且每轮都调不值；白日梦自身的候选已由 `1 提案待批` 覆盖。
- 不做浏览器自动化验证：没有对 3082 的可控浏览器会话；真机验收留给主人重启后。

## 交付

`user-plugins/daydream-badge/{package.json,cordis.patch.yml,index.js,client.js,README.md}`
