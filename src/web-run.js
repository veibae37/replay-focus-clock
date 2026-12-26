const ReplayWebRun = (() => {
  const minute = 60000;
  const reasons = Object.freeze(["外部打断", "精力耗尽", "任务过大", "走神"]);
  const energies = Object.freeze(["心流", "正常", "疲惫"]);
  const qualityLabels = { Solid: "完整巩固", Encoded: "已学习", Interrupted: "中途折断" };
  const fields = ReplayClock.fields;
  const presets = Object.freeze([
    { id: "light", label: "轻度冲刺", focus: 45, long: 10, continuous: false },
    { id: "deep", label: "深度推演", focus: 60, long: 15, continuous: true },
    { id: "standard", label: "标准重放", focus: 90, long: 20, continuous: false },
  ].map(preset => ({ ...preset, settings: { focus: preset.focus, long: preset.long, min: 7, max: 15, micro: 20 } })));
  const duration = run => run.settings.focus * minute;
  const microCutoff = run => run.focusEnds - Math.min(10 * minute, run.settings.focus * minute / 2) - run.settings.micro * 1000;
  const active = run => run && (run.phase === "focus" || run.phase === "long");
  const isCycle = run => run && run.phase !== "done";
  const isTime = value => Number.isFinite(value) && value >= 0;
  const validate = settings => ReplayClock.validate(settings);

  function restoreTimer(saved) {
    const hasConfig = !validate(saved?.settings);
    return ReplayClock.restore({
      ...saved,
      settings: hasConfig ? { ...saved.settings } : presets[0].settings,
      continuous: hasConfig && saved.continuous === true,
    });
  }

  function roundOf(id, continuous) {
    return { id, continuous, points: [], confirmed: 0, interrupted: false, disturbances: 0, gap: null, pause: null, legacy: false };
  }

  function restore(saved, now, makeId, clips) {
    const timer = restoreTimer(saved?.timer ?? saved);
    const web = saved?.web;
    const tasks = ReplayTasks.restore(saved?.tasks);
    if (Array.isArray(saved?.tasks?.plans)) tasks.plans = saved.tasks.plans;
    const installed = new Set(clips.map(clip => clip.id));
    const settlementIds = new Set();
    const settlements = Array.isArray(web?.settlements) ? web.settlements.filter(item => {
      if (!item || typeof item.id !== "string" || settlementIds.has(item.id)
          || !isTime(item.at) || !Object.hasOwn(qualityLabels, item.quality)) return false;
      settlementIds.add(item.id);
      return true;
    }) : [];
    const tracked = web?.round;
    const round = isCycle(timer.run)
      ? tracked && typeof tracked.id === "string" && Array.isArray(tracked.points)
        ? { ...roundOf(tracked.id, tracked.continuous === true), ...tracked }
        : { ...roundOf(makeId(), timer.continuous), legacy: true }
      : null;
    const layout = typeof ReplayLayout !== "undefined" ? ReplayLayout.restore(saved?.layout) : { items: [{ id: "clock", size: "M" }] };
    const floatStyle = saved?.display?.floatStyle === "sign" ? "sign" : "classic";
    return {
      timer, tasks, layout,
      cue: { selection: installed.has(saved?.cue?.selection) ? saved.cue.selection : "random", last: installed.has(saved?.cue?.last) ? saved.cue.last : null },
      display: { dial: saved?.display?.dial === true, seconds: saved?.display?.seconds === true, floatStyle },
      report: ReplayReports.restore(saved?.report, now),
      web: {
        round, settlements, result: settlementIds.has(web?.result) ? web.result : null,
        hiddenSince: isTime(web?.hiddenSince) ? web.hiddenSince : null,
        interruptionInfo: web?.interruptionInfo && typeof web.interruptionInfo === "object" ? web.interruptionInfo : {},
        anchor: web?.anchor ?? null,
        vault: typeof web?.vault === "string" ? web.vault : "",
      },
    };
  }

  function prune(state, now, keepDays = 180) {
    const cutoff = now - keepDays * 24 * 60 * 60000;
    const cutoffDay = ReplayReports.localDay(cutoff);
    const days = Object.fromEntries(Object.entries(state.tasks.days).filter(([day]) => day >= cutoffDay));
    const reportDays = Object.fromEntries(Object.entries(state.report.days).filter(([day]) => day >= cutoffDay));
    const interruptions = state.report.interruptions.filter(item => (item.end ?? item.start) >= cutoff);
    const keptIds = new Set(interruptions.map(item => item.id));
    if (state.report.active) keptIds.add(state.report.active.id);
    const settlements = state.web.settlements.filter(item => item.at >= cutoff || item.id === state.web.result);
    const interruptionInfo = Object.fromEntries(Object.entries(state.web.interruptionInfo).filter(([id]) => keptIds.has(id)));
    return {
      ...state,
      tasks: { ...state.tasks, days },
      report: { ...state.report, days: reportDays, interruptions },
      web: { ...state.web, settlements, interruptionInfo },
    };
  }

  function quality({ focusDone, longDone, longSkipped, confirmed, disturbances, interrupted, abandoned }) {
    if (interrupted || abandoned) return "Interrupted";
    if (!focusDone) return null;
    return longDone && !longSkipped && confirmed > 0 && disturbances === 0 ? "Solid" : "Encoded";
  }

  function settle(state, at, facts) {
    const round = state.web.round;
    if (!round || state.web.settlements.some(item => item.id === round.id)) return state;
    const rating = quality({ ...round, ...facts });
    if (!rating) return state;
    const record = {
      id: round.id, at, quality: rating, energy: "", disturbances: round.disturbances,
      reason: facts.reason ?? "", interrupted: round.interrupted, abandoned: facts.abandoned === true,
      confirmed: round.confirmed, focusDone: facts.focusDone === true, longDone: facts.longDone === true,
      longSkipped: facts.longSkipped === true,
    };
    return { ...state, web: { ...state.web, round: null, result: record.id, settlements: [...state.web.settlements, record] } };
  }

  function longOverlap(before, after, cursor, hiddenSince, now) {
    if (hiddenSince === null || !before || before.pausedAt !== null) return 0;
    if (before.phase !== "long" && !(before.phase === "focus" && (after?.phase === "long" || after?.phase === "done"))) return 0;
    const run = before.phase === "long" ? before : after;
    const start = before.phase === "long" ? run.longEnds - run.settings.long * minute : before.focusEnds;
    return Math.max(0, Math.min(now, run.longEnds) - Math.max(start, hiddenSince, cursor));
  }

  function advance(state, now, random, live, force = false) {
    const { timer, report, web } = state;
    const run = timer.run;
    let round = web.round;
    if (!run || !round || report.active) return { state, cue: false };
    const atFocusEnd = run.phase === "focus" && now >= run.focusEnds;
    const freshDue = run.phase === "focus" && !atFocusEnd && run.pausedAt === null && live
      && run.next <= now && run.next <= microCutoff(run) && now <= microCutoff(run)
      && now - run.next <= 1500 && (run.microEnds === null || run.next >= run.microEnds);
    const candidateMode = round.legacy ? round.continuous : !atFocusEnd || round.continuous;
    const moved = ReplayClock.advance({ ...timer, continuous: candidateMode }, now, random, live);
    const next = moved.state.run;
    const overlap = longOverlap(run, next, report.cursor, web.hiddenSince, now);
    const gap = round.gap?.since === web.hiddenSince ? round.gap : null;
    const disturbed = overlap > 0 && !gap?.counted && (gap?.ms ?? 0) + overlap > 15000;
    const focusCheckpoint = run.phase === "focus" && run.pausedAt === null && now - report.cursor >= 15000;
    if (next === run && !disturbed && !focusCheckpoint && !force) return { state, cue: false };
    if (overlap > 0) {
      round = {
        ...round, disturbances: round.disturbances + Number(disturbed),
        gap: { since: web.hiddenSince, ms: (gap?.ms ?? 0) + overlap, counted: disturbed || gap?.counted === true },
      };
    }
    const newPending = !round.legacy && ((next.pending && !run.pending) || (next.pending && freshDue && next.next !== run.next));
    if (newPending) {
      if (run.pending) round = resolvePoint(round, false);
      round = { ...round, points: [...round.points, { at: Math.max(0, duration(next) - (next.focusEnds - now)), status: "pending" }] };
    } else if (round.legacy && next.pending && !run.pending) {
      round = { ...round, points: [...round.points, { at: Math.max(0, duration(next) - (next.focusEnds - now)), status: "pending" }] };
    } else if (round.legacy && next.microEnds !== null && next.microEnds !== run.microEnds) {
      round = { ...round, points: [...round.points, { at: Math.max(0, duration(next) - (next.focusEnds - now)), status: "triggered" }] };
    } else if (run.pending && !next.pending) {
      round = resolvePoint(round);
    }
    const advanced = next === run ? timer : { ...timer, run: next };
    let updated = {
      ...state, timer: advanced, report: ReplayReports.account(report, timer, advanced, now),
      web: round === web.round ? web : { ...web, round },
    };
    if (next.phase === "done") updated = settle(updated, next.longEnds, { focusDone: true, longDone: true });
    return { state: updated, cue: moved.cue || newPending && !round.continuous && !timer.muted };
  }

  function visibility(state, now, hidden, random) {
    if (!state.web.round && state.web.hiddenSince === null) return state;
    const updated = advance(state, now, random, false, true).state;
    const since = hidden && updated.web.round ? (updated.web.hiddenSince ?? now) : null;
    const round = !hidden && updated.web.round?.gap ? { ...updated.web.round, gap: null } : updated.web.round;
    return since === updated.web.hiddenSince && round === updated.web.round ? updated : {
      ...updated, web: { ...updated.web, hiddenSince: since, round },
    };
  }

  function targetGaps(run, now) {
    return Object.fromEntries(["focusEnds", "longEnds", "microEnds", "next"]
      .map(key => [key, run[key] === null ? null : run[key] - now]));
  }

  function resolvePoint(round, confirmed = false) {
    const points = round.points.map(point => point.status === "pending"
      ? { ...point, status: confirmed ? "confirmed" : "triggered" } : point);
    return { ...round, points, confirmed: round.confirmed + Number(confirmed) };
  }

  function pause(timer, round, now) {
    return [{ ...timer, run: { ...timer.run, pausedAt: now } }, { ...round, pause: targetGaps(timer.run, now) }];
  }

  function resume(timer, round, now) {
    const gaps = round.pause ?? targetGaps(timer.run, timer.run.pausedAt);
    const base = Math.max(now, timer.run.pausedAt ?? now);
    const targets = Object.fromEntries(Object.entries(gaps).map(([key, value]) => [key, value === null ? null : base + value]));
    return [{ ...timer, run: { ...timer.run, ...targets, pausedAt: null } }, { ...round, pause: null }];
  }

  function command(state, name, arg, now, random, makeId) {
    let prepared = advance(state, now, random, false, true).state;
    let { timer, report, web } = prepared;
    let round = web.round;
    const original = timer;
    const run = timer.run;
    if (name === "settings") {
      if (!validate(arg.settings)) timer = { ...timer, settings: arg.settings, continuous: arg.continuous === true };
    } else if (name === "mute") {
      timer = { ...timer, muted: !timer.muted };
    } else if (name === "reason") {
      const current = report.active?.id === arg.id || report.interruptions.some(item => item.id === arg.id);
      if (current && reasons.includes(arg.reason)) web = {
        ...web, interruptionInfo: { ...web.interruptionInfo, [arg.id]: { reason: arg.reason, round: web.interruptionInfo[arg.id]?.round ?? null } },
      };
    } else if (name === "note") {
      report = ReplayReports.edit(report, arg.id, arg.note);
    } else if (name === "interrupt") {
      if (report.active) {
        if (report.active.resume && round && run?.pausedAt != null) [timer, round] = resume(timer, round, now);
        report = ReplayReports.interrupt(report, report.active.id, now, false);
      } else {
        const id = makeId();
        const running = Boolean(active(run) && run.pausedAt === null);
        if (running) [timer, round] = pause(timer, round, now);
        if (round) round = { ...round, interrupted: true };
        web = { ...web, interruptionInfo: { ...web.interruptionInfo, [id]: { reason: "", round: round?.id ?? null } } };
        report = ReplayReports.interrupt(report, id, now, running);
      }
    } else if (!report.active) {
      if (name === "toggle") {
        if (!isCycle(run)) {
          timer = ReplayClock.act(timer, "toggle", now, random);
          round = roundOf(makeId(), timer.continuous);
          web = { ...web, result: null };
        } else if (run.phase === "waiting") timer = ReplayClock.act(timer, "toggle", now, random);
        else if (run.pausedAt !== null) [timer, round] = resume(timer, round, now);
        else [timer, round] = pause(timer, round, now);
      } else if (name === "accept" || name === "skip-pending" || name === "skip-active") {
        if (run?.pausedAt === null || name === "skip-active" && run?.microEnds != null) {
          timer = ReplayClock.act(timer, name, now, random);
          if (run.pending && !timer.run.pending) round = resolvePoint(round, name === "accept");
          if (name === "skip-active" && round.pause) round = { ...round, pause: { ...round.pause, microEnds: null } };
        }
      } else if (name === "skip-long" || name === "abandon") {
        const focusDone = run?.phase === "long" || run?.phase === "waiting";
        const skipped = focusDone && (name === "skip-long" || name === "abandon");
        if (name === "skip-long" && !skipped) return prepared;
        if (name === "abandon" && !reasons.includes(arg)) return prepared;
        if (round) {
          prepared = settle({ ...prepared, web: { ...web, round } }, now, {
            focusDone, longDone: false, longSkipped: skipped, abandoned: !focusDone, reason: arg ?? "",
          });
          web = prepared.web;
        }
        round = null;
        timer = { ...timer, run: skipped ? { ...run, phase: "done", longEnds: now, pausedAt: null } : null };
      }
    }
    if (timer !== original && now >= report.cursor) report = { ...report, cursor: now };
    return { ...prepared, timer, report, web: { ...web, round } };
  }

  return {
    fields, presets, reasons, energies, qualityLabels, quality, validate, restore, prune, advance, visibility, command, active, isCycle,
    protection: minutes => Math.min(10, minutes / 2),
  };
})();
