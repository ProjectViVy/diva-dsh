# 发布 v0.2.0（阶段 B）

## 文件清单

### 插件仓 `vivy-dsh/dsh-heartflow`（`882b4cb`，已推送）

| 文件 | 行数 | 说明 |
| --- | --- | --- |
| `src/flow/prompt.mjs` | 174 | 题面措辞与预算；`DECISION_SYSTEM` 注释里记着「为什么不能加安慰话」 |
| `src/flow/measure.mjs` | 253 | 合法率分类、选择分布、分组统计、退化判定、阈值 |
| `scripts/measure-decision.mjs` | 298 | 真实模型测量脚本；只记元数据，不记正文 |
| `README.md` | — | 模块表 + 三条规矩更新 |

### 根仓

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-heartflow` | submodule 指针 `d326289` → `882b4cb` |
| `tests/heartflow-prompt.test.mjs` | 新增，16 例 |
| `tests/heartflow-measure.test.mjs` | 新增，24 例 |
| `docs/heartflow/measurement.md` | **新增**，测量事实正家 |
| `docs/heartflow/design.md` | §2.1 加两行实测（`maxTokens` 下限、延迟）；§7 模块清单加两个；§10 三条风险改写/新增 |
| `docs/heartflow/README.md` | 目录表加 `measurement.md`；design 状态改 v0.3 |
| `TODOLIST.md` | DV-FLOW-001 阶段 B 交付 + 下一步改阶段 C |
| `docs/logs/2026-12-heartflow/v0.2.0-decision-json/` | 本目录四件套 + `evidence/runs.json`（20,804 字节） |

## 提交拆分建议

两笔：

```sh
# 1
git add plugins/dsh-heartflow tests/heartflow-prompt.test.mjs tests/heartflow-measure.test.mjs
git commit -m "feat(heartflow): add the decision prompt, quality measurement and a real-model probe"

# 2
git add docs/heartflow/measurement.md docs/heartflow/design.md docs/heartflow/README.md TODOLIST.md \
        docs/logs/2026-12-heartflow/v0.2.0-decision-json
git commit -m "docs(heartflow): record the decision-quality measurement and its prompt finding"
```

插件仓自己的提交已推送（`882b4cb`），不需要再提交。

## 不要 stage 的东西

工作区里还有别人的活，与本批无关：

```
 m plugins/dsh-laputa
 m plugins/dsh-skin-manager
 M scripts/surfcore-loader.mjs
 M tests/surfcore-integration.test.mjs
?? docs/logs/2026-12-dsh-home-bleed/
?? docs/logs/2026-12-evolution-dream-queue/v0.0.6-test-home-isolation/
?? docs/logs/2026-12-skin-appearance-removal/
?? tests/skin-manager-appearance.test.mjs
```

## 证据文件的性质

`evidence/runs.json` **可以进仓库**，但要清楚它是什么：

- 只有元数据：`cell` / `maxTokens` / `rep` / `ok` / `code` / `httpStatus` / `stopReason` /
  `blockTypes` / `latencyMs` / `inputTokens` / `outputTokens` / `textLength` / `at`
- **没有请求正文、没有响应正文**——正文会带人格与上下文
- 密钥只记 `length` 与 `sha256` 前 12 位

想要正文做人工判读时，临时改脚本即可，**不要把带正文的结果提交**。

## 回滚

```sh
# 插件仓
cd plugins/dsh-heartflow
git revert 882b4cb    # 或 git reset --hard d326289（未推送时才可）

# 根仓
git checkout -- docs/heartflow/README.md docs/heartflow/design.md TODOLIST.md
rm docs/heartflow/measurement.md
rm tests/heartflow-prompt.test.mjs tests/heartflow-measure.test.mjs
rm -rf docs/logs/2026-12-heartflow/v0.2.0-decision-json
```

## 风险提示

1. **测量脚本会花真钱**：45 次调用约 4.8k 输出 token。默认并发 1、无重试，
   跑之前心里有数。
2. **它读 `$DSH_HOME/.credentials.yaml`**。这是本机密钥文件，脚本只按行取一个 ref，
   不打印值；但如果你把脚本复制到别处跑，注意它默认落在 `.artifacts/dsh-home`。
3. **`measurement.md` 的数字是单次快照**。别把它当成长期保证——
   换模型、换温度、改题面都要重测，文档 §6 已经把边界写清楚了。

## 版本

`0.2.0`：契约 + 题面 + 测量。语义上它是「知道了模型靠得住」，仍然**没有 `index.js`**，
所以她还是不会自己动——那是阶段 C。
