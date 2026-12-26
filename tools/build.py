"""Build the standalone Web page, the site subtree and the plugin ZIP."""
from base64 import b64encode
import json
from pathlib import Path
import re
import wave
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import sys

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
AUDIO = ROOT / "assets/sounds"
WEB = ROOT / "dist/web/clock"
PLUGIN = ROOT / "dist/obsidian"
PACKS = {
    "interface": ("Interface Sounds", "https://kenney.nl/assets/interface-sounds", "https://github.com/Calinou/kenney-interface-sounds"),
    "ui": ("UI Audio", "https://kenney.nl/assets/ui-audio", "https://github.com/Calinou/kenney-ui-audio"),
}


def read(path):
    return path.read_text(encoding="utf-8")


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data, encoding="utf-8", newline="\n")


def scoped_styles(css):
    # Source styles place each selector list on a single line.
    def scoped(selector):
        if selector == ":root":
            return ".replay-surface"
        if selector == "body":
            return ".replay-page"
        if selector.startswith((".replay-plugin", ".replay-obsidian-content")):
            return selector
        if selector.startswith((".compact ", ".pip ")):
            return f".replay-surface{selector}, .replay-surface {selector}"
        if selector == ".pip":
            return ".replay-surface.pip"
        return ".replay-surface " + selector

    lines = []
    for line in css.splitlines():
        match = re.match(r"^(\s*)([^@{}\s][^{}]*?)\s*\{(.*)$", line)
        if match:
            indent, selectors, rest = match.groups()
            line = indent + ", ".join(scoped(part.strip()) for part in selectors.split(",")) + " {" + rest
        lines.append(line)
    return "\n".join(lines) + "\n"


def prepare_audio():
    catalog = json.loads(read(AUDIO / "catalog.json"))
    assert len(catalog) == 20
    clips = []
    credits = [
        "# 提示音来源与许可", "",
        "以下 20 个单次界面音效均由 Kenney 制作，许可为 [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/)。成品使用单声道 16 位 PCM WAV，并对音量和边缘做了处理。", "",
    ]
    for name, upstream, mirror in PACKS.values():
        credits.append(f"- [{name} 官方页面]({upstream}) · [带上游许可的 WAV 镜像]({mirror})")
    credits.extend(["", "| 界面名称 | 原包 | 上游文件 | 镜像文件 | 本地片段 | 时长 | 许可 |",
                    "| --- | --- | --- | --- | --- | ---: | --- |"])
    for entry in catalog:
        pack, name, label = (entry[key] for key in ("pack", "name", "label"))
        clip_id = f"{pack}-{name}"
        path = AUDIO / f"{clip_id}.wav"
        with wave.open(str(path), "rb") as wav:
            assert wav.getnchannels() == 1 and wav.getsampwidth() == 2
            duration = round(1000 * wav.getnframes() / wav.getframerate())
        clips.append({"id": clip_id, "label": label, "wav": b64encode(path.read_bytes()).decode("ascii")})
        credits.append(f"| {label} | {PACKS[pack][0]} | `{name}.ogg` | `{name}.wav` | `{path.name}` | {duration} ms | CC0 1.0 |")
    assert len({clip["id"] for clip in clips}) == len({clip["wav"] for clip in clips}) == 20
    credits.extend(["", "原版短音仍可选。它是一个 740 Hz 正弦音，约 170 毫秒，从 0.001 增益在 15 毫秒内升至 0.17，并在 160 毫秒处衰减至 0.001。", ""])
    for pack, (name, _, _) in PACKS.items():
        license_text = read(AUDIO / f"{pack}-LICENSE.txt").strip()
        credits.extend([f"## {name} 随包许可", "", "```text", license_text, "```", ""])
    return "const ReplayClips = " + json.dumps(clips, ensure_ascii=False, separators=(",", ":")) + ";\n", "\n".join(credits)


