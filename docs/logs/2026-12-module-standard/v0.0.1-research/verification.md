# 验证：v0.0.1-research

只读调研，没有改代码，因此没有「跑测试」这一步；下面记的是**证据来源与跑过的命令**，
以及每个结论的取证方式。运行环境：Windows，工作区 `C:\Users\Administrator\Desktop\diva-dsh`，
面板 3082（PID 34084 所在宿主，本会话托管）。

## 1. 观测（命令输出 / 文件原文）

| 结论 | 取证方式 | 实际结果 |
| --- | --- | --- |
| 三份参考面板共用骨架 | 读 `plugins/{memory,dsh-mempalace,dsh-laputa}/src/client.js` 的 CSS 段与页面头/标签页/卡片实现 | 容器、页面头三段式、tab ARIA、卡片规格、字号阶梯、760px 断点逐项一致（报告 §2.1 附行号） |
| 骨架已被复制 8 次 | 全仓 grep 同一套 token 映射块的前缀（`--mp-/--mz-/--lp-` 等） | 命中 asr、capability-hub、dsh-evolution、dsh-laputa、dsh-mempalace、dsh-vivy-tone、memory、voice |
| MSP 的偏差清单 | 读 `.workspace/dsh-msp-recovery/dsh-msp/lib/client.js` + 真机截图 | 10 条偏差，逐条带行号（报告 §2.2） |
| 线上真实注册表 | `cordis_inspect_query` client `Slots.listSubTree` root=`sidebar.panellist`（2026-12-03 01:2x） | 14 个 occupant，order 与标签与源码核对一致（报告 §2.3） |
| 侧栏判据三条独立信息 | 读 `plugins/dsh-vivy-studio/sidebar-core.js:47-152` + `ui-sidebar/src/client/index.ts:57-62` | 标签白名单 / order 排序 / 同 order 注册顺序；脚本读不到 order |
| 非中英界面故障是同类问题 | 读 `ui-sidebar/src/client/locales.ts`（ja/es/fr/pt/ru/de 字典含 `panels.more`）+ `third-party/dsh-context/src/client/i18n*.ts`（8 语言） | 机制成立；**未实测**（语言存 Host 用户设置） |
| 没有 UI SOP / token 文档 | 列 `docs/` 与 `docs/design/`；读插件 README 结构 | 不存在 `web-styling.md`/`DESIGN.md`/插件 README 模板 |
| 门禁现状 | 读 `package.json:30`、`tests/component-setup.test.mjs:10`、`tests/vivy-sidebar-core.test.mjs`、`tests/vivy-skin-css.test.mjs`、`plugins/dsh-vivy-studio/verify-skin.mjs` | 有「必须登记」范式；无分组登记门禁；活体探针不在 `npm test` |
| 共享前端不可行 | 读 `plugins/_shared/README.md:1-8`（host 侧契约层）+ 各插件 client 的 `window.__ModuleLoader__` 写法 | 手写 bundle、无 bundler、跨包 require 不在白名单 |
| 真机截图 | 用 `.artifacts/sidebar-probe/` 的 cookie 桥把真实 Chrome 带到已登录的 3082，逐个点面板截图（1440×900） | 4 张图在 `evidence/`；memory 面板 lint 报 1 处对比度（`mp-chip.ok` 2.95:1），与本调研无关 |

## 2. 推断（有机制依据，未直接观测）

- 非中英界面下分组错位：语言字典与 `KEEP`/`TOOL` 字面量的交集为空，机制确定；没有切语言实测。
- MSP 的 inline style 会让「皮肤覆盖」失效：`theme.css` 里对 `.diva-*`/`[class*=...]` 的规则确实触不到 `style` 属性，未做对照实验。
- 若把 MSP 收编重写的工作量（1–2 天）：按 `dsh-mempalace` 的面板复杂度外推，未估算更细。

## 3. 没跑的命令（及原因）

- `npm test`：Windows ACL 沙箱拒绝 `node --test` 的子进程 spawn（`spawn EPERM`），本会话早前已记录；本轮只读，没有需要跑的测试。
- `verify-skin.mjs`：需要 Playwright chromium + `PANEL_URL`，环境缺。
- 语言切换实测：会改 Host 级用户偏好，影响主人其它会话，不做。

## 4. 子代理取证

本轮用三个只读子代理并行盘点（UI 骨架 / 侧栏机制 / 现有规范与门禁），各自的取证路径与行号已并入报告；
子代理 `Slots.listSubTree` 复查超时，该结论改用本会话 01:2x 的实表，未采信其「未核实」版本。
