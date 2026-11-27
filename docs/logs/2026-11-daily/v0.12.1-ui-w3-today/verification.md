# 验证 — W3

## 语法与单测

```
node --check plugins/dsh-daily/client.js   → syntax ok

node --test tests/daily-client.test.mjs
  ℹ tests 117   ℹ pass 113   ℹ fail 0   ℹ skipped 4
```

与 W0/W1 基线同数字（113 过 / 4 跳），但**测试文件改了 4 处断言**（见下），不是零改动。

## 改过的断言（逐条说清为什么）

| 用例 | 改了什么 | 为什么 |
| --- | --- | --- |
| `宿主连不上（fetch 抛错）…` | 原来断言「仍是安静的今天空态」→ 改为断言 `dl-failed` 出现、原因原文带出、有「重新读一次」、且**不含** `TODAY_EMPTY_TEXT` | 这正是 W3 的行为变更：失败不再冒充空态 |
| `Today 页没有数据时…` | 补 `stubToday` 空日；`dl-g-badge` 从「只留个人助手」改为 0；空态断言改为逐分区（没梳理过 / 48 小时没有到期 / worker 空态） | 徽标不再借给分区；分区各有各的空话 |
| `交互：切标签会换页` | 补空日 stub；Today 断言改为「今天还没有梳理过」；切到任务页前 `delete fakeWindow.fetch` | 不 stub 会走失败态；任务页要的是「没有宿主」 |
| `四个 tab 各自渲染` | 补一个带卡的 `stubToday` | Today 要靠真数据才渲染出 `dl-g-root` |

未改的：`todaySpec`/`briefSpec`/`briefOf`/`attentionNodes` 相关断言、任务页、悄悄话页、追溯页、聊天栏全部断言。

## 视觉验证

`docs/design/diva-daily-ui/preview-shots/w3c/page-1440x900.png`（1440×900，亮）：
daybar 两行（导航 + 回到今天 + 梳理时间；三按钮在右）、只读横幅、四分区、计数、收起/展开、徽标、来源证据行、源告警行、依据行，全部按预期排版，无横向溢出。

`preview-shots/w3b/page-680x900.png`、`w3b-dark/page.png`：单栏与深色下同样成立（晨检时看过，未再单独复图）。

## 没验证的

- 真实面板（宿主 3082）里 Today 的实际宽窄；折叠记忆刷新后是否还在；`pushToast` 在真面板的位置。
- 「问 Diva」在左栏未挂载时的行为（会静默丢弃，代码已有判断，但没实测）。
- `due` 的格式分布：只按 ISO 解析，没跑过真实 `daily/*.json` 里的全量 `due` 值。
