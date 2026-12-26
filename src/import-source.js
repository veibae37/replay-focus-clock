const ReplaySource = (() => {
  const maxFile = 20 * 1024 * 1024;
  const maxText = 2 * 1024 * 1024;
  const kinds = { md: "text/plain;charset=utf-8", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", pdf: "application/pdf", html: "text/plain;charset=utf-8" };

  function url(value) {
    if (typeof value !== "string" || value.length > 4096) return "";
    try {
      const address = new URL(value.trim());
      if ((address.protocol === "http:" || address.protocol === "https:") && !address.username && !address.password) return address.href;
    } catch { /* 仅接受完整的 HTTP(S) 地址。 */ }
    return "";
  }

  function fileName(value) {
    return typeof value === "string" ? value.replace(/[\\/\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "_").trim().slice(0, 180) : "";
  }

  function validId(value) {
    return typeof value === "string" && /^[a-z0-9-]{8,100}$/i.test(value);
  }

  function restore(value) {
    if (!value || typeof value !== "object") return null;
    const address = url(value.url);
    const stored = value.attachment;
    const attachment = stored && validId(stored.id) && Object.hasOwn(kinds, stored.kind) && fileName(stored.name)
      ? { id: stored.id, kind: stored.kind, name: fileName(stored.name) } : null;
    if (!address && !attachment) return null;
    const notice = address && typeof value.notice === "string" ? value.notice.trim().slice(0, 240) : "";
    return { url: address, attachment, notice };
  }

  return { maxFile, maxText, kinds, url, fileName, validId, restore };
})();
