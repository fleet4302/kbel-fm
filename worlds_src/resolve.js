// Legacy URLs and stored selections must never rebuild a retired world.
export const ALIASES = {
  lounge: 'moonrail', lounge_dark: 'moonrail', lounge_light: 'skyport',
  lounge_auto: 'day_night', night_drive: 'moonrail', christmas: 'sunfields', neon_city: 'grotto',
};
export const FALLBACK_ID = 'moonrail';

export function resolveTheme(id, dark, has) {
  if (Object.prototype.hasOwnProperty.call(ALIASES, id)) id = ALIASES[id];
  if (id !== 'day_night' && has(id)) return id;
  return dark ? 'moonrail' : 'skyport';
}
