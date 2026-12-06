// Aurora: a frozen arctic lake at the foot of a snowy range. A red cabin on the shore, a dock, an ice-fishing
// hut and a snowmobile somebody just stepped off. Real clock: a low pink sun and bands of cirrus by day,
// long blue twilights, and at night the aurora, raymarched and mirrored in the black ice.
import * as THREE from 'three';
import { clamp, lerp, smooth, ramp } from '../kit.js';
import { RAD } from './aurora/shared.js';
import { buildSky } from './aurora/sky.js';
import { buildLand } from './aurora/land.js';
import { buildProps } from './aurora/props.js';
import { buildLife } from './aurora/life.js';

// sky colours against the elevation of the sun (degrees)
const TOP = [
  [-14, '#030918'],
  [-7, '#0b1840'],
  [-2.5, '#24407c'],
  [1, '#3d6aa9'],
  [8, '#4a84c9'],
];
const HOR = [
  [-14, '#08182b'],
  [-7, '#28345f'],
  [-2.5, '#9a6a80'],
  [0.5, '#e7a88b'],
  [4, '#efcdae'],
  [8, '#dfe3e3'],
];
const LOW = [
  [-14, '#061320'],
  [-7, '#18244a'],
  [-2.5, '#46527f'],
  [1, '#8a93b5'],
  [8, '#bfcfde'],
];
const SUNC = [
  [-2, '#ff5a2e'],
  [1.5, '#ff8a4a'],
  [5, '#ffc08a'],
  [8, '#ffd9ad'],
];

