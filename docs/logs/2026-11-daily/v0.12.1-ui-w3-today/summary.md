# W3 Today 全量：日期导航 / 失败态 / 折叠分区 / 48 小时 / 值得看 / 问 Diva

## 目标

把右栏 Today 从「一张按天分区的大长条」变成可用的四分区页面：能翻日、能分辨失败、能折叠、能看到「未来 48 小时」和「今天值得看」，三按钮有回执。

## 做了什么（`plugins/dsh-daily/client.js`）

1. **日期导航**（`TodayView`，约 `2646` 起）：‹ 日期 › 三段 + 「回到今天」+ 上次梳理时间 + 三按钮。日期状态在 `DailyPage`（`date`），切日重新拉 `/today?date=`。
2. **非今日只读**：横幅说明「你在看 X 月 X 日的记录，只读」，三按钮 `disabled`（写的是今天，不该在旧日子上重写），`›` 在今天时禁用。
3. **失败态**：`fetchToday` 从「吞异常返回 null」改成返回 `{data, error}`；`DailyPage` 区分 loading / failed / ready；失败卡写清原因 + 「重新读一次」。**这是行为变更**：以前宿主挂了与「今天没事」长得一样。
4. **四分区**：`FoldSec` 组件（`.dl-sec`/`.dl-sec-head`，标题 + 计数 + 收起/展开，`localStorage` 键 `dl.day.collapse.<id>`）：需要注意 / 未来 48 小时 / 今天值得看 / 今天的界面（结构化卡片）。
5. **48 小时分拣**：`attentionSplit(brief, now)` 把 `due` 落在「现在 ~ +48h」的注意项单独成区，其余留原处；`due` 认不出来的不猜，留在「需要注意」。窗口与 W2 的 `sources.js` 48h 一致。
6. **值得看**：`digestNodes(brief)`（原有推荐逻辑 + 依据行），空推荐仍说清查了几条主题。
7. **问 Diva**：复用已有的 `deliverUiPick`（卡片按钮那条通道）把一句话填进 composer，**不发送**；句子里带第一条注意项的标题。
8. **回执**：`scanNow` 成功/失败都 `pushToast`，`DailyPage` 挂 `ToastHost`。
9. **纯函数拆分**：`attentionNodes` / `attentionSection` / `warnNodes` / `attentionSplit` / `digestNodes` / `insightSourceLabel`；`briefSpec` 改为由前者组合（输出不变，旧断言仍在）。
10. 顺手修掉 W1 埋的 bug：`ToastHost`/`Dialog` 里用了未定义的裸 `useState`/`useEffect`（真机上会抛），改为从 `useReact()` 取。

## 与计划的偏差

- **「想了解」（user-insight）没有并进 Today**：并进去要多打一次 `/status`，测试里「两条链路共用一次请求」当场就红了；更重要的是它会变成第二个数据源与第二份真相。决定保留在个人助手面板（本来就有），Today 只画 `brief.digest`。这条写进待办，不在 Today 里做。
- 折叠分区默认全部展开（沿用「不藏东西」），只有点过才记折叠。

## 下一步

W4 工作页（目标钻取、条件勾选落盘、关联安排、最近运行、工单区标「未接入」）。

## 未验证

- 只在样式预览页看过排版（`preview-shots/w3c`）；真实面板宽度、`localStorage` 折叠记忆、`fetchToday` 失败态的实际触发都没在宿主里点过。
- 48 小时分拣依赖宿主 `attention[].due` 是 ISO 字符串；W2 只验证过 `/days` 与 schedules 窗口，没验证 `due` 的实际格式分布。
- `deliverUiPick` 只有在 `ChatPane` 挂载后才接得住；如果左栏没渲染（≤680 单栏在台账侧），点「问 Diva」会静默丢弃（`UI_PICK_SINK` 为 null）。这一条留给 W8 处理。
