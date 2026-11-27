# 交付 — W3

## 改动文件

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-daily/client.js` | `TodayView` 重写（daybar / 四分区 / failed 卡 / 只读横幅）；新增 `FoldSec`、`readDayFold`/`writeDayFold`、`shiftDay`、`attentionNodes`/`attentionSection`/`warnNodes`/`attentionSplit`/`digestNodes`/`insightSourceLabel`；`briefSpec` 改为组合；`fetchToday` 返回 `{data,error}`；`DailyPage` 加 `date` 状态与 `ToastHost`；`scanNow` 加 toast；修 `ToastHost`/`Dialog` 的裸钩子 bug；daybar/失败/洞察样式约 20 条 |
| `tests/daily-client.test.mjs` | 4 个用例的断言按新行为更新（逐条理由见 verification.md） |
| `docs/design/diva-daily-ui/skin-preview.html` | Today 段改成新结构（daybar / 只读横幅 / 四分区），mock 数据统一到「在看 11-24」 |
| `docs/design/diva-daily-ui/preview-shots/w3c/**` 等 | 新截图 |
| `docs/design/diva-daily-ui/preview.mjs` | 子代理新增的预览刷新脚本（本轮已用它刷新两次） |
| `plugins/dsh-daily/README.md` | 子代理补齐 `/days`、四页签、token 与深色说明 |

## 生效方式

`client.js` 只改客户端 → 浏览器硬刷新（Ctrl+F5）即可；本轮**不需要重启宿主**。W2 的 `/days` 仍要等 W9 那次统一重启。

## 回滚

```
git checkout -- plugins/dsh-daily/client.js tests/daily-client.test.mjs
```

预览页与截图可重新生成（`node docs/design/diva-daily-ui/preview.mjs`），无数据迁移。

## 交接

W4 从 `WorkView`（约 `4126`）接着改：目标列表/详情、条件勾选、关联安排、最近运行、工单区「未接入」。`FoldSec`/`Dialog`/`ToastHost`/`pushToast` 都可直接复用。
