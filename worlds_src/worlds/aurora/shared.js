// Aurora: shared maths (no GPU state): value noise, the lake shore, the snow terrain and the mountain range.
const h2 = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const n2 = (x, y) => {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  let fx = x - xi,
    fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = h2(xi, yi),
    b = h2(xi + 1, yi),
    c = h2(xi, yi + 1),
    d = h2(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
};
export const fbm = (x, y) => n2(x, y) * 0.55 + n2(x * 2.1 + 5.3, y * 2.1 + 1.7) * 0.3 + n2(x * 4.3 + 9.1, y * 4.3 + 3.3) * 0.15;
const rdg = (x, y) => 1 - Math.abs(2 * n2(x, y) - 1);
/** Ridged noise 0..1 with sharp crests. */
export const ridged = (x, y) => {
  const a = rdg(x, y),
    b = rdg(x * 2.03 + 3.1, y * 2.03 + 7.7),
    c = rdg(x * 4.1 + 1.3, y * 4.1 + 5.9);
  return a * a * 0.6 + b * b * a * 0.28 + c * a * b * 0.12;
};
export const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const RAD = Math.PI / 180;

// ---------- layout (metres; the camera stands on the ice near (0, 2.4, 12) and looks towards -z)
export const CAB = { x: 4.5, z: -19.6, y: 0.62, ry: 0.5 }; // the red cabin on the nose of the right shore
export const HUT = { x: -2.4, z: -10.5, ry: -0.3 }; // ice-fishing hut
export const SLED = { x: -0.35, z: 3.3, ry: 0.36 }; // the snowmobile
export const ISLE = { x: -15, z: -74 };

/** x of the right-hand shore at depth z: a rounded nose at z = -17 that falls away on both sides. */
export const shoreX = (z) => {
  const a = z + 17;
  return 0.2 + (a > 0 ? 0.03 : 0.012) * a * a + 0.5 * Math.sin(z * 0.45 + 1) + 0.25 * Math.sin(z * 1.1);
};
/** Metres inland (negative: out on the ice). The same expression is in the ice shader. */
export const inland = (x, z) => Math.max(x - shoreX(z), 6 - Math.hypot(x - ISLE.x, (z - ISLE.z) * 0.8));
/** Height of the snow-covered land; below zero means the ice sheet (y = 0) is what you see. */
export const H = (x, z) => {
  const L = inland(x, z);
  if (L < 0) return Math.max(-0.5, L * 0.2);
  const edge = sm(0.2, 3, L);
  let h = 0.5 * sm(0, 2.6, L) + 0.04 * Math.min(L, 30) + 2.4 * sm(9, 34, L) + 5 * sm(40, 140, L);
  h += (0.42 * (fbm(x * 0.3 + 3, z * 0.3) - 0.35) + 0.09 * n2(x * 1.4, z * 1.4)) * edge;
  const dI = Math.hypot(x - ISLE.x, (z - ISLE.z) * 0.8);
  h += 1.1 * sm(5, 1, dI) * (0.6 + 0.8 * n2(x * 0.5, z * 0.5)); // the islet is a rocky hump
  const k = 1 - sm(3.3, 6, Math.hypot(x - CAB.x, z - CAB.z));
  return h * (1 - k) + CAB.y * k;
};

// ---------- the range behind the far shore (r = 340 m and beyond, measured from the origin)
const PEAKS = [
  // azimuth (deg, + = right), distance, height, half width
  [-8, 1500, 205, 330],
  [4.5, 1950, 215, 400],
  [13, 1420, 150, 300],
  [-20, 1280, 150, 300],
  [23, 1750, 225, 400],
  [-31, 1800, 240, 430],
  [36, 1400, 190, 330],
  [-45, 1500, 220, 400],
  [49, 1700, 240, 420],
  [-59, 1600, 210, 400],
  [61, 1500, 200, 400],
  [-2, 2450, 250, 520],
  [17, 2550, 300, 540],
  [-23, 2500, 290, 540],
  [40, 2500, 300, 540],
  [-42, 2500, 290, 540],
].map(([a, r, h, w]) => [Math.sin(a * RAD) * r, -Math.cos(a * RAD) * r, h, w]);
export const MH = (x, z) => {
  const r = Math.hypot(x, z);
  const rid = ridged(x * 0.0021 + 11, z * 0.0021 + 4);
  let h = (sm(340, 520, r) * 16 + sm(430, 1000, r) * 34) * (0.45 + 1.1 * fbm(x * 0.005, z * 0.005));
  for (let i = 0; i < PEAKS.length; i++) {
    const p = PEAKS[i],
      d = Math.hypot(x - p[0], z - p[1]) / p[3];
    if (d < 1) h += 1.22 * p[2] * Math.pow(1 - d, 1.5) * (0.5 + 0.95 * rid);
  }
  h += 80 * rid * sm(650, 1300, r) * (0.3 + fbm(x * 0.0016 + 9, z * 0.0016));
  h += (24 * (ridged(x * 0.009, z * 0.009) - 0.3) + 3.5 * (n2(x * 0.06, z * 0.06) - 0.5)) * sm(520, 950, r);
  return Math.max(0, h) * sm(336, 380, r);
};
