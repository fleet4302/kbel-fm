// Coast: what grows, flies, drifts and passes. Turf and thrift on the lookout, gulls, the fog bank, fire smoke,
// things people left on the beach, and the two rare visitors: a whale blowing in the cove and a ketch going by.
import * as THREE from 'three';
import { Boxes, makeRnd, hash01, softDot, windPatch, tex, smooth, clamp } from '../../kit.js';
import { H, GLSL_SKY, FIRE, CAMP, n2 } from './shared.js';
import { GROUND_RECT } from './land.js';

export function buildLife(S, land, camp) {
  const { scene, ctx, U } = S;
  const Q = ctx.quality;
  const { PAL, GLOSS, pal, add, tube } = camp.kit;
  const out = {};
  const fx = (o) => {
    o.frustumCulled = false;
    o.userData.noAO = true;
    o.userData.dyn = true;
    scene.add(o);
    return o;
  };

  // ------------------------------------------------------------------ turf: tussocks of blades, sea thrift in cushions
  {
    const r = makeRnd(2024);
    const BL = 13;
    const pos = [],
      nor = [],
      col = [],
      idx = [];
    for (let b = 0; b < BL; b++) {
      const a = (b / BL) * 6.283 + r() * 0.9,
        lean = 0.15 + r() * 0.75,
        hgt = 0.55 + r() * 0.65,
        w = 0.022 + r() * 0.014,
        tw = a + 1.57 + (r() - 0.5) * 1.6,
        r0 = r() * 0.09;
      const base = pos.length / 3;
      for (let s = 0; s <= 3; s++) {
        const k = s / 3,
          out2 = lean * k * k * 0.8,
          y = hgt * (k - 0.22 * k * k * lean),
          ww = w * (1 - k * 0.9);
        const cx = Math.cos(a) * (r0 + out2),
          cz = Math.sin(a) * (r0 + out2);
        pos.push(cx - Math.cos(tw) * ww, y, cz - Math.sin(tw) * ww, cx + Math.cos(tw) * ww, y, cz + Math.sin(tw) * ww);
        const nx = Math.cos(a) * 0.3,
          nz = Math.sin(a) * 0.3;
        nor.push(nx, 0.95, nz, nx, 0.95, nz);
        const c = 0.62 + 0.38 * k;
        col.push(c, c, c, c, c, c);
        if (s < 3) idx.push(base + s * 2, base + s * 2 + 1, base + s * 2 + 2, base + s * 2 + 1, base + s * 2 + 3, base + s * 2 + 2);
      }
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    tg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    tg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    tg.setIndex(idx);
    const gm = windPatch(new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, vertexColors: true }), { uTime: U.uTime, uPulse: U.uWind }, 0.05, true);
    {
      // blades are lit as part of the turf whichever side faces the camera
      const wind = gm.onBeforeCompile;
      gm.onBeforeCompile = (sh, rr) => {
        wind(sh, rr);
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
      };
      gm.customProgramCacheKey = () => 'coast-grass';
    }
    const tufts = new Boxes(gm, tg);
    const heads = new Boxes(new THREE.MeshStandardMaterial({ roughness: 0.9 }), new THREE.IcosahedronGeometry(1, 0));
    // where the ground is worn bare there is no grass: read the same mask the ground shader uses
    const g2 = land.groundCanvas.getContext('2d').getImageData(0, 0, 512, 512).data;
    const bare = (x, z) => {
      const u = Math.floor(((x - GROUND_RECT.x0) / GROUND_RECT.size) * 512),
        v = Math.floor(((z - GROUND_RECT.z0) / GROUND_RECT.size) * 512);
      if (u < 0 || v < 0 || u > 511 || v > 511) return 0;
      const k = (v * 512 + u) * 4;
      return Math.max(g2[k], g2[k + 1] * 0.8, g2[k + 2]) / 255;
    };
    const c = new THREE.Color();
    const N = 2300;
    const KEEP_OUT = [
      [CAMP.x + 0.3, CAMP.z + 3.4, 1.15],
      [FIRE.x, FIRE.z, 1.0],
      [FIRE.x - 1.75, FIRE.z + 1.75, 0.6],
      [FIRE.x + 0.75, FIRE.z + 2.3, 0.6],
      [FIRE.x - 0.55, FIRE.z + 2.85, 0.6],
      [FIRE.x - 2.9, FIRE.z + 2.6, 0.55],
    ];
    for (let i = 0; i < N; i++) {
      // denser close to the camera where a tuft is many pixels tall
      const z = -1.6 - Math.pow(r(), 1.15) * 16.5,
        x = -5 + r() * 14.5;
      const y = H(x, z),
        b = bare(x, z);
      const sel = r(),
        gold = r() < 0.05 + 0.22 * n2(x * 0.4, z * 0.4),
        sc = 0.26 + r() * 0.3 + (gold ? 0.22 : 0);
      if (y < 29.2 || sel < b * 1.5) continue;
      // keep clear of the van and the fire
      if (Math.abs(x - (CAMP.x - 2.4)) < 2.5 && Math.abs(z - (CAMP.z - 1.2) - (x - (CAMP.x - 2.4)) * 0.45) < 1.25) continue;
      if (KEEP_OUT.some((q) => Math.hypot(x - q[0], z - q[1]) < q[2])) continue;
      const patch = n2(x * 0.7 + 3, z * 0.7);
      if (gold) c.setRGB(0.4 + r() * 0.12, 0.33 + r() * 0.08, 0.13 + r() * 0.05);
      else c.setRGB(0.09 + 0.1 * patch + r() * 0.04, 0.19 + 0.11 * patch + r() * 0.05, 0.045 + r() * 0.03);
      tufts.add(x, y - 0.02, z, sc * (0.8 + r() * 0.5), sc * (gold ? 1.5 : 1), sc * (0.8 + r() * 0.5), r() * 6.283, c.clone());
    }
    // thrift: a low dark cushion with a haze of pink heads over it; a few white and yellow daisies between
    for (let i = 0; i < 46; i++) {
      const z = -1.8 - Math.pow(r(), 1.2) * 14,
        x = -4.5 + r() * 13;
      if (H(x, z) < 29.3 || bare(x, z) > 0.25) continue;
      const kind = r();
      const n = 10 + Math.floor(r() * 16),
        rad = 0.22 + r() * 0.3;
      for (let j = 0; j < 4; j++) {
        const a = r() * 6.283,
          d = r() * rad * 0.7;
        c.setRGB(0.07, 0.17 + r() * 0.05, 0.06);
        tufts.add(x + Math.cos(a) * d, H(x, z) - 0.02, z + Math.sin(a) * d, 0.4, 0.2, 0.4, r() * 6.283, c.clone());
      }
      for (let j = 0; j < n; j++) {
        const a = r() * 6.283,
          d = Math.sqrt(r()) * rad,
          px = x + Math.cos(a) * d,
          pz = z + Math.sin(a) * d;
        if (kind < 0.62) c.setRGB(0.85 + r() * 0.1, 0.32 + r() * 0.2, 0.5 + r() * 0.15);
        else if (kind < 0.82) c.setRGB(0.95, 0.93, 0.85);
        else c.setRGB(0.95, 0.72, 0.12);
        const s = 0.026 + r() * 0.016;
        heads.add(px, H(px, pz) + 0.14 + r() * 0.1, pz, s, s * (kind < 0.62 ? 0.8 : 0.45), s, r() * 3, c.clone());
      }
    }
    const stones = new Boxes(new THREE.MeshStandardMaterial({ roughness: 0.95 }), new THREE.IcosahedronGeometry(1, 0));
    for (let i = 0; i < 420; i++) {
      const x = -4 + r() * 12,
        z = -2 - r() * 11,
        b = bare(x, z),
        y = H(x, z);
      if (y < 29.4 || r() > b * 1.1 + 0.04) continue;
      const s = 0.012 + r() * r() * 0.07,
        v = 0.25 + r() * 0.35;
      c.setRGB(v, v * 0.93, v * 0.82);
      stones.add(x, y + s * 0.2, z, s * (1 + r()), s * 0.6, s * (1 + r()), r() * 6, c.clone(), r(), r());
    }
    stones.build(scene, { shadows: false }).receiveShadow = true;
    const tm = tufts.build(scene, { keep: Q.instances, shadows: false });
    tm.receiveShadow = true;
    tm.userData.noAO = true;
    tm.frustumCulled = false;
    const hm = heads.build(scene, { keep: Q.instances, shadows: false });
    hm.userData.noAO = true;
  }

  // ------------------------------------------------------------------ gulls
  {
    const N = Q.count(13);
    const P = [],
      K = [],
      I = [];
    // body: a stretched diamond
    const bv = [
      [0, 0, -0.3],
      [0, 0, 0.32],
      [0, 0.065, -0.02],
      [0, -0.07, 0],
      [0.065, 0, -0.02],
      [-0.065, 0, -0.02],
    ];
    bv.forEach((v) => (P.push(...v), K.push(0)));
    [
      [0, 2, 4],
      [0, 5, 2],
      [0, 4, 3],
      [0, 3, 5],
      [1, 4, 2],
      [1, 2, 5],
      [1, 3, 4],
      [1, 5, 3],
    ].forEach((f) => I.push(...f));
    for (const s of [-1, 1]) {
      const b = P.length / 3;
      // root leading/trailing, elbow leading/trailing, tip
      [
        [0.05, 0, -0.14, 0.01],
        [0.05, 0, 0.1, 0.01],
        [0.36, 0, -0.17, 0.5],
        [0.36, 0, 0.05, 0.5],
        [0.7, 0, 0.0, 1],
        [0.62, 0, 0.1, 0.95],
      ].forEach((v) => (P.push(v[0] * s, v[1], v[2]), K.push(v[3])));
      I.push(b, b + 2, b + 1, b + 1, b + 2, b + 3, b + 2, b + 4, b + 3, b + 3, b + 4, b + 5);
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 1));
    g.setIndex(I);
    const r = makeRnd(71);
    const aC = new Float32Array(N * 4),
      aP = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      // the first few work the updraft at the cliff edge, close; the rest wheel over the cove and the stacks
      const near = i < 4;
      const cx = near ? 3 + r() * 9 : -30 + r() * 60,
        cz = near ? -24 - r() * 16 : -90 - r() * 190,
        cy = near ? 33 + r() * 7 : 14 + r() * 30;
      aC.set([cx, cy, cz, near ? 9 + r() * 9 : 16 + r() * 34], i * 4);
      aP.set([(r() < 0.5 ? -1 : 1) * (near ? 0.2 + r() * 0.1 : 0.12 + r() * 0.12), r() * 6.283, 6.5 + r() * 2.5, i / Math.max(1, N - 1)], i * 4);
    }
    g.setAttribute('aC', new THREE.InstancedBufferAttribute(aC, 4));
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(aP, 4));
    g.instanceCount = N;
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uTime: U.uTime, uLit: U.uLit, uFly: { value: 1 }, uEnergy: U.uEnergy, uPulse: U.uPulse, uFogDen: U.uFogDen, uHor: U.uHor },
      vertexShader: `attribute float aK; attribute vec4 aC, aP; uniform float uTime, uFly, uEnergy, uPulse; varying vec3 vCol; varying float vFog;
        void main(){
          float t = uTime, id = aP.w;
          float th = aP.y + t*aP.x;
          float dirS = sign(aP.x);
          vec3 c = aC.xyz + vec3(cos(th), 0., sin(th))*aC.w*(1. + .25*sin(th*2. + id*9.));
          c.y += sin(t*.37 + aP.y*3.)*1.6 + uPulse*(2. + 5.*id);
          vec3 f = vec3(-sin(th), 0., cos(th))*dirS, rt = normalize(cross(f, vec3(0.,1.,0.)));
          // mostly gliding; a few beats now and then, more of them with music and on the handover
          float beat = smoothstep(.25, .7, sin(t*.31 + id*23.)*.5 + .5 + .3*uEnergy + uPulse);
          float ph = t*aP.z + aP.y*5.;
          float A = .14 + (.1 + .55*beat)*sin(ph), B = A - (.15 + .3*beat)*cos(ph);
          vec3 p = position; float ax = abs(p.x), sx = sign(p.x);
          float inner = min(ax, .36), outer = max(ax - .36, 0.);
          p.y += sin(A)*inner + sin(B)*outer; p.x = sx*(cos(A)*inner + cos(B)*outer);
          float bank = -.38*dirS;
          vec2 q = vec2(p.x*cos(bank) - p.y*sin(bank), p.x*sin(bank) + p.y*cos(bank));
          float show = uFly*smoothstep(-.05, .05, .45 + .55*uEnergy + uPulse - id*.85);
          vec3 wp = c + (rt*q.x + vec3(0.,1.,0.)*q.y - f*p.z)*1.15*show;
          vCol = mix(vec3(.95), vec3(.62,.66,.7), smoothstep(.0, .3, aK));
          vCol = mix(vCol, vec3(.06), smoothstep(.86, .98, aK));
          vec4 mv = viewMatrix*vec4(wp, 1.);
          vFog = -mv.z;
          gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: `varying vec3 vCol; varying float vFog; uniform vec3 uLit, uHor; uniform float uFogDen;
        void main(){ vec3 c = vCol*uLit*(gl_FrontFacing ? 1. : .72); gl_FragColor = vec4(mix(uHor, c, exp(-uFogDen*uFogDen*vFog*vFog)), 1.); }`,
    });
    out.gullMat = mat;
    fx(new THREE.Mesh(g, mat));
  }

  // ------------------------------------------------------------------ the fog bank: tall soft walls that slide in off the sea
  {
    const mat = (seed, delay) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: {
          uZen: U.uZen,
          uHor: U.uHor,
          uSunDir: U.uSunDir,
          uSunCol: U.uSunCol,
          uGlow: U.uGlow,
          uMoonDir: U.uMoonDir,
          uMoonCol: U.uMoonCol,
          uFogDen: U.uFogDen,
          uNoise: U.uNoise,
          uTime: U.uTime,
          uFogK: U.uFogK,
          uLit: U.uLit,
          uSeed: { value: new THREE.Vector2(seed, delay) },
        },
        vertexShader: `varying vec3 vWp; varying vec2 vUv; void main(){ vUv = uv; vec4 wp = modelMatrix*vec4(position,1.); vWp = wp.xyz; gl_Position = projectionMatrix*viewMatrix*wp; }`,
        fragmentShader: `varying vec3 vWp; varying vec2 vUv; uniform sampler2D uNoise; uniform float uTime, uFogK; uniform vec2 uSeed; uniform vec3 uLit;
          ${GLSL_SKY}
          void main(){
            float k = sst(uSeed.y, uSeed.y + .45, uFogK);
            vec2 p = vec2(vWp.x*.0021 + uTime*.0035 + uSeed.x, vWp.y*.006 + uSeed.x*.7);
            float b = texture2D(uNoise, p).r*.6 + texture2D(uNoise, p*2.9 + .3).g*.28 + texture2D(uNoise, p*7.1).b*.12;
            float top = .25 + .7*k;
            float a = sst(top, top*.3, vUv.y + (.5 - b)*.6)*k;
            a *= sst(0., .12, vUv.x)*sst(1., .88, vUv.x);
            vec3 v = normalize(vWp - cameraPosition);
            vec3 c = skyBase(normalize(vec3(v.x, 0., v.z))) + uLit*.12*sst(.2, 1., vUv.y + (b - .5)*.5);
            gl_FragColor = vec4(c, a*.8);
          }`,
      });
    out.fogCards = [
      [-345, 62, 0.0, 0.0],
      [-222, 54, 0.4, 0.14],
      [-128, 44, 0.9, 0.3],
      [-66, 34, 1.7, 0.46],
    ].map(([z, h, seed, delay], i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(640, h), mat(seed, delay));
      m.position.set(-20, h / 2 - 3, z);
      m.renderOrder = 5 + i;
      m.visible = false;
      return fx(m);
    });
  }

  // ------------------------------------------------------------------ smoke off the fire
  {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 4.2, 1, 8),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uTime: U.uTime, uNoise: U.uNoise, uLit: U.uLit, uK: { value: 0 }, uGust: U.uGust, uFire: U.uFire },
        vertexShader: `varying vec2 vUv; uniform float uGust, uTime; void main(){ vUv = uv; vec3 p = position; float k = uv.y*uv.y; p.x += k*(1.2 + 2.6*uGust) + .12*sin(uTime*.9 + uv.y*5.)*uv.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
        fragmentShader: `varying vec2 vUv; uniform sampler2D uNoise; uniform float uTime, uK; uniform vec3 uLit, uFire;
          void main(){ float n = texture2D(uNoise, vec2(vUv.x*.5, vUv.y*.6 - uTime*.11)).r, n2 = texture2D(uNoise, vec2(vUv.x*1.3 + .4, vUv.y*1.4 - uTime*.2)).g;
            float w = .1 + .34*vUv.y; float d = abs(vUv.x - .5 + (n - .5)*.35*vUv.y);
            float a = (1. - smoothstep(w*.2, w, d))*smoothstep(0., .1, vUv.y)*(1. - smoothstep(.45, 1., vUv.y))*(.35 + .65*n2);
            vec3 c = uLit*.55 + uFire*.5*(1. - smoothstep(0., .4, vUv.y));
            gl_FragColor = vec4(c, a*uK); }`,
      }),
    );
    m.position.set(FIRE.x, H(FIRE.x, FIRE.z) + 2.5, FIRE.z);
    out.smoke = fx(m);
  }

  // ------------------------------------------------------------------ down on the sand: parasols, towels, a lifeguard chair, a dinghy, a far bonfire
  {
    const r = makeRnd(99);
    const stripeTex = (a, b) =>
      tex(64, 8, (g) => {
        for (let i = 0; i < 8; i++) {
          g.fillStyle = i % 2 ? a : b;
          g.fillRect(i * 8, 0, 8, 8);
        }
      });
    const parasol = (x, z, a, b, tilt) => {
      const y = H(x, z);
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.set(tilt, r() * 6, tilt * 0.6);
      scene.add(g);
      tube(g, 'white', 0, -0.2, 0, 0, 2.1, 0, 0.03);
      const m = add(g, new THREE.ConeGeometry(1.45, 0.5, 12, 1, true), new THREE.MeshStandardMaterial({ map: stripeTex(a, b), side: THREE.DoubleSide, roughness: 0.9 }), 0, 2.05, 0);
      m.material.map.repeat.set(1.5, 1);
      m.material.map.wrapS = THREE.RepeatWrapping;
      const t = add(scene, pal(new THREE.BoxGeometry(0.9, 0.03, 1.9), r() < 0.5 ? 'sky' : 'pink'), PAL, x + 0.9, H(x + 0.9, z + 0.4) + 0.02, z + 0.4, 0, r() * 3, 0);
      t.castShadow = false;
      add(scene, pal(new THREE.BoxGeometry(0.4, 0.28, 0.25), 'mustard'), PAL, x - 0.5, H(x - 0.5, z + 0.7) + 0.14, z + 0.7, 0, r() * 3, 0);
    };
    parasol(26.5, -98, '#d9622b', '#f3f1ea', 0.14);
    parasol(30.5, -113, '#2c8f8b', '#f3f1ea', -0.1);
    parasol(29, -134, '#ecbb3c', '#f3f1ea', 0.12);
    parasol(34, -160, '#b8392d', '#f3f1ea', -0.12);
    // lifeguard chair
    {
      const x = 32,
        z = -124,
        g = new THREE.Group();
      g.position.set(x, H(x, z), z);
      g.rotation.y = -1.2;
      scene.add(g);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) tube(g, 'white', sx * 0.85, 0, sz * 0.8, sx * 0.5, 2.6, sz * 0.45, 0.05);
      add(g, pal(new THREE.BoxGeometry(1.15, 0.08, 1.05), 'white'), PAL, 0, 2.6, 0);
      add(g, pal(new THREE.BoxGeometry(1.15, 0.9, 0.07), 'white'), PAL, 0, 3.05, -0.5);
      add(g, pal(new THREE.BoxGeometry(1.4, 0.06, 1.3), 'red'), PAL, 0, 3.9, -0.1, 0.12, 0, 0);
      for (const sx of [-1, 1]) tube(g, 'white', sx * 0.55, 2.6, -0.5, sx * 0.6, 3.9, -0.5, 0.035);
      for (let i = 0; i < 4; i++) tube(g, 'white', -0.75 + i * 0.07, 0.5 + i * 0.5, 0.75 - i * 0.07, 0.75 - i * 0.07, 0.5 + i * 0.5, 0.75 - i * 0.07, 0.03);
      add(g, pal(new THREE.CylinderGeometry(0.1, 0.1, 0.6, 8), 'red'), PAL, 0.72, 2.2, 0.3, 0, 0, 0.3);
    }
    // dinghy pulled up above the tide line, oars shipped
    {
      const x = 33,
        z = -146,
        g = new THREE.Group();
      g.position.set(x, H(x, z) + 0.34, z);
      g.rotation.set(0.05, 0.9, 0.16);
      scene.add(g);
      const hull = add(g, pal(new THREE.SphereGeometry(1, 14, 8, 0, 6.283, Math.PI / 2, Math.PI / 2), 'sky'), GLOSS);
      hull.scale.set(1.9, 0.55, 0.72);
      const inner = add(g, pal(new THREE.SphereGeometry(1, 14, 8, 0, 6.283, Math.PI / 2, Math.PI / 2), 'cream'), PAL);
      inner.scale.set(-1.8, 0.5, 0.66);
      inner.material = new THREE.MeshStandardMaterial({ map: PAL.map, roughness: 0.9, side: THREE.BackSide });
      add(g, pal(new THREE.TorusGeometry(1, 0.035, 5, 28), 'white'), PAL, 0, 0, 0, Math.PI / 2, 0, 0).scale.set(1.9, 0.72, 1);
      for (const sx of [-0.7, 0.3]) add(g, pal(new THREE.BoxGeometry(0.22, 0.04, 1.2), 'wood'), PAL, sx, -0.12, 0);
      tube(g, 'wood', -1.5, -0.05, 0.2, 1.2, 0.02, 0.35, 0.03);
      tube(g, 'wood', -1.5, -0.05, -0.2, 1.2, 0.02, -0.3, 0.03);
    }
    // driftwood
    for (let i = 0; i < 7; i++) {
      const z = -80 - r() * 150,
        x = 26 + (-z - 80) * 0.07 + r() * 8,
        len = 1.5 + r() * 3,
        a = r() * 3;
      const y = H(x, z);
      if (y > 3 || y < 0.4) continue;
      tube(scene, 'drift', x - Math.cos(a) * len * 0.5, y + 0.1, z - Math.sin(a) * len * 0.5, x + Math.cos(a) * len * 0.5, y + 0.16, z + Math.sin(a) * len * 0.5, 0.1 + r() * 0.08);
    }
    // somebody else's bonfire, far up the beach
    const bx = 38,
      bz = -178,
      by = H(bx, bz);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(1, 64), color: 0xff8a3a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    sp.position.set(bx, by + 0.8, bz);
    sp.scale.setScalar(3.4);
    out.bonfire = fx(sp);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), new THREE.MeshBasicMaterial({ map: softDot(1, 64), color: 0xff7a30, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    gl.rotation.x = -Math.PI / 2;
    gl.position.set(bx, by + 0.25, bz);
    out.bonfireGlow = fx(gl);
    for (let i = 0; i < 3; i++) tube(scene, 'char', bx + Math.cos(i * 2.1) * 0.6, by + 0.1, bz + Math.sin(i * 2.1) * 0.6, bx - Math.cos(i * 2.1) * 0.3, by + 0.5, bz - Math.sin(i * 2.1) * 0.3, 0.09);
  }

  // ------------------------------------------------------------------ rare: a whale in the cove
  {
    const w = new THREE.Group();
    w.userData.dyn = true;
    w.visible = false;
    scene.add(w);
    const skin = new THREE.MeshStandardMaterial({ color: 0x27313a, roughness: 0.28 });
    const back = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), skin);
    back.scale.set(6.2, 1.25, 1.7);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.8, 6), skin);
    fin.position.set(-2.6, 1.15, 0);
    fin.rotation.z = 0.6;
    const body = new THREE.Group();
    body.add(back, fin);
    w.add(body);
    const fs = new THREE.Shape();
    fs.moveTo(0, 0);
    fs.bezierCurveTo(0.8, 0.6, 2.2, 1.5, 3.3, 1.2);
    fs.bezierCurveTo(2.5, 0.7, 1.4, 0.2, 0.25, -1.3);
    fs.lineTo(-0.25, -1.3);
    fs.bezierCurveTo(-1.4, 0.2, -2.5, 0.7, -3.3, 1.2);
    fs.bezierCurveTo(-2.2, 1.5, -0.8, 0.6, 0, 0);
    const fluke = new THREE.Mesh(new THREE.ExtrudeGeometry(fs, { depth: 0.16, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 }), skin);
    const stock = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.8, 4.4, 10), skin);
    stock.position.y = -3.4;
    const tail = new THREE.Group();
    tail.add(fluke, stock);
    tail.rotation.y = Math.PI / 2 - 0.5;
    w.add(tail);
    const puff = softDot(0.85, 64);
    const spout = [0, 1, 2].map((i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0 }));
      w.add(s);
      return s;
    });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: softDot(0.9, 64), transparent: true, depthWrite: false, opacity: 0 }));
    ring.rotation.x = -Math.PI / 2;
    ring.userData.noAO = true;
    w.add(ring);
    w.scale.setScalar(1.4);
    w.traverse((o) => (o.userData.noAO = true));
    out.whale = { w, body, tail, spout, ring, skin };
  }

  // ------------------------------------------------------------------ rare: a ketch crossing beyond the point
  {
    const b = new THREE.Group();
    b.userData.dyn = true;
    b.visible = false;
    scene.add(b);
    const hull = add(b, pal(new THREE.SphereGeometry(1, 16, 8, 0, 6.283, Math.PI / 2, Math.PI / 2), 'navy'), GLOSS);
    hull.scale.set(7.5, 1.9, 1.9);
    add(b, pal(new THREE.CylinderGeometry(1, 1, 0.12, 16), 'cream'), PAL, 0, 0.05, 0).scale.set(7.4, 1, 1.85);
    add(b, pal(new THREE.BoxGeometry(3.2, 0.8, 1.9), 'white'), GLOSS, -0.6, 0.5, 0);
    tube(b, 'wood', 1.2, 0, 0, 1.2, 17, 0, 0.11);
    tube(b, 'wood', -4.2, 0, 0, -4.2, 11, 0, 0.09);
    tube(b, 'wood', 1.2, 1.6, 0, -3.4, 1.7, 0, 0.07);
    const sail = (pts) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
      g.computeVertexNormals();
      return g;
    };
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xa8452e, roughness: 0.9, side: THREE.DoubleSide });
    add(b, sail([[1.05, 16.4, 0], [1.05, 1.9, 0], [-3.3, 1.9, 0.5]]), sailMat);
    add(b, sail([[1.3, 15.5, 0], [1.4, 1.4, 0.2], [7.6, 0.9, 0.5]]), sailMat);
    add(b, sail([[-4.3, 10.6, 0], [-4.3, 2.0, 0], [-7.6, 2.0, 0.35]]), sailMat);
    const lightMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
    add(b, new THREE.SphereGeometry(0.22, 8, 6), lightMat, 1.2, 17.2, 0).castShadow = false;
    add(b, new THREE.BoxGeometry(2.2, 0.3, 1.94), lightMat, -0.6, 0.55, 0).castShadow = false;
    b.traverse((o) => ((o.userData.noAO = true), (o.castShadow = false)));
    b.scale.setScalar(1.45);
    out.boat = { b, lightMat };
  }

  const win = (x, a, b, f) => smooth(a, a + f, x) * (1 - smooth(b - f, b, x));
  const bell = (x, a, b) => Math.sin(Math.PI * clamp((x - a) / (b - a)));
  out.update = (t, dt, env, k) => {
    const { day, night, lampOn, fogEv, forceEv, camera } = k;
    out.gullMat.uniforms.uFly.value = smooth(0.08, 0.5, day) * (1 - 0.5 * fogEv);
    out.fogCards.forEach((m) => (m.visible = fogEv > 0.002));
    out.smoke.material.uniforms.uK.value = 0.1 + 0.3 * lampOn;
    out.smoke.quaternion.copy(camera.quaternion);
    const bf = lampOn * (0.8 + 0.12 * Math.sin(t * 7.3) * Math.sin(t * 4.1) + 0.08 * Math.sin(t * 11));
    out.bonfire.material.opacity = bf;
    out.bonfire.scale.setScalar(2.6 + bf);
    out.bonfireGlow.material.opacity = bf * 0.32;

    // rare visitors on a 260 s cycle: the whale at 40 s, the ketch from 125 s
    const et = t % 260;
    let wT = et - 40,
      bT = et - 125;
    if (forceEv === 'whale') wT = 1.5 + (t % 17);
    if (forceEv === 'boat') bT = 22 + (t % 30);
    const W = out.whale;
    W.w.visible = wT > 0 && wT < 21;
    if (W.w.visible) {
      W.w.position.set(-22 + wT * 0.8, 0, -172 - wT * 0.45);
      W.w.rotation.y = 0.5;
      const up = Math.max(bell(wT, 0, 6.5), bell(wT, 7, 11.5) * 0.8);
      W.body.position.y = -1.75 + 1.7 * up;
      W.body.rotation.z = 0.16 - 0.03 * wT;
      const fl = bell(wT, 11.5, 20);
      W.tail.position.set(-3.5, -5.2 + 5.6 * Math.pow(fl, 0.8), 0);
      W.tail.rotation.z = 0.9 - 1.3 * clamp((wT - 11.5) / 5);
      const lit = U.uLit.value;
      for (const [i, t0] of [
        [0, 1.0],
        [1, 1.5],
        [2, 7.8],
      ]) {
        const a = clamp((wT - t0) / 4.6),
          s = W.spout[i];
        s.position.set(3.6 + a * 1.2, 1 + (i === 1 ? 7.5 : 4.5) * Math.pow(a, 0.45), 0);
        s.scale.set(1.3 + 3.8 * a, 2.4 + (i === 1 ? 5 : 7) * Math.pow(a, 0.5), 1);
        s.material.opacity = a > 0 && a < 1 ? 0.95 * Math.sin(Math.PI * Math.pow(a, 0.5)) : 0;
        s.material.color.setRGB(Math.min(1, lit.r * 1.25), Math.min(1, lit.g * 1.25), Math.min(1, lit.b * 1.25));
      }
      const rk = Math.max(up, fl);
      W.ring.scale.set(15 + 9 * rk, 6 + 4 * rk, 1);
      W.ring.position.set(0.5, 0.42, 0);
      W.ring.material.opacity = 0.75 * rk;
      W.ring.material.color.copy(U.uFoamCol.value);
    }
    const B = out.boat;
    B.b.visible = bT > 0 && bT < 84;
    if (B.b.visible) {
      B.b.position.set(-135 + bT * 1.95, -0.3 + 0.25 * Math.sin(t * 0.7), -352);
      B.b.rotation.set(0.1 + 0.035 * Math.sin(t * 0.6), 0.06, 0.02 * Math.sin(t * 0.8 + 1));
      B.lightMat.color.setRGB(1, 0.8, 0.5).multiplyScalar(lampOn * 6);
    }
  };
  return out;
}
