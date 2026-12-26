import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const files = ["clock", "import-source", "tasks", "reports", "layout", "web-run", "pet", "web-report"];
const source = files.map(name => readFileSync("src/" + name + ".js", "utf8")).join("\n");
const { run, clock, report, layout, pet } = runInNewContext(
  source + "\n({run:ReplayWebRun,clock:ReplayClock,report:ReplayWebReport,layout:ReplayLayout,pet:ReplayPet})",
  { URL }
);
const base = new Date(2026, 11, 26, 23, 59, 50).getTime();
const rnd = () => 0;
const sounds = [{ id: "original" }, { id: "test" }];
let id = 0;
const makeId = () => "round-test-" + ++id;
const read = (saved = null, offset = 0) => run.restore(saved, base + offset, makeId, sounds);
const cmd = (state, name, offset, arg) => run.command(state, name, arg, base + offset, rnd, makeId);
const step = (state, offset, live = true) => run.advance(state, base + offset, rnd, live);
const away = (state, offset, hidden) => run.visibility(state, base + offset, hidden, rnd);
const settings = { focus: 0.6, long: 0.5, min: 0.1, max: 0.1, micro: 0.5 };
const start = (continuous = false) => cmd(cmd(read(), "settings", 0, { settings, continuous }), "toggle", 0);

assert.equal(read().timer.settings.focus, 45);
for (const [index, [focus, long, continuous]] of [[45, 10, false], [60, 15, true], [90, 20, false]].entries()) {
  const preset = run.presets[index];
  assert.equal(preset.settings.focus, focus);
  assert.equal(preset.settings.long, long);
  assert.equal(preset.continuous, continuous);
  assert.deepEqual([preset.settings.micro, preset.settings.min, preset.settings.max], [20, 7, 15]);
}
assert.equal(run.validate(settings), null);
assert.equal(run.validate({ ...settings, micro: 0.55 }).name, "micro");
const storedPlan = { id: "old-plan", text: "旧版计划", source: { attachment: { id: "a-1734903640", name: "旧资料.pdf", kind: "pdf" }, url: "" }, foreignField: true };
let legacy = read({ timer: clock.act(clock.restore({ settings: { ...settings, focus: 90, micro: 20 } }), "toggle", base, rnd), tasks: { plans: [storedPlan] } });
assert.equal(legacy.timer.settings.focus, 90);
assert.equal(JSON.stringify(legacy.tasks.plans[0]), JSON.stringify(storedPlan));
assert.equal(legacy.web.round.legacy, true);
assert.equal(step(legacy, 6000).state.timer.run.pending, false);
assert.equal(step(legacy, 6000).state.timer.run.microEnds, base + 26000);

let state = start();
let first = step(state, 6000);
assert.equal(first.cue, true);
assert.equal(first.state.timer.run.pending, true);
assert.equal(first.state.timer.run.microEnds, null);
assert.equal(step(first.state, 6000).cue, false);
state = cmd(first.state, "accept", 6000);
assert.equal(state.web.round.confirmed, 1);
assert.equal(cmd(state, "accept", 6000).web.round.confirmed, 1);
assert.equal(state.timer.run.microEnds, base + 6500);
state = cmd(state, "toggle", 6200);
assert.equal(state.web.round.pause.microEnds, 300);
state = read(JSON.parse(JSON.stringify(state)), 10000);
state = cmd(state, "toggle", 10000);
assert.equal(state.timer.run.microEnds, base + 10300);
state = step(state, 100000, false).state;
assert.equal(state.web.settlements[0].quality, "Solid");
assert.equal(state.web.settlements[0].disturbances, 0);
assert.equal(step(state, 150000).state.web.settlements.length, 1);

state = start();
state = away(state, 20000, true);
state = away(state, 51000, false);
assert.equal(state.web.round.disturbances, 0);
state = away(state, 51000, true);
state = step(state, 66000, false).state;
assert.equal(state.web.settlements[0].disturbances, 0, "exactly 15 seconds is below threshold");
assert.equal(state.web.settlements[0].quality, "Encoded");

state = cmd(step(start(), 6000).state, "accept", 6000);
state = away(state, 34000, true);
state = read(JSON.parse(JSON.stringify(state)), 52000);
state = away(state, 52000, true);
assert.equal(state.web.round.disturbances, 1);
state = step(state, 67000, false).state;
assert.equal(state.web.settlements[0].disturbances, 1);
assert.equal(state.web.settlements[0].quality, "Encoded");

state = start(true);
first = step(state, 6000);
assert.equal(first.cue, false);
assert.equal(first.state.timer.run.pending, true);
state = step(first.state, 37000, false).state;
assert.equal(state.timer.run.phase, "waiting");
state = cmd(state, "skip-long", 39000);
assert.equal(state.web.settlements[0].quality, "Encoded");
assert.equal(state.web.settlements[0].abandoned, false);
assert.equal(Object.values(state.report.days).flatMap(day => day.cycles).length, 0);

state = cmd(start(), "interrupt", 4000);
const record = state.report.active;
state = cmd(state, "reason", 4000, { id: record.id, reason: "外部打断" });
state = read(JSON.parse(JSON.stringify(state)), 24000);
assert.equal(state.report.interruptions.length, 0);
state = cmd(state, "interrupt", 24000);
assert.equal(state.report.interruptions[0].end - record.start, 20000);
state = step(state, 120000, false).state;
assert.equal(state.web.settlements[0].quality, "Interrupted");
assert.equal(state.web.settlements[0].focusDone, true);
const date = "2026-12-27";
const day = report.summary(state, date, base + 120000);
assert.equal(day.rounds[0].interruptionReasons[0], "外部打断");
assert.equal(day.interruptions[0].dayMs, 14000);
assert.equal(cmd(start(), "abandon", 2000, "走神").web.settlements[0].quality, "Interrupted");
assert.equal(cmd(start(), "abandon", 2000, "未知").web.settlements.length, 0);
state = cmd(start(), "toggle", 2000);
state = cmd(state, "interrupt", 3000);
state = cmd(state, "interrupt", 7000);
assert.equal(state.timer.run.pausedAt, base + 2000);

