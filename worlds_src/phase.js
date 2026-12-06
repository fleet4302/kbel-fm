// A phase whose speed changes at run time (talk/music energy, a weather ramp, a gust): integrated over dt,
// never computed as t × speed, which jumps by t × Δspeed at every change and so races harder the longer the
// page has been open (WORLD_CONTRACT.md section 4). Pure: no three, no DOM (unit-tested by
// tools/tests/worlds_phase.test.js).

/** Larger gaps between two updates than this (seconds, beyond dt) are a jump in time, not a frame. */
export const PHASE_JUMP_S = 0.25;

/**
 * phase(period).step(t, dt, speed) returns the phase after this frame. On the first call, and whenever t
 * jumps (a still rendered at t, the first frame after a world's build or after its shaders compiled), it
 * is seeded with t × speed, so a still at time t looks exactly as the plain formula would draw it; in
 * between it advances by dt × speed. With a period it is wrapped into [0, period), the distance after
 * which the effect repeats, so it never grows past float precision. `value` may be wrapped by the caller.
 */
export function phase(period = 0) {
  return {
    value: 0,
    lastT: null,
    step(t, dt, speed) {
      const seed = this.lastT === null || Math.abs(t - this.lastT - dt) > PHASE_JUMP_S;
      this.value = seed ? t * speed : this.value + dt * speed;
      this.lastT = t;
      if (period > 0) this.value = ((this.value % period) + period) % period;
      return this.value;
    },
  };
}
