# v0.1.0 E7 派工结论写进目标架构（docs/architecture.md §8.5）

- 状态：已交付（纯文档）
- 范围：`docs/architecture.md`（§8.2 输入来源清单 +1 条、新增 §8.5「派工投递单路径」）
- 验证：EOL/行数检查、表格结构检查、表内每个行号逐条读码核对，见 [verification.md](verification.md)
- 未验证：git 提交（仓库约定「用户说提交才提交」）；Markdown 渲染器观感（仓库无文档 lint）
- 下一步：DV-ASSIST-011 重启 3082 后做真机验收（本单不改代码、不需要重启）
- 回滚：`git checkout -- docs/architecture.md`；工作树还有他人未提交改动，回滚前先看 `git diff docs/architecture.md`

## 改了什么

- §8.2「通用输入模型」的来源清单补一条：本机受信输入（`sourceId:'local'`）——个人助手派工与日程提醒。
- 新增 §8.5「派工投递单路径（2026-11-25 E7 验收）」：
  - 结论：个人助手的派工（到期安排、接受建议）只走本机受信输入 `POST /orchestrator/api/inputs`；请求体固定 `sourceId:'local'`、`layer:'person'`、`human:true`，`dedupeKey` 取派工对象的稳定键（安排是 `<id>@<version>#<slotISO>`，建议是 `whisper_<id>@<version>`），`externalEventId` 同值；`triggerId` 由宿主按去重键派生，重复提交由宿主判 `duplicate`。
  - 冻结理由：`context.receive` 送进 `source:'assistant'` 会被 Policy 的 `machineGate` 判 `not_human` → `ignore`，工单永不产生（E7 隔离真宿主证据：trigger 1 条、decision `kind:'ignore'`、`reason:[{code:'not_human'}]`、ticket 0 条）；`receive` 只作旧装配/单测兜底，不能当派工成功。
  - 「需要改的行」表：列出 6 处落点（dispatch/inputs.js、index.js、whisper/index.js、whisper/whispers.js、契约 §1、本文 §8.2）及各自状态；代码侧在 E7 工作树已改，契约已冻结。

## 影响面

- 纯文档：不改行为、不改数据、不需要重启。
- 这份文档是后续改造依据（文末「发生差异时，以本文已确认的目标边界为后续改造依据」），所以把「派工单路径」写进 §8，避免下一个人再走 `context.receive` 老路。

## 未验证

- 未提交 git：仓库约定由用户决定提交，本单只落工作树。
- 无自动化文档检查（仓库无 Markdown lint，`npm test` 不覆盖 docs）；以行号逐条读码核对代替。

## 备注

- 目标节名原本不存在：`docs/architecture.md` 没有「派工」小节，本单在 §8「Superagent 控制主链」下新增 §8.5，并沿用文档既有的「日期 + 落地说明」写法。
- 表格里的行号以 2026-11-25 工作树为准；后续改动插件代码时行号会漂，结论段不依赖行号。
