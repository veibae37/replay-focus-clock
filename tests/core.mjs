import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const sounds = /^const ReplayClips = .+;$/m.exec(readFileSync("dist/web/clock/assets/audio.js", "utf8"))[0];
const source = [sounds, ...["src/clock.js", "src/import-source.js", "src/tasks.js", "src/audio.js", "src/reports.js", "src/import-network.js"]
  .map(path => readFileSync(path, "utf8"))].join("\n");
const { ReplayClock: clock, ReplayTasks: tasks, ReplayAudio: audio, ReplayReports: reports, ReplayNetwork: network } =
  runInNewContext("const ReplayDocuments = { ImportError: class ImportError extends Error {} };\n" + source + "\n({ ReplayClock, ReplayTasks, ReplayAudio, ReplayReports, ReplayNetwork })", { URL, setTimeout, clearTimeout });
const minute = 60000;
const start = new Date(2026, 11, 26, 23, 59).getTime();
const rng = () => 0;
const defaults = clock.restore(null);
assert.deepEqual(JSON.parse(JSON.stringify(defaults.settings)), { focus: 90, long: 20, min: 7, max: 15, micro: 20 });
// Unified 0.1-step micro validation directly in ReplayClock
assert.equal(clock.validate({ ...defaults.settings, micro: 0.5 }), null);
assert.equal(clock.validate({ ...defaults.settings, micro: 0.55 }).name, "micro");

const draws = [0.25, 0.75];
const spaced = clock.act(defaults, "toggle", start, () => draws.shift());
assert.equal(spaced.run.next, start + 9 * minute);
assert.equal(clock.advance(spaced, start + 9 * minute, () => draws.shift(), true).state.run.next, start + 22 * minute);

// Clock rollback protection when resuming from pause
const paused = clock.act(spaced, "toggle", start + 10000, rng);
const resumedRollback = clock.act(paused, "toggle", start + 5000, rng);
assert.equal(resumedRollback.run.focusEnds, paused.run.focusEnds, "clock rollback must not move target backward");

let timer = clock.act(defaults, "toggle", start, rng);
let cues = 0;
for (let minutes = 7; minutes <= 90; minutes += 7) {
  const next = clock.advance(timer, start + minutes * minute, rng, true);
  timer = next.state;
  if (next.cue) cues++;
}
assert.equal(cues, 11);
assert.equal(clock.advance(timer, start + 90 * minute, rng, true).state.run.longEnds, start + 110 * minute);
const expired = clock.advance(spaced, start + 9 * minute + 23000, rng, false);
assert.equal(expired.cue, false);
assert.equal(expired.state.run.microEnds, null);

let board = tasks.restore(null);
const [today, yesterday] = tasks.recent(start);
const task = { id: "1", day: today };
const newer = start + 2 * minute;
const tomorrow = tasks.recent(newer)[0];
assert.equal(yesterday, "2026-12-25");
assert.equal(tomorrow, "2026-12-27");
board = tasks.change(board, "task-add", { text: "读论文" }, start, () => task.id);
board = tasks.change(board, "task-toggle", task, start, rng);
assert.equal(board.days[today][0].done, true);
assert.equal(tasks.change(board, "task-edit", { ...task, text: "跨天改错" }, newer, rng), board);
board = tasks.change(board, "plan-add", { text: "写提纲", due: "2027-02-30" }, newer, () => "2");
assert.equal(board.plans[0].due, "");
board = tasks.change(board, "task-from-plan", { id: "2" }, newer, () => "3");
assert.equal(board.days[tomorrow][0].text, "写提纲");
assert.equal(board.days[today][0].text, "读论文");
assert.equal(tasks.recent(newer).length, 7);

// Unified 21-sound pool (20 WAV clips + original sine tone) with adjacent deduplication
const clips = audio.clips();
const allClips = audio.allClips();
assert.equal(clips.length, 20);
assert.equal(allClips.length, 21);
assert.equal(new Set(clips.map(clip => clip.wav)).size, 20);
assert.equal(clips.every(clip => Buffer.from(clip.wav, "base64").subarray(0, 4).toString() === "RIFF"), true);
assert.equal(audio.restore(null).selection, "random");
assert.equal(audio.restore({ selection: "original", last: "original" }).last, "original");
assert.equal(audio.choose({ selection: "original" }, rng).id, "original");
for (const clip of allClips) {
  assert.equal(audio.choose({ selection: clip.id }, rng).id, clip.id);
  const randomPool = Array.from({ length: 20 }, (_, index) => audio.choose({ selection: "random", last: clip.id }, () => (index + 0.5) / 20).id);
  assert.equal(new Set(randomPool).size, 20);
  assert.ok(!randomPool.includes(clip.id));
}
// Verify random vs fixed audio profiles (+4..+6 dB boost and ~1.5-2.0s rhythmic span)
const wavBoostDb = 20 * Math.log10(audio.randomProfile.wavGain / audio.fixedProfile.wavGain);
const sineBoostDb = 20 * Math.log10(audio.randomProfile.sineGain / audio.fixedProfile.sineGain);
assert.ok(wavBoostDb >= 4 && wavBoostDb <= 6, `WAV boost out of range: ${wavBoostDb}`);
assert.ok(sineBoostDb >= 4 && sineBoostDb <= 6, `Sine boost out of range: ${sineBoostDb}`);
assert.equal(audio.fixedProfile.pattern.length, 1);
assert.equal(audio.randomProfile.pattern.length, 4);
const lastOffset = audio.randomProfile.pattern.at(-1).offset;
assert.ok(lastOffset + 0.035 >= 1.5 && lastOffset + 0.17 <= 2.0, `Random span out of 1.5-2.0s: ${lastOffset}`);
console.log("计时默认值、0.1 微休校验、时钟回拨保护、独立随机间隔、历史隔离与统一 21 音效池/随机增强参数通过");

