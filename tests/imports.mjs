import assert from "node:assert/strict";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { wait } from "./cdp.mjs";

export const fixture = name => resolve(".build-cache/fixtures", name);

function actualText(page, selector, expected) {
  return wait(async () => (await page.getText(selector)).includes(expected), expected);
}

const lookup = (page, title) => page.js(`(() => {
  const item = [...document.querySelectorAll(".plan-list .work-item")].find(row => row.querySelector(".item-title").textContent === ${JSON.stringify(title)});
  return item ? '.plan-list [data-id="' + CSS.escape(item.dataset.id) + '"]' : null;
})()`);

export async function reopenSource(page, title) {
  const selector = await lookup(page, title);
  assert.ok(selector, title);
  const index = await page.js(`Array.from(document.querySelector(${JSON.stringify(selector)}).querySelectorAll(".task-actions button")).findIndex(button => button.textContent === "查看资料")`);
  assert.ok(index >= 0, "资料入口存在");
  await page.click(selector + ` .task-actions button:nth-child(${index + 1})`);
}

async function upload(page, filename, title) {
  await page.fileInput(".import-file", [fixture(filename)]);
  await actualText(page, ".source-title", title);
}

async function link(page, path, action = "import") {
  await page.fill(".import-url [name=url]", `http://127.0.0.1:8767/${path}`);
  await page.click(`.import-url [value=${action}]`);
}

export async function verifyWebImports(page) {
  await page.js(`localStorage.setItem("replay-focus-clock.v2", JSON.stringify({ tasks: {
    plans: [{ id: "previous-plan", text: "升版前的计划", due: "", done: false }],
    days: { "2026-12-26": [{ id: "previous-task", text: "升版前的今日任务", done: true }] }
  }}));`);
  await page.send("Page.reload");
  await actualText(page, ".plan-list", "升版前的计划");
  assert.equal(await page.getText(".task-list .item-title"), "升版前的今日任务");
  await actualText(page, ".source-empty", "查看资料");
  assert.equal(await page.js('document.querySelector(".site-nav a:last-child").href'), "https://github.com/veibae37/replay-focus-clock/releases/latest");

  await upload(page, "plan.md", "合成 Markdown 计划");
  await actualText(page, ".document-body h3", "合成 Markdown 计划");
  assert.equal(await page.js('document.querySelectorAll(".document-body img, .document-body script, .document-body a[href^=javascript]").length'), 0);
  assert.ok(await page.js('document.querySelectorAll(".document-body ul li").length >= 3'));
  await page.click(".source-raw");
  await actualText(page, ".document-body pre", "[x]");
  await page.click(".source-raw");
  await page.click(".suggested-tasks label:first-child input");
  await page.click(".suggested-tasks label:last-child input");
  await page.click(".import-to-today");
  await actualText(page, ".suggestion-status", "跳过 1 个重复");
  assert.equal(await page.js('document.querySelectorAll(".task-list .item-title").length'), 2);
  await page.click(".source-close");
  await actualText(page, ".source-title", "资料预览");
  assert.equal(await page.js('document.querySelector(".source-file").hasAttribute("href")'), false);

  await upload(page, "plan.docx", "合成 Word 计划");
  await actualText(page, ".document-body h3", "Word 正文标题");
  await actualText(page, ".suggested-tasks", "已检查 Word 结构");
  assert.equal(await page.js("document.querySelector('.source-file').download"), "plan.docx");
  await page.click(".source-close");

  await upload(page, "plan.pdf", "Synthetic PDF plan");
  await actualText(page, ".pdf-navigation output", "1 / 2");
  assert.equal(await page.js(`(async () => {
    const link = document.querySelector(".source-open-file");
    return !link.hidden && (await fetch(link.href)).headers.get("content-type") === "application/pdf";
  })()`), true, "可以打开本机 PDF 原件");
  await page.click(".pdf-navigation button:last-child");
  await actualText(page, ".pdf-navigation output", "2 / 2");
  assert.ok(await page.js(`(() => {
    const canvas = document.querySelector("canvas");
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 2] > 140 && pixels[i] < 100 && pixels[i + 3] === 255) return true;
    return false;
  })()`), "扫描页图像实际绘制");
  await page.click(".source-close");

  await page.fileInput(".import-file", [fixture("invalid.pdf")]);
  await actualText(page, ".import-message", "不是有效的 PDF");
  await link(page, "article");
  await actualText(page, ".document-body", "可阅读的测试正文");
  assert.equal(await page.js('document.querySelectorAll(".document-body img, .document-body script").length'), 0);
  await link(page, "download.pdf");
  await actualText(page, ".pdf-navigation output", "1 / 2");
  assert.equal(await page.js("document.querySelector('.source-file').download"), "download.pdf");
  await link(page, "blocked");
  await actualText(page, ".source-notice", "跨域");
  assert.match(await page.js('document.querySelector(".source-link").href'), /\/blocked$/);
  await page.fileInput(".source-replace", [fixture("plan.md")]);
  await actualText(page, ".document-body h3", "合成 Markdown 计划");
  assert.match(await page.js('document.querySelector(".source-link").href'), /\/blocked$/);
  await link(page, "login");
  await actualText(page, ".source-notice", "登录页面");

  await page.send("Page.reload");
  await actualText(page, ".plan-list", "升版前的计划");
  for (const [width, below] of [[768, false], [390, true]]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 2, mobile: true });
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await reopenSource(page, "合成 Word 计划");
    await actualText(page, ".document-body h3", "Word 正文标题");
    assert.equal(await page.js(`(() => {
      const main = document.querySelector("main").getBoundingClientRect();
      const preview = document.querySelector(".source-pane").getBoundingClientRect();
      return document.documentElement.scrollWidth === innerWidth && (${below} ? preview.top >= main.bottom : preview.left > main.right);
    })()`), true, `预览布局宽度 ${width}`);
    await page.click(".source-close", true);
  }
  await page.send("Emulation.clearDeviceMetricsOverride");
  const keepOriginal = await readFile(fixture("plan.docx"));
  const word = await lookup(page, "合成 Word 计划");
  await page.click(word + " .task-actions button:nth-last-child(2)");
  await page.click(".plan-delete-confirm");
  await wait(async () => !await lookup(page, "合成 Word 计划"), "移除计划记录");
  assert.deepEqual(await readFile(fixture("plan.docx")), keepOriginal);
  console.log("Web 正文、MD 任务去重、DOCX、翻页及扫描 PDF、跨域和登录降级、附件持久、768/390 布局通过");
}

export async function verifyObsidianImports(page) {
  await upload(page, "plan.md", "合成 Markdown 计划");
  await actualText(page, ".document-body h3", "合成 Markdown 计划");
  await page.click(".source-close");
  await upload(page, "plan.docx", "合成 Word 计划");
  await actualText(page, ".document-body h3", "Word 正文标题");
  await page.click(".source-close");
  await upload(page, "plan.pdf", "Synthetic PDF plan");
  await actualText(page, ".pdf-navigation output", "1 / 2");
  await page.click(".pdf-navigation button:last-child");
  await actualText(page, ".pdf-navigation output", "2 / 2");
  await page.click(".source-close");
  await link(page, "blocked");
  await actualText(page, ".document-body", "可阅读的测试正文");
  await page.click(".source-close");
  console.log("Obsidian MD、DOCX、双页 PDF 和官方 requestUrl 读取通过");
}
