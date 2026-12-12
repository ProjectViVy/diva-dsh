# 验证记录 v0.0.1 把第三方 `IM机器人` 挪进「VIVY工具」

> 全部在本机跑完（2026-12-11 17:5x–18:0x，Asia/Shanghai）。命令都在根仓执行。

## 1. 语法

| 文件 | 命令 | 结果 |
| --- | --- | --- |
| `plugins/dsh-vivy-studio/sidebar-core.js` | `node --check` | 0 |
| `tests/vivy-sidebar-core.test.mjs` | `node --check` | 0 |

## 2. 侧栏门禁

```
node tests\vivy-sidebar-core.test.mjs
ℹ tests 28  ℹ pass 28  ℹ fail 0
```

本轮 **26 → 28**（新增两例）：

| 新增用例 | 钉住什么 |
| --- | --- |
| `a third-party row ordered into the other range is re-homed into its block` | 行归 `tools`、图标带 `data-vivy-group="tools"`、`assertBlocks` 通过、心核仍是原生 7 行（没被吞）、位置在 `MSP` 之后且 `更多` 之前 |
| `the re-homed row is recognised by its icon, not by its label` | 同一行换成 `IM bots` 标签（图标类不变）依旧归 `tools` —— 证明认的是图标不是标签 |

夹具同步：`LABELS` 按真实 `order` 把 `IM机器人` 放在 `Superagent`/`自动化任务` 之后、`记忆卡片` 之前；新增 `ICONS = { 'IM机器人': 'dim-sidebarIcon' }` 并透传到 `navMarkup` / `railPage`；`rail: a folder opens one card…` 与 `narrow rail: …` 两处成员清单断言补上末位 `IM机器人`。

## 3. 模块规范门禁

```
node tests\vivy-module-standard.test.mjs
ℹ tests 10  ℹ pass 10  ℹ fail 0
```

它只扫 `plugins/`（我们的仓），不涵盖第三方行，所以本轮不需要往 `REGISTRY` 登记；跑它是确认没有把「注册了左栏入口却没登记分组」的门禁弄红。

同组的皮肤门禁也跑了：`node tests\vivy-skin-css.test.mjs` → **11/11**。它管的是收组 CSS 读 `[data-diva-<group>]` 这些属性（本轮没动 CSS），绿说明「行换了组、属性写法仍对得上表」。

## 4. 反向验证（证明新测试真的会红）

| 变异 | 结果 |
| --- | --- |
| 把 `if (rehome(nav, rows)) rows = rowsOf(nav)` 改成 `if (false)` | **5 红**：两条新用例 + 3 条夹具断言（心核卡片里多出 `IM机器人`、工具卡片里少了它、窄栏成员清单错位）。即「不搬」时它退回心核，正是本轮要修的现象 |
| 保留搬、删掉 `glyph.setAttribute("data-vivy-group", …)` | **1 红**：`the row does not carry the declaration its new group agrees with`。注意第二条新用例此时仍绿——因为搬到位后位置规则本来就会把它收进工具块，声明管的是「装里没有别的工具时它还算不算工具」，这正是代码注释里写的分工 |

两次都从备份恢复，恢复后 `git diff` 只剩本轮预期的三处改动，再跑一次 **28/28**。

## 5. 环境限制（不是本轮引入）

- `node --test <file>` 在本机沙箱里 **EPERM**：`node:test` 的 runner 用 `child_process.spawn` 的默认 `stdio:'pipe'`，Windows ACL 沙箱不允许打开命名管道（AGENTS §4 记过同类现象）。改用 `node tests/vivy-sidebar-core.test.mjs` 直跑（同进程内执行同一批用例），结果等价。
- `pwsh` 里 `node … 2>&1 | Select-Object` 同样会撞这条限制（`\\.\pipe\LOCAL\dotnet_…` 拒绝访问），所以上面的命令都没接管道。

## 未验证

1. **3082 真机**：左栏是否真的出现「VIVY工具 › IM机器人」、`MSP` 之后 `更多` 之前、收「VIVY工具」时它跟着收起、收「VIVY心核」时它不动。
2. **窄栏文件夹卡片**里 `IM机器人` 的排序（夹具断言已覆盖，真机未看）。
3. **其它界面语言**：英文 `IM bots`、俄语包下的真机标签——夹具用的是合成的 `IM bots`，不是真机语言切换。
4. **上游改类名**后的退化路径（应退回心核、块不裂）：只从代码路径推演，没有真机。
