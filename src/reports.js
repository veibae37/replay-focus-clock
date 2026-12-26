const ReplayReports = (() => {
  const empty = () => ({ focusMs: 0, focusDone: [], cycles: [], plansDone: [], tasksKnown: false });
  const localDay = time => ReplayTasks.dateKey(new Date(time));
  const minute = 60000;
  const clean = value => typeof value === "string" ? value.trim().slice(0, 180) : "";
  const positiveTime = value => Number.isFinite(value) && value >= 0;

  function restore(saved, now) {
    const interrupt = item => item && typeof item.id === "string" && positiveTime(item.start)
      && (item.end === null || positiveTime(item.end))
      ? { id: item.id, start: item.start, end: item.end, note: clean(item.note), resume: item.resume === true } : null;
    const parsedActive = interrupt(saved?.active);
    const days = {};
    for (const [date, summary] of Object.entries(saved?.days ?? {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !summary) continue;
      const timestamps = value => Array.isArray(value) ? value.filter(positiveTime) : [];
      days[date] = {
        focusMs: positiveTime(summary.focusMs) ? summary.focusMs : 0,
        focusDone: timestamps(summary.focusDone),
        cycles: timestamps(summary.cycles),
        plansDone: Array.isArray(summary.plansDone) ? summary.plansDone.flatMap(row =>
          row && typeof row.id === "string" && clean(row.text) && positiveTime(row.at)
            ? [{ id: row.id, text: clean(row.text), at: row.at, source: ReplaySource.url(row.source), origin: clean(row.origin) }] : []) : [],
        tasksKnown: summary.tasksKnown === true,
      };
    }
    return {
      cursor: positiveTime(saved?.cursor) ? saved.cursor : now,
      active: parsedActive?.end === null ? parsedActive : null,
      interruptions: Array.isArray(saved?.interruptions) ? saved.interruptions.map(interrupt).filter(row => row && row.end !== null) : [],
      days,
    };
  }

  function account(report, previous, advanced, now) {
    const cursor = report.cursor;
    if (now < cursor) return report;
    let days = report.days;
    const update = (date, operation) => {
      if (days === report.days) days = { ...days };
      days[date] = operation(days[date] ?? empty());
    };
    const old = previous.run;
    const next = advanced.run;
    const sleeping = now - cursor > minute;
    if (old && !report.active && old.pausedAt === null) {
      if (old.phase === "focus") {
        if (!sleeping) {
          const end = Math.min(old.focusEnds, now);
          let start = Math.max(cursor, old.microEnds ?? cursor);
          while (start < end) {
            const date = new Date(start);
            const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
            const stop = Math.min(end, midnight);
            if (stop <= start) break;
            update(localDay(start), day => ({ ...day, focusMs: day.focusMs + stop - start }));
            start = stop;
          }
        }
        if (next?.phase !== "focus" && old.focusEnds >= cursor && old.focusEnds <= now) {
          update(localDay(old.focusEnds), day => ({ ...day, focusDone: [...day.focusDone, old.focusEnds] }));
        }
      }
      if ((old.phase === "focus" || old.phase === "long") && next?.phase === "done"
          && next.longEnds >= cursor && next.longEnds <= now) {
        update(localDay(next.longEnds), day => ({ ...day, cycles: [...day.cycles, next.longEnds] }));
      }
    }
    return now === cursor && days === report.days ? report : { ...report, cursor: now, days };
  }

  function taskEvent(report, before, after, action, id, now) {
    const today = localDay(now);
    const day = report.days[today] ?? empty();
    if (before.days[today] !== after.days[today]) {
      if (day.tasksKnown) return report;
      return { ...report, days: { ...report.days, [today]: { ...day, tasksKnown: true } } };
    }
    if (action !== "plan-toggle") return report;
    const row = after.plans.find(plan => plan.id === id);
    if (!row) return report;
    const existing = day.plansDone.filter(item => item.id !== id);
    if (!row.done && existing.length === day.plansDone.length) return report;
    const plansDone = row.done ? [...existing, {
      id, text: row.text, at: now, source: row.source?.url || row.origin?.url || "", origin: row.origin?.title ?? "",
    }] : existing;
    return { ...report, days: { ...report.days, [today]: { ...day, plansDone } } };
  }

  function interrupt(report, id, now, resume) {
    if (report.active) {
      const record = { ...report.active, end: now };
      return { ...report, active: null, cursor: now, interruptions: [...report.interruptions, record] };
    }
    return { ...report, active: { id, start: now, end: null, note: "", resume }, cursor: now };
  }

  function edit(report, id, note) {
    const text = clean(note);
    if (report.active?.id === id && report.active.note !== text) return { ...report, active: { ...report.active, note: text } };
    if (!report.interruptions.some(row => row.id === id && row.note !== text)) return report;
    return { ...report, interruptions: report.interruptions.map(row => row.id === id ? { ...row, note: text } : row) };
  }

  function daySummary(report, tasks, date, now) {
    const start = new Date(date + "T00:00:00").getTime();
    const tomorrow = new Date(start);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const end = tomorrow.getTime();
    const interruptions = [...report.interruptions, ...(report.active ? [report.active] : [])].flatMap(row => {
      const returned = Math.max(row.start, row.end ?? now);
      if (row.start >= end || (returned <= start && row.start < start)) return [];
      const dayMs = Math.max(0, Math.min(returned, end) - Math.max(row.start, start));
      return [{ ...row, dayMs }];
    });
    const summary = report.days[date];
    const rows = tasks.days[date] ?? [];
    return { date, recorded: Boolean(summary || interruptions.length), ...(summary ?? empty()), rows, interruptions };
  }

  function duration(ms) {
    const secs = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(secs / (60 * 60));
    return `${hours ? hours + " 小时 " : ""}${Math.floor(secs / (minute / 1000)) % 60} 分 ${secs % 60} 秒`;
  }

  function time(value, date) {
    if (value === null) return "尚未返回";
    const local = new Date(value);
    const day = localDay(value);
    return (day === date ? "" : day + " ") + [local.getHours(), local.getMinutes(), local.getSeconds()]
      .map(part => String(part).padStart(2, "0")).join(":");
  }

  function interruptionText(row, date, now) {
    const total = duration(Math.max(0, (row.end ?? now) - row.start));
    return `${row.note || "未填写事项"} · 开始 ${time(row.start, date)} · 返回 ${time(row.end, date)} · ${total}`
      + (localDay(row.start) !== localDay(row.end ?? now) ? ` · 当日 ${duration(row.dayMs)}` : "");
  }

  function taskText(row) {
    return (row.done ? "已完成" : "未完成") + " · " + row.text + (row.origin ? "（来自 " + row.origin.title + "）" : "");
  }

  return { restore, account, taskEvent, interrupt, edit, daySummary, duration, time, interruptionText, taskText, localDay };
})();
