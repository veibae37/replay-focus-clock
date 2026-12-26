function mountReplayView(root, session, { web = false, styles = "", documents, saveReport } = {}) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const views = new Set();
  const labels = { idle: "准备专注", focus: "学习段", micro: "微休", waiting: "可以开始长休", long: "长休", done: "本轮完成" };
  const templates = doc.createElement("template");
  templates.innerHTML = ReplayTemplates;
  root.classList.add("replay-surface");
  let inline;
  let pip;
  let opening = false;
  let disposed = false;
  let lastFrame;

  function clone(id, target) {
    const template = templates.content.querySelector(`#${id}`);
    target.append(target.ownerDocument.importNode(template.content, true));
  }

  function text(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function muteLabel(button, muted) {
    button.setAttribute("aria-pressed", String(muted));
    text(button, muted ? "已静音" : "静音");
  }

  function mountClock(target, compact = false) {
    clone("clock-template", target);
    clone("settings-template", target);
    clone("interruption-template", target);
    const find = selector => target.querySelector(selector);
    const view = {
      compact, card: find(".clock-card"), label: find(".phase"), digits: find(".timer span"),
      progress: find(".progress"), toggle: find(".toggle"), mode: find(".switch"),
      pending: find(".pending"), accept: find(".accept"), skipActive: find(".skip-active"),
      summary: find(".summary"), storage: find(".storage-note"), float: find(".float-button"), sound: find(".float-sound"),
      digital: find(".digital-face"), dialFace: find(".dial-face"), dial: find(".clock-dial"),
      exact: find(".dial-exact"), second: find(".dial-second"), settingsButton: find(".dial-settings"),
      display: find(".display-toggle"), secondsButton: find(".seconds-toggle"), reset: find(".reset"),
      skipPending: find(".skip-pending"), interrupt: find(".interrupt-toggle"),
      note: find(".interrupt-note"), interruption: find(".interrupt-status"), exactUntil: 0,
    };
    views.add(view);
    view.float.hidden = compact || !web;
    if (web && !compact) view.float.addEventListener("click", toggleFloat);
    view.sound?.addEventListener("click", () => session.timer("mute"));
    for (const action of ["toggle", "reset", "skip-active", "accept", "skip-pending"]) {
      find(`.${action}`).addEventListener("click", () => session.timer(action));
    }
    view.mode.addEventListener("click", () => session.timer("continuous"));

    const timerButton = find(".timer");
    const dialog = find("dialog");
    const form = dialog.querySelector("form");
    const error = dialog.querySelector(".error");
    const fields = Object.entries(ReplayClock.fields);
    for (const [name, field] of fields) {
      const input = form.elements.namedItem(name);
      input.min = field.min;
      input.max = field.max;
      input.step = field.step;
    }
    let settingsTrigger;
    function openSettings(event) {
      settingsTrigger = event.currentTarget;
      const settings = session.getState().timer.settings;
      for (const [name] of fields) form.elements.namedItem(name).value = settings[name];
      error.hidden = true;
      dialog.showModal();
    }
    timerButton.addEventListener("click", openSettings);
    view.settingsButton.addEventListener("click", openSettings);
    dialog.addEventListener("close", () => settingsTrigger?.focus());
    find(".cancel").addEventListener("click", () => dialog.close());
    form.addEventListener("submit", event => {
      event.preventDefault();
      const settings = Object.fromEntries(fields.map(([name]) => [name, form.elements.namedItem(name).valueAsNumber]));
      const validation = ReplayClock.validate(settings);
      if (validation) {
        error.hidden = false;
        text(error, validation.message);
        form.elements.namedItem(validation.name).focus();
        return;
      }
      session.timer("save", settings);
      dialog.close();
    });
    view.display.addEventListener("click", () => { view.exactUntil = 0; session.display("dial"); });
    view.secondsButton.addEventListener("click", () => session.display("seconds"));
    view.dial.addEventListener("click", () => {
      const now = Date.now();
      view.exactUntil = view.exactUntil > now ? 0 : now + 5000;
      repaint();
    });
    view.interrupt.addEventListener("click", session.interrupt);
    const editor = find(".interrupt-editor");
    const editorForm = editor.querySelector("form");
    const note = editorForm.elements.namedItem("note");
    let editingId;
    let editTrigger;
    view.editInterruption = (id, trigger) => {
      const report = session.getState().report;
      const record = report.active?.id === id ? report.active : report.interruptions.find(row => row.id === id);
      if (!record) return;
      editingId = id;
      editTrigger = trigger;
      note.value = record.note;
      editor.showModal();
    };
    editor.querySelector(".interrupt-cancel").addEventListener("click", () => editor.close());
    editor.addEventListener("close", () => editTrigger?.focus());
    editorForm.addEventListener("submit", event => {
      event.preventDefault();
      session.editInterruption(editingId, note.value);
      editor.close();
    });
    view.note.addEventListener("click", () => view.editInterruption(session.getState().report.active?.id, view.note));
    target.addEventListener("pointerdown", session.unlock, { passive: true });
    target.addEventListener("keydown", session.unlock);
    return view;
  }

  function mountSound(card) {
    clone("sound-template", card);
    card.insertBefore(card.querySelector(".sound-panel"), card.querySelector(".pending"));
    const select = card.querySelector(".cue-select");
    const preview = card.querySelector(".preview-cue");
    const mute = card.querySelector(".mute-cue");
    const status = card.querySelector(".cue-status");
    for (const { id, label } of [{ id: "random", label: "随机（20 种）" }, { id: "original", label: "原版短音" }, ...ReplayAudio.clips()]) {
      const option = doc.createElement("option");
      option.value = id;
      option.textContent = label;
      select.append(option);
    }
    select.addEventListener("change", () => session.select(select.value));
    preview.addEventListener("click", session.preview);
    mute.addEventListener("click", () => session.timer("mute"));
    return (state, message) => {
      const { muted, continuous } = state.timer;
      if (select.value !== state.cue.selection) select.value = state.cue.selection;
      muteLabel(mute, muted);
      preview.disabled = muted || continuous || Boolean(state.report.active);
      const label = state.report.active ? "打断期间静音" : continuous ? "连续模式已静音" : muted ? "" : message;
      status.hidden = !label;
      text(status, label);
    };
  }

  function render(state, now, failed, soundStatus) {
    lastFrame = [state, now, failed, soundStatus];
    const timer = state.timer;
    const clock = ReplayClock.display(timer, now);
    const seconds = Math.ceil(clock.ms / 1000);
    const digits = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    const settings = timer.run && clock.phase !== "done" ? timer.run.settings : timer.settings;
    const toggleLabel = {
      idle: "开始专注", waiting: "开始长休", done: "开始下一轮",
    }[clock.phase] ?? (clock.paused ? "继续" : "暂停");
    const floating = Boolean(pip || (inline && !inline.hidden));
    const interruption = state.report.active;
    const interrupted = Boolean(interruption);
    const { dial, seconds: showSeconds } = state.display;
    for (const view of views) {
      view.card.dataset.phase = clock.phase;
      text(view.label, labels[clock.phase] + (interrupted ? " · 打断中" : clock.paused ? " · 已暂停" : ""));
      text(view.digits, digits);
      view.progress.value = clock.progress;
      text(view.toggle, toggleLabel);
      view.toggle.disabled = view.reset.disabled = view.mode.disabled = interrupted;
      view.mode.setAttribute("aria-checked", String(timer.continuous));
      view.pending.hidden = !timer.run?.pending;
      view.accept.disabled = clock.paused || interrupted;
      view.skipPending.disabled = view.skipActive.disabled = interrupted;
      view.skipActive.hidden = clock.phase !== "micro";
      text(view.interrupt, interrupted ? "回来继续" : "打断");
      view.interrupt.setAttribute("aria-pressed", String(interrupted));
      view.note.hidden = !interrupted;
      view.interruption.hidden = !interrupted;
      if (interrupted) {
        text(view.note, interruption.note ? "编辑打断事项" : "填写事项");
        text(view.interruption, `开始 ${ReplayReports.time(interruption.start, ReplayReports.localDay(now))}${interruption.note ? " · " + interruption.note : ""}`);
      }
      view.digital.hidden = dial;
      view.dialFace.hidden = !dial;
      view.display.setAttribute("aria-pressed", String(dial));
      text(view.display, dial ? "数字" : "指针");
      view.secondsButton.hidden = !dial;
      view.secondsButton.setAttribute("aria-pressed", String(showSeconds));
      view.second.hidden = !showSeconds;
      if (dial) {
        view.dial.style.setProperty("--hour-angle", (seconds / 120) % 360 + "deg");
        view.dial.style.setProperty("--minute-angle", (seconds / 10) % 360 + "deg");
        view.dial.style.setProperty("--second-angle", (seconds * 6) % 360 + "deg");
        const revealed = view.exactUntil > now;
        view.exact.hidden = !revealed;
        view.dial.setAttribute("aria-expanded", String(revealed));
        if (revealed) text(view.exact, `剩余 ${digits} · 本地 ${ReplayReports.time(now, ReplayReports.localDay(now))}`);
      }
      if (!view.compact) {
        text(view.summary, `学习 ${settings.focus} 分钟（含微休） · 微休 ${settings.micro} 秒 · 随机间隔 ${settings.min}–${settings.max} 分钟 · 长休 ${settings.long} 分钟`);
        text(view.float, opening ? "正在打开…" : floating ? "收起悬浮" : "悬浮");
        view.float.setAttribute("aria-expanded", String(floating));
        view.float.disabled = opening;
      }
      if (view.sound) muteLabel(view.sound, timer.muted);
      view.storage.hidden = !failed;
    }
    if (web) doc.title = clock.phase === "idle" ? "重放专注钟" : `${digits} · ${labels[clock.phase]} · 重放专注钟`;
    renderSound(state, soundStatus);
    tasksView.render(state.tasks, now);
    reportView.render(state, now);
  }

  function repaint() {
    if (!disposed && lastFrame) render(...lastFrame);
  }

  function mountFloat(target, label, close) {
    clone("float-header-template", target);
    text(target.querySelector(".float-label"), label);
    target.querySelector(".collapse").addEventListener("click", close);
    return mountClock(target, true);
  }

  function hideInline() {
    inline.querySelector("dialog[open]")?.close();
    inline.hidden = true;
    repaint();
    root.querySelector(".float-button").focus();
  }

  function showInline() {
    if (!inline) {
      inline = doc.createElement("aside");
      inline.className = "replay-surface float compact";
      inline.id = "inline-view";
      inline.setAttribute("aria-label", "页内浮窗");
      mountFloat(inline, "页内浮窗", hideInline);
      const note = doc.createElement("p");
      note.className = "details";
      note.textContent = "跨窗口置顶可用支持该功能的桌面浏览器。";
      if (win.location.protocol === "file:") {
        const preview = doc.createElement("a");
        preview.href = "http://127.0.0.1:8765/";
        preview.textContent = " 本地预览";
        note.append(preview);
      }
      inline.append(note);
      doc.body.append(inline);
    }
    inline.hidden = false;
    inline.querySelector(".collapse").focus();
  }

  async function toggleFloat() {
    if (opening) return;
    if (pip) {
      pip.close();
      return;
    }
    if (inline && !inline.hidden) {
      hideInline();
      return;
    }
    session.unlock();
    const mobile = win.navigator.userAgentData?.mobile || /Android|iPhone|iPad/.test(win.navigator.userAgent);
    if (!win.documentPictureInPicture || mobile) {
      showInline();
      repaint();
      return;
    }
    opening = true;
    let floatingWindow;
    try {
      const request = win.documentPictureInPicture.requestWindow({ width: 380, height: 410 });
      repaint();
      floatingWindow = await request;
      if (disposed) {
        floatingWindow.close();
        return;
      }
      const target = floatingWindow.document;
      target.title = "重放专注钟";
      target.documentElement.lang = "zh-CN";
      const theme = target.createElement("style");
      theme.textContent = styles;
      target.head.append(theme);
      target.body.className = "replay-page replay-surface pip compact";
      const view = mountFloat(target.body, "系统置顶浮窗", () => floatingWindow.close());
      pip = floatingWindow;
      floatingWindow.addEventListener("pagehide", () => {
        views.delete(view);
        pip = null;
        repaint();
      }, { once: true });
    } catch {
      floatingWindow?.close();
      if (!disposed) showInline();
    } finally {
      opening = false;
      repaint();
    }
  }

  const main = mountClock(root);
  const renderSound = mountSound(main.card);
  const tasksView = mountReplayTasks(root, session, clone, documents, web);
  const reportView = mountReplayReport(root, session, clone, main.editInterruption, saveReport);
  const unsubscribe = session.subscribe({
    render,
    visible: () => (root.isConnected && doc.visibilityState === "visible")
      || (pip && !pip.closed && pip.document.visibilityState === "visible"),
  });

  return () => {
    disposed = true;
    unsubscribe();
    tasksView.dispose();
    reportView.dispose();
    pip?.close();
    inline?.remove();
    root.removeEventListener("pointerdown", session.unlock);
    root.removeEventListener("keydown", session.unlock);
    root.replaceChildren();
  };
}
