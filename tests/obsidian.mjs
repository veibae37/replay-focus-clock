import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, normalize } from "node:path";
import { attach, connect, sleep, wait, watchAudio } from "./cdp.mjs";

const profile = process.argv[2];
const isolatedVault = normalize(process.argv[3]);
const browser = await connect(profile);
const pluginId = "replay-focus-clock";
let page;
const el = selector => ".replay-plugin " + selector;

try {
  // 0. Bundle size check (< 4.5 MB strict limit)
  const mainStat = await stat("dist/obsidian/main.js");
  assert.ok(mainStat.size < 4.5 * 1024 * 1024, `dist/obsidian/main.js too large: ${mainStat.size}`);
  console.log(`dist/obsidian/main.js size: ${mainStat.size} bytes (${(mainStat.size / 1024).toFixed(1)} KB)`);

  const version = await browser.send("Browser.getVersion");
  console.log(version.userAgent.match(/Obsidian\/[^ ]+/i)?.[0] ?? version.product);
  const target = await wait(async () => (await browser.send("Target.getTargets")).targetInfos
    .find(item => item.type === "page" && /obsidian|app\.asar/i.test(item.url)), "隔离笔记库未打开");
  page = await attach(browser, target.targetId);
  const path = await wait(() => page.js("globalThis.app?.vault?.adapter?.getBasePath?.()"), "无法确认隔离笔记库路径");
  assert.equal(normalize(path), isolatedVault);
  await page.send("Page.bringToFront");

  const manifest = await wait(() => page.js(`app.plugins.manifests[${JSON.stringify(pluginId)}]`), "插件清单已读取");
  const rootManifest = JSON.parse(await readFile("manifest.json", "utf8"));
  assert.equal(manifest.version, rootManifest.version);
  assert.equal(manifest.name, "VBfocusclock");
  assert.equal(manifest.isDesktopOnly, false);

  const trustPrompt = await page.js(`(() => {
    const button = [...document.querySelectorAll(".modal button")].find(node => node.textContent.includes("Trust author and enable plugins"));
    if (button) button.dataset.replayTrustTest = "yes";
    return Boolean(button);
  })()`);
  if (trustPrompt) {
    await page.js("document.querySelector('button[data-replay-trust-test]').click()");
    await wait(() => page.js("!document.querySelector('button[data-replay-trust-test]')"), "关闭隔离笔记库的信任提示");
    await wait(() => page.js("!!document.querySelector('.modal .installed-plugins-container')"), "设置显示已安装插件");
    await page.js("document.querySelector('.modal .modal-close-button').click()");
    await wait(() => page.js("!document.querySelector('.modal')"), "关闭设置");
  }
  if (!await page.js(`!!app.plugins.plugins[${JSON.stringify(pluginId)}]`)) {
    await page.js(`(async () => {
      await app.plugins.setEnable(true);
      if (!app.plugins.plugins[${JSON.stringify(pluginId)}]) await app.plugins.enablePluginAndSave(${JSON.stringify(pluginId)});
    })()`);
  }

  await page.js(watchAudio);
  await page.send("Page.bringToFront");
  await page.js('void app.commands.executeCommandById("replay-focus-clock:open-clock")');
  await wait(() => page.js("document.querySelector('.replay-plugin .timer-face')?.textContent === '45:00'"), "命令打开 0.6.0 插件视图");
  await sleep(300);

  // Verify offline Xiaonai pet rendered with zero broken images
  const petCheck = await page.js(`(() => {
    const v = document.querySelector(".replay-plugin .pet-media .pet-video");
    const img = document.querySelector(".replay-plugin .pet-media .pet-image");
    return {
      hasVideoData: v?.src?.startsWith("data:video/mp4;base64,") || false,
      hasImageData: img?.src?.startsWith("data:image/jpeg;base64,") || false,
      blend: document.querySelector(".replay-plugin .pet-media")?.dataset.blend,
    };
  })()`);
  assert.equal(petCheck.hasVideoData, true);
  assert.equal(petCheck.hasImageData, true);
  assert.equal(petCheck.blend, "multiply");

  // Verify 21 audio cues: default random mode plays 4 rhythmic hits (+5.5 dB, ~1.6-1.73 s) and fixed plays 1 hit
  await page.click(el(".stage-tools .settings-open"));
  assert.equal(await page.js('document.querySelector(".replay-plugin .settings-sound select").options.length'), 22);
  await page.click(el(".preview-cue"));
  await wait(() => page.js("testSounds.length === 4"), "Obsidian 默认随机模式 4 拍增强试听");
  const obsRand = await page.js("testSounds.slice(0, 4)");
  const obsSpan = (obsRand[3].when + obsRand[3].duration) - obsRand[0].when;
  const obsPeak = Math.max(...obsRand.map(h => h.outPeak));
  assert.ok(obsSpan >= 1.55 && obsSpan <= 1.85, `Obsidian random span: ${obsSpan}`);
  assert.ok(obsPeak >= 0.25 && obsPeak <= 0.4, `Obsidian random peak: ${obsPeak}`);
  await page.select(el(".settings-sound select"), "interface-bong_001");
  await page.click(el(".preview-cue"));
  await wait(() => page.js("testSounds.length === 5"), "Obsidian 固定音效单拍试听");
  const obsFixed = await page.js("testSounds[4]");
  assert.ok(obsFixed.outPeak < 0.2, `Obsidian fixed peak should remain baseline: ${obsFixed.outPeak}`);
  await page.click(el(".settings-dialog .dialog-close"));

  // Verify modular layout editing & persistence to data.json
  await page.click(el(".plugin-topbar .layout-edit-toggle"));
  await page.click(el('.layout-presets button[data-preset="standard"]'));
  await page.click(el('[data-module="clock"] .size-btn[data-size="L"]'));
  await page.click(el(".layout-done"));
  const pluginData = join(isolatedVault, ".obsidian", "plugins", pluginId, "data.json");
  await wait(async () => {
    const model = JSON.parse(await readFile(pluginData, "utf8"));
    return model.layout?.items?.length === 3 && model.layout.items[0].size === "L";
  }, "Obsidian data.json 持久化自定义布局");

  // Verify our plugin's onunload() does NOT call detachLeavesOfType()
  const unloadCheck = await page.js(`(() => {
    const p = app.plugins.plugins[${JSON.stringify(pluginId)}];
    const orig = app.workspace.detachLeavesOfType.bind(app.workspace);
    let detachCalled = 0;
    app.workspace.detachLeavesOfType = (...args) => { detachCalled++; return orig(...args); };
    try {
      p.onunload();
    } finally {
      app.workspace.detachLeavesOfType = orig;
    }
    return {
      detachCalled,
      leavesStillOpen: app.workspace.getLeavesOfType("replay-focus-clock").length,
      sourceHasDetach: /detachLeavesOfType/.test(p.onunload.toString()),
    };
  })()`);
  assert.equal(unloadCheck.detachCalled, 0, "onunload 不得调用 detachLeavesOfType");
  assert.equal(unloadCheck.sourceHasDetach, false, "onunload 源码不得包含 detachLeavesOfType");
  assert.equal(unloadCheck.leavesStillOpen, 1, "onunload 后用户标签页仍保持打开");
  await page.js(`(async () => {
    await app.plugins.disablePluginAndSave(${JSON.stringify(pluginId)});
    await app.plugins.enablePluginAndSave(${JSON.stringify(pluginId)});
    app.commands.executeCommandById("replay-focus-clock:open-clock");
  })()`);
  await wait(() => page.js("document.querySelector('.replay-plugin [data-module=\"clock\"]')?.dataset.size === 'L'"), "重载插件后恢复布局");

  // Verify saveReport() with .pdf, .md, extensionless, and illegal characters (no infinite loop!)
  const saveResults = await page.js(`(async () => {
    const p = app.plugins.plugins[${JSON.stringify(pluginId)}];
    const blob = new Blob(["%PDF-1.4\\ntest"], { type: "application/pdf" });
    return {
      pdf1: await p.saveReport("daily.pdf", blob),
      pdf2: await p.saveReport("daily.pdf", blob),
      md1: await p.saveReport("notes.md", blob),
      md2: await p.saveReport("notes.md", blob),
      noext1: await p.saveReport("plainreport", blob),
      noext2: await p.saveReport("plainreport", blob),
      illegal: await p.saveReport("bad:name*?.pdf", blob),
    };
  })()`);
  assert.equal(saveResults.pdf1, "VBfocusclock Reports/daily.pdf");
  assert.equal(saveResults.pdf2, "VBfocusclock Reports/daily-2.pdf");
  assert.equal(saveResults.md1, "VBfocusclock Reports/notes.md");
  assert.equal(saveResults.md2, "VBfocusclock Reports/notes-2.md");
  assert.equal(saveResults.noext1, "VBfocusclock Reports/plainreport");
  assert.equal(saveResults.noext2, "VBfocusclock Reports/plainreport-2");
  assert.match(saveResults.illegal, /^VBfocusclock Reports\/bad-name-\.pdf$/);
  const savedFiles = await readdir(join(isolatedVault, "VBfocusclock Reports"));
  assert.equal(savedFiles.length, 7);

  // Restore full layout + test narrow 390px pane
  await page.click(el(".plugin-topbar .layout-edit-toggle"));
  await page.click(el('.layout-presets button[data-preset="full"]'));
  await page.click(el(".layout-done"));
  await page.screenshot(".build-cache/v06-obsidian-desktop.png");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: false });
  await page.js("app.workspace.leftSplit.collapse(); app.workspace.rightSplit.collapse()");
  await sleep(300);
  assert.equal(await page.js("document.querySelector('.replay-plugin').scrollWidth <= document.querySelector('.replay-plugin').clientWidth + 2"), true);
  console.log("隔离 Obsidian 1.8.9：瘦身 main.js、离线小🥛、21 音效、模块化布局落盘、onunload 保留标签页及 saveReport 防死循环全部通过");
} finally {
  await browser.send("Browser.close").catch(() => {});
  browser.close();
}
