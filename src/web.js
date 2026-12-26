(() => {
  const key = "replay-focus-clock.v2";
  const legacyKey = "replay-focus-clock.v1";
  let stored = null;
  let loadFailed = false;
  let raw = null;
  try {
    raw = localStorage.getItem(key) ?? localStorage.getItem(legacyKey);
    if (raw !== null) stored = JSON.parse(raw);
  } catch {
    loadFailed = true;
    try {
      if (raw !== null) localStorage.setItem(`${key}.corrupted.${Date.now()}`, raw);
    } catch { /* 无法写入损坏备份时继续重置。 */ }
    stored = null;
  }

  const session = createReplayWebSession(window, {
    saved: stored,
    loadFailed,
    petStore: ReplayPet.createWebStore(window),
    save: state => localStorage.setItem(key, JSON.stringify(state)),
  });

  mountReplayWeb(document.querySelector("#main-view"), session, {
    styles: document.querySelector("#theme")?.textContent ?? "",
  });

  document.addEventListener("visibilitychange", () => session.visibility(document.hidden));
  window.addEventListener("pagehide", () => session.visibility(true));
  window.addEventListener("pageshow", () => session.visibility(document.hidden));
  window.addEventListener("storage", event => {
    if (event.key !== key || !event.newValue) return;
    try { session.reloadExternal(JSON.parse(event.newValue)); } catch { /* 忽略损坏跨页数据。 */ }
  });
  session.visibility(document.hidden);
})();
