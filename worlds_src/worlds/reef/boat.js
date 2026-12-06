// Reef: the sunken rowboat and what went down with it. A clinker hull half in the sand with drifted sand
// inside, ribs, thwarts, oars, a rope coil and a bucket; an anchor and its chain, a crate, a bottle; the
// mooring line still running up to its buoy; and the hurricane lantern on an iron crook at the bow, still lit.
import * as THREE from 'three';
import { softDot, lerp, smooth, makeRnd } from '../../kit.js';
import { Bag, M, V, TAU, SURF, groundY, n3, fbm3, lump, tube, surf, reefPatch } from './shared.js';

export function buildBoat(S) {
  const { scene, U } = S;
  const rnd = makeRnd(2203);
  const R = (a, b) => a + (b - a) * rnd();
  const bag = new Bag();
  const out = {};
  const _c = new THREE.Color();

  const L = 2.8,
    B = 0.6,
    D = 0.42;
  const BX = 0.55,
    BZ = -1.2;
  const BM = M(BX, groundY(BX, BZ) + 0.17, BZ, -2.36, 1, -0.36, 0.07);
  const W = (x, y, z) => V(x, y, z).applyMatrix4(BM);
  const bw = (u) => B * Math.pow(1 - Math.pow(u, 3.0), 0.9) * (0.84 + 0.16 * smooth(0, 0.35, u)) + 0.012;
  const topY = (u) => 0.08 + 0.24 * Math.pow(u, 2.4) + 0.05 * (1 - u) * (1 - u);
  const keelY = (u) => -D * (1 - 0.6 * Math.pow(u, 4));
  const hull = (inset, clinker) => (u, v, p) => {
    const a = (v - 0.5) * Math.PI,
      s = Math.sin(a),
      c = Math.cos(a);
    const st = Math.abs(v - 0.5) * 12,
      lap = clinker ? 0.014 * (1 - (st - Math.floor(st + 1e-4))) : 0;
    const w = Math.max(bw(u) - inset + lap * Math.abs(s), 0.004);
    p.set((u - 0.5) * L, lerp(topY(u), keelY(u) + inset - lap * c, Math.pow(c, 1.25)), w * Math.sign(s) * Math.pow(Math.abs(s), 0.72));
  };
  const WOOD = new THREE.Color(0x6a5238),
    WHITE = new THREE.Color(0xd9d4c2),
    RED = new THREE.Color(0xb23a28),
    ALG = new THREE.Color(0x4f6a3a),
    _t = new THREE.Color();
  // outside: white lapstrake under a red sheer strake, paint going, weed taking the lower planks
  bag.add(surf(24, 36, hull(0, true), true), BM, (q, o, u, n, v) => {
    const st = Math.floor(Math.abs(v - 0.5) * 12 + 1e-4);
    const flake = fbm3(q.x * 5 + st * 3.1, q.y * 9, q.z * 5, 3);
    o.c.copy(st >= 5 ? RED : WHITE).multiplyScalar(0.8 + 0.25 * n3(st * 7.7, q.x * 2, 0));
    o.c.lerp(_t.copy(WOOD).multiplyScalar(0.7 + 0.5 * flake), smooth(0.46, 0.62, flake + (st < 2 ? 0.2 : 0)));
    o.c.lerp(ALG, smooth(4.5, 0.5, st) * 0.65 * smooth(0.3, 0.6, n3(q.x * 3, q.y * 3, q.z * 3) + 0.2));
  });
  // inside: bare grey-brown wood
  bag.add(surf(24, 18, hull(0.028, false)), BM, (q, o) => {
    o.c.copy(WOOD).multiplyScalar(0.55 + 0.5 * fbm3(q.x * 4, q.y * 12, q.z * 12, 2));
    o.c.lerp(ALG, smooth(-0.1, -0.35, q.y) * 0.5);
  });
  // transom, both windings (it is seen from inside and out)
  const tr = (u, v, p) => {
    hull(0, false)(0, u, p);
    p.z *= 1 - v;
    p.x += 0.01;
  };
  const trP = (q, o) => o.c.copy(WHITE).multiplyScalar(0.7).lerp(_t.copy(WOOD), smooth(0.4, 0.6, fbm3(q.y * 9, q.z * 6, 1, 3)));
  bag.add(surf(18, 1, tr), BM, trP);
  bag.add(surf(18, 1, tr, true), BM, trP);
  // rails, stem, ribs, thwarts
  const railCol = _c.copy(WOOD).multiplyScalar(0.75).clone();
  [0, 1].forEach((v) => {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const p = V();
      hull(0.012, false)(i / 24, v, p);
      p.y += 0.012;
      pts.push(p);
    }
    bag.add(tube(pts, () => 0.024, 5, true), BM, railCol);
  });
  bag.add(tube([V(L / 2 - 0.06, keelY(1) - 0.02, 0), V(L / 2 + 0.005, topY(1) * 0.5, 0), V(L / 2 + 0.02, topY(1) + 0.16, 0)], [0.035, 0.032, 0.028], 5), BM, railCol);
  [0.1, 0.24, 0.38, 0.52, 0.66, 0.8].forEach((u) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const p = V();
      hull(0.036, false)(u, 0.05 + (i / 12) * 0.9, p);
      pts.push(p);
    }
    bag.add(tube(pts, () => 0.016, 4, false), BM, _c.copy(WOOD).multiplyScalar(0.6));
  });
  const thwart = (u, w) => {
    const y = topY(u) - 0.13,
      hw = bw(u) * 0.93;
    const g = new THREE.BoxGeometry(w, 0.028, hw * 2, 1, 1, 4);
    bag.add(g, new THREE.Matrix4().multiplyMatrices(BM, M((u - 0.5) * L, y, 0)), (q, o) => o.c.copy(WOOD).multiplyScalar(0.7 + 0.45 * fbm3(q.x * 3, q.y, q.z * 14, 2)));
    return y + 0.014;
  };
  const y1 = thwart(0.3, 0.24);
  const y2 = thwart(0.6, 0.22);
  // sand has drifted into the low side
  bag.add(
    lump(6, (v) => 1 + 0.15 * n3(v.x * 2, v.y * 2, v.z * 2)),
    new THREE.Matrix4().multiplyMatrices(BM, M(-0.15, -0.3, -0.2, 0, 1, 0.36, 0, 0.13, 0.36)),
    (q, o) => o.c.set(0xd8c69c).multiplyScalar(0.8 + 0.3 * n3(q.x * 9, q.y * 9, q.z * 9)),
  );
  // an oar still shipped over the low gunwale, the other one on the sand
  const oar = (a, b, mat = null) => {
    const d = b.clone().sub(a),
      len = d.length();
    d.normalize();
    const col = (q, o) => o.c.set(0x8a6a42).multiplyScalar(0.7 + 0.4 * n3(q.x * 20, q.y * 20, q.z * 20));
    bag.add(tube([a, a.clone().addScaledVector(d, len * 0.7), b], [0.019, 0.019, 0.017], 5), mat, col);
    const q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), d);
    const m = new THREE.Matrix4().compose(b.clone().addScaledVector(d, 0.24), q, V(1, 1, 1));
    const g = new THREE.BoxGeometry(0.56, 0.018, 0.115, 3, 1, 1);
    bag.add(g, mat ? new THREE.Matrix4().multiplyMatrices(mat, m) : m, col);
  };
  oar(V(-0.75, y1 + 0.03, 0.2), V(0.25, topY(0.6) + 0.04, -bw(0.6) - 0.1), BM);
  {
    const a = V(-1.9, 0, 0.55),
      b = V(-0.75, 0, 1.75);
    a.y = groundY(a.x, a.z) + 0.03;
    b.y = groundY(b.x, b.z) - 0.005;
    oar(a, b);
  }
  // rope coil on the forward thwart, bucket on its side aft
  for (let i = 0; i < 4; i++) {
    const g = new THREE.TorusGeometry(0.1 - i * 0.008, 0.016, 5, 16);
    g.rotateX(Math.PI / 2);
    bag.add(g, new THREE.Matrix4().multiplyMatrices(BM, M((0.6 - 0.5) * L + 0.01 * i, y2 + 0.016 + i * 0.027, 0.12, i * 0.7)), (q, o) =>
      o.c.set(0xb8a47a).multiplyScalar(0.7 + 0.4 * Math.sin(Math.atan2(q.z, q.x) * 24)),
    );
  }
  {
    const pts = [];
    for (let i = 0; i <= 4; i++) pts.push(V(0, (i / 4) * 0.24, 0));
    const bm = new THREE.Matrix4().multiplyMatrices(BM, M(-0.95, -0.2, -0.12, 0.6, 1, 0, 1.25));
    bag.add(tube(pts, (u) => 0.085 + 0.035 * u, 10, false), bm, (q, o) => o.c.set(0x6f7a80).lerp(_t.set(0x8a4a2a), smooth(0.45, 0.6, n3(q.x * 14, q.y * 14, q.z * 14))));
    const d = new THREE.CircleGeometry(0.085, 10);
    d.rotateX(Math.PI / 2);
    bag.add(d, bm, 0x4a5258);
  }

  // ---------------------------------------------------------------- on the sand round it
  // anchor and chain off the bow
  {
    const ax = -1.55,
      az = -0.35,
      ay = groundY(ax, az);
    const am = M(ax, ay + 0.05, az, 0.8, 1, 0, 1.15);
    const iron = (q, o) => o.c.set(0x4a3a30).lerp(_t.set(0x8a4a22), smooth(0.4, 0.65, n3(q.x * 18, q.y * 18, q.z * 18))).multiplyScalar(0.9);
    bag.add(tube([V(0, 0, 0), V(0, 0.3, 0), V(0, 0.62, 0)], [0.024, 0.02, 0.018], 5), am, iron);
    const arms = [];
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * (1.1 + (i / 8) * 0.8);
      arms.push(V(Math.cos(a) * 0.24, 0.24 + Math.sin(a) * 0.24, 0));
    }
    bag.add(tube(arms, () => 0.022, 5), am, iron);
    [arms[0], arms[8]].forEach((p, i) => {
      const g = new THREE.ConeGeometry(0.06, 0.13, 4);
      g.scale(1, 1, 0.35);
      bag.add(g, new THREE.Matrix4().multiplyMatrices(am, M(p.x, p.y + 0.03, 0, 0, 1, 0, i ? -0.5 : 0.5)), iron);
    });
    bag.add(tube([V(0, 0.56, -0.2), V(0, 0.56, 0.2)], [0.016, 0.016], 4), am, iron);
    const ring = new THREE.TorusGeometry(0.05, 0.011, 4, 10);
    bag.add(ring, new THREE.Matrix4().multiplyMatrices(am, M(0, 0.67, 0)), iron);
    // chain: from the ring across the sand to the stem
    const a = V(0, 0.7, 0).applyMatrix4(am),
      b = W(L / 2 - 0.02, topY(1) - 0.05, 0);
    const n = 20;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const p = a.clone().lerp(b, k);
      const gy = groundY(p.x, p.z) + 0.018;
      p.y = Math.max(gy, lerp(a.y, b.y, Math.pow(k, 5)) - 0.25 * Math.sin(k * Math.PI));
      const g = new THREE.TorusGeometry(0.03, 0.009, 4, 8);
      bag.add(g, M(p.x, p.y, p.z, Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2, 1, i % 2 ? Math.PI / 2 : 0.25, 0), iron);
    }
  }
  // crate with its lid ajar, a bottle
  {
    const x = -0.35,
      z = 1.05,
      y = groundY(x, z);
    const cm = M(x, y + 0.07, z, 0.5, 1, 0.12, -0.2);
    const wood = (q, o) => o.c.set(0x7a6040).multiplyScalar(0.6 + 0.5 * fbm3(q.x * 3, q.y * 16, q.z * 3, 2));
    const box = (w, h, d, px, py, pz, rz = 0, p = wood) => bag.add(new THREE.BoxGeometry(w, h, d, 2, 2, 2), new THREE.Matrix4().multiplyMatrices(cm, M(px, py, pz, 0, 1, 0, rz)), p);
    box(0.44, 0.26, 0.32, 0, 0, 0);
    for (let i = -1; i <= 1; i++) box(0.05, 0.27, 0.33, i * 0.17, 0, 0, 0, (q, o) => o.c.set(0x4f3d28));
    box(0.46, 0.022, 0.34, 0.06, 0.2, 0, 0.5);
    const bm = M(1.05, groundY(1.05, 1.95) + 0.035, 1.95, 1.9, 1, 0, 1.5);
    const pts = [];
    for (let i = 0; i <= 7; i++) pts.push(V(0, i * 0.035, 0));
    bag.add(tube(pts, [0.03, 0.036, 0.036, 0.036, 0.03, 0.014, 0.013, 0.015], 8), bm, (q, o) => {
      o.c.set(0x2f6b4a);
      o.g.setRGB(0.02, 0.2, 0.08);
    });
  }
  // mooring line to the buoy
  {
    const a = W(-L / 2 + 0.02, topY(0) + 0.02, 0),
      b = V(3.3, SURF - 0.1, -3.4),
      c = V(lerp(a.x, b.x, 0.25) + 0.9, lerp(a.y, b.y, 0.5), lerp(a.z, b.z, 0.25) + 0.3);
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const k = i / 14;
      pts.push(V(0, 0, 0).addScaledVector(a, (1 - k) * (1 - k)).addScaledVector(c, 2 * k * (1 - k)).addScaledVector(b, k * k));
    }
    bag.add(tube(pts, () => 0.013, 4, false), null, (q, o, u) => o.c.set(0x9a8a62).lerp(_t.set(0x44582c), smooth(0.2, 0.8, n3(u * 30, 0, 0))));
    // weed streamers on the line
    for (let i = 3; i < 13; i += 2) {
      const p = pts[i];
      bag.add(tube([p, p.clone().add(V(0.1, -0.04, 0.03)), p.clone().add(V(0.2, -0.14, 0.05))], [0.012, 0.009, 0.004], 3), null, 0x3c5a2a);
    }
    bag.add(new THREE.SphereGeometry(0.2, 12, 8), M(b.x, b.y + 0.14, b.z), (q, o) => o.c.set(q.y > 0.02 ? 0xc8442c : 0xe8e2d0).lerp(_t.set(0x5a6a3a), q.y < -0.08 ? 0.6 : 0));
    out.buoy = b;
  }

  // ---------------------------------------------------------------- the lantern on its crook
  const bow = W(L / 2 + 0.02, topY(1) + 0.1, 0);
  const hookTop = bow.clone().add(V(0.02, 0.72, 0.04));
  {
    const iron = (q, o) => o.c.set(0x3a302c).lerp(_t.set(0x7a4424), smooth(0.45, 0.65, n3(q.x * 20, q.y * 20, q.z * 20)));
    const pts = [bow.clone().add(V(0, -0.25, 0)), bow.clone().add(V(0.01, 0.3, 0.0)), hookTop];
    for (let i = 1; i <= 7; i++) {
      const a = (i / 7) * Math.PI * 1.15;
      pts.push(hookTop.clone().add(V(0.02 * i * 0.3, 0.1 * Math.sin(a), 0.1 - 0.1 * Math.cos(a))));
    }
    bag.add(tube(pts, () => 0.014, 5), null, iron);
    const end = pts[pts.length - 1];
    const lp = (out.lantern = V(end.x, end.y - 0.47, end.z)); // lantern origin = bottom of its tank
    const lm = M(lp.x, lp.y, lp.z, 0.5);
    const brass = (q, o) => {
      o.c.set(0x9c7a34).lerp(_t.set(0x4f9a84), smooth(0.42, 0.6, n3(q.x * 30 + 3, q.y * 30, q.z * 30)));
      o.g.setRGB(0.5, 0.25, 0.05).multiplyScalar(smooth(0.06, 0.12, q.y) * (1 - smooth(0.24, 0.3, q.y)) * 0.6);
    };
    bag.add(tube([V(0, 0, 0), V(0, 0.012, 0), V(0, 0.06, 0), V(0, 0.082, 0), V(0, 0.1, 0)], [0.066, 0.076, 0.078, 0.055, 0.03], 12, false), lm, brass);
    bag.add(new THREE.CircleGeometry(0.066, 12).rotateX(Math.PI / 2), lm, 0x4a3a1c);
    bag.add(tube([V(0, 0.262, 0), V(0, 0.285, 0), V(0, 0.32, 0), V(0, 0.345, 0)], [0.056, 0.062, 0.036, 0.022], 12, true), lm, brass);
    [-1, 1].forEach((s) => {
      bag.add(tube([V(s * 0.08, 0.05, 0), V(s * 0.093, 0.17, 0), V(s * 0.066, 0.29, 0)], [0.006, 0.006, 0.006], 4, false), lm, brass);
      bag.add(tube([V(0, 0.1, s * 0.071), V(0, 0.18, s * 0.078), V(0, 0.262, s * 0.058)], [0.004, 0.004, 0.004], 3, false), lm, brass);
    });
    [0.135, 0.225].forEach((y) => bag.add(new THREE.TorusGeometry(0.076, 0.004, 4, 16).rotateX(Math.PI / 2), new THREE.Matrix4().multiplyMatrices(lm, M(0, y, 0)), brass));
    const bail = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      bail.push(V(Math.cos(a) * 0.09, 0.17 + Math.sin(a) * 0.3, 0));
    }
    bag.add(tube(bail, () => 0.005, 4, false), lm, brass);
    // glass and flame are the only separate draws
    const gp = [];
    for (let i = 0; i <= 6; i++) gp.push(V(0, 0.1 + (i / 6) * 0.162, 0));
    out.glassMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const glass = new THREE.Mesh(tube(gp, (u) => 0.04 + 0.03 * Math.sin(Math.PI * (0.08 + 0.84 * u)), 12, false), out.glassMat);
    glass.applyMatrix4(lm);
    glass.userData.noAO = glass.userData.dyn = true;
    scene.add(glass);
    out.flameMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6).scale(1, 1.9, 1), out.flameMat);
    flame.position.set(lp.x, lp.y + 0.165, lp.z);
    flame.userData.noAO = flame.userData.dyn = true;
    scene.add(flame);
    out.flame = flame;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(0.55, 96), blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffb060 }));
    halo.position.copy(flame.position);
    halo.userData.dyn = true;
    scene.add(halo);
    out.halo = halo;
    out.light = new THREE.PointLight(0xffa860, 0, 9, 1.6);
    out.light.position.copy(flame.position);
    out.light.userData.dyn = true;
    scene.add(out.light);
  }

  const mesh = bag.build(scene, reefPatch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), U, { glow: 'attr', detail: 0.35 }));
  mesh.name = 'boat';
  out.stern = W(-L / 2 - 0.1, 0.0, 0.1);
  out.center = W(0, 0.2, 0);
  out.inside = [W(-0.3, -0.05, 0.1), W(0.5, 0.0, 0.0), W(0.2, 0.25, -0.5)];
  void TAU;
  void R;
  return out;
}
