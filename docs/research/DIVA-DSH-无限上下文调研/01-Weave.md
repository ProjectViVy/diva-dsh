# 01 · Weave：保住约束的会话压缩器

- 仓库：https://github.com/NightFrost42/dsh-compaction-weave
- 审阅版本：`v0.8.16` / `9f502298278855e11e3b4acdb0fc2d192b658743`。仅源码与公开资料审阅。

## 一句话
先做低成本的旧工具输出折叠；空间仍不足，再用带来源审计的检查点接替旧片段。它主要解决「同一会话压缩后怎么继续」，不是长期记忆库。

## 它怎么做
1. **小切。** `planMicrocompact` 规划较旧、过大的成功工具结果，避开热尾，留下短预览；还会识别某些重复读取。保留最近内容的策略和压缩水位关联。
2. **大切。** 选区生成检查点；用户原话和模型整理出的内容分开处理。检查点复用有来源身份、规则版本等校验，不是找到一份旧摘要就直接复用。
3. **审计。** `auditCompaction` 区分来源，排除某些引用材料；检查数值、布尔/否定方向、约束覆盖与来源。`checkpoint-compile` 把硬冲突和较软的覆盖问题分开，部分软问题可按策略降级。不能把这套审计理解成开放域语义等价证明。
4. **提交与找回。** 选区归档和校验在替换前，归档失败拒绝替换。历史搜索用于定位，原文读取用于核对；回查结果作为历史材料，不是新授权。

## 不降智：借什么、不借什么
- **借**：原话与派生视图分开；压缩前后核对有效约束；归档失败保留原窗口。
- **不直接移植**：不把文本覆盖率当作 DIVA 的授权判定；当前约束由 ActMem 的有效记录携带，并保留原话引用。旧许可即使被召回，也不能覆盖后来撤回。
- **证据边界**：检查可拦截一类显性错误；源码不能证明任何任务都能无损继续，也不能证明模型会主动回查。

## 源码入口
- [小切规划与提交](https://github.com/NightFrost42/dsh-compaction-weave/blob/9f50229/lib/microcompact.js#L273)
- [审计：来源、极性与数值](https://github.com/NightFrost42/dsh-compaction-weave/blob/9f50229/lib/audit/compaction.js#L113)
- [硬／软检查点门槛](https://github.com/NightFrost42/dsh-compaction-weave/blob/9f50229/lib/checkpoint-compile.js#L111)
- [归档核验与提交](https://github.com/NightFrost42/dsh-compaction-weave/blob/9f50229/lib/engine/span-commit.js#L1450)
