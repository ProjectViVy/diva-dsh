# DV-UI-038 日常左栏聊天的「正在输入」气泡：把三个点画出来

> 状态：实现 + 源码级回归测试 + 静态渲染完成，待主人 Ctrl+F5 验收（2026-12-10 10:4x）
> 需求原话（12-10 10:17）：「考虑一下优化 superagent 的 UI 设计：在用户发送消息了之后，如果 agent 没回复完，就会显示一个什么都没有的白框。可以往里面塞有动画效果的三个点，表示思考中。」

## 结论

那个白框不是设计问题，是**类名没对上**：聊天在 `snapshot.running` 时往消息流里挂的是母版词汇的 `bub bub--typing`，而样式表里只有老世代的 `.dl-typing`。三个 `<i>` 一个尺寸都没有，整块只剩 `.bub` 的 `padding: 12px 16px` 和一圈 `--border-soft` 描边——正好是一个什么都没有的白色小药丸。现在三个 6px 的点在气泡里轮流抬头，深色、diva 皮肤、A厨 皮肤都不用另写一份。

![修之前](v0.0.1-typing-dots/evidence/typing-before.png)
![修之后](v0.0.1-typing-dots/evidence/typing-after.png)

## 形状

- **点的样式搬进母版块**，紧跟 `.dl .bub` / `.dl .bub--wide`：`display:flex` + `gap:5px`；每个 `<i>` 是 6px 圆点、`background: var(--muted)`（次级墨色，不是品牌色——状态不该抢眼）、`animation: dl-typing 1.15s infinite ease-in-out`，第二、三个点延迟 `.16s` / `.32s`。
- **`@keyframes dl-typing` 跟着搬到消费者旁边**：原来定义在老世代块里（`translateY(-2px)`），现在在母版块里（`translateY(-3px)`），文件里只有一份，不会出现「keyframes 在但选择器不在」这种半死不活的状态。
- **气泡本身不动**：纸面、描边、圆角、内边距全沿用 `.bub`，所以 diva 皮肤那条 `html[data-dsh-skin="diva"] .dl .bub` 白卡规则自动接管，深浅色也只靠 `--muted` 翻。
- **无障碍**：气泡补 `role="status"` + `aria-label="正在输入…"`（原来只有 `title`）。读屏在它出现时会念一次；`title` 保留，鼠标悬停仍能看文字。
- **关动效**：`@media (prefers-reduced-motion: reduce)` 下三个点常亮 `opacity:.55`，不再呼吸——状态还在，只是不动。

## 没动什么

- 会话数据、发送链、`snapshot.running` 判定、停止键：一行未改。
- 消息气泡的既有排版（`.dl .msg`、`.dl .bub`、`.bub--wide`、我的气泡 `--dl-me`）：未改。
- 其他面板（工作看板、任务、个人助手）：未改。
- 老世代的其余 `dl-` 前缀规则：只删了已经没人匹配的三条 `.dl-typing`，别的留原样（它们属于另一件事）。

## 验证摘要

- `node --check plugins/dsh-daily/client.js` → 0。
- `tests/daily-client.test.mjs` **93 项 / 89 通过 / 4 跳过 / 0 失败**。本轮 +1 例（`正在输入：bub--typing 的点与动画在样式表里都对得上`）；另外 +2 例来自并行会话 DV-UI-037。本项改前 90 / 86 / 4 / 0。
- 静态渲染（抽插件真实 CSS + 真实类名）三张：修之前 / 修之后 / 深色；修之后另抓 4 帧动效序列（0 → 1.705s），点和相位都在变。`oil_ui_shoot` 三张全部「没有控制台错误、横向溢出或加载失败的图片」。

## 未验证

- 3082 真宿主的实际观感：客户端改动，**Ctrl+F5 即加载新 `client.js`，不需要重启宿主**；本会话没在真页面里发消息看它跑起来。
- 真机 diva 皮肤 + A厨 皮肤下的点色（静态页只跑了两套 token 的亮/深，没切皮肤属性）。
- 4 帧序列只覆盖了 1.7 秒，长跑的相位连续性与长时间动画的功耗没测。

## 并行会话

本轮动手期间，DV-UI-037（页签重组：生活 / 关于她）正在改同一份 `plugins/dsh-daily/client.js` 与 `tests/daily-client.test.mjs`，主人 10:3x 拍板「现在就改」。两边都是定点替换、区域不重叠（气泡 CSS + 一处媒体查询 + 一行 JSX vs 页签区）；改完复扫确认三条规则都在文件里，测试全绿。

## 下一步

主人 **Ctrl+F5** → 日常 → 左栏聊天空着发一句 → 按 `acceptance.md` A1–A5 验收；过了改 done，未提交等主人决定。
