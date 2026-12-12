# 验证记录 v0.0.2 归属决定、位置服务

> 本机跑完（2026-12-11 18:4x–18:5x，Asia/Shanghai），命令都在根仓执行。

## 1. 语法与门禁

| 命令 | 结果 |
| --- | --- |
| `node --check plugins\dsh-vivy-studio\sidebar-core.js` | 0 |
| `node --check tests\vivy-sidebar-core.test.mjs` | 0 |
| `node tests\vivy-sidebar-core.test.mjs` | **29 / 29 pass** |
| `node tests\vivy-module-standard.test.mjs` | **10 / 10 pass** |
| `node tests\vivy-skin-css.test.mjs` | **11 / 11 pass** |

侧栏用例 26 → 29：

| 用例 | 钉住什么 |
| --- | --- |
| `an unknown panel is filed into 心核 and moved into its block` | 未认领的面板归 `core`、落在心核组头之后/工具组头之前、`工具` 的折叠不收它 |
| `a panel that registers below the launcher is pulled into its block` | fixture 把新行追加在 `更多` **之后**（真实故障形状），它被拉回 `core` 块，不再留在启动器下面 |
| `the re-homed row is recognised by its icon, not by its label` | `IM机器人` 换英文标签 + 同图标类，仍归 `tools` |

改写的两条旧断言：`the header settles instead of re-inserting itself`（比较对象从 `own[0]` 变成 `top`/`prev.nextSibling`）、`a declaration outranks the label, and a declared row moves into its block`（原「位置规则把后面的行扫进工具」改为「声明为 core 的行被搬回心核块」）。夹具 `LABELS`/`ICONS` 与两处成员清单同步（`IM机器人` 现在排在工具块首）。

## 2. 反向验证（证明新用例会红）

| 变异 | 结果 |
| --- | --- |
| 把规范顺序里的插入改成 `if (false)`（等于不排序、也不放组头） | **12 红**：两条新用例 + 心核/工具卡片 + 声明用例等；失败理由含「the two groups are not both there」 |
| 恢复旧的位置扫块（`boundary = base.indexOf("tools")` 往下全算工具） | **8 红**，且理由正是本轮要修的两件事：`an unnamed panel is not filed into 心核 by default`（`'tools' !== 'core'`）、`a late panel is not filed into 心核`、`a core declaration behind the tools block was re-filed as a tool`，以及 `the re-homed row swallowed the 心核 block`（IM 吞掉心核） |

两次都从备份恢复，恢复后 `git diff` 只剩预期改动，再跑 **29/29**。

## 3. 环境限制（非本轮引入）

`node --test <file>` 在本机沙箱 EPERM（runner 用 `child_process.spawn` 的 `stdio:'pipe'`，Windows ACL 沙箱不允许命名管道，AGENTS §4 记过）；`pwsh` 里 `node … 2>&1 \| Select-Object` 同样会撞这条。所以上面的门禁都是 `node tests/<file>.mjs` 直跑，并且没有接管道。

## 未验证

1. **3082 真机**：`/bundle` 里仍是旧脚本，需要重启宿主才能看到。验收步骤见 `acceptance.md`。
2. **窄栏卡片**里工具成员的顺序（`IM机器人` 现在排块首）：夹具断言覆盖，真机未看。
3. **英 / 俄界面**下的真机标签：夹具用合成的 `IM bots`，不是真机语言切换。
4. **上游改图标类名**后的退化路径：只从代码推演（表不匹配 → 行归心核 → 仍被搬进心核块），没有真机。
5. **React 重渲染与手工移动的相互影响**：按「React 只在子序列变化时移动节点」推断稳态不抖，真机未做长时间观察。
