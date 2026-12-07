# 验收 v0.1.0（阶段 A 纯函数）

> 本批**不改变任何宿主行为**。验收的重点因此不是「功能好用」，而是两件事：
> ①四个模块的契约是否如文档所说；②确认它真的没有碰到运行中的系统。

## 前置

- **不需要重启**（没有 `index.js`、没有 patch、没改 profile）
- **不需要 `npm run setup`**（`componentPackages()` 里没有它）
- 需要 Node ≥ 22.19（本机 v26.11.0）

## 步骤

### 1. 跑纯函数测试

```sh
node --test tests/heartflow-*.test.mjs
```

期望：`tests 69 / pass 69 / fail 0`。

实测：

### 2. 跑全量回归

```sh
npm test
```

期望：`fail 0`；`tests` 应为 1888（本批新增 69 个用例分布在 4 个文件里）。

实测：

### 3. 确认宿主没被碰（本节是本批最该看的一节）

三条都要成立：

```sh
P=.artifacts/dsh-home/profiles/superagent-local      # 真实 profile 路径

# ①profile 的依赖里没有 dsh-heartflow
grep -c dsh-heartflow "$P/package.json"              # 期望 0

# ②node_modules 里没有它的链接
ls "$P/node_modules/" | grep heartflow                # 期望无输出

# ③profile 的 bundle 列表里没有它
node -e "const p=require('./$P/package.json');console.log((p.dsh?.profile?.bundles||[]).filter(b=>/heart/i.test(b)))"   # 期望 []

# ④面板仍在原端口
npm run status
```

> 注意路径：`AGENTS.md` 说 `DSH_HOME` 在 `.artifacts/dsh-home`，profile 在其下的
> `profiles/superagent-local/`，**不是** `.artifacts/dsh-home/profile/`。

实测 ①：`0`

实测 ②：无输出

实测 ③：`[]`

实测 ④：`npm run status` 正常返回，端口仍是 3082，`needs_restart: false`。

### 4. 看四个模块的契约（按重要性排）

**① `decide.mjs` 的失败语义**（最重要）

打开 `plugins/dsh-heartflow/src/flow/decide.mjs`，确认 `parseDecisionReply` 只返回两种形状：

- `{ ok: true, choice }`
- `{ ok: false, code, detail }`，`code ∈ empty / invalid-json / bad-shape / unknown-choice`

**没有第三种形态，也没有「猜测成功」的兜底。** 这是 D1「回不回由模型决定」的技术底线：
解析失败如果被兜成 `idle`，就等于代码替模型决定了「休息」。

要确认的：你是否同意「多余键一律拒绝」（模型若自己加 `reason` / `confidence` 字段，判失败）。

实测：

**② `pool.mjs` 的两条时间语义**

`isExpired`（池的 TTL，决定删不删）与 `isStale`（渲染时标不标过期）是**两个函数**。

要确认的：三分钟前的摄像头画面，你希望她看到「【眼前】桌上有杯咖啡 [已过期]（3 分钟前）」，
还是希望它干脆不出现在题面里？现在是前者。

实测：

**③ `entry.mjs` 的 `result` 三态**

`act` 必须带 `result`，`observe`/`infer` 带 `result` 直接报错。
`unknown`（发了不知道成不成）必须保留。

要确认的：这条是否就是你想要的「不把失败记成成功」。

实测：

**④ `ledger.mjs` 的去重范围**

按设计只查尾部最近 200 行（默认 64KB）。**代价**：一个很早的 id 若被重复投递，拦不住。
这个取舍在 `summary.md` 里写了理由（全量解析会让免费闸门变成有成本）。

实测：

### 5. 看 PROVENANCE.md 的三件事

打开 `plugins/dsh-heartflow/PROVENANCE.md`：

- §1 明确写「本仓没有复制任何上游源码行」——确认这与你的理解一致；
- §2.1 六行 sha256 表：这是将来 vendor 时的核对基准；
- §2.2 **LICENSE 那处更正**：旧记录说「正文逐字相同」，实测是「正文一致、行尾不同」
  （CRLF 13085 字节 vs LF 12934 字节）。这条改的是仓库里的既有说法，请确认你接受。

实测：

### 6. 确认没碰不该碰的东西

```sh
git status --short
```

应只多出这些（其余是别人留下的改动，本批**没动**）：

```
M  .gitmodules
A  plugins/dsh-heartflow
 M TODOLIST.md
 M AGENTS.md
 M docs/heartflow/README.md
 M docs/heartflow/design.md
?? tests/heartflow-{entry,ledger,pool,decide}.test.mjs
?? docs/logs/2026-12-heartflow/v0.1.0-pure-functions/
```

**不应出现**：`plugins/surfcore`（上游只读）、`deepseek-harness`、`superagent`、
`plugins/dsh-skin-manager`、`scripts/surfcore-loader.mjs`（工作区里别人的改动）。

实测：

## 通过标准

1. 步骤 1、2 全绿；
2. 步骤 3 三条全部成立 —— **只要有一条不成立，就说明本批不是「零影响」，要求回滚**；
3. 步骤 4 的四个契约你没有要改的，或已提出要改的点；
4. 步骤 5 的 LICENSE 更正你接受；
5. 步骤 6 的文件清单没有意料之外的路径。

## 不通过怎么办

```sh
git rm --cached plugins/dsh-heartflow
rm -rf plugins/dsh-heartflow
git checkout -- .gitmodules
rm tests/heartflow-*.test.mjs
rm -rf docs/logs/2026-12-heartflow/v0.1.0-pure-functions
```

远端仓 `vivy-dsh/dsh-heartflow` 单独删（`gh repo delete vivy-dsh/dsh-heartflow`）。
