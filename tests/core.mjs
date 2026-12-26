import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const sounds = /^const ReplayClips = .+;$/m.exec(readFileSync("dist/web/clock/assets/audio.js", "utf8"))[0];
const source = [sounds, ...["src/clock.js", "src/import-source.js", "src/tasks.js", "src/audio.js"]
  .map(path => readFileSync(path, "utf8"))].join("\n");
const { ReplayClock: clock, ReplayTasks: tasks, ReplayAudio: audio } =
  runInNewContext(source + "\n({ ReplayClock, ReplayTasks, ReplayAudio })", { URL });
const minute = 60000;
const start = new Date(2026, 11, 26, 23, 59).getTime();
const rng = () => 0;
const defaults = clock.restore(null);
assert.deepEqual(JSON.parse(JSON.stringify(defaults.settings)), { focus: 90, long: 20, min: 7, max: 15, micro: 20 });
const draws = [0.25, 0.75];
const spaced = clock.act(defaults, "toggle", start, () => draws.shift());
assert.equal(spaced.run.next, start + 9 * minute);
assert.equal(clock.advance(spaced, start + 9 * minute, () => draws.shift(), true).state.run.next, start + 22 * minute);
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

const clips = audio.clips();
assert.equal(new Set(clips.map(clip => clip.wav)).size, 20);
assert.equal(clips.every(clip => Buffer.from(clip.wav, "base64").subarray(0, 4).toString() === "RIFF"), true);
assert.equal(audio.restore(null).selection, "random");
assert.equal(audio.choose({ selection: "original" }, rng).id, "original");
for (const clip of clips) {
  assert.equal(audio.choose({ selection: clip.id }, rng).wav, clip.wav);
  const randomPool = Array.from({ length: 19 }, (_, index) => audio.choose({ selection: "random", last: clip.id }, () => (index + 0.5) / 19).id);
  assert.equal(new Set(randomPool).size, 19);
  assert.ok(!randomPool.includes(clip.id));
}
console.log("计时默认值、独立随机间隔、末段保护、历史日期隔离、计划复制及 20 个音效映射全部通过");
