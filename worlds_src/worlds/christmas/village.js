// Christmas: the buildings. Chalets with shop fronts, balconies and smoking chimneys, the cocoa stall,
// the chapel with its clock, and the far houses up the valley side.
import * as THREE from 'three';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRnd, hourWindow } from '../../kit.js';
import { H, n2, FOG_PARS, TAU } from './shared.js';
import { wreath } from './tree.js';

const fr = (x) => x - Math.floor(x);
/** How lit a window is at hour h (0..1). Mirrors the GLSL in the window shader exactly. */
export function winOn(h, s, kind) {
  if (kind === 1) return Math.max(0.3, hourWindow(h, 15.4, 23.6, 0.8));
  if (kind === 2) return hourWindow(h, 15.8, 22.8, 1);
  const eve = hourWindow(h, 15.5 + fr(s * 3.7) * 2.2, 21.4 + fr(s * 7.3) * 3.6, 0.5);
  const morn = hourWindow(h, 5.9 + fr(s * 5.1) * 1.3, 8.7, 0.5) * (fr(s * 11.3) > 0.45 ? 1 : 0);
  const owl = fr(s * 13.7) < 0.12 ? 1 : 0;
  return Math.max(eve, morn, owl * hourWindow(h, 15, 9, 1));
}
const CELL = (i) => [(i % 4) * 0.25, 0.75 - Math.floor(i / 4) * 0.25, 0.25, 0.25];
const RECT = { bakery: [0, 0.25, 0.5, 0.25], toys: [0.5, 0.25, 0.5, 0.25], chapel: [0, 0, 0.125, 0.25], far: [0.15625, 0.125, 0.09375, 0.09375] };

export function makeWindows(S) {
  const { U, T } = S;
  const list = [];
  return {
    /** Glass in the builder's current frame at (lx,ly,lz), facing local yaw `ry`. */
    add(lx, ly, lz, w, h, ry, rect, seed, kind = 0) {
      list.push({ m: S.B.mat4(lx, ly, lz, w, h, 1, 0, ry, 0), rect, seed, kind });
    },
    build(parent) {
      const g = new THREE.PlaneGeometry(1, 1);
      const rect = new Float32Array(list.length * 4),
        seed = new Float32Array(list.length * 2);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTex: { value: T.win }, uHour: U.uHour, uTime: U.uTime, uSky: U.uSkyRef, uWarm: U.uWinGain, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
        vertexShader: `attribute vec4 aRect; attribute vec2 aSeed; uniform float uHour, uTime; varying vec2 vUv, vP; varying float vOn, vD;
          float hwin(float h, float a, float b, float f){ float len = mod(b - a, 24.), x = mod(h - a, 24.); float d = x <= len ? min(x, len - x) : -min(x - len, 24. - x); return smoothstep(-f*.5, f*.5, d); }
          float winOn(float h, float s, float kind){
            if (kind > .5 && kind < 1.5) return max(.3, hwin(h, 15.4, 23.6, .8));
            if (kind > 1.5 && kind < 2.5) return hwin(h, 15.8, 22.8, 1.);
            float eve = hwin(h, 15.5 + fract(s*3.7)*2.2, 21.4 + fract(s*7.3)*3.6, .5);
            float morn = hwin(h, 5.9 + fract(s*5.1)*1.3, 8.7, .5)*step(.45, fract(s*11.3));
            float owl = step(fract(s*13.7), .12);
            return max(max(eve, morn), owl*hwin(h, 15., 9., 1.)); }
          void main(){ vP = uv; vUv = aRect.xy + uv*aRect.zw;
            float fl = 1. + .05*sin(uTime*6.3 + aSeed.x*50.)*step(.6, fract(aSeed.x*9.1)) + .03*sin(uTime*2.1 + aSeed.x*17.);
            vOn = winOn(uHour, aSeed.x, aSeed.y)*fl;
            vec4 mv = modelViewMatrix*instanceMatrix*vec4(position, 1.); vD = -mv.z; gl_Position = projectionMatrix*mv; }`,
        fragmentShader: `uniform sampler2D uTex; uniform vec3 uSky; uniform float uWarm; varying vec2 vUv, vP; varying float vOn, vD; ${FOG_PARS}
          void main(){ vec3 t = texture2D(uTex, vUv).rgb;
            vec3 lit = t*vec3(1.5, 1.12, .72)*uWarm;
            vec3 dark = vec3(.035,.045,.06) + uSky*(.2 + .5*smoothstep(.2, .9, vP.y)) + t*.05;
            gl_FragColor = vec4(xFog(mix(dark, lit, clamp(vOn, 0., 1.2)), vD), 1.); }`,
      });
      const im = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach((w, i) => {
        im.setMatrixAt(i, w.m);
        rect.set(w.rect, i * 4);
        seed[i * 2] = w.seed;
        seed[i * 2 + 1] = w.kind;
      });
      g.setAttribute('aRect', new THREE.InstancedBufferAttribute(rect, 4));
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 2));
      im.userData.noAO = true;
      im.userData.dyn = true;
      im.frustumCulled = false;
      parent.add(im);
      return im;
    },
  };
}

