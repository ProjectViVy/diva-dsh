# 验证 — v0.13.0 日常板块全量切换

> 本文件分两部分：**已验完的**（离线、可重复跑，`static/` 下有原始输出）与**待验的**（真机 / 真请求）。
> 待验部分先写好期望再跑——空结果不算过；跑不到就写「未验证」并说明缺什么。

## 一、静态验证（S11 Task 1，只读跑，未重启宿主）

原始输出：`.artifacts/sdd/daily-full-switch/S11/static/*.out`。**数字为两轮复审修复之后的现值**（测试 188 → 191）。

| # | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 1 | `node --check plugins/dsh-daily/client.js` | 0 | 语法通过 |
| 2 | `node docs/design/diva-daily-ui/scope-css.mjs --check` | 0 | 385 条规则，55639 字节，容器断点 960→760 / 639→480，client.js 内联一致 |
| 3 | `node docs/design/diva-daily-ui/preview.mjs --check` | 0 | 3 个页面都与 client.js 一致（CSS 105220 字节） |
| 4 | `node --test tests/daily-client.test.mjs` | 0 | **191 / 191 / 0 / 0**（skipped 0；复审两轮共加 3 条用例） |
| 5 | `node --test tests/daily-today.test.mjs` | 0 | 32 / 32 / 0 / 0 |
| 6 | `node --test tests/*.test.mjs`（114 个文件） | 1 | 1868 / 1861 / **1 红** / 6 skipped |

第 6 条唯一红项 `tests/memory-actmem.test.mjs:175`（`:186` 的 `backup` 为 undefined）**不是本 Epic 造成的**：
该测试文件本次未被修改（`git status` 无此项），失败链路全在 memory-actmem 的备份目录/时序，与 daily 的
CSS / 结构 / 断言无交集。按「记录不修」处理，未修未删。

### 皮肤与母版（只读重算，不看源码里有没有字）

```
inline(client.js) 55638B  sha256 19194463e3663aeaadea1085f22155ba8d54e967cfcb24c698ce7b14b13e307b
scoped.css        55638B  同上
buildSkin() 重算   55638B  同上        → 三方逐字节相等（CRLF 归一化、边缘空行削平后）
母版 daily-workbench-v1.html 210672B  sha256 28c01433ba507697d6953946429ca0fc81afac19919574a3604b7512c956c27d
                                     → 与台账一致；README 命中 1 行
```

### 死代码复查（grep，判读见 `static/09-dead-code-grep.out`）

`function Segmented` 0 处定义；`Segmented(` 只剩文档注释；`dl-app` / `dl-pane-switch` / `data-pane=` /
`AssistFrame` 只剩撤销说明与反向断言；`dl-sched-state` 0 处；`nodeProbe:` 0（client.js 里只传不写值）。

## 二、接口验证（S11 Task 3，待真机）

**前置**：Task 2 拿到真实端口（端口不固定，见过 3080/3082/48994——`npm run status` 或 `.artifacts/` 记录，
别硬编码）。`/days` 契约（`plugins/dsh-daily/index.js:471-472` + `listDays` 注释 `:325`）：

```
GET /dsh-daily/api/days?month=YYYY-MM
200 → { ok: true, month: "YYYY-MM", days: [{ date, cards, attention, digest, brief, warn }] }
```

注意类型：`days[]` 里 `cards / attention / digest / warn` 都是**数字（计数）**，`brief` 是**布尔**。
月视图只画点、不下正文；要看内容走 `/today?date=`。

| # | 请求 | 期望 | 结果 | 证据 |
| --- | --- | --- | --- | --- |
| 1 | `GET /dsh-daily/api/days?month=2026-11` | `ok:true`；`month === "2026-11"`；`days` 每项六个字段齐全且类型对（四个数字 + 一个布尔 + 字符串日期）；每个 `date` 都以 `2026-11-` 开头且真实存在（不含 31 号）；`days.length` ≤ 31 | **通过**（Lead 真机，08:0x） | 200；`days.length = 7`；`cards/attention/digest/warn` 都是 number、`brief` 都是 boolean |
| 2 | `GET /dsh-daily/api/days?month=2026-13` | HTTP **400**，body 是 `{ ok:false, message:"month 要写成 YYYY-MM" }`（`index.js:71` 的 `MONTH` 正则拦在拼目录之前）——不是 500、不是 404 | **通过**（Lead 真机） | **400** + `{"ok":false,"message":"month 要写成 YYYY-MM"}`；键名是 `message`，不是 `error`（本文原按 `failure()` 猜成 error，实机更正） |
| 3 | 月历面板 vs `days[]` | 面板画出的日子与请求返回的 `days[].date` 一一对应（有文件的日子出 pill / 脚注，没文件的日子是空白格、不写「未接入」）；数量与 `days.length` 一致；接口坏掉时退化成「历史翻阅」列表而不是空网格 | 待填 | |

失败形态提醒：`index.js` 是宿主侧、不依赖 bundle 重启，所以本项**旧 bundle 也可能已经通过**；
真出问题多半是**字段不符**（例如 `brief` 变成对象、`cards` 变成数组）而不是 404。

## 三、真机截图与并排（S11 Task 3）

| 图 | 路径 | 说明 |
| --- | --- | --- |
| 真面板 1440×900 | `docs/design/diva-daily-ui/preview-shots/full/real-1440x900.png` | 人工操作后截，非工具拍外壳 |
| 真面板 680×900 + 深色 | `preview-shots/full/real-680x900-dark.png` | 同上 |
| 母版同区域 | `preview-shots/full/mother-1440x900.png` / `mother-680x900.png` | `oil_ui_shoot` 拍静态母版 |
| 并排 | `preview-shots/full/compare-1440.png` / `compare-680.png` | 只判「结构是否同构」，不做像素比对 |

## 四、未验证（要写进 summary，不许含糊）

- **母版完整性守护的磁盘级变异从未做过**（R56）：母版与 README 在本会话写保护（EPERM），只有内存级
  「加一个空格 → 哈希必变」的证明。要真验，得在母版可写的机器上改一个字节再跑守护③。
- **`?w=600&dialog=calendar` 的真机宽度**（R49）：静态图里月历 ≈584px 落在 415→1020 的面板内，但
  `dialog.getBoundingClientRect().width` 与面板宽的比较只能在真机 `showModal()` 下量（Task 2 第 11 项）。
