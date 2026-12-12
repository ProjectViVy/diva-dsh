# 02 · CREMATOR：可逆裁剪、删重证明和原文回取

- 仓库：https://github.com/zman406986/Agent-Memory-CREMATOR
- 审阅版本：`v0.2.1` / `558697c6319c824a00faef1e7f18a4bdda997931`；评测版本另见下文。

## 一句话
先尽量移走可回取、当下不需要的内容，而不是立刻重写整个历史。它最值得借的不是裁剪量，是**删除理由要能验**。

## 它怎么做
1. **提案有范围。** 核心将可处理内容划成单元，剪裁裁决必须指向允许的单元与区间。`checkVerdicts` 可拒绝未知单元、格式错误或越界计划，而不是把模型输出直接当宿主操作。
2. **确定性删重要有证据。** `checkProofs` 验证「后来已完整重读」等依据；局部读取、失败读取、覆盖范围无法确认的读取不能证明旧输出冗余。身份与内容也要匹配，不能因两段文字看起来像就删。
3. **验证回取和提交。** `recall.ts` 检查回取记录与边界；应用层区分宿主明确拒绝、确认提交和未能确认。读不到原文或宿主无法证明提交结果，不能当成成功。
4. **重手段后置。** OpenCode 适配器代码分开处理请求期裁剪与宿主压缩时的折叠／摘要；不由此推断 DSH 和 OpenCode 所有挂点完全相同。

## 不降智：借什么、不借什么
- **借**：给「冗余删除」和「可逆卸载」不同的通过条件。前者要证明新证据完整替代旧证据；后者只改窗口，不销毁原件，留下精确指针。
- **不照搬**：第一版不做逐项模型裁决；留下扩展点。判少了可以不切，不能为了达到目标水位而假造替代证明。
- **证据边界**：作者以 DSH、40 万窗口、每条件三次连续 105 题会话报告 `v0.2.0` 配对计费中位数下降 39.8%。这是作者实验，并非 `v0.2.1` 复测，更不是跨会话连续性的证据。

## 源码入口
- [候选裁决](https://github.com/zman406986/Agent-Memory-CREMATOR/blob/558697c/packages/core/src/guard/checks-verdicts.ts#L36)
- [重复读取证明](https://github.com/zman406986/Agent-Memory-CREMATOR/blob/558697c/packages/core/src/guard/checks-proofs.ts#L59)
- [回取记录](https://github.com/zman406986/Agent-Memory-CREMATOR/blob/558697c/packages/core/src/guard/recall.ts)
- [OpenCode 梯度与挂点说明](https://github.com/zman406986/Agent-Memory-CREMATOR/blob/558697c/packages/adapters/opencode/src/tier-ladder.ts)
- [作者实测口径](https://github.com/zman406986/Agent-Memory-CREMATOR/blob/558697c/README.zh-CN.md)
