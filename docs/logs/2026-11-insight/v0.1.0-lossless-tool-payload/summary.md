# v0.1.0 understand_user 返回值改成无损 JSON

## 一句话

`understand_user` 每次调用都返回 `tool "understand_user" returned invalid output: value is not lossless JSON`：
原因是 `status()` 把「发件箱里本来就没有的字段」写成了 `url: undefined` / `location: undefined`。
现在按实际存在的字段构造条目（缺的键就不出现），工具的返回结构和以前语义一致、但能通过宿主的无损 JSON 校验。

主人原话（2026-11-25 05:1x）：「派worker查，修改这个问题。」

## 坏字段是哪个

`plugins/dsh-daily/user-insight.js` 的 `status()` 里：

```js
items: saved.items.filter(...).map(({ id, source, url, label, location, text }) => ({ id, source, url, label, location, text }))
```

`user-insight.json` 的条目本来就分两种形状：

- **Gmail 观察**：`{ id, source, identity, key, fingerprint, url, label, text }` —— **没有 `location`**；
- **桌面/工作区观察**：`{ id, source, identity, key, fingerprint, location, label, text }` —— **没有 `url`**。

上面那个解构把它们统一重建成固定六键，于是 Gmail 条目多出 `location: undefined`、本地条目多出 `url: undefined`。
`JSON.stringify` 会静默丢掉这些键，所以面板走 HTTP 显示一直正常；但宿主在工具返回前会用
`deepseek-harness/packages/util/values/src/index.ts` 的 `snapshotJsonValue()` 做一次**无损**校验
（`undefined`、`NaN`、`-0`、`Date`/`Map`/`Set`、循环引用、稀疏数组一律判非法），所以工具每次都失败。

主人的真实数据（`.artifacts/dsh-home/daily/user-insight.json`，只读结构、未打印内容）：4 条观察 = 2 条 Gmail（有 `url`、缺 `location`）+ 2 条桌面（有 `location`、缺 `url`）。用旧映射重放这 4 条 → 校验结果为 `false`，坏键 `location`；用修复后的 `status()` 重放 → `true`。

## 改了什么

1. `plugins/dsh-daily/user-insight.js` —— `status()` 的条目构造：

```js
const view = {}
for (const key of ['id', 'source', 'label', 'url', 'location', 'text']) {
  if (typeof item[key] === 'string') view[key] = item[key]
}
return view
```

在**构造处**收口：只写实际存在的字符串字段，缺的键根本不出现（不是先污染再 deep-clean）。
顺带对历史文件里的脏条目也免疫：非字符串字段不会被塞进返回值。

2. `plugins/dsh-daily/index.js` —— 工具 `run` 的组合句加一个兜底：

```js
return result.ok ? { ...result, observations: (await insight.status())?.items ?? [] } : result
```

`status()` 在没有 `$DSH_HOME` 时返回 `null`，原写法会在同一句里抛 `TypeError`（另一种「工具失败」）；
现在退化成空观察列表。这条不是坏字段的成因，只是同一个返回构造点的自保，行为对正常路径无影响。

3. 测试：
   - `tests/user-insight.test.mjs`：成功路径后新增断言 —— 任何条目的任何键都不得是 `undefined`；`url` 只在 Gmail 条目出现、`location` 只在本地条目出现。
   - `tests/user-insight-tool.test.mjs`：新增协议级用例 —— 用真实 `createUserInsight` + 主人文件的条目形状，按 `index.js` 同样的方式组装 `{ ok, changed, observations }`，走 `tool.execute()`，用与宿主等价的 `lossless()` 规则断言通过；并断言旧映射形状会被判非法（对照）。
   - 两个用例都做过「把修复回退→必红、恢复→必绿」的变异检查。

## 为什么不用通用 deep-clean

坏字段只有 `url` / `location` 两个，且来源明确（两种条目形状）。加一个递归剥 `undefined` 的兜底会把
「哪里产生了非法值」永久藏起来，以后任何新字段的同类 bug 都会静默通过。这里在构造点显式声明允许的键，
测试再对整体做一次无损校验 —— 兜底留在测试里，代码里不留。

## 影响面

- **同一函数还被 HTTP 路由用**（`index.js:445` 的 `/dsh-daily/api/user-insight` 状态接口）：以前 JSON 输出同样会丢掉这两个键，现在键直接不存在 —— 前端拿到的东西一模一样（`client.js` 用 `item.location || item.label`、`item.url` 按需判断）。
- 面板显示、`dismiss`、`ranAt`、`sources` 全部未变。
- 工具成功路径的返回结构（`ok`/`changed`/`observations`）未变；失败路径原样返回。
