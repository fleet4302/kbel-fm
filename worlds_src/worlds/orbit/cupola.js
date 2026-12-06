// Orbit: the cupola. A shallow bay of seven windows (one round, six trapezoids) in painted aluminium,
// its padded collar and the module wall around it, the glass, the light that comes through it and the
// dust that hangs in that light. Everything is built in the cupola's own frame (axis along -z) and the
// whole group is tipped up a little so the round window sits in the top third of a phone screen.
import * as THREE from 'three';
import { makeRnd, tex, rbox, Boxes, tint, lerp, smooth, clamp } from '../../kit.js';
import { RAD } from './planet.js';
import { buildProps } from './props.js';

export const G = {
  tilt: 9 * RAD,
  zT: -2.3, // plane of the round window
  zB: -1.9, // base of the bay
  zN: -1.42, // where the collar meets the module wall
  rT: 0.5, // clear radius of the round window
  aT: 0.7, // circumradius of the top hexagon
  aB: 1.14, // and of the base hexagon
  rC: 1.2, // collar radius
};

/** Closed path through `pts` ([x, y] pairs) with corners rounded to radius r. */
function roundPoly(path, pts, r) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n],
      p1 = pts[i],
      p2 = pts[(i + 1) % n];
    const d0 = Math.hypot(p0[0] - p1[0], p0[1] - p1[1]),
      d1 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const a = [p1[0] + ((p0[0] - p1[0]) / d0) * r, p1[1] + ((p0[1] - p1[1]) / d0) * r],
      b = [p1[0] + ((p2[0] - p1[0]) / d1) * r, p1[1] + ((p2[1] - p1[1]) / d1) * r];
    if (i === 0) path.moveTo(a[0], a[1]);
    else path.lineTo(a[0], a[1]);
    path.quadraticCurveTo(p1[0], p1[1], b[0], b[1]);
  }
  path.closePath();
  return path;
}

