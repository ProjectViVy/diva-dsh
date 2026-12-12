# 03 · Live Compact：对已经结束的片段做小切

- 仓库：https://github.com/Tranquillitatis-Lab/dsh-live-compact
- 审阅版本：`v1.1.19` / `e7e55faba7c7f70dfe795b6ca06f527e7bce48e3`。

## 一句话
以本地规则挑选可下沉片段，用短卡替换活跃历史；能不改动的前缀尽量保持原样。结构合法、有证据、有净收益，才提交。

## 它怎么做
1. **选段。** 结合水位、最近轮次、用户边界、检查点和工具配对确定选区。某个候选无法覆盖关键内容或切完省不够，可收窄候选再算。高水位可做有限次连续切割，遇到无合法段就站住。
2. **构卡。** `buildCard` 从原角色摘录被规则识别的约束、错误、路径等，并记录可能遗漏的待决事项。工具执行证据与未核实的完成声明分开；卡本身标注为历史摘录，不是新指令。
3. **提交门。** `commitSelectedSpan` 复查选区仍在、序列没漂移、工具调用／结果配对未被破坏。输出备份缺失或内容身份不符，就拒绝切。收窄与多刀是调度手段，不绕过此门。
4. **成本。** 局部切割争取少动可缓存前缀；供应商最终缓存与账单仍要实测。不能把压缩累计卸下的 token 当作计费节省。

## 不降智：借什么、不借什么
- **借**：默认只卸载已经结束、可回查的工具输出；把「找不到合法片段」设计成正常结果，再考虑更高级策略。
- **不借作保证**：规则摘要不能覆盖所有隐含语义；不要把它的短卡等同 DIVA 的 ActMem，也不照抄阈值。
- **作者报告复算**：60 个模型×题目配对，原版满分 49，插件满分 48；44 个保持满分，5 个掉下去，4 个补上来，另 7 个两边都未满分。平均上下文 40,876→38,782，但观察到的累计耗时并未更短。未独立跑分，不能把所有差异归因于压缩。

## 源码入口
- [短卡构造](https://github.com/Tranquillitatis-Lab/dsh-live-compact/blob/e7e55fa/plan.js#L1424)
- [缩小选区](https://github.com/Tranquillitatis-Lab/dsh-live-compact/blob/e7e55fa/index.js#L1488)
- [提交前复查与原件校验](https://github.com/Tranquillitatis-Lab/dsh-live-compact/blob/e7e55fa/index.js#L3277)
- [作者逐题报告](https://github.com/Tranquillitatis-Lab/dsh-live-compact/blob/e7e55fa/docs/benchmark-dsh-1.1.19.md)
