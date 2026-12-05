# 旋七终极版

双版本驾驶模拟器仓库（HTML 轻量版 + 虚幻五写实版）：

- `HTML/`：轻量网页版，版本 `1.1.1-R1`。唯一真相源是 `HTML/rx7_source.html`，构建产物是 `HTML/dist/index.html`。
- `UE5/`：虚幻五写实版，版本 `2.3.2`。核心源码是 `UE5/Source/RX7Game/RX7AutoPilot.cpp/.h`，UI 层是 `UE5/Content/RX7UI/ui.html`。

## 功能基线

- 1.1.1R1 起双版同步：更真实的护栏碰撞物理反弹与横摆冲量、HUD 与联机状态同步。
- 12-05 起双版同步：部件级车损与中文轮胎位置提示（历史版本）；**2.3.0 起按用户反馈整套车损/爆胎系统已移除**，撞击只保留物理反弹，动力/抓地/极速/跑偏永远满值，桌面交付文件夹与可执行文件仍统一为中文命名。
- UE CEF UI 已与 HTML 原版逐像素对齐：固定 `zoom=1`，不再按窗口宽度缩放。
- HTML 主打轻量；UE5 主打写实照片级。
- 双版 UI 共用科幻 HUD 皮肤（12-01 切角霓虹面板 + 12-05 全息动画层）：扫描光带、面板呼吸描边、按钮扫光、转速条流动纹、开始页故障闪烁。动画只用 transform/opacity，不额外吃 GPU。
- 性能基线：后台自学习泵降到 1 Hz、worker 预算 12 ms、UE CEF 不再重复 rAF 推进；UE 帧率上限 60 FPS。真树 HISM 增加 300 m 簇剔除后，同机由 31 FPS / GPU 99% 提升到 60 FPS / GPU 39%；内部分辨率回到 85%。Release v2.2.0 的 `RX7Game.data` 已包含这套优化。
- UE 2.2.0 补齐 HTML 手感与内容：CEF 注入七算法库/选择器/AI 面板，热键扩到 P/C/T/M/G/L/R/H/N/F/Y/B；物理桥接层把 HTML `rx7PhysicsStep()` 的 Pacejka、载荷转移、横摆阻尼接入 Chaos；`G` 键真正切换 FD3S/FC 双车型；清晨/黄昏自动亮灯、刹车尾灯加亮；漂移按 HTML 同判据留胎痕。
- UE 2.3.0 统一力学引擎手感：移除每帧对油门复利式乘衰减的旧车损代码，油门/刹车改为与 HTML `ctrl.thr/brk approach` 完全相同的速率（给油 3.2、松油 5.5、刹车 6.0、松刹车 8.0）；车损/爆胎对动力、抓地、极速、跑偏、HUD 与联机状态的影响全部清零，UE 不再是「上世纪老车」。
- UE 2.3.1 修复手动模式物理 bug：2.3.0 把平滑后的油门写回 Chaos 输入，下一帧又读回来当 target，形成反馈回路导致油门卡死。现在桥接层只读成员 `SmoothedThrottle/SmoothedBrake`，Chaos 原始玩家输入不再被写回污染。
- UE 2.3.2 根治「两套物理打架」：桥接层不再每帧从 Chaos 读回水平速度/横摆，改用自治状态 `PhysVx/PhysVy/PhysYawRate` 续算 HTML 同源模型；Chaos 只负责地面/垂直/位置积分。护栏反弹与传送后显式 `ResyncPhysicsFromChaos()` 同步状态。UE 终于与 HTML 共用同一条力学曲线，不再被 Chaos 默认轮胎阻力拖成「老车」。

## 大文件说明

GitHub 单文件上限 100 MB，因此 UE5 的 414 MB 游戏数据包 `RX7Game.data` 不作为仓库普通文件保存，改为在本仓库的 Releases 中发布：

- `RX7Game.data`：虚幻五 2.2.0 完整游戏数据（2.3.0 沿用同一数据结构，本地安装包已重打包）
- `RX7-Installer-2.2.0.exe`：虚幻五 2.2.0 图形化安装器（Release 附件用 ASCII 文件名，避免中文名被客户端改写）；2.3.0 安装器见仓库内 `UE5/Installer/UE版旋七安装程序.exe`
- 安装时把两者放在同一目录，双击安装器即可

仓库内保留 `UE5/Installer/UE版旋七安装程序.exe` 作为小体积安装器副本；桌面交付的程序一律带版本前缀：`UE版旋七驾驶.exe`、`UE版启动器.exe`、`UE版旋七安装程序.exe`、`HTML版旋七轻量版 1.1.1修订1.exe`、`HTML版旋七安装版 1.1.1修订1.exe`、`HTML版旋七安卓版.apk`、`HTML版旋七网页源码.html`。Release 附件仍用 ASCII 文件名，这是 GitHub 对中文附件改名的限制，不属于交付端命名。

## 桌面交付结构

桌面统一收进 `D:/Desktop/我的应用/软件/玄七赛车/`：

| 子目录 | 内容 |
|---|---|
| `素材/` | 工程源码、材质素材、车模素材、构建产物、桌面镜像、存档、上传仓库等资源 |
| `UE版/` | UE 安装程序、数据包、绿色版游戏体 `RX7Game/`、`Engine/`、启动器与依赖文件 |
| `HTML版/` | HTML 轻量版 exe / 安装版 / APK / 网页源码 / 服务器与训练台入口 |

## 关键路径

| 版本 | 关键文件 |
|---|---|
| HTML 真相源 | `HTML/rx7_source.html` |
| HTML 可玩页 | `HTML/dist/index.html` |
| HTML 构建脚本 | `HTML/tools/build.js` |
| UE CEF UI 生成器 | `HTML/tools/生成UI层.py` |
| UE UI | `UE5/Content/RX7UI/ui.html` |
| UE 核心源码 | `UE5/Source/RX7Game/RX7AutoPilot.cpp` |
| UE 安装器源码 | `HTML/tools/RX7安装器.py` |

## 许可证

MIT，见 `LICENSE`。