/** Thick, sagging slab of roof snow. Local frame: x across the slope (length L), z along the eave (depth D). */
function snowSlab(S, m4, L, thick, D, seed) {
  const g = new THREE.BoxGeometry(L, thick, D, Math.max(6, Math.round(L * 2.5)), 2, Math.max(8, Math.round(D * 2)));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const ex = Math.min(1, (L / 2 - Math.abs(x)) / 0.3),
      ez = Math.min(1, (D / 2 - Math.abs(z)) / 0.3),
      edge = Math.min(ex, ez);
    if (y > 0) {
      y += thick * (0.5 * (n2(x * 1.3 + seed, z * 1.3) - 0.5) + 0.25 * (n2(x * 4 + seed, z * 4 + 3) - 0.5));
      y -= thick * 0.55 * (1 - Math.sqrt(Math.max(0, edge)));
    } else if (y < 0) {
      // the lip curls over the eave and the verge
      if (ex < 1) y -= 0.1 * (1 - ex) * (0.5 + n2(z * 3 + seed, 1));
      if (ez < 1) y -= 0.07 * (1 - ez) * (0.5 + n2(x * 3 + seed, 5));
    }
    if (Math.abs(y) < thick * 0.25 || y > 0) {
      x += Math.sign(x) * 0.07 * (1 - ex) * (0.4 + n2(z * 2.3 + seed, 9));
      z += Math.sign(z) * 0.05 * (1 - ez) * (0.4 + n2(x * 2.3 + seed, 2));
    }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, S.M.snow);
  mesh.applyMatrix4(m4);
  mesh.castShadow = mesh.receiveShadow = true;
  S.scene.add(mesh);
}

/** A flat board from the sign atlas (rect in canvas pixels of the 1024 x 512 sheet), in the builder's frame. */
function sign(S, lx, ly, lz, w, h, ry, px, twoSided) {
  const g = new THREE.PlaneGeometry(1, 1);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (px[0] + uv.getX(i) * px[2]) / 1024, 1 - (px[1] + (1 - uv.getY(i)) * px[3]) / 512);
  const m = new THREE.Mesh(g, S.M.sign);
  m.applyMatrix4(S.B.mat4(lx, ly, lz, w, h, 1, 0, ry, 0));
  S.scene.add(m);
  if (twoSided) {
    const m2 = new THREE.Mesh(g.clone(), S.M.sign);
    m2.applyMatrix4(S.B.mat4(lx, ly, lz, w, h, 1, 0, ry + Math.PI, 0));
    S.scene.add(m2);
  }
}

function icicles(S, r, x, y, z0, z1, big = 1) {
  for (let z = z0; z < z1; z += 0.1 + r() * 0.22) {
    if (r() < 0.25) {
      z += 0.3 * r();
      continue;
    }
    const len = (0.12 + Math.pow(r(), 2) * 0.55) * big;
    S.B.cone('ice', x, y - len / 2, z, 0.035 + len * 0.07, len, 0.035 + len * 0.07, null, Math.PI);
  }
}

/** One window with frame, sill, shutters and its lid of snow. Wall plane at local z = lz, facing yaw ry. */
function windowUnit(S, lx, ly, lz, w, h, ry, cell, seed, shut) {
  const { B } = S;
  B.push(lx, ly, lz, ry);
  S.wins.add(0, 0, 0.02, w, h, 0, cell, seed, 0);
  const t = 0.08;
  B.box('paint', 0, h / 2 + t / 2, 0.03, w + 2 * t, t, 0.07, 0xe9e2d0);
  B.box('paint', 0, -h / 2 - t / 2, 0.03, w + 2 * t, t, 0.07, 0xe9e2d0);
  B.box('paint', -w / 2 - t / 2, 0, 0.03, t, h, 0.07, 0xe9e2d0);
  B.box('paint', w / 2 + t / 2, 0, 0.03, t, h, 0.07, 0xe9e2d0);
  B.box('trim', 0, -h / 2 - t - 0.03, 0.09, w + 0.3, 0.06, 0.2);
  B.rbox('snow', 0, -h / 2 - t + 0.05, 0.1, w + 0.26, 0.11, 0.2);
  if (shut !== null) {
    for (const sg of [-1, 1]) {
      B.box('paint', sg * (w / 2 + t + w * 0.25), 0, 0.035, w * 0.5, h + 0.04, 0.05, shut);
      for (let k = 0; k < 2; k++) B.box('paint', sg * (w / 2 + t + w * 0.25), (k - 0.5) * h * 0.55, 0.062, w * 0.4, 0.05, 0.02, 0x20140c);
    }
  }
  B.pop();
}

