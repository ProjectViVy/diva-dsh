# 验证记录（聊天窗口末尾的记忆卡）

日期：2026-12-12 ｜ 条目：DV-MEM-014

## 1. 语法与清单

```
node --check src/cards.mjs / src/http.mjs / src/index.mjs / src/client.js  → 0
package.json 解析通过；exports['./client'] 与 dsh.client.platform = 'web' 存在
```

## 2. 测试（实跑）

| 套件 | 结果 | 覆盖 |
| --- | --- | --- |
| `tests/actmem-recap-cards.test.mjs`（新增） | **8 / 8** | 读模型追加/同编号去重/空内容拒绝、按会话读、新→旧排序、撕裂末行不吞下一条、精确轮次匹配（缺的轮次不拿别的顶替）、latest 语义、`/cards` 与 `/card` 响应、POST 405、外站 Host 403、未知路由 404、缺 session 400、无 webServer 降级、浏览器半边声明（slot、order、只读） |
| `tests/actmem-recap.test.mjs` | **25 / 25** | 增加断言：手动卡写完后 `cards.jsonl` 与卡/条目同源（编号、房间、六栏、工具行一致） |
| 相关套件合计 | **282 / 282** | actmem-recap、actmem-recap-cards、memory-card-cards、memory-plugin、mempalace-retrieval |

## 3. 画面取证

| 文件 | 视口 | 结果 |
| --- | --- | --- |
| `evidence/turn-card-light.png` | 1440 宽，亮色，整页 | 无控制台错误、无横向溢出 |
| `evidence/turn-card-dark.png` | 1440 宽，深色，整页 | 同上 |
| `evidence/turn-card-narrow.png` | 460 宽，亮色，整页 | 同上；卡片折行正常，标签列不挤掉正文 |

预览页：`docs/design/actmem-recap-card/preview.html`（`?theme=dark` 切深色），四态：折叠、展开、写入中、长条目。

## 3.1 独立视觉评审（子 Agent，盲看截图）

评审结论：**需要修**，给了 3 条必改 + 4 条顺手改。已全部处理，并按处理后截图复看：

| # | 问题 | 处理 |
| --- | --- | --- |
| 1 | 长条目被 `.arc-body` 的 340px 硬切，事实/意义/工具藏进看不见的滚动区，`overscroll-behavior:contain` 还会把卡内滚动变成陷阱 | 去掉 `max-height`/`overflow`/`overscroll-behavior`，长卡随页面滚动；预览新增第 4 例长条目验证不再断在字中间 |
| 2 | 工具行、写入中、编号/时间用 tertiary（11.5px，亮 3.32:1 / 暗 4.27:1，低于 AA） | 工具行与「写入中」改 secondary（亮 6.56 / 暗 7.08）；编号/时间仍 tertiary（元信息） |
| 3 | 「写入中」是裸行（19px），卡到达时整块 +72px，工具条与下一轮跟着跳 | 写入中也套同一张 `.arc-card` 空壳（`min-height:84px`），与折叠卡（约 90px）差 ≤10px |
| 4 | 卡头时间与工具条时间同值同右对齐，一个回合里出现两次 | 时间并进元信息：`#9rs0qa · 20:14` |
| 5 | 卡 `padding:10px 12px` 与气泡 `14px`，正下方两段文字左边缘差 2px | 改 `10px 14px` |
| 6 | 深色下卡 `#262b33` 与气泡 `#23262b` 几乎同亮度，像回答的第二段 | `body[data-ds-dark-theme]` 下品牌混色 4% → 9% |
| 7 | 展开/收起命中区约 27×18px | `margin-left:auto;padding:2px 6px;min-height:24px`；粗指针 28px |

评审也确认通过的部分：折叠/展开可分，层级顺序是「13px 主色卡 < 14.5px 回答正文 < 15px 工具条图标」；
2.3em 标签列在 760 与 460 两档都对齐；460 不挤、无横向滚动；深色其余文字全过 AA。

## 4. 未验证（必须真机）

1. **浏览器里真的加载出这张卡**：客户端模块由 profile 的 client roster 在页面加载时拉取，需要重启宿主 + Ctrl+F5。
   本轮只做到「源码 + 清单 + 静态预览」，没有任何一次真实聊天窗口里的渲染证据。
2. **`sessionId` 与轮次能对上**：实现按 ui-chat 的 `TurnSlotOwnerProps`（`turn.turn`）与 standardProps（`sessionId`）写，
   但真机上两者与插件记录的轮次是否逐轮一致，未跑过。若对不上，表现是「卡不出现」或「卡停在上一条」。
3. **写入中态的真实节奏**：写卡平均 ~9 秒，占位 2.5 秒后出现；真实观感（会不会闪、会不会长时间挂着）未看过。
4. 滚动回看时旧轮次不占位：逻辑上由「latest.turn > 本轮」挡住，未在真实长会话里滚动验证。
5. 评审只看了静态预览（没有登录 3082），宿主气泡/工具条的真实 token 可能与预览略差。
