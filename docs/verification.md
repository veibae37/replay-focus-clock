# 验收记录

## 0.5.0

- `npm run build` 生成单文件离线 `index.html`、`dist/web/clock/`、`dist/obsidian/`（清单名称更新为 `VBfocusclock`，版本号 `0.5.0`，符合 Obsidian 社区目录英文描述规范）及 `dist/replay-focus-clock-0.5.0.zip`。Web 运行时仅加载 `/clock/`（兼容 `/clock`）和 `/clock/assets/audio.js`，未新增额外公开运行时入口。
- `node --check dist/obsidian/main.js` 与 `python -m zipfile -t dist/replay-focus-clock-0.5.0.zip` 通过；Obsidian 插件 `main.js` 和 `styles.css` 与 0.4.0 字节一致。
- `node tests/core.mjs` 与 `node tests/web-core.mjs` 通过：覆盖 3 组预设（45/10 关连续、60/15 开连续、90/20 关连续）、首次无配置默认 45m、旧版配置与运行中兼容、小数微休校验、暂停差值保存与恢复重定目标、未确认首条微休时后续微休再提示、长休 15 秒边界（恰好 15 秒与两次独立 <=15 秒离开均不记干扰；超过 15 秒且跨刷新只记 1 次；专注期隐藏不计入长休）、三档重放纯净度判定、长休跳过记「已学习」不伪造放弃、跨日打断与 URI 参数编码。
- `powershell -NoProfile -ExecutionPolicy Bypass -File tests/web.ps1` 在本地隔离 Chrome 159（模拟时间与隔离配置）通过：
  - 验证 `/clock`、`/clock/` 与单文件 `index.html`；确认顶栏「原理」弹窗正文少于 100 字且含 3 个 DOI 链接。
  - 验证旧版长期计划及 IndexedDB 附件原件非破坏保留、7 天历史任务回看、回车新增任务与输入焦点 `Space` 隔离、任务锚点显示。
  - 验证 3 组预设与折叠「高级自定义」（5 项均 `min=0.1`、`step=0.1`）、20 个 Kenney 音效加原版 740 Hz 短音共 21 种实际解码与波形播放、随机池包含原短音且相邻去重。
  - 验证运行态隐藏右栏且设置 `inert`、`Space` 开始/暂停、`Enter` 确认微休防长按重复、运行中改预设仅下一轮生效、时间轴末段保护与实空圆点、低刺激短休/长休提示文案、暂停后刷新恢复无追赶响铃。
  - 验证真实 Chrome 切换标签超过 15 秒记 1 次休息受干扰、跳过长休记「已学习」、跨日打断恢复及原因/事项记录、鼠标短按取消与键盘/触屏长按 2.5 秒重置并抑制长按后合成 `click`、三档印章与一键精力自评。
  - 验证指针与红色细秒针在桌面原生 Document Picture-in-Picture 浮窗同步、中文日报 PDF 生成与内容校验、真实剪贴板「复制 Markdown」、以及含中文空格/`&`/`#`/换行的 `obsidian://daily` URI 构造与 Vault 名持久化。
  - 检查 1280px 桌面（待机、运行态、低刺激微休）、768px 平板与 390px 移动端触屏模拟截图，确认无横向溢出与页内浮窗切换正常。移动端验证范围为桌面浏览器触屏模拟，无 iOS/Android 真机结果。
- 隔离 Obsidian 1.8.9 实测 `obsidian://daily?vault=...&append=true&heading=Focus&spacing=newline&content=...`（使用临时目录中名为 `测试 库&主题#日记` 的隔离笔记库，未读取或修改用户真实 Vault）：
  - 结果：Obsidian 1.8.9 正确解析带中文空格、`&`、`#` 的 Vault 名称，打开今日日记 `2026-12-26.md` 并完整追加含日期、`&`、`#` 与换行的正文；但在 1.8.9 版本中追加位于文件末尾，未按 `heading=Focus` 插入该小节下方（该定位参数属新版 Obsidian URI 能力）。
- `powershell -NoProfile -ExecutionPolicy Bypass -File tests/obsidian.ps1` 在隔离 Obsidian 1.8.9 与隔离测试 Vault 中通过 `VBfocusclock` 0.5.0 插件回归：清单版本与 `isDesktopOnly: false`、内置提示音、任务/长期计划、Markdown/DOCX/PDF 导入与 `requestUrl`、指针与打断恢复、Vault 内 PDF 日报导出全部通过。

部署目录为 `dist/web/clock/`，以下为全部静态文件的路径与 SHA-256（使用同一页面文件处理 `/clock` 与 `/clock/`）：

| 静态路径 | 公开 URL | 大小 | SHA-256 |
| --- | --- | ---: | --- |
| `dist/web/clock/index.html` | `/clock/`（兼容 `/clock`） | 110519 | `ff6f92414a0d5eb16e1f974238e7d80394de1ae59cdb764a2e692c69a464c44d` |
| `dist/web/clock/assets/audio.js` | `/clock/assets/audio.js` | 220679 | `2705622f5ddcaca370bb0bfa3a88d39be9ceac0d8cce0c2a2acf46430e71d56a` |
| `dist/web/clock/assets/audio-license.md` | `/clock/assets/audio-license.md`（许可说明） | 4111 | `375c3fbe58bfa3fd6843d6e90cc38e08d766fbf83a4bda0b2428d67a6b0bc94a` |

