# 交付

## 改动

| 位置 | 改动 |
| --- | --- |
| `plugins/dsh-evolution/src/client.js` | 面板 6 tab、删三个组件、条目页加「最近提交」 |
| `tests/evolution*.test.mjs`（3 个） | TABS 断言、标签断言、删除符号断言 |
| `plugins/dsh-daydream-badge/`（新，5 文件） | 轮次尾部白日梦徽章，读两个只读接口，四态取一 |
| `tests/daydream-badge.test.mjs`（新） | 9 例 |
| `scripts/lib/component-setup.mjs` | 登记新插件 |
| `scripts/setup.mjs` | `setup:user-plugins` 提到 `setup:components` 之前 |
| `user-plugins/_retired/daydream-badge/` | 旧实现退役（移动） |

均未提交 git（等主人明确指示）。

## 生效方式

见 `acceptance.md` 的四条命令：**停面板 → setup:user-plugins → setup:components → start**。

## 风险

- 若顺序颠倒或跳过 `setup:user-plugins`，`setup:components` 会因残留 link 中止，届时按报错原样执行前一条即可。
- 徽章依赖 `/dsh-evolution/api/daydream` 与 `/approvals` 两个同源只读接口；任一不可用则整条静默。
