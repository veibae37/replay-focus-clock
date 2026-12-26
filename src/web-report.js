const ReplayWebReport = (() => {
  const time = ReplayReports.time;
  const dateOf = ReplayReports.localDay;

  function summary(state, date, now) {
    const projected = ReplayReports.account(state.report, state.timer, state.timer, now);
    const day = ReplayReports.daySummary(projected, state.tasks, date, now);
    const rounds = state.web.settlements.filter(item => dateOf(item.at) === date).map(item => ({
      ...item, interruptionReasons: Object.values(state.web.interruptionInfo)
        .filter(info => info?.round === item.id && info.reason).map(info => info.reason),
    }));
    const disturbances = rounds.reduce((value, item) => value + (item.disturbances ?? 0), 0);
    return {
      ...day, rounds, disturbances,
      interruptions: day.interruptions.map(item => ({ ...item, reason: state.web.interruptionInfo[item.id]?.reason ?? "" })),
    };
  }

  function metrics(day) {
    const enrolled = day.recorded || day.rounds.length > 0;
    return [
      ["净学习", day.recorded ? ReplayReports.duration(day.focusMs) : "—"],
      ["学习段", day.recorded ? day.focusDone.length + " 次" : "—"],
      ["完整循环", day.recorded ? day.cycles.length + " 轮" : "—"],
      ["当日任务", day.recorded || day.rows.length
        ? `${day.rows.filter(item => item.done).length} 完成 · ${day.rows.filter(item => !item.done).length} 未完成` : "—"],
      ["休息受干扰", enrolled ? day.disturbances + " 次" : "—"],
    ];
  }

  function remark(day) {
    if (day.focusMs) return `净学习 ${ReplayReports.duration(day.focusMs)}，完成 ${day.focusDone.length} 个学习段。`;
    if (!day.recorded && day.rows.length) return "这一天保留了旧版任务记录。";
    if (available(day)) return "这一天暂无净学习时间。";
    return "这一天还没有学习记录。";
  }

  function roundText(row, date) {
    return [time(row.at, date), ReplayWebRun.qualityLabels[row.quality], row.energy ? "精力 " + row.energy : "精力未评",
      `确认微休 ${row.confirmed ?? 0} 次`, `休息受干扰 ${row.disturbances ?? 0} 次`,
      row.longSkipped ? "跳过长休" : "", ...new Set([row.reason, ...(row.interruptionReasons ?? [])])].filter(Boolean).join(" · ");
  }

  function interruptionText(row, date, now) {
    const heading = row.reason ? row.reason + (row.note ? " · " + row.note : "") : row.note;
    return ReplayReports.interruptionText({ ...row, note: heading }, date, now);
  }

  function sections(day, now) {
    return [
      ["重放纯净度", day.rounds.map(item => roundText(item, day.date))],
      ["完成学习段", day.focusDone.map(at => time(at, day.date))],
      ["完整循环", day.cycles.map(at => time(at, day.date))],
      ["当日任务明细", day.rows.map(ReplayReports.taskText)],
      ["当日完成的长期计划", day.plansDone.map(row => row.text + " · " + time(row.at, day.date))],
      ["打断记录", day.interruptions.map(row => interruptionText(row, day.date, now))],
    ];
  }

  function rows(day, now) {
    return [{ text: remark(day) },
      ...metrics(day).map(([key, value]) => ({ text: key + " · " + value })),
      ...sections(day, now).flatMap(([heading, items]) => [{ section: true, text: heading },
        ...(items.length ? items : ["无记录"]).map(text => ({ text }))])];
  }

  function markdown(day, now) {
    const escape = value => value.replace(/[\\\[\]<>*_`]/g, "\\$&").replace(/[\r\n]+/g, " ");
    return [`### 重放专注钟日报 ${day.date}`, "",
      ...rows(day, now).flatMap(row => row.section ? ["", "#### " + row.text] : ["- " + escape(row.text)]), "",
    ].join("\n");
  }

  const uriLimit = 4000;
  function dailyUri(vault, content) {
    const values = { vault, append: "true", heading: "Focus", spacing: "newline", content };
    return "obsidian://daily?" + Object.entries(values).map(([name, value]) => name + "=" + encodeURIComponent(value)).join("&");
  }

  function available(day) { return day.recorded || day.rows.length > 0 || day.rounds.length > 0; }

  return { summary, metrics, remark, roundText, interruptionText, sections, rows, markdown, dailyUri, uriLimit, available };
})();

function mountReplayWebReport(root, panel, session, editNote, { saveInVault, obsidian = false, notify = () => {} } = {}) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const find = selector => panel.querySelector(selector);
  const date = find(".report-date");
  const metrics = find(".report-metrics");
  const rounds = find(".report-rounds");
  const interruptions = find(".report-interruptions");
  const detail = find(".report-details div");
  const message = find(".report-message");
  const download = find(".pdf-download");
  const vault = root.querySelector(".vault-dialog");
  const vaultInput = vault?.querySelector("[name=vault]");
  const openVaultButton = find(".open-vault");
  if (obsidian && openVaultButton) openVaultButton.hidden = true;
  let chosen = "";
  let last;
  let url;

  function summary() {
    const now = Date.now();
    return [ReplayWebReport.summary(session.get(), chosen || ReplayReports.localDay(now), now), now];
  }

  function say(value) {
    message.hidden = !value;
    message.textContent = value;
  }

  function currentDate(value) {
    const today = ReplayReports.localDay(Date.now());
    chosen = value && value < today ? value : "";
    last = null;
    if (url) win.URL.revokeObjectURL(url);
    url = null;
    download.hidden = true;
    say("");
    render(session.get(), Date.now());
  }

  function element(tag, text = "", className = "") {
    const node = doc.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function render(state, now) {
    if (panel.hidden) return;
    const today = ReplayReports.localDay(now);
    date.max = today;
    const selected = chosen || today;
    if (date.value !== selected) date.value = selected;
    const currentSecond = Math.floor(now / 1000);
    if (last?.state === state && last.date === selected && last.second === currentSecond) return;
    const info = ReplayWebReport.summary(state, selected, now);
    find(".report-feedback").textContent = ReplayWebReport.remark(info);
    metrics.replaceChildren(...ReplayWebReport.metrics(info).map(([term, value]) => {
      const item = element("div");
      item.append(element("dt", term), element("dd", value));
      return item;
    }));
    const changed = last?.state !== state || last?.date !== selected;
    if (changed) {
      rounds.replaceChildren(...info.rounds.map(row => {
        const item = element("div", "", "round-row");
        const stamp = element("span", ReplayWebRun.qualityLabels[row.quality], "stamp");
        stamp.dataset.quality = row.quality;
        item.append(stamp, element("span", ReplayWebReport.roundText(row, selected)));
        return item;
      }));
      interruptions.replaceChildren(...info.interruptions.map(row => {
        const item = element("div", "", "interrupt-row");
        item.dataset.id = row.id;
        const button = element("button", "编辑");
        button.type = "button";
        button.addEventListener("click", () => editNote(row.id, button));
        item.append(element("span", ReplayWebReport.interruptionText(row, selected, now)), button);
        return item;
      }));
      detail.replaceChildren(...ReplayWebReport.sections(info, now).slice(1, -1).flatMap(([heading, items]) => {
        const list = element("ul");
        list.append(...(items.length ? items : ["无记录"]).map(item => element("li", item)));
        return [element("h3", heading), list];
      }));
    } else if (state.report.active) {
      const record = info.interruptions.find(row => row.id === state.report.active.id);
      const row = record && [...interruptions.children].find(node => node.dataset.id === record.id);
      if (row) row.firstChild.textContent = ReplayWebReport.interruptionText(record, selected, now);
    }
    last = { state, second: currentSecond, date: selected };
  }

  function ready() {
    const [day, now] = summary();
    if (ReplayWebReport.available(day)) return [day, now];
    say("这一天没有可导出的记录。");
    return null;
  }

  async function copyText(report) {
    try {
      if (!win.navigator.clipboard) throw new Error("clipboard");
      await win.navigator.clipboard.writeText(report);
      return true;
    } catch {
      const text = element("textarea");
      text.value = report;
      text.className = "clipboard-buffer";
      panel.append(text);
      text.select();
      const copied = doc.execCommand("copy");
      text.remove();
      return Boolean(copied);
    }
  }

  date.addEventListener("change", () => currentDate(date.value));
  find(".report-today").addEventListener("click", () => currentDate(""));
  find(".export-pdf").addEventListener("click", async event => {
    const info = ready();
    if (!info) return;
    const [day, now] = info;
    const button = event.currentTarget;
    button.disabled = true;
    say("正在生成 PDF…");
    try {
      const filename = `重放专注钟日报-${day.date}.pdf`;
      const blob = await ReplayReportPdf.generate(doc, "重放专注钟日报 " + day.date, ReplayWebReport.rows(day, now));
      if (saveInVault) {
        const savedPath = await saveInVault(filename, blob);
        say("已保存到笔记库 · " + savedPath);
      } else {
        if (url) win.URL.revokeObjectURL(url);
        url = win.URL.createObjectURL(blob);
        download.href = url;
        download.download = filename;
        download.hidden = false;
        download.click();
        say("PDF 已生成。");
      }
    } catch { say("暂时无法生成 PDF。"); }
    finally { button.disabled = false; }
  });
  find(".copy-markdown").addEventListener("click", async () => {
    const info = ready();
    if (!info) return;
    const copied = await copyText(ReplayWebReport.markdown(...info));
    say(copied ? "已复制 Markdown。" : "浏览器拒绝剪贴板权限。");
  });
  openVaultButton?.addEventListener("click", () => {
    const info = ready();
    if (!info || !vault) return;
    vaultInput.value = session.get().web.vault;
    vault.querySelector(".vault-help").textContent = `将 ${info[0].date} 的日报追加到 Obsidian 今日日记的 Focus 小节。`;
    vault.showModal();
  });
  vault?.querySelector(".close-vault").addEventListener("click", () => vault.close());
  vault?.querySelector("form").addEventListener("submit", async event => {
    event.preventDefault();
    const name = vaultInput.value.trim();
    if (!name) { vaultInput.focus(); return; }
    const info = ready();
    if (!info) return;
    session.setVault(name);
    const md = ReplayWebReport.markdown(...info);
    const uri = ReplayWebReport.dailyUri(name, md);
    if (uri.length > ReplayWebReport.uriLimit) {
      const copied = await copyText(md);
      vault.close();
      const notice = copied
        ? "日报内容过长（URI 超过 4000 字符），已自动复制 Markdown，请直接粘贴到 Obsidian 今日日记。"
        : "日报内容过长（URI 超过 4000 字符），请使用「复制 Markdown」手动粘贴到 Obsidian。";
      say(notice);
      notify(notice);
      return;
    }
    const link = element("a");
    link.href = uri;
    vault.append(link);
    link.click();
    link.remove();
    vault.close();
    say("已向 Obsidian 发出写入今日日记请求。");
  });

  return render;
}
