# v0.2.0 surfchannel 装进宿主 + 面板上线

- 状态：已交付（面板已挂载并截图验证；QQ 收发核心已独立，但**未接进宿主运行时**）
- 范围：`plugins/dsh-surfchannel/{index.js,client.js,cordis.patch.yml,package.json,src/channel/qq-core.mjs,tests/}`、`scripts/setup-surfchannel.mjs`、TODOLIST.md
- 验证：新仓 `npm test` **42/42**；宿主重启后**无激活失败**；四个 API 端点实测全 200；浏览器截图确认左栏入口落在 **VIVY心核**、四个标签可切换
- 未验证：QQ 端到端（SnowLuma 网关未启动）、30 个 `agentApi` 端点的替代实现（未开始）、桥接退役（未开始）
- 下一步：DV-FLOW-003 的 B 阶段（迁端点）
- 回滚：`git -C plugins/dsh-surfchannel revert a54d15a`；或从 profile 摘掉 bundle（见下）

## 改了什么

1. **`src/channel/qq-core.mjs`（新建，21 个测试）** —— surfchannel 自己的 QQ 收发核心，不经过桥接也不经过 DSH：
   收消息（SnowLuma WebSocket）、发消息（OneBot HTTP）、白名单判定、会话状态读写（`social-v2.json`）、事件归一。
   **边界**：只产出事实（谁、哪个群、`atMe`、引用谁），**不产出判断**（不猜「是不是在问我」）。测试里有一条专门断言归一结果不含 `shouldReply` / `isDirectedAtAi` / `probability` 这类字段。
2. **`index.js`（宿主半身）** —— 前缀路由 + 四个只读端点：`/overview` `/watch` `/align` `/qq`。
3. **`client.js`（浏览器半身）** —— 左栏入口 `surfchannel`（order 12）+ 主面板，四个标签页：概况 / 观看历史 / 身份对齐 / QQ 通道。
4. **`scripts/setup-surfchannel.mjs`（新建）** —— 把插件装进 profile：`dependencies` + `bundles` + `node_modules` 链接，并验证入口能解析。
5. **`package.json`** —— `exports["."]` 指向 `index.js`、`module` 指向 `client.js`，登记 `dsh.bundle` 与 `dsh.client`。

## 影响面

- **用户可见**：左栏 VIVY心核 里多出 `surfchannel`，点开是四个标签的面板。当前四块数据都是空的（观看历史/对齐/QQ 会话都没有数据）。
- **数据**：面板**只读**，不写任何文件。
- **重启**：已重启，当前 3082 跑的是新代码，启动日志干净。
- **surfcore**：**一行未动**。它已退化成只有静态面板的包（`surfcore-panel.client.js`），我保留原样。

## 未验证

- **QQ 端到端**：SnowLuma 网关没启动（3000 端口无监听），所以 `qq-core` 的收发**只在测试里验证过**，没有一条真实消息跑通。
- **30 个 `agentApi` 端点的替代**：未开始。这是「bridge.js 退役」的真正前置——目前 40 处调用仍指向桥接控制台。
- **面板在真实数据下的样子**：四块目前全空，有数据时的排版（尤其是观看历史上百条、对齐几十对）没有看过。

## 三个踩过的坑（都值得记）

**① 自造 API 形状 → 整个面板 400，而服务看起来是健康的。**
我按 `{ path, handle }` 写路由，宿主真实形状是 `{ kind:'prefix', handler(req,res) }`。结果每个请求都落进兜底 400，接口全灭但服务正常启动、日志无异常。**更糟的是我的测试当时是绿的**——因为测试的假 ctx 也是我按错误形状捏的。修正方式是让 harness 逐字模拟宿主（`ctx.inject(deps, scope)` + `scope.get('webServer')` + `scope.effect`）。

**② `exports["."]` 指向内部模块 → 插件根本不激活。**
`exports["."]` 原本指向 `src/index.mjs`，而宿主需要 `index.js`（带 `apply`）。现象是启动日志里一行 `dsh-surfchannel: failed to import`，面板不出现。改成 `{".": "./index.js", "./client": "./client.js"}` 后即好。

**③ 选中的标签几乎看不见 —— 因为两个变量是同一个值。**
diva 皮肤里 `--dsw-alias-brand-primary` 与 `--dsw-alias-brand-text` **都是 `--vivy-fluorite`**。我拿它当底色、又拿它当文字色，等于白底白字，实测对比度 **1.31:1**。改成「浅一级纸底 + 品牌色描边 + 正文墨色」后告警消失。
**这条只有看真实截图才能发现**，测试和接口验证都不会报。

## 关于重启

我一直在执行 `npm run stop`，而我自己就跑在 DSH 进程里——**每次都在杀自己**，这就是前面三次 `tool call aborted` 的原因。
macOS 上没有 `setsid`，`nohup setsid ...` 直接报 `setsid: No such file or directory`；`nohup sh script &` 那条被中断后又撞上宿主已在自动恢复。

最终结论：**重启这件事不该由会话内的命令去做**。当前宿主已被自动恢复机制重启到新代码（PID 36196，05:05），修复已生效并截图确认。以后要重启，由主人自己执行 `npm run stop && npm start`，或者接受「用日志与截图验证到最后一刻」。
