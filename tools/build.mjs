import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const AUDIO = join(ROOT, "assets", "sounds");
const PET = join(ROOT, "assets", "pet");
const WEB = join(ROOT, "dist", "web", "clock");
const PLUGIN = join(ROOT, "dist", "obsidian");

const PACKS = {
  interface: ["Interface Sounds", "https://kenney.nl/assets/interface-sounds", "https://github.com/Calinou/kenney-interface-sounds"],
  ui: ["UI Audio", "https://kenney.nl/assets/ui-audio", "https://github.com/Calinou/kenney-ui-audio"],
};

const read = path => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
function write(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof data === "string" ? data.replace(/\r\n/g, "\n") : data);
}

function parseWavDurationMs(buf) {
  if (buf.subarray(0, 4).toString("ascii") !== "RIFF" || buf.subarray(8, 12).toString("ascii") !== "WAVE") {
    throw new Error("Invalid WAV header");
  }
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataBytes = 0;
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.subarray(offset, offset + 4).toString("ascii");
    const size = buf.readUInt32LE(offset + 4);
    if (id === "fmt ") {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
      bitsPerSample = buf.readUInt16LE(offset + 22);
    } else if (id === "data") {
      dataBytes = size;
    }
    offset += 8 + size + (size % 2);
  }
  if (channels !== 1 || bitsPerSample !== 16 || !sampleRate || !dataBytes) {
    throw new Error(`Unexpected WAV format: ch=${channels} bits=${bitsPerSample} rate=${sampleRate}`);
  }
  const frames = dataBytes / 2;
  return Math.round((1000 * frames) / sampleRate);
}

function prepareAudio() {
  const catalog = JSON.parse(read(join(AUDIO, "catalog.json")));
  if (catalog.length !== 20) throw new Error(`Expected 20 catalog sounds, got ${catalog.length}`);
  const clips = [];
  const credits = [
    "# 提示音来源与许可", "",
    "以下 20 个单次界面音效均由 Kenney 制作，许可为 [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/)。成品使用单声道 16 位 PCM WAV，并对音量和边缘做了处理。", "",
  ];
  for (const [name, upstream, mirror] of Object.values(PACKS)) {
    credits.push(`- [${name} 官方页面](${upstream}) · [带上游许可的 WAV 镜像](${mirror})`);
  }
  credits.push(
    "",
    "| 界面名称 | 原包 | 上游文件 | 镜像文件 | 本地片段 | 时长 | 许可 |",
    "| --- | --- | --- | --- | --- | ---: | --- |"
  );
  for (const { pack, name, label } of catalog) {
    const id = `${pack}-${name}`;
    const path = join(AUDIO, `${id}.wav`);
    const buf = readFileSync(path);
    const duration = parseWavDurationMs(buf);
    clips.push({ id, label, wav: buf.toString("base64") });
    credits.push(`| ${label} | ${PACKS[pack][0]} | \`${name}.ogg\` | \`${name}.wav\` | \`${id}.wav\` | ${duration} ms | CC0 1.0 |`);
  }
  const uniqueIds = new Set(clips.map(c => c.id));
  const uniqueWavs = new Set(clips.map(c => c.wav));
  if (uniqueIds.size !== 20 || uniqueWavs.size !== 20) throw new Error("Duplicate audio clips");
  credits.push("", "原版短音仍可选。它是一个 740 Hz 正弦音，约 170 毫秒，从 0.001 增益在 15 毫秒内升至 0.17，并在 160 毫秒处衰减至 0.001。", "");
  for (const [pack, [name]] of Object.entries(PACKS)) {
    const licenseText = read(join(AUDIO, `${pack}-LICENSE.txt`)).trim();
    credits.push(`## ${name} 随包许可`, "", "```text", licenseText, "```", "");
  }
  return {
    audioCode: "const ReplayClips = " + JSON.stringify(clips) + ";\n",
    credits: credits.join("\n"),
  };
}

function preparePetInline() {
  const video = readFileSync(join(PET, "xiaonai-idle.mp4")).toString("base64");
  const image = readFileSync(join(PET, "xiaonai-static.jpg")).toString("base64");
  return "const ReplayPetAssets = " + JSON.stringify({
    video: "data:video/mp4;base64," + video,
    image: "data:image/jpeg;base64," + image,
  }) + ";\n";
}

