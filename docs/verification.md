# 验收记录

## 0.6.1

- **随机提示音默认增强与实测（Web 与 Obsidian 一致，试听与正式微休触发共用同一效果）**：
  - 基线测量（0.6.0）：20 个 WAV 原始峰值 `0.2625`，原默认增益 `0.55`（输出峰值 `0.0737–0.1443` / `-22.65` 至 `-16.81 dBFS`，可听长度 `30–143 ms`）；原版 740 Hz 正弦音峰值 `0.1666`（`-15.57 dBFS`，可听长度 `159 ms`）。
  - 0.6.1 选值：`ReplayAudio.randomProfile` 采用 WAV 增益 `1.04`（`+5.53 dB`）、原版 740 Hz 增益 `0.32`（`+5.49 dB`），配合 `2+2` 节奏型 4 拍序列（偏移 `0 / 0.36 / 1.12 / 1.56 s`，拍幅 `0.92 / 1.00 / 0.96 / 1.00`，拍间净静音 >= 190 ms，带 4 ms 淡入、6 ms 淡出与共享主增益平滑淡出 `stop()` 防爆音，内置 `<= 0.92` 安全上限防削波）；固定音效维持原始单次增益 `0.55 / 0.17` 与原时长不变。
  - Chrome 159 `OfflineAudioContext` 21 音效全量渲染实测：全部 21 种音效无削波（`anyClipped: false`），实测增益提升 `+5.51` 至 `+5.54 dB`，输出峰值 `0.1394–0.3140`（`-17.12` 至 `-10.06 dBFS`，保留 >= 10 dB 余量），可听总时长 `1591–1719 ms`（最短 `ui-click5` `1591 ms`，最长 WAV `interface-close_001` `1704 ms`，原版 740 Hz `1719 ms`）。
- **回归测试通过**：
  - `npm run build`（纯 Node `node tools/build.mjs`）、`node --check dist/obsidian/main.js`、`python -m zipfile -t dist/replay-focus-clock-0.6.1.zip` 通过；`dist/obsidian/main.js` 大小 `618,575 bytes（604.1 KB）`。
  - `npm test`（`tests/core.mjs` + `tests/web-core.mjs`）通过。
  - `tests/web.ps1`（Chrome 159）通过：验证 21 固定音效单拍基线、随机模式 4 拍增强与相邻去重、静音阻断与 Toast、以及一次真实计时触发微休（实测 4 拍，可听总长 `1.628 s`，输出峰值 `0.2715` / `-11.32 dBFS`）。
  - `tests/obsidian.ps1`（隔离 Obsidian 1.8.9）通过：验证默认随机 4 拍增强试听、固定音效单拍试听、离线小🥛、布局落盘、`onunload` 保留标签页及 `saveReport` 防死循环。

部署目录为 `dist/web/clock/`，以下为 `0.6.1` 全部静态文件校验（仅 `/clock/index.html` 变更，其余 4 个资源与 `0.6.0` 字节一致）：

| 本地路径 | 公开 URL | 大小（字节） | SHA-256 |
| --- | --- | ---: | --- |
| `dist/web/clock/index.html` | `/clock/index.html`（`/clock` 与 `/clock/`） | 165602 | `7b6989d236cd5511f759b025928d1db7fa4ab7f19d795a7b851d8efef3871acb` |
| `dist/web/clock/assets/audio.js` | `/clock/assets/audio.js` | 220679 | `2705622f5ddcaca370bb0bfa3a88d39be9ceac0d8cce0c2a2acf46430e71d56a` |
| `dist/web/clock/assets/audio-license.md` | `/clock/assets/audio-license.md` | 4111 | `375c3fbe58bfa3fd6843d6e90cc38e08d766fbf83a4bda0b2428d67a6b0bc94a` |
| `dist/web/clock/assets/pet/xiaonai-idle.mp4` | `/clock/assets/pet/xiaonai-idle.mp4` | 149853 | `35a3340bf9fef72060fb822db78eaca2f600a3d2f69c77fafdfe1ed635548b93` |
| `dist/web/clock/assets/pet/xiaonai-static.jpg` | `/clock/assets/pet/xiaonai-static.jpg` | 41033 | `eb030f154845ca9d279512393a6438ef784c21731d1b46a4b787b371e81503ff` |

## 0.6.0

- **纯 Node 零 Python 构建**：`npm run build`（`node tools/build.mjs`）在纯 Node.js 22+ 环境下零外部依赖生成单文件离线 `index.html`、`dist/web/clock/`（含 `assets/pet/xiaonai-idle.mp4` 与 `assets/pet/xiaonai-static.jpg`）、瘦身版 `dist/obsidian/` 及 `dist/replay-focus-clock-0.6.0.zip`。
- **Obsidian 插件瘦身与规范检查**：
  - `dist/obsidian/main.js` 体积由 5.25 MB 降至 **614,870 bytes（600.5 KB）**，内置 21 种提示音与离线小🥛素材，严格低于 4.5 MB 上限；无 `pdfjs-dist`/`fflate`/`parse5` 依赖。
  - `dist/obsidian/styles.css` 检查确认零 `!important`、零 `clip-path`/`mask-image`、零重复属性。
  - `node --check dist/obsidian/main.js` 与 `python -m zipfile -t dist/replay-focus-clock-0.6.0.zip` 通过。
- **单元测试（`npm test`：`tests/core.mjs` + `tests/web-core.mjs`）**：
  - 通过 0.1 步进统一微休校验（移除 `integral()` hack）、暂停恢复时钟回拨保护、`account()` 超过 60 秒休眠不计入 `focusMs`、统一 21 音效池相邻去重、`ReplayNetwork.obsidian` 超时与 20 MB 上限防护、180 天历史数据裁剪（保留旧长期计划）、模块化自由布局 5 模块/3 预设/增删/尺寸/拖拽与键盘排序、小🥛全状态气泡判定、长休 15 秒干扰边界、三档纯净度与 URI 编码。
