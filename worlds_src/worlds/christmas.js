// Christmas: a snowy alpine village square round a big decorated tree. Real clock: crisp blue days with
// sparkling snow, deep blue nights with glowing windows, lamps and stars. Snow comes and goes, a toy train
// circles the tree now and then, and once in a while a sleigh crosses the moon.
import * as THREE from 'three';
import { mergeStatic, clamp, lerp, smooth, ramp, hourWindow } from '../kit.js';
import { makeTextures, makeBuilder, snowPatch, dustPatch, litPatch, H, TREE, PRINT, NPOOL, RAD } from './christmas/shared.js';
import { makeBoughs, fir, buildTree } from './christmas/tree.js';
import { makeWindows, chalet, stall, chapel, farHouses, winOn } from './christmas/village.js';
import { buildProps } from './christmas/props.js';
import { buildSky, buildMountains, buildForest, buildGlows, buildSnow, buildSmoke, buildSleigh } from './christmas/fx.js';

const ZEN = [
  [0, '#060d26'],
  [6.3, '#070e28'],
  [7.4, '#1c2e5e'],
  [8.4, '#3566b4'],
  [10, '#2a66c8'],
  [14.5, '#2a66c8'],
  [16, '#3560b0'],
  [16.9, '#22387e'],
  [17.8, '#0e1840'],
  [19, '#060d26'],
  [24, '#060d26'],
];
const HOR = [
  [0, '#14285a'],
  [6.3, '#16295c'],
  [7.3, '#6e5e90'],
  [8.0, '#f0aa7c'],
  [8.9, '#e6d8cc'],
  [10.5, '#b4d2f0'],
  [14.5, '#b8d4f0'],
  [15.8, '#f0cea0'],
  [16.6, '#f09464'],
  [17.3, '#a8687a'],
  [18.2, '#203264'],
  [19.5, '#14285a'],
  [24, '#14285a'],
];
const WEATHER = 300,
  EVENTS = 260;
const win = (x, a, b, f) => smooth(a, a + f, x) * (1 - smooth(b - f, b, x));