function create(ctx) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, ctx.size.aspect, 0.25, 3200);
  const ENV = ctx.env,
    P = ctx.params;
  const F = (v = 0) => ({ value: v });
  const U = {
    uTime: F(),
    uBlow: F(), // blowing snow 0..1
    uWind: { value: new THREE.Vector2(0.94, 0.34) }, // towards +x and a little towards the camera
    uGlint: { value: new THREE.Color() }, // snow sparkle colour
    uAlpen: { value: new THREE.Color() },
    uHoles: { value: [new THREE.Vector4(0, 0, 1, 0.1), new THREE.Vector4(0, 0, 1, 0.1)] }, // x, z, swept radius, hole radius
  };
  const S = { ctx, scene, U };
  scene.fog = new THREE.FogExp2(0x8899aa, 0.0004);

  // ---- lights: one key (the sun, or the moon when the sun is down) and the sky
  const key = new THREE.DirectionalLight(0xffffff, 1);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(ctx.quality.shadowSize(2048));
  key.shadow.autoUpdate = false;
  Object.assign(key.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 5, far: 160 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.06;
  key.target.position.set(1.5, 0, -11);
  key.layers.enable(1);
  scene.add(key, key.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  hemi.layers.enable(1);
  scene.add(hemi);

  const sky = buildSky(S);
  const land = buildLand(S);
  const props = buildProps(S, land);
  const life = buildLife(S, land, props);

  ctx.post.ao.radius = 0.45;
  ctx.post.ao.intensity = 0.9;

  const sunDir = new THREE.Vector3(),
    keyDir = new THREE.Vector3(),
    shadowDir = new THREE.Vector3(0, -1, 0),
    moonDir = new THREE.Vector3(Math.sin(-128 * RAD) * Math.cos(30 * RAD), Math.sin(30 * RAD), -Math.cos(-128 * RAD) * Math.cos(30 * RAD)),
    c1 = new THREE.Color(),
    c2 = new THREE.Color(),
    look = new THREE.Vector3(),
    fwd = new THREE.Vector3();
  const MOON = new THREE.Color(0.5, 0.68, 1.0),
    AURC = new THREE.Color(0.1, 0.62, 0.36),
    BELT = new THREE.Color('#e88ca2');
  const win = (x, a, b, f) => smooth(a, a + f, x) * (1 - smooth(b - f, b, x));
  const wx = P.get('wx'),
    ev = P.get('ev');
  let phase = null, // aurora clocks: integrated, so that music can speed them up without a jump
    fold = 0;

  const PROPS_K = { el: null, day: null, night: null, energy: null, pulse: null, blow: null, dust: null, gain: null, keyI: null }; // handed to a part's update every frame, refilled (no per-frame garbage)
  const LIFE_K = { el: null, day: null, night: null, energy: null, pulse: null, blow: null, dust: null, gain: null, ev: null, key: null, keyI: null, hemi: null }; // handed to a part's update every frame, refilled (no per-frame garbage)
  function update(t, dt, env) {
    const h = env.hour;
    U.uTime.value = t;
    const energy = env.energy !== undefined ? clamp((env.energy - 0.5) / 0.5) : env.music ? 1 : 0;
    const pulse = env.pulse || 0;

    // --- sun, moon
    const el = -22 + 30 * Math.cos(((h - 12.5) / 24) * Math.PI * 2);
    const az = lerp(52, 150, clamp((h - 9.4) / 6.2)) * RAD;
    const day = smooth(-4, 3, el),
      night = 1 - smooth(-12, -4.5, el);
    const e1 = Math.max(el, -3) * RAD;
    sunDir.set(Math.sin(az) * Math.cos(e1), Math.sin(e1), -Math.cos(az) * Math.cos(e1));
    const useSun = el > -3.2;
    const sunK = smooth(-1.6, 4.5, el);
    if (useSun) {
      const e2 = Math.max(el, 11) * RAD;
      keyDir.set(Math.sin(az) * Math.cos(e2), Math.sin(e2), -Math.cos(az) * Math.cos(e2));
    } else keyDir.copy(moonDir);

    // --- weather: blowing snow, then (much later) still air full of ice crystals
    const wt = t % 330;
    let blow = win(wt, 70, 150, 16),
      dust = win(wt, 215, 292, 18);
    if (wx === 'blow') ((blow = 1), (dust = 0));
    else if (wx === 'dust') ((dust = 1), (blow = 0));
    else if (wx === 'clear') blow = dust = 0;
    U.uBlow.value = blow;

    const keyI = (useSun ? sunK * 4.6 : night * 0.85) * (1 - 0.45 * blow);
    if (useSun) ramp(SUNC, el, c1);
    else c1.copy(MOON);
    key.color.copy(c1);
    key.intensity = keyI;
    key.position.copy(key.target.position).addScaledVector(keyDir, 90);
    if (keyDir.angleTo(shadowDir) > 0.004 && keyI > 0.01) {
      shadowDir.copy(keyDir);
      key.shadow.needsUpdate = true;
    }
    U.uGlint.value.copy(c1).multiplyScalar(keyI * 0.9 + 0.25 * night);

    // --- the aurora
    const st = t % 250; // a substorm now and then: the arcs brighten, grow tall and turn pink at the hem
    const storm = win(st, 150, 215, 22);
    const speed = 0.28 + 0.4 * energy + 0.35 * storm;
    if (phase === null) ((phase = t * 0.5), (fold = t * 0.45));
    phase += dt * speed + pulse * dt * 1.2;
    fold += dt * (0.3 + 0.3 * energy + 0.3 * storm);
    const A = sky.A;
    A.uT.value = phase;
    A.uFold.value = fold;
    let gain = night * (0.62 + 0.3 * energy + 0.55 * storm + 0.4 * pulse) * (1 - 0.35 * blow);
    if (P.get('aur')) gain *= Number(P.get('aur'));
    A.uGain.value = gain;
    A.uPink.value = clamp(0.15 + 0.5 * energy + 0.9 * storm + pulse);
    A.uFlare.value = pulse;
    A.uTall.value = 0.25 * energy + 0.5 * storm + 0.6 * pulse;
    A.uAct.value.set(
      0.45 + 0.55 * smooth(-0.6, 0.7, Math.sin(t * 0.021 + 0.4)),
      0.4 + 0.6 * smooth(-0.7, 0.6, Math.sin(t * 0.017 + 2.6)),
      0.5 + 0.5 * smooth(-0.6, 0.7, Math.sin(t * 0.026 + 4.4)),
      0.6 + 0.4 * Math.sin(t * 0.013 + 1),
    );
    sky.K.uAurOn.value = gain;

    // --- sky
    const K = sky.K;
    ramp(TOP, el, K.uTop.value);
    ramp(HOR, el, K.uHor.value);
    ramp(LOW, el, K.uLow.value);
    K.uBeltCol.value.copy(BELT);
    K.uBelt.value = 0.8 * win(el, -7, 5, 4.5);
    K.uSunDir.value.copy(sunDir);
    ramp(SUNC, el, K.uSunCol.value).multiplyScalar(smooth(-5, 2, el) * 1.3);
    ramp(SUNC, el, c2);
    K.uCirrus.value
      .copy(K.uHor.value)
      .lerp(c2, 0.45 * day)
      .multiplyScalar(lerp(0.55, 1.15, day));
    K.uNight.value = night;
    K.uGlow.value.copy(AURC).multiplyScalar(0.16 * gain);
    K.uHaze.value = 0.85 * blow + 0.25 * dust;
    c2.copy(K.uLow.value).lerp(K.uHor.value, 0.35);
    scene.fog.color.copy(c2).multiplyScalar(1 + 0.25 * blow * day);
    scene.fog.color.r += 0.05 * blow * night;
    scene.fog.color.g += 0.1 * blow * night;
    scene.fog.color.b += 0.13 * blow * night;
    K.uHazeCol.value.copy(scene.fog.color);
    scene.fog.density = 0.00038 + 0.0026 * blow + 0.0007 * dust;
    U.uAlpen.value.setRGB(1, 0.36, 0.3).multiplyScalar(0.7 * win(el, -6, 3.5, 3));

    // --- bounce: the sky by day, the aurora itself by night
    c2.copy(K.uTop.value).lerp(K.uHor.value, 0.45);
    hemi.color.copy(c2).multiplyScalar(lerp(1.5, 1.05, day));
    hemi.color.r += 0.03 * night + AURC.r * gain * 0.55;
    hemi.color.g += 0.06 * night + AURC.g * gain * 0.55;
    hemi.color.b += 0.13 * night + AURC.b * gain * 0.55;
    hemi.groundColor.copy(hemi.color).multiplyScalar(0.55);
    hemi.intensity = lerp(1.25, 1.0, day) + 0.5 * win(el, -9, 3, 4);

    PROPS_K.el = el;
    PROPS_K.day = day;
    PROPS_K.night = night;
    PROPS_K.energy = energy;
    PROPS_K.pulse = pulse;
    PROPS_K.blow = blow;
    PROPS_K.dust = dust;
    PROPS_K.gain = gain;
    PROPS_K.keyI = keyI;
    props.update(t, dt, env, PROPS_K);
    LIFE_K.el = el;
    LIFE_K.day = day;
    LIFE_K.night = night;
    LIFE_K.energy = energy;
    LIFE_K.pulse = pulse;
    LIFE_K.blow = blow;
    LIFE_K.dust = dust;
    LIFE_K.gain = gain;
    LIFE_K.ev = ev;
    LIFE_K.key = c1;
    LIFE_K.keyI = keyI;
    LIFE_K.hemi = hemi.color;
    life.update(t, dt, env, LIFE_K);

    // --- meteors: one every 95 s of night, the odd one a slow green fireball
    {
      const mi = Math.floor((t + 20) / 95),
        mt = (t + 20) % 95,
        big = mi % 2 === 1,
        dur = big ? 1.9 : 0.9;
      let k = mt / dur;
      if (ev === 'meteor') k = ((t % 4) / 4) * 1.2;
      const r1 = Math.abs(Math.sin(mi * 12.9898) * 43758.5453) % 1,
        r2 = Math.abs(Math.sin(mi * 78.233) * 43758.5453) % 1;
      const yaw = Math.atan2(fwd.x, -fwd.z);
      const a0 = yaw + (r1 - 0.5) * 0.34,
        e0 = (17 + 9 * r2) * RAD,
        dirA = (r1 > 0.5 ? 1 : -1) * (0.5 + 0.5 * r2),
        len = big ? 0.2 : 0.13,
        aa = a0 + dirA * len * k,
        ee = e0 - 0.55 * len * k;
      K.uMetP.value.set(Math.sin(aa) * Math.cos(ee), Math.sin(ee), -Math.cos(aa) * Math.cos(ee));
      K.uMetT.value
        .set(Math.sin(aa + dirA * 0.01) * Math.cos(ee - 0.0055), Math.sin(ee - 0.0055), -Math.cos(aa + dirA * 0.01) * Math.cos(ee - 0.0055))
        .sub(K.uMetP.value)
        .normalize();
      K.uMet.value.set(k < 1 ? night * Math.sin(Math.PI * k) ** 0.6 * (big ? 1.5 : 1) : 0, (big ? 0.11 : 0.07) * Math.min(1, k * 3), 0, 0);
    }

    // --- camera: one slow lap of a small loop out on the ice, 72 s, no cuts
    const w = (Math.PI * 2 * t) / 72;
    const port = ctx.size.aspect < 1;
    const fov = port ? 60 : 40;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(0.6 * Math.sin(w) + env.drift * 0.3, 2.4 + 0.12 * Math.sin(2 * w + 1), 12 + 0.55 * Math.cos(w));
    look.set(0.9 * Math.sin(w + 0.9), 2.4 + 40 * Math.tan((1.5 + 0.8 * Math.sin(w * 2 + 0.3) + Number(P.get('pitch') || 0)) * RAD), -28);
    camera.lookAt(look);
    camera.rotation.z += -env.drift * 0.012;
    const dbg = P.get('dbg'); // debug close-ups: dbg=x,y,z,lookx,looky,lookz
    if (dbg) {
      const d = dbg.split(',').map(Number);
      camera.position.set(d[0], d[1], d[2]);
      camera.lookAt(d[3], d[4], d[5]);
    }
    camera.updateMatrixWorld();
    camera.getWorldDirection(fwd);
    sky.sky.position.copy(camera.position);
    const vf = (fov * RAD) / 2,
      hf = Math.atan(Math.tan(vf) * ctx.size.aspect);
    A.uAzC.value = Math.atan2(fwd.x, -fwd.z);
    A.uAzHalf.value = Math.min(1.5, hf + 0.07);
    A.uElMax.value = Math.min(1.5, vf + Math.abs(Math.asin(fwd.y)) + 0.06);

    life.setView(camera, (ctx.size.h * ctx.renderer.getPixelRatio()) / (2 * Math.tan(vf)));
    ctx.post.exposure = lerp(1.0, 1.45, night) * (1 - 0.1 * blow * day);
    ctx.post.bloom.strength = 0.22 + 0.2 * night + 0.06 * pulse;

    // --- the two private renders: the curtains, then the world upside down for the ice
    if (gain > 0.002) sky.renderAurora();
    land.uReflGain.value = 1;
    land.renderReflection(camera, key);
  }

  update(0, 0, ENV);
  return { scene, camera, update };
}

export default { id: 'aurora', create };
