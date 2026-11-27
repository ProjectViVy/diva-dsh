# 验收：understand_user 无损 JSON

主人原话（2026-11-25 05:1x）：「派worker查，修改这个问题。」现象：每次调用 `understand_user` 都返回
`tool "understand_user" returned invalid output: value is not lossless JSON`。

| 验收点 | 结果 | 证据 |
| --- | --- | --- |
| 定位坏字段 | 完成 | `status()` 把两种条目形状统一重建成 `{id,source,url,label,location,text}` → Gmail 条目 `location: undefined`、本地条目 `url: undefined`；宿主 `snapshotJsonValue()` 拒绝 `undefined` |
| 在构造处收口，不写通用 deep-clean | 完成 | 只写实际存在的字符串字段；缺的键不出现（`user-insight.js` `status()`） |
| 时间统一 ISO / 数字有限 / 无循环 | 无需改 | 返回结构里时间只剩 `ranAt`（毫秒数字，有限）、`error`（字符串/null）、`sources`（字符串）、`workspaces`（字符串），本来就没有 Date/NaN/循环 |
| 按工具协议序列化一遍断言不抛 | 通过（单测） | `understand_user returns a lossless payload …`：`lossless(payload) === true`，键集合恰为 `changed/observations/ok` |
| 针对具体坏字段的回归断言 | 通过（单测） | `Object.hasOwn(gmail,'location') === false`、`Object.hasOwn(desktop,'url') === false`、每个条目无 `undefined` 值；旧映射形状 `lossless === false` 作对照 |
| 测试真的能抓到这个 bug | 通过（变异） | 回退修复 → 2 条必红；恢复 → 6/6 绿 |
| 同一函数在别处的行为不变 | 完成 | `/dsh-daily/api/user-insight` 走同一条 `status()`：以前 JSON 里同样没有这两个键，现在键直接不存在，前端（`item.location || item.label`、`item.url`）行为一致；`daily-*` 与 insight 相关 36 项全绿 |
| 不重启 3082、不提交 git、不写家目录 | 保持 | 只跑 `node --test` / `npm test`；未起停任何服务；未改 settings 或观察数据 |

## 重启后请主人验的两步

1. 面板里（或让主会话）调用 `understand_user`，应返回观察列表；不再出现 `invalid output`。
2. 面板「个人助手」区域的观察条目显示与以前一致（Gmail 条目带链接、本地条目带位置）。

## 未验证

- 真宿主里的工具调用（要重启才生效；本轮没重启 3082）。
- 宿主校验器本体没 import（用的是照抄的等价规则），见 verification.md 第 5 节。
