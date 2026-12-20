// Coast: the ground (lookout, cove, cliffs, headland in one height field), far capes, and the lighthouse.
import * as THREE from 'three';
import { tex, makeRnd, softDot, Boxes, hash01 } from '../../kit.js';
import { GLSL_SKY, GLSL_SHORE, H, normalAt, fanGrid, LIGHTHOUSE, LIGHTHOUSE_Y, CAMP, FIRE, fbm, n2 } from './shared.js';

export const GROUND_RECT = { x0: -18, z0: -22, size: 32 };

function strataTex() {
  const t = tex(8, 512, (g, w, h) => {
    const r = makeRnd(909);
    const cols = ['#d9b48a', '#c9976b', '#e4cfa6', '#b8805a', '#d6bc94', '#a8714f', '#e9dcc0', '#c4a27c', '#bf8b6a'];
    let y = 0;
    while (y < h) {
      const th = 3 + r() * r() * 46;
      g.fillStyle = cols[Math.floor(r() * cols.length)];
      g.fillRect(0, y, w, th + 1);
      if (r() < 0.45) {
        g.fillStyle = 'rgba(70,48,36,0.55)';
        g.fillRect(0, y, w, 1 + r() * 1.5);
      }
      if (r() < 0.2) {
        g.fillStyle = 'rgba(245,238,220,0.6)';
        g.fillRect(0, y + th * 0.5, w, 1.5 + r() * 3);
      }
      y += th;
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** R = bare trodden earth, G = tyre tracks and scuffs, B = scorch; painted over the lookout rectangle. */
function groundTex() {
  const R = GROUND_RECT;
  const P = (x, z) => [((x - R.x0) / R.size) * 512, ((z - R.z0) / R.size) * 512];
  const t = tex(512, 512, (g) => {
    const r = makeRnd(313);
    g.fillStyle = '#000';
    g.fillRect(0, 0, 512, 512);
    g.globalCompositeOperation = 'lighter';
    const blob = (x, z, rad, col, a) => {
      const [px, py] = P(x, z),
        pr = (rad / R.size) * 512;
      const gr = g.createRadialGradient(px, py, 0, px, py, pr);
      gr.addColorStop(0, `rgba(${col},${a})`);
      gr.addColorStop(0.6, `rgba(${col},${a * 0.55})`);
      gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr;
      g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    };
    // the pitch: worn bare where people park, sit and walk
    for (let i = 0; i < 70; i++) blob(CAMP.x - 2.4 + (r() - 0.5) * 7.5, CAMP.z - 1.2 + (r() - 0.5) * 4.2, 0.8 + r() * 1.6, '255,0,0', 0.2);
    for (let i = 0; i < 60; i++) blob(FIRE.x - 0.4 + (r() - 0.5) * 4.6, FIRE.z + 1.6 + (r() - 0.5) * 4.6, 0.6 + r() * 1.3, '255,0,0', 0.22);
    // a footpath along the fence and one back towards the road
    for (let i = 0; i < 90; i++) {
      const k = i / 90,
        x = -9 + 16 * k,
        z = -13.6 + 7.4 * Math.pow(Math.max(0, (x - 0) / 6.5), 1.6) * (x > 0 ? 1 : 0) + Math.sin(k * 9) * 0.25;
      blob(x, z, 0.55 + r() * 0.35, '255,0,0', 0.2);
    }
    for (let i = 0; i < 60; i++) blob(4.2 + Math.sin(i * 0.2) * 0.8 + (r() - 0.5) * 0.5, -3 + i * 0.22, 0.6 + r() * 0.4, '255,0,0', 0.2);
    // the fire's scorch
    blob(FIRE.x, FIRE.z, 1.0, '0,0,255', 0.9);
    g.globalCompositeOperation = 'source-over';
    // two wheel ruts curving in from behind the camera to the van
    g.lineCap = 'round';
    for (const off of [-0.72, 0.72]) {
      g.strokeStyle = 'rgba(0,255,0,0.55)';
      g.lineWidth = 5;
      g.globalCompositeOperation = 'lighter';
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const k = i / 40;
        const x = CAMP.x - 2.4 + 2.2 * (1 - k) - 5.5 * k * k + off * (0.25 + 0.75 * k),
          z = CAMP.z - 0.6 + 16 * k * k + 2.2 * k - off * 0.9 * (1 - k);
        const [px, py] = P(x, z);
        if (i) g.lineTo(px, py);
        else g.moveTo(px, py);
      }
      g.stroke();
    }
  });
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

function turfTex() {
  const t = tex(256, 256, (g, w, h) => {
    const r = makeRnd(77);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);
    g.lineCap = 'round';
    for (let i = 0; i < 5200; i++) {
      const x = r() * w,
        y = r() * h,
        a = -1.57 + (r() - 0.5) * 1.5,
        len = 3 + r() * 8,
        v = 70 + r() * 150;
      g.strokeStyle = `rgba(${v},${v},${v},0.55)`;
      g.lineWidth = 0.6 + r() * 0.9;
      for (let ox = -w; ox <= w; ox += w)
        for (let oy = -h; oy <= h; oy += h) {
          if (x + ox < -12 || x + ox > w + 12 || y + oy < -12 || y + oy > h + 12) continue;
          g.beginPath();
          g.moveTo(x + ox, y + oy);
          g.lineTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
          g.stroke();
        }
    }
    for (let i = 0; i < 700; i++) {
      const v = r() < 0.5 ? 40 : 220;
      g.fillStyle = `rgba(${v},${v},${v},0.5)`;
      g.beginPath();
      g.arc(r() * w, r() * h, 0.6 + r() * 1.6, 0, 6.283);
      g.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export function buildLand(S) {
  const { scene, U, ctx } = S;
  const out = {};
  const low = ctx.quality.tier === 'low';
  // ------------------------------------------------------------------ the ground
  {
    const nA = low ? 100 : 140,
      nR = low ? 250 : 360;
    const grid = fanGrid(-0.46, 0.46, nA, 5, 600, nR);
    const nv = (nA + 1) * (nR + 1);
    const pos = new Float32Array(nv * 3),
      nor = new Float32Array(nv * 3);
    const n = new THREE.Vector3();
    for (let i = 0; i < nv; i++) {
      const x = grid.xz[i * 2],
        z = grid.xz[i * 2 + 1];
      pos[i * 3] = x;
      pos[i * 3 + 1] = H(x, z);
      pos[i * 3 + 2] = z;
      normalAt(x, z, n, 0.3 + Math.hypot(x, z) * 0.004);
      nor[i * 3] = n.x;
      nor[i * 3 + 1] = n.y;
      nor[i * 3 + 2] = n.z;
    }
    const idx = [];
    for (let j = 0; j < nR; j++)
      for (let i = 0; i < nA; i++) {
        const a = j * (nA + 1) + i,
          b = a + 1,
          c = a + nA + 1,
          d = c + 1;
        if (Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]) < -1.6) continue; // deep sea bed is never seen
        idx.push(a, b, c, b, d, c);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
    const strata = strataTex(),
      ground = groundTex();
    out.groundCanvas = ground.image;
    const turf = turfTex();
    // these three only live in the patched shader's uniforms, where the engine's disposal cannot see them
    [strata, ground, turf].forEach((t) => ctx.track(t));
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, {
        uZen: U.uZen,
        uHor: U.uHor,
        uSunDir: U.uSunDir,
        uSunCol: U.uSunCol,
        uGlow: U.uGlow,
        uMoonDir: U.uMoonDir,
        uMoonCol: U.uMoonCol,
        uFogDen: U.uFogDen,
        uMap: U.uMap,
        uNoise: U.uNoise,
        uFoam: U.uFoam,
        uReg: U.uReg,
        uTime: U.uTime,
        uStrata: { value: strata },
        uGround: { value: ground },
        uTurf: { value: turf },
        uFire: U.uFire,
      });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = position; vWn = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWp; varying vec3 vWn; uniform sampler2D uStrata, uGround, uTurf; uniform vec3 uFire;
          ${GLSL_SKY}
          ${GLSL_SHORE}
          float gWet; float gRock; vec3 gBump; float gRough;`,
        )
        .replace(
          '#include <color_fragment>',
          `{
            vec3 Nw = normalize(vWn);
            float slope = 1. - Nw.y;
            float nLo = texture2D(uNoise, vWp.xz*.0071).r, nMd = texture2D(uNoise, vWp.xz*.043).g, nHi = texture2D(uNoise, vWp.xz*.31).b;
            vec2 fc = vec2(vWp.x*.8 + vWp.z*.6, vWp.y);
            float bed = vWp.y + .05*fc.x + 2.4*(texture2D(uNoise, fc*vec2(.012,.02)).r - .5);
            vec3 st = texture2D(uStrata, vec2(.5, bed*.024)).rgb;
            float streak = texture2D(uNoise, fc*vec2(.19,.011)).g, pit = texture2D(uNoise, fc*vec2(.083,.12)).b;
            vec3 rock = st*(.6 + .55*streak)*(.78 + .42*pit);
            rock = mix(rock, vec3(.5,.62,.3)*.5, sst(.55,.8, texture2D(uNoise, fc*vec2(.03,.05) + .4).r)*sst(.75,.35,slope)*.55); // ledges with a little green
            rock = mix(rock, rock*vec3(.3,.34,.3), sst(3.4, .2, vWp.y));
            vec3 sand = mix(vec3(.66,.5,.31), vec3(.86,.73,.5), nMd*.8 + nLo*.3)*(.93 + .14*nHi);
            vec3 turf = mix(vec3(.07,.15,.035), vec3(.2,.27,.07), nMd*.75 + nLo*.45);
            turf = mix(turf, vec3(.3,.26,.11), sst(.5,.78,nLo)*.5)*(.75 + .5*nHi);
            float tf = texture2D(uTurf, vWp.xz*.55).r*.6 + texture2D(uTurf, vWp.xz*.17 + .3).r*.4;
            turf *= .55 + .9*tf; sand *= .9 + .2*texture2D(uTurf, vWp.xz*.31).r;
            gRock = sst(.2, .44, slope + (nMd - .5)*.14);
            float topK = sst(16., 23., vWp.y);
            vec3 base = mix(sand, turf, topK);
            base = mix(base, vec3(.36,.27,.17)*(.8 + .4*nHi), topK*sst(.07,.2,slope)*(1. - gRock)); // bare soil where the turf breaks at the edge
            vec2 guv = (vWp.xz - vec2(${GROUND_RECT.x0.toFixed(1)}, ${GROUND_RECT.z0.toFixed(1)}))/${GROUND_RECT.size.toFixed(1)};
            vec3 gm = texture2D(uGround, vec2(guv.x, 1. - guv.y)).rgb*step(0., guv.x)*step(guv.x, 1.)*step(0., guv.y)*step(guv.y, 1.);
            float bare = sst(.25, .75, gm.r + (nHi - .5)*.5)*topK;
            base = mix(base, vec3(.33,.25,.16)*(.6 + .8*tf)*(.85 + .3*nMd), bare*.92);
            base *= 1. - .38*gm.g*topK*(.6 + .8*nHi);
            base = mix(base, vec3(.035,.03,.028), gm.b*topK*.9);
            // beach: wet where the last wave reached, weed along the tide line
            vec2 shv = shoreAt(vWp.xz); float m = -shv.x;
            float R, wet, u; swash(vWp.xz, warpAt(vWp.xz), R, wet, u);
            float beach = (1. - topK)*(1. - gRock);
            gWet = max(sst(wet + 1.6, wet - .5, m), sst(.25, -.3, vWp.y))*beach;
            float damp = sst(15., 5., m)*beach;
            base = mix(base, base*vec3(.74,.7,.64), damp*.6);
            base = mix(base, base*vec3(.42,.4,.36), gWet);
            float wrack = sst(.56,.74, texture2D(uNoise, vWp.xz*.23).r)*exp(-(m - 12.5 - 3.*nLo)*(m - 12.5 - 3.*nLo)/1.2)*beach;
            base = mix(base, vec3(.07,.06,.03), wrack*.85);
            // ripples the falling tide leaves
            base *= 1. - .1*beach*damp*sst(.4,.6, texture2D(uNoise, vec2(m*.5, (vWp.x + vWp.z)*.02)).g);
            diffuseColor.rgb = mix(base, rock, gRock);
            gBump = vec3(pit - .5, (streak - .5)*.4, nHi - .5)*gRock*.9 + vec3(nHi - .5, 0., nMd - .5)*(1. - gRock)*.25;
            gRough = mix(mix(.96, .1, gWet), .9, gRock);
          }`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix)*gBump);')
        .replace(
          '#include <opaque_fragment>',
          `{
            vec3 Vw = normalize(cameraPosition - vWp); vec3 Nw = normalize(vWn + gBump*.15);
            vec3 Rw = reflect(-Vw, Nw); Rw.y = abs(Rw.y);
            float Fw = .03 + .97*pow(clamp(1. - dot(Nw, Vw), 0., 1.), 5.);
            outgoingLight += skyBase(Rw)*Fw*gWet*.85;
            // the camp fire warms the ground around it
            vec3 fd = vWp - vec3(${FIRE.x.toFixed(2)}, vWp.y, ${FIRE.z.toFixed(2)});
            outgoingLight += diffuseColor.rgb*uFire/(1. + dot(fd, fd)*.9);
          }
          #include <opaque_fragment>`,
        )
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = fogged(gl_FragColor.rgb, vWp);');
    };
    mat.customProgramCacheKey = () => 'coast-land';
    const land = new THREE.Mesh(geo, mat);
    land.receiveShadow = true;
    land.castShadow = false;
    land.userData.dyn = true;
    land.frustumCulled = false;
    scene.add(land);
    out.land = land;
  }

  // ------------------------------------------------------------------ far capes: paler with every layer
  {
    const capeMat = new THREE.MeshStandardMaterial({ color: 0x6f7f6a, roughness: 1 });
    const cape = (z, xTip, xEnd, hMax, seed) => {
      const n = 80,
        pos = [],
        idx = [];
      for (let i = 0; i <= n; i++) {
        const k = i / n,
          x = xTip + (xEnd - xTip) * k;
        const top = hMax * (1 - Math.pow(1 - Math.min(1, k * 2.4), 2.2)) * (0.55 + 0.6 * fbm(k * 5 + seed, seed)) + 2;
        pos.push(x, -4, z, x, top, z - 30 - 80 * k);
        if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, capeMat);
      m.userData.noAO = true;
      scene.add(m);
    };
    cape(-900, -55, 900, 95, 3.3);
    cape(-2100, -250, 1900, 210, 8.1);
  }

  // ------------------------------------------------------------------ the lighthouse and the keeper's cottage
  {
    const L = new THREE.Group();
    const LS = 1.25;
    L.position.set(LIGHTHOUSE.x, LIGHTHOUSE_Y - 0.3, LIGHTHOUSE.z);
    L.scale.setScalar(LS);
    scene.add(L);
    const TH = 36; // tower height to the gallery
    const towerTex = (lit) =>
      tex(256, 512, (g, w, h) => {
        const r = makeRnd(51);
        if (lit) {
          g.fillStyle = '#000';
          g.fillRect(0, 0, w, h);
        } else {
          g.fillStyle = '#f1ece1';
          g.fillRect(0, 0, w, h);
          g.fillStyle = '#b5382c';
          for (const [a, b] of [
            [0.1, 0.24],
            [0.42, 0.56],
            [0.74, 0.88],
          ])
            g.fillRect(0, h * a, w, h * (b - a));
          for (let i = 0; i < 260; i++) {
            const x = r() * w,
              y = r() * h,
              len = 20 + r() * 110;
            const gr = g.createLinearGradient(0, y, 0, y + len);
            gr.addColorStop(0, `rgba(${r() < 0.5 ? '90,70,50' : '250,250,245'},${0.05 + r() * 0.1})`);
            gr.addColorStop(1, 'rgba(90,70,50,0)');
            g.fillStyle = gr;
            g.fillRect(x, y, 1 + r() * 3, len);
          }
          const gr = g.createLinearGradient(0, h * 0.86, 0, h);
          gr.addColorStop(0, 'rgba(60,70,50,0)');
          gr.addColorStop(1, 'rgba(60,70,50,0.35)');
          g.fillStyle = gr;
          g.fillRect(0, h * 0.86, w, h * 0.14);
        }
        // small windows climbing the stair
        for (let i = 0; i < 5; i++) {
          const x = ((0.52 + i * 0.13) % 1) * w,
            y = h * (0.82 - i * 0.165);
          g.fillStyle = lit ? '#ffc37a' : '#2a3340';
          g.fillRect(x - 3, y - 9, 6, 15);
          if (!lit) {
            g.fillStyle = '#d8d2c6';
            g.fillRect(x - 5, y + 6, 10, 2);
          }
        }
        // the door
        g.fillStyle = lit ? '#000' : '#2f5a56';
        g.fillRect(w * 0.5 - 6, h - 30, 12, 30);
      });
    const prof = [];
    for (let i = 0; i <= 14; i++) {
      const k = i / 14;
      prof.push(new THREE.Vector2(4.1 - 1.45 * k - 0.35 * Math.sin(k * Math.PI) * 0.6 + 0.45 * Math.pow(1 - k, 6), 2 + TH * k));
    }
    const tMat = new THREE.MeshStandardMaterial({ map: towerTex(false), emissiveMap: towerTex(true), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8 });
    out.towerMat = tMat;
    const tower = new THREE.Mesh(new THREE.LatheGeometry(prof, 36), tMat);
    tower.rotation.y = 2.2;
    L.add(tower);
    const stone = new THREE.MeshStandardMaterial({ color: 0x8d877a, roughness: 0.95 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x23282b, roughness: 0.6, metalness: 0.4 });
    const red = new THREE.MeshStandardMaterial({ color: 0x9c2f25, roughness: 0.6 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf0ebe0, roughness: 0.85 });
    const add = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      L.add(m);
      return m;
    };
    add(new THREE.CylinderGeometry(4.9, 5.3, 2.2, 28), stone, 0, 1.1, 0);
    add(new THREE.CylinderGeometry(3.75, 2.7, 1.3, 28), white, 0, 2 + TH + 0.3, 0);
    add(new THREE.CylinderGeometry(3.9, 3.9, 0.3, 28), iron, 0, 2 + TH + 1.05, 0);
    const GY = 2 + TH + 1.2; // gallery floor
    add(new THREE.TorusGeometry(3.8, 0.06, 6, 40), iron, 0, GY + 1.15, 0).rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(3.8, 0.04, 6, 40), iron, 0, GY + 0.6, 0).rotation.x = Math.PI / 2;
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * 6.283;
      add(new THREE.CylinderGeometry(0.045, 0.045, 1.15, 5), iron, Math.cos(a) * 3.8, GY + 0.58, Math.sin(a) * 3.8);
    }
    add(new THREE.CylinderGeometry(2.2, 2.35, 0.9, 20), white, 0, GY + 0.45, 0);
    // lantern room: glass you can see the lamp through
    const glass = new THREE.MeshBasicMaterial({ color: 0x223038, transparent: true, opacity: 0.55, depthWrite: false });
    const room = add(new THREE.CylinderGeometry(2.05, 2.05, 3.1, 16, 1, true), glass, 0, GY + 2.45, 0);
    room.userData.noAO = true;
    out.glassMat = glass;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283;
      add(new THREE.BoxGeometry(0.1, 3.1, 0.1), iron, Math.cos(a) * 2.07, GY + 2.45, Math.sin(a) * 2.07).rotation.y = -a;
    }
    add(new THREE.CylinderGeometry(2.25, 2.25, 0.18, 20), iron, 0, GY + 4.05, 0);
    add(new THREE.ConeGeometry(2.45, 2.0, 20), red, 0, GY + 5.1, 0);
    add(new THREE.SphereGeometry(0.34, 10, 8), iron, 0, GY + 6.2, 0);
    add(new THREE.CylinderGeometry(0.03, 0.03, 1.8, 4), iron, 0, GY + 7.2, 0);
    // the lamp: a lens barrel that turns
    const lampMat = new THREE.MeshBasicMaterial({ color: 0x333333 });
    out.lampMat = lampMat;
    const lamp = add(new THREE.CylinderGeometry(0.75, 0.75, 1.7, 12), lampMat, 0, GY + 2.3, 0);
    lamp.userData.noAO = true;
    out.lampPos = new THREE.Vector3(L.position.x, L.position.y + (GY + 2.3) * LS, L.position.z);

    // two beams, opposite each other
    const beamGeo = new THREE.CylinderGeometry(0.75, 29, 420, 18, 1, true);
    beamGeo.translate(0, -210, 0);
    beamGeo.rotateZ(Math.PI / 2); // axis along +x, narrow end at the origin
    const beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uBeam: U.uBeam, uCol: { value: new THREE.Color(1, 0.86, 0.58) } },
      vertexShader: `varying float vK; varying vec3 vN; varying vec3 vV;
        void main(){ vK = position.x/420.; vec4 wp = modelMatrix*vec4(position,1.); vN = normalize(mat3(modelMatrix)*normal); vV = cameraPosition - wp.xyz;
          gl_Position = projectionMatrix*viewMatrix*wp; }`,
      fragmentShader: `varying float vK; varying vec3 vN; varying vec3 vV; uniform float uBeam; uniform vec3 uCol;
        void main(){
          // A narrow ivory shaft inside a wider amber veil of sea mist.
          float rim = clamp(abs(dot(normalize(vN), normalize(vV))), 0., 1.);
          float core = pow(rim, 13.);
          float veil = rim*rim;
          float falloff = pow(max(1. - vK, 0.), 1.7)*smoothstep(0., .011, vK);
          vec3 shaft = vec3(1., .95, .8)*core + uCol*.53*veil;
          gl_FragColor = vec4(shaft*falloff*uBeam, 1.);
        }`,
    });
    const beams = new THREE.Group();
    beams.position.set(0, GY + 2.3, 0);
    const b1 = new THREE.Mesh(beamGeo, beamMat),
      b2 = new THREE.Mesh(beamGeo, beamMat);
    b2.rotation.y = Math.PI;
    b1.rotation.z = b2.rotation.z = -0.035;
    beams.add(b1, b2);
    [b1, b2].forEach((b) => ((b.userData.noAO = true), (b.frustumCulled = false)));
    beams.userData.dyn = true;
    L.add(beams);
    out.beams = beams;
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(1, 128), color: 0xffd9a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    flare.position.set(0, GY + 2.3, 0);
    flare.userData.dyn = true;
    L.add(flare);
    out.flare = flare;

    // cottage
    const C = new THREE.Group();
    C.position.set(12.5, 0.3, 4.5);
    C.rotation.y = 0.35;
    L.add(C);
    const cadd = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      C.add(m);
      return m;
    };
    cadd(new THREE.BoxGeometry(10, 3.4, 6), white, 0, 1.7, 0);
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-3.5, 0);
    roofShape.lineTo(0, 2.6);
    roofShape.lineTo(3.5, 0);
    roofShape.closePath();
    const roof = cadd(new THREE.ExtrudeGeometry(roofShape, { depth: 10.8, bevelEnabled: false }), red, -5.4, 3.4, 0);
    roof.rotation.y = Math.PI / 2;
    cadd(new THREE.BoxGeometry(0.9, 2.2, 0.9), stone, 3.2, 5.2, 0.8);
    cadd(new THREE.BoxGeometry(4.2, 2.6, 3.6), white, -6.6, 1.3, 0.6);
    const winMat = new THREE.MeshBasicMaterial({ color: 0x1c2630 });
    out.winMat = winMat;
    for (const x of [-3.2, -0.6, 3.1]) cadd(new THREE.PlaneGeometry(1.0, 1.25), winMat, x, 1.9, 3.02);
    cadd(new THREE.PlaneGeometry(1.0, 1.25), winMat, -5.02 - 3.7, 1.5, 0.6).rotation.y = -Math.PI / 2;
    cadd(new THREE.BoxGeometry(1.0, 2.1, 0.08), new THREE.MeshStandardMaterial({ color: 0x2f5a56, roughness: 0.7 }), 1.3, 1.05, 3.02);
    // dry-stone wall round the station
    const wall = new Boxes(stone);
    const wr = makeRnd(88);
    for (let i = 0; i < 46; i++) {
      const a = -0.5 + (i / 46) * 4.4,
        rx = 19 + 3 * Math.sin(a * 2),
        x = 5 + Math.cos(a) * rx,
        z = 2 + Math.sin(a) * rx * 0.62;
      const gx = L.position.x + x * LS,
        gz = L.position.z + z * LS;
      wall.add(x, (H(gx, gz) - L.position.y) / LS + 0.4, z, 2.7, 1.1 + wr() * 0.25, 0.6, -a + Math.PI / 2 + (wr() - 0.5) * 0.1);
    }
    wall.build(L, { shadows: false });
  }

  // ------------------------------------------------------------------ wind-shaped trees on the far cliff tops
  {
    const r = makeRnd(606);
    const leaf = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
    const blobGeo = new THREE.IcosahedronGeometry(1, 1);
    {
      const p = blobGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = 0.78 + 0.44 * hash01(i * 13 + 5);
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
      }
      blobGeo.computeVertexNormals();
    }
    const blobs = new Boxes(leaf, blobGeo);
    const trunks = new Boxes(new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 1 }), new THREE.CylinderGeometry(0.5, 0.8, 1, 5));
    const tree = (x, z, sc) => {
      const y = H(x, z);
      if (y < 18) return;
      const lean = 0.5 + r() * 0.5; // everything leans away from the sea wind (+x)
      trunks.add(x + lean * sc * 0.6, y + sc * 1.4, z, sc * 0.3, sc * 3.1, sc * 0.3, 0, null, 0, -0.38 * lean);
      const n = 4 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) {
        const k = i / n;
        const g = 0.45 + r() * 0.3;
        blobs.add(
          x + sc * (1.0 + 2.6 * k + r() * 0.8) * lean,
          y + sc * (3.0 + 0.9 * Math.sin(k * 3) + r() * 0.6),
          z + sc * (r() - 0.5) * 1.8,
          sc * (1.7 - 0.7 * k + r() * 0.5),
          sc * (0.75 + r() * 0.35),
          sc * (1.3 + r() * 0.5),
          r() * 3,
          new THREE.Color(0.1 * g, 0.2 * g + 0.02, 0.07 * g),
          0,
          0.15 * lean,
        );
      }
    };
    for (let i = 0; i < 26; i++) tree(LIGHTHOUSE.x + 14 + r() * 62, LIGHTHOUSE.z + (r() - 0.6) * 44, 1.2 + r() * 1.1);
    for (let i = 0; i < 34; i++) {
      const z = -110 - r() * 150;
      tree(48 + r() * 40 + (-z - 110) * 0.08, z, 1.1 + r() * 1.2);
    }
    blobs.build(scene, { shadows: false, keep: ctx.quality.instances });
    trunks.build(scene, { shadows: false, keep: ctx.quality.instances });
  }
  return out;
}

export { n2 };
