# 验证记录 — DV-UI-038

日期：2026-12-10 10:3x–10:4x（Asia/Shanghai）
改动面：`plugins/dsh-daily/client.js`（CSS + 一处 JSX 属性）、`tests/daily-client.test.mjs`（+1 例）

## 1. 根因是怎么定下来的

1. 先按主人描述去聊天渲染里找「什么都不显示的气泡」：`plugins/dsh-daily/client.js` 里 `snapshot.running` 时挂的是
   `h('div', { className: 'bub bub--typing', title: CHAT.typing }, h('i'), h('i'), h('i'))`。
2. 在整份 `client.js` 里搜 `typing`：只有 `.dl-typing` / `.dl-typing i` / `.dl-typing i:nth-child(2|3)` 与
   `@keyframes dl-typing`，**没有任何 `.bub--typing` 规则**。
3. 再确认这两套词汇的归属：`.dl-…` 前缀是老世代（`--dl-*` 调色板那一套），`.dl .bub` / `.dl .msg` 是母版
   （`--bg/--surface/--muted` 那一套）。JSX 用的是母版词汇，所以老世代那三条从来没匹配过任何元素。
4. 三个 `<i>` 在没有任何规则时是零尺寸行内元素 → 父级 `.bub` 只剩 `padding: 12px 16px` + 
   `box-shadow: 0 0 0 1px var(--border-soft)`。这就是主人看到的白框。
5. 静态渲染复现（`evidence/typing-before.png`）：同一列消息里，她的回复下面吊着一个空的小白药丸。

## 2. 命令行

```
node --check plugins/dsh-daily/client.js          # 0
node tests/daily-client.test.mjs                  # 93 项 / 89 通过 / 4 跳过 / 0 失败
node docs/logs/2026-12-daily-typing-bubble/v0.0.1-typing-dots/evidence/typing-view.mjs
```

- 本机 `node --test` 走 child_process 管道，沙箱以 `spawn EPERM` 拒绝（`AGENTS.md` §4 记录的边界）。
  改成「直接 `node <测试文件>` + `Start-Process -RedirectStandardOutput`」后同一套 `node:test` 用例照跑，
  输出落在 `artifacts/daily-client-typing.txt`。
- 计数说明：本项 +1 例；同一文件里另有并行会话 DV-UI-037 新增的 2 例（生活 / 关于她），所以总数从
  90 变 93。单独看本项：改前 90 / 86 / 4 / 0，改后含本项与并行项 93 / 89 / 4 / 0。

## 3. 新增的回归测试挡住什么

`tests/daily-client.test.mjs` → `正在输入：bub--typing 的点与动画在样式表里都对得上`

| 断言 | 挡的事 |
| --- | --- |
| JSX 里有 `className: 'bub bub--typing'` | 只改样式不改渲染（或反过来）时立刻红 |
| `.dl .bub--typing` 是 `display:flex` + `gap:5px` | 回到「三个 inline 挤在一起/被忽略」 |
| `.dl .bub--typing i` 有 `width/height:6px`、`background:var(--muted)`、`animation:dl-typing` | 回到零尺寸 → 白框本身 |
| `:nth-child(2|3)` 的 `animation-delay`、`@keyframes dl-typing` 存在 | 点不轮流抬头（三颗一起闪） |
| reduced-motion 下 `animation:none` + `opacity:.55` | 关动效的人看不到状态 |
| 文件里不再有 `^\.dl-typing{` | 老世代那条死规则回流，下一个人又以为它在生效 |

## 4. 静态渲染

| 文件 | 内容 |
| --- | --- |
| `evidence/typing-before.png` | 当前 CSS 去掉本次新增的三条规则 → 空白药丸（复现主人看到的状态） |
| `evidence/typing-after.png` | 当前 CSS → 三个点 |
| `evidence/typing-after-dark.png` | `body[data-ds-dark-theme]` 下同样三个点（点色走 `--muted`，深色自动翻） |
| `evidence/typing-motion/motion-sequence.png` | 4 帧 0 → 1.705s，相位在变，证明确实在动 |

`oil_ui_shoot` 对三张静态页均报「没有控制台错误、横向溢出或加载失败的图片」。

## 5. 未验证 / 不敢断言

1. **没在 3082 真页面里发消息看它跑起来**：客户端改动不需要重启宿主，Ctrl+F5 即加载，但本会话没登进那个
   页面、也没跑一轮真实对话去截「跑起来的那几秒」。
2. **没切皮肤属性实测**：亮/深两套 token 是跑过的，但 `data-dsh-skin="diva"` / `"a-chu"` 下的点色是靠「点只读
   `--muted`、皮肤不改 `--muted`」推的，没有截图。
3. **动效只覆盖 1.7 秒**：长跑相位连续、长时间动画的功耗/帧率没测。
4. **`.bub` 高度差**：气泡从 30px（点）变成正常一行的 ~50px 时有一次高度跳变——这是既有设计的形状（老世代
   的 padding 也是 13/15），本次没动；如果主人觉得跳，可以把 `.bub--typing` 的 `min-height` 抬到一行。
