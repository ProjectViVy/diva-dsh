# 验证

## 跑过的

| 命令 | 结果 |
| --- | --- |
| `node --check`（`persist/domain`、`persist/items`、`persist/tool`、`persist/index`、`dsh-assistant/index`、`dsh-daily/client`） | 6 个文件全 0 |
| `node tests/assistant-persist.test.mjs` | **10 / 10 pass** |
| `node tests/daily-client.test.mjs` | **103 项 / 99 pass / 4 skip / 0 fail**（生活三例替换旧占位一例） |
| `node tests/assistant-contract.test.mjs` | **30 / 30 pass**（`/state` 加 `persists` 后未破契约） |
| `node tests/daily-board.test.mjs` / `daily-board-tool` / `vivy-module-standard` | 15/15、24/24、10/10（阶段一基线，本轮未动） |

`assistant-persist` 覆盖：必填与缺省、九种坏输入、生活侧可空 / 工作侧不许游离、域/目标/状态过滤与排序、补丁禁用归属与状态、CAS、暂停恢复收起的幂等与终态、工具映射、路由护栏（host / 同源 / 坏 JSON / 未知路径）、`DSH_HOME` 缺失降级、`dispatch` 信封。

`daily-client` 新增三例：想法列表只放生活目标 + 「其他想法」并计数；点进想法出「持久化 / 待办」两段且持久化写「未排期」；勾掉生活待办发 `{action:'complete'}`。

## 反向验证

把 `section('persist', …)` 的 `.map(persistRow)` 去掉（把数据数组当元素传）→ **2 红**（「持久化条目在」「待办行要有勾掉」），恢复后回到 99/103。第二轮写生活页时正是这个错，被这两例当场抓住。

## 没跑

- 根全量 `npm test`：`node --test` 撞 Windows 沙箱命名管道（EPERM），按既有做法单文件直跑。
- 真机：宿主仍是旧进程（新服务与新路由要重启才注册），生活页现在会显示「没读到」——预期，不是缺陷。

## 未验证

1. `assistantPersist` 服务与 `/api/persists` 在真宿主可用（单测只覆盖假 ctx 装配）。
2. `assistant_persist` 工具出现在主会话工具表、模型按 schema 调通。
3. 生活页视觉：想法卡、持久化行的三层信息、窄栏、深色；与「关于她」切换时的观感。
4. 勾掉后的重读链路（POST 成功 → `refresh()` → 行变「已完成」）在真宿主上跑通。
5. 「其他想法」在没有任何零散条目时仍显示（计数 0 条）——是好读还是噪音，要真机看。
