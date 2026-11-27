# 验证：v0.3.0 个人助手一期

环境：Windows / Node v24.14.1 / 工作目录 `C:\Users\Administrator\Desktop\diva-dsh` / 文件沙箱 workspace-write。
本机沙箱**禁止子进程 spawn 与 stdout 管道捕获**，所以：

- `node --test`（默认 per-file 子进程）→ `spawn EPERM`；
- 逐文件循环 `node ... | Out-String` → 输出为空（管道被拒）；
- 改用 `node --test --test-isolation=none <files...>`（同进程跑，不 spawn）逐个/分批跑。

## 1. 语法

| 命令 | 结果 |
| --- | --- |
| `node --check plugins/dsh-daily/index.js` | 过 |
| `node --check plugins/dsh-daily/job.js` | 过 |
| `node --check plugins/dsh-daily/sources.js` | 过 |
| `node --check plugins/dsh-daily/client.js` | 首次失败 `SyntaxError: missing ) after argument list` @2770（`AssistantPage` 少两层括号）；补齐后过 |
| `node --check plugins/dsh-vivy-studio/sidebar-core.js` | 过 |

括号问题的定位方式：对 `client.js` 2660–2775 逐行统计 `(`/`)` 深度，深度在 return 末尾应归零、实际为 1 → 在「每日任务」「内容偏好」两处各补一个 `)`，末尾再补一个。

## 2. 单文件测试

```
node --test --test-isolation=none tests/daily-job.test.mjs
```
17 tests / 17 pass / 0 fail（配置默认与越界、原子写、坏 JSON、时区、到点、保留期、扫描成功、白名单截断、坏产物、失败暂停与手动救回、关掉开关、单飞、status、startDailyJob 挂载与去重）。

```
node --test --test-isolation=none tests/daily-sources.test.mjs
```
8 / 8（TODOLIST 解析与 done 过滤、repoRoot 解析、工单 200/403/抛错/无 origin、提案最新版本与无库、schedule active/逾期/窗口、投影 todo 上限与 goal 过滤、collect 单路失败与排序）。

```
node --test --test-isolation=none tests/daily-today.test.mjs
```
36 / 36（原有 30 项 + 配置读写与 400、状态与只读记忆、digest 501、真扫一次落盘并在 `/today` 带 brief、坏 brief→null）。

```
node --test --test-isolation=none tests/daily-client.test.mjs
```
68 tests / 64 pass / 0 fail / 4 skipped（4 项是 `FREE_HTML_UI` 开关下本来跳过的 iframe 用例）。新增覆盖：注册 4 个槽位、`assistant` 的 key/id/order/中英标签、面板六段、保存 PUT 带完整配置、400 逐条 problems、立即扫描 POST、读不到配置、Today brief 两区与三态、`briefOf`/`briefSpec`。

```
node --test --test-isolation=none tests/vivy-sidebar-core.test.mjs
```
8 / 8（TOOL 白名单同时含 `个人助手` 与 `assistant`）。

## 3. 相关面批次

```
node --test --test-isolation=none tests/daily-client.test.mjs tests/daily-job.test.mjs tests/daily-sources.test.mjs \
  tests/daily-today.test.mjs tests/vivy-sidebar-core.test.mjs tests/contracts.test.mjs \
  tests/ownership-boundaries.test.mjs tests/component-boundaries.test.mjs
```
150 tests / 146 pass / 0 fail / 4 skipped，exit 0。含边界扫描（`component-boundaries` 的 persona/role/pet 与 SurfCore 导入、`ownership-boundaries` 的 MemPalace/Evolution/Laputa/Superagent 互导）——新增的两个 `.js` 没有引入跨域导入。

## 4. 全量 `npm test`：**没跑成**

`npm test` = `node --test tests/*.test.mjs`，默认每个文件起一个子进程 → 沙箱 `spawn EPERM`。基线记录是 1472 / 1462 / 0 / 10，**本轮没有复核**。

替代证据（不等于全量）：

- 用一个 pwsh 循环逐文件跑，但沙箱拒绝了 stdout 管道捕获，94 个文件全部没拿到输出——这条路本机不可用。
- 同一进程跑全部文件（`--test-isolation=none tests/*.test.mjs`）在 600s 后仍未结束、无输出，判断有某个文件在此模式下不退出，主动 kill；不是本改动的失败证据。

## 5. 已知环境性失败（与本改动无关）

