const ReplayPet = (() => {
  const maxImageBytes = 2 * 1024 * 1024;
  const maxVideoBytes = 4 * 1024 * 1024;
  const dbName = "replay-focus-clock-pet";
  const storeName = "avatar";
  const recordKey = "custom";

  function defaultAssets() {
    if (typeof ReplayPetAssets !== "undefined" && ReplayPetAssets) {
      return {
        video: ReplayPetAssets.video || "",
        image: ReplayPetAssets.image || "",
        transparent: false,
        custom: false,
      };
    }
    return {
      video: "./assets/pet/xiaonai-idle.mp4",
      image: "./assets/pet/xiaonai-static.jpg",
      transparent: false,
      custom: false,
    };
  }

  function statusOf(state, now) {
    const clock = ReplayClock.display(state.timer, now);
    const broken = Boolean(state.report.active);
    if (broken) return { mood: "interrupted", bubble: "", breathing: false, label: "打断中", tone: "#8C7D74" };
    if (clock.phase === "micro" || clock.phase === "long") {
      return {
        mood: "rest",
        bubble: "闭眼放空，别切屏",
        breathing: true,
        label: clock.phase === "micro" ? "微休" : "长休",
        tone: "#53604A",
      };
    }
    if (clock.phase === "focus" && !clock.paused) {
      const run = state.timer.run;
      const inGuard = run && (run.focusEnds - now) <= ReplayWebRun.protection(run.settings.focus) * 60000;
      return {
        mood: "focus",
        bubble: "",
        breathing: true,
        label: inGuard ? "保护区" : "专注",
        tone: inGuard ? "#C47D3B" : "#AA352B",
      };
    }
    if (clock.phase === "waiting") {
      return { mood: "waiting", bubble: "可以开始长休啦", breathing: false, label: "可以长休", tone: "#53604A" };
    }
    const result = !state.web.round && state.web.settlements.find(item => item.id === state.web.result);
    if (result && (result.quality === "Solid" || result.quality === "Encoded")) {
      return {
        mood: "celebrate",
        bubble: result.quality === "Solid" ? "稳稳巩固了一轮，辛苦啦" : "这轮学完啦，记得好好休息",
        breathing: false,
        label: "本轮完成",
        tone: "#AA352B",
      };
    }
    return {
      mood: clock.paused ? "paused" : "idle",
      bubble: "",
      breathing: false,
      label: clock.paused ? "已暂停" : "准备专注",
      tone: "#8C7D74",
    };
  }

  function detectTransparency(doc, dataUrl) {
    return new Promise(resolve => {
      const img = new doc.defaultView.Image();
      img.onload = () => {
        try {
          const canvas = doc.createElement("canvas");
          const w = Math.min(64, img.naturalWidth || 64);
          const h = Math.min(64, img.naturalHeight || 64);
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h).data;
          for (let i = 3; i < data.length; i += 4) {
            if (data[i] < 245) { resolve(true); return; }
          }
          resolve(false);
        } catch {
          resolve(false);
        }
      };
      img.onerror = () => resolve(false);
      img.src = dataUrl;
    });
  }

  function readDataUrl(win, file) {
    return new Promise((resolve, reject) => {
      const reader = new win.FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("无法读取所选文件。"));
      reader.readAsDataURL(file);
    });
  }

  async function parseUpload(doc, file) {
    if (!file) throw new Error("未选择文件。");
    const mime = (file.type || "").toLowerCase();
    const isImage = mime.startsWith("image/");
    const isVideo = mime === "video/mp4" || mime === "video/webm";
    if (!isImage && !isVideo) throw new Error("仅支持 PNG、WebP、JPG、GIF 图片或 MP4/WebM 短视频。");
    const limit = isVideo ? maxVideoBytes : maxImageBytes;
    if (file.size > limit) {
      throw new Error(isVideo ? "短视频不能超过 4 MB。" : "图片不能超过 2 MB。");
    }
    const dataUrl = await readDataUrl(doc.defaultView, file);
    const transparent = isVideo ? mime === "video/webm" : await detectTransparency(doc, dataUrl);
    return {
      kind: isVideo ? "video" : "image",
      mime,
      name: String(file.name || "custom").slice(0, 120),
      dataUrl,
      transparent,
    };
  }

  function createWebStore(win) {
    function openDb() {
      return new Promise((resolve, reject) => {
        if (!win.indexedDB) { reject(new Error("no-idb")); return; }
        const req = win.indexedDB.open(dbName, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(storeName)) req.result.createObjectStore(storeName);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return {
      async load() {
        try {
          const db = await openDb();
          const value = await new Promise((resolve, reject) => {
            const tx = db.transaction(storeName, "readonly");
            const req = tx.objectStore(storeName).get(recordKey);
            req.onsuccess = () => resolve(req.result ?? null);
            req.onerror = () => reject(req.error);
          });
          db.close();
          return value;
        } catch {
          return null;
        }
      },
      async save(record) {
        const db = await openDb();
        await new Promise((resolve, reject) => {
          const tx = db.transaction(storeName, "readwrite");
          if (record) tx.objectStore(storeName).put(record, recordKey);
          else tx.objectStore(storeName).delete(recordKey);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        db.close();
      },
    };
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function createCanvasSignPip(doc, getState, getMedia, onClose) {
    const win = doc.defaultView;
    const width = 440;
    const height = 520;
    const canvas = doc.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const output = doc.createElement("video");
    output.muted = true;
    output.playsInline = true;
    output.autoplay = true;
    output.className = "pip-video-sink";
    doc.body.append(output);
    let sourceVideo = null;
    let sourceImg = null;
    let sourceKey = "";
    let timer = null;
    let stream = null;
    let closed = false;

    function syncMedia() {
      const media = getMedia();
      const key = `${media.video || ""}|${media.image || ""}|${media.transparent}`;
      if (key === sourceKey) return;
      sourceKey = key;
      if (sourceVideo) { sourceVideo.pause(); sourceVideo.removeAttribute("src"); sourceVideo = null; }
      sourceImg = null;
      if (media.image) {
        const img = new win.Image();
        img.src = media.image;
        sourceImg = img;
      }
      if (media.video) {
        const v = doc.createElement("video");
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.src = media.video;
        v.play().catch(() => {});
        sourceVideo = v;
      }
    }

    function renderFrame() {
      if (closed || !ctx) return;
      syncMedia();
      const now = Date.now();
      const state = getState();
      const clock = ReplayClock.display(state.timer, now);
      const status = statusOf(state, now);
      const total = Math.ceil(clock.ms / 1000);
      const digits = `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
      const media = getMedia();

      ctx.fillStyle = "#F7F3EE";
      ctx.fillRect(0, 0, width, height);

      // Draw Xiaonai at bottom center
      const drawable = (sourceVideo && sourceVideo.readyState >= 2 && sourceVideo.videoWidth > 0)
        ? sourceVideo
        : (sourceImg && sourceImg.complete && sourceImg.naturalWidth > 0 ? sourceImg : null);
      if (drawable) {
        const dw = drawable.videoWidth || drawable.naturalWidth;
        const dh = drawable.videoHeight || drawable.naturalHeight;
        const box = 260;
        const scale = Math.min(box / dw, box / dh);
        const rw = dw * scale;
        const rh = dh * scale;
        const dx = (width - rw) / 2;
        const dy = height - rh - 10;
        ctx.save();
        if (!media.transparent) ctx.globalCompositeOperation = "multiply";
        ctx.drawImage(drawable, dx, dy, rw, rh);
        ctx.restore();
      }

      // Draw wooden/paper signboard held above Xiaonai
      const bx = 36;
      const by = 24;
      const bw = width - 72;
      const bh = 216;
      ctx.save();
      drawRoundedRect(ctx, bx, by, bw, bh, 14);
      ctx.fillStyle = "#FFFDF9";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#E8DDD4";
      ctx.stroke();

      // Status dot & label
      ctx.beginPath();
      ctx.arc(bx + 26, by + 32, 6, 0, Math.PI * 2);
      ctx.fillStyle = status.tone;
      ctx.fill();
      ctx.fillStyle = "#30221F";
      ctx.font = '600 20px system-ui, "Microsoft YaHei", sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(status.label, bx + 42, by + 32);

      // Countdown digits
      ctx.fillStyle = "#30221F";
      ctx.font = '700 84px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(digits, width / 2, by + 118);

      // Thin progress bar
      const px = bx + 26;
      const py = by + bh - 26;
      const pw = bw - 52;
      drawRoundedRect(ctx, px, py, pw, 8, 4);
      ctx.fillStyle = "#EFE7DF";
      ctx.fill();
      const fillW = Math.max(0, Math.min(pw, pw * clock.progress));
      if (fillW > 0) {
        drawRoundedRect(ctx, px, py, fillW, 8, 4);
        ctx.fillStyle = status.tone;
        ctx.fill();
      }
      ctx.restore();
    }

    function destroy() {
      if (closed) return;
      closed = true;
      win.clearInterval(timer);
      if (sourceVideo) { sourceVideo.pause(); sourceVideo.removeAttribute("src"); sourceVideo = null; }
      if (stream) { for (const track of stream.getTracks()) track.stop(); stream = null; }
      if (doc.pictureInPictureElement === output) doc.exitPictureInPicture?.().catch(() => {});
      output.remove();
      onClose();
    }

    async function start() {
      renderFrame();
      if (typeof canvas.captureStream !== "function" || typeof output.requestPictureInPicture !== "function") {
        destroy();
        throw new Error("video-pip-unsupported");
      }
      stream = canvas.captureStream(15);
      output.srcObject = stream;
      await output.play();
      timer = win.setInterval(renderFrame, 100);
      output.addEventListener("leavepictureinpicture", destroy, { once: true });
      await output.requestPictureInPicture();
      return { close: destroy, render: renderFrame };
    }

    return { start, close: destroy };
  }

  return { defaultAssets, statusOf, parseUpload, createWebStore, createCanvasSignPip, maxImageBytes, maxVideoBytes };
})();
