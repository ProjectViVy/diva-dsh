# v0.0.1-msp-tools-member：MSP 被排在工具块里却归心核，收缩后独立一行

- 状态：done（代码、测试、取证完成；**端内需重启 3082 + Ctrl+F5**，`index.js` 在进程启动时缓存脚本）
- 范围：`plugins/dsh-vivy-studio/{sidebar-core.js,verify-skin.mjs,README.md}`、`tests/vivy-sidebar-core.test.mjs`
- 验证：见 `verification.md`（sidebar-core 21/21、skin CSS 11/11、真实 Chrome fixture 三态截图）
- 回滚：`git -C plugins/dsh-vivy-studio checkout -- sidebar-core.js verify-skin.mjs README.md && git checkout -- tests/vivy-sidebar-core.test.mjs`

## 现象（主人 2026-12-03 01:2x）

「修复一下左侧栏 msp 显示：点击 vivy 工具，过了一段时间，msp 消失。」
追问后补：「vivy 工具收缩了之后 msp 又独立一行了。」

两句话是同一个根因的两面，两张改动前的真机截图各拍一面（`evidence/before-tools-collapsed.png`、
`evidence/before-core-collapsed.png`）：`VIVY工具` 收起后，MSP 那一行孤零零留在分组头下面；
`VIVY心核` 收起后，MSP 又跟着一起消失，而旁边的工具行还开着。

## 根因

分组脚本的两条判据互相独立：

- **成员资格按标签**（`TOOL` 白名单 / 其余归 `心核`）；
- **行位置按插件自己的 `order`**（`sidebar.panellist` 是排序好的平表）。

`dsh-msp` 以 `order: 40` 注册，标签 `MSP` 不在工具白名单里，于是被判成 `心核` 成员、却渲染在工具块之后：

```
… 我看到了(16)
  VIVY工具（表头，插在第一个工具成员 个人助手(17) 之前）
    个人助手(17) / 技能与连接器(18) / 上下文洞察(20)
    MSP(40)        ← 心核成员，却落在工具块里
  更多
```

CSS 的收起规则是 `[data-diva-tools="collapsed"] > [data-diva-group="tools"]` 和
`[data-diva-core="collapsed"] > [data-diva-group="core"]`，靠的是「一个组的行连成一块」。
MSP 打破了这个前提，于是两种收法都表现为故障：

- 收 `工具`：三个工具行消失，MSP 留在原地 —— 看起来是「收不进去的一个工具」；
- 收 `心核`：上面八个成员和块外面的 MSP 一起消失，工具行还在 —— 看起来是「MSP 莫名消失」。

## 改了什么

1. **把 `MSP` 加进 `TOOL` 白名单**（一行）。它是网络 / 节点控制台，本来就属于工具；
   归队后行位置与分组一致，收 `工具` 时随组折叠，收 `心核` 时不受影响。
   注释里写清判据：成员按标签、位置按 `order`，新面板若排到工具之后，就要进这份白名单。
2. **测试用线上真实行序**。`tests/vivy-sidebar-core.test.mjs` 的 fixture 原来缺
   `日常`、`个人助手`、`技能与连接器`、`MSP`，顺序也与线上不同 —— 缺的那几行永远不会失败，
   这正是 MSP 错位却全绿的原因。fixture 改成线上顺序后，新增一条用例钉住不变量：
   **每个成员必须渲染在自己那一组的块里**（`core` 成员在工具表头之前、`tools` 成员在其后），
   并断言 MSP 归 `tools`、收 `心核` 不改写它。
3. **`verify-skin.mjs` 的活体探针补同一条不变量**：`membersOnOwnSide`（每个成员在自己那块内），
   工具 / 非工具的正则各加 `MSP`。原探针只检查「常驻行没有被夹在组中间」，
   没有检查成员与表头的相对位置，所以这类错位它抓不到。
4. **README** 补工具成员清单与「按标签 / 按 order」这条维护规则。

## 影响面

- 用户可见：`VIVY工具` 现在收纳四个工具（个人助手 / 技能与连接器 / 上下文洞察 / MSP），
  收起时四行一起折叠，不再留孤行；`心核` 的收展不再动 MSP。窄栏文件夹卡片里 MSP 也随之归到工具卡。
- 代码面：`sidebar-core.js` 一行正则 + 注释；测试 +1 例、fixture 换真实行序；
  `verify-skin.mjs` 一个探针字段 + 一条 check。无新增依赖、无构建产物、无上游补丁。
- 加载方式不变：仍是 `webServer.tapIndex` 注入的一段脚本，React 树不补丁。
- 重启要求：**是**。`index.js` 在启动时把 `sidebar-core.js` / `theme.css` 读进内存。

## 未验证

1. **端内真实像素**：3082 由本会话托管，改完没有重启（重启会终止本回合），
   按 `acceptance.md` 重启后过 1–4 即可。取证用的是真实 Chrome 跑真实脚本 + 真实 `theme.css`
   的 fixture（行序与线上一致），以及改动前从 3082 截到的两张真图。
2. **`verify-skin.mjs` 全量活体**：需要 Playwright 的 chromium 与运行中的面板；
   本轮只做了 `node --check` 与新字段的静态复核。
3. **`npm test` 全量**：Windows ACL 沙箱拒绝 `node --test` 的子进程 spawn（`spawn EPERM`），
   只直接执行了两个相关测试文件。

## 备注

- 按 `AGENTS.md` §6 **未提交**。
- 取证脚本与 fixture 在 `probe-shots/`、`.artifacts/sidebar-probe/`（一次性，不入库）。
- 顺手把 `TODOLIST.md` 与本次改动的四个文件从 CRLF 归一回 LF（上一轮工具链把整份文件翻成了 CRLF，
  diff 显示成整文件改动）。
