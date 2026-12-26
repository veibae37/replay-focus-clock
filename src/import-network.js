const ReplayNetwork = (() => {
  const error = message => new ReplayDocuments.ImportError(message);

  function status(response) {
    if (response.status === 401 || response.status === 403) throw error("来源要求登录或拒绝访问，可打开链接后下载文件再导入。");
    if (response.status < 200 || response.status >= 300) throw error(`来源返回 HTTP ${response.status}，已保留链接。`);
    return response;
  }

  async function browser(address, win) {
    const controller = new win.AbortController();
    const timer = win.setTimeout(() => controller.abort(), 12000);
    const limit = ReplaySource.maxFile;
    try {
      const response = status(await win.fetch(address, {
        credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", signal: controller.signal,
      }));
      if (Number(response.headers.get("content-length")) > limit) throw error("来源文件超过 20 MB，已保留链接。");
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > limit) {
          await reader.cancel();
          throw error("来源文件超过 20 MB，已保留链接。");
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return { bytes: bytes.buffer, mime: response.headers.get("content-type") ?? "", disposition: response.headers.get("content-disposition") ?? "" };
    } catch (cause) {
      if (cause instanceof ReplayDocuments.ImportError) throw cause;
      if (controller.signal.aborted) throw error("读取来源超时，可打开来源或导入文件。");
      throw error("浏览器无法读取来源，可能是跨域限制、网络故障或重定向。可打开链接后导入下载的文件。");
    } finally { win.clearTimeout(timer); }
  }

  async function obsidian(address, requestUrl) {
    const limit = ReplaySource.maxFile;
    let timer;
    let response;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(error("读取来源超时，可打开来源或导入文件。")), 12000);
      });
      response = await Promise.race([requestUrl({ url: address, method: "GET", throw: false }), timeout]);
    } catch (cause) {
      if (cause instanceof ReplayDocuments.ImportError) throw cause;
      throw error("无法访问来源，可打开来源或导入文件。");
    } finally {
      clearTimeout(timer);
    }
    status(response);
    const headers = Object.fromEntries(Object.entries(response.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]));
    const declared = Number(headers["content-length"]);
    if ((Number.isFinite(declared) && declared > limit) || response.arrayBuffer.byteLength > limit) {
      throw error("来源文件超过 20 MB，已保留链接。");
    }
    return { bytes: response.arrayBuffer, mime: headers["content-type"] ?? "", disposition: headers["content-disposition"] ?? "" };
  }

  function name(address, disposition) {
    const location = new URL(address);
    const candidate = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition)?.[1]
      ?? /filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(disposition)?.slice(1).find(Boolean)
      ?? location.pathname.split("/").filter(Boolean).at(-1) ?? location.hostname;
    try { return ReplaySource.fileName(decodeURIComponent(candidate)); }
    catch { return ReplaySource.fileName(candidate); }
  }

  return { browser, obsidian, name };
})();
