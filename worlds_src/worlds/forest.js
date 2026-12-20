// Forest: an old-growth clearing beside a mossy stream, with somebody's small camp in it.
// Real clock: sun shafts, pollen and butterflies by day; moon, fireflies, an owl and glowing mushrooms at night.
import * as THREE from 'three';
import { mergeStatic, clamp, lerp, smooth, ramp } from '../kit.js';
import { makeTextures, GOBO_SIZE } from './forest/shared.js';
import { buildFlora } from './forest/flora.js';
import { buildCamp } from './forest/camp.js';
import { buildLife } from './forest/life.js';

const RAD = Math.PI / 180;
const HAZE = [
  [0, '#1d2f4a'],
  [4.5, '#1d2f4a'],
  [5.7, '#8f869c'],
  [7.0, '#eccf9c'],
  [9.5, '#b3c894'],
  [14.5, '#abc394'],
  [17.0, '#e6c88e'],
  [18.4, '#d39a82'],
  [19.6, '#4a4a6e'],
  [21.0, '#1d2f4a'],
  [24, '#1d2f4a'],
];
const TOP = [
  [0, '#0c1a36'],
  [4.8, '#0c1a36'],
  [6.2, '#7f9cc6'],
  [9, '#a9cdea'],
  [15, '#a9cdea'],
  [18, '#9a8fc0'],
  [19.8, '#1b2450'],
  [21.2, '#0c1a36'],
  [24, '#0c1a36'],
];

