# 人格按会话激活 · 验收（重启后执行）

前置：主人在**外部终端** `npm run restart`（宿主常驻进程要换新代码；本会话内重启会杀掉自己）→ 浏览器 Ctrl+F5。

## A. 默认不注入（新会话）

1. 新建会话（不点任何按钮），说一句。
2. 展开该轮的「请求提示词」节点（Chat 里的 system prompt 卡片）。
3. 通过判据：
   - 提示词里**没有**人格正文（不含「我的使命」「IDENTITY」「REDLINE」这类段落）；
   - 工具表里**没有** `laputa_init`；
   - 顶部**没有**「她正在做」；
   - 记忆仍在：记忆卡（`【记忆卡 · 你自己的记忆】`）与记忆宫殿房间目录照旧。

## B. 激活后才加载

1. 新建一个空会话（还没发过消息）。
2. 标题「寻找真心之旅」右侧应出现小按钮「和她一起」；点一下 → 按钮变品牌描边 + 圆点，顶部出现「她正在做」。
3. 说一句 → 展开「请求提示词」：
   - 提示词里**有**人格正文；
   - 工具表里**有** `laputa_init`。
4. 再点按钮应能取消（空会话仍可改，D4），取消后顶部 chip 消失；重新点上再发消息同样成立。

## C. 首轮后锁死

1. 在 B 的会话里发过一句之后，回到 hero 或会话头看按钮：应为**禁用**（变淡、点不动），`title` 说明「这个会话已经开始…」。
2. 绕过 UI 直接打接口：`POST http://127.0.0.1:3082/dsh-laputa/api/engagement`，body `{"sessionId":"<该会话>","engaged":false}`（带 `Origin` 头）→ 应得 **409** + `SESSION_STARTED`，`engagement.json` 不变。

## D. 老会话保持人格

1. 打开本次实施之前就存在的会话（例如本会话）。
2. 通过判据：按钮为禁用且**带品牌色**（说明「人格开着、不能改」），顶部 chip 在；下一轮提示词里人格正文仍在。

## E. 重启不丢

1. 记录 A/B 两个会话的开关状态。
2. `npm run restart` + Ctrl+F5。
3. 通过判据：A 仍关、B 仍开、D 仍开；`$DSH_HOME/laputa/.state/default/engagement.json` 的 `cutover` 没变。

## F. 视觉

1. 1440 宽、亮/暗皮肤各一张；460 窄屏一张（标题 + STUDIO + 按钮不许溢出，允许换行）。
2. 对照 `docs/design/persona-engage/shots/` 的静态预览：按钮贴标题右侧、chip 在头部、锁定时仍看得出「开」。

## 回滚（任一时刻）

- 只想关掉这个行为：`$DSH_HOME/profiles/superagent-local/cordis.patch.yml` 的 `- id: laputa` 加 `engagement: false` → 重启 → 所有会话恢复注入。
- 想回到出厂默认：删 `$DSH_HOME/laputa/.state/default/engagement.json` → 新会话关、老会话开。
- 代码回滚：revert 本轮提交；`lib/` 是构建产物，重新 `npm run build` 即可。
