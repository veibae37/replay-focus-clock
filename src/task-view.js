function mountReplayTasks(root, session, clone, documents, web) {
  clone("tasks-template", root);
  const doc = root.ownerDocument;
  const find = selector => root.querySelector(selector);
  const dates = find(".task-date");
  const newTask = find(".new-task");
  const newPlan = find(".new-plan");
  const taskList = find(".task-list");
  const planList = find(".plan-list");
  const taskEmpty = find(".task-empty");
  const planEmpty = find(".plan-empty");
  const taskStatus = find(".task-status");
  const edit = find(".work-edit");
  const editor = edit.querySelector("form");
  const deleteDialog = find(".plan-delete");
  const deleteTitle = find(".plan-delete-title");
  let selected = null;
  let day;
  let current;
  let shown;
  let shownDay;
  let editing;
  let editTrigger;
  let deleting;
  const imports = mountReplayImports(root, session, documents, () => { selected = null; }, web);

  function el(tag, text, className) {
    const node = doc.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function control(label, handler) {
    const button = el("button", label);
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
  }

  function openEditor(row, plan, trigger) {
    editing = { id: row.id, day, plan };
    editTrigger = trigger;
    const label = plan ? "编辑计划" : "编辑任务";
    edit.setAttribute("aria-label", label);
    editor.querySelector("h2").textContent = label;
    editor.elements.namedItem("text").value = row.text;
    editor.elements.namedItem("due").value = row.due ?? "";
    editor.querySelector(".edit-due").hidden = !plan;
    edit.showModal();
  }

  function renderRow(row, plan, rowDay, editable) {
    const kind = plan ? "plan" : "task";
    const item = el("li", null, "work-item");
    item.dataset.id = row.id;
    item.classList.toggle("is-done", row.done);
    const label = el("label", null, "item-label");
    const check = el("input");
    check.type = "checkbox";
    check.checked = row.done;
    check.disabled = !editable;
    const content = el("span", null, "item-content");
    content.append(el("span", row.text, "item-title"));
    if (row.due) {
      const time = el("time", row.due, "item-due");
      time.dateTime = row.due;
      content.append(time);
    }
    if (row.origin) content.append(el("span", "来自 " + row.origin.title, "item-origin"));
    label.append(check, content);
    item.append(label);
    check.addEventListener("change", () => {
      if (session.tasks(`${kind}-toggle`, { id: row.id, day: rowDay })) {
        const updated = [...(plan ? planList : taskList).children]
          .find(child => child.dataset.id === row.id);
        updated?.querySelector("input")?.focus();
      }
    });
    if (editable) {
      const actions = el("div", null, "task-actions");
      actions.append(control("编辑", event => openEditor(row, plan, event.currentTarget)));
      if (plan) {
        if (row.source) actions.append(control("查看资料", event => imports.open(row.id, event.currentTarget)));
        actions.append(control("删除", () => {
          deleting = row;
          deleteDialog.returnValue = "";
          deleteTitle.textContent = row.text;
          deleteDialog.showModal();
        }));
        actions.append(control("加到今日", () => {
          selected = null;
          if (session.tasks("task-from-plan", { id: row.id })) taskStatus.textContent = "已添加到今日任务";
        }));
      } else {
        actions.append(control("删除", () => {
          if (session.tasks("task-delete", { id: row.id, day: rowDay })) newTask.elements.namedItem("text").focus();
        }));
      }
      item.append(actions);
    }
    return item;
  }

  function render(tasks, now) {
    const days = ReplayTasks.recent(now);
    const today = days[0];
    if (today !== day) {
      day = today;
      const options = days.map((date, index) => {
        const option = el("option", index === 0 ? `今天 · ${date.slice(5)}` : date);
        option.value = date;
        return option;
      });
      dates.replaceChildren(...options);
      dates.value = days.includes(selected) ? selected : today;
      if (dates.value === today) selected = null;
      if (edit.open && !editing?.plan && editing?.day !== today) edit.close();
    }
    current = tasks;
    const viewing = selected ?? today;
    if (tasks === shown && viewing === shownDay) return;
    const previous = shown;
    shown = tasks;
    shownDay = viewing;
    dates.value = viewing;
    const isToday = viewing === today;
    const tasksForDay = tasks.days[viewing] ?? [];
    newTask.hidden = !isToday;
    taskList.replaceChildren(...tasksForDay.map(row => renderRow(row, false, viewing, isToday)));
    taskEmpty.hidden = tasksForDay.length > 0;
    taskEmpty.textContent = isToday ? "今天还没有任务。" : "这天没有任务。";
    if (tasks.plans !== previous?.plans) {
      planList.replaceChildren(...tasks.plans.map(row => renderRow(row, true, null, true)));
      planEmpty.hidden = tasks.plans.length > 0;
    }
  }

  dates.addEventListener("change", () => {
    selected = dates.value === day ? null : dates.value;
    render(current, Date.now());
  });
  for (const [form, kind] of [[newTask, "task"], [newPlan, "plan"]]) {
    form.addEventListener("submit", event => {
      event.preventDefault();
      const text = form.elements.namedItem("text");
      const due = form.elements.namedItem("due");
      if (session.tasks(`${kind}-add`, { text: text.value, due: due?.value })) {
        form.reset();
        text.focus();
      }
    });
  }
  editor.querySelector(".cancel").addEventListener("click", () => edit.close());
  deleteDialog.addEventListener("close", () => {
    if (deleteDialog.returnValue === "delete" && deleting) imports.remove(deleting);
    deleting = null;
  });
  edit.addEventListener("close", () => {
    editTrigger?.focus();
    editTrigger = null;
    editing = null;
  });
  editor.addEventListener("submit", event => {
    event.preventDefault();
    if (!editing) return;
    const updated = session.tasks(editing.plan ? "plan-edit" : "task-edit", {
      ...editing, text: editor.elements.namedItem("text").value, due: editor.elements.namedItem("due").value,
    });
    if (updated) {
      const list = editing.plan ? planList : taskList;
      editTrigger = [...list.children].find(child => child.dataset.id === editing.id)?.querySelector(".task-actions button");
      edit.close();
    }
  });

  return { render, dispose: imports.dispose };
}