function create(ctx) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, ctx.size.aspect, 0.1, 700);
  const ENV = ctx.env;
  const P = ctx.params;
  const CAM = new THREE.Vector3(-0.32, 1.52, 10);
  const T = makeTextures();
  const V3 = () => ({ value: new THREE.Vector3() });
  const C3 = () => ({ value: new THREE.Color() });
  const F = (v = 0) => ({ value: v });
  const U = {
    uTime: F(),
    uPulse: F(),
    uGust: F(),
    uGobo: { value: T.gobo },
    uGoboU: V3(),
    uGoboV: V3(),
    uGoboAmt: F(1),
    uWet: F(),
    uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
    uKeyCol: C3(),
    uRain: F(),
    uMist: F(),
    uFogCol: C3(),
    uFogDen: F(0.02),
    uHaze: C3(),
    uAmb: C3(),
    uEnergy: F(),
    uPx: F(800),
    uTile: { value: new THREE.Vector2() },
    uBeam: F(),
    uFly: F(),
    uBfly: F(),
    uShroom: F(),
    uLeafT: F(-1),
    uSmoke: F(),
    uSteam: F(),
    uEmber: F(),
  };
  const S = { ctx, scene, U, T, CAM };
  scene.fog = new THREE.FogExp2(0x8899aa, 0.02);

  // ---- sky: haze that the far trunks dissolve into, a hazy sun, a big moon and a few stars up high
  const skyU = {
    uHaze: U.uHaze,
    uTop: C3(),
    uSunDir: V3(),
    uSunCol: C3(),
    uMoonDir: { value: new THREE.Vector3(0.027, 0.454, -0.891).normalize() },
    uMoonCol: C3(),
    uNight: F(),
    uTime: U.uTime,
    uMist: U.uMist,
  };
  {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(500, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: skyU,
        vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `varying vec3 d; uniform vec3 uHaze, uTop, uSunDir, uSunCol, uMoonDir, uMoonCol; uniform float uNight, uTime, uMist;
          float h31(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
          float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
          void main(){
            vec3 n = normalize(d);
            vec3 c = mix(uHaze, uTop, smoothstep(.2, .8, n.y)*(1. - uMist*.6));
            float s = max(dot(n,uSunDir),0.);
            c += uSunCol*(pow(s,6.)*.28 + pow(s,40.)*.5 + pow(s,400.)*1.6 + smoothstep(.99955,.9998,s)*5.);
            float m = max(dot(n,uMoonDir),0.);
            // Broad blue scattering around a pale inner corona in the canopy opening.
            c += uMoonCol*(vec3(.38,.92,1.3)*pow(m,42.)*.34 + pow(m,240.)*.48 + pow(m,1300.)*.85);
            vec3 mx = normalize(cross(uMoonDir, vec3(0.,1.,0.))), my = cross(mx, uMoonDir);
            vec2 uv = vec2(dot(n,mx), dot(n,my))/.033;
            float disc = (1. - smoothstep(.95, 1., length(uv)))*step(0., dot(n,uMoonDir));
            float maria = .72 + .28*smoothstep(.3,.7, vn(uv*1.7 + vec2(3.1,7.7))*.65 + vn(uv*4.1)*.35);
            c = mix(c, uMoonCol*5.5*maria*(.75 + .25*sqrt(max(0.,1. - dot(uv,uv)))), disc*uNight);
            if (uNight > .01) {
              vec3 p = n*150., i = floor(p), f = fract(p) - .5; float h = h31(i);
              vec3 o = (vec3(h31(i+7.1), h31(i+13.7), h31(i+29.3)) - .5)*.6;
              float r = max(.09, length(fwidth(p))*.75);
              float st = smoothstep(.72,1.,h)*(.7 + .3*sin(uTime*(.5 + h*1.6) + h*60.))*(1. - smoothstep(r*.25, r, length(f - o)))*min(1., .008/(r*r));
              c += vec3(.8,.9,1.)*st*3.*uNight*smoothstep(.22,.5,n.y)*(1. - disc);
            }
            gl_FragColor = vec4(c, 1.);
          }`,
      }),
    );
    sky.userData.noAO = true;
    sky.userData.dyn = true;
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);
  }

  // ---- lights: one key (sun, or the moon once the sun is gone) and the bounce under the canopy
  const key = new THREE.DirectionalLight(0xffffff, 1);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(ctx.quality.shadowSize(2048));
  key.shadow.autoUpdate = false;
  Object.assign(key.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 5, far: 150 });
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.07;
  key.target.position.set(0.5, 0, -6);
  scene.add(key, key.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  scene.add(hemi);

  const flora = buildFlora(S);
  const camp = buildCamp(S);
  const life = buildLife(S, flora, camp);
  mergeStatic(scene);
  mergeStatic(camp.lantern);
  // The key light's shadow map is only redrawn when the sun or moon has moved, so nothing that moves may
  // cast into it (its shadow would stay behind): the swinging lantern and the washing on the line.
  camp.lantern.traverse((o) => (o.castShadow = false));
  camp.laundry.forEach((m) => (m.castShadow = false));

  ctx.post.ao.radius = 0.5;
  ctx.post.ao.intensity = 1.0;

  // ---- per-frame state
  const sunDir = new THREE.Vector3(),
    keyDir = new THREE.Vector3(),
    shadowDir = new THREE.Vector3(0, -1, 0),
    tmpC = new THREE.Color(),
    tmpC2 = new THREE.Color(),
    look = new THREE.Vector3(),
    mid = new THREE.Vector3(0.5, 3, -6);
  const WARM = new THREE.Color(1.0, 0.5, 0.2),
    WHITE = new THREE.Color(1.0, 0.93, 0.8),
    MOON = new THREE.Color(0.5, 0.66, 1.0),
    LEAFY = new THREE.Color(0.42, 0.62, 0.3),
    NIGHTSKY = new THREE.Color(0.16, 0.27, 0.6);
  const force = P.get('wx'),
    forceEv = P.get('ev');
  const win = (x, a, b, f) => smooth(a, a + f, x) * (1 - smooth(b - f, b, x));

  function update(t, dt, env) {
    const h = env.hour;
    U.uTime.value = t;
    U.uPulse.value = env.pulse;
    // the engine's liveliness runs 0.42 (idle) .. 0.55 (talk) .. 1 (music): stretch it so talk is calm and music is full
    const energy = (U.uEnergy.value = env.energy !== undefined ? clamp((env.energy - 0.5) / 0.5) : env.music ? 1 : 0);

    // --- weather: mist rolls in, later a light rain, on a five minute cycle
    const wt = t % 300;
    let mistEv = win(wt, 60, 150, 22),
      rain = win(wt, 195, 270, 16),
      wet = win(wt, 200, 296, 14);
    if (force === 'mist') ((mistEv = 1), (rain = wet = 0));
    else if (force === 'rain') ((rain = wet = 1), (mistEv = 0));
    else if (force === 'clear') mistEv = rain = wet = 0;
    U.uRain.value = rain;
    U.uWet.value = wet;
    life.rain.visible = rain > 0.01;

    // --- sun and moon
    const el = 56 * Math.sin((Math.PI * (h - 5.6)) / 12.8); // degrees above the horizon
    const az = lerp(0.3, 1.12, clamp((h - 5.6) / 12.8)); // always off to the right, so shafts slant across the view
    const day = smooth(-3, 9, el),
      night = 1 - smooth(-9, -1, el);
    const sunK = smooth(0.5, 13, el),
      moonK = night;
    const e1 = Math.max(el, 2.5) * RAD;
    sunDir.set(Math.sin(az) * Math.cos(e1), Math.sin(e1), -Math.cos(az) * Math.cos(e1));
    const useSun = el > 0.5;
    if (useSun) {
      const e2 = Math.max(el, 16) * RAD;
      keyDir.set(Math.sin(az) * Math.cos(e2), Math.sin(e2), -Math.cos(az) * Math.cos(e2));
    } else keyDir.copy(skyU.uMoonDir.value);
    const overcast = 1 - 0.82 * rain - 0.25 * mistEv;
    const keyI = (useSun ? sunK * 7 : moonK * 1.7) * overcast;
    tmpC.copy(WARM).lerp(WHITE, smooth(4, 34, el));
    if (!useSun) tmpC.copy(MOON);
    key.color.copy(tmpC);
    key.intensity = keyI;
    key.position.copy(key.target.position).addScaledVector(keyDir, 70);
    if (keyDir.angleTo(shadowDir) > 0.004) {
      shadowDir.copy(keyDir);
      key.shadow.needsUpdate = true;
    }
    U.uKeyDir.value.copy(keyDir);
    U.uKeyCol.value.copy(tmpC).multiplyScalar(keyI * 0.32);
    // gobo frame: two axes square to the light
    const gu = U.uGoboU.value.set(1, 0, 0).addScaledVector(keyDir, -keyDir.x).normalize();
    const gv = U.uGoboV.value.crossVectors(keyDir, gu).normalize();
    U.uTile.value.set(Math.floor(mid.dot(gu) / GOBO_SIZE), Math.floor(mid.dot(gv) / GOBO_SIZE));
    U.uGoboAmt.value = 1 - 0.45 * rain;
    if (P.get('gobo') === '0') U.uGoboAmt.value = 0;
    if (P.get('shadow') === '0') key.castShadow = false;

    // --- haze, fog, sky
    const dawnMist = win(h, 4.6, 9.2, 2.2) * 0.55 + night * 0.22;
    const mist = (U.uMist.value = clamp(mistEv + dawnMist * (1 - mistEv)));
    ramp(HAZE, h, U.uHaze.value);
    U.uHaze.value.multiplyScalar(1 - 0.25 * rain - 0.14 * mistEv);
    U.uFogCol.value.copy(U.uHaze.value);
    scene.fog.color.copy(U.uHaze.value);
    U.uFogDen.value = scene.fog.density = 0.02 + 0.006 * night + 0.012 * mist + 0.006 * rain;
    ramp(TOP, h, skyU.uTop.value);
    skyU.uSunDir.value.copy(sunDir);
    skyU.uSunCol.value
      .copy(WARM)
      .lerp(WHITE, smooth(2, 30, el))
      .multiplyScalar(smooth(-4, 6, el) * (1.5 - 0.6 * smooth(10, 40, el)) * overcast);
    skyU.uMoonCol.value.copy(MOON).multiplyScalar(night);
    skyU.uNight.value = night;

    // --- bounce light
    tmpC2
      .copy(U.uHaze.value)
      .lerp(LEAFY, 0.25 * day)
      .lerp(NIGHTSKY, night * 0.85);
    hemi.color.copy(tmpC2);
    hemi.groundColor.setRGB(0.1, 0.085, 0.05).lerp(tmpC2, 0.25);
    hemi.intensity = lerp(1.15, 0.55, day) + 0.35 * night + 0.2 * rain * day;
    U.uAmb.value.copy(tmpC2).multiplyScalar(hemi.intensity * 0.36);
    U.uBeam.value = (useSun ? sunK * 0.95 : moonK * 1.6) * overcast * (0.75 + 0.9 * mist) * (0.82 + 0.3 * env.pulse + 0.5 * energy);

    if (P.get('beam')) U.uBeam.value *= Number(P.get('beam'));
    // --- practical lights and the little glows: lantern, embers, tent, radio dial, mushrooms
    const lamp = 1 - smooth(-2, 12, el); // comes on as the sun gets low
    const breathe = 1 + (0.05 + 0.07 * energy) * Math.sin(t * 2.1) + 0.03 * Math.sin(t * 7.3) + 0.5 * env.pulse;
    camp.lanLight.intensity = lamp * 4.6 * breathe;
    camp.flameMat.color.setRGB(1, 0.55, 0.16).multiplyScalar(0.25 + lamp * 4.2 * breathe);
    camp.lanGlow.opacity = lamp * 0.36 * breathe;
    camp.lantern.rotation.z = 0.035 * Math.sin(t * 0.9) + 0.05 * env.pulse * Math.sin(t * 5);
    const ember = (0.12 + 0.88 * lamp) * (0.8 + 0.2 * Math.sin(t * 1.3) * Math.sin(t * 0.7 + 1));
    camp.emberMat.color.setRGB(1, 0.3, 0.05).multiplyScalar(ember * 2.6);
    camp.fireLight.intensity = ember * lamp * 3.1;
    U.uEmber.value = ember;
    U.uSmoke.value = 0.35 + 0.5 * lamp;
    U.uSteam.value = 0.3 + 0.6 * win(h, 4.5, 10, 2) + 0.5 * lamp;
    camp.tentMat.emissive.setRGB(1, 0.38, 0.075).multiplyScalar(lamp * (0.64 + 0.22 * ember));
    camp.dialMat.color.setRGB(1, 0.82, 0.5).multiplyScalar(lerp(0.5, 2.4, lamp) * (1 + (0.1 + 0.25 * energy) * Math.sin(t * 3.1)) + 1.5 * env.pulse);
    const glow = smooth(0.25, 0.9, night);
    U.uShroom.value = glow;
    flora.shroomCap.emissive.setRGB(0.05, 0.9, 0.6).multiplyScalar(glow * (0.55 + 0.25 * energy + 0.5 * env.pulse));
    flora.shroomStem.emissive.setRGB(0.03, 0.4, 0.3).multiplyScalar(glow * 0.3);
    U.uFly.value = smooth(0.15, 0.85, night) * (1 - 0.7 * rain);
    U.uBfly.value = smooth(8, 22, el) * (1 - rain);
    key.color.lerp(WARM, 0.1 * energy * day); // music warms the light a touch
    camp.laundry.forEach((m, i) => (m.rotation.x = 0.08 * Math.sin(t * 1.1 + i * 2) + 0.1 * U.uGust.value));

    // --- wind: a slow breath, a little livelier with music, one clear gust on the handover
    U.uGust.value = 0.12 + 0.1 * energy + 0.25 * rain + 0.9 * env.pulse * (2 - env.pulse) * 0.6;

    // --- the owl: asleep by day, eyes open at night, a slow look around now and then
    const awake = smooth(0.3, 0.8, night);
    const lk = (t * 0.08) % 1;
    life.owlHead.rotation.y = awake * (0.9 * Math.sin(Math.floor(t * 0.08) * 2.4) * (smooth(0, 0.08, lk) - smooth(0.6, 0.72, lk)) + 0.5 * env.pulse);
    life.owlHead.rotation.x = (1 - awake) * 0.35;
    const blink = 1 - win((t + 1.3) % 6.5, 0, 0.3, 0.12);
    life.owlEyes.forEach((e) => e.scale.set(1, Math.max(0.06, awake * blink), 1));
    life.owlEyeMat.color.setRGB(1, 0.62, 0.08).multiplyScalar(0.25 + 1.6 * awake);

    // --- rare events: falling leaves, and a stag crossing far back
    const et = t % 200;
    let leafT = et - 40,
      deerT = et - 125;
    if (forceEv === 'leaves') leafT = 4 + (t % 12);
    if (forceEv === 'deer') deerT = 13 + (t % 6);
    const leafOn = leafT > 0 && leafT < 24;
    life.leaves.visible = leafOn;
    U.uLeafT.value = leafOn ? leafT : -1;
    if (leafOn) U.uGust.value += 0.35 * win(leafT, 0, 14, 4);
    life.poseDeer(deerT);

    // --- camera: one slow lap of a small loop on the bank, 80 s, no cuts
    const w = (Math.PI * 2 * t) / 80;
    camera.position.set(CAM.x + 0.3 * Math.sin(w) + env.drift * 0.2, CAM.y + 0.07 * Math.sin(2 * w + 1), CAM.z - 0.6 + 0.65 * Math.cos(w));
    look.set(0.45 + 0.28 * Math.sin(w + 0.9), 2.3 + 0.2 * Math.sin(2 * w + 0.4), -4);
    camera.lookAt(look);
    camera.rotation.z += -env.drift * 0.015;
    U.uPx.value = (ctx.size.h * ctx.renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * RAD) / 2));

    ctx.post.exposure = lerp(1.0, 1.55, night) * (1 - 0.12 * rain);
    ctx.post.bloom.strength = 0.24 + 0.16 * night;
  }

  update(0, 0, ENV);
  return { scene, camera, update };
}

export default { id: 'forest', create };
