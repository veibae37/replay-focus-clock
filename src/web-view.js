function mountReplayWeb(root, session, { obsidian = false, saveInVault = null, styles = "" } = {}) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const templates = doc.createElement("template");
  templates.innerHTML = ReplayWebTemplates;
  const stages = new Set();
  const signFloats = new Set();
  const cleanups = [];
  let pip = null;
  let videoPip = null;
  let inline = null;
  let opening = false;
  let floatActive = false;
  let editingLayout = false;
  let dragSource = "";
  let toastTimer = null;
  let lastLayoutKey = "";
  let lastPetKey = "";
  let dialExactUntil = 0;

  const clone = (id, element) => element.append(element.ownerDocument.importNode(templates.content.querySelector("#" + id).content, true));
  const text = (node, value) => { if (node && node.textContent !== value) node.textContent = value; };
  const prefersReducedMotion = () => Boolean(win.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);

  function button(owner, label, callback, className = "") {
    const item = owner.createElement("button");
    item.type = "button";
    item.textContent = label;
    if (className) item.className = className;
    item.addEventListener("click", callback);
    return item;
  }

  function syncPetElement(container, media) {
    if (!container) return;
    const video = container.querySelector(".pet-video");
    const img = container.querySelector(".pet-image");
    container.dataset.blend = media.transparent ? "normal" : "multiply";
    const reduced = prefersReducedMotion();
    const useVideo = Boolean(media.video) && !reduced;
    const fallbackToImage = () => {
      video.hidden = true;
      video.pause();
      img.hidden = false;
      if (media.image && img.getAttribute("src") !== media.image) img.src = media.image;
    };
    img.alt = media.name || "小🥛";
    if (media.image && img.getAttribute("src") !== media.image) img.src = media.image;
    if (useVideo) {
      if (video.dataset.src !== media.video) {
        video.dataset.src = media.video;
        video.src = media.video;
        video.onerror = fallbackToImage;
      }
      video.hidden = false;
      img.hidden = true;
      const playPromise = video.play?.();
      if (playPromise?.catch) playPromise.catch(() => {});
    } else {
      fallbackToImage();
    }
  }

  function bindHold(element, complete) {
    const owner = element.ownerDocument;
    let timer;
    let input;
    let suppressClick = false;
    function clearSuppress() { suppressClick = false; }
    const onClickCapture = event => {
      if (!suppressClick) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    };
    owner.addEventListener("pointerdown", clearSuppress, true);
    owner.addEventListener("keydown", clearSuppress, true);
    owner.addEventListener("click", onClickCapture, true);
    function cancel() {
      win.clearTimeout(timer);
      timer = null;
      input = null;
      element.classList.remove("holding");
    }
    function hold(source) {
      if ((input !== null && input !== undefined) || element.disabled) return;
      input = source;
      element.classList.add("holding");
      timer = win.setTimeout(() => {
        const fromPointer = typeof input === "number";
        cancel();
        if (!element.disabled && !element.hidden) {
          if (fromPointer) suppressClick = true;
          complete();
        }
      }, 2500);
    }
    element.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      element.setPointerCapture?.(event.pointerId);
      hold(event.pointerId);
    });
    for (const ev of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) element.addEventListener(ev, cancel);
    element.addEventListener("keydown", event => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) hold(event.key);
    });
    element.addEventListener("keyup", event => { if (event.key === input) cancel(); });
    element.addEventListener("contextmenu", event => event.preventDefault());
    element.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); });
    return {
      cancel,
      dispose() {
        cancel();
        owner.removeEventListener("pointerdown", clearSuppress, true);
        owner.removeEventListener("keydown", clearSuppress, true);
        owner.removeEventListener("click", onClickCapture, true);
      },
    };
  }

  function shortcuts(owner) {
    const handler = event => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing) return;
      const target = event.target;
      if (target?.closest?.(".accept-micro") && event.key === "Enter" && event.repeat) {
        event.preventDefault();
        return;
      }
      if (target?.closest?.("input, textarea, select, button, a, summary, [contenteditable], [role=textbox]")
          || owner.querySelector("dialog[open]") || event.repeat) return;
      const current = session.get();
      if (current.report.active) return;
      if (event.key === " ") {
        event.preventDefault();
        session.command("toggle");
      } else if (event.key === "Enter" && current.timer.run?.pending && current.timer.run.pausedAt === null) {
        event.preventDefault();
        session.command("accept");
      }
    };
    owner.addEventListener("keydown", handler);
    return () => owner.removeEventListener("keydown", handler);
  }

  function mountSignFloat(container, close) {
    clone("web-sign-float-template", container);
    const find = selector => container.querySelector(selector);
    const dot = find(".sign-dot");
    const phaseLabel = find(".sign-phase");
    const digitsEl = find(".sign-digits");
    const fillEl = find(".sign-progress-fill");
    const toggleBtn = find(".sign-toggle");
    const acceptBtn = find(".sign-accept");
    const closeBtn = find(".sign-close");
    const petStage = find(".sign-pet-stage");
    let mediaKey = "";

    toggleBtn.addEventListener("click", () => session.command("toggle"));
    acceptBtn.addEventListener("click", () => session.command("accept"));
    closeBtn.addEventListener("click", close);

    function renderSign(state, now) {
      const clock = ReplayClock.display(state.timer, now);
      const status = ReplayPet.statusOf(state, now);
      const total = Math.ceil(clock.ms / 1000);
      const digits = `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
      dot.style.background = status.tone;
      text(phaseLabel, status.label);
      text(digitsEl, digits);
      fillEl.style.width = `${Math.round(Math.max(0, Math.min(1, clock.progress)) * 100)}%`;
      fillEl.style.background = status.tone;
      const starting = clock.phase === "idle" || clock.phase === "done";
      text(toggleBtn, starting ? "开始" : clock.phase === "waiting" ? "长休" : clock.paused ? "继续" : "暂停");
      toggleBtn.hidden = Boolean(state.report.active);
      acceptBtn.hidden = !(state.timer.run?.pending && !state.report.active && !clock.paused);
      const media = session.getPetMedia();
      const key = `${media.video}|${media.image}|${media.transparent}|${prefersReducedMotion()}`;
      if (key !== mediaKey) {
        mediaKey = key;
        syncPetElement(petStage, media);
      }
    }

    const controller = { render: renderSign };
    signFloats.add(controller);
    return controller;
  }

  function mountStage(container, compact = false, close = () => {}) {
    clone("web-stage-template", container);
    if (!compact || !container.querySelector(".settings-dialog")) clone("web-dialogs-template", container);
    const owner = container.ownerDocument;
    const find = selector => container.querySelector(selector);
    const stage = find(".clock-stage");
    const phase = find(".stage-phase");
    const anchor = find(".anchor-title");
    const number = find(".timer-face");
    const minute = find(".minutes");
    const second = find(".seconds");
    const dial = find(".dial-face");
    const dialSecond = find(".dial-second");
    const exact = find(".dial-exact");
    const resting = find(".rest-copy");
    const strip = find(".stage-timeline");
    const progress = find(".timeline-elapsed");
    const guard = find(".timeline-protection");
    const marks = find(".timeline-marks");
    const toggle = find(".clock-toggle");
    const accept = find(".accept-micro");
    const skip = find(".skip-rest");
    const interrupt = find(".break-toggle");
    const reset = find(".hold-reset");
    const breakDetails = find(".break-details");
    const breakStatus = find(".break-status");
    const quick = find(".break-reasons");
    const mode = find(".mode-toggle");
    const muted = find(".mute-toggle");
    const full = find(".float-open");
    const small = find(".float-close");
    const settings = find(".settings-dialog");
    const form = settings.querySelector("form");
    const byName = name => form.elements.namedItem(name);
    const custom = find(".advanced-settings");
    const styleFeedback = find(".preset-details");
    const settingsError = find(".settings-error");
    const schemeButtons = new Map();
    const previewCue = find(".preview-cue");
    const cueStatus = find(".cue-status");
    const petUpload = find(".pet-upload-input");
    const petReset = find(".pet-reset-btn");
    const petUploadStatus = find(".pet-upload-status");
    const note = find(".note-dialog");
    const noteForm = note.querySelector("form");
    const noteInput = noteForm.elements.namedItem("note");
    const abandonment = find(".abandon-dialog");
    const settlement = find(".settlement");
    const stamp = find(".stamp");
    const energy = find(".settlement-energy");
    const energyButtons = new Map();
    let exactUntil = 0;
    let trigger;
    let describing;
    let lastPoints;
    let lastRound;
    let lastResult;
    let lastAnchor;

    const readInput = () => Object.fromEntries(Object.keys(ReplayWebRun.fields).map(name => [name, byName(name).valueAsNumber]));
    function renderPreset() {
      const values = readInput();
      const continuous = byName("continuous").checked;
      for (const preset of ReplayWebRun.presets) {
        schemeButtons.get(preset.id).setAttribute("aria-pressed", String(
          continuous === preset.continuous && Object.keys(values).every(name => values[name] === preset.settings[name])));
      }
      const round = session.get().web.round;
      const line = `长休 ${values.long || "—"} 分钟 · 微休 ${values.micro || "—"} 秒 · 间隔 ${values.min || "—"}–${values.max || "—"} 分钟`;
      text(styleFeedback, line + (round ? " · 保存后下一轮生效" : ""));
    }

    for (const [name, field] of Object.entries(ReplayWebRun.fields)) {
      const input = byName(name);
      Object.assign(input, { min: field.min, max: field.max, step: field.step });
      input.addEventListener("input", renderPreset);
    }
    for (const preset of ReplayWebRun.presets) {
      const item = button(owner, `${preset.label} ${preset.focus}m`, () => {
        for (const [name, value] of Object.entries(preset.settings)) byName(name).value = value;
        byName("continuous").checked = preset.continuous;
        settingsError.hidden = true;
        renderPreset();
      });
      item.setAttribute("aria-pressed", "false");
      schemeButtons.set(preset.id, item);
      find(".preset-list").append(item);
    }
    for (const item of [{ id: "random", label: `随机（${session.clips.length} 种）` }, ...session.clips]) {
      const option = owner.createElement("option");
      option.value = item.id;
      option.textContent = item.label;
      byName("cue").append(option);
    }
    byName("continuous").addEventListener("change", renderPreset);
    for (const field of ["dial", "seconds"]) byName(field).addEventListener("change", () => session.display(field));
    for (const radio of form.querySelectorAll('input[name="floatStyle"]')) {
      radio.addEventListener("change", () => { if (radio.checked) session.display("floatStyle", radio.value); });
    }
    byName("cue").addEventListener("change", () => session.setCue(byName("cue").value));
    previewCue.addEventListener("click", session.preview);
    petUpload.addEventListener("change", async () => {
      const file = petUpload.files?.[0];
      petUpload.value = "";
      if (!file) return;
      try {
        const record = await ReplayPet.parseUpload(owner, file);
        await session.setCustomPet(record);
        text(petUploadStatus, `当前：${record.name}`);
      } catch (err) {
        const msg = err?.message || "上传形象失败。";
        text(petUploadStatus, msg);
        session.notify(msg);
      }
    });
    petReset.addEventListener("click", async () => {
      await session.resetCustomPet();
      text(petUploadStatus, "当前：默认小🥛");
    });

    function openSettings(event) {
      const current = session.get();
      trigger = event?.currentTarget ?? null;
      for (const [name, value] of Object.entries(current.timer.settings)) byName(name).value = value;
      byName("continuous").checked = current.timer.continuous;
      byName("cue").value = current.cue.selection;
      byName("dial").checked = current.display.dial;
      byName("seconds").checked = current.display.seconds;
      for (const radio of form.querySelectorAll('input[name="floatStyle"]')) {
        radio.checked = radio.value === current.display.floatStyle;
      }
      const media = session.getPetMedia();
      text(petUploadStatus, media.custom ? `当前：${media.name}` : "当前：默认小🥛");
      custom.open = false;
      settingsError.hidden = true;
      renderPreset();
      settings.showModal();
    }
    for (const target of container.querySelectorAll(".settings-open")) target.addEventListener("click", openSettings);
    find(".dialog-close").addEventListener("click", () => settings.close());
    settings.addEventListener("close", () => { if (trigger?.isConnected && !trigger.closest("[hidden]")) trigger.focus(); });
    form.addEventListener("submit", event => {
      event.preventDefault();
      const values = readInput();
      const error = ReplayWebRun.validate(values);
      if (error) {
        text(settingsError, error.message);
        settingsError.hidden = false;
        custom.open = true;
        byName(error.name).focus();
      } else {
        session.command("settings", { settings: values, continuous: byName("continuous").checked });
        settings.close();
      }
    });

    function editNote(id, openedBy) {
      const previous = session.get().report;
      const row = previous.active?.id === id ? previous.active : previous.interruptions.find(item => item.id === id);
      if (!row) return;
      describing = { id, openedBy };
      noteInput.value = row.note;
      paintReasons(find(".note-reasons"), session.get().web.interruptionInfo[id]?.reason);
      note.showModal();
    }
    function paintReasons(list, value) {
      for (const item of list.children) item.setAttribute("aria-pressed", String(item.textContent === value));
    }
    for (const reason of ReplayWebRun.reasons) {
      quick.append(button(owner, reason, () => {
        const id = session.get().report.active?.id;
        session.command("reason", { id, reason });
      }));
      find(".note-reasons").append(button(owner, reason, () => {
        if (!describing) return;
        session.command("reason", { id: describing.id, reason });
        paintReasons(find(".note-reasons"), reason);
      }));
      find(".abandon-reasons").append(button(owner, reason, () => {
        session.command("abandon", reason);
        abandonment.close();
      }));
    }
    find(".break-note").addEventListener("click", event => editNote(session.get().report.active?.id, event.currentTarget));
    noteForm.addEventListener("submit", event => {
      event.preventDefault();
      if (describing) session.command("note", { id: describing.id, note: noteInput.value });
      note.close();
    });
    note.addEventListener("close", () => { if (describing?.openedBy?.isConnected) describing.openedBy.focus(); });
    find(".close-note").addEventListener("click", () => note.close());
    find(".close-abandon").addEventListener("click", () => abandonment.close());
    const holdBinding = bindHold(reset, () => {
      if (!find("dialog[open]")) abandonment.showModal();
    });
    toggle.addEventListener("click", () => session.command("toggle"));
    accept.addEventListener("click", () => session.command("accept"));
    skip.addEventListener("click", () => session.command(skip.dataset.action));
    interrupt.addEventListener("click", () => session.command("interrupt"));
    muted.addEventListener("click", () => session.command("mute"));
    mode.addEventListener("click", () => {
      const current = session.get().timer;
      session.command("settings", { settings: current.settings, continuous: !current.continuous });
    });
    dial.addEventListener("click", () => {
      const now = Date.now();
      exactUntil = exactUntil > now ? 0 : now + 5000;
      dialExactUntil = Math.max(dialExactUntil, exactUntil);
      renderClock(session.get(), now);
      session.setRuntimeChecks({ dialExact: () => dialExactUntil > Date.now() });
    });
    full.hidden = compact;
    small.hidden = !compact;
    if (!compact) full.addEventListener("click", toggleFloat);
    else small.addEventListener("click", close);
    for (const name of ReplayWebRun.energies) {
      const item = button(owner, name, () => session.energy(session.get().web.result, name));
      energyButtons.set(name, item);
      find(".energy-options").append(item);
    }
    find(".skip-energy").addEventListener("click", session.dismissResult);
    container.addEventListener("pointerdown", session.unlock, { passive: true });

    function renderClock(state, now, failed = false, sound = "") {
      const { timer, report, web, display } = state;
      const clock = ReplayClock.display(timer, now);
      const run = timer.run;
      const round = web.round;
      const broken = Boolean(report.active);
      const calm = clock.phase === "micro" || clock.phase === "long";
      const total = Math.ceil(clock.ms / 1000);
      const mm = String(Math.floor(total / 60)).padStart(2, "0");
      const ss = String(total % 60).padStart(2, "0");
      const digits = mm + ":" + ss;
      stage.dataset.phase = clock.phase;
      stage.dataset.calm = String(calm && !broken);
      const name = { idle: "准备专注", focus: "专注", micro: "微休", waiting: "可以长休", long: "长休", done: "本轮完成" }[clock.phase];
      text(phase, name + (broken ? " · 打断中" : clock.paused ? " · 已暂停" : ""));
      text(minute, mm);
      text(second, ss);
      number.hidden = display.dial;
      dial.hidden = !display.dial;
      if (display.dial) {
        dial.style.setProperty("--hour", total / 120 % 360 + "deg");
        dial.style.setProperty("--minute", total / 10 % 360 + "deg");
        dial.style.setProperty("--second", total * 6 % 360 + "deg");
      }
      dialSecond.hidden = !display.seconds;
      const revealed = display.dial && exactUntil > now;
      dial.setAttribute("aria-expanded", String(revealed));
      exact.hidden = !(revealed || (display.dial && calm));
      if (!exact.hidden) text(exact, "剩余 " + digits + (revealed ? " · 本地 " + ReplayReports.time(now, ReplayReports.localDay(now)) : ""));
      resting.hidden = !calm || broken;

      const today = ReplayReports.localDay(now);
      const pinned = web.anchor?.date === today && state.tasks.days[today]?.find(item => item.id === web.anchor.id);
      const label = pinned?.text ?? "";
      if (label !== lastAnchor) { text(anchor, label); lastAnchor = label; }
      anchor.hidden = !label || calm;

      const config = run?.settings ?? timer.settings;
      const visibleStrip = clock.phase === "focus" || clock.phase === "micro" || clock.phase === "idle";
      strip.hidden = !visibleStrip;
      const protectedMinutes = ReplayWebRun.protection(config.focus);
      guard.style.width = (100 * protectedMinutes / config.focus) + "%";
      guard.title = `末段保护 ${protectedMinutes} 分钟`;
      const left = run ? (run.focusEnds - (run.pausedAt ?? now)) : config.focus * 60000;
      progress.style.width = `${Math.min(100, Math.max(0, (1 - left / (config.focus * 60000)) * 100))}%`;
      if (lastRound !== round?.id || lastPoints !== round?.points) {
        marks.replaceChildren(...(round?.points ?? []).map(point => {
          const dot = owner.createElement("span");
          dot.className = "micro-dot";
          dot.dataset.status = point.status;
          dot.title = point.status === "pending" ? "待确认微休" : point.status === "confirmed" ? "已确认微休" : "已触发微休";
          dot.style.left = `${Math.min(100, 100 * point.at / (config.focus * 60000))}%`;
          return dot;
        }));
      }
      lastRound = round?.id;
      lastPoints = round?.points;
      const starting = clock.phase === "idle" || clock.phase === "done";
      toggle.classList.toggle("start-button", starting);
      text(toggle, starting ? "开始专注" : clock.phase === "waiting" ? "开始长休" : clock.paused ? "继续" : "暂停");
      toggle.hidden = broken;
      accept.hidden = !run?.pending || broken || clock.paused;
      skip.hidden = broken || !(calm || clock.phase === "waiting");
      skip.dataset.action = clock.phase === "micro" ? "skip-active" : "skip-long";
      text(skip, clock.phase === "micro" ? "跳过微休" : "跳过长休");
      text(interrupt, broken ? "回来继续" : "打断");
      interrupt.hidden = starting && !broken;
      reset.hidden = starting || broken || clock.phase === "long" || clock.phase === "waiting";
      if (reset.hidden) holdBinding.cancel();
      breakDetails.hidden = !broken;
      breakStatus.hidden = !broken;
      if (broken) {
        const details = report.active;
        const reason = web.interruptionInfo[details.id]?.reason;
        paintReasons(quick, reason);
        text(breakStatus, ["开始 " + ReplayReports.time(details.start, today), reason, details.note].filter(Boolean).join(" · "));
      }
      const continuous = round?.continuous ?? timer.continuous;
      mode.setAttribute("aria-pressed", String(continuous));
      text(mode, continuous ? "连续模式开" : "连续模式关");
      mode.disabled = Boolean(round) || broken;
      text(find(".stage-config"), `${config.focus} / ${config.long} 分钟 · 微休 ${config.micro} 秒 · ${config.min}–${config.max} 分钟`);
      muted.setAttribute("aria-pressed", String(timer.muted));
      muted.setAttribute("aria-label", timer.muted ? "取消静音" : "静音");
      muted.title = timer.muted ? "取消静音" : "静音";
      text(cueStatus, broken ? "打断期间已静音" : continuous ? "连续模式已静音" : timer.muted ? "已静音" : sound);
      find(".clock-storage").hidden = !failed;
      full.setAttribute("aria-pressed", String(floatActive));
      text(full, opening ? "正在打开…" : floatActive ? "收起悬浮" : display.floatStyle === "sign" ? "举牌悬浮" : "悬浮");
      full.disabled = opening;
      const result = web.settlements.find(item => item.id === web.result);
      settlement.hidden = !result || Boolean(round);
      if (lastResult !== result && result) {
        stamp.dataset.quality = result.quality;
        text(stamp, ReplayWebRun.qualityLabels[result.quality]);
        energy.hidden = compact;
        for (const [option, item] of energyButtons) item.setAttribute("aria-pressed", String(option === result.energy));
      }
      lastResult = result;
      if (!compact && !obsidian) doc.title = starting ? "重放专注钟" : `${digits} · ${name} · 重放专注钟`;
    }

    const controller = { render: renderClock, editNote, openSettings, cancelHold: holdBinding.cancel, dispose: holdBinding.dispose };
    stages.add(controller);
    return controller;
  }

  function hideInline() {
    if (!inline) return;
    inline.dispose();
    inline.element.remove();
    inline = null;
    floatActive = Boolean(pip || videoPip);
    render(session.get(), Date.now());
    root.querySelector(".float-open")?.focus();
  }

  function showInline(style) {
    const element = doc.createElement("aside");
    element.className = "web-inline compact-view";
    element.setAttribute("aria-label", style === "sign" ? "小🥛举牌浮窗" : "页内浮窗");
    doc.body.append(element);
    let controller;
    if (style === "sign") {
      controller = mountSignFloat(element, hideInline);
      inline = { element, dispose: () => signFloats.delete(controller) };
    } else {
      controller = mountStage(element, true, hideInline);
      inline = { element, dispose: () => { controller.dispose(); stages.delete(controller); } };
    }
    floatActive = true;
  }

  async function toggleFloat() {
    if (opening) return;
    if (pip) { pip.close(); return; }
    if (videoPip) { videoPip.close(); return; }
    if (inline) { hideInline(); return; }
    const style = session.get().display.floatStyle;
    const mobile = win.navigator.userAgentData?.mobile || /Android|iPhone|iPad/.test(win.navigator.userAgent);
    if (obsidian || mobile) {
      showInline(style);
      render(session.get(), Date.now());
      return;
    }
    const themeText = styles || doc.querySelector("#theme")?.textContent || "";
    if (win.documentPictureInPicture) {
      let dialogWindow;
      opening = true;
      render(session.get(), Date.now());
      try {
        dialogWindow = await win.documentPictureInPicture.requestWindow(style === "sign" ? { width: 340, height: 390 } : { width: 395, height: 420 });
        if (dialogWindow.closed) throw new Error("closed");
        const target = dialogWindow.document;
        target.title = style === "sign" ? "小🥛举牌时钟" : "重放专注钟";
        target.documentElement.lang = "zh-CN";
        const css = target.createElement("style");
        css.textContent = themeText;
        target.head.append(css);
        target.body.className = "web-pop compact-view";
        let teardown;
        if (style === "sign") {
          const controller = mountSignFloat(target.body, () => dialogWindow.close());
          teardown = () => signFloats.delete(controller);
        } else {
          const controller = mountStage(target.body, true, () => dialogWindow.close());
          const unbindKeys = shortcuts(target);
          teardown = () => { unbindKeys(); controller.dispose(); stages.delete(controller); };
        }
        pip = dialogWindow;
        floatActive = true;
        dialogWindow.addEventListener("pagehide", () => {
          teardown();
          pip = null;
          floatActive = Boolean(inline || videoPip);
          render(session.get(), Date.now());
        }, { once: true });
        return;
      } catch {
        dialogWindow?.close();
      } finally {
        opening = false;
        render(session.get(), Date.now());
      }
    }
    // Track 2 fallback: Canvas -> captureStream() -> standard Video PiP
    if (style === "sign" && typeof doc.createElement("canvas").captureStream === "function"
        && typeof doc.createElement("video").requestPictureInPicture === "function") {
      opening = true;
      render(session.get(), Date.now());
      try {
        const runner = ReplayPet.createCanvasSignPip(doc, session.get, session.getPetMedia, () => {
          videoPip = null;
          floatActive = Boolean(inline || pip);
          render(session.get(), Date.now());
        });
        videoPip = await runner.start();
        floatActive = true;
        return;
      } catch {
        videoPip = null;
      } finally {
        opening = false;
        render(session.get(), Date.now());
      }
    }
    showInline(style);
    render(session.get(), Date.now());
  }

  // Mount workbench shell and all 5 reusable module bodies
  clone("web-workbench-template", root);
  const shell = root.querySelector(".workbench-shell");
  const pluginTopbar = shell.querySelector(".plugin-topbar");
  const layoutToolbar = shell.querySelector(".layout-toolbar");
  const layoutPresetsEl = shell.querySelector(".layout-presets");
  const layoutAddList = shell.querySelector(".layout-add-list");
  const layoutAddArea = shell.querySelector(".layout-add-area");
  const grid = shell.querySelector(".module-grid");
  const toastBar = shell.querySelector(".toast-bar");

  if (obsidian) pluginTopbar.hidden = false;

  function showToast(message) {
    win.clearTimeout(toastTimer);
    text(toastBar, message);
    toastBar.hidden = false;
    toastTimer = win.setTimeout(() => { toastBar.hidden = true; }, 3400);
  }
  cleanups.push(session.onToast(showToast));

  // Create reusable module card wrappers (one per module id)
  const moduleCards = new Map();
  function createModuleCard(id) {
    const def = ReplayLayout.byId[id];
    const holder = doc.createElement("div");
    clone("module-frame-template", holder);
    const card = holder.firstElementChild;
    card.dataset.module = id;
    text(card.querySelector(".module-name"), def.label);
    const removeBtn = card.querySelector(".module-remove");
    if (def.required) removeBtn.hidden = true;
    else removeBtn.addEventListener("click", () => session.layout("remove", id));
    card.querySelector(".module-up").addEventListener("click", () => session.layout("step", { id, delta: -1 }));
    card.querySelector(".module-down").addEventListener("click", () => session.layout("step", { id, delta: 1 }));
    for (const btn of card.querySelectorAll(".size-btn")) {
      btn.addEventListener("click", () => session.layout("resize", { id, size: btn.dataset.size }));
    }
    const dragHandle = card.querySelector(".module-drag");
    dragHandle.addEventListener("dragstart", event => {
      if (!editingLayout) { event.preventDefault(); return; }
      dragSource = id;
      card.dataset.dragging = "true";
      event.dataTransfer?.setData("text/plain", id);
    });
    dragHandle.addEventListener("dragend", () => {
      dragSource = "";
      for (const el of moduleCards.values()) {
        delete el.dataset.dragging;
        delete el.dataset.dragOver;
      }
    });
    card.addEventListener("dragover", event => {
      if (!editingLayout || !dragSource || dragSource === id) return;
      event.preventDefault();
      card.dataset.dragOver = "true";
    });
    card.addEventListener("dragleave", () => { delete card.dataset.dragOver; });
    card.addEventListener("drop", event => {
      if (!editingLayout) return;
      event.preventDefault();
      const from = dragSource || event.dataTransfer?.getData("text/plain");
      delete card.dataset.dragOver;
      if (from && from !== id) session.layout("move", { from, to: id });
    });
    moduleCards.set(id, card);
    return card;
  }

  const clockCard = createModuleCard("clock");
  const primary = mountStage(clockCard.querySelector(".module-body"));

  const tasksCard = createModuleCard("today-tasks");
  clone("module-tasks-template", tasksCard.querySelector(".module-body"));
  const taskView = mountReplayWebTasks(tasksCard.querySelector(".today-panel"), session);

  const reportCard = createModuleCard("daily-report");
  clone("module-report-template", reportCard.querySelector(".module-body"));
  const reportView = mountReplayWebReport(clockCard, reportCard.querySelector(".report-panel"), session, primary.editNote, {
    saveInVault, obsidian, notify: showToast,
  });

  const interruptionsCard = createModuleCard("interruptions");
  clone("module-interruptions-template", interruptionsCard.querySelector(".module-body"));
  const interruptionsView = mountReplayWebInterruptions(interruptionsCard.querySelector(".interruptions-panel"), session, primary.editNote);

  const petCard = createModuleCard("desk-pet");
  clone("module-pet-template", petCard.querySelector(".module-body"));
  petCard.querySelector(".pet-settings-link").addEventListener("click", event => primary.openSettings(event));
  const petPanel = petCard.querySelector(".pet-panel");
  const petBubble = petCard.querySelector(".pet-bubble");
  const petMediaBox = petCard.querySelector(".pet-media");

  // Layout edit toolbar controls
  const presetButtons = new Map();
  for (const preset of ReplayLayout.presets) {
    const btn = button(doc, preset.label, () => session.layout("preset", preset.id));
    btn.dataset.preset = preset.id;
    presetButtons.set(preset.id, btn);
    layoutPresetsEl.append(btn);
  }
  const editToggles = [...(obsidian ? [pluginTopbar.querySelector(".layout-edit-toggle")] : doc.querySelectorAll(".layout-edit-toggle"))];
  function setEditing(value) {
    editingLayout = Boolean(value);
    for (const btn of editToggles) btn.setAttribute("aria-pressed", String(editingLayout));
    layoutToolbar.hidden = !editingLayout;
    shell.dataset.editing = String(editingLayout);
    for (const card of moduleCards.values()) {
      card.querySelector(".module-edit-bar").hidden = !editingLayout;
    }
  }
  for (const btn of editToggles) btn.addEventListener("click", () => setEditing(!editingLayout));
  layoutToolbar.querySelector(".layout-done").addEventListener("click", () => setEditing(false));

  function syncLayout(state) {
    const items = state.layout.items;
    const key = items.map(item => `${item.id}:${item.size}`).join(",");
    if (key !== lastLayoutKey) {
      lastLayoutKey = key;
      const ordered = items.map(item => {
        const card = moduleCards.get(item.id);
        card.dataset.size = item.size;
        for (const btn of card.querySelectorAll(".size-btn")) {
          btn.setAttribute("aria-pressed", String(btn.dataset.size === item.size));
        }
        return card;
      });
      grid.replaceChildren(...ordered);
      const currentPreset = ReplayLayout.activePreset(state.layout);
      for (const [id, btn] of presetButtons) btn.setAttribute("aria-pressed", String(id === currentPreset));
      const missing = ReplayLayout.missing(state.layout);
      layoutAddArea.hidden = missing.length === 0;
      layoutAddList.replaceChildren(...missing.map(def => button(doc, `+ ${def.label}`, () => session.layout("add", { id: def.id }))));
    }
    const count = items.length;
    items.forEach((item, index) => {
      const card = moduleCards.get(item.id);
      card.querySelector(".module-up").disabled = index === 0;
      card.querySelector(".module-down").disabled = index === count - 1;
    });
  }

  function renderPet(state, now) {
    const status = ReplayPet.statusOf(state, now);
    petPanel.dataset.mood = status.mood;
    petPanel.dataset.breathing = String(status.breathing);
    petBubble.hidden = !status.bubble;
    if (status.bubble) text(petBubble, status.bubble);
    const media = session.getPetMedia();
    const key = `${media.video}|${media.image}|${media.transparent}|${prefersReducedMotion()}`;
    if (key !== lastPetKey) {
      lastPetKey = key;
      syncPetElement(petMediaBox, media);
    }
  }

  function render(state, now, failed, sound) {
    syncLayout(state);
    const running = Boolean(ReplayWebRun.active(state.timer.run) && state.timer.run.pausedAt === null && !state.report.active);
    if (running && editingLayout) setEditing(false);
    shell.dataset.running = String(running);
    shell.dataset.tickMode = session.tickMode();
    for (const item of state.layout.items) {
      const card = moduleCards.get(item.id);
      const hideCard = running && item.id !== "clock" && item.id !== "desk-pet";
      if (hideCard && !card.hidden && card.contains(doc.activeElement)) clockCard.querySelector(".clock-toggle")?.focus();
      card.hidden = hideCard;
      card.inert = hideCard;
    }
    for (const controller of stages) controller.render(state, now, failed, sound);
    for (const controller of signFloats) controller.render(state, now);
    if (!tasksCard.hidden && tasksCard.isConnected) taskView(state, now);
    if (!reportCard.hidden && reportCard.isConnected) reportView(state, now);
    if (!interruptionsCard.hidden && interruptionsCard.isConnected) interruptionsView(state, now);
    if (!petCard.hidden && petCard.isConnected) renderPet(state, now);
  }

  if (!obsidian) {
    const principle = doc.querySelector(".principle-dialog");
    const principleOpen = doc.querySelector(".principle-open");
    if (principle && principleOpen) {
      const onOpen = () => principle.showModal();
      const onCloseBtn = () => principle.close();
      const onClosed = () => principleOpen.focus();
      principleOpen.addEventListener("click", onOpen);
      principle.querySelector("button").addEventListener("click", onCloseBtn);
      principle.addEventListener("close", onClosed);
      cleanups.push(() => {
        principleOpen.removeEventListener("click", onOpen);
        principle.querySelector("button").removeEventListener("click", onCloseBtn);
        principle.removeEventListener("close", onClosed);
      });
    }
  }

  cleanups.push(shortcuts(doc));
  session.setRuntimeChecks({
    floatVisible: () => Boolean((pip && !pip.closed && !pip.document.hidden) || videoPip),
    dialExact: () => dialExactUntil > Date.now(),
  });
  cleanups.push(session.subscribe(render));

  return {
    floatVisible: () => Boolean((pip && !pip.closed && !pip.document.hidden) || videoPip),
    dispose() {
      win.clearTimeout(toastTimer);
      pip?.close();
      videoPip?.close();
      if (inline) hideInline();
      primary.dispose();
      stages.delete(primary);
      for (const fn of cleanups) fn();
      root.replaceChildren();
    },
  };
}

function mountReplayWebInterruptions(panel, session, editNote) {
  const doc = panel.ownerDocument;
  const list = panel.querySelector(".interrupt-module-list");
  const empty = panel.querySelector(".interrupt-empty");
  const count = panel.querySelector(".interrupt-count");
  let last;

  return function render(state, now) {
    const today = ReplayReports.localDay(now);
    const second = Math.floor(now / 1000);
    if (last?.state === state && last.today === today && (!state.report.active || last.second === second)) return;
    const day = ReplayWebReport.summary(state, today, now);
    const items = day.interruptions;
    count.textContent = items.length ? `${items.length} 次` : "";
    empty.hidden = items.length > 0;
    list.replaceChildren(...items.map(row => {
      const item = doc.createElement("div");
      item.className = "interrupt-row";
      item.dataset.id = row.id;
      const span = doc.createElement("span");
      span.textContent = ReplayWebReport.interruptionText(row, today, now);
      const edit = doc.createElement("button");
      edit.type = "button";
      edit.textContent = "编辑";
      edit.addEventListener("click", () => editNote(row.id, edit));
      item.append(span, edit);
      return item;
    }));
    last = { state, today, second };
  };
}

function mountReplayWebTasks(panel, session) {
  const owner = panel.ownerDocument;
  const list = panel.querySelector(".task-items");
  const empty = panel.querySelector(".task-empty");
  const history = panel.querySelector(".task-history select");
  const form = panel.querySelector(".task-add");
  let chosen;
  let editing;
  let last;
  let day;

  function render(state, now) {
    const dates = ReplayTasks.recent(now);
    const today = dates[0];
    if (today !== day) {
      day = today;
      history.replaceChildren(...dates.map((value, index) => {
        const option = owner.createElement("option");
        option.value = value;
        option.textContent = index ? value : "今天 · " + value.slice(5);
        return option;
      }));
      if (!dates.includes(chosen)) chosen = undefined;
      editing = null;
    }
    const showing = chosen ?? today;
    const current = showing === today;
    history.value = showing;
    const rows = state.tasks.days[showing] ?? [];
    const pinned = current && state.web.anchor?.date === today ? state.web.anchor.id : "";
    if (last?.rows === rows && last.date === showing && last.pinned === pinned && last.editing === editing) return;
    last = { rows, date: showing, pinned, editing };
    form.hidden = !current;
    list.replaceChildren(...rows.map(row => {
      const item = owner.createElement("li");
      item.dataset.id = row.id;
      item.classList.toggle("task-done", row.done);
      const checkbox = owner.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = row.done;
      checkbox.disabled = !current;
      checkbox.setAttribute("aria-label", "完成 " + row.text);
      checkbox.addEventListener("change", () => session.tasks("task-toggle", { id: row.id, day: showing }));
      const controls = owner.createElement("div");
      controls.className = "task-actions";
      const title = owner.createElement(current ? "button" : "span");
      title.textContent = row.text;
      title.className = "task-title";
      if (current) {
        title.type = "button";
        title.title = "设为当前专注任务";
        title.setAttribute("aria-pressed", String(pinned === row.id));
        title.addEventListener("click", () => session.pin(row.id));
      }
      item.append(checkbox, title, controls);
      if (current && editing !== row.id) {
        for (const [label, action] of [["编辑", () => {
          editing = row.id;
          render(session.get(), Date.now());
          list.querySelector(".task-edit input")?.focus();
        }], ["删除", () => session.tasks("task-delete", { id: row.id, day: showing })]]) {
          const btn = owner.createElement("button");
          btn.type = "button";
          btn.textContent = label;
          btn.addEventListener("click", action);
          controls.append(btn);
        }
      } else if (current) {
        const editor = owner.createElement("form");
        editor.className = "task-edit";
        const value = owner.createElement("input");
        value.value = row.text;
        value.maxLength = 180;
        value.required = true;
        value.setAttribute("aria-label", "编辑任务");
        const submit = owner.createElement("button");
        submit.textContent = "保存";
        editor.append(value, submit);
        editor.addEventListener("submit", event => {
          event.preventDefault();
          if (!value.value.trim()) return;
          editing = null;
          session.tasks("task-edit", { day: showing, id: row.id, text: value.value });
        });
        item.replaceChild(editor, title);
      }
      return item;
    }));
    empty.hidden = rows.length > 0;
    empty.textContent = current ? "今天还没有任务。" : "这一天没有任务。";
  }

  history.addEventListener("change", () => {
    chosen = history.value === day ? undefined : history.value;
    editing = null;
    render(session.get(), Date.now());
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const input = form.elements.namedItem("text");
    if (!input.value.trim()) return;
    session.tasks("task-add", { text: input.value });
    input.value = "";
    input.focus();
  });
  return render;
}