export function chalet(S, o) {
  const { B, glows, pools } = S;
  const r = makeRnd(o.seed);
  const { w, d, h1, h2 = 0, pitch = 0.47 } = o;
  const ov = 0.9,
    ovz = 0.95,
    base = 0.7;
  B.push(o.x, H(o.x, o.z) - 0.12, o.z, o.ry);
  const top = base + h1 + h2,
    gh = (w / 2 + 0.07) * Math.tan(pitch),
    run = w / 2 + ov,
    L = run / Math.cos(pitch);
  // ---- shell
  B.box('stone', 0, base / 2 - 0.1, 0, w + 0.2, base + 0.2, d + 0.2);
  B.box('plaster', 0, base + h1 / 2, 0, w, h1, d);
  if (h2 > 0) B.box('wood', 0, base + h1 + h2 / 2, 0, w + 0.14, h2, d + 0.14);
  B.box('trim', 0, base + h1, 0, w + 0.2, 0.16, d + 0.2);
  B.gable('wood', 0, top, 0, w + 0.14, gh, d + 0.14);
  // corner posts and plank shadow lines on the timber floor
  if (h2 > 0) for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box('trim', (sx * (w + 0.14)) / 2, base + h1 + h2 / 2, (sz * (d + 0.14)) / 2, 0.2, h2, 0.2);
  // ---- roof: two decks, purlins poking out under the verge, barge boards, and the snow on top
  const slabY = (xc) => top + gh - Math.abs(xc) * Math.tan(pitch) + 0.1;
  for (const sg of [-1, 1]) {
    const xc = (sg * run) / 2;
    B.box('trim', xc, slabY(xc), 0, L, 0.14, d + 2 * ovz, null, 0, 0, -sg * pitch);
    B.box('trim', xc, slabY(xc) - 0.02, d / 2 + ovz - 0.03, L, 0.26, 0.07, 0x3a2414, 0, 0, -sg * pitch);
    const thick = 0.34 + 0.12 * r();
    snowSlab(S, B.mat4(xc + sg * Math.sin(pitch) * (thick / 2 + 0.07), slabY(xc) + Math.cos(pitch) * (thick / 2 + 0.07), 0, 1, 1, 1, 0, 0, -sg * pitch), L + 0.1, thick, d + 2 * ovz + 0.12, o.seed + sg);
    const ey = top + gh - run * Math.tan(pitch) + 0.02;
    icicles(S, r, sg * (run + 0.02), ey, -d / 2 - ovz + 0.1, d / 2 + ovz - 0.1, 1.2);
    for (const f of [0.34, 0.72]) B.box('trim', sg * run * f, slabY(sg * run * f) - 0.2, 0, 0.16, 0.2, d + 2 * ovz - 0.16);
  }
  B.box('trim', 0, top + gh - 0.06, 0, 0.18, 0.22, d + 2 * ovz - 0.1);
  B.lump('snow', 0, top + gh + 0.32, 0, 0.9, 0.4, d + 2 * ovz + 0.1);
  // ---- chimney with its cap of snow; smoke rises from it
  {
    const cx = (o.chim || 0.45) * (w / 2),
      cz = (o.chimZ !== undefined ? o.chimZ : -0.12) * d,
      cy = slabY(cx);
    B.box('plaster', cx, cy + 0.6, cz, 0.72, 1.8, 0.72, 0xcfc6b6);
    B.box('stone', cx, cy + 1.54, cz, 0.9, 0.12, 0.9);
    B.lump('snow', cx, cy + 1.6, cz, 0.95, 0.3, 0.95);
    B.lump('snow', cx, cy + 0.36, cz + 0.36, 1.0, 0.5, 0.5);
    const p = B.world(cx, cy + 1.75, cz);
    S.smoke.push({ p: [p.x, p.y, p.z], k: 0, s: 1 });
  }
  const shut = o.shut === undefined ? 0x2f5a3a : o.shut;
  const fz = d / 2;
  let cell = o.seed % 8;
  const nextCell = () => CELL(cell++ % 8);
  // ---- ground floor front
  const doorX = o.doorX !== undefined ? o.doorX : 0;
  const door = () => {
    B.box('paint', doorX, base + 1.02, fz + 0.03, 0.96, 2.04, 0.07, o.door || 0x6b2a1e);
    for (let k = 0; k < 2; k++) B.box('paint', doorX, base + 0.6 + k * 0.9, fz + 0.07, 0.7, 0.62, 0.02, 0x4a1c14);
    B.box('trim', doorX, base + 2.1, fz + 0.03, 1.2, 0.12, 0.12);
    for (const sg of [-1, 1]) B.box('trim', doorX + sg * 0.54, base + 1.02, fz + 0.03, 0.1, 2.1, 0.12);
    B.sph('gold', doorX + 0.34, base + 1.0, fz + 0.09, 0.07, 0.07, 0.07);
    B.box('stone', doorX, base - 0.12, fz + 0.45, 1.6, 0.3, 0.9);
    B.rbox('snow', doorX - 0.5, base + 0.08, fz + 0.5, 0.55, 0.12, 0.8);
    wreath(S, doorX, base + 1.55, fz + 0.08, 0.24);
    // a lantern by the door
    const lx = doorX + (doorX > 0 ? -0.85 : 0.85);
    B.box('metal', lx, base + 1.95, fz + 0.12, 0.05, 0.05, 0.24);
    B.box('metal', lx, base + 1.78, fz + 0.2, 0.17, 0.26, 0.17);
    const p = B.world(lx, base + 1.76, fz + 0.3);
    glows.push({ p: [p.x, p.y, p.z], c: [1, 0.62, 0.26], size: 0.7, grp: 2, ph: 0, seed: r() });
    const g = B.world(lx, 0.15, fz + 1.2);
    pools.push({ p: [g.x, H(g.x, g.z) + 0.9, g.z], c: [1, 0.55, 0.22], i: 1.3, r: 1.5, kind: 9, seed: 0 });
  };
  door();
  if (o.shop) {
    const sx = o.shopX !== undefined ? o.shopX : -w * 0.22,
      sw = o.shopW || 2.7,
      sh = 1.5,
      sy = base + 1.32;
    B.push(sx, sy, fz, 0);
    const seed = r();
    S.wins.add(0, 0, 0.03, sw, sh, 0, RECT[o.shop], seed, 1);
    B.box('trim', 0, sh / 2 + 0.07, 0.04, sw + 0.3, 0.14, 0.1);
    B.box('trim', 0, -sh / 2 - 0.07, 0.07, sw + 0.4, 0.14, 0.2);
    for (const sg of [-1, 1]) B.box('trim', sg * (sw / 2 + 0.08), 0, 0.04, 0.15, sh + 0.2, 0.1);
    B.rbox('snow', 0, -sh / 2 + 0.03, 0.12, sw + 0.3, 0.1, 0.2);
    // awning with snow sagging on it
    B.box('stripe', 0, sh / 2 + 0.42, 0.62, sw + 0.5, 0.05, 1.3, null, 0.42);
    B.box('stripe', 0, sh / 2 + 0.1, 1.2, sw + 0.5, 0.2, 0.03);
    B.lump('snow', 0, sh / 2 + 0.53, 0.55, sw + 0.3, 0.26, 1.0, null, 0.42);
    for (const sg of [-1, 1]) B.box('metal', sg * (sw / 2 + 0.2), sh / 2 + 0.35, 0.6, 0.03, 0.03, 1.25, null, 0.42);
    B.pop();
    sign(S, sx, base + h1 - 0.02, fz + 0.09, Math.min(sw + 0.5, 3.3), 0.62, 0, o.shop === 'bakery' ? [0, 0, 512, 128] : [512, 0, 512, 128]);
    B.box('trim', sx, base + h1 - 0.02, fz + 0.05, Math.min(sw + 0.5, 3.3) + 0.14, 0.74, 0.07);
    // hanging sign on a bracket at the corner
    const hx = o.hangX !== undefined ? o.hangX : w / 2 - 0.3;
    B.box('metal', hx, base + h1 + 0.2, fz + 0.55, 0.04, 0.04, 1.1);
    B.box('metal', hx, base + h1 - 0.05, fz + 0.3, 0.03, 0.03, 0.7, null, 0.75);
    B.box('trim', hx, base + h1 - 0.25, fz + 0.72, 0.05, 0.66, 0.66);
    sign(S, hx + 0.03, base + h1 - 0.25, fz + 0.72, 0.6, 0.6, Math.PI / 2, o.shop === 'bakery' ? [512, 128, 256, 256] : [768, 128, 256, 256], false);
    sign(S, hx - 0.03, base + h1 - 0.25, fz + 0.72, 0.6, 0.6, -Math.PI / 2, o.shop === 'bakery' ? [512, 128, 256, 256] : [768, 128, 256, 256], false);
    B.rbox('snow', hx, base + h1 + 0.25, fz + 0.6, 0.12, 0.09, 0.95);
    const g = B.world(sx, 0, fz + 1.9);
    pools.push({ p: [g.x, H(g.x, g.z) + 1.1, g.z], c: [1, 0.6, 0.26], i: 3.2, r: 2.4, kind: 1, seed });
    // crates and a sack by the shop wall
    B.box('wood', sx - sw / 2 - 0.55, base + 0.14, fz + 0.35, 0.6, 0.42, 0.45, 0xb08a5a, 0, 0.2);
    B.box('wood', sx - sw / 2 - 0.5, base + 0.5, fz + 0.33, 0.5, 0.3, 0.4, 0xc09a6a, 0, -0.15);
  } else {
    for (const sg of [-1, 1]) {
      const seed = r();
      windowUnit(S, doorX + sg * w * 0.3, base + 1.45, fz, 0.95, 1.15, 0, nextCell(), seed, shut);
      const g = B.world(doorX + sg * w * 0.3, 0, fz + 1.6);
      pools.push({ p: [g.x, H(g.x, g.z) + 1.0, g.z], c: [1, 0.6, 0.26], i: 1.6, r: 1.8, kind: 0, seed });
    }
  }
  // ---- upper floor front, balcony
  if (h2 > 0) {
    const uy = base + h1 + h2 * 0.52;
    for (const fx of o.upper || [-0.3, 0.3]) windowUnit(S, fx * w, uy, fz + 0.07, 0.9, 1.1, 0, nextCell(), r(), shut);
    if (o.balcony) {
      const by = base + h1 + 0.02,
        bd = 1.05,
        bz = fz + bd / 2,
        bw = w + 0.3;
      B.box('trim', 0, by, bz, bw, 0.12, bd);
      for (let k = 0; k <= 4; k++) {
        const px = (k / 4 - 0.5) * (bw - 0.12);
        B.box('trim', px, by + 0.5, fz + bd - 0.06, 0.1, 1.0, 0.1);
        B.box('trim', px, by - 0.3, fz + bd * 0.5, 0.1, 0.1, bd * 1.0, null, -0.55);
      }
      B.box('trim', 0, by + 1.0, fz + bd - 0.06, bw, 0.08, 0.13);
      B.box('trim', 0, by + 0.2, fz + bd - 0.06, bw, 0.06, 0.06);
      const nb = Math.floor(bw / 0.21);
      for (let k = 0; k < nb; k++) B.box('wood', (k + 0.5 - nb / 2) * 0.21, by + 0.6, fz + bd - 0.06, 0.15, 0.74, 0.035, 0xd0b090);
      B.rbox('snow', 0, by + 1.09, fz + bd - 0.06, bw + 0.05, 0.14, 0.22);
      B.rbox('snow', 0, by + 0.1, fz + bd - 0.25, bw - 0.2, 0.12, 0.5);
      for (let k = 0; k < Math.floor(bw / 0.26); k++) {
        const px = (k * 0.26 - bw / 2 + 0.13) * 0.98,
          sag = 0.07 * Math.sin((k % 6) * (Math.PI / 6)) ;
        const p = B.world(px, by + 0.93 - sag, fz + bd + 0.03);
        glows.push({ p: [p.x, p.y, p.z], c: [1, 0.74, 0.4], size: 0.22, grp: 1, ph: k, seed: r() });
      }
      const g = B.world(0, 0, fz + 2.4);
      pools.push({ p: [g.x, H(g.x, g.z) + 1.4, g.z], c: [1, 0.66, 0.34], i: 1.3, r: 2.6, kind: 9, seed: 0 });
    }
  }
  // gable window + little heart-cut vent
  windowUnit(S, 0, top + gh * 0.36, fz + 0.07, 0.62, 0.72, 0, nextCell(), r(), null);
  // ---- side walls
  for (const sg of [-1, 1]) {
    if (o.sides !== undefined && o.sides !== sg) continue;
    const ry = (sg * Math.PI) / 2;
    for (const fzz of [-0.25, 0.22]) {
      windowUnit(S, sg * (w / 2), base + 1.45, fzz * d, 0.9, 1.1, ry, nextCell(), r(), shut);
      if (h2 > 0) windowUnit(S, sg * (w / 2 + 0.07), base + h1 + h2 * 0.52, fzz * d, 0.85, 1.05, ry, nextCell(), r(), shut);
    }
  }
  // ---- firewood stacked under the eave, skis left by the door
  {
    const sgn = o.woodSide || 1;
    B.box('logpile', sgn * (w / 2 + 0.3), base + 0.55, -d * 0.1, 0.55, 1.3, d * 0.5, null, 0, sgn > 0 ? 0 : Math.PI);
    B.rbox('snow', sgn * (w / 2 + 0.3), base + 1.25, -d * 0.1, 0.62, 0.16, d * 0.5 + 0.08);
  }
  if (o.skis !== false) {
    const kx = doorX + (doorX > 0 ? 1 : -1) * -1.25;
    for (let k = 0; k < 2; k++) B.box('paint', kx + k * 0.13, base + 0.85, fz + 0.16, 0.09, 1.9, 0.025, k ? 0x2a62b8 : 0x2a62b8, -0.13, 0, 0.03 * (k ? 1 : -1));
    for (let k = 0; k < 2; k++) B.cyl('metal', kx + 0.34 + k * 0.07, base + 0.6, fz + 0.15, 0.025, 1.3, 0.025, null, -0.16, 0, 0.05);
  }
  // lights along the verge
  if (o.eaveLights) {
    const n = Math.floor(L / 0.3);
    for (const sg of [-1, 1])
      for (let k = 1; k < n; k++) {
        const xx = (sg * run * k) / n;
        const p = B.world(xx, slabY(xx) - 0.2 - 0.05 * Math.sin((k % 5) * 0.63), d / 2 + ovz + 0.03);
        glows.push({ p: [p.x, p.y, p.z], c: k % 2 ? [1, 0.74, 0.4] : [1, 0.6, 0.3], size: 0.24, grp: 1, ph: k + (sg > 0 ? n : 0), seed: r() });
      }
  }
  B.pop();
}

