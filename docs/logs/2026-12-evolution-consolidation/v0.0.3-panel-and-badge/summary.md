# 面板精简 + 白日梦徽章收编

## 面板：9 tab → 6

| 处理 | 内容 | 理由 |
| --- | --- | --- |
| 删 | `ApprovalTab`（harness 专用审批） | `ApprovalBoard` 已聚合技能 / 人格 / 记忆三类，是超集 |
| 删 | `SessionsTab` | 概览已有「会话级 store N 个」 |
| 合并 | `HistoryTab` → 条目页「最近提交」卡 | 同一份数据的两个视角 |
| 保留 | 概览 / 白日梦 / 审批 / 条目 / 基准 / 设置 | 各自独立域 |

`client.js` 净减约 400 行；未新增 CSS，未引入内联样式（唯一一处 `style:{width:…}` 是既有条形图的动态百分比）。

## 徽章：`user-plugins/` → 主仓插件

新插件 `plugins/dsh-daydream-badge/`（客户端半 + 空宿主半），注册 `conversation.chat.turnTail`（order 15），读两个已上线接口：

- `GET /dsh-evolution/api/daydream` → `gate` / `refinements` / `live` / `archive`
- `GET /dsh-evolution/api/approvals?scope=global` → 技能待批数量

四态取一（同一时刻只渲染一条）：

1. 有待批技能 → `N 候选待批`（常驻）
2. 本会话 10 分钟内有提交 → `已精炼 · N 分钟前 +a / -r`
3. `gate.lastAt` 10 分钟内 → `白日梦：无事可记` / `白日梦：已产出`
4. 都不满足 → 不渲染

3 秒共享缓存（按 path，含在途合并），失败静默。

旧实现移到 `user-plugins/_retired/daydream-badge/`（`_` 前缀不被扫描），README 标注替代品。

## 接线

- `scripts/lib/component-setup.mjs`：`componentPackages()` 增加 `dsh-daydream-badge`；
- `scripts/setup.mjs`：`setup:user-plugins` 调到 `setup:components` **之前**——收编后 profile 里会留一条指向已消失目录的 link，`setup:components` 会因此直接报错，必须先清理。
