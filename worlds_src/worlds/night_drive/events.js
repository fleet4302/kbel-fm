// Night drive: what comes and goes. Oncoming traffic and a car far ahead, the motorbike that overtakes,
// the tunnel (a tiled tube through a headland, sodium strips sweeping over the cabin), rain in the headlights.
import * as THREE from 'three';
import { makeRnd, tex, tint, mergeStatic, smooth, clamp } from '../../kit.js';
import { bendPatch, Glows, loft, TAU, ROAD, F, fbm } from './shared.js';

export const TUNNEL_LEN = 320;
const ONCOMING = [
  { period: 23, off: 4, col: 0x8a8f96 },
  { period: 37, off: 21, col: 0x7a2f2a },
  { period: 61, off: 40, col: 0x2a3a52 },
];
const ONC_SPEED = 43, // closing speed, m/s
  ONC_START = -480;
/** Seconds into its pass for oncoming car i at time t (it is on the road while this is 0..12). */
const oncT = (i, t) => (((t + ONCOMING[i].off) % ONCOMING[i].period) + ONCOMING[i].period) % ONCOMING[i].period;

function tunnelTexture() {
  return tex(
    256,
    512,
    (g, w, h) => {
      const r = makeRnd(606);
      // v runs up the wall and over the vault: cream tiles to shoulder height, then sooty concrete
      g.fillStyle = '#4a4640';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 500; i++) {
        g.fillStyle = `rgba(${20 + r() * 50},${20 + r() * 45},${18 + r() * 40},0.3)`;
        g.fillRect(r() * w, r() * h * 0.72, 4 + r() * 30, 2 + r() * 9);
      }
      const y0 = h * 0.72;
      for (let y = y0; y < h; y += 16)
        for (let x = 0; x < w; x += 32) {
          const v = 190 + r() * 40;
          g.fillStyle = `rgb(${v},${v - 8},${v - 30})`;
          g.fillRect(x + 1, y + 1, 30, 14);
          if (r() < 0.06) {
            g.fillStyle = '#6a6458';
            g.fillRect(x + 1, y + 1, 30, 14); // a tile gone
          }
        }
      g.fillStyle = '#1f6f78';
      g.fillRect(0, y0 - 6, w, 8);
      // grime rising from the kerb and streaks down from the vault
      const gr = g.createLinearGradient(0, h, 0, h - 60);
      gr.addColorStop(0, 'rgba(20,18,14,0.75)');
      gr.addColorStop(1, 'rgba(20,18,14,0)');
      g.fillStyle = gr;
      g.fillRect(0, h - 60, w, 60);
      for (let i = 0; i < 26; i++) {
        g.fillStyle = `rgba(25,20,14,${0.1 + 0.25 * r()})`;
        g.fillRect(r() * w, y0 - 20, 2 + r() * 7, 40 + r() * 110);
      }
    },
    [1, 1],
  );
}

/** A plain saloon of no particular make: enough shape to catch the lamps as it goes by. */
function saloon(colour, propMat) {
  const grp = new THREE.Group();
  const add = (w, h, d, c, x, y, z) => {
    const m = new THREE.Mesh(tint(new THREE.BoxGeometry(w, h, d, 1, 1, 1), c), propMat);
    m.position.set(x, y, z);
    grp.add(m);
    return m;
  };
  add(1.78, 0.5, 4.4, colour, 0, 0.62, 0);
  add(1.7, 0.16, 4.5, 0x1a1c20, 0, 0.36, 0);
  add(1.52, 0.48, 2.1, 0x10141a, 0, 1.1, 0.25); // glass house
  add(1.56, 0.06, 1.9, colour, 0, 1.36, 0.25);
  [-1.35, 1.4].forEach((z) =>
    [-0.82, 0.82].forEach((x) => {
      const wh = new THREE.Mesh(tint(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 12), 0x0c0d0f), propMat);
      wh.rotation.z = Math.PI / 2;
      wh.position.set(x, 0.33, z);
      grp.add(wh);
    }),
  );
  mergeStatic(grp);
  grp.userData.dyn = true;
  grp.traverse((o) => (o.frustumCulled = false));
  return grp;
}

