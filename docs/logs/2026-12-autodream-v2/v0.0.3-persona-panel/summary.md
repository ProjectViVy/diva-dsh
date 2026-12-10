# 人格面板打磨：人格进化提案变成能读的一页

承接 `v0.0.2-approval-ui` 的诊断（主人「先做你建议做的吧」）。人格提案现在只在人格面板审批，所以这一页必须自己站得住。

## 改了什么

**数据（Laputa 侧，约 20 行）**

| 字段 | 来源 | 用途 |
| --- | --- | --- |
| `createdAt` | `stage()` 打时间戳，进候选 JSON | 列表排序 + 「多久前提的」；旧候选没有这个字段，显示「时间未知」 |
| `quote` | 做梦链路随 stage 传入（`CandidateInput.quote`，≤4000 字符） | 批准时最该看的那句原话；旧候选没有就不显示 |
| `changedFiles` | `status()` 现算（六个文件逐字比较） | 列表与详情直接写文件名，不再显示 `personaId` |

`dream.mjs` 两处跟着改：stage body 带 `quote`；`requestId` 的哈希里含 quote（引用变了就是另一条候选）；`summary` 去掉「人格：RELATIONSHIP · 」前缀（标题已经写了字段，一行里出现过两次「人格」）。

**界面（Laputa `PersonaCandidates`）**

- 列表行：`RELATIONSHIP.MD` · 一句理由 · 时间 · 状态 chip。选中行有 `.on` 高亮。
- 详情头：文件名 + `基于 r1 · 时间` + 状态 chip。
- **原话块**在理由之前：`.lp-quote`，左侧品牌色竖线，标「他说的原话」。
- 删掉三个死字段：`来源工单 undefined`、`主体 subject_…`、`提案摘要 <64 hex>`。
- 证据从 62 条裸 id 改成可折叠 + 两端缩写（`event:0e7949…c56f`），并写清「做梦时读到的原话」。
- diff 换成已有的 `.lp-diff-*` 体系：逐文件、行级配色、hunk 头、`+N -N`；顺手把「版本对比」里那段内联 diff 抽成共用的 `DiffFiles`，两处只有一个实现。
- 按钮有主次：「批准并发布」primary、「拒绝提案」danger；确认勾选仍在。
- 去掉全部内联 `style`（原来四处），只走类名与 token。

## 新增 CSS

`.lp-agenda` / `.lp-cand-row` / `.lp-cand-file` / `.lp-cand-summary` / `.lp-chips` / `.lp-chip.ok` / `.lp-chip.bad` / `.lp-quote` / `.lp-quote-label` / `.lp-pane` / `.lp-evidence` / `.lp-btn.danger` / `.lp-detail-head`，共 13 条，全部读 `--lp-*` token。

## 顺带修

渲染诊断页时抓到一处**会崩面板**的真 bug：`const changed = (detail.changedFiles ?? [])` 写在 `detail ?` 判断之前，首帧 `detail === null` 直接抛。已加可选链。

## 证据

| 图 | 内容 |
| --- | --- |
| [before-after.png](diagnosis/before-after.png) | 改前 / 改后 并排（半尺寸） |
| [before-detail.png](../v0.0.2-approval-ui/diagnosis/laputa-detail.png) | 改前：`来源工单 undefined`、摘要 64 位 digest、灰底裸文本 diff |
| [after-detail.png](diagnosis/after-detail.png) | 改后：原话块、文件级 diff 配色、主次按钮 |
| [after-list.png](diagnosis/after-list.png) | 改后：列表行改名 + 时间 + 状态 |

截图仍是「发布的组件代码 + 组件 CSS + 磁盘上那条真实候选」渲染出的静态页（活面板要登录态）。**这条候选产生于 12-04 02:05 UTC，早于 `createdAt`/`quote` 两个字段**，所以截图里的时间与原话是为展示新布局补的；真实旧候选会显示「时间未知」且没有原话块。

## 验证与回滚

见 [verification.md](verification.md)；回滚见 [release.md](release.md)。
