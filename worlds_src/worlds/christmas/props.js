// Christmas: the things people left in the square. Snowman, sled, lamp post, bench, festoon lights,
// the toy railway round the tree and its train.
import * as THREE from 'three';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRnd, softDot } from '../../kit.js';
import { H, TAU, TREE, SNOWMAN, SLED } from './shared.js';
import { wreath } from './tree.js';

export function buildProps(S) {
  const { B, M, scene, glows, pools } = S;
  const r = makeRnd(515);
  const out = {};

  // ---------------- snowman: three rolled balls, coal, carrot, somebody's scarf and hat
  {
    const { x, z } = SNOWMAN;
    B.push(x, H(x, z) - 0.02, z, 0.22);
    B.ball('snow', 0, 0.36, 0, 0.98, 0.96, 0.98);
    B.ball('snow', 0.01, 0.95, 0.01, 0.72, 0.7, 0.72, null, 0, 1.3);
    B.ball('snow', 0, 1.4, 0.02, 0.48, 0.5, 0.48, null, 0, 2.6);
    B.lump('snow', 0.1, 0.06, 0.2, 1.3, 0.16, 1.2);
    for (const sx of [-1, 1]) B.sph('paint', sx * 0.085, 1.5, 0.215, 0.05, 0.055, 0.04, 0x0c0c0e);
    B.cone('paint', 0.07, 1.43, 0.33, 0.075, 0.3, 0.075, 0xf07a22, Math.PI / 2 + 0.08, 0.5);
    for (let k = 0; k < 5; k++) {
      const a = (k / 4 - 0.5) * 1.3;
      B.sph('paint', Math.sin(a) * 0.12, 1.33 - Math.cos(a) * 0.045 + 0.02, 0.215 + Math.cos(a) * 0.015, 0.03, 0.03, 0.025, 0x0c0c0e);
    }
    for (let k = 0; k < 3; k++) B.sph('paint', 0.0, 0.82 + k * 0.17, 0.34 - Math.abs(k - 1) * 0.035, 0.05, 0.05, 0.04, 0x0c0c0e);
    // scarf: a striped band, the ends hanging down the front
    B.cyl('stripe', 0, 1.215, 0.01, 0.44, 0.1, 0.44);
    B.box('stripe', 0.13, 1.0, 0.25, 0.11, 0.42, 0.03, null, -0.18, 0, -0.12);
    B.box('stripe', 0.2, 1.04, 0.21, 0.1, 0.34, 0.03, null, -0.12, 0.3, -0.3);
    // top hat, tipped back
    B.push(0, 1.6, 0.0, 0);
    B.cyl('paint', 0, 0.0, 0, 0.5, 0.03, 0.5, 0x15151a, -0.16, 0, 0.1);
    B.cyl('paint', -0.02, 0.15, -0.025, 0.31, 0.3, 0.31, 0x15151a, -0.16, 0, 0.1);
    B.cyl('paint', -0.006, 0.05, -0.008, 0.325, 0.07, 0.325, 0xa01c1c, -0.16, 0, 0.1);
    B.lump('snow', -0.03, 0.31, -0.05, 0.3, 0.08, 0.3, null, -0.16, 0, 0.1);
    B.pop();
    // stick arms; one holds a lost mitten
    for (const sg of [-1, 1]) {
      B.cyl('trim', sg * 0.52, 1.08, 0.02, 0.035, 0.62, 0.035, null, 0.1, 0, -sg * 1.05);
      B.cyl('trim', sg * 0.72, 1.24, 0.05, 0.022, 0.2, 0.022, null, 0.5, 0, -sg * 0.3);
      B.cyl('trim', sg * 0.7, 1.13, 0.0, 0.022, 0.18, 0.022, null, -0.4, 0, -sg * 1.6);
    }
    B.sph('paint', 0.8, 1.26, 0.03, 0.12, 0.16, 0.09, 0xb3261f, 0, 0, -0.9);
    // a robin has taken the other arm
    B.sph('paint', -0.74, 1.3, 0.04, 0.1, 0.09, 0.13, 0x5a4634, 0.2, 0.5);
    B.sph('paint', -0.72, 1.29, 0.075, 0.085, 0.075, 0.09, 0xd0481c, 0.2, 0.5);
    B.sph('paint', -0.71, 1.355, 0.085, 0.065, 0.06, 0.065, 0x5a4634);
    B.cone('paint', -0.695, 1.355, 0.125, 0.018, 0.035, 0.018, 0x2a2018, Math.PI / 2, 0.4);
    B.box('paint', -0.78, 1.3, -0.03, 0.03, 0.012, 0.09, 0x4a3828, -0.3, 0.5);
    B.sph('paint', 0.76, 1.17, 0.05, 0.05, 0.08, 0.05, 0xb3261f);
    B.pop();
  }

  // ---------------- sled with a parcel and a blanket, its rope lying in the snow
  {
    const { x, z, ry } = SLED;
    B.push(x, H(x, z) + 0.0, z, ry);
    const WOOD = 0xc89a62;
    for (const sg of [-1, 1]) {
      B.box('wood', sg * 0.2, 0.04, 0.0, 0.035, 0.045, 1.05, WOOD);
      B.box('metal', sg * 0.2, 0.012, 0.0, 0.03, 0.012, 1.06);
      B.box('wood', sg * 0.2, 0.1, -0.6, 0.035, 0.045, 0.24, WOOD, 0.75);
      B.box('wood', sg * 0.2, 0.2, -0.7, 0.035, 0.045, 0.16, WOOD, 1.5);
      for (const zz of [-0.3, 0.3]) B.box('wood', sg * 0.2, 0.13, zz, 0.035, 0.15, 0.04, WOOD);
    }
    for (const zz of [-0.3, 0.3]) B.box('wood', 0, 0.2, zz, 0.46, 0.03, 0.05, WOOD);
    for (let k = 0; k < 4; k++) B.box('wood', (k - 1.5) * 0.115, 0.225, -0.02, 0.095, 0.022, 0.9, k % 2 ? 0xd2a66e : WOOD);
    B.box('wood', 0, 0.25, -0.69, 0.46, 0.03, 0.04, WOOD);
    // load
    B.rbox('paint', 0.02, 0.4, 0.14, 0.36, 0.32, 0.4, 0x1f6a3a, 0, 0.2);
    B.box('paint', 0.02, 0.4, 0.14, 0.07, 0.33, 0.41, 0xe7c45a, 0, 0.2);
    B.box('paint', 0.02, 0.4, 0.14, 0.37, 0.33, 0.07, 0xe7c45a, 0, 0.2);
    B.sph('paint', 0.02, 0.59, 0.14, 0.2, 0.08, 0.1, 0xe7c45a, 0, 0.2);
    B.rbox('paint', -0.02, 0.28, -0.3, 0.4, 0.1, 0.3, 0x8a2a2a, 0, -0.1);
    B.rbox('paint', -0.02, 0.36, -0.3, 0.36, 0.07, 0.26, 0xcfc4a8, 0, -0.05);
    // rope
    const pts = [
      [0.2, 0.22, -0.72],
      [0.3, 0.03, -1.0],
      [0.05, 0.02, -1.35],
      [-0.25, 0.02, -1.25],
      [-0.2, 0.22, -0.72],
    ].map((p) => B.world(p[0], p[1], p[2]));
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.013, 5), M.rope);
    rope.castShadow = true;
    scene.add(rope);
    B.pop();
  }

  // ---------------- a shovel left standing in the drift
  B.push(1.95, H(1.95, -9.1) - 0.02, -9.1, -0.4);
  B.cyl('wood', 0, 0.75, 0, 0.04, 1.2, 0.04, 0xc89a62, 0.14, 0, 0.1);
  B.box('metal', -0.03, 0.14, -0.08, 0.26, 0.36, 0.02, 0x9aa2aa, 0.14, 0, 0.1);
  B.box('wood', 0.07, 1.36, 0.085, 0.16, 0.035, 0.035, 0xc89a62, 0.14, 0, 0.1);
  B.pop();

  // ---------------- lamp post with a wreath
  {
    const x = -2.0,
      z = -11.6;
    B.push(x, H(x, z) - 0.03, z, 0.25);
    B.cyl('metal', 0, 0.14, 0, 0.36, 0.3, 0.36);
    B.cyl('metal', 0, 0.42, 0, 0.22, 0.3, 0.22);
    B.cyl('metal', 0, 1.8, 0, 0.1, 3.0, 0.1);
    B.cyl('metal', 0, 0.6, 0, 0.17, 0.06, 0.17);
    B.cyl('metal', 0, 2.75, 0, 0.16, 0.05, 0.16);
    B.box('metal', 0, 2.95, 0, 0.9, 0.04, 0.04);
    B.cyl('metal', 0, 3.28, 0, 0.3, 0.05, 0.3);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + 0.785;
      B.box('metal', Math.cos(a) * 0.2, 3.56, Math.sin(a) * 0.2, 0.025, 0.52, 0.025);
    }
    B.spire('metal', 0, 3.95, 0, 0.62, 0.28, 0.62, null, 0, 0.785);
    B.sph('metal', 0, 4.12, 0, 0.08, 0.1, 0.08);
    B.lump('snow', 0, 4.02, 0, 0.5, 0.2, 0.5);
    B.lump('snow', 0, 0.2, 0.05, 0.9, 0.26, 0.9);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.48, 0.27), M.lampGlass);
    glass.applyMatrix4(B.mat4(0, 3.56, 0));
    glass.userData.noAO = true;
    glass.userData.dyn = true;
    scene.add(glass);
    wreath(S, 0, 2.3, 0.07, 0.3);
    const p = B.world(0, 3.56, 0);
    out.lamp = p.clone();
    glows.push({ p: [p.x, p.y, p.z], c: [1, 0.62, 0.26], size: 1.2, grp: 2, ph: 0, seed: 0.2 });
    B.pop();
  }

  // ---------------- bench: half brushed clear, a flask, a mug and a blanket left on it
  {
    const x = -3.1,
      z = -14.1;
    B.push(x, H(x, z) - 0.02, z, 0.95);
    for (const sg of [-1, 1]) {
      B.box('metal', sg * 0.72, 0.24, 0.0, 0.05, 0.48, 0.42);
      B.box('metal', sg * 0.72, 0.7, -0.22, 0.05, 0.6, 0.05, null, -0.2);
    }
    for (let k = 0; k < 4; k++) B.box('wood', 0, 0.48, -0.15 + k * 0.115, 1.7, 0.035, 0.095, 0xb88a5a);
    for (let k = 0; k < 3; k++) B.box('wood', 0, 0.66 + k * 0.14, -0.25 - k * 0.028, 1.7, 0.1, 0.03, 0xb88a5a, -0.2);
    B.lump('snow', -0.36, 0.52, 0.02, 0.95, 0.16, 0.46);
    B.lump('snow', 0.0, 1.0, -0.31, 1.7, 0.12, 0.14);
    B.cyl('paint', 0.42, 0.63, 0.03, 0.085, 0.26, 0.085, 0x2e5a34);
    B.cyl('metal', 0.42, 0.78, 0.03, 0.07, 0.05, 0.07, 0xb0b6bc);
    B.cyl('paint', 0.6, 0.55, 0.08, 0.08, 0.09, 0.08, 0xe9e2d4);
    B.rbox('paint', 0.2, 0.54, -0.02, 0.3, 0.09, 0.26, 0xa0282a, 0, 0.15);
    B.pop();
  }

  // ---------------- festoon lights across the square, a pole on the right to carry them
  {
    const px = 2.72,
      pz = -11.6,
      py = H(px, pz);
    B.cyl('wood', px, py + 2.15, pz, 0.13, 4.4, 0.13, 0x8a6a4a);
    B.lump('snow', px, py + 4.36, pz, 0.26, 0.14, 0.26);
    B.lump('snow', px, py + 0.1, pz, 0.8, 0.26, 0.8);
    const A = [
      [out.lamp.x, out.lamp.y - 0.56, out.lamp.z],
      [px, py + 4.2, pz],
      [-3.6, 4.5, -18.3], // bakery verge
      [3.6, 2.75, -15.7], // stall roof
    ];
    const span = (a, b, sag, phase) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
        n = Math.round(len / 0.4),
        pts = [];
      for (let i = 0; i <= n; i++) {
        const f = i / n,
          p = new THREE.Vector3(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - sag * 4 * f * (1 - f), a[2] + (b[2] - a[2]) * f);
        pts.push(p);
        if (i > 0 && i < n) {
          B.sph('bulb', p.x, p.y - 0.07, p.z, 0.07, 0.1, 0.07);
          glows.push({ p: [p.x, p.y - 0.08, p.z], c: i % 3 === 0 ? [1.5, 0.82, 0.33] : [1.5, 1.1, 0.6], size: 0.5, grp: 1, ph: phase + i, seed: r() });
        }
      }
      const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.012, 4), M.rope);
      scene.add(wire);
    };
    span(A[0], A[1], 0.55, 0);
    span(A[2], A[0], 0.5, 20);
    span(A[1], A[3], 0.35, 40);
    pools.push({ p: [0.2, 3.6, -11.4], c: [1, 0.66, 0.34], i: 1.5, r: 3.4, kind: 9, seed: 0 });
  }

  // ---------------- the toy railway: track round the tree, a signpost
  const R = 3.75,
    ty = H(TREE.x, TREE.z);
  {
    for (const rr of [R - 0.15, R + 0.15]) {
      const rail = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.022, 5, 96).rotateX(Math.PI / 2), M.rail);
      rail.position.set(TREE.x, ty + 0.075, TREE.z);
      rail.castShadow = true;
      scene.add(rail);
    }
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * TAU;
      B.box('trim', TREE.x + Math.sin(a) * R, ty + 0.035, TREE.z + Math.cos(a) * R, 0.5, 0.05, 0.11, 0x4a3220, 0, a + Math.PI / 2);
    }
    // signpost
    const sx = TREE.x - 3.0,
      sz = TREE.z + 4.55;
    B.push(sx, ty, sz, 0.35);
    B.cyl('paint', 0, 0.8, 0, 0.09, 1.6, 0.09, 0xe9e2d4);
    for (let k = 0; k < 5; k++) B.cyl('paint', 0, 0.2 + k * 0.32, 0, 0.094, 0.14, 0.094, 0xb3261f);
    B.box('paint', 0.22, 1.42, 0.02, 0.62, 0.17, 0.035, 0xb3261f, 0, 0, 0.06);
    B.box('paint', -0.2, 1.2, 0.02, 0.56, 0.16, 0.035, 0x1f6a3a, 0, 0, -0.05);
    B.lump('snow', 0, 1.63, 0, 0.2, 0.12, 0.2);
    B.lump('snow', 0.22, 1.52, 0.02, 0.6, 0.07, 0.08);
    B.pop();
  }

  // ---------------- the train (hidden behind the tree until its run)
  {
    const cars = [];
    const mk = (parts) => {
      const gs = parts.map(([g, col, m]) => {
        g = g.index ? g.toNonIndexed() : g;
        g.applyMatrix4(m);
        g.deleteAttribute('uv');
        const c = new THREE.Color(col),
          n = g.attributes.position.count,
          a = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(a, 3));
        return g;
      });
      const mesh = new THREE.Mesh(BGU.mergeGeometries(gs, false), M.vcol);
      gs.forEach((g) => g.dispose());
      mesh.castShadow = false; // the train runs; the key light's shadow map is static between hours
      mesh.userData.dyn = true;
      mesh.visible = false;
      scene.add(mesh);
      cars.push(mesh);
      return mesh;
    };
    const T = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
      new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d),
      cyl = (rt, rb, h, n = 12) => new THREE.CylinderGeometry(rt, rb, h, n),
      sph = (rr) => new THREE.SphereGeometry(rr, 10, 8);
    const wheels = (xs, col, rad = 0.1) => xs.flatMap((wx) => [-1, 1].map((sg) => [cyl(rad, rad, 0.04), col, T(wx, rad, sg * 0.16, Math.PI / 2)]));
    const RED = 0xb3201c,
      GRN = 0x1f6a3a,
      BLK = 0x16161a,
      GLD = 0xd9a93a,
      BLU = 0x1c4a9a;
    // engine (+x is forward)
    mk([
      [box(1.0, 0.07, 0.3), BLK, T(0, 0.17, 0)],
      [cyl(0.17, 0.17, 0.6, 14), RED, T(0.14, 0.4, 0, 0, 0, Math.PI / 2)],
      [cyl(0.178, 0.178, 0.09, 14), BLK, T(0.46, 0.4, 0, 0, 0, Math.PI / 2)],
      [cyl(0.176, 0.176, 0.03, 14), GLD, T(0.2, 0.4, 0, 0, 0, Math.PI / 2)],
      [cyl(0.176, 0.176, 0.03, 14), GLD, T(-0.05, 0.4, 0, 0, 0, Math.PI / 2)],
      [cyl(0.075, 0.05, 0.22), BLK, T(0.38, 0.66, 0)],
      [cyl(0.085, 0.085, 0.03), GLD, T(0.38, 0.77, 0)],
      [sph(0.075), GLD, T(0.12, 0.57, 0)],
      [box(0.34, 0.44, 0.4), GRN, T(-0.33, 0.44, 0)],
      [box(0.42, 0.04, 0.46), BLK, T(-0.33, 0.68, 0)],
      [box(0.02, 0.16, 0.2), 0xf6e0a0, T(-0.158, 0.52, 0)],
      [sph(0.055), 0xfff0c0, T(0.52, 0.44, 0)],
      [new THREE.ConeGeometry(0.2, 0.2, 4), RED, T(0.6, 0.12, 0, 0, Math.PI / 4, -Math.PI / 2, 1, 1, 1.3)],
      ...wheels([-0.33, -0.02, 0.26], RED, 0.105),
    ]);
    // tender, two wagons with a load, caboose
    mk([
      [box(0.62, 0.07, 0.3), BLK, T(0, 0.17, 0)],
      [box(0.58, 0.26, 0.36), GRN, T(0, 0.33, 0)],
      [box(0.5, 0.06, 0.28), 0x14100c, T(0, 0.47, 0)],
      ...wheels([-0.18, 0.18], RED),
    ]);
    mk([
      [box(0.66, 0.07, 0.3), BLK, T(0, 0.17, 0)],
      [box(0.62, 0.18, 0.36), BLU, T(0, 0.29, 0)],
      [box(0.22, 0.2, 0.2), RED, T(-0.16, 0.47, 0.02, 0, 0.3)],
      [box(0.24, 0.07, 0.07), GLD, T(-0.16, 0.58, 0.02, 0, 0.3)],
      [box(0.2, 0.16, 0.22), 0xe9e2d4, T(0.12, 0.45, -0.03, 0, -0.2)],
      [sph(0.09), 0x7a4a22, T(0.1, 0.6, 0.02)],
      [sph(0.065), 0x7a4a22, T(0.1, 0.72, 0.02)],
      ...wheels([-0.2, 0.2], RED),
    ]);
    mk([
      [box(0.66, 0.07, 0.3), BLK, T(0, 0.17, 0)],
      [box(0.62, 0.14, 0.36), 0xd9a02a, T(0, 0.27, 0)],
      [new THREE.ConeGeometry(0.15, 0.46, 9), 0x14401f, T(0.05, 0.56, 0)],
      [new THREE.ConeGeometry(0.11, 0.3, 9), 0x185226, T(0.05, 0.76, 0)],
      [box(0.16, 0.14, 0.16), GRN, T(-0.2, 0.4, 0.04, 0, 0.5)],
      ...wheels([-0.2, 0.2], RED),
    ]);
    mk([
      [box(0.62, 0.07, 0.3), BLK, T(0, 0.17, 0)],
      [box(0.58, 0.36, 0.36), RED, T(0, 0.38, 0)],
      [box(0.66, 0.04, 0.42), BLK, T(0, 0.58, 0)],
      [box(0.22, 0.14, 0.26), RED, T(0, 0.66, 0)],
      [box(0.28, 0.03, 0.32), BLK, T(0, 0.74, 0)],
      [box(0.12, 0.14, 0.372), 0xf6e0a0, T(0.12, 0.42, 0)],
      [box(0.12, 0.14, 0.372), 0xf6e0a0, T(-0.12, 0.42, 0)],
      ...wheels([-0.18, 0.18], RED),
    ]);
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(0.9, 64), color: new THREE.Color(3, 2.2, 1.1), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    head.scale.setScalar(0.6);
    head.visible = false;
    head.userData.dyn = true;
    scene.add(head);
    const GAP = [0, 0.86, 1.6, 2.36, 3.1];
    /** Put the train at track angle `a` (radians, 0 = nearest the camera), or hide it. */
    out.poseTrain = (a, on, lampK = 1) => {
      head.visible = on;
      head.material.opacity = 0.25 + 0.75 * lampK;
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        c.visible = on;
        if (!on) continue;
        const ai = a - GAP[i] / R;
        c.position.set(TREE.x + Math.sin(ai) * R, ty + 0.085, TREE.z + Math.cos(ai) * R);
        c.rotation.y = ai; // +x forward = direction of increasing angle
        if (i === 0) head.position.set(TREE.x + Math.sin(ai + 0.16) * R, ty + 0.53, TREE.z + Math.cos(ai + 0.16) * R);
      }
    };
    out.trainR = R;
    out.trainY = ty;
  }
  return out;
}
