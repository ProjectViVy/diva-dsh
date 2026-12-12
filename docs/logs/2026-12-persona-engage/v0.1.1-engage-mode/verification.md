# 人格按会话激活 · 验证

改动面：`plugins/dsh-laputa/{src/engagement.ts(新),src/adapter.ts,src/http.ts,src/index.ts,src/client.js,tests/}`、文档。未重启宿主。

## 命令与输出（实际）

| # | 命令 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `node node_modules/vitest/vitest.mjs run tests/engagement.spec.ts` | 新模块全绿 | **20 passed**（首轮 19/20，唯一红是我写错断言：空库 + `createdAt: 0` 早于 cutover 属「老会话」应为开；改断言后绿） |
| 2 | `node node_modules/vitest/vitest.mjs run tests/adapter.spec.ts` | 闸门两态 + refresh | **31 passed**（原 26，+5） |
| 3 | `node node_modules/vitest/vitest.mjs run tests/http.spec.ts` | 路由四种码 + 锁 + 落盘失败 | **47 passed**（原 36，+11） |
| 4 | `node node_modules/vitest/vitest.mjs run tests/config.spec.ts` | `engagement` 默认 true、可关 | **12 passed**（原 11，+1） |
| 5 | `node node_modules/vitest/vitest.mjs run` | 插件全量 | **18 files / 333 passed / 7 skipped** |
| 6 | `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit` | 类型干净 | 无输出 |
| 7 | `node node_modules/typescript/bin/tsc -p tsconfig.build.json` | 产出 lib | `lib/types/engagement.js` 存在（`lib/` 被 .gitignore 排除，宿主按 `link:` 读这里，所以必须本地构建） |
| 8 | `node --check src/client.js` | 语法干净 | 无输出 |
| 9 | 反向验证 ①：`adapter.ts` 的 `engagedOf` 改成恒真 | 闸门相关用例变红 | `adapter.spec` **3 failed**（sections 空判定、开关翻转、refresh 装/卸工具） |
| 10 | 反向验证 ②：`http.ts` 的 `hasStarted` 判定短路 | 锁定用例变红 | `http.spec` **1 failed**（409 变 200） |
| 11 | 还原两份文件后重跑 adapter+http | 恢复绿 | **78 passed** |
| 12 | `oil_ui_shoot` 静态预览 1440（idle / engaged / locked）与 460（engaged） | 挂载位置正确、无溢出、无控制台错误 | 4 张图落在 `docs/design/persona-engage/shots/`，`domHints` 均「检查通过」 |
| 13 | 预览回归 | 锁定时仍应看得出「已激活」 | 第一版 locked 只变淡、丢了品牌色；已改成 `data-engaged` 与 `data-state` 分开，重截正常 |
| 14 | `node --test tests/laputa-panel.test.mjs` | 客户端三个注册面不破 | **17/17**（新增的 `conversation.session.header.actions` 注册不影响既有断言） |
| 15 | `node --test tests/laputa-setup.test.mjs tests/vivy-tone-client.test.mjs` | profile 覆写与语气卡片不破 | **18 passed / 1 skipped** |
| 16 | `node --test tests/vivy-module-standard.test.mjs tests/ownership-boundaries.test.mjs` | 侧栏登记与域边界 | 模块标准全绿；`ownership-boundaries` **1 红**：「memory names MemPalace only…」指向 `plugins/memory/src/index.mjs`——该文件本轮未动（`plugins/memory` 子模块另有会话在改，`git status` 里 6 个文件脏），判定为**预存红 / 他人在途**，不计入本轮改动面 |
| 17 | 行尾归一 | 提交前不出现整文件空白噪音 | `src/client.js`(1154)、`tests/adapter.spec.ts`(426)、`tests/config.spec.ts`(75)、`tests/http.spec.ts`(1) 被工具写成 CRLF，已按 HEAD 归一为 LF；`git diff --stat` 从 2060/1437 降到 **649 insertions / 26 deletions** |

## 未跑

- 根仓全量 `node --test tests/*.test.mjs`：起过一次，长时间无输出（管道缓冲 + 本机已知慢），已取消；改为按影响面选跑第 14–16 行三个文件。其余根测试与本轮改动面无交集。
- 真机：宿主未重启（重启会杀掉本会话），A–F 验收待主人执行。
- 深色皮肤/真实字体度量下的观感：只做了亮色预览。

## 反向验证的做法

`Copy-Item src/adapter.ts src/adapter.ts.bak` → 用字符串替换把 `gate` 短路成恒真、把 `hasStarted(...)` 短路成 `false && …` → 跑对应 spec 记红 → `Move-Item` 还原 → 重跑记绿。没有留下临时文件。
