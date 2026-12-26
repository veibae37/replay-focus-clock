import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { attach, connect, sleep, wait, watchAudio } from "./cdp.mjs";

const browser = await connect(process.argv[2]);
const site = process.argv[3];
const dataKey = "replay-focus-clock.v2";
const base = new Date(2026, 11, 26, 23, 59, 50).getTime();
const needle = (page, selector, expected) => wait(async () => (await page.getText(selector)).includes(expected), expected);
const ready = page => wait(() => page.js('!!document.querySelector(".timer-face")'), "页面计时器加载");
async function reload(page) {
  await page.js("window.__reloading = true");
  await page.send("Page.reload");
  await wait(() => page.js('!window.__reloading && !!document.querySelector(".timer-face")'), "页面刷新完成");
  await page.js("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
}
const saved = page => page.js(`JSON.parse(localStorage.getItem(${JSON.stringify(dataKey)}))`);
const jump = (page, ms) => page.js(`testTime += ${ms}; sessionStorage.setItem("test-now", testTime);`);
const shown = (page, selector) => page.js(`!document.querySelector(${JSON.stringify(selector)}).hidden`);
const newest = page => page.js("testSounds.at(-1)");

async function open(url) {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const page = await attach(browser, targetId);
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: watchAudio + `
    globalThis.testTime = Number(sessionStorage.getItem("test-now")) || ${base};
    Date.now = () => testTime;
    Math.random = () => 0;
  ` });
  await page.send("Page.navigate", { url });
  await ready(page);
  await page.send("Page.bringToFront");
  await sleep(200);
  return page;
}

async function settings(page, values, continuous = false) {
  await page.click(".stage-tools .settings-open");
  await page.js('document.querySelector(".advanced-settings").open = true');
  for (const [name, value] of Object.entries(values)) {
    await page.fill(`.settings-dialog [name=${name}]`, value);
  }
  await page.js(`document.querySelector(".settings-dialog [name=continuous]").checked = ${continuous}`);
  await page.click('.settings-dialog [type="submit"]');
  await wait(() => page.js('!document.querySelector(".settings-dialog").open'), "保存计时设置");
}

function key(page, type, key, extra = {}) {
  const keys = { " ": ["Space", 32], Enter: ["Enter", 13] };
  return page.send("Input.dispatchKeyEvent", { type, key, code: keys[key][0], windowsVirtualKeyCode: keys[key][1], ...extra });
}

async function press(page, value) {
  await key(page, "keyDown", value, { text: value === "Enter" ? "\r" : value });
  await key(page, "keyUp", value);
}

async function focusPage(page) {
  await page.js("document.activeElement.blur()");
}

const short = { focus: 0.6, long: 0.5, min: 0.1, max: 0.1, micro: 0.5 };