export function buildCupola(S) {
  const { ctx, scene } = S;
  const rnd = makeRnd(2207);
  const cup = new THREE.Group();
  cup.rotation.x = G.tilt;
  scene.add(cup);
  S.cup = cup;

  // ---------- lights: the sun through the glass, the planet's own glow, one warm lamp, the grow light
  const hemi = new THREE.HemisphereLight(0xfff0e2, 0x7f90aa, 0.5);
  const sunL = new THREE.DirectionalLight(0xffffff, 0);
  sunL.castShadow = true;
  sunL.shadow.mapSize.setScalar(ctx.quality.shadowSize(2048));
  sunL.shadow.autoUpdate = false;
  Object.assign(sunL.shadow.camera, { left: -1.7, right: 1.7, top: 1.7, bottom: -1.7, near: 0.5, far: 9 });
  sunL.shadow.bias = -0.0006;
  sunL.shadow.normalBias = 0.006;
  sunL.target.position.set(0, -0.35, -1.75);
  const shine = new THREE.DirectionalLight(0xffffff, 0);
  shine.target.position.set(0, 0, -1.2);
  const lamp = new THREE.PointLight(0xffc694, 1, 6, 1.6);
  lamp.position.set(0.95, -0.55, -0.75);
  const grow = new THREE.PointLight(0xff6ad8, ctx.quality.lights ? 0.05 : 0, 0.75, 1.8);
  scene.add(hemi, sunL, sunL.target, shine, shine.target, lamp);

  // ---------- materials
  const scuff = tex(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#d2d3d0';
      g.fillRect(0, 0, w, h);
      const r2 = makeRnd(51);
      for (let i = 0; i < 2600; i++) {
        const v = 195 + r2() * 40;
        g.fillStyle = `rgba(${v},${v},${v - 3},.35)`;
        g.fillRect(r2() * w, r2() * h, 1 + r2() * 2, 1);
      }
      for (let i = 0; i < 46; i++) {
        g.strokeStyle = `rgba(${r2() < 0.5 ? '90,90,92' : '240,240,238'},${0.08 + 0.14 * r2()})`;
        g.lineWidth = 0.6 + r2();
        const x = r2() * w,
          y = r2() * h,
          a = r2() * 7,
          l = 6 + r2() * 30;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
    },
    [3, 3],
  );
  const frameMat = new THREE.MeshStandardMaterial({ map: scuff, color: 0xe2e3e1, roughness: 0.5, metalness: 0.18 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.75, metalness: 0.1 });
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08 });
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.85 });
  const fabricTex = tex(
    512,
    512,
    (g, w, h) => {
      g.fillStyle = '#d9d5cb';
      g.fillRect(0, 0, w, h);
      const r2 = makeRnd(52);
      for (let i = 0; i < 9000; i++) {
        const v = 190 + r2() * 45;
        g.fillStyle = `rgba(${v},${v - 3},${v - 10},.3)`;
        g.fillRect(r2() * w, r2() * h, 2, 1);
      }
      // quilted panels: seams, stitches, the odd velcro square and stencilled label
      g.strokeStyle = 'rgba(70,66,58,.5)';
      g.lineWidth = 3;
      for (const x of [0, w / 2]) {
        g.beginPath();
        g.moveTo(x + 2, 0);
        g.lineTo(x + 2, h);
        g.stroke();
      }
      for (const y of [0, h / 2]) {
        g.beginPath();
        g.moveTo(0, y + 2);
        g.lineTo(w, y + 2);
        g.stroke();
      }
      g.strokeStyle = 'rgba(245,243,238,.7)';
      g.lineWidth = 1;
      g.setLineDash([5, 4]);
      for (const x of [10, w / 2 - 8, w / 2 + 10, w - 8]) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, h);
        g.stroke();
      }
      for (const y of [10, h / 2 - 8, h / 2 + 10, h - 8]) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
      g.setLineDash([]);
      for (const [x, y, c] of [
        [60, 70, '#2c4f86'],
        [330, 120, '#3a3a3a'],
        [120, 360, '#3a3a3a'],
        [400, 400, '#2c4f86'],
      ]) {
        g.fillStyle = c;
        g.fillRect(x, y, 46, 30);
        g.fillStyle = 'rgba(255,255,255,.08)';
        for (let k = 0; k < 60; k++) g.fillRect(x + r2() * 46, y + r2() * 30, 1, 1);
      }
    },
    [-10, 2],
  );
  const fabric = new THREE.MeshStandardMaterial({ map: fabricTex, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  const M = { frameMat, rubber, paint, metal, fabric };

  const add = (geo, mat, parent = cup) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const rivets = new Boxes(metal, tint(new THREE.SphereGeometry(1, 7, 5), '#b9bbbd'));

  // ---------- the round window
  const hexPts = (a, rot = 0) => [...Array(6)].map((_, k) => [a * Math.cos(k * 60 * RAD + rot), a * Math.sin(k * 60 * RAD + rot)]);
  {
    const sh = new THREE.Shape();
    roundPoly(sh, hexPts(G.aT + 0.012), 0.03);
    const hole = new THREE.Path();
    hole.absarc(0, 0, G.rT, 0, Math.PI * 2, true);
    sh.holes.push(hole);
    const top = add(new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 48 }), frameMat);
    top.rotation.x = Math.PI;
    top.position.z = G.zT;
    const gk = add(new THREE.TorusGeometry(G.rT + 0.004, 0.017, 8, 72), rubber);
    gk.position.z = G.zT + 0.004;
    const ring = add(new THREE.TorusGeometry(G.rT + 0.06, 0.012, 6, 72), frameMat); // raised bezel
    ring.position.z = G.zT + 0.01;
    for (let i = 0; i < 24; i++) {
      const a = ((i + 0.5) / 24) * Math.PI * 2;
      rivets.add(Math.cos(a) * (G.rT + 0.105), Math.sin(a) * (G.rT + 0.105), G.zT + 0.01, 0.0075, 0.0075, 0.005);
    }
  }

  // ---------- the six trapezoid windows
  const paneGeos = [];
  const faces = [];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const apT = G.aT * Math.cos(30 * RAD),
    apB = G.aB * Math.cos(30 * RAD);
  const Ls = Math.hypot(apB - apT, G.zT - G.zB);
  for (let i = 0; i < 6; i++) {
    const phi = (i * 60 + 30) * RAD;
    const u = V(-Math.sin(phi), Math.cos(phi), 0);
    const mT = V(apT * Math.cos(phi), apT * Math.sin(phi), G.zT),
      mB = V(apB * Math.cos(phi), apB * Math.sin(phi), G.zB);
    const v = mT.clone().sub(mB).normalize();
    const n = u.clone().cross(v); // into the cabin
    const c = mT.clone().add(mB).multiplyScalar(0.5);
    const basis = new THREE.Matrix4().makeBasis(u.clone().negate(), v, n.clone().negate()).setPosition(c);
    const wB = G.aB / 2,
      wT = G.aT / 2,
      hh = Ls / 2;
    const wAt = (y) => lerp(wB, wT, (y + hh) / Ls);
    const outer = [
      [-wB, -hh],
      [wB, -hh],
      [wT, hh],
      [-wT, hh],
    ];
    const inset = (fs, fb, ft) => {
      const y0 = -hh + fb,
        y1 = hh - ft;
      return [
        [-(wAt(y0) - fs), y0],
        [wAt(y0) - fs, y0],
        [wAt(y1) - fs, y1],
        [-(wAt(y1) - fs), y1],
      ];
    };
    const sh = new THREE.Shape();
    roundPoly(sh, outer, 0.004);
    const holePts = inset(0.082, 0.07, 0.062);
    sh.holes.push(roundPoly(new THREE.Path(), holePts.slice().reverse(), 0.05));
    const slab = add(new THREE.ExtrudeGeometry(sh, { depth: 0.058, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.007, bevelSegments: 2, curveSegments: 8 }), frameMat);
    slab.applyMatrix4(basis);
    // gasket round the glass
    const gs = new THREE.Shape();
    roundPoly(gs, inset(0.074, 0.062, 0.054), 0.056);
    gs.holes.push(roundPoly(new THREE.Path(), inset(0.094, 0.082, 0.074).reverse(), 0.042));
    const gasket = add(new THREE.ExtrudeGeometry(gs, { depth: 0.014, bevelEnabled: false, curveSegments: 6 }), rubber);
    gasket.applyMatrix4(basis);
    gasket.position.addScaledVector(n, 0.006);
    const pg = new THREE.ShapeGeometry(roundPoly(new THREE.Shape(), inset(0.086, 0.074, 0.066), 0.046), 6);
    pg.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, 0.035));
    pg.applyMatrix4(basis);
    paneGeos.push(pg);
    // rivets along the four bars
    const bars = [
      [inset(0.04, 0.034, 0.03)[0], inset(0.04, 0.034, 0.03)[1]],
      [inset(0.04, 0.034, 0.03)[1], inset(0.04, 0.034, 0.03)[2]],
      [inset(0.04, 0.034, 0.03)[2], inset(0.04, 0.034, 0.03)[3]],
      [inset(0.04, 0.034, 0.03)[3], inset(0.04, 0.034, 0.03)[0]],
    ];
    const p = V(0, 0, 0);
    for (const [a, b] of bars) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]),
        cnt = Math.max(2, Math.round(len / 0.085));
      for (let k = 0; k < cnt; k++) {
        const s = (k + 0.5) / cnt;
        p.set(lerp(a[0], b[0], s), lerp(a[1], b[1], s), -0.008).applyMatrix4(basis);
        rivets.add(p.x, p.y, p.z, 0.0068, 0.0068, 0.0045);
      }
    }
    faces.push({ phi, u, v, n, c, basis, hh, wAt, Ls });
  }

  // ribs over the joints between windows, each with the crank that works its shutter
  const ribGeo = tint(rbox(0.07, 1, 0.045, 0.014), '#e9e7e1');
  const ribs = [];
  for (let k = 0; k < 6; k++) {
    const a = k * 60 * RAD;
    const Tk = V(G.aT * Math.cos(a), G.aT * Math.sin(a), G.zT),
      Bk = V(G.aB * Math.cos(a), G.aB * Math.sin(a), G.zB);
    const y = Tk.clone().sub(Bk);
    const len = y.length();
    y.normalize();
    const nIn = faces[k].n.clone().add(faces[(k + 5) % 6].n).normalize();
    const x = y.clone().cross(nIn).normalize();
    const z = x.clone().cross(y);
    const bm = new THREE.Matrix4().makeBasis(x, y, z).setPosition(Tk.clone().add(Bk).multiplyScalar(0.5).addScaledVector(z, 0.012));
    const rib = add(ribGeo.clone().scale(1, len * 0.94, 1), paint);
    rib.applyMatrix4(bm);
    const knob = new THREE.Group();
    const kb = add(tint(new THREE.CylinderGeometry(0.036, 0.04, 0.03, 20), '#2b2d31'), paint, knob);
    kb.rotation.x = Math.PI / 2;
    kb.position.z = 0.04;
    const kc = add(tint(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 16), '#c99a2e'), metal, knob);
    kc.rotation.x = Math.PI / 2;
    kc.position.z = 0.06;
    const kh = add(tint(rbox(0.085, 0.014, 0.012, 0.005), '#c7c9cb'), metal, knob);
    kh.position.set(0.02, 0, 0.066);
    kh.rotation.z = rnd() * 3;
    knob.applyMatrix4(bm);
    knob.position.addScaledVector(y, (k % 2 ? 0.1 : -0.06) + 0.02);
    cup.add(knob);
    ribs.push({ bm, x, y, z, len, Tk, Bk });
  }

  // ---------- base flange, padded collar, module wall
  {
    const sh = new THREE.Shape();
    sh.absarc(0, 0, G.rC + 0.012, 0, Math.PI * 2, false);
    sh.holes.push(roundPoly(new THREE.Path(), hexPts(G.aB - 0.012).reverse(), 0.02));
    const fl = add(new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false, curveSegments: 64 }), frameMat);
    fl.position.z = G.zB - 0.004;
    for (let i = 0; i < 48; i++) {
      const a = ((i + 0.5) / 48) * Math.PI * 2;
      rivets.add(Math.cos(a) * (G.rC - 0.045), Math.sin(a) * (G.rC - 0.045), G.zB + 0.02, 0.0075, 0.0075, 0.005);
    }
    const prof = [
      [G.rC - 0.006, G.zB + 0.015],
      [G.rC, G.zB + 0.04],
      [G.rC, G.zN - 0.07],
      [G.rC + 0.012, G.zN - 0.03],
      [G.rC + 0.045, G.zN - 0.005],
      [G.rC + 0.1, G.zN],
      [2.1, G.zN + 0.02],
      [3.6, G.zN + 0.7],
    ].map((p) => new THREE.Vector2(p[0], p[1]));
    const lg = new THREE.LatheGeometry(prof, 72);
    lg.rotateX(Math.PI / 2);
    lg.computeVertexNormals();
    const collar = add(lg, fabric);
    collar.castShadow = false;
    // two aluminium trim rings where the padding starts and ends
    for (const [r, z, tube] of [
      [G.rC - 0.004, G.zB + 0.045, 0.01],
      [G.rC + 0.05, G.zN - 0.004, 0.014],
    ]) {
      const t = add(new THREE.TorusGeometry(r, tube, 6, 96), frameMat);
      t.position.z = z;
    }
  }
  rivets.build(cup);

  // ---------- handrails on the collar (blue anodised, with standoffs)
  const railMat = paint;
  const rail = (a0, a1, z) => {
    const r = G.rC - 0.07;
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const a = lerp(a0, a1, i / 14) * RAD;
      pts.push(V(Math.cos(a) * r, Math.sin(a) * r, z));
    }
    add(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.013, 8), '#2f62c4'), railMat);
    for (const a of [a0 + 2, a1 - 2]) {
      const st = add(tint(new THREE.CylinderGeometry(0.011, 0.014, 0.075, 8), '#9ea1a6'), metal);
      st.position.set(Math.cos(a * RAD) * (r + 0.035), Math.sin(a * RAD) * (r + 0.035), z);
      st.rotation.z = a * RAD + Math.PI / 2;
    }
  };
  rail(-158, -122, -1.6);
  rail(-58, -22, -1.6);
  rail(22, 58, -1.6);
  rail(122, 158, -1.6);

  // ---------- glass: one faint layer of smudges and reflections over every pane
  const smudge = tex(
    512,
    512,
    (g, w, h) => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      const r2 = makeRnd(53);
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 26; i++) {
        // wipe arcs
        g.strokeStyle = `rgba(255,255,255,${0.02 + 0.035 * r2()})`;
        g.lineWidth = 6 + r2() * 26;
        g.beginPath();
        g.arc(r2() * w, r2() * h, 60 + r2() * 220, r2() * 7, r2() * 7);
        g.stroke();
      }
      for (let i = 0; i < 9; i++) {
        // fingerprints
        const x = r2() * w,
          y = r2() * h;
        for (let k = 0; k < 7; k++) {
          g.strokeStyle = 'rgba(255,255,255,.06)';
          g.lineWidth = 1;
          g.beginPath();
          g.ellipse(x, y, 3 + k * 2, 4 + k * 2.6, 0.5, 0, 7);
          g.stroke();
        }
      }
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(255,255,255,${0.06 + 0.2 * r2() * r2()})`;
        g.fillRect(r2() * w, r2() * h, 1, 1);
      }
    },
    [1.4, 1.4],
  );
  const glassMat = new THREE.MeshBasicMaterial({ map: smudge, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0x000000, fog: false });
  {
    const cg = new THREE.CircleGeometry(G.rT + 0.012, 48);
    cg.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, G.zT - 0.035));
    const uv = cg.attributes.uv; // world-size mapping like the shape panes
    for (let i = 0; i < uv.count; i++) uv.setXY(i, cg.attributes.position.getX(i), cg.attributes.position.getY(i));
    for (const g of [cg, ...paneGeos]) {
      const m = new THREE.Mesh(g, glassMat);
      m.userData.noAO = true;
      m.renderOrder = 3;
      cup.add(m);
    }
  }

  // ---------- dust in the sunbeam
  const ND = ctx.quality.count(140);
  const dp = new Float32Array(ND * 3),
    ds = new Float32Array(ND);
  for (let i = 0; i < ND; i++) {
    dp.set([(rnd() - 0.5) * 1.3, -0.75 + rnd() * 1.1, -0.7 - rnd() * 1.05], i * 3);
    ds[i] = rnd();
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  dg.setAttribute('aSeed', new THREE.BufferAttribute(ds, 1));
  const dustU = { uTime: { value: 0 }, uCol: { value: new THREE.Color(0, 0, 0) }, uPx: { value: ctx.renderer.getPixelRatio() } };
  const dust = new THREE.Points(
    dg,
    new THREE.ShaderMaterial({
      uniforms: dustU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aSeed; uniform float uTime, uPx; varying float vA;
        void main(){ vec3 p = position; float s = aSeed*40.;
          p += vec3(sin(uTime*.11+s), sin(uTime*.07+s*1.7), sin(uTime*.09+s*2.3))*.06;
          vA = .35 + .65*pow(.5+.5*sin(uTime*(.5+aSeed)+s*3.), 3.);
          vec4 mv = modelViewMatrix*vec4(p,1.); gl_PointSize = uPx*(.9+1.3*aSeed)/max(-mv.z,.5); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uCol; varying float vA;
        void main(){ float d = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(uCol*vA*smoothstep(1.,.2,d), 1.); }`,
    }),
  );
  dust.frustumCulled = false;
  scene.add(dust);

  const props = buildProps(S, { M, add, faces, ribs, rnd, grow });

  // the portal: the base ring of the bay, as the camera sees it
  cup.updateMatrixWorld(true);
  const portal = new THREE.Box3();
  for (let k = 0; k < 12; k++) {
    const a = k * 30 * RAD;
    portal.expandByPoint(V(Math.cos(a) * G.rC, Math.sin(a) * G.rC, G.zB).applyMatrix4(cup.matrixWorld));
    portal.expandByPoint(V(Math.cos(a) * G.aT, Math.sin(a) * G.aT, G.zT).applyMatrix4(cup.matrixWorld));
  }

  const axis = V(0, 0, -1).applyAxisAngle(V(1, 0, 0), G.tilt);
  const lastSun = V(0, 1, 0),
    c1 = new THREE.Color();
  function update(t, dt, env, o) {
    // direct sun: only while it stands in the opening of the bay
    const into = smooth(Math.cos(52 * RAD), Math.cos(34 * RAD), o.sun.dot(axis)) * o.sunUp;
    sunL.color.copy(o.cT);
    sunL.intensity = 2.0 * into;
    sunL.position.copy(sunL.target.position).addScaledVector(o.sun, 4.5);
    if (into > 0.004 && lastSun.angleTo(o.sun) > 0.0018) {
      lastSun.copy(o.sun);
      sunL.shadow.needsUpdate = true;
    }
    // planet-shine comes up through the windows from the ground ahead
    c1.setRGB(0.62, 0.78, 1.0).lerp(o.cT, 0.55 * o.tw);
    shine.color.copy(c1);
    shine.intensity = 0.1 + 1.5 * o.dayAhead + 0.35 * o.tw;
    shine.position.set(0, -1.2, -4.2);
    // the lamp: a little warmer and fuller with music, one swell on a handover
    lamp.intensity = (0.85 + 0.25 * o.energy + 0.05 * Math.sin(t * 0.7) * o.energy + 0.5 * o.pulse) * lerp(1, 0.8, o.dayAhead);
    hemi.intensity = 0.3 + 0.2 * o.dayAhead + 0.1 * o.pulse;
    glassMat.color.setRGB(1, 0.8, 0.6).multiplyScalar(0.1 + 0.05 * o.energy).add(c1.copy(o.cT).multiplyScalar(0.9 * into + 0.25 * o.sunUp));
    dustU.uTime.value = t;
    dustU.uCol.value.copy(o.cT).multiplyScalar(0.9 * into).add(c1.setRGB(0.5, 0.3, 0.16).multiplyScalar(0.12 + 0.1 * o.energy));
    props.update(t, dt, env, o, into);
  }
  return { update, portal };
}
