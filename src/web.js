(() => {
  const key = "replay-focus-clock.v2";
  const makeId = () => window.crypto?.randomUUID?.() ?? Date.now() + "-" + Math.random().toString(36).slice(2);
  const clips = [{ id: "original", label: "原版短音" }, ...ReplayAudio.clips()];
  const audio = ReplayAudio.create(window);
  const listeners = new Set();
  let stored;
  let failed = false;
  try { stored = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem("replay-focus-clock.v1")); }
  catch { failed = true; }
  let state = ReplayWebRun.restore(stored, Date.now(), makeId, clips);
  let sound = "";
  let request = 0;

  function publish(now = Date.now()) {
    for (const listener of listeners) listener(state, now, failed, sound);
  }

  function set(next) {
    if (next === state) return;
    state = next;
    try { localStorage.setItem(key, JSON.stringify(state)); failed = false; }
    catch { failed = true; }
  }

  const allowed = () => !state.timer.muted && !state.report.active && !(state.web.round?.continuous ?? state.timer.continuous);
  function unlock() {
    if (allowed()) audio.unlock();
  }

  async function play(preview) {
    if (!allowed()) return;
    const pool = clips.filter(clip => clip.id !== state.cue.last);
    const clip = state.cue.selection === "random"
      ? pool[Math.floor(Math.random() * pool.length)] : clips.find(item => item.id === state.cue.selection);
    const pending = ++request;
    if (await audio.play(clip, preview, allowed)) {
      if (pending !== request || !allowed()) return;
      set({ ...state, cue: { ...state.cue, last: clip.id } });
      sound = `${preview ? "试听" : "刚播放"} · ${clip.label}`;
    } else if (preview && pending === request) sound = "暂时无法播放提示音。";
    publish();
  }

  function tick(live) {
    const now = Date.now();
    const outcome = ReplayWebRun.advance(state, now, Math.random, live);
    set(outcome.state);
    if (outcome.cue) play(false);
    publish(now);
  }

  function visibility(hidden) {
    const now = Date.now();
    set(ReplayWebRun.visibility(state, now, hidden, Math.random));
    publish(now);
  }

  const session = {
    clips, unlock, get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state, Date.now(), failed, sound);
      return () => listeners.delete(listener);
    },
    command(action, value) {
      const now = Date.now();
      set(ReplayWebRun.command(state, action, value, now, Math.random, makeId));
      if (!allowed()) { request++; audio.stop(); }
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
    display(field) {
      set({ ...state, display: { ...state.display, [field]: !state.display[field] } });
      publish();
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
    preview: () => play(true),
  };

  const app = mountReplayWeb(document.querySelector("#main-view"), session);
  document.addEventListener("visibilitychange", () => visibility(document.hidden));
  window.addEventListener("pagehide", () => visibility(true));
  window.addEventListener("pageshow", () => visibility(document.hidden));
  visibility(document.hidden);
  window.setInterval(() => tick(!document.hidden || app.floatVisible()), 200);
})();