/** The cocoa stall: a little open hut with a counter, lanterns, a steaming pot and a chalk board. */
export function stall(S, x, z, ry) {
  const { B, glows, pools } = S;
  const r = makeRnd(61);
  B.push(x, H(x, z) - 0.03, z, ry);
  const w = 2.7,
    d = 1.7;
  // floor, back and side walls, counter
  B.box('wood', 0, 0.06, 0, w, 0.12, d, 0xa88a68);
  B.box('paintLit', 0, 2.44, 0.0, w - 0.1, 0.03, d - 0.1, 0x5a3c22);
  B.box('woodLit', 0, 1.25, -d / 2 + 0.03, w, 2.3, 0.06);
  for (const sg of [-1, 1]) {
    B.box('woodLit', sg * (w / 2 - 0.03), 1.25, -0.1, 0.06, 2.3, d - 0.2);
    B.box('trim', sg * (w / 2 - 0.05), 1.2, d / 2 - 0.05, 0.1, 2.4, 0.1);
    B.box('trim', sg * (w / 2 - 0.05), 1.3, -d / 2 + 0.05, 0.1, 2.6, 0.1);
  }
  B.box('wood', 0, 0.52, d / 2 - 0.04, w, 0.96, 0.06, 0xb09070);
  B.box('paintLit', 0, 1.03, d / 2 + 0.06, w + 0.2, 0.07, 0.42, 0x6a4628);
  // roof: one pitch falling to the front, striped valance, snow
  B.box('trim', 0, 2.52, 0.12, w + 0.5, 0.08, d + 0.9, null, 0.16);
  B.box('stripe', 0, 2.08, d / 2 + 0.48, w + 0.5, 0.32, 0.03);
  {
    const m = B.mat4(0, 2.74, 0.12, 1, 1, 1, 0.16, 0, 0);
    // slab is built x across, z along: rotate so its "eave" faces the front
    const g = new THREE.Matrix4().makeRotationY(Math.PI / 2);
    snowSlab(S, m.multiply(g), d + 0.95, 0.3, w + 0.6, 77);
  }
  for (let zz = -w / 2 - 0.15; zz < w / 2 + 0.2; zz += 0.13 + r() * 0.2) {
    const len = 0.1 + r() * r() * 0.4;
    B.cone('ice', zz, 2.3 - len / 2, d / 2 + 0.62, 0.035 + len * 0.06, len, 0.035 + len * 0.06, null, Math.PI);
  }
  sign(S, 0, 2.08, d / 2 + 0.5, 1.5, 0.32, 0, [0, 128, 512, 128]);
  // shelves with bottles and jars behind, mugs and a big pot on the counter
  for (const sy of [1.5, 1.95]) {
    B.box('paintLit', 0, sy, -d / 2 + 0.16, w - 0.3, 0.04, 0.24, 0x4a2c18);
    for (let k = 0; k < 9; k++) {
      const col = [0x7a1c1c, 0x2e5a34, 0xc9a24a, 0xd8d2c4, 0x5a3418][Math.floor(r() * 5)],
        hh = 0.16 + r() * 0.16;
      B.cyl('paintLit', -w / 2 + 0.35 + k * 0.25 + r() * 0.05, sy + 0.02 + hh / 2, -d / 2 + 0.16, 0.09, hh, 0.09, col);
    }
  }
  B.cyl('paintLit', -0.55, 1.2, d / 2 - 0.02, 0.42, 0.3, 0.42, 0xa0622a);
  B.cyl('paintLit', -0.55, 1.36, d / 2 - 0.02, 0.45, 0.03, 0.45, 0xb8763a);
  B.box('metal', -0.55, 1.07, d / 2 - 0.02, 0.36, 0.05, 0.36);
  {
    const p = B.world(-0.55, 1.42, d / 2 - 0.02);
    S.smoke.push({ p: [p.x, p.y, p.z], k: 1, s: 0.36 });
  }
  for (let k = 0; k < 6; k++) {
    const mx = 0.05 + (k % 3) * 0.16 + r() * 0.03,
      mz = d / 2 + (k < 3 ? 0.0 : 0.14);
    B.cyl('paintLit', mx, 1.115, mz, 0.085, 0.1, 0.085, [0xb3261f, 0xe9e2d4, 0x2e5a34][k % 3]);
  }
  B.rbox('paintLit', 0.95, 1.13, d / 2 + 0.03, 0.34, 0.12, 0.26, 0xc78a4a); // tray of gingerbread
  for (let k = 0; k < 5; k++) B.box('paintLit', -w / 2 + 0.25 + k * 0.17, 1.8 + (k % 2) * 0.03, d / 2 + 0.18, 0.11, 0.12, 0.015, 0x9a5a2a, 0, 0, (k - 2) * 0.1); // hanging gingerbread hearts
  // two lanterns under the eave and a string of bulbs along the valance
  for (const sg of [-1, 1]) {
    B.box('metal', sg * 0.95, 1.78, d / 2 + 0.3, 0.14, 0.2, 0.14);
    B.cyl('metal', sg * 0.95, 2.05, d / 2 + 0.3, 0.012, 0.36, 0.012);
    const p = B.world(sg * 0.95, 1.77, d / 2 + 0.36);
    glows.push({ p: [p.x, p.y, p.z], c: [1, 0.6, 0.24], size: 0.8, grp: 2, ph: 0, seed: r() });
  }
  for (let k = 0; k < 13; k++) {
    const p = B.world((k / 12 - 0.5) * (w + 0.4), 1.9 - 0.05 * Math.sin((k % 4) * 0.8), d / 2 + 0.53);
    glows.push({ p: [p.x, p.y, p.z], c: [[1, 0.2, 0.12], [1, 0.74, 0.4], [0.25, 0.85, 0.35], [1, 0.74, 0.4]][k % 4], size: 0.24, grp: 1, ph: k, seed: r() });
  }
  // chalk board leaning outside, a barrel table with two forgotten mugs
  B.box('trim', -w / 2 - 0.55, 0.52, d / 2 + 0.75, 0.66, 0.95, 0.05, null, -0.2, 0.3);
  sign(S, -w / 2 - 0.555 + 0.008, 0.54, d / 2 + 0.78, 0.56, 0.8, 0.3, [0, 256, 512, 256]);
  B.cyl('wood', w / 2 + 0.75, 0.48, d / 2 + 0.7, 0.62, 0.95, 0.62, 0x9a7a58);
  for (const yy of [0.16, 0.8]) B.cyl('metal', w / 2 + 0.75, yy, d / 2 + 0.7, 0.65, 0.05, 0.65);
  B.lump('snow', w / 2 + 0.72, 0.97, d / 2 + 0.62, 0.5, 0.12, 0.42);
  B.cyl('paint', w / 2 + 0.92, 1.0, d / 2 + 0.86, 0.085, 0.1, 0.085, 0xb3261f);
  B.cyl('paint', w / 2 + 0.6, 1.0, d / 2 + 0.92, 0.085, 0.1, 0.085, 0xe9e2d4);
  const l = B.world(0, 1.9, d / 2 + 0.2),
    g = B.world(0, 0, d / 2 + 1.5);
  pools.push({ p: [g.x, H(g.x, g.z) + 1.2, g.z], c: [1, 0.58, 0.24], i: 3.4, r: 2.2, kind: 1, seed: 0.3 });
  B.pop();
  return { light: l };
}

