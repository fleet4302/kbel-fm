// Coast: a cliff-top lookout over a cove. Somebody's camper van is parked on the turf with a surfboard and two
// chairs; the beach runs away below with real breakers and wet sand; a lighthouse stands on the far headland.
// Real clock: turquoise water and gulls by day, a big sunset over the open sea, then the lighthouse beam,
// a moon path and a glowing surf line at night.
import * as THREE from 'three';
import { mergeStatic, clamp, lerp, smooth, ramp } from '../kit.js';
import { makeTextures, bakeShore } from './coast/shared.js';
import { buildSky, buildSea } from './coast/sea.js';
import { buildLand } from './coast/land.js';
import { buildCamp } from './coast/camp.js';
import { buildLife } from './coast/life.js';

const RAD = Math.PI / 180;
const addC = (c, o, k) => c.setRGB(c.r + o.r * k, c.g + o.g * k, c.b + o.b * k);
const ZEN = [
  [0, '#040816'],
  [4.7, '#060b1e'],
  [5.6, '#27407e'],
  [6.6, '#3a74c4'],
  [9, '#2466c2'],
  [15.5, '#2264c0'],
  [17.4, '#3565b4'],
  [18.3, '#48478f'],
  [19.1, '#262d68'],
  [20.2, '#080f2a'],
  [24, '#040816'],
];
const HOR = [
  [0, '#14244a'],
  [4.7, '#182a50'],
  [5.5, '#a87f8e'],
  [6.3, '#f0c69c'],
  [8, '#bfe0ee'],
  [15.5, '#b7dcee'],
  [17.2, '#f0d2a0'],
  [18.2, '#f6a360'],
  [18.8, '#d86c74'],
  [19.5, '#5b4c88'],
  [20.4, '#1b2b56'],
  [24, '#14244a'],
];
const CLOUD_LIT = [
  [0, '#1c2440'],
  [5, '#222c4c'],
  [5.9, '#f08a6a'],
  [7, '#fff1dc'],
  [9, '#ffffff'],
  [16, '#ffffff'],
  [17.5, '#ffd9a4'],
  [18.4, '#ff8a52'],
  [19, '#c25a72'],
  [19.8, '#3a3966'],
  [20.6, '#1c2440'],
  [24, '#1c2440'],
];
const CLOUD_SHADE = [
  [0, '#070b18'],
  [5, '#0a1020'],
  [6, '#55506e'],
  [7.5, '#8e9cb8'],
  [16, '#8a9bb9'],
  [17.6, '#7d6f8e'],
  [18.5, '#59456e'],
  [19.3, '#2a2650'],
  [20.4, '#070b18'],
  [24, '#070b18'],
];

