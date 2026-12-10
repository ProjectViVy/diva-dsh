# v0.1.0 人格提案改为行级合并

- 状态：已交付（代码 + 测试 + 构建）；**未重启 3082，面板观感未验**
- 范围：`plugins/dsh-laputa` 的 `src/{revision.ts,candidates.ts,client.js}` 与其两个测试文件
- 验证：laputa **302/302**；根仓 `npm test` 2118 项、**失败 46 条与基线逐字相同**；`tsc` 干净；`npm run build` 通过
- 未验证：运行宿主里的面板渲染与真实点击；行级合并对「一个梦改写整段正文」的旧契约
- 下一步：主人重启 3082 后按 `acceptance.md` 走 A1–A4
- 回滚：`git -C plugins/dsh-laputa checkout src tests`（改动未提交）

## 改了什么

**重放的锚点从「整份文件」变成「行」**（`revision.ts`）

- 新增 `lineHunks(base, other, budget)`：把「base → other」提成若干条**替换区间** `{baseStart, baseEnd, lines}`，
  用现成的 `lineDiff` LCS 再合并相邻段算出。它自带两条拒绝：diff 被预算截断、或区间重建不回 `other`，都返回 `null`。
- 新增 `mergeLineChange(base, proposed, target, budget)`：两侧都算成区间，**只有区间真正重叠才算冲突**。
  零宽区间（纯插入）永不重叠，所以并发追加都保留；相邻不冲突。
- 删除 `replayOneLineAppend`（旧语义：整份 base 在 target 里唯一出现才重放，否则一律拒）。
- 新增 `withFinalNewline`：三个文本都按「补一个结尾换行」的行模型比较。**这是一处真 bug 的修法**——
  人格文件一旦被手改丢掉结尾换行，「追加一行」在行模型里就变成「改写最后一行」，和任何别的改动都冲突。

**批准不再只合 live、不管草稿**（`candidates.ts`）

- `syncDraft(candidate, approved)` 从「草稿必须整份等于提案 base 否则放弃」改成逐文件合并：
  草稿==base → 直接写 approved；草稿的改动已被 approved 包含 → 写 approved；否则 `mergeLineChange`，失败才记 `draftSynced:false`。
- 新增 `subsumedBy()`：判断「草稿相对 base 新增的行是否都已经在 approved 里」。没有它，落后的草稿会被**再追加一遍**同一行。
- `decide()` 把 `result.current.files` 交给 `syncDraft`，并记录 `merged`。

**「草稿是否回退」的闸门改成逐文件**（`revision.ts`）

- `assertDraftNotStale(draft, current)`：整份相等仍放行；否则逐文件比对历史 manifest，
  某个文件**逐字节等于**某个更早版本 → `persona_draft_stale`，消息写明「哪个文件、停在 rN」。
- 新增 `readManifestAt()` 只读 manifest，不读正文。
- 旧判据只认「整份恰好等于某个旧版本」，主人只要动过一个字就永久失效。

**面板显示的是「合并后会怎样」**（`candidates.ts` + `client.js`）

- `detail()` 新增私有 `plan()`：不写盘地算出批准会写什么，返回 `rebased` / `merged` / `conflict`，
  diff 从「head → 原始候选」改为「head → 合并结果」。原来拿旧 base 比新头，把追加显示成删除。
- `client.js` 新增 `mergeNote()`，把三种情况写成中文：将合并 / 会保留你的行 / 冲突且批准会被拒。
- 改掉误导文案：批准后 `draftSynced:false` 时原来提示「草稿里有未发布的人工编辑……用回滚恢复」，
  实际是草稿**落后**，而回滚恰好会删掉刚批准的句子；`DRAFT_STALE` 也不再只说「请回滚」。

**内容去重**（`candidates.ts`）

- `stage()` 新增 `pendingDuplicate()`：`files` 与 `baseFiles` 逐字节相同、且仍未决定的候选直接复用。
  同一句话换个 requestId 进来不再产生第二条（原来只有做梦侧在判定时挡一次）。

## 影响面

- **数据**：批准现在会写草稿（合并），这是行为变化——以前草稿会落后。跨文件的人工编辑仍受保护。
- **接口**：`detail()` 的 `rebased` 从布尔变成文件名数组，新增 `merged` / `conflict`；`Decision` 增加 `merged`。
  `detail()` 是面板内部接口，无其它消费方。
- **不变式保留**：提案没碰的文件若在草稿被改过 → 仍然拒绝（`persona_file_changed`）；同改一行仍然拒绝；retention / 回滚语义未动。
- **重启要求**：`lib/` 已重建（被 gitignore），宿主需重启才加载新代码。

## 未验证

- **没有在运行宿主里点过面板**；`client.js` 的改动要重启 3082 才可见，重启不在会话内做（会杀掉会话）。
  真实副本上验证的是引擎行为（V1/V4/V5），不是面板观感。
- 行级合并对「一个梦把整段正文重写」的旧契约没有专门测；旧契约已退役，当前提示词只追加一行。
- 合并复杂度未做性能测量：`lineDiff` 有 64k 单元格上限，合并本身是线性扫描；人格文件 1–2 KB，不构成风险。
- 现场那份真实状态**没动过**：`.artifacts/dsh-home/laputa` 仍是 r4 + 草稿停在 r2（这是它现在的真实形态，重启后第一次点「发布草稿」会被正确拒绝）。
