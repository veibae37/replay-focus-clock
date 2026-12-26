const ReplayTasks = (() => {
  const textLimit = 180;
  const dateKey = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");

  function recent(now) {
    const local = new Date(now);
    return Array.from({ length: 7 }, (_, offset) => {
      const day = new Date(local.getFullYear(), local.getMonth(), local.getDate() - offset, 12);
      return dateKey(day);
    });
  }

  function dateValue(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
    const day = new Date(value + "T12:00:00");
    return Number.isFinite(day.getTime()) && dateKey(day) === value ? value : "";
  }

  function title(value) {
    return typeof value === "string" ? value.trim().slice(0, textLimit) : "";
  }

  function origin(value) {
    const label = title(value?.title);
    return label && typeof value.id === "string" ? { id: value.id, title: label, url: ReplaySource.url(value.url) } : null;
  }

  function restore(saved) {
    const readRows = (rows, plan) => {
      if (!Array.isArray(rows)) return [];
      const used = new Set();
      return rows.flatMap(row => {
        const text = title(row?.text);
        if (!text || typeof row.id !== "string" || !row.id || used.has(row.id)) return [];
        used.add(row.id);
        const source = plan ? ReplaySource.restore(row.source) : null;
        const provenance = origin(row.origin);
        return [{ id: row.id, text, done: row.done === true, ...(plan ? { due: dateValue(row.due) } : {}), ...(source ? { source } : {}), ...(provenance ? { origin: provenance } : {}) }];
      });
    };
    const days = Object.fromEntries(Object.entries(saved?.days ?? {}).flatMap(([key, rows]) =>
      dateValue(key) ? [[key, readRows(rows, false)]] : []));
    return { days, plans: readRows(saved?.plans, true) };
  }

  function change(state, action, payload, now, makeId) {
    const day = dateKey(new Date(now));
    const isPlan = action.startsWith("plan-");
    const rows = isPlan ? state.plans : state.days[day] ?? [];
    const { id, text, due } = payload;
    let updated;
    if (action === "task-from-plan") {
      const plan = state.plans.find(row => row.id === id);
      if (!plan) return state;
      updated = [...rows, { id: makeId(), text: plan.text, done: false,
        origin: { id: plan.id, title: plan.text, url: plan.source?.url ?? "" } }];
    } else if (action.endsWith("-from-document")) {
      if (!Array.isArray(payload.items)) return state;
      const key = value => value.normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
      const seen = new Set(rows.map(row => key(row.text)));
      const accepted = [];
      const provenance = origin(payload.origin);
      for (const row of payload.items) {
        const label = title(row?.text);
        if (!label || seen.has(key(label))) continue;
        seen.add(key(label));
        accepted.push({ id: makeId(), text: label, done: row.done === true, ...(isPlan ? { due: "" } : {}), ...(provenance ? { origin: provenance } : {}) });
      }
      if (!accepted.length) return state;
      updated = [...rows, ...accepted];
    } else if (action === "plan-import") {
      const source = ReplaySource.restore(payload.source);
      if (!source || !title(text) || typeof id !== "string" || rows.some(row => row.id === id)) return state;
      updated = [...rows, { id, text: title(text), done: false, due: "", source }];
    } else if (action.endsWith("-add")) {
      if (!title(text)) return state;
      updated = [...rows, { id: makeId(), text: title(text), done: false, ...(isPlan ? { due: dateValue(due) } : {}) }];
    } else {
      if (!isPlan && payload.day !== day) return state;
      const existing = rows.find(row => row.id === id);
      if (!existing) return state;
      if (action.endsWith("-delete")) updated = rows.filter(row => row.id !== id);
      if (action === "plan-attach") {
        const source = ReplaySource.restore(payload.source);
        if (source) updated = rows.map(row => row === existing ? { ...row, source } : row);
      }
      if (action.endsWith("-toggle")) updated = rows.map(row => row === existing ? { ...row, done: !row.done } : row);
      if (action.endsWith("-edit") && title(text)) {
        updated = rows.map(row => row === existing ? { ...row, text: title(text), ...(isPlan ? { due: dateValue(due) } : {}) } : row);
      }
    }
    if (!updated) return state;
    return isPlan ? { ...state, plans: updated } : { ...state, days: { ...state.days, [day]: updated } };
  }

  return { recent, restore, change, textLimit, dateKey };
})();
