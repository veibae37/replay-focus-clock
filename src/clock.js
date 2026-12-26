// 独立计时逻辑。时间戳和随机数由调用方传入，不依赖 DOM、音频或存储。
const ReplayClock = (() => {
  const minute = 60000;
  const defaults = Object.freeze({ focus: 90, long: 20, min: 7, max: 15, micro: 20 });
  const fields = {
    focus: { label: "学习段", min: 0.1, max: 240, step: 0.1, unit: "分钟" },
    long: { label: "长休", min: 0.1, max: 120, step: 0.1, unit: "分钟" },
    min: { label: "随机间隔下界", min: 0.1, max: 120, step: 0.1, unit: "分钟" },
    max: { label: "随机间隔上界", min: 0.1, max: 120, step: 0.1, unit: "分钟" },
    micro: { label: "微休", min: 0.1, max: 120, step: 0.1, unit: "秒" },
  };

  function validate(settings) {
    for (const [name, field] of Object.entries(fields)) {
      const value = settings?.[name];
      if (!Number.isFinite(value) || value < field.min || value > field.max) {
        return { name, message: `${field.label}须在 ${field.min}～${field.max} ${field.unit}之间。` };
      }
      if (Math.abs(value / field.step - Math.round(value / field.step)) > 1e-8) {
        return { name, message: `${field.label}请按 ${field.step} ${field.unit}填写。` };
      }
    }
    if (settings.min > settings.max) return { name: "max", message: "随机间隔上界须大于或等于下界。" };
    return null;
  }

  function initial() {
    return { settings: { ...defaults }, continuous: false, muted: false, run: null };
  }

  function restore(saved) {
    const state = initial();
    if (!saved || typeof saved !== "object") return state;
    if (!validate(saved.settings)) state.settings = saved.settings;
    state.continuous = saved.continuous === true;
    state.muted = saved.muted === true;
    const run = saved.run;
    if (run && !validate(run.settings) && ["focus", "waiting", "long", "done"].includes(run.phase)
      && Number.isFinite(run.focusEnds) && Number.isFinite(run.next)
      && [run.pausedAt, run.microEnds, run.longEnds].every(value => value === null || Number.isFinite(value))
      && (run.phase !== "long" || Number.isFinite(run.longEnds)) && typeof run.pending === "boolean") {
      state.run = run;
    }
    return state;
  }

  function interval(settings, random) {
    return Math.round((settings.min + (settings.max - settings.min) * random()) * minute);
  }

  function microCutoff(run) {
    const protection = Math.min(10 * minute, run.settings.focus * minute / 2);
    return run.focusEnds - protection - run.settings.micro * 1000;
  }

  function startLong(run, now) {
    return { ...run, phase: "long", longEnds: now + run.settings.long * minute, microEnds: null, pending: false };
  }

  function advance(state, now, random, live) {
    let run = state.run;
    let cue = false;
    if (!run || run.pausedAt !== null) return { state, cue };
    if (run.phase === "focus" && now >= run.focusEnds) {
      run = state.continuous
        ? { ...run, phase: "waiting", pending: false, microEnds: null }
        : startLong(run, run.focusEnds);
    }
    if (run.phase === "long" && now >= run.longEnds) run = { ...run, phase: "done" };
    if (run.phase === "focus") {
      const cutoff = microCutoff(run);
      if (run.pending && now > cutoff) run = { ...run, pending: false };
      const microEnds = run.microEnds;
      if (microEnds !== null && now >= microEnds) run = { ...run, microEnds: null };
      if (run.next <= now && run.next <= cutoff) {
        run = { ...run };
        while (run.next <= now && run.next <= cutoff) {
          const due = run.next;
          run.next += interval(run.settings, random);
          // 页面错过提醒时继续推进候选时间，避免补响。
          if (!live || now - due > 1500 || now > cutoff || (microEnds !== null && due < microEnds)) continue;
          if (state.continuous) {
            run.pending = true;
          } else {
            run.microEnds = now + run.settings.micro * 1000;
            cue = !state.muted;
          }
        }
      }
    }
    return { state: run === state.run ? state : { ...state, run }, cue };
  }

  function act(state, action, now, random, settings) {
    const run = state.run;
    switch (action) {
      case "save":
        return validate(settings) ? state : { ...state, settings: { ...settings } };
      case "mute":
        return { ...state, muted: !state.muted };
      case "continuous":
        return { ...state, continuous: !state.continuous, run: run?.pending ? { ...run, pending: false } : run };
      case "reset":
        return { ...state, run: null };
      case "toggle":
        if (!run || run.phase === "done") {
          return { ...state, run: {
            settings: state.settings, phase: "focus", focusEnds: now + state.settings.focus * minute,
            next: now + interval(state.settings, random), pausedAt: null, microEnds: null, longEnds: null, pending: false,
          } };
        }
        if (run.phase === "waiting") return { ...state, run: startLong(run, now) };
        if (run.pausedAt === null) return { ...state, run: { ...run, pausedAt: now } };
        const delay = Math.max(0, now - run.pausedAt);
        return { ...state, run: {
          ...run, pausedAt: null, focusEnds: run.focusEnds + delay, next: run.next + delay,
          microEnds: run.microEnds === null ? null : run.microEnds + delay,
          longEnds: run.longEnds === null ? null : run.longEnds + delay,
        } };
      case "accept":
        if (run?.pending && run.pausedAt === null && now <= microCutoff(run)) {
          return { ...state, run: { ...run, pending: false, microEnds: now + run.settings.micro * 1000 } };
        }
        return state;
      case "skip-pending":
        return run?.pending ? { ...state, run: { ...run, pending: false } } : state;
      case "skip-active":
        return run?.microEnds != null ? { ...state, run: { ...run, microEnds: null } } : state;
      default:
        return state;
    }
  }

  function display(state, now) {
    const run = state.run;
    if (!run) return { phase: "idle", ms: state.settings.focus * minute, progress: 0, paused: false };
    const current = run.pausedAt ?? now;
    const phase = run.microEnds !== null ? "micro" : run.phase;
    const segments = {
      focus: [run.focusEnds, run.settings.focus * minute],
      micro: [run.microEnds, run.settings.micro * 1000],
      long: [run.longEnds, run.settings.long * minute],
      waiting: [current, 1],
      done: [current, 1],
    };
    const [ends, duration] = segments[phase];
    const ms = Math.max(0, ends - current);
    return { phase, ms, progress: Math.max(0, 1 - ms / duration), paused: run.pausedAt !== null };
  }

  return { fields, validate, restore, advance, act, display };
})();
