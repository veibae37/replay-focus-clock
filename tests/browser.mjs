import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { attach, connect, sleep, wait, watchAudio } from "./cdp.mjs";
import { verifyWebImports, fixture } from "./imports.mjs";
import { verifyReports } from "./reports-browser.mjs";

const browser = await connect(process.argv[2]);
const site = process.argv[3];
const ready = page => wait(() => page.js('document.querySelector("#main-view .timer span")?.textContent'), "页面计时器加载");
async function open(url) {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const page = await attach(browser, targetId);
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: watchAudio + `
    globalThis.testTime = Number(sessionStorage.getItem("test-now")) || new Date(2026, 11, 26, 10).getTime();
    Date.now = () => testTime;
  ` });
  await page.send("Page.navigate", { url });
  await ready(page);
  await page.send("Page.bringToFront");
  await sleep(250);
  return page;
}
const count = page => page.js("testSounds.length");
const signature = page => page.js("testSounds.at(-1)");
const jump = (page, ms) => page.js(`testTime += ${ms}; sessionStorage.setItem("test-now", testTime);`);
const phase = (page, expected) => wait(() => page.js(`document.querySelector("#main-view .clock-card").dataset.phase === "${expected}"`), expected);

try {
  console.log((await browser.send("Browser.getVersion")).product);
  const direct = await open(site.slice(0, -1));
  assert.equal(await direct.getText(".timer span"), "90:00");
  assert.equal((await fetch(site + "assets/audio.js")).status, 200);
  const page = await open(site);
  assert.equal(await page.getText(".timer span"), "90:00");
  assert.equal(await page.js('performance.getEntriesByType("resource").filter(entry => entry.name.endsWith("/assets/audio.js")).length'), 1);
  assert.equal(await page.js('document.querySelector(".cue-select").value'), "random");
  const options = await page.js("ReplayClips.map(({id,label}) => ({id,label}))");
  const signatures = new Map();
  for (const option of options) {
    const before = await count(page);
    await page.select(".cue-select", option.id);
    await page.click(".preview-cue");
    await wait(async () => (await count(page)) === before + 1, option.label);
    const heard = await signature(page);
    const expected = await page.js(`(async () => {
      const clip = ReplayClips.find(item => item.id === ${JSON.stringify(option.id)});
      const context = new OfflineAudioContext(1, 1, ${heard.rate});
      const audio = await context.decodeAudioData(Uint8Array.from(atob(clip.wav), char => char.charCodeAt(0)).buffer);
      const data = audio.getChannelData(0);
      let signature = 0;
      for (let i = 0; i < data.length; i += 5) signature += data[i] * (i + 1);
      return { length: data.length, signature };
    })()`);
    assert.equal(heard.length, expected.length);
    assert.ok(Math.abs(heard.signature - expected.signature) < 0.01);
    assert.equal(await page.getText(".cue-status"), "试听 · " + option.label);
    signatures.set(heard.signature, option.id);
  }
  assert.equal(signatures.size, 20);
  await page.select(".cue-select", "original");
  await page.click(".preview-cue");
  await wait(async () => (await signature(page)).frequency === 740, "740 Hz 原版短音");
  await page.select(".cue-select", "random");
  let last;
  for (let i = 0; i < 10; i++) {
    const before = await count(page);
    await page.click(".preview-cue");
    await wait(async () => (await count(page)) === before + 1, "随机试听");
    const id = signatures.get((await signature(page)).signature);
    assert.ok(id && id !== last);
    last = id;
  }
  await page.click(".mute-cue");
  assert.equal(await page.js('document.querySelector(".preview-cue").disabled'), true);
  await page.click(".mute-cue");
  console.log("/clock/ 及相对音效资源通过，20 个实际播放波形均匹配，原声和随机不连播通过");

  const taskCrud = async (tab, touch) => {
    await tab.fill(".new-task input", '<img src=x onerror="throw 42">');
    await tab.click(".new-task button", touch);
    assert.equal(await tab.js("document.querySelectorAll('.task-list img').length"), 0);
    await tab.click(".task-list .task-actions button", touch);
    await tab.fill(".work-edit [name=text]", "阅读一篇论文");
    await tab.click(".work-edit [type=submit]", touch);
    await tab.click(".task-list input", touch);
    assert.equal(await tab.getText(".task-list .item-title"), "阅读一篇论文");
    assert.equal(await tab.js("document.querySelector('.task-list input').checked"), true);
    await tab.fill(".new-task input", "删除测试");
    await tab.click(".new-task button", touch);
    await tab.click(".task-list li:last-child .task-actions button:last-child", touch);
    assert.equal(await tab.js("document.querySelector('.task-list').children.length"), 1);
    assert.equal(await tab.js("document.querySelector('.task-date').options.length"), 7);
    await tab.select(".task-date", "2026-12-25");
    assert.equal(await tab.getText(".task-empty"), "这天没有任务。");
    assert.equal(await tab.js("document.querySelector('.new-task').hidden"), true);
    await tab.fill(".new-plan [name=text]", "整理阅读笔记");
    await tab.fill(".new-plan [name=due]", "2027-01-10");
    await tab.click(".new-plan button", touch);
    await tab.click(".plan-list .task-actions button", touch);
    await tab.fill(".work-edit [name=text]", "整理两篇论文");
    await tab.click(".work-edit [type=submit]", touch);
    assert.equal(await tab.getText(".plan-list time"), "2027-01-10");
    await tab.click(".plan-list .task-actions button:last-child", touch);
    await tab.click(".plan-list input", touch);
    assert.equal(await tab.getText(".task-list li:last-child .item-title"), "整理两篇论文");
    assert.equal(await tab.js("document.querySelector('.plan-list input').checked"), true);
    await tab.send("Page.reload");
    await ready(tab);
    assert.equal(await tab.getText(".task-list .item-title"), "阅读一篇论文");
    assert.equal(await tab.js("document.querySelector('.task-list input').checked"), true);
    assert.equal(await tab.getText(".plan-list .item-title"), "整理两篇论文");
    await jump(tab, 24 * 60 * 60000);
    await wait(() => tab.js("document.querySelector('.task-date').value === '2026-12-27'"), "跨天刷新");
    assert.equal(await tab.getText(".task-empty"), "今天还没有任务。");
    await tab.select(".task-date", "2026-12-26");
    assert.equal(await tab.getText(".task-list .item-title"), "阅读一篇论文");
    assert.equal(await tab.js("document.querySelector('.task-list input').disabled"), true);
  };
  await taskCrud(page, false);
  console.log("桌面任务录入、编辑、勾选、删除、历史、计划及跨天/刷新持久通过");

  await page.click(".timer");
  for (const [name, value] of Object.entries({ focus: 0.6, long: 0.1, min: 0.1, max: 0.1, micro: 2 })) {
    await page.fill(`dialog input[name=${name}]`, value);
  }
  await page.click('dialog [type="submit"]');
  await page.click(".toggle");
  await jump(page, 1000);
  await page.click(".toggle");
  assert.equal(await page.getText(".timer span"), "00:35");
  await jump(page, 15000);
  await page.click(".toggle");
  await jump(page, 5000);
  await phase(page, "micro");
  await wait(() => count(page), "微休提示音");
  await page.click(".skip-active");
  await phase(page, "focus");
  await jump(page, 6000);
  await phase(page, "micro");
  await jump(page, 2000);
  await phase(page, "focus");
  await jump(page, 22000);
  await phase(page, "long");
  await jump(page, 6000);
  await phase(page, "done");
  await page.click(".reset");
  await page.click(".switch");
  const before = await count(page);
  await page.click(".toggle");
  await jump(page, 6000);
  await wait(() => page.js("!document.querySelector('.pending').hidden"), "连续待休标记");
  await page.click(".accept");
  await phase(page, "micro");
  assert.equal(await count(page), before);
  assert.equal(await page.js("document.querySelector('.preview-cue').disabled"), true);
  await jump(page, 30000);
  await phase(page, "waiting");
  await page.click(".toggle");
  await phase(page, "long");
  console.log("修改、暂停恢复、微休跳过与自动返回、普通/连续长休及静音通过");

  const file = await open(pathToFileURL(process.cwd() + "/index.html").href);
  await file.click(".preview-cue");
  await wait(() => count(file), "离线音效");
  await file.click(".float-button");
  await wait(() => file.js("!!window.documentPictureInPicture?.window?.document.querySelector('.timer')"), "原生系统浮窗");
  const target = await wait(async () => (await browser.send("Target.getTargets")).targetInfos.find(item => item.openerId === file.targetId), "浮窗窗口");
  const pip = await attach(browser, target.targetId);
  await pip.click(".timer");
  await pip.fill('dialog [name="focus"]', 45);
  await pip.click('dialog [type="submit"]');
  assert.equal(await file.getText(".timer span"), "45:00");
  await pip.click(".collapse");
  console.log("离线 HTML 试听、Chrome 原生浮窗和设置同步通过");
  await file.fileInput(".import-file", [fixture("plan.md")]);
  await wait(async () => (await file.getText(".document-body")).includes("合成 Markdown 计划"), "离线 HTML 附件导入");
  await file.send("Page.reload");
  await ready(file);
  await wait(() => file.js("document.querySelector('.plan-list .item-title')?.textContent === '合成 Markdown 计划'"), "离线 HTML 附件持久");
  await file.click(".plan-list .task-actions button:nth-child(2)");
  await wait(async () => (await file.getText(".document-body")).includes("合成 Markdown 计划"), "离线 HTML 附件重开");
  console.log("直接打开离线 HTML 可导入并重新打开本机 Markdown");

  const mobile = await open(pathToFileURL(process.cwd() + "/index.html").href);
  await mobile.js("localStorage.removeItem('replay-focus-clock.v2')");
  await mobile.send("Page.reload");
  await ready(mobile);
  await mobile.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await mobile.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await mobile.js("void Object.defineProperty(navigator,'userAgent',{ value:'iPhone' })");
  await mobile.click(".float-button", true);
  assert.equal(await mobile.js("!document.querySelector('#inline-view').hidden"), true);
  await mobile.click(".collapse", true);
  await taskCrud(mobile, true);
  assert.equal(await mobile.js("document.documentElement.scrollWidth === innerWidth"), true);
  console.log("390 像素触屏、页内悬浮和任务流程通过");

  const legacy = await open(site + "?legacy");
  await legacy.js(`localStorage.removeItem("replay-focus-clock.v2"); localStorage.setItem("replay-focus-clock.v1", JSON.stringify({
    settings: { focus: 66, long: 20, min: 7, max: 15, micro: 20 }, run: null, continuous: true, muted: false
  }));`);
  await legacy.send("Page.reload");
  assert.equal(await ready(legacy), "66:00");
  assert.equal(await legacy.js("document.querySelector('.switch').getAttribute('aria-checked')"), "true");
  console.log("初版 Web 保存格式迁移通过");
  await verifyWebImports(await open(site));
  await verifyReports(browser, await open(site));
} finally {
  await browser.send("Browser.close").catch(() => {});
  browser.close();
}
