# 验证

## 命令与结果

| 命令 | 结果 |
| --- | --- |
| `node --check` 于 `plugins/dsh-laputa/src/client.js`、`plugins/dsh-evolution/src/dream.mjs` | 0 |
| `cd plugins/dsh-laputa && npx tsc -p tsconfig.build.json` | 0 |
| `cd plugins/dsh-laputa && npx vitest run` | **281 通过 / 7 跳过（288）**；新增 2 例：`createdAt`/`quote`/`changedFiles` 会落进候选并被 `status`/`detail` 读出；producer 没给就不编 |
| `cd plugins/dsh-evolution && node --test tests/*.test.mjs` | **35 通过**；新增断言：stage body 带 `quote`、`summary` 不再以「人格：」开头 |
| `node --test tests/*.test.mjs` | 1848 tests / **1837 通过 / 3 失败**（`dev-startup`×2、`ownership-boundaries`，均为既有问题） |
| `node --test tests/laputa-panel.test.mjs` | 17/17（含「选历史版本渲染服务端 diff」——这条在重构中红过一次，见下） |

## 视觉

静态渲染（发布组件代码 + 组件 CSS + 磁盘上那条真实候选）截图，1440×900：

- 改后列表：[after-list.png](diagnosis/after-list.png)
- 改后详情：[after-detail.png](diagnosis/after-detail.png)
- 改前/改后并排：[before-after.png](diagnosis/before-after.png)

渲染报告的 lint 只有一条：`p.lp-kicker` 10.5px 小于 11px——这是模块规范里 kicker 的规定字号，不是缺陷。横向溢出、控制台错误、加载失败均为 0。

## 过程中抓到并修掉的两个真 bug

1. **首帧会崩面板**：`const changed = (detail.changedFiles ?? [])` 写在 `detail ?` 判断之前，`detail === null` 时抛 `Cannot read properties of null`。静态渲染直接撞出来了（活面板打开「人格进化提案」也会崩）。已改为 `detail?.changedFiles`。
2. **`DiffFiles` 做成组件后，`版本对比` 那条测试红了**：`tests/laputa-panel.test.mjs` 的 `createElement` 不展开函数组件，于是 diff 文本从树里消失。把它改成普通函数 `diffFiles(files, options)`（本来就没有 hooks），树保持平铺，测试恢复。

## 未验证

- 真实浏览器里的观感（活面板要登录态；静态页只能证明结构与字色行长）。
- 真机跑一次新做梦 → 候选带 `quote`/`createdAt` → 面板显示原话块（需要重启 + 等一次梦）。
- 旧候选（没有 `createdAt`）在真机上是否显示「时间未知」——单测覆盖了分支，未在真数据上看到。
