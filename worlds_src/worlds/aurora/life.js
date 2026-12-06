// Aurora: what moves. Chimney smoke, blowing snow, ice crystals hanging in still air with the light pillars
// they make over every lamp, and the reindeer that cross the lake now and then.
import * as THREE from 'three';
import { makeRnd, Puffs, clamp, lerp, smooth, hash01 } from '../../kit.js';
import { ball, cyl, box, M } from './geo.js';
import { Bucket } from './geo.js';

export function buildLife(S, land, props) {
  const { ctx, scene, U } = S;
  const rnd = makeRnd(77001);
  const win = (x, a, b, f) => smooth(a, a + f, x) * (1 - smooth(b - f, b, x));

  // ---------------------------------------------------------------- smoke: the cabin chimney and the hut's stove pipe
  const NC = 11,
    NH = 5;
  const smoke = new Puffs(NC + NH, { color: 0x8894a4 });
  scene.add(smoke.mesh);

  // ---------------------------------------------------------------- snow in the air (one Points object)
  const n = ctx.quality.count(1500);
  const pos = new Float32Array(n * 3),
    seed = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = rnd();
    pos[i * 3 + 1] = rnd();
    pos[i * 3 + 2] = rnd();
    seed[i * 2] = rnd();
    seed[i * 2 + 1] = i < n * 0.72 ? 0 : 1; // 0: blown flake, 1: hanging ice crystal
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
  const PU = {
    uTime: U.uTime,
    uDrift: { value: 0 }, // integrated wind travel
    uBlow: U.uBlow,
    uDust: { value: 0 },
    uCol: { value: new THREE.Color() },
    uSpark: { value: new THREE.Color() },
    uPx: { value: 800 },
    uWind: U.uWind,
    uCam: { value: new THREE.Vector3() },
  };
  const points = new THREE.Points(
    pg,
    new THREE.ShaderMaterial({
      uniforms: PU,
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec2 aSeed; uniform float uTime, uDrift, uBlow, uDust, uPx; uniform vec2 uWind; uniform vec3 uCam;
        varying float vA; varying float vK;
        void main(){
          vec3 box = vec3(26., 7., 44.);
          vec3 p = position*box;
          float kind = aSeed.y;
          if (kind < .5) {
            p.xz += uWind*uDrift*(.7 + .6*aSeed.x);
            p.y = position.y*position.y*box.y + .25*sin(uDrift*.6 + aSeed.x*40.);
            p.x += .35*sin(uDrift*.9 + aSeed.x*17.);
          } else {
            p.y += -uTime*.06*(.5 + aSeed.x) + .15*sin(uTime*.3 + aSeed.x*30.);
            p.x += .2*sin(uTime*.21 + aSeed.x*50.);
          }
          p = mod(p - vec3(uCam.x, 0., uCam.z) + box*vec3(.5, 0., .78), box) - box*vec3(.5, 0., .78) + vec3(uCam.x, 0., uCam.z);
          if (kind > .5) p.y = mod(p.y, box.y);
          vec4 mv = viewMatrix*vec4(p, 1.);
          float d = -mv.z;
          float tw = pow(.5 + .5*sin(uTime*(1.5 + 3.*aSeed.x) + aSeed.x*90.), 6.);
          vA = kind < .5 ? uBlow*(.5 + .5*aSeed.x) : uDust*tw;
          vA *= smoothstep(.6, 2.5, d)*(1. - smoothstep(30., 42., d));
          vK = kind;
          gl_PointSize = clamp((kind < .5 ? .045 : .03)*uPx/max(d, .5), 1., 9.);
          gl_Position = projectionMatrix*mv;
          if (vA < .004) gl_Position = vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: `uniform vec3 uCol, uSpark; varying float vA; varying float vK;
        void main(){ vec2 q = gl_PointCoord - .5; float r = 1. - smoothstep(.1, .5, length(q)); gl_FragColor = vec4(mix(uCol, uSpark, vK), vA*r); }`,
    }),
  );
  points.frustumCulled = false;
  points.userData.dyn = true;
  scene.add(points);

  // ---------------------------------------------------------------- light pillars over the lamps (ice crystals in still air)
  const pil = [];
  const addPillar = (p, w, h, k) => pil.push({ p, w, h, k });
  addPillar(props.lights.porch, 0.4, 9, 1);
  addPillar(props.lights.dock, 0.3, 7, 0.8);
  addPillar(props.lights.hut, 0.3, 6, 0.8);
  addPillar(props.lights.gable, 0.5, 6, 0.5);
  const pp = [],
    pu = [],
    pk = [],
    pi = [];
  pil.forEach(({ p, w, h, k }, i) => {
    pp.push(p.x - w, p.y, p.z, p.x + w, p.y, p.z, p.x + w, p.y + h, p.z, p.x - w, p.y + h, p.z);
    pu.push(-1, 0, 1, 0, 1, 1, -1, 1);
    pk.push(k, k, k, k);
    pi.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const plg = new THREE.BufferGeometry();
  plg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
  plg.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2));
  plg.setAttribute('aK', new THREE.Float32BufferAttribute(pk, 1));
  plg.setIndex(pi);
  const pillarU = { uI: { value: 0 }, uTime: U.uTime };
  const pillars = new THREE.Mesh(
    plg,
    new THREE.ShaderMaterial({
      uniforms: pillarU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `attribute float aK; varying vec2 vUv; varying float vK; void main(){ vUv = uv; vK = aK; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }`,
      fragmentShader: `uniform float uI, uTime; varying vec2 vUv; varying float vK;
        void main(){ float a = exp(-vUv.x*vUv.x*5.)*pow(1. - vUv.y, 1.6)*smoothstep(0., .04, vUv.y);
          a *= .8 + .2*sin(vUv.y*40. - uTime*.7)*sin(vUv.y*17. + uTime*.4);
          gl_FragColor = vec4(vec3(1.6, .95, .42)*a*uI*vK, 1.); }`,
    }),
  );
  pillars.userData.noAO = true;
  pillars.userData.dyn = true;
  pillars.frustumCulled = false;
  pillars.layers.enable(1);
  scene.add(pillars);

  // ---------------------------------------------------------------- reindeer
  const NR = 8;
  const B = new Bucket();
  const FUR = 0x4a3b2e,
    PALE = 0xb9ad9a,
    DARK = 0x2a211a;
  // facing +x; the legs carry a swing phase in the alpha of nothing: we mark them through a second attribute below
  const legs = [];
  const mark = (geo, phase) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const a = new Float32Array(g.attributes.position.count).fill(phase);
    g.setAttribute('aLeg', new THREE.BufferAttribute(a, 1));
    legs.push(a.length);
    return g;
  };
  const parts = [];
  const add = (geo, m, col, phase = 0) => {
    const g = mark(geo, phase);
    g.applyMatrix4(m);
    const c = new THREE.Color(col),
      n2 = g.attributes.position.count,
      ca = new Float32Array(n2 * 3);
    for (let i = 0; i < n2; i++) ((ca[i * 3] = c.r), (ca[i * 3 + 1] = c.g), (ca[i * 3 + 2] = c.b));
    g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  add(ball(0.5, 9, 6), M(0, 1.02, 0, 0, 0, 0, 1.25, 0.62, 0.52), FUR);
  add(ball(0.5, 7, 5), M(0.5, 1.08, 0, 0, 0, 0, 0.5, 0.56, 0.44), PALE); // pale chest and mane
  add(cyl(0.11, 0.15, 0.55, 6), M(0.72, 1.3, 0, 0, 0, -0.75), PALE);
  add(ball(0.5, 7, 5), M(0.98, 1.52, 0, 0, 0, -0.35, 0.42, 0.24, 0.22), FUR); // head
  add(ball(0.5, 5, 4), M(1.17, 1.46, 0, 0, 0, 0, 0.12, 0.12, 0.14), DARK); // muzzle
  add(ball(0.5, 5, 4), M(-0.62, 1.12, 0, 0, 0, 0, 0.16, 0.2, 0.16), PALE); // tail
  [-1, 1].forEach((s) => {
    // antlers: a beam sweeping back and up, three tines
    add(cyl(0.012, 0.022, 0.62, 4), M(0.82, 1.9, s * 0.13, s * 0.35, 0, 0.35), PALE);
    add(cyl(0.01, 0.014, 0.3, 4), M(0.74, 2.26, s * 0.27, s * 0.2, 0, -0.5), PALE);
    add(cyl(0.008, 0.012, 0.24, 4), M(0.98, 1.84, s * 0.1, s * 0.1, 0, -1.0), PALE);
    add(cyl(0.008, 0.012, 0.22, 4), M(0.66, 2.1, s * 0.22, s * 0.5, 0, 0.9), PALE);
    add(ball(0.5, 4, 3), M(0.9, 1.62, s * 0.11, 0, 0, 0, 0.06, 0.12, 0.05), FUR); // ears
    // legs: front pair and hind pair swing in opposition
    add(box(0.085, 0.84, 0.085), M(0.4, 0.44, s * 0.13), DARK, s);
    add(box(0.085, 0.84, 0.085), M(-0.42, 0.44, s * 0.13), DARK, -s);
  });
  const rg = BufferGeometryUtilsMerge(parts);
  const rmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const RU = { uWalk: { value: 0 } };
  rmat.onBeforeCompile = (sh) => {
    sh.uniforms.uWalk = RU.uWalk;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLeg; uniform float uWalk;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (aLeg != 0.) { float ph = uWalk + instanceMatrix[3].x*1.7 + instanceMatrix[3].z*2.3; float a = aLeg*.42*sin(ph);
          float dy = transformed.y - .86; float dx = transformed.x; float px = (aLeg*sign(transformed.x) > 0. ? 1. : 1.)*0.;
          float cx = transformed.x > 0. ? .4 : -.42;
          vec2 r = vec2(transformed.x - cx, dy); float c = cos(a), s = sin(a);
          transformed.x = cx + r.x*c - r.y*s; transformed.y = .86 + r.x*s + r.y*c; }`,
      );
  };
  rmat.customProgramCacheKey = () => 'aurora-deer';
  const herd = new THREE.InstancedMesh(rg, rmat, NR);
  herd.userData.dyn = true;
  herd.userData.noAO = true;
  herd.frustumCulled = false;
  herd.layers.enable(1);
  herd.visible = false;
  scene.add(herd);
  const deer = [];
  for (let i = 0; i < NR; i++) deer.push({ back: i * 2.6 + rnd() * 1.4, side: (rnd() - 0.5) * 5, sc: i === 2 || i === 5 ? 0.62 : 0.88 + rnd() * 0.22, ph: rnd() * 6 });
  const m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler(),
    v = new THREE.Vector3(),
    sc = new THREE.Vector3();
  // the path: in from the far left, across in front of the islet, out behind the cabin's point
  const path = new THREE.CatmullRomCurve3([new THREE.Vector3(-64, 0, -60), new THREE.Vector3(-30, 0, -42), new THREE.Vector3(-12, 0, -35), new THREE.Vector3(1, 0, -38), new THREE.Vector3(14, 0, -52), new THREE.Vector3(50, 0, -80)]);
  const pathLen = path.getLength();
  const WALK = 1.25; // m/s
  const eventLen = (pathLen + 26) / WALK;

  let drift = null;
  const tmp = new THREE.Color();
  function update(t, dt, env, s) {
    // --- smoke leans with the wind, and lies flat when it blows
    const wind = 0.35 + 1.6 * s.blow,
      wx = U.uWind.value.x,
      wz = U.uWind.value.y;
    for (let i = 0; i < NC + NH; i++) {
      const hutP = i >= NC,
        o = hutP ? props.lights.pipe : props.lights.chimney,
        nn = hutP ? NH : NC,
        k = hutP ? i - NC : i,
        life = hutP ? 5 : 9,
        a = (t / life + k / nn) % 1,
        rise = (hutP ? 1.6 : 3.4) * (1 - Math.exp(-a * 2.2)) / (1 + 0.8 * s.blow),
        out = wind * life * a * a * (hutP ? 0.5 : 0.7),
        wob = 0.25 * a * Math.sin(k * 2.4 + a * 5 + t * 0.2);
      smoke.set(i, o.x + wx * out + wob, o.y + rise, o.z + wz * out + wob * 0.5, (hutP ? 0.22 : 0.4) + a * (hutP ? 1.2 : 2.6), Math.sin(Math.PI * Math.min(1, a * 1.15)) ** 0.8 * (1 - a) * (hutP ? 0.3 : 0.42));
    }
    addC(tmp.copy(s.hemi).multiplyScalar(0.55), s.key, s.keyI * 0.1);
    tmp.r += 0.05 * s.night;
    tmp.g += 0.035 * s.night;
    smoke.mesh.material.uniforms.uColor.value.copy(tmp);

    // --- snow in the air
    if (drift === null) drift = t * 2;
    drift += dt * (1.5 + 9 * s.blow);
    PU.uDrift.value = drift;
    PU.uDust.value = s.dust * (0.5 + 0.5 * s.night) + 0.12 * s.night * (1 - s.blow);
    addC(PU.uCol.value.copy(s.hemi).multiplyScalar(1.1), s.key, s.keyI * 0.3);
    addC(PU.uSpark.value.copy(s.hemi).multiplyScalar(3), s.key, s.keyI * 1.2);
    points.visible = s.blow > 0.01 || PU.uDust.value > 0.01;
    pillarU.uI.value = s.dust * (1 - smooth(-3.5, 2.5, s.el)) * 0.2;
    pillars.visible = pillarU.uI.value > 0.003;

    // --- the herd: once every 210 s
    let et = (t % 210) - 96;
    if (s.ev === 'deer') et = 52 + (t % 30);
    const on = et > 0 && et < eventLen;
    herd.visible = on;
    if (on) {
      RU.uWalk.value = t * 4.6;
      for (let i = 0; i < NR; i++) {
        const d = deer[i],
          dist = et * WALK - d.back,
          u = clamp(dist / pathLen, 0, 1);
        path.getPointAt(u, v);
        const tn = path.getTangentAt(u);
        v.x += -tn.z * d.side;
        v.z += tn.x * d.side;
        if (dist < 0 || dist > pathLen) v.y = -50;
        e.set(0, Math.atan2(-tn.z, tn.x), 0);
        m4.compose(v, q.setFromEuler(e), sc.setScalar(d.sc));
        herd.setMatrixAt(i, m4);
      }
      herd.instanceMatrix.needsUpdate = true;
    }
  }
  return {
    update,
    setView(camera, pxScale) {
      PU.uCam.value.copy(camera.position);
      PU.uPx.value = pxScale;
    },
  };
}

const addC = (c, o, k) => {
  c.r += o.r * k;
  c.g += o.g * k;
  c.b += o.b * k;
  return c;
};

function BufferGeometryUtilsMerge(parts) {
  // tiny merge for same-layout non-indexed geometries (position, normal, color, aLeg)
  const names = ['position', 'normal', 'color', 'aLeg'];
  const g = new THREE.BufferGeometry();
  for (const nm of names) {
    const size = parts[0].attributes[nm].itemSize;
    const total = parts.reduce((s, p) => s + p.attributes[nm].array.length, 0);
    const a = new Float32Array(total);
    let o = 0;
    for (const p of parts) {
      a.set(p.attributes[nm].array, o);
      o += p.attributes[nm].array.length;
    }
    g.setAttribute(nm, new THREE.BufferAttribute(a, size));
  }
  parts.forEach((p) => p.dispose());
  return g;
}
