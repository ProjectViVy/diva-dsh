# 验证记录 v0.0.3 两个组都改成白名单

> 本机跑完（2026-12-11 19:0x–19:1x，Asia/Shanghai），命令都在根仓执行。

## 1. 语法

| 文件 | 命令 | 结果 |
| --- | --- | --- |
| `plugins/dsh-vivy-studio/sidebar-core.js` | `node --check` | 0 |
| `plugins/dsh-vivy-studio/verify-skin.mjs` | `node --check` | 0 |
| `tests/vivy-sidebar-core.test.mjs` | `node --check` | 0 |
| `tests/vivy-module-standard.test.mjs` | `node --check` | 0 |

## 2. 门禁

| 命令 | 结果 |
| --- | --- |
| `node tests\vivy-sidebar-core.test.mjs` | **29 / 29 pass** |
| `node tests\vivy-module-standard.test.mjs` | **10 / 10 pass** |
| `node tests\vivy-skin-css.test.mjs` | **11 / 11 pass** |

侧栏 29 例中与本轮直接相关的：

| 用例 | 钉住什么 |
| --- | --- |
| `an unknown panel stays wild: no header, no fold, no mark` | 没声明、不在白名单 → `data-diva-group` 为 `undefined`、无 `.diva-core-row`、`assertBlocks` 通过、收心核后仍不受影响 |
| `a panel that registers below the launcher stays wild where it is` | 注册在 `更多` 下面的行保持原位，不被任何排序收走 |
| `a declaration naming a group that does not exist is ignored` | 非法声明值按「无声明」处理 → 野生，而不是落回某个兜底组 |
| `a third-party row ordered into the other range is re-homed into its block` | `IM机器人` 靠 `MARKS` 声明 `tools` 并排进工具块；心核整块仍在 |
| `each group keeps its own state` | 心核的存储键**仍是** `dsh.vivy.sidebar.core.v1`（改名会让收起的心核自己展开） |

夹具同步：`LABELS` 补上 `surfchannel`（线上真实存在、之前漏在 fixture 外），两处成员清单与工具卡片同步。

`vivy-module-standard` 新增对 `HEART` 的对账：每条 heart 成员的标签必须命中 `HEART` 白名单，
命中 `KEEP`/`TOOL` 会单独报错；`declaredIn()` 只认 `heart|tools`。

## 3. 反向验证

| 变异 | 结果 |
| --- | --- |
| `baseGroupOf` 把未认领的行回落到 `"heart"`（即 v0.0.2 的兜底） | **3 红**，且理由正确：`an unnamed panel was filed into a group`（`'heart' !== undefined`）、`a late panel was filed into a group`、`an unknown group id was filed somewhere instead of leaving the row wild`。恢复后 **29/29** |

## 4. 环境限制（非本轮引入）

`node --test <file>` 在本机沙箱 EPERM（runner 的 `child_process.spawn` 用管道 stdio，Windows ACL 沙箱拒绝命名管道）；
`pwsh` 里 `node … 2>&1 \| Select-Object` 同样会撞。门禁因此都直跑 `node tests/<file>.mjs`，且不接管道。

## 未验证

1. **3082 真机**：`/bundle` 仍是旧脚本，需重启宿主。验收见 `acceptance.md`。
2. **现有心核成员重启后是否都在**：靠 `HEART` 8 条标签推断（现有线上 8 行全部命中），真机未看。
3. **窄栏卡片**与英文/俄界面的真机标签。
4. **`verify-skin.mjs` 的浏览器段**：需要真机 + playwright，本轮只做了语法检查与判据改写。
5. **野生行的观感**：它按 shell 的 `order` 停在原位，可能与两个块交错；本轮不做美化，等主人看过真机再定。
