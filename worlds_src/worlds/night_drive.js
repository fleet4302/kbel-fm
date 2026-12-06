// Night drive: the view from the back seat of a well-used convertible on an endless coast highway.
// The car stands still at the origin and the road slides under it (night_drive/shared.js). env.hour only
// moves the sky between a synthwave dusk (a big barred sun going down behind the city) and a starry night
// with the moon's road on the sea. Weather: rain on the windscreen with wipers and a wet road, fog banks.
// Surprises: a tunnel, a motorbike overtaking, fireworks over the city, a meteor.
import * as THREE from 'three';
import { clamp, lerp, smooth, ramp, hourWindow, mergeStatic } from '../kit.js';
import { PERIOD, FAR, LAMP_GAP, LAMP_X, LAMP_Y, TAU, F, C3, V3, bendAt } from './night_drive/shared.js';
import { buildSky, dirOf } from './night_drive/sky.js';
import { buildRoad } from './night_drive/road.js';
import { buildCar } from './night_drive/car.js';
import { buildEvents, TUNNEL_LEN } from './night_drive/events.js';

const SPEED = 21; // m/s, a steady cruise
const CYCLE = 360; // weather and surprises repeat on this many seconds
const duskOf = (h) =>
  ramp(
    [
      [0, 0],
      [4.6, 0.03],
      [6.5, 0.72],
      [8.5, 1],
      [17, 1],
      [19, 0.8],
      [21.4, 0.12],
      [22.5, 0],
      [24, 0],
    ],
    h,
  );
const win = (x, a, b, f) => smooth(a, a + f, x) * (1 - smooth(b - f, b, x));

