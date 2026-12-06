// Pure timeline tests for worlds_src/intro_timeline.js (the startup intro's timing).
// Run: node tools/tests/boombox_timeline.test.js
"use strict";
const assert = require("assert");
const path = require("path");
const { pathToFileURL } = require("url");

(async () => {
const intro = await import(pathToFileURL(path.join(__dirname, "..", "..", "worlds_src", "intro_timeline.js")).href);
const { timeline, cuesBetween } = intro;

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("ok - " + name);
}

test("enter ramps from 0 at t=0 to 1 at DISPLAY_ON", () => {
  assert.strictEqual(timeline(0).enter, 0);
  assert.strictEqual(timeline(0.7).enter, 1);
});

test("no letter is lit before 0.90; at 1.0 only K is", () => {
  assert.deepStrictEqual(timeline(0.89).lit, [0, 0, 0, 0, 0, 0]);
  const tl = timeline(1.0);
  assert.ok(tl.lit[0] > 0, "lit[0] = " + tl.lit[0]);
  assert.strictEqual(tl.lit[1], 0);
});

test("every letter is fully lit at 2.25", () => {
  assert.deepStrictEqual(timeline(2.25).lit, [1, 1, 1, 1, 1, 1]);
});

test("exit runs from HANDOFF to DONE and done is set at 3.0", () => {
  assert.strictEqual(timeline(2.6).exit, 0);
  assert.strictEqual(timeline(3.0).exit, 1);
  assert.strictEqual(timeline(3.0).done, true);
  assert.strictEqual(timeline(2.99).done, false);
});

test("every field stays within 0..1 across the whole intro", () => {
  for (let t = -0.5; t <= 3.5; t += 0.005) {
    const tl = timeline(t);
    for (const k of ["enter", "display", "pulse", "exit"]) {
      assert.ok(tl[k] >= 0 && tl[k] <= 1, k + "=" + tl[k] + " at t=" + t);
    }
    assert.strictEqual(tl.lit.length, 6);
    tl.lit.forEach((v, i) => assert.ok(v >= 0 && v <= 1, "lit[" + i + "]=" + v + " at t=" + t));
  }
});

test("each letter has a flicker dip while ramping (not a plain ramp)", () => {
  // Sample letter 0 over its 0.12 s ramp: it must reach 1 and then dip below it before settling.
  let reachedOne = false, dipped = false;
  for (let t = 0.90; t <= 1.02; t += 0.002) {
    const v = timeline(t).lit[0];
    if (v >= 1) reachedOne = true;
    else if (reachedOne) dipped = true;
  }
  assert.ok(reachedOne && dipped);
});

test("cuesBetween(0, 3.0) lists every cue in order", () => {
  assert.deepStrictEqual(cuesBetween(0, 3.0),
    ["display", "letter0", "letter1", "letter2", "letter3", "letter4", "letter5", "tuned", "handoff", "done"]);
});

test("cuesBetween uses a half-open (t0, t1] window", () => {
  assert.deepStrictEqual(cuesBetween(1.0, 1.2), ["letter1"]);
  assert.deepStrictEqual(cuesBetween(3.0, 9.0), []);
  assert.deepStrictEqual(cuesBetween(0.9, 0.9), []);
});

test("the skipIntro=1 path (introTime starting at 10) fires nothing", () => {
  assert.deepStrictEqual(cuesBetween(10, 10.1), []);
});

test("frame-sized steps fire each cue exactly once", () => {
  const seen = [];
  for (let t = 0; t < 3.2; t += 1 / 60) seen.push(...cuesBetween(t, t + 1 / 60));
  assert.deepStrictEqual(seen, cuesBetween(0, 3.0));
});

console.log(passed + " passed");

})().catch((e) => { console.error(e); process.exit(1); });
