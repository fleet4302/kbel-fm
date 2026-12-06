// Theme id from the app -> registered world id (pure; unit-tested in tools/tests/worlds_perf.test.js).

// Theme ids the app may send that are not a registered world id.
export const ALIASES = { lounge: 'lounge_dark' };
// Where a world that failed to build or kept throwing lands.
export const FALLBACK_ID = 'lounge_dark';

/** Ids without a v2 world yet, unknown ids and `lounge_auto` land in the lounge the dark flag picks. */
export function resolveTheme(id, dark, has) {
  if (Object.prototype.hasOwnProperty.call(ALIASES, id)) id = ALIASES[id];
  if (id !== 'lounge_auto' && has(id)) return id;
  return dark ? 'lounge_dark' : 'lounge_light';
}
