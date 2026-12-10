# 验收步骤 v0.1.0 dsh-im 源码级实装

> 本轮**不需要**验收：没有注册进 profile，3082 行为不变。
> 下面这份是「真要把它装上」时的步骤，等主人确认后再做。

## 前置

- 停掉 3082（`npm run stop`）。**会话内不要执行**——启动器会杀掉本会话自身，这一步由主人做。
- 网络可用（首次需为 dsh-im 装 198 个依赖，约 126 MB）。

## 步骤

1. `npm run setup:third-party`
   - 预期：出现 `== Install dsh-im at v5.12.0` → `$ npm ci --ignore-scripts --no-audit --no-fund` → `npm run build` 输出 `channels: all 14`；随后 `== Register dsh-im` → `dsh plugin --profile superagent-local add link:…/third-party/dsh-im`；末尾 `dsh-context, genui, dsh-im registered in superagent-local.`
   - 实测：
2. `npm start`，等 `npm run status` 显示 `runtime: ready`
   - 预期：启动日志里**没有** `failed to activate every channel`，也没有 `skipping profile bundle "dsh-im"`
   - 实测：
3. 硬刷新 `http://127.0.0.1:3082`，看左栏是否出现 IM / 消息相关入口
   - 预期：出现 dsh-im 的面板入口；点进去能看到 13 个渠道的标签页
   - 实测：
4. 打开「设置」，找 dsh-im 的设置行
   - 预期：能看到渠道开关与「机器人」配置入口（此时**不应**有任何机器人已连接）
   - 实测：
5. 不做任何配置，静置 5 分钟，再 `npm run status`
   - 预期：`health` 项与安装前一致（dsh-im 不连机器人时不应新增 error 项）
   - 实测：

## 不通过时怎么反馈

- 第 1 步失败：把 `npm run setup:third-party` 的完整输出发回来（尤其 `npm ci` 与 `build` 两段）。
- 第 2 步失败：把启动日志里含 `dsh-im` 的行发回来；若是 `incompatible-version`，说明 DSH 版本变了，需要重新锚定 pin。
- 第 3/4 步失败但服务正常：这是本轮**已声明未验证**的一项——profile 的 `node_modules/@deepseek-ai` 当前是空目录，客户端注入可能解析不到。把浏览器控制台与 `status` 一起发回来。

## 注意

- dsh-im v5.12.0 的入站交出接口 `consumeInbound` **只有飞书**。装上它**不会**让 QQ 消息进编排器；QQ 依旧走 surfchannel 那条线。这一点在装上之前就要知道，别把「装了 dsh-im」误当成「QQ 通了」。
