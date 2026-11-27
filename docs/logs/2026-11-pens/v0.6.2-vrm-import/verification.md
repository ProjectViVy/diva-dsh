# 验证记录 v0.6.2

环境：提权 shell，Electron `--no-sandbox --user-data-dir=…\.artifacts\pens-ud`；
应用由 `next dev -p 3212` 提供，页面 `http://127.0.0.1:3212/?perfprobe=1`。

## 1. 静态检查

```
npx tsc --noEmit -p tsconfig.json   → exit 0
npx eslint <改动文件>                → 无报错（src/libs 在 .eslintignore 内，跳过）
```

## 2. 端到端（`probe.log` / `report.json`）

脚本用 CDP `DOM.setFileInputFiles` 把真实文件塞进隐藏的 `<input type=file>`，
之后完全走应用的 change → store → IndexedDB → viewer 路径。

```
STEP default-character "vidol-agent-lilia"
STEP local-vrm-before 0
STEP drawer-open {"importButton":true}
STEP file-chosen "…\vidol-agent-klee\model.vrm"
STEP local-vrm-count-after-import 1
STEP drawer-shows-local true
STEP viewer-loaded "local-mwrczubn-o9z8q7"
STEP reload-still-local "local-mwrczubn-o9z8q7"
STEP done true
```

| 断言 | 结果 |
| --- | --- |
| 导入按钮存在（人物页右上角） | ✓ |
| 文件写进 `diva-local-vrm`（meta 计数 0→1） | ✓ |
| 抽屉里出现「本机导入」区块 | ✓ |
| 关抽屉后模型从 IndexedDB 加载（`loadedCharacterId` 为 `local-…`） | ✓ |
| 刷新后仍是同一个人物（没被打回默认） | ✓ |

截图：`drawer-import.png`（人物页 + 导入按钮 + 本机导入列表）、
`imported-on-stage.png`（可莉上台）、`after-reload.png`（刷新后仍在台上）。

## 3. 清理复核

```
delete diva-local-vrm: deleted
CHECK {"loaded":"vidol-agent-lilia","header":"共 7 个","hasLocalSection":false}
```

测试期间导入了 3 份（前两次调试各一份），已从 profile 删除；面板再用这个 profile 时是干净的。

## 4. 过程中的坑（写下来免得下次重踩）

- 人物选择持久化走 **localforage**（`LobeVidol` 库的 `keyvaluepairs`），不是 `localStorage`；
  一开始按 `localStorage` 断言，读到 undefined，白等两轮。
- 设置抽屉的入口是右下角 `Box` 图标（`svg.lucide-box` 的父元素），不是左上角的心形按钮；
  心形是导航菜单（舞台/设置/场景），点它不会开抽屉。
- 抽屉内容懒挂载（第一次展开才挂），所以「出现 `input[type=file]`」是它真正打开的信号。

## 未验证

- 用户本人点文件对话框选文件（CDP 注入等价于选择后的 change，但没点过系统对话框）。
- 超大模型（>100 MB）、配额不足的错误路径。
- 导入人物的触摸/换动作/跳舞/唇动。
- 打包版与普通浏览器里的持久化。

## 5. 追加：VRM 1.0 朝向（同日晚上）

修 `apps/diva-vidol/src/libs/vrmViewer/model.ts`（删掉 `rotateVRM0` 之后那次无条件的
`vrm.scene.rotation.y = Math.PI`），`tsc --noEmit` 仍 exit 0。

### 5.1 文件层面的朝向（离线解析 glb 的静止姿势）

「两眼中点 − 头」的 Z 分量：

```
汐    (VRM1)  +0.0574   → 文件里脸朝 +Z
lilia (VRM0)  −0.0214   → 文件里脸朝 −Z
klee  (VRM0)  −0.0304   → 文件里脸朝 −Z
```

`VRMUtils.rotateVRM0` 只对 `metaVersion === '0'` 生效（源码里就是 `vrm.scene.rotation.y = Math.PI`），
所以 VRM1 不该再吃那 180°。

### 5.2 运行期实测（活着的骨骼，世界坐标）

复现（修前）：导入汐 → `{"metaVersion":"1","sceneRotationY":3.1416,"facingZ":-0.0543,"facing":"-Z (away from camera)"}`。

修后：

