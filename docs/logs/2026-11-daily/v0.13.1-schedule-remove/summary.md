# v0.13.1·任务安排加「删除」（与「取消」并存）

## 为什么做

v0.13.0 收口时冒出一条真问题：**取消掉的安排永远躺在任务列表里**。契约 §9 的冻结矩阵规定 `cancelled` 行不渲染任何动作——这是对的（取消=停，不该再改期），但它把「我不想再看见这条」这个需求关死了，只剩改数据文件一条路。验收时我自己造了两条测试数据，正好撞上这件事。

owner 的原话：「删除必须要有。而且你的测试数据也要去掉。不能留测试数据。所以可以做成取消和删除两个按钮。」

所以**不是加一个按钮，是把两个语义分开**：

- **取消** = 停了，但留档（追溯要能看见，`resolveDue` 的旧槽位靠版本失效）；
- **删除** = 记录不再存在。

## 做了什么

### 宿主侧（`plugins/dsh-assistant/`）

1. `scheduler/scheduler.js` 新增 `remove({id, expectedVersion?})`：**先卸底层 DSH 任务，再把记录从 `schedules.json` 里摘掉**。三条判断写死在代码里：
   - 版本不符 → `version_conflict`，**一条都不动**（CAS 不是装饰：删错不可逆）；
   - 已经不在 → `{ok:true, deleted:false}`（两个页签先后删，后一次不该看到红字；「没有可删的」和「删失败」是两件事）；
   - **底层卸不掉就不删记录** —— 否则业务记录没了、DSH 那边还在跑，就留了一条谁也管不到的定时任务。
2. `index.js`：门面 `dispatchCommand` 加 `case 'remove'`；降级门面 `unavailableScheduler` 同步加 `remove`（少了它，没 `DSH_HOME` 时页面点删除会 TypeError）。
3. `README.md`：服务表补 `remove` 一行，写清「不留档 + 幂等 + 底层卸不掉就不删」。

### 客户端（`plugins/dsh-daily/client.js`）

1. `ACTION_LABEL` 加 `remove: '删除'`。
2. **矩阵**：`scheduled` → `改期?/暂停/取消/删除`；`paused` → `恢复/取消/删除`；**`cancelled`/`succeeded`/`missed`/`unknown` → `['remove']`**（原来这里返回 `[]`，就是「点不到」的根因）；无 `id` 的行一个按钮都不摆。
3. **两步确认**：第一次点只把键变成红底「确认删除」+ `data-remove-armed`，旁边一句「删除会彻底移除；只是不想再跑，点『取消』」；第二次才发请求。打开/关闭详情、提交任何别的动作都会复位。
4. 删成功 → 关详情回列表；回包 `deleted:false` 照实写「这条安排已经不在了（可能刚被别处删掉）」，不冒充刚删。

### 数据清理

两条测试安排已从 `.artifacts/dsh-home/assistant/schedules.json` 摘掉（备份 `.artifacts/sdd/daily-full-switch/schedules-backup-2026-11-27T02-44-48-190Z.json`）：
`sch_ba7c8653da6b`（`E7 验收：核对端口示例`）、`sch_3b856fdd4677`（`[验收] v0.13.0 面板改期测试`）。`GET /dsh-assistant/api/schedules` 现在回 `{"ok":true,"items":[]}`，任务页空态「还没有任何安排」已截图。

## 做到哪

| 门 | 结果 |
| --- | --- |
| `node --check`（client / assistant index / scheduler） | 0 |
| `tests/daily-client.test.mjs` | **195 / 195 / 0 / 0**（191 → 195） |
| `tests/assistant-contract.test.mjs` | 30 / 30（+4：两个适配器各 2 条） |
| `tests/assistant-scheduler.test.mjs` | 16 / 16（+2：门面路由、降级门面） |
| `scope-css.mjs --check` | 385 条 / 55639 字节 / 内联一致（**`SKIN_CSS` 零 diff**） |
| `preview.mjs --check` | 3 页一致 / 105220 字节；母版哈希未变 |

**变异自查（两边各做一次，都是我自己跑的，不看报告）**：

- 宿主：忽略 `disarm` 失败 → 2 红；去掉 CAS 校验 → 2 红；不摘记录 → 2 红（每次跑完还原，sha 回到 `9cbe5bf987724afb`）。
- 客户端：删掉「取消/完成/错过/未知 → 删除」这一支 → **6 红**（矩阵、两步、删后回列表、失败通道、「已经不在了」、纯函数），还原后 sha 回 `21e3edaa23b5ae6f`、195 全绿。

## 未验证

- **没重启宿主**：`client.js` 与 `plugins/dsh-assistant/` 都只在宿主 boot 时生效。所以真机上的「删除」按钮与新路由**还没跑过一次**——这一条必须重启后补验，不能写成通过。
- `memory` 适配器档只有测试替身跑过，真机是 `dsh` 档。
- 深色下 `btn--danger`「确认删除」的观感没看过（v0.13.0 的深色截图里没有这个按钮）。
