// Orbit: everything in the sky that is not the planet. Stars and the Milky Way (inertial: they wheel
// past once an orbit), the sun and its glare, the moon, the neighbour platform with the ferry that
// docks with it now and then, and the meteor that burns up below.
import * as THREE from 'three';
import { makeRnd, tex, tint, mergeStatic, Puffs } from '../../kit.js';
import { R, RAD } from './planet.js';

export function buildSpace(S) {
  const { ctx, space } = S;
  const rnd = makeRnd(4107);
  const dpr = ctx.renderer.getPixelRatio();

  // ---------- inertial sky: a painted Milky Way with the faint stars in it, the bright ones as points
  const inertial = new THREE.Group();
  space.add(inertial);
  const mwTex = tex(2048, 1024, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    const r2 = makeRnd(77);
    const band = (x) => h * (0.5 + 0.22 * Math.sin((x / w) * Math.PI * 2 + 0.6));
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 1500; i++) {
      const x = r2() * w,
        gs = (r2() + r2() + r2() - 1.5) * 0.9,
        y = band(x) + gs * h * 0.09,
        rr = 14 + r2() * 60,
        core = Math.exp(-gs * gs * 3);
      const a = 0.012 + 0.03 * core * r2();
      const gr = g.createRadialGradient(x, y, 0, x, y, rr);
      const warm = r2();
      gr.addColorStop(0, `rgba(${150 + 80 * warm},${150 + 40 * warm},${200 - 60 * warm},${a})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      for (const dx of [-w, 0, w]) g.fillRect(x + dx - rr, y - rr, rr * 2, rr * 2);
    }
    g.globalCompositeOperation = 'source-over'; // dust lanes
    for (let i = 0; i < 260; i++) {
      const x = r2() * w,
        y = band(x) + (r2() - 0.5) * h * 0.035,
        rr = 8 + r2() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, `rgba(0,0,0,${0.1 + 0.16 * r2()})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    g.globalCompositeOperation = 'lighter'; // star dust
    for (let i = 0; i < 9000; i++) {
      const x = r2() * w,
        inBand = r2() < 0.6,
        y = inBand ? band(x) + (r2() + r2() + r2() - 1.5) * h * 0.14 : r2() * h,
        b = 40 + r2() * r2() * 150;
      g.fillStyle = `rgba(${b},${b},${b + 20},1)`;
      g.fillRect(x, y, 1, 1);
    }
  });
  mwTex.wrapS = THREE.RepeatWrapping;
  const mwMat = new THREE.MeshBasicMaterial({ map: mwTex, side: THREE.BackSide, depthWrite: false, fog: false });
  const mw = new THREE.Mesh(new THREE.SphereGeometry(2200, 48, 24), mwMat);
  mw.rotation.set(0.9, 0.3, 0.5);
  mw.renderOrder = -2;
  inertial.add(mw);

  const NS = ctx.quality.count(2400);
  const sp = new Float32Array(NS * 3),
    sc = new Float32Array(NS * 3),
    ss = new Float32Array(NS);
  const v = new THREE.Vector3();
  for (let i = 0; i < NS; i++) {
    v.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
    if (v.lengthSq() > 1 || v.lengthSq() < 0.01) {
      i--;
      continue;
    }
    v.normalize().multiplyScalar(2100);
    sp.set([v.x, v.y, v.z], i * 3);
    const m = rnd() ** 3.2,
      tcol = rnd();
    const b = 0.5 + 2.6 * m;
    sc.set([b * (0.75 + 0.5 * tcol), b * (0.85 + 0.1 * tcol), b * (1.2 - 0.5 * tcol)], i * 3);
    ss[i] = 1.1 + 2.2 * m;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('aCol', new THREE.BufferAttribute(sc, 3));
  sg.setAttribute('aSize', new THREE.BufferAttribute(ss, 1));
  const starU = { uGain: { value: 1 }, uPx: { value: dpr } };
  const stars = new THREE.Points(
    sg,
    new THREE.ShaderMaterial({
      uniforms: starU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aCol; attribute float aSize; uniform float uPx; varying vec3 vC;
        void main(){ vC = aCol; gl_PointSize = aSize*uPx; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 vC; uniform float uGain;
        void main(){ float d = length(gl_PointCoord-.5)*2.; float a = smoothstep(1.,.25,d); gl_FragColor = vec4(vC*a*uGain, 1.); }`,
    }),
  );
  stars.frustumCulled = false;
  stars.renderOrder = -1;
  inertial.add(stars);

  // ---------- sun: a small hot disc the planet can hide, and its glare (drawn over everything in the backdrop)
  const discTex = tex(64, 64, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, '#fff');
    gr.addColorStop(0.55, '#fff');
    gr.addColorStop(0.75, 'rgba(255,255,255,.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
  });
  const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  sunDisc.scale.setScalar(1900 * Math.tan(0.75 * RAD) * 2);
  sunDisc.renderOrder = 1;
  const glareTex = tex(256, 256, (g, w) => {
    const c = w / 2;
    const gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.08, 'rgba(255,255,255,.5)');
    gr.addColorStop(0.3, 'rgba(255,255,255,.1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
  });
  const glare = new THREE.Sprite(new THREE.SpriteMaterial({ map: glareTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false }));
  glare.renderOrder = 8;
  // the handover flare: a long horizontal streak lying on the limb
  const streakTex = tex(256, 32, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.2, 'rgba(255,255,255,.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.save();
    g.translate(0, h / 2);
    g.scale(1, h / w);
    g.translate(0, -h / 2);
    g.fillStyle = gr;
    g.fillRect(0, -w, w, w * 3);
    g.restore();
  });
  const streak = new THREE.Sprite(new THREE.SpriteMaterial({ map: streakTex, color: 0x000000, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false }));
  streak.renderOrder = 8;
  space.add(sunDisc, glare, streak);

  // ---------- moon
  const moonTex = tex(512, 256, (g, w, h) => {
    const r2 = makeRnd(909);
    g.fillStyle = '#b9b4ab';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      // maria
      const x = r2() * w,
        y = h * (0.2 + 0.6 * r2()),
        rr = 16 + r2() * 46;
      const gr = g.createRadialGradient(x, y, rr * 0.2, x, y, rr);
      gr.addColorStop(0, 'rgba(70,72,80,.5)');
      gr.addColorStop(1, 'rgba(70,72,80,0)');
      g.fillStyle = gr;
      for (const dx of [-w, 0, w]) g.fillRect(x + dx - rr, y - rr, rr * 2, rr * 2);
    }
    for (let i = 0; i < 380; i++) {
      const x = r2() * w,
        y = r2() * h,
        rr = 1 + r2() * r2() * 9;
      g.strokeStyle = `rgba(235,232,225,${0.25 + 0.3 * r2()})`;
      g.lineWidth = Math.max(0.6, rr * 0.22);
      g.beginPath();
      g.arc(x, y, rr, 0, 7);
      g.stroke();
      g.fillStyle = `rgba(60,60,66,${0.12 + 0.2 * r2()})`;
      g.beginPath();
      g.arc(x + rr * 0.12, y + rr * 0.12, rr * 0.8, 0, 7);
      g.fill();
    }
    for (let i = 0; i < 5; i++) {
      // ray craters
      const x = r2() * w,
        y = h * (0.25 + 0.5 * r2());
      g.strokeStyle = 'rgba(245,243,238,.22)';
      g.lineWidth = 0.8;
      for (let k = 0; k < 16; k++) {
        const a = r2() * 7,
          l = 10 + r2() * 34;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.8);
        g.stroke();
      }
    }
  });
  const moonU = { uMap: { value: moonTex }, uSun: { value: new THREE.Vector3(1, 0, 0) } };
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(1, 40, 24),
    new THREE.ShaderMaterial({
      uniforms: moonU,
      vertexShader: `varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 vUv; varying vec3 vN; uniform sampler2D uMap; uniform vec3 uSun;
        void main(){ vec3 t = texture2D(uMap, vUv).rgb; float d = dot(normalize(vN), uSun);
          gl_FragColor = vec4(t*(smoothstep(-.02,.25,d)*(.5+.9*max(d,0.)) + .012)*vec3(1.,.97,.9), 1.); }`,
    }),
  );
  moon.scale.setScalar(1700 * Math.tan(1.55 * RAD));
  space.add(moon);

  // ---------- the neighbours: a small platform keeping station ahead of us, and its ferry
  const hull = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
  const wingTex = tex(64, 256, (g, w, h) => {
    g.fillStyle = '#16233f';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8f8256';
    g.lineWidth = 1.5;
    for (let y = 0; y <= h; y += 16) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    for (let x = 0; x <= w; x += 16) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
  });
  const wingMat = new THREE.MeshStandardMaterial({ map: wingTex, roughness: 0.3, metalness: 0.7, emissive: 0x0a1020, side: THREE.DoubleSide });
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 1.1), fog: false });
  const P = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };
  const cyl = (r, l, col, seg = 14) => tint(new THREE.CylinderGeometry(r, r, l, seg), col);
  const plat = new THREE.Group();
  {
    P(plat, cyl(1, 5.2, '#d9d6cf'), hull, 0, 0, 0, 0, 0, Math.PI / 2);
    P(plat, tint(new THREE.SphereGeometry(1.25, 16, 12), '#cfccc4'), hull, 3.2, 0, 0);
    P(plat, cyl(0.8, 2.6, '#bdb9b0'), hull, 3.2, 2.2, 0);
    P(plat, cyl(0.62, 1.0, '#8d8a84'), hull, 3.2, -1.6, 0); // docking port, facing down
    P(plat, tint(new THREE.TorusGeometry(0.66, 0.1, 6, 16), '#55524d'), hull, 3.2, -2.12, 0, Math.PI / 2);
    P(plat, cyl(0.7, 2.2, '#c9c5bc'), hull, -3.5, 0, 0, 0, 0, Math.PI / 2);
    P(plat, cyl(0.09, 14, '#77746e', 6), hull, -1, 0, 0, Math.PI / 2); // truss
    for (const s of [-1, 1]) {
      const wg = new THREE.PlaneGeometry(2.3, 5.6);
      P(plat, wg, wingMat, -1.0, 0.05, s * 4.6, 0, 0.5, 0).rotation.set(0.35, 0, 0.12 * s);
      P(plat, wg, wingMat, -1.0 + 2.5, 0.05, s * 4.6, 0, 0, 0).rotation.set(0.35, 0, 0.12 * s);
    }
    P(plat, tint(new THREE.BoxGeometry(1.5, 0.05, 3.2), '#e9e8e4'), hull, -3.6, 1.7, 0, 0, 0, 0.5); // radiator
    P(plat, cyl(0.03, 2.6, '#aaa7a0', 5), hull, -4.6, -0.9, 0.4, 0.3, 0, 0.4); // antenna
    P(plat, tint(new THREE.SphereGeometry(0.4, 10, 6, 0, 7, 0, 1.3), '#deddd8'), hull, -5.05, -2.0, 0.78, Math.PI, 0, 0.4);
    for (let i = 0; i < 5; i++) P(plat, new THREE.SphereGeometry(0.13, 6, 5), lampMat, -1.6 + i * 0.75, 0.25, 0.97); // lit portholes
    P(plat, new THREE.SphereGeometry(0.2, 6, 5), lampMat, 3.2, 0.4, 1.22);
  }
  mergeStatic(plat);
  // navigation lights breathe: one material each, their colour is animated
  const navR = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }),
    navG = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
  P(plat, new THREE.SphereGeometry(0.16, 6, 5), navR, -1, 0, -7.1);
  P(plat, new THREE.SphereGeometry(0.16, 6, 5), navG, -1, 0, 7.1);
  plat.userData.dyn = true;
  space.add(plat);

  const ferry = new THREE.Group();
  {
    P(ferry, cyl(0.62, 1.5, '#e4e1d9'), hull, 0, -0.9, 0);
    const cone = tint(new THREE.CylinderGeometry(0.3, 0.62, 0.8, 14), '#cfcbc2');
    P(ferry, cone, hull, 0, 0.25, 0);
    P(ferry, cyl(0.5, 0.5, '#4d4a46'), hull, 0, -1.9, 0);
    for (const s of [-1, 1]) P(ferry, new THREE.PlaneGeometry(2.4, 0.8), wingMat, s * 1.85, -1.2, 0, Math.PI / 2, 0, 0);
    P(ferry, new THREE.SphereGeometry(0.1, 6, 5), lampMat, 0, -0.5, 0.63);
  }
  mergeStatic(ferry);
  const ferryNav = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
  P(ferry, new THREE.SphereGeometry(0.11, 6, 5), ferryNav, 0, -2.2, 0);
  ferry.userData.dyn = true;
  space.add(ferry);
  const puffs = new Puffs(4, { color: 0xdfe8ff });
  puffs.mesh.renderOrder = 6;
  space.add(puffs.mesh);

  // ---------- meteor: one quad from tail to head, shaped in the shader
  const metU = { uK: { value: 0 }, uA: { value: 0 } };
  const meteor = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1, 1, 1),
    new THREE.ShaderMaterial({
      uniforms: metU,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 vUv; uniform float uK, uA;
        void main(){
          float x = clamp(vUv.x, 0., 1.), y = abs(vUv.y-.5)*2.;
          float head = exp(-pow((x-.96)/.022,2.))*exp(-y*y*6.);
          float tail = pow(x, 2.2)*exp(-y*y*(26.-18.*x))*smoothstep(1.,.95,x);
          float crumbs = step(.82, fract(sin(floor(x*46.)*91.7)*43758.5))*exp(-y*y*40.)*x*.6;
          vec3 c = vec3(.75,1.,.85)*head*9. + mix(vec3(1.4,.35,.08), vec3(1.,.9,.6), x*x)*(tail*2.2 + crumbs);
          gl_FragColor = vec4(c*uA, 1.);
        }`,
    }),
  );
  meteor.frustumCulled = false;
  meteor.renderOrder = 5;
  meteor.matrixAutoUpdate = false;
  space.add(meteor);

  const tmp = new THREE.Vector3(),
    tmp2 = new THREE.Vector3(),
    bx = new THREE.Vector3(),
    by = new THREE.Vector3(),
    bz = new THREE.Vector3();

  /** Put the meteor on the arc from direction a to direction b (unit vectors from the planet centre), head at k. */
  function setMeteor(C, a, b, k, alpha) {
    metU.uA.value = alpha;
    if (alpha <= 0) {
      meteor.matrix.makeScale(0, 0, 0);
      return;
    }
    const kt = Math.max(0, k - 0.3);
    tmp.copy(a).lerp(b, k).normalize().multiplyScalar(R * 1.012).add(C); // head
    tmp2.copy(a).lerp(b, kt).normalize().multiplyScalar(R * 1.014).add(C); // tail
    bx.copy(tmp).sub(tmp2);
    bz.copy(tmp).sub(C).normalize();
    by.crossVectors(bz, bx).normalize().multiplyScalar(4.2);
    bz.multiplyScalar(1);
    tmp.add(tmp2).multiplyScalar(0.5);
    meteor.matrix.makeBasis(bx, by, bz).setPosition(tmp);
    meteor.matrixWorldNeedsUpdate = true;
  }

  return { inertial, mwMat, starU, sunDisc, glare, streak, moon, moonU, plat, ferry, puffs, navR, navG, ferryNav, lampMat, setMeteor };
}