export function buildEvents(S, road) {
  const { backdrop, U, ctx } = S;
  U.uTunZ = F(1e5);
  // vehicles use the roadside's prop material: bent in the shader and lit by the lamps they pass under
  const propMat = bendPatch(new THREE.MeshLambertMaterial({ vertexColors: true }), U, { key: 'veh', cut: true });
  const glows = new Glows(U, { scrolled: false, minPx: 1.8 });

  // ---------- oncoming cars (three, on unrelated periods) and the car we never quite catch
  const onc = ONCOMING.map((o) => {
    const g = saloon(o.col, propMat);
    g.rotation.y = Math.PI;
    backdrop.add(g);
    return { g, hl: [glows.add(0, 0, 0, 1.2, 0xfff0d0, 0, 0, 0), glows.add(0, 0, 0, 1.2, 0xfff0d0, 0, 0, 0)], spill: glows.add(0, 0, 0, 5, 0xffe6c0, 0, 0, 0) };
  });
  const lead = { g: saloon(0x3a3f46, propMat), tl: [glows.add(0, 0, 0, 0.7, 0xff1a10, 0, 0, 0), glows.add(0, 0, 0, 0.7, 0xff1a10, 0, 0, 0)] };
  backdrop.add(lead.g);

  // ---------- the motorbike: a cafe racer and a rider tucked in, one red lamp
  const bike = new THREE.Group();
  {
    const add = (g, c, x, y, z, rx = 0, rz = 0) => {
      const m = new THREE.Mesh(tint(g, c), propMat);
      m.position.set(x, y, z);
      m.rotation.set(rx, 0, rz);
      bike.add(m);
      return m;
    };
    const wheelG = () => new THREE.TorusGeometry(0.3, 0.085, 8, 18).rotateY(Math.PI / 2);
    add(wheelG(), 0x0b0b0d, 0, 0.385, 0.72);
    add(wheelG(), 0x0b0b0d, 0, 0.385, -0.74);
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 12).rotateZ(Math.PI / 2), 0x8a8f94, 0, 0.385, 0.72);
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 12).rotateZ(Math.PI / 2), 0x8a8f94, 0, 0.385, -0.74);
    add(new THREE.BoxGeometry(0.3, 0.34, 0.6), 0x2a2c30, 0, 0.55, 0.02); // engine
    add(new THREE.SphereGeometry(0.2, 12, 8).scale(0.85, 0.7, 1.5), 0x7a1f1f, 0, 0.88, -0.16); // tank
    add(new THREE.BoxGeometry(0.26, 0.09, 0.62), 0x15120f, 0, 0.86, 0.42); // seat
    add(new THREE.BoxGeometry(0.2, 0.12, 0.26), 0x7a1f1f, 0, 0.9, 0.78); // tail hump
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 6), 0x9aa0a6, 0.14, 0.42, 0.5, Math.PI / 2); // exhaust
    add(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 6), 0x9aa0a6, 0.09, 0.72, -0.62, -0.42);
    add(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 6), 0x9aa0a6, -0.09, 0.72, -0.62, -0.42);
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6).rotateZ(Math.PI / 2), 0x202226, 0, 1.02, -0.5); // bars
    // the rider: leather jacket, open-face helmet, a rucksack
    add(new THREE.CapsuleGeometry(0.17, 0.42, 4, 10), 0x1c1a1a, 0, 1.24, 0.22, -0.6);
    add(new THREE.SphereGeometry(0.135, 14, 10), 0xd8d2c0, 0, 1.6, -0.06);
    add(new THREE.BoxGeometry(0.2, 0.05, 0.02), 0x101012, 0, 1.6, -0.19);
    add(new THREE.BoxGeometry(0.28, 0.34, 0.16), 0x5a4a32, 0, 1.3, 0.42, -0.55); // rucksack
    [-1, 1].forEach((s) => {
      add(new THREE.CapsuleGeometry(0.055, 0.5, 3, 8), 0x1c1a1a, s * 0.22, 1.24, -0.2, -1.05, s * 0.12); // arm
      add(new THREE.CapsuleGeometry(0.075, 0.46, 3, 8), 0x232a3a, s * 0.19, 0.86, 0.12, 1.1, s * -0.1); // thigh
      add(new THREE.CapsuleGeometry(0.06, 0.42, 3, 8), 0x232a3a, s * 0.2, 0.52, 0.2, -0.25); // shin
    });
    mergeStatic(bike);
    bike.userData.dyn = true;
    bike.traverse((o) => (o.frustumCulled = false));
    backdrop.add(bike);
  }
  const bikeTail = glows.add(0, 0, 0, 0.55, 0xff1408, 0, 0, 0),
    bikeHead = glows.add(0, 0, 0, 3.2, 0xffe9c4, 0, 0, 0);

  // ---------- the tunnel
  const tunnel = new THREE.Group();
  tunnel.userData.dyn = true;
  backdrop.add(tunnel);
  const tOpts = { scroll: U.uTunZ, cut: false, key: 'tun' };
  const tubeMat = bendPatch(new THREE.MeshLambertMaterial({ map: tunnelTexture(), side: THREE.DoubleSide }), U, tOpts);
  const hillMat = bendPatch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), U, tOpts);
  const stripMat = bendPatch(new THREE.MeshBasicMaterial({ color: 0xffffff }), U, tOpts);
  const tProp = bendPatch(new THREE.MeshLambertMaterial({ vertexColors: true }), U, tOpts);
  const tPropD = bendPatch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), U, tOpts);
  const exitMat = bendPatch(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 2.2, 0.8) }), U, { ...tOpts, key: 'tunexit' });
  {
    const XL = ROAD.left + 0.55,
      XR = ROAD.right - 0.3,
      SPRING = 3.3,
      CROWN = 6.0;
    const prof = [[XL, 0]];
    prof.push([XL, SPRING]);
    for (let i = 1; i < 10; i++) {
      const a = Math.PI - (i / 10) * Math.PI,
        cx = (XL + XR) / 2,
        rx = (XR - XL) / 2;
      prof.push([cx + Math.cos(a) * rx, SPRING + Math.sin(a) * (CROWN - SPRING)]);
    }
    prof.push([XR, SPRING], [XR, 0]);
    const rows = [];
    for (let z = 0; z >= -TUNNEL_LEN - 0.01; z -= 5) rows.push(prof.map((p) => [p[0], p[1], z]));
    const g = loft(rows, { uvScale: [1 / 6, 1 / 4] });
    // v: 1 at the kerb on both sides, 0 at the crown, so tiles sit low on each wall
    const uv = g.attributes.uv,
      n = prof.length;
    for (let i = 0; i < uv.count; i++) {
      const j = i % n,
        k = Math.abs(j / (n - 1) - 0.5) * 2;
      uv.setXY(i, uv.getY(i), k > 0.82 ? 0.28 * (1 - (k - 0.82) / 0.18) : 0.28 + ((0.82 - k) / 0.82) * 0.72);
    }
    const tube = new THREE.Mesh(g, tubeMat);
    tunnel.add(tube);
    // the hill it goes through: two portal faces with the arch cut out, and the ground over the top
    const C = new THREE.Color();
    const face = (z, flip) => {
      const sh = new THREE.Shape();
      sh.moveTo(-90, -60);
      sh.lineTo(110, -60);
      sh.lineTo(110, 14);
      for (let i = 0; i <= 20; i++) {
        const x = 110 - i * 10;
        sh.lineTo(x, hillTop(x, 0));
      }
      sh.lineTo(-90, -60);
      const hole = new THREE.Path();
      hole.moveTo(prof[0][0], prof[0][1]);
      prof.slice(1).forEach((p) => hole.lineTo(p[0], p[1]));
      hole.lineTo(prof[0][0], prof[0][1]);
      sh.holes.push(hole);
      const fg = new THREE.ShapeGeometry(sh);
      const p = fg.attributes.position,
        col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          near = Math.max(0, 1 - Math.hypot(x - (XL + XR) / 2, y - 3) / 9);
        C.set(0x6d6257).lerp(new THREE.Color(0xa09a90), near);
        col.set([C.r, C.g, C.b], i * 3);
      }
      fg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(fg, hillMat);
      m.position.z = z;
      tunnel.add(m);
      // a concrete collar round the mouth
      const ring = prof.map((q) => [q[0], q[1], 0]);
      const outer = prof.map((q, i) => {
        const cx = (XL + XR) / 2,
          dx = q[0] - cx,
          dy = Math.max(q[1] - 2.4, 0),
          l = Math.hypot(dx, dy) || 1;
        return [q[0] + (dx / l) * 0.7, q[1] === 0 ? 0 : q[1] + (dy / l) * 0.7, 0];
      });
      const cg = tint(loft([ring.map((q) => [q[0], q[1], flip ? -0.5 : 0.5]), outer.map((q) => [q[0], q[1], flip ? -0.5 : 0.5])]), 0xb5b0a6);
      const cm = new THREE.Mesh(cg, hillMat);
      cm.position.z = z;
      tunnel.add(cm);
      const lip = tint(loft([ring.map((q) => [q[0], q[1], flip ? -0.5 : 0.5]), ring.map((q) => [q[0], q[1], 0])]), 0x8f8a80);
      const lm = new THREE.Mesh(lip, hillMat);
      lm.position.z = z;
      tunnel.add(lm);
    };
    function hillTop(x, z) {
      const along = Math.min(1, Math.min(-z + 6, z + TUNNEL_LEN + 6) / 60);
      return 13 + 30 * Math.max(0, 1 - Math.pow((x - 14) / 96, 2)) * (0.6 + 0.4 * fbm(x * 0.03 + 2, z * 0.02)) + 28 * Math.max(0, along) * (0.5 + 0.5 * fbm(x * 0.02, z * 0.015 + 5)) - Math.max(0, -x - 20) * 0.9;
    }
    face(0, false);
    face(-TUNNEL_LEN, true);
    const rowsT = [];
    for (let z = 0; z >= -TUNNEL_LEN - 0.01; z -= 20) {
      const row = [];
      for (let x = -90; x <= 110; x += 20) row.push([x, x <= -90 ? -60 : hillTop(x, z), z]);
      rowsT.push(row);
    }
    const tg = loft(rowsT);
    {
      const p = tg.attributes.position,
        col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        C.set(0x5c6344).lerp(new THREE.Color(0x847a55), fbm(p.getX(i) * 0.05, p.getZ(i) * 0.05));
        col.set([C.r, C.g, C.b], i * 3);
      }
      tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    tunnel.add(new THREE.Mesh(tg, hillMat));
    // inside: light strips down the crown every 10 m, kerbs, a cable tray, green exit boards, an SOS niche
    const stripG = new THREE.BoxGeometry(0.34, 0.06, 2.6);
    for (let z = -5; z > -TUNNEL_LEN; z -= 10) {
      const m = new THREE.Mesh(stripG, stripMat);
      m.position.set(ROAD.centre, CROWN - 0.12, z);
      tunnel.add(m);
      const hsg = new THREE.Mesh(tint(new THREE.BoxGeometry(0.5, 0.1, 2.9), 0x3a3c40), tProp);
      hsg.position.set(ROAD.centre, CROWN - 0.05, z);
      tunnel.add(hsg);
    }
    const long = (w, h, x, y, c) => {
      const rows2 = [];
      for (let z = 0; z >= -TUNNEL_LEN - 0.01; z -= 10)
        rows2.push([
          [x - w / 2, y - h / 2, z],
          [x - w / 2, y + h / 2, z],
          [x + w / 2, y + h / 2, z],
          [x + w / 2, y - h / 2, z],
        ]);
      const m = new THREE.Mesh(tint(loft(rows2, { closed: true }), c), tPropD);
      tunnel.add(m);
    };
    long(0.5, 0.22, XL + 0.25, 0.11, 0x8f8c84);
    long(0.34, 0.22, XR - 0.17, 0.11, 0x8f8c84);
    long(0.3, 0.08, XL + 0.25, 3.5, 0x3a3c40);
    long(0.05, 0.05, XR - 0.06, 1.0, 0xc8c2b0); // hand rail
    for (let z = -40; z > -TUNNEL_LEN; z -= 80) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.9), exitMat);
      e.position.set(XR - 0.08, 2.5, z);
      tunnel.add(e);
      const sos = new THREE.Mesh(tint(new THREE.BoxGeometry(0.1, 1.0, 0.7), 0xd0541c), tProp);
      sos.position.set(XR - 0.08, 1.5, z - 30);
      tunnel.add(sos);
    }
    mergeStatic(tunnel);
    tunnel.traverse((o) => (o.frustumCulled = false));
  }

  // ---------- rain in the air: short streaks rushing at the windscreen, brightest in the headlights
  const N_RAIN = ctx.quality.count(700);
  const rg = new THREE.BufferGeometry();
  {
    const r = makeRnd(77),
      a = new Float32Array(N_RAIN * 6),
      b = new Float32Array(N_RAIN * 4);
    for (let i = 0; i < N_RAIN; i++) {
      const x = -9 + r() * 18,
        y = r() * 7,
        z = -44 + r() * 46,
        s = r();
      a.set([x, y, z, x, y, z], i * 6);
      b.set([0, s, 1, s], i * 4);
    }
    rg.setAttribute('position', new THREE.BufferAttribute(a, 3));
    rg.setAttribute('aE', new THREE.BufferAttribute(b, 2));
  }
  const rainMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: U.uTime, uRain: U.uRain, uHeadCol: U.uHeadCol, uLampCol: U.uLampCol },
    vertexShader: `attribute vec2 aE; uniform float uTime, uRain; uniform vec3 uHeadCol, uLampCol; varying vec3 vC;
      void main(){
        vec3 p = position;
        float sp = 9. + aE.y*4.;
        p.y = mod(p.y - uTime*sp, 7.);
        p.z = mod(p.z + 44. + uTime*21., 46.) - 44.;
        p += vec3(0., .22, -.5)*aE.x*(.6 + aE.y*.6);           // the streak leans back with our speed
        float d = max(-p.z, 0.);
        float beam = smoothstep(1.5, 5., d)*exp(-d/16.)*exp(-(p.x*p.x)/((1.4 + d*.16)*(1.4 + d*.16)))*exp(-max(p.y - 1., 0.)/1.4);
        vC = (uHeadCol*beam*1.1 + uLampCol*.05 + vec3(.05,.06,.09))*uRain*step(aE.y, uRain*1.2);
        gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.);
      }`,
    fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
  });
  const rainLines = new THREE.LineSegments(rg, rainMat);
  rainLines.frustumCulled = false;
  rainLines.userData.dyn = true;
  rainLines.renderOrder = 7;
  backdrop.add(rainLines);

  glows.build(backdrop);

  // the bike overtakes in the oncoming lane: pick two moments in the cycle when that lane is empty for it
  const clearAt = (from) => {
    for (let t0 = from; t0 < from + 60; t0 += 0.5) {
      let ok = true;
      for (let i = 0; i < 3 && ok; i++) for (let s = -2; s <= 8; s += 0.5) if (oncT(i, t0 + s) > 3 && oncT(i, t0 + s) < 12.5) ok = false;
      if (ok) return t0;
    }
    return from;
  };
  const bikeTimes = [clearAt(48), clearAt(210)];

  const HL_Y = 0.68;
  function update(t, dt, env, K) {
    U.uTunZ.value = K.tunOn ? K.tunZ : 1e5;
    tunnel.position.z = K.tunOn ? K.tunZ : 1e5;
    tunnel.visible = !!K.tunOn;
    stripMat.color.setRGB(1.0, 0.72, 0.4).multiplyScalar(4);
    rainLines.visible = K.rain > 0.01;
    const night = 1 - 0.45 * K.dusk;
    // oncoming
    onc.forEach((o, i) => {
      const u = oncT(i, t),
        z = ONC_START + ONC_SPEED * u,
        on = u < 12.2 && !(K.tunOn && K.tunZ > -200 && K.tunZ < TUNNEL_LEN + 60) ? 1 : 0;
      const x = ROAD.centre - 1.75;
      o.g.visible = !!on;
      o.g.position.set(x, 0, z);
      const fade = smooth(ONC_START, ONC_START + 110, z) * on,
        glare = 1 + 2.2 * smooth(-70, -8, z);
      glows.set(o.hl[0], x - 0.62, HL_Y, z + 2.2, 1.1 * glare, 2.6 * fade * night);
      glows.set(o.hl[1], x + 0.62, HL_Y, z + 2.2, 1.1 * glare, 2.6 * fade * night);
      glows.set(o.spill, x, 0.25, z + 7, 7, 0.35 * fade * night);
    });
    // the car ahead: it drifts between 80 and 170 m, touching its brakes when we close up
    {
      const z = -125 - 45 * Math.sin(t * 0.037 + 0.6),
        brake = smooth(0.55, 0.95, Math.sin(t * 0.037 + 0.6 + 1.9)),
        hide = K.tunOn && K.tunZ > -260 && K.tunZ < TUNNEL_LEN + 200 ? 0 : 1;
      lead.g.position.set(0.05, 0, z);
      lead.g.visible = !!hide;
      lead.tl.forEach((id, k) => glows.set(id, 0.05 + (k ? 0.68 : -0.68), 0.82, z + 2.25, 0.6 + 0.5 * brake, (1.6 + 2.6 * brake) * hide));
    }
    // the bike: comes past on the left, tucks back in ahead of us and is gone
    {
      const tb = K.bikeT,
        on = tb > 0 && tb < 16;
      bike.visible = on;
      const z = 7 - 6.5 * tb - 0.55 * tb * tb,
        k = smooth(-16, -46, z),
        x = -3.3 + 3.35 * k,
        lean = on ? -0.34 * Math.sin(clamp((z + 16) / -30) * Math.PI) : 0;
      bike.position.set(x, 0, z);
      bike.rotation.z = lean;
      bike.rotation.y = lean * 0.25;
      const fade = on ? 1 - smooth(-230, -300, z) : 0;
      glows.set(bikeTail, x + Math.sin(-lean) * 0.9, 0.93, z + 0.92, 0.5, 3.2 * fade);
      glows.set(bikeHead, x, 0.3, z - 6, 4.5, 0.4 * fade * night);
    }
  }
  return { update, bikeTimes, glows, tunnel, propMat };
}