const uri = report.dailyUri("学习 库&专题#章节", "日报 #35\n第一行 & 第二项");
assert.match(uri, /%20/);
assert.equal(report.uriLimit, 4000);
const parsed = new URL(uri);
assert.equal(parsed.hostname, "daily");
assert.deepEqual(Object.fromEntries(parsed.searchParams), {
  vault: "学习 库&专题#章节", append: "true", heading: "Focus", spacing: "newline", content: "日报 #35\n第一行 & 第二项",
});

// 180-day pruning preserves plans and recent records while trimming ancient history
const oldTs = base - 200 * 24 * 60 * 60000;
const pruned = run.prune(read({
  tasks: { days: { "2026-01-01": [{ id: "old", text: "过久任务", done: true }], "2026-12-26": [{ id: "now", text: "今天任务", done: false }] }, plans: [storedPlan] },
  report: { cursor: base, days: { "2026-01-01": { focusMs: 5000, focusDone: [], cycles: [], plansDone: [], tasksKnown: true } }, interruptions: [{ id: "old-i", start: oldTs, end: oldTs + 1000, note: "旧打断", resume: false }] },
  web: { settlements: [{ id: "old-s", at: oldTs, quality: "Solid" }], interruptionInfo: { "old-i": { reason: "走神" } } },
}), base, 180);
assert.equal(pruned.tasks.days["2026-01-01"], undefined);
assert.equal(pruned.tasks.days["2026-12-26"].length, 1);
assert.equal(pruned.tasks.plans.length, 1);
assert.equal(pruned.report.days["2026-01-01"], undefined);
assert.equal(pruned.report.interruptions.length, 0);
assert.equal(pruned.web.settlements.length, 0);
assert.equal(pruned.web.interruptionInfo["old-i"], undefined);

// Modular layout registry, presets, resize, remove/add, move, step
let lay = layout.restore(null);
assert.equal(layout.activePreset(lay), "full");
assert.equal(layout.removeModule(lay, "clock"), lay, "clock module cannot be removed");
lay = layout.removeModule(lay, "interruptions");
assert.equal(layout.missing(lay).map(m => m.id).join(","), "interruptions");
lay = layout.addModule(lay, "interruptions", "M");
assert.equal(lay.items.at(-1).size, "M");
lay = layout.resizeModule(lay, "clock", "L");
assert.equal(lay.items.find(i => i.id === "clock").size, "L");
lay = layout.moveModule(lay, "desk-pet", "clock");
assert.equal(lay.items[0].id, "desk-pet");
lay = layout.stepModule(lay, "desk-pet", 1);
assert.equal(lay.items[1].id, "desk-pet");
const zen = layout.applyPreset("zen");
assert.deepEqual(JSON.parse(JSON.stringify(zen.items)), [{ id: "clock", size: "L" }, { id: "desk-pet", size: "S" }]);
assert.equal(layout.activePreset(zen), "zen");
const std = layout.applyPreset("standard");
assert.deepEqual(JSON.parse(JSON.stringify(std.items)), [{ id: "clock", size: "M" }, { id: "today-tasks", size: "M" }, { id: "desk-pet", size: "S" }]);
assert.equal(layout.activePreset(std), "standard");

// Xiaonai pet state bubbles
let petState = read();
assert.equal(pet.statusOf(petState, base).bubble, "");
petState = start();
const focusPet = pet.statusOf(petState, base + 1000);
assert.equal(focusPet.bubble, "");
assert.equal(focusPet.breathing, true);
let microPetState = cmd(step(petState, 6000).state, "accept", 6000);
assert.equal(pet.statusOf(microPetState, base + 6100).bubble, "闭眼放空，别切屏");
let longPetState = step(microPetState, 36000, false).state;
assert.equal(pet.statusOf(longPetState, base + 37000).bubble, "闭眼放空，别切屏");
let donePetState = step(longPetState, 67000, false).state;
assert.match(pet.statusOf(donePetState, base + 68000).bubble, /稳稳巩固/);

// Multi-pending & split <15s absences
let multi = start();
let m1 = step(multi, 6000);
assert.equal(m1.cue, true);
assert.equal(m1.state.web.round.points[0].status, "pending");
let m2 = step(m1.state, 12000);
assert.equal(m2.cue, true);
assert.equal(m2.state.web.round.points[0].status, "triggered");
assert.equal(m2.state.web.round.points[1].status, "pending");

let splitAway = cmd(step(start(), 6000).state, "accept", 6000);
splitAway = step(splitAway, 36000, false).state;
splitAway = away(splitAway, 37000, true);
splitAway = away(splitAway, 47000, false);
splitAway = away(splitAway, 49000, true);
splitAway = away(splitAway, 59000, false);
splitAway = step(splitAway, 67000, false).state;
assert.equal(splitAway.web.settlements[0].disturbances, 0);
assert.equal(splitAway.web.settlements[0].quality, "Solid");
console.log("Web 预设、180 天裁剪、模块化自由布局、小🥛状态气泡、跨时点 15 秒干扰、三档结算和 URI 编码全部通过");
