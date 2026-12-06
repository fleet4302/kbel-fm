// Coast: shared maths (the land as one height function), the baked shore map, canvas textures and the
// GLSL every custom surface shares (sky radiance, fog, the surf timing that sea and sand agree on).
import * as THREE from 'three';
import { makeRnd } from '../../kit.js';

// ---------- deterministic value noise (CPU side)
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
export const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Cubic Hermite through [key, value] points sorted by key. */
function spline(pts) {
  const n = pts.length;
  const m = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(n - 1, i + 1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (t) => {
    if (t <= pts[0][0]) return pts[0][1];
    if (t >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (t > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0],
      u = (t - pts[i][0]) / h,
      u2 = u * u,
      u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * pts[i][1] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * pts[i + 1][1] + (u3 - u2) * h * m[i + 1];
  };
}

// ---------- the land. Camera looks down -z; open sea on the left (-x), the cove's beach runs away on the right.
export const CAMP = { x: 1.1, z: -7.4 }; // middle of the lookout where the van is parked
export const FIRE = { x: 3.1, z: -8.6 }; // the fire ring, right of the van
export const LIGHTHOUSE = { x: 41, z: -276 };
/** x of the waterline along the cove, by z. */
const coast = spline([
  [-460, 220],
  [-330, 92],
  [-292, 50],
  [-262, 33],
  [-235, 28.5],
  [-190, 27],
  [-120, 20],
  [-60, 10.5],
  [-30, 4.5],
  [-10, 2],
  [60, 0],
]);
const beachW = spline([
  [-262, 15],
  [-190, 19],
  [-120, 19],
  [-60, 18],
  [-20, 12],
]);
// boulders in the surf and on the sand: [x, z, radius, height]
const ROCKS = (() => {
  const r = makeRnd(4711),
    out = [];
  const ring = (cx, cz, n, spread, r0, r1, h0, h1) => {
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283,
        d = Math.sqrt(r()) * spread;
      out.push([cx + Math.cos(a) * d, cz + Math.sin(a) * d * 0.7, r0 + r() * (r1 - r0), h0 + r() * (h1 - h0)]);
    }
  };
  ring(4, -78, 7, 9, 1.2, 3.2, 0.9, 2.6); // a reef of boulders in the near surf
  ring(-6, -112, 4, 7, 1.5, 3.6, 1.0, 2.4);
  ring(19, -150, 5, 6, 1.0, 2.6, 0.7, 2.0); // on the wet sand
  ring(22, -246, 8, 12, 1.5, 4.5, 1.2, 4.0); // tumbled under the headland
  ring(6, -262, 6, 10, 2, 5, 1.5, 5);
  out.push([-14, -286, 7, 15], [-19, -292, 5, 9], [-36, -305, 5.5, 20], [-33, -311, 4, 11], [-52, -322, 4, 6.5]); // sea stacks off the point
  return out;
})();

function hBeach(x, z) {
  const d = x - coast(z) + 3.2 * (n2(z * 0.045, 3.1) - 0.5);
  if (d < 0) return Math.max(-14, d * 0.05) + 0.25 * Math.sin(d * 0.21) * sm(0, -30, d);
  const W = beachW(z);
  let h = d < 9 ? 0.062 * d : 0.558 + (d - 9) * 0.028;
  const dd = d - W - 10 * (fbm(z * 0.035, 9.7) - 0.5);
  const top = 28 + 7 * fbm(z * 0.012 + 3, x * 0.012) + 0.03 * Math.max(0, dd - 6);
  const k = sm(0.5, 6.5, dd) * 0.86 + sm(-5, 1.5, dd) * 0.14;
  return h + (top - h) * (1 - Math.pow(1 - k, 1.5));
}
function hProm(x, z) {
  const wob = 3.4 * (fbm(x * 0.13 + 4, z * 0.13) - 0.5);
  const ze = -17.6 + 8.5 * sm(0, 6.5, x);
  const sd = Math.min(z - ze, x + 15) + wob;
  const k = sm(-0.5, 2.6, sd) * 0.9 + sm(-7, 0, sd) * 0.1;
  const top = 30 + 0.4 * (fbm(x * 0.16, z * 0.16 + 7) - 0.5) + 0.03 * Math.max(0, z);
  return -7 + (top + 7) * (1 - Math.pow(1 - k, 1.7));
}
function hHead(x, z) {
  const dx = (x - 60) / 52,
    dz = (z + 294) / 41;
  const r = Math.hypot(dx, dz),
    ang = Math.atan2(dz, dx);
  const sd = (1 - r + 0.22 * (fbm(ang * 1.9 + 2, 0.3) - 0.5)) * 41 + 5 * (fbm(x * 0.07, z * 0.07 + 11) - 0.5);
  const k = sm(-1, 6, sd) * 0.88 + sm(-8, 0, sd) * 0.12;
  const pad = 1 - sm(7, 16, Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z));
  let top = 25 + 5.5 * sm(0, 26, sd) + 1.6 * (fbm(x * 0.05 + 1, z * 0.05) - 0.5);
  top = top + (LIGHTHOUSE_Y - top) * pad;
  return -7 + (top + 7) * (1 - Math.pow(1 - k, 1.6));
}
export const LIGHTHOUSE_Y = 30.4;
/** Height of the ground (sea level 0; under water it is the sea bed). */
export function H(x, z) {
  let h = Math.max(hBeach(x, z), hProm(x, z), hHead(x, z));
  for (let i = 0; i < ROCKS.length; i++) {
    const R = ROCKS[i],
      dx = x - R[0],
      dz = z - R[1],
      q = (dx * dx + dz * dz) / (R[2] * R[2]);
    if (q < 1) {
      const b = R[3] * Math.pow(1 - q, 0.55) * (0.8 + 0.4 * n2(x * 0.9, z * 0.9)) - 1.5 * q;
      if (b > h) h = b;
    }
  }
  return h;
}
export function normalAt(x, z, out, e = 0.35) {
  const hx = H(x + e, z) - H(x - e, z),
    hz = H(x, z + e) - H(x, z - e);
  return out.set(-hx, 2 * e, -hz).normalize();
}

