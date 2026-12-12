# 06 · Codex `new_context`：换工作窗口，不重写对话

- 仓库：https://github.com/openai/codex
- 审阅提交：`cc02805fc5bdf6690c3aae14678d5785c55909f8`。只描述此源码快照，不据此宣称所有客户端或线程默认开启。

## 一句话
`new_context` 是模型向宿主提出无摘要换窗请求，不是模型自己把整个聊天总结一遍，也不是新开一个不相干的线程。

## 它怎么做
1. **模型提议，宿主调度。** 工具 handler 检查线程是否允许自动压缩；允许时设置换窗请求，返回「将开新窗口」的提示，不在工具里直接改写历史。
2. **装载新窗口。** `start_new_context_window` 保留宿主挑选的客户端输入项与当前输入相关项，重装环境/宿主上下文，用新窗号替换模型可见历史。此链路的检查点摘要字符串为空，没有摘要模型响应 ID。它既不是「把旧 prompt 原封不动带过去」，也不是「只剩空白 prompt」。
3. **共用压缩生命周期。** token-budget 手动和自动路径都能走无摘要安装，仍触发 compact hooks 和事件；不能据此说所有 Codex `/compact` 都无摘要。模型看到的活跃历史和可持久化的 rollout 是不同层；本次未做重启恢复实测，不承诺任意配置下日志保留和自动检索。

## 不降智：DIVA 的取舍
- **借**：让模型在阶段收尾主动请求；宿主到硬水位可兜底。切换前固定交接所需数据，换窗不动原日志。
- **补**：Codex 机制本身不证明跨 session 人格、任务或原文能自动找回。DIVA 新窗读同一任务的 ActMem 最新有效视图，保留必要指针；不另写一份全历史概要，更不把旧授权刷新回来。
- **验**：模拟落盘失败、同时到达新指令、重新加载。只有宿主能确认窗口切换和来源仍可读才继续，否则保留旧窗并显式暂停。

## 源码入口
- [工具 handler](https://github.com/openai/codex/blob/cc02805fc5bdf6690c3aae14678d5785c55909f8/codex-rs/core/src/tools/handlers/new_context_window.rs#L33)
- [换窗安装](https://github.com/openai/codex/blob/cc02805fc5bdf6690c3aae14678d5785c55909f8/codex-rs/core/src/session/mod.rs#L5886)
- [手动/自动 token-budget 路径](https://github.com/openai/codex/blob/cc02805fc5bdf6690c3aae14678d5785c55909f8/codex-rs/core/src/compact_token_budget.rs#L13)
