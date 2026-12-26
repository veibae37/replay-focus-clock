function createReplaySession(win, saved, save, loadFailed = false) {
  const audio = ReplayAudio.create(win);
  const listeners = new Set();
  let state = {
    timer: ReplayClock.restore(saved?.timer ?? saved),
    tasks: ReplayTasks.restore(saved?.tasks),
    cue: ReplayAudio.restore(saved?.cue),
  };
  let failed = loadFailed;
  let soundStatus = "";
  let audioRequest = 0;
  let saveVersion = 0;
  let idSuffix = 0;
  let pendingSave = Promise.resolve(!loadFailed);
  let disposed = false;

  function notify(now = Date.now()) {
    for (const view of listeners) view.render(state, now, failed, soundStatus);
  }

  function commit(next) {
    if (next === state) return;
    state = next;
    const version = ++saveVersion;
    const setFailed = value => {
      if (version === saveVersion && failed !== value) {
        failed = value;
        notify();
      }
    };
    try {
      const result = save(next);
      if (result?.then) pendingSave = Promise.resolve(result).then(() => { setFailed(false); return true; }, () => { setFailed(true); return false; });
      else {
        setFailed(false);
        pendingSave = Promise.resolve(true);
      }
    } catch {
      setFailed(true);
      pendingSave = Promise.resolve(false);
    }
  }

  function canPlay() {
    return !disposed && !state.timer.continuous && !state.timer.muted;
  }

  function unlock() {
    if (canPlay()) audio.unlock();
  }

  async function play(preview) {
    if (!canPlay()) return;
    const request = ++audioRequest;
    const clip = ReplayAudio.choose(state.cue, Math.random);
    const played = await audio.play(clip, preview, canPlay);
    if (!canPlay() || request !== audioRequest) return;
    if (played) {
      const cue = ReplayAudio.restore({ ...state.cue, last: clip.id });
      if (cue.last !== state.cue.last) commit({ ...state, cue });
      soundStatus = (preview ? "试听 · " : "刚播放 · ") + clip.label;
      notify();
    } else if (preview) {
      soundStatus = "暂时无法试听，请检查音频设置。";
      notify();
    }
  }

  function tick(live = [...listeners].some(view => view.visible())) {
    const now = Date.now();
    const result = ReplayClock.advance(state.timer, now, Math.random, live);
    if (result.state !== state.timer) commit({ ...state, timer: result.state });
    if (result.cue) play(false);
    notify(now);
  }

  function timer(action, settings) {
    const now = Date.now();
    const result = action === "reset" ? { state: state.timer, cue: false } : ReplayClock.advance(state.timer, now, Math.random, true);
    const next = ReplayClock.act(result.state, action, now, Math.random, settings);
    if (next !== state.timer) commit({ ...state, timer: next });
    if (!canPlay()) audio.stop();
    if (action === "toggle" || action === "mute" || action === "continuous") unlock();
    if (result.cue && next.run?.pausedAt === null && next.run.microEnds !== null) play(false);
    notify(now);
  }

  function select(selection) {
    const cue = ReplayAudio.restore({ ...state.cue, selection });
    if (cue.selection === state.cue.selection) return;
    audioRequest++;
    audio.stop();
    soundStatus = "";
    commit({ ...state, cue });
    notify();
  }

  function makeId() {
    return win.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}-${++idSuffix}`;
  }

  function tasks(action, payload) {
    const now = Date.now();
    const next = ReplayTasks.change(state.tasks, action, payload, now, makeId);
    if (next === state.tasks) {
      notify(now);
      return false;
    }
    commit({ ...state, tasks: next });
    notify(now);
    return true;
  }

  function subscribe(view) {
    listeners.add(view);
    notify();
    return () => listeners.delete(view);
  }

  const onReturn = () => tick(false);
  const interval = win.setInterval(tick, 200);
  win.document.addEventListener("visibilitychange", onReturn);
  win.addEventListener("pageshow", onReturn);
  tick(false);

  function dispose() {
    disposed = true;
    win.clearInterval(interval);
    win.document.removeEventListener("visibilitychange", onReturn);
    win.removeEventListener("pageshow", onReturn);
    listeners.clear();
    audio.close();
  }

  return { timer, tasks, select, preview: () => play(true), unlock, subscribe, dispose, makeId, saved: () => pendingSave, getState: () => state };
}
