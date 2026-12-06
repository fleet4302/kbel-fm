// Pure tests for worlds_src/phase.js: phases whose speed changes at run time are integrated, so they move
// at the same speed after hours of uptime as after seconds (final review I4).
// Run: node tools/tests/worlds_phase.test.js
"use strict";
const assert = require("assert");
const path = require("path");
const { pathToFileURL } = require("url");

(async () => {
const { phase, PHASE_JUMP_S } = await import(pathToFileURL(path.join(__dirname, "..", "..", "worlds_src", "phase.js")).href);

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("ok - " + name);
}

const DT = 1 / 60;
// The talk -> music handover as the engine smooths it (env.energy), mapped like reef's caustic speed.
function handoverSpeed() {
  let e = 0.55;
  return (i) => {
    if (i >= 60) e += (1 - e) * Math.min(1, DT * 1.8);
    const energy = Math.min(1, Math.max(0, (e - 0.5) / 0.5));
    return 1 + 0.5 * energy;
  };
}
// Highest |d phase / dt| over 4 s from t0 through a handover, for `next(t, dt, speed)` (unwrapped by `period`).
function topRate(t0, next, period = 0) {
  const speedAt = handoverSpeed();
  let prev = null, top = 0, t = t0;
  for (let i = 0; i < 240; i++) {
    t += DT;
    const v = next(t, DT, speedAt(i));
    if (prev !== null) {
      let d = v - prev;
      if (period) d = ((((d + period / 2) % period) + period) % period) - period / 2;
      top = Math.max(top, Math.abs(d) / DT);
    }
    prev = v;
  }
  return top;
}

test("integrated phase: the same top speed 10 s and 2 h into the page", () => {
  const early = topRate(10, ((p) => (t, dt, s) => p.step(t, dt, s))(phase()));
  const late = topRate(7210, ((p) => (t, dt, s) => p.step(t, dt, s))(phase()));
  assert.ok(Math.abs(early - late) < 1e-6, early + " vs " + late);
  assert.ok(early <= 1.5 + 1e-9, "never faster than the highest speed: " + early);
});

test("the old t * speed formula races with uptime (what I4 fixed)", () => {
  const early = topRate(10, (t, dt, s) => t * s);
  const late = topRate(7210, (t, dt, s) => t * s);
  assert.ok(late > 100 * early, early + " -> " + late);
  assert.ok(late > 1000, "at 2 h a handover sweeps over a thousand units a second: " + late);
});

test("wrapped phase keeps the same speed and stays inside its period", () => {
  for (const t0 of [10, 7210, 36010]) {
    const p = phase(1000);
    const r = topRate(t0, (t, dt, s) => p.step(t, dt, s), 1000);
    assert.ok(Math.abs(r - 1.5) < 0.01, t0 + ": " + r);
    assert.ok(p.value >= 0 && p.value < 1000);
  }
  const neg = phase(16);
  for (let i = 0; i < 2000; i++) neg.step(i * DT, DT, -3);
  assert.ok(neg.value >= 0 && neg.value < 16, "negative speeds wrap into [0, period): " + neg.value);
});

test("first call and time jumps seed t * speed (stills look as before)", () => {
  const p = phase();
  assert.strictEqual(p.step(12, 0, 1.25), 15);
  assert.strictEqual(p.step(12, 0, 1.25), 15, "the same still twice: no drift");
  assert.strictEqual(p.step(40, 0.1, 2), 80, "a jump re-seeds");
  const w = phase(1000);
  assert.strictEqual(w.step(1210, 0, 1), 210, "seeded value is wrapped");
});

test("frames advance by dt * speed, gaps up to the jump threshold included", () => {
  const p = phase();
  p.step(5, 0, 1);
  assert.ok(Math.abs(p.step(5 + DT, DT, 2) - (5 + 2 * DT)) < 1e-12);
  const before = p.value;
  const t = p.lastT + DT + PHASE_JUMP_S * 0.9; // a slow frame, not a jump
  assert.ok(Math.abs(p.step(t, DT, 2) - (before + 2 * DT)) < 1e-12);
});

test("a speed change never moves the phase by more than one frame's worth", () => {
  const p = phase();
  p.step(7200, 0, 1);
  const a = p.step(7200 + DT, DT, 1);
  const b = p.step(7200 + 2 * DT, DT, 3); // the speed triples at once
  assert.ok(Math.abs(b - a - 3 * DT) < 1e-9, String(b - a));
});

console.log(passed + " passed");

})().catch((e) => { console.error(e); process.exit(1); });
