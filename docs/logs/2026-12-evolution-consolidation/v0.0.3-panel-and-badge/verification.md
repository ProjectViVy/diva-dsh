# 验证

## 面板（lead 亲自复核）

| 检查 | 结果 |
| --- | --- |
| `node --check client.js` | 0 |
| TABS | 6 项：概览 / 白日梦 / 审批 / 条目 / 基准 / 设置 |
| 分派 | 旧 `approval` / `history` / `sessions` 分支已删 |
| `ApprovalTab\|SessionsTab\|HistoryTab` 残留 | 0 处 |
| 「最近提交」卡 | 条目页，读 `/history?limit=20`，空态一句话 |
| `node --test tests/evolution*.test.mjs`（5 套） | 0 失败（含 111 例总集） |
| `node --test tests/vivy-module-standard.test.mjs` | 0 失败 |
| 内联样式 | 仅 1 处既有 `style:{width:N%}`（条形图数据驱动，非样式体系） |

## 徽章（lead 亲自复核）

| 检查 | 结果 |
| --- | --- |
| `node --check` 两个入口 | 0 |
| `node --test tests/daydream-badge.test.mjs` | 9 例 0 失败 |
| 插件文件 | package.json / cordis.patch.yml / index.js / src/client.js / README.md 齐备 |
| 旧目录 | `user-plugins/daydream-badge` 已不存在；`_retired/daydream-badge/` 五件齐备 |
| 接线 diff | `component-setup.mjs +3`、`setup.mjs +9/−3`，均已归一 LF |
| `setup-user-plugins --check` | 报告「残留 link，源码目录已不在 —— `--sync` 会清理」（符合预期，待主人停面板后清理） |

## 未验证

- 真机渲染：面板 6 tab、「最近提交」卡、徽章四态都没在浏览器里看过。
- 徽章第 3 态（gate 判定）在真机暂时不会出现：`reviews.jsonl` 仍不存在，自动 gate 从未触发。
- `refinements[].sessionKey` 与前端 `sessionId` 的书写形式只在假 fetch 里对过，真机未对。
- 归档计数修正（上一轮）同样等重启生效。

## 已知既有失败（与本轮无关）

- `tests/ownership-boundaries.test.mjs` 一条：Windows 路径分隔符比较。
- `tests/dev-startup.test.mjs` 两条：LF 锚点遇上 CRLF 的 `scripts/dev.mjs`。