`tests/component-setup.test.mjs` 与 `tests/source-runtime.test.mjs` 在沙箱里有 19 项失败，原因是 `spawnSync git/npm/cmd/node EPERM`，以及依赖 spawn 结果状态的断言（`null !== 73`、`null !== 0`）。

判定无关的依据：

1. 两个文件测的是 `scripts/lib/*`，本轮一行没改（Scope 见 TODOLIST）。
2. `component-setup.test.mjs` **单独**再跑一次，同样是那 3 项失败（`inspectComponents` 的 fixture、两处 `spawnSync` 状态为 null），不是批次互相污染。

## 6. 未做的验证（明确写出来）

- **3082 真宿主没重启**：插件与 DSH 都是常驻进程，客户端改动要 Ctrl+F5、宿主改动要重启；重启是主人的动作，本轮不擅自停服。
- **面板与左栏分组的肉眼观感没看**：1280 宽、680 窄窗、rail 态、VIVY工具 里是否真的多出「个人助手」、Today 两区的实际间距——全是运行期项。
- **隔离实例截图没做**：本轮把时间花在代码与用例上，没有起独立 `DSH_HOME` 的 3083 实例。
- **worker 自动产出链路**：一期本来就不接，`today/` 仍可能空着；`brief` 与 worker 卡是两条线。
- **真实数据首刷条数**：本地工单 0 / 提案 0 / schedule active 0 / goal 全 complete，首刷预计只有 TODOLIST 的 3 条 waiting-user。这是推断，不是本轮实测。


## 7. 回改：面板整页没有样式（主人 2026-11-23 17:40「页面UI混乱请修复」）

现象：左栏能点进「个人助手」，但主面板是浏览器默认样式（裸文本、原生控件、无卡片）。

根因两层：

1. 插件 CSS 是 `<style data-plugin="dsh-daily">{CSS}</style>`，只作为 **DailyPage** 返回树的一员渲染（原 `client.js:3047`）。「个人助手」是同一个插件的**另一个** main 面板，React 不会连带渲染那棵子树，所以整页拿不到一条规则。
2. 主题变量 `--dl-*` 定义在 `.dl` 上（`client.js:130`），而助手页根元素只有 `.dl-assist`，没有 `.dl`；只补 `<style>` 也会因为变量缺失回落成半裸。

修复：

- 新增 `AssistantShell(h, children)`：根 `div.dl` → `div.dl-assist` → `div.dl-assist-inner`，末尾带同一份 `<style data-plugin="dsh-daily">`；三个分支（loading / 读不到 / 正常）都走它。
- 顺带修一个真 bug：受控数字框与兴趣主题文本域原来只挂 `onInput`，React 会把它当没有 `onChange` 的受控字段并渲染成只读——改成 `onChange`。
- 可读性：`.dl-assist-sub/.dl-assist-hint/.dl-assist-field>span/.dl-assist-check small/.dl-assist-mem span` 由 `--dl-ink-3` 改 `--dl-ink-2`（截图工具的对比度告警从 14 处降到 0）。

验证（本轮新增）：

| 命令/材料 | 结果 |
| --- | --- |
| `node --test --test-isolation=none tests/daily-client.test.mjs` | 69 tests / 65 pass / 0 fail / 4 skipped；新增用例「个人助手面板自带样式与 .dl 作用域」断言样式节点、`data-plugin`、根 `.dl`、以及所有受控控件挂 `onChange` |
| daily 五个文件批次 | 130 tests / 126 pass / 0 fail / 4 skipped |
| 静态渲染 + 真浏览器截图 | 证据 `evidence/assistant-panel.png`（1100×1700 全页）、渲染页 `evidence/assistant-panel.html`；1440 / 1100 / 760 三种宽度均无横向溢出、无控制台错误 |
| 对比度 lint | 改色前 14 处告警（最低 2.65:1），改色后 0 处 |

渲染方法（可复现，不依赖宿主）：用极简 React 桩把 `AssistantPage` 渲成静态 HTML，连同插件自带 CSS 一起写盘，再交给浏览器截图——因为线上 3082 对无凭据的自动化请求返回 401，Playwright 拿不到登录态。

**仍未验证**：真宿主刷新后的观感。本轮只改了客户端，主人 **Ctrl+F5** 即可，不必重启；若刷新后仍无样式，说明宿主缓存了旧 `client.js`，那时再重启。