/** The chapel up the lane: nave, tower with a clock that tells the real time, shingled spire. */
export function chapel(S, x, z, ry) {
  const { B, U } = S;
  B.push(x, H(x, z) - 0.3, z, ry);
  const w = 6.2,
    d = 11,
    hh = 5,
    pitch = 0.82,
    gh = (w / 2) * Math.tan(pitch);
  B.box('plaster', 0, hh / 2, 0, w, hh + 0.6, d);
  B.gable('plaster', 0, hh + 0.3, 0, w, gh, d);
  const run = w / 2 + 0.45,
    L = run / Math.cos(pitch);
  for (const sg of [-1, 1]) {
    const xc = (sg * run) / 2,
      yc = hh + 0.3 + gh - Math.abs(xc) * Math.tan(pitch) + 0.08;
    B.box('paint', xc, yc, 0, L, 0.14, d + 0.8, 0x2c2622, 0, 0, -sg * pitch);
    snowSlab(S, B.mat4(xc + sg * Math.sin(pitch) * 0.2, yc + Math.cos(pitch) * 0.2, 0, 1, 1, 1, 0, 0, -sg * pitch), L * 0.96, 0.26, d + 0.9, 90 + sg);
    for (let k = 0; k < 4; k++) S.wins.add(sg * (w / 2 + 0.03), 2.9, -d / 2 + 1.8 + k * 2.4, 0.85, 2.3, (sg * Math.PI) / 2, RECT.chapel, 0.4, 2);
  }
  S.wins.add(0, 3.0, d / 2 + 0.03, 0.95, 2.5, 0, RECT.chapel, 0.4, 2);
  // tower at the front corner
  const tx = w / 2 - 0.2,
    tz = d / 2 + 0.6,
    tw = 3.0,
    th = 8.2;
  B.box('plaster', tx, th / 2, tz, tw, th, tw);
  B.box('trim', tx, th + 0.1, tz, tw + 0.5, 0.2, tw + 0.5);
  B.box('paint', tx, 1.2, tz + tw / 2 + 0.02, 1.2, 2.3, 0.08, 0x4a2a18);
  for (const a of [0, 1, 2, 3]) {
    const ax = Math.sin((a * Math.PI) / 2),
      az = Math.cos((a * Math.PI) / 2);
    B.box('paint', tx + ax * (tw / 2 + 0.01), th - 3.2, tz + az * (tw / 2 + 0.01), 0.8, 1.5, 0.06, 0x1a1512, 0, (a * Math.PI) / 2); // belfry louvres
    for (let k = 0; k < 5; k++) B.box('trim', tx + ax * (tw / 2 + 0.04), th - 3.8 + k * 0.3, tz + az * (tw / 2 + 0.04), 0.84, 0.05, 0.08, null, 0.5, (a * Math.PI) / 2);
  }
  B.spire('paint', tx, th + 0.2 + 2.7, tz, tw * 1.42, 5.4, tw * 1.42, 0x2a2622, 0, Math.PI / 4);
  for (const a of [0, 1, 2, 3]) B.lump('snow', tx + Math.sin(a * 1.5708 + 0.785) * tw * 0.62, th + 0.34, tz + Math.cos(a * 1.5708 + 0.785) * tw * 0.62, 1.3, 0.4, 1.3);
  B.sph('gold', tx, th + 5.75, tz, 0.3, 0.3, 0.3);
  B.box('gold', tx, th + 6.3, tz, 0.07, 0.9, 0.07);
  B.box('gold', tx, th + 6.4, tz, 0.5, 0.07, 0.07);
  // the clock: a shader face, hands driven by the hour
  const cg = new THREE.PlaneGeometry(1, 1);
  const cm = new THREE.ShaderMaterial({
    uniforms: { uHour: U.uHour, uLit: U.uLampOn, uFogCol: U.uFogCol, uFogDen: U.uFogDen, uAmb: U.uFaceAmb },
    vertexShader: `varying vec2 vUv; varying float vD; void main(){ vUv = uv*2. - 1.; vec4 mv = modelViewMatrix*vec4(position,1.); vD = -mv.z; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vUv; varying float vD; uniform float uHour, uLit; uniform vec3 uAmb; ${FOG_PARS}
      float hand(vec2 p, float a, float len, float wd){ vec2 d = vec2(sin(a), cos(a)); float t = clamp(dot(p, d), -.08, len); return smoothstep(wd, wd*.5, length(p - d*t)); }
      void main(){ float r = length(vUv); if (r > 1.) discard;
        float ang = atan(vUv.x, vUv.y);
        float tick = smoothstep(.06, .03, abs(fract(ang/6.2832*12. + .5) - .5)*r*.52)*step(.74, r)*step(r, .9);
        float rim = step(.93, r);
        float hm = hand(vUv, fract(uHour)*6.2832, .78, .045), hh = hand(vUv, fract(uHour/12.)*6.2832, .52, .07);
        float ink = max(max(tick, rim), max(hm, hh));
        vec3 face = vec3(.93,.9,.8)*(uAmb + vec3(1.3,1.02,.6)*uLit);
        vec3 c = mix(face, vec3(.03,.03,.035), ink);
        gl_FragColor = vec4(xFog(c, vD), 1.); }`,
  });
  const faces = [];
  for (const [ry2, ox, oz] of [
    [0, 0, tw / 2 + 0.06],
    [Math.PI / 2, tw / 2 + 0.06, 0],
    [-Math.PI / 2, -tw / 2 - 0.06, 0],
  ]) {
    faces.push(cg.clone().applyMatrix4(B.mat4(tx + ox, th - 1.25, tz + oz, 1.9, 1.9, 1, 0, ry2, 0)));
    B.cyl('trim', tx + ox * 0.975, th - 1.25, tz + oz * 0.975, 2.12, 0.03, 2.12, null, Math.PI / 2, ry2);
  }
  const clock = new THREE.Mesh(BGU.mergeGeometries(faces, false), cm);
  faces.forEach((g) => g.dispose());
  cg.dispose();
  clock.userData.dyn = true;
  clock.userData.noAO = true;
  S.scene.add(clock);
  // steps, snowy yew either side
  B.box('stone', tx, 0.1, tz + tw / 2 + 0.6, 2.0, 0.4, 1.2);
  B.lump('snow', tx, 0.3, tz + tw / 2 + 0.7, 1.9, 0.2, 1.1);
  const p = B.world(tx, 0, tz + tw / 2 + 2);
  S.pools.push({ p: [p.x, H(p.x, p.z) + 1.5, p.z], c: [1, 0.6, 0.3], i: 2, r: 3, kind: 2, seed: 0.4 });
  B.pop();
}