// ---------- a fan-shaped grid around the viewpoint: fine where the camera is, coarse at the horizon
export const FAN = { x: 0.6, z: 14 };
/** fn(x, z, i, j) is called for every vertex; returns { pos:Float32Array(x,z pairs), index, nA, nR }. */
export function fanGrid(az0, az1, nA, r0, r1, nR) {
  const xz = new Float32Array((nA + 1) * (nR + 1) * 2);
  const k = Math.log(r1 / r0);
  let p = 0;
  for (let j = 0; j <= nR; j++) {
    const r = r0 * Math.exp((k * j) / nR);
    for (let i = 0; i <= nA; i++) {
      const a = az0 + ((az1 - az0) * i) / nA;
      xz[p++] = FAN.x + Math.sin(a) * r;
      xz[p++] = FAN.z - Math.cos(a) * r;
    }
  }
  return { xz, nA, nR };
}

// ---------- shore map: R = ground height, G = signed distance to the waterline (+ at sea), metres
export const REG = { x0: -160, z0: -340, size: 300, n: 320 };
export function bakeShore() {
  const { x0, z0, size, n } = REG;
  const cell = size / n;
  const hgt = new Float32Array(n * n),
    dist = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) hgt[j * n + i] = H(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell);
  const BIG = 1e6;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        a = hgt[k];
      let d = BIG;
      const edge = (b) => {
        if (a < 0 !== b < 0) d = Math.min(d, Math.abs(a) / (Math.abs(a) + Math.abs(b) + 1e-6));
      };
      if (i > 0) edge(hgt[k - 1]);
      if (i < n - 1) edge(hgt[k + 1]);
      if (j > 0) edge(hgt[k - n]);
      if (j < n - 1) edge(hgt[k + n]);
      dist[k] = d;
    }
  const D1 = 1,
    D2 = Math.SQRT2;
  const relax = (k, o, w) => {
    const v = dist[o] + w;
    if (v < dist[k]) dist[k] = v;
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (i > 0) relax(k, k - 1, D1);
      if (j > 0) {
        relax(k, k - n, D1);
        if (i > 0) relax(k, k - n - 1, D2);
        if (i < n - 1) relax(k, k - n + 1, D2);
      }
    }
  for (let j = n - 1; j >= 0; j--)
    for (let i = n - 1; i >= 0; i--) {
      const k = j * n + i;
      if (i < n - 1) relax(k, k + 1, D1);
      if (j < n - 1) {
        relax(k, k + n, D1);
        if (i < n - 1) relax(k, k + n + 1, D2);
        if (i > 0) relax(k, k + n - 1, D2);
      }
    }
  const data = new Uint16Array(n * n * 2);
  const sdf = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) sdf[k] = (hgt[k] < 0 ? 1 : -1) * Math.min(dist[k], 400) * cell;
  for (let k = 0; k < n * n; k++) {
    data[k * 2] = THREE.DataUtils.toHalfFloat(Math.max(-30, Math.min(60, hgt[k])));
    data[k * 2 + 1] = THREE.DataUtils.toHalfFloat(sdf[k]);
  }
  const map = new THREE.DataTexture(data, n, n, THREE.RGFormat, THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.needsUpdate = true;
  /** Signed distance to the waterline at a world point (bilinear; open sea outside the map). */
  const sdfAt = (x, z) => {
    const u = (x - x0) / cell - 0.5,
      v = (z - z0) / cell - 0.5;
    if (u < 0 || v < 0 || u > n - 1.001 || v > n - 1.001) return H(x, z) < 0 ? 180 : -40;
    const i = Math.floor(u),
      j = Math.floor(v),
      fu = u - i,
      fv = v - j,
      k = j * n + i;
    return (sdf[k] * (1 - fu) + sdf[k + 1] * fu) * (1 - fv) + (sdf[k + n] * (1 - fu) + sdf[k + n + 1] * fu) * fv;
  };
  return { map, sdfAt, reg: new THREE.Vector4(x0, z0, 1 / size, 1 / size) };
}

