// Reef: a coral garden in five metres of water, seen from just above the sand looking up the reef slope
// towards the light. Somebody's rowboat went down here with its lantern still burning; the mooring line
// still runs up to the buoy. By day the sun comes through Snell's window in shafts and caustics crawl over
// everything; as the hour turns the water goes gold, then deep blue, and the corals, the plankton and the
// jellies carry their own light.
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../kit.js';
import { phase } from '../phase.js';
import { makeTextures, makeUniforms, lumpCache, SURF, TAU } from './reef/shared.js';
import { buildGarden } from './reef/garden.js';
import { buildBoat } from './reef/boat.js';
import { buildWater, PLANKTON_BOX } from './reef/water.js';
import { buildLife } from './reef/life.js';

const RAD = Math.PI / 180;
const win = (x, a, b, f) => smooth(a, a + f, x) * (1 - smooth(b - f, b, x));
const rgb = (r, g, b) => new THREE.Color(r, g, b);
// water body colours: looking up, level, down; and extinction per metre
const DAY = { top: rgb(0.025, 0.25, 0.55), mid: rgb(0.008, 0.13, 0.4), deep: rgb(0.003, 0.04, 0.2), ext: new THREE.Vector3(0.085, 0.036, 0.024) };
const DUSK = { top: rgb(0.2, 0.15, 0.3), mid: rgb(0.035, 0.06, 0.25), deep: rgb(0.008, 0.02, 0.12) };
const NIGHT = { top: rgb(0.02, 0.07, 0.19), mid: rgb(0.008, 0.03, 0.11), deep: rgb(0.003, 0.011, 0.05), ext: new THREE.Vector3(0.12, 0.07, 0.05) };
const BLOOM = rgb(0.05, 0.4, 0.3);

