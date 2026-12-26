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

  function restore(saved) {
    const readRows = (rows, plan) => {
      if (!Array.isArray(rows)) return [];
      const used = new Set();
      return rows.flatMap(row => {
        const text = title(row?.text);
        if (!text || typeof row.id !== "string" || !row.id || used.has(row.id)) return [];
        used.add(row.id);
        return [{ id: row.id, text, done: row.done === true, ...(plan ? { due: dateValue(row.due) } : {}) }];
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
      updated = [...rows, { id: makeId(), text: plan.text, done: false }];
    } else if (action.endsWith("-add")) {
      if (!title(text)) return state;
      updated = [...rows, { id: makeId(), text: title(text), done: false, ...(isPlan ? { due: dateValue(due) } : {}) }];
    } else {
      if (!isPlan && payload.day !== day) return state;
      const existing = rows.find(row => row.id === id);
      if (!existing) return state;
      if (action === "task-delete") updated = rows.filter(row => row.id !== id);
      if (action.endsWith("-toggle")) updated = rows.map(row => row === existing ? { ...row, done: !row.done } : row);
      if (action.endsWith("-edit") && title(text)) {
        updated = rows.map(row => row === existing ? { ...row, text: title(text), ...(isPlan ? { due: dateValue(due) } : {}) } : row);
      }
    }
    if (!updated) return state;
    return isPlan ? { ...state, plans: updated } : { ...state, days: { ...state.days, [day]: updated } };
  }

  return { recent, restore, change, textLimit };
})();
