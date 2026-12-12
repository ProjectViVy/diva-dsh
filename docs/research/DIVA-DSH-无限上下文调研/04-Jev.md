# 04 · Jev：分别判断「调用」和「结果」有没有用

- 仓库：https://github.com/mastwet/dsh-fast-jev-compaction
- 审阅提交：`cd57d621ec3fdb8f4141b5a3ae4efdd4954f9b25`。这是公开快照，不推定包含其他本地修改。

## 一句话
Jev 最适合当**候选排序器**。它对「做过什么」和「完整结果还要不要留」分别打分，不必一个工具调用全留或全扔。

## 它怎么做
1. 从压缩区取目标和候选工具调用，按外部请求预算分批。`questionsFor` 对每个工具调用分别问：调用及参数是否仍影响下一步、完整结果是否仍有保留价值。
2. `decideCall` 用固定项和阈值把回答转成 `keep / drop_result / drop_call`。这只是对其输入范围的判断；它没有看到未来任务，分数不能证明内容永远无用。
3. `JevCompactionEngine` 把保留文本渲染作检查点，并检查预估 token 与字符缩减门槛。禁用、缺凭据、含图、调用失败、收益不足等情形，当前实现走宿主内置摘要。**文本原样，不等于角色和工具事件结构原样。**
4. Jev 使用外部服务。发送哪些片段、超时和费用是单独的部署决策，不能因启用本地压缩而默认开放。

## 不降智：DIVA 的取舍
- **复用**：选区模型与宿主提交解耦；先保留调用事实，再考虑卸掉完整结果。副作用操作的结果状态与回查指针必须能区分「成功」「失败」「未知」。
- **不照搬**：v1 不使用 Jev 作为必要步骤；后续可选，只能在合格候选池里面排序。服务不可用、回包有误或收益不足，继续走本地安全路径，不自动触发另外一层全历史摘要。
- **验证**：比较「同一候选池下本地规则选段」和「Jev 排序」，分开算多保住了几项有效证据、额外调用成本、错切率。

## 源码入口
- [双问题与分批](https://github.com/mastwet/dsh-fast-jev-compaction/blob/cd57d62/src/jev/plan.ts#L207)
- [三种结果](https://github.com/mastwet/dsh-fast-jev-compaction/blob/cd57d62/src/jev/plan.ts#L264)
- [检查点与回退](https://github.com/mastwet/dsh-fast-jev-compaction/blob/cd57d62/src/engine.ts#L264)
- [外部协议](https://github.com/mastwet/dsh-fast-jev-compaction/blob/cd57d62/src/jev/protocol.ts)