function create(ctx) {
  const scene = new THREE.Scene();
  const backdrop = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, ctx.size.aspect, 0.1, 9000);
  const ENV = ctx.env,
    P = ctx.params;
  const U = {
    uZero: F(0),
    uTime: F(),
    uBend: { value: new THREE.Vector2() },
    uScroll: F(),
    uLampCol: C3(),
    uHeadCol: C3(),
    uFarCut: F(FAR),
    uTun: { value: new THREE.Vector4(1e5, TUNNEL_LEN, 0, 1e5) },
    uTunCol: C3(),
    uLampOn: F(1),
    uWet: F(),
    uWind: F(),
    uPx: F(900),
    uGlowFog: F(0.002),
    uHalo: F(0),
    uZen: C3(),
    uMid: C3(),
    uHor: C3(),
    uSunDir: V3(0, 0.1, -1),
    uSunCol: C3(),
    uDisc: C3(),
    uMoonDir: V3(0, 0.3, -1),
    uMoonCol: C3(),
    uNight: F(),
    uHeading: F(),
    uCloudLit: C3(),
    uCloudShade: C3(),
    uCover: F(0.45),
    uMeteor: { value: new THREE.Vector4(0, 0, 0, 0) },
    uCityGlow: C3(),
    uCityDir: V3(-0.14, 0, -1),
    uStarGain: F(1),
    uFogCol: C3(),
    uFogK: F(),
    uMoonW: V3(0, 0.3, -1),
    uSunW: V3(0, 0.1, -1),
    uSeaCol: C3(),
    uSpark: F(1),
    uCityGain: F(2),
    uCityHaze: C3(),
    uEnergy: F(),
    uPulse: F(),
    uFwT: F(),
    uFwOn: F(),
    uRain: F(),
  };
  const S = { ctx, scene, backdrop, U, camera };
  backdrop.fog = new THREE.FogExp2(0x101830, 0.003);

  // ---------- outside: sky, sea, far shore, the sliding roadside, traffic and events
  const sky = buildSky(S);
  const road = buildRoad(S);
  const ev = buildEvents(S, road);
  const bKey = new THREE.DirectionalLight(0xffffff, 1);
  const bHemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  backdrop.add(bKey, bKey.target, bHemi);

  // ---------- the car (its own scene: ambient occlusion, a shadowed key, the passing lamps as two point lights)
  const key = new THREE.DirectionalLight(0xffffff, 1);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(ctx.quality.shadowSize(2048));
  key.shadow.autoUpdate = false;
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.8, bottom: -1.8, near: 1, far: 14 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.012;
  key.target.position.set(0, 0.8, -0.6);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  const lampA = new THREE.PointLight(0xffa050, 0, 60, 2),
    lampB = new THREE.PointLight(0xffa050, 0, 60, 2);
  scene.add(key, key.target, hemi, lampA, lampB);
  const car = buildCar(S);
  mergeStatic(scene);

  ctx.post.ao.radius = 0.22;
  ctx.post.ao.intensity = 1.0;
  ctx.post.bloom.radius = 0.6;

  const NIGHT = { zen: new THREE.Color(0x02040d), mid: new THREE.Color(0x071231), hor: new THREE.Color(0x15284e) },
    MAG = { zen: new THREE.Color(0x150d3e), mid: new THREE.Color(0x5e2680), hor: new THREE.Color(0xff6b4d) },
    GOLD = { zen: new THREE.Color(0x1d2c6a), mid: new THREE.Color(0xa9557c), hor: new THREE.Color(0xffae62) };
  const SODIUM = new THREE.Color(1.0, 0.56, 0.22),
    HEAD = new THREE.Color(1.0, 0.92, 0.76),
    MOON = new THREE.Color(0.6, 0.74, 1.0),
    SUNC = new THREE.Color(1.0, 0.5, 0.26),
    TUNC = new THREE.Color(1.0, 0.66, 0.34);
  const c1 = new THREE.Color(),
    c2 = new THREE.Color(),
    moonCel = new THREE.Vector3(),
    sunCel = new THREE.Vector3(),
    keyDir = new THREE.Vector3(),
    lastKey = new THREE.Vector3(0, -1, 0),
    look = new THREE.Vector3(),
    bo = new THREE.Vector2(),
    YAX = new THREE.Vector3(0, 1, 0),
    buf = new THREE.Vector2();
  const forceWx = P.get('wx'),
    forceEv = P.get('ev');
  const CAM = new THREE.Vector3(Number(P.get('cx') || 0.07), Number(P.get('cy') || 1.26), Number(P.get('cz') || 0.88));
  const PITCH = Number(P.get('pitch') || 6.5);

  /** Places one of the two nearest-lamp point lights; writes where it is and its weight into `out`. */
  function lampAt(light, parity, out, inside, tunZ, scroll, lampK, pulse) {
    let z, wgt, x, y;
    if (inside > 0.5) {
      // tunnel strips: one every 10 m, two lights leapfrogging
      z = ((((parity * 10 + tunZ + 14) % 20) + 20) % 20) - 14;
      wgt = smooth(-14, -8, z) * (1 - smooth(1, 6, z)) * (inside * 2 - 1) * 0.5;
      x = -1.75;
      y = 5.6;
      light.color.copy(TUNC);
    } else {
      z = ((((parity * LAMP_GAP + scroll + 52) % (2 * LAMP_GAP)) + 2 * LAMP_GAP) % (2 * LAMP_GAP)) - 52;
      wgt = smooth(-52, -30, z) * (1 - smooth(8, 28, z)) * (1 - inside * 2) * lampK;
      x = LAMP_X;
      y = LAMP_Y;
      light.color.copy(SODIUM);
    }
    light.position.set(x, y, z);
    light.intensity = (inside > 0.5 ? 34 : 130) * wgt * (1 + 0.4 * pulse);
    out.z = z;
    out.wgt = wgt;
    return out;
  }
  const LA = { z: 0, wgt: 0 },
    LB = { z: 0, wgt: 0 };
  const EV_K = { dusk: null, night: null, energy: null, pulse: null, rain: null, fogEv: null, inside: null, tunZ: null, tunOn: null, bikeT: null, wet: null, lampK: null, heading: null }; // handed to a part's update every frame, refilled (no per-frame garbage)
  const CAR_K = { dusk: null, gold: null, night: null, energy: null, pulse: null, rain: null, wet: null, fogEv: null, inside: null, bx: null, lampK: null, la: null, lb: null, heading: null, tunOn: null, tunZ: null, keyDir: null }; // handed to a part's update every frame, refilled (no per-frame garbage)
  function update(t, dt, env) {
    const h = env.hour,
      pulse = env.pulse || 0;
    const energy = env.energy !== undefined ? clamp((env.energy - 0.55) / 0.45) : env.music ? 1 : 0;
    const dusk = duskOf(h),
      gold = hourWindow(h, 10.5, 16, 3) * dusk,
      night = 1 - smooth(0.05, 0.75, dusk);
    U.uTime.value = t;
    U.uEnergy.value = energy;
    U.uPulse.value = pulse;

    // --- the cycle: rain, a tunnel, fog, fireworks
    const wt = ((t % CYCLE) + CYCLE) % CYCLE;
    let rain = win(wt, 92, 172, 12),
      fogEv = win(wt, 236, 300, 16),
      fw = win(wt, 318, 348, 3),
      tunT = wt - 186, // seconds since the tunnel mouth passed the bonnet
      bikeT = wt > 150 ? wt - ev.bikeTimes[1] : wt - ev.bikeTimes[0],
      metT = wt > 150 ? wt - 276 : wt - 31;
    if (forceWx === 'rain') ((rain = 1), (fogEv = 0));
    else if (forceWx === 'fog') ((fogEv = 1), (rain = 0));
    else if (forceWx === 'clear') rain = fogEv = 0;
    if (forceEv) ((tunT = -1e3), (bikeT = -1e3), (fw = 0), (metT = -1e3));
    if (forceEv === 'tunnel') tunT = (t % 40) - 8;
    else if (forceEv === 'portal') tunT = (t % 40) - 22;
    else if (forceEv === 'bike') bikeT = (t % 30) - 7.5;
    else if (forceEv === 'fw') fw = 1;
    else if (forceEv === 'meteor') metT = (t % 6) - 5.4;

    // --- the road: distance, bends (and the heading they add up to), the long descent
    const dist = SPEED * t;
    const scroll = (U.uScroll.value = ((dist % PERIOD) + PERIOD) % PERIOD);
    const A = 3.3e-4,
      w1 = TAU / 47,
      w2 = TAU / 29;
    const bx = A * (0.62 * Math.sin(t * w1 + 0.4) + 0.38 * Math.sin(t * w2 + 2.1));
    const heading = -2 * SPEED * A * ((0.62 / w1) * Math.cos(t * w1 + 0.4) + (0.38 / w2) * Math.cos(t * w2 + 2.1));
    U.uBend.value.set(bx, -1.55e-4 * (0.8 + 0.2 * Math.sin(t * (TAU / 73) + 1)));
    U.uHeading.value = heading;
    sky.far.rotation.y = heading;

    // --- tunnel: 1 while the car is inside
    const tunZ = SPEED * tunT; // world z of the mouth
    const tunOn = tunT > -40 && tunZ < TUNNEL_LEN + 500 ? 1 : 0;
    const inside = tunOn * smooth(-4, 6, tunZ) * (1 - smooth(TUNNEL_LEN - 6, TUNNEL_LEN + 8, tunZ));
    U.uTun.value.set(0, TUNNEL_LEN, tunOn, tunOn ? tunZ : 1e5);
    rain *= 1 - inside;
    const wet = Math.max(rain, win(wt, 92, 200, 10) * (forceWx ? 0 : 1) * 0.8) * (1 - inside * 0.7);

    // --- sky
    c1.copy(MAG.zen).lerp(GOLD.zen, gold);
    U.uZen.value.copy(NIGHT.zen).lerp(c1, dusk);
    c1.copy(MAG.mid).lerp(GOLD.mid, gold);
    U.uMid.value.copy(NIGHT.mid).lerp(c1, dusk);
    c1.copy(MAG.hor).lerp(GOLD.hor, gold);
    U.uHor.value.copy(NIGHT.hor).lerp(c1, dusk * dusk);
    const sunEl = lerp(-9, 4.6, dusk) + 3.6 * gold;
    dirOf(-5, sunEl, sunCel);
    dirOf(-9.5 + 4 * hourWindow(h, 1, 5, 2), lerp(17, 13, hourWindow(h, 1, 5, 2)) - 2 * dusk, moonCel);
    U.uSunDir.value.copy(sunCel);
    U.uMoonDir.value.copy(moonCel);
    U.uSunW.value.copy(sunCel).applyAxisAngle(YAX, heading);
    U.uMoonW.value.copy(moonCel).applyAxisAngle(YAX, heading);
    const clear = 1 - 0.55 * rain - 0.7 * fogEv;
    U.uSunCol.value.copy(SUNC).lerp(c1.setRGB(1, 0.72, 0.4), gold).multiplyScalar(smooth(-9, 0, sunEl) * 1.5 * clear);
    U.uDisc.value
      .setRGB(1.0, 0.58, 0.3)
      .lerp(c1.setRGB(1, 0.8, 0.48), gold)
      .multiplyScalar(smooth(-5, -1, sunEl) * (1.05 + 0.3 * gold) * (1 - 0.8 * fogEv) * (1 - 0.5 * rain));
    U.uMoonCol.value.copy(MOON).multiplyScalar((1 - 0.86 * dusk) * (1 - 0.6 * fogEv - 0.5 * rain));
    U.uNight.value = night;
    U.uStarGain.value = Math.pow(1 - dusk, 1.6) * clear * (1 + 0.25 * energy) + 0.06 * dusk;
    U.uCloudLit.value.setRGB(0.11, 0.14, 0.26).lerp(c1.setRGB(1.0, 0.42, 0.34).lerp(c2.setRGB(1.0, 0.7, 0.45), gold), dusk);
    U.uCloudShade.value.setRGB(0.02, 0.03, 0.07).lerp(c1.setRGB(0.2, 0.1, 0.3).lerp(c2.setRGB(0.36, 0.22, 0.4), gold), dusk);
    U.uCover.value = clamp(0.42 + 0.14 * Math.sin(t * 0.017 + 1) + 0.5 * rain + 0.2 * fogEv);
    U.uFogCol.value.copy(U.uHor.value).multiplyScalar(0.5).lerp(U.uMid.value, 0.35);
    U.uFogCol.value.lerp(c1.setRGB(0.3, 0.33, 0.4).multiplyScalar(0.35 + 0.9 * dusk), 0.6 * fogEv + 0.3 * rain);
    U.uFogK.value = fogEv + 0.35 * rain;
    backdrop.fog.color.copy(U.uFogCol.value);
    backdrop.fog.density = 0.0026 + 0.0085 * fogEv + 0.0022 * rain;
    U.uGlowFog.value = 0.0016 + 0.007 * fogEv + 0.0012 * rain;
    U.uHalo.value = 1.3 * fogEv + 0.4 * rain;
    U.uSeaCol.value.setRGB(0.006, 0.02, 0.05).lerp(c1.setRGB(0.07, 0.05, 0.14).lerp(c2.setRGB(0.1, 0.1, 0.2), gold), dusk);
    U.uSpark.value = 0.5 + 0.9 * energy + pulse;
    U.uCityGain.value = (lerp(2.6, 1.15, dusk) + 0.5 * energy + 0.8 * pulse) * (1 - 0.6 * fogEv);
    U.uCityHaze.value.copy(U.uHor.value).multiplyScalar(0.34).lerp(U.uMid.value, 0.3);
    U.uCityGlow.value.setRGB(1.0, 0.5, 0.24).multiplyScalar(0.3 * (1 - 0.8 * dusk) * (1 + 0.2 * energy));
    sky.ridgeMats.forEach((m) => {
      c1.copy(U.uHor.value).multiplyScalar(0.42).lerp(U.uMid.value, 0.4);
      m.color.copy(c2.setRGB(0.012, 0.016, 0.03).lerp(c1.setRGB(0.05, 0.03, 0.08), dusk)).lerp(c1.copy(U.uHor.value).multiplyScalar(0.36).lerp(U.uMid.value, 0.35), m.userData.tone);
      m.color.lerp(U.uFogCol.value, 0.8 * fogEv * (0.3 + 0.7 * m.userData.tone));
    });
    U.uFwT.value = t;
    U.uFwOn.value = fw;
    const mk = metT > 0 && metT < 1.1 ? Math.sin((metT / 1.1) * Math.PI) : 0;
    U.uMeteor.value.set(0.12, 0.33, clamp(metT / 1.1), mk * U.uStarGain.value);

    // --- light on the roadside
    keyDir.copy(moonCel).lerp(sunCel, dusk);
    keyDir.y = Math.max(keyDir.y, 0.2);
    keyDir.normalize();
    c1.copy(MOON).lerp(SUNC, dusk);
    const keyI = (lerp(0.85, 1.5, dusk) + 0.2 * gold) * (1 - 0.5 * fogEv - 0.35 * rain) * (1 - inside);
    bKey.color.copy(c1);
    bKey.intensity = keyI;
    bKey.position.copy(keyDir).applyAxisAngle(YAX, heading).multiplyScalar(100);
    c2.copy(U.uZen.value).lerp(U.uMid.value, 0.6).lerp(U.uHor.value, 0.25 * dusk);
    bHemi.color.copy(c2);
    bHemi.groundColor.copy(c2).multiplyScalar(0.25);
    bHemi.intensity = (lerp(3.2, 1.6, dusk) + 0.6 * fogEv) * (1 - 0.93 * inside);
    const lampK = lerp(1, 0.5, dusk) * (1 - 0.25 * gold);
    U.uLampCol.value.copy(SODIUM).multiplyScalar(1.7 * lampK * (1 + 0.5 * pulse));
    U.uTunCol.value.copy(TUNC).multiplyScalar(0.5);
    U.uHeadCol.value.copy(HEAD).multiplyScalar(lerp(1.5, 0.75, dusk) * (1 + 1.3 * pulse * pulse) * (1 + 0.6 * inside));
    U.uWet.value = wet;
    U.uWind.value = 0.25 + 0.3 * energy + 0.5 * rain + 0.8 * pulse;
    U.uRain.value = rain;
    road.lensMat.color.copy(SODIUM).multiplyScalar(2.5 + 7 * lampK);
    road.signMat.emissiveIntensity = lerp(1.7, 0.8, dusk) * (1 + 0.35 * pulse);
    road.glows.mesh.material.uniforms.uGain.value = lampK * (1 + 0.3 * pulse);
    ctx.renderer.getDrawingBufferSize(buf);
    U.uPx.value = buf.y / (2 * Math.tan((camera.fov * Math.PI) / 360));

    // --- the car's own light: the same key, a hemisphere from the sky, the two nearest lamps as point lights
    key.color.copy(c1);
    key.intensity = keyI * lerp(1.5, 1.6, dusk);
    // the shadowed key stays put in the car's frame (the heading only swings a few degrees)
    key.position.copy(key.target.position).addScaledVector(keyDir, 7);
    if (keyDir.angleTo(lastKey) > 0.01) {
      lastKey.copy(keyDir);
      key.shadow.needsUpdate = true;
    }
    hemi.color.copy(c2);
    hemi.groundColor.copy(c2).multiplyScalar(0.3);
    hemi.intensity = lerp(1.5, 1.25, dusk) * (1 - 0.8 * inside) + 0.45 * inside;
    const la = lampAt(lampA, 0, LA, inside, tunZ, scroll, lampK, pulse),
      lb = lampAt(lampB, 1, LB, inside, tunZ, scroll, lampK, pulse);

    EV_K.dusk = dusk;
    EV_K.night = night;
    EV_K.energy = energy;
    EV_K.pulse = pulse;
    EV_K.rain = rain;
    EV_K.fogEv = fogEv;
    EV_K.inside = inside;
    EV_K.tunZ = tunZ;
    EV_K.tunOn = tunOn;
    EV_K.bikeT = bikeT;
    EV_K.wet = wet;
    EV_K.lampK = lampK;
    EV_K.heading = heading;
    ev.update(t, dt, env, EV_K);
    CAR_K.dusk = dusk;
    CAR_K.gold = gold;
    CAR_K.night = night;
    CAR_K.energy = energy;
    CAR_K.pulse = pulse;
    CAR_K.rain = rain;
    CAR_K.wet = wet;
    CAR_K.fogEv = fogEv;
    CAR_K.inside = inside;
    CAR_K.bx = bx;
    CAR_K.lampK = lampK;
    CAR_K.la = la;
    CAR_K.lb = lb;
    CAR_K.heading = heading;
    CAR_K.tunOn = tunOn;
    CAR_K.tunZ = tunZ;
    CAR_K.keyDir = keyDir;
    car.update(t, dt, env, CAR_K);

    // --- camera: a slow figure in the back seat, 72 s; it looks a little into each bend
    const w = (TAU * t) / 72;
    const jit = 0.0025 * (1 + 0.8 * energy) * (Math.sin(t * 13.1) * 0.6 + Math.sin(t * 23.7 + 1) * 0.4);
    camera.position.set(CAM.x + 0.07 * Math.sin(w) + env.drift * 0.07, CAM.y + 0.03 * Math.sin(2 * w + 1) + jit, CAM.z + 0.07 * Math.cos(w));
    const pitch = (PITCH + 1.6 * Math.sin(2 * w + 0.5) - 1.2 * Math.sin(w)) * (Math.PI / 180);
    look.set(camera.position.x + 30 * (0.05 * Math.sin(w + 0.7) + bx * 260) + env.drift * 2, camera.position.y - Math.tan(pitch) * 30, camera.position.z - 30);
    camera.lookAt(look);
    camera.rotation.z += -bx * 22 - env.drift * 0.012;

    ctx.post.exposure = lerp(1.3, 1.0, dusk) * (1 - 0.1 * inside);
    ctx.post.bloom.strength = lerp(0.42, 0.3, dusk) + 0.05 * fogEv + 0.06 * pulse;
  }

  if (P.get('noglass')) car.glass.visible = false;
  const hide = (P.get('hide') || '').split(',');
  const parts = { glows: road.glows.mesh, far: sky.far, strip: road.strip, sea: sky.sea, sky: sky.sky, evglows: ev.glows.mesh, glass: car.glass };
  hide.forEach((k) => parts[k] && (parts[k].visible = false));
  if (hide.includes('car')) scene.traverse((o) => o.isMesh && (o.visible = false));
  update(0, 0, ENV);
  /** Debug and tests: the integrated windscreen-bead creep (render_worlds.py checks its speed). */
  const probe = () => ({ bead: car.glassU.uBead.value });
  return { scene, backdrop, camera, update, probe };
}

export default { id: 'night_drive', create };
