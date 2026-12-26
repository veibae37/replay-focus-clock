import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { attach, wait } from "./cdp.mjs";

const timerPhase = (page, expected) => wait(() => page.js(`document.querySelector(".clock-card").dataset.phase === "${expected}"`), expected);
const text = (page, selector, expected) => wait(async () => (await page.getText(selector)).includes(expected), expected);
const jump = (page, ms) => page.js(`testTime += ${ms}; sessionStorage.setItem("test-now", testTime)`);
const model = page => page.js("JSON.parse(localStorage.getItem('replay-focus-clock.v2'))");

async function settings(page, focus, long, min, max, micro) {
  await page.click(".dial-settings");
  for (const [name, value] of Object.entries({ focus, long, min, max, micro })) await page.fill(`dialog [name="${name}"]`, value);
  await page.click('dialog [type="submit"]');
}

export async function verifyReports(browser, page) {
  await browser.send("Browser.setDownloadBehavior", { behavior: "deny" });
  await page.js(`testTime = new Date(2026, 11, 26, 23, 59, 50).getTime(); sessionStorage.setItem("test-now", testTime);
  localStorage.setItem("replay-focus-clock.v2", JSON.stringify({ tasks: {
    plans: [{ id: "legacy", text: "既有阅读计划", done: false, due: "" }],
    days: { "2026-12-25": [{ id: "older", text: "既有历史任务", done: true }] }
  }}));`);
  await page.send("Page.reload");
  await text(page, ".plan-list", "既有阅读计划");
  assert.equal(await page.js('document.querySelector(".dial-face").hidden'), true);
  await page.click(".display-toggle");
  assert.equal(await page.js('document.querySelector(".dial-second").hidden'), true);
  await page.click(".seconds-toggle");
  assert.equal(await page.js('document.querySelector(".dial-second").hidden'), false);
  await page.click(".clock-dial");
  await text(page, ".dial-exact", "本地 23:59:50");
  await page.click(".clock-dial");
  assert.equal(await page.js('document.querySelector(".dial-exact").hidden'), true);
  await settings(page, 0.6, 0.1, 0.1, 0.1, 2);
  await page.click(".clock-dial");
  await text(page, ".dial-exact", "剩余 00:36");
  await jump(page, 5000);
  await wait(() => page.js('document.querySelector(".dial-exact").hidden'), "确切时间自动收起");
  await jump(page, -5000);
  await page.click(".float-button");
  await wait(() => page.js('!!documentPictureInPicture?.window?.document.querySelector(".clock-dial")'), "指针原生浮窗");
  const target = await wait(async () => (await browser.send("Target.getTargets")).targetInfos.find(item => item.openerId === page.targetId), "浮窗目标");
  const float = await attach(browser, target.targetId);
  await float.click(".clock-dial");
  await text(float, ".dial-exact", "00:36");
  await float.click(".display-toggle");
  assert.equal(await page.js('document.querySelector(".dial-face").hidden'), true);
  await float.click(".display-toggle");
  await float.click(".collapse");
  await page.click(".toggle");
  await jump(page, 4000);
  await page.click(".interrupt-toggle");
  await page.click(".interrupt-note");
  await page.fill('.interrupt-editor [name="note"]', "跨日取快递");
  await page.click('.interrupt-editor [type="submit"]');
  const start = (await model(page)).report.active.start;
  assert.equal(await page.js('document.querySelector(".preview-cue").disabled'), true);
  await jump(page, 20000);
  await page.send("Page.reload");
  await text(page, ".interrupt-toggle", "回来继续");
  assert.equal(await page.js('document.querySelector(".dial-face").hidden || document.querySelector(".dial-second").hidden'), false);
  await text(page, ".timer span", "00:32");
  assert.equal((await model(page)).report.interruptions.length, 0);
  await page.click(".interrupt-toggle");
  const returned = (await model(page)).report.interruptions[0];
  assert.equal(returned.end - start, 20000);
  await jump(page, 2000);
  await timerPhase(page, "micro");
  await jump(page, 2000);
  await timerPhase(page, "focus");
  await jump(page, 28000);
  await timerPhase(page, "long");
  await jump(page, 6000);
  await timerPhase(page, "done");
  const settled = await model(page);
  assert.equal(settled.report.days["2026-12-26"].focusMs, 4000);
  assert.equal(settled.report.days["2026-12-27"].focusMs, 30000);
  assert.equal(settled.report.days["2026-12-27"].focusDone.length, 1);
  assert.equal(settled.report.days["2026-12-27"].cycles.length, 1);
  await page.click(".reset");
  await page.click(".toggle");
  await page.click(".toggle");
  await page.click(".interrupt-toggle");
  await jump(page, 6000);
  await page.click(".interrupt-toggle");
  assert.equal(typeof (await model(page)).timer.run.pausedAt, "number");
  await page.click(".reset");
  await page.click(".plan-list input[type=checkbox]");
  await page.click(".plan-list .task-actions button:last-child");
  await page.click(".task-list input[type=checkbox]");
  await page.click(".interruptions li:first-child button");
  await page.fill('.interrupt-editor [name="note"]', "补记跨日取快递");
  await page.click('.interrupt-editor [type="submit"]');
  await page.select(".report-date", "2026-12-26");
  await text(page, ".interruptions", "补记跨日取快递");
  await text(page, ".interruptions", "当日 0 分 6 秒");
  await page.select(".report-date", "2026-12-25");
  await text(page, ".report-feedback", "旧版任务");
  await page.click(".report-today");
  assert.equal((await model(page)).report.days["2026-12-27"].plansDone[0].text, "既有阅读计划");
  assert.equal((await model(page)).tasks.days["2026-12-27"][0].origin.title, "既有阅读计划");

  await page.js(`const m = JSON.parse(localStorage.getItem("replay-focus-clock.v2"));
    for (let i=1; i<=105; i++) m.tasks.days["2026-12-27"].push({id:"synthetic-"+i,text:"合成中文验证任务第 "+i+" 项，阅读与复盘资料",done:i%2===0});
    localStorage.setItem("replay-focus-clock.v2",JSON.stringify(m));`);
  await page.send("Page.reload");
  await text(page, ".report-metrics", "完整循环");
  await page.click(".report-export");
  await wait(() => page.js('!document.querySelector(".report-download").hidden'), "下载 PDF");
  assert.equal(await page.js('document.querySelector(".report-download").download'), "重放专注钟日报-2026-12-27.pdf");
  const checkPdf = await page.js(`(async () => {
    const bytes = await (await fetch(document.querySelector(".report-download").href)).arrayBuffer();
    const loading = ReplayImportLibs.openPdf(bytes, document);
    const pdf = await loading.promise;
    const title = (await pdf.getMetadata()).info.Title;
    const output = [];
    for (const index of [1,pdf.numPages]) {
      const item = await pdf.getPage(index);
      const viewport = item.getViewport({scale:1});
      const canvas = document.createElement("canvas");
      canvas.width=viewport.width;canvas.height=viewport.height;
      await item.render({canvas,canvasContext:canvas.getContext("2d"),viewport}).promise;
      output.push(canvas.toDataURL("image/png").split(",")[1]);
    }
    const exactText = new TextDecoder().decode(bytes);
    const encoded = value => value.split("").map(c=>c.charCodeAt(0).toString(16).padStart(4,"0")).join("").toUpperCase();
    const allRows = Array.from({length:105},(_,i)=>exactText.includes(encoded("合成中文验证任务第 "+(i+1)+" 项")));
    await loading.close();
    return { pages:pdf.numPages,title,output,allRows };
  })()`);
  assert.ok(checkPdf.pages >= 3);
  assert.equal(checkPdf.title, "重放专注钟日报 2026-12-27");
  assert.ok(checkPdf.allRows.every(Boolean));
  for (const [index, png] of checkPdf.output.entries()) await writeFile(`.build-cache/report-page-${index + 1}.png`, Buffer.from(png, "base64"));

  await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await page.click(".clock-dial", true);
  await text(page, ".dial-exact", "本地");
  await page.click(".interrupt-toggle", true);
  await text(page, ".interrupt-toggle", "回来继续");
  await page.click(".interrupt-toggle", true);
  assert.equal(await page.js("document.documentElement.scrollWidth === innerWidth"), true);
  console.log(`指针浮窗/触屏、暂停与打断区分、刷新及跨日、真实任务来源与 ${checkPdf.pages} 页中文 PDF 通过`);
}

