function createReplayWebSession(win, { saved, save, loadFailed = false, petStore = null, pruneDays = 180 } = {}) {
  const makeId = () => win.crypto?.randomUUID?.() ?? Date.now() + "-" + Math.random().toString(36).slice(2);
  const clips = ReplayAudio.allClips();
  const audio = ReplayAudio.create(win);
  const listeners = new Set();
  const toastListeners = new Set();
  let failed = loadFailed;
  let state = ReplayWebRun.prune(ReplayWebRun.restore(saved, Date.now(), makeId, clips), Date.now(), pruneDays);
  let sound = "";
  let request = 0;
  let customPet = null;
  let fastTimer = null;
  let slowTimer = null;
  let tickMode = "idle";
  let disposed = false;
  let floatVisibleCheck = () => false;
  let dialExactCheck = () => false;

  function emitToast(message) {
    if (!message) return;
    for (const listener of toastListeners) listener(message);
  }

  function publish(now = Date.now()) {
    syncTimers();
    for (const listener of listeners) listener(state, now, failed, sound);
  }

  function set(next, persist = true) {
    if (next === state) return;
    state = next;
    if (!persist) return;
    try {
      const pruned = ReplayWebRun.prune(state, Date.now(), pruneDays);
      state = pruned;
      const res = save(pruned);
      if (res?.then) Promise.resolve(res).then(() => { failed = false; }, () => { failed = true; publish(); });
      else failed = false;
    } catch {
      failed = true;
    }
  }

  const allowed = () => !disposed && !state.timer.muted && !state.report.active && !(state.web.round?.continuous ?? state.timer.continuous);
  function unlock() {
    if (allowed()) audio.unlock();
  }

  function muteReason() {
    if (state.report.active) return "打断期间已静音";
    if (state.timer.muted) return "当前已静音，请先取消静音再试听";
    if (state.web.round?.continuous ?? state.timer.continuous) return "连续模式下不播放提示音";
    return "";
  }

  async function play(preview) {
    if (!allowed()) {
      if (preview) {
        const reason = muteReason();
        sound = reason;
        emitToast(reason);
        publish();
      }
      return;
    }
    const clip = ReplayAudio.choose(state.cue, Math.random);
    const randomMode = state.cue.selection === "random";
    const pending = ++request;
    if (await audio.play(clip, preview, allowed, { random: randomMode })) {
      if (pending !== request || !allowed()) return;
      set({ ...state, cue: { ...state.cue, last: clip.id } });
      sound = `${preview ? "试听" : "刚播放"} · ${clip.label}`;
    } else if (preview && pending === request) {
      sound = "暂时无法播放提示音。";
      emitToast(sound);
    }
    publish();
  }

  function tick(live) {
    if (disposed) return;
    const now = Date.now();
    const outcome = ReplayWebRun.advance(state, now, Math.random, live);
    set(outcome.state);
    if (outcome.cue) play(false);
    publish(now);
  }

  function syncTimers() {
    if (disposed) return;
    const run = state.timer.run;
    const fast = Boolean((ReplayWebRun.active(run) && run.pausedAt === null && !state.report.active) || dialExactCheck());
    const slow = Boolean(!fast && state.report.active);
    const desired = fast ? "fast" : slow ? "slow" : "idle";
    if (desired === tickMode) return;
    win.clearInterval(fastTimer);
    win.clearInterval(slowTimer);
    fastTimer = null;
    slowTimer = null;
    tickMode = desired;
    if (desired === "fast") {
      fastTimer = win.setInterval(() => tick(!win.document.hidden || floatVisibleCheck()), 200);
    } else if (desired === "slow") {
      slowTimer = win.setInterval(() => publish(Date.now()), 1000);
    }
  }

  function visibility(hidden) {
    if (disposed) return;
    const now = Date.now();
    set(ReplayWebRun.visibility(state, now, hidden, Math.random));
    publish(now);
  }

  function getPetMedia() {
    const base = ReplayPet.defaultAssets();
    if (!customPet) return { ...base, name: "小🥛" };
    return {
      video: customPet.kind === "video" ? customPet.dataUrl : "",
      image: customPet.kind === "image" ? customPet.dataUrl : base.image,
      transparent: customPet.transparent === true,
      custom: true,
      name: customPet.name || "自定义形象",
    };
  }

  if (petStore?.load) {
    Promise.resolve(petStore.load()).then(loaded => {
      if (disposed || !loaded?.dataUrl) return;
      customPet = loaded;
      publish();
    }).catch(() => {});
  }

  const session = {
    clips, unlock, get: () => state,
    tickMode: () => tickMode,
    setRuntimeChecks({ floatVisible, dialExact }) {
      if (floatVisible) floatVisibleCheck = floatVisible;
      if (dialExact) dialExactCheck = dialExact;
      syncTimers();
    },
    notify: emitToast,
    onToast(listener) {
      toastListeners.add(listener);
      return () => toastListeners.delete(listener);
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(state, Date.now(), failed, sound);
      syncTimers();
      return () => listeners.delete(listener);
    },
    command(action, value) {
      const now = Date.now();
      set(ReplayWebRun.command(state, action, value, now, Math.random, makeId));
      if (!allowed() || action === "accept" || action === "skip-pending" || action === "abandon") { request++; audio.stop(); }
      else if (action === "toggle" || action === "interrupt" || action === "mute") unlock();
      publish(now);
    },
    tasks(action, values) {
      const now = Date.now();
      const next = ReplayTasks.change(state.tasks, action, values, now, makeId);
      if (next !== state.tasks) {
        const report = ReplayReports.taskEvent(state.report, state.tasks, next, action, values.id, now);
        set({ ...state, tasks: next, report });
      }
      publish(now);
    },
    pin(id) {
      const date = ReplayReports.localDay(Date.now());
      const current = state.web.anchor;
      const anchor = current?.date === date && current.id === id ? null : { id, date };
      set({ ...state, web: { ...state.web, anchor } });
      publish();
    },
    display(field, value) {
      if (field === "floatStyle") {
        const style = value === "sign" ? "sign" : "classic";
        if (state.display.floatStyle === style) return;
        set({ ...state, display: { ...state.display, floatStyle: style } });
        publish();
        return;
      }
      if (field !== "dial" && field !== "seconds") return;
      set({ ...state, display: { ...state.display, [field]: typeof value === "boolean" ? value : !state.display[field] } });
      publish();
    },
    layout(action, payload) {
      let next = state.layout;
      if (action === "preset") next = ReplayLayout.applyPreset(payload);
      else if (action === "add") next = ReplayLayout.addModule(next, payload.id, payload.size);
      else if (action === "remove") next = ReplayLayout.removeModule(next, payload);
      else if (action === "resize") next = ReplayLayout.resizeModule(next, payload.id, payload.size);
      else if (action === "move") next = ReplayLayout.moveModule(next, payload.from, payload.to);
      else if (action === "step") next = ReplayLayout.stepModule(next, payload.id, payload.delta);
      if (next !== state.layout) {
        set({ ...state, layout: next });
        publish();
      }
    },
    energy(id, energy) {
      if (!ReplayWebRun.energies.includes(energy)) return;
      const settlements = state.web.settlements.map(item => item.id === id ? { ...item, energy } : item);
      set({ ...state, web: { ...state.web, settlements } });
      publish();
    },
    dismissResult() {
      set({ ...state, web: { ...state.web, result: null } });
      publish();
    },
    setVault(vault) {
      set({ ...state, web: { ...state.web, vault: vault.trim() } });
      publish();
    },
    setCue(selection) {
      if (selection !== "random" && !clips.some(clip => clip.id === selection)) return;
      audio.stop();
      request++;
      sound = "";
      set({ ...state, cue: { ...state.cue, selection } });
      publish();
    },
    getPetMedia,
    async setCustomPet(record) {
      if (petStore?.save) await petStore.save(record);
      customPet = record;
      emitToast("已替换为自定义桌宠形象。");
      publish();
    },
    async resetCustomPet() {
      if (petStore?.save) await petStore.save(null);
      customPet = null;
      emitToast("已恢复默认小🥛形象。");
      publish();
    },
    reloadExternal(parsed) {
      if (disposed) return;
      state = ReplayWebRun.prune(ReplayWebRun.restore(parsed, Date.now(), makeId, clips), Date.now(), pruneDays);
      publish();
    },
    preview: () => play(true),
    visibility,
    tick,
    dispose() {
      disposed = true;
      win.clearInterval(fastTimer);
      win.clearInterval(slowTimer);
      listeners.clear();
      toastListeners.clear();
      audio.close();
    },
  };

  return session;
}
