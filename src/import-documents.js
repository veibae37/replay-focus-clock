const ReplayDocuments = (() => {
  const decoder = new TextDecoder();
  const text = value => value.replace(/\s+/g, " ").trim();
  const tasks = lines => lines.map(taskLine).filter(Boolean);

  class ImportError extends Error {}

  function taskLine(line) {
    const match = /^\s*(?:[-*+•]\s+|\d+[.)]\s+)?(?:\[([ xX])\]|([☐☑☒□✓✔]))\s*(.+)$/.exec(line);
    return match && { text: text(match[3]), done: /[xX☑☒✓✔]/.test(match[1] ?? match[2]) };
  }

  function markdown(raw) {
    const blocks = [];
    let fence = null;
    let title = "";
    for (const line of raw.split(/\r?\n/).slice(0, 4000)) {
      const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (marker?.[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
        else if (blocks.length < 1200) blocks.push({ kind: "code", text: line });
        continue;
      }
      if (marker) { fence = marker[1]; continue; }
      if (!line.trim()) continue;
      const heading = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(line);
      if (heading && !title) title = heading[2];
      const task = taskLine(line);
      const item = /^\s*(?:([-*+])\s+|(\d+[.)])\s+)(.*)$/.exec(line);
      if (blocks.length < 1200) {
        if (heading) blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] });
        else if (task) blocks.push({ kind: "task", ...task });
        else if (item) blocks.push({ kind: item[2] ? "ordered" : "list", text: item[3] });
        else blocks.push({ kind: "paragraph", text: line });
      }
    }
    return { blocks, title, raw };
  }

  function parseXml(input, doc) {
    const raw = decoder.decode(input);
    if (/<!\s*(?:DOCTYPE|ENTITY)/i.test(raw)) throw new ImportError("Word 文档含不支持的 XML 声明。");
    const xml = new doc.defaultView.DOMParser().parseFromString(raw, "application/xml");
    if (xml.getElementsByTagName("parsererror").length) throw new ImportError("Word 文档的 XML 损坏，无法读取。");
    return xml;
  }

  function docx(bytes, doc) {
    const files = new Set(["word/document.xml", "docProps/core.xml", "word/numbering.xml"]);
    let entries;
    try {
      entries = ReplayImportLibs.unzipSync(new Uint8Array(bytes), {
        filter: entry => files.has(entry.name) && entry.originalSize <= 6 * 1024 * 1024,
      });
    } catch {
      throw new ImportError("DOCX 压缩包无效或损坏。");
    }
    if (!entries["word/document.xml"]) throw new ImportError("DOCX 没有可读取的正文，或正文过大。");
    const xml = parseXml(entries["word/document.xml"], doc);
    const namespace = xml.documentElement.namespaceURI;
    const word = (node, name) => [...node.getElementsByTagNameNS(namespace, name)];
    const attribute = (node, name) => node?.getAttributeNS(namespace, name) ?? node?.getAttribute("w:" + name);
    const metadata = entries["docProps/core.xml"];
    let title = metadata ? parseXml(metadata, doc).getElementsByTagNameNS("*", "title")[0]?.textContent ?? "" : "";
    const blocks = [];
    for (const paragraph of word(xml, "p").slice(0, 1200)) {
      const line = text(word(paragraph, "t").map(node => node.textContent).join(""));
      if (!line) continue;
      const style = attribute(word(paragraph, "pStyle")[0], "val") ?? "";
      const heading = /^(?:Title|Heading\s*([1-6]))$/i.exec(style);
      let wrapper = paragraph.parentElement;
      while (wrapper && wrapper.localName !== "sdt") wrapper = wrapper.parentElement;
      const properties = wrapper && word(wrapper, "p")[0] === paragraph
        ? [...wrapper.children].find(child => child.localName === "sdtPr") : null;
      const box = paragraph.getElementsByTagNameNS("*", "checkbox")[0] ?? properties?.getElementsByTagNameNS("*", "checkbox")[0];
      const marker = box?.getElementsByTagNameNS("*", "checked")[0];
      const checked = marker?.getAttributeNS(marker.namespaceURI, "val") ?? marker?.getAttribute("w14:val");
      const explicit = taskLine(line);
      if (box || explicit) blocks.push({ kind: "task", text: explicit?.text ?? line, done: box ? /^(1|true|on)$/i.test(checked ?? "") : explicit.done });
      else if (heading) {
        title ||= line;
        blocks.push({ kind: "heading", level: Number(heading[1] ?? 1), text: line });
      } else blocks.push({ kind: word(paragraph, "numPr").length ? "list" : "paragraph", text: line });
    }
    return { title: text(title), blocks };
  }

  function html(raw) {
    const tree = ReplayImportLibs.parseHtml(raw);
    const children = node => node.childNodes ?? [];
    const attribute = (node, name) => node.attrs?.find(item => item.name === name)?.value;
    const ignored = new Set(["script", "style", "template", "iframe", "object", "embed", "svg", "noscript", "nav", "footer", "form"]);
    function flatten(node) {
      const pieces = [];
      const stack = [node];
      let length = 0;
      while (stack.length && length < 24000) {
        const child = stack.pop();
        if (ignored.has(child.tagName)) continue;
        if (child.value) { pieces.push(child.value); length += child.value.length; }
        const descendants = children(child);
        for (let index = descendants.length - 1; index >= 0; index--) stack.push(descendants[index]);
      }
      return pieces.join("").slice(0, 24000);
    }
    const all = [];
    const queue = [tree];
    while (queue.length && all.length < 24000) {
      const node = queue.pop();
      all.push(node);
      for (let index = children(node).length - 1; index >= 0; index--) queue.push(children(node)[index]);
    }
    const body = all.find(node => node.tagName === "article" || node.tagName === "main") ?? all.find(node => node.tagName === "body") ?? tree;
    const headingText = text(flatten(all.find(node => node.tagName === "title") ?? {}));
    if (all.some(node => node.tagName === "input" && attribute(node, "type")?.toLowerCase() === "password")
      && (text(flatten(body)).length < 500 || /log[ -]?in|sign[ -]?in|登录/i.test(headingText))) {
      throw new ImportError("来源返回登录页面。可打开原链接，登录后下载文件再导入。");
    }
    const blocks = [];
    const pending = [body];
    while (pending.length && blocks.length < 1200) {
      const node = pending.pop();
      if (ignored.has(node.tagName)) continue;
      const kind = /^h[1-6]$/.test(node.tagName) ? "heading" : node.tagName === "li" ? "list" : "paragraph";
      if (kind !== "paragraph" || /^(p|blockquote|pre|dt|dd)$/.test(node.tagName)) {
        const line = text(flatten(node));
        if (line) blocks.push({ kind, text: line.slice(0, 4000), level: Number(node.tagName.slice(1)) });
      } else {
        for (let index = children(node).length - 1; index >= 0; index--) pending.push(children(node)[index]);
      }
    }
    if (!blocks.length) {
      const bodyText = text(flatten(body));
      if (bodyText) blocks.push({ kind: "paragraph", text: bodyText.slice(0, 12000) });
    }
    if (!blocks.length) throw new ImportError("网页未提供可读取的正文。可打开来源或导入文件。");
    return { title: headingText || blocks.find(block => block.kind === "heading")?.text || "", blocks };
  }

  function detectFile(name, bytes, mime = "", remote = false) {
    const type = mime.toLowerCase().split(";")[0].trim();
    const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
    const header = decoder.decode(new Uint8Array(bytes, 0, Math.min(1024, bytes.byteLength)));
    if (remote && (type === "text/html" || type === "application/xhtml+xml")) return "html";
    if (extension === "doc" || type === "application/msword") throw new ImportError("旧版 .doc 不支持本地预览。请另存为 .docx 后导入。");
    if (extension === "pdf" || type === "application/pdf" || (remote && header.includes("%PDF-"))) {
      if (!header.includes("%PDF-")) throw new ImportError("文件内容不是有效的 PDF。");
      return "pdf";
    }
    if (extension === "docx" || type === ReplaySource.kinds.docx) return "docx";
    if (extension === "md" || extension === "markdown" || (remote && /^(text\/markdown|text\/plain)$/.test(type))) {
      if (header.includes("\0")) throw new ImportError("Markdown 文件应使用 UTF-8 文本编码。");
      return "md";
    }
    throw new ImportError(remote ? "来源没有返回支持的网页或文件。可打开原链接。" : "请选择 .docx、.pdf、.md 或 .markdown 文件。");
  }

  function checkSize(bytes, limit = ReplaySource.maxFile) {
    if (!bytes || !bytes.byteLength) throw new ImportError("文件没有内容。");
    if (bytes.byteLength > limit) throw new ImportError(limit === ReplaySource.maxText ? "正文超过 2 MB，无法预览。" : "文件超过 20 MB 的导入上限。");
  }

  function read(kind, bytes, doc) {
    checkSize(bytes, kind === "md" || kind === "html" ? ReplaySource.maxText : ReplaySource.maxFile);
    if (kind === "md") {
      try { return markdown(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
      catch { throw new ImportError("无法按 UTF-8 读取 Markdown。请另存为 UTF-8 后重试。"); }
    }
    if (kind === "html") return html(decoder.decode(bytes));
    if (kind === "docx") return docx(bytes, doc);
    throw new ImportError("此文件没有文本预览。");
  }

  async function identify(kind, bytes, doc) {
    checkSize(bytes);
    if (kind !== "pdf") return read(kind, bytes, doc).title;
    const loading = ReplayImportLibs.openPdf(bytes, doc);
    try {
      const document = await loading.promise;
      const metadata = await document.getMetadata().catch(() => null);
      return metadata?.info?.Title ?? "";
    } catch (error) {
      if (error.name === "PasswordException") return "";
      throw new ImportError("无法读取 PDF，文件可能损坏。");
    } finally {
      await loading.close();
    }
  }

  return { ImportError, tasks, read, identify, detectFile, checkSize };
})();
