# 旋七终极版 · HTML 轻量版

单版本驾驶模拟器仓库。2026-12-15 起 UE 写实版已取消（手感与体量不达预期，虚幻引擎已卸载），本仓库只保留 HTML 轻量版，**全部源码公开**。

- `HTML/`：网页版，版本 `1.1.1-R1`。唯一真相源是 `HTML/rx7_source.html`，构建产物是 `HTML/dist/index.html`。

## 功能基线

- 竞速赛车手感：动力/抓地/极速永远满值，撞击只保留护栏物理反弹与横摆冲量。
- 纯函数力学核心 `HTML/src/auto-core.js`：`rx7PhysicsStep()` 的 Pacejka 轮胎 + 载荷转移 + 横摆阻尼，游戏与离线训练台共用同一份源码。
- 七套自动巡航算法 + 自动选择器 + 图形化自学习面板（P/C/T/M/L/R/H/N/F/Y/B 热键）。
- 多人联机（原版协议兼容，可 `?ws=` 覆盖中继）、后台进化训练器、内置中文 UI。
- 科幻 HUD 皮肤：切角霓虹面板 + 全息动画层（扫描光带、呼吸描边、按钮扫光、转速条流动纹、故障闪烁），动画只用 transform/opacity。
- 全中文命名与文案，桌面交付程序带 `HTML版` 前缀。

## 完全开源

HTML 版全部源码已随本仓库公开，包括：

- 真相源 `HTML/rx7_source.html` 与构建产物 `HTML/dist/index.html`
- `HTML/src/` 全部 17 个模块（物理、自动驾驶、渲染、联机、UI、算法库、训练器等）
- `HTML/tools/` 构建脚本 `build.js`、`生成UI层.py`、`sync_desktop.py`
- 桌面镜像、APK 构建配置

不再有受限于本地空间而无法展开源码的问题。

## 桌面交付结构

桌面统一收进 `D:/Desktop/我的应用/软件/玄七赛车/`：

| 子目录 | 内容 |
|---|---|
| `素材/` | 工程源码、构建产物、存档等资源 |
| `HTML版/` | HTML 轻量版 exe / 安装版 / APK / 网页源码 / 服务器与训练台入口 |

## 关键路径

| 用途 | 文件 |
|---|---|
| HTML 真相源 | `HTML/rx7_source.html` |
| HTML 可玩页 | `HTML/dist/index.html` |
| HTML 构建脚本 | `HTML/tools/build.js` |

## 许可证

MIT，见 `LICENSE`。
