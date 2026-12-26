# 重放专注钟（VBfocusclock）

[English (README.md)](README.md)

把专注计时、模块化自由工作台、小🥛桌宠陪伴、微休确认与学习日报整合在同一页面。同时提供 **Web 网页版（[veibaequant.cn/clock](https://veibaequant.cn/clock)）** 与轻量离线 **Obsidian 插件（`VBfocusclock`，插件 ID `replay-focus-clock`）**。

## 核心特性（0.6.0）

- **模块化自由拼装布局（Web & Obsidian 同步支持）**：
  - 核心常驻「时钟」模块（不可删除，支持 `S / M / L` 尺寸档位），搭配「今日任务」「学习日报」「打断记录」「桌宠伴侣」4 个独立模块，均可自由移除、重新加入、拖拽/键盘排序与调整尺寸。
  - 顶部「自定义布局」默认锁定防误触；内置「极简禅定」「标准双栏」「完整复盘」3 个一键预设，布局自动持久化到浏览器 `localStorage` 或 Obsidian `data.json`。
  - 专注运行中保持克制 Zen 退场，自动收起待办与复盘模块，暂停或结束时恢复。
- **小🥛桌宠与悬浮「举牌时钟」**：
  - 循环静音播放 `xiaonai-idle.mp4`，加载失败或系统开启减少动态效果时自动回退至 `xiaonai-static.jpg`；默认白底素材在暖米白纸感表面自然融合，上传透明通道自定义图片/短视频时自动保持原通道不变暗。
  - 随计时状态呈现克制纸感气泡（专注中隐藏并仅保留轻呼吸陪伴，微休/长休提示「闭眼放空，别切屏」，巩固完成后简短鼓励）；设置中支持上传本地图片/短视频与一键恢复默认小🥛。
  - 悬浮窗支持**「经典极简」**与**「小🥛举牌」**双模式（记住上次选择）：桌面优先使用 Document Picture-in-Picture 渲染举牌倒计时与悬停微按钮，不支持的桌面浏览器自动降级为 Canvas 实时合成 `captureStream()` 标准 Video PiP，移动端优雅降级为页内浮窗。
- **计时预设、休眠防护与稳定持久化**：
  - 内置「轻度冲刺 45m（首次默认，长休 10m）」「深度推演 60m（长休 15m，开启连续模式）」「标准重放 90m（长休 20m）」及折叠 0.1 步进高级自定义。
  - 基于时间戳倒计时，具备系统时钟回拨保护、超过 60 秒合盖休眠不计入净学习时长、空闲/暂停停转 200ms 轮询、180 天历史裁剪、损坏存储备份及多标签页同步。
  - Web 与 Obsidian 统一 21 种提示音池（20 个 CC0 音效 + 原版 740 Hz 短音），提醒前自动 `resume()`，静音/连续模式点击试听弹出轻量 Toast 提示。
- **结算印章、打断记录与日报导出**：
  - 每轮结束后展示「重放纯净度」印章（完整巩固 / 已学习 / 中途折断）与可选「心流 / 正常 / 疲惫」自评；重置/放弃需长按 2.5 秒并选原因。
  - 学习日报支持本地中文 PDF（Web 下载，Obsidian 直接保存到 `VBfocusclock Reports/`）、复制 Markdown、以及 Web 端「写入 Obsidian 今日日记」（`obsidian://daily`，URI 超过 4000 字符自动降级复制 Markdown 并提示粘贴）。

详细用法、快捷键、浮窗说明见[使用指南](docs/guide.md)，完整验收记录与静态文件哈希见[验收记录](docs/verification.md)。

## 在 Obsidian 中安装（VBfocusclock）

1. 从 [GitHub Release](https://github.com/veibae37/replay-focus-clock/releases/latest) 下载 `manifest.json`、`main.js`、`styles.css`（或解压 `replay-focus-clock-0.6.0.zip`）。
2. 将文件放入笔记库的 `.obsidian/plugins/replay-focus-clock/`。21 种提示音与小🥛素材已离线内置在 `main.js` 中（总大小约 600 KB，远低于 Obsidian Sync 5 MB 上限）。
3. 在「设置 → 第三方插件」启用 **VBfocusclock**，从命令面板运行「Open VBfocusclock」，或点击侧栏计时器图标。

## Web 部署与纯 Node 构建

把 [dist/web/clock/](dist/web/clock/) 完整复制到站点的 `clock/` 子目录。公开静态资源包括：
- `/clock/index.html`（处理 `/clock` 与 `/clock/`）
- `/clock/assets/audio.js`
- `/clock/assets/pet/xiaonai-idle.mp4`
- `/clock/assets/pet/xiaonai-static.jpg`

仅需 **Node.js 22+**（无需 Python 或任何外部构建包），运行 `npm run build` 即可重建离线 `index.html`、`dist/web/clock/`、`dist/obsidian/` 及插件 ZIP。

## 许可证

本项目自有代码使用 [MIT](LICENSE)。提示音保留 CC0 1.0 授权：[提示音许可](docs/audio-licenses.md)。

## References

清醒静息的记忆证据较强，研究多用约 10 分钟；本工具的 10–20 分钟长休为实用设置。随机微休借鉴动作重放和警觉研究，学习效果仍待验证；本工具不将 20 分钟时长、随机间隔或软件印章宣传为实测神经重放。

- Wamsley, E. J. (2025). [Wakeful rest and memory consolidation](https://doi.org/10.3758/s13423-025-02778-3). *Psychonomic Bulletin & Review*.
- Buch, E. R., Claudino, L., Quentin, R., Bönstrup, M., & Cohen, L. G. (2021). [Consolidation of human skill linked to waking hippocampo-neocortical replay](https://doi.org/10.1016/j.celrep.2021.109193). *Cell Reports*.
- Ariga, A., & Lleras, A. (2011). [Brief and rare mental "breaks" keep you focused: Deactivation and reactivation of task goals preempt vigilance decrements](https://doi.org/10.1016/j.cognition.2010.12.007). *Cognition*.
- Dianita, O., Kitayama, K., Ueda, K., Ishii, H., Shimoda, H., & Obayashi, F. (2024). [Systematic micro-breaks affect concentration during cognitive comparison tasks: quantitative and qualitative measurements](https://doi.org/10.1007/s43674-024-00074-6)（固定时程短休参考，详见[使用指南](docs/guide.md)）。
- Kenney 的 [Interface Sounds](https://kenney.nl/assets/interface-sounds) 与 [UI Audio](https://kenney.nl/assets/ui-audio) 采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)，详见[提示音来源](docs/audio-licenses.md)。
