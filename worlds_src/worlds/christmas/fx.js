// Christmas: sky, mountains, the wooded valley side, and everything made of points:
// light bulbs and glows, falling snow, chimney smoke. Plus the sleigh.
import * as THREE from 'three';
import { makeRnd, hash01 } from '../../kit.js';
import { H, n2, fbm, sm, FOG_PARS, RAD, NOISE } from './shared.js';

export function buildSky(S) {
  const { U, scene } = S;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1400, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uHor: U.uHor,
        uZen: U.uZen,
        uSunDir: U.uSunDir,
        uSunCol: U.uSunCol,
        uMoonDir: U.uMoonDir,
        uMoonCol: U.uMoonCol,
        uMoonA: U.uMoonA,
        uNight: U.uNight,
        uTime: U.uTime,
        uCloud: U.uCloud,
        uCloudCol: U.uCloudCol,
        uFogCol: U.uFogCol,
        uStarDir: U.uStarDir,
        uStar: U.uStar,
      },
      vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 d; uniform vec3 uHor, uZen, uSunDir, uSunCol, uMoonDir, uMoonCol, uCloudCol, uFogCol, uStarDir; uniform float uNight, uTime, uCloud, uMoonA, uStar;
        ${NOISE}
        float fb(vec2 p){ return snV(p)*.5 + snV(p*2.03 + 7.)*.25 + snV(p*4.1 + 3.)*.125 + snV(p*8.3)*.0625; }
        void main(){
          vec3 n = normalize(d);
          float y = max(n.y, 0.);
          vec3 c = mix(uHor, uZen, pow(smoothstep(0., .7, y), .5));
          float s = max(dot(n, uSunDir), 0.);
          c += uSunCol*(pow(s, 4.)*.16 + pow(s, 40.)*.4 + pow(s, 500.)*1.6 + smoothstep(.99955, .9998, s)*6.);
          // stars
          float starK = uNight*(1. - uCloud);
          if (starK > .01) {
            vec3 p = n*170., i = floor(p), f = fract(p) - .5; float h = snH3(i);
            vec3 o = (vec3(snH3(i + 7.1), snH3(i + 13.7), snH3(i + 29.3)) - .5)*.6;
            float r = max(.085, length(fwidth(p))*.7);
            float st = smoothstep(.78, 1., h)*(.72 + .28*sin(uTime*(.6 + h*1.7) + h*60.))*(1. - smoothstep(r*.25, r, length(f - o)))*min(1., .0075/(r*r));
            c += mix(vec3(.75,.85,1.), vec3(1.,.9,.75), snH3(i + 3.3))*st*3.2*starK*smoothstep(.03, .3, n.y);
            // the bright one: four soft rays that swell when it twinkles
            vec3 sx = normalize(cross(uStarDir, vec3(0.,1.,0.))), sy = cross(sx, uStarDir);
            vec2 q = vec2(dot(n, sx), dot(n, sy));
            float core = exp(-dot(q,q)*9.e5);
            float len = .0035 + .02*uStar;
            float rays = exp(-abs(q.x)/len)*exp(-abs(q.y)*900.) + exp(-abs(q.y)/len)*exp(-abs(q.x)*900.);
            vec2 q2 = vec2(q.x + q.y, q.x - q.y)*.7071;
            rays += .45*uStar*(exp(-abs(q2.x)/(len*.6))*exp(-abs(q2.y)*1100.) + exp(-abs(q2.y)/(len*.6))*exp(-abs(q2.x)*1100.));
            c += vec3(.8,.9,1.)*(core*6. + rays*(.55 + 2.4*uStar) + exp(-dot(q,q)*2.e4)*.35*uStar)*starK*step(0., dot(n, uStarDir));
          }
          // moon: soft halo, a disc with seas; pale by day
          float m = max(dot(n, uMoonDir), 0.);
          c += uMoonCol*(pow(m, 60.)*.05 + pow(m, 900.)*.16)*(1. - .7*uCloud);
          vec3 mx = normalize(cross(uMoonDir, vec3(0.,1.,0.))), my = cross(mx, uMoonDir);
          vec2 uv = vec2(dot(n, mx), dot(n, my))/.0215;
          float disc = smoothstep(1., .94, length(uv))*step(0., dot(n, uMoonDir));
          float maria = .5 + .5*smoothstep(.3, .7, snV(uv*1.6 + vec2(3.1,7.7))*.65 + snV(uv*4.3)*.35);
          float limb = .72 + .28*sqrt(max(0., 1. - dot(uv,uv)));
          vec3 moonNight = uMoonCol*1.35*maria*limb, moonDay = c + vec3(.2,.21,.22)*maria*limb;
          c = mix(c, mix(moonDay, moonNight, uNight), disc*uMoonA);
          // high thin cloud, thickening to overcast when it snows
          vec2 cp = n.xz/(n.y + .22);
          float cl = fb(cp*1.5 + vec2(uTime*.006, uTime*.002));
          float thin = smoothstep(.55, .85, cl)*.3*smoothstep(.02, .25, n.y);
          float cover = smoothstep(.62 - uCloud*.75, .9 - uCloud*.6, cl + uCloud*.25);
          c = mix(c, uCloudCol*(.75 + .35*cl), max(thin*(1. - uNight*.75), cover*uCloud)*(1. - disc*uMoonA*(1. - uCloud)));
          c = mix(c, uFogCol, (1. - smoothstep(-.02, .09, n.y))*.85);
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

/** Alpine skyline: one horn left of the tree, lower shoulders to the right so the moon has clear sky. */
export function buildMountains(S) {
  const { scene } = S;
  const NX = 200,
    NZ = 64,
    X0 = -620,
    X1 = 620,
    Z0 = -420,
    Z1 = -900;
  const ridged = (x, z) => {
    let a = 0,
      amp = 0.5,
      f = 1;
    for (let o = 0; o < 5; o++) {
      const v = 1 - Math.abs(n2(x * f, z * f) * 2 - 1);
      a += v * v * amp;
      amp *= 0.5;
      f *= 2.07;
    }
    return a;
  };
  const peak = (x, z, px, pz, rad, hh) => {
    const d = Math.hypot(x - px, (z - pz) * 0.8) / rad;
    return hh * Math.pow(Math.max(0, 1 - d), 1.35);
  };
  const MH = (x, z) => {
    const dz = sm(Z0, Z0 - 110, z);
    const rg = ridged(x * 0.0046 + 2.2, z * 0.0046),
      fine = ridged(x * 0.017 + 7, z * 0.017 + 1);
    let h = 34 + dz * (30 + 62 * rg + 16 * fine);
    h += peak(x, z, -108, -640, 150, 172) * (0.55 + 0.6 * rg + 0.25 * fine);
    h += peak(x, z, -300, -720, 230, 110) * (0.6 + 0.6 * rg);
    h += peak(x, z, 172, -700, 150, 140) * (0.55 + 0.6 * rg + 0.25 * fine);
    h += peak(x, z, 380, -740, 220, 100) * (0.6 + 0.6 * rg);
    return Math.max(h, 30);
  };
  const g = new THREE.PlaneGeometry(1, 1, NX, NZ);
  const p = g.attributes.position;
  for (let j = 0; j <= NZ; j++)
    for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i,
        x = X0 + ((X1 - X0) * i) / NX,
        z = Z1 + ((Z0 - Z1) * j) / NZ;
      p.setXYZ(k, x, MH(x, z), z);
    }
  g.computeVertexNormals();
  const n = g.attributes.normal,
    col = new Float32Array(p.count * 3),
    c = new THREE.Color(),
    rock = new THREE.Color(0x4a4f5c),
    snow = new THREE.Color(0xe6ecf5),
    wood = new THREE.Color(0x2a3a3c);
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k),
      y = p.getY(k),
      z = p.getZ(k),
      steep = 1 - n.getY(k);
    const sn = 1 - sm(0.16, 0.36, steep + 0.2 * (fbm(x * 0.03, z * 0.03) - 0.5));
    c.copy(rock)
      .multiplyScalar(0.75 + 0.5 * n2(x * 0.05, y * 0.08))
      .lerp(snow, sn);
    c.lerp(wood, (1 - sm(70, 120, y + 30 * (fbm(x * 0.02 + 5, z * 0.02) - 0.5))) * 0.8);
    col.set([c.r, c.g, c.b], k * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));
  m.userData.noAO = true;
  m.userData.dyn = true;
  m.frustumCulled = false;
  scene.add(m);
}

