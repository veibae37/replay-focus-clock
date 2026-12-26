const { ItemView, Plugin, requestUrl } = require("obsidian");
const replayViewType = "replay-focus-clock";

class ReplayFocusView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType() { return replayViewType; }
  getDisplayText() { return "重放专注钟"; }
  getIcon() { return "timer"; }

  async onOpen() {
    const root = this.contentEl.ownerDocument.createElement("section");
    root.className = "replay-surface replay-plugin";
    this.contentEl.classList.add("replay-obsidian-content");
    this.contentEl.replaceChildren(root);
    this.unmountReplay = mountReplayView(root, this.plugin.session, {
      documents: this.plugin.documents,
      saveReport: (filename, blob) => this.plugin.saveReport(filename, blob),
    });
  }

  async onClose() {
    this.unmountReplay?.();
    this.unmountReplay = null;
  }
}

module.exports = class ReplayFocusClockPlugin extends Plugin {
  async onload() {
    let saved;
    let loadFailed = false;
    try {
      saved = await this.loadData();
    } catch {
      loadFailed = true;
    }
    let writes = Promise.resolve();
    this.session = createReplaySession(window, saved, data => {
      writes = writes.catch(() => {}).then(() => this.saveData(data));
      return writes;
    }, loadFailed);
    const directory = this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`;
    this.documents = {
      attachments: vaultAttachments(this.app.vault.adapter, directory),
      fetchUrl: address => ReplayNetwork.obsidian(address, requestUrl),
    };
    this.registerView(replayViewType, leaf => new ReplayFocusView(leaf, this));
    this.addRibbonIcon("timer", "打开重放专注钟", () => this.openClock());
    this.addCommand({ id: "open-clock", name: "打开专注钟", callback: () => this.openClock() });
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
    const folder = "重放专注钟日报";
    if (!vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
    let path = folder + "/" + filename;
    for (let index = 2; vault.getAbstractFileByPath(path); index++) {
      path = folder + "/" + filename.replace(/\.pdf$/, `-${index}.pdf`);
    }
    await vault.createBinary(path, await blob.arrayBuffer());
    return path;
  }

  onunload() {
    this.session?.dispose();
    this.app.workspace.detachLeavesOfType(replayViewType);
  }
};
