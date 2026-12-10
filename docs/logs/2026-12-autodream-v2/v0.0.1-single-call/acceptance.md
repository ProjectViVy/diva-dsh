# 验收（需重启，主人执行）

改动：`dsh-evolution`（新增做梦链 + 面板 + 四条路由 + `inject` 扩到 6 项）、`dsh-laputa`（恢复 stage + 四字段白名单）。两个都要重新接线并重启。

## 一、重启

```powershell
npm run stop
npm run setup:components
npm start
```

## 二、先看它有没有在动（不用等 12 小时）

进化 →「白日梦」，最上面应有「最近的梦」：

- [ ] A1 一行「下次做梦：…」，重启后第一次 tick 后应变成具体原因（`冷却中` / `还没有新的会话` / `新的原话还不够` / `新的原话里没有纠正或偏好信号`）；
- [ ] A2 右侧有「现在做一次梦」按钮；
- [ ] A3 页面底部有「做梦提示词」卡，显示「当前：内置默认」，正文是中文提示词；
- [ ] A4 页脚变成「归档（旧实现，只读）：… 不会再新增；当前这条链的记录在上面「最近的梦」里。」

## 三、手动做一次梦（最快的闭环）

在**新开的空白会话**里说两句带纠正的话，然后回面板点「现在做一次梦」：

1. 「你刚才那话说得太满了，别替我打包票。」
2. 「还有，别用那种腔调，我不需要你替我道歉。」

预期：

- [ ] B1 点完按钮，卡片顶部出现「本次：出了提案 / 什么都没改 / 失败 · 原因」。**「什么都没改」也算通过**——梦只要有叙述就行；
- [ ] B2 列表出现一行：时间 · 结论 · 两三句梦的叙述 · `N 会话 / M 条原话`；
- [ ] B3 若「出了提案」：「审批」tab 出现「人格 · <字段>」，点「看差异」能看到行级 `+`/`−`；
- [ ] B4 点「批准」→ 对应 `.MD` 文件变更、Laputa 面板 revision +1、`MISSION.MD` 与 `REDLINE.MD` 字节不变；
- [ ] B5 再点一次「现在做一次梦」→ 因为游标已推进，应提示「新的原话还不够」（材料没变）或出一段新梦，不会重复同一条候选。

## 四、确认没有绕过批准的路

- [ ] C1 批准前，`$DSH_HOME/persona/…` 下四个可写文件字节没有变化（只有 `runs.jsonl`/`dream.json` 在长）；
- [ ] C2 组件通道的 `POST /dsh-laputa/internal/candidate/decide` 返回 `LAPUTA_APPROVAL_PANEL_ONLY`；
- [ ] C3 用 `MISSION.MD` 手工组一个 stage 请求（需要 component token）→ 被 `PERSONA_PROPOSAL_FIELD_FORBIDDEN` 拒绝（可选，单测已覆盖）。

## 五、自动节拍

- [ ] D1 `$DSH_HOME/evolution/dream/<subject>/dream.json` 里的 `lastCheck.at` 每 15 分钟刷新一次；
- [ ] D2 刚做完一次梦之后，`lastCheck.reason` 应是 `cooldown`（12 小时）；
- [ ] D3 想快速验自动路径：`POST /dsh-evolution/api/dream/config {"cooldownHours": 1, "emptyCooldownHours": 1}`，等一个 tick。

## 不通过时先看哪里

| 现象 | 先看 |
| --- | --- |
| 卡片一直「正在读取做梦记录…」 | `GET /dsh-evolution/api/dream` 是否 503（`DREAM_UNAVAILABLE`）；面板是否被 `setup:components` 接过 |
| 永远 `insufficient_signal` | 信号词表只认纠正/长期偏好（`别用/不要再/以后/总是/never/always/…`）；普通派活不会触发，这是设计 |
| 永远 `persona_unavailable` | Laputa 是否启用且 `IDENTITY`+`MISSION` 非空 |
| `no_model` | `agentDefaultModel.currentSelection()` 是否为空（设置里选过默认模型即可） |
| `failed: model-failed` | 模型连通性；120 秒超时也会落这里 |
| 有提案但审批里没有 | `POST /dsh-laputa/internal/candidates/stage` 的返回；以及 `dream.json` 里该 run 是否带 `candidateId` |
