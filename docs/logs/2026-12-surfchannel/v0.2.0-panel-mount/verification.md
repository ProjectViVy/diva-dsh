# 验证记录 · v0.2.0 panel-mount

## 1. 新仓测试

```
$ cd plugins/dsh-surfchannel && npm test
ℹ tests 42   ℹ pass 42   ℹ fail 0
```

| 组 | 数量 | 守什么 |
| --- | --- | --- |
| `qq-core` | 21 | 白名单语义、事件归一**不含判断字段**、自己/bot 消息过滤、CQ 转义、状态损坏降级 |
| `panel-api` | 11 | 四端点缺数据时 200 不 500、状态根可报、只回计数不回正文、非本机 Host 403 |
| `watch-and-align` | 8 | 观看历史去重/合并、对齐表 mapping-only |
| `qq-tools` | 2 | MCP 37 个工具逐字相同 |

## 2. 宿主激活

```
$ grep -iE 'did not activate|failed to import' <最新日志>
无激活失败
```

对比修复前：`dsh-surfchannel (dsh-surfchannel): failed to import`。

## 3. API 实测（重启后，带 Cookie 认证）

```
/overview → 200 {"ok":true,"root":".../.artifacts/dsh-home/surfchannel",...}
/watch    → 200 {"ok":true,"file":".../surfchannel/bili/watch-history.jsonl",...}
/align    → 200 {"ok":true,"links":[],"candidates":[]}
/qq       → 200 {"ok":true,"paused":false,"conversations":[],"fileExists":false,...}
```

修复前四个端点全部 **400**。

## 4. 浏览器截图

**修复前**（`panel-page.png`）：
- 选中标签「概况」对比度 **1.31:1** —— 几乎看不见
- 四张卡挤在顶部，下半屏全空

**修复后**（`panel-fixed.png`）：
- 对比度告警消失（只剩宿主自身 10px 时间戳，非本插件）
- 布局：概览卡横跨整行 + 观看历史/身份对齐两栏 + QQ 通道整行

左栏位置实测：**VIVY心核** 组内，`记忆卡片` 之下、`记忆宫殿` 之上，order 12。
分组验证（用 sidebar-core 的真实正则跑）：

```
surfchannel → VIVY心核
个人助手     → VIVY工具
技能与连接器  → VIVY工具
```

## 5. 复现

```bash
cd plugins/dsh-surfchannel && npm test
node scripts/setup-surfchannel.mjs          # 装进 profile
# 重启由主人执行：npm run stop && npm start
```

## 6. 没验的

- 真实 QQ 消息进出（SnowLuma 未启动）
- 面板在有数据时的排版
