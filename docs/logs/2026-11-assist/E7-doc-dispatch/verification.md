# 验证记录 v0.1.0

> 只写事实：命令、预期、实际。纯文档改动，以静态检查 + 行号读码核对为主。

| # | 命令 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `Select-String docs\architecture.md -Pattern '8\.5|本机受信输入|需要改的行'` | 新增节与来源条目各命中一次 | 命中 5 行：241（§8.2 新条目）、266（§8.5 标题）、268/270（结论与冻结理由）、272（需要改的行） |
| 2 | 读文件字节统计 EOL | 全文件 CRLF、无孤立 LF | `CRLF=742 loneLF=0`，行数 742（改前 724） |
| 3 | 新表格每行 `|` 数 | 表头、分隔行、6 数据行均为 4 个 | 8 行全部 `pipes=4` |
| 4 | 逐条读表内行号 | 行号处内容与表一致 | `dispatch\inputs.js:19`（`INPUTS_PATH = '/orchestrator/api/inputs'`）、`:111-123`（请求体六键）、`index.js:184-185`（唯一入站通道注释 + subjectId 要求）、`whisper\index.js:188-222`（主路径 dispatch / receive 兜底）、`whisper\whispers.js:340-394`（`dispatchFinding`）、`docs\personal-assistant-contract.md:21-37`（冻结请求体与「为什么不用 receive」） |
| 5 | `Test-Path docs\personal-assistant-contract.md` | 链接目标存在 | `True` |
| 6 | 核对 `dedupeKey` 形状 | 安排=槽位键、建议=whisper 键 | `scheduler\domain.js:9,470-477` 为 `<id>@<version>#<slotISO>`；`shared\links.js:32` 为 `whisper_<id>@<version>`，与 §8.5 表述一致 |

## 跑不了的验证

| 项 | 原因 | 何时补 |
| --- | --- | --- |
| Markdown 渲染观感 | 根仓无 Markdown lint / 渲染测试 | 无需；表格结构与既有文档一致 |
| `npm test` | 不覆盖 docs，且本单未改代码 | 不需要 |

## 反向验证（可选）

无代码行为改动，未做变异验证。回滚即 `git checkout -- docs/architecture.md`（会连同他人未提交改动一起回退，回滚前先看 diff）。
