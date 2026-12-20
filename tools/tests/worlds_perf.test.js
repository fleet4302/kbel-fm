// Pure tests for the worlds engine's frame pacing, automatic quality tier and theme resolution
// (worlds_src/perf.js, worlds_src/resolve.js). Run: node tools/tests/worlds_perf.test.js
"use strict";
const assert = require("assert");
const path = require("path");
const { pathToFileURL } = require("url");

(async () => {
const src = (f) => import(pathToFileURL(path.join(__dirname, "..", "..", "worlds_src", f)).href);
const { createPacer, createTierMonitor, PERF, FRAME_MS } = await src("perf.js");
const { resolveTheme, FALLBACK_ID } = await src("resolve.js");
const ORDER = ["high", "mid", "low"];

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("ok - " + name);
}

/**
 * A display at `hz` driving the engine's loop for `seconds`. `renderMs(tier, t)` is how long a frame
 * takes at that tier: while it runs, the vsyncs it covers are lost, as on a real device.
 */
function run({ hz, seconds, renderMs = () => 0, start = "high", t0 = 0, jitter = 0 }) {
  const vsync = 1000 / hz;
  const pacer = createPacer();
  const mon = createTierMonitor({ order: ORDER, start, now: t0 });
  const events = [];
  let busyUntil = -1, last = null, lastWork = 0, frames = 0, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k * vsync < seconds * 1000; k++) {
    const now = t0 + k * vsync + (jitter ? (rnd() - 0.5) * jitter : 0);
    if (now < busyUntil) continue;            // still drawing the previous frame: this vsync is missed
    if (!pacer.due(now)) continue;
    const act = last === null ? null : mon.sample(now, now - last, lastWork);
    if (act) events.push({ ...act, at: Math.round(now - t0) });
    last = now;
    lastWork = renderMs(mon.tier, now - t0);
    busyUntil = now + lastWork;
    frames++;
  }
  return { events, tier: mon.tier, fps: frames / seconds, steps: events.filter((e) => e.type !== "store") };
}

test("the pacer holds ~60 fps on 60, 90, 120, 144 and 240 Hz screens", () => {
  for (const hz of [60, 90, 120, 144, 240]) {
    const r = run({ hz, seconds: 30 });
    assert.ok(r.fps > 58 && r.fps < 62.5, hz + " Hz ran at " + r.fps.toFixed(2) + " fps");
  }
});

test("a display a touch faster or slower than 60 Hz never skips a frame", () => {
  for (const hz of [59.94, 60.05, 60.3]) {
    const r = run({ hz, seconds: 60 });
    assert.ok(Math.abs(r.fps - hz) < 0.1, hz + " Hz ran at " + r.fps.toFixed(2) + " fps");
  }
});

test("an idle device never steps down, at any refresh rate (review C1)", () => {
  for (const hz of [50, 60, 90, 120, 144, 165]) {
    for (const jitter of [0, 1.5]) {
      const r = run({ hz, seconds: 120, jitter });
      assert.deepStrictEqual(r.steps, [], hz + " Hz (jitter " + jitter + ") stepped: " + JSON.stringify(r.steps));
      assert.strictEqual(r.tier, "high");
    }
  }
});

test("frames that fit the budget never step down on 90 and 144 Hz", () => {
  for (const hz of [90, 144]) {
    const r = run({ hz, seconds: 120, renderMs: () => 9 });
    assert.deepStrictEqual(r.steps, [], hz + " Hz: " + JSON.stringify(r.steps));
  }
});

test("a 30 fps stream steps down one tier at a time, after the start hold, and stops at low", () => {
  const r = run({ hz: 60, seconds: 90, renderMs: () => 30 });
  assert.deepStrictEqual(r.steps.map((e) => e.tier), ["mid", "low"]);
  assert.ok(r.steps[0].at >= PERF.startHoldMs + PERF.strikes * PERF.windowMs - 100, "first step at " + r.steps[0].at);
  assert.ok(r.steps[1].at - r.steps[0].at >= PERF.holdMs + PERF.strikes * PERF.windowMs - 100);
  assert.strictEqual(r.tier, "low");
});

test("a janky first ten seconds (cold start) costs nothing", () => {
  const r = run({ hz: 120, seconds: 60, renderMs: (tier, t) => (t < 10000 ? 45 : 5) });
  assert.deepStrictEqual(r.events, []);
});

