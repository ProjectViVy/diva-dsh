# v0.12.0 今日卡：智能体相关新闻（12 张，带 genui nodes）

## 一句话

主人要「今天（2026-11-18）的今日卡写智能体相关的新闻，自己去搜罗，做成卡片」。本轮
联网检索、筛出 12 条，按 v0.10.0 的 nodes 契约写成 12 张图文卡，写进
`.artifacts/dsh-home/today/2026-11-18.json`。**没有改任何插件代码**：宿主 route、
客户端渲染器、测试文件全都没动。

主人原话（2026-11-18 09:08）：**「今天（2026-11-18）的今日卡要写智能体相关的新闻，自己去搜罗，做成卡片。」**

## 方案与依据（多·快·好·省）

**最简方案**：只写数据文件。今日卡契约（v0.10.0）已经支持 `nodes`，右栏 `renderSpec`
已经能画 12 种要用的节点；这次的内容是「新闻条目」，形状正好落在 badge/keyvalue/list/
callout/stat/chart/steps 上。零代码改动 = 零回归面。

**备选**：为新闻卡新增一个「新闻」节点类型或一个专门的渲染模板。收益只是少写几个
`list`，代价是要动宿主 + 客户端 + 测试，而且下一次新闻形状变了还得再改。不值得。

**依据**：① 上一轮 11 卡已经是同一条路径（人工写文件）验证过的；② 本轮真正要解决的
是「搜得到、筛得准、写得清」，不是渲染；③ 内容侧的错误（日期、口径、夸大）靠代码
拦不住，只能靠写作纪律。

## 内容纪律（本轮实际执行的）

- **联网检索，一手优先**：每条尽量落在一手公告（Microsoft Source、Anthropic/NVIDIA、
  Hugging Face、AWS、GitHub Releases）或可核对的媒体报道上；二手口径单独标注。
- **不把线索写成结论**：Perplexity 那条明确写「官方没给数」；国内四连发里 U2-Flash-1118
  写「未披露具体指标」；Hugging Face 的份额数字标注「出自第三方分析，不是官方口径」。
- **数字照抄**：64.5% / 36.0% / 52.7% / 11.8%、27,280 次运行、83B token、$6,424 /
  $9,296 / $2,122、$8/$40/$0.40、16 个代理、36,411 次请求、487 条冒充消息、约 7%、
  66 起/57 起/66 天/12 起、44 小时/约 10 个账户/跨 5 个平台/$700–1,500、224B/12B/64B
  Engram、2.4 万亿、1M 上下文、0.5 元/2 元/0.02 元、150 tps、1/20 与 1/13、
  26.8% → 71.7%、46 / 65、40 分钟、3–4 小时、100+ 设计伙伴、$78/$64.4B/$1.4T 等。
- **卡里不写日期**（契约要求）：全树扫过 `YYYY-MM-DD`、`M月D日`、`YYYY年`、`Q1–Q4`，
  命中 0。日期只在右栏分区头（「11 月 18 日」）出现。
- **不编图片**：没有外链图片、没有 data URI 占位；需要对比的地方用 chart/table 画。
- **安全类条目标注边界**：三条外部披露（Barracuda / Gemini 评测 / 事故账本）统一带
  「需自查」角标，并用错色调 callout 明写「本文不构成结论、没有在本机复现」。

## 12 张卡

| # | 标题 | 主导节点 | 口径 |
| --- | --- | --- | --- |
| 1 | 微软把代理放进组织结构里 | keyvalue + list + callout | Ignite 一手公告 |
| 2 | GPT-6.2 Astra / Sol：降价比跑分更实 | table + keyvalue + callout | OpenAI 一手 + AA 第三方 |
| 3 | Gemini Tasks 免费，能替你打电话和付钱 | keyvalue + list + callout | Google 一手 + 媒体 |
| 4 | Perplexity：16 个代理互相挑错 | grid/stat + list + callout | 报道口径，无基准 |
| 5 | 腾讯开源 LoopForge：给编码代理加审批门 | keyvalue + steps + callout | 官方博客 + 仓库 |
| 6 | 64.5% 的推理钱花在没通过的那次 | stat + chart + keyvalue + callout | 第三方评测（含自家产品） |
| 7 | 代理越界的三种形状 | list + callout（error 调） | 多个一手披露，未复现 |
| 8 | Hugging Face 把路由交给 OpenRouter | keyvalue + callout | 官方 + 第三方份额分开标 |
| 9 | AWS：把既有工作流交给代理调用 | list + callout | AWS 一手 + Builder 文 |
| 10 | 国内四连发：都在往 agent 上靠 | list + callout | 各家公告，尺子不同 |
| 11 | 代理进店与付钱：三条腿同时落地 | list + callout | Poppy/Wallet/Muse 三手 |
| 12 | 深圳 APEC 新闻中心：智能体进了采编 | stat + list + callout | 官媒 + 外交部回应 |

节点分布（宿主真实解析后）：badge 20、keyvalue 6、list 8、callout 12、stat 4、
grid 1、steps 1、chart 1（3 根条）、table 1、divider 12、card 12、text 12。

## 改了什么

- **数据**：`.artifacts/dsh-home/today/2026-11-18.json`（新建，21.5 KB）。
- **代码**：无。`plugins/dsh-daily/index.js`、`client.js`、`tests/daily-*.test.mjs`
  一个字没改。
- **证据**：`.artifacts/dsh-daily-check/20261118-today-agents/`（截图、报告、两个截图脚本）。
- **本文四件套**：`docs/logs/2026-11-daily/v0.12.0-today-agents-news/`。

## 交付前实测

见 `verification.md`。摘要：宿主真实路由 200 / 12 卡 / 0 处日期；客户端真实清洗
12/12 保留、节点全数画出；真 Chrome 隔离实例（3083，独立 DSH_HOME）12 张卡全渲染、
表格与图表在 435px 宽右栏内不横向溢出、console error 0。
