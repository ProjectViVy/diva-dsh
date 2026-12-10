# 发布记录 v0.0.1

- 是否发布：否（内部插件，随 profile 的 `link:` 直接生效；不进 npm、不发版）
- 不发布原因：只改了 `dsh-daily` 的浏览器半边与其测试/文档；宿主代码、路由、契约字段一处未动

## 发布步骤

1. 无需安装、无需重建：profile `superagent-local` 以 `link:` 指向 `plugins/dsh-daily`，浏览器加载的就是这份 `client.js`。
2. 在面板里 **Ctrl+F5 硬刷新**一次（**不需要**重启宿主，也**不需要** `npm run setup:components`）。

## 发布后必做

- 需要重启的进程：**没有**。`plugins/dsh-daily/index.js`、`job.js`、`sources.js` 与 `plugins/dsh-assistant/**` 一行未改；`/dsh-assistant/api/whispers` 的形状与今天完全一致。
- 用户可见的变化：
  - `日常 › 悄悄话` 变成一句指路（页签保留、没有徽标）；
  - `VIVY工具 › 个人助手` 的总览与「了解用户」之间出现完整悄悄话块（消息流 / 依据 / 接受·忽略 / 三条规则 / 最近处理）；
  - 悄悄话的「追溯」从个人助手面板打开。
- 需要回头核对的信号：
  - 打开「日常」时，网络面板里**不该**再有 `GET /dsh-assistant/api/whispers`；
  - 打开「个人助手」时，**应该有**一次 `GET /dsh-assistant/api/whispers` 返回 200，`whispers` 是长度 22 的数组（当前真实数据）；
  - 点「接受」时 `POST /dsh-assistant/api/whispers` 带 `{action:'accept', id, idempotencyKey:'<id>@v<version>'}`；
  - 页面 console 无新报错（尤其没有 `WhisperView` / `paneBody` 相关异常）。
- 回滚：
  - `git -C plugins/dsh-daily checkout -- client.js README.md`；
  - `git checkout -- tests/daily-client.test.mjs`（**注意**：该文件同时承载 DV-UI-030/031/032 的用例，整文件回退会一起丢，回退前先确认没有别的活压在里面）；
  - `git checkout -- docs/personal-assistant-contract.md docs/personal-assistant-design.md`，`git -C plugins/dsh-assistant checkout -- README.md`；
  - 然后硬刷新页面。无宿主改动、无数据改动、无重启。

## 数据

没有任何数据迁移或清理动作：`$DSH_HOME/assistant/whispers.json`（22 条）、`whisper-ignored.json`、`config.json` 全部未被本次改动读写过。
