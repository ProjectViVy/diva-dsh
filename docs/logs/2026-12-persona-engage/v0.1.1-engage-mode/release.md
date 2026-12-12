# 人格按会话激活 · 发布记录

- 版本：v0.1.1-engage-mode
- 日期：2026-12-12
- 类型：功能实现（未重启，未提交）

## 改动范围

| 路径 | 动作 |
| --- | --- |
| `plugins/dsh-laputa/src/engagement.ts` | 新建（按会话开关的存储：cutover / 记录 / 原子写 / 坏文件留档） |
| `plugins/dsh-laputa/src/adapter.ts` | 闸门（section 空文本、工具按会话挂）+ `PersonaInjection.refresh` |
| `plugins/dsh-laputa/src/http.ts` | `GET/POST /dsh-laputa/api/engagement`（409 锁、404 无活会话、500 落盘失败） |
| `plugins/dsh-laputa/src/index.ts` | `engagement` 配置、建库、接线、切换后 refresh |
| `plugins/dsh-laputa/src/client.js` | hero 按钮（DOM 挂载）+ 头部 chip（slot）+ 事件同步 |
| `plugins/dsh-laputa/tests/{engagement.spec.ts,adapter.spec.ts,http.spec.ts,config.spec.ts}` | 新 spec + 扩测（+37 例） |
| `plugins/dsh-laputa/README.md` | 「Per-Session engagement」一节 |
| `docs/architecture.md` | §17 不变量 4 补注入范围 |
| `docs/design/persona-engage/preview.html` + `shots/*.png` | 静态预览与 4 张截图 |
| `TODOLIST.md` | DV-IDENT-001 状态与 Scope |

**没有改**：`deepseek-harness/`、`superagent/`、profile 配置、记忆插件、任何其它子模块。

## 构建与生效

- `lib/` 被 `.gitignore` 排除；宿主按 profile 的 `link:` 读 `lib/types`，所以**改完 TS 必须** `cd plugins/dsh-laputa && npm run build`（本轮已构建，`lib/types/engagement.js` 在位）。
- 客户端半端直接读 `src/client.js`，不需要构建。
- 生效仍需 `npm run restart` + Ctrl+F5。

## 回滚

- 行为级：profile 加 `engagement: false` → 回到处处注入。
- 状态级：删 `engagement.json` → 默认（新关老开）。
- 代码级：revert 提交；无迁移脚本、无不可逆写入。

## 已知风险

- 按钮位置依赖 DSH 的 `[class*="titleGroup"]` 与 `[data-conversation-session]`，与皮肤同一条选择器命运：升级若改名，标题本身也会丢，会被立刻看见。
- 双标签页不轮询：第二个标签页的 chip 要等重挂载才更新。
- 锁定判据是「日志里有 `turn/start`」；若某轮走的是无 `turn/start` 的非常规路径（未观察到），按钮会短暂仍可点，但宿主同样放行一次——影响面是一个空会话的开关，不涉及已写入的提示词。
