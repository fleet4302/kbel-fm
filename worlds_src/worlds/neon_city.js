// neon_city: a rainy side street of stacked signage seen from a pedestrian bridge. Always dusk-to-night:
// env.hour only moves the sky between a salmon dusk and deep night. An elevated train crosses the far end,
// a taxi noses down the lane, people walk under umbrellas, a food stall steams. The road is a real mirror:
// the street is drawn a second time upside down under a translucent wet surface.
// Every sign is written in an invented script or with made-up brand names.
import * as THREE from 'three';
import { phase } from '../phase.js';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRnd, hash01, smooth, lerp, clamp, ramp, GLSL_NOISE } from '../kit.js';
import { Batch, C, NeonField } from './neon_city/batch.js';
import { buildWorldAtlas, buildSignAtlas, buildRoadTexture, buildScreenMask, NEON } from './neon_city/textures.js';

const RW = 2.0; // half width of the road
const FX = 3.4; // facade line (|x|)
const CURB = 0.14;
const EYE = [0.15, 6.6, 6.8];
const VIA_Z = -50; // the viaduct crosses the street here
const TAU = Math.PI * 2;

const duskOf = (h) => ramp([[0, 0], [4.5, 0.06], [6.5, 0.75], [9, 1], [16.5, 1], [19, 0.8], [21.5, 0.2], [24, 0]], h);