function scopedStyles(css) {
  const scopeOne = selector => {
    if (selector === ":root") return ".replay-surface";
    if (selector === "body") return ".replay-surface";
    if (selector.startsWith(".workspace-leaf-content") || selector.startsWith(".replay-plugin") || selector.startsWith(".replay-obsidian-content")) {
      return selector;
    }
    if (selector.startsWith(".web-inline") || selector.startsWith(".compact-view") || selector.startsWith(".sign-float")) {
      return selector;
    }
    return ".replay-surface " + selector;
  };
  return css.split("\n").map(line => {
    const match = /^(\s*)([^@{}\s][^{}]*?)\s*\{(.*)$/.exec(line);
    if (!match) return line;
    const [, indent, selectors, rest] = match;
    if (selectors.trim().startsWith("0%") || selectors.trim().startsWith("50%") || selectors.trim() === "to" || selectors.trim() === "from") {
      return line;
    }
    return indent + selectors.split(",").map(part => scopeOne(part.trim())).join(", ") + " {" + rest;
  }).join("\n") + "\n";
}

function scriptTag(text) {
  return "<script>\n" + text.replace(/<\/script/gi, m => "<\\/" + m.slice(2)) + "</script>";
}

function webPage(css, audioScript, app) {
  return `<!doctype html>
<!-- 由 node tools/build.mjs 生成。 -->
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f7f3ee">
  <link rel="icon" href="data:,">
  <title>重放专注钟</title>
  <style id="theme">
${css}  </style>
</head>
<body>
  <header class="site-header">
    <div class="brand"><span class="brand-icon" aria-hidden="true"></span><h1>重放专注钟</h1></div>
    <nav class="site-nav" aria-label="项目与布局">
      <button type="button" class="layout-edit-toggle" aria-pressed="false">自定义布局</button>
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
  ${audioScript}
  <script>
${app}  </script>
</body>
</html>
`;
}

// Pure-Node deterministic ZIP builder (no external packages or Python needed)
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  // Fixed DOS time/date: 2026-01-01 00:00:00
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const compressed = deflateRawSync(data, { level: 9 });

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, compressed);
    centralParts.push(central);
    offset += local.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function main() {
  const { audioCode, credits } = prepareAudio();
  const petInline = preparePetInline();
  const css = read(join(SRC, "web.css"));
  const license = read(join(ROOT, "LICENSE"));
  const licenseNotice = license + "\n" + credits;
  const audioBundle = "/*!\n" + licenseNotice.replace(/\*\//g, "* /") + "\n*/\n" + audioCode;
  const templates = "const ReplayWebTemplates = " + JSON.stringify(read(join(SRC, "web-views.html"))) + ";\n";
  const sharedModules = ["clock", "import-source", "tasks", "audio", "reports", "layout", "web-run", "pet", "report-pdf", "web-report", "web-session", "web-view"];
  const sharedCode = templates + sharedModules.map(name => read(join(SRC, name + ".js"))).join("\n");
  const webApp = sharedCode + "\n" + read(join(SRC, "web.js"));

  // Standalone offline HTML (inlines audio + Xiaonai pet assets)
  write(join(ROOT, "index.html"), webPage(css, scriptTag(audioBundle + "\n" + petInline), webApp));

  // Deployed Web subtree dist/web/clock/
  const siteScripts = '<script>if (location.pathname.endsWith("/clock")) {'
    + 'const base=document.createElement("base");base.href=location.pathname+"/";document.head.append(base);}</script>\n'
    + '  <script src="./assets/audio.js"></script>';
  write(join(WEB, "index.html"), webPage(css, siteScripts, webApp));
  write(join(WEB, "assets", "audio.js"), audioBundle);
  write(join(WEB, "assets", "audio-license.md"), credits);
  mkdirSync(join(WEB, "assets", "pet"), { recursive: true });
  copyFileSync(join(PET, "xiaonai-idle.mp4"), join(WEB, "assets", "pet", "xiaonai-idle.mp4"));
  copyFileSync(join(PET, "xiaonai-static.jpg"), join(WEB, "assets", "pet", "xiaonai-static.jpg"));

  if (process.argv.includes("--web-only")) {
    console.log("index.html\ndist/web/clock");
    return;
  }

  // Docs audio license
  write(join(ROOT, "docs", "audio-licenses.md"), credits);

  // Slim Obsidian plugin dist/obsidian/
  const manifestText = read(join(ROOT, "manifest.json"));
  const manifest = JSON.parse(manifestText);
  const pluginMain = '"use strict";\n' + audioBundle + "\n" + petInline + "\n" + sharedCode + "\n" + read(join(SRC, "obsidian.js"));
  const pluginCss = scopedStyles(css);
  write(join(PLUGIN, "manifest.json"), manifestText);
  write(join(PLUGIN, "main.js"), pluginMain);
  write(join(PLUGIN, "styles.css"), pluginCss);
  write(join(PLUGIN, "AUDIO-LICENSE.md"), credits);
  write(join(PLUGIN, "LICENSE"), license);
  // Remove stale DOCUMENT-LICENSES.md from dist/obsidian if present (no pdfjs/fflate/parse5 bundled)
  rmSync(join(PLUGIN, "DOCUMENT-LICENSES.md"), { force: true });

  const zipFiles = ["manifest.json", "main.js", "styles.css", "LICENSE", "AUDIO-LICENSE.md"];
  const zipPath = join(ROOT, "dist", `replay-focus-clock-${manifest.version}.zip`);
  write(zipPath, buildZip(zipFiles.map(name => ({ name, data: readFileSync(join(PLUGIN, name)) }))));

  for (const out of [join(ROOT, "index.html"), WEB, PLUGIN, zipPath]) {
    console.log(relative(ROOT, out));
  }
}

main();
