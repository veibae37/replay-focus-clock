function webAttachments(win) {
  let opening;
  function database() {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        const request = win.indexedDB.open("replay-focus-clock-attachments", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("documents");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      opening.catch(() => { opening = null; });
    }
    return opening;
  }
  async function transact(mode, action) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("documents", mode);
      const operation = action(tx.objectStore("documents"));
      tx.oncomplete = () => resolve(operation.result);
      tx.onabort = tx.onerror = () => reject(tx.error ?? operation.error);
    });
  }
  return {
    read: id => transact("readonly", store => store.get(id)),
    write: (id, bytes) => transact("readwrite", store => store.put(bytes, id)),
    remove: id => transact("readwrite", store => store.delete(id)),
  };
}

function vaultAttachments(adapter, pluginDirectory) {
  const directory = pluginDirectory + "/attachments";
  function path(id) {
    if (!ReplaySource.validId(id)) throw new Error("无效的附件记录。");
    return directory + "/" + id;
  }
  let creating;
  async function ensureDirectory() {
    creating ??= (async () => {
      if (!await adapter.exists(directory)) await adapter.mkdir(directory);
    })();
    try { await creating; } catch (error) { creating = null; throw error; }
  }
  return {
    read: id => adapter.readBinary(path(id)),
    write: async (id, bytes) => { await ensureDirectory(); await adapter.writeBinary(path(id), bytes); },
    remove: async id => {
      const managed = path(id);
      if (await adapter.exists(managed)) await adapter.remove(managed);
    },
  };
}
