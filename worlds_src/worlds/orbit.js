// Orbit: inside the cupola of a small space station, looking ahead and down at an invented planet.
// One lap every three minutes: the sun comes up over the limb, the day side slides underneath, the
// terminator arrives, then city lights, the aurora and the stars. The clock only picks where on the
// lap we are. Station frame: the camera looks along -z; the planet, the sun and the stars turn around us.
import * as THREE from 'three';
import { clamp, lerp, smooth, mergeStatic } from '../kit.js';
import { buildPlanet, R, ALT, RAD } from './orbit/planet.js';
import { buildSpace } from './orbit/space.js';
import { buildCupola } from './orbit/cupola.js';

const ORBIT_S = 180;
const DIP = Math.acos(1 / (1 + ALT)); // how far the horizon sits below the local horizontal
const LIMB_UP = 11.5 * RAD; // leave sky above the limb for the passing station
const YAW = 20 * RAD; // we look this far off the direction of flight, towards the winter pole
const BETA = 13 * RAD; // sun above the orbit plane
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function create(ctx) {
  const scene = new THREE.Scene();
  const space = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, ctx.size.aspect, 0.06, 2600);
  const P = ctx.params;
  const S = { ctx, scene, space, camera };

  // ---- frames
  const pch = DIP + LIMB_UP;
  const UP = new THREE.Vector3(0, Math.cos(pch), Math.sin(pch)), // away from the planet
    HF = new THREE.Vector3(0, Math.sin(pch), -Math.cos(pch)), // level, the way we look
    X = new THREE.Vector3(1, 0, 0);
  const VS = HF.clone().multiplyScalar(Math.cos(YAW)).addScaledVector(X, Math.sin(YAW)); // the way we fly
  const WS = new THREE.Vector3().crossVectors(UP, VS);
  const qB = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(UP, VS, WS));
  const C = UP.clone().multiplyScalar(-R * (1 + ALT)); // planet centre
  const L_I = new THREE.Vector3(Math.cos(BETA), 0, Math.sin(BETA));
  const K_I = new THREE.Vector3(-Math.cos(22 * RAD), 0, Math.sin(22 * RAD)); // spin axis: its winter pole is under the night half of the lap
  const mu = 268 * RAD,
    mw = 15 * RAD;
  const M_I = new THREE.Vector3(Math.cos(mu) * Math.cos(mw), Math.sin(mu) * Math.cos(mw), Math.sin(mw));
  const qP0 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), K_I);
  const Z = new THREE.Vector3(0, 0, 1),
    Y = new THREE.Vector3(0, 1, 0);

  // ---- backdrop
  const sunLight = new THREE.DirectionalLight(0xffffff, 3.2);
  const fill = new THREE.HemisphereLight(0x6f8fc0, 0x24364f, 0.5);
  space.add(sunLight, sunLight.target, fill);
  const planet = buildPlanet(S);
  planet.planet.position.copy(C);
  planet.shell.position.copy(C);
  planet.A.uC.value.copy(C);
  const sky = buildSpace(S);
  const room = buildCupola(S);
  if (P.get('merge') !== '0') mergeStatic(scene);
  ctx.post.ao.radius = 0.16;
  ctx.post.ao.intensity = 0.95;

  const platDir = new THREE.Vector3(), dockPoint = new THREE.Vector3(), portDown = new THREE.Vector3();
  sky.plat.scale.setScalar(1.45);

  const qI = new THREE.Quaternion(),
    qT = new THREE.Quaternion(),
    qInv = new THREE.Quaternion(),
    sun = new THREE.Vector3(),
    v1 = new THREE.Vector3(),
    v2 = new THREE.Vector3(),
    v3 = new THREE.Vector3(),
    cT = new THREE.Color(),
    look = new THREE.Vector3();
  const ahead = UP.clone().multiplyScalar(Math.cos(0.3)).addScaledVector(HF, Math.sin(0.3));
  const win = (x, a, b, f) => smooth(a, a + f, x) * (1 - smooth(b - f, b, x));
  const ev = P.get('ev');
  const ground = (g, b, out) =>
    out
      .copy(UP)
      .multiplyScalar(Math.cos(g))
      .addScaledVector(HF, Math.sin(g) * Math.cos(b))
      .addScaledVector(X, Math.sin(g) * Math.sin(b));
  const metA = new THREE.Vector3(),
    metB = new THREE.Vector3();
  let auroraT = null;

  const ROOM_K = { sun: null, elev: null, sunUp: null, thick: null, dayAhead: null, nightAhead: null, tw: null, energy: null, pulse: null, cT: null, UP: null, HF: null }; // handed to a part's update every frame, refilled (no per-frame garbage)
  function update(t, dt, env) {
    const energy = env.energy !== undefined ? clamp((env.energy - 0.5) / 0.5) : env.music ? 1 : 0;
    const pulse = env.pulse || 0;
    const turns = (env.hour - 12) / 24 + t / ORBIT_S - 64 / 360 + Number(P.get('turn') || 0);
    const u = turns * Math.PI * 2;
    const lap = turns - Math.floor(turns);

    // ---- camera: floating, not standing. One slow figure, 72 s, plus a breath of roll
    const w = (Math.PI * 2 * t) / 72;
    const port = ctx.size.aspect < 1;
    const fov = port ? 60 : 44;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(0.05 * Math.sin(w) + env.drift * 0.07, 0.035 * Math.sin(2 * w + 0.8), 0.05 * Math.cos(w));
    look.set(0.05 * Math.sin(w + 1.2) + env.drift * 0.05, 0.03 * Math.sin(w * 2 + 2), -2.3);
    camera.lookAt(look);
    camera.rotation.z += 0.012 * Math.sin(w + 2.2) - env.drift * 0.012;
    const dbg = P.get('dbg');
    if (dbg) {
      const d = dbg.split(',').map(Number);
      camera.position.set(d[0], d[1], d[2]);
      camera.lookAt(d[3], d[4], d[5]);
    }
    camera.updateMatrixWorld();

    // ---- the turning sky
    qI.copy(qB).multiply(qT.setFromAxisAngle(Z, -u));
    sun.copy(L_I).applyQuaternion(qI);
    sky.inertial.quaternion.copy(qI);
    const spin = 0.6 + (t / ORBIT_S) * 25 * RAD;
    planet.planet.quaternion.copy(qI).multiply(qP0).multiply(qT.setFromAxisAngle(Y, spin));
    qInv.copy(planet.planet.quaternion).invert();
    planet.U.uSunP.value.copy(sun).applyQuaternion(qInv);
    planet.U.uCamP.value.copy(camera.position).sub(C).applyQuaternion(qInv);
    planet.U.uTime.value = t;
    planet.U.uCloudLon.value = t * 0.0011;
    planet.A.uSun.value.copy(sun);
    sunLight.position.copy(sun).multiplyScalar(100);

    const elev = Math.asin(clamp(sun.dot(UP), -1, 1)) + DIP; // of the sun over the limb
    const sunUp = smooth(-0.6 * RAD, 1.6 * RAD, elev);
    const thick = 1 - smooth(0, 7 * RAD, elev); // how much air its light crosses
    const dayAhead = smooth(-0.12, 0.3, ahead.dot(sun)); // is the ground we look at lit
    const nightAhead = 1 - smooth(-0.3, 0.0, ahead.dot(sun));
    const tw = win(elev / RAD, -16, 6, 8); // dawn (and, behind us, dusk)

    // sun, glare, the handover flare
    cT.setRGB(1, lerp(0.95, 0.42, thick), lerp(0.88, 0.14, thick));
    sky.sunDisc.position.copy(camera.position).addScaledVector(sun, 1900);
    sky.sunDisc.material.color.copy(cT).multiplyScalar(26);
    sky.glare.position.copy(sky.sunDisc.position);
    sky.glare.scale.setScalar(1900 * Math.tan((lerp(10, 7.5, thick) + 4 * pulse) * RAD) * 2);
    sky.glare.material.color.copy(cT).multiplyScalar(sunUp * (lerp(1.7, 1.2, thick) + 1.2 * pulse));
    sky.glare.material.rotation = 0.2 + t * 0.004;
    // where the limb is brightest: under the sun if it is anywhere ahead, straight ahead otherwise
    v1.copy(sun).addScaledVector(UP, -sun.dot(UP));
    if (v1.lengthSq() < 1e-4) v1.copy(HF);
    v1.normalize();
    v2.copy(HF).applyAxisAngle(UP, 0.12);
    if (v1.dot(v2) < 0.9) v1.lerp(v2, smooth(0.9, 0.6, v1.dot(v2))).normalize();
    v3.copy(v1).multiplyScalar(Math.cos(DIP)).addScaledVector(UP, -Math.sin(DIP));
    sky.streak.position.copy(camera.position).addScaledVector(v3, 900);
    sky.streak.scale.set(900 * 0.85, 900 * 0.05 * (1 + pulse), 1);
    sky.streak.material.rotation = Math.atan2(camera.up.y, 1) * 0;
    const dawnGlow = lerp(0.35, 1, Math.max(tw, sunUp));
    sky.streak.material.color.setRGB(1.5, 0.8, 0.38).multiplyScalar(pulse * pulse * 0.9 * dawnGlow);
    planet.A.uFlare.value = pulse * dawnGlow;
    planet.U.uSunI.value = 1;

    // stars are there when the eye has nothing brighter
    const starK = lerp(1, 0.1, Math.max(dayAhead, sunUp * 0.9));
    sky.starU.uGain.value = starK * 1.25;
    sky.mwMat.color.setScalar(0.7 * starK * starK);
    sky.moon.position.copy(M_I).applyQuaternion(qI).multiplyScalar(1700).add(camera.position);
    sky.moon.quaternion.copy(qI);
    sky.moonU.uSun.value.copy(sun);

    // ---- aurora: quiet arcs, a substorm every four minutes, livelier under music
    const storm = P.get('wx') === 'storm' ? 1 : win(t % 250, 130, 215, 22);
    if (auroraT === null) auroraT = t * 0.7;
    auroraT += dt * (0.55 + 0.7 * energy + 0.8 * storm + 1.5 * pulse);
    planet.AU.uT.value = planet.U.uAurT.value = auroraT;
    planet.AU.uGain.value = (0.9 + 0.45 * energy + 0.7 * storm + 0.6 * pulse) * Number(P.get('aur') || 1);
    planet.AU.uTall.value = clamp(0.15 + 0.3 * energy + 0.6 * storm + 0.4 * pulse);
    planet.AU.uRed.value = clamp(storm * 0.9 + pulse * 0.5);
    planet.U.uAur.value = 0.35 + 0.25 * energy + 0.6 * storm;

    // ---- thunderstorms on the night side come and go; four soft flashes at a time
    const thunder = P.get('wx') === 'thunder' ? 1 : 0.25 + 0.75 * win((t + 60) % 140, 30, 110, 20);
    for (let i = 0; i < 4; i++) {
      const per = 1.9 + i * 0.83,
        n = Math.floor(t / per + i * 0.37),
        tau = (t / per + i * 0.37 - n) * per;
      const live = hash(n * 7.3 + i * 31) < 0.3 + 0.5 * thunder + 0.15 * energy ? 1 : 0;
      const cell = Math.floor(hash(n * 0.37 + i * 3.1) * 3); // the same few storm cells flash again and again
      ground(0.12 + 0.36 * hash(cell * 5.1 + i * 13.7 + Math.floor(t / 47)), (hash(cell * 9.7 + i * 3.3) - 0.5) * 1.0, v1).applyQuaternion(qInv);
      const f = Math.exp(-tau * 7) * (0.55 + 0.45 * Math.cos(tau * 31)) * smooth(0, 0.04, tau);
      planet.U.uFl.value[i].set(v1.x, v1.y, v1.z, live * f * 2.2 * (0.5 + 0.5 * thunder));
    }

    // ---- the neighbours
    const lit = smooth(-2 * RAD, 3 * RAD, elev);
    sunLight.intensity = 3.4 * lit;
    sunLight.color.copy(cT);
    fill.intensity = 0.25 + 0.9 * dayAhead;
    const breathe = 0.5 + 0.5 * Math.sin(t * 1.6);
    sky.navR.color.setRGB(3.5, 0.25, 0.2).multiplyScalar(breathe * breathe);
    sky.navG.color.setRGB(0.25, 3.2, 0.7).multiplyScalar(breathe * breathe);
    sky.lampMat.color.setRGB(3.2, 2.2, 1.1).multiplyScalar(lerp(1, 0.35, lit));
    // Relative orbit about local up keeps the station following the curved limb.
    const phase = t * (2 * Math.PI / 96) - 0.8;
    const dip = DIP - RAD * (3.5 + 1.3 * Math.cos(phase));
    platDir.copy(HF).applyAxisAngle(UP, -0.16 * Math.sin(phase))
      .multiplyScalar(Math.cos(dip)).addScaledVector(UP, -Math.sin(dip));
    sky.plat.position.copy(platDir).multiplyScalar(224 + 25 * Math.sin(phase));
    sky.plat.rotation.set(0.5 + 0.03 * Math.sin(t * 0.05), 0.75 + 0.04 * Math.sin(t * 0.037 + 1), 0.28);
    sky.plat.updateMatrixWorld(true);
    dockPoint.set(3.2, -2.2, 0).applyMatrix4(sky.plat.matrixWorld);
    portDown.set(0, -1, 0).transformDirection(sky.plat.matrixWorld);
    {
      let tf = (t + 205) % 360;
      if (ev === 'dock') tf = (t * 6) % 110;
      else if (ev === 'docked') tf = 100;
      let d = -1;
      if (tf < 60) d = 46 * Math.pow(1 - tf / 60, 2.1);
      else if (tf < 205) d = 0;
      else if (tf < 260) d = 60 * Math.pow((tf - 205) / 55, 2.2);
      const f = sky.ferry;
      if (d < 0) f.scale.setScalar(0.0001);
      else {
        f.scale.copy(sky.plat.scale);
        f.quaternion.copy(sky.plat.quaternion);
        v1.copy(portDown).applyAxisAngle(platDir, 0.25 * (d / 46));
        f.position.copy(dockPoint).addScaledVector(v1, d);
        // the port sits 0.25 above the ferry's nose in its own frame
        f.position.addScaledVector(portDown, 0.65 * sky.plat.scale.x);
      }
      sky.ferryNav.color.setRGB(3.4, 3.0, 2.4).multiplyScalar(d < 0 ? 0 : Math.pow(0.5 + 0.5 * Math.sin(t * 2.3), 3));
      // attitude jets: short cold puffs while it closes in
      for (let i = 0; i < 4; i++) {
        const ph = (tf * 0.33 + i * 0.25) % 1,
          on = d > 0.3 && tf < 60 && hash(Math.floor(tf * 0.33 + i * 0.25) * 3.7 + i) > 0.45 ? 1 : 0;
        const side = i % 2 ? 1 : -1;
        v1.copy(WS).multiplyScalar(side * (0.5 + ph * 1.6)).addScaledVector(portDown, 1.2 + (i > 1 ? 0.6 : 0));
        sky.puffs.set(i, f.position.x + v1.x, f.position.y + v1.y, f.position.z + v1.z, 0.3 + ph * 1.5, on * (1 - ph) * 0.5 * (0.3 + 0.7 * lit));
      }
    }

    // ---- meteor: one a lap, over the night side
    {
      let mt = (lap - 0.5) * ORBIT_S;
      if (ev === 'meteor') mt = (t % 4) - 0.5;
      const k = mt / 2.4,
        n = Math.floor(turns);
      const b0 = (hash(n * 3.3) - 0.5) * 0.3;
      ground(0.33, 0.17 + b0, metA);
      ground(0.24, -0.3 + b0, metB);
      sky.setMeteor(C, metA, metB, clamp(k), k > 0 && k < 1 ? Math.sin(Math.PI * Math.pow(k, 0.7)) * (ev === 'meteor' ? 1 : nightAhead) : 0);
    }

    ROOM_K.sun = sun;
    ROOM_K.elev = elev;
    ROOM_K.sunUp = sunUp;
    ROOM_K.thick = thick;
    ROOM_K.dayAhead = dayAhead;
    ROOM_K.nightAhead = nightAhead;
    ROOM_K.tw = tw;
    ROOM_K.energy = energy;
    ROOM_K.pulse = pulse;
    ROOM_K.cT = cT;
    ROOM_K.UP = UP;
    ROOM_K.HF = HF;
    room.update(t, dt, env, ROOM_K);

    ctx.post.exposure = lerp(1.2, 0.9, dayAhead) * (1 - 0.12 * sunUp * (1 - dayAhead));
    ctx.post.bloom.strength = 0.3 + 0.12 * (1 - dayAhead) + 0.04 * pulse;
  }

  ctx.post.bloom.radius = 0.6;
  update(0, 0, ctx.env);
  return { scene, backdrop: space, backdropPortal: room.portal || undefined, camera, update };
}

export default { id: 'orbit', create };