function create(ctx) {
  const scene = new THREE.Scene();
  const portrait = () => ctx.size.aspect < 1;
  const camera = new THREE.PerspectiveCamera(portrait() ? 60 : 46, ctx.size.aspect, 0.1, 2400);
  const ENV = ctx.env,
    P = ctx.params;
  const T = makeTextures();
  // these two only ever reach the GPU through patched-in uniforms, which the engine's scene walk cannot see
  ctx.track(T.print);
  ctx.track(T.boughSnow);
  const F = (v = 0) => ({ value: v }),
    V3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) }),
    C3 = () => ({ value: new THREE.Color() });
  const dirOf = (az, el, out) => out.set(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), -Math.cos(az * RAD) * Math.cos(el * RAD));
  const U = {
    uTime: F(),
    uPulse: F(),
    uEnergy: F(),
    uHour: F(12),
    uPx: F(800),
    uGust: F(),
    uDust: F(1),
    uSpark: C3(),
    uKeyDir: V3(0, 1, 0),
    uPrint: { value: T.print },
    uPrintO: { value: new THREE.Vector4(PRINT.x0, PRINT.z0, 1 / PRINT.w, 1 / PRINT.d) },
    uPrintAmt: F(1),
    uPoolP: { value: Array.from({ length: NPOOL }, () => new THREE.Vector4(0, -50, 0, 1)) },
    uPoolC: { value: Array.from({ length: NPOOL }, () => new THREE.Color(0, 0, 0)) },
    uFogCol: C3(),
    uFogDen: F(0.002),
    uHor: C3(),
    uZen: C3(),
    uSunDir: V3(0, 1, 0),
    uSunCol: C3(),
    uMoonDir: { value: dirOf(9.6, 19.5, new THREE.Vector3()) },
    uMoonCol: C3(),
    uMoonA: F(1),
    uNight: F(),
    uCloud: F(),
    uCloudCol: C3(),
    uStarDir: { value: dirOf(-8.6, 24.6, new THREE.Vector3()) },
    uStar: F(),
    uSkyRef: C3(),
    uWinGain: F(1),
    uLampOn: F(),
    uFaceAmb: C3(),
    uTreeOn: F(1),
    uHalo: F(1),
    uStarAmt: F(1),
    uRing: { value: new THREE.Vector2(-10, 0) },
    uChase: F(),
    uSnow: F(),
    uFall: F(),
    uDrift: F(),
    uFlake: C3(),
    uFlakeL: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    uFlakeLC: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
    uWind: F(0.3),
    uSmokeCol: C3(),
    uSmokeAmt: F(1),
    uTrain: { value: new THREE.Vector4(0, -50, 0, 0) },
    uTrainV: V3(),
    uInterior: C3(),
  };
  scene.fog = new THREE.FogExp2(0xaaccee, 0.002);

  // ---- materials
  const envMap = ctx.envFromScene();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    snow: snowPatch(std({ color: 0xe8edf5, roughness: 0.92 }), U),
    snowTree: snowPatch(std({ color: 0xe8edf5, roughness: 0.92 }), U),
    ground: snowPatch(std({ color: 0xe8edf5, roughness: 0.92 }), U, { ground: true }),
    paint: dustPatch(std({ color: 0xffffff, roughness: 0.62 }), U),
    wood: dustPatch(std({ map: T.wood, bumpMap: T.wood, bumpScale: 1.2, roughness: 0.86 }), U),
    plaster: dustPatch(std({ map: T.plaster, roughness: 0.95 }), U),
    stone: dustPatch(std({ map: T.stone, roughness: 0.92 }), U),
    bauble: std({ color: 0xffffff, roughness: 0.16, metalness: 0.9, envMap, envMapIntensity: 1 }),
    ice: std({ color: 0xcfe6ff, roughness: 0.06, metalness: 0, envMap, envMapIntensity: 1.2, transparent: true, opacity: 0.6 }),
    stripe: dustPatch(std({ map: T.stripe, roughness: 0.85 }), U, 0.6),
    logpile: std({ map: T.logpile, roughness: 0.9 }),
    core: std({ color: 0x0a1810, roughness: 1 }),
    bulb: std({ color: 0xf3e3b4, roughness: 0.3 }),
    bark: dustPatch(std({ color: 0x3a2a1e, roughness: 1 }), U),
    sign: std({ map: T.sign, roughness: 0.7 }),
    woodLit: litPatch(std({ map: T.wood, roughness: 0.86 }), U),
    paintLit: litPatch(std({ color: 0xffffff, roughness: 0.6 }), U),
    rope: std({ color: 0x241c14, roughness: 0.9 }),
    rail: std({ color: 0x8a8f96, roughness: 0.35, metalness: 0.9, envMap, envMapIntensity: 0.6 }),
    vcol: std({ vertexColors: true, roughness: 0.42, metalness: 0.1, envMap, envMapIntensity: 0.35 }),
    lampGlass: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    star: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  };
  M.snowTree.userData.batch = { cast: false, noAO: true };
  M.ice.userData.batch = { cast: false, noAO: true };
  M.bauble.userData.batch = { cast: false };
  M.bulb.userData.batch = { cast: false };
  const envMats = [M.bauble, M.ice, M.rail, M.vcol],
    envBase = envMats.map((m) => m.envMapIntensity);

  const S = { ctx, scene, U, T, M, glows: [], pools: [], smoke: [] };
  S.B = makeBuilder(scene, M);
  S.boughs = makeBoughs(S);
  S.wins = makeWindows(S);

  buildSky(S);
  buildMountains(S);

  // ---- the land: one grid, fine near the camera, widening and coarsening up the valley
  {
    const N = 176,
      Mx = 100,
      pos = new Float32Array((N + 1) * (Mx + 1) * 3),
      idx = [];
    for (let i = 0; i <= N; i++) {
      const z = 5 - 305 * Math.pow(i / N, 1.7),
        hw = 9 + -Math.min(z, 0) * 0.66;
      for (let j = 0; j <= Mx; j++) {
        const x = (j / Mx - 0.5) * 2 * hw,
          k = (i * (Mx + 1) + j) * 3;
        pos[k] = x;
        pos[k + 1] = H(x, z);
        pos[k + 2] = z;
      }
    }
    for (let i = 0; i < N; i++)
      for (let j = 0; j < Mx; j++) {
        const a = i * (Mx + 1) + j,
          b = a + 1,
          c = a + Mx + 1,
          d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, M.ground);
    ground.receiveShadow = true;
    ground.userData.dyn = true;
    ground.frustumCulled = false;
    scene.add(ground);
  }

  // ---- village
  chalet(S, { x: -6.6, z: -18.5, ry: 0.72, w: 6.4, d: 6, h1: 2.7, h2: 1.0, shop: 'bakery', shopX: 1.35, shopW: 2.6, doorX: -1.75, hangX: 3.0, seed: 11, shut: 0x2f5a3a, eaveLights: true, woodSide: -1, chim: -0.4 });
  chalet(S, { x: 7.4, z: -29.5, ry: -0.6, w: 7.5, d: 7, h1: 2.7, h2: 2.5, shop: 'toys', shopX: -1.75, shopW: 2.7, doorX: 1.7, hangX: -3.5, balcony: true, seed: 23, shut: 0x8a2a22, door: 0x2f4a3a, eaveLights: true, upper: [-0.3, 0, 0.3], chim: -0.16, chimZ: 0.2 });
  chalet(S, { x: -14, z: -33.5, ry: 0.85, w: 7, d: 6.5, h1: 2.7, h2: 2.4, balcony: true, seed: 37, shut: 0x2a4a7a, chim: 0.4 });
  chalet(S, { x: 16.5, z: -42, ry: -0.5, w: 7, d: 6.5, h1: 2.7, h2: 2.3, balcony: true, seed: 53, shut: 0x2f5a3a, chim: 0.4, skis: false });
  const st = stall(S, 3.05, -16.5, -0.42);
  chapel(S, -11, -52, 0.45);
  const far = farHouses(S);
  buildForest(
    S,
    far.concat([
      [-11, -52, 13],
      [16.5, -42, 9],
      [-14, -33.5, 9],
      [7.4, -29.5, 9],
    ]),
  );
  // ---- trees
  const tree = buildTree(S);
  fir(S, { x: 6.0, z: -22.3, h: 5.2, r0: 1.5, seed: 5 });
  fir(S, { x: -4.6, z: -28.5, h: 6.4, r0: 1.8, seed: 7 });
  fir(S, { x: 2.6, z: -35.5, h: 7.4, r0: 2.0, seed: 9 });
  fir(S, { x: -9.5, z: -40, h: 8, r0: 2.2, seed: 15 });
  fir(S, { x: 12.5, z: -17.5, h: 5.6, r0: 1.6, seed: 17 });
  const props = buildProps(S);

  // ---- lights: one key (sun, or the moon once the sun has gone), sky fill, the tree's glow, the street lamp
  const key = new THREE.DirectionalLight(0xffffff, 1);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(ctx.quality.shadowSize(2048));
  key.shadow.autoUpdate = false;
  Object.assign(key.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 5, far: 170 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.06;
  key.shadow.radius = 2.6;
  key.target.position.set(0, 0, -14);
  scene.add(key, key.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  scene.add(hemi);
  const treeLight = new THREE.PointLight(0xffb060, 0, 34, 1.6);
  treeLight.position.set(TREE.x, tree.y0 + 4.6, TREE.z + 4.4);
  S.pools.push({ p: [TREE.x, tree.y0 + 2.2, TREE.z + 3.6], c: [1, 0.66, 0.34], i: 5, r: 3.2, kind: 9, seed: 0 });
  scene.add(treeLight);
  let lampLight = null;
  if (ctx.quality.lights) {
    lampLight = new THREE.PointLight(0xffa850, 0, 16, 1.8);
    lampLight.position.copy(props.lamp);
    scene.add(lampLight);
  } else S.pools.push({ p: [props.lamp.x, props.lamp.y, props.lamp.z], c: [1, 0.6, 0.26], i: 5, r: 2.6, kind: 9, seed: 0 });

  // ---- one draw call each for needles, windows, bulbs, snow, smoke; then merge what is left
  S.B.build();
  S.boughs.build(scene);
  S.wins.build(scene);
  buildGlows(S);
  buildSnow(S);
  buildSmoke(S);
  const flySleigh = buildSleigh(S);
  mergeStatic(scene);

  const pools = S.pools.slice(0, NPOOL);
  pools.forEach((p, i) => U.uPoolP.value[i].set(p.p[0], p.p[1], p.p[2], 1 / (p.r * p.r)));

  ctx.post.ao.radius = 0.55;
  ctx.post.ao.intensity = 1.0;

  // ---- weather: how far the flakes have fallen and drifted is the integral of the weather, tabulated once
  const force = P.get('wx'),
    forceEv = P.get('ev');
  const wx = (wt) => {
    let light = win(wt, 40, 150, 25),
      flurry = win(wt, 185, 262, 18),
      cover = wt > 185 ? smooth(195, 262, wt) : 1 - smooth(0, 120, wt);
    if (force === 'clear') light = flurry = cover = 0;
    else if (force === 'snow') ((light = 1), (flurry = 0), (cover = 0.2));
    else if (force === 'flurry') ((light = 0), (flurry = 1), (cover = 1));
    return { light, flurry, cover };
  };
  const fallSpeed = (w) => 0.85 * (1 + 1.2 * w.flurry),
    windSpeed = (w, wt) => 0.22 + 0.45 * w.light + 3.4 * w.flurry * (0.75 + 0.25 * Math.sin(wt * 0.5));
  const STEP = 0.25,
    NS = Math.round(WEATHER / STEP),
    cumF = new Float32Array(NS + 1),
    cumW = new Float32Array(NS + 1);
  for (let i = 0; i < NS; i++) {
    const w = wx((i + 0.5) * STEP);
    cumF[i + 1] = cumF[i] + fallSpeed(w) * STEP;
    cumW[i + 1] = cumW[i] + windSpeed(w, (i + 0.5) * STEP) * STEP;
  }
  const integ = (tab, t) => {
    const cyc = Math.floor(t / WEATHER),
      x = (t - cyc * WEATHER) / STEP,
      i = Math.min(NS - 1, Math.floor(x));
    return cyc * tab[NS] + tab[i] + (tab[i + 1] - tab[i]) * (x - i);
  };

  // ---- per-frame state
  const sunDir = new THREE.Vector3(),
    keyDir = new THREE.Vector3(),
    shadowDir = new THREE.Vector3(0, -1, 0),
    c1 = new THREE.Color(),
    c2 = new THREE.Color(),
    c3 = new THREE.Color(), // scratch for the sums below (a clone per frame was garbage)
    look = new THREE.Vector3();
  const WARM = new THREE.Color(1.0, 0.52, 0.24),
    WHITE = new THREE.Color(1.0, 0.95, 0.86),
    MOON = new THREE.Color(0.56, 0.7, 1.0),
    NIGHTSKY = new THREE.Color(0.13, 0.22, 0.52),
    LAMP = new THREE.Color(1.0, 0.62, 0.26),
    GREY = new THREE.Color(0.8, 0.84, 0.9);
  const ease = (u, k = 0.12) => (u < k ? (u * u) / (2 * k) : u <= 1 - k ? u - k / 2 : 1 - k - ((1 - u) * (1 - u)) / (2 * k)) / (1 - k);

  function update(t, dt, env) {
    const h = env.hour;
    U.uTime.value = t;
    U.uHour.value = h;
    U.uPulse.value = env.pulse;
    const energy = (U.uEnergy.value = env.energy !== undefined ? clamp((env.energy - 0.55) / 0.45) : env.music ? 1 : 0);
    const pulse = env.pulse;

    // --- weather
    const wt = ((t % WEATHER) + WEATHER) % WEATHER;
    const w = wx(wt);
    const snowing = Math.max(w.light * 0.5, w.flurry);
    const cloud = (U.uCloud.value = Math.max(w.light * 0.5, w.flurry));
    U.uSnow.value = snowing;
    U.uFall.value = force ? t * fallSpeed(w) : integ(cumF, t);
    U.uDrift.value = (force ? t * windSpeed(w, 0) : integ(cumW, t)) + 2.4 * pulse * (1 - pulse) * 4 * 0.4;
    U.uWind.value = 0.25 + 0.5 * w.light + 1.6 * w.flurry + 0.8 * pulse * (1 - pulse);
    U.uGust.value = 0.15 + 0.25 * w.light + 1.0 * w.flurry + 0.1 * energy + 2.2 * pulse * (1 - pulse);
    U.uPrintAmt.value = 1 - 0.5 * w.cover;
    U.uDust.value = 0.82 + 0.18 * w.cover;

    // --- sun and moon (alpine midwinter: a low sun that rises about eight and is gone by five)
    const el = -15 + 39 * Math.cos((Math.PI * 2 * (h - 12.3)) / 24);
    const az = lerp(122, 78, clamp((h - 7.8) / 9));
    const day = smooth(-4, 6, el),
      night = 1 - smooth(-9, -1, el),
      sunK = smooth(0.5, 6, el);
    dirOf(az, Math.max(el, 1.5), sunDir);
    const useSun = el > 0.5;
    if (useSun) dirOf(az, Math.max(el, 12), keyDir);
    else keyDir.copy(U.uMoonDir.value);
    const overcast = 1 - 0.8 * cloud;
    const keyI = (useSun ? sunK * 6.0 : night * 1.5) * overcast;
    c1.copy(WARM).lerp(WHITE, smooth(2, 17, el));
    if (!useSun) c1.copy(MOON);
    key.color.copy(c1);
    key.intensity = keyI;
    key.shadow.intensity = useSun ? 1 : 0.82;
    key.position.copy(key.target.position).addScaledVector(keyDir, 80);
    if (keyDir.angleTo(shadowDir) > 0.004) {
      shadowDir.copy(keyDir);
      key.shadow.needsUpdate = true;
    }
    if (P.get('shadow') === '0') key.castShadow = false;
    U.uKeyDir.value.copy(keyDir);
    U.uSpark.value.copy(c1).multiplyScalar(keyI * (useSun ? 2.6 : 5.0) * (0.85 + 0.3 * energy));

    // --- sky, haze, fog
    ramp(ZEN, h, U.uZen.value);
    ramp(HOR, h, U.uHor.value);
    U.uCloudCol.value.setRGB(0.1, 0.13, 0.21).lerp(GREY, day).lerp(c2.copy(WARM).multiplyScalar(0.9), 0.5 * win(el, -5, 9, 5));
    U.uFogCol.value.copy(U.uHor.value).lerp(U.uCloudCol.value, 0.3 + 0.6 * cloud);
    scene.fog.color.copy(U.uFogCol.value);
    U.uFogDen.value = scene.fog.density = 0.0013 + 0.0035 * w.light + 0.017 * w.flurry + 0.0006 * night;
    U.uSunDir.value.copy(sunDir);
    U.uSunCol.value
      .copy(WARM)
      .lerp(WHITE, smooth(1, 16, el))
      .multiplyScalar(smooth(-5, 4, el) * 1.5 * overcast);
    U.uMoonCol.value.copy(MOON).multiplyScalar(0.25 + 0.75 * night);
    U.uMoonA.value = lerp(0.6, 1, night) * (1 - 0.85 * cloud);
    U.uNight.value = night;

    // --- sky fill
    c2.copy(U.uZen.value).lerp(U.uHor.value, 0.3 * day).lerp(NIGHTSKY, Math.max(night * 0.75, (1 - day) * 0.45)).lerp(U.uCloudCol.value, cloud * 0.6);
    hemi.color.copy(c2);
    hemi.groundColor.copy(c2).multiplyScalar(0.55);
    hemi.intensity = lerp(1.3, 1.6, day) + 0.5 * cloud * day;
    U.uSkyRef.value.copy(c2).multiplyScalar(0.5 + 0.5 * day);
    U.uFaceAmb.value.copy(c2).multiplyScalar(hemi.intensity * 0.3).add(c3.copy(c1).multiplyScalar(keyI * 0.1));
    U.uFlake.value.copy(c2).multiplyScalar(hemi.intensity * 0.46).add(c3.copy(c1).multiplyScalar(keyI * 0.1)).lerp(c1.setRGB(0.5, 0.6, 0.86), 0.55 * night);
    c1.copy(key.color);
    U.uSmokeCol.value.copy(c2).multiplyScalar(hemi.intensity * 0.3).add(c3.copy(c1).multiplyScalar(keyI * 0.07));
    U.uSmokeAmt.value = 0.75 + 0.25 * hourWindow(h, 16, 9, 2);
    envMats.forEach((m, i) => (m.envMapIntensity = envBase[i] * lerp(0.16, 1, day) * (1 - 0.3 * cloud)));

    // --- practical lights
    const lamp = (U.uLampOn.value = 1 - smooth(-3, 6, el) * (1 - 0.5 * w.flurry));
    const breathe = 1 + 0.04 * Math.sin(t * 0.9) + 0.25 * pulse;
    U.uTreeOn.value = lerp(0.5, 1, lamp);
    U.uHalo.value = lerp(0.22, 1, lamp);
    U.uChase.value = t * 2.3;
    // handover: one ring of light climbs the tree to the star, which flares as it arrives
    const up = 1 - pulse;
    U.uRing.value.set(tree.y0 + lerp(0.5, TREE.h + 0.6, smooth(0, 0.62, up)), pulse > 0.001 ? win(up, 0, 0.72, 0.1) * 1.5 : 0);
    const flare = pulse > 0.001 ? win(up, 0.45, 1.0, 0.16) : 0;
    const twinkle = 0.9 + 0.1 * Math.sin(t * 1.7) + energy * (0.25 + 0.14 * Math.sin(t * 4.1));
    const starAmt = lerp(0.4, 0.8, lamp) * twinkle + 1.4 * flare;
    U.uStarAmt.value = starAmt;
    M.star.color.setRGB(1.0, 0.74, 0.3).multiplyScalar(lerp(1.0, 3.4, lamp) * twinkle + 3 * flare);
    tree.star.userData.flare.uniforms.uAmt.value = lerp(0.06, 0.34, lamp) * twinkle + 1.3 * flare;
    tree.star.rotation.y = 0.12 * Math.sin(t * 0.3);
    treeLight.intensity = lamp * 13 * breathe * (1 + energy * (0.3 + 0.1 * Math.sin(t * 2.3)));
    treeLight.color.copy(LAMP).lerp(WHITE, 0.25);
    if (lampLight) lampLight.intensity = lamp * 8 * (0.97 + 0.03 * Math.sin(t * 5.3) * Math.sin(t * 3.1)) * (1 + 0.4 * pulse);
    M.lampGlass.color.setRGB(1, 0.66, 0.3).multiplyScalar(lerp(0.4, 1.7, lamp));
    U.uInterior.value.setRGB(1, 0.56, 0.24).multiplyScalar(lerp(0.3, 1.25, lamp * (0.12 + 0.88 * Math.max(hourWindow(h, 15, 23.7, 0.6), hourWindow(h, 6.6, 9, 0.6)))) * (1 + 0.04 * Math.sin(t * 4.7)));
    U.uWinGain.value = (1 + 0.06 * energy) * lerp(0.8, 1.05, lamp);
    for (let i = 0; i < pools.length; i++) {
      const p = pools[i];
      const on = p.kind === 9 ? lamp : winOn(h, p.seed, p.kind) * lerp(0.2, 1, lamp);
      U.uPoolC.value[i].setRGB(p.c[0], p.c[1], p.c[2]).multiplyScalar(p.i * on * (1 + 0.3 * pulse + 0.2 * energy));
    }
    // flakes pick up the lamp, the tree and the stall as they pass
    U.uFlakeL.value[0].set(props.lamp.x, props.lamp.y, props.lamp.z, lamp * 3.2);
    U.uFlakeL.value[1].set(TREE.x, tree.y0 + 4, TREE.z + 2.5, lamp * 9);
    U.uFlakeL.value[2].set(st.light.x, st.light.y, st.light.z, lamp * 2.2);
    for (let i = 0; i < 3; i++) U.uFlakeLC.value[i].copy(LAMP);

    // --- rare events: the train, the bright star, the sleigh
    const et = ((t % EVENTS) + EVENTS) % EVENTS;
    let trainU = (et - 20) / 54,
      sleighS = (et - 150) / 16,
      star = win(et, 100, 109, 3) + win(et, 214, 223, 3);
    if (forceEv === 'train') trainU = ((t % 54) + 2) / 58;
    if (forceEv === 'sleigh') sleighS = (t % 16) / 16;
    if (forceEv === 'star') star = 1;
    U.uStar.value = star * (0.75 + 0.25 * Math.sin(t * 2.7));
    const trainOn = trainU > 0 && trainU < 1;
    if (trainOn) {
      const a = Math.PI + Math.PI * 4 * ease(trainU);
      props.poseTrain(a, true, lamp);
      U.uTrain.value.set(TREE.x + Math.sin(a + 0.1) * props.trainR, props.trainY + 0.9, TREE.z + Math.cos(a + 0.1) * props.trainR, win(trainU, 0, 1, 0.06));
      U.uTrainV.value.set(-Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8);
    } else {
      props.poseTrain(0, false);
      U.uTrain.value.w = 0;
    }

    // --- camera: a slow figure through the square, 72 s, no cuts
    const wv = (Math.PI * 2 * t) / 72;
    const fov = portrait() ? 60 : 46;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(0.05 + 0.22 * Math.sin(wv) + env.drift * 0.22, 1.62 + 0.06 * Math.sin(2 * wv + 1), 0.7 * Math.cos(wv));
    look.set(TREE.x - 0.1 + 0.3 * Math.sin(wv + 0.7), (portrait() ? 0.85 : 3.4) + 0.3 * Math.sin(2 * wv + 0.4), TREE.z);
    camera.lookAt(look);
    camera.rotation.z += -env.drift * 0.012;
    U.uPx.value = (ctx.size.h * ctx.renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * RAD) / 2));
    flySleigh(sleighS, camera.position, night);

    ctx.post.exposure = lerp(1.0, 1.3, night) * (1 - 0.08 * w.flurry * day);
    ctx.post.bloom.strength = 0.2 + 0.07 * lamp;
    ctx.post.bloom.threshold = lerp(1.0, 1.25, day);
  }

  update(0, 0, ENV);
  return { scene, camera, update };
}

export default { id: 'christmas', create };
