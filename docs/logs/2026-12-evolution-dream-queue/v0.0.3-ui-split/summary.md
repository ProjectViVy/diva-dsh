# v0.0.3 两条链各占一个 tab：白日梦管能力，AutoDream 管人格

- 状态：部分交付（代码、测试、文档完成；**需重启 3082 + 硬刷新**才换上新 client bundle）
- 范围：`plugins/dsh-evolution/src/client.js`、`tests/{evolution,evolution-daydream-panel}.test.mjs`、`docs/dream.md`
- 验证：根仓 evolution/daydream 相关 115/115；插件 37/37；`node --check` 通过
- 未验证：真机视觉（客户端包在重启后才换 rev）
- 下一步：重启后按 acceptance.md 过 A1–A3
- 回滚：`git -C plugins/dsh-evolution checkout -- src/client.js`；根仓 `git checkout -- tests/ docs/dream.md`

## 改了什么

1. **新增「AutoDream」tab**：左栏 tab 从 `概览 / 白日梦 / 审批 / 条目 / 基准 / 设置` 变为 `概览 / 白日梦 / AutoDream / 审批 / 条目 / 基准 / 设置`。
2. **人格链独占 AutoDream 页**：顶部一句边界说明（只改 IDENTITY / RELATIONSHIP / DREAM / DARK，不碰能力；提案进「人格 → 提案」），下面「最近的梦」+「现在做一次梦」+「做梦提示词」+ 旧 AutoDream 请求归档。
3. **「白日梦」只剩能力侧**：continual-harness 的自动精炼门（运行状态）、最近精炼、已发布技能、旧白日梦窗口归档；页脚加一句「人格链（AutoDream）在『AutoDream』页，不在这张能力表里」。
4. **`DreamTab` 自己取数**：`/dream` 为主读，`/daydream` 只取归档数字且失败不拖垮页面；状态行的「冷却」改成「冷却 12h / 空梦 2h」，与 v0.0.2 的 gate 语义对齐。

## 影响面

- 纯前端：路由、服务、账本、人格与候选都没动。
- 「现在做一次梦」按钮和提示词编辑器从白日梦页搬到 AutoDream 页，行为不变。
- 审批页仍聚合技能 / 人格 / 记忆三类，不受影响。
- 需要重启 3082；`pnpm run dev:web` 没在跑，客户端不会热更新。

## 未验证

- 真机渲染：新 tab 的顺序、AutoDream 页两张卡在真实视口的观感（本机 agent 无法看图，只能读服务端下发的 bundle 与 DOM 文本）。
- 硬刷新后客户端 bundle 的 `rev` 是否随重启更新（已在上一轮确认 bundle 由启动时生成）。

## 备注

- 拆分理由来自主人 2026-12-05 的原话：「白日梦指的是进化板块，只管能力；autodream指的是仅改变人格的链路。我感觉可能ui放置有点问题。」
- 如果之后觉得 AutoDream 不该留在「进化」面板，可以把它升成一个独立侧栏页（同插件内加第二个 panel，不动人格面板），或搬进「人格」面板（跨插件，工作量大）。
