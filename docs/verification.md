# 验收记录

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