export async function verifyPluginReport(page, vault) {
  await page.click(".source-close");
  await page.click(".display-toggle");
  await page.click(".clock-dial");
  await text(page, ".dial-exact", "本地");
  await page.click(".interrupt-toggle");
  await page.click(".interrupt-note");
  await page.fill('.interrupt-editor [name="note"]', "隔离笔记库中的打断");
  await page.click('.interrupt-editor [type="submit"]');
  const data = join(vault, ".obsidian", "plugins", "replay-focus-clock", "data.json");
  await wait(async () => JSON.parse(await readFile(data, "utf8")).report.active?.note, "保存打断事项");
  await page.js(`(async () => {
    await app.plugins.disablePluginAndSave("replay-focus-clock");
    await app.plugins.enablePluginAndSave("replay-focus-clock");
    app.commands.executeCommandById("replay-focus-clock:open-clock");
  })()`);
  await text(page, ".interrupt-toggle", "回来继续");
  assert.equal(await page.js('document.querySelector(".dial-face").hidden'), false);
  await page.click(".interrupt-toggle");
  await page.click(".report-export");
  await text(page, ".report-export-status", "已保存到笔记库");
  const folder = join(vault, "重放专注钟日报");
  const files = await readdir(folder);
  assert.equal(files.length, 1);
  assert.match(files[0], /^重放专注钟日报-\d{4}-\d{2}-\d{2}\.pdf$/);
  assert.equal((await readFile(join(folder, files[0]))).subarray(0, 8).toString(), "%PDF-1.4");
  console.log("Obsidian 指针偏好、打断恢复、返回时间与 Vault 内 PDF 导出通过");
}