- **本地隔离 Chrome 159 浏览器回归（`tests/web.ps1`）**：
  - 模拟时间与隔离配置下通过：损坏 `localStorage` 自动备份至 `.corrupted.<ts>` 后重置、空闲与暂停 `tickMode=idle` 停转 200ms 轮询、多标签页 `storage` 同步、静音试听 Toast、21 个真实解码波形音效。
  - 通过模块化布局「自定义布局」开关、3 预设切换、移除/重新加入模块、`S / M / L` 缩放、键盘 `↑/↓` 与拖拽排序、跨刷新持久化，以及运行态 Zen 收起非核心模块。
  - 通过小🥛默认 `xiaonai-idle.mp4` 加载、`mix-blend-mode: multiply` 纸感融合、视频出错自动回退 `xiaonai-static.jpg`、专注呼吸/休眠气泡/完成鼓励气泡、上传透明 PNG 自动切换 `normal` 混合且跨刷新持久、以及一键恢复默认小🥛。
  - 通过悬浮窗「小🥛举牌」双轨实测：Document Picture-in-Picture 举牌倒计时与悬停交互控制，以及屏蔽 Document PiP 后自动降级 Canvas 实时合成 `captureStream()` → 标准 Video PiP；移动端 390px 触屏降级页内举牌浮窗。
  - 通过中文日报 PDF、复制 Markdown、`obsidian://daily` URI 及超长 URI（> 4000 字符）自动降级复制 Markdown 并弹 Toast 引导粘贴。
  - 人工核查 1280px 桌面、768px 平板、390px 移动及举牌 PiP 截图，无横向溢出、无双图重叠、无白底硬块。移动端验证范围为桌面触屏模拟，无 iOS/Android 真机结果。
- **隔离 Obsidian 1.8.9 回归（`tests/obsidian.ps1`）**：
  - 在隔离笔记库中安装 `replay-focus-clock-0.6.0.zip`，确认清单名称 `VBfocusclock`、版本 `0.6.0`、`isDesktopOnly: false`、`main.js` 600.5 KB。
  - 验证离线小🥛视频与静态图数据 URI 渲染无裂图、21 音效实际播放、模块化布局修改并落盘至 `data.json`、重载后恢复布局、390px 窄面板无横向溢出。
  - 验证 `onunload()` 源码与运行时均不调用 `detachLeavesOfType()`，保留用户标签页槽位。
  - 验证 `saveReport()` 连续写入 `.pdf`、`.md`、无扩展名文件及含非法字符文件名（`bad:name*?.pdf`）均自动消毒递增重命名、绝不死循环。

部署目录为 `dist/web/clock/`，以下为全部静态文件的相对路径、公开 URL、大小与 SHA-256：

| 本地路径 | 公开 URL | 大小（字节） | SHA-256 |
| --- | --- | ---: | --- |
| `dist/web/clock/index.html` | `/clock/index.html`（`/clock` 与 `/clock/`） | 161897 | `e386f089e03fa4e0219b961b73a06546066bbb6f0db3ec9d3b7d8644d936fa41` |
| `dist/web/clock/assets/audio.js` | `/clock/assets/audio.js` | 220679 | `2705622f5ddcaca370bb0bfa3a88d39be9ceac0d8cce0c2a2acf46430e71d56a` |
| `dist/web/clock/assets/audio-license.md` | `/clock/assets/audio-license.md` | 4111 | `375c3fbe58bfa3fd6843d6e90cc38e08d766fbf83a4bda0b2428d67a6b0bc94a` |
| `dist/web/clock/assets/pet/xiaonai-idle.mp4` | `/clock/assets/pet/xiaonai-idle.mp4` | 149853 | `35a3340bf9fef72060fb822db78eaca2f600a3d2f69c77fafdfe1ed635548b93` |
| `dist/web/clock/assets/pet/xiaonai-static.jpg` | `/clock/assets/pet/xiaonai-static.jpg` | 41033 | `eb030f154845ca9d279512393a6438ef784c21731d1b46a4b787b371e81503ff` |

## 0.5.0

- `npm run build` 生成单文件离线 `index.html`、`dist/web/clock/`、`dist/obsidian/`（清单名称更新为 `VBfocusclock`，版本号 `0.5.0`，符合 Obsidian 社区目录英文描述规范）及 `dist/replay-focus-clock-0.5.0.zip`。Web 运行时仅加载 `/clock/`（兼容 `/clock`）和 `/clock/assets/audio.js`。
- 隔离 Obsidian 1.8.9 实测 `obsidian://daily?vault=...&append=true&heading=Focus&spacing=newline&content=...`（隔离 Vault `测试 库&主题#日记`）：1.8.9 正确解析含中文空格/`&`/`#` 的 Vault 名并追加正文到今日日记末尾，`heading=Focus` 定位需新版客户端支持。
- `node tests/core.mjs`、`node tests/web-core.mjs`、`tests/web.ps1`、`tests/obsidian.ps1` 全部通过。

## 0.4.0

- `npm run build`、`node tests/core.mjs`、`tests/web.ps1`（Chrome 159）、`tests/obsidian.ps1`（Obsidian 1.8.9）通过指针、红秒针、打断记录、学习日报和四页中文 PDF 验收。

## 0.3.0

- 通过 Markdown/DOCX/PDF 导入预览、跨域与登录降级及 Obsidian 隔离 Vault 验收。

## 0.2.0

- 通过 20 个 Kenney CC0 音效、原版 740 Hz 短音、随机间隔、末段保护、浮窗与基础任务验收。
