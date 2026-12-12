# v0.0.2 持久化库 + 生活页两级

- 条目：DV-LIFE-002（四阶段中的阶段二）
- 时间：2026-12-11 19:36–19:55（Asia/Shanghai）
- 状态：**实现 + 自测完成，待与阶段一一起重启验收**

## 做了什么

1. 新增 `dsh-assistant` 的持久化域（`plugins/dsh-assistant/persist/`）：
   - `domain.js`：`persist_…` 记录、`domain / status` 词表、策略与节奏校验、投影。
   - `items.js`：`AssistantPersist`（`list/get/upsert/pause/resume/close`），落 `$DSH_HOME/assistant/persists.json`。
   - `tool.js`：主会话工具 `assistant_persist`，只绑顶层用户会话。
   - `index.js`：`assistantPersist` 服务、`/dsh-assistant/api/persists`、装配。
2. `/state` 追加 `persists` 数组（只加键）。
3. 生活页重写：**想法列表**（生活目标 + 「其他想法」）→ **想法详情**（持久化 / 待办两段）。持久化行显示策略一句话、下次唤醒（没有就写「未排期」）、上次运行；待办行可勾掉（POST `complete`，不删档案）；点想法进详情、能退回列表；失败与读中都各有自己的脸。
4. 契约补 §5.2（PersistRecord 与四条规矩）、服务表、路由表、`/state` 形状。

## 一处计划内的取舍

阶段二的计划写「持久化带策略和下次唤醒」，但唤醒器在阶段四。没有走「先纯 UI 骨架」的路，而是把 persist 的**记录层**提前到这一阶段做完（不建任何定时）：这样生活页有真数据可看，阶段四只补「装闹钟 + 回写」，页面不用返工。

代价说清楚：**本阶段 `nextWakeAt` 只是它自己写的意向，没有东西会真的到点跑**。页面照实显示「未排期 / 下次 …」，`assistant_persist` 工具的描述里也写明了「不要对主人承诺到点会自己跑」。

## 没做

- 唤醒器（`scheduleId` 绑定、`run-result` 回写、错过补偿）——阶段四。
- 生活页「新建长期想法」的入口。目标是用 `assistantWork.upsert`（原话 + 成功条件）建的，表单在阶段三的目标列表里一起做；现在空态只给一句「在对话里说一句」，不摆一个点了没用的按钮。
