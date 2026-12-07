# v0.1.0 把 surfcore 的渠道层搬进 dsh-surfchannel

- 状态：已交付（第一批：能力搬运，**不含接线**）
- 范围：新建 `plugins/dsh-surfchannel`（submodule）、`scripts/lib/component-setup.mjs`、`docs/heartflow/surfchannel.md`、`docs/research/surfchannel-migration.md`、`TODOLIST.md`
- 验证：新仓 `npm test` **10/10**；根仓 `component-setup` 相关 **22/22**；全量 `npm test` 1972 项 / 1920 过 / **45 失败（全部来自其他会话的 surfcore 拆除，已做受控对照证明与本批无关）**
- 未验证：接进宿主 profile 后的真实行为、B站 凭据下的真实 CLI 链路、桥接 launch token 修复后能否端到端
- 下一步：DV-FLOW-003（接线批次）
- 回滚：`git submodule deinit -f plugins/dsh-surfchannel` + 删除 `.gitmodules` 条目；上游 `plugins/surfcore` 本批**一行未动**

## 改了什么

1. **新建仓 `vivy-dsh/dsh-surfchannel`** 并挂成 submodule，把 surfcore 里真正属于「通道」的四块搬进来：
   - `tools/`（73 个文件 / 10,800 行，35 个 CLI 命令）：B站 工具链、观看历史、观看向动作、鱼群保护、额度闸门
   - `src/align/`（506 行 + 129 行新建 store 助手）：QQ ⇄ B站 身份对齐
   - `src/qq/`（1,538 行 → 暴露 37 个 MCP 工具）：QQ 访问工具
   - `src/channel/qq-paths.mjs`（105 行，新建）：桥接配置/令牌的**显式**解析
2. **状态根迁移** `$DSH_HOME/surfcore/` → `$DSH_HOME/surfchannel/`，旧根以 `LEGACY_SURFCORE_DIR` 保留只读。
3. **登记进 `componentPackages()`**，但**刻意不挂 cordis 插件**——本包现在没有 `index.js`/`cordis.patch.yml`，所以运行中的 3082 行为与搬迁前逐字节相同。
4. 设计文档从 v0.1「代码不动」升到 v0.2「能力已落地、接线未做」，并新增 `docs/research/surfchannel-migration.md` 迁移清单。

## 影响面

- **用户可见行为：无变化。** 没有新增宿主插件、没有改 profile、没有重启要求。
- **数据：** 新仓写入 `$DSH_HOME/surfchannel/`；旧根 `$DSH_HOME/surfcore/` 保持只读，未被触碰。
- **依赖方：** `componentPackages()` 多一条登记，`setup` 会认得新仓的依赖；`npm run setup:components` 未跑。
- **上游边界：** `plugins/surfcore` 本批一行未动（`git -C plugins/surfcore status` 里的改动来自其他会话的拆除工作，不属于本批）。

## 未验证

- **接进宿主 profile 后的真实行为**：`cordis.patch.yml` 与 profile 注册是刻意留白的（D12「形状未定不动运行代码」），所以「装上能不能跑」本轮**没有**答案。
- **B站 真实链路**：`feed`/`gamefeed`/`likes`/`comment-await` 需要 `credentials.json`，而该文件从未存在（旧位置同样不存在，已实测对照）。所以这 4 个命令的真实行为本轮未验，只验了它们能加载、报错位置正确。
- **桥接端到端**：桥接 PID 2746 活着但 launch token 断（`bridge.log` 每 30 秒报一次），按用户决定「只记录不动手」，所以 QQ 真实收发本轮未验。
- **根仓全量 `npm test` 的 45 个失败**：已用受控对照证明与本批无关（见下），但**它们确实存在于工作树**，属于其他会话正在进行的拆除工作，需要那一边收尾。

### 那 45 个失败的归因（受控对照，不是猜）

```
有我的改动：    tests/surfcore-runtime-transform.test.mjs  49 过 / 23 失败
回退我的改动：  tests/surfcore-runtime-transform.test.mjs  49 过 / 23 失败
```

两次逐字相同。失败全部落在 `surfcore-{runtime-transform,integration,adapter}`、
`component-{ipc,patch}`、`session-memory-bridge`——与另一个会话正在拆的
「目的 / 扩展宿主」区域重合，且**整份日志里 `surfchannel` 出现 0 次**。

## 备注

**最值得记的一条：`dsh-surfcore-adapter` 其实已经是 surfchannel 的出口实现。**
它那 616 行里，账本（一消息一文件）、三态状态机（`attempting`/`uncertain`/`sent`）、
「未知结果按远端对账、不重发」、「`definite` 证明没发出去 / `gone` 证明对方永远收不到」
——正是 `surfchannel.md` §7 要求「继承、不要重写」的东西。它缺的只是 B站**评论**出口
（现在是 `web_im/send_msg`，只能发私信；评论走 `x/v2/reply/add`）。
所以接线批次的第一件事不是新建，而是**给它改名并补一条出口**。

**最值得记的第二条：MCP 工具面没有缩水。**
注册 42 个名字，`balanced` profile 隐藏 5 个被 `qq_read`/`qq_get_context_snapshot`
取代的二手取数工具，实际暴露 **37 个，与搬迁前逐字相同**。这条已写成断言
（`tests/qq-tools.test.mjs`）——因为工具静默少一个不会报错，模型只会改用别的工具凑合，
行为悄悄变化且没有日志。