const night = new Date(2026, 11, 26, 23, 59, 50).getTime();
const settings = { focus: 0.6, long: 0.1, min: 0.1, max: 0.1, micro: 2 };
let running = clock.act(clock.act(defaults, "save", night, rng, settings), "toggle", night, rng);
let report = reports.restore(null, night);
report = reports.account(report, running, running, night + 4000);
running = clock.act(running, "toggle", night + 4000, rng);
report = reports.interrupt(report, "one", night + 4000, true);
report = reports.edit(report, "one", "跨午夜的打断");
const reopened = reports.restore(JSON.parse(JSON.stringify(report)), night + 24000);
assert.equal(reopened.active.end, null);
assert.equal(reopened.active.note, "跨午夜的打断");
assert.equal(reopened.interruptions.length, 0);
report = reports.interrupt(reopened, "one", night + 24000, false);
running = clock.act(running, "toggle", night + 24000, rng);
let advanced = clock.advance(running, night + 26000, rng, true).state;
report = reports.account(report, running, advanced, night + 26000);
running = advanced;
advanced = clock.advance(running, night + 28000, rng, false).state;
report = reports.account(report, running, advanced, night + 28000);
running = advanced;
advanced = clock.advance(running, night + 62000, rng, false).state;
report = reports.account(report, running, advanced, night + 62000);
assert.equal(advanced.run.phase, "done");
let firstDay = reports.daySummary(report, board, "2026-12-26", night + 62000);
let nextDay = reports.daySummary(report, board, "2026-12-27", night + 62000);
assert.equal(firstDay.focusMs, 4000);
assert.equal(nextDay.focusMs, 30000);
assert.equal(firstDay.interruptions[0].dayMs, 6000);
assert.equal(nextDay.interruptions[0].dayMs, 14000);
assert.equal(firstDay.interruptions[0].end, night + 24000);
assert.equal(nextDay.focusDone.length, 1);
assert.equal(nextDay.cycles.length, 1);
report = reports.account(report, advanced, advanced, night + 63000);
assert.equal(reports.daySummary(report, board, "2026-12-27", night + 63000).cycles.length, 1);

// Sleep detection: > 60s tick gap must NOT inflate focusMs
const sleepStart = new Date(2026, 11, 27, 10, 0, 0).getTime();
const longFocus = clock.act(clock.act(defaults, "save", sleepStart, rng, { focus: 45, long: 10, min: 7, max: 15, micro: 20 }), "toggle", sleepStart, rng);
let sleepReport = reports.restore(null, sleepStart);
sleepReport = reports.account(sleepReport, longFocus, longFocus, sleepStart + 10000);
assert.equal(sleepReport.days["2026-12-27"].focusMs, 10000);
// Simulate 5-minute system sleep (300000ms > 60000ms)
sleepReport = reports.account(sleepReport, longFocus, longFocus, sleepStart + 310000);
assert.equal(sleepReport.days["2026-12-27"].focusMs, 10000, "system sleep gap > 60s must not be counted as focusMs");

const historical = reports.restore(null, night + 100000);
const previousRun = clock.act(clock.act(defaults, "save", night, rng, settings), "toggle", night, rng);
const previousEnd = clock.advance(previousRun, night + 100000, rng, false).state;
assert.equal(reports.daySummary(reports.account(historical, previousRun, previousEnd, night + 100000), board, "2026-12-26", night + 100000).recorded, false);

// Network size limit guard in ReplayNetwork.obsidian
await assert.rejects(
  () => network.obsidian("https://example.org/huge.pdf", async () => ({
    status: 200,
    headers: { "content-length": String(25 * 1024 * 1024) },
    arrayBuffer: new ArrayBuffer(10),
  })),
  /超过 20 MB/
);
console.log("日报跨日、微休扣除、60 秒休眠检测、打断真实返回、完整循环去重与网络体积防护通过");
