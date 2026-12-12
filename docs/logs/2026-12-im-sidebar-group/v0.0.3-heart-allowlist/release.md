# 发布记录 v0.0.3 两个组都改成白名单

- 版本：根仓未打 tag；`dsh-vivy-studio`、`third-party/dsh-im` 的 submodule 指针未变
- 日期：2026-12-11
- 关联条目：TODOLIST `DV-UI-041`
- 取代：`v0.0.1-rehome`、`v0.0.2-placement`（同日、均未上真机）

## 交付物

| 项 | 位置 | 说明 |
| --- | --- | --- |
| 组配置 | `plugins/dsh-vivy-studio/sidebar-core.js` `GROUPS` | `heart` / `tools`；每组的 nav 属性与存储键写在配置里，心核沿用 `dsh.vivy.sidebar.core.v1` |
| 心核白名单 | 同上 `HEART` | 8 个固定标签；未命中即野生 |
| 野生语义 | 同上 `baseGroupOf` / `sync()` | `null` = 无组：不进桶、不进排序序列、不加标记 |
| 声明值 | 同上 `DECL` / `GROUP_IDS` | `heart` / `tools`（`core` 不再合法） |
| 样式 | `plugins/dsh-vivy-studio/theme.css` | 收组规则改 `[data-diva-heart="collapsed"] > …[data-diva-group="heart"]` |
| 验收脚本 | `plugins/dsh-vivy-studio/verify-skin.mjs` | `GROUP_KEYS`/`GROUP_IDS`/探针与断言改名；「成员 = 非常驻行」的断言放宽为「两组之和 ≤ 非常驻行」（野生行不在任一组） |
| 文档 | `plugins/dsh-vivy-studio/README.md`、`skills/vivy-module-dev/SKILL.md` §4/§5 | 判据表、顺序、order 区间、checklist 全部改成「两组都是白名单 + 默认野生」 |
| 测试 | `tests/vivy-sidebar-core.test.mjs`、`tests/vivy-module-standard.test.mjs`、`tests/vivy-skin-css.test.mjs` | 见 `verification.md` |

## 未包含（明确不做）

- **不把野生行排到末尾**：野生 = 不碰，位置由 shell 的 `order` 决定。
- **不给 `core` 留别名**：一个组只留一个名字，避免两份事实。
- **不改现有面板的 `order`**：这一轮只改「归哪组」和「没组怎么办」。
- **不改 `third-party/dsh-im`**。

## 回滚

```bash
git -C plugins/dsh-vivy-studio checkout -- sidebar-core.js theme.css verify-skin.mjs README.md
git checkout -- tests/vivy-sidebar-core.test.mjs tests/vivy-module-standard.test.mjs tests/vivy-skin-css.test.mjs skills/vivy-module-dev/SKILL.md
```

回退后心核恢复兜底、`core` 标识回来；存储键没变过，所以两版的收起状态都能读。重启一次宿主生效。
