# 验收 v0.6.0

> 这一版能看到两件事：面板叫 DIVA-OLV 了；数字人页多了一张 DivaVidol，点开是真界面。

## 你可以自己确认

1. **名字**：窗口标题、左上角 wordmark、设置里都写 DIVA-OLV。
2. **数字人页两张卡**：数字人（Live2D 舞台）、DivaVidol（聊天应用）。
3. **点 DivaVidol**：弹出独立窗口，先提示「正在启动，首次要编译一会儿」，约 20 秒后出现 LobeVidol 界面：左边角色列表、默认角色「莉莉娅」、底部输入框。
4. **分开的窗口**：DivaVidol 关了不影响数字人，反过来也一样；面板「停止」分别关对应的窗口。
5. **面板退出**：两个应用进程都会跟着退出。

## 怎么跑

普通终端（非提权、`%APPDATA%` 可写）：

```
cd .workspace/pens
npm install
npm start
```

DivaVidol 的依赖要单独装一次（已在本机装好，换机器才需要）：

```
cd apps/diva-vidol
npm install --legacy-peer-deps
```

依赖约 1.5 GB、本机公网慢时接近一小时；不装也能开面板，点 DivaVidol 会明确告诉你「还没装依赖」。

## 聊天要 Key

DivaVidol 的界面不需要 Key 就能开；真聊天要配一个模型供应商的 Key（应用内设置，或
`DEEPSEEK_API_KEY` / `OPENAI_API_KEY` 等环境变量）。这一版没有替你配任何 Key。

## 不承诺的事

- 面板里还没有 agent 控制入口：不能「让她说一句」，不能唤醒，不能改角色。
- DivaVidol 现在跑的是开发服务器（`next dev`），不是生产构建；所以启动 20 秒左右。
- 打包（`npm run package:win`）没跑过，DivaVidol 进不进发行包还没定。
- 上游品牌仍留在 DivaVidol 界面里（左上角 LobeVidol、角色是「莉莉娅」），只有入口、窗口标题和目录叫 DivaVidol。要不要把里面也改掉，等你决定。
