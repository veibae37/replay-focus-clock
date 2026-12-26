import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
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

function key(page, type, k, extra = {}) {
  const keys = { " ": ["Space", 32], Enter: ["Enter", 13] };
  return page.send("Input.dispatchKeyEvent", { type, key: k, code: keys[k][0], windowsVirtualKeyCode: keys[k][1], ...extra });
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

  // 1. Corrupt localStorage backup + recovery
  await page.js(`localStorage.setItem("${dataKey}", "{corrupted-json")`);
  await reload(page);
  await needle(page, ".timer-face", "45:00");
  assert.equal(await page.js(`Object.keys(localStorage).some(k => k.startsWith("${dataKey}.corrupted."))`), true, "损坏数据应先备份");
  assert.equal(await page.js('document.querySelector(".workbench-shell").dataset.tickMode'), "idle", "空闲态不空转 200ms");

  // 2. Principle dialog + Xiaonai default video & fallback
  await page.click(".principle-open");
  assert.ok(await page.js('document.querySelector(".principle-dialog p").textContent.length < 100'));
  assert.equal(await page.js(`document.querySelectorAll('.principle-dialog a[href^="https://doi.org/"]').length`), 3);
  await page.click(".principle-dialog button");
  assert.equal(await page.js('document.querySelector(".pet-media").dataset.blend'), "multiply");
  await wait(() => page.js('document.querySelector(".pet-media .pet-video").currentSrc.includes("xiaonai-idle.mp4")'), "小🥛默认视频加载");
  // Trigger video error to verify automatic fallback to xiaonai-static.jpg
  await page.js('document.querySelector(".pet-media .pet-video").onerror()');
  await wait(() => page.js('!document.querySelector(".pet-media .pet-image").hidden && document.querySelector(".pet-media .pet-image").naturalWidth > 0'), "小🥛静态图回退");

  // 3. Modular free layout: presets, remove/re-add, resize, keyboard reorder, drag-and-drop, persistence
  await page.click(".site-nav .layout-edit-toggle");
  await wait(() => shown(page, ".layout-toolbar"), "进入布局编辑态");
  assert.equal(await page.js('document.querySelector(\'[data-module="clock"] .module-remove\').hidden'), true, "时钟不可移除");
  await page.click('.layout-presets button[data-preset="zen"]');
  assert.deepEqual(await page.js('Array.from(document.querySelectorAll(".module-card")).map(n => n.dataset.module + ":" + n.dataset.size)'), ["clock:L", "desk-pet:S"]);
  await page.click('.layout-presets button[data-preset="standard"]');
  assert.deepEqual(await page.js('Array.from(document.querySelectorAll(".module-card")).map(n => n.dataset.module + ":" + n.dataset.size)'), ["clock:M", "today-tasks:M", "desk-pet:S"]);
  await page.click('.layout-presets button[data-preset="full"]');
  assert.equal(await page.js('document.querySelectorAll(".module-card").length'), 5);
  await page.click('[data-module="interruptions"] .module-remove');
  assert.equal(await page.js('document.querySelectorAll(".module-card").length'), 4);
  await needle(page, ".layout-add-list", "打断记录");
  await page.click(".layout-add-list button");
  assert.equal(await page.js('document.querySelectorAll(".module-card").length'), 5);
  await page.click('[data-module="clock"] .size-btn[data-size="L"]');
  assert.equal(await page.js('document.querySelector(\'[data-module="clock"]\').dataset.size'), "L");
  // Keyboard reorder: move desk-pet up
  await page.click('[data-module="desk-pet"] .module-up');
  // Drag-and-drop reorder: move desk-pet onto clock
  await page.js(`(() => {
    const src = document.querySelector('[data-module="desk-pet"] .module-drag');
    const dst = document.querySelector('[data-module="clock"]');
    const dt = new DataTransfer();
    src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
    dst.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    dst.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    src.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
  })()`);
  assert.equal(await page.js('document.querySelector(".module-card").dataset.module'), "desk-pet");
  await page.click(".layout-done");
  await reload(page);
  assert.equal(await page.js('document.querySelector(".module-card").dataset.module'), "desk-pet", "自定义布局顺序跨刷新保留");
  assert.equal(await page.js('document.querySelector(\'[data-module="clock"]\').dataset.size'), "L", "模块尺寸跨刷新保留");
  // Restore full preset cleanly for remaining tests
  await page.click(".site-nav .layout-edit-toggle");
  await page.click('.layout-presets button[data-preset="full"]');
  await page.click(".layout-done");
  console.log("损坏备份、空闲降频、小🥛回退及模块化布局增删/缩放/拖拽/预设/持久化通过");

  // 4. Legacy plans & IndexedDB preservation + task history + anchor + storage sync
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
  await page.select(".task-history select", "2026-12-25");
  await needle(page, ".task-items", "历史任务");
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

  // Cross-tab storage sync test
  await page.js(`(() => {
    const cur = JSON.parse(localStorage.getItem("${dataKey}"));
    cur.timer.settings.focus = 50;
    const raw = JSON.stringify(cur);
    localStorage.setItem("${dataKey}", raw);
    window.dispatchEvent(new StorageEvent("storage", { key: "${dataKey}", newValue: raw }));
  })()`);
  await needle(page, ".timer-face", "50:00");

  // 5. Three presets, muted/continuous preview toast, 21 sounds, custom transparent pet upload & reset
  for (const [index, [focus, long, continuous]] of [[45, 10, false], [60, 15, true], [90, 20, false]].entries()) {
    await page.click(".stage-tools .settings-open");
    assert.equal(await page.js('document.querySelector(".advanced-settings").open'), false);
    assert.equal(await page.js('Array.from(document.querySelectorAll(".form-grid input")).every(input=>input.min==="0.1" && input.step==="0.1")'), true);
    await page.click(`.preset-list button:nth-child(${index + 1})`);
    await page.click('.settings-dialog [type=submit]');
    const model = await saved(page);
    assert.deepEqual({ ...model.timer.settings, continuous: model.timer.continuous }, { focus, long, min: 7, max: 15, micro: 20, continuous });
  }
  // Muted preview toast check
  await page.click(".mute-toggle");
  await page.click(".stage-tools .settings-open");
  await page.click(".preview-cue");
  await needle(page, ".toast-bar", "已静音");
  await page.click(".settings-dialog .dialog-close");
  await page.click(".mute-toggle");

  // All 21 fixed sounds (1 hit each, original gain) + random pool (4 rhythmic hits, +5.5 dB, 1.59-1.73 s, adjacent dedup)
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
    assert.ok(actual.outPeak < 0.2, `Fixed clip peak should remain baseline: ${actual.outPeak}`);
    signatures.add(actual.kind === "sine" ? `sine-${actual.frequency}` : `${actual.length}-${Math.round(actual.signature * 1000)}`);
  }
  assert.equal(signatures.size, 21);
  await page.select(".settings-sound select", "random");
  const beforeRand1 = await page.js("testSounds.length");
  await page.click(".preview-cue");
  await wait(() => page.js(`testSounds.length === ${beforeRand1 + 4}`), "首个随机增强提示（4 拍）");
  const rand1 = await page.js(`testSounds.slice(${beforeRand1})`);
  const span1 = (rand1.at(-1).when + rand1.at(-1).duration) - rand1[0].when;
  const peak1 = Math.max(...rand1.map(h => h.outPeak));
  assert.ok(span1 >= 1.55 && span1 <= 1.85, `Random audible span out of target: ${span1}`);
  assert.ok(peak1 >= 0.25 && peak1 <= 0.4, `Random peak out of safe +4..+6 dB range: ${peak1}`);
  const beforeRand2 = await page.js("testSounds.length");
  await page.click(".preview-cue");
  await wait(() => page.js(`testSounds.length === ${beforeRand2 + 4}`), "相邻去重随机增强提示（4 拍）");
  const rand2 = await page.js(`testSounds.slice(${beforeRand2})`);
  const span2 = (rand2.at(-1).when + rand2.at(-1).duration) - rand2[0].when;
  const peak2 = Math.max(...rand2.map(h => h.outPeak));
  assert.ok(span2 >= 1.55 && span2 <= 1.85, `Second random audible span out of target: ${span2}`);
  assert.ok(peak2 >= 0.25 && peak2 <= 0.4, `Second random peak out of safe range: ${peak2}`);
  assert.notEqual(rand2[0].signature ?? rand2[0].frequency, rand1[0].signature ?? rand1[0].frequency, "随机相邻不重复");

  // Custom transparent PNG avatar upload -> blend normal -> persists across reload -> restore default
  await page.js(`(async () => {
    const c = document.createElement("canvas"); c.width = 32; c.height = 32;
    const x = c.getContext("2d"); x.fillStyle = "#AA352B"; x.fillRect(8, 8, 16, 16);
    const blob = await new Promise(r => c.toBlob(r, "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "custom-alpha.png", { type: "image/png" }));
    const input = document.querySelector(".pet-upload-input");
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await wait(() => page.js('document.querySelector(".pet-media").dataset.blend === "normal"'), "透明自定义形象自动切换 normal 混合");
  await page.click(".settings-dialog .dialog-close");
  await reload(page);
  await wait(() => page.js('document.querySelector(".pet-media").dataset.blend === "normal"'), "自定义桌宠形象跨刷新持久化");
  await page.click(".stage-tools .settings-open");
  await page.click(".pet-reset-btn");
  await wait(() => page.js('document.querySelector(".pet-media").dataset.blend === "multiply"'), "恢复默认小🥛 multiply 融合");
  await page.click(".settings-dialog .dialog-close");
  console.log("三组预设、跨页同步、静音试听 Toast、21 音效及透明自定义桌宠与恢复通过");

  // 6. Running Zen layout, tickMode fast/idle, micro-break Enter, calm rest bubble, Solid settlement bubble
  await settings(page, short);
  await page.screenshot(".build-cache/v06-desktop-idle.png");
  await focusPage(page);
  await press(page, " ");
  assert.equal(await page.js('document.querySelector(".workbench-shell").dataset.tickMode'), "fast");
  assert.equal(await page.js('document.querySelector(\'[data-module="today-tasks"]\').hidden && document.querySelector(\'[data-module="today-tasks"]\').inert'), true);
  assert.equal(await page.js('document.querySelector(".pet-bubble").hidden && document.querySelector(".pet-panel").dataset.breathing === "true"'), true);
  await page.screenshot(".build-cache/v06-desktop-running.png");
  const beforeOfficialCue = await page.js("testSounds.length");
  await jump(page, 6000);
  await wait(() => shown(page, ".accept-micro"), "微休待确认");
  await wait(() => page.js(`testSounds.length === ${beforeOfficialCue + 4}`), "正式计时触发随机微休（4 拍增强）");
  const officialHits = await page.js(`testSounds.slice(${beforeOfficialCue})`);
  const officialSpan = (officialHits.at(-1).when + officialHits.at(-1).duration) - officialHits[0].when;
  const officialPeak = Math.max(...officialHits.map(h => h.outPeak));
  assert.ok(officialSpan >= 1.55 && officialSpan <= 1.85, `Official micro-break span: ${officialSpan}`);
  assert.ok(officialPeak >= 0.25 && officialPeak <= 0.4, `Official micro-break peak: ${officialPeak}`);
  console.log(`正式随机微休实测：${officialHits.length} 拍，可听总长 ${officialSpan.toFixed(3)}s，输出峰值 ${officialPeak.toFixed(4)} (${(20 * Math.log10(officialPeak)).toFixed(2)} dBFS)`);
  await focusPage(page);
  await key(page, "rawKeyDown", "Enter");
  await key(page, "rawKeyDown", "Enter", { autoRepeat: true });
  await key(page, "keyUp", "Enter");
  await wait(() => shown(page, ".rest-copy"), "进入低刺激微休");
  await needle(page, ".pet-bubble", "闭眼放空，别切屏");
  await page.screenshot(".build-cache/v06-desktop-calm.png");
  await jump(page, 500);
  await needle(page, ".stage-phase", "专注");
  await focusPage(page);
  await press(page, " ");
  await needle(page, ".stage-phase", "已暂停");
  assert.equal(await page.js('document.querySelector(".workbench-shell").dataset.tickMode'), "idle", "暂停后停止 200ms 轮询");
  await focusPage(page);
  await press(page, " ");
  await jump(page, 29500);
  await needle(page, ".stage-phase", "长休");
  await jump(page, 30000);
  await needle(page, ".settlement .stamp", "完整巩固");
  await needle(page, ".pet-bubble", "稳稳巩固");
  await page.click(".energy-options button:first-child");

  // 7. Real tab switch >15s disturbance + skip long -> Encoded
  await settings(page, short);
  await page.click(".clock-toggle");
  await jump(page, 36000);
  await needle(page, ".stage-phase", "长休");
  await browser.send("Target.activateTarget", { targetId: direct.targetId });
  await direct.send("Page.bringToFront");
  await wait(() => page.js("document.hidden"), "真实 Chrome 切换到不同标签");
  await jump(page, 16000);
  await browser.send("Target.activateTarget", { targetId: page.targetId });
  await page.send("Page.bringToFront");
  await wait(async () => (await saved(page)).web.round.disturbances === 1, "长休离开超过 15 秒只记一次");
  await page.click(".skip-rest");
  await needle(page, ".settlement .stamp", "已学习");

  // 8. Interruption module + 2.5s keyboard hold -> Interrupted
  await page.click(".clock-toggle");
  await jump(page, 2000);
  await page.click(".break-toggle");
  await page.click(".break-reasons button:first-child");
  await page.click(".break-note");
  await page.fill(".note-dialog input", "临时来电 & #会议");
  await page.click('.note-dialog [type="submit"]');
  await jump(page, 20000);
  await reload(page);
  await needle(page, ".break-toggle", "回来继续");
  await page.click(".break-toggle");
  await needle(page, ".interrupt-module-list", "临时来电 & #会议");
  await page.js('document.querySelector(".hold-reset").focus()');
  await key(page, "rawKeyDown", " ");
  await wait(() => page.js('document.querySelector(".abandon-dialog").open'), "键盘按住 2.5 秒");
  await key(page, "keyUp", " ");
  await page.click(".abandon-reasons button:last-child");
  await needle(page, ".settlement .stamp", "中途折断");
  console.log("运行态 Zen、桌宠状态气泡、真实切标签干扰、打断模块与长按重置通过");

  // 9. Dual-track Sign-Holding Floating Clock: Track 1 (Document PiP) + Track 2 (Canvas -> captureStream -> Video PiP)
  await page.click(".stage-tools .settings-open");
  await page.js('const r=document.querySelector(\'input[name="floatStyle"][value="sign"]\'); r.checked=true; r.dispatchEvent(new Event("change",{bubbles:true}));');
  await page.click(".settings-dialog .dialog-close");
  assert.equal((await saved(page)).display.floatStyle, "sign", "举牌样式已记住");
  await page.click(".float-open");
  await wait(() => page.js("!!window.documentPictureInPicture?.window?.document.querySelector('.sign-board')"), "Document PiP 小🥛举牌浮窗");
  const signTarget = await wait(async () => (await browser.send("Target.getTargets")).targetInfos.find(item => item.openerId === page.targetId), "举牌浮窗目标");
  const signWin = await attach(browser, signTarget.targetId);
  await needle(signWin, ".sign-digits", "00:36");
  await signWin.screenshot(".build-cache/v06-sign-pip.png");
  await signWin.click(".sign-toggle");
  await needle(page, ".stage-phase", "专注");
  await signWin.click(".sign-toggle");
  await needle(page, ".stage-phase", "已暂停");
  await signWin.click(".sign-close");
  await wait(() => page.js("!window.documentPictureInPicture?.window"), "关闭 Document PiP 举牌浮窗");

  // Track 2 fallback: hide Document PiP API to force Canvas -> captureStream() -> standard Video PiP
  await page.js("void Object.defineProperty(window, 'documentPictureInPicture', { value: undefined, configurable: true })");
  await page.click(".float-open");
  await wait(() => page.js("Boolean(document.pictureInPictureElement && document.pictureInPictureElement.srcObject)"), "Canvas captureStream Video PiP 降级成功");
  await page.click(".float-open");
  await wait(() => page.js("!document.pictureInPictureElement"), "关闭 Video PiP 降级浮窗");
  console.log("Document PiP 小🥛举牌与 Canvas+Video PiP 双轨降级全部通过");

  // 10. Report PDF, Markdown, Obsidian URI & >4000 char auto-fallback to Markdown copy
  await browser.send("Browser.setDownloadBehavior", { behavior: "deny" });
  await browser.send("Browser.grantPermissions", { origin: new URL(site).origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  await page.click(".export-pdf");
  await wait(() => shown(page, ".pdf-download"), "下载中文日报 PDF");
  await page.click(".copy-markdown");
  await needle(page, ".report-message", "已复制 Markdown");
  await page.js(`document.addEventListener("click",event=>{
    if(event.target.href?.startsWith("obsidian://")) { globalThis.uriRequested=event.target.href;event.preventDefault(); }
  },true)`);
  await page.click(".open-vault");
  await page.fill(".vault-dialog input", "测试 库&主题#日记");
  await page.click('.vault-dialog [type="submit"]');
  assert.match(await page.js("uriRequested"), /^obsidian:\/\/daily\?/);

  // Inject huge task list so URI > 4000 chars -> verify auto-fallback copies Markdown & shows guidance toast
  await page.js(`(() => {
    const cur = JSON.parse(localStorage.getItem("${dataKey}"));
    cur.tasks.days["2026-12-27"] = Array.from({ length: 40 }, (_, i) => ({
      id: "big-" + i, text: "超长复盘任务条目第" + i + "项，用于测试超过四千字符URI自动降级为复制Markdown", done: i % 2 === 0
    }));
    const raw = JSON.stringify(cur);
    localStorage.setItem("${dataKey}", raw);
    window.dispatchEvent(new StorageEvent("storage", { key: "${dataKey}", newValue: raw }));
  })()`);
  await page.js("globalThis.uriRequested = null");
  await page.click(".open-vault");
  await page.click('.vault-dialog [type="submit"]');
  await needle(page, ".toast-bar", "超过 4000 字符");
  assert.equal(await page.js("globalThis.uriRequested"), null, "超长 URI 不应触发 obsidian:// 跳转");
  assert.match(await page.js("navigator.clipboard.readText()"), /超长复盘任务条目第0项/);
  console.log("日报 PDF、Markdown、URI 及超长 URI(>4000) 自动降级复制通过");

  // 11. 768px tablet & 390px mobile touch screenshots + zero overflow
  await page.send("Emulation.setDeviceMetricsOverride", { width: 768, height: 900, deviceScaleFactor: 2, mobile: false });
  assert.equal(await page.js("document.documentElement.scrollWidth <= innerWidth"), true);
  await page.screenshot(".build-cache/v06-tablet.png");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await page.js("void Object.defineProperty(navigator,'userAgent',{value:'iPhone'})");
  assert.equal(await page.js("document.documentElement.scrollWidth <= innerWidth"), true);
  await page.click(".float-open", true);
  await wait(() => page.js("!!document.querySelector('.web-inline .sign-board')"), "移动端页内小🥛举牌浮窗");
  await page.screenshot(".build-cache/v06-mobile-sign.png");
  await page.click(".web-inline .sign-close", true);
  console.log("768px 平板与 390px 移动端布局及页内举牌浮窗通过");

  // 12. Standalone offline index.html with inlined Xiaonai + 21 sounds
  const local = await open(pathToFileURL(process.cwd() + "/index.html").href);
  await needle(local, ".timer-face", "45:00");
  assert.equal(await local.js('document.querySelector(".pet-media .pet-video").src.startsWith("data:video/mp4;base64,")'), true, "离线单文件内联小🥛视频");
  console.log("单文件离线入口与内联小🥛通过");
} finally {
  await browser.send("Browser.close").catch(() => {});
  browser.close();
}
