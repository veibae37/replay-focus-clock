(() => {
  const storageKey = "replay-focus-clock.v2";
  const legacyKey = "replay-focus-clock.v1";
  let saved;
  let failed = false;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey) ?? localStorage.getItem(legacyKey));
  } catch {
    failed = true;
  }
  const session = createReplaySession(window, saved, state => localStorage.setItem(storageKey, JSON.stringify(state)), failed);
  mountReplayView(document.querySelector("#main-view"), session, {
    web: true,
    styles: document.querySelector("#theme").textContent,
    documents: { attachments: webAttachments(window), fetchUrl: ReplayNetwork.browser },
  });
})();
