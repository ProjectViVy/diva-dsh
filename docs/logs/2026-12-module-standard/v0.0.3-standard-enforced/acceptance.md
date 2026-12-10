# 验收：v0.0.3-standard-enforced

## 前置

`npm run stop && npm start`（侧栏脚本在进程启动时读入内存），然后 Ctrl+F5。

## A. 侧栏（人眼，5 分钟）

- [ ] A1 展开态：`VIVY心核` / `VIVY工具` 两组都在，成员缩进正常，`更多` 在最后。
- [ ] A2 点 `VIVY工具` 收起 → 四个工具行一起消失，**表头下面不留孤行**；再点一次全回来。
- [ ] A3 点 `VIVY心核` 收起 → 心核成员消失，工具行与 `MSP` 保持原样、不跟着消失。
- [ ] A4 窄栏（点右上折叠）：两个文件夹都在，卡片里能列出各自成员；点成员能进面板；Esc 收起卡片。
- [ ] A5 刷新一次：两组的开合状态各自记住。

## B. 开发面（规范是否真的挡得住）

- [ ] B1 `node scripts/new-panel.mjs demo --title "演示" --group tools --dir <临时空目录>`：六个文件生成，
      `src/client.js` 里有页面头 / 两个标签页 / 两张卡片 / 三态 / token 块，图标带 `data-vivy-group="tools"`。
- [ ] B2 把 `--group core --order 17` 再跑一次：应当**拒绝**并给出 10–16 的区间。
- [ ] B3 `node tests/vivy-module-standard.test.mjs`：10 项全绿。随便在一个插件的 client 里新加一条
      `sidebar.panellist` 注册（不改 REGISTRY）→ 应当红，并提示补 REGISTRY、看规范第 4/5 节。
- [ ] B4 新会话里问「加个面板」，模型应当先加载 `vivy-module-dev`、先跑脚手架，而不是直接手写版式。

## C. 还没做：MSP 的 UI（D8）

MSP 现在是**第三方 npm 包**，侧栏归组已经正确，但面板本身仍是 inline style + 无页面头 + 无标签页。
两个选项等拍板：

1. **只保侧栏**（当前状态）：MSP 面板继续按第三方写法显示，规范不覆盖它；
2. **收编重写**（约 1–2 天）：把 `.workspace/dsh-msp-recovery/dsh-msp`（MIT，已恢复源码）收成
   `third-party/dsh-msp` 子模块，按 `vivy-module-dev` 重写面板（页面头/标签页/卡片/三态），
   再 `componentPackages()` 登记 + 重启验收。改法明确，但会改 MSP 的安装来源（npm → 子模块），需要一次专门的窗口。

## D. 已知偏差（不需要修，但要知道）

- **窄栏 + 非中英界面**：`插件` 行会被折进 `VIVY心核`（窄栏没有取消固定按钮可读，只能回落标签）。
- `日常` / `自动化任务` 在非中英界面仍依赖标签白名单，属于同一类残留。
- 现有 7 个面板在门禁里是 `LEGACY` 免检（历史写法，不返工）；新面板才会被骨架门禁挡住。
