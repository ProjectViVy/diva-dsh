# 验证记录：v0.3.0 邮件筛选与人工入口

环境：Windows、Node v24.14.1、DSH 工作区 `C:\Users\Administrator\Desktop\diva-dsh`，宿主未重启。

## 1. 结果总览

| 文件 | 结果 |
| --- | --- |
| `tests/gmail-watch.test.mjs` | **10/10 通过**（v0.2.0 是 7 项） |
| `tests/gmail-filter-plan.test.mjs`（新增） | **18/18 通过** |
| `tests/daily-client.test.mjs` | **117 项：113 通过 / 0 失败 / 4 跳过**（跳过的是既有 SKIP 用例） |
| `tests/google-mail-tools.test.mjs` | 3/3 通过 |
| `tests/google-connection.test.mjs` | 3/3 通过 |
| `tests/google-assistant.test.mjs` | 4/4 通过 |
| `tests/connectors-client.test.mjs` | 3/3 通过 |
| `tests/daily-job.test.mjs` | 19/19 通过 |
| `tests/daily-preference.test.mjs` | 9/9 通过 |
| `tests/daily-sources.test.mjs` | 8/8 通过 |
| `tests/daily-today.test.mjs` | 29/29 通过 |
| `tests/daily-briefing-worker.test.mjs` | 13/13 通过 |
| `tests/component-boundaries.test.mjs` | 2/2 通过 |
| `tests/contracts.test.mjs` | 6/6 通过 |
| `tests/ownership-boundaries.test.mjs` | 13/13 通过 |

命令（本机沙箱下不能用 `node --test`，它会 spawn 子进程；逐个文件直接跑 + dot 报告）：

```
node tests/gmail-watch.test.mjs
node tests/gmail-filter-plan.test.mjs
node --test-reporter=dot tests/<name>.test.mjs      # 其余文件逐个
```

## 2. 新增/扩展的用例在验什么

`tests/gmail-watch.test.mjs`

| 用例 | 断言要点 |
| --- | --- |
| `exclusions still apply with matchAll on…` | `matchAll:true` + 排除条件时，命中排除的主题/域名 `observed:false`；`x.com` 不被 `twitter.com` 误伤；准入行标签「所有新邮件（排除 3 条）」 |
| `include mode: any keyword or sender hits…` | 维度内任一命中即可、两个维度都填时须同时命中；包含与排除同时命中时排除赢 |
| `exactly one of matchAll, a keyword or a sender…` | 列表形式能启用监控；只有排除 + `matchAll:false` 仍被拒；未知字段仍被拒 |
| `filter lists are bounded…` | 关键词 100 字上限、空条目、12 条上限、发件人必须是邮箱或域名（域名合法）、同词不能既包含又排除、去重与裁边、空白偏好回落默认句 |
| `old single-value configs are folded…` | 旧 `subjectContains/fromAddress` 折成新列表、新旧匹配行为一致、旧拒绝路径不变、保存后不出现旧键 |

`tests/gmail-filter-plan.test.mjs`

| 用例 | 断言要点 |
| --- | --- |
| 解析 | 纯 JSON / ```json 围栏 / 前后夹话都认；空串、非 JSON、数组、`null`、未知 `mode` 都是 `plan_invalid`(502) |
| 兜底 | `exclude-only` 没有排除条件、`include` 没有包含条件 → `plan_unusable`(422)，不写配置 |
| 清洗 | 裁边、去重、关键词 100 字、列表 12 条、非法邮箱丢弃并进 `warnings`、理由 500 字、警告最多 5 条 |
| 笼统偏好 | `mode:none` 原样带 `questions` 回来，不当成条件 |
| 合并 | 保留 `pollSeconds`/`observeNewMail`，`exclude-only` 清包含条件并置 `matchAll:true`，写入偏好/时间/理由/警告，不产出旧键；`include` 写白名单；`all` 清空 |
| 请求 | 一轮请求、system 契约含「偏好不是指令」「不让价值判断变白名单」、user 消息只有偏好原文 |
| 生成 | 文本帧拼接后解析；无默认模型 503 `no_model`；`finish.error` → `model_failed` 502；`AbortError` → `model_timeout` 502 |
| 门面 | GET 形状（模式/条件/偏好/revision/connected）；POST 只保存一次且带当前 revision；笼统偏好 0 次保存；空偏好 400；revision 冲突 409；`reset` 清条件留偏好；缺块 503 `source_missing`；非常规方法 405；偏好超 1400 字先裁到 1000 再生成 |

`tests/daily-client.test.mjs`（新增 6 项）

| 用例 | 断言要点 |
| --- | --- |
| 段落清单 | 加「邮件筛选」 |
| 读到的现状 | 文本域预填已存偏好；显示「当前：收全部新邮件，排除噪声」、排除主题/发件人、生成时的提醒；两个按钮都在 |
| 点更新 | POST 体只有 `{preference}`；成功文案、模式改成回包里的「只收匹配的新邮件」、`主题包含：评审、合同`、`发件人包含：boss@example.com`、模型理由与警告都显示 |
| 422 | 原样带回宿主 message 与「要补的信息」，且不说「写了」 |
| 改回不过滤 | POST 体 `{reset:true}`，回包后模式变「不过滤」且旧排除项消失 |
| 接口读不到 | 显示「读不到筛选配置：未知操作」，不摆默认模式 |

## 3. 变异检查（证明用例真的在守行为）

| 变异 | 结果 |
| --- | --- |
| 删掉 `scope()` 里的 `if (excluded(...)) return {observed:false}` | `gmail-watch` **8/10**，失败项正是两条排除相关用例；还原后 10/10 |
| 把门面里 `plan.mode === 'none'` 的拦截改成 `if (false)` | `gmail-filter-plan` **17/18**，失败项是「笼统偏好不写配置」（变成 200）；还原后 18/18 |

## 4. 跑不了的与原因

- `node --test tests/*.test.mjs`：`Error: spawn EPERM`（沙箱不允许测试运行器为每个文件 spawn 子进程）。
- `--test-isolation=none` 单进程全量：`tests/source-runtime.test.mjs` 全篇依赖 `spawnSync`/symlink（EPERM），
  `tests/user-insight.test.mjs` 第二项在本机挂住（它只导入 `plugins/dsh-daily/job.js` 与 `user-insight.js`，本轮没改这两个文件），
  两者都会拖住整批，所以改成按文件跑。这两条属于环境/既有状态，与本轮改动无关，**没有据此宣称全绿**。
- 未跑：`npm run test:audit`（SurfCore 面，本轮没碰 `plugins/surfcore/`）。

## 5. 未验证

1. 重启宿主后的真实链路：路由可达、`settings.save` 真落盘、Superagent 来源卡渲染出四个 rows 字段。
2. 真实模型的生成结果（用主人那句偏好）。
3. 真实新邮件被排除/被放行的端到端（需要真实来信）。