## 0.4.0

- `npm run build` 生成离线 HTML、`dist/web/clock/`、Obsidian 安装文件和手动安装 ZIP。Web 运行时继续只读取 `/clock/`（兼容 `/clock`）和 `/clock/assets/audio.js`。
- `node tests/core.mjs` 检查微休扣除、跨日净学习、打断真实返回、完成学习段和完整循环分别统计，以及旧版时间不补计。
- `powershell -NoProfile -ExecutionPolicy Bypass -File tests/web.ps1` 在 Chrome 159 检查指针与秒针偏好、点表盘及自动收起、原生浮窗和手机触屏模拟。测试中保留了旧计划和旧历史任务，并跨午夜刷新恢复打断，核对开始、返回、时长、普通暂停状态和任务来源。
- 同一浏览器验收导出 105 条中文任务的四页日报，解析并检查日期标题、文件名、全部任务内容及首尾页图像。最后一页包含长期计划和打断记录。
- `powershell -NoProfile -ExecutionPolicy Bypass -File tests/obsidian.ps1` 在真实 Windows Obsidian 1.8.9 使用隔离笔记库，验证导入回归、指针、重新启用后恢复打断、返回计时和 PDF 实际写入 Vault。
- Web 的 768 像素和 390 像素预览布局及触屏使用桌面浏览器模拟。没有 iOS 或 Android 真机结果。
- 直接打开离线 HTML 后导入并重新打开 Markdown。浏览器内确认删除计划后，原始 DOCX 的内容与导入前一致。

部署目录为 `dist/web/clock/`，以下是部署文件的 SHA-256。使用同一个页面文件处理 `/clock` 和 `/clock/`。

| URL | 文件 SHA-256 |
| --- | --- |
| `/clock/` | `7d40ef5b401fc2bc90a6f0d6ff283a5eafeae14030669155cd2695f0a8afbe0e` |
| `/clock/assets/audio.js` | `1d3b9747182de18dde1d6c65cd4c554264ac9ef558e90b2b688941e662e2f7a9` |

## 0.3.0

运行 `npm run build`、`node tests/core.mjs`、`tests/web.ps1` 和 `tests/obsidian.ps1`。测试来源由同一台机器上的两个回环地址提供，文档为人工构造的示例。

- Windows Chrome 159 通过 `/clock`、`/clock/`、相对资源、离线文件、原生浮窗及已有计时、声音和任务回归。
- Web 通过 Markdown 结构、原文和任务去重，DOCX 标题及内容控件，两页 PDF 中的图像页，跨域与登录降级，旧计划和今日任务保留，以及刷新后重新打开附件。
- 桌面 Obsidian 1.8.9 在隔离笔记库中安装 ZIP，验证三种预览、官方请求接口、原有交互及重新启用后读取实际 Vault 附件。
- Web 在 768 像素时显示右栏，在 390 像素时把预览放在主区下方。移动范围为桌面触屏模拟。
- 公开前核对了 0.2.0 的所有已存在 Git 引用、一个提交的 56 个跟踪文件、五个发行附件以及 Actions 运行和制品列表。没有发现凭据、用户数据和未授权素材，Actions 列表为空。

## 0.2.0

| 已运行命令 | 结果 |
| --- | --- |
| `python tools/build.py` | 生成离线网页、`dist/web/clock/`、插件安装文件和 ZIP。 |
| `node tests/core.mjs` | 通过默认参数、首个和后续独立抽样、最后 10 分钟保护、过期提醒、跨日隔离、计划复制和 20 个音效映射。 |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tests/web.ps1` | Windows Chrome 159 通过 `/clock/` 与相对音效资源、20 个解码和实际播放波形、原版 740 Hz 短音、随机不连续重复、开始暂停重置、微休跳过和自动返回、长休、连续模式及初版保存迁移。离线 HTML 的试听与 Chrome 原生浮窗同步通过。桌面和 390 像素触屏模拟均通过任务与历史流程。 |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tests/obsidian.ps1` | 在真实 Windows Obsidian 1.8.9 的隔离配置及测试笔记库中，从 ZIP 安装并通过命令打开视图。验证试听、计时、任务和计划保存到笔记库、390 像素窄屏触屏，以及关闭并重新启用后的恢复。 |
| `node --check dist/obsidian/main.js` 与 `python -m zipfile -t dist/replay-focus-clock-0.2.0.zip` | 通过插件脚本语法与 ZIP 完整性检查。 |

音效采用单声道 16 位 PCM WAV，长度约 35–148 毫秒。桌面验收对照浏览器实际启动的音频缓冲与每个选项对应的素材波形。移动端验证范围为桌面浏览器和桌面 Obsidian 的 390 像素触屏模拟。本轮没有 iOS 或 Android 真机。

[Obsidian 实际操作演示](obsidian-demo.gif)录自隔离测试笔记库。
