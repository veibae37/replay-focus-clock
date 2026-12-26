function mountReplayReport(root, session, clone, editInterruption, saveInVault) {
  clone("report-template", root);
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const find = selector => root.querySelector(selector);
  const date = find(".report-date");
  const metric = find(".report-metrics");
  const feedback = find(".report-feedback");
  const details = find(".report-rows");
  const timeline = find(".interruptions");
  const save = find(".report-export");
  const download = find(".report-download");
  const actionStatus = find(".report-export-status");
  let selected = "";
  let lastDate;
  let lastReport;
  let lastTasks;
  let lastSecond;
  let downloadURL;
  let disposed = false;

  function node(tag, text) {
    const element = doc.createElement(tag);
    if (text != null) element.textContent = text;
    return element;
  }

  function today(now) { return ReplayReports.localDay(now); }

  function summary(state, now) {
    const current = ReplayReports.account(state.report, state.timer, state.timer, now);
    return ReplayReports.daySummary(current, state.tasks, selected || today(now), now);
  }

  function say(line) {
    actionStatus.textContent = line;
    actionStatus.hidden = !line;
  }

  function remark(day) {
    const done = day.rows.filter(task => task.done).length;
    if (!day.recorded) return day.rows.length ? "这一天保留了旧版任务记录。" : "这一天还没有学习记录。";
    if (!day.focusMs) return day.rows.length ? `今日任务完成 ${done} 项，尚无净学习时间。` : "这一天尚无净学习时间。";
    const milestone = day.cycles.length ? `，完成 ${day.cycles.length} 轮完整循环` : "";
    return `净学习 ${ReplayReports.duration(day.focusMs)}${milestone}。今日任务完成 ${done} 项。`;
  }

  function metrics(day) {
    return [
      ["净学习", day.recorded ? ReplayReports.duration(day.focusMs) : "—"],
      ["完成学习段", day.recorded ? `${day.focusDone.length} 次` : "—"],
      ["完整循环", day.recorded ? `${day.cycles.length} 轮` : "—"],
      ["当日任务", day.recorded || day.rows.length
        ? `已完成 ${day.rows.filter(row => row.done).length} · 未完成 ${day.rows.filter(row => !row.done).length}` : "—"],
      ["当日完成的长期计划", day.recorded ? `${day.plansDone.length} 项` : "—"],
    ];
  }

  function activities(day) {
    return [
      ["完成学习段", day.focusDone.map(at => "学习段 · " + ReplayReports.time(at, day.date))],
      ["完整循环", day.cycles.map(at => "长休结束 · " + ReplayReports.time(at, day.date))],
      ["当日任务明细", day.rows.map(row => ReplayReports.taskText(row) + (row.origin?.url ? " · " + row.origin.url : ""))],
      ["当日完成的长期计划", day.plansDone.map(plan =>
        `${plan.text}${plan.origin ? "（来自 " + plan.origin + "）" : ""} · ${ReplayReports.time(plan.at, day.date)}${plan.source ? " · " + plan.source : ""}`)],
    ];
  }

  function reportRows(day, now) {
    const sections = [...activities(day), ["打断记录", day.interruptions.map(row => ReplayReports.interruptionText(row, day.date, now))]];
    return [
      { text: remark(day) },
      ...metrics(day).map(([name, value]) => ({ text: `${name} · ${value}` })),
      ...sections.flatMap(([title, rows]) => [{ section: true, text: title }, ...(rows.length ? rows : ["无记录"]).map(text => ({ text }))]),
    ];
  }

  function render(state, now) {
    date.max = today(now);
    const chosen = selected || today(now);
    if (date.value !== chosen) date.value = chosen;
    if (lastDate === chosen && lastReport === state.report && lastTasks === state.tasks && lastSecond === Math.floor(now / 1000)) return;
    const day = summary(state, now);
    const previous = [...metric.children];
    for (const [index, [label, value]] of metrics(day).entries()) {
      if (!previous[index]) {
        const item = node("div");
        item.append(node("dt", label), node("dd", value));
        metric.append(item);
      } else if (previous[index].lastChild.textContent !== value) previous[index].lastChild.textContent = value;
    }
    const feedbackText = remark(day);
    if (feedback.textContent !== feedbackText) feedback.textContent = feedbackText;
    if (lastDate !== chosen || lastReport !== state.report || lastTasks !== state.tasks) {
      details.replaceChildren(...activities(day).flatMap(([title, rows]) => {
        const list = node("ul");
        list.append(...(rows.length ? rows : ["无记录"]).map(text => node("li", text)));
        return [node("h3", title), list];
      }));
      timeline.replaceChildren(...day.interruptions.map(row => {
        const item = node("li");
        item.dataset.id = row.id;
        item.append(node("span", ReplayReports.interruptionText(row, day.date, now)));
        const edit = node("button", "编辑事项");
        edit.type = "button";
        edit.addEventListener("click", () => editInterruption(row.id, edit));
        item.append(edit);
        return item;
      }));
      if (!day.interruptions.length) timeline.append(node("li", "这一天没有打断记录。"));
    } else if (state.report.active) {
      const row = day.interruptions.find(item => item.id === state.report.active.id);
      const label = row && [...timeline.children].find(item => item.dataset.id === row.id)?.firstChild;
      if (label) label.textContent = ReplayReports.interruptionText(row, day.date, now);
    }
    lastDate = chosen;
    lastReport = state.report;
    lastTasks = state.tasks;
    lastSecond = Math.floor(now / 1000);
  }

  function onSelect(value) {
    const now = Date.now();
    selected = value && value < today(now) ? value : "";
    say("");
    resetDownload();
    render(session.getState(), now);
  }
  date.addEventListener("change", () => onSelect(date.value));
  find(".report-today").addEventListener("click", () => onSelect(""));

  function resetDownload() {
    if (downloadURL) win.URL.revokeObjectURL(downloadURL);
    downloadURL = null;
    download.hidden = true;
    download.removeAttribute("href");
  }

  save.addEventListener("click", async () => {
    const now = Date.now();
    const day = summary(session.getState(), now);
    if (!day.recorded && !day.rows.length) { say("这一天没有可导出的记录。"); return; }
    const title = `重放专注钟日报 ${day.date}`;
    const filename = `重放专注钟日报-${day.date}.pdf`;
    resetDownload();
    save.disabled = true;
    say("正在生成本地 PDF…");
    try {
      const pdf = await ReplayReportPdf.generate(doc, title, reportRows(day, now));
      if (disposed) return;
      if (saveInVault) {
        const path = await saveInVault(filename, pdf);
        say("已保存到笔记库 · " + path);
      } else {
        downloadURL = win.URL.createObjectURL(pdf);
        download.href = downloadURL;
        download.download = filename;
        download.hidden = false;
        download.click();
        say("已生成 PDF。");
      }
    } catch {
      say("暂时无法保存 PDF，请检查本机存储权限后重试。");
    } finally { save.disabled = false; }
  });

  return { render, dispose() { disposed = true; resetDownload(); } };
}