try {
  console.log((await browser.send("Browser.getVersion")).product);
  const direct = await open(site.slice(0, -1));
  await needle(direct, ".timer-face", "45:00");
  const page = await open(site);
  assert.equal(await page.js('performance.getEntriesByType("resource").filter(entry => entry.name.includes("/assets/")).length'), 1);
  await page.click(".principle-open");
  assert.ok(await page.js('document.querySelector(".principle-dialog p").textContent.length < 100'));
  assert.equal(await page.js(`document.querySelectorAll('.principle-dialog a[href^="https://doi.org/"]').length`), 3);
  await page.click(".principle-dialog button");

  const originalPlan = { id: "legacy-plan", text: "保留的长期计划", due: "", done: false, source: {
    attachment: { id: "asset-legacy-plan", name: "资料.pdf", kind: "pdf" }, url: "",
  }, ancillary: "保留" };
  await page.js(`(async () => {
    localStorage.setItem("${dataKey}", JSON.stringify({
      timer: { settings:{focus:75,long:18,min:7,max:15,micro:20},continuous:true,muted:false,run:null },
      tasks: { plans:${JSON.stringify([originalPlan])}, days:{"2026-12-25":[{id:"old",text:"历史任务",done:true}]} }
    }));
    const db = await new Promise((resolve,reject) => {
      const request = indexedDB.open("replay-focus-clock-attachments",1);
      request.onupgradeneeded = () => request.result.createObjectStore("documents");
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
    });
    await new Promise(resolve => {
      const tx = db.transaction("documents","readwrite");
      tx.objectStore("documents").put(new Uint8Array([10,20,30]).buffer,"asset-legacy-plan");
      tx.oncomplete = resolve;
    });
    db.close();
  })()`);
  await reload(page);
  await needle(page, ".timer-face", "75:00");
  assert.equal(await page.js("!!document.querySelector('.new-plan,.source-pane,.import-panel')"), false);
  await page.select(".task-history select", "2026-12-25");
  await needle(page, ".task-items", "历史任务");
  assert.equal(await page.js('document.querySelector(".task-items input").checked'), true);
  await page.select(".task-history select", "2026-12-26");
  await page.fill(".task-add input", "阅读测试论文");
  await page.js("document.querySelector('.task-add input').focus()");
  await key(page, "keyDown", " ", { text: " " });
  await key(page, "keyUp", " ");
  assert.equal(await page.js("document.querySelector('.stage-phase').textContent"), "准备专注");
  await press(page, "Enter");
  await needle(page, ".task-items", "阅读测试论文");
  await page.click(".task-title");
  await needle(page, ".anchor-title", "阅读测试论文");
  assert.deepEqual((await saved(page)).tasks.plans, [originalPlan]);
  assert.deepEqual(await page.js(`(async () => {
    const db = await new Promise(resolve => { const request=indexedDB.open("replay-focus-clock-attachments",1);request.onsuccess=()=>resolve(request.result); });
    const bytes = await new Promise(resolve => { const request=db.transaction("documents").objectStore("documents").get("asset-legacy-plan");request.onsuccess=()=>resolve(request.result); });
    db.close();
    return [...new Uint8Array(bytes)];
  })()`), [10, 20, 30]);

  for (const [index, [focus, long, continuous]] of [[45, 10, false], [60, 15, true], [90, 20, false]].entries()) {
    await page.click(".stage-tools .settings-open");
    assert.equal(await page.js('document.querySelector(".advanced-settings").open'), false);
    assert.equal(await page.js('Array.from(document.querySelectorAll(".form-grid input")).every(input=>input.min==="0.1" && input.step==="0.1")'), true);
    await page.click(`.preset-list button:nth-child(${index + 1})`);
    await page.click('.settings-dialog [type=submit]');
    const model = await saved(page);
    assert.deepEqual({ ...model.timer.settings, continuous: model.timer.continuous }, { focus, long, min: 7, max: 15, micro: 20, continuous });
  }
  await page.click(".stage-tools .settings-open");
  assert.equal(await page.js('document.querySelector(".settings-sound select").options.length'), 22);
  const clips = await page.js("ReplayClips.map(({id,label})=>({id,label}))");
  const signatures = new Set();
  for (const [index, clip] of [...clips, { id: "original", label: "原版短音" }].entries()) {
    await page.select(".settings-sound select", clip.id);
    await page.click(".preview-cue");
    await wait(async () => (await page.js("testSounds.length")) === index + 1, clip.label);
    const actual = await newest(page);
    await needle(page, ".cue-status", clip.label);
    signatures.add(JSON.stringify(actual));
  }
  assert.equal(signatures.size, 21);
  assert.equal((await newest(page)).frequency, 740);
  await page.select(".settings-sound select", "random");
  await page.click(".preview-cue");
  await wait(() => page.js("testSounds.length === 22"), "首个随机音");
  const firstCue = await newest(page);
  await page.click(".preview-cue");
  await wait(() => page.js("testSounds.length === 23"), "相邻去重随机音");
  assert.notDeepEqual(await newest(page), firstCue);
  assert.equal((await newest(page)).frequency, 740, "随机池包含原提示音");
  await page.click(".settings-dialog .dialog-close");
  console.log("三组预设、旧计划及 IndexedDB 原件保留、输入键盘隔离及 21 个实际音效通过");

  await settings(page, short);
  await page.screenshot(".build-cache/web-desktop-idle.png");
  await focusPage(page);
  await press(page, " ");
  assert.equal(await page.js('document.querySelector(".work-panel").hidden && document.querySelector(".work-panel").inert'), true);
  await page.screenshot(".build-cache/web-desktop-running.png");
  await jump(page, 6000);
  await wait(() => shown(page, ".accept-micro"), "微休待确认");
  assert.equal(await page.js('document.querySelectorAll(".micro-dot[data-status=pending]").length'), 1);
  assert.equal(await page.js('document.querySelector(".timeline-protection").title'), "末段保护 0.3 分钟");
  await page.click(".stage-tools .settings-open");
  await page.click(".preset-list button:nth-child(2)");
  await page.click('.settings-dialog [type=submit]');
  await wait(() => page.js('!document.querySelector(".settings-dialog").open && document.activeElement?.classList.contains("settings-open")'), "设置关闭并恢复焦点");
  assert.equal((await saved(page)).timer.run.settings.focus, 0.6);
  assert.equal((await saved(page)).web.round.continuous, false);
  await focusPage(page);
  await key(page, "rawKeyDown", "Enter");
  await key(page, "rawKeyDown", "Enter", { autoRepeat: true });
  await key(page, "keyUp", "Enter");
  await wait(() => shown(page, ".rest-copy"), "进入低刺激微休");
  await needle(page, ".rest-copy", "闭眼放空或远眺，勿切换窗口");
  await page.screenshot(".build-cache/web-desktop-calm.png");
  assert.equal((await saved(page)).web.round.confirmed, 1);
  assert.equal(await page.js('document.querySelectorAll(".micro-dot[data-status=confirmed]").length'), 1);
  await jump(page, 500);
  await needle(page, ".stage-phase", "专注");
  await focusPage(page);
  await press(page, " ");
  await needle(page, ".stage-phase", "已暂停");
  assert.equal(await shown(page, ".work-panel"), true);
  const gap = (await saved(page)).web.round.pause.focusEnds;
  await jump(page, 2000);
  await reload(page);
  assert.equal((await saved(page)).web.round.pause.focusEnds, gap);
  await focusPage(page);
  await press(page, " ");
  await jump(page, 29500);
  await needle(page, ".stage-phase", "长休");
  await jump(page, 30000);
  await needle(page, ".settlement .stamp", "完整巩固");
  await page.click(".energy-options button:first-child");
  assert.equal((await saved(page)).web.settlements[0].energy, "心流");
  assert.equal((await saved(page)).web.settlements[0].quality, "Solid");
  assert.equal(await page.js("testSounds.length"), 0, "刷新后睡眠推进没有追赶提示");

  await settings(page, short);
  await page.click(".clock-toggle");
  await jump(page, 36000);
  await needle(page, ".stage-phase", "长休");
  const { targetId: otherId } = await browser.send("Target.createTarget", { url: "data:text/html,<title>other</title>" });
  const otherPage = await attach(browser, otherId);
  await browser.send("Target.activateTarget", { targetId: otherId });
  await otherPage.send("Page.bringToFront");
  await wait(() => page.js("document.hidden"), "真实 Chrome 切换到不同标签");
  await jump(page, 16000);
  await browser.send("Target.activateTarget", { targetId: page.targetId });
  await page.send("Page.bringToFront");
  await wait(async () => (await saved(page)).web.round.disturbances === 1, "长休离开超过 15 秒只记一次");
  await page.click(".skip-rest");
  await needle(page, ".settlement .stamp", "已学习");
  assert.equal((await saved(page)).web.settlements.at(-1).disturbances, 1);
  await browser.send("Target.closeTarget", { targetId: otherId });

  await page.click(".clock-toggle");
  await jump(page, 2000);
  await page.click(".break-toggle");
  await needle(page, ".break-toggle", "回来继续");
  await page.click(".break-reasons button:first-child");
  await page.click(".break-note");
  await page.fill(".note-dialog input", "临时来电 & #会议");
  await page.click('.note-dialog [type="submit"]');
  const began = (await saved(page)).report.active.start;
  await jump(page, 20000);
  await reload(page);
  await needle(page, ".break-toggle", "回来继续");
  await page.click(".break-toggle");
  const completed = (await saved(page)).report.interruptions.at(-1);
  assert.equal(completed.end - began, 20000);
  assert.equal((await saved(page)).web.interruptionInfo[completed.id].reason, "外部打断");
  const point = await page.js(`(() => {const r=document.querySelector(".hold-reset").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point });
  await sleep(220);
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point });
  assert.equal(await page.js('document.querySelector(".abandon-dialog").open'), false);
  await page.js('document.querySelector(".hold-reset").focus()');
  await key(page, "rawKeyDown", " ");
  await wait(() => page.js('document.querySelector(".abandon-dialog").open'), "键盘按住 2.5 秒");
  await key(page, "keyUp", " ");
  await page.click(".abandon-reasons button:last-child");
  await needle(page, ".settlement .stamp", "中途折断");
  assert.equal((await saved(page)).web.settlements.length, 3);
  assert.equal((await saved(page)).web.settlements.at(-1).reason, "走神");
  console.log("运行态布局、阶段快捷键、预设下轮生效、真实切标签、三档结算与重置长按通过");

  await page.click(".stage-tools .settings-open");
  await page.click(".settings-checks [name=dial]");
  await page.click(".settings-checks [name=seconds]");
  await page.click(".settings-dialog .dialog-close");
  await page.click(".float-open");
  await wait(() => page.js("!!window.documentPictureInPicture?.window?.document.querySelector('.dial-face')"), "Chrome 原生浮窗");
  const floatTarget = await wait(async () => (await browser.send("Target.getTargets")).targetInfos.find(item => item.openerId === page.targetId), "浮窗目标");
  const float = await attach(browser, floatTarget.targetId);
  await float.click(".dial-face");
  await needle(float, ".dial-exact", "本地");
  assert.equal(await shown(float, ".dial-second"), true);
  await float.click(".float-close");

  await page.click("#report-tab");
  await needle(page, ".report-rounds", "中途折断");
  await needle(page, ".report-interruptions", "外部打断");
  await browser.send("Browser.setDownloadBehavior", { behavior: "deny" });
  await page.click(".export-pdf");
  await wait(() => shown(page, ".pdf-download"), "下载中文日报 PDF");
  const pdf = await page.js(`(async () => {
    const link=document.querySelector(".pdf-download");
    return {name:link.download,text:new TextDecoder().decode(await (await fetch(link.href)).arrayBuffer())};
  })()`);
  assert.equal(pdf.name, "重放专注钟日报-2026-12-27.pdf");
  assert.match(pdf.text, /^%PDF-1\.4/);
  const unicodeHex = value => [...value].map(char => char.charCodeAt(0).toString(16).padStart(4, "0")).join("").toUpperCase();
  assert.ok(pdf.text.includes(unicodeHex("休息受干扰")));
  assert.ok(pdf.text.includes(unicodeHex("临时来电")));
  await browser.send("Browser.grantPermissions", { origin: new URL(site).origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  await page.click(".copy-markdown");
  await needle(page, ".report-message", "已复制 Markdown");
  const markdown = await page.js("navigator.clipboard.readText()");
  assert.match(markdown, /### 重放专注钟日报 2026-12-27/);
  assert.match(markdown, /临时来电 & #会议/);
  await page.js(`document.addEventListener("click",event=>{
    if(event.target.href?.startsWith("obsidian://")) { globalThis.uriRequested=event.target.href;event.preventDefault(); }
  },true)`);
  await page.click(".open-vault");
  await needle(page, ".vault-help", "今日日记");
  await page.fill(".vault-dialog input", "测试 库&主题#日记");
  await page.click('.vault-dialog [type="submit"]');
  const uri = new URL(await page.js("uriRequested"));
  assert.equal(uri.hostname, "daily");
  assert.equal(uri.searchParams.get("vault"), "测试 库&主题#日记");
  for (const [name, value] of Object.entries({ append: "true", heading: "Focus", spacing: "newline" })) assert.equal(uri.searchParams.get(name), value);
  assert.match(uri.searchParams.get("content"), /2026-12-27\n/);
  assert.equal((await saved(page)).web.vault, "测试 库&主题#日记");
  console.log("指针和红秒针浮窗同步、跨日打断、日报 PDF、真实剪贴板和 URI 参数通过");

  await page.send("Emulation.setDeviceMetricsOverride", { width: 768, height: 900, deviceScaleFactor: 2, mobile: false });
  assert.equal(await page.js("document.documentElement.scrollWidth === innerWidth"), true);
  await page.screenshot(".build-cache/web-tablet-report.png");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await page.js("void Object.defineProperty(navigator,'userAgent',{value:'iPhone'})");
  await page.click(".dial-face", true);
  await needle(page, ".dial-exact", "本地");
  await page.click(".float-open", true);
  await wait(() => page.js("!!document.querySelector('.web-inline')"), "移动页内浮窗");
  await page.click(".web-inline .float-close", true);
  assert.equal(await page.js("document.documentElement.scrollWidth === innerWidth"), true);
  await page.screenshot(".build-cache/web-mobile-report.png");
  await page.click(".clock-toggle", true);
  assert.equal(await page.js('document.querySelector(".work-panel").hidden'), true);
  // 触屏长按 2.5 秒触发重置弹窗，短按取消
  const touchPt = await page.js(`(() => {const r=document.querySelector(".hold-reset").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await page.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...touchPt, id: 1 }] });
  await sleep(300);
  await page.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  assert.equal(await page.js('document.querySelector(".abandon-dialog").open'), false);
  await page.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...touchPt, id: 2 }] });
  await wait(() => page.js('document.querySelector(".abandon-dialog").open'), "触屏长按 2.5 秒");
  await page.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.click(".close-abandon", true);
  await page.click(".clock-toggle", true);
  assert.equal(await shown(page, ".work-panel"), true);
  console.log("768px 平板、390px 触屏、页内浮窗、触屏长按及暂停后恢复布局通过");

  const local = await open(pathToFileURL(process.cwd() + "/index.html").href);
  await needle(local, ".timer-face", "45:00");
  await local.click(".stage-tools .settings-open");
  assert.equal(await local.js('document.querySelector(".settings-sound select").options.length'), 22);
  await local.click(".preview-cue");
  await wait(() => local.js("testSounds.length === 1"), "离线 HTML 提示音");
  console.log("单文件离线入口通过");
} finally {
  await browser.send("Browser.close").catch(() => {});
  browser.close();
}
