# 发布记录 — DV-MEM-005

## 变更面

| 文件 | 改动 |
| --- | --- |
| `plugins/memory/src/card-engine.mjs` | 接受 `local` scope；B 站排除 `local`；`local` 落「最近记得的」；私聊/群/无 key 三支的隔离语义 |
| `plugins/memory/src/card-prompt.mjs` | 新增 `genericFallback`（默认 true）；无 key 时不再直接返回空串 |
| `plugins/memory/src/service.mjs` | `platformCardText` 的 key 守卫改为受 `genericFallback` 控制 |
| `plugins/dsh-actmem-recap/src/index.mjs` | `DEFAULTS.card.scope` 改为 `local`；`normalizeCardConfig` 接受 local/qq 并导出 |
| `plugins/dsh-actmem-recap/src/remember.mjs` | 头注释按新语义重写 |
| `plugins/dsh-actmem-recap/README.md` | 「scope 只能是 qq」整节重写 + 修正记录 |
| `plugins/dsh-actmem-recap/cordis.patch.yml` | scope 示例改为 local |
| `tests/memory-context-isolation.test.mjs` | +4 条 local 可见性/隔离用例 |
| `tests/memory-card-prompt.test.mjs` | +2 条回退用例 |
| `tests/actmem-recap.test.mjs` | +2 条 scope 契约用例 |

## 行为变化

1. 归队简报默认 `scope: 'local'`：**所有本机会话可见、任何外部平台不可见**
2. 没有 QQ 会话 key 的会话现在也能收到卡里的本机记录（`genericFallback`）
3. `scope: 'qq'` 仍被接受，但那时只有 QQ 会话能读回（旧行为）

## 兼容性

- 无 schema 变更、无数据迁移
- 历史记录 `scope` 值不变；新默认只影响之后写入的条目
- 旧行为可通过 `cardInjection.genericFallback: false` 部分恢复（投递侧）

## 不涉及

- 未改 DSH 上游、未改 `plugins/surfcore/` 子模块
- 未动 QQ 桥接链路（`sessions.json` 映射问题归后续大更新）
- 未提交（按仓库纪律，等主人说提交才提交）