def web_page(css, audio_script, app):
    return f"""<!doctype html>
<!-- 由 python tools/build.py 生成。 -->
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f7f3ee">
  <link rel="icon" href="data:,">
  <title>重放专注钟</title>
  <style id="theme">
{css}  </style>
</head>
<body>
  <header class="site-header">
    <div class="brand"><span class="brand-icon" aria-hidden="true"></span><h1>重放专注钟</h1></div>
    <nav class="site-nav" aria-label="项目链接">
      <a href="https://github.com/veibae37/replay-focus-clock" target="_blank" rel="noopener noreferrer">GitHub</a>
      <a href="https://github.com/veibae37/replay-focus-clock/releases/latest" target="_blank" rel="noopener noreferrer">Obsidian 插件</a>
      <button type="button" class="principle-open">原理</button>
    </nav>
  </header>
  <main class="web-layout" id="main-view"></main>
  <dialog class="principle-dialog" aria-label="原理">
    <div class="dialog-head"><h2>原理</h2><button type="button">关闭</button></div>
    <p>清醒静息的记忆证据较强，研究多用约10分钟。10–20分钟是本工具的长休设置。随机微休借鉴动作重放和警觉研究，学习效果仍待验证。</p>
    <div class="principle-links">
      <a href="https://doi.org/10.3758/s13423-025-02778-3" target="_blank" rel="noopener noreferrer">清醒静息</a>
      <a href="https://doi.org/10.1016/j.celrep.2021.109193" target="_blank" rel="noopener noreferrer">动作重放</a>
      <a href="https://doi.org/10.1016/j.cognition.2010.12.007" target="_blank" rel="noopener noreferrer">警觉研究</a>
    </div>
  </dialog>
  <noscript>请在浏览器中启用 JavaScript 以使用计时。</noscript>
  {audio_script}
  <script>
{app}  </script>
</body>
</html>
"""


def script(text):
    return "<script>\n" + re.sub(r"</script", lambda match: "<\\/" + match[0][2:], text, flags=re.I) + "</script>"


def zip_plugin(version):
    path = ROOT / f"dist/replay-focus-clock-{version}.zip"
    with ZipFile(path, "w", compression=ZIP_DEFLATED, compresslevel=9) as package:
        for name in ("manifest.json", "main.js", "styles.css", "LICENSE", "AUDIO-LICENSE.md", "DOCUMENT-LICENSES.md"):
            entry = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            entry.compress_type = ZIP_DEFLATED
            package.writestr(entry, (PLUGIN / name).read_bytes())
    return path


def build_web(audio, credits):
    css = read(SRC / "web.css")
    license_notice = read(ROOT / "LICENSE") + "\n" + credits
    resources = "/*!\n" + license_notice.replace("*/", "* /") + "\n*/\n" + audio
    templates = "const ReplayWebTemplates = " + json.dumps(read(SRC / "web-views.html"), ensure_ascii=False) + ";\n"
    app = templates + "\n".join(read(SRC / (name + ".js")) for name in (
        "clock", "import-source", "tasks", "audio", "reports", "report-pdf", "web-run", "web-report", "web-view", "web",
    ))
    write(ROOT / "index.html", web_page(css, script(resources), app))
    site_scripts = ('<script>if (location.pathname.endsWith("/clock")) {'
                    'const base=document.createElement("base");base.href=location.pathname+"/";document.head.append(base);}</script>\n'
                    '  <script src="./assets/audio.js"></script>')
    write(WEB / "index.html", web_page(css, site_scripts, app))
    write(WEB / "assets/audio.js", resources)
    write(WEB / "assets/audio-license.md", credits)


def main():
    audio, credits = prepare_audio()
    build_web(audio, credits)
    if "--web-only" in sys.argv[1:]:
        print("index.html\ndist/web/clock")
        return
    css = scoped_styles(read(SRC / "base.css"))
    templates = "const ReplayTemplates = " + json.dumps(read(SRC / "views.html"), ensure_ascii=False) + ";\n"
    import_bundle = read(ROOT / ".build-cache/import-libs.js")
    document_licenses = read(ROOT / ".build-cache/document-licenses.md")
    notices = read(ROOT / "LICENSE") + "\n" + credits + "\n" + document_licenses
    resources = "/*!\n" + notices.replace("*/", "* /") + "\n*/\n" + audio + "\n" + import_bundle
    common = templates + "\n".join(read(SRC / (name + ".js")) for name in (
        "clock", "import-source", "tasks", "audio", "reports", "session", "attachments",
        "import-documents", "import-network", "import-view", "task-view", "report-pdf", "report-view", "view",
    ))
    write(ROOT / "docs/audio-licenses.md", credits)
    write(ROOT / "docs/document-licenses.md", document_licenses)
    manifest = read(ROOT / "manifest.json")
    write(PLUGIN / "manifest.json", manifest)
    write(PLUGIN / "main.js", '"use strict";\n' + resources + "\n" + common + "\n" + read(SRC / "obsidian.js"))
    write(PLUGIN / "styles.css", css)
    write(PLUGIN / "AUDIO-LICENSE.md", credits)
    write(PLUGIN / "DOCUMENT-LICENSES.md", document_licenses)
    write(PLUGIN / "LICENSE", read(ROOT / "LICENSE"))
    package = zip_plugin(json.loads(manifest)["version"])
    for output in (ROOT / "index.html", WEB, PLUGIN, package):
        print(output.relative_to(ROOT))


if __name__ == "__main__":
    main()
