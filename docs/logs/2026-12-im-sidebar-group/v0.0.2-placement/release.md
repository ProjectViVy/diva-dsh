# 发布记录 v0.0.2 归属决定、位置服务

- 版本：根仓未打 tag；三个 submodule 指针（`dsh-vivy-studio`、`third-party/dsh-im`）均未变
- 日期：2026-12-11
- 关联条目：TODOLIST `DV-UI-041`
- 取代：`v0.0.1-rehome`（同日、未上真机）

## 交付物

| 项 | 位置 | 说明 |
| --- | --- | --- |
| 归属判据 | `plugins/dsh-vivy-studio/sidebar-core.js` `baseGroupOf` | 保持不变：声明 → `TOOL` → 心核；但**不再有位置改判** |
| 成员列表的规范顺序 | `sidebar-core.js` `sync()` | 组头 + 组员拼成序列，只挪不在位的节点 |
| 第三方声明表 | `sidebar-core.js` `MARKS` + `announce()` | `dim-sidebarIcon` → `tools`，只写 `data-vivy-group`，不管位置 |
| 文档 | `plugins/dsh-vivy-studio/README.md`、`skills/vivy-module-dev/SKILL.md` §4 | 判据表与 order 区间的解释改为「默认心核 + 位置服务」 |
| 回归测试 | `tests/vivy-sidebar-core.test.mjs` | 29 例：新增「未知面板默认进心核并搬进块」「注册在 `更多` 下面的行被拉回块内」「换英文标签仍归组」；改写旧「位置边界」两条 |

## 未包含（明确不做）

- **不给新面板加标签白名单**：默认就是心核，`TOOL` 只用来把面板**移出**心核。
- **不改 `third-party/dsh-im`**：`pins.json` 保持「上游发布点」语义。
- **不动常驻行**：`日常` / `插件` / `自动化任务` / `更多` 仍是唯一留在两组之外的行，判据不变。

## 回滚

```bash
git -C plugins/dsh-vivy-studio checkout -- sidebar-core.js README.md
git checkout -- tests/vivy-sidebar-core.test.mjs skills/vivy-module-dev/SKILL.md
```

回退后 `IM机器人` 回到心核、野行问题复现；没有数据或配置要清理，重启一次宿主。