function create(ctx) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, ctx.size.aspect, 0.5, 16000);
  const ENV = ctx.env;
  const P = ctx.params;
  const T = makeTextures();
  const shore = bakeShore();
  const V3 = (x = 0, y = 1, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
  const C3 = () => ({ value: new THREE.Color() });
  const F = (v = 0) => ({ value: v });
  const U = {
    uTime: F(),
    uPulse: F(),
    uEnergy: F(),
    uGust: F(),
    uWind: F(),
    uZen: C3(),
    uHor: C3(),
    uSunDir: V3(),
    uSunCol: C3(),
    uGlow: C3(),
    uMoonDir: { value: new THREE.Vector3(Math.sin(-8.5 * RAD) * Math.cos(11.5 * RAD), Math.sin(11.5 * RAD), -Math.cos(-8.5 * RAD) * Math.cos(11.5 * RAD)) },
    uMoonCol: C3(),
    uNight: F(),
    uDisc: C3(),
    uCloudLit: C3(),
    uCloudShade: C3(),
    uCover: F(0.4),
    uSquall: V3(0, 0, 0),
    uFogDen: F(0.0009),
    uFogH: F(55),
    uMap: { value: shore.map },
    uReg: { value: shore.reg },
    uNoise: { value: T.noise },
    uFoam: { value: T.foam },
    uKeyDir: V3(),
    uKeyCol: C3(),
    uAmb: C3(),
    uLit: C3(),
    uShallow: C3(),
    uDeep: C3(),
    uSandWet: C3(),
    uFoamCol: C3(),
    uBioCol: C3(),
    uScatter: C3(),
    uSpark: F(1),
    uLampPos: V3(),
    uLampCol: C3(),
    uBeam: F(),
    uFire: C3(),
    uFogK: F(),
    uDay: F(1),
  };
  const S = { ctx, scene, U, T, shore };
  scene.fog = new THREE.FogExp2(0x9fc0d0, 0.0009);

  buildSky(S);
  const key = new THREE.DirectionalLight(0xffffff, 1);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(ctx.quality.shadowSize(2048));
  key.shadow.autoUpdate = false;
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 5, far: 160 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.04;
  key.target.position.set(1.6, 30.6, -7.2);
  scene.add(key, key.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  scene.add(hemi);

  const land = buildLand(S);
  buildSea(S);
  const camp = buildCamp(S);
  const life = buildLife(S, land, camp);
  U.uLampPos.value.copy(land.lampPos);
  mergeStatic(scene);

  ctx.post.ao.radius = 0.45;
  ctx.post.ao.intensity = 0.9;

  const sunDir = new THREE.Vector3(),
    keyDir = new THREE.Vector3(),
    shadowDir = new THREE.Vector3(0, -1, 0),
    moonKey = new THREE.Vector3(Math.sin(-20 * RAD) * Math.cos(30 * RAD), Math.sin(30 * RAD), -Math.cos(-20 * RAD) * Math.cos(30 * RAD)),
    keyC = new THREE.Color(),
    c1 = new THREE.Color(),
    c2 = new THREE.Color(),
    look = new THREE.Vector3(),
    toCam = new THREE.Vector3();
  const WARM = new THREE.Color(1.0, 0.42, 0.14),
    WHITE = new THREE.Color(1.0, 0.95, 0.86),
    MOON = new THREE.Color(0.55, 0.7, 1.0),
    GLOW_A = new THREE.Color(1.0, 0.4, 0.1),
    GLOW_B = new THREE.Color(0.85, 0.25, 0.32),
    SAND = new THREE.Color(0.62, 0.5, 0.33);
  const force = P.get('wx'),
    forceEv = P.get('ev');
  const win = (x, a, b, f) => smooth(a, a + f, x) * (1 - smooth(b - f, b, x));
  const CAM = new THREE.Vector3(0.6, 35.4, 3);

  const CAMP_K = { el: null, day: null, night: null, lampOn: null, energy: null, keyC: null, keyI: null, squall: null, fogEv: null }; // handed to a part's update every frame, refilled (no per-frame garbage)
  const LIFE_K = { el: null, day: null, night: null, lampOn: null, energy: null, forceEv: null, fogEv: null, squall: null, camera: null }; // handed to a part's update every frame, refilled (no per-frame garbage)
  function update(t, dt, env) {
    const h = env.hour;
    U.uTime.value = t;
    U.uPulse.value = env.pulse;
    // the engine's liveliness runs 0.42 (idle) .. 0.55 (talk) .. 1 (music): stretch it so talk is calm
    const energy = (U.uEnergy.value = env.energy !== undefined ? clamp((env.energy - 0.5) / 0.5) : env.music ? 1 : 0);

    // --- weather on a five-and-a-bit minute cycle: a fog bank off the sea, later a squall crossing far out
    const wt = t % 320;
    let fogEv = win(wt, 70, 150, 26),
      squall = win(wt, 200, 296, 30),
      squallAz = lerp(-0.34, 0.16, clamp((wt - 200) / 96));
    if (force === 'fog') ((fogEv = 1), (squall = 0));
    else if (force === 'squall') ((squall = 1), (fogEv = 0), (squallAz = -0.13));
    else if (force === 'clear') fogEv = squall = 0;
    U.uFogK.value = fogEv;
    U.uSquall.value.set(squallAz, squall, 0);

    // --- sun (sets over the open sea, left of the lighthouse) and a fixed moon over the water
    const el = 60 * Math.sin((Math.PI * (h - 6)) / 12.5);
    const az = (120 + (230 * (h - 6)) / 12.5) * RAD;
    const day = smooth(-3, 12, el),
      night = 1 - smooth(-11, -2.5, el),
      sunK = smooth(0.2, 11, el);
    const e1 = el * RAD;
    sunDir.set(Math.sin(az) * Math.cos(e1), Math.sin(e1), -Math.cos(az) * Math.cos(e1));
    const useSun = el > 0.2;
    if (useSun) {
      const e2 = Math.max(el, 9) * RAD;
      keyDir.set(Math.sin(az) * Math.cos(e2), Math.sin(e2), -Math.cos(az) * Math.cos(e2));
    } else keyDir.copy(moonKey);
    const overcast = 1 - 0.3 * squall - 0.35 * fogEv;
    keyC.copy(WARM).lerp(WHITE, smooth(2, 30, el));
    if (!useSun) keyC.copy(MOON);
    const keyI = (useSun ? sunK * 3.8 : night * 0.85) * overcast;
    key.color.copy(keyC);
    key.intensity = keyI;
    key.position.copy(key.target.position).addScaledVector(keyDir, 70);
    if (keyDir.angleTo(shadowDir) > 0.004) {
      shadowDir.copy(keyDir);
      key.shadow.needsUpdate = true;
    }
    if (P.get('shadow') === '0') key.castShadow = false;

    // --- sky
    ramp(ZEN, h, U.uZen.value);
    ramp(HOR, h, U.uHor.value);
    U.uHor.value.lerp(c1.set(0x9aa6b2).multiplyScalar(0.22 + 0.78 * day), 0.45 * fogEv + 0.3 * squall);
    U.uZen.value.lerp(c1.set(0x6f7f95).multiplyScalar(0.2 + 0.8 * day), 0.35 * fogEv + 0.3 * squall);
    U.uSunDir.value.copy(sunDir);
    U.uSunCol.value
      .copy(WARM)
      .lerp(WHITE, smooth(3, 32, el))
      .multiplyScalar(smooth(-6, 3, el) * (1.25 - 0.6 * smooth(8, 40, el)) * overcast);
    const glowK = smooth(-10, -1, el) * (1 - smooth(3, 17, el));
    U.uGlow.value
      .copy(GLOW_B)
      .lerp(GLOW_A, smooth(-5, 3, el))
      .multiplyScalar(glowK * 0.85 * overcast);
    U.uDisc.value
      .copy(WARM)
      .lerp(WHITE, smooth(1, 14, el))
      .multiplyScalar(smooth(-1.6, -0.4, el) * lerp(9, 26, smooth(0, 20, el)) * (1 - 0.8 * fogEv));
    U.uMoonCol.value.copy(MOON).multiplyScalar(night * (1 - 0.5 * fogEv));
    U.uNight.value = night * (1 - 0.6 * fogEv);
    ramp(CLOUD_LIT, h, U.uCloudLit.value);
    ramp(CLOUD_SHADE, h, U.uCloudShade.value);
    U.uCloudLit.value.multiplyScalar(1.08 - 0.25 * squall);
    U.uCover.value = clamp(0.38 + 0.2 * Math.sin(t * 0.021 + 1) + 0.45 * squall + 0.2 * fogEv);
    U.uFogDen.value = scene.fog.density = 0.00085 + 0.00015 * night + 0.0034 * fogEv + 0.0006 * squall;
    U.uFogH.value = lerp(55, 16, fogEv);
    addC(scene.fog.color.copy(U.uHor.value), U.uGlow.value, 0.3);

    // --- bounce and fill
    c1.copy(U.uZen.value).lerp(U.uHor.value, 0.55);
    hemi.color.copy(c1);
    hemi.groundColor.copy(SAND).multiplyScalar(0.1 + 0.3 * day).lerp(c1, 0.3);
    hemi.intensity = lerp(1.8, 0.95, day) + 1.1 * night;
    U.uAmb.value.copy(c1).multiplyScalar(hemi.intensity);
    U.uKeyDir.value.copy(useSun ? sunDir : U.uMoonDir.value);
    U.uKeyCol.value.copy(keyC).multiplyScalar(useSun ? smooth(-0.5, 6, el) * 7 * overcast : night * 2.4 * (1 - 0.7 * fogEv));
    U.uDay.value = day;

    // --- water
    const wl = 0.03 + 0.97 * smooth(-7, 28, el);
    U.uShallow.value.setRGB(0.045, 0.5, 0.47).multiplyScalar(wl * (1 - 0.3 * squall)).lerp(c2.setRGB(0.012, 0.07, 0.1), night * 0.8);
    U.uDeep.value.setRGB(0.006, 0.085, 0.19).multiplyScalar(0.25 + 0.75 * wl).lerp(c2.setRGB(0.004, 0.014, 0.036), night);
    addC(c2.copy(U.uAmb.value).multiplyScalar(0.34), keyC, keyI * 0.2);
    U.uLit.value.copy(c2);
    U.uSandWet.value.copy(SAND).multiply(c2).multiplyScalar(0.55);
    U.uFoamCol.value.copy(c2).multiplyScalar(0.95);
    U.uScatter.value.setRGB(0.03, 0.42, 0.36).multiplyScalar(sunK * 0.55 * overcast);
    U.uSpark.value = 0.55 + 0.75 * energy + 0.8 * env.pulse;
    const bio = smooth(0.35, 0.95, night);
    U.uBioCol.value.setRGB(0.03, 0.5, 1.0).multiplyScalar(bio * (0.75 + 0.85 * energy + 1.3 * env.pulse * (2 - env.pulse)));

    // --- the lighthouse: lit from dusk, one turn every 16 s, a soft bloom when a beam crosses us
    const lampOn = 1 - smooth(-3, 6, el);
    const ang = (t / 16) * Math.PI * 2;
    land.beams.rotation.y = ang;
    toCam.copy(camera.position).sub(land.lampPos).normalize();
    const facing = Math.abs(Math.cos(ang) * toCam.x - Math.sin(ang) * toCam.z);
    const sweep = Math.pow(facing, 24);
    U.uBeam.value = lampOn * (0.2 + 0.5 * fogEv + 0.06 * energy) * (1 + 0.6 * env.pulse);
    land.lampMat.color.setRGB(1, 0.8, 0.5).multiplyScalar(0.06 + lampOn * (5 + 9 * sweep + 6 * env.pulse));
    land.glassMat.color.setRGB(0.13, 0.19, 0.22).lerp(c2.setRGB(1, 0.72, 0.4), lampOn * 0.6);
    land.flare.scale.setScalar(lampOn * (9 + 26 * sweep + 10 * env.pulse) + 0.001);
    land.flare.material.opacity = lampOn * (0.32 + 0.5 * sweep);
    U.uLampCol.value.setRGB(1, 0.78, 0.48).multiplyScalar(lampOn * (2.5 + 5 * sweep));
    land.towerMat.emissiveIntensity = lampOn * 1.6;
    land.winMat.color.setRGB(0.11, 0.15, 0.19).lerp(c2.setRGB(1, 0.66, 0.3).multiplyScalar(2.2), lampOn);

    // --- wind
    U.uWind.value = 0.28 * energy + 0.3 * squall + env.pulse;
    U.uGust.value = 0.2 + 0.14 * energy + 0.25 * squall + 0.8 * env.pulse * (2 - env.pulse) * 0.6;

    CAMP_K.el = el;
    CAMP_K.day = day;
    CAMP_K.night = night;
    CAMP_K.lampOn = lampOn;
    CAMP_K.energy = energy;
    CAMP_K.keyC = keyC;
    CAMP_K.keyI = keyI;
    CAMP_K.squall = squall;
    CAMP_K.fogEv = fogEv;
    camp.update(t, dt, env, CAMP_K);
    LIFE_K.el = el;
    LIFE_K.day = day;
    LIFE_K.night = night;
    LIFE_K.lampOn = lampOn;
    LIFE_K.energy = energy;
    LIFE_K.forceEv = forceEv;
    LIFE_K.fogEv = fogEv;
    LIFE_K.squall = squall;
    LIFE_K.camera = camera;
    life.update(t, dt, env, LIFE_K);

    // --- camera: a slow crane loop above the lookout, 84 s, no cuts
    const w = (Math.PI * 2 * t) / 84;
    camera.position.set(CAM.x + 1.0 * Math.sin(w) + env.drift * 0.5, CAM.y + 0.4 * Math.sin(2 * w + 1), CAM.z + 0.8 * Math.cos(w));
    look.set(0.6 + 5 * Math.sin(w + 0.9), 15 + 2.2 * Math.sin(2 * w + 0.4), -90);
    camera.lookAt(look);
    camera.rotation.z += -env.drift * 0.012;

    ctx.post.exposure = lerp(1.0, 1.5, night) * (1 - 0.06 * squall);
    ctx.post.bloom.strength = 0.26 + 0.2 * night + 0.06 * glowK;
  }

  update(0, 0, ENV);
  return { scene, camera, update };
}

export default { id: 'coast', create };
