# v0.2.0 个人助手闭环参考地图：CopilotKit 组织 + 组织外（只读预研）

- 状态：已交付（调研报告），**零代码改动**
- 范围：`docs/research/assistant-loop-reference-map.md`（新建）；证据来自 GitHub 组织目录 API + 30 个仓库的 README/docs/源码原文件，**本机未安装、未运行任何一方**
- 验证：本文件 `verification.md` 逐条给命令与输出摘要
- 未验证：任何一方的运行期行为；OpenBot `v1.0.3` 之后的服务端策略变化；本仓 6 处行号在未提交改动下是否漂移
- 下一步：`DV-DOC-020`（等 §4 的 R1–R9 拍板）
- 回滚：`git status` 无代码改动；删除 `docs/research/assistant-loop-reference-map.md` 与本日志目录即可

## 改了什么

只写文档，不改行为。报告回答两件事：

1. **CopilotKit 组织（106 个公开仓）里哪些能当 diva 个人助手的参考** —— 分 A/B/C/D/E 五档，A 档 3 个（OpenBot、openfuse、OpenDuet）、B 档 2 个（channels-sdk、CopilotKit 主仓），其余为 UX 蓝本或工具；给出六维机制（记忆 / 主动性 / 审批 / 自己的电脑 / 建议流 / 渠道）各自「最值得抄的一条」+ 证据路径。
2. **组织外怎么凑齐六环** —— 每环 3–4 个专精件，共 23 个仓（22 个入表 + `livekit/agents` 作并列参考），全部带 star / 最后 push / license / 机制证据。

## 关键结论

1. **CopilotKit 的价值是「失败语义的写法」，不是代码。** 6 条与语言无关、可照抄的语义：频率下限做成代码常量、错过窗口只推进不补跑、「投递重试」与「还值不值得跑」两个计数器、「以创建者本人身份运行」、审批「允许」不外溢到别的动作类、结果不明绝不重放。
2. **抄形状可以，抄运行时不行。** 四个应用仓全 MIT 但**硬依赖闭源 CopilotKit Intelligence**（OpenBot 无 Intelligence/无 license token → **拒绝启动**）；且 OpenBot 的 `server/` **已从 `main` 移除**，实测 `main/server/src/routines/sweep.ts`=404、`v1.0.3/...`=200。可独立复用的只有三块：openfuse 的本地 SQL 租约机、channels-sdk 的 IR 渲染（官方支持零 Intelligence 自建 runner）、OpenBot 几个纯策略函数。
3. **我们缺的是「感知」与「回来报告」，不是记忆。** 六环里记忆/判断/动手/审批都已具备（部分比参考方更厚），缺口是：①零感知采集；②例行执行没有 trace、失败靠人手写 TODOLIST；③Today 的内容产生方未接（`DV-UI-014` K5）。
4. **顺序建议：先补报告面，再补感知面。** 报告面不碰隐私、不引新进程、落插件层；感知面涉及屏幕录制/隐私/平台权限，应独立立项。顺序反了会得到一个「偷看很多、但说不清做过什么」的助手。
5. **许可红线**：screenpipe（商业）、Kortix CompanyOS（Elastic 2.0）、windmill（混合）、n8n（Sustainable Use）、pathfinder（Elastic 2.0，已核 `LICENSE` 原文）**只借机制、代码不得进仓**。

## 影响面

- 用户可见行为：无。
- 依赖方：无。新文档只被 `TODOLIST.md` 的新条目引用。
- 重启要求：无。

## 未验证

全部是**静态阅读**的结论，没有一处是运行期观察到的事实：

1. **没有启动任何一方**：OpenBot、openfuse、OpenDots、OpenDuet、AstrBot、Kortix、windmill、HA、screenpipe 都没装、没跑、没跑测试。所谓「机制」全部来自 README/docs/源码原文，不来自行为观察。
2. **OpenBot `main` 的服务端实现未读到**：已移除，取证钉 `v1.0.3`。**v1.0.3 之后的策略变化未知**——如果后来改了疲劳规则或审批判定顺序，本报告会过时。
3. **star / 最后 push 是 2026-11-21 凌晨的一次 API 快照**，本轮中途额度耗尽（`rate_limit` remaining=0），之后未重取。只有 `pathfinder` 的 license 单独核了 `LICENSE` 原文。
4. **本仓侧行号来自当前工作树**，`plugins/` 有多个未提交改动（`git status` 显示 15 个 plugin 指针脏），行号可能漂移；`dream.mjs` 的定时壳未在本轮重跑。
5. **`.workspace/` 在本机不存在**（`.gitignore:4-5` 同时忽略 `.workspace/` 与 `reference/`），本轮全部外部证据来自网络，没有本地只读克隆可复核。
6. **微信四形态、channels-sdk 的一次性 action id、LangGraph 的 interrupt 幂等约束**这三条是「看着能抄」，但没有在我们自己的审批链路上做过任何验证——尤其 LangGraph 那条「恢复会从节点开头重跑」对我们现有工具是否成立，未评估。
