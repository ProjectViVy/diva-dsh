# 聊天窗口末尾的记忆卡

日期：2026-12-12 ｜ 条目：DV-MEM-014 ｜ 状态：待重启 + Ctrl+F5 验收

## 为什么要加

主人 03:23：「每一轮对话完成之后，在聊天会话窗口末尾生成一张可视化卡片，排在复制赞踩工具栏的上方。
查看生成了什么样的recap内容。」

改之前的落差：卡是写了（`memory-card.json` + 宫殿条目），但要看它得去面板或 `/recap last`；
聊天里每轮结束只多一行工具条，看不见「这一轮记成了什么」。这张卡就是把写卡的结果摆回对话现场。

## 做了什么

**宿主侧**（`plugins/dsh-actmem-recap`）

- `src/cards.mjs`：`cards.jsonl` 读模型。一行一张：`{at, atMs, sessionId, turn, entryId, room, topic, gist, points, tools, truncated}`
  ——同一次模型调用的产物，所以界面上的摘要/六栏/编号与写进记忆卡、宫殿的那份必然一致。
  按 `entryId` 去重；读取只取文件尾部 64 KB；文件涨到 8 MB 压实成最近 2000 行；撕裂的末行先补换行再追加（否则会把下一条粘坏）。
- `src/http.mjs`：只读接口 `GET /dsh-actmem-recap/api/cards?session=<id>&limit=50` 与 `/card?session&turn`
  （`card` 只给精确轮次，`latest` 让界面判断「还在写」还是「这一轮没有卡」）。只 GET、只认本机 Host、`no-store`、没有写入面。
- `src/index.mjs`：卡写成功后追加读模型；用 `ctx.inject(['webServer'], ...)` 挂接口，缺 Web 服务时只告警、记忆照常。

**浏览器侧**

- `src/client.js`：注册 `conversation.chat.turnTail`（id `actmem-card`、order 5）。这个位点由 ui-chat 渲染在
  `MessageIconActions`（复制/赞踩/分支）**之上**，正是主人要的位置。
- 折叠时：房间 pill、`#编号`、时间、两行摘要；「展开」看六栏（他说/我做/我说/我见/事实/意义）与工具行。
- 没找到卡且这一轮看起来还在写：2.5 秒后出现「记忆卡写入中…」，最多等 45 秒；旧轮次不占位、不轮询
  （判断依据是 `latest.turn > 本轮` 就不该再等）。
- 整表读 + 2.5 秒 TTL：长会话里几十个已完成轮次都会挂一次组件，逐个请求会把回看历史变成几十次往返。
- `package.json`：`exports['./client']` + `dsh.client.platform = 'web'`，`inject` 两个 ui 包（先于我们加载）。

## 视觉

沿用对话里已有的纸墨语言：品牌色 4% 铺底、1px 细边、12px 圆角、13px/1.6 正文、等宽数字时间与编号；
摘要默认两行截断，展开后六栏用 2.3em 的窄标签列对齐，工具行降一级灰度。亮/暗主题都走 `--dsw-alias-*` 变量。

预览与证据：`docs/design/actmem-recap-card/preview.html`，
截图在 `evidence/turn-card-{light,dark,narrow}.png`（1440 亮/暗 + 460 窄屏，无控制台错误、无横向溢出）。

## 没做

- 没有把卡片做成可跳转：点编号只显示 tooltip（宫殿取回要经过模型工具，浏览器没有那条通道）。
- 没有「这张卡写错了」的反馈入口——回改应该走人审 + 记忆卡面板，不在聊天里加写操作。
- `truncated` 只有 true/false，没有在卡上标「摘要被截短」的角标（摘要 120 字上限是常态，标了反而吵）。
