# 发布内容与回滚

## 改了哪些文件

**新增（`plugins/dsh-assistant/persist/`）**

- `domain.js`：`persist_…` 记录、策略与节奏校验、`projectPersist`。
- `items.js`：`AssistantPersist`（`list/get/upsert/pause/resume/close`）。
- `tool.js`：`assistant_persist` 工具 + 只绑主会话的绑定器。
- `index.js`：`assistantPersist` 服务、`/dsh-assistant/api/persists`、装配。

**修改**

- `plugins/dsh-assistant/index.js`：import + 注册块 + `/state` 加 `persists`。
- `plugins/dsh-daily/client.js`：`LifeView` 整段重写（想法列表 → 持久化/待办两段）、CSS 新增 `.life-row/.life-title/.life-note/.life-meta/.life-detail-head` 并把 `.life-card` 改实线。
- `docs/personal-assistant-contract.md`：§3 服务表、§5.2 PersistRecord、§8 路由与 `/state` 形状。
- `tests/daily-client.test.mjs`：生活三例替换旧的占位一例。
- **新增** `tests/assistant-persist.test.mjs`。

## 接口变化（都是新增，不破旧调用方）

| 表面 | 变化 |
| --- | --- |
| 服务 | 新增 `assistantPersist` |
| 路由 | 新增 `GET/POST /dsh-assistant/api/persists` |
| `/state` | 新增 `persists` 数组 |
| 工具 | 新增 `assistant_persist`（只对顶层用户会话注册） |
| 数据 | 新增 `$DSH_HOME/assistant/persists.json` |

## 需要重启

宿主插件代码，必须 `npm run restart`；页面改动 Ctrl+F5 即可。

## 回滚

- 代码：`git checkout -- plugins/dsh-assistant/index.js plugins/dsh-daily/client.js docs/personal-assistant-contract.md tests/daily-client.test.mjs`，并删除 `plugins/dsh-assistant/persist/` 与 `tests/assistant-persist.test.mjs`。
- 数据：`$DSH_HOME/assistant/persists.json` 可整份删除或移走——没有任何旧模块读它。
- 顺序：先回滚代码再重启；旧代码不认识 `persists` 键，`/state` 也不会带它。
- 生活页会回到旧的两段占位（`dsh-daily` 子模块里那份 `client.js` 回滚后即恢复）。
