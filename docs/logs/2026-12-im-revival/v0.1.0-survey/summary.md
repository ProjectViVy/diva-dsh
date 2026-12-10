# IM 渠道复苏 + SurfCore 冻结分支（调研）

- 日期：2026-12-03（Asia/Shanghai）｜ 版本：v0.1.0-survey
- 主人要求：「通信渠道半残废…surfcore 上游不再更新，已完成换成完全独立的系统…未来需要维护一套完全独立的 surfcore 分支体系。对于这种现状，你有什么想法？如何救活我们半残废的 im 分支？」
- 本轮性质：**纯调研**，零代码、零配置、零 profile 改动。

## 交付

- [docs/research/im-channel-revival.md](../../../research/im-channel-revival.md)：结论优先的报告 + 候选 R1–R4 + 卡点 K1–K7 + 决策 D1–D5。
- [docs/research/im-capability-comparison.md](../../../research/im-capability-comparison.md)：dsh-im 与 SurfCore/SnowLuma 通道的逐维能力对照（身份、入站、出站、DSH 集成、安全成本）+ 三条决定性差异 + 各自不可替代的部分。
- [docs/research/channel-layer-split.md](../../../research/channel-layer-split.md)：主人提出的"拆渠道 + 溶解 SurfCore"结构讨论稿——一个通道契约 + 两个 provider；SurfCore 机制归宿清单；S0–S5 阶段（S3 切主号不可渐进）；D6–D9 决策。
- [docs/research/scheduler-layer.md](../../../research/scheduler-layer.md)：03:1x 的激进版——把唤醒/沉睡/收尾/额度/主动搭话/早安/目的/B站生物钟统一拆进通道无关的 `dsh-scheduler`（clock 复用 DSH `schedule`、policy 管窗口预算状态、deliver 走通道/编排器），额度计量独立成 `dsh-cost`；E0–E6 改为"先调度、后通道"；D10–D14。（**05:1x 部分作废**：唤醒归心流，见下）
- [docs/research/channel-two-faces.md](../../../research/channel-two-faces.md)：05:1x 的主人修正——唤醒由《心流》产生、唤醒后行动由 agent 决定，调度退为"节奏门"；通道拆**会话面 + 工具面**（像手机：`channel_devices/contacts/send/state/read`，dsh-im 只需薄工具壳，SurfCore 的 `qq_*` 就是 QQ 的工具面、缺会话绑定）；沉睡/收尾拆成"可读状态 + 执行器护栏 + 软提示"；E0–E6 改为"先工具面+护栏、再会话面"；D15–D19。
- [docs/research/xinliu-minimal-slice.md](../../../research/xinliu-minimal-slice.md)：05:2x「心流到了不得不做吗」——不是通道前置、是主动行为前置；三条判据（场景/材料/出站通道）里出站工具面还不成立；做法是把 `initiative/wake` 做成可替换触发源（定时器先当桩），并给出 7 天 dry-run 最小切片与阈值；D20–D22。
- TODOLIST `DV-DOC-023`（决策闸门，waiting-user）。

## 主人补充（02:4x）

两家原始项目都已停止，GitHub 上公开的是第三方 fork / 备份重传。按"上游不会再修任何东西"评估：可维护性权重高于功能数量；dsh-im 按 vendored 依赖（pin commit + 自有 fork），SnowLuma 按一次性遗产。已据此更新报告与 TODOLIST。

## 结论（摘要）

1. 独立 fork 已存在，但 `main` 仍是纯上游 v0.8.9，我们的 7 个修复在 `feat/surfcore-fork-wip-20261117`，fork 无 tag → `--remote` 更新 / GitHub Sync fork / 新机器按 main 接线都会掉回纯上游；pins 会拦成 `SURFCORE_PATCH_DRIFT`（不会带错补丁跑，但是一次红色启动故障）。先修分支（D4）。
2. IM 不该救成 `SourceKind`：dsh-im 5.11.0（GitHub main）已声明兼容本机 DSH `0.2.2-rc.5`，其模型是 IM 会话直连 DSH Session；persona/记忆/语音在插件层跟着会话走。
3. "电脑前干活、手机收结果"由 dsh-im 的会话同步 + 主动投递原生覆盖，不需要写代码。
4. 唯一值得写代码的入站档是飞书/Lark `consumeInbound`；QQ 个人号需单独拍板。

## 未验证

见报告 §8；最关键的三个：profile 名 `web` vs `superagent-local`、直连是否绕开审批（红线 4）、侧栏/皮肤冲突。
