# 验证记录 v0.0.1

> 只写事实：命令、预期、实际。

| # | 命令 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `node --test tests/skin-manager-appearance.test.mjs` | 4 项通过 | `tests 4 / pass 4 / fail 0` |
| 2 | `npm test` | 无新增失败 | `tests 1817 / pass 1810 / fail 0 / skipped 7`（改动前基线同为 1817 项） |
| 3 | `node --check plugins/dsh-skin-manager/src/client.js` | exit 0 | 无输出，exit 0 |
| 4 | 真机：`设置 → 通用设置`（1440×900，真实 Chrome） | 首行是「权限」，「外观」不在 | 首行「权限」；「外观」不存在；「字号大小 14px」仍在 → `evidence/step.png` |
| 5 | 真机：`设置 → 皮肤`（同上） | 六款皮肤完好，`diva` 为当前 | 六款全渲染，`diva` 标「当前」 → `evidence/skins.png` |
| 6 | 真机 bundle 内容核对 | 已载入新代码 | `plugins/?…dsh-skin-manager/client.js&rev=e182c00ecfb4` 内含 `priority: -1` 与遮蔽注释 |
| 7 | 真机：通用设置展开字体区域 | 字体五行照常 | 正文 14px / 代码 11px / 终端 13px，正文字体与终端字体的输入框都在 → `evidence/font-expanded.png` |

## 反向验证

把 `priority: -1` 故意改成 `0`（与上游同格同优先级，也就是遮蔽失效），然后重跑：

| 测试 | 结果 |
| --- | --- |
| `the appearance row is shadowed, not styled away` | **✖ 红**（`priority 0 does not shadow`） |
| `the real slot core picks the shadow over the shell row` | **✖ 红**（shell 行赢得单元格） |

恢复 `-1` 后 4/4 绿。说明这两条断言不是恒真的：它们真的在盯着那个数字。

槽位遮蔽语义本身没有靠注释自证——第 6 条之外的机制验证直接用 `deepseek-harness/packages/client/ui-slots/lib/index.js` 的真实 `SlotCore` 跑了一遍：同 `id` 下 `-1` 胜出、`font-size` 格不受影响、dispose 后上游那行回到 `priority 0`。

## 跑不了的验证

| 项 | 原因 | 何时补 |
| --- | --- | --- |
| 用 Playwright 脚本化点开设置 | 沙箱内 Chrome 无法创建 ProcessSingleton 的 socket 目录（`Failed to create socket directory`）；`/Applications` 与 ms-playwright 缓存的 Chromium 都试过 | 如需脚本化回归，在沙箱外或改用 `oil_ui_shoot`（本轮已用它取得真实截图） |
| `verify-skin-manager.mjs` 全量 84 断言 | 需要干净的 `PANEL_URL` 与 Playwright 可解析环境；本轮用截图 + 单测覆盖了同一件事（面板在、卡不在） | 下次做皮肤相关改动时随那次一起跑 |

## 未覆盖

上游若把 `appearance` 这一行的 `id` 或组件换掉，遮蔽会失效——`upstream still registers the row under the id this shadow covers` 会先红，但那是**测试红**，不是面板回归；面板本身仍表现为「卡不见了」，不崩。
