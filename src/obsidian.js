const { ItemView, Plugin, normalizePath } = require("obsidian");
const replayViewType = "replay-focus-clock";

function sanitizeReportFilename(filename) {
  const cleaned = String(filename ?? "")
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "");
  return cleaned || "report";
}

function splitFilename(filename) {
  const safe = sanitizeReportFilename(filename);
  const dot = safe.lastIndexOf(".");
  if (dot > 0 && dot < safe.length - 1) return [safe.slice(0, dot), safe.slice(dot)];
  return [safe, ""];
}

class ReplayFocusView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType() { return replayViewType; }
  getDisplayText() { return "VBfocusclock"; }
  getIcon() { return "timer"; }

  async onOpen() {
    const root = this.contentEl.ownerDocument.createElement("section");
    root.className = "replay-surface replay-plugin";
    this.contentEl.classList.add("replay-obsidian-content");
    this.contentEl.replaceChildren(root);
    this.mounted = mountReplayWeb(root, this.plugin.session, {
      obsidian: true,
      saveInVault: (filename, blob) => this.plugin.saveReport(filename, blob),
    });
  }

  async onClose() {
    this.mounted?.dispose();
    this.mounted = null;
  }
}

module.exports = class ReplayFocusClockPlugin extends Plugin {
  async onload() {
    let saved = null;
    let loadFailed = false;
    try {
      saved = await this.loadData();
    } catch {
      loadFailed = true;
    }
    const directory = normalizePath(this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`);
    const petFile = normalizePath(`${directory}/custom-pet.json`);
    const adapter = this.app.vault.adapter;
    const petStore = {
      async load() {
        try {
          if (await adapter.exists(petFile)) return JSON.parse(await adapter.read(petFile));
        } catch { /* 回退到默认小🥛。 */ }
        return null;
      },
      async save(record) {
        if (!record) {
          if (await adapter.exists(petFile)) await adapter.remove(petFile);
          return;
        }
        await adapter.write(petFile, JSON.stringify(record));
      },
    };
    let writes = Promise.resolve();
    this.session = createReplayWebSession(window, {
      saved,
      loadFailed,
      petStore,
      save: data => {
        writes = writes.catch(() => {}).then(() => this.saveData(data));
        return writes;
      },
    });
    this.onVisibility = () => this.session.visibility(document.hidden);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.registerView(replayViewType, leaf => new ReplayFocusView(leaf, this));
    this.addRibbonIcon("timer", "Open VBfocusclock", () => this.openClock());
    this.addCommand({ id: "open-clock", name: "Open VBfocusclock", callback: () => this.openClock() });
  }

  async openClock() {
    const workspace = this.app.workspace;
    let leaf = workspace.getLeavesOfType(replayViewType)[0];
    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: replayViewType, active: true });
    }
    await workspace.revealLeaf(leaf);
  }

  async saveReport(filename, blob) {
    const vault = this.app.vault;
    const folder = normalizePath("VBfocusclock Reports");
    if (!vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
    const [stem, ext] = splitFilename(filename);
    let path = normalizePath(`${folder}/${stem}${ext}`);
    for (let index = 2; vault.getAbstractFileByPath(path); index++) {
      path = normalizePath(`${folder}/${stem}-${index}${ext}`);
    }
    await vault.createBinary(path, await blob.arrayBuffer());
    return path;
  }

  onunload() {
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.session?.dispose();
  }
};
