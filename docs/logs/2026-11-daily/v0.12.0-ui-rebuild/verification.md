# 验证 — W0+W1

## 1. 语法与单测（必跑）

```
node --check plugins/dsh-daily/client.js
  → syntax ok

node --test tests/daily-client.test.mjs
  → ℹ tests 117
    ℹ pass 113
    ℹ fail 0
    ℹ cancelled 0
    ℹ skipped 4
    ℹ duration_ms 463.5572
```

改动前基线同为 113 过 / 4 跳；`tests/daily-client.test.mjs` 一行未改，说明 74 个 `dl-*` 类名与 186 处断言未被破坏。

## 2. CSS 卫生检查

```
grep '(color|background|border-color)[^;{}]*#[0-9a-fA-F]{3,8}' over CSS 段
  → 0 处（token 行与深色块里的 `--dl-*` 声明除外）

grep 'rgb\(31 30 28|rgb\(228 96 62' 
  → 0 处（旧墨色/旧强调色 rgb 已替换）
```

## 3. 尺寸与体量

| 项 | 值 |
| --- | --- |
| CSS 常量 | 48,567 字节（W0 前 39,570） |
| `client.js` | 5,061 行（W0 前 4,881） |
| 新增 CSS 规则 | 约 60 条（按钮 4 变体、徽标 2 态、kbd/switch/sec/计数、dialog 家族、toast 家族、分段器、深色块） |
| 新增 JS | 3 个组件 + toast 队列，约 120 行 |

## 4. 视觉验证

用 `oil_ui_shoot` 对 `docs/design/diva-daily-ui/skin-preview.html` 截图：

| 文件 | 视口 | 结果 |
| --- | --- | --- |
| `preview-shots/v2/page-1440x900.png` | 1440×900 亮 | 双栏 1.5:1、暖纸层次可辨、无横向溢出 |
| `preview-shots/v2/page-900x700.png` | 900×700 亮 | 单栏堆叠，对话栏不再塌成一条，整栏可滚 |
| `preview-shots/v3-680.png` | 680×900 亮 | 分段器独占首行，台账单栏，无溢出 |
| `preview-shots/v2-dark/page-1440x900.png` | 1440×900 暗 | 无白块、赤陶 accent 生效、卡片边框可见 |
| `preview-shots/v2-dark/page-680x900.png` | 680×900 暗 | 同上，单栏正常 |

截图引擎报告：无控制台错误、无横向溢出、无加载失败图片（680 早期版本的对比度告警已随 toast 移进 `.dl` 修复）。

## 5. 对比度抽检（设计值）

| 组合 | 比值 | 用途 |
| --- | --- | --- |
| `--dl-ink #141413` on `--dl-paper #faf9f5` | ≈ 16:1 | 标题/正文 |
| `--dl-ink-2 #5e5d59` on `--dl-paper` | ≈ 6.2:1 | 次要正文 |
| `--dl-ink-3 #87867f` on `--dl-paper` | ≈ 3.7:1 | 仅 caption/装饰，不用于正文 |

## 6. 未做的验证

- 未在真实宿主（`http://127.0.0.1:3082`）里硬刷新后目视对照；未开 DevTools 看层叠冲突。
- 未跑 `npm test` 全量（W0/W1 只动 CSS 与新增未接线组件，全量放到 W9 收尾）。

## 7. W2（宿主 `/days` + 48h 窗口）复核 — lead

由 `host-days` 实现、lead 复跑与读码复核：

| 项 | 结果 |
| --- | --- |
| `node --test tests/daily-today.test.mjs tests/daily-sources.test.mjs` | tests 41 / pass 41 / fail 0 |
| 三个文件合跑（client + today + sources） | tests 158 / pass 154 / fail 0 / skipped 4 |
| 路由读码 | `index.js:469-474`：`month` 不过 `MONTH` 即 400；守卫（`allowedHost`/`sameOrigin`/connection/`DSH_HOME` 503/异常 500）全部沿用外层 handler，无新判断；只读两个目录，不落盘 |
| `listDays` 读码 | `index.js:327-357`：`today/` 与 `daily/` 取并集、按 `YYYY-MM` 前缀过滤，复用 `readCards`/`readBrief`，只出 `{date,cards,attention,digest,brief,warn}`，正文不出去 |
| 真实数据 | 2026-11 实调得 6 天（11-15 卡 4、11-16 卡 11、11-23 att 3、11-24 att 3、11-25 att 11 + digest 6、11-26 att 5），与直读文件逐日一致；`config/state/user-insight/digest-state` 未被误算 |
| 写范围 | 只动 `index.js`、`sources.js`、两个测试文件；`client.js` 未被碰（本轮 lead 只做措辞修订） |

顺带修掉三处不一致（24h 措辞残留）：

- `client.js:2852` 的 schedules 页签 `hint` → `48 小时内到期`
- `plugins/dsh-daily/README.md:58` → `active 且 48 小时内到期`
- `tests/daily-sources.test.mjs:150` 用例标题里的「24 小时」→「48 小时」

仍待收尾：**宿主要重启一次 `/days` 才真的存在**（3082 上跑的还是旧代码，现在真打会 404）；前端尚未调用它（W7 月历消费）。