/** Small houses scattered up the valley side: just enough form to carry a roof of snow and a lit window. */
export function farHouses(S) {
  const { B } = S;
  const r = makeRnd(404);
  const spots = [
    [-17, -52, 0.5],
    [14, -50, -0.4],
    [22, -62, -0.7],
    [4, -60, 0.1],
    [-6, -66, 0.3],
    [-26, -68, 0.6],
    [12, -76, -0.2],
    [-14, -84, 0.4],
    [30, -86, -0.6],
    [0, -92, 0.0],
    [-34, -96, 0.5],
    [20, -104, -0.3],
    [-8, -112, 0.2],
    [38, -118, -0.5],
    [-28, -124, 0.4],
    [8, -128, -0.1],
  ];
  const out = [];
  for (const [x, z, ry] of spots) {
    const w = 5.5 + r() * 2.5,
      d = 5.5 + r() * 2,
      hh = 3.2 + r() * 2.2,
      pitch = 0.5,
      gh = (w / 2) * Math.tan(pitch),
      y = H(x, z) - 0.4;
    B.push(x, y, z, ry);
    B.box(r() < 0.5 ? 'plaster' : 'wood', 0, hh / 2, 0, w, hh, d);
    B.gable('wood', 0, hh, 0, w, gh, d);
    const run = w / 2 + 0.7,
      L = run / Math.cos(pitch);
    for (const sg of [-1, 1]) {
      const xc = (sg * run) / 2,
        yc = hh + gh - Math.abs(xc) * Math.tan(pitch) + 0.1;
      B.box('trim', xc, yc, 0, L, 0.12, d + 1.2, null, 0, 0, -sg * pitch);
      B.rbox('snow', xc + sg * 0.12, yc + 0.24, 0, L + 0.1, 0.4, d + 1.4, null, 0, 0, -sg * pitch);
    }
    B.box('plaster', w * 0.2, hh + gh * 0.6 + 0.7, 0, 0.7, 1.6, 0.7, 0xcfc6b6);
    B.lump('snow', w * 0.2, hh + gh * 0.6 + 1.55, 0, 0.9, 0.3, 0.9);
    for (const fx of [-0.27, 0.27]) {
      S.wins.add(fx * w, hh * 0.55, d / 2 + 0.04, 1.0, 1.1, 0, RECT.far, r(), 0);
      if (hh > 4.2) S.wins.add(fx * w, hh * 0.55 + 1.9, d / 2 + 0.04, 0.9, 1.0, 0, RECT.far, r(), 0);
    }
    S.wins.add(-w / 2 - 0.04, hh * 0.55, 0, 1.0, 1.1, -Math.PI / 2, RECT.far, r(), 0);
    S.wins.add(w / 2 + 0.04, hh * 0.55, 0, 1.0, 1.1, Math.PI / 2, RECT.far, r(), 0);
    if (r() < 0.6) {
      const p = B.world(w * 0.2, hh + gh * 0.6 + 1.7, 0);
      S.smoke.push({ p: [p.x, p.y, p.z], k: 0, s: 1.3 });
    }
    B.pop();
    out.push([x, z, Math.max(w, d) * 0.9]);
  }
  return out;
}
export { RECT, CELL, snowSlab, sign, TAU };