// ---------- canvas / data textures
function dataTex(n, fill, srgb) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d'),
    img = g.createImageData(n, n);
  fill(img.data, n);
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
/** value noise that tiles with period `per` */
function tileNoise(seed, per) {
  const g = new Float32Array(per * per),
    r = makeRnd(seed);
  for (let i = 0; i < g.length; i++) g[i] = r();
  return (x, y) => {
    const xi = Math.floor(x),
      yi = Math.floor(y);
    let fx = x - xi,
      fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const X0 = ((xi % per) + per) % per,
      Y0 = ((yi % per) + per) % per,
      X1 = (X0 + 1) % per,
      Y1 = (Y0 + 1) % per;
    const a = g[Y0 * per + X0],
      b = g[Y0 * per + X1],
      c = g[Y1 * per + X0],
      d = g[Y1 * per + X1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}
export function makeTextures() {
  const T = {};
  const N = 256;
  // three independent tiling fbm fields
  T.noise = dataTex(N, (d, n) => {
    const ch = [0, 1, 2].map((c) => [8, 16, 32, 64].map((per, o) => tileNoise(11 + c * 31 + o * 7, per)));
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const k = (y * n + x) * 4;
        for (let c = 0; c < 3; c++) {
          let v = 0,
            a = 0.5;
          for (let o = 0; o < 4; o++) {
            const per = 8 << o;
            v += a * ch[c][o]((x / n) * per, (y / n) * per);
            a *= 0.5;
          }
          d[k + c] = Math.max(0, Math.min(255, ((v / 0.9375 - 0.5) * 1.5 + 0.5) * 255));
        }
        d[k + 3] = 255;
      }
  });
  // foam: R = lace (cell walls), G = soft blotches, B = sparse sparkle dots
  T.foam = dataTex(N, (d, n) => {
    const r = makeRnd(77),
      C = 9,
      pts = [];
    for (let i = 0; i < C * C; i++) pts.push([r(), r()]);
    const blot = [4, 8, 16, 32].map((per, o) => tileNoise(300 + o, per));
    const warp = tileNoise(41, 8),
      warp2 = tileNoise(42, 8);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const k = (y * n + x) * 4;
        const u = (x / n) * C + 0.6 * (warp((x / n) * 8, (y / n) * 8) - 0.5),
          v = (y / n) * C + 0.6 * (warp2((x / n) * 8, (y / n) * 8) - 0.5);
        const ci = Math.floor(u),
          cj = Math.floor(v);
        let f1 = 9,
          f2 = 9;
        for (let oy = -1; oy <= 1; oy++)
          for (let ox = -1; ox <= 1; ox++) {
            const p = pts[((((cj + oy) % C) + C) % C) * C + ((((ci + ox) % C) + C) % C)];
            const dd = Math.hypot(ci + ox + p[0] - u, cj + oy + p[1] - v);
            if (dd < f1) {
              f2 = f1;
              f1 = dd;
            } else if (dd < f2) f2 = dd;
          }
        const lace = 1 - sm(0.02, 0.2, f2 - f1);
        let b = 0,
          a = 0.5;
        for (let o = 0; o < 4; o++) {
          b += a * blot[o]((x / n) * (4 << o), (y / n) * (4 << o));
          a *= 0.5;
        }
        d[k] = lace * 255;
        d[k + 1] = Math.max(0, Math.min(255, (b / 0.9375) * 255));
        d[k + 2] = 0;
        d[k + 3] = 255;
      }
    for (let i = 0; i < 900; i++) {
      const x = Math.floor(r() * n),
        y = Math.floor(r() * n);
      d[(y * n + x) * 4 + 2] = 120 + r() * 135;
    }
  });
  T.foam.anisotropy = 8;
  return T;
}