```
CURRENT/XISHI {"character":"local-mwrq1euz-zjoiw6","metaVersion":"1","sceneRotationY":0,"facingZ":0.0537,"facing":"+Z (toward camera)"}
LILIA        {"character":"vidol-agent-lilia","metaVersion":"0","sceneRotationY":3.1416,"facingZ":0.0201,"facing":"+Z"}
```

动画没坏：汐的髋部四元数在 1.2 秒内发生变化（`[0.0208,0.0018,0.0082,0.9997]` → `[0.0191,0.0011,0.0084,0.9998]`），
说明 humanoid 重定向对 VRM1 的骨骼名（`Hips` 等）是通的。

### 5.3 走路方向（调 `navigator.walkTo(0, 1.6)`，位移 vs 视觉朝向）

```
莉莉娅  displacement=[0,2.4] cosToFacing=0.943  forward
汐      displacement=[0,2.4] cosToFacing=0.943  forward
```

### 没做的事

- 没有给每个模型加「朝向翻转」开关：根因是规范差异，全局修一次就够；
  真遇到违反规范导出的模型再单独加（会多一条状态要持久化）。
## 6. 追加：膝关节铰链轴（同日晚上）

改 `apps/diva-vidol/src/libs/emoteController/stageJointLimits.ts`、`stageLegIk.ts`，
新增 `bodyFrame.ts`；`tsc --noEmit` exit 0。

### 6.1 复现（修前）

`forceKneeDeg` 是 `StageJointLimits` 自带的联调开关（正 = 代码认定的反关节）。
用它在两种模型上强制同一角度，看膝盖往哪边弯：

```
莉莉娅 deg=0   angles=[-2.2,-2.2] clamped=0 kneeForwardZ=+0.999
莉莉娅 deg=+60 angles=[57.8,57.8] clamped=2 kneeForwardZ=-1.000   （反关节 = 朝后）
汐     deg=0   angles=[+4.6,+4.6] clamped=2 kneeForwardZ=+1.000   ← 正常屈膝被判成反关节
汐     deg=+60 angles=[64.6,64.6] clamped=2 kneeForwardZ=+1.000   ← 正角却是朝前，轴反了
汐     deg=-60 angles=[-55.4,-55.4] clamped=0 kneeForwardZ=-0.877 ← 负角朝后，与莉莉娅相反
```

### 6.2 修后

```
莉利娅 deg=0  angles=[-4.5,-7.9]  clamped=0
汐     deg=0  angles=[-4.6,-4.6]  clamped=0        （修前 +4.6 / clamped 2）
汐     deg=+60 angles=[-64.6,...] clamped=0 kneeForwardZ=+0.838（≈ 莉莉娅的屈曲方向）
```

连续采样（`kneeseries-*.log`）：

```
莉莉娅 idle  angles 每帧 ≈ [-3.2..-4.2, -7.5..-8.0] clamped=0 kneeZ≈+0.91..+0.99
莉莉娅 walk  angles 到 -54（深屈），clamped=0
汐     idle  angles ≈ [-5.8..-7.6, -10.0..-10.3] clamped=0 kneeZ≈+0.92..+0.99
汐     walk  angles 到 -54.8，clamped=0
```

两边都不再有 NaN、没有 clamped 抖动、没有 console 报错；膝盖始终朝身体前方。

### 6.3 为什么用大腿位置而不是骨骼轴

见 D-016。一句话：VRM0 与 VRM1 的骨骼静止朝向可以差 180°，任何「读某根骨骼局部轴当身体轴」的写法都只对一种规范成立；
两条大腿的世界位置与规范无关，右腿减左腿就是侧向轴，叉乘世界 up 就是前方。

### 没做的事

- 肘的限位没动，但**已实测两边一致**（`elbow-both.log`，同样用 `forceElbowDeg`）：

  ```
  莉莉娅 待机 elbowAngles=[0.1,0.1]  +60 → [−59.9,+60.1]  左肘朝前 elbowZ=+1.00、右肘朝后 −0.87
  汐     待机 elbowAngles=[2.5,2.4]  +60 → [−57.5,+62.4]  左肘朝前 +1.00、右肘朝后 −0.89
  ```

  肘的铰链轴取上臂**局部 Y**（注释里写明是按 `posturePresets` 屈肘绕 Y 的约定），这套约定在 VRM1 模型上没有翻，
  所以不改。哪天换一个从别的管线导出的模型，可以照本帖的办法（强制角 + 看前臂朝向）再量一次。
- 没有给「膝盖反了」加开关：这是规范差异，全局修一次即可。