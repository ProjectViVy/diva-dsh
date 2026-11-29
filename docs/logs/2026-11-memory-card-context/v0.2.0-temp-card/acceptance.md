# v0.2.0 临时记忆卡 · 验收清单

前置：`npm run stop && npm start`，确认 `npm run status` 里实例 ready。

## A. 注入能落到新会话（3 分钟）

1. 在窗口 1 说一句话，等它答完（这一轮会写进 `temp.jsonl`）。
2. **立刻**开一个新会话，说一句话，把注入结果贴出来。
3. 期望看到：

```
actmem:temp
【临时记忆卡 · 其他会话最近的近况】
- HH:MM · 第 N 轮
  主人：<窗口 1 里那句>
  你：<回答的开头…结尾>
```

**判据**：出现 `actmem:temp` 且抬头是 `【临时记忆卡 · 其他会话最近的近况】`。

## B. 分层：索引区出现（需要攒够条目）

1. 在几个不同会话里各说几轮（累计超过 3 轮）。
2. 开一个新会话。

**判据**：最近 3 条是全文（`主人：` / `你：` 两行），更早的是单行索引 `- HH:MM · 588a64b4 · 第 N 轮 · 主人：…`，且总长明显短于全文。

## C. 黑洞归零（核心指标，需要观察一段时间）

重启后正常使用若干小时（至少积累 10 个 `turn/end`），然后跑：

```bash
node -e '
const fs=require("fs"),zlib=require("zlib"),path=require("path");
const home=process.env.DSH_HOME;
const coverage=new Map();
for(const l of fs.readFileSync(home+"/actmem-recap/recaps.jsonl","utf8").trim().split("\n")){
  const r=JSON.parse(l); const t=Number.isInteger(r.turn)?r.turn:0;
  if(t>(coverage.get(r.sessionId)??-1)) coverage.set(r.sessionId,t);
}
const temp=new Set();
for(const l of fs.readFileSync(home+"/actmem-recap/temp.jsonl","utf8").trim().split("\n")){
  if(!l.trim())continue; const e=JSON.parse(l); temp.add(e.sessionId+"#"+e.turn);
}
const cutoff=Date.now()-24*3600*1000;
let total=0,byRecap=0,byTemp=0,hole=0;
const base=path.join(home,"sessions");
for(const d of fs.readdirSync(base)){
  const dd=path.join(base,d); if(!fs.statSync(dd).isDirectory())continue;
  for(const s of fs.readdirSync(dd)){
    const c=path.join(dd,s,"session.v4.jsonl.zstd"); if(!fs.existsSync(c))continue;
    let raw; try{raw=zlib.zstdDecompressSync(fs.readFileSync(c)).toString("utf8").split("\n").filter(Boolean);}catch{continue}
    for(const line of raw){
      let e; try{e=JSON.parse(line);}catch{continue}
      if(e.type!=="turn/end")continue;
      const t=e.time||e.at||e.atMs||0; if(t<cutoff)continue;
      total++;
      const turn=e.data?.turn, cov=coverage.get(s);
      if(cov!==undefined&&Number.isInteger(turn)&&turn<=cov) byRecap++;
      else if(temp.has(s+"#"+turn)) byTemp++;
      else hole++;
    }
  }
}
console.log({total,byRecap,byTemp,hole});
'
```

**判据**：`hole` 里**不再出现重启之后的时间点**。重启前的残留黑洞不算失败（那批数据本来就漏了）。

## D. 主卡未被污染

```bash
node -e 'const c=require(process.env.DSH_HOME+"/memory/data/memory-card.json");console.log("records:",c.records.length)'
```

**判据**：`records` 数量变化只来自 recap 正常写入，`temp.jsonl` 的内容**不出现**在 `memory-card.json` 里。

## E. 失败路径

1. 把 `temp.jsonl` 改名（模拟账本损坏）。
2. 开新会话。

**判据**：会话正常启动，注入里没有 `actmem:temp`，日志有一条「临时记忆卡注入读取失败」。改回来后新会话能恢复（空不冻结的语义保证这一点）。

## F. 已知不验的

- **QQ 会话**：链路半残废，主人已说明后面再修。
- **跨机器**：设计上不支持。
- **一个会话内多次拿到不同内容**：设计上不允许（拿到即冻结）。