// ---------- GLSL shared by sky, sea, sand and the fog cards
export const GLSL_SST = `float sst(float a, float b, float x){ float t = clamp((x - a)/(b - a), 0., 1.); return t*t*(3. - 2.*t); }`;
export const GLSL_SKY = `
${GLSL_SST}
uniform vec3 uZen, uHor, uSunDir, uSunCol, uGlow, uMoonDir, uMoonCol;
vec3 skyBase(vec3 n){
  float y = clamp(n.y, 0., 1.);
  vec3 c = mix(uHor, uZen, 1. - pow(1. - y, 3.4));
  vec2 nh = normalize(n.xz + 1e-5), sh = normalize(uSunDir.xz + 1e-5);
  float tw = max(dot(nh, sh), 0.);
  c += uGlow*exp(-y*6.)*(.3 + .7*tw*tw*tw);
  float s = max(dot(n, uSunDir), 0.);
  c += uSunCol*(pow(s, 10.)*.16 + pow(s, 90.)*.4);
  float m = max(dot(n, uMoonDir), 0.);
  c += uMoonCol*(pow(m, 40.)*.08 + pow(m, 500.)*.3);
  return c;
}
uniform float uFogDen;
vec3 fogged(vec3 c, vec3 wp){
  vec3 v = wp - cameraPosition; float d = length(v);
  return mix(skyBase(normalize(vec3(v.x, 0., v.z))), c, exp(-uFogDen*uFogDen*d*d));
}`;

// Waves near the shore travel along the baked distance field; the same clock drives the film on the sand.
export const WAVE_T = 7.0;
export const GLSL_SHORE = `
uniform sampler2D uMap, uNoise, uFoam; uniform vec4 uReg; uniform float uTime;
const float WT = ${WAVE_T.toFixed(1)};
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
/** x = signed distance to the waterline (+ sea), y = ground height */
vec2 shoreAt(vec2 xz){
  vec2 uv = (xz - uReg.xy)*uReg.zw;
  vec2 m = texture2D(uMap, uv).rg;
  vec2 e = clamp(uv/.035, 0., 1.)*clamp((1. - uv)/.035, 0., 1.);
  float k = e.x*e.y;
  return vec2(mix(180., m.g, k), mix(-10., m.r, k));
}
float warpAt(vec2 xz){ return texture2D(uNoise, xz*.0037).r*1.3 + texture2D(uNoise, xz*.013).b*.22; }
/** the film that each wave pushes up the sand: R = how far inland the front is now, wet = how far the sand is wet */
void swash(vec2 xz, float wv, out float R, out float wet, out float u){
  float P0 = (1.9 + uTime)/WT + wv + .5;
  float n = floor(P0); u = fract(P0);
  float reach = texture2D(uNoise, xz*.021 + n*.31).g;
  float r1 = 2.5 + 7.5*hash1(n*1.7)*(.45 + reach), r0 = 2.5 + 7.5*hash1((n - 1.)*1.7)*(.45 + reach);
  float up = min(u/.32, 1.); up = 1. - (1. - up)*(1. - up);
  float back = clamp((u - .32)/.68, 0., 1.);
  R = r1*up*(1. - back*back*sqrt(back)) - .3;
  wet = max(r1*up, r0*(1. - .35*u)) + .6;
}`;
