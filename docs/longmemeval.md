# Diva 核心记忆评测

工作台源码和专项测试位于 `plugins/dsh-mempalace/tests/longmemeval/`，根仓 `scripts/eval/` 保留兼容入口。工作台依赖 diva-dsh 的 Harness、ActMem 和共享归档契约。

工作台用 checkout 内的 `sdk-minimal` 运行 Mentle 的极简 agent 配置。模型可用工具为 `memory_card_recall` 和 `memory_search`。工作台每题重建状态，最近一个原始会话进入 ActMem，其余按时间导入 MemPalace。两层使用现有存储和工具契约。所有历史都来自本次输入，评分标记只用于 Oracle 和离线评估。

## 启动

准备仓库的源码运行依赖、MemPalace 原生模块和本地 embedding 缓存。冒烟不需要 API key，使用临时 loopback 模型夹具检查实际发送的工具表、工具返回到模型和最终答案。仓库的交付日志记录冒烟使用的搜索模式。

```powershell
node scripts/eval/longmemeval.mjs run --suite smoke
```

从 [LongMemEval 官方仓库](https://github.com/xiaowu0162/LongMemEval) 获取 cleaned S 数据和固定版本的评分脚本。答题默认复用源码 profile 的 OpenDesign 路由和本机 `OPENDESIGN_API_KEY` 引用。凭据只传给评测子进程。可用 `--provider deepseek-official` 改走官方 DeepSeek，此时使用 `DEEPSEEK_API_KEY`。先做单题，再做 20 题试跑。

```powershell
node scripts/eval/longmemeval.mjs run --suite pilot --dataset <数据文件> --question <题号> --variant core
node scripts/eval/longmemeval.mjs run --suite pilot --dataset <数据文件>
node scripts/eval/longmemeval.mjs score --run <运行目录> --dataset <同一数据文件> --evaluator <evaluate_qa.py> --judge opendesign
```

使用本机 HTTP 代理时，在答题和评分命令后都追加 `--proxy http://127.0.0.1:7892`。代理由评测子进程使用，本地服务地址直连。

`pilot` 默认跑 core、no-memory 和 oracle。`full` 要求 500 题，跑 core 和 no-memory。`--variant` 可单选，`--model` 可覆盖回答模型。

评测的 OpenDesign 路由使用 Harness 的限次重试。每次模型请求在首次失败后，遇到可重试错误最多再试 100 次，沿用 provider 的退避。此路由由单请求超时和重试策略控制。

`--judge opendesign` 用官方脚本中的评分提示词，报告记录 OpenDesign judge 和实际模型。默认选路由中与答题模型不同的第一个模型，可用 `--judge-model` 覆盖。该成绩按自定义 judge 记录。使用默认 `gpt-4o` 或 `--judge gpt-4o-mini` 时，由上游脚本执行，使用 `OPENAI_API_KEY` 及上游 Python 轻量依赖。两种模式都可用 `--python` 指定解释器。

## 读结果

每次运行保存在 `.artifacts/eval/<run-id>/`。题级目录保存导入回执和 DSH 事件。报告展示覆盖率、正确数、拒答、证据命中、关键词回退和运行失败。证据命中按工具结果中的原始会话 ID 计算，具体证据仍以返回文本为准。评分输出单独留档，关键词回退保留在分母与记录中，同时排除在向量基线的已评分答案之外。

本基线覆盖工具召回与作答。工作台的导入策略和原始日期编码固定在 CLI 中。ActMem 生产环境的自动抽取、recap 时序和人格演化属于独立实验，真实归档交接由冒烟场景验证。

## 100 题成果

使用同一批 LongMemEval-S pilot 题目，10 批各 10 题。答题与评分使用经 OpenDesign 路由的 DeepSeek V4.1 Flash，评分沿用官方各题型提示词。Pi 对照在真实 Pi Agent 中加载原版 `pi-mempalace` 扩展，开启原版启动记忆注入。

| 配置 | 答对 / 已评分 | 跨会话 | 时间推理 | 拒答 |
| --- | ---: | ---: | ---: | ---: |
| Diva 初始核心记忆 | 68/98 | — | — | — |
| Diva 主动搜索排序 | 81/100 | 9/15 | — | 13/14 |
| Diva 同源补读 | 82/100 | 7/15 | 10/14 | 13/14 |
| Diva 同源补读 + 缺失事实补查 | **88/100** | **10/15** | **11/14** | **14/14** |
| Pi Agent + 原版 pi-mempalace | **88/100** | **12/15** | **12/14** | **12/14** |

初始对照中，无记忆组答对 18/100，Oracle 答对 88/100。初始核心组有两道关键词回退，按向量评测约定排除。最后一轮固定 82 分版的记忆索引和工具，开启 `--followup-search`。与 82 分版逐题相比，9 道由错变对，3 道由对变错。最终 100 题全部评分，运行失败与关键词回退均为 0。

两套 Agent 在这 100 题总分相同，Pi 在跨会话和时间推理仍领先，Diva 在拒答和单会话偏好领先。补查策略在另取的六道跨会话题上由 2/6 提升至 3/6。正式宿主及完整 500 题集合待验证，补查目前通过评测开关启用。

各轮记录见 [初始工作台](logs/2026-12-longmemeval/summary.md)、[主动搜索排序](logs/2026-12-active-memory-search/summary.md)、[同源补读](logs/2026-12-active-memory-search/v2-source-readback/summary.md)、[原版 Pi 对照](logs/2026-12-pi-agent-longmemeval/summary.md) 和 [补查复跑](logs/2026-12-pi-agent-longmemeval/v2-followup-search/summary.md)。
