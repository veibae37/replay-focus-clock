const ReplayReportPdf = (() => {
  const writer = new TextEncoder();
  const font = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const width = 1190;
  const height = 1684;
  const margin = 88;
  const utf16 = text => "FEFF" + text.split("").map(character => character.charCodeAt(0).toString(16).padStart(4, "0")).join("").toUpperCase();

  function layout(context, rows) {
    const pages = [[]];
    let y = 178;
    for (const row of rows) {
      const section = row.section === true;
      const available = width - margin * 2;
      const prefix = section ? "700 34px " : "400 28px ";
      const leading = section ? 53 : 42;
      context.font = prefix + font;
      const words = typeof Intl.Segmenter === "function"
        ? [...new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(row.text)].map(part => part.segment)
        : Array.from(row.text);
      const lines = [];
      let line = "";
      for (const word of words) {
        if (line && context.measureText(line + word).width > available) { lines.push(line); line = ""; }
        line += word;
      }
      if (line || !lines.length) lines.push(line);
      if (section) y += 10;
      for (const [index, text] of lines.entries()) {
        if (y + leading * (section && index === 0 ? 2 : 1) > height - 105) { pages.push([]); y = 178; }
        pages.at(-1).push({ text, y, font: prefix + font, section });
        y += leading;
      }
    }
    return pages;
  }

  function jpeg(canvas) {
    return new Promise((resolve, reject) => canvas.toBlob(async blob => {
      if (!blob || blob.type !== "image/jpeg") { reject(new Error("无法生成 PDF 页面图像")); return; }
      try { resolve(new Uint8Array(await blob.arrayBuffer())); } catch (error) { reject(error); }
    }, "image/jpeg", 0.9));
  }

  async function generate(doc, title, rows) {
    const canvas = doc.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("浏览器没有可用的本地画布");
    const pages = layout(context, rows);
    const chunks = [];
    const offsets = [0];
    let length = 0;
    const append = part => { const data = typeof part === "string" ? writer.encode(part) : part; chunks.push(data); length += data.length; };
    function object(value, binary) {
      offsets.push(length);
      append(`${offsets.length - 1} 0 obj\n${value}`);
      if (binary) { append("\nstream\n"); append(binary); append("\nendstream"); }
      append("\nendobj\n");
    }
    append("%PDF-1.4\n");
    object("<< /Type /Catalog /Pages 2 0 R >>");
    object(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${3 + index * 3} 0 R`).join(" ")}] >>`);
    for (const [index, page] of pages.entries()) {
      context.fillStyle = "#fffdf9";
      context.fillRect(0, 0, width, height);
      context.textBaseline = "alphabetic";
      context.fillStyle = "#922d29";
      context.font = "700 48px " + font;
      context.fillText(title, margin, 109);
      context.fillRect(margin, 132, width - margin * 2, 3);
      for (const row of page) {
        context.fillStyle = row.section ? "#922d29" : "#301c18";
        context.font = row.font;
        context.fillText(row.text, margin, row.y);
      }
      const footer = `第 ${index + 1} / ${pages.length} 页`;
      context.fillStyle = "#70534a";
      context.font = "400 25px " + font;
      context.fillText(footer, width - margin - context.measureText(footer).width, height - 65);
      const picture = await jpeg(canvas);
      const pageNumber = 3 + index * 3;
      object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /ReportImage ${pageNumber + 2} 0 R >> >> /Contents ${pageNumber + 1} 0 R >>`);
      const words = utf16([title, ...page.map(row => row.text), footer].join("\n"));
      const commands = writer.encode(`/Span << /ActualText <${words}> >> BDC\nq 595 0 0 842 0 0 cm /ReportImage Do Q\nEMC`);
      object(`<< /Length ${commands.byteLength} >>`, commands);
      object(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${picture.byteLength} >>`, picture);
    }
    object(`<< /Title <${utf16(title)}> /Creator (Replay Focus Clock) >>`);
    const xref = length;
    append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    for (const offset of offsets.slice(1)) append(`${String(offset).padStart(10, "0")} 00000 n \n`);
    append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info ${offsets.length - 1} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new doc.defaultView.Blob(chunks, { type: "application/pdf" });
  }

  return { generate };
})();
