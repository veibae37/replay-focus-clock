# 重放专注钟（VBfocusclock）

[English (README.md)](README.md)

把专注计时、微休确认、今日任务锚点与学习日报放在同一页面。

- **网页版（[veibaequant.cn/clock](https://veibaequant.cn/clock)）**：首次无配置默认「轻度冲刺 45m / 长休 10m」，设置顶部提供「轻度冲刺 45m」「深度推演 60m（开启连续模式）」「标准重放 90m」三组预设，微休 20 秒、随机间隔 7–15 分钟，已有配置与运行中的旧轮次向下兼容。
- **Obsidian 插件（`VBfocusclock`，插件 ID `replay-focus-clock`）**：保留 90/20 分钟默认参数、数字/指针表盘、打断记录、学习日报写入笔记库，以及长期计划与链接/DOCX/PDF/Markdown 资料导入预览。

## 网页版开始使用

- 在线访问 [https://veibaequant.cn/clock](https://veibaequant.cn/clock)，或双击 [index.html](index.html) 离线使用。
- 点击右上角「设置」（或左键点击倒计时）选择预设，或展开「高级自定义」调整 5 项 0.1 步进参数；提示音选择与试听（20 个界面短声 + 原版短音，共 21 种，支持随机去重）和数字/指针/秒针开关均在设置弹窗中，主界面保留独立静音图标。
- 在右侧「今日任务」用输入框回车添加待办，点选任务标题可设为倒计时上方的当前专注锚点。点「开始专注」（或非输入/对话框焦点按 `Space`）进入运行态，右栏与非核心控件自动收起，暂停或结束时恢复。
- 微休到点后显示轻量「开始微休」按钮（或按 `Enter` 确认一次），进入低刺激短休；长休到点进入低刺激远眺/呼吸态，提示「闭眼放空或远眺，勿切换窗口」并保留倒计时与跳过。长休期间单次连续离开页面且与长休重叠超过 15 秒时记录一次「休息受干扰」。
- 临时离开点「打断」，回来点「回来继续」，支持快选原因与补充事项；重置/放弃需长按 2.5 秒（支持鼠标、触屏与键盘）并选择原因。
- 每轮结束后在结算卡展示「重放纯净度」印章（完整巩固 / 已学习 / 中途折断）和可选「心流 / 正常 / 疲惫」一键自评；切到右侧「学习日报」可按日期查看统计、导出中文 PDF、复制 Markdown，或点击「写入 Obsidian」将日报追加到指定 Vault 的今日日记。
- 网页版移除长期计划与资料导入界面，但保留本机已有的旧计划和 IndexedDB 附件原件不做破坏性迁移。

详细用法、浮窗、快捷键和插件说明见[使用指南](docs/guide.md)，完整测试与哈希见[验收记录](docs/verification.md)。

## 在 Obsidian 中安装（VBfocusclock）

1. 从 [GitHub Release](https://github.com/veibae37/replay-focus-clock/releases/latest) 下载 `manifest.json`、`main.js`、`styles.css`（或解压对应版本 ZIP）。
2. 将文件放入笔记库的 `.obsidian/plugins/replay-focus-clock/`。提示音与文档解析依赖已随 `main.js` 打包。
3. 在「设置 → 第三方插件」启用 **VBfocusclock**，从命令面板运行「打开专注钟」，或点击侧栏计时器图标。

## 使用边界

- 移动端请在浏览器或 Obsidian 前台使用。锁屏或切后台后，回来时按时间戳 `targetTimestamp - Date.now()` 恢复，单轮只结算一次且不补响过期提示音。
- 网页数据保存在当前浏览器，插件数据保存在当前笔记库，两处数据各自独立。
- 网页版「写入 Obsidian」仅在明确点击后构造 `obsidian://daily?vault=...&append=true&heading=Focus&spacing=newline&content=...` 写入今日日记（日期包含在正文中）；旧版 Obsidian 客户端对 `heading` / `spacing` 参数的支持因版本而异（例如 Obsidian 1.8.9 会追加到今日日记末尾）。
- 桌面 Chrome 支持系统置顶浮窗（Document Picture-in-Picture），不支持时自动降级为页内浮窗。

## Web 部署与可重现构建

把 [dist/web/clock/](dist/web/clock/) 复制到站点的 `clock/` 子目录。网页运行时只请求 `/clock/`（兼容 `/clock`）和 `/clock/assets/audio.js`。

使用 Node.js 22+ 与 Python 3.10+，运行 `npm ci` 和 `npm run build` 可重建离线 `index.html`、`dist/web/clock/`、`dist/obsidian/` 及插件 ZIP。

## 许可证

本项目自有代码使用 [MIT](LICENSE)。提示音与文档预览依赖分别保留其原有授权：[提示音许可](docs/audio-licenses.md) · [文档依赖许可](docs/document-licenses.md)。

## References

清醒静息的记忆证据较强，研究多用约 10 分钟；本工具的 10–20 分钟长休为实用设置。随机微休借鉴动作重放和警觉研究，学习效果仍待验证；本工具不将 20 分钟时长、随机间隔或软件印章宣传为实测神经重放。

- Wamsley, E. J. (2025). [Wakeful rest and memory consolidation](https://doi.org/10.3758/s13423-025-02778-3). *Psychonomic Bulletin & Review*.
- Buch, E. R., Claudino, L., Quentin, R., Bönstrup, M., & Cohen, L. G. (2021). [Consolidation of human skill linked to waking hippocampo-neocortical replay](https://doi.org/10.1016/j.celrep.2021.109193). *Cell Reports*.
- Ariga, A., & Lleras, A. (2011). [Brief and rare mental "breaks" keep you focused: Deactivation and reactivation of task goals preempt vigilance decrements](https://doi.org/10.1016/j.cognition.2010.12.007). *Cognition*.
- Dianita, O., Kitayama, K., Ueda, K., Ishii, H., Shimoda, H., & Obayashi, F. (2024). [Systematic micro-breaks affect concentration during cognitive comparison tasks: quantitative and qualitative measurements](https://doi.org/10.1007/s43674-024-00074-6)（固定时程短休参考，详见[使用指南](docs/guide.md)）。
- Kenney 的 [Interface Sounds](https://kenney.nl/assets/interface-sounds) 与 [UI Audio](https://kenney.nl/assets/ui-audio) 采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)，详见[提示音来源](docs/audio-licenses.md)。