function create(ctx) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(74, ctx.size.aspect, 0.15, 400);
  const P = ctx.params;
  const T = makeTextures();
  ctx.track(T.caus);
  ctx.track(T.noise);
  const U = makeUniforms(T);
  const S = { ctx, scene, U, T };

  const key = new THREE.DirectionalLight(0xffffff, 1);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(ctx.quality.shadowSize(2048));
  key.shadow.autoUpdate = false;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 7, bottom: -7, near: 2, far: 40 });
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.06;
  key.target.position.set(0, 1, -1.5);
  scene.add(key, key.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  scene.add(hemi);

  const garden = buildGarden(S);
  const boat = buildBoat(S);
  const v0 = garden.on(garden.rocks[7], 1.1, 0.5, 0.05).p;
  S.vents = [
    [v0.x, v0.y, v0.z],
    [boat.stern.x, boat.stern.y, boat.stern.z],
  ];
  const water = buildWater(S);
  const life = buildLife(S, garden, boat);
  lumpCache.clear();

  ctx.post.ao.radius = 0.35;
  ctx.post.ao.intensity = 0.85;

  const airSun = new THREE.Vector3(),
    keyDir = new THREE.Vector3(),
    shadowDir = new THREE.Vector3(0, -1, 0),
    keyC = new THREE.Color(),
    c1 = new THREE.Color(),
    look = new THREE.Vector3(),
    flow = new THREE.Vector2();
  const WARM = rgb(1.0, 0.45, 0.16),
    WHITE = rgb(1.0, 0.97, 0.86),
    MOON = rgb(0.5, 0.66, 1.0);
  const force = P.get('wx'),
    forceEv = P.get('ev');
  let swim = 0;
  // Phases whose speed changes at run time (energy, surges, the current) are integrated (phase.js): t × speed
  // would jump by t × Δspeed at every change, so they would race more the longer the page is open. Each
  // wraps where its effect repeats: the caustic texture offsets (.021, .013, .017, .019 per second) at
  // 1000 s, the plankton drift at its box.
  const causPh = phase(1000),
    driftPh = PLANKTON_BOX.map((b) => phase(b));
  const drift = new THREE.Vector3();
  const E = { energy: 0, pulse: 0, night: 0, day: 0, flow }; // handed to the life updates, reused every frame
  /** under-water direction towards a light whose direction in air has elevation `el` (deg) and azimuth `az` (rad) */
  const refr = (el, az, o) => {
    const th = Math.asin(Math.cos(Math.max(el, 0) * RAD) / 1.333);
    return o.set(Math.sin(az) * Math.sin(th), Math.cos(th), -Math.cos(az) * Math.sin(th));
  };

  function update(t, dt, env) {
    const h = env.hour;
    const energy = env.energy !== undefined ? clamp((env.energy - 0.5) / 0.5) : env.music ? 1 : 0;
    const pulse = env.pulse,
      sp = pulse * (2 - pulse);
    U.uTime.value = t;

    // --- ambient cycles on five minutes: a current surge, later a plankton bloom
    const wt = t % 300;
    let surge = win(wt, 48, 104, 14),
      bloom = win(wt, 160, 262, 28);
    if (force === 'surge') ((surge = 1), (bloom = 0));
    else if (force === 'bloom') ((bloom = 1), (surge = 0));
    else if (force === 'clear') surge = bloom = 0;

    // --- sun: low enough all day to stand in the window ahead of the camera; a fixed moon at night
    const el = 27 * Math.sin((Math.PI * (h - 6)) / 12.5);
    const az = lerp(-0.2, 0.2, clamp((h - 6) / 12.5));
    const day = smooth(-3, 7, el),
      night = 1 - smooth(-8, -1.2, el),
      sunK = smooth(0.3, 7, el),
      glowK = smooth(-7, 0, el) * (1 - smooth(3, 15, el));
    const useSun = el > 0.3;
    if (useSun) {
      refr(el, az, keyDir);
      const e = el * RAD;
      airSun.set(Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e));
    } else {
      refr(24, -0.1, keyDir);
      const e = 24 * RAD;
      airSun.set(Math.sin(-0.1) * Math.cos(e), Math.sin(e), -Math.cos(-0.1) * Math.cos(e));
    }
    keyC.copy(WARM).lerp(WHITE, smooth(1.5, 18, el));
    if (!useSun) keyC.copy(MOON);
    const keyI = useSun ? sunK * 3.1 * (1 - 0.25 * bloom) : night * 0.75;
    key.color.copy(keyC);
    key.intensity = keyI;
    key.position.copy(key.target.position).addScaledVector(keyDir, 18);
    if (keyDir.angleTo(shadowDir) > 0.004) {
      shadowDir.copy(keyDir);
      key.shadow.needsUpdate = true;
    }
    U.uSunDir.value.copy(keyDir);
    U.uSunCol.value.copy(keyC).multiplyScalar(keyI * 0.42);

    // --- the water body
    U.uScatTop.value.copy(NIGHT.top).lerp(DAY.top, day).lerp(DUSK.top, glowK * 0.75);
    U.uScatMid.value.copy(NIGHT.mid).lerp(DAY.mid, day).lerp(DUSK.mid, glowK * 0.6);
    U.uScatDeep.value.copy(NIGHT.deep).lerp(DAY.deep, day).lerp(DUSK.deep, glowK * 0.5);
    c1.copy(BLOOM).multiplyScalar(0.12 + 0.88 * day);
    U.uScatMid.value.lerp(c1, 0.45 * bloom);
    U.uScatTop.value.lerp(c1.multiplyScalar(1.6), 0.3 * bloom);
    U.uExt.value.copy(NIGHT.ext).lerp(DAY.ext, day);
    U.uExt.value.x += 0.05 * bloom;
    U.uExt.value.y += 0.022 * bloom;
    U.uExt.value.z += 0.06 * bloom;
    U.uScatSun.value.copy(keyC).multiplyScalar(useSun ? sunK * (0.2 + 0.25 * glowK) : night * 0.1);
    const causT = causPh.step(t, dt, 1 + 0.5 * energy + 0.6 * surge);
    U.uCaus.value.set((useSun ? 2.3 : 1.4) * (1 + 0.2 * energy), useSun ? 0.34 : 0.55, 0.55, causT);
    hemi.color.copy(U.uScatTop.value).lerp(U.uScatMid.value, 0.35).multiplyScalar(1 + 0.3 * day);
    hemi.groundColor.setRGB(0.3, 0.42, 0.4).multiplyScalar(0.1 + 0.75 * day).lerp(U.uScatMid.value, 0.3);
    hemi.intensity = 3.4 + 1.3 * night;
    U.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.36);

    // --- the surface from below
    const SU = water.SU;
    SU.uSkyZen.value.setRGB(0.006, 0.014, 0.05).lerp(c1.setRGB(0.025, 0.16, 0.7), day).lerp(c1.setRGB(0.1, 0.1, 0.4), glowK * 0.7);
    SU.uSkyHor.value.setRGB(0.02, 0.04, 0.11).lerp(c1.setRGB(0.2, 0.55, 1.1), day).lerp(c1.setRGB(1.15, 0.5, 0.15), glowK * 0.9);
    SU.uSunAir.value.copy(airSun);
    SU.uDisc.value.copy(keyC).multiplyScalar(useSun ? smooth(0.3, 4, el) * 11 * (1 - 0.3 * bloom) : night * 5);
    SU.uCloud.value.setRGB(0.05, 0.07, 0.13).lerp(c1.setRGB(0.95, 1.0, 1.02), day).lerp(c1.setRGB(1.1, 0.45, 0.3), glowK * 0.7);
    SU.uMirror.value.setRGB(0.03, 0.17, 0.22).multiplyScalar(day * (1 - 0.3 * bloom)).lerp(U.uScatMid.value, 0.25);
    SU.uChop.value = 0.13 + 0.05 * energy + 0.07 * surge + 0.08 * sp;
    SU.uStars.value = night;
    water.RU.uRayCol.value.copy(keyC).multiplyScalar(useSun ? sunK * (0.38 + 0.12 * energy + 0.25 * glowK) * (1 - 0.35 * bloom) : night * 0.11);

    // --- current, sway, the handover ring
    const fa = 0.5 + 0.5 * Math.sin(t * 0.021);
    flow.set(Math.cos(fa), Math.sin(fa) * 0.6).multiplyScalar(0.16 + 0.07 * energy + 0.06 * Math.sin(t * 0.33));
    U.uFlow.value.set(flow.x, flow.y, surge * (1.1 + 0.5 * Math.sin(t * 0.7)) + sp * 1.2, 0.3 + 0.28 * energy + 0.5 * sp);
    U.uRing.value.set(camera.position.x, camera.position.z - 6, 0.5 + (1 - pulse) * 13, pulse * (0.35 + 0.9 * night));
    const bio = smooth(0.3, 0.95, night);
    U.uBio.value = bio * (0.85 + 0.45 * energy * (0.75 + 0.25 * Math.sin(t * 0.9)) + 0.9 * sp);

    // --- plankton and bubbles
    const PU = water.PU;
    const px = (ctx.size.h * ctx.renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * RAD) / 2));
    PU.uPx.value = water.BU.uPx.value = px;
    drift.set(driftPh[0].step(t, dt, 0.05 + flow.x * 0.4), driftPh[1].step(t, dt, -0.012), driftPh[2].step(t, dt, flow.y * 0.4));
    PU.uDrift.value.copy(drift);
    PU.uDensity.value = 0.3 + 0.7 * bloom + 0.1 * energy;
    PU.uSnow.value.copy(keyC).multiplyScalar(keyI * (0.07 + 0.14 * bloom));
    PU.uGlow.value.setRGB(0.1, 0.75, 1.0).multiplyScalar(bio * (0.5 + 1.6 * bloom + 0.5 * energy + 1.2 * sp));
    water.BU.uBub.value.copy(U.uScatTop.value).multiplyScalar(1.6).addScalar(0.05 + 0.25 * day);
    water.BU.uRate.value = 0.45 + 0.3 * energy + 0.25 * sp;

    // --- lantern: never quite out, properly lit once the light goes
    const lampOn = 0.12 + 0.88 * smooth(0.05, 0.7, 1 - day);
    const flick = 1 + 0.05 * Math.sin(t * 9.1) * Math.sin(t * 5.3) + 0.03 * Math.sin(t * 13.7);
    boat.light.intensity = lampOn * (2.6 + 0.5 * energy + 3.0 * sp) * flick * (0.2 + 0.8 * (1 - day));
    boat.flameMat.color.setRGB(1, 0.62, 0.22).multiplyScalar((1.5 + 7 * lampOn + 6 * sp) * flick);
    boat.glassMat.color.setRGB(1, 0.6, 0.25).multiplyScalar(0.05 + 0.5 * lampOn * flick);
    boat.halo.scale.setScalar(0.25 + lampOn * (0.9 + 0.5 * sp));
    boat.halo.material.opacity = 0.12 + 0.5 * lampOn;
    boat.flame.scale.set(1, 1 + 0.12 * Math.sin(t * 7.3), 1);

    // --- life
    swim += dt * (0.3 * energy + 1.4 * sp);
    E.energy = energy;
    E.pulse = pulse;
    E.night = night;
    E.day = day;
    life.fish(t, t * 0.85 + swim, E);
    life.fishMat.uniforms.uWig.value = 1;
    life.turtle(t, dt, E);
    life.JU.uJelly.value.setRGB(0.35, 0.6, 1.0).multiplyScalar(0.05 * day + bio * (0.75 + 0.35 * energy + 0.6 * sp));
    // visitors: the manta every 220 s, the whale every 440 s, never within a minute of each other
    let mk = ((t + 180) % 220) / 30,
      wk = ((t + 290) % 440) / 46;
    if (forceEv === 'manta') ((mk = ((t % 30) + 9) / 30), (wk = 2));
    else if (forceEv === 'whale') ((wk = ((t % 46) + 16) / 46), (mk = 2));
    else if (forceEv === 'none') mk = wk = 2;
    life.manta(mk, t);
    life.whale(wk, t);

    // --- camera: a slow hover, 88 s loop
    const w = (TAU * t) / 88;
    const wide = ctx.size.aspect > 1;
    const fov = wide ? 52 : 74;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(0.1 + 0.5 * Math.sin(w) + env.drift * 0.4, 1.08 + 0.16 * Math.sin(2 * w + 0.7), 6.6 + 0.45 * Math.cos(w));
    const pitch = ((wide ? 9 : 17.5) + 2.2 * Math.sin(w + 1.2)) * RAD,
      yaw = 0.06 * Math.sin(w + 2.0) - env.drift * 0.03;
    look.set(camera.position.x + Math.sin(yaw) * Math.cos(pitch), camera.position.y + Math.sin(pitch), camera.position.z - Math.cos(yaw) * Math.cos(pitch));
    camera.lookAt(look);
    camera.rotation.z += 0.008 * Math.sin(w * 2 + 0.4) - env.drift * 0.01;

    ctx.post.exposure = lerp(1.0, 1.55, night);
    ctx.post.bloom.strength = 0.3 + 0.22 * night + 0.1 * glowK;
  }

  update(0, 0, ctx.env);
  void SURF;
  /** Debug and tests: the integrated phases (render_worlds.py checks their speed does not grow with uptime). */
  const probe = () => ({ caus: causPh.value, drift: drift.toArray(), turtle: life.turtlePhase() });
  return { scene, camera, update, probe };
}

export default { id: 'reef', create };