test("one bad window alone does not step down", () => {
  const r = run({ hz: 60, seconds: 60, renderMs: (tier, t) => (t > 20000 && t < 22400 ? 40 : 4) });
  assert.deepStrictEqual(r.steps, []);
});

test("a step down is remembered only after the lower tier has held for a while", () => {
  // heavy on high, fine on mid
  const r = run({ hz: 60, seconds: 60, renderMs: (tier) => (tier === "high" ? 30 : 6) });
  assert.deepStrictEqual(r.events.map((e) => e.type + ":" + e.tier), ["down:mid", "store:mid"]);
  assert.ok(r.events[1].at - r.events[0].at >= PERF.holdMs + PERF.storeAfterMs - 100);
});

test("a tier that does not hold is never remembered", () => {
  const r = run({ hz: 60, seconds: 40, renderMs: (tier) => (tier === "low" ? 6 : 30) });
  assert.deepStrictEqual(r.events.slice(0, 2).map((e) => e.type + ":" + e.tier), ["down:mid", "down:low"]);
  assert.ok(!r.events.some((e) => e.type === "store" && e.tier === "mid"));
});

test("transient jank recovers: one step back up after a clean minute (review I5)", () => {
  // thermal throttling for the first 40 s, then a cool, fast device
  const r = run({ hz: 60, seconds: 200, renderMs: (tier, t) => (t < 40000 ? 30 : 5) });
  const steps = r.steps.map((e) => e.type + ":" + e.tier);
  assert.deepStrictEqual(steps, ["down:mid", "down:low", "up:mid"]);
  const up = r.steps[2];
  assert.ok(up.at >= 40000 + PERF.upAfterMs - 3000, "stepped up at " + up.at);
  assert.strictEqual(r.tier, "mid");
});

test("no ping-pong: a tier that fails again after the step up stays down for the session", () => {
  // high is too heavy for this device, mid is comfortable
  const r = run({ hz: 60, seconds: 600, renderMs: (tier) => (tier === "high" ? 30 : 5) });
  assert.deepStrictEqual(r.steps.map((e) => e.type + ":" + e.tier), ["down:mid", "up:high", "down:mid"]);
  assert.strictEqual(r.tier, "mid");
});

test("a frame that is on time but uses most of its budget does not earn a step up", () => {
  const r = run({ hz: 60, seconds: 200, start: "mid", renderMs: () => 14 });
  assert.deepStrictEqual(r.steps, []);
});

test("a stored lower tier is retried upward after a clean minute", () => {
  const r = run({ hz: 90, seconds: 120, start: "low", renderMs: () => 4 });
  assert.deepStrictEqual(r.steps.map((e) => e.type + ":" + e.tier), ["up:mid"]);
});

test("resolveTheme: aliases, day_night, unknown and hostile ids, both dark flags", () => {
  const ids = new Set(["moonrail", "skyport", "forest"]);
  const has = (id) => ids.has(id);
  for (const dark of [true, false]) {
    const automatic = dark ? "moonrail" : "skyport";
    assert.strictEqual(resolveTheme("lounge", dark, has), "moonrail");
    assert.strictEqual(resolveTheme("moonrail", dark, has), "moonrail");
    assert.strictEqual(resolveTheme("skyport", dark, has), "skyport");
    assert.strictEqual(resolveTheme("forest", dark, has), "forest");
    for (const id of ["day_night", "sunfields", "coast", "aurora", "grotto", "reef", "orbit", "lotus",
      "heaven", "hell", "desert", "rooftop", "", "nonsense", "__proto__", "constructor", "toString", undefined, null, 7])
      assert.strictEqual(resolveTheme(id, dark, has), automatic, String(id) + " dark=" + dark);
  }
  assert.strictEqual(FALLBACK_ID, "moonrail");
});

test("retired ids map to registered replacements", () => {
  const has = id => ["moonrail","skyport","lotus","sunfields","grotto"].includes(id);
  for (const [id, target] of Object.entries({
    lounge_dark:"moonrail", lounge_light:"skyport", night_drive:"moonrail",
    neon_city:"grotto", christmas:"sunfields"
  })) for (const dark of [true, false]) assert.strictEqual(resolveTheme(id,dark,has),target);
  assert.strictEqual(resolveTheme("lounge_auto",true,has),"moonrail");
  assert.strictEqual(resolveTheme("lounge_auto",false,has),"skyport");
});

console.log(passed + " passed");

})().catch((e) => { console.error(e); process.exit(1); });