function create(ctx) {
  const rnd = makeRnd(2077);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, ctx.size.aspect, 0.1, 1600);
  const Q = ctx.quality;
  const ENV = ctx.env;

  const U = {
    uTime: { value: 0 },
    uEnergy: { value: 0 },
    uPulse: { value: 0 },
    uNeon: { value: 1 },
    uSign: { value: 1 },
    uWet: { value: 1 },
    uRain: { value: 0.5 },
    uWind: { value: 0.1 },
    uFogCol: { value: new THREE.Color(0x100c20) },
    uFogDen: { value: 0.014 },
    uGlitch: { value: 0 },
    uDusk: { value: 0 },
    uGlow: { value: 1 },
    uAmb: { value: new THREE.Color(0x101020) },
    uLp: { value: [new THREE.Vector3(0, -50, 0), new THREE.Vector3(0, -50, 0)] },
    uLc: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
  };

  // ------------------------------------------------------------------ textures and materials
  const WA = buildWorldAtlas();
  const SG = buildSignAtlas();
  const R = WA.R;
  const roadTex = buildRoadTexture();
  const maskTex = buildScreenMask();

  /** Adds the baked neon term (attribute aBake) and rain-wet upward faces to a standard material. */
  const neonPatch = (mat, key, mirror) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uNeon = U.uNeon;
      sh.uniforms.uWet = U.uWet;
      sh.uniforms.uFogCol = U.uFogCol;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aBake; varying vec3 vBake; varying float vUp; varying float vWy;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvBake = aBake;\n#ifdef USE_INSTANCING\nvUp = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal).y;\nvWy = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;\n#else\nvUp = normalize(mat3(modelMatrix) * normal).y;\nvWy = (modelMatrix * vec4(transformed, 1.0)).y;\n#endif',
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBake; varying float vUp; varying float vWy; uniform float uNeon; uniform float uWet; uniform vec3 uFogCol;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, smoothstep(0.6, 0.95, abs(vUp)) * uWet);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vBake * diffuseColor.rgb * uNeon;');
      // In the reflection copy, whatever stands high above the road is seen through more rough wet asphalt:
      // it melts into haze instead of printing a hard dark shape on the street.
      if (mirror) sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, uFogCol * 1.7 + 0.012, smoothstep(1.5, 22.0, -vWy) * 0.8);');
    };
    mat.customProgramCacheKey = () => 'neon' + key;
    return mat;
  };
  const worldMat = neonPatch(
    new THREE.MeshStandardMaterial({ map: WA.map, emissiveMap: WA.emissive, emissive: 0xffffff, emissiveIntensity: 1.5, vertexColors: true, roughness: 0.62, metalness: 0.02 }),
    'w',
  );
  worldMat.name = 'world';
  const worldMirrorMat = neonPatch(worldMat.clone(), 'wm', true);

  const fogGLSL = `float fogK(float d){ return 1.0 - exp(-uFogDen*uFogDen*d*d); }`;
  const signShader = (mirror) =>
    new THREE.ShaderMaterial({
      uniforms: { map: { value: SG.tex }, uTime: U.uTime, uEnergy: U.uEnergy, uPulse: U.uPulse, uSign: U.uSign, uRain: U.uRain, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
      vertexColors: true,
      side: THREE.DoubleSide,
      defines: mirror ? { MIRROR: 1 } : {},
      vertexShader: `
        uniform float uTime, uEnergy, uPulse, uSign;
        varying vec2 vUv; varying vec3 vCol; varying float vD; varying vec3 vWp;
        void main(){
          vUv = uv;
          float ph = normal.x, zn = normal.y, kind = normal.z;
          // music: a slow two-part swell, each sign on its own phase; never a strobe
          float b = 1.0 + uEnergy * (0.17*sin(uTime*3.1 + ph*6.2832) + 0.07*sin(uTime*6.2 + ph*12.566));
          // handover: one wave of light rolling down the street
          float front = (1.0 - uPulse) * 1.35 - 0.12;
          float offsetZ = (zn - front) / 0.14;
          b += 0.75 * exp(-offsetZ * offsetZ) * smoothstep(0.0, 0.12, uPulse);
          // a tired tube that dips now and then
          float f = sin(uTime*1.3 + ph*40.0) * sin(uTime*0.37 + ph*7.0);
          b *= 1.0 - step(0.5, kind) * step(kind, 1.5) * 0.5 * smoothstep(0.5, 0.8, f);
          // lantern strings: a gentle travelling shimmer
          b *= 1.0 + step(1.5, kind) * 0.22 * sin(uTime*1.7 + ph*18.0) * (0.4 + 0.6*uEnergy);
          vCol = color * b * uSign;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWp = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vD = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform float uTime, uRain, uFogDen; uniform vec3 uFogCol;
        varying vec2 vUv; varying vec3 vCol; varying float vD; varying vec3 vWp;
        ${fogGLSL}
        void main(){
          vec2 uv = vUv;
          #ifdef MIRROR
            uv.x += (sin(vWp.y*4.0 + uTime*2.1) + 0.5*sin(vWp.y*9.0 - uTime*3.3)) * 0.0035 * (0.5 + uRain);
            vec3 t = texture2D(map, uv, 3.0).rgb;
          #else
            vec3 t = texture2D(map, uv).rgb;
          #endif
          vec3 col = t * vCol;
          #ifndef MIRROR
            // Rainwater on the blade covers catches the neighbouring tubes.
            float wet = uRain * smoothstep(6.0, 10.0, vWp.y) * (1.0 - smoothstep(18.0, 36.0, vD));
            float lane = (vWp.x + vWp.z * 0.73) * 8.0;
            float seed = fract(floor(lane) * 0.618 + vWp.z * 0.13);
            float run = fract(vWp.y * 0.57 + uTime * (0.24 + seed * 0.23) + seed * 8.0);
            float bead = 1.0 - smoothstep(0.035, 0.19, abs(fract(lane) - 0.5));
            float trail = (1.0 - smoothstep(0.0, 0.32, run)) * smoothstep(0.0, 0.035, run);
            col += wet * bead * trail * (0.55 * col + vec3(0.09, 0.17, 0.23));
          #endif
          col = mix(col, uFogCol, fogK(vD) * 0.8);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
  const signMat = signShader(false);
  const signMirrorMat = signShader(true);

  // ------------------------------------------------------------------ batches
  const W = new Batch(R.white); // big shapes: drawn again upside down as the road's reflection
  const D = new Batch(R.white); // detail: not reflected
  const S = new Batch(SG.misc.white.rect); // everything that glows
  const field = new NeonField(8);
  const glows = []; // [x, y, z, r, g, b, size]
  const steam = []; // [x, y, z, r, g, b, size]

  const wallQ = (B, x0, z0, x1, z1, y0, y1, rect, col) => B.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], rect, col);
  const floorQ = (B, x0, x1, z0, z1, y, rect, col) => B.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], rect, col);
  const zNorm = (z) => clamp((EYE[2] - z) / 105, 0, 1);
  const DARK = C('#15161a'), STEEL = C('#3a3d42'), RUSTY = C('#4a3a30');

  /**
   * A lit sign. face: 'z' (toward the camera), 'x+' or 'x-' (along the street wall).
   * o: { tint, kind, power, frame, glow }
   */
  const addSign = (spec, x, y, z, w, h, face = 'z', o = {}) => {
    const tint = (o.tint || 1.55) * (spec.box ? 0.56 : 0.82); // light boxes are big soft panels, tubes are the hot ones
    const data = [rnd(), zNorm(z), o.kind || 0];
    const col = [tint, tint, tint];
    const hw = w / 2, hh = h / 2;
    let nx = 0, nz = 1;
    if (face === 'z') S.quad([x - hw, y - hh, z], [x + hw, y - hh, z], [x + hw, y + hh, z], [x - hw, y + hh, z], spec.rect, col, data);
    else if (face === 'x-') {
      S.quad([x, y - hh, z - hw], [x, y - hh, z + hw], [x, y + hh, z + hw], [x, y + hh, z - hw], spec.rect, col, data);
      nx = -1;
      nz = 0;
    } else {
      S.quad([x, y - hh, z + hw], [x, y - hh, z - hw], [x, y + hh, z - hw], [x, y + hh, z + hw], spec.rect, col, data);
      nx = 1;
      nz = 0;
    }
    if (o.frame !== false) {
      const t = 0.14;
      if (face === 'z') D.box(x, y, z - t / 2 - 0.01, w + 0.1, h + 0.1, t, { col: DARK });
      else D.box(x - nx * (t / 2 + 0.01), y, z, t, h + 0.1, w + 0.1, { col: DARK });
    }
    const area = Math.sqrt(w * h);
    const pw = (o.power === undefined ? 1 : o.power) * 0.55;
    if (pw > 0) field.add(x + nx * 0.7, y, z + nz * 0.7, C(spec.col, pw), 1.2 + area * 0.85);
    if (o.glow !== false && area > 1.0) {
      const c = C(spec.col, 0.018);
      glows.push([x + nx * 0.3, y, z + nz * 0.3, c[0], c[1], c[2], Math.max(w, h) * 1.9]);
    }
  };
  /** Sagging cable between two points. */
  const cable = (a, b, sag, r = 0.022, col = DARK, B = D) => {
    const pts = [];
    const n = 7;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)]);
    }
    B.tube(pts, r, col, 4);
  };

  // ------------------------------------------------------------------ buildings
  const WALLS = ['#8f8a82', '#767c85', '#8a7c70', '#6f757c', '#877f8c', '#5f646b', '#8c8878', '#70685f', '#7e868a'];
  const AWN = ['#a8281e', '#1e5a8c', '#2a7a50', '#c08a20', '#6a2a7a', '#303438'];
  const UPPER_A = [['a_dark', 30], ['a_warm', 10], ['a_warm2', 8], ['a_sil', 5], ['a_cool', 8], ['a_mood', 6], ['a_tv', 6], ['a_blank', 9], ['a_vent', 8], ['a_laundry', 7]];
  const UPPER_B = [['b_dark', 40], ['b_lit', 16], ['b_desk', 10], ['b_blind', 10], ['b_dark2', 12], ['b_blank', 6]];
  const GROUND = [['g_shop', 16], ['g_noren', 20], ['g_shutter', 16], ['g_door', 12], ['g_mart', 10], ['g_poster', 10], ['g_garage', 6], ['g_stairs', 12]];
  const pickW = (list, r = rnd) => {
    let tot = 0;
    for (const e of list) tot += e[1];
    let k = r() * tot;
    for (const e of list) if ((k -= e[1]) <= 0) return e[0];
    return list[0][0];
  };
  const GLOW_OF = { g_shop: ['#ffcf90', 0.9], g_noren: ['#ffb060', 0.7], g_mart: ['#dff2ff', 1.3], g_stairs: ['#cfe6ff', 0.6], g_door: ['#ffd9a0', 0.25] };
  let signCursor = 0;
  const nextSign = (list) => list[signCursor++ % list.length];

  /**
   * One building on a side of the street. z0 > z1. side: -1 left, +1 right.
   * o: { floors, set (setback), style 'A'|'B', depth, prevH (height of the nearer neighbour), signs, lod }
   */
  const building = (side, z0, z1, o) => {
    const floors = o.floors, set = o.set || 0, style = o.style || 'A';
    const xf = side * (FX + set), xb = side * (FX + set + (o.depth || 9));
    const G = 3.4, F = 3.0;
    const H = G + (floors - 1) * F;
    const tint = C(WALLS[Math.floor(rnd() * WALLS.length)], 0.9 + rnd() * 0.4);
    const nb = Math.max(1, Math.round((z0 - z1) / 3.0));
    const bw = (z0 - z1) / nb;
    const lod = o.lod || 0;
    // --- street face
    for (let f = 0; f < floors; f++) {
      const y0 = f === 0 ? CURB : G + (f - 1) * F, y1 = f === 0 ? G : G + f * F;
      // a column of balconies or a vertical run of the same tile reads as architecture, pure noise does not
      for (let b = 0; b < nb; b++) {
        const zc = z0 - (b + 0.5) * bw;
        const za = side > 0 ? zc - bw / 2 : zc + bw / 2, zb = side > 0 ? zc + bw / 2 : zc - bw / 2;
        let tile;
        if (f === 0) {
          tile = (o.ground && o.ground[b]) || pickW(GROUND);
          const gl = GLOW_OF[tile];
          if (gl) field.add(xf - side * 0.9, 1.7, zc, C(gl[0], gl[1]), 2.4);
          if (!lod && (tile === 'g_shop' || tile === 'g_noren' || tile === 'g_mart') && rnd() < 0.75) {
            // awning over the shopfront
            const ac = C(AWN[Math.floor(rnd() * AWN.length)], 0.8);
            D.box(xf - side * 0.55, G - 0.42, zc, 1.15, 0.05, bw * 0.92, { rz: side * 0.32, col: ac, rect: R.awning });
            D.box(xf - side * 1.08, G - 0.68, zc, 0.03, 0.2, bw * 0.92, { col: ac });
          } else if (!lod && tile !== 'g_garage' && rnd() < 0.6) {
            addSign(nextSign(SG.horiz), xf - side * 0.1, G - 0.25, zc, Math.min(bw * 0.9, 2.6), 0.62, side > 0 ? 'x-' : 'x+', { power: 0.5, tint: 1.25, glow: false });
          }
        } else {
          tile = style === 'B' ? pickW(UPPER_B) : pickW(UPPER_A);
          if (tile === 'a_mood') field.add(xf - side * 0.8, (y0 + y1) / 2, zc, C('#ff3fa0', 0.3), 2.2);
          if (!lod && style === 'A' && rnd() < 0.3 && tile !== 'a_blank') {
            // air conditioner on brackets under the window
            const ay = y0 + 0.42, az = zc + (rnd() - 0.5) * bw * 0.4;
            D.box(xf - side * 0.2, ay, az, 0.34, 0.6, 0.82, { col: C('#b8b4a8', 0.8), rects: { [side > 0 ? 'nx' : 'px']: R.ac_front, pz: R.ac_side, nz: R.ac_side } });
            D.box(xf - side * 0.2, ay - 0.33, az, 0.4, 0.04, 0.9, { col: STEEL });
            if (rnd() < 0.5) D.tube([[xf - side * 0.05, ay + 0.2, az + 0.3], [xf - side * 0.05, ay - 0.5, az + 0.36], [xf - side * 0.04, y0 - 1.2, az + 0.38]], 0.018, C('#c8c4b8', 0.6), 4);
          }
          if (!lod && style === 'A' && tile === 'a_laundry') {
            // balcony slab with a frosted front
            D.box(xf - side * 0.42, y0 + 0.06, zc, 0.84, 0.12, bw * 0.94, { col: C('#8a8a88', 0.6) });
            D.box(xf - side * 0.82, y0 + 0.6, zc, 0.05, 1.0, bw * 0.94, { col: C('#9aa4a8', 0.5) });
          }
        }
        wallQ(W, xf, za, xf, zb, y0, y1, R[tile], tint);
      }
      if (!lod && f > 0) D.box(xf - side * 0.07, y0, (z0 + z1) / 2, 0.16, 0.14, z0 - z1, { col: [tint[0] * 0.8, tint[1] * 0.8, tint[2] * 0.8] });
    }
    // --- the two end walls (the one facing the camera is the one that matters)
    const dep = Math.abs(xb - xf);
    const nx = Math.max(1, Math.round(dep / 3));
    for (let f = 0; f < floors; f++) {
      const y0 = f === 0 ? 0 : G + (f - 1) * F, y1 = f === 0 ? G : G + f * F;
      for (let i = 0; i < nx; i++) {
        const xa = xf + ((xb - xf) * i) / nx, xc = xf + ((xb - xf) * (i + 1)) / nx;
        const tile = f === 0 ? 'concrete' : rnd() < 0.2 ? (style === 'B' ? 'b_dark' : pickW(UPPER_A)) : rnd() < 0.5 ? 'a_blank' : 'tiles';
        wallQ(W, Math.min(xa, xc), z0, Math.max(xa, xc), z0, y0, y1, R[tile], tint);
        if (lod < 2) wallQ(W, Math.max(xa, xc), z1, Math.min(xa, xc), z1, y0, y1, R.a_blank, tint);
      }
    }
    // --- roof, parapet and what lives up there
    floorQ(W, Math.min(xf, xb), Math.max(xf, xb), z1, z0, H, R.roof, C('#55585c', 0.7));
    const pc = [tint[0] * 0.7, tint[1] * 0.7, tint[2] * 0.7];
    W.box(xf + side * 0.1, H + 0.3, (z0 + z1) / 2, 0.2, 0.6, z0 - z1, { col: pc, skip: 'ny' });
    W.box((xf + xb) / 2, H + 0.3, z0 - 0.1, dep, 0.6, 0.2, { col: pc, skip: 'ny' });
    if (!lod) {
      const rx = (k) => xf + side * (1.2 + k * (dep - 2.4));
      if (rnd() < 0.7) {
        // water tank on a steel stand
        const tx = rx(rnd() * 0.4), tz = lerp(z1 + 1.2, z0 - 1.2, rnd());
        D.cyl(tx, H + 1.0, tz, 0.85, 1.7, C('#7a8084', 0.7), 10);
        D.cyl(tx, H + 2.7, tz, 0.85, 0.25, C('#6a7074', 0.7), 10, { rt: 0.1 });
        for (const [ax, az] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) D.box(tx + ax, H + 0.5, tz + az, 0.07, 1.0, 0.07, { col: RUSTY });
      }
      const nac = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < nac; i++) {
        const ax = rx(rnd() * 0.5), az = lerp(z1 + 0.8, z0 - 0.8, rnd());
        D.box(ax, H + 0.55, az, 0.9, 1.0, 1.1, { col: C('#b0aca0', 0.75), rects: { pz: R.ac_front, nx: R.ac_side, px: R.ac_side } });
      }
      if (rnd() < 0.6) {
        const ax = rx(rnd() * 0.3), az = lerp(z1 + 0.5, z0 - 0.5, rnd());
        D.cyl(ax, H, az, 0.035, 3.5 + rnd() * 2.5, STEEL, 5);
        D.box(ax, H + 2.6, az, 0.9, 0.03, 0.03, { col: STEEL });
        D.box(ax, H + 3.0, az, 0.6, 0.03, 0.03, { col: STEEL });
      }
      // stair bulkhead with a door lamp
      if (rnd() < 0.5) {
        const bx = rx(0.5), bz = lerp(z1 + 1.5, z0 - 1.5, rnd());
        W.box(bx, H + 1.25, bz, 2.2, 2.5, 2.4, { col: pc, rect: R.a_blank, skip: 'ny' });
      }
    }
    // --- drain pipe and exhaust duct
    if (!lod) {
      D.cyl(xf - side * 0.09, CURB, z0 - 0.25, 0.06, H - CURB, C('#6a6e72', 0.7), 6);
      if (o.duct) {
        const dz = z1 + 0.5;
        D.cyl(xf - side * 0.22, 2.9, dz, 0.17, H - 2.2, C('#9aa0a6', 0.8), 8);
        D.put(new THREE.CylinderGeometry(0.17, 0.17, 0.5, 8), xf - side * 0.22, H + 0.75, dz + 0.1, { rx: 0.9, col: C('#9aa0a6', 0.8) });
        steam.push([xf - side * 0.25, H + 0.9, dz + 0.4, 0.08, 0.08, 0.1, 0.9]);
      }
    }
    // --- blade signs stacked along the facade, projecting over the pavement
    const nStacks = o.signs === undefined ? Math.max(1, Math.round((z0 - z1) / 4.2)) : o.signs;
    for (let s = 0; s < nStacks; s++) {
      const zs = z0 - ((s + 0.5 + (rnd() - 0.5) * 0.4) * (z0 - z1)) / nStacks;
      let y = 3.9 + rnd() * 1.2;
      const top = Math.min(H - 0.4, o.signTop || 24);
      while (y < top - 1.4) {
        const k = rnd();
        let spec, w, h;
        if (k < 0.5 || (zs > -9 && k < 0.84)) (spec = nextSign(SG.blade)), (w = (zs > -9 ? 0.7 : 0.85) + rnd() * 0.25), (h = w * 3.9);
        else if (k < 0.68) (spec = nextSign(SG.wide)), (w = 1.3 + rnd() * 0.3), (h = w * 2.24);
        else if (k < 0.84) (spec = nextSign(SG.tenant)), (w = 0.8), (h = 3.2);
        else (spec = nextSign(SG.square)), (w = 1.25 + rnd() * 0.35), (h = w);
        if (y + h > top) {
          if (k < 0.84) break;
        }
        const out = 0.22 + rnd() * 0.25;
        const sx = xf - side * (out + w / 2);
        const kind = rnd() < 0.08 ? 1 : 0;
        const bright = y > 9 ? 1.7 : 1.45; // the high signs are the heroes, the low ones stay calmer
        addSign(spec, sx, y + h / 2, zs, w, h, 'z', { kind, tint: bright });
        // the unlit back and the brackets
        for (const by of [y + h * 0.15, y + h * 0.85]) D.box(xf - side * (out / 2 + 0.02), by, zs - 0.07, out + 0.1, 0.05, 0.05, { col: STEEL });
        y += h + 0.25 + rnd() * 1.6;
      }
    }
    // --- a big board on the bare end wall where this building stands taller than its neighbour
    if (o.prevH !== undefined && H - o.prevH > 5.5 && !lod && z0 < -12) {
      const spec = rnd() < 0.5 ? nextSign(SG.wide) : nextSign(SG.square);
      const hh = Math.min(H - o.prevH - 1.2, 5.0), ww = hh * spec.aspect;
      addSign(spec, xf + side * (ww / 2 + 0.6), o.prevH + 0.8 + hh / 2, z0 + 0.12, ww, hh, 'z', { tint: 1.6 });
    }
    // --- rooftop billboard on a scaffold
    if (o.board) {
      const spec = nextSign(o.board === 2 ? SG.square : SG.horiz);
      const ww = o.board === 2 ? 3.6 : 7.0, hh = ww / spec.aspect;
      const bx = xf + side * (ww / 2 + 0.3), by = H + 1.6 + hh / 2, bz = z0 - 1.2;
      addSign(spec, bx, by, bz, ww, hh, 'z', { tint: 1.7 });
      for (let i = 0; i < 4; i++) {
        const px = bx - ww / 2 + 0.2 + (i * (ww - 0.4)) / 3;
        D.box(px, H + (1.6 + hh) / 2, bz - 0.25, 0.08, 1.6 + hh, 0.08, { col: STEEL });
        D.box(px, H + 1.0, bz - 0.9, 0.06, 2.4, 0.06, { col: STEEL, rx: 0.55 });
      }
      D.box(bx, H + 1.5, bz - 0.25, ww, 0.07, 0.07, { col: STEEL });
    }
    return H;
  };

  // The near block: tall on the flanks close to the bridge, dropping to two-storey eating houses before
  // the viaduct so the train rides above their roofs.
  const LEFT = [
    { z0: 6, z1: -3, floors: 9, style: 'B' },
    { z0: -3, z1: -10.5, floors: 11, style: 'A', duct: true, board: 2 },
    { z0: -10.5, z1: -16, floors: 7, style: 'A', set: 0.5 },
    // z -16 .. -22.5 is the stall lot
    { z0: -22.5, z1: -29, floors: 3, style: 'A', duct: true, prevH: 0, signTop: 9.5 },
    { z0: -29, z1: -34.5, floors: 3, style: 'A', set: 0.3, ground: ['g_noren', 'g_noren'], signTop: 9 },
    { z0: -34.5, z1: -40, floors: 2, style: 'A', ground: ['g_shop', 'g_noren'], signTop: 7 },
    { z0: -40, z1: -45, floors: 3, style: 'A', set: 0.4, signTop: 9 },
  ];
  const RIGHT = [
    { z0: 6, z1: -2, floors: 12, style: 'A' },
    { z0: -2, z1: -8, floors: 8, style: 'B', board: 1 },
    { z0: -8, z1: -15.5, floors: 10, style: 'A', set: 2.5, signs: 0, ground: ['g_mart', 'g_mart', 'g_door'] },
    { z0: -15.5, z1: -22, floors: 8, style: 'A', duct: true },
    { z0: -22, z1: -28.5, floors: 3, style: 'A', set: 0.3, signTop: 9.5 },
    { z0: -28.5, z1: -34, floors: 3, style: 'A', ground: ['g_noren', 'g_shop'], signTop: 9 },
    { z0: -34, z1: -39.5, floors: 2, style: 'A', set: 0.4, ground: ['g_noren', 'g_noren'], signTop: 7 },
    { z0: -39.5, z1: -45, floors: 3, style: 'A', signTop: 9 },
  ];
  for (const [side, list] of [[-1, LEFT], [1, RIGHT]]) {
    let prev;
    for (const b of list) {
      const H = building(side, b.z0, b.z1, { prevH: prev, ...b });
      prev = b.prevH === 0 ? undefined : H;
      if (b.z1 === -16) prev = 0;
    }
  }
  // behind the viaduct: mid-rise, plainer
  for (const side of [-1, 1]) {
    let z = -56, prev;
    while (z > -88) {
      const w = 6 + rnd() * 4;
      prev = building(side, z, Math.max(-89, z - w), { floors: 3 + Math.floor(rnd() * 3), style: rnd() < 0.4 ? 'B' : 'A', set: rnd() * 0.5, lod: 1, signs: 1, signTop: 14, prevH: prev });
      z -= w;
    }
  }
  // blocks along the cross street, left and right of the canyon mouth (fill the gaps beside the piers)
  for (const side of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const x0 = side * (FX + 9.5 + i * 9);
      const h = 3.4 + (2 + Math.floor(rnd() * 5)) * 3;
      const tint = C(WALLS[Math.floor(rnd() * WALLS.length)], 0.6);
      for (const zz of [-56, -44.6]) {
        const x1 = x0 + side * 8.5;
        for (let f = 0; f * 3 < h - 0.5; f++)
          for (let b = 0; b < 3; b++) {
            const xa = Math.min(x0, x1) + (b * 8.5) / 3;
            if (zz === -56) wallQ(W, xa, zz, xa + 8.5 / 3, zz, f * 3, f * 3 + 3, R[f === 0 ? pickW(GROUND) : pickW(UPPER_A)], tint);
          }
      }
    }

  // ------------------------------------------------------------------ the far tower with the giant screen, skyline
  const tower = (x0, x1, z, depth, H, tint, tiles) => {
    const cell = 12;
    const nxx = Math.max(1, Math.round((x1 - x0) / cell)), ny = Math.max(1, Math.round(H / cell));
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nxx; i++) {
        const xa = x0 + ((x1 - x0) * i) / nxx, xb = x0 + ((x1 - x0) * (i + 1)) / nxx;
        wallQ(W, xa, z, xb, z, (H * j) / ny, (H * (j + 1)) / ny, R[tiles[Math.floor(rnd() * tiles.length)]], tint);
      }
    const nz = Math.max(1, Math.round(depth / cell));
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nz; i++) {
        const za = z - (depth * i) / nz, zb = z - (depth * (i + 1)) / nz;
        const t = R[tiles[Math.floor(rnd() * tiles.length)]];
        wallQ(W, x0, zb, x0, za, (H * j) / ny, (H * (j + 1)) / ny, t, tint);
        wallQ(W, x1, za, x1, zb, (H * j) / ny, (H * (j + 1)) / ny, t, tint);
      }
    floorQ(W, x0, x1, z - depth, z, H, R.roof, C('#30343a'));
  };
  const TZ = -100;
  tower(-11, 11, TZ, 20, 50, C('#4a5262', 0.7), ['c_0', 'c_2', 'c_1', 'c_2']);
  W.box(0, 53, TZ - 10, 9, 6, 9, { col: C('#3a4050', 0.7), rect: R.b_blank });
  D.cyl(0, 56, TZ - 10, 0.25, 16, STEEL, 6);
  // neon bands on the crown
  for (const y of [48.9, 46.6]) S.quad([-11, y, TZ + 0.1], [11, y, TZ + 0.1], [11, y + 0.45, TZ + 0.1], [-11, y + 0.45, TZ + 0.1], SG.misc.white.rect, C('#19e3ff', 2.2), [0.3, 1, 0]);
  const SCREEN = { x: 0, y: 33.5, z: TZ + 0.5, w: 12.5, h: 21 };
  D.box(SCREEN.x, SCREEN.y, SCREEN.z - 0.3, SCREEN.w + 1.0, SCREEN.h + 1.0, 0.5, { col: DARK });
  {
    const far = makeRnd(7);
    const cols = ['#4a5060', '#3c4454', '#55505e', '#40484c', '#4c4a58'];
    const T = [['c_0', 'c_2'], ['c_1', 'c_3', 'c_2'], ['c_2', 'c_2', 'c_0'], ['c_3', 'c_1']];
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? 1 : -1;
      const w = 14 + far() * 16, x = side * (14 + far() * 70), z = -96 - far() * 110, H = 26 + far() * 50;
      tower(x - w / 2, x + w / 2, z, 16, H, C(cols[i % cols.length], 0.65), T[i % T.length]);
      if (i % 3 === 0) {
        const spec = SG.horiz[i % SG.horiz.length];
        addSign(spec, x, H + 3.2, z + 0.5, 13, 3.25, 'z', { tint: 1.5, power: 0, frame: false });
      }
      if (i % 4 === 1) S.quad([x - w / 2, H - 1.2, z + 0.1], [x + w / 2, H - 1.2, z + 0.1], [x + w / 2, H - 0.7, z + 0.1], [x - w / 2, H - 0.7, z + 0.1], SG.misc.white.rect, C(NEON[i % NEON.length], 1.8), [far(), 1, 0]);
    }
  }

  // ------------------------------------------------------------------ ground: pavements and everything that is not road
  for (const side of [-1, 1]) {
    const xs = [RW, 2.32, 2.62, 3.4, 4.6, 7.2];
    for (let z = 8; z > -90; z -= 1) {
      if (z <= -45 && z > -55.5) continue; // the cross street
      for (let i = 0; i < xs.length - 1; i++) {
        const a = xs[i] * side, b = xs[i + 1] * side;
        const tile = i === 0 ? R.concrete : i === 1 ? R.tactile : R.paver;
        const tone = i === 0 ? C('#8a8a88', 0.6) : i === 1 ? C('#ffffff', 0.62) : C('#9a9690', 0.55);
        floorQ(W, Math.min(a, b), Math.max(a, b), z - 1, z, CURB, tile, tone);
      }
      // kerb face
      if (side > 0) wallQ(W, RW, z - 1, RW, z, 0, CURB, R.concrete, C('#777', 0.5));
      else wallQ(W, -RW, z, -RW, z - 1, 0, CURB, R.concrete, C('#777', 0.5));
    }
    // kerb returns at the cross street
    wallQ(W, side > 0 ? RW : -7.2, -45, side > 0 ? 7.2 : -RW, -45, 0, CURB, R.concrete, C('#777', 0.5));
  }
  // coarse ground outside the pavements and beyond the cross street
  const GND = C('#3a3a3e', 0.6);
  for (const side of [-1, 1]) {
    floorQ(W, side > 0 ? 7.2 : -260, side > 0 ? 260 : -7.2, -45, 8, CURB, R.roof, GND);
    floorQ(W, side > 0 ? 7.2 : -260, side > 0 ? 260 : -7.2, -90, -55.5, CURB, R.roof, GND);
    floorQ(W, side > 0 ? 60 : -260, side > 0 ? 260 : -60, -55.5, -45, 0.001, R.roof, GND);
    floorQ(W, side > 0 ? RW : -260, side > 0 ? 260 : -RW, -300, -90, 0.001, R.roof, GND);
  }

  // ------------------------------------------------------------------ viaduct
  {
    const CON = C('#8c8a86', 0.55), GIR = C('#3e5a52', 0.6);
    for (let x = -66; x < 66; x += 6) {
      W.box(x + 3, 12.6, VIA_Z, 6, 0.8, 7.2, { col: CON, rect: R.concrete });
      W.box(x + 3, 13.45, VIA_Z + 3.5, 6, 0.9, 0.2, { col: CON, rect: R.concrete, skip: 'ny' });
      W.box(x + 3, 13.45, VIA_Z - 3.5, 6, 0.9, 0.2, { col: CON, rect: R.concrete, skip: 'ny' });
      // steel girders under the slab
      for (const dz of [-2.6, 0, 2.6]) D.box(x + 3, 11.75, VIA_Z + dz, 6, 0.9, 0.28, { col: GIR, rect: R.metal });
    }
    for (const x of [-30, -8.5, 8.5, 30, 52, -52]) {
      W.box(x, 5.6, VIA_Z, 1.5, 11.2, 2.4, { col: CON, rect: R.concrete, skip: 'ny' });
      W.box(x, 11.0, VIA_Z, 2.2, 0.7, 6.6, { col: CON, rect: R.concrete });
      // posters and a stripe band on the pier foot
      D.box(x, 0.9, VIA_Z + 1.21, 1.52, 1.4, 0.03, { col: C('#d8b020', 0.7) });
      for (let i = 0; i < 4; i++) D.box(x - 0.6 + i * 0.4, 0.9, VIA_Z + 1.23, 0.2, 1.4, 0.02, { col: DARK, rz: 0.5 });
    }
    // catenary masts, wires, a signal
    for (let x = -60; x <= 60; x += 15) {
      D.box(x + 4, 16.6, VIA_Z - 3.3, 0.16, 6.2, 0.16, { col: STEEL });
      D.box(x + 4, 19.3, VIA_Z - 0.2, 0.1, 0.1, 6.4, { col: STEEL });
      D.box(x + 4, 18.6, VIA_Z - 1.8, 0.07, 0.07, 3.4, { col: STEEL, rx: 0.4 });
    }
    for (const dz of [1.6, -1.6]) {
      D.tube([[-70, 18.9, VIA_Z + dz], [70, 18.9, VIA_Z + dz]], 0.02, DARK, 4);
      for (let x = -60; x < 60; x += 15) cable([x + 4, 19.25, VIA_Z + dz], [x + 19, 19.25, VIA_Z + dz], 0.3, 0.018);
    }
    // fluorescent tubes under the deck light the cross street
    for (const x of [-20, -4, 4, 20, 40, -40]) {
      S.quad([x - 1.2, 11.25, VIA_Z + 1.3], [x + 1.2, 11.25, VIA_Z + 1.3], [x + 1.2, 11.25, VIA_Z + 1.1], [x - 1.2, 11.25, VIA_Z + 1.1], SG.misc.white.rect, C('#cfe6ff', 2.0), [rnd(), zNorm(VIA_Z), Math.abs(x) === 20 ? 1 : 0]);
      field.add(x, 10.8, VIA_Z + 1.2, C('#bcd8ff', 1.6), 5);
    }
    // a thin neon trim along the parapet and a wash of street light on the concrete face
    S.quad([-66, 13.92, VIA_Z + 3.62], [66, 13.92, VIA_Z + 3.62], [66, 14.02, VIA_Z + 3.62], [-66, 14.02, VIA_Z + 3.62], SG.misc.white.rect, C('#19e3ff', 1.5), [0.9, zNorm(VIA_Z), 0]);
    for (const x of [-18, -6, 6, 18]) field.add(x, 11.5, VIA_Z + 6.5, C('#8fa0e0', 1.3), 5.5);
    // the destination board hung on the girder, and the street's name plate
    addSign(SG.misc.led, 0, 12.55, VIA_Z + 3.72, 7.0, 0.82, 'z', { tint: 1.5, power: 0.4, glow: false });
    addSign(SG.misc.street, -6.2, 11.6, VIA_Z + 3.65, 2.4, 0.6, 'z', { tint: 0.9, power: 0, glow: false });
    // signal lamp
    D.box(12, 14.9, VIA_Z + 3.2, 0.3, 1.0, 0.25, { col: DARK });
    S.quad([11.9, 15.1, VIA_Z + 3.34], [12.1, 15.1, VIA_Z + 3.34], [12.1, 15.3, VIA_Z + 3.34], [11.9, 15.3, VIA_Z + 3.34], SG.misc.white.rect, C('#30ff80', 3), [0.5, 0.5, 0]);
  }

  // ------------------------------------------------------------------ utility poles, lamps, cable tangle
  const lampHeads = [];
  const pole = (x, z, o = {}) => {
    const side = Math.sign(x);
    const CON = C('#7a7872', 0.55);
    D.cyl(x, CURB, z, 0.15, 10.6, CON, 8, { rt: 0.11 });
    D.box(x, 9.9, z, 1.9, 0.09, 0.09, { col: STEEL });
    D.box(x, 9.2, z, 1.5, 0.09, 0.09, { col: STEEL });
    for (const dx of [-0.85, -0.3, 0.3, 0.85]) D.cyl(x + dx, 9.95, z, 0.035, 0.16, C('#d8d4c8', 0.7), 5);
    if (o.can) {
      D.cyl(x - side * 0.34, 7.6, z, 0.24, 0.8, C('#70767a', 0.7), 9);
      D.cyl(x - side * 0.34, 8.4, z, 0.05, 0.3, C('#d8d4c8', 0.7), 5);
      D.box(x - side * 0.17, 7.8, z, 0.3, 0.06, 0.06, { col: STEEL });
    }
    // street lamp on an arm over the lane
    D.tube([[x, 7.2, z], [x - side * 0.6, 7.55, z], [x - side * 1.3, 7.6, z]], 0.035, STEEL, 5);
    D.box(x - side * 1.45, 7.56, z, 0.55, 0.1, 0.22, { col: C('#b0b4b8', 0.7) });
    S.quad([x - side * 1.45 - 0.22, 7.5, z + 0.09], [x - side * 1.45 + 0.22, 7.5, z + 0.09], [x - side * 1.45 + 0.22, 7.5, z - 0.09], [x - side * 1.45 - 0.22, 7.5, z - 0.09], SG.misc.white.rect, C('#dcebff', 3.2), [rnd(), zNorm(z), 0]);
    field.add(x - side * 1.45, 7.0, z, C('#c4d8ff', 2.4), 4.6);
    lampHeads.push([x - side * 1.45, 7.48, z]);
    // what people stick on a pole: plates, a notice, a convex mirror
    D.box(x - side * 0.16, 2.2, z, 0.02, 0.5, 0.26, { col: C('#ffffff', 0.7), rect: R.sticker });
    D.box(x, 1.5, z + 0.16, 0.2, 0.3, 0.02, { col: C('#e8e2c8', 0.7) });
    if (o.mirror) {
      D.cyl(x, 2.9, z + 0.02, 0.03, 0.9, C('#e07020', 0.8), 5, { rx: 0.5 });
      D.put(new THREE.SphereGeometry(0.36, 12, 6, 0, TAU, 0, 0.7), x, 3.35, z + 0.5, { rx: 1.2, col: C('#c8d0d8', 0.9) });
      D.cyl(x, 3.52, z + 0.42, 0.4, 0.03, C('#e07020', 0.8), 12, { rx: 1.25 });
    }
    return [x, 9.9, z];
  };
  const PL = [pole(-2.25, -7, { can: true }), pole(-2.25, -25.5, { mirror: true }), pole(-2.25, -43.5, { can: true })];
  const PR = [pole(2.25, -17, { can: true }), pole(2.25, -36, {})];
  {
    const cr = makeRnd(31);
    const run = (list) => {
      for (let i = 0; i < list.length - 1; i++) {
        const a = list[i], b = list[i + 1];
        for (const dx of [-0.85, -0.3, 0.3, 0.85]) cable([a[0] + dx, 10.1, a[2]], [b[0] + dx, 10.1, b[2]], 0.45 + cr() * 0.25, 0.014);
        cable([a[0], 9.2, a[2]], [b[0], 9.2, b[2]], 0.6, 0.026);
        cable([a[0] + 0.1, 8.5, a[2]], [b[0] + 0.1, 8.5, b[2]], 0.75, 0.02);
      }
    };
    run(PL);
    run([...PR, [2.25, 9.9, -47]]);
    // service drops across the lane and into the walls
    for (const p of [...PL, ...PR]) {
      const side = Math.sign(p[0]);
      for (let k = 0; k < 4; k++) {
        const far = cr() < 0.6;
        const tx = far ? -side * FX : side * FX, ty = 5.5 + cr() * 6, tz = Math.min(p[2] + (cr() - 0.5) * 14, -9);
        cable([p[0], 8.4 + cr() * 1.4, p[2]], [tx, ty, tz], 0.35 + cr() * 0.5, 0.012);
      }
    }
    cable(PL[0], [PR[0][0], 9.2, PR[0][2]], 0.5, 0.018);
    cable(PL[1], [PR[1][0], 9.2, PR[1][2]], 0.5, 0.018);
    cable(PL[1], [PR[0][0], 8.8, PR[0][2]], 0.4, 0.015);
  }
  // paper lanterns strung across the lane
  for (const [z, y, n] of [[-21.5, 5.9, 9], [-33.2, 5.3, 8], [-41.5, 5.0, 8]]) {
    const xa = -FX, xb = FX;
    cable([xa, y + 0.75, z], [xb, y + 0.75, z], 0.42, 0.012);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = lerp(xa, xb, t), yy = y + 0.75 - 0.42 * 4 * t * (1 - t) - 0.3;
      const red = (i + Math.round(z)) % 3 !== 0;
      const spec = red ? SG.misc.lantern : SG.misc.lanternW;
      S.quad([x - 0.17, yy - 0.26, z], [x + 0.17, yy - 0.26, z], [x + 0.17, yy + 0.26, z], [x - 0.17, yy + 0.26, z], spec.rect, [1.5, 1.5, 1.5], [t, zNorm(z), 2]);
      D.box(x, yy + 0.29, z, 0.12, 0.05, 0.12, { col: DARK });
      D.box(x, yy - 0.29, z, 0.12, 0.05, 0.12, { col: DARK });
      if (i % 3 === 1) field.add(x, yy - 0.3, z, C(red ? '#ff6a3a' : '#ffd9a0', 0.55), 2.6);
    }
    glows.push([0, y, z, 0.02, 0.009, 0.005, 7]);
  }

  // ------------------------------------------------------------------ the stall lot (left, z -16 .. -22.5)
  {
    // back fence, bare side wall with a mural board, gravel
    const fx = -8.2;
    for (let z = -16; z > -22.4; z -= 1.3) wallQ(W, fx, Math.max(-22.5, z - 1.3), fx, z, CURB, 2.6, R.metal, C('#7a7a78', 0.6));
    addSign(SG.wide[2], -6.3, 9.2, -22.42, 3.2, 7.2, 'z', { tint: 1.5 });
    addSign(SG.square[3], -5.4, 3.4, -22.42, 2.2, 2.2, 'z', { tint: 1.2, power: 0.6 });
    // the cart: built in its own frame, then turned to face the street corner
    const cx = -4.75, cz = -19.3, ry = 0.72;
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const P = (lx, lz) => [cx + lx * cs + lz * sn, cz - lx * sn + lz * cs];
    const bx = (lx, y, lz, w, h, d, o = {}) => {
      const [x, z] = P(lx, lz);
      (o.B || D).box(x, y, z, w, h, d, { ry, ...o });
    };
    const WOOD = C('#8a6240', 0.7), WOODD = C('#4a3020', 0.7);
    bx(0, CURB + 0.62, 0, 2.5, 0.75, 1.1, { rect: R.wood, col: WOOD, B: W }); // body
    bx(0, CURB + 1.03, 0.42, 2.7, 0.06, 0.5, { rect: R.wood, col: C('#a87a50', 0.8) }); // counter
    for (const lx of [-1.2, 1.2]) for (const lz of [-0.5, 0.75]) bx(lx, CURB + 1.25, lz, 0.07, 2.4, 0.07, { col: WOODD });
    bx(0, CURB + 2.5, 0.15, 2.9, 0.08, 1.9, { col: C('#a02a1c', 0.8), rect: R.awning, rx: 0.12, B: W }); // roof
    bx(0, CURB + 2.36, 1.08, 2.9, 0.22, 0.04, { col: C('#a02a1c', 0.8) });
    for (const lx of [-0.9, 0.9]) {
      const [x, z] = P(lx, -0.62);
      D.put(new THREE.CylinderGeometry(0.33, 0.33, 0.08, 12), x, CURB + 0.33, z, { rz: Math.PI / 2, ry, col: DARK });
    }
    // noren across the front, lit from inside
    {
      const [x0, z0] = P(-1.2, 0.78), [x1, z1] = P(1.2, 0.78);
      S.quad([x0, CURB + 1.72, z0], [x1, CURB + 1.72, z1], [x1, CURB + 2.32, z1], [x0, CURB + 2.32, z0], SG.misc.noren.rect, [1.15, 1.15, 1.15], [0.2, zNorm(cz), 0]);
      const [mx, mz] = P(0.55, -0.48);
      const [m0x, m0z] = P(0.0, -0.46), [m1x, m1z] = P(1.1, -0.46);
      S.quad([m0x, CURB + 1.55, m0z], [m1x, CURB + 1.55, m1z], [m1x, CURB + 2.1, m1z], [m0x, CURB + 2.1, m0z], SG.misc.menu.rect, [0.85, 0.85, 0.85], [0.6, zNorm(cz), 0]);
      void mx, mz;
    }
    // two big lanterns on the corners, bare bulb inside
    for (const lx of [-1.38, 1.38]) {
      const [x, z] = P(lx, 0.86);
      S.quad([x - 0.2, CURB + 1.55, z], [x + 0.2, CURB + 1.55, z], [x + 0.2, CURB + 2.15, z], [x - 0.2, CURB + 2.15, z], SG.misc.lantern.rect, [1.9, 1.9, 1.9], [lx, zNorm(cz), 2]);
      D.box(x, CURB + 2.19, z, 0.16, 0.06, 0.16, { col: DARK });
      glows.push([x, CURB + 1.85, z + 0.1, 0.06, 0.02, 0.008, 2.2]);
    }
    {
      const [x, z] = P(0, 0.2);
      S.quad([x - 0.06, CURB + 2.2, z], [x + 0.06, CURB + 2.2, z], [x + 0.06, CURB + 2.32, z], [x - 0.06, CURB + 2.32, z], SG.misc.white.rect, C('#ffd9a0', 4), [0.4, zNorm(cz), 0]);
      field.add(x, CURB + 2.0, z, C('#ffb060', 2.6), 3.4);
      const [gx, gz] = P(0, 1.0);
      field.add(gx, CURB + 1.6, gz, C('#ff8a40', 1.4), 3.0);
      glows.push([x, CURB + 1.9, z, 0.06, 0.03, 0.01, 5.5]);
    }
    // pots, bowls, bottles on the counter; the pot steams
    {
      const [px, pz] = P(-0.55, -0.05);
      D.cyl(px, CURB + 1.0, pz, 0.24, 0.3, C('#8a8e92', 0.8), 10);
      {
        const [sx2, sz2] = P(-0.55, 0.95);
        for (let i = 0; i < 6; i++) steam.push([sx2 + (rnd() - 0.5) * 0.3, CURB + 1.5, sz2, 0.42, 0.27, 0.17, 0.55 + rnd() * 0.25]);
      }
      const [qx, qz] = P(0.5, -0.1);
      D.cyl(qx, CURB + 1.0, qz, 0.2, 0.22, C('#3a3c40', 0.8), 10);
      {
        const [sx2, sz2] = P(0.5, 0.95);
        for (let i = 0; i < 3; i++) steam.push([sx2, CURB + 1.5, sz2, 0.3, 0.2, 0.12, 0.5]);
      }
      for (let i = 0; i < 4; i++) steam.push([0.66, 0.05, -20.5, 0.1, 0.1, 0.14, 0.7]);
      for (let i = 0; i < 5; i++) {
        const [x, z] = P(-1.0 + i * 0.5, 0.45 + (i % 2) * 0.08);
        if (i % 2) D.cyl(x, CURB + 1.06, z, 0.085, 0.07, C('#e8e2d4', 0.8), 8, { rt: 0.11 });
        else D.cyl(x, CURB + 1.06, z, 0.035, 0.24, C(i ? '#2a5a3a' : '#6a3a1a', 0.8), 6, { rt: 0.015 });
      }
      for (let i = 0; i < 4; i++) {
        const [x, z] = P(0.95 + (i % 2) * 0.09, 0.1 + i * 0.08);
        D.cyl(x, CURB + 1.06, z, 0.03, 0.2, C('#c8b070', 0.7), 5);
      }
    }
    // stools, beer crates, gas bottle, bucket, a bicycle against the fence
    for (const lx of [-0.8, 0, 0.8]) {
      const [x, z] = P(lx, 1.35);
      D.cyl(x, CURB, z, 0.03, 0.45, STEEL, 5);
      D.cyl(x, CURB + 0.45, z, 0.17, 0.06, C('#a02a1c', 0.8), 10);
    }
    for (let i = 0; i < 3; i++) {
      const [x, z] = P(1.85, -0.3 + (i === 2 ? 0.05 : 0));
      D.box(x, CURB + 0.16 + i * 0.31, z, 0.44, 0.3, 0.34, { ry: ry + i * 0.12, rect: R.crate, col: C(i === 1 ? '#c8d8e8' : '#ffffff', 0.75) });
    }
    {
      const [x, z] = P(-1.75, -0.2);
      D.cyl(x, CURB, z, 0.16, 0.62, C('#8a9096', 0.8), 9);
      D.cyl(x, CURB + 0.62, z, 0.16, 0.12, C('#8a9096', 0.8), 9, { rt: 0.06 });
      const [bx2, bz2] = P(-1.7, 0.9);
      D.cyl(bx2, CURB, bz2, 0.15, 0.3, C('#2a6ab0', 0.8), 9, { rt: 0.19, open: true });
    }
    bike(-7.6, -18.4, 1.45);
    bike(-7.5, -17.2, 1.62);
  }
  /** A parked bicycle with a basket (function declaration: used by the stall lot above and the forecourt). */
  function bike(x, z, ry) {
    const col = C(['#2a6a8a', '#8a2a2a', '#c8c8c0', '#3a3a3a'][Math.floor(rnd() * 4)], 0.8);
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const P = (l, y) => [x + l * sn, y + CURB, z + l * cs];
    for (const l of [-0.52, 0.52]) {
      const g = new THREE.TorusGeometry(0.33, 0.025, 5, 16);
      const [px, py, pz] = P(l, 0.35);
      D.put(g, px, py, pz, { ry: ry + Math.PI / 2, rz: 0.12, col: DARK });
    }
    D.tube([P(-0.52, 0.35), P(-0.1, 0.36), P(0.3, 0.82), P(-0.2, 0.84), P(-0.52, 0.35)], 0.02, col, 4);
    D.tube([P(0.52, 0.35), P(0.34, 0.95), P(0.3, 1.02)], 0.02, col, 4);
    D.tube([P(-0.2, 0.84), P(-0.24, 0.95)], 0.018, STEEL, 4);
    const s = P(-0.26, 0.97);
    D.box(s[0], s[1], s[2], 0.1, 0.05, 0.24, { ry, col: DARK });
    const h = P(0.3, 1.04);
    D.box(h[0], h[1], h[2], 0.5, 0.03, 0.03, { ry, col: STEEL });
    const b = P(0.56, 0.86);
    D.box(b[0], b[1], b[2], 0.34, 0.22, 0.26, { ry, col: C('#5a5d60', 0.7), skip: 'py' });
  }

  // ------------------------------------------------------------------ vending machines in the mart's forecourt (right)
  {
    const z = -15.02;
    for (let i = 0; i < 3; i++) {
      const x = 3.25 + i * 1.02;
      const body = [C('#d8dade', 0.8), C('#b02a22', 0.8), C('#2450a8', 0.8)][i];
      W.box(x, CURB + 0.93, z, 0.96, 1.86, 0.7, { col: body });
      const spec = SG.vend[i];
      S.quad([x - 0.44, CURB + 0.08, z + 0.36], [x + 0.44, CURB + 0.08, z + 0.36], [x + 0.44, CURB + 1.82, z + 0.36], [x - 0.44, CURB + 1.82, z + 0.36], spec.rect, [1.25, 1.25, 1.25], [rnd(), zNorm(z), i === 1 ? 1 : 0]);
      D.box(x, CURB + 1.9, z + 0.05, 1.0, 0.06, 0.82, { col: [body[0] * 0.7, body[1] * 0.7, body[2] * 0.7] });
      field.add(x, CURB + 1.2, z + 1.1, C('#d8ecff', 0.9), 2.6);
    }
    glows.push([4.3, 1.2, z + 0.6, 0.02, 0.026, 0.034, 5]);
    // recycling bin with two holes, a crate of empties, bikes, a traffic cone, the forecourt canopy
    D.box(6.45, CURB + 0.5, z + 0.05, 0.6, 1.0, 0.5, { col: C('#3a6ab0', 0.7) });
    D.box(6.3, CURB + 0.82, z + 0.31, 0.14, 0.14, 0.02, { col: DARK });
    D.box(6.6, CURB + 0.82, z + 0.31, 0.14, 0.14, 0.02, { col: DARK });
    D.box(2.95, CURB + 0.16, z + 0.85, 0.44, 0.3, 0.34, { ry: 0.3, rect: R.crate, col: C('#ffffff', 0.75) });
    bike(4.9, -10.0, 0.25);
    bike(5.5, -10.4, 0.12);
    bike(4.2, -9.7, 0.4);
    D.cyl(3.0, CURB, -9.0, 0.16, 0.6, C('#e0501c', 0.9), 8, { rt: 0.03 });
    D.box(3.0, CURB + 0.02, -9.0, 0.36, 0.04, 0.36, { col: C('#e0501c', 0.9) });
    D.box(4.8, 3.5, -11.8, 2.9, 0.14, 6.6, { col: C('#5a5c60', 0.6) });
    S.quad([3.6, 3.44, -9.5], [5.9, 3.44, -9.5], [5.9, 3.44, -9.7], [3.6, 3.44, -9.7], SG.misc.white.rect, C('#e8f4ff', 2.6), [0.1, zNorm(-10), 0]);
    S.quad([3.6, 3.44, -13.0], [5.9, 3.44, -13.0], [5.9, 3.44, -13.2], [3.6, 3.44, -13.2], SG.misc.white.rect, C('#e8f4ff', 2.6), [0.7, zNorm(-13), 1]);
    field.add(4.8, 3.0, -9.6, C('#dff0ff', 1.8), 3.6);
    field.add(4.8, 3.0, -13.1, C('#dff0ff', 1.8), 3.6);
    addSign(SG.horiz[4], 4.9, 4.15, -8.6, 3.0, 0.75, 'z', { tint: 1.5, power: 0.5 });
  }
  // a delivery scooter left at the kerb with its box open, and bollards
  {
    const x = 2.55, z = -6.2, ry = 0.15;
    D.put(new THREE.TorusGeometry(0.2, 0.07, 6, 12), x, CURB + 0.27, z - 0.55, { ry: ry + Math.PI / 2, col: DARK });
    D.put(new THREE.TorusGeometry(0.2, 0.07, 6, 12), x + 0.03, CURB + 0.27, z + 0.55, { ry: ry + Math.PI / 2, col: DARK });
    D.box(x, CURB + 0.42, z - 0.1, 0.34, 0.2, 1.0, { ry, col: C('#d8d8d0', 0.8) });
    D.box(x, CURB + 0.7, z + 0.42, 0.36, 0.55, 0.14, { ry, rx: 0.25, col: C('#d8d8d0', 0.8) });
    D.box(x, CURB + 1.02, z + 0.5, 0.56, 0.04, 0.04, { ry, col: STEEL });
    D.box(x, CURB + 0.68, z - 0.2, 0.3, 0.1, 0.55, { ry, col: DARK });
    D.box(x, CURB + 0.98, z - 0.62, 0.46, 0.46, 0.46, { ry, col: C('#c02a20', 0.8), skip: 'py' });
    D.box(x, CURB + 1.3, z - 0.86, 0.46, 0.2, 0.04, { ry, rx: -0.5, col: C('#c02a20', 0.8) });
    S.quad([x - 0.05, CURB + 0.6, z - 0.9], [x + 0.05, CURB + 0.6, z - 0.9], [x + 0.05, CURB + 0.66, z - 0.9], [x - 0.05, CURB + 0.66, z - 0.9], SG.misc.white.rect, C('#ff2010', 1.2), [0, 0, 0]);
    for (const [bx, bz] of [[-2.2, -28.2], [2.2, -28.2], [-2.2, -31.8], [2.2, -31.8]]) {
      D.cyl(bx, CURB, bz, 0.06, 0.85, C('#d8d0c0', 0.7), 7);
      D.cyl(bx, CURB + 0.55, bz, 0.065, 0.12, C('#c03020', 0.8), 7);
    }
  }

  // ------------------------------------------------------------------ the bridge we stand on
  {
    const z = 4.3, top = 5.6, deck = 4.6;
    const PAINT = C('#6fa59a', 0.55), PAINTD = C('#4a7a70', 0.5);
    D.tube([[-5, top, z], [5, top, z]], 0.032, PAINT, 8);
    D.box(0, top - 0.09, z, 10, 0.035, 0.035, { col: PAINTD });
    D.box(0, deck + 0.18, z, 10, 0.05, 0.05, { col: PAINTD });
    D.box(0, deck + 0.04, z + 0.2, 10, 0.12, 0.5, { col: C('#5a5c5e', 0.6) });
    for (let x = -4.9; x <= 4.9; x += 0.12) D.cyl(x, deck + 0.18, z, 0.009, top - deck - 0.27, PAINT, 4);
    for (let x = -4.2; x <= 4.2; x += 1.68) {
      D.box(x, (top + deck) / 2 + 0.03, z, 0.07, top - deck + 0.06, 0.07, { col: PAINTD });
      D.box(x, top + 0.07, z, 0.1, 0.02, 0.1, { col: PAINTD });
    }
    // rust blooms where the paint has gone
    for (let i = 0; i < 14; i++) {
      const x = -3 + hash01(i + 900) * 6;
      D.box(x, top + 0.0325, z + (hash01(i + 950) - 0.5) * 0.02, 0.03 + hash01(i + 920) * 0.07, 0.002, 0.014 + hash01(i + 930) * 0.012, { col: C('#6a3a20', 0.6) });
    }
    // a can of coffee somebody left on the rail
    D.cyl(0.84, top + 0.08, z + 0.005, 0.027, 0.104, C('#ffffff', 0.85), 12, { rect: R.can });
    D.cyl(0.84, top + 0.184, z + 0.005, 0.024, 0.004, C('#c8ccd0', 0.9), 12);
    // two padlocks on the bars and a sticker on a post
    for (const [lx, c] of [[0.117, '#c8a030'], [-1.495, '#b03a5a']]) {
      D.box(lx, top - 0.3, z + 0.03, 0.05, 0.045, 0.02, { col: C(c, 0.8) });
      D.put(new THREE.TorusGeometry(0.018, 0.005, 4, 8, Math.PI), lx, top - 0.275, z + 0.02, { col: STEEL });
    }
    D.box(-0.84, top - 0.2, z + 0.037, 0.06, 0.06, 0.002, { col: C('#ffffff', 0.8), rect: [R.sticker[0], R.sticker[1], R.sticker[0] + 0.03, R.sticker[1] + 0.03] });
  }

  // ------------------------------------------------------------------ bake light, build meshes
  const mirror = new THREE.Group();
  mirror.scale.y = -1.22; // a little taller than true: wet asphalt smears reflections toward the viewer
  mirror.userData.noAO = true;
  scene.add(mirror);
  const noAO = (o) => ((o.userData.noAO = true), o);

  const gW = field.bake(W.geometry());
  const gD = field.bake(D.geometry());
  const gS = S.geometry();
  const meshW = new THREE.Mesh(gW, worldMat);
  const meshD = new THREE.Mesh(gD, worldMat);
  const meshS = noAO(new THREE.Mesh(gS, signMat));
  scene.add(meshW, meshD, meshS);
  mirror.add(noAO(new THREE.Mesh(gW, worldMirrorMat)), noAO(new THREE.Mesh(gS, signMirrorMat)));

  // ------------------------------------------------------------------ the wet road
  const roadMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: roadTex }, uTime: U.uTime, uRain: U.uRain, uWet: U.uWet, uNeon: U.uNeon, uFogCol: U.uFogCol, uFogDen: U.uFogDen, uAmb: U.uAmb, uLp: U.uLp, uLc: U.uLc },
    transparent: true,
    vertexShader: `
      attribute vec3 aBake; varying vec3 vBake; varying vec3 vWp; varying float vD;
      void main(){ vBake = aBake; vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; vec4 mv = viewMatrix * wp; vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      uniform sampler2D map; uniform float uTime, uRain, uWet, uNeon, uFogDen; uniform vec3 uFogCol, uAmb; uniform vec3 uLp[2]; uniform vec3 uLc[2];
      varying vec3 vBake; varying vec3 vWp; varying float vD;
      ${GLSL_NOISE}
      ${fogGLSL}
      void main(){
        vec2 uv = vec2((vWp.x + 2.0) / 4.0, 1.0 - (4.0 - vWp.z) / 64.0);
        vec3 alb = texture2D(map, uv).rgb;
        float paint = smoothstep(0.2, 0.5, alb.g);
        // standing water: low spots, wheel ruts, the gutters
        float n = vn(vWp.xz * 0.55 + 3.1) * 0.6 + vn(vWp.xz * 1.7 + 9.0) * 0.3 + vn(vWp.xz * 5.0) * 0.1;
        float gutter = smoothstep(1.15, 1.95, abs(vWp.x)) * step(abs(vWp.x), 2.05);
        float pud = smoothstep(0.56, 0.66, n + gutter * 0.2 + uWet * 0.13);
        // rain rings on the water
        float rip = 0.0;
        for (int i = 0; i < 2; i++) {
          float fi = float(i);
          vec2 g = vWp.xz * (2.3 + fi * 1.6) + fi * 13.7;
          vec2 id = floor(g); vec2 f = fract(g) - 0.5;
          float h = h21(id + fi * 17.0);
          float tt = fract(uTime * (0.8 + h * 0.5) + h * 7.0);
          float d = length(f - (vec2(h21(id + 3.0), h21(id + 9.0)) - 0.5) * 0.5);
          rip += (1.0 - tt) * smoothstep(0.05, 0.0, abs(d - tt * 0.4)) * step(h, uRain * 0.85 + 0.08);
        }
        vec3 V = normalize(cameraPosition - vWp);
        float fres = 0.04 + 0.96 * pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0);
        float grain = 0.8 + 0.4 * vn(vWp.xz * 7.0);
        float R = mix((0.16 + 0.62 * fres) * grain, 0.6 + 0.4 * fres, pud);
        R *= mix(1.0, 0.7, paint * (1.0 - pud));
        R = clamp(R + rip * 0.12 * pud, 0.0, 0.97) * (0.55 + 0.45 * uWet);
        vec3 L = uAmb + vBake * uNeon;
        for (int i = 0; i < 2; i++) { vec3 dl = uLp[i] - vWp; L += uLc[i] / (1.0 + dot(dl, dl) * 0.3); }
        vec3 col = alb * L * mix(1.0, 0.5, pud);
        rip *= 1.0 - smoothstep(14.0, 30.0, vD);
        col += rip * pud * (uAmb * 1.0 + vBake * 0.25);
        float fog = fogK(vD);
        col = mix(col, uFogCol, fog);
        gl_FragColor = vec4(col, 1.0 - R * (1.0 - fog));
      }`,
  });
  {
    const RB = new Batch([0, 0, 1, 1]);
    for (let z = 9; z > -125; z -= 1) {
      if (z <= -45.5 && z > -54.5) continue;
      for (let x = -RW; x < RW; x += 0.5) floorQ(RB, x, x + 0.5, z - 1, z, 0);
    }
    for (let x = -60; x < 60; x += 2) for (let z = -45.5; z > -54.5; z -= 1.5) floorQ(RB, x, x + 2, z - 1.5, z, 0);
    const g = field.bake(RB.geometry());
    g.deleteAttribute('color');
    g.deleteAttribute('uv');
    const road = new THREE.Mesh(g, roadMat);
    road.renderOrder = 1;
    scene.add(road);
  }

  // ------------------------------------------------------------------ sky
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uDusk: U.uDusk, uFogCol: U.uFogCol, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlowC: { value: new THREE.Color() }, uCity: { value: new THREE.Color() } },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform float uTime, uDusk; uniform vec3 uZen, uHor, uGlowC, uCity, uFogCol; varying vec3 vDir;
      ${GLSL_NOISE}
      void main(){
        vec3 d = normalize(vDir);
        float h = abs(d.y);
        vec3 col = mix(uHor, uZen, pow(h, 0.5));
        // the last light sits low behind the tower (-z)
        float toward = smoothstep(-0.2, 1.0, -d.z);
        col += uGlowC * exp(-h * 3.2) * (0.3 + 0.7 * toward);
        // rain cloud, lit from underneath by the city
        vec2 q = d.xz / (h + 0.22);
        float c = vn(q * 1.3 + vec2(uTime * 0.012, 0.0)) * 0.55 + vn(q * 3.1 - vec2(uTime * 0.02, 1.7)) * 0.3 + vn(q * 7.0 + 4.0) * 0.15;
        float cl = smoothstep(0.36, 0.64, c);
        float fine = vn(q * 13.0 + vec2(uTime * 0.03, 2.0));
        vec3 under = uCity * (0.45 + 1.0 * exp(-h * 2.0)) * (0.7 + 0.6 * fine) + uGlowC * 0.8 * exp(-h * 4.0) * toward;
        col = mix(col * 1.15, mix(uZen * 0.55, under, 0.55), cl * 0.9);
        col = mix(col, uFogCol, exp(-h * 9.0) * 0.85);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = noAO(new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), skyMat));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // ------------------------------------------------------------------ the giant screen
  const mkScreen = (mirrored) => new THREE.ShaderMaterial({
    defines: mirrored ? { MIRROR: 1 } : {},
    uniforms: { mask: { value: maskTex }, uTime: U.uTime, uEnergy: U.uEnergy, uGlitch: U.uGlitch, uFogCol: U.uFogCol, uFogDen: U.uFogDen, uLevel: { value: 1.5 }, uPulse: U.uPulse },
    vertexShader: `varying vec2 vUv; varying float vD; varying float vY; void main(){ vUv = uv; vY = position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      uniform sampler2D mask; uniform float uTime, uEnergy, uGlitch, uFogDen, uLevel, uPulse; uniform vec3 uFogCol; varying vec2 vUv; varying float vD; varying float vY;
      ${GLSL_NOISE}
      ${fogGLSL}
      vec3 pal(float t){ return 0.5 + 0.5 * cos(6.2831 * (t + vec3(0.0, 0.33, 0.67))); }
      void main(){
        vec2 uv = vUv;
        #ifdef MIRROR
          uv.x += (sin(vY * 2.3 + uTime * 2.0) + 0.5 * sin(vY * 5.1 - uTime * 3.1)) * 0.02;
        #endif
        // the glitch: bands of the picture slide sideways and the colour channels part; brightness holds
        float band = floor(uv.y * 16.0), gt = floor(uTime * 4.0);
        float gk = step(0.5, h21(vec2(band, gt))) * uGlitch;
        uv.x = fract(uv.x + (h21(vec2(band + 3.0, gt)) - 0.5) * 0.4 * gk);
        float split = 0.012 * uGlitch + 0.05 * gk;
        float flow = vn(vec2(uv.x * 2.0 + uTime * 0.05, uv.y * 3.0 - uTime * 0.11)) * 0.6 + vn(uv * 6.0 + uTime * 0.07) * 0.4;
        vec3 a = mix(vec3(0.95, 0.10, 0.48), vec3(0.08, 0.72, 0.95), smoothstep(0.3, 0.7, flow + 0.25 * sin(uTime * 0.07)));
        // A dark enamel disc behind the glyph, with an orbiting pair of neon arcs.
        // Correct the panel aspect so the halo stays circular on the tower.
        vec2 p = (uv - vec2(0.5, 0.707)) * vec2(1.0, 21.0 / 12.5);
        float r = length(p);
        float angle = uTime * 0.56;
        float sweep = dot(p, vec2(cos(angle), sin(angle))) / max(r, 0.001);
        vec3 ice = vec3(0.025, 0.97, 1.45);
        vec3 rose = vec3(1.65, 0.04, 0.32);
        vec3 tube = mix(rose, ice, smoothstep(-0.3, 0.3, sweep));
        float edge = abs(r - 0.419);
        float arc = smoothstep(0.08, 0.24, abs(sweep));
        vec3 col = a * (0.08 + 0.42 * flow) * mix(0.24, 1.0, smoothstep(0.34, 0.46, r));
        col += tube * (0.4 * exp(-edge * 19.0) + 2.0 * arc * (1.0 - smoothstep(0.009, 0.023, edge)));
        col += tube * (0.22 + uEnergy * 0.25) * smoothstep(0.85, 1.0, abs(sweep)) * exp(-abs(r - 0.466) * 65.0);
        // music: an equaliser along the foot; talk: one slow line
        float bars = 9.0, bi = floor(uv.x * bars), bx = fract(uv.x * bars);
        float hgt = 0.03 + 0.2 * (0.5 + 0.5 * sin(uTime * (1.6 + h21(vec2(bi, 1.0)) * 2.0) + bi * 1.7)) * (0.4 + 0.6 * vn(vec2(bi * 3.1, uTime * 0.7)));
        float eq = step(uv.y, 0.05 + hgt) * step(0.16, bx) * step(bx, 0.84) * step(0.05, uv.y);
        float wave = 1.0 - smoothstep(0.0, 0.012, abs(uv.y - 0.13 - 0.03 * sin(uv.x * 9.0 + uTime * 0.9)));
        col += mix(vec3(wave) * 0.7, eq * vec3(1.0, 0.92, 0.75), uEnergy);
        vec2 muv = vec2(uv.x, uv.y);
        vec3 ink = vec3(texture2D(mask, muv + vec2(split, 0.0)).r, texture2D(mask, muv).r, texture2D(mask, muv - vec2(split, 0.0)).r);
        col += ink * mix(vec3(1.55), vec3(1.9, 1.28, 0.72), smoothstep(0.48, 0.64, uv.y));
        col = mix(col, pal(band * 0.13 + gt * 0.1) * 0.8, gk * step(0.75, h21(vec2(band + 9.0, gt))));
        #ifndef MIRROR
          vec2 px = fract(vUv * vec2(64.0, 108.0));
          col *= 0.72 + 0.28 * smoothstep(0.08, 0.3, px.x) * smoothstep(0.08, 0.3, px.y);
        #else
          col *= 0.8;
        #endif
        col *= uLevel * (1.0 + 0.5 * uPulse * smoothstep(0.0, 0.3, uPulse));
        col = mix(col, uFogCol, fogK(vD) * 0.7);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const screenMat = mkScreen(false), screenMirrorMat = mkScreen(true);
  {
    const g = new THREE.PlaneGeometry(SCREEN.w, SCREEN.h);
    const m = noAO(new THREE.Mesh(g, screenMat));
    m.position.set(SCREEN.x, SCREEN.y, SCREEN.z);
    scene.add(m);
    const m2 = noAO(new THREE.Mesh(g, screenMirrorMat));
    m2.position.copy(m.position);
    mirror.add(m2);
    field.add(0, 30, TZ + 20, C('#b060ff', 3), 14);
    glows.push([SCREEN.x, SCREEN.y, SCREEN.z + 1, 0.03, 0.018, 0.04, 46]);
  }

  // ------------------------------------------------------------------ train
  const train = new THREE.Group();
  const trainMirror = new THREE.Group();
  const TRAIN_LEN = 5 * 17.6;
  {
    const T = new Batch(R.white);
    const fy = 13.5;
    for (let c = 0; c < 5; c++) {
      const x0 = -TRAIN_LEN / 2 + c * 17.6;
      const seq = ['train_win', 'train_door', 'train_win', 'train_win', 'train_door', 'train_win'];
      const segW = 17 / 6;
      for (let i = 0; i < 6; i++) {
        const xa = x0 + i * segW, xb = xa + segW;
        wallQ(T, xa, 1.45, xb, 1.45, fy, fy + 3.1, R[seq[i]]);
        wallQ(T, xb, -1.45, xa, -1.45, fy, fy + 3.1, R[seq[i]]);
      }
      T.box(x0 + 8.5, fy + 3.2, 0, 17, 0.25, 2.7, { col: C('#8a9096', 0.8) });
      T.box(x0 + 8.5, fy + 3.45, 0, 4.2, 0.3, 1.7, { col: C('#70767c', 0.8) });
      T.box(x0 + 8.5, fy - 0.35, 0, 15, 0.7, 2.3, { col: DARK });
      for (const e of [0, 17]) wallQ(T, x0 + e, e ? -1.45 : 1.45, x0 + e, e ? 1.45 : -1.45, fy, fy + 3.1, R.white, C('#b8bec4', 0.8));
      if (c === 1 || c === 3) {
        // pantograph
        T.tube([[x0 + 7.4, fy + 3.6, 0], [x0 + 8.6, fy + 4.6, 0], [x0 + 7.6, fy + 5.3, 0]], 0.04, DARK, 4);
        T.box(x0 + 7.6, fy + 5.32, 0, 0.1, 0.05, 1.6, { col: DARK });
      }
    }
    // cab ends: dark windscreen, lamp clusters (emissive tiles)
    for (const e of [-1, 1]) {
      const x = (e * TRAIN_LEN) / 2 + (e > 0 ? -0.6 : 0) + e * 0.02 + (e > 0 ? 0 : 0);
      const xx = e > 0 ? x : x;
      T.box(xx, fy + 2.1, 0, 0.04, 1.1, 2.2, { col: C('#0a0c10') });
      for (const dz of [-0.95, 0.95]) T.box(xx + e * 0.01, fy + 0.75, dz, 0.05, 0.22, 0.4, { rect: R.e_white, col: [0, 0, 0] });
    }
    const g = T.geometry();
    g.setAttribute('aBake', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    train.add(new THREE.Mesh(g, worldMat));
    trainMirror.add(noAO(new THREE.Mesh(g, worldMirrorMat)));
    train.userData.dyn = trainMirror.userData.dyn = true;
    scene.add(train);
    mirror.add(trainMirror);
  }

  // ------------------------------------------------------------------ taxi
  const taxi = new THREE.Group();
  const taxiMirror = new THREE.Group();
  {
    const T = new Batch(R.white);
    const BODY = C('#1c6a62', 0.85), GLASS = C('#0c1014');
    T.box(0, 0.62, 0, 1.62, 0.6, 4.3, { col: BODY });
    T.box(0, 1.14, -0.15, 1.5, 0.5, 2.3, { col: GLASS });
    T.box(0, 1.41, -0.15, 1.46, 0.06, 2.1, { col: BODY });
    T.box(0, 0.86, 0, 1.64, 0.07, 4.32, { col: C('#e08a20', 0.85) }); // the company stripe
    for (const sx of [-1, 1]) {
      for (const sz of [-1.35, 1.35]) T.put(new THREE.CylinderGeometry(0.31, 0.31, 0.2, 12), sx * 0.76, 0.31, sz, { rz: Math.PI / 2, col: DARK });
      T.box(sx * 0.6, 0.78, 2.16, 0.36, 0.12, 0.04, { rect: R.e_red, col: [0, 0, 0] }); // tail lamps (toward the bridge)
      T.box(sx * 0.6, 0.72, -2.16, 0.34, 0.12, 0.04, { rect: R.e_white, col: [0, 0, 0] });
      T.box(sx * 0.86, 1.02, -0.9, 0.12, 0.09, 0.16, { col: BODY }); // mirrors
    }
    T.box(0, 0.6, 2.17, 0.42, 0.14, 0.02, { col: C('#e8e8e0', 0.9) }); // plate
    T.box(0, 1.53, -0.2, 0.42, 0.16, 0.16, { rect: R.e_amber, col: [0, 0, 0] }); // roof lamp
    T.box(0.32, 1.12, 1.0, 0.3, 0.02, 0.02, { rect: R.e_cyan, col: [0, 0, 0] }); // the meter glowing through the back glass
    T.box(-0.4, 0.95, 2.165, 0.16, 0.1, 0.01, { rect: [R.sticker[0], R.sticker[1], R.sticker[0] + 0.03, R.sticker[1] + 0.03], col: C('#ffffff', 0.8) });
    const g = T.geometry();
    g.setAttribute('aBake', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    taxi.add(new THREE.Mesh(g, worldMat));
    taxiMirror.add(noAO(new THREE.Mesh(g, worldMirrorMat)));
    scene.add(taxi);
    mirror.add(taxiMirror);
  }

  // ------------------------------------------------------------------ people under umbrellas
  const NP = 30;
  const people = [];
  let bodies, legs, brollies, bodyBake, brollyBake;
  {
    const pr = makeRnd(909);
    const torso = new THREE.CapsuleGeometry(0.19, 0.62, 3, 8);
    torso.scale(1, 1, 0.68);
    torso.translate(0, 1.12, 0);
    const head = new THREE.SphereGeometry(0.115, 8, 6);
    head.translate(0, 1.66, 0);
    const arm = new THREE.BoxGeometry(0.08, 0.36, 0.1);
    arm.translate(0.2, 1.28, 0.06);
    const bag = new THREE.BoxGeometry(0.1, 0.26, 0.3);
    bag.translate(-0.3, 0.82, 0.02);
    const arm2 = new THREE.BoxGeometry(0.085, 0.58, 0.11);
    arm2.translate(-0.235, 1.14, 0);
    const sh = new THREE.CapsuleGeometry(0.085, 0.3, 2, 6);
    sh.rotateZ(Math.PI / 2);
    sh.translate(0, 1.43, 0);
    const shade = (g, v) => {
      const n = g.attributes.position.count, c = new Float32Array(n * 3).fill(v);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      return g;
    };
    // hair / hood, hands and bag read darker than the coat (the coat colour is the instance colour)
    const bodyG = BGU.mergeGeometries([shade(torso.toNonIndexed(), 1), shade(head.toNonIndexed(), 0.3), shade(arm.toNonIndexed(), 0.8), shade(bag.toNonIndexed(), 0.45), shade(arm2.toNonIndexed(), 0.85), shade(sh.toNonIndexed(), 1)]);
    const legG = new THREE.BoxGeometry(0.13, 0.82, 0.15);
    legG.translate(0, -0.41, 0);
    shade(legG, 1);
    let cap = new THREE.SphereGeometry(0.66, 8, 2, 0, TAU, 0, 1.12).toNonIndexed();
    cap.scale(1, 0.5, 1);
    cap.translate(0, 1.84, 0);
    cap.computeVertexNormals();
    const shaft = new THREE.CylinderGeometry(0.012, 0.012, 0.95, 5).toNonIndexed();
    shaft.translate(0.2, 1.72, 0.06);
    cap.translate(0.2, 0, 0.06);
    const tip = new THREE.CylinderGeometry(0.004, 0.012, 0.09, 5).toNonIndexed();
    tip.translate(0.2, 2.21, 0.06);
    const brollyG = BGU.mergeGeometries([cap, shaft, tip]);
    const mk = (geo, n, mat) => {
      const im = new THREE.InstancedMesh(geo, mat, n);
      const bake = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      bake.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aBake', bake);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.userData.dyn = true;
      scene.add(im);
      const m2 = noAO(new THREE.InstancedMesh(geo, mat, n));
      m2.instanceMatrix = im.instanceMatrix;
      m2.frustumCulled = false;
      mirror.add(m2);
      im.userData.twin = m2;
      return [im, bake];
    };
    const bodyMat = neonPatch(new THREE.MeshStandardMaterial({ roughness: 0.78, vertexColors: true }), 'p');
    const brollyMat = neonPatch(new THREE.MeshStandardMaterial({ roughness: 0.34, side: THREE.DoubleSide }), 'u');
    [bodies, bodyBake] = mk(bodyG, NP, bodyMat);
    legs = mk(legG, NP * 2, bodyMat)[0];
    [brollies, brollyBake] = mk(brollyG, NP, brollyMat);
    const COATS = ['#1c1e24', '#2a2c36', '#3a3026', '#4a2a2a', '#26323a', '#5a5a52', '#1a2a3a', '#6a5a40', '#303a2a'];
    const BROLLY = ['#8a98a2', '#8a98a2', '#98a4aa', '#14161a', '#14161a', '#1a2a5a', '#b02a2a', '#d8b020', '#1c8a80', '#d86a9a', '#e8e4d8'];
    const col = new THREE.Color();
    for (let i = 0; i < NP; i++) {
      const p = { i, sway: pr() * 6, pace: 1.0 + pr() * 0.45, brolly: true, scale: 0.94 + pr() * 0.12 };
      if (i < 20) {
        // walkers on the two pavements
        p.kind = 'walk';
        p.side = i % 2 ? 1 : -1;
        p.x = p.side * (2.55 + pr() * 0.65);
        p.dir = pr() < 0.5 ? 1 : -1;
        p.z0 = pr() * 94;
      } else if (i < 24) {
        p.kind = 'cross';
        p.z = -29.2 - (i - 20) * 0.55;
        p.ph = pr() * 40;
        p.per = 34 + pr() * 14;
      } else {
        p.kind = 'stand';
        // [x, y, z, heading, sitting, umbrella]
        const S2 = [
          [-4.05, CURB - 0.42, -18.35, 0.72 + Math.PI, 1, 0],
          [-3.5, CURB - 0.42, -18.95, 0.72 + Math.PI, 1, 0],
          [-5.35, CURB, -19.9, 0.72, 0, 0], // the cook
          [3.9, CURB, -13.9, Math.PI, 0, 1], // choosing a drink
          [-2.9, CURB, -23.6, 0.5, 0, 1], // waiting, phone out
          [2.8, CURB, -31.0, -1.2, 0, 1],
        ][i - 24];
        Object.assign(p, { x: S2[0], y: S2[1], z: S2[2], ry: S2[3], sit: S2[4], brolly: !!S2[5] });
      }
      people.push(p);
      bodies.setColorAt(i, col.set(i === 26 ? '#e8e4dc' : COATS[Math.floor(pr() * COATS.length)]));
      legs.setColorAt(i * 2, col.set('#16171c'));
      legs.setColorAt(i * 2 + 1, col.set('#16171c'));
      brollies.setColorAt(i, col.set(BROLLY[Math.floor(pr() * BROLLY.length)]));
    }
    for (const im of [bodies, legs, brollies]) im.userData.twin.instanceColor = im.instanceColor;
  }
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const _bk = [0, 0, 0];
  const setInst = (im, i, x, y, z, ry, s, rx = 0, rz = 0) => {
    _e.set(rx, ry, rz, 'YXZ');
    _q.setFromEuler(_e);
    im.setMatrixAt(i, _m4.compose(_p.set(x, y, z), _q, _s.set(s, s, s)));
  };
  const updatePeople = (t) => {
    for (const p of people) {
      let x, y = CURB, z, ry, step = 0, moving = 1;
      if (p.kind === 'walk') {
        const span = 96;
        const u = (((p.z0 + p.dir * p.pace * t) % span) + span) % span;
        z = 6 - u;
        x = p.x + 0.12 * Math.sin(t * 0.21 + p.sway);
        ry = p.dir > 0 ? Math.PI : 0;
        // people on the cross street step down to the road
        if (z < -45 && z > -55.5) y = 0;
        step = t * p.pace * 3.6 + p.sway;
      } else if (p.kind === 'cross') {
        // wait at the kerb, cross, wait, cross back
        const u = ((t + p.ph) % p.per) / p.per;
        const k = u < 0.5 ? smooth(0.08, 0.42, u) : 1 - smooth(0.58, 0.92, u);
        const going = (u > 0.08 && u < 0.42) || (u > 0.58 && u < 0.92);
        x = lerp(-2.7, 2.7, k);
        z = p.z;
        y = Math.abs(x) > RW ? CURB : 0;
        ry = u < 0.5 ? Math.PI / 2 : -Math.PI / 2;
        moving = going ? 1 : 0;
        step = going ? t * 4.2 + p.sway : 0;
      } else {
        x = p.x;
        y = p.y;
        z = p.z;
        ry = p.ry + 0.08 * Math.sin(t * 0.3 + p.sway);
        moving = 0;
      }
      const bob = moving * 0.025 * Math.abs(Math.sin(step));
      const lean = p.kind === 'stand' ? 0 : 0.05;
      setInst(bodies, p.i, x, y + bob, z, ry, p.scale, lean);
      const sw = moving * 0.5 * Math.sin(step);
      const cs = Math.cos(ry), sn = Math.sin(ry);
      for (let l = 0; l < 2; l++) {
        const off = (l ? 0.09 : -0.09) * p.scale;
        if (p.sit) setInst(legs, p.i * 2 + l, x + off * cs + 0.2 * sn, y + 0.84 * p.scale, z - off * sn + 0.2 * cs, ry, p.scale * 0.9, -1.3);
        else setInst(legs, p.i * 2 + l, x + off * cs, y + 0.84 * p.scale + bob, z - off * sn, ry, p.scale, l ? sw : -sw);
      }
      if (p.brolly) setInst(brollies, p.i, x, y + bob, z, ry, p.scale, 0.1 + 0.03 * Math.sin(step * 0.5), 0.05 * Math.sin(t * 0.7 + p.sway));
      else brollies.setMatrixAt(p.i, _zero);
      field.sample(x, y + 1.2, z, 0, 2, 0, _bk, 0);
      bodyBake.setXYZ(p.i, _bk[0], _bk[1], _bk[2]);
      field.sample(x, y + 2.1, z, 0, 1, 0, _bk, 0);
      brollyBake.setXYZ(p.i, _bk[0], _bk[1], _bk[2]);
    }
    bodies.instanceMatrix.needsUpdate = legs.instanceMatrix.needsUpdate = brollies.instanceMatrix.needsUpdate = true;
    bodyBake.needsUpdate = brollyBake.needsUpdate = true;
  };

  // ------------------------------------------------------------------ sprites: halos, steam, moving lamps, drones
  const spriteMat = () =>
    new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uGlow: U.uGlow, uFogDen: U.uFogDen, uWind: U.uWind },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 iPos; attribute vec4 iCol; attribute vec2 iSize;
        uniform float uTime, uGlow, uFogDen, uWind; varying vec2 vC; varying vec3 vCol;
        void main(){
          vec3 c = iPos; float size = iSize.x; float a = uGlow;
          if (iCol.a > 1.5) { a = 1.0; }
          else if (iCol.a > 0.5) {
            float life = fract(uTime * 0.17 + iSize.y);
            c += vec3(sin(iSize.y * 40.0 + life * 4.0) * 0.22 * life + (0.3 + uWind * 3.0) * life * life, life * 2.5, cos(iSize.y * 23.0 + life * 3.0) * 0.2 * life);
            size *= 0.35 + 1.3 * life;
            a = sin(3.14159 * life); a *= a;
          }
          vec4 mv = viewMatrix * modelMatrix * vec4(c, 1.0);
          mv.xy += position.xy * size;
          vCol = iCol.rgb * a * exp(-uFogDen * uFogDen * mv.z * mv.z * 0.5);
          vC = position.xy;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec2 vC; varying vec3 vCol; void main(){ float f = max(0.0, 1.0 - length(vC) * 2.0); f = f * f * (3.0 - 2.0 * f); gl_FragColor = vec4(vCol * f * f, 1.0); }`,
    });
  const makeSprites = (n, dynamic) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const pos = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const col = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    const size = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    if (dynamic) [pos, col, size].forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iPos', pos);
    g.setAttribute('iCol', col);
    g.setAttribute('iSize', size);
    g.instanceCount = n;
    const m = new THREE.Mesh(g, spriteMat());
    m.frustumCulled = false;
    m.renderOrder = 3;
    m.userData.noAO = true;
    return { m, pos, col, size, g };
  };
  if (Q.lights) for (const l of lampHeads) glows.push([l[0], l[1], l[2], 0.05, 0.06, 0.08, 2.6]);
  {
    const list = (Q.lights ? glows : glows.filter((g) => g[6] > 20)).map((g) => [...g, 0]).concat(steam.map((s) => [...s, 1]));
    const sp = makeSprites(list.length, false);
    list.forEach((s, i) => {
      sp.pos.setXYZ(i, s[0], s[1], s[2]);
      sp.col.setXYZW(i, s[3], s[4], s[5], s[7]);
      sp.size.setXY(i, s[6], hash01(i * 7 + 3));
    });
    scene.add(sp.m);
  }
  const NDR = 44;
  const DYN = 12 + NDR;
  const dyn = makeSprites(DYN, true);
  scene.add(dyn.m);
  const dynM = makeSprites(8, true); // reflections of the taxi's lamps, drawn under the road surface
  dynM.m.renderOrder = 0;
  mirror.add(dynM.m);
  const setDyn = (sp, i, x, y, z, r, g, b, size) => {
    sp.pos.setXYZ(i, x, y, z);
    sp.col.setXYZW(i, r, g, b, 2);
    sp.size.setXY(i, size, 0);
  };

  // ------------------------------------------------------------------ rain
  const RAIN_BOX_X = 16; // the rain repeats every 16 m across: its sideways drift wraps there
  const rainXPh = phase(RAIN_BOX_X);
  const rainMat = new THREE.ShaderMaterial({
    // uRainX: how far the wind has carried the rain sideways, integrated in update() (uWind × uTime would
    // jump by uTime × Δwind at every gust and swing the rain faster the longer the page is open)
    uniforms: { uTime: U.uTime, uRain: U.uRain, uWind: U.uWind, uRainX: { value: 0 }, uCol: { value: new THREE.Color(0.5, 0.55, 0.7) }, uCam: { value: new THREE.Vector3() } },
    side: THREE.DoubleSide, // the streak quad is built along the fall direction, so its winding flips
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 aSeed; uniform float uTime, uRain, uWind, uRainX; uniform vec3 uCam; varying float vA; varying float vX;
      void main(){
        vec3 box = vec3(${RAIN_BOX_X.toFixed(1)}, 20.0, 40.0);
        vec3 org = vec3(uCam.x - 8.0, 0.0, uCam.z - 41.0);
        float sp = 10.0 + aSeed.w * 5.0;
        vec3 vel = vec3(uWind * 14.0, -sp, 0.0);
        vec3 p = org + mod(aSeed.xyz * box + vec3(uRainX, -sp * uTime, 0.0) - org, box);
        vec3 dir = normalize(vel);
        vec3 pv = (viewMatrix * vec4(p, 1.0)).xyz;
        vec3 dv = (viewMatrix * vec4(dir, 0.0)).xyz;
        vec2 side = normalize(vec2(-dv.y, dv.x) + 1e-5);
        float len = 0.28 + 0.5 * uRain + aSeed.w * 0.2;
        float wdt = max(0.006, -pv.z * 0.0016);
        pv += dv * len * position.y + vec3(side * position.x * wdt, 0.0);
        float keep = step(fract(aSeed.w * 7.31 + aSeed.x * 3.7), 0.12 + uRain * 0.88);
        vA = keep * (0.35 + 0.65 * aSeed.w) * smoothstep(0.8, 6.0, -pv.z) * (1.0 - smoothstep(26.0, 40.0, -pv.z));
        vX = position.x;
        gl_Position = projectionMatrix * vec4(pv, 1.0);
      }`,
    fragmentShader: `uniform vec3 uCol; uniform float uRain; varying float vA; varying float vX; void main(){ float a = vA * (1.0 - abs(vX)) * (0.13 + 0.05 * uRain); gl_FragColor = vec4(uCol, a); }`,
  });
  {
    const rr2 = makeRnd(55);
    const n = Q.count ? Q.count(2600) : 2600;
    const pos = new Float32Array(n * 12), seed = new Float32Array(n * 16), idx = new Uint16Array(n * 6);
    for (let i = 0; i < n; i++) {
      const s = [rr2(), rr2(), rr2(), rr2()];
      const c = [[-1, 0], [1, 0], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) {
        pos.set([c[k][0], c[k][1], 0], i * 12 + k * 3);
        seed.set(s, i * 16 + k * 4);
      }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = noAO(new THREE.Mesh(g, rainMat));
    m.frustumCulled = false;
    m.renderOrder = 4;
    scene.add(m);
  }

  // ------------------------------------------------------------------ lights and fog
  const hemi = new THREE.HemisphereLight(0x39407a, 0x2a1820, 2.0);
  // No sun and no point lights: after sunset the sky glow (behind the tower, -z) reaches surfaces through the
  // environment map, and every fixture lights its surroundings through the baked field. Real lights would
  // also light the upside-down reflection copy from the wrong side.
  scene.add(hemi);
  scene.fog = new THREE.FogExp2(0x100c20, 0.014);

  ctx.post.exposure = 1.0;
  Object.assign(ctx.post.bloom, { strength: 0.45, radius: 0.6, threshold: 1.0 });
  Object.assign(ctx.post.ao, { intensity: 1.1 });

  // ------------------------------------------------------------------ per-frame
  const cZen = new THREE.Color(), cHor = new THREE.Color(), cGlow = new THREE.Color(), cCity = new THREE.Color(), cFog = new THREE.Color(), cTmp = new THREE.Color();
  const dr = makeRnd(404);
  const drones = [];
  for (let i = 0; i < NDR; i++) drones.push({ a: i / NDR, r: dr(), s: dr(), c: i % 7 === 0 ? [1.6, 0.25, 0.9] : i % 5 === 0 ? [1.6, 1.3, 0.6] : [0.5, 1.5, 1.7] });
  const look = new THREE.Vector3();

  function update(t, dt, env) {
    const dusk = duskOf(env.hour);
    const E = clamp(((env.energy === undefined ? (env.music ? 1 : 0.55) : env.energy) - 0.55) / 0.45, 0, 1);
    const idle = clamp((0.55 - (env.energy === undefined ? 0.55 : env.energy)) / 0.13, 0, 1);
    const pulse = env.pulse || 0;
    // --- weather: drizzle <-> downpour every 2.5 min, a fog bank every ~4 min
    const rain = 0.16 + 0.84 * smooth(0.25, 0.9, 0.5 + 0.5 * Math.sin((t / 150) * TAU + 0.35));
    const fogE = smooth(0.62, 0.96, 0.5 + 0.5 * Math.sin((t / 235) * TAU + 2.2));
    const wind = 0.06 + 0.05 * Math.sin(t * 0.13) + 0.04 * Math.sin(t * 0.31 + 1) + pulse * 0.16;
    U.uTime.value = t;
    U.uEnergy.value = E;
    U.uPulse.value = pulse;
    U.uRain.value = rain;
    U.uWind.value = wind;
    rainMat.uniforms.uRainX.value = rainXPh.step(t, dt, wind * 14);
    U.uWet.value = 0.55 + 0.45 * smooth(0.1, 0.7, rain);
    U.uDusk.value = dusk;
    // --- sky, fog, light: one dusk value drives all of it
    cZen.set(0x05060f).lerp(cTmp.set(0x20286a), dusk);
    cHor.set(0x20143a).lerp(cTmp.set(0x8a4a78), dusk);
    cGlow.set(0x3a1440).lerp(cTmp.set(0xff6a4a), dusk).multiplyScalar(0.35 + 0.65 * dusk);
    cCity.set(0x24102c).lerp(cTmp.set(0x5a3460), dusk);
    cFog.set(0x08070f).lerp(cTmp.set(0x231a30), dusk);
    cFog.lerp(cTmp.set(0x4a4072), fogE * 0.8);
    cFog.multiplyScalar(1 + 0.25 * E * 0.3);
    skyMat.uniforms.uZen.value.copy(cZen);
    skyMat.uniforms.uHor.value.copy(cHor);
    skyMat.uniforms.uGlowC.value.copy(cGlow);
    skyMat.uniforms.uCity.value.copy(cCity);
    const den = 0.0075 + 0.003 * rain + 0.02 * fogE;
    U.uFogCol.value.copy(cFog);
    U.uFogDen.value = den;
    scene.fog.color.copy(cFog);
    scene.fog.density = den;
    hemi.color.set(0x2c3270).lerp(cTmp.set(0x6a6aa8), dusk);
    hemi.groundColor.set(0x2a1622).lerp(cTmp.set(0x4a3040), dusk);
    hemi.intensity = lerp(1.5, 2.6, dusk);
    U.uAmb.value.set(0x0c0e1c).lerp(cTmp.set(0x24223a), dusk);
    // --- signage level: calmer in talk, fuller in music, a touch lower when the radio is paused
    U.uSign.value = (0.92 + 0.14 * E - 0.12 * idle) * lerp(1.0, 0.94, dusk);
    U.uNeon.value = (0.95 + 0.2 * E - 0.1 * idle) * (1 + 0.35 * pulse * smooth(0, 0.3, pulse)) * (1 + 0.05 * E * Math.sin(t * 3.1));
    U.uGlow.value = (0.45 + 1.2 * fogE + 0.25 * rain) * (1 + 0.4 * pulse);
    worldMat.emissiveIntensity = worldMirrorMat.emissiveIntensity = lerp(1.25, 1.05, dusk);
    ctx.post.bloom.strength = 0.42 + 0.16 * fogE + 0.06 * E + 0.12 * pulse;
    rainMat.uniforms.uCol.value.copy(cFog).multiplyScalar(2.5).addScalar(0.6);
    // --- rare: the giant screen loses sync for a few seconds
    const tg = (((t - 62) % 170) + 170) % 170;
    U.uGlitch.value = tg < 5 ? Math.sin((tg / 5) * Math.PI) ** 0.6 : 0;
    screenMat.uniforms.uLevel.value = screenMirrorMat.uniforms.uLevel.value = 1.35 + 0.25 * E;

    // --- camera: a slow walk along the rail and back (72 s loop)
    const a = (t / 72) * TAU;
    camera.position.set(EYE[0] + 0.95 * Math.sin(a) + env.drift * 0.35, EYE[1] + 0.05 * Math.sin(2 * a + 1), EYE[2] + 0.1 * Math.sin(2 * a + 0.7));
    look.set(0.6 * Math.sin(a + 0.9) + env.drift * 0.5, 9.2 + 0.7 * Math.sin(a * 2 + 0.4), -40);
    camera.lookAt(look);
    camera.rotation.z += -env.drift * 0.015;
    rainMat.uniforms.uCam.value.copy(camera.position);
    sky.position.copy(camera.position);

    // --- train: one pass every 52 s, alternating direction and track
    {
      const k = Math.floor(t / 52), ph = t - k * 52;
      const dir = k % 2 ? -1 : 1;
      const x = dir * 16 * (ph - 12);
      const z = VIA_Z + (dir > 0 ? 1.7 : -1.7);
      train.position.set(x, 0, z);
      train.rotation.y = dir > 0 ? 0 : Math.PI;
      trainMirror.position.copy(train.position);
      trainMirror.rotation.y = train.rotation.y;
      const hx = x + dir * (TRAIN_LEN / 2 + 0.2), tx = x - dir * (TRAIN_LEN / 2 + 0.2);
      for (let s = 0; s < 2; s++) {
        setDyn(dyn, 4 + s, hx, 14.25, z + (s ? 0.95 : -0.95), 1.4, 1.3, 1.0, 2.6);
        setDyn(dyn, 6 + s, tx, 14.25, z + (s ? 0.95 : -0.95), 1.2, 0.08, 0.05, 1.6);
      }
    }
    // --- taxi: down the lane every 41 s, easing off for the crossing
    {
      const ph = ((t % 41) + 41) % 41;
      const z = 10 - 7.2 * (ph - 1.3 * smooth(2.4, 6.2, ph));
      const on = z > -110;
      taxi.visible = taxiMirror.visible = on;
      taxi.position.set(0.35 + 0.1 * Math.sin(ph * 0.5), 0, z);
      taxiMirror.position.copy(taxi.position);
      const brake = smooth(2.2, 3.2, ph) * (1 - smooth(5.6, 6.6, ph));
      const tl = on ? 0.55 + 1.6 * brake : 0;
      const tx = taxi.position.x;
      for (let s = 0; s < 2; s++) {
        const sx = tx + (s ? 0.6 : -0.6);
        setDyn(dyn, s, sx, 0.78, z + 2.2, 1.5 * tl, 0.06 * tl, 0.03 * tl, 1.1);
        setDyn(dyn, 2 + s, sx, 0.72, z - 2.2, on ? 0.9 : 0, on ? 0.85 : 0, on ? 0.7 : 0, 1.3);
        setDyn(dynM, s, sx, 0.78, z + 2.2, 1.0 * tl, 0.04 * tl, 0.02 * tl, 1.5);
        setDyn(dynM, 2 + s, sx, 0.72, z - 2.2, on ? 0.6 : 0, on ? 0.56 : 0, on ? 0.46 : 0, 1.6);
      }
      U.uLp.value[0].set(tx, 0.5, z - 5.0);
      U.uLc.value[0].setRGB(on ? 1.5 : 0, on ? 1.35 : 0, on ? 1.0 : 0);
      U.uLp.value[1].set(tx, 0.4, z + 3.0);
      U.uLc.value[1].setRGB(0.5 * tl, 0.02 * tl, 0.01 * tl);
    }
    // aviation lamps on the tower breathe slowly
    {
      const b = 0.55 + 0.45 * Math.sin(t * 1.1);
      setDyn(dyn, 8, -10.5, 50.6, TZ, 2.2 * b, 0.1 * b, 0.06 * b, 4);
      setDyn(dyn, 9, 10.5, 50.6, TZ, 2.2 * b, 0.1 * b, 0.06 * b, 4);
      setDyn(dyn, 10, 0, 72, TZ - 10, 2.4 * b, 0.1 * b, 0.06 * b, 5);
      setDyn(dyn, 11, 12, 15.2, VIA_Z + 3.4, 0.1, 0.9, 0.3, 1.4);
    }
    // --- rare: a drone swarm writes a ring, then a wave, over the street (every 3.5 min, ~32 s)
    {
      const td = (((t - 96) % 210) + 210) % 210;
      const on = td < 32;
      const inK = smooth(0, 7, td), outK = smooth(25, 32, td), morph = smooth(13, 18, td);
      for (let i = 0; i < NDR; i++) {
        const d = drones[i];
        if (!on) {
          setDyn(dyn, 12 + i, 0, -80, 0, 0, 0, 0, 0);
          continue;
        }
        // a ring that fits the slot of sky between the signs, then a slow double helix climbing the canyon
        const ang = d.a * TAU + td * 0.22;
        const rx = Math.cos(ang) * 2.5, ry = Math.sin(ang) * 2.5;
        const ha = d.a * TAU * 2 + (i % 2 ? Math.PI : 0) + td * 0.45;
        const hx = Math.cos(ha) * 1.9, hz = Math.sin(ha) * 1.9, hy = (d.a - 0.5) * 12;
        let x = lerp(rx, hx, morph), y = 21.5 + lerp(ry, hy, morph), z = -30 + lerp(0, hz, morph);
        // they come down out of the cloud and leave the same way, a few at a time
        const sx = (d.r - 0.5) * 5, sy = 58 + d.s * 16, sz = -52 - d.r * 20;
        const k = smooth(d.r * 0.35, 0.65 + d.r * 0.35, inK);
        x = lerp(sx, x, k);
        y = lerp(sy, y, k);
        z = lerp(sz, z, k);
        const o = smooth(d.s * 0.4, 0.6 + d.s * 0.4, outK);
        x += o * (d.r - 0.5) * 6;
        y += o * (40 + d.s * 20);
        z -= o * 30;
        const tw = (0.75 + 0.25 * Math.sin(td * 2.1 + d.r * 30)) * (1 - o);
        setDyn(dyn, 12 + i, x, y, z, d.c[0] * tw, d.c[1] * tw, d.c[2] * tw, 0.6);
      }
    }
    dyn.pos.needsUpdate = dyn.col.needsUpdate = dyn.size.needsUpdate = true;
    dynM.pos.needsUpdate = dynM.col.needsUpdate = dynM.size.needsUpdate = true;
    updatePeople(t);
  }

  // debug switches (?dbg=...): hide layers to see what each one contributes
  const dbg = ctx.params.get('dbg') || '';
  if (dbg.includes('m')) mirror.visible = false;
  if (dbg.includes('d')) dyn.m.visible = false;
  if (dbg.includes('s')) scene.traverse((o) => o.material && o.material.blending === THREE.AdditiveBlending && (o.visible = false));
  if (dbg.includes('p')) bodies.visible = legs.visible = brollies.visible = false;

  // settle the state once, then capture the street as the environment the wet surfaces reflect
  update(0, 0, ENV);
  if (!dbg.includes('e')) try {
    const pm = new THREE.PMREMGenerator(ctx.renderer);
    const rt = pm.fromScene(scene, 0.035, 0.1, 800, { size: 128, position: new THREE.Vector3(0, 3.2, -18) });
    pm.dispose();
    ctx.track(rt);
    scene.environment = rt.texture;
    scene.environmentIntensity = 0.75;
  } catch (e) {
    /* no environment: the street still renders from its baked light */
  }

  /** Debug and tests: the integrated sideways drift of the rain (render_worlds.py checks its speed). */
  return { scene, camera, update, probe: () => ({ rainX: rainXPh.value }) };
}

export default { id: 'neon_city', create };
