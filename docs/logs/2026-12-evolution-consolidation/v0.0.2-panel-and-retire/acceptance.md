# 验收（C2 + C3，重启后由主人执行）

前置：`npm run stop && npm start`，浏览器硬刷新（Ctrl+F5）。

## A. 面板

| # | 步骤 | 期望 |
| --- | --- | --- |
| A1 | 打开「进化」 | 左栏 tabs：概览 / 白日梦 / 全部待批 / 审批 / 条目 / 精炼记录 / 会话 / 基准 / 设置 —— **没有 AutoDream** |
| A2 | 看「白日梦」页 | 三张卡：运行状态（最近判定 / 冷却）、最近精炼、已发布技能；页脚一行归档说明（AutoDream 请求数 / 旧白日梦窗口数） |
| A3 | 空态 | 文案说明"进化由 continual-harness 驱动，数据在 `<harness home>`；没有数据 ≠ 功能坏了" |
| A4 | 已发布技能卡 | 至少能看到 `rebuild-plugin-lib-after-source-change` v1（今天发布的那条） |

## B. 路由与 preset

| # | 检查 | 期望 |
| --- | --- | --- |
| B1 | `curl http://127.0.0.1:3082/dsh-evolution/api/dream` | 404（或统一失败体），不再是 Dream 状态 |
| B2 | `GET /dsh-evolution/api/daydream` | `{ ok:true, gate, refinements, live, archive }` |
| B3 | 模式选择器 | 不再出现「自动精炼 / dsh-autodream」 |

## C. 断线处的行为

| # | 步骤 | 期望 |
| --- | --- | --- |
| C1 | 个人助手的「能力提案」接受一次 | 明确报 **已退役**（`能力提案链路已退役…改用 harness_refine / /refine`），不再报"Evolution 接口不可用" |
| C2 | Laputa 面板尝试 stage 人格候选（若可触发） | 明确拒绝并说明"2026-12-03 退役，请直接编辑人格文件" |

## D. 精炼本身仍然可用

| # | 步骤 | 期望 |
| --- | --- | --- |
| D1 | 新开空白会话，做点小活，`/refine` | 正常出候选或"无可提炼"，不报错 |
| D2 | 「全部待批」 | 新候选可见、可批准；批准后技能目录里出现 |

## E. 自动 gate（可选）

把 `turnInterval` 临时改 2 → 重启 → 连续两轮 → `harness/reviews.jsonl` 出现一条判定，面板「白日梦」显示"最近判定"。

## 回滚

1. 运行态：从 `backup/pre-native-switch-20261203` + `.artifacts/backups/pre-native-switch-20261203/` 恢复三仓与数据。
2. 单点：把 `retired/` 下的文件移回原位、恢复 `cordis.patch.yml` 的 preset 块即可复活 Dream（不建议）。
