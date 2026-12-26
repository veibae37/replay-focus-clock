function mountReplayImports(root, session, environment, showToday, web) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const { attachments, fetchUrl } = environment;
  const find = selector => root.querySelector(selector);
  const form = find(".import-url");
  const picker = find(".import-file");
  const zone = find(".file-drop");
  const message = find(".import-message");
  const modal = find(".source-view");
  const heading = find(".source-title");
  const notice = find(".source-notice");
  const link = find(".source-link");
  const file = find(".source-file");
  const fileOpen = find(".source-open-file");
  const attach = find(".source-attach");
  const replace = find(".source-replace");
  const rawToggle = find(".source-raw");
  const body = find(".document-body");
  const suggestions = find(".document-tasks");
  const suggestionList = find(".suggested-tasks");
  const suggestionStatus = find(".suggestion-status");
  const empty = find(".source-empty");
  const closeButton = find(".source-close");
  const sourceActions = find(".source-links");
  let busy = false;
  let disposed = false;
  let viewing;
  let previewTrigger;
  let viewerSequence = 0;
  let releasePdf;
  let objectURL;
  let selectedRows = [];

  if (web) {
    modal.classList.add("source-pane");
    doc.querySelector(".workspace-shell").append(modal);
    modal.show();
    blankPane();
  }

  function el(tag, value = "") {
    const element = doc.createElement(tag);
    element.textContent = value;
    return element;
  }

  function say(node, value) {
    node.textContent = value;
    node.hidden = !value;
  }

  function assetError(cause) {
    if (cause?.name === "QuotaExceededError") return "本机储存空间不足，无法保存附件。";
    return "无法保存本机附件。请检查浏览器存储权限或笔记库写入权限。";
  }

  function setBusy(value) {
    busy = value;
    for (const element of [...form.elements, picker, replace]) element.disabled = value;
    zone.setAttribute("aria-disabled", String(value));
  }

  function label(title, filename) {
    return typeof title === "string" && title.trim() ? title.trim() : filename.replace(/\.(?:docx|pdf|md|markdown|html?)$/i, "");
  }

  async function store(bytes, kind, filename) {
    const id = session.makeId();
    const type = kind === "html" ? "html" : kind === "md" ? "md" : kind;
    const clean = ReplaySource.fileName(filename) || `导入资料.${type}`;
    const name = new RegExp(`\\.${type}$`, "i").test(clean) || (type === "md" && /\.markdown$/i.test(clean)) ? clean : `${clean}.${type}`;
    try { await attachments.write(id, bytes); }
    catch (cause) { throw new ReplayDocuments.ImportError(assetError(cause)); }
    return { id, kind, name };
  }

  async function removeAsset(asset) {
    if (!asset) return;
    try { await attachments.remove(asset.id); }
    catch { say(message, "计划已更新，旧附件副本暂未清理。"); }
  }

  async function importFile(input, replaceId) {
    if (busy || !input) return;
    const status = replaceId ? notice : message;
    setBusy(true);
    say(status, "正在读取文件…");
    try {
      if (!input.size) throw new ReplayDocuments.ImportError("文件没有内容。");
      if (input.size > ReplaySource.maxFile) throw new ReplayDocuments.ImportError("文件超过 20 MB 的导入上限。");
      const bytes = await input.arrayBuffer();
      const kind = ReplayDocuments.detectFile(input.name, bytes, input.type);
      const title = await ReplayDocuments.identify(kind, bytes, doc);
      if (disposed) return;
      const attachment = await store(bytes, kind, input.name);
      if (disposed) { await removeAsset(attachment); return; }
      const plan = replaceId ? current(replaceId) : null;
      if (replaceId && !plan) { await removeAsset(attachment); return; }
      const source = { url: plan?.source?.url ?? "", attachment, notice: "" };
      const id = plan?.id ?? session.makeId();
      const action = plan ? "plan-attach" : "plan-import";
      session.tasks(action, { id, text: label(title, attachment.name), source });
      const saved = await session.saved();
      if (saved) await removeAsset(plan?.source?.attachment);
      say(message, saved ? (plan ? "已添加本机附件。" : "已导入长期计划。") : "资料已打开，计划记录暂时无法保存。");
      if (!disposed && (!replaceId || (viewing === replaceId && modal.open))) await open(id);
    } catch (cause) {
      say(status, cause instanceof ReplayDocuments.ImportError ? cause.message : "无法读取文件，请重新选择本机文件。");
    } finally { setBusy(false); }
  }

  function current(id) {
    return session.getState().tasks.plans.find(row => row.id === id);
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    const input = form.elements.namedItem("url");
    const address = ReplaySource.url(input.value);
    if (!address) { say(message, "请输入完整的 HTTP 或 HTTPS 链接。"); return; }
    setBusy(true);
    const source = { url: address, attachment: null, notice: "" };
    let title = new URL(address).hostname;
    try {
      if (event.submitter?.value === "import") {
        say(message, "正在读取来源…");
        const { bytes, mime, disposition } = await fetchUrl(address, win);
        const filename = ReplayNetwork.name(address, disposition);
        const kind = ReplayDocuments.detectFile(filename, bytes, mime, true);
        title = label(await ReplayDocuments.identify(kind, bytes, doc), filename) || title;
        if (!disposed) source.attachment = await store(bytes, kind, filename);
      }
    } catch (cause) {
      source.notice = cause instanceof ReplayDocuments.ImportError ? cause.message : "无法读取来源，可打开链接或导入本机文件。";
    }
    try {
      if (disposed) { await removeAsset(source.attachment); return; }
      const id = session.makeId();
      session.tasks("plan-import", { id, text: title, source });
      const saved = await session.saved();
      form.reset();
      say(message, saved ? (source.attachment ? "已导入长期计划。" : "已保存来源链接。") : "来源已打开，计划记录暂时无法保存。");
      await open(id);
    } finally { setBusy(false); }
  });

  picker.addEventListener("change", () => { const first = picker.files[0]; picker.value = ""; importFile(first); });
  replace.addEventListener("change", () => { const first = replace.files[0]; replace.value = ""; importFile(first, viewing); });
  zone.addEventListener("dragover", event => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = busy ? "none" : "copy";
    zone.classList.toggle("dragging", !busy);
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("dragging"));
  zone.addEventListener("drop", event => {
    event.preventDefault();
    zone.classList.remove("dragging");
    if (busy) return;
    if (event.dataTransfer.files.length > 1) { say(message, "请一次拖入一个文件。"); return; }
    importFile(event.dataTransfer.files[0]);
  });

  function renderInline(parent, text) {
    const pattern = /(!?)\[([^\]]+)\]\(([^\s)]+)\)/g;
    let offset = 0;
    for (const match of text.matchAll(pattern)) {
      parent.append(doc.createTextNode(text.slice(offset, match.index)));
      const address = match[1] ? "" : ReplaySource.url(match[3]);
      if (address) {
        const a = el("a", match[2]);
        a.href = address;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        parent.append(a);
      } else parent.append(doc.createTextNode(match[2]));
      offset = match.index + match[0].length;
    }
    parent.append(doc.createTextNode(text.slice(offset)));
  }

  function renderText(preview, isMarkdown) {
    body.replaceChildren();
    let list;
    let code;
    for (const block of preview.blocks) {
      const isList = ["list", "ordered", "task"].includes(block.kind);
      const listTag = block.kind === "ordered" ? "ol" : "ul";
      if (isList && list?.localName !== listTag) { list = el(listTag); body.append(list); }
      if (!isList) list = null;
      if (block.kind === "code") {
        if (!code) { code = el("pre"); body.append(code); }
        code.append(doc.createTextNode(block.text + "\n"));
        continue;
      }
      code = null;
      const tag = block.kind === "heading" ? `h${Math.min(6, (block.level || 1) + 2)}` : isList ? "li" : "p";
      const node = el(tag);
      if (block.kind === "task") node.append(doc.createTextNode(block.done ? "☑ " : "☐ "));
      if (isMarkdown) renderInline(node, block.text);
      else node.append(doc.createTextNode(block.text));
      (list ?? body).append(node);
    }
    if (!preview.blocks.length) body.append(el("p", "文档没有可显示的正文，可查看原文件。"));
  }

  function renderSuggestions(rows) {
    selectedRows = [];
    suggestionList.replaceChildren();
    say(suggestionStatus, "");
    suggestions.hidden = rows.length === 0;
    for (const row of rows.slice(0, 150)) {
      const label = el("label");
      const check = el("input");
      check.type = "checkbox";
      label.append(check, doc.createTextNode(`${row.done ? "☑" : "☐"} ${row.text}`));
      suggestionList.append(label);
      selectedRows.push({ row, check });
    }
  }

  function accept(kind) {
    const items = selectedRows.filter(({ check }) => check.checked).map(({ row }) => row);
    if (!items.length) { say(suggestionStatus, "请先勾选要加入的项目。"); return; }
    const count = () => {
      const state = session.getState().tasks;
      return (kind === "plan" ? state.plans : state.days[ReplayTasks.recent(Date.now())[0]] ?? []).length;
    };
    if (kind === "task") showToday();
    const before = count();
    const source = current(viewing);
    session.tasks(`${kind}-from-document`, { items, origin: source ? { id: source.id, title: source.text, url: source.source?.url } : null });
    const added = count() - before;
    say(suggestionStatus, added ? `已添加 ${added} 项，跳过 ${items.length - added} 个重复项目。` : "所选项目已存在。");
    for (const { check } of selectedRows) check.checked = false;
  }

  modal.querySelector(".import-to-today").addEventListener("click", () => accept("task"));
  modal.querySelector(".import-to-plans").addEventListener("click", () => accept("plan"));

  function clearViewer() {
    viewerSequence++;
    releasePdf?.();
    releasePdf = null;
    if (objectURL) win.URL.revokeObjectURL(objectURL);
    objectURL = null;
    file.removeAttribute("href");
    fileOpen.removeAttribute("href");
    rawToggle.onclick = null;
    renderSuggestions([]);
    body.replaceChildren();
  }

  function blankPane() {
    viewing = null;
    clearViewer();
    heading.textContent = "资料预览";
    empty.hidden = false;
    closeButton.hidden = true;
    sourceActions.hidden = true;
    say(notice, "");
  }

  async function renderPdf(bytes, sequence) {
    const loading = ReplayImportLibs.openPdf(bytes, doc);
    releasePdf = () => { loading.close().catch(() => {}); };
    try {
      const pdf = await loading.promise;
      if (sequence !== viewerSequence) return;
      const navigation = el("div");
      navigation.className = "pdf-navigation";
      const previous = el("button", "上一页");
      const next = el("button", "下一页");
      const pageLabel = el("output");
      pageLabel.setAttribute("aria-label", "当前 PDF 页码");
      const canvas = el("canvas");
      canvas.setAttribute("aria-label", "PDF 页面预览");
      navigation.append(previous, pageLabel, next);
      body.replaceChildren(navigation, canvas);
      let pageIndex = 1;
      async function pageAt(index) {
        previous.disabled = next.disabled = true;
        try {
          const page = await pdf.getPage(index);
          if (sequence !== viewerSequence) return;
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(2, 1050 / base.width, 1500 / base.height) });
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport }).promise;
          if (sequence !== viewerSequence) return;
          pageIndex = index;
          pageLabel.textContent = `${index} / ${pdf.numPages}`;
          const extracted = await page.getTextContent().catch(() => null);
          if (sequence !== viewerSequence) return;
          let line = "";
          const lines = [];
          for (const item of extracted?.items ?? []) {
            if (typeof item.str !== "string") continue;
            line += item.str + " ";
            if (item.hasEOL) { lines.push(line); line = ""; }
          }
          if (line) lines.push(line);
          renderSuggestions(ReplayDocuments.tasks(lines));
        } catch {
          if (sequence === viewerSequence) say(notice, "此页无法渲染，可保存原 PDF 在本机阅读器中打开。");
        } finally {
          previous.disabled = pageIndex <= 1;
          next.disabled = pageIndex >= pdf.numPages;
        }
      }
      previous.addEventListener("click", () => pageAt(pageIndex - 1));
      next.addEventListener("click", () => pageAt(pageIndex + 1));
      await pageAt(1);
    } catch (cause) {
      if (sequence !== viewerSequence) return;
      body.replaceChildren();
      say(notice, cause.name === "PasswordException" ? "此 PDF 需要密码，可保存原文件后在本机阅读器中打开。" : "无法渲染 PDF，可尝试保存原文件在本机打开。");
    }
  }

  async function open(id, trigger) {
    const plan = current(id);
    if (!plan?.source || disposed) return;
    clearViewer();
    if (viewing !== id || trigger) previewTrigger = trigger;
    viewing = id;
    const sequence = viewerSequence;
    const source = plan.source;
    heading.textContent = plan.text;
    empty.hidden = true;
    closeButton.hidden = false;
    sourceActions.hidden = false;
    link.hidden = !source.url;
    if (source.url) link.href = source.url;
    else link.removeAttribute("href");
    file.hidden = true;
    fileOpen.hidden = true;
    rawToggle.hidden = true;
    attach.hidden = false;
    attach.querySelector("span").textContent = source.attachment ? "替换本机附件" : "添加本机附件";
    if (!modal.open) modal.showModal();
    if (web && win.matchMedia("(max-width: 699px)").matches) modal.scrollIntoView({ block: "start" });
    say(notice, source.notice || (source.attachment ? "正在打开本机附件…" : "已保存链接，可直接打开来源或添加本机附件。"));
    if (!source.attachment) return;
    try {
      const { id, name, kind } = source.attachment;
      const bytes = await attachments.read(id);
      if (sequence !== viewerSequence) return;
      if (!bytes) throw new Error("Attachment missing");
      if (kind !== "html") {
        objectURL = win.URL.createObjectURL(new win.Blob([bytes], { type: ReplaySource.kinds[kind] }));
        file.href = objectURL;
        file.download = name;
        file.hidden = false;
        if (kind === "pdf" && web) {
          fileOpen.href = objectURL;
          fileOpen.hidden = false;
        }
      }
      say(notice, source.notice);
      if (kind === "pdf") { await renderPdf(bytes, sequence); return; }
      const preview = ReplayDocuments.read(kind, bytes, doc);
      renderText(preview, kind === "md");
      renderSuggestions(preview.blocks.filter(block => block.kind === "task"));
      if (kind === "md") {
        rawToggle.hidden = false;
        rawToggle.textContent = "查看原文";
        rawToggle.onclick = () => {
          const raw = rawToggle.textContent === "查看原文";
          rawToggle.textContent = raw ? "查看正文" : "查看原文";
          if (raw) body.replaceChildren(el("pre", preview.raw));
          else renderText(preview, true);
        };
      }
    } catch (cause) {
      if (sequence !== viewerSequence) return;
      say(notice, cause instanceof ReplayDocuments.ImportError ? cause.message : "本机附件缺失或无法读取，可重新添加文件。");
    }
  }

  function close() {
    if (web) {
      blankPane();
      const trigger = previewTrigger?.isConnected ? previewTrigger : zone.querySelector("input");
      previewTrigger = null;
      trigger.focus({ preventScroll: !win.matchMedia("(max-width: 699px)").matches });
    } else modal.close();
  }
  closeButton.addEventListener("click", close);
  modal.addEventListener("close", () => { if (!modal.open) { viewing = null; clearViewer(); } });
  async function remove(plan) {
    const managed = current(plan.id)?.source?.attachment;
    if (!session.tasks("plan-delete", { id: plan.id })) return;
    if (viewing === plan.id) close();
    if (await session.saved()) await removeAsset(managed);
  }

  function dispose() {
    disposed = true;
    clearViewer();
    if (web) modal.remove();
  }

  return { open, remove, dispose };
}
