// Reef: everything rooted. The sand, the rock the reef grows on, hard corals (staghorn, table, brain, pillar,
// plate), sponges, a giant clam, urchins and starfish, and the plants that move with the current: sea grass,
// anemones, sea fans.
import * as THREE from 'three';
import { hash01, makeRnd, lerp, smooth, clamp } from '../../kit.js';
import { Bag, M, V, TAU, SURF, groundY, fbm3, n3, lump, tube, surf, reefPatch } from './shared.js';

const C = (h) => new THREE.Color(h);
const _a = new THREE.Color(),
  _b = new THREE.Color();

export function buildGarden(S) {
  const { ctx, scene, U } = S;
  const Q = ctx.quality;
  const rnd = makeRnd(4411);
  const R = (a, b) => a + (b - a) * rnd();
  const out = { rocks: [], anemones: [], homes: [] };

  const lam = (o, extra = {}) => reefPatch(new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true }, extra)), U, o);
  const bags = { rock: new Bag(), far: new Bag(), coral: new Bag(), brain: new Bag() };
  const nearCoral = bags.coral,
    farCoral = new Bag();
  const useFar = (f) => (bags.coral = f ? farCoral : nearCoral);

  // ---------------------------------------------------------------- sand
  {
    const n = Q.tier === 'low' ? 64 : 104;
    const g = new THREE.PlaneGeometry(110, 110, n, n);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      // denser grid near the middle: pull vertices in with a power curve
      let x = p.getX(i) / 55,
        z = p.getZ(i) / 55;
      x = Math.sign(x) * Math.pow(Math.abs(x), 1.9) * 55;
      z = Math.sign(z) * Math.pow(Math.abs(z), 1.9) * 55 - 2;
      p.setXYZ(i, x, groundY(x, z), z);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, reefPatch(new THREE.MeshLambertMaterial({ color: 0xd6c193 }), U, { sand: true }));
    m.receiveShadow = true;
    scene.add(m);
  }

  // ---------------------------------------------------------------- rock
  const ROCK_A = C(0x9a8a78),
    ROCK_B = C(0x5e5560),
    ALGAE = C(0x5a6a34),
    PINK = C(0x9a5a78),
    DARK = C(0x241e24);
  function rock(x, z, sx, sy, sz, seed, o = {}) {
    const { sink = 0.25, far = false, ry = seed * 1.7, detail = far ? 5 : 9, y = null, rough = 1 } = o;
    const fn = (v) => {
      const f = fbm3(v.x * 1.3 + seed * 7.1, v.y * 1.3 + seed * 3.3, v.z * 1.3 + seed * 5.9, 4);
      const g = n3(v.x * 4.1 + seed, v.y * 4.1, v.z * 4.1 - seed);
      return 0.72 + 0.62 * rough * (f - 0.35) + 0.09 * rough * g;
    };
    const gy = y === null ? groundY(x, z) - sy * sink : y;
    const m = M(x, gy, z, ry, sx, 0, 0, sy, sz);
    (far ? bags.far : bags.rock).add(lump(detail, fn), m, (p, o2, u, n) => {
      const f = fbm3(p.x * 2.3 + seed, p.y * 2.3, p.z * 2.3, 3);
      const crev = smooth(0.62, 0.95, p.length());
      o2.c.copy(ROCK_B).lerp(ROCK_A, f * 1.3).lerp(DARK, (1 - crev) * 0.7);
      const up = smooth(0.25, 0.8, n.y + (f - 0.5) * 0.8);
      o2.c.lerp(ALGAE, up * 0.55);
      const pk = smooth(0.56, 0.66, n3(p.x * 3.7 + 9, p.y * 3.7 + seed, p.z * 3.7));
      o2.c.lerp(PINK, pk * 0.6);
      o2.g.setRGB(0.25, 0.02, 0.2).multiplyScalar(pk * 0.25);
    });
    const r = { m, fn, c: V(x, gy, z), s: V(sx, sy, sz), ry };
    if (!far) out.rocks.push(r);
    return r;
  }
  /** A point on a rock from a direction (azimuth, elevation) in the rock's own frame: position and outward normal. */
  const _d = new THREE.Vector3();
  function on(r, az, el, lift = 0) {
    _d.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    const k = r.fn(_d);
    const p = _d.clone().multiplyScalar(k).applyMatrix4(r.m);
    const n = V(_d.x / r.s.x, _d.y / r.s.y, _d.z / r.s.z).applyAxisAngle(V(0, 1, 0), r.ry).normalize();
    p.addScaledVector(n, lift);
    return { p, n };
  }
  /** Matrix that plants something at a rock point: mostly upright, leaning `lean` of the way to the normal. */
  const _up = new THREE.Vector3(),
    _qq = new THREE.Quaternion(),
    _q2 = new THREE.Quaternion();
  function plant(pt, s, lean = 0.35, spin = 0, sy = s) {
    _up.set(0, 1, 0).lerp(pt.n, lean).normalize();
    _qq.setFromUnitVectors(V(0, 1, 0), _up);
    _q2.setFromAxisAngle(V(0, 1, 0), spin);
    _qq.multiply(_q2);
    return new THREE.Matrix4().compose(pt.p, _qq, V(s, sy, s));
  }
  const ground = (x, z, lift = 0) => ({ p: V(x, groundY(x, z) + lift, z), n: V(0, 1, 0) });

  // the cast: foreground bommie, the rock by the boat, the pinnacle, a wall on the right, the arch, the far reef
  const rkFront = rock(-1.0, 3.5, 1.25, 0.8, 1.05, 1.3, { sink: 0.3 });
  const rkFrontR = rock(1.75, 2.6, 0.7, 0.42, 0.6, 2.9, { sink: 0.3, detail: 8 });
  const rkBoat = rock(2.45, -0.3, 1.25, 1.25, 1.1, 4.2, { sink: 0.22 });
  const rkLeft = rock(-2.6, 0.7, 1.0, 0.9, 0.9, 5.6, { sink: 0.3 });
  const rkPin0 = rock(-3.0, -2.4, 1.7, 2.4, 1.6, 7.7, { sink: 0.2, detail: 13 });
  const rkPin1 = rock(-2.8, -2.5, 1.05, 1.9, 1.0, 8.4, { y: groundY(-2.8, -2.5) + 2.5, detail: 11 });
  const rkWall = rock(4.0, -4.6, 1.5, 2.6, 1.9, 9.9, { sink: 0.2 });
  const rkMidL = rock(-0.9, -4.6, 1.5, 0.9, 1.2, 11.2, { sink: 0.25 });
  const rkMidR = rock(1.6, -5.6, 1.2, 1.2, 1.1, 12.7, { sink: 0.25 });
  // the arch: two legs and a lintel, far enough to be a blue silhouette
  const gA = groundY(0, -10.5);
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI,
      k = Math.sin(a);
    rock(-0.3 + 3.9 * Math.cos(a), -10.6 + 0.5 * Math.sin(i * 2.1), 1.35 - 0.3 * k, 1.5 - 0.5 * k, 1.5 - 0.3 * k, 14.1 + i * 1.3, { y: gA + 0.2 + 3.5 * Math.pow(k, 0.8), far: true, detail: 6, rough: 0.8 });
  }
  rock(-6.6, -8.0, 2.2, 2.6, 2.0, 17.5, { sink: 0.2, detail: 8 });
  rock(6.9, -8.8, 2.0, 3.4, 2.1, 18.8, { sink: 0.2, detail: 8 });
  for (let i = 0; i < 22; i++) {
    const a = -Math.PI * 0.5 + (hash01(i + 60) - 0.5) * 2.9,
      d = 15 + hash01(i + 90) * 22;
    const x = Math.cos(a) * d * 1.1,
      z = Math.sin(a) * d - 2;
    if (z > 2) continue;
    rock(x, z, R(1.6, 4.2), R(1.4, 4.6), R(1.6, 3.6), 20 + i * 1.37, { far: true, sink: 0.2 });
  }
  // rubble on the sand round the rocks
  for (let i = 0; i < 90; i++) {
    const r0 = out.rocks[Math.floor(rnd() * 9)],
      a = rnd() * TAU,
      d = 1.0 + rnd() * 0.9;
    const x = r0.c.x + Math.cos(a) * r0.s.x * d,
      z = r0.c.z + Math.sin(a) * r0.s.z * d,
      s = R(0.03, 0.11);
    const seed = i * 3.1;
    bags.rock.add(
      lump(1, (v) => 0.8 + 0.4 * n3(v.x * 2 + seed, v.y * 2, v.z * 2)),
      M(x, groundY(x, z) + s * 0.25, z, rnd() * 6, s * R(0.8, 1.5), rnd(), rnd(), s * R(0.5, 0.9), s),
      _a.copy(i % 4 === 0 ? C(0xcbb89a) : ROCK_A).multiplyScalar(R(0.7, 1.15)),
    );
  }

  // ---------------------------------------------------------------- hard corals
  const tmpA = new THREE.Vector3(),
    tmpB = new THREE.Vector3();
  function staghorn(m4, o) {
    const { h = 0.5, base = 0xb9783a, tip = 0xf2d9a0, glow = 0x30a0ff, levels = 4, spread = 0.75, r0 = 0.03, fat = 1 } = o;
    const cb = C(base),
      ct = C(tip),
      cg = C(glow);
    const grow = (p, d, len, r, lvl) => {
      const bend = V(R(-1, 1), R(0.1, 0.9), R(-1, 1)).multiplyScalar(0.28);
      const d2 = d.clone().add(bend).normalize();
      const mid = p.clone().addScaledVector(d, len * 0.5);
      const end = mid.clone().addScaledVector(d2, len * 0.5);
      const last = lvl >= levels;
      bags.coral.add(tube([p, mid, end], [r, r * 0.86, r * (last ? 0.6 : 0.7)], lvl < 2 ? 6 : lvl >= levels - 1 ? 4 : 5, last), m4, (q, o2) => {
        const k = smooth(h * 0.35, h * 1.0, q.y);
        o2.c.copy(cb).lerp(ct, k);
        o2.g.copy(cg).multiplyScalar(k * k * 0.9);
      });
      if (last) return;
      const n = lvl === 0 ? 4 : rnd() < 0.45 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rnd() * 2;
        tmpA.set(Math.cos(a), 0, Math.sin(a));
        const nd = d2.clone().addScaledVector(tmpA, spread * R(0.6, 1.1));
        nd.y += 0.35;
        nd.normalize();
        grow(end.clone().addScaledVector(d2, -r * 0.5), nd, len * R(0.68, 0.86), r * 0.7 * fat, lvl + 1);
      }
    };
    grow(V(0, -0.03, 0), V(R(-0.15, 0.15), 1, R(-0.15, 0.15)).normalize(), h * 0.3, r0, 0);
  }
  function table(m4, o) {
    const { r = 0.5, h = 0.3, col = 0x8a6a4a, rim = 0xe8d8b0, glow = 0x40ffb0, seed = 1 } = o;
    const cc = C(col),
      cr = C(rim),
      cg = C(glow);
    const rimR = (a) => r * (1 + 0.1 * Math.sin(a * 3 + seed) + 0.07 * Math.sin(a * 7 + seed * 2.3));
    const top = (u, v, p) => {
      const a = u * TAU,
        rr = rimR(a) * v;
      p.set(Math.cos(a) * rr, h + 0.1 * r * v * v + 0.018 * n3(Math.cos(a) * rr * 28 + seed, seed, Math.sin(a) * rr * 28), Math.sin(a) * rr);
    };
    const paint = (q, o2) => {
      const k = smooth(0.55, 1.0, Math.hypot(q.x, q.z) / r);
      o2.c.copy(cc).lerp(cr, k * k);
      o2.c.multiplyScalar(0.8 + 0.4 * n3(q.x * 40, q.y * 40, q.z * 40));
      o2.g.copy(cg).multiplyScalar(k * k * 0.7);
    };
    bags.coral.add(surf(26, 7, top, true), m4, paint);
    bags.coral.add(
      surf(
        26,
        4,
        (u, v, p) => {
          const a = u * TAU,
            rr = rimR(a) * (0.12 + 0.88 * v);
          p.set(Math.cos(a) * rr, h + 0.1 * r * v * v - 0.02 - (1 - v) * (1 - v) * 0.3 * r, Math.sin(a) * rr);
        },
      ),
      m4,
      _a.copy(cc).multiplyScalar(0.4),
    );
    bags.coral.add(tube([V(0, -0.05, 0), V(0.01, h * 0.5, 0), V(0, h - 0.04, 0)], [r * 0.42, r * 0.26, r * 0.34], 7, false), m4, _a.copy(cc).multiplyScalar(0.5));
  }
  function brain(m4, o) {
    const { col = 0x9a8f4a, seed = 1 } = o;
    bags.brain.add(
      lump(7, (v) => (v.y < -0.2 ? 0.8 : 1) * (0.92 + 0.14 * fbm3(v.x * 1.5 + seed, v.y * 1.5, v.z * 1.5, 2))),
      m4,
      (q, o2) => o2.c.set(col).multiplyScalar(0.75 + 0.35 * smooth(-0.3, 0.9, q.y)),
    );
  }
  function pillars(m4, o) {
    const { n = 7, h = 0.4, col = 0xb7a6c8, tip = 0xf0e4ff, glow = 0xa060ff } = o;
    const cc = C(col),
      ct = C(tip),
      cg = C(glow);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU,
        d = Math.sqrt(rnd()) * h * 0.4,
        hh = h * R(0.45, 1) * (1 - d / h),
        r = h * R(0.07, 0.11);
      const lx = Math.cos(a) * d,
        lz = Math.sin(a) * d;
      bags.coral.add(
        tube([V(lx, -0.04, lz), V(lx * 1.15, hh * 0.5, lz * 1.15), V(lx * 1.3 + R(-0.03, 0.03), hh, lz * 1.3)], [r, r * 1.08, r * 0.82], 6),
        m4,
        (q, o2) => {
          const k = smooth(0, h, q.y);
          o2.c.copy(cc).lerp(ct, k).multiplyScalar(0.85 + 0.3 * n3(q.x * 60, q.y * 60, q.z * 60));
          o2.g.copy(cg).multiplyScalar(k * 0.6);
        },
      );
    }
  }
  function sponge(m4, o) {
    const { n = 4, h = 0.45, col = 0xe2b21e, glow = 0xffc020 } = o;
    const cc = C(col),
      cg = C(glow);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd(),
        d = i === 0 ? 0 : h * R(0.16, 0.26),
        hh = h * (i === 0 ? 1 : R(0.45, 0.85)),
        r = hh * R(0.13, 0.17);
      const lx = Math.cos(a) * d,
        lz = Math.sin(a) * d,
        ox = Math.cos(a) * hh * 0.18,
        oz = Math.sin(a) * hh * 0.18;
      const pts = [];
      for (let k = 0; k <= 5; k++) pts.push(V(lx + ox * (k / 5) * (k / 5), -0.04 + (hh + 0.04) * (k / 5), lz + oz * (k / 5) * (k / 5)));
      bags.coral.add(
        tube(pts, (u) => r * (0.55 + 0.5 * Math.sin(Math.PI * (0.12 + 0.7 * u))), 8, false),
        m4,
        (q, o2, u) => {
          o2.c.copy(cc).multiplyScalar(0.6 + 0.5 * u + 0.2 * n3(q.x * 50, q.y * 50, q.z * 50));
          o2.g.copy(cg).multiplyScalar(u * u * 0.35);
        },
      );
      const top = pts[5];
      const disc = new THREE.CircleGeometry(r * 0.86, 8);
      disc.rotateX(-Math.PI / 2);
      disc.translate(top.x - ox * 0.06, top.y - hh * 0.07, top.z - oz * 0.06);
      bags.coral.add(disc, m4, 0x1a0f05);
    }
  }
  function plate(m4, o) {
    const { r = 0.35, col = 0xa5562c, rim = 0xf0c890, glow = 0xff8040, seed = 1 } = o;
    const cc = C(col),
      cr = C(rim),
      cg = C(glow);
    const f = (sgn) => (u, v, p) => {
      const a = (u - 0.5) * Math.PI * 1.15,
        rr = r * v * (1 + 0.12 * Math.sin(u * 17 + seed));
      p.set(Math.sin(a) * rr, 0.06 * r * Math.sin(u * 9 + seed) * v + 0.12 * r * v * v - (sgn < 0 ? 0.025 * (1 - v * v) + 0.004 : 0), Math.cos(a) * rr);
    };
    bags.coral.add(surf(14, 5, f(1)), m4, (q, o2) => {
      const k = smooth(0.5, 1, Math.hypot(q.x, q.z) / r);
      o2.c.copy(cc).lerp(cr, k * k);
      o2.g.copy(cg).multiplyScalar(k * k * 0.5);
    });
    bags.coral.add(surf(14, 3, f(-1), true), m4, _a.copy(cc).multiplyScalar(0.5));
  }
  function urchin(x, y, z, s) {
    bags.coral.add(new THREE.IcosahedronGeometry(0.35, 1), M(x, y, z, 0, s), 0x120c16);
    for (let i = 0; i < 34; i++) {
      const a = rnd() * TAU,
        e = Math.asin(R(-0.15, 1));
      const g = new THREE.ConeGeometry(0.035, 1, 3, 1, true);
      g.translate(0, 0.5, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)));
      bags.coral.add(g, new THREE.Matrix4().compose(V(x, y, z), q, V(s, s * R(0.8, 1.25), s)), 0x1a1220, 0x100018);
    }
  }
  function starfish(x, z, s, col, spin, pt) {
    const cc = C(col);
    const g = surf(40, 5, (u, v, p) => {
      const a = u * TAU,
        arm = Math.pow(Math.abs(Math.cos(a * 2.5)), 1.5),
        rr = (0.26 + 0.74 * arm) * v;
      p.set(Math.cos(a) * rr, 0.2 * Math.pow(1 - v, 0.6) * (0.5 + 0.5 * arm) + 0.01, Math.sin(a) * rr);
    }, true);
    const m = pt ? plant(pt, s, 1, spin) : M(x, groundY(x, z) + 0.004, z, spin, s);
    bags.coral.add(g, m, (q, o2) => {
      const d = Math.hypot(q.x, q.z);
      o2.c.copy(cc).multiplyScalar(0.7 + 0.5 * q.y * 5 + (n3(q.x * 30, 0, q.z * 30) > 0.62 ? 0.35 : 0));
      o2.g.copy(cc).multiplyScalar(0.12 * (1 - d));
    });
  }
  function clam(x, z, s, spin) {
    const m4 = M(x, groundY(x, z) - 0.05 * s, z, spin, s);
    const shell = (sgn) => (u, v, p) => {
      const th = (u - 0.5) * 2.5,
        ph = v * 2.45;
      const ridge = 1 + 0.13 * Math.cos(u * 5 * TAU) * v;
      const len = 0.3 + 0.7 * Math.sin(Math.min(ph, 1.57));
      p.set(Math.sin(th) * 0.62 * len * ridge, 0.3 * (1 - Math.cos(ph)) * ridge + 0.02 * v * v * Math.cos(u * 5 * TAU), sgn * 0.36 * Math.sin(ph) * ridge * Math.cos(th * 0.55));
    };
    const shellCol = (q, o2) => {
      o2.c.set(0x8f8672).multiplyScalar(0.5 + 0.6 * n3(q.x * 9, q.y * 14, q.z * 9));
      o2.c.lerp(_b.set(0x55683a), smooth(0.45, 0.0, q.y) * 0.7);
    };
    bags.coral.add(surf(30, 9, shell(1), true), m4, shellCol);
    bags.coral.add(surf(30, 9, shell(-1)), m4, shellCol);
    // the mantle: a ruffled lip of electric blue between the valves
    bags.coral.add(
      lump(7, (v) => 1 + 0.12 * Math.sin(Math.atan2(v.z, v.x) * 9) * (1 - Math.abs(v.y))),
      new THREE.Matrix4().multiplyMatrices(m4, M(0, 0.5, 0, 0, 0.5, 0, 0, 0.12, 0.2)),
      (q, o2) => {
        const edge = smooth(0.55, 1, Math.hypot(q.x, q.z));
        const spot = n3(q.x * 9, q.y * 3, q.z * 9) > 0.58 ? 1 : 0;
        o2.c.set(0x1a3fb8).lerp(_b.set(0x24d8c8), edge).lerp(_b.set(0x0a0a30), spot * 0.7);
        o2.g.set(0x1060ff).lerp(_b.set(0x20ffd0), edge).multiplyScalar(0.9 * (1 - spot * 0.8));
      },
    );
  }

  // --- planting. Palette: warm staghorns with cold tips, lavender pillars, yellow and violet sponges
  const PAL = [
    { base: 0xc27a36, tip: 0xffe1a8, glow: 0x2a8cff },
    { base: 0x9c4d7c, tip: 0xf3b6da, glow: 0xff3fb0 },
    { base: 0x3f6f9c, tip: 0xa8dcff, glow: 0x2fd0ff },
    { base: 0xa9a13c, tip: 0xf4f0a8, glow: 0x7dff5a },
    { base: 0xb5482e, tip: 0xffb48a, glow: 0xff6a2a },
  ];
  const stag = (r, az, el, h, pi, o = {}) => staghorn(plant(on(r, az, el, -0.02), 1, 0.45, rnd() * 6), Object.assign({ h }, PAL[pi], o));
  // foreground bommie (camera looks at its +z face from above)
  brain(plant(on(rkFront, 1.15, 0.55, -0.08), 0.42, 0.5, 0, 0.32), { col: 0xc49a52, seed: 1 });
  brain(plant(on(rkFront, 2.6, 0.5, -0.06), 0.27, 0.5, 0, 0.21), { col: 0xa67c52, seed: 5 });
  stag(rkFront, 1.9, 1.05, 0.5, 0, { levels: 4 });
  stag(rkFront, 0.3, 0.75, 0.36, 2);
  pillars(plant(on(rkFront, -0.5, 0.9, -0.02), 1, 0.3), { n: 8, h: 0.36 });
  sponge(plant(on(rkFront, 3.3, 0.8, -0.02), 1, 0.3), { n: 4, h: 0.42, col: 0xe8b520 });
  plate(plant(on(rkFront, 0.9, 0.12, -0.02), 1, 0.2, 2.2), { r: 0.3, seed: 2 });
  plate(plant(on(rkFront, 2.1, 0.1, -0.02), 1, 0.2, 3.3), { r: 0.24, seed: 4, col: 0x8a4a6a, rim: 0xf0b0d0, glow: 0xff50c0 });
  out.anemones.push({ pt: on(rkFront, 1.45, 1.25, -0.02), r: 0.2, col: 0xf0d8c0, tipc: 0xff86c8, n: 90, clown: true });
  // small rock front right
  stag(rkFrontR, 1.2, 0.9, 0.34, 1);
  brain(plant(on(rkFrontR, 2.9, 0.6, -0.05), 0.24, 0.5, 0, 0.19), { col: 0xb8a060, seed: 9 });
  out.anemones.push({ pt: on(rkFrontR, 0.2, 0.9, -0.02), r: 0.13, col: 0xcfe8b0, tipc: 0x9dff8a, n: 60 });
  // rock by the boat
  table(plant(on(rkBoat, 2.2, 0.95, -0.02), 1, 0.25, 1), { r: 0.62, h: 0.3, seed: 3 });
  table(plant(on(rkBoat, 0.6, 0.6, -0.02), 1, 0.3, 2), { r: 0.42, h: 0.22, seed: 7, col: 0x6e7a52, rim: 0xd8f0b0 });
  stag(rkBoat, 3.4, 0.5, 0.5, 4);
  stag(rkBoat, 1.4, 1.3, 0.42, 0);
  sponge(plant(on(rkBoat, 2.9, 0.15, -0.02), 1, 0.5), { n: 5, h: 0.5, col: 0x8a52c8, glow: 0xa040ff });
  pillars(plant(on(rkBoat, 4.2, 0.8, -0.02), 1, 0.3), { n: 7, h: 0.4, col: 0x9fc0a0, tip: 0xe8ffe0, glow: 0x50ff90 });
  plate(plant(on(rkBoat, 1.9, 0.1, -0.02), 1, 0.15, 2.6), { r: 0.36, seed: 6 });
  out.fans = [];
  const fan = (r, az, el, s, col, spin) => out.fans.push({ pt: on(r, az, el, -0.03), s, col, spin });
  fan(rkBoat, 2.6, 0.75, 0.85, 0xc03a6a, 0.3);
  // left rock
  stag(rkLeft, 1.0, 0.9, 0.55, 2, { levels: 4 });
  stag(rkLeft, 2.4, 1.0, 0.4, 3);
  brain(plant(on(rkLeft, 0.2, 0.75, -0.07), 0.36, 0.5, 0, 0.27), { col: 0xb08a4a, seed: 13 });
  sponge(plant(on(rkLeft, 1.7, 0.3, -0.02), 1, 0.4), { n: 3, h: 0.36, col: 0xd9722a, glow: 0xff7020 });
  out.anemones.push({ pt: on(rkLeft, 1.2, 1.3, -0.02), r: 0.16, col: 0xd8c8f0, tipc: 0xb48cff, n: 70 });
  // the pinnacle: plates up its flank, fans standing off it, a crown of staghorn
  for (let i = 0; i < 9; i++) {
    const rk = i < 5 ? rkPin0 : rkPin1;
    plate(plant(on(rk, 0.5 + rnd() * 1.6, -0.2 + rnd() * 0.9, -0.03), 1, 0.12, R(1.2, 2.2)), {
      r: R(0.3, 0.55),
      seed: i * 3,
      col: i % 3 ? 0xa5562c : 0x7a5a8a,
      rim: i % 3 ? 0xf0c890 : 0xe0c0ff,
      glow: i % 3 ? 0xff8040 : 0xb060ff,
    });
  }
  fan(rkPin0, 1.0, 0.55, 1.25, 0xd8483a, 0.5);
  fan(rkPin0, 0.35, 0.2, 0.95, 0xb040a0, 0.2);
  fan(rkPin1, 0.9, 0.35, 1.15, 0xe07a2a, 0.7);
  fan(rkPin1, 1.6, 0.9, 0.8, 0xc03a6a, 1.1);
  stag(rkPin1, 1.2, 1.35, 0.6, 1, { levels: 4 });
  stag(rkPin0, 1.9, 0.8, 0.5, 0);
  table(plant(on(rkPin0, 0.8, 0.95, -0.02), 1, 0.2, 0), { r: 0.6, h: 0.25, seed: 11 });
  pillars(plant(on(rkPin0, 1.4, 0.3, -0.02), 1, 0.6), { n: 6, h: 0.45 });
  out.homes.push({ c: on(rkPin1, 1.2, 1.35, 0.75).p, r: 0.9, n: 46, kind: 'anthias' });
  useFar(true);
  // wall on the right
  table(plant(on(rkWall, 2.6, 0.5, -0.02), 1, 0.3, 0), { r: 0.75, h: 0.3, seed: 21 });
  table(plant(on(rkWall, 2.2, 0.95, -0.02), 1, 0.25, 0), { r: 0.6, h: 0.3, seed: 23, col: 0x6e7a52, rim: 0xd8f0b0 });
  table(plant(on(rkWall, 3.2, 0.15, -0.02), 1, 0.3, 0), { r: 0.55, h: 0.25, seed: 27 });
  fan(rkWall, 2.9, 0.75, 1.2, 0xe07a2a, 0.9);
  fan(rkWall, 2.3, 0.2, 1.0, 0xd8483a, 0.6);
  stag(rkWall, 2.0, 1.3, 0.65, 2, { levels: 3 });
  // middle distance
  stag(rkMidL, 1.2, 1.0, 0.7, 0, { levels: 3 });
  stag(rkMidL, 2.5, 0.8, 0.55, 4);
  table(plant(on(rkMidL, 0.6, 0.9, -0.02), 1, 0.25, 0), { r: 0.6, h: 0.28, seed: 31 });
  brain(plant(on(rkMidL, 1.9, 0.5, -0.08), 0.5, 0.5, 0, 0.36), { col: 0xb09058, seed: 17 });
  fan(rkMidL, 1.6, 1.2, 1.0, 0xb040a0, 0.2);
  stag(rkMidR, 1.5, 1.1, 0.7, 1, { levels: 3 });
  table(plant(on(rkMidR, 2.4, 0.8, -0.02), 1, 0.25, 0), { r: 0.7, h: 0.3, seed: 37 });
  pillars(plant(on(rkMidR, 0.8, 0.9, -0.02), 1, 0.3), { n: 9, h: 0.6 });
  fan(rkMidR, 2.0, 0.4, 1.1, 0xd8483a, 0.4);
  out.homes.push({ c: on(rkMidR, 1.5, 1.1, 0.8).p, r: 0.8, n: 26, kind: 'damsel' });
  useFar(false);
  // loose things on the sand
  clam(1.15, 2.75, 0.4, 0.9);
  clam(-2.2, -0.7, 0.4, 2.1);
  starfish(0.25, 4.05, 0.13, 0xe2572a, 0.4);
  starfish(1.35, 1.5, 0.11, 0x3a62c8, 1.9);
  starfish(0, 0, 0.1, 0xd83a5a, 1.1, on(rkFront, 0.75, 0.95, 0.005));
  urchin(-0.15, groundY(-0.15, 2.55) + 0.06, 2.55, 0.17);
  urchin(1.95, groundY(1.95, 1.7) + 0.05, 1.7, 0.14);
  {
    const u = on(rkLeft, 0.7, 0.25, 0.04);
    urchin(u.p.x, u.p.y, u.p.z, 0.15);
  }
  // small staghorn thickets straight on the sand, to break the bare patches
  [
    [1.2, 0.9, 0.3, 3],
    [-1.6, 1.4, 0.34, 4],
    [3.0, -2.2, 0.5, 0],
    [-0.6, -2.6, 0.45, 2],
    [0.4, -7.0, 0.7, 1],
    [-2.0, -6.5, 0.7, 3],
    [2.9, 1.0, 0.3, 1],
  ].forEach(([x, z, h, pi]) => {
    useFar(z < -2);
    staghorn(plant(ground(x, z, -0.02), 1, 0, rnd() * 6), Object.assign({ h, levels: 3 }, PAL[pi]));
  });
  useFar(false);

  {
    const dome = [0xd9a441, 0xc2577a, 0x7fb069, 0x9a7bd0, 0xe07a3a, 0x5fa8c8, 0xd8c26a];
    const glowc = [0xffb020, 0xff40a0, 0x60ff60, 0xa060ff, 0xff7020, 0x30c0ff, 0xd0ff40];
    out.rocks.slice(0, 9).forEach((r0, ri) => {
      useFar(ri >= 6);
      const cnt = Math.round(10 + r0.s.x * r0.s.y * 7);
      for (let i = 0; i < cnt; i++) {
        const az = rnd() * TAU,
          el = Math.asin(R(0.05, 0.98)),
          pt = on(r0, az, el, -0.02),
          ci = Math.floor(rnd() * dome.length),
          s = R(0.07, 0.19);
        const seed = ri * 31 + i;
        if (rnd() < 0.84) {
          const cc = C(dome[ci]),
            cg = C(glowc[ci]);
          bags.coral.add(
            lump(2, (v) => (v.y < -0.1 ? 0.7 : 1) * (0.72 + 0.5 * n3(v.x * 2.6 + seed, v.y * 2.6, v.z * 2.6) + 0.12 * n3(v.x * 7 + seed, v.y * 7, v.z * 7))),
            plant(pt, s, 0.8, rnd() * 6, s * R(0.55, 0.9)),
            (q, o2) => {
              const k = n3(q.x * 9 + seed, q.y * 9, q.z * 9);
              o2.c.copy(cc).multiplyScalar(0.6 + 0.6 * k + 0.25 * q.y);
              o2.g.copy(cg).multiplyScalar(0.25 * smooth(0.45, 0.7, k));
            },
          );
        } else staghorn(plant(pt, 1, 0.6, rnd() * 6), Object.assign({ h: R(0.18, 0.32), levels: 2, r0: 0.022, spread: 1.0 }, PAL[ci % 5]));
      }
    });
    useFar(false);
  }
  const rockMat = lam({ glow: 'attr', detail: 0.8, enc: 0.85, bump: 0.09 });
  bags.rock.build(scene, rockMat);
  const farMesh = bags.far.build(scene, rockMat, { cast: false });
  farMesh.userData.noAO = true;
  const coralMat = lam({ glow: 'attr', detail: 0.6, bump: 0.035 }, { side: THREE.DoubleSide });
  nearCoral.build(scene, coralMat);
  farCoral.build(scene, coralMat, { cast: false }).userData.noAO = true;
  bags.brain.build(scene, lam({ brain: true, bump: 0.012 }));

  // ---------------------------------------------------------------- sea grass
  {
    const blade = new Bag();
    for (let b = 0; b < 4; b++) {
      const a = b * 1.7 + 0.4,
        lean = 0.12 + 0.2 * (b % 3),
        hgt = 1 - 0.22 * b,
        wd = 0.07 + 0.02 * (b % 2);
      blade.add(
        surf(1, 3, (u, v, p) => {
          const out2 = lean * v * v * hgt + 0.02 * b;
          const w = (u - 0.5) * wd * (1 - v * v * 0.85);
          p.set(Math.cos(a) * out2 - Math.sin(a) * w, v * hgt, Math.sin(a) * out2 + Math.cos(a) * w);
        }),
        null,
        (q, o2) => {
          o2.c.setRGB(0.38, 0.62, 0.2).lerp(_b.setRGB(0.75, 0.85, 0.3), q.y * q.y).multiplyScalar(0.3 + 0.8 * q.y);
          o2.g.setRGB(0.1, 0.6, 0.25).multiplyScalar(0.1 * q.y);
        },
      );
    }
    const g = blade.geometry();
    const mat = reefPatch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), U, { sway: [0.55, 1.6, 1.8], glow: 'attr', trans: 0.35 });
    const beds = [
      [1.9, 3.5, 1.2, 560],
      [-2.9, 2.6, 1.0, 260],
      [0.4, 1.3, 0.8, 300],
      [3.4, 1.8, 1.2, 300],
      [-1.3, -1.3, 1.1, 320],
      [3.0, -2.8, 1.5, 300],
      [-4.5, -0.5, 1.5, 200],
      [0.5, -3.6, 1.3, 240],
      [0.4, 4.7, 0.9, 300],
    ];
    const list = [];
    let k = 0;
    beds.forEach(([bx, bz, br, n]) => {
      for (let i = 0; i < n; i++, k++) {
        const a = rnd() * TAU,
          d = Math.pow(rnd(), 0.7) * br,
          x = bx + Math.cos(a) * d * 1.3,
          z = bz + Math.sin(a) * d,
          h = R(0.13, 0.3) * (1.15 - 0.5 * (d / br)),
          ry = rnd() * TAU,
          tone = R(0.75, 1.25);
        if (hash01(k) >= Q.instances) continue;
        if (out.rocks.some((r) => Math.hypot((x - r.c.x) / r.s.x, (z - r.c.z) / r.s.z) < 0.8)) continue;
        if (Math.hypot(x - 0.6, (z + 1.1) * 1.4) < 1.2) continue; // the boat lies here
        list.push([x, z, h, ry, tone]);
      }
    });
    const im = new THREE.InstancedMesh(g, mat, list.length);
    const col = new THREE.Color();
    list.forEach(([x, z, h, ry, tone], i) => {
      im.setMatrixAt(i, M(x, groundY(x, z) - 0.01, z, ry, h * 0.9, R(-0.15, 0.15), 0, h, h * 0.9));
      im.setColorAt(i, col.setRGB(tone, tone * R(0.9, 1.1), tone * R(0.7, 1.1)));
    });
    im.receiveShadow = true;
    im.userData.noAO = true;
    im.userData.dyn = true;
    im.frustumCulled = false;
    scene.add(im);
  }

  // ---------------------------------------------------------------- anemones: a column in the coral bag, tentacles that sway
  {
    const tent = new Bag();
    const pts = [];
    for (let i = 0; i <= 6; i++) pts.push(V(0, i / 6, 0));
    tent.add(
      tube(pts, (u) => 0.055 * (1 - 0.45 * u) + (u > 0.8 ? 0.02 * Math.sin((u - 0.8) * 5 * Math.PI * 0.5) : 0), 5),
      null,
      (q, o2) => {
        o2.c.setScalar(0.45 + 0.75 * q.y);
        o2.g.setScalar(0);
      },
    );
    const g = tent.geometry();
    const mat = reefPatch(new THREE.MeshLambertMaterial({ vertexColors: true }), U, { sway: [0.5, 3.2, 1.5], glow: 'tip' });
    const list = [];
    let k = 0;
    const colB = new Bag();
    out.anemones.forEach((a) => {
      const base = plant(a.pt, 1, 0.6);
      colB.add(
        tube([V(0, -0.05, 0), V(0, a.r * 0.5, 0), V(0, a.r * 0.75, 0)], [a.r * 0.7, a.r * 0.62, a.r * 0.95], 10, true),
        base,
        (q, o2) => o2.c.set(0x7a3028).multiplyScalar(0.6 + q.y * 2),
      );
      const ca = C(a.col),
        ct = C(a.tipc);
      a.top = V(0, a.r * 0.75, 0).applyMatrix4(base);
      for (let i = 0; i < a.n; i++, k++) {
        const an = rnd() * TAU,
          d = Math.sqrt(rnd()),
          len = a.r * R(0.9, 1.5) * (1.1 - 0.35 * d);
        if (hash01(k + 7000) >= Q.instances) continue;
        const local = M(Math.cos(an) * d * a.r * 0.85, a.r * 0.72, Math.sin(an) * d * a.r * 0.85, -an + Math.PI / 2, a.r * R(0.8, 1.15), d * 0.95, 0, len, a.r);
        list.push([new THREE.Matrix4().multiplyMatrices(base, local), _a.copy(ca).lerp(ct, rnd() * 0.5).clone()]);
      }
    });
    // garden eels: the same swaying stalk, standing out of the open sand beyond the grass
    const ernd = makeRnd(909);
    for (let i = 0; i < 11; i++) {
      const x = 1.0 + ernd() * 1.5,
        z = -0.1 + ernd() * 1.5,
        hgt = 0.2 + ernd() * 0.22;
      list.push([M(x, groundY(x, z) - 0.02, z, ernd() * 6, 0.22, 0.25 * (ernd() - 0.5), 0, hgt, 0.22), new THREE.Color(i % 3 ? 0xd9cfae : 0x9a8f72)]);
    }
    const im = new THREE.InstancedMesh(g, mat, list.length);
    list.forEach(([m, c], i) => {
      im.setMatrixAt(i, m);
      im.setColorAt(i, c);
    });
    im.receiveShadow = true;
    im.userData.noAO = true;
    im.userData.dyn = true;
    im.frustumCulled = false;
    scene.add(im);
    colB.build(scene, lam({ detail: 0.3 }), { cast: false });
  }

  // ---------------------------------------------------------------- sea fans
  {
    const fb = new Bag();
    const frnd = makeRnd(771);
    let top = 0;
    const segs = [];
    const grow = (x, y, ang, len, r, lvl) => {
      const x2 = x + Math.sin(ang) * len,
        y2 = y + Math.cos(ang) * len;
      top = Math.max(top, y2);
      segs.push([x, y, x2, y2, r, lvl]);
      if (lvl >= 5 || len < 0.03) return;
      const n = lvl < 2 ? 3 : frnd() < 0.3 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const sp = n === 3 ? (i - 1) * 0.55 : (i - 0.5) * 0.8;
        grow(x2, y2, ang * 0.75 + sp + (frnd() - 0.5) * 0.3, len * (0.7 + frnd() * 0.18), r * 0.74, lvl + 1);
      }
    };
    grow(0, 0, 0, 0.24, 0.024, 0);
    segs.forEach(([x, y, x2, y2, r, lvl]) => {
      const zb = (hash01(lvl * 31 + Math.floor(x * 999)) - 0.5) * 0.03;
      fb.add(tube([V(x / top, y / top, zb), V(x2 / top, y2 / top, zb)], [r / top, (r * 0.78) / top], 3, lvl >= 5), null, (q, o2) => {
        o2.c.setScalar(0.5 + 0.6 * q.y);
        o2.g.setScalar(0);
      });
    });
    const g = fb.geometry();
    const mat = reefPatch(new THREE.MeshLambertMaterial({ vertexColors: true }), U, { sway: [0.16, 0.6, 1.4], glow: 'tip' });
    const im = new THREE.InstancedMesh(g, mat, out.fans.length);
    out.fans.forEach((f, i) => {
      // face the camera side (+z) roughly, so the lattice reads as a lattice
      im.setMatrixAt(i, plant(f.pt, f.s, 0.5, f.spin - 0.4));
      im.setColorAt(i, C(f.col));
    });
    im.receiveShadow = true;
    im.userData.noAO = true;
    im.userData.dyn = true;
    im.frustumCulled = false;
    scene.add(im);
  }

  out.on = on;
  out.plant = plant;
  void lerp;
  void clamp;
  void SURF;
  return out;
}