/** Snowy spruce cards over the valley side and ridge. `avoid` = [x, z, radius] clearings (houses). */
export function buildForest(S, avoid) {
  const { scene, T, ctx } = S;
  const r = makeRnd(1717);
  const g = new THREE.BufferGeometry();
  {
    const v = [],
      uv = [],
      nrm = [];
    for (const a of [0, Math.PI / 2]) {
      const cx = Math.cos(a) * 0.5,
        cz = Math.sin(a) * 0.5;
      const P = [
        [-cx, 0, -cz, 0, 0],
        [cx, 0, cz, 1, 0],
        [cx, 1, cz, 1, 1],
        [-cx, 1, -cz, 0, 1],
      ];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        v.push(P[i][0], P[i][1], P[i][2]);
        uv.push(P[i][3], P[i][4]);
        nrm.push(0, 1, 0);
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  }
  const list = [];
  for (let z = -37; z > -300; z -= 2.2 + (-z - 37) * 0.012) {
    const half = 12 + -z * 0.74,
      step = 2.4 + (-z - 37) * 0.012;
    for (let x = -half; x < half; x += step) {
      const px = x + (r() - 0.5) * step * 0.9,
        pz = z + (r() - 0.5) * step * 0.9,
        dens = fbm(px * 0.03 + 11, pz * 0.03 + 3),
        keepSeed = r(),
        hh = (6.5 + r() * 6.5) * (0.8 + 0.5 * dens),
        variant = r() < 0.5 ? 0 : 1;
      // the village itself is open ground; woods close in up the slope
      const open = sm(-80, -44, pz) * (1 - sm(22, 36, Math.abs(px)));
      if (dens < 0.36 + open * 0.5) continue;
      if (Math.abs(px) < 9 && pz > -44) continue;
      let ok = true;
      for (const a of avoid) if (Math.hypot(px - a[0], pz - a[1]) < a[2]) ok = false;
      if (!ok) continue;
      list.push([px, H(px, pz) - 0.3, pz, hh, hh * (0.42 + 0.1 * r()), r() * 3, variant, keepSeed]);
    }
  }
  const keep = list.filter((_, i) => hash01(i) < Math.max(0.5, ctx.quality.instances));
  const mat = new THREE.MeshLambertMaterial({ map: T.spruce, alphaTest: 0.5, side: THREE.DoubleSide, alphaToCoverage: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aVar;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((uv.x + aVar)*.5, uv.y);');
  };
  mat.customProgramCacheKey = () => 'xspruce';
  const im = new THREE.InstancedMesh(g, mat, keep.length);
  const m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler(),
    c = new THREE.Color(),
    av = new Float32Array(keep.length);
  keep.forEach((t, i) => {
    m4.compose(new THREE.Vector3(t[0], t[1], t[2]), q.setFromEuler(e.set(0, t[5], 0)), new THREE.Vector3(t[4], t[3], t[4]));
    im.setMatrixAt(i, m4);
    const k = 0.8 + 0.35 * hash01(i + 99);
    im.setColorAt(i, c.setRGB(k, k, k));
    av[i] = t[6];
  });
  g.setAttribute('aVar', new THREE.InstancedBufferAttribute(av, 1));
  im.userData.noAO = true;
  im.userData.dyn = true;
  im.frustumCulled = false;
  im.castShadow = im.receiveShadow = false;
  scene.add(im);
}

/** Every bulb and glow in the world as one additive point cloud. */
export function buildGlows(S) {
  const { U, scene, glows } = S;
  const n = glows.length,
    pos = new Float32Array(n * 3),
    col = new Float32Array(n * 3),
    seed = new Float32Array(n * 4);
  glows.forEach((g, i) => {
    pos.set(g.p, i * 3);
    col.set(g.c, i * 3);
    seed.set([g.ph, g.seed, g.size, g.grp], i * 4);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: U.uTime,
      uPx: U.uPx,
      uEnergy: U.uEnergy,
      uPulse: U.uPulse,
      uTreeOn: U.uTreeOn,
      uLampOn: U.uLampOn,
      uHalo: U.uHalo,
      uStarAmt: U.uStarAmt,
      uFogDen: U.uFogDen,
      uRing: U.uRing,
      uChase: U.uChase,
    },
    vertexShader: `attribute vec3 aCol; attribute vec4 aSeed; uniform float uTime, uPx, uEnergy, uPulse, uTreeOn, uLampOn, uHalo, uStarAmt, uFogDen, uChase; uniform vec2 uRing;
      varying vec3 vCol; varying float vCore, vHalo;
      void main(){
        float grp = aSeed.w, sd = aSeed.y;
        float b = 1.;
        if (grp < .5) {
          // tree: a calm shimmer for talk; with music, bands of light chase up the strands
          float calm = .8 + .2*sin(uTime*(.7 + sd*1.3) + sd*40.);
          float wave = pow(.5 + .5*sin(aSeed.x*.21 - uChase), 3.);
          float wave2 = .5 + .5*sin(aSeed.x*.05 + uChase*.37 + sd*.6);
          float lively = .22 + 1.25*wave*(.6 + .4*wave2);
          b = mix(calm, lively*1.25, uEnergy)*uTreeOn;
          b += 2.2*exp(-pow((position.y - uRing.x)/.75, 2.))*uRing.y;
        } else if (grp < 1.5) {
          b = (.86 + .14*sin(uTime*(.5 + sd) + sd*30.) + uEnergy*.22*sin(uTime*2.2 + aSeed.x*.9))*uLampOn + .9*uPulse*uLampOn;
        } else if (grp < 2.5) {
          b = (.92 + .08*sin(uTime*5.3 + sd*20.)*sin(uTime*3.1 + sd*7.))*uLampOn*(1. + .5*uPulse);
        } else {
          b = uStarAmt;
        }
        vec4 mv = modelViewMatrix*vec4(position, 1.);
        float dist = -mv.z;
        float fog = exp(-uFogDen*uFogDen*dist*dist);
        float px = aSeed.z*uPx/dist;
        float sz = clamp(px, 5., 150.);
        vCol = aCol*b*fog;
        // keep the hot core a constant world size, the halo fills the sprite
        vCore = clamp(.11*aSeed.z*uPx/dist/sz, .02, .5)*(grp > 1.5 && grp < 2.5 ? 1.35 : 1.);
        vHalo = uHalo*min(1., px/sz)*(grp > 2.5 ? 1.6 : 1.)*(grp < .5 ? 1. + 1.2*uEnergy : 1.);
        gl_PointSize = sz;
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `varying vec3 vCol; varying float vCore, vHalo;
      void main(){ float d = length(gl_PointCoord - .5)*2.;
        float core = smoothstep(vCore*2.2, vCore*.5, d);
        float halo = pow(max(0., 1. - d), 3.)*vHalo;
        gl_FragColor = vec4(vCol*(core*2.4 + halo*.13), 1.); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  pts.userData.dyn = true;
  scene.add(pts);
}

/** Falling snow in a box in front of the camera. Density, fall and drift come from the weather. */
export function buildSnow(S) {
  const { U, scene, ctx } = S;
  const n = ctx.quality.count(4800);
  const r = makeRnd(999);
  const seed = new Float32Array(n * 4),
    pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) seed.set([r(), r(), r(), r()], i * 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: U.uTime,
      uPx: U.uPx,
      uSnow: U.uSnow,
      uFall: U.uFall,
      uDrift: U.uDrift,
      uFlake: U.uFlake,
      uL: U.uFlakeL,
      uLC: U.uFlakeLC,
      uFogCol: U.uFogCol,
      uFogDen: U.uFogDen,
    },
    vertexShader: `attribute vec4 aSeed; uniform float uTime, uPx, uSnow, uFall, uDrift; uniform vec3 uFlake; uniform vec4 uL[3]; uniform vec3 uLC[3]; uniform float uFogDen;
      varying vec4 vCol;
      void main(){
        vec3 box = vec3(17., 14., 27.);
        float sp = mix(.75, 1.35, aSeed.w);
        vec3 p = aSeed.xyz;
        p.y = fract(p.y - uFall*sp/box.y);
        p.x = fract(p.x + uDrift*(.7 + .6*aSeed.z)/box.x + sin(uTime*(.5 + aSeed.w) + aSeed.x*40.)*.012);
        p.z = fract(p.z + sin(uTime*(.4 + aSeed.y*.6) + aSeed.z*30.)*.008 + uDrift*.2/box.z);
        vec3 wp = vec3((p.x - .5)*box.x, p.y*box.y - .4, 2.5 - p.z*box.z);
        vec4 mv = viewMatrix*vec4(wp, 1.);
        float dist = -mv.z;
        float size = mix(.028, .07, fract(aSeed.w*7.3));
        float px = size*uPx/max(dist, .3);
        gl_PointSize = clamp(px, 2., 26.);
        float rank = fract(aSeed.x*13.37 + aSeed.y*7.77);
        float a = smoothstep(rank, rank + .08, uSnow)*min(1., px/2.)*smoothstep(.5, 1.6, dist)*mix(1., .5, smoothstep(9., 24., px));
        a *= smoothstep(0., .04, p.y)*smoothstep(1., .93, p.y);
        vec3 c = uFlake;
        for (int i = 0; i < 3; i++) { vec3 dl = uL[i].xyz - wp; c += uLC[i]*uL[i].w/(1. + dot(dl, dl)); }
        vCol = vec4(c, a*exp(-uFogDen*uFogDen*dist*dist*.4));
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `varying vec4 vCol; void main(){ float d = length(gl_PointCoord - .5)*2.; float a = smoothstep(1., .35, d)*vCol.a; if (a < .01) discard; gl_FragColor = vec4(vCol.rgb, a); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 6;
  pts.userData.dyn = true;
  scene.add(pts);
  return pts;
}

/** Chimney smoke, the stall's steaming pot and the engine's puffs: soft points that rise, lean and thin out. */
export function buildSmoke(S) {
  const { U, scene, smoke, ctx } = S;
  const r = makeRnd(321);
  const per = ctx.quality.tier === 'low' ? 14 : 26;
  const src = smoke.concat([{ p: [0, 0, 0], k: 2, s: 0.3 }]);
  const n = src.length * per,
    a = new Float32Array(n * 4),
    b = new Float32Array(n * 4),
    pos = new Float32Array(n * 3);
  src.forEach((s, i) => {
    for (let k = 0; k < per; k++) {
      const j = i * per + k;
      a.set([s.p[0], s.p[1], s.p[2], s.k], j * 4);
      b.set([(k + r()) / per, r(), s.s, r()], j * 4);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSrc', new THREE.BufferAttribute(a, 4));
  geo.setAttribute('aP', new THREE.BufferAttribute(b, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: U.uTime, uPx: U.uPx, uWind: U.uWind, uSmokeCol: U.uSmokeCol, uSmoke: U.uSmokeAmt, uTrain: U.uTrain, uTrainV: U.uTrainV, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
    vertexShader: `attribute vec4 aSrc, aP; uniform float uTime, uPx, uWind, uSmoke; uniform vec4 uTrain; uniform vec3 uTrainV; uniform float uFogDen; varying float vA; varying float vK; varying float vFog;
      void main(){
        float kind = aSrc.w, sc = aP.z;
        float life = kind > 1.5 ? 1.3 : (kind > .5 ? 2.6 : 9.);
        float age = fract(uTime/life + aP.x);
        vec3 p = aSrc.xyz;
        float amt = uSmoke;
        if (kind > 1.5) { p = uTrain.xyz + uTrainV*age*.9; amt = uTrain.w; }
        float rise = kind > .5 ? .9 : 4.6;
        p.y += age*rise*sc*(1. - .25*age);
        p.x += (uWind*age*age*3.2 + sin(age*5. + aP.y*20. + uTime*.3)*.16*age)*sc + (aP.w - .5)*.12*sc;
        p.z += cos(age*4. + aP.y*17.)*.14*age*sc + (aP.y - .5)*.12*sc;
        vec4 mv = viewMatrix*vec4(p, 1.);
        float dist = -mv.z;
        gl_PointSize = clamp((.28 + age*1.5)*sc*uPx/dist, 2., 120.);
        vA = smoothstep(0., .1, age)*pow(1. - age, 1.4)*(kind > .5 ? .42 : .34)*amt;
        vK = kind; vFog = exp(-uFogDen*uFogDen*dist*dist);
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `uniform vec3 uSmokeCol, uFogCol; varying float vA, vK, vFog; void main(){ float d = length(gl_PointCoord - .5)*2.; float a = pow(max(0., 1. - d), 1.6)*vA*vFog; if (a < .004) discard;
        vec3 c = uSmokeCol*(vK > .5 ? 1.25 : 1.); gl_FragColor = vec4(mix(uFogCol, c, vFog), a); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 4;
  pts.userData.dyn = true;
  scene.add(pts);
}

/** The sleigh: a silhouette card flown along a line that passes over the moon, with a trail of glitter. */
export function buildSleigh(S) {
  const { scene, T, U } = S;
  const DIST = 800;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.25), new THREE.MeshBasicMaterial({ map: T.sleigh, transparent: true, depthWrite: false, fog: false, color: 0x05070c, side: THREE.DoubleSide }));
  mesh.userData.noAO = true;
  mesh.userData.dyn = true;
  mesh.visible = false;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const n = 90,
    pos = new Float32Array(n * 3),
    sd = new Float32Array(n * 2);
  const r = makeRnd(55);
  for (let i = 0; i < n; i++) sd.set([i / n, r()], i * 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aS', new THREE.BufferAttribute(sd, 2));
  const tu = { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uTime: U.uTime, uPx: U.uPx, uAmt: { value: 0 } };
  const trail = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: tu,
      vertexShader: `attribute vec2 aS; uniform vec3 uA, uB, uUp; uniform float uTime, uPx, uAmt; varying float vA;
        void main(){ float f = aS.x; vec3 p = mix(uA, uB, f) + uUp*((aS.y - .5)*14. - f*f*26.);
          vA = (1. - f)*(.4 + .6*sin(uTime*(5. + aS.y*9.) + aS.y*50.))*uAmt; vA = max(vA, 0.);
          vec4 mv = viewMatrix*vec4(p, 1.); gl_PointSize = max(2., (2. + 1.6*aS.y)*uPx/900.); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - .5)*2.; gl_FragColor = vec4(vec3(1.,.82,.5)*pow(max(0., 1. - d), 2.)*vA*2.2, 1.); }`,
    }),
  );
  trail.frustumCulled = false;
  trail.userData.dyn = true;
  trail.visible = false;
  scene.add(trail);
  const dir = (az, el, out) => out.set(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), -Math.cos(az * RAD) * Math.cos(el * RAD));
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    up = new THREE.Vector3();
  const LEN = 5.0 * RAD * DIST; // the team is five degrees long
  /** s 0..1 along the flight, or negative to hide. cam = camera position. */
  return (s, cam, night) => {
    const on = s >= 0 && s <= 1;
    mesh.visible = trail.visible = on;
    if (!on) return;
    const az = 19 - 38 * s,
      el = 14.2 + 19 * s + 0.9 * Math.sin(s * 9);
    dir(az, el, a).multiplyScalar(DIST).add(cam);
    dir(az + 4.2, el - 2.1, b).multiplyScalar(DIST).add(cam);
    mesh.position.copy(a);
    mesh.lookAt(cam);
    mesh.rotateZ(-0.46 + 0.05 * Math.sin(s * 40));
    mesh.scale.set(-LEN, LEN, LEN);
    mesh.material.color.setRGB(0.012, 0.016, 0.03).lerp(new THREE.Color(0.1, 0.12, 0.17), 1 - night);
    mesh.material.opacity = sm(0, 0.06, s) * (1 - sm(0.94, 1, s));
    up.set(0, 1, 0);
    tu.uA.value.copy(a).addScaledVector(b.clone().sub(a).normalize(), LEN * 0.4);
    tu.uB.value.copy(b).addScaledVector(b.clone().sub(a).normalize(), LEN * 0.9);
    tu.uUp.value.copy(up);
    tu.uAmt.value = mesh.material.opacity * (0.35 + 0.65 * night);
  };
}
