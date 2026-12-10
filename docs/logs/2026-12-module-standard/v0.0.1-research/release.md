# 发布：v0.0.1-research

**本轮不发布任何代码**。产出是一份调研报告 + 一份决策清单，等待主人拍板后才进入实施。

## 产物

| 文件 | 用途 |
| --- | --- |
| `docs/research/vivy-module-ui-and-sidebar-standard.md` | 主报告：结论 / 现状盘点（UI 骨架、MSP 偏差、侧栏判据与注册表、现有门禁）/ 候选方案 / 卡点 / 决策清单 D1–D8 |
| `docs/logs/2026-12-module-standard/v0.0.1-research/{summary,verification,acceptance,release}.md` | 本轮交付记录 |
| `docs/logs/2026-12-module-standard/v0.0.1-research/evidence/*.png` | 4 张真机截图（记忆卡片 / 记忆宫殿 / 人格 / MSP） |
| `TODOLIST.md` DV-STD-001 | 决策闸门条目（waiting-user） |

## 拍板后的实施蓝图（尚未动工，供评估工作量）

1. **规范文档**（D1/D2）：`docs/design/vivy-module-standard.md`，含
   - UI 章：骨架图、12 项规格表、token 映射块（可整段复制）、字号/间距/圆角/断点阶梯、三态、反例（MSP 10 条）、checklist；
   - 侧栏章：两组与常驻行的定义、order 区间（心核 10–16 / 工具 17–29 / ≥30 必须声明）、新面板声明方式、示例（AS-IS 与 TO-BE）。
   - `AGENTS.md` 只加一行链接（不改 §1 落点表）。
2. **侧栏判据升级**（D5）：`sidebar-core.js` 加「位置边界定组 + 结构判定常驻行 + 图标声明优先」，保留白名单表作语义说明；`tests/vivy-sidebar-core.test.mjs` 补非中英标签用例与边界用例。
3. **脚手架 + 门禁**（D3/D4）：`scripts/new-panel.mjs` 生成骨架；`tests/vivy-sidebar-registry.test.mjs` 与 `tests/vivy-module-ui.test.mjs`（豁免清单）。
4. **MSP**（D8）：若收编 → `third-party/dsh-msp` 子模块 + 面板按 SOP 重写 + `componentPackages()` 登记 + 验收截图。

## 回滚

本轮无代码改动，无需回滚；删除 `docs/research/vivy-module-ui-and-sidebar-standard.md`、
`docs/logs/2026-12-module-standard/` 与 `TODOLIST.md` 的 DV-STD-001 条目即回到调研前状态。

## 提交建议

一次提交，英文 Conventional Commit：

```
docs(research): VIVY module UI and sidebar grouping standard
```

按 `AGENTS.md` §6 **未自动提交**。
