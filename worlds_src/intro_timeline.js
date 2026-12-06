// KBEL FM startup intro, pure timing: the display lights K-B-E-L-F-M over 3.0 s, then the radio shrinks
// into the top-left landing spot. No THREE, no DOM: imported by the engine and by the Node test.
const DISPLAY_ON = 0.7;
const LETTER_TIMES = [0.9, 1.1, 1.3, 1.5, 1.82, 2.02];
const TUNED = 2.3;
const HANDOFF = 2.6;
const DONE = 3.0;
const LETTER_RAMP = 0.12;
const CUES = [['display', DISPLAY_ON]].concat(LETTER_TIMES.map((t, i) => ['letter' + i, t])).concat([
  ['tuned', TUNED],
  ['handoff', HANDOFF],
  ['done', DONE],
]);

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
function smoothstep(a, b, x) {
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
}

// One letter's brightness: snaps to full in the first ~60% of its 0.12 s ramp, flickers down once,
// then settles at 1.
function letterLevel(t, start) {
  const x = (t - start) / LETTER_RAMP;
  if (!(x > 0)) return 0;
  if (x >= 1) return 1;
  const rise = Math.min(1, x / 0.6);
  const dip = x > 0.65 && x < 0.9 ? Math.sin((Math.PI * (x - 0.65)) / 0.25) : 0;
  return clamp01(rise * (1 - 0.45 * dip));
}

export function timeline(t) {
  const lit = LETTER_TIMES.map((s) => letterLevel(t, s));
  const pulse = t > TUNED && t < HANDOFF ? Math.sin((Math.PI * (t - TUNED)) / (HANDOFF - TUNED)) : 0;
  return {
    enter: smoothstep(0, DISPLAY_ON, t),
    display: smoothstep(DISPLAY_ON, DISPLAY_ON + 0.18, t),
    lit,
    pulse: clamp01(pulse),
    exit: smoothstep(HANDOFF, DONE, t),
    done: t >= DONE,
  };
}

export function cuesBetween(t0, t1) {
  const out = [];
  for (let i = 0; i < CUES.length; i++) {
    if (CUES[i][1] > t0 && CUES[i][1] <= t1) out.push(CUES[i][0]);
  }
  return out;
}
