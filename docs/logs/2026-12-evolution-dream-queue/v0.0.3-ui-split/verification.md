# 验证

## 代码边界（单测）

```
$ node --test tests/evolution*.test.mjs tests/daydream*.test.mjs
ℹ tests 115  ℹ pass 115  ℹ fail 0

$ node --test plugins/dsh-evolution/tests/*.test.mjs
ℹ tests 37  ℹ pass 37  ℹ fail 0
```

关键用例（新增/改写）：

- `the two chains have their own tabs: 白日梦 is capability, AutoDream is persona`
  - TABS 顺序断言为 `overview / daydream / dream / approvals / entries / benchmark / settings`；
  - 切出 `DaydreamTab` 源码后断言**不含** `/dream`、`DreamPromptCard`、`最近的梦`；
  - 切出 `DreamTab` 源码后断言**含** `/dream/run`、`DreamPromptCard`；
  - 断言 `tab === 'dream'` 的渲染分派存在。
- `the tab bar keeps the two chains apart…`（`tests/evolution.test.mjs`）同步新顺序。
- 白日梦页的渲染用例改成断言「旧白日梦窗口 9 个」且**不再出现** AutoDream 请求数；人格链的四个用例（提案 / 空梦 / 失败 / 手动按钮 / 提示词）改为挂 `DreamTab`。

## 语法与静态

- `node --check plugins/dsh-evolution/src/client.js` 通过。
- 全文件检索：`DaydreamTab` 函数体内无 `dreamState` / `dreamError` / `dreaming` / `/dream` 残留；`DreamTab` 只读 `/dream` 与 `/dream/run`（提示词由 `DreamPromptCard` 读 `/dream/prompt`）。

## 未跑

- 真机截图与视觉核对（agent 读不了图；只核对了服务端下发的 DOM 文本与测试）。
- 重启后的 bundle `rev` 变化（重启后可用 `GET /` 的 `plugins/??…&rev=` 对比）。


## 重启后的真机结果（12:21 重启）

- `GET /` 里 `dsh-evolution/client.js&rev=` 由 `ee89087e32c7` 变为 **`eb8c1b907231`**。
- 取回该 rev 的 bundle（82,038 B）核对：包含 `['dream', 'AutoDream']` 表项、`function DreamTab`、边界文案「这条链只改人格」、页脚指针「人格链（AutoDream）在『AutoDream』页」。
- 未做视觉核对（agent 读不了图）；tab 顺序与卡片归属以主人的面板为准。
