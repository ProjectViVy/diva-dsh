# 发布说明（DV-MEM-016）

## 改动文件

| 文件 | 改什么 |
| --- | --- |
| `plugins/memory/src/client.js` | 列表工具条（关键词/排序/平台/清晰度/归档/标记/每页/重置）、时间排序与筛选纯函数、列表卡重排到首位、行结构与折叠、已入档徽章、统计补「已入档」、概览时间/平台文案与「查看全部记忆」、状态色对比度 |
| `plugins/memory/src/service.mjs` | 只改 1012–1014 行注释（列表排序改由面板负责，服务端顺序保留给 API 兼容）。**无行为变更** |
| `plugins/memory/README.md` | 「面板」一节补列表优先、排序三档、六项筛选、每页、已入档、跨筛选选择 |
| `scripts/render-panel.mjs` | 支持 `plugins/<name>`（memory 不叫 dsh-memory）、`--source <client.js>`（改前/改后同 fixture 渲染）、`tab`/`activeTab` 两种页签钩子、深色版补 `color-scheme: dark`。`HOST_TOKENS` 未动（`scripts/mempalace-audit.mjs:618-627` 校验字面值） |
| `tests/memory-plugin.test.mjs` | 翻页按钮文案 2 处；新增 6 例列表排序/筛选/空态/徽章/折叠/每页 |
| `docs/logs/2026-12-memory-panel/v0.0.1-list-filter-layout/` | 本目录（summary / verification / acceptance / release + evidence） |

## 不需要做的事

- 不需要 `npm run setup`：`plugins/memory` 以 `link:` 进 profile，客户端模块直接读源码；宿主没有构建步骤。
- 不需要改配置、迁移数据、动 profile roster。

## 上线

1. 外部终端 `npm run restart`（插件与 DSH 都是常驻进程，必须重启才载入新 `client.js`）。
2. 浏览器 `Ctrl+F5`（硬刷新，避免旧模块缓存）。
3. 按 `acceptance.md` A1–A7 走一遍。

## 回滚

- 代码：`git -C plugins/memory checkout -- src/client.js src/service.mjs README.md`（本轮未提交，工作树可直接还原；
  注意 `plugins/memory` 工作树本来就有大量行尾差异与一处 `room/entryId` 的未提交改动，回滚前先确认不要误伤）。
- 数据：**本轮没有任何数据写入/迁移**，回滚不涉及恢复卡、备份或归档。
- 渲染工具：`scripts/render-panel.mjs` 的扩展只影响 `.artifacts/` 下的临时渲染，回滚无副作用。

## 证据

`evidence/`：`before-1440.png`、`after-1440.png`、`after-1440-dark.png`、`after-460.png`、
`after-filtered.png`、`after-empty.png`、`row-zoom.png`（单行 2 倍裁切）、`before-after.png`（改前/改后并排），
每张配 `oil_ui_shoot` 的 `*-report.json`（控制台错误、横向溢出、可读性 lint）。
合成 fixture 生成脚本：`.artifacts/panel-render/make-memory-fixture.mjs`（不入库）。
