const ReplayLayout = (() => {
  const sizes = Object.freeze(["S", "M", "L"]);
  const registry = Object.freeze([
    Object.freeze({ id: "clock", label: "时钟", required: true, defaultSize: "M" }),
    Object.freeze({ id: "today-tasks", label: "今日任务", required: false, defaultSize: "M" }),
    Object.freeze({ id: "daily-report", label: "学习日报", required: false, defaultSize: "M" }),
    Object.freeze({ id: "interruptions", label: "打断记录", required: false, defaultSize: "S" }),
    Object.freeze({ id: "desk-pet", label: "桌宠伴侣", required: false, defaultSize: "S" }),
  ]);
  const byId = Object.fromEntries(registry.map(item => [item.id, item]));
  const presets = Object.freeze([
    Object.freeze({
      id: "zen", label: "极简禅定",
      items: Object.freeze([{ id: "clock", size: "L" }, { id: "desk-pet", size: "S" }]),
    }),
    Object.freeze({
      id: "standard", label: "标准双栏",
      items: Object.freeze([{ id: "clock", size: "M" }, { id: "today-tasks", size: "M" }, { id: "desk-pet", size: "S" }]),
    }),
    Object.freeze({
      id: "full", label: "完整复盘",
      items: Object.freeze([
        { id: "clock", size: "M" }, { id: "today-tasks", size: "M" },
        { id: "daily-report", size: "M" }, { id: "interruptions", size: "S" }, { id: "desk-pet", size: "S" },
      ]),
    }),
  ]);
  const presetMap = Object.fromEntries(presets.map(item => [item.id, item]));

  function clonePreset(id) {
    const preset = presetMap[id] ?? presetMap.full;
    return { items: preset.items.map(item => ({ id: item.id, size: item.size })) };
  }

  function restore(saved) {
    const raw = Array.isArray(saved?.items) ? saved.items : null;
    if (!raw || !raw.length) return clonePreset("full");
    const seen = new Set();
    const items = [];
    for (const entry of raw) {
      const def = byId[entry?.id];
      if (!def || seen.has(def.id)) continue;
      seen.add(def.id);
      items.push({ id: def.id, size: sizes.includes(entry.size) ? entry.size : def.defaultSize });
    }
    if (!seen.has("clock")) items.unshift({ id: "clock", size: "M" });
    return { items };
  }

  function addModule(layout, id, size) {
    const def = byId[id];
    if (!def || layout.items.some(item => item.id === id)) return layout;
    return { items: [...layout.items, { id, size: sizes.includes(size) ? size : def.defaultSize }] };
  }

  function removeModule(layout, id) {
    if (byId[id]?.required || !layout.items.some(item => item.id === id)) return layout;
    return { items: layout.items.filter(item => item.id !== id) };
  }

  function resizeModule(layout, id, size) {
    if (!sizes.includes(size)) return layout;
    if (!layout.items.some(item => item.id === id && item.size !== size)) return layout;
    return { items: layout.items.map(item => item.id === id ? { ...item, size } : item) };
  }

  function moveModule(layout, fromId, toId) {
    if (!fromId || !toId || fromId === toId) return layout;
    const fromIndex = layout.items.findIndex(item => item.id === fromId);
    const toIndex = layout.items.findIndex(item => item.id === toId);
    if (fromIndex < 0 || toIndex < 0) return layout;
    const items = [...layout.items];
    const [moved] = items.splice(fromIndex, 1);
    items.splice(toIndex, 0, moved);
    return { items };
  }

  function stepModule(layout, id, delta) {
    const index = layout.items.findIndex(item => item.id === id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= layout.items.length) return layout;
    const items = [...layout.items];
    const [moved] = items.splice(index, 1);
    items.splice(target, 0, moved);
    return { items };
  }

  function missing(layout) {
    const present = new Set(layout.items.map(item => item.id));
    return registry.filter(item => !present.has(item.id));
  }

  function activePreset(layout) {
    for (const preset of presets) {
      if (preset.items.length === layout.items.length
          && preset.items.every((item, index) => layout.items[index].id === item.id && layout.items[index].size === item.size)) {
        return preset.id;
      }
    }
    return "";
  }

  return {
    sizes, registry, byId, presets, restore, applyPreset: clonePreset,
    addModule, removeModule, resizeModule, moveModule, stepModule, missing, activePreset,
  };
})();
