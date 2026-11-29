# E7 · 验收对照

对应任务：task-15（E7 预演 · 场景 3）。裁决：**通过的部分已通过；真模型那一段标「未验证」，原因与复验方法都写清**。

| 要求 | 做法 | 证据 |
| --- | --- | --- |
| 交付 `scripts/daily-e7-rehearsal.mjs`：隔离实例、端口 3095、不碰 3082 | 独立 `DSH_HOME` + 独立 profile `daily-e7`；patch 里把 `webserver.port` 改 3095、`stateDir` 指到隔离 home；跑完 `taskkill /T` | `e7-daily-rehearsal.json` 的 `port:3095`；日志末尾「已关闭隔离实例（端口 3095；3082 全程未动）」 |
| 复制真实 `DSH_HOME` 必要部分（config、Google 凭据、assistant/、daily 状态），不打印 token | 复制 `.env`/`.credentials.yaml`（仅 `refs`）/`.anonymous-user-id`/`connectors/`/`daily/`/profile；**不复制** `harness/runtime.json`；脚本无任何凭据输出 | 摘要 §1；`json.steps` 里没有出现 token 字段 |
| 纠正两条路：写 dismissed + 改 `config.digest.topics` | 走真实路由 `POST /user-insight/dismiss` 与 `PUT /config` | 1a–1d 全 ✔（见 verification §3） |
| 断言 `projectPreferences` 投影丢掉 dismissed 的观察、新主题进前 3 带 basis | 直接调 `projectPreferences`，用接口回读的配置与磁盘洞察 | 1b：beforeHas=true → afterHas=false；1d：前 3 全 `kind:'interest'` |
| 真跑一次简报（真 Google、不 mock），断言 web 引用与 digest 行带 basis | 走 `POST /run {kind:'scan'|'digest'}`；2e 同时查磁盘与 `/today` | **2b–2e 未验证**：隔离实例 `MISSING_CREDENTIAL`（原因见 verification §4） |
| Today「推荐」「注意」都能投影 | 2c 读 `GET /today?date=` 的 `brief` | 注意区 7 条 ✔；推荐区 0 条（随 2b） |
| 一个来源故意失败，其余仍出结果，warning `{source,reason}` 可见，页面不空 | 隔离 home 的 `storages/schedule.json` 写坏 JSON 后重扫 | 3a–3c 全 ✔：attention 7、warning `schedule`、reason 非空 |
| 产物 `.artifacts/assist-epic/e7-daily-rehearsal.json`；失败打印原始响应；控制台摘要 | 每步写 `raw`；末尾 `== 摘要：N/M 步通过；总判定 PASS/FAIL` | 文件存在；控制台输出 12/17 |
| 修完把 `verdict` 更新成三态并写清依据 | `verdict` 由分段函数结果生成：pass / fail / **unverified** | `corrections:pass, briefing:unverified, partialFailure:pass, scheduleState:pass` |
| 失败原因可追溯（Lead 批准的第 1 条） | `briefing-worker.js` 把 `failure{code,message}` 拼进错误 | 单测「模型失败要带上 code 与 message」；真跑拿到 `MISSING_CREDENTIAL…` 原文 |
| 空结果不能冒充成功（第 2 条） | worker `complete:false` + `digest` warning + `stats`；作业层写 `lastError` | 单测两条；`digest-state` 断言 |
| `readBrief` 放行 `basis`（第 3 条） | 白名单只加 `kind/text/id`；页面 `briefOf` 同步 | 单测「readBrief：digest 行放行 basis」「briefOf：basis 与 digestStats 都留下」 |
| `web.search` 0 条定性（第 4 条） | 真宿主 `2026-11-25.json`：`digest=0`、`warnings=[]`；按契约 provider 不可用会抛错并变 warning，没有 warning → 判定 (c) 查了 0 条 | summary §4；复验方法：真宿主重跑后读 `digestStats{mail,web,topics}` |
| `node --check` / 单测 | — | 见 verification §1、§2（190/186/0/4） |
| 不碰 `plugins/dsh-assistant/**`、不碰真实 home、不提交 | 全部改动只在 `plugins/dsh-daily/`、`scripts/`、`tests/`、`docs/logs/`；`.artifacts/` 不入库 | `git status` 无暂存 |

## 仍未验证（交回 Lead 排窗口）

1. 真宿主上 `POST /dsh-daily/api/run {kind:'digest'}` 能否真出推荐（本轮的模型层失败只发生在隔离实例）。
2. 真宿主上 Today 的 digest 行是否带 `basis`（隔离实例没跑到）。
3. `web.search` 的查询词与各条数（下一轮 `digestStats` 直接给出）。
