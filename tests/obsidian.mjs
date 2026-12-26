import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join, normalize } from "node:path";
import { attach, connect, sleep, wait, watchAudio } from "./cdp.mjs";
import { verifyObsidianImports, reopenSource } from "./imports.mjs";
import { verifyPluginReport } from "./reports-browser.mjs";

const profile = process.argv[2];
const isolatedVault = normalize(process.argv[3]);
const browser = await connect(profile);
const pluginId = "replay-focus-clock";
let page;
const text = selector => page.getText(".replay-plugin " + selector);
const el = selector => ".replay-plugin " + selector;

try {
  const version = await browser.send("Browser.getVersion");
  console.log(version.userAgent.match(/Obsidian\/[^ ]+/i)?.[0] ?? version.product);
  const target = await wait(async () => (await browser.send("Target.getTargets")).targetInfos
    .find(item => item.type === "page" && /obsidian|app\.asar/i.test(item.url)), "隔离笔记库未打开");
  console.log("Obsidian test renderer", target.url, target.title);
  page = await attach(browser, target.targetId);
  const path = await wait(() => page.js("globalThis.app?.vault?.adapter?.getBasePath?.()"), "无法确认隔离笔记库路径");
  assert.equal(normalize(path), isolatedVault);
  await page.send("Page.bringToFront");
  const manifest = await wait(() => page.js(`app.plugins.manifests[${JSON.stringify(pluginId)}]`), "插件清单已读取");
  assert.equal(manifest.version, JSON.parse(await readFile("manifest.json", "utf8")).version);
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
    await page.screenshot(".build-cache/obsidian-demo-install.png");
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
  await wait(() => page.js("document.querySelector('.replay-plugin .timer span')?.textContent === '90:00'"), "命令打开插件");
  await sleep(300);
  await page.select(el(".cue-select"), "interface-bong_001");
  await page.click(el(".preview-cue"));
  await wait(() => page.js("testSounds.length === 1"), "Obsidian 内置 PCM 实际播放");
  assert.equal(await text(".cue-status"), "试听 · 柔和闷咚");
  await page.screenshot(".build-cache/obsidian-demo-1.png");
  await page.click(el(".toggle"));
  await page.fill(el(".new-task input"), "整理读书笔记");
  await page.click(el(".new-task button"));
  await page.click(el(".task-list input"));
  assert.equal(await text(".task-list .item-title"), "整理读书笔记");
  await page.fill(el(".new-plan [name=text]"), "完成专题阅读");
  await page.fill(el(".new-plan [name=due]"), "2027-01-10");
  await page.click(el(".new-plan button"));
  await page.click(el(".plan-list .task-actions button:last-child"));
  await page.click(el(".plan-list input"));
  await page.js("void document.querySelector('.replay-plugin .sound-panel').scrollIntoView({ block: 'start' })");
  await page.screenshot(".build-cache/obsidian-demo-2.png");
  const pluginData = join(isolatedVault, ".obsidian", "plugins", pluginId, "data.json");
  await wait(async () => {
    const model = JSON.parse(await readFile(pluginData, "utf8"));
    return model.timer.run?.phase === "focus" && model.tasks.plans[0]?.done === true;
  }, "隔离 Vault 插件数据落盘");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: false });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await page.js("app.workspace.leftSplit.collapse(); app.workspace.rightSplit.collapse()");
  await sleep(400);
  assert.equal(await page.js("innerWidth"), 390);
  await page.click(el(".timer"), true);
  await wait(() => page.js("document.querySelector('.replay-plugin dialog').open"), "窄屏触屏打开设置");
  await page.click(el(".cancel"), true);
  assert.equal(await page.js("document.querySelector('.replay-plugin .task-list').scrollWidth <= document.querySelector('.replay-plugin').clientWidth"), true);
  await page.send("Emulation.clearDeviceMetricsOverride");
  await verifyObsidianImports(page);
  await page.js(`(async () => {
    await app.plugins.disablePluginAndSave(${JSON.stringify(pluginId)});
    await app.plugins.enablePluginAndSave(${JSON.stringify(pluginId)});
    app.commands.executeCommandById("replay-focus-clock:open-clock");
  })()`);
  await wait(() => page.js("document.querySelector('.replay-plugin .task-list input')?.checked"), "插件关闭重开恢复任务");
  assert.equal(await text(".plan-list .item-title"), "完成专题阅读");
  assert.equal(await page.js("document.querySelector('.replay-plugin .cue-select').value"), "interface-bong_001");
  assert.equal(await page.js("document.querySelector('.replay-plugin .clock-card').dataset.phase"), "focus");
  await reopenSource(page, "合成 Word 计划");
  await wait(async () => (await page.getText(".document-body")).includes("Word 正文标题"), "插件重开读到本机文档");
  await verifyPluginReport(page, isolatedVault);
  console.log("隔离 Vault 的真实 Obsidian 中，安装、命令视图、试听、计时、任务/计划落盘、窄屏触屏及重新启用恢复通过");
} finally {
  await browser.send("Browser.close").catch(() => {});
  browser.close();
}
