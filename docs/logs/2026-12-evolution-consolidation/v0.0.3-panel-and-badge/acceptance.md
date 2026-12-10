# 验收（需主人执行，因为要停面板）

## 安装顺序（不可颠倒）

```powershell
npm run stop
npm run setup:user-plugins     # 清理指向已消失目录的 dsh-daydream-badge link
npm run setup:components       # 把 plugins/dsh-daydream-badge 链进 profile
npm start
```

第一步若跳过，`setup:components` 会报「Existing profile dependency dsh-daydream-badge points elsewhere」并中止。

## 面板

| # | 检查 | 期望 |
| --- | --- | --- |
| P1 | 左栏 tabs | 概览 / 白日梦 / 审批 / 条目 / 基准 / 设置 —— 共 6 个 |
| P2 | 审批页 | 直接是三类待批的聚合列表（不再有「全部待批」与「审批」两份） |
| P3 | 条目页底部 | 「最近提交」卡：时间 + summary + 作用域 + 应用/拒绝数 |
| P4 | 白日梦页脚 | 归档行显示 AutoDream「未计数（档案 ~60 MB）」、旧白日梦窗口 21 个 |

## 徽章

| # | 场景 | 期望 |
| --- | --- | --- |
| B1 | 有技能待批 | 轮次尾部出现 `N 候选待批` |
| B2 | 刚做过一次精炼（10 分钟内） | `已精炼 · N 分钟前 +a / -r` |
| B3 | 什么都没发生 | 尾部干净，不占位 |
| B4 | 后端不可用 | 静默，不报错、不刷屏 |

## 回退

- 面板：`git -C plugins/dsh-evolution checkout -- src/client.js`（并回滚测试）。
- 徽章：从 profile 移除 `dsh-daydream-badge`（`node scripts/setup-user-plugins.mjs` 的 `--sync` 或手改 profile），旧实现仍在 `user-plugins/_retired/daydream-badge/`。
