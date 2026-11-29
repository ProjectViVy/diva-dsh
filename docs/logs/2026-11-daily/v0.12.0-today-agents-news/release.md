# 发布记录：v0.12.0 今日卡（智能体新闻）

## 交付物

| 类型 | 路径 | 是否入库 |
| --- | --- | --- |
| 今日卡数据 | `.artifacts/dsh-home/today/2026-11-18.json`（12 卡，21.5 KB） | 否（`.gitignore` 已排除 `.artifacts/`） |
| 证据 | `.artifacts/dsh-daily-check/20261118-today-agents/`（6 张截图 + report.json + 2 个脚本 + 隔离实例 home） | 否 |
| 校验脚本 | `.artifacts/dsh-home/state/superagent-local/work/today-agents-news-d75d5050c0b7/check-today.mjs` | 否（工单目录） |
| 日志四件套 | `docs/logs/2026-11-daily/v0.12.0-today-agents-news/` | 是（本轮唯一入库物） |
| 插件代码 | 无改动 | — |

## 怎么生效

不需要重启。`GET /dsh-daily/api/today?date=YYYY-MM-DD` 每次渲染都读盘、响应头
`no-store`；打开日常页 → Today 即可（若页面已开着，点右上「刷新」）。

## 依赖与环境

- 宿主与插件版本：本轮沿用 `plugins/dsh-daily` v0.10.0 的 nodes 契约
  （`MAX_NODES=40`、`MAX_NODE_DEPTH=6`、单串 ≤2000、一天 ≤50 卡、文件 ≤512 KB）。
- 渲染器：`plugins/dsh-daily/client.js` 内 vendored 的 genui 子集，本轮用到
  badge / keyvalue / list / callout / stat / grid / table / chart / steps / row /
  divider / card / text，全部在既有支持列表内（`VENDORED-genui.md`）。
- 隔离验证实例：`.artifacts/dsh-daily-check/20261118-today-agents/home`，profile
  `today-verify`，端口 3083；`node_modules` 用软链复用 `superagent-local` 的已装包。
  启停方式：
  ```
  DSH_HOME=<该 home> node --import tsx/esm apps/cli/src/bin.ts --profile today-verify --no-open
  ```
  （在 `deepseek-harness/` 目录下执行；`--no-open` 必须带，否则会拉起浏览器。）

## 回滚

删除 `.artifacts/dsh-home/today/2026-11-18.json` 即回到空态。没有代码需要回滚。

## 提交说明

本轮**只新增文档**（`docs/logs/2026-11-daily/v0.12.0-today-agents-news/`）。按
`AGENTS.md` §6「不自动提交」，未执行 git 提交；数据与证据都在 `.artifacts/` 下，本就不入库。

## 后续（留给下一轮）

1. **worker 自动产卡链路**：`patches/superagent-worker-today.patch` 的 `todayCards`
   规则已教 worker 写 `nodes`（v0.8.1），但「按天主动搜罗新闻」这条触发链没有接通——
   本轮 12 张卡是人工检索 + 人工写的。若要日常化，需要一条定时任务把「搜罗新闻 →
   写文件」交给 worker。
2. **formal 口径核对**：若要把新闻卡当长期栏目，建议给「一手 / 二手 / 未披露」定三个
   固定角标词，现在是由写作者每张卡自己选的（已官宣 / 报道口径 / 第三方评测 / 需自查）。
3. **历史混排**：`today/` 目前只有这一天，多天混排的观感未验。
