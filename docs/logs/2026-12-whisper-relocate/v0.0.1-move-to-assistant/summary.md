# v0.0.1 「悄悄话」整页搬到 VIVY工具 › 个人助手，日常原页清空留占位

- 状态：交付（代码 + 单测 + 文档完成；真机观感待主人 Ctrl+F5 验收）
- 范围：`plugins/dsh-daily/client.js`、`tests/daily-client.test.mjs`、`plugins/dsh-daily/README.md`、`docs/personal-assistant-contract.md`、`docs/personal-assistant-design.md`、`plugins/dsh-assistant/README.md`、`TODOLIST.md`、本目录
- 验证：`node --check` 0；`tests/daily-client.test.mjs` **89 项 / 85 通过 / 4 跳过 / 0 失败**（净 +3 例）；根全量 `npm test` **1919 项 / 1908 通过 / 3 失败 / 8 跳过**（3 条都是既有已知：`dev-startup`×2、`ownership-boundaries`）；`vivy-module-standard` 10/10；`vivy-sidebar-core` 26/26
- 未验证：真机 GUI 观感与点按（截图通道仍被宿主登录门 401 挡住）；680 窄栏与深色下的真机排版；`接受 / 忽略` 在真宿主上的端到端回包（单测只覆盖读取与失败三态）
- 下一步：DV-UI-033 —— 主人 **Ctrl+F5 硬刷新**（纯客户端改动，不需重启宿主）后按 `acceptance.md` A1–A6 验收
- 回滚：`git -C plugins/dsh-daily checkout -- client.js README.md`；`git checkout -- tests/daily-client.test.mjs`（注意这会把 DV-UI-030/031/032 在同一文件里的用例一起回退，回退前先说明）；两个 `docs/` 与 `plugins/dsh-assistant/README.md` 各撤一行；然后硬刷新页面。无宿主改动、无数据改动、无重启

## 需求

主人原话（2026-12-10 08:1x）：

> diva-日常版块，将悄悄话里面的配置项移动到 VIVY工具->个人助手版块。原来的悄悄话保留，清空留作他用。

追问后主人选定：**整页全搬**（三条写作规则 + 「她注意到的」消息流 + 「最近处理」），**页签保留 + 一句空态占位**。

## 改了什么

1. **搬的是挂载点，不是代码。** `WhisperView`（`plugins/dsh-daily/client.js` 里原有的整页组件）现在由 `AssistantPage` 渲染，位置在「总览」之后、「了解用户」之前——它是这一页唯一「要你决定」的块，不埋到只读的记忆诊断后面。数据、路由（`GET/POST /dsh-assistant/api/whispers`）、`assistantWhisper` 服务、`$DSH_HOME/assistant/whispers.json` 里的 22 条记录全部原样，**没有迁移**。
2. **三个分支都挂。** `AssistantPage` 有「正在读配置 / 读不到配置 / 正常」三条 early return；悄悄话只依赖 `dsh-assistant`，不该因为 `dsh-daily` 的 config 读不到就一起消失，所以三个分支都带它（抽了一个 `shell(children)` 出口，顺带把追溯浮层也收进同一个出口）。
3. **追溯跟着进来。** `TracePanel` 由个人助手面板渲染（`trace` state + `traceLayer`），点悄悄话行的「追溯」仍能开、关掉回列表。组件的 `onOpenTrace` 缺省时按钮本来就不渲染，所以这次是接上而不是改它。
4. **日常这一页清空。** `panes.whisper` 从 `h(WhisperView, …)` 换成一个占位数组：`.stage-bar` 只写「悄悄话」，`.pane#whisper-retired` 里一句 `WHISPER_MOVED_TEXT`（`这一页已经清空。悄悄话搬到了 VIVY工具 › 个人助手。`）。**不再挂 `WhisperView`、不再请求 `/whispers`、不再冒领 `#whisper-pane` 那个数据页 DOM 契约。**
5. **退役死代码。** 页签未决徽标（`pendingWhispers` state + `.tab-cnt` 三行）与 `WhisperView` 的 `onPending` 入参/上报 effect 一起删掉——它们的唯一消费者就是那个徽标。`TABS` 四页、`.stage` 四个、切页签只改 `hidden` 的既有形状不动。
6. **CSS 只收两条作用域规则**（`.dl-assist .stage-bar` 读成一张卡、`.dl-assist .pane` 不接管滚动/不叠内边距）。`.wh / .ev-list / .rule-list / .crow` 那套母版样式一行没改。

## 决策记录（多·快·好·省）

- **最简方案**：移动挂载点。复用成本 ≈ 1 处挂载 + 1 处占位；业务代码零改动。
- **被否 A：拆成 `assistSection` 卡片**（外层 `.panel` 里再套三组 `.sec-group`）。代价是重写一个 500 行、带「读取中 / 读不到 / 空」三张脸的可用组件，还会踩 `vivy-module-dev` 反例 5「分区套卡片双层盒子」。收益只是标题样式更统一，不值。
- **被否 B：新建第三个面板**。主人要的是「归到个人助手」，不是多一个入口；多一个面板就要多一套注册、分组、门禁与验收。
- **被否 C：把悄悄话抽成独立插件**。服务与页面今天同属 `dsh-assistant`/`dsh-daily` 的既有分工，抽出去只增加装配面，不增加能力。

## 影响面

- **用户可见**：`日常 › 悄悄话` 从数据页变成一句指路；`VIVY工具 › 个人助手` 的总览下面出现完整悄悄话块（计数、刷新、消息流、依据、接受/忽略、三条规则、最近处理）。待决数不再出现在日常页签徽标上，改由块头「悄悄话 · N 条等你决定」显示。
- **数据**：只读改动。没有新写盘、没有迁移、没有删除任何 `whisper_*` 记录。
- **接口**：零变化。`/dsh-assistant/api/whispers` 的 GET/POST 形状、契约 §6/§8/§9 都没动；只改了契约 §8 里「页面归属」那句话。
- **顺手更新的文档**：`plugins/dsh-assistant/README.md` 补一句页面在哪（这个插件的宿主半边没变，变的是页面宿主）。注意该子仓在我动手前工作树就不干净（`m plugins/dsh-assistant`），本次只加了两行说明，没有新指针变化。
