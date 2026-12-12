# 发布记录 v0.0.1 把第三方 `IM机器人` 挪进「VIVY工具」

- 版本：根仓未打 tag；submodule `dsh-vivy-studio` 与 `third-party/dsh-im` 均未改指针
- 日期：2026-12-11
- 关联条目：TODOLIST `DV-UI-041`
- 关联文档：`docs/logs/2026-12-im/dsh-im-source-install/`（这一行是怎么装进来的）、`plugins/dsh-vivy-studio/README.md` §Sidebar

## 交付物

| 项 | 位置 | 说明 |
| --- | --- | --- |
| 手动归组表 | `plugins/dsh-vivy-studio/sidebar-core.js` `MARKS` | `dim-sidebarIcon` → `tools`；当前只有这一条 |
| 搬位置 + 写声明 | `plugins/dsh-vivy-studio/sidebar-core.js` `rehome()` | 幂等：已在 `更多` 前面就不动 |
| 接线 | `plugins/dsh-vivy-studio/sidebar-core.js` `sync()` 开头 | 命中就重读行列表，再走既有判据 |
| 文档 | `plugins/dsh-vivy-studio/README.md` | 在「Membership is by label and position is by the plugin's own order」之后加一段，说明第三方行为什么不能进 `TOOL` |
| 回归测试 | `tests/vivy-sidebar-core.test.mjs` | +2 例；`LABELS` 补 `IM机器人`（位置按真实 `order` 排）、新增 `ICONS` 夹具与 `icons` 透传；两处成员清单断言同步 |

## 未包含（明确不做）

- **不改 `third-party/dsh-im`**：submodule 保持在上游发布点 `c4b1aa1`，`pins.json` 不变。取舍见 `summary.md` 末节。
- **不把 `IM机器人` 加进 `TOOL` 白名单**：加了就是「声明不搬」，会把整个心核吞进工具块。这条是禁令，不是遗漏——将来谁想「顺手加个标签」，新测试会先红。
- **不动上游的可见性开关**：`sidebar-settings.js` 那套「在设置里关掉侧栏行」仍然有效，本改动只决定它出现时归哪一组。

## 回滚

```bash
git -C plugins/dsh-vivy-studio checkout -- sidebar-core.js README.md
git checkout -- tests/vivy-sidebar-core.test.mjs
```

回退后行为回到本轮之前：这一行落回「VIVY心核」、排在 `自动化任务` 之后。没有数据、没有配置、没有依赖需要清理；重启一次宿主让新脚本生效。
