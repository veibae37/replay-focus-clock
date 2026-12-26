# 验收记录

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
