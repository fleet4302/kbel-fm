// Aurora: what people left on the lake. The red cabin, the dock, the ice-fishing hut, the snowmobile and its
// sled, and the tracks between them. All of it is baked into four meshes (matte, lamps, small glows, decals).
import * as THREE from 'three';
import { tex, makeRnd, rbox, lerp, clamp, smooth, GLSL_NOISE } from '../../kit.js';
import { Bucket, M, box, cyl, ball, pillow, prism, tube } from './geo.js';
import { H, CAB, HUT, SLED, shoreX } from './shared.js';

const SNOW = 0xeef3fa,
  RED = 0x8a1d18,
  RED2 = 0x6f1512,
  TRIM = 0xe6e2d6,
  ROOF = 0x2b2d33,
  WOOD = 0x6a4a31,
  WOOD_L = 0xb08a5c,
  WOOD_D = 0x33251b,
  GREY = 0x5a544c,
  STONE = 0x5e5f66,
  STEEL = 0x25272c,
  ICE = 0xbcd9ea;
// HDR colours for the lamp atlas (multiplied by the material colour, which follows the hour)
const WARM = new THREE.Color(2.6, 1.55, 0.62),
  AMBER = new THREE.Color(3.2, 1.7, 0.5);

export function buildProps(S) {
  const { ctx, scene, U } = S;
  const rnd = makeRnd(2024);
  const stack = [new THREE.Matrix4()];
  const P = new Bucket({ stack }), // matte, vertex coloured
    G = new Bucket({ uv: true, stack }), // lamps and lit windows
    G2 = new Bucket({ uv: true, stack }), // little glows with their own life (radio dial, tail light)
    D = new Bucket({ uv: true }); // tracks and footprints
  const jit = (hex, k = 0.12) => {
    const c = new THREE.Color(hex),
      f = 1 + (rnd() - 0.5) * 2 * k;
    return c.multiplyScalar(f);
  };
  // atlas cells: [u0, v0, du, dv]
  const UV_WIN = [0.01, 0.51, 0.48, 0.48],
    UV_HUT = [0.51, 0.51, 0.48, 0.48],
    UV_FLAT = [0.02, 0.02, 0.2, 0.2],
    UV_DIAL = [0.27, 0.02, 0.46, 0.21];
  const quad = (w, h) => new THREE.PlaneGeometry(w, h);
  const snowOn = (w, h, d, m) => P.add(pillow(w, h, d), m, SNOW);
  const lights = {};

  // ================================================================ the cabin
  const W = 4.8,
    Dp = 3.6,
    WH = 2.3,
    RH = 1.5,
    OV = 0.36;
  const cabM = M(CAB.x, CAB.y, CAB.z, 0, CAB.ry, 0);
  P.at(cabM, () => {
    // plinth and walls
    P.add(box(W + 0.16, 0.5, Dp + 0.16), M(0, -0.05, 0), STONE);
    P.add(box(W, WH, Dp), M(0, 0.2 + WH / 2, 0), RED);
    const gable = [
      [-Dp / 2, 0],
      [Dp / 2, 0],
      [0, RH],
    ];
    P.add(prism(gable, W), M(0, 0.2 + WH, 0, 0, Math.PI / 2, 0), RED);
    // board-and-batten siding
    for (let x = -W / 2 + 0.16; x < W / 2; x += 0.31) {
      P.add(box(0.045, WH, 0.03), M(x, 0.2 + WH / 2, Dp / 2 + 0.012), jit(RED2));
      P.add(box(0.045, WH, 0.03), M(x, 0.2 + WH / 2, -Dp / 2 - 0.012), jit(RED2));
    }
    for (let z = -Dp / 2 + 0.16; z < Dp / 2; z += 0.31) {
      const gh = WH + RH * (1 - Math.abs(z) / (Dp / 2)) - 0.06;
      P.add(box(0.03, gh, 0.045), M(-W / 2 - 0.012, 0.2 + gh / 2, z), jit(RED2));
      P.add(box(0.03, gh, 0.045), M(W / 2 + 0.012, 0.2 + gh / 2, z), jit(RED2));
    }
    // white corner boards
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => P.add(box(0.14, WH + 0.04, 0.14), M((sx * W) / 2, 0.2 + WH / 2, (sz * Dp) / 2), TRIM)));
    // roof: two dark slabs, white barge boards, and a thick blanket of snow that sags over the eaves
    const pitch = Math.atan2(RH, Dp / 2),
      sl = Math.hypot(RH, Dp / 2) + OV;
    [-1, 1].forEach((s) => {
      const my = 0.2 + WH + RH / 2 - (OV * Math.sin(pitch)) / 2 + 0.06,
        mz = s * (Dp / 4 + (OV * Math.cos(pitch)) / 2);
      P.add(box(W + 0.7, 0.07, sl), M(0, my, mz, s * pitch, 0, 0), ROOF);
      P.add(rbox(W + 0.86, 0.34, sl + 0.1, 0.16, 3), M(0, my + 0.2, mz + s * 0.03, s * pitch, 0, 0), SNOW);
      // snow curling over the eave
      P.add(rbox(W + 0.8, 0.3, 0.36, 0.14, 2), M(0, 0.2 + WH - OV * Math.tan(pitch) + 0.18, s * (Dp / 2 + OV + 0.02), s * 0.5, 0, 0), SNOW);
      [-1, 1].forEach((e) => P.add(box(0.05, 0.16, sl), M(e * (W / 2 + 0.33), my - 0.05, mz, s * pitch, 0, 0), TRIM));
    });
    P.add(rbox(W + 0.84, 0.3, 0.7, 0.15, 2), M(0, 0.2 + WH + RH + 0.2, 0), SNOW);
    // icicles along the front eave
    for (let i = 0; i < 26; i++) {
      const x = -W / 2 - 0.25 + rnd() * (W + 0.5),
        len = 0.12 + rnd() * rnd() * 0.5;
      P.add(new THREE.ConeGeometry(0.018 + len * 0.03, len, 4), M(x, 0.2 + WH - OV * Math.tan(pitch) + 0.06 - len / 2, Dp / 2 + OV + 0.04, Math.PI, 0, 0), ICE);
    }
    // chimney: fieldstone, a cap, a hat of snow
    const chx = 1.25,
      chy = 0.2 + WH + RH;
    P.add(box(0.56, 1.5, 0.56), M(chx, chy - 0.2, -0.35), STONE);
    for (let i = 0; i < 16; i++) {
      const s = rnd() < 0.5 ? 1 : -1,
        onX = rnd() < 0.5;
      P.add(box(onX ? 0.03 : 0.12 + rnd() * 0.1, 0.08 + rnd() * 0.07, onX ? 0.12 + rnd() * 0.1 : 0.03), M(chx + (onX ? s * 0.285 : (rnd() - 0.5) * 0.4), chy - 0.15 + rnd() * 0.6, -0.35 + (onX ? (rnd() - 0.5) * 0.4 : s * 0.285)), jit(0x77787f, 0.2));
    }
    P.add(box(0.7, 0.07, 0.7), M(chx, chy + 0.57, -0.35), 0x45464c);
    P.add(box(0.3, 0.14, 0.3), M(chx, chy + 0.67, -0.35), 0x1a1a1c);
    snowOn(0.74, 0.16, 0.74, M(chx, chy + 0.6, -0.35));
    lights.chimney = new THREE.Vector3(chx, chy + 0.8, -0.35);

    // ---- front: door, porch, two windows
    const fz = Dp / 2;
    const frame = (x, y, w, h, z = fz, ry = 0) =>
      P.at(M(x, y, z, 0, ry, 0), () => {
        P.add(box(w + 0.16, 0.08, 0.07), M(0, h / 2 + 0.04, 0.03), TRIM);
        P.add(box(w + 0.2, 0.07, 0.12), M(0, -h / 2 - 0.035, 0.05), TRIM);
        P.add(box(0.08, h, 0.07), M(-w / 2 - 0.04, 0, 0.03), TRIM);
        P.add(box(0.08, h, 0.07), M(w / 2 + 0.04, 0, 0.03), TRIM);
        snowOn(w + 0.2, 0.07, 0.14, M(0, -h / 2, 0.06));
        snowOn(w + 0.16, 0.05, 0.1, M(0, h / 2 + 0.08, 0.04));
      });
    const windowAt = (x, y, w, h, z = fz, ry = 0, uv = UV_WIN, col = WARM) => {
      frame(x, y, w, h, z, ry);
      P.at(M(x, y, z, 0, ry, 0), () => {
        P.add(box(0.035, h, 0.03), M(0, 0, 0.035), TRIM);
        P.add(box(w, 0.035, 0.03), M(0, h * 0.17, 0.035), TRIM);
      });
      G.add(quad(w, h), M(x, y, z, 0, ry, 0).multiply(M(0, 0, 0.02)), col, uv);
    };
    windowAt(0.55, 1.5, 0.82, 1.0);
    windowAt(1.72, 1.5, 0.82, 1.0);
    // door: deep green, a small lit pane, a wreath
    const dx = -1.25;
    P.add(box(0.92, 1.95, 0.06), M(dx, 0.2 + 0.975, fz + 0.02), 0x1f4038);
    P.add(box(1.08, 0.09, 0.08), M(dx, 2.2, fz + 0.03), TRIM);
    [-1, 1].forEach((s) => P.add(box(0.08, 1.95, 0.08), M(dx + s * 0.5, 1.175, fz + 0.03), TRIM));
    [0.55, 1.1].forEach((y) => P.add(box(0.7, 0.03, 0.02), M(dx, y, fz + 0.055), 0x183129));
    G.add(quad(0.34, 0.3), M(dx, 1.78, fz + 0.056), WARM, UV_FLAT);
    P.add(new THREE.TorusGeometry(0.17, 0.05, 5, 12), M(dx, 1.36, fz + 0.08), 0x1d4a26);
    P.add(box(0.1, 0.07, 0.03), M(dx, 1.2, fz + 0.12), 0xb01a1a);
    P.add(ball(0.03, 6, 4), M(dx + 0.36, 1.12, fz + 0.07), 0xb9a15a); // knob
    // porch deck, steps, posts and a little roof of its own
    const pz = fz + 0.62;
    P.add(box(2.1, 0.14, 1.24), M(dx, 0.13, pz), GREY);
    for (let i = 0; i < 7; i++) P.add(box(0.27, 0.03, 1.24), M(dx - 0.9 + i * 0.3, 0.215, pz), jit(0x6d665d, 0.15));
    P.add(box(1.1, 0.12, 0.3), M(dx, -0.02, pz + 0.76), GREY);
    P.add(box(1.1, 0.12, 0.3), M(dx, -0.2, pz + 1.04), GREY);
    snowOn(1.0, 0.07, 0.24, M(dx + 0.28, -0.14, pz + 1.04));
    [-1, 1].forEach((s) => {
      P.add(box(0.1, 2.1, 0.1), M(dx + s * 0.98, 1.2, pz + 0.55), TRIM);
      P.add(box(0.07, 0.07, 1.1), M(dx + s * 0.98, 2.2, pz), TRIM);
    });
    P.add(box(0.06, 0.06, 1.1), M(dx - 0.98, 0.95, pz), TRIM); // rail on the lake side
    for (let i = 0; i < 5; i++) P.add(box(0.035, 0.7, 0.035), M(dx - 0.98, 0.58, pz - 0.45 + i * 0.22), TRIM);
    P.add(box(2.3, 0.06, 1.5), M(dx, 2.34, pz + 0.05, 0.2, 0, 0), ROOF);
    P.add(rbox(2.4, 0.24, 1.56, 0.11, 2), M(dx, 2.5, pz + 0.06, 0.2, 0, 0), SNOW);
    snowOn(0.7, 0.1, 1.0, M(dx - 0.66, 0.2, pz + 0.1)); // drifted onto the deck
    // porch lamp
    P.add(box(0.05, 0.05, 0.16), M(dx + 0.72, 2.0, fz + 0.08), STEEL);
    P.add(box(0.13, 0.03, 0.13), M(dx + 0.72, 1.99, fz + 0.2), STEEL);
    G.add(box(0.1, 0.15, 0.1), M(dx + 0.72, 1.9, fz + 0.2), AMBER, UV_FLAT);
    lights.porch = new THREE.Vector3(dx + 0.72, 1.86, fz + 0.5);
    // things by the door: boots, a broom, a bench with the radio, skis and poles
    P.add(box(0.5, 0.02, 0.32), M(dx, 0.24, pz - 0.36), 0x5a3a26); // mat
    [0, 1].forEach((i) => {
      P.add(rbox(0.1, 0.24, 0.12, 0.04, 2), M(dx + 0.52 + i * 0.14, 0.35, pz - 0.44, 0, 0.2 * i, 0), 0x2a2622);
      P.add(rbox(0.1, 0.09, 0.26, 0.04, 2), M(dx + 0.52 + i * 0.14, 0.275, pz - 0.38, 0, 0.2 * i, 0), 0x2a2622);
    });
    P.add(cyl(0.014, 0.014, 1.4, 5), M(dx - 0.62, 0.92, fz + 0.1, -0.1, 0, 0.06), WOOD_L);
    P.add(box(0.26, 0.2, 0.05), M(dx - 0.63, 0.32, fz + 0.16, -0.1, 0, 0), 0xb89a4a);
    // bench under the windows, outside the porch, with a cushion of snow and the radio on it
    const bx = 1.15,
      bz = fz + 0.3;
    P.add(box(1.5, 0.05, 0.36), M(bx, 0.52, bz), WOOD);
    [-1, 1].forEach((s) => P.add(box(0.06, 0.5, 0.34), M(bx + s * 0.66, 0.27, bz), WOOD_D));
    snowOn(0.8, 0.09, 0.32, M(bx + 0.3, 0.545, bz));
    P.at(M(bx - 0.46, 0.55, bz, 0, 0.25, 0), () => {
      P.add(rbox(0.34, 0.2, 0.11, 0.025, 2), M(0, 0.1, 0), 0xd8cbb0);
      P.add(box(0.15, 0.13, 0.012), M(-0.07, 0.1, 0.056), 0x3a3128); // speaker cloth
      G2.add(quad(0.12, 0.05), M(0.085, 0.14, 0.058), new THREE.Color(2.4, 1.5, 0.6), UV_DIAL);
      P.add(cyl(0.012, 0.012, 0.02, 6), M(0.06, 0.07, 0.06, Math.PI / 2, 0, 0), 0x2a2622);
      P.add(cyl(0.012, 0.012, 0.02, 6), M(0.11, 0.07, 0.06, Math.PI / 2, 0, 0), 0x2a2622);
      P.add(cyl(0.004, 0.004, 0.5, 4), M(0.14, 0.42, -0.03, 0, 0, -0.35), 0xb9bcc2);
      P.add(tube([[-0.12, 0.2, 0], [-0.06, 0.27, 0], [0.06, 0.27, 0], [0.12, 0.2, 0]], 0.008, 4, 8), M(0, 0, 0), 0x2a2622);
    });
    lights.radio = new THREE.Vector3(bx - 0.46, 0.7, bz);
    // a mug left on the bench
    P.add(cyl(0.04, 0.035, 0.09, 8), M(bx - 0.1, 0.59, bz + 0.04), 0xc23b22);
    // skis and poles against the wall
    [0, 1].forEach((i) => {
      P.add(box(0.075, 1.9, 0.015), M(2.2 + i * 0.1, 1.12, fz + 0.14, -0.13, 0, 0.02 * i), i ? 0x1f5fa8 : 0x1f5fa8);
      P.add(box(0.075, 0.16, 0.015), M(2.2 + i * 0.1, 2.12, fz + 0.035, -0.6, 0, 0), 0x1f5fa8);
      P.add(cyl(0.008, 0.008, 1.35, 4), M(2.05 - i * 0.07, 0.85, fz + 0.12, -0.12, 0, 0.05), 0x1b1b1e);
      P.add(cyl(0.04, 0.04, 0.008, 6), M(2.05 - i * 0.07, 0.32, fz + 0.18), 0x1b1b1e);
    });
    // fairy lights under the front eave: a sagging wire, a bulb every hand
    const ey = 0.2 + WH - 0.12,
      ez = fz + 0.2;
    const wire = [];
    for (let i = 0; i <= 12; i++) {
      const u = i / 12,
        x = lerp(-0.1, W / 2 + 0.2, u),
        sag = 0.1 * Math.sin(u * Math.PI * 3) ** 2;
      wire.push([x, ey - sag, ez]);
      if (i > 0 && i < 12) G.add(ball(0.03, 6, 4), M(x, ey - sag - 0.035, ez), i % 3 === 0 ? new THREE.Color(3, 0.9, 0.5) : i % 3 === 1 ? new THREE.Color(2.6, 2.0, 1.0) : new THREE.Color(1.2, 2.2, 1.6), UV_FLAT);
    }
    P.add(tube(wire, 0.006, 3, 36), M(), 0x16161a);

    // ---- the gable that faces the lake: a window, an attic light, the woodpile
    windowAt(-W / 2, 1.5, 0.86, 1.0, 0.25, -Math.PI / 2);
    G.add(quad(0.36, 0.36), M(-W / 2 - 0.02, 0.2 + WH + 0.55, 0, 0, -Math.PI / 2, 0), new THREE.Color(1.5, 0.9, 0.4), UV_FLAT);
    P.at(M(-W / 2, 0.2 + WH + 0.55, 0, 0, -Math.PI / 2, 0), () => {
      [-1, 1].forEach((s) => {
        P.add(box(0.05, 0.46, 0.05), M(s * 0.2, 0, 0.03), TRIM);
        P.add(box(0.46, 0.05, 0.05), M(0, s * 0.2, 0.03), TRIM);
      });
      P.add(box(0.03, 0.36, 0.03), M(0, 0, 0.035), TRIM);
    });
    lights.gable = new THREE.Vector3(-W / 2 - 0.9, 1.3, 0.25);
    // woodpile under the eave, cut ends to the lake
    const wx0 = -W / 2 - 0.3;
    for (let row = 0; row < 6; row++)
      for (let k = 0; k < 9; k++) {
        const r = 0.075 + rnd() * 0.035,
          z = -1.55 + k * 0.2 + (row % 2) * 0.1 + (rnd() - 0.5) * 0.03,
          y = 0.02 + row * 0.165 + r;
        if (row === 5 && rnd() < 0.35) continue;
        P.add(cyl(r, r, 0.5, 6, true), M(wx0, y, z, 0, 0, Math.PI / 2), jit(0x3f2e22, 0.25));
        P.add(new THREE.CircleGeometry(r, 6), M(wx0 - 0.25, y, z, 0, -Math.PI / 2, 0), jit(0xc9a474, 0.14));
      }
    [-1.72, 0.3].forEach((z) => P.add(box(0.07, 1.2, 0.07), M(wx0, 0.55, z), WOOD_D));
    P.add(rbox(0.62, 0.2, 2.05, 0.09, 2), M(wx0, 1.13, -0.72), SNOW);
    // chopping block, the axe left in it, split logs around
    const cbx = wx0 - 1.25,
      cbz = 1.15;
    P.add(cyl(0.24, 0.27, 0.42, 9), M(cbx, 0.1, cbz), 0x4a3526);
    P.add(new THREE.CircleGeometry(0.24, 9), M(cbx, 0.312, cbz, -Math.PI / 2, 0, 0), 0xc2a076);
    P.add(cyl(0.017, 0.02, 0.72, 5), M(cbx + 0.14, 0.6, cbz, 0, 0, -0.5), WOOD_L);
    P.add(box(0.035, 0.16, 0.11), M(cbx - 0.02, 0.36, cbz, 0, 0, -0.5), 0x7c8088);
    for (let i = 0; i < 6; i++) {
      const a = rnd() * 6.283,
        d = 0.5 + rnd() * 0.5;
      P.add(cyl(0.07, 0.07, 0.42, 3), M(cbx + Math.cos(a) * d, -0.02, cbz + Math.sin(a) * d, Math.PI / 2, rnd() * 3, 0), jit(0xbf9a6c, 0.15));
    }
    // a snow shovel stuck in the bank by the steps
    P.add(cyl(0.016, 0.016, 1.15, 5), M(dx + 1.35, 0.42, pz + 1.0, 0.16, 0, 0.1), WOOD_L);
    P.add(box(0.34, 0.4, 0.02), M(dx + 1.3, -0.02, pz + 0.9, 0.16, 0, 0.1), 0x9a2a22);
    // aerial on the far gable with a wire to the chimney: this is a radio house
    P.add(cyl(0.02, 0.025, 3.2, 5), M(W / 2 - 0.1, 0.2 + WH + RH + 1.2, 0), 0x8a8d93);
    [0.9, 1.25, 1.6].forEach((y, i) => P.add(cyl(0.01, 0.01, 0.9 - i * 0.2, 4), M(W / 2 - 0.1, 0.2 + WH + RH + 1.1 + y, 0, Math.PI / 2, 0, 0), 0x8a8d93));
  });
  const cabV = (v) => v.applyMatrix4(cabM);
  Object.values(lights).forEach(cabV);

  // ================================================================ the dock
  const d0 = new THREE.Vector2(1.55, -12.9),
    d1 = new THREE.Vector2(-1.25, -5.3),
    dLen = d0.distanceTo(d1),
    dry = Math.atan2(d1.x - d0.x, d1.y - d0.y),
    DH = 0.52;
  const dockM = M(d0.x, 0, d0.y, 0, dry, 0); // local +z runs out along the dock
  P.at(dockM, () => {
    const n = Math.floor(dLen / 0.3);
    for (let i = 0; i < n; i++) {
      if (i === 9) continue; // a missing plank
      P.add(box(1.5 + (rnd() - 0.5) * 0.08, 0.05, 0.26), M((rnd() - 0.5) * 0.04, DH + (rnd() - 0.5) * 0.012, 0.15 + i * 0.3, 0, (rnd() - 0.5) * 0.03, 0), jit(0x6b6258, 0.18));
    }
    [-0.55, 0.55].forEach((x) => P.add(box(0.1, 0.16, dLen), M(x, DH - 0.1, dLen / 2), 0x3d362f));
    for (let k = 0; k < 5; k++) {
      const z = 0.2 + (k * (dLen - 0.4)) / 4;
      [-1, 1].forEach((s) => {
        const tall = k === 4 || (k === 2 && s === 1);
        const hh = tall ? 1.25 : 0.7;
        P.add(cyl(0.085, 0.095, hh, 7), M(s * 0.74, hh / 2 - 0.08, z), jit(0x4a4037, 0.15));
        snowOn(0.24, 0.1, 0.24, M(s * 0.74, hh - 0.09, z));
        P.add(cyl(0.2, 0.26, 0.07, 8), M(s * 0.74, 0.03, z), SNOW); // ice collar where it is frozen in
      });
    }
    // snow lies along both edges; the middle is walked bare
    [-1, 1].forEach((s) => {
      for (let k = 0; k < 9; k++) snowOn(0.3 + rnd() * 0.16, 0.04 + rnd() * 0.035, 0.7 + rnd() * 0.7, M(s * (0.6 + rnd() * 0.05), DH + 0.02, 0.5 + k * 0.85 + rnd() * 0.3, 0, (rnd() - 0.5) * 0.25, 0));
    });
    // ladder down to the ice at the end
    [-1, 1].forEach((s) => P.add(box(0.04, 0.95, 0.05), M(0.3 + s * 0.2, 0.36, dLen + 0.06, -0.12, 0, 0), 0x8a8d93));
    for (let i = 0; i < 3; i++) P.add(box(0.4, 0.03, 0.05), M(0.3, 0.14 + i * 0.2, dLen + 0.08 - i * 0.024), 0x8a8d93);
    // lantern on the tall end post
    P.at(M(0.74, 1.18, 0.2 + dLen - 0.4), () => {
      P.add(box(0.03, 0.03, 0.26), M(0, 0.1, 0.1), STEEL);
      P.add(cyl(0.008, 0.008, 0.12, 4), M(0, 0.04, 0.2), STEEL);
      P.add(cyl(0.07, 0.085, 0.035, 8), M(0, -0.03, 0.2), STEEL);
      P.add(cyl(0.08, 0.07, 0.03, 8), M(0, -0.215, 0.2), STEEL);
      G.add(cyl(0.055, 0.055, 0.15, 8, true), M(0, -0.125, 0.2), AMBER, UV_FLAT);
      lights.dock = new THREE.Vector3(0, -0.12, 0.2).applyMatrix4(M(0.74, 1.18, 0.2 + dLen - 0.4)).applyMatrix4(dockM);
    });
    // rope coil, a bucket, a hockey stick and puck: somebody skates here
    P.add(new THREE.TorusGeometry(0.16, 0.035, 5, 12), M(-0.4, DH + 0.06, 2.2, Math.PI / 2, 0, 0), 0xb39b6a);
    P.add(new THREE.TorusGeometry(0.13, 0.035, 5, 12), M(-0.4, DH + 0.12, 2.2, Math.PI / 2, 0, 0), 0xb39b6a);
    P.add(cyl(0.13, 0.105, 0.26, 9), M(0.42, DH + 0.16, 5.6), 0x7d8fa0);
    P.add(cyl(0.012, 0.012, 1.45, 4), M(-0.86, 0.72, 4.2, 0, 0, 0.16), 0xc9b48a);
    P.add(box(0.26, 0.07, 0.02), M(-1.06, 0.035, 4.2, 0, 0.3, 0), 0x1b1b1e);
    P.add(cyl(0.038, 0.038, 0.025, 8), M(-1.5, 0.014, 4.6), 0x101012);
  });
  // the rowboat, turned over for the winter beside the dock
  P.at(M(3.2, H(3.2, -11.2) - 0.02, -11.2, 0, 0.9, 0.05), () => {
    P.add(pillow(1.25, 0.5, 3.3, 12, 5), M(0, 0.02, 0), 0x254a3e);
    P.add(box(0.05, 0.07, 3.0), M(0, 0.5, 0), 0x1a332b);
    P.add(box(1.22, 0.07, 3.24), M(0, 0.02, 0), TRIM);
    P.add(pillow(0.86, 0.17, 2.5, 10, 4), M(0.06, 0.4, 0.1), SNOW);
    P.add(box(0.07, 0.03, 2.3), M(0.9, 0.07, 0.2, 0, 0.1, 0), WOOD_L); // an oar in the snow
    P.add(box(0.16, 0.03, 0.5), M(0.99, 0.07, 1.5, 0, 0.1, 0), WOOD_L);
  });

  // ================================================================ the ice-fishing hut
  const hutM = M(HUT.x, 0, HUT.z, 0, HUT.ry, 0);
  const YEL = 0xc8962a,
    YEL2 = 0x9a6f1c;
  const hole1 = new THREE.Vector3(1.75, 0, 1.55).applyMatrix4(hutM);
  U.uHoles.value[0].set(hole1.x, hole1.z, 1.9, 0.14);
  U.uHoles.value[1].set(HUT.x, HUT.z, 2.6, 0.001);
  P.at(hutM, () => {
    const hw = 2.0,
      hd = 1.9,
      hh = 2.0;
    [-1, 1].forEach((s) => {
      P.add(box(0.14, 0.14, hd + 0.7), M(s * 0.8, 0.07, 0), WOOD_D); // runners
      P.add(box(0.14, 0.14, 0.3), M(s * 0.8, 0.13, hd / 2 + 0.42, -0.5, 0, 0), WOOD_D);
    });
    P.add(box(hw, hh, hd), M(0, 0.14 + hh / 2, 0), YEL);
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => P.add(box(0.09, hh, 0.09), M((sx * hw) / 2, 0.14 + hh / 2, (sz * hd) / 2), YEL2)));
    [0.14 + 0.04, 0.14 + hh * 0.5, 0.14 + hh - 0.04].forEach((y) => {
      P.add(box(hw + 0.02, 0.07, hd + 0.02), M(0, y, 0), YEL2);
    });
    P.add(box(hw + 0.4, 0.06, hd + 0.5), M(0, 0.14 + hh + 0.1, 0.02, 0.14, 0, 0), ROOF);
    P.add(rbox(hw + 0.44, 0.22, hd + 0.52, 0.1, 2), M(0, 0.14 + hh + 0.24, 0.03, 0.14, 0, 0), SNOW);
    // window to the lake with the fisherman's shadow in it
    P.at(M(-0.3, 1.35, hd / 2, 0, 0, 0), () => {
      [-1, 1].forEach((s) => {
        P.add(box(0.06, 0.62, 0.05), M(s * 0.33, 0, 0.02), TRIM);
        P.add(box(0.72, 0.06, 0.05), M(0, s * 0.3, 0.02), TRIM);
      });
      P.add(box(0.03, 0.56, 0.03), M(0, 0, 0.025), TRIM);
      G.add(quad(0.62, 0.56), M(0, 0, 0.015), WARM, UV_HUT);
      snowOn(0.74, 0.05, 0.1, M(0, -0.27, 0.05));
    });
    // door on the right side, standing a hand open, light in the gap
    P.add(box(0.05, 1.7, 0.72), M(hw / 2 + 0.05, 1.03, 0.1, 0, 0.22, 0), YEL2);
    G.add(quad(0.1, 1.6), M(hw / 2 + 0.012, 1.02, 0.5, 0, Math.PI / 2, 0), new THREE.Color(1.6, 0.9, 0.35), UV_FLAT);
    P.add(ball(0.025, 6, 4), M(hw / 2 + 0.12, 1.05, 0.42), STEEL);
    // number plate and a horseshoe: every hut on the lake has a name
    P.add(box(0.36, 0.2, 0.02), M(0.55, 1.75, hd / 2 + 0.012), 0xe9e4d2);
    P.add(box(0.26, 0.03, 0.022), M(0.55, 1.78, hd / 2 + 0.014), 0x8a1d18);
    P.add(box(0.2, 0.03, 0.022), M(0.55, 1.72, hd / 2 + 0.014), 0x1c2a44);
    // stove pipe
    P.add(cyl(0.06, 0.06, 0.8, 7), M(0.6, 0.14 + hh + 0.55, -0.45), 0x1c1c1f);
    P.add(new THREE.ConeGeometry(0.13, 0.1, 7), M(0.6, 0.14 + hh + 1.02, -0.45), 0x1c1c1f);
    lights.pipe = new THREE.Vector3(0.6, 0.14 + hh + 1.1, -0.45).applyMatrix4(hutM);
    // outside: the hole, a tip-up with its flag, the auger, a bucket, a stool, the catch, a lantern
    const hx = 1.75,
      hz = 1.55;
    P.add(new THREE.TorusGeometry(0.19, 0.05, 5, 14), M(hx, 0.012, hz, Math.PI / 2, 0, 0), SNOW); // slush ring
    P.add(box(0.5, 0.03, 0.04), M(hx, 0.07, hz, 0, 0.5, 0), WOOD_L);
    P.add(box(0.04, 0.03, 0.5), M(hx, 0.075, hz, 0, 0.5, 0), WOOD_L);
    P.add(cyl(0.006, 0.006, 0.55, 4), M(hx + 0.07, 0.33, hz - 0.04, 0, 0, -0.25), 0x8a8d93);
    P.add(box(0.16, 0.1, 0.008), M(hx + 0.22, 0.55, hz - 0.04, 0, 0.3, 0), 0xe2571c);
    // auger standing in a pile of shavings
    snowOn(0.7, 0.16, 0.6, M(hx + 0.95, 0, hz - 0.5));
    P.add(cyl(0.016, 0.016, 1.25, 5), M(hx + 0.95, 0.7, hz - 0.5, 0, 0, 0.05), 0x9a9da3);
    for (let i = 0; i < 6; i++) P.add(cyl(0.085, 0.085, 0.012, 8), M(hx + 0.95 - 0.004 * i, 0.16 + i * 0.085, hz - 0.5, 0.35, i * 1.05, 0), 0xb4322a);
    P.add(box(0.44, 0.03, 0.03), M(hx + 0.98, 1.32, hz - 0.5), 0x9a9da3);
    [-1, 1].forEach((s) => P.add(cyl(0.02, 0.02, 0.1, 5), M(hx + 0.98 + s * 0.2, 1.36, hz - 0.5), 0x1b1b1e));
    // bucket and the catch laid out on the ice
    P.add(cyl(0.15, 0.125, 0.33, 10), M(hx - 0.55, 0.165, hz + 0.45), 0xe6e2d6);
    P.add(new THREE.TorusGeometry(0.15, 0.012, 4, 12, Math.PI), M(hx - 0.55, 0.33, hz + 0.45, 0, 0.7, 0), 0x8a8d93);
    for (let i = 0; i < 3; i++) {
      const fx = hx + 0.25 + i * 0.16,
        fz = hz + 0.62 + (i % 2) * 0.07;
      P.add(ball(0.5, 8, 5), M(fx, 0.03, fz, 0, 0.5 + i * 0.25, 0, 0.1, 0.05, 0.34), i === 1 ? 0x8fa3ad : 0x76909c);
      P.add(new THREE.ConeGeometry(0.05, 0.09, 3), M(fx - Math.sin(0.5 + i * 0.25) * 0.2, 0.03, fz - Math.cos(0.5 + i * 0.25) * 0.2, Math.PI / 2, 0.5 + i * 0.25, 0, 1, 1, 0.3), 0x5d7480);
    }
    // folding stool
    P.at(M(hx - 0.1, 0, hz - 0.72, 0, 0.6, 0), () => {
      P.add(box(0.36, 0.025, 0.3), M(0, 0.4, 0), 0x2d4f7a);
      [-1, 1].forEach((s) => {
        P.add(cyl(0.012, 0.012, 0.56, 4), M(s * 0.16, 0.2, 0, 0.55, 0, 0), 0x9a9da3);
        P.add(cyl(0.012, 0.012, 0.56, 4), M(s * 0.16, 0.2, 0, -0.55, 0, 0), 0x9a9da3);
      });
    });
    // thermos and a lantern by the door
    P.add(cyl(0.04, 0.04, 0.26, 8), M(hx - 0.38, 0.13, hz - 0.62), 0x3a6a4a);
    P.add(cyl(0.03, 0.04, 0.05, 8), M(hx - 0.38, 0.28, hz - 0.62), 0xc9ccd2);
    P.at(M(hw / 2 + 0.45, 0, hd / 2 + 0.1), () => {
      P.add(cyl(0.09, 0.1, 0.04, 8), M(0, 0.02, 0), 0x8a1d18);
      G.add(cyl(0.06, 0.06, 0.15, 8, true), M(0, 0.115, 0), AMBER, UV_FLAT);
      P.add(cyl(0.085, 0.05, 0.05, 8), M(0, 0.215, 0), 0x8a1d18);
      P.add(new THREE.TorusGeometry(0.08, 0.006, 3, 10, Math.PI), M(0, 0.23, 0), STEEL);
      lights.hut = new THREE.Vector3(hw / 2 + 0.45, 0.2, hd / 2 + 0.1).applyMatrix4(hutM);
    });
    // a little pulk with the tackle box, pulled up beside the wall
    P.at(M(-hw / 2 - 0.55, 0, 0.5, 0, 0.3, 0), () => {
      P.add(rbox(0.5, 0.12, 1.1, 0.05, 2), M(0, 0.06, 0), 0xb4322a);
      P.add(box(0.34, 0.2, 0.26), M(0, 0.2, -0.2), 0x35506b);
      P.add(box(0.36, 0.03, 0.28), M(0, 0.31, -0.2), 0x2a3f55);
      snowOn(0.4, 0.08, 0.5, M(0, 0.1, 0.25));
    });
    // snow banked against the windward wall
    snowOn(2.6, 0.5, 1.2, M(-hw / 2 - 0.2, 0, -0.5, 0, 0.2, 0));
    snowOn(1.8, 0.3, 0.9, M(0.2, 0, -hd / 2 - 0.3));
  });

  // ================================================================ the snowmobile and its sled
  const smM = M(SLED.x, 0, SLED.z, 0, SLED.ry, 0);
  const PAINT = 0xd9971a,
    BLK = 0x141518;
  P.at(smM, () => {
    // track and tunnel
    P.add(rbox(0.38, 0.3, 1.55, 0.14, 3), M(0, 0.17, -0.72), 0x0c0c0e);
    for (let i = 0; i < 14; i++) P.add(box(0.4, 0.035, 0.03), M(0, 0.016, -1.42 + i * 0.108), 0x1b1b1e);
    [-1, 1].forEach((s) => {
      for (let i = 0; i < 4; i++) P.add(cyl(0.07, 0.07, 0.03, 8), M(s * 0.2, 0.12, -1.25 + i * 0.36, 0, 0, Math.PI / 2), 0x2f3136);
      P.add(cyl(0.1, 0.1, 0.03, 9), M(s * 0.2, 0.19, -1.44, 0, 0, Math.PI / 2), 0x2f3136);
    });
    P.add(box(0.46, 0.2, 1.5), M(0, 0.42, -0.72), BLK);
    P.add(box(0.5, 0.03, 0.34), M(0, 0.3, -1.62, 0.5, 0, 0), 0x0c0c0e); // snow flap
    [-1, 1].forEach((s) => {
      P.add(box(0.2, 0.03, 1.25), M(s * 0.33, 0.33, -0.6), 0x2a2c31); // running boards
      P.add(box(0.2, 0.03, 0.36), M(s * 0.33, 0.42, 0.14, -0.55, 0, 0), 0x2a2c31);
      snowOn(0.16, 0.05, 0.6, M(s * 0.34, 0.345, -0.85));
    });
    // seat with a backrest
    P.add(rbox(0.38, 0.2, 1.0, 0.08, 3), M(0, 0.62, -0.62), 0x17181c);
    P.add(rbox(0.36, 0.3, 0.14, 0.06, 2), M(0, 0.84, -1.16, -0.18, 0, 0), 0x17181c);
    P.add(box(0.385, 0.02, 0.5), M(0, 0.725, -0.5), 0x8a1d18); // a stripe of red vinyl
    // belly pan and the painted cowl
    P.add(rbox(0.66, 0.26, 1.2, 0.1, 2), M(0, 0.36, 0.52), BLK);
    P.add(pillow(0.74, 0.36, 1.34, 12, 6), M(0, 0.46, 0.5), PAINT);
    P.add(box(0.75, 0.035, 0.9), M(0, 0.485, 0.5), 0x101113);
    [-1, 1].forEach((s) => {
      for (let i = 0; i < 3; i++) P.add(box(0.02, 0.03, 0.2), M(s * 0.335, 0.6 - i * 0.01, 0.3 + i * 0.24, 0, s * 0.12, 0), 0x101113); // vents
    });
    // headlight in a black nose, windshield, dash
    P.add(rbox(0.3, 0.16, 0.12, 0.05, 2), M(0, 0.66, 0.98, -0.5, 0, 0), BLK);
    G2.add(quad(0.22, 0.09), M(0, 0.665, 1.05, -0.5, 0, 0), new THREE.Color(0.5, 0.5, 0.45), UV_FLAT);
    P.add(box(0.46, 0.26, 0.015), M(0, 0.97, 0.36, -0.5, 0, 0), 0x3d5466);
    P.add(box(0.48, 0.02, 0.02), M(0, 1.085, 0.3, -0.5, 0, 0), 0x0c0c0e);
    [-1, 1].forEach((s) => P.add(box(0.02, 0.26, 0.02), M(s * 0.235, 0.97, 0.36, -0.5, 0, 0), 0x0c0c0e));
    P.add(rbox(0.36, 0.1, 0.2, 0.04, 2), M(0, 0.84, 0.2, -0.4, 0, 0), BLK);
    G2.add(quad(0.1, 0.04), M(0, 0.895, 0.185, -1.97, Math.PI, 0), new THREE.Color(0.4, 1.4, 0.8), UV_FLAT);
    // handlebars with big mitts on the grips
    P.add(cyl(0.022, 0.022, 0.3, 6), M(0, 0.93, 0.06, 0.45, 0, 0), 0x2f3136);
    P.add(cyl(0.016, 0.016, 0.7, 6), M(0, 1.06, 0.0, 0, 0, Math.PI / 2), 0x2f3136);
    [-1, 1].forEach((s) => {
      P.add(rbox(0.12, 0.13, 0.2, 0.05, 2), M(s * 0.33, 1.06, 0.03, 0, s * 0.2, 0), 0x7a3b1c);
      P.add(rbox(0.13, 0.14, 0.06, 0.03, 2), M(s * 0.33, 1.06, -0.08), 0xd8cbb0); // fleece cuff
    });
    // skis on their spindles, with shocks
    [-1, 1].forEach((s) => {
      const sx = s * 0.47;
      P.add(box(0.13, 0.03, 1.05), M(sx, 0.03, 0.95), 0x1b1b1e);
      P.add(box(0.13, 0.03, 0.26), M(sx, 0.095, 1.57, -0.55, 0, 0), 0x1b1b1e);
      P.add(box(0.03, 0.04, 0.9), M(sx, 0.06, 0.95), 0x2f3136);
      P.add(tube([[sx, 0.17, 1.66], [sx, 0.26, 1.5], [sx, 0.1, 1.3]], 0.012, 4, 8), M(), 0x2f3136);
      P.add(cyl(0.025, 0.025, 0.4, 6), M(sx - s * 0.06, 0.24, 0.95, 0, 0, s * 0.3), 0x2f3136);
      P.add(cyl(0.02, 0.02, 0.45, 5), M(s * 0.36, 0.34, 0.75, 0.6, 0, s * 0.75), 0x2f3136);
      P.add(cyl(0.02, 0.02, 0.45, 5), M(s * 0.36, 0.34, 1.12, -0.6, 0, s * 0.75), 0x2f3136);
      P.add(cyl(0.035, 0.035, 0.34, 7), M(s * 0.39, 0.4, 0.95, 0, 0, s * 0.55), 0xb4322a); // shock spring
    });
    // rear rack: a jerry can, a bedroll, both strapped down
    P.add(box(0.5, 0.025, 0.42), M(0, 0.55, -1.42), 0x2f3136);
    [-1, 1].forEach((s) => P.add(cyl(0.012, 0.012, 0.44, 4), M(s * 0.24, 0.6, -1.42, Math.PI / 2, 0, 0), 0x2f3136));
    P.add(rbox(0.17, 0.38, 0.3, 0.035, 2), M(-0.13, 0.76, -1.42), 0xa3251c);
    P.add(cyl(0.025, 0.025, 0.05, 6), M(-0.13, 0.97, -1.34), 0x1b1b1e);
    P.add(box(0.03, 0.04, 0.16), M(-0.13, 0.97, -1.47), 0xa3251c);
    P.add(cyl(0.1, 0.1, 0.4, 9), M(0.12, 0.67, -1.42, Math.PI / 2, 0, 0), 0x4f5a3a);
    [-0.1, 0.08].forEach((z) => P.add(new THREE.TorusGeometry(0.103, 0.008, 3, 10), M(0.12, 0.67, -1.42 + z), 0x1b1b1e));
    snowOn(0.24, 0.05, 0.36, M(0.12, 0.755, -1.42));
    G2.add(quad(0.12, 0.04), M(0, 0.5, -1.5, 0, Math.PI, 0), new THREE.Color(1.6, 0.12, 0.08), UV_FLAT); // tail light
    // a helmet left on the seat, goggles pushed up on it
    P.add(ball(0.15, 12, 8), M(0.02, 0.86, -0.42, 0, 0.5, 0, 1, 0.95, 1.12), 0xe6e2d6);
    P.add(box(0.26, 0.06, 0.08), M(0.07, 0.9, -0.31, 0, 0.5, 0), 0x1b1b1e);
    P.add(box(0.16, 0.045, 0.02), M(0.09, 0.9, -0.265, 0, 0.5, 0), 0xc8762a);
    // a flask on the running board
    P.add(cyl(0.04, 0.04, 0.24, 8), M(0.33, 0.47, -0.2), 0x8a8d93);
    P.add(cyl(0.035, 0.04, 0.05, 8), M(0.33, 0.6, -0.2), 0xa3251c);
    // snow dusting the cowl and the seat
    snowOn(0.4, 0.05, 0.5, M(0.06, 0.79, 0.62));
    snowOn(0.3, 0.05, 0.4, M(-0.03, 0.71, -0.86));
    // tow bar
    P.add(cyl(0.012, 0.012, 1.0, 4), M(0, 0.2, -2.05, Math.PI / 2 - 0.12, 0, 0), 0x8a8d93);
  });
  // the pulk: firewood, a crate, a tarp over the rest
  P.at(M(SLED.x, 0, SLED.z, 0, SLED.ry + 0.18, 0).multiply(M(0.1, 0, -3.25)), () => {
    P.add(rbox(0.66, 0.16, 1.5, 0.07, 2), M(0, 0.08, 0), 0x1f5fa8);
    P.add(rbox(0.6, 0.1, 0.3, 0.05, 2), M(0, 0.16, 0.74, -0.5, 0, 0), 0x1f5fa8);
    for (let i = 0; i < 7; i++) {
      const r = 0.06 + rnd() * 0.02,
        lz = -0.5 + (i % 3) * 0.14 + (i > 2 ? 0.07 : 0),
        ly = 0.22 + Math.floor(i / 3) * 0.115;
      P.add(cyl(r, r, 0.56, 6, true), M(0, ly, lz, 0, 0, Math.PI / 2), jit(0x3f2e22, 0.25));
      P.add(new THREE.CircleGeometry(r, 6), M(0.28, ly, lz, 0, Math.PI / 2, 0), jit(0xc9a474, 0.14));
    }
    P.add(box(0.46, 0.3, 0.4), M(0, 0.3, 0.3, 0, 0.1, 0), 0x8a6a45);
    [-1, 1].forEach((s) => P.add(box(0.48, 0.05, 0.02), M(0, 0.3 + s * 0.09, 0.505, 0, 0.1, 0), 0x6a4a31));
    P.add(rbox(0.56, 0.14, 0.5, 0.06, 2), M(0.02, 0.5, 0.26, 0, 0.1, 0.05), 0x4f5a3a);
    snowOn(0.4, 0.06, 0.34, M(0.02, 0.56, 0.26));
    snowOn(0.4, 0.05, 0.3, M(-0.05, 0.4, -0.35));
  });

  // ================================================================ small things along the shore
  // reeds and dry grass through the snow at the waterline
  for (let i = 0; i < 46; i++) {
    const z = -16 + (rnd() - 0.5) * 16,
      x = shoreX(z) + (rnd() - 0.2) * 1.3,
      y = Math.max(0, H(x, z)),
      n = 4 + ((rnd() * 5) | 0);
    for (let k = 0; k < n; k++) {
      const hgt = 0.35 + rnd() * 0.6,
        lean = (rnd() - 0.5) * 0.5;
      P.add(new THREE.ConeGeometry(0.012, hgt, 3), M(x + (rnd() - 0.5) * 0.3, y + hgt / 2 - 0.03, z + (rnd() - 0.5) * 0.3, lean, rnd() * 6, 0.25 + lean * 0.5), jit(0xb39a5c, 0.25));
    }
  }
  // boulders with caps of snow
  [
    [0.2, -17.6, 0.55],
    [-0.4, -16.6, 0.3],
    [2.2, -9.6, 0.4],
    [6.4, -6.2, 0.7],
    [-16.4, -70.5, 1.1],
    [-13.2, -71.2, 0.7],
  ].forEach(([x, z, r]) => {
    const y = Math.max(0, H(x, z));
    P.add(new THREE.IcosahedronGeometry(r, 1), M(x, y + r * 0.2, z, rnd(), rnd() * 6, rnd(), 1.2, 0.75, 1), jit(0x4a4b52, 0.15));
    snowOn(r * 1.9, r * 0.3, r * 1.6, M(x, y + r * 0.7, z));
  });

  // ================================================================ tracks and footprints (darkening decals)
  const decalTex = tex(256, 256, (g, w) => {
    g.clearRect(0, 0, w, w);
    // boot print in the lower left quarter
    const boot = (cx, cy) => {
      const gr = g.createRadialGradient(cx, cy, 2, cx, cy, 34);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.7, 'rgba(255,255,255,0.75)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.save();
      g.translate(cx, cy);
      g.scale(0.5, 1);
      g.beginPath();
      g.arc(0, -12, 34, 0, 6.283);
      g.fill();
      g.beginPath();
      g.arc(0, 30, 24, 0, 6.283);
      g.fill();
      g.restore();
    };
    boot(64, 190);
    // snowmobile track in the right half, tiles along v: two ski grooves and the lugged belt between
    for (let y = 0; y < 256; y++) {
      const lug = 0.55 + 0.45 * Math.sin((y / 256) * Math.PI * 2 * 8) ** 2;
      for (let x = 128; x < 256; x++) {
        const u = (x - 128) / 128;
        const ski = Math.exp(-(((u - 0.1) / 0.035) ** 2)) + Math.exp(-(((u - 0.9) / 0.035) ** 2));
        const belt = smooth(0.26, 0.33, u) * (1 - smooth(0.67, 0.74, u)) * lug * 0.8;
        g.fillStyle = `rgba(255,255,255,${Math.min(1, ski * 0.9 + belt)})`;
        g.fillRect(x, y, 1, 1);
      }
    }
  });
  decalTex.wrapT = THREE.RepeatWrapping;
  const gy = (x, z) => Math.max(0, H(x, z)) + 0.035;
  const steps = (pts, stride = 0.62) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], 0, p[1])));
    const len = curve.getLength(),
      n = Math.floor(len / stride);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n,
        p = curve.getPointAt(u),
        tn = curve.getTangentAt(u),
        s = i % 2 ? 1 : -1,
        x = p.x - tn.z * s * 0.11 + (rnd() - 0.5) * 0.05,
        z = p.z + tn.x * s * 0.11 + (rnd() - 0.5) * 0.05;
      const q = quad(0.2, 0.36);
      q.rotateX(-Math.PI / 2);
      D.add(q, M(x, gy(x, z), z, 0, Math.atan2(tn.x, tn.z) + Math.PI + s * 0.12, 0), 0x6f86b4, [0, 0.5, 0.5, -0.5]);
    }
  };
  const trackStrip = (pts, width = 1.06) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], 0, p[1])));
    const len = curve.getLength(),
      n = Math.ceil(len / 0.35),
      pos = [],
      uv = [],
      idx = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        p = curve.getPointAt(u),
        tn = curve.getTangentAt(u);
      for (const s of [-1, 1]) {
        const x = p.x - tn.z * s * width * 0.5,
          z = p.z + tn.x * s * width * 0.5;
        pos.push(x, gy(x, z), z);
        uv.push(s < 0 ? 0.5 : 1, (u * len) / 1.1);
      }
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    D.add(g, M(), 0xa9b9d6);
  };
  const smF = new THREE.Vector3(0, 0, 1).applyMatrix4(new THREE.Matrix4().extractRotation(smM)); // where the machine points
  // the machine came out from the shore by the boat, swung past the hut and pulled up here
  trackStrip([
    [6.5, -9.5],
    [3.6, -8.4],
    [0.6, -6.6],
    [-1.6, -5.2],
    [-3.2, -3.4],
    [SLED.x - smF.x * 5.4 - 0.5, SLED.z - smF.z * 5.4],
    [SLED.x - smF.x * 3.2, SLED.z - smF.z * 3.2],
    [SLED.x - smF.x * 0.6, SLED.z - smF.z * 0.6],
  ]);
  // an older, fainter loop out towards the middle of the lake
  trackStrip([
    [-3.2, -3.4],
    [-7, -8],
    [-12, -22],
    [-9, -40],
    [4, -52],
  ]);
  const cabP = (x, z) => {
    const v = new THREE.Vector3(x, 0, z).applyMatrix4(cabM);
    return [v.x, v.z];
  };
  const dockP = (x, z) => {
    const v = new THREE.Vector3(x, 0, z).applyMatrix4(dockM);
    return [v.x, v.z];
  };
  const hutP = (x, z) => {
    const v = new THREE.Vector3(x, 0, z).applyMatrix4(hutM);
    return [v.x, v.z];
  };
  steps([cabP(-1.25, 3.6), cabP(-1.6, 5.2), [2.6, -14.2], dockP(0.1, 0.2)]); // door -> dock
  steps([cabP(-1.6, 3.5), cabP(-3.2, 3.2), cabP(-3.7, 1.6)]); // door -> chopping block
  steps([dockP(0.35, dLen + 0.5), [-1.9, -5.4], [-2.5, -7.4], hutP(1.5, 0.9)]); // ladder -> hut
  steps([hutP(1.35, 0.5), hutP(1.7, 1.2)]);
  steps([hutP(1.6, 1.9), [-1.0, -4.5], [0.4, -0.5], [SLED.x + 1.0, SLED.z - 0.2]]); // hut -> snowmobile

  // ================================================================ materials and meshes
  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  matte.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix*vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp;\n${GLSL_NOISE}`)
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= .86 + .26*vn(vec2((vWp.x + vWp.z)*26., vWp.y*3.5))*vn(vWp.xz*7. + vWp.y*5.);',
      );
  };
  matte.customProgramCacheKey = () => 'aurora-matte';
  const lampTex = tex(512, 512, (g, w) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, w);
    const cell = (x, y, s, fn) => {
      g.save();
      g.translate(x, y);
      g.beginPath();
      g.rect(0, 0, s, s);
      g.clip();
      fn(s);
      g.restore();
    };
    // cabin window (top left on the canvas = v 0.5..1): a warm room, curtains, a lamp, a plant on the sill
    cell(0, 0, 256, (s) => {
      const gr = g.createRadialGradient(s * 0.55, s * 0.4, 10, s * 0.5, s * 0.5, s * 0.8);
      gr.addColorStop(0, '#fff2d0');
      gr.addColorStop(0.5, '#e9b56a');
      gr.addColorStop(1, '#7a4a22');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(70,30,14,0.55)'; // shelf with books across the back wall
      g.fillRect(0, s * 0.3, s, 5);
      for (let i = 0; i < 16; i++) {
        g.fillStyle = ['#6a2a1c', '#2f4a3a', '#8a6a2a', '#3a2a4a'][i % 4];
        g.fillRect(14 + i * 9 + (i > 7 ? 60 : 0), s * 0.3 - 26 - (i % 3) * 5, 7, 26 + (i % 3) * 5);
      }
      g.fillStyle = '#fff8e0'; // the lamp
      g.beginPath();
      g.moveTo(s * 0.5, s * 0.46);
      g.lineTo(s * 0.68, s * 0.46);
      g.lineTo(s * 0.63, s * 0.34);
      g.lineTo(s * 0.55, s * 0.34);
      g.fill();
      g.fillStyle = '#3a2416';
      g.fillRect(s * 0.585, s * 0.46, 5, s * 0.3);
      // curtains, gathered at the sides
      for (const sx of [0, 1]) {
        const cg = g.createLinearGradient(sx ? s : 0, 0, sx ? s * 0.72 : s * 0.28, 0);
        cg.addColorStop(0, 'rgba(150,40,30,0.95)');
        cg.addColorStop(0.8, 'rgba(190,70,40,0.85)');
        cg.addColorStop(1, 'rgba(190,70,40,0)');
        g.fillStyle = cg;
        g.beginPath();
        g.moveTo(sx ? s : 0, 0);
        g.lineTo(sx ? s * 0.62 : s * 0.38, 0);
        g.quadraticCurveTo(sx ? s * 0.8 : s * 0.2, s * 0.5, sx ? s * 0.9 : s * 0.1, s);
        g.lineTo(sx ? s : 0, s);
        g.fill();
      }
      g.fillStyle = '#16301c'; // geranium on the sill
      for (let i = 0; i < 9; i++) {
        g.beginPath();
        g.ellipse(s * 0.3 + Math.cos(i * 0.7) * 22, s * 0.8 - Math.abs(Math.sin(i * 0.7)) * 30, 13, 8, i, 0, 6.283);
        g.fill();
      }
      g.fillStyle = '#6a2a1c';
      g.fillRect(s * 0.25, s * 0.84, 28, s * 0.16);
      // frost creeping in from the corners of the glass
      for (const [cx, cy] of [[0, s], [s, s], [0, 0], [s, 0]]) {
        const fg = g.createRadialGradient(cx, cy, 0, cx, cy, s * 0.36);
        fg.addColorStop(0, 'rgba(225,238,250,0.6)');
        fg.addColorStop(1, 'rgba(225,238,250,0)');
        g.fillStyle = fg;
        g.fillRect(0, 0, s, s);
      }
    });
    // hut window: the fisherman on his stool, bent over the hole
    cell(256, 0, 256, (s) => {
      const gr = g.createRadialGradient(s * 0.7, s * 0.3, 6, s * 0.5, s * 0.5, s * 0.8);
      gr.addColorStop(0, '#fff0c4');
      gr.addColorStop(0.45, '#e6a650');
      gr.addColorStop(1, '#6a3a18');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(30,16,8,0.92)';
      g.beginPath(); // body
      g.ellipse(s * 0.36, s * 0.78, s * 0.2, s * 0.3, -0.15, 0, 6.283);
      g.fill();
      g.beginPath(); // head and cap with ear flaps
      g.arc(s * 0.42, s * 0.4, s * 0.1, 0, 6.283);
      g.fill();
      g.fillRect(s * 0.3, s * 0.3, s * 0.25, s * 0.06);
      g.fillRect(s * 0.3, s * 0.36, s * 0.05, s * 0.12);
      g.lineWidth = 9;
      g.strokeStyle = 'rgba(30,16,8,0.92)';
      g.beginPath(); // arm and the short rod
      g.moveTo(s * 0.44, s * 0.62);
      g.lineTo(s * 0.62, s * 0.7);
      g.stroke();
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(s * 0.6, s * 0.7);
      g.lineTo(s * 0.86, s * 0.58);
      g.lineTo(s * 0.86, s);
      g.stroke();
      for (const [cx, cy] of [[0, s], [s, s], [0, 0], [s, 0]]) {
        const fg = g.createRadialGradient(cx, cy, 0, cx, cy, s * 0.4);
        fg.addColorStop(0, 'rgba(225,238,250,0.6)');
        fg.addColorStop(1, 'rgba(225,238,250,0)');
        g.fillStyle = fg;
        g.fillRect(0, 0, s, s);
      }
    });
    // flat white (bottom left) and the radio dial beside it
    g.fillStyle = '#fff';
    g.fillRect(0, 512 - 128, 128, 128);
    const dg = g.createLinearGradient(128, 0, 384, 0);
    dg.addColorStop(0, '#ffd28a');
    dg.addColorStop(1, '#fff1cf');
    g.fillStyle = dg;
    g.fillRect(128, 512 - 128, 256, 128);
    g.fillStyle = '#5a3a1a';
    for (let i = 0; i < 22; i++) g.fillRect(140 + i * 11, 512 - (i % 5 ? 70 : 90), 2, i % 5 ? 22 : 42);
    g.fillStyle = '#c8261a';
    g.fillRect(282, 512 - 110, 4, 96);
  });
  const lampMat = new THREE.MeshBasicMaterial({ map: lampTex, vertexColors: true });
  const auxMat = new THREE.MeshBasicMaterial({ map: lampTex, vertexColors: true });
  const decalMat = new THREE.MeshStandardMaterial({ map: decalTex, vertexColors: true, roughness: 1, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });

  const propMesh = P.mesh(matte);
  propMesh.castShadow = propMesh.receiveShadow = true;
  propMesh.layers.enable(1);
  const lampMesh = G.mesh(lampMat);
  lampMesh.layers.enable(1);
  lampMesh.userData.noAO = true;
  const auxMesh = G2.mesh(auxMat);
  auxMesh.userData.noAO = true;
  const decalMesh = D.mesh(decalMat);
  decalMesh.userData.noAO = true;
  decalMesh.receiveShadow = true;
  decalMesh.renderOrder = 2;
  [propMesh, lampMesh, auxMesh, decalMesh].forEach((m) => {
    m.userData.dyn = true;
    scene.add(m);
  });

  // ---- three warm practical lights: the porch, the lantern at the end of the dock, the one by the hut
  const mkLight = (p, dist) => {
    const l = new THREE.PointLight(0xffa24a, 0, dist, 1.8);
    l.position.copy(p);
    l.layers.enable(1);
    scene.add(l);
    return l;
  };
  const porchL = mkLight(lights.porch, 16),
    dockL = mkLight(lights.dock.clone().add(new THREE.Vector3(0, 0.15, 0)), 11),
    hutL = mkLight(lights.hut.clone().add(new THREE.Vector3(0.1, 0.25, 0.2)), 10);
  if (!ctx.quality.lights) dockL.distance = 0.01; // low tier: keep the count (no recompile), spend nothing

  const api = {
    lights,
    hole: hole1,
    triangles: propMesh.geometry.attributes.position.count / 3,
    update(t, dt, env, s) {
      const lamp = 1 - smooth(-3.5, 2.5, s.el); // the lamps come on as the sun goes
      const fl = 1 + 0.04 * Math.sin(t * 9.1) * Math.sin(t * 5.3) + 0.03 * Math.sin(t * 2.3);
      const lv = lerp(0.05, 1, lamp) * (1 + 0.25 * s.pulse);
      lampMat.color.setScalar(lv * fl);
      porchL.intensity = lamp * 9 * fl * (1 + 0.3 * s.pulse);
      dockL.intensity = lamp * 5.5 * (2 - fl);
      hutL.intensity = lamp * 5 * fl;
      // the radio dial breathes with the music; the machine's lamps blink once on a handover
      auxMat.color.setScalar(lerp(0.25, 1, lamp) * (0.7 + 0.3 * s.energy * (0.6 + 0.4 * Math.sin(t * 3.1))) + 2.2 * s.pulse);
    },
  };
  return api;
}
