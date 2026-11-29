# 验证记录：understand_user 无损 JSON

## 1. 相关测试文件

```
node --test tests/user-insight.test.mjs tests/user-insight-tool.test.mjs
ℹ tests 6   ℹ pass 6   ℹ fail 0   ℹ skipped 0

node --test tests/daily-job.test.mjs tests/daily-sources.test.mjs tests/daily-briefing-worker.test.mjs \
              tests/user-insight.test.mjs tests/user-insight-tool.test.mjs
ℹ tests 36   ℹ pass 36   ℹ fail 0   ℹ skipped 0
```

新增/加强的两条：

1. `first run waits for onboarding, observes three scoped sources …`（强化）—— 每个条目不得有 `undefined` 值的键；
   `url` 只出现在 Gmail 条目、`location` 只出现在本地条目。
2. `understand_user returns a lossless payload for gmail and local observations`（新增）—— 用真实
   `createUserInsight` + 主人文件那种条目形状（Gmail 有 `url` 无 `location`、桌面有 `location` 无 `url`），
   按 `index.js` 的同样方式组装返回值，经 `tool.execute()` 拿到载荷，再用与宿主
   `snapshotJsonValue()` 等价的 `lossless()` 断言通过；同一用例还断言**旧映射形状会判非法**，确保这条测试
   抓的就是这个 bug 而不是别的。

## 2. 变异检查（测试真的会红）

把 `status()` 临时改回旧的六键解构：

```
✖ understand_user returns a lossless payload for gmail and local observations
✖ first run waits for onboarding, observes three scoped sources and hides dismissed and disconnected items
ℹ pass 4   ℹ fail 2
```

恢复修复后 **6 / 6 通过**。

## 3. 真实数据核对（只读，未打印内容）

`.artifacts/dsh-home/daily/user-insight.json`：4 条观察 = 2 条 Gmail（`url` 有、`location` 缺）+ 2 条桌面（`location` 有、`url` 缺）。

| 载荷 | `lossless()` |
| --- | --- |
| 旧映射重放这 4 条（`{id, source, url, label, location, text}`） | **false**（坏键 `location`） |
| 修复后 `status().items` 组成的 `{ ok, changed, observations }` | **true**（每个条目 `hasUndefined=false`） |

## 4. 全量

```
npm test
ℹ tests 1577   ℹ pass 1567   ℹ fail 0   ℹ skipped 10   (exit 0)
```

- 上一轮同类全量（12 小时前，同一工作树）是 1566 / 1556 / 0 / 10；本轮 **+11 项**，其中 **+1 是本次新增的协议级用例**，
  其余 +10 来自并行任务已落在工作树里的测试（本轮没有改动其它测试文件）。
- 0 失败；没有删除或跳过任何既有用例。
- 任务书没有给固定基线（「当前基线以你实际跑到的为准」），所以 1577 / 1567 / 0 / 10 就是本轮报数。

## 5. 没做的验证

- **真面板/真工具调用**：3082 是主人在用的实例，插件代码要重启宿主才生效；本轮没有重启，也没有在真会话里重调 `understand_user`。
  重启后应能在主会话里直接调用它并拿到观察列表。
- 「工具返回后宿主校验」这一层没有在真宿主里跑（用的是等价规则 `lossless()`）：规则照 `deepseek-harness/packages/util/values/src/index.ts:72-183` 抄的
  （`undefined` / 非有限数 / `-0` / 非普通原型 / 循环 / 稀疏数组 都非法），但没有 import 上游 TS 包。
- 历史脏数据（例如某条观察 `label` 为空）在旧文件里不存在；新构造对非字符串字段一律不输出，属预防性，未造数据验证。
