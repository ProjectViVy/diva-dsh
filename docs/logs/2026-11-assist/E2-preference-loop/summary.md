# E2 偏好回流（DV-ASSIST-004/007）

2026-11-25 · 每日简报的「想了解」不再只吃 `config.digest.topics`：有效洞察、显式兴趣、显式纠正三路偏好经一个**只读纯函数投影**，决定这次简报看哪些主题，并把「依据哪条洞察 / 哪次纠正 / 哪个兴趣」写进卡片。

## 结论

- 显式纠正 > 显式兴趣 > 推断洞察；同一主题以最新一次显式表达为准（旧的排除可被新的点名撤销）。
- `dismiss` 是**观察级否定**：那条观察不再参与选题、也不以任何形式回到产物；它**不会**变成主题级排除 —— 主题级排除只来自显式纠正的 `exclude`。
- 没有有效洞察时，选题就是 `config.digest.topics`，查询与改动前逐字相同（不回归）。
- 洞察读不到时简报照常出卡，缺口进 `warnings`（`source: '用户洞察'`）。
- 投影不做 IO、不写盘、不碰 ActMem / Memory Palace / Laputa，也不新增第二个偏好库。

## 改动

| 文件 | 改了什么 |
| --- | --- |
| `plugins/dsh-daily/preference.js`（新） | `projectPreferences()` 纯函数投影 + `normalizeCorrections()`；零 IO、零状态。 |
| `plugins/dsh-daily/briefing-worker.js` | 选题改走投影（前 3 条）；`why` 追加确定性依据；raw 卡带 `basis`；洞察读取失败 fail-open 进 warnings。 |
| `plugins/dsh-daily/user-insight.js` | 只加导出 `readUserInsight(root)`（同一文件、同一 `empty()` 形状），`createUserInsight` 内部复用它，语义未改。 |
| `plugins/dsh-daily/index.js` | 一处装配：`worker` 传入 `insight: () => readUserInsight(home())`；未动路由与页签。 |
| `plugins/dsh-daily/package.json` | `files` 加 `preference.js`。 |
| `tests/daily-preference.test.mjs`（新） | 9 项：投影优先级、否定语义、纠正时间序、纯函数与坏输入。 |
| `tests/daily-briefing-worker.test.mjs` | +6 项：洞察选题与依据、否定观察不回产物、纠正压过兴趣、反例单源失败仍产卡、作业层写盘证据、洞察读取失败兜底。 |

## 依据引用长什么样

右栏可见的部分在 `why`（`job.js` 的 digest 白名单只有 title/summary/why/url/source，依据必须活在这里）：

- 兴趣：`与你在做的事相关 · 来自你关注的主题：Rust`
- 洞察：`与你在做的事相关 · 依据对你的观察：维护一个 DSH 插件项目`
- 纠正：`与你在做的事相关 · 依据你的纠正「我其实在做数据平台」`

机器形态在 raw brief（`$DSH_HOME/daily/<日期>.json`）的 `digest[].basis`，供 E6/E7 追溯：

```json
{ "kind": "insight", "id": "<观察 id sha256>", "source": "gmail" }
{ "kind": "correction", "at": "2026-11-24T20:00:00.000Z", "text": "我其实在做数据平台" }
{ "kind": "interest" }
```

## 未验证 / 边界

- 真宿主 3082 未重启（按约定不重启），面板观感与真实定时简报未跑。
- 真实 Google 授权与公开搜索未触发（需要主人重启后点「生成简报」，且需 lead 同意才做端到端）。
- 「显式纠正」本轮**没有生产方**：没有 UI 写 `corrections`，E7 场景 3 按 lead 裁决用 `dismiss` + 兴趣主题编辑验证。读口保留且前向兼容。
- `npm test` 全量未跑（lead 基线 1577/1567/0/10）；本轮锚点是 daily + insight 批次与变异检查。
