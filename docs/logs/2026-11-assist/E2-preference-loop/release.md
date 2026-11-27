# 使用方式与回滚

## 使用

面板「个人助手 → 内容偏好 → 兴趣主题」仍是唯一的显式兴趣入口，行为不变：填了主题就按它检索；主题为空但有效洞察存在时，按洞察原句选题（最多 3 条，兴趣优先占位）。每天定时与 Today 手动「生成简报」走同一条 Worker。

- **想少看某类内容**：在观察卡上点「不准确」= 只否掉这一条观察，下一次选题不再用它，也不会把它变成主题级排除。
- **想彻底不推荐某个主题**：编辑「兴趣主题」把该主题删掉（显式兴趣最高优先级）。这正是 E7 场景 3 的真实路径。
- **依据从哪里看**：推荐卡的 `why` 末尾是「来自你关注的主题：…」「依据对你的观察：…」「依据你的纠正「…」」；raw brief 的 `digest[].basis` 是机器形态，供 E6/E7 追溯。

## 「显式纠正」读口（前向兼容，本轮无写入方）

`$DSH_HOME/daily/user-insight.json` 可带一个可选数组（文件缺失/坏掉都当没有）：

```json
{
  "corrections": [
    { "at": "2026-11-24T20:00:00Z", "topics": ["数据平台"], "text": "我其实在做数据平台" },
    { "at": "2026-11-24T21:00:00Z", "exclude": ["招聘资讯"], "text": "以后别给我推荐招聘资讯" }
  ]
}
```

- `topics` 是要点出的主题，`exclude` 是长期排除；`at` 越新越优先，同一主题以最新一次显式表达为准（旧排除可被新点名撤销）。
- 本轮**没有任何 UI 或工具写它**（Lead 裁决：不新增纠正 UI，单开一单）。打开这个读口只为前向兼容，不读未知字段、不猜默认值。
- 长期偏好仍归 ActMem / Memory Palace / Laputa；这里不写盘、不建第二个偏好库。

## 回滚

改动全在 `plugins/dsh-daily/`，逐处还原即可（本目录 `.artifacts/assist-epic/e2-backup/` 存了改动后的副本；未提交 git）：

1. 删除 `plugins/dsh-daily/preference.js`；
2. `briefing-worker.js`：去掉 `import { projectPreferences }`，`collectSources` 的 `preferences` 参数改回 `config.topics`（`const topics = config.topics.slice(0, 3)`，web 条目不再带 `basis`），删除 `basisOf` / `withBasis`，`runBriefingWorker` 去掉 `insight` / `corrections` 入参与投影块，`digest` 的 `why` 改回 `row.why`、去掉 `basis`；
3. `user-insight.js`：删除 `readUserInsight` 导出与 `const read = home => readUserInsight(home)`（改回 `readJsonFile(path(home), empty())`）；
4. `index.js`：import 去掉 `readUserInsight`，`worker` 里删掉 `insight:` 那一行；
5. `package.json` 的 `files` 删掉 `"preference.js"`；
6. 两个测试文件不参与运行时可照留，但 `tests/daily-preference.test.mjs` 会因缺模块失败，回滚时一并删除。

回滚后跑 `node --test tests/daily-briefing-worker.test.mjs tests/daily-job.test.mjs tests/daily-sources.test.mjs tests/daily-today.test.mjs tests/daily-client.test.mjs tests/user-insight.test.mjs tests/user-insight-tool.test.mjs` 应回到 **134 / 130 / 0 / 4**。
