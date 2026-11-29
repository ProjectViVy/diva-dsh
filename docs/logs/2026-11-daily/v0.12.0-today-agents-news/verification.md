# 验证记录：v0.12.0 今日卡（智能体新闻）

## 0. 结论

数据文件过宿主机真实校验、过客户端真实清洗、过真 Chrome 渲染。**代码零改动**，因此
没有跑全量 `npm test`——被改动的只有 `$DSH_HOME/today/` 下的一个 JSON（`.gitignore`
已排除），不经过任何插件源码路径。

## 1. 宿主真实路由（`plugins/dsh-daily/index.js` 的原 handler）

```
node check-today.mjs            # 脚本见 .artifacts/.../work/today-agents-news-d75d5050c0b7/check-today.mjs
HTTP 200 ok=true cards=12 html=null history=0
```

逐卡结构预算（宿主上限 40 节点 / 6 层 / 单串 2000 字）：

```
  卡  1  节点  6  深 2  最长串   75  「微软把代理放进组织结构里」
  卡  2  节点  6  深 2  最长串  124  「GPT-6.2 Astra / Sol：降价比跑分更实」
  卡  3  节点  6  深 2  最长串   87  「Gemini Tasks 免费，能替你打电话和付钱」
  卡  4  节点  8  深 2  最长串   68  「Perplexity：16 个代理互相挑错」
  卡  5  节点  6  深 2  最长串   79  「腾讯开源 LoopForge：给编码代理加审批门」
  卡  6  节点  7  深 2  最长串   82  「64.5% 的推理钱花在没通过的那次」
  卡  7  节点  5  深 2  最长串  130  「代理越界的三种形状」
  卡  8  节点  5  深 2  最长串  130  「Hugging Face 把路由交给 OpenRouter」
  卡  9  节点  5  深 2  最长串   64  「AWS：把既有工作流交给代理调用」
  卡 10  节点  5  深 2  最长串  100  「国内四连发：都在往 agent 上靠」
  卡 11  节点  2  深 1  最长串  105  「代理进店与付钱：三条腿同时落地」
  卡 12  节点  3  深 1  最长串   51  「深圳 APEC 新闻中心：智能体进了采编」
```

离上限很远（最大 8 / 40 节点、2 / 6 层、130 / 2000 字）。文件 21,514 字节，
上限 524,288。

## 2. 客户端真实清洗与渲染（`plugins/dsh-daily/client.js`）

用假 `window.__ModuleLoader__` 抓 factory、假 React 跑 `cardsOf` / `todaySpec` /
`validateSpec` / `renderSpec`（与 `tests/daily-client.test.mjs` 同一套装配方式）：

```
cardsOf 保留 12 / 12 张
渲染出的节点类型分布： {"__root":12,"divider":12,"card":12,"text":12,"row":10,
  "badge":20,"keyvalue":6,"list":8,"callout":12,"table":1,"grid":1,"stat":4,
  "steps":1,"chart":1}
```

逐卡比对「写入的节点」与「清洗后留下的节点」：**没有任何节点被清洗掉**（未知类型会
在这里暴露；一次也没有）。每张卡都渲染出非空元素。

## 3. 日期纪律

全树扫描 `\d{4}-\d{2}-\d{2}`、`\d{4}\s*年`、`\d{1,2}\s*月`、`\d{1,2}\s*日`、`Q[1-4]`：

```
date-ish hits: 0
```

右栏分区头「11 月 18 日」由 `dayHeading()` 从文件名生成，不在卡数据里。

## 4. 真 Chrome 隔离实例（不碰 3082）

- 实例：`.artifacts/dsh-daily-check/20261118-today-agents/home`（独立 `DSH_HOME`，
  独立 profile `today-verify`，端口 **3083**，`node_modules` 用软链复用已装好的包）。
- 3082 主人的面板全程未动；验证前后都确认 PID 96434 仍在监听 3082。3083 已停、端口已释放。
- 截图：真 Chrome（`channel=chrome`、headless、1440×1000、DPR 2）。

| 状态 | 截图 | 实测 |
| --- | --- | --- |
| **Before**：当天文件不在 → Today 空态 | `compare-before.png` | `cards=0`，文案「今天还没有要注意的事情哦！」 |
| **After**：文件在位 | `compare-after.png` | `cards=12`，首屏第一张「微软把代理放进组织结构里」 |
| 右栏特写（435×～1726） | `today-02-right.png` | 分区头「11 月 18 日」+ 卡 1 全貌（角标 2 / 键值 4 / 列表 3 / 提示框 1）+ 卡 2 表头与首行 |
| 中段 | `today-03-mid.png` | 卡 6「对 harness 的启示」、卡 7 三条越界、卡 8 开头 |
| 末段 | `today-04-bottom.png` | 卡 11 三条腿、卡 12 采编；`scrollHeight=6358 / clientHeight=901` |
| 窄栏表格 | `today-05-table-narrow.png` | 早期版本卡 10 用 table 时「Qwen4-Max」被折成两行 → 已改成 list（见 §6） |

页面实测（`report.json`）：

```
cards 12 / badges 20 / stats 4 / tables 1 / charts 1 / chartRows 3 / steps 1
callouts 12 / kv 6 / lists 8 / grids 1 / dividers 1 / iframes 0
overflowX false / emptyText false / console errors 0
```

## 5. 宿主重启与 3082

`index.js` / `client.js` **本轮没有任何改动**，所以 3082 不需要重启就能读到新数据
（Today 每次渲染都会请求 `GET /dsh-daily/api/today?date=…`，响应头 `no-store`）。
这也是本轮没有碰 3082 的原因。

## 6. 验证过程中发现并修掉的两处

1. **卡 10 表格在 435px 右栏里挤**：`today-05-table-narrow.png` 显示「Qwen4-Max」被折成
   「Qwen4- / Max」、「CloudRobo-WM1.2」折成三行。改成 `list`（每条 title + desc）后
   重拍，四个模型名各占一行、描述自然换行。
2. **卡 8 的份额数字口径混在官方公告里**：原文把「26.8% → 71.7%」与 Hugging Face 的
   官方博客并排，读起来像官方数据。拆成一张 `callout`，明写「出自第三方分析，不是
   Hugging Face 官方口径」，并把「开放模型 46 / 闭源 65」放在同一处说明「路由解决
   可用性与成本，不解决能力差距」。

## 7. 没验的

- **3082 真面板观感**：本轮所有截图都在隔离实例 3083 上；面板本身没打开看。数据路径
  与渲染代码与 3082 完全同一份，差异只在 profile（隔离实例只装了 base + web-app +
  dsh-daily）。
- **窄窗 <1080px**：只验了 1440 宽的整屏；右栏固定约 435px，因此表格/列表的换行行为
  与整窗宽度关系不大，但没有扫更窄的窗口。
- **联网结果的时效性**：12 条都来自公开网络检索，没有对每一家的官网当天页面做二次
  抓取核对；标注为「报道口径 / 第三方 / 未披露」的条目本身就是这一层不确定性的留痕。
- **历史页**：`today/` 里目前只有这一天，历史分区为空（`history=0`），没有验多天混排。
