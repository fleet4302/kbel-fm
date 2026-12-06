// Frame pacing and the automatic quality tier, as pure logic (no DOM, no three): the engine feeds it
// timestamps, tools/tests/worlds_perf.test.js feeds it synthetic ones.

export const FRAME_MS = 1000 / 60;
export const PERF = {
  windowMs: 2500, // length of one measuring window (sum of frame intervals, each clamped to 100 ms)
  missAvgMs: FRAME_MS * 1.22, // a window averaging under ~49 fps is a miss
  strikes: 2, // consecutive missed windows before one step down
  startHoldMs: 12000, // nothing is measured this long after the page starts (intro, app cold start)
  holdMs: 6000, // ... nor this long after a resume, a theme switch or a tier step
  cleanAvgMs: FRAME_MS * 1.08, // a window at ~55 fps or better ...
  cleanWorkMs: FRAME_MS * 0.7, // ... whose own CPU work per frame leaves headroom, is clean
  upAfterMs: 60000, // this much clean running in a row earns one step back up
  maxUps: 1, // per session: down, up, down is the most a session can do, so it cannot ping-pong
  storeAfterMs: 20000, // a tier is remembered only once it has held this long
};

/**
 * Caps rendering at ~60 fps on any refresh rate. requestAnimationFrame fires once per vsync; `due(now)`
 * says whether this one should draw. It keeps a schedule (next += 1/60 s) instead of a minimum gap, so a
 * 90 Hz screen alternates 11 / 22 ms frames and a 144 Hz one 14 / 21 ms, both averaging 60 fps; a
 * minimum gap would lock them to 45 and 48 fps.
 */
export function createPacer(frameMs = FRAME_MS, slackMs = 2) {
  let next = -Infinity;
  return {
    reset() {
      next = -Infinity;
    },
    due(now) {
      if (now < next - slackMs) return false;
      const late = now - next;
      // on time (or a hair early, or far behind): restart the schedule from this frame, so a display a
      // touch faster than 60 Hz never drifts into a skipped frame. Late by a part of a frame: keep it.
      next = late > 50 || late < 0.5 ? now + frameMs : next + frameMs;
      return true;
    },
  };
}

/**
 * Decides tier changes from frame intervals. `sample()` returns null or one action:
 * { type: 'down' | 'up', tier }  the engine should switch to `tier` now;
 * { type: 'store', tier }        `tier` has held long enough to be remembered for the next start.
 * Hysteresis: two missed windows in a row step down; a full minute of clean windows steps up, once per
 * session; every change is followed by a hold.
 */
export function createTierMonitor({ order, start, now = 0, cfg = PERF }) {
  let idx = Math.max(0, order.indexOf(start));
  let acc = 0,
    work = 0,
    n = 0,
    strikes = 0,
    cleanMs = 0,
    ups = 0,
    heldMs = 0,
    pendingStore = false,
    holdUntil = now + cfg.startHoldMs;
  const clearWindow = () => {
    acc = work = n = 0;
  };
  return {
    get tier() {
      return order[idx];
    },
    /** The engine changed the tier itself (debug switch): follow it, measure afresh. */
    setTier(name, at) {
      const i = order.indexOf(name);
      if (i < 0) return;
      idx = i;
      pendingStore = false;
      this.hold(at);
    },
    /** Start (or extend) a quiet period: resume, theme switch, tier step. Never shortens one. */
    hold(at, ms = cfg.holdMs) {
      clearWindow();
      strikes = 0;
      cleanMs = 0;
      holdUntil = Math.max(holdUntil, at + ms);
    },
    state: () => ({ tier: order[idx], strikes, cleanMs, ups, heldMs, pendingStore, holdUntil }),
    /**
     * @param {number} at          timestamp of this rendered frame (ms)
     * @param {number} intervalMs  time since the previous rendered frame
     * @param {number} workMs      CPU time the previous frame took to build and submit
     */
    sample(at, intervalMs, workMs = 0) {
      if (at < holdUntil) return null;
      const dt = Math.min(Math.max(intervalMs, 0), 100);
      acc += dt;
      work += Math.min(Math.max(workMs, 0), 100);
      n++;
      heldMs += Math.min(Math.max(intervalMs, 0), 1000);
      let out = null;
      if (pendingStore && heldMs >= cfg.storeAfterMs) {
        pendingStore = false;
        out = { type: 'store', tier: order[idx] };
      }
      if (acc < cfg.windowMs) return out;
      const avg = acc / n,
        avgWork = work / n,
        span = acc;
      clearWindow();
      strikes = avg > cfg.missAvgMs ? strikes + 1 : 0;
      cleanMs = avg <= cfg.cleanAvgMs && avgWork <= cfg.cleanWorkMs ? cleanMs + span : 0;
      let step = 0;
      if (strikes >= cfg.strikes && idx < order.length - 1) step = 1;
      else if (cleanMs >= cfg.upAfterMs && idx > 0 && ups < cfg.maxUps) {
        step = -1;
        ups++;
      }
      if (!step) return out;
      idx += step;
      heldMs = 0;
      pendingStore = true;
      this.hold(at);
      return { type: step > 0 ? 'down' : 'up', tier: order[idx] };
    },
  };
}
