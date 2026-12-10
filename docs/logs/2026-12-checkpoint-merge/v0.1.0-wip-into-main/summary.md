# v0.1.0 把 2026-12-10 检查点并回 main 并整体推送

- 状态：已交付（合并与推送完成；真机 UI 未验收——需主人自己重启）
- 范围：根仓 `main` + `plugins/dsh-daily`、`plugins/dsh-assistant`、`plugins/dsh-vivy-studio`、`plugins/dsh-skin-manager` 的 `main`
- 验证：`npm test` **2239 项 / 2187 过 / 45 失败 / 7 跳过**，失败集合与合并前基线**逐条相同**（见 `verification.md`）；新增门禁 `tests/vivy-module-standard.test.mjs` 10/10；五个仓远端 head 逐条核对（见下）
- 未验证：真机重启后的四页签 / A厨皮肤 / Superagent 派工（全部靠 `acceptance.md` 手工走）；`plugins/dsh-skin-manager/verify-skin-manager.mjs` 的浏览器段要 live panel 才能跑；`npm run setup` 未重跑
- 下一步：主人在外部终端 `npm run stop && npm start` → 按各 `acceptance.md` 验收；未决小债见 `DV-PLUGIN-002`、`DV-UI-040`、`DV-OPS-028` 三条
- 回滚：根仓 `git reset --hard 8624c7d`（合并前 head）；四个子仓各自 `git reset --hard <合并前 head>`：`dsh-daily a0716d7`、`dsh-assistant a160a9b`、`dsh-vivy-studio f1436a1`、`dsh-skin-manager 32fa6a8`；推送用 `git push --force-with-lease`

## 改了什么

- **两条线并成一条**。端点 `3ff6932`（2026-12-06）之后分叉了四天：检查点线带日常看板、关于她/生活页签、A厨皮肤、白日梦徽章、router delegation overlay、模块规范与 `new-panel` 骨架；main 线带 SurfCore 退役、心流、dsh-im 源码级实装、人格提案按行合并、mempalace 审计。合并后两边的工作都在同一条 `main` 上。
- **子仓先合并先推，根仓指针后更新**。四个改过指针的仓各自在自己仓里合：`dsh-daily`、`dsh-assistant`、`dsh-vivy-studio` 是 fast-forward；`dsh-skin-manager` 是真分叉（main 删了设置里的「外观」行、检查点加了 A厨皮肤），仓内自动合并无冲突，两者都在。其余五个指针两边不同但只有 main 动过（`_shared`、`continual-harness`、`evolution`、`laputa`、`mempalace`），合并自然保留 main 的值，没有回退。
- **启动器不再 import SurfCore 适配器**。`scripts/vivy-dsh.mjs` 取检查点线的 `--patch` 接线（`SUPERAGENT_ROUTER_OVERLAY` 必须在 `--no-open` 之前），同时删掉 main 已无调用点的 `ensureSurfcoreAdapter` 导入——留着就是悬空 import。
- **组件注册两边都留**。`scripts/lib/component-setup.mjs` 同时登记 main 的 `dsh-heartflow`、`dsh-surfchannel` 与检查点的 `dsh-daydream-badge`。
- **TODOLIST 以检查点线的归档版式为骨架**，把只存在于 main 的 18 条折回来：10 条进 `## NOW`、6 条进 `## 活跃`、2 条已标 done 的进 `docs/done.md`。两边都改过的那一条（`DV-DOC-001 统一网关`）取 main 的 2026-12-08 状态。两线条目合计 **180 个 id 一个不丢**（脚本核对，见 `verification.md` §4），也没有新增重复编号——既有的撞号（`DV-UP-002`、`DV-UI-002`、`DV-UI-033` 等）是两条线各自本来就有的，记进 `DV-OPS-028`。
- **模块规范门禁补登记 `surfchannel`**。合并后门禁只红在 main 侧那个它没见过的面板上：没有 REGISTRY 行、没有页面头/tablist/1060px 内容列、样式是 `const S = {}` 对象常量。按既有的七个 pre-gate 面板同样口径登记 + 进 `LEGACY`，重写跟踪 `DV-UI-040`。

## 影响面

- **用户可见**：日常面板变成 Today / 工作 / 生活 / 关于她 四页签、设置里能选「A厨」、Superagent 主会话恢复派工、每轮回复底部出现白日梦徽章——**但都要重启 3082 才生效**，本轮没有重启（会话内重启会打断主人）。
- **数据**：`dsh-daily` 新增按目标的看板文件与 `daily_board` 工具；`dsh-assistant` 新增 `runNow`（只校验并拼事件、不写盘）；均无迁移。
- **依赖**：无新依赖。`plugins/dsh-daydream-badge` 是根仓内目录（非 submodule），与 `AGENTS.md` §1「插件是独立仓」有偏差，已开 `DV-PLUGIN-002`。
- **重启要求**：必须。插件与宿主都是常驻进程。

## 未验证

- **真机 UI 全未验**。四页签、A厨下的旧排版层、气泡字号、正在输入三点、看板卡片视图、关于她的选择器、Superagent 一次真实派工——全部是待主人重启后按 `acceptance.md` 走的项，本轮只做了源码级与测试级验证。
- **`npm run setup` 没跑**。合并只改仓内容；`setup` 会重写 profile 与组件链接，属重启前的独立动作，留给主人的重启窗口。
- **`verify-skin-manager.mjs` 只跑到参数校验就退出**（要求 `PANEL_URL`），浏览器段需要 live panel。
- **`npm test` 的 45 条红是既有债，不是本轮引入**：全部落在 `surfcore-*` 与 `component-ipc`／`component-patch`／`session-memory-bridge`，与合并前的基线**逐条同名**。它们来自 SurfCore 退役线，本轮的处置是保持原状、不顺手改。

## 备注

- 合并用 merge commit 而不是 rebase：仓里已有先例（`fc5947e`、`5cf370d`），且检查点分支的 6 个提交都已推送，rebase 等于重写已发布历史。
- `wip/2026-12-10-checkpoint` 分支（本地与远端）都保留着，没删。
- 本机与 handoff 里描述的 Windows 机器不同：`git submodule foreach` 可用、GitHub 凭据走 keychain 直接可用、冲突文件两侧都是 CRLF 的一致 blob。handoff 里那三条 Windows 专有坑在这台机器上不适用。
