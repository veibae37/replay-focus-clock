# 重放专注钟

我把专注计时、微休和今日任务放在同一个页面。默认学习 90 分钟（含微休），随机间隔 7–15 分钟，每次微休 20 秒，之后长休 20 分钟。

## 开始使用

- **网页版**　双击 [index.html](index.html) 即可离线使用。已有本地预览可打开 [127.0.0.1:8765](http://127.0.0.1:8765/)。
- 点「开始专注」。点倒计时改时长和间隔，保存后从下一轮生效。
- 在「提示音」选择固定音效或随机，点「试听」确认声音。开启「连续模式」后，微休和长休都由你确认开始。
- 在时钟下录入「今日任务」，勾选完成。可回看含今天在内的最近 7 天，也可把「长期计划」中的一项加到今天。

日常用法、浮窗和插件更新步骤见[使用指南](docs/guide.md)。

## 在 Obsidian 中手动安装

1. 从 [GitHub Release](https://github.com/veibae37/replay-focus-clock/releases/tag/0.2.0) 下载并解压 `replay-focus-clock-0.2.0.zip`。
2. 将 `manifest.json`、`main.js` 和 `styles.css` 放入笔记库的 `.obsidian/plugins/replay-focus-clock/`。提示音已随 `main.js` 打包。
3. 在「设置 → 第三方插件」启用「重放专注钟」，从命令面板运行「打开专注钟」，或点击侧栏的计时器图标。

## 使用边界

- 移动端请在浏览器或 Obsidian 前台使用。锁屏期间的准点提示取决于系统，回来时会按时间戳恢复并跳过已经过期的微休。
- 网页数据保存在当前浏览器，插件数据保存在当前笔记库。两处的数据各自保存。
- 桌面 Chrome 使用系统置顶浮窗，浏览器无法打开系统浮窗时会显示页内浮窗。

## Web 部署

把 [dist/web/clock/](dist/web/clock/) 整个目录复制到站点的 `clock/` 子目录，保留 `assets/`。站点可把 `/clock` 重定向到 `/clock/`。重新生成静态目录、单文件网页和插件 ZIP，运行 `python tools/build.py`。

## References

Dianita 等的实验在约 25 分钟的认知比较任务中固定每 7.5 分钟休 20 秒。作者在讨论中提出可试着把首次微休推到约第 13 分钟。这里的 7–15 分钟随机间隔和 90/20 分钟时长是专注钟的产品设定。

- Dianita, O., Kitayama, K., Ueda, K., Ishii, H., Shimoda, H., & Obayashi, F. (2024). [Systematic micro-breaks affect concentration during cognitive comparison tasks: quantitative and qualitative measurements](https://doi.org/10.1007/s43674-024-00074-6).
- Buch, E. R., Claudino, L., Quentin, R., Bönstrup, M., & Cohen, L. G. (2021). [Consolidation of human skill linked to waking hippocampo-neocortical replay](https://doi.org/10.1016/j.celrep.2021.109193).
- Das, A., Karagiorgis, A., Diedrichsen, J., Stenner, M.-P., & Azañón, E. (2025). [Micro-offline gains do not reflect offline learning during early motor skill acquisition in humans](https://doi.org/10.1073/pnas.2509233122).
- Kenney 的 [Interface Sounds](https://kenney.nl/assets/interface-sounds) 和 [UI Audio](https://kenney.nl/assets/ui-audio) 使用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)，实际使用的文件名和上游许可见[提示音来源](docs/audio-licenses.md)。
