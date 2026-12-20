// The lounge room itself: shell with the round window, hi-fi credenza, speakers, arc lamp, chair, plant.
// One build for both lounges; L (light) only changes woods, fabrics and plaster.
import * as THREE from 'three';
import { tex, rbox, tint, Puffs, makeRnd } from '../../kit.js';

// A pair of washi pendants. The cord, lacquer caps and paper share a lathed
// profile, with the suspension point at local y=0 for a very small pendulum arc.
function pendants({ scene, anim, ENV, tod, ctx, dyn }, ceiling) {
  const profile = [];
  const point = (r, y) => profile.push(new THREE.Vector2(r, y - 1));
  point(0, -0.34);
  point(0.047, -0.34);
  point(0.047, -0.31);
  const steps = ctx.quality.tier === 'low' ? 16 : 32;
  for (let i = 0; i <= steps; i++) {
    const h = (2 * i) / steps - 1;
    point(0.196 * Math.pow(1 - 0.95 * h * h, 0.42), h * 0.31);
  }
  point(0.048, 0.31);
  point(0.048, 0.354);
  point(0.009, 0.354);
  point(0.009, 1);
  const gain = { value: 0 };
  const shades = dyn(new THREE.InstancedMesh(
    new THREE.LatheGeometry(profile, steps),
    new THREE.ShaderMaterial({
      uniforms: { gain },
      vertexShader: `varying vec3 local;
        void main() {
          local = position + vec3(0., 1., 0.);
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `uniform float gain;
        varying vec3 local;
        void main() {
          float y = abs(local.y);
          float front = clamp(local.z / .196, 0., 1.);
          float rib = abs(fract(local.y * 32. + .5) - .5);
          float aa = max(.01, fwidth(local.y) * 32.);
          float paper = .83 + .17 * smoothstep(.015, .015 + aa, rib);
          float core = (.36 + .64 * front) * (1. - .68 * smoothstep(.06, .32, y));
          vec3 c = paper * (vec3(.32,.23,.14) * (.45 + front*.55) + vec3(1.28,.71,.31) * gain * core);
          if (y >= .31) {
            float band = 1. - smoothstep(.003, .008, abs(y - .321));
            c = vec3(.017,.012,.009) + vec3(.66,.35,.09) * band * (.3 + gain);
          }
          gl_FragColor = vec4(c, 1.);
        }`,
    }),
    2,
  ));
  shades.userData.noAO = true;
  shades.frustumCulled = false;
  shades.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(shades);

  // The light on the slats and suspended dust share one additive batch.
  const glow = new Puffs(2 + ctx.quality.count(38), { color: 0xffcc88 });
  glow.mesh.material.blending = THREE.AdditiveBlending;
  scene.add(glow.mesh);
  const random = makeRnd(418);
  const dust = Array.from({ length: ctx.quality.count(38) }, () => ({
    x: random() * 2.6 - 1.3, y: random(), z: -1.8 + random() * 1.55,
    rate: 0.025 + random() * 0.036, size: 0.01 + random() * 0.021,
  }));
  const pivot = new THREE.Object3D();
  function hang(i, x, length, width, angle) {
    pivot.position.set(x, ceiling, -1.62);
    pivot.rotation.z = angle;
    pivot.scale.set(width, length, width);
    pivot.updateMatrix();
    shades.setMatrixAt(i, pivot.matrix);
    glow.set(i, x + length * Math.sin(angle), ceiling - length * Math.cos(angle), -2.14, width * 1.55, gain.value * .21);
  }
  anim.push((t) => {
    const energy = ENV.energy ?? 0;
    gain.value = tod.lamp * (.82 + .05 * energy + .15 * ENV.pulse);
    const arc = .017 + .009 * energy;
    hang(0, -.92, 1.18, 1.12, arc * Math.sin(.87 * t));
    hang(1, -.50, .84, .74, arc * Math.sin(1.04 * t + .8));
    shades.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < dust.length; i++) {
      const d = dust[i], k = (d.y + d.rate * t) % 1;
      const x = d.x + .09 * Math.sin(i + .42 * t) + .04 * ENV.drift;
      const light = tod.day * .26 + gain.value * (.14 + .26 * Math.max(0, -x));
      glow.set(i + 2, x, 1.5 + 2.3 * k, d.z, d.size, light * Math.sin(Math.PI * k));
    }
  });
}

/**
 * @param S shared lounge state (see ../lounge.js)
 * @param buildExterior called once the shell stands; returns { keyLight } for the room
 */
export function buildRoom(S, buildExterior) {
  const { ctx, L, rnd, ENV, anim, scene, tod } = S;
  const Q = ctx.quality;
  const wood = (base, dark, planks) =>
    tex(1024, 1024, (g, w, h) => {
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) {
        const y = rnd() * h,
          x = rnd() * w,
          len = 80 + rnd() * 500;
        g.strokeStyle = `rgba(${dark},${0.04 + rnd() * 0.12})`;
        g.lineWidth = 0.6 + rnd() * 2.2;
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + len * 0.3, y + (rnd() - 0.5) * 8, x + len * 0.6, y + (rnd() - 0.5) * 8, x + len, y + (rnd() - 0.5) * 5);
        g.stroke();
      }
      if (planks) {
        for (let r = 0; r < planks; r++) {
          const y = (r * h) / planks;
          g.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.16})`;
          g.fillRect(0, y, w, h / planks);
          g.fillStyle = 'rgba(0,0,0,0.6)';
          g.fillRect(0, y, w, 2.5);
          const off = rnd() * w;
          for (let k = 0; k < 2; k++) g.fillRect((off + k * w * 0.55) % w, y, 2.5, h / planks);
        }
      }
    });
  const walnutT = wood(L ? '#a9774a' : '#5b3520', L ? '70,40,15' : '20,8,2');
  const floorT = wood(L ? '#c8a47a' : '#4a2c1b', L ? '90,60,30' : '14,6,2', 9);
  floorT.wrapS = floorT.wrapT = THREE.RepeatWrapping;
  floorT.repeat.set(2.2, 2.6);
  const fabric = (a, b) =>
    tex(
      256,
      256,
      (g, w, h) => {
        g.fillStyle = a;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 9000; i++) {
          g.fillStyle = `rgba(${b},${rnd() * 0.25})`;
          g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1);
        }
      },
      [4, 4],
    );
  const rugT = tex(1024, 1024, (g, w, h) => {
    g.fillStyle = L ? '#d8cdb8' : '#3a1c18';
    g.fillRect(0, 0, w, h);
    const cols = L ? ['#8fa3b5', '#c2a57a', '#e9e2d2', '#6f8597', '#b98a6a'] : ['#7d6038', '#1c2536', '#5a2a20', '#8c7c5c', '#151a26'];
    for (let r = 0; r < 9; r++) {
      g.strokeStyle = cols[r % cols.length];
      g.lineWidth = 5 + (r % 3) * 5;
      g.beginPath();
      g.arc(w / 2, h / 2, 60 + r * 50, 0, 6.3);
      g.stroke();
    }
    for (let a = 0; a < 48; a++) {
      const an = (a / 48) * 6.283;
      g.fillStyle = cols[a % cols.length];
      g.beginPath();
      g.arc(w / 2 + Math.cos(an) * 250, h / 2 + Math.sin(an) * 250, 9, 0, 6.3);
      g.fill();
    }
    for (let i = 0; i < 26000; i++) {
      g.fillStyle = `rgba(0,0,0,${rnd() * 0.2})`;
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  });
  const vuT = tex(512, 160, (g, w, h) => {
    g.fillStyle = '#1a1208';
    g.fillRect(0, 0, w, h);
    [70, 300].forEach((x0, k) => {
      const gr = g.createLinearGradient(0, 20, 0, 140);
      gr.addColorStop(0, '#ffd98a');
      gr.addColorStop(1, '#e89a3a');
      g.fillStyle = gr;
      g.fillRect(x0, 22, 150, 86);
      g.strokeStyle = '#2a1a08';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x0 + 75, 130, 86, Math.PI * 1.2, Math.PI * 1.8);
      g.stroke();
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * (1.2 + 0.06 * i);
        g.beginPath();
        g.moveTo(x0 + 75 + Math.cos(a) * 80, 130 + Math.sin(a) * 80);
        g.lineTo(x0 + 75 + Math.cos(a) * 88, 130 + Math.sin(a) * 88);
        g.strokeStyle = i > 7 ? '#b3261e' : '#2a1a08';
        g.stroke();
      }
    });
    g.fillStyle = '#ffb84d';
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.arc(238 + i * 9, 132, 2.2, 0, 6.3);
      g.fill();
    }
  });
  const spinesT = tex(512, 128, (g, w, h) => {
    let x = 0;
    while (x < w) {
      const bw = 5 + rnd() * 9;
      g.fillStyle = `hsl(${[18, 32, 205, 350, 45, 160][Math.floor(rnd() * 6)]},${25 + rnd() * 35}%,${18 + rnd() * 38}%)`;
      g.fillRect(x, 0, bw, h);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      if (rnd() > 0.5) g.fillRect(x + 1.5, 20 + rnd() * 30, bw - 3, 2);
      x += bw + 0.6;
    }
  });
  const labelT = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#0a0a0b';
    g.fillRect(0, 0, w, h);
    for (let r = 44; r < 126; r += 1.6) {
      g.strokeStyle = `rgba(255,255,255,${0.02 + rnd() * 0.05})`;
      g.beginPath();
      g.arc(128, 128, r, 0, 6.3);
      g.stroke();
    }
    g.fillStyle = '#c9772e';
    g.beginPath();
    g.arc(128, 128, 40, 0, 6.3);
    g.fill();
    g.fillStyle = '#f3e3c2';
    g.fillRect(104, 118, 48, 5);
    g.fillRect(112, 130, 32, 3);
    g.fillStyle = '#111';
    g.beginPath();
    g.arc(128, 128, 4, 0, 6.3);
    g.fill();
  });

  // ---------- materials
  const M = {
    walnut: new THREE.MeshStandardMaterial({ map: walnutT, roughness: 0.42, metalness: 0 }),
    slat: new THREE.MeshStandardMaterial({ color: L ? 0xffffff : 0x4a2a18, roughness: 0.5 }),
    wallBack: new THREE.MeshStandardMaterial({ color: L ? 0x6b5540 : 0x0c0706, roughness: 0.95 }),
    plaster: new THREE.MeshStandardMaterial({ color: L ? 0xe6dfd2 : 0x1c2a2c, roughness: 0.92 }),
    floor: new THREE.MeshStandardMaterial({ map: floorT, roughness: 0.28, metalness: 0.02 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a25a, roughness: 0.28, metalness: 1 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.45 }),
    alu: new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.32, metalness: 1 }),
    leather: new THREE.MeshStandardMaterial({ color: L ? 0xb9773f : 0x74401f, roughness: 0.42 }),
    cream: new THREE.MeshStandardMaterial({ map: fabric('#d9cfbb', '90,70,50'), roughness: 0.95 }),
    blanket: new THREE.MeshStandardMaterial({ map: fabric('#b5532f', '60,20,10'), roughness: 1 }),
    cone: new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.7 }),
    ceramic: new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.3 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x1f4a2c, roughness: 0.55, side: THREE.DoubleSide }),
    pot: new THREE.MeshStandardMaterial({ color: 0x9a4f33, roughness: 0.8 }),
    // record sleeves: one material, the colour of each sleeve is in its vertices (one draw call for all)
    sleeve: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }),
  };
  M.wallBack.shadowSide = THREE.FrontSide;
  M.slat.shadowSide = THREE.FrontSide;
  const add = (geo, mat, x, y, z, o = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (o.r) m.rotation.set(...o.r);
    m.castShadow = o.cast !== false;
    m.receiveShadow = true;
    (o.parent || scene).add(m);
    return m;
  };

  // ---------- room: W 5.6, back wall z=-2.2, H 3.3
  const W = 5.6,
    ZB = -2.2,
    HT = 4.6,
    WIN = { x: -0.05, y: 2.02, r: 0.98 };
  add(new THREE.PlaneGeometry(W, 9), M.floor, 0, 0, 2.3, { r: [-Math.PI / 2, 0, 0], cast: false });
  add(new THREE.PlaneGeometry(W, 9), M.plaster, 0, HT, 2.3, { r: [Math.PI / 2, 0, 0], cast: false });
  add(new THREE.PlaneGeometry(9, HT), M.plaster, -W / 2, HT / 2, 2.3, { r: [0, Math.PI / 2, 0], cast: false });
  add(new THREE.PlaneGeometry(9, HT), M.plaster, W / 2, HT / 2, 2.3, { r: [0, -Math.PI / 2, 0], cast: false });
  {
    // back wall with a real round opening
    const s = new THREE.Shape();
    s.moveTo(-W / 2, 0);
    s.lineTo(W / 2, 0);
    s.lineTo(W / 2, HT);
    s.lineTo(-W / 2, HT);
    s.closePath();
    const h = new THREE.Path();
    h.absarc(WIN.x, WIN.y, WIN.r, 0, Math.PI * 2, true);
    s.holes.push(h);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: false, curveSegments: 64 });
    add(g, M.wallBack, 0, 0, ZB - 0.18);
    // slats, split around the window
    const pitch = 0.062,
      sw = 0.034,
      segs = [];
    for (let x = -W / 2 + 0.03; x < W / 2; x += pitch) {
      const dx = x - WIN.x;
      const R = WIN.r + 0.075;
      if (Math.abs(dx) < R) {
        const c = Math.sqrt(R * R - dx * dx);
        segs.push([x, 0.1, WIN.y - c]);
        segs.push([x, WIN.y + c, HT]);
      } else segs.push([x, 0.1, HT]);
    }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.slat, segs.length);
    const m4 = new THREE.Matrix4(),
      col = new THREE.Color();
    segs.forEach(([x, y0, y1], i) => {
      m4.compose(new THREE.Vector3(x, (y0 + y1) / 2, ZB + 0.014), new THREE.Quaternion(), new THREE.Vector3(sw, Math.max(0.01, y1 - y0), 0.028));
      im.setMatrixAt(i, m4);
      L ? col.setHSL(0.085 + rnd() * 0.012, 0.42, 0.52 + rnd() * 0.1) : col.setHSL(0.06 + rnd() * 0.015, 0.5, 0.17 + rnd() * 0.07);
      im.setColorAt(i, col);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    scene.add(im);
    add(new THREE.BoxGeometry(W, 0.1, 0.03), M.walnut, 0, 0.05, ZB + 0.02);
    // brass frame, mullions, glass
    add(new THREE.TorusGeometry(WIN.r + 0.03, 0.065, 20, 128), M.brass, WIN.x, WIN.y, ZB + 0.01);
    add(new THREE.CylinderGeometry(0.014, 0.014, WIN.r * 2, 8), M.brass, WIN.x, WIN.y, ZB - 0.06);
    add(new THREE.CylinderGeometry(0.014, 0.014, WIN.r * 2, 8), M.brass, WIN.x, WIN.y, ZB - 0.06, { r: [0, 0, Math.PI / 2] });
    add(
      new THREE.CircleGeometry(WIN.r, 64),
      new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.05, envMapIntensity: 1.5 }),
      WIN.x,
      WIN.y,
      ZB - 0.07,
      { cast: false },
    ).userData.noAO = true;
  }

  const { keyLight } = buildExterior({ W, ZB, HT, WIN });
  pendants(S, HT);
  keyLight.castShadow = true;
  // The key never moves and the room is still: its shadow map is drawn once, not every frame.
  keyLight.shadow.autoUpdate = false;
  keyLight.shadow.needsUpdate = true;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.05;
  keyLight.shadow.radius = 3;
  scene.add(keyLight);
  scene.add(keyLight.target);

  {
    const occ = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const o1 = add(new THREE.BoxGeometry(W + 6, 0.3, 14), occ, 0, HT + 0.15, 2);
    const o2 = add(new THREE.BoxGeometry(3, 12, 0.2), occ, -W / 2 - 1.5, 4, ZB - 0.1);
    const o3 = add(new THREE.BoxGeometry(3, 12, 0.2), occ, W / 2 + 1.5, 4, ZB - 0.1);
    const o4 = add(new THREE.BoxGeometry(W + 6, 8, 0.2), occ, 0, HT + 4, ZB - 0.1);
  }
  // ---------- credenza + hi-fi under the window
  const cred = new THREE.Group();
  cred.position.set(-0.05, 0, ZB + 0.36);
  scene.add(cred);
  const CW = 1.72,
    CH = 0.52,
    CD = 0.5,
    CY = 0.2;
  add(rbox(CW, CH, CD, 0.02), M.walnut, 0, CY + CH / 2, 0, { parent: cred });
  [-1, 0, 1].forEach((i) => {
    add(rbox(CW / 3 - 0.03, CH - 0.07, 0.02, 0.008), M.walnut, i * (CW / 3 - 0.005), CY + CH / 2, CD / 2 + 0.004, { parent: cred });
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 10), M.brass, i * (CW / 3) + 0.26, CY + CH / 2, CD / 2 + 0.03, { parent: cred, r: [0, 0, 0] });
  });
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].forEach(([sx, sz]) =>
    add(new THREE.CylinderGeometry(0.022, 0.012, CY, 10), M.brass, sx * (CW / 2 - 0.1), CY / 2, sz * (CD / 2 - 0.07), { parent: cred }),
  );
  const TOP = CY + CH;
  // receiver with glowing VU meters
  const rx = new THREE.Group();
  rx.position.set(-0.36, TOP, 0.02);
  cred.add(rx);
  add(rbox(0.62, 0.17, 0.36, 0.012), M.walnut, 0, 0.085, 0, { parent: rx });
  add(rbox(0.6, 0.145, 0.02, 0.006), M.alu, 0, 0.085, 0.175, { parent: rx });
  const vu = add(
    new THREE.PlaneGeometry(0.4, 0.085),
    new THREE.MeshStandardMaterial({ map: vuT, emissive: 0xffffff, emissiveMap: vuT, emissiveIntensity: L ? 0.5 : 1.6, roughness: 0.4 }),
    -0.07,
    0.1,
    0.1865,
    { parent: rx, cast: false },
  );
  [0.2, 0.26].forEach((x) => add(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 20), M.alu, x, 0.085, 0.195, { parent: rx, r: [Math.PI / 2, 0, 0] }));
  [-0.087, 0.093].forEach((nx, k) => {
    const piv = S.dyn(new THREE.Group());
    piv.position.set(nx - 0.07, 0.1 - 0.0266, 0.188);
    rx.add(piv);
    const nd = add(new THREE.BoxGeometry(0.0014, 0.045, 0.0006), new THREE.MeshBasicMaterial({ color: 0x1a0d04 }), 0, 0.0225, 0, {
      parent: piv,
      cast: false,
    });
    nd.userData.noAO = true;
    anim.push((t) => {
      const e =
        ENV.pulse * 0.4 +
        (ENV.music
          ? 0.5 + 0.3 * Math.sin(t * 2.1 + k) * Math.sin(t * 0.7) + 0.2 * Math.sin(t * 9.3 + k * 2) + 0.09 * Math.sin(t * 23 + k)
          : 0.3 + 0.16 * Math.max(0, Math.sin(t * 3.1 + k)) * (0.5 + 0.5 * Math.sin(t * 0.9)) + 0.05 * Math.sin(t * 17 + k));
      piv.rotation.z = 0.55 - Math.max(0, Math.min(1, e)) * 1.1;
    });
  });
  const vuGlow = new THREE.PointLight(0xffa64a, 0.5, 2.2, 2);
  if (L)
    anim.push(() => {
      // by day the meters just read as lit glass; at night they are one of the lights of the room
      vu.material.emissiveIntensity = 0.5 + 1.1 * tod.glow;
      vuGlow.intensity = 0.5 + 0.7 * tod.glow;
    });
  vuGlow.position.set(-0.07, 0.1, 0.42);
  rx.add(vuGlow);
  // turntable with a record on, mid-play
  const tt = new THREE.Group();
  tt.position.set(0.4, TOP, 0.02);
  cred.add(tt);
  add(rbox(0.46, 0.07, 0.37, 0.012), M.walnut, 0, 0.035, 0, { parent: tt });
  add(rbox(0.44, 0.012, 0.35, 0.004), M.black, 0, 0.074, 0, { parent: tt });
  add(new THREE.CylinderGeometry(0.155, 0.155, 0.022, 48), M.alu, -0.04, 0.09, 0, { parent: tt });
  const rec = add(
    new THREE.CylinderGeometry(0.15, 0.15, 0.004, 64),
    [M.black, new THREE.MeshStandardMaterial({ map: labelT, roughness: 0.22 }), M.black],
    -0.04,
    0.104,
    0,
    { parent: tt },
  );
  {
    let ang = 0,
      last = 0,
      spin = ENV.music ? 1 : 0;
    anim.push((t) => {
      const dt = Math.min(0.1, Math.max(0, t - last));
      last = t;
      spin += ((ENV.music ? 1 : 0) - spin) * Math.min(1, dt * 0.9);
      ang += dt * 3.49 * spin;
      rec.rotation.y = -ang;
      arm.rotation.y = -0.05 - 0.37 * spin + Math.sin(ang) * 0.004 * spin;
    });
  }
  const arm = S.dyn(new THREE.Group());
  arm.position.set(0.17, 0.11, -0.12);
  arm.rotation.y = -0.42;
  tt.add(arm);
  add(new THREE.CylinderGeometry(0.02, 0.02, 0.04, 16), M.alu, 0, 0, 0, { parent: arm });
  add(new THREE.CylinderGeometry(0.004, 0.004, 0.24, 8), M.alu, 0, 0.012, 0.11, { parent: arm, r: [Math.PI / 2, 0, 0] });
  add(rbox(0.018, 0.012, 0.035, 0.003), M.black, 0, 0.004, 0.235, { parent: arm });
  // sleeve leaning on the wall, a small stack, a brass lamp-less candle glass, a framed photo
  add(tint(rbox(0.315, 0.315, 0.006, 0.002), 0xd9a441), M.sleeve, 0.52, TOP + 0.158, -0.19, {
    parent: cred,
    r: [-0.16, -0.2, 0],
  });
  add(tint(rbox(0.315, 0.315, 0.006, 0.002), 0x2c4a6b), M.sleeve, 0.6, TOP + 0.158, -0.17, {
    parent: cred,
    r: [-0.2, -0.32, 0],
  });
  add(rbox(0.3, 0.05, 0.22, 0.004), new THREE.MeshStandardMaterial({ map: spinesT, roughness: 0.7 }), -0.72, TOP + 0.025, 0.12, {
    parent: cred,
    r: [0, 0.2, 0],
  });
  {
    const glass = add(
      new THREE.CylinderGeometry(0.035, 0.03, 0.08, 20, 1, true),
      new THREE.MeshPhysicalMaterial({ color: 0xffc27a, roughness: 0.15, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
      -0.76,
      TOP + 0.09,
      -0.1,
      { parent: cred, cast: false },
    );
    add(new THREE.SphereGeometry(0.012, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), -0.76, TOP + 0.085, -0.1, {
      parent: cred,
      cast: false,
    }).scale.y = 1.7;
    const cl = new THREE.PointLight(0xff9a3c, 0.35, 1.8, 2);
    anim.push((t) => {
      cl.intensity = (0.35 + 0.5 * tod.glow) * (0.8 + 0.2 * Math.sin(t * 11) * Math.sin(t * 7.3));
    });
    cl.position.set(-0.76, TOP + 0.1, -0.06);
    cred.add(cl);
  }
  // records leaning against the credenza on the floor
  for (let i = 0; i < 6; i++)
    add(
      tint(rbox(0.315, 0.315, 0.005, 0.002), new THREE.Color().setHSL(rnd(), 0.35, 0.3 + rnd() * 0.25)),
      M.sleeve,
      0.3 + i * 0.012,
      0.16,
      ZB + 0.72 + i * 0.01,
      { r: [-0.22 - i * 0.012, 0.12, 0] },
    );

  // ---------- speakers on stands
  [-1.2, 1.12].forEach((x, k) => {
    const g = new THREE.Group();
    g.position.set(x, 0, ZB + 0.55);
    g.rotation.y = k ? -0.22 : 0.22;
    scene.add(g);
    add(rbox(0.34, 0.62, 0.3, 0.018), M.walnut, 0, 0.75, 0, { parent: g });
    add(rbox(0.3, 0.58, 0.012, 0.01), M.black, 0, 0.75, 0.152, { parent: g });
    [
      [0.66, 0.105],
      [0.9, 0.04],
    ].forEach(([y, r]) => {
      add(new THREE.TorusGeometry(r, r * 0.16, 12, 40), M.alu, 0, y, 0.16, { parent: g });
      const c = add(new THREE.ConeGeometry(r * 0.96, r * 0.5, 40, 1, true), M.cone, 0, y, 0.145, { parent: g, r: [-Math.PI / 2, 0, 0], cast: false });
      c.material.side = THREE.DoubleSide;
      add(new THREE.SphereGeometry(r * 0.3, 20, 12), M.cone, 0, y, 0.135, { parent: g, cast: false });
    });
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 10), M.black, 0, 0.22, 0, { parent: g });
    add(rbox(0.3, 0.02, 0.28, 0.006), M.black, 0, 0.01, 0, { parent: g });
  });

  // ---------- arc floor lamp (left) — the warm practical
  {
    const g = new THREE.Group();
    g.position.set(-1.75, 0, ZB + 1.15);
    scene.add(g);
    add(new THREE.CylinderGeometry(0.17, 0.19, 0.05, 32), new THREE.MeshStandardMaterial({ color: 0x24201e, roughness: 0.35 }), 0, 0.025, 0, {
      parent: g,
    });
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      pts.push(new THREE.Vector3(Math.sin(t * 1.9) * 0.62 * t * 1.6, 0.05 + 1.95 * Math.sin(t * Math.PI * 0.72), 0.25 * t));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    add(new THREE.TubeGeometry(curve, 48, 0.011, 10), M.brass, 0, 0, 0, { parent: g });
    const end = curve.getPoint(1);
    const shade = add(
      new THREE.SphereGeometry(0.2, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({
        color: 0xf2e6cf,
        emissive: 0xffa24d,
        emissiveIntensity: L ? 0.05 : 0.75,
        roughness: 0.9,
        side: THREE.DoubleSide,
      }),
      end.x,
      end.y - 0.02,
      end.z,
      { parent: g, cast: false },
    );
    const bulb = add(
      new THREE.SphereGeometry(0.045, 16, 12),
      new THREE.MeshBasicMaterial({ color: L ? 0xd9d2c4 : 0xffd9a0 }),
      end.x,
      end.y + 0.06,
      end.z,
      {
        parent: g,
        cast: false,
      },
    );
    const lamp = new THREE.SpotLight(0xffb066, L ? 0 : 34, 7, 1.05, 0.9, 2);
    lamp.position.set(end.x, end.y + 0.02, end.z);
    lamp.target.position.set(end.x + 0.15, 0, end.z + 0.5);
    g.add(lamp.target);
    lamp.castShadow = true;
    lamp.shadow.autoUpdate = false; // static light over a still room: drawn once
    lamp.shadow.needsUpdate = true;
    anim.push(() => {
      // tod.lamp: how far the practicals are up (the outside decides: dusk and night, or a moody day)
      const k = tod.lamp * (1 + ENV.pulse * 0.5);
      lamp.intensity = (L ? 18 : 34) * k;
      up.intensity = (L ? 2.6 : 2.2) * k;
      shade.material.emissiveIntensity = 0.05 + 0.7 * k;
      if (L) bulb.material.color.set(0xd9d2c4).lerp(bulbOn, Math.min(1, tod.lamp));
    });
    const bulbOn = new THREE.Color(0xffd9a0);
    lamp.shadow.mapSize.setScalar(Q.shadowSize(1024));
    lamp.shadow.bias = -0.0006;
    lamp.shadow.radius = 5;
    g.add(lamp);
    const up = new THREE.PointLight(0xffa858, L ? 0 : 2.2, 5, 2);
    up.position.set(end.x, end.y + 0.25, end.z + 0.1);
    g.add(up);
  }

  // ---------- rug, lounge chair with a thrown blanket, side table with a mug + headphones
  add(new THREE.CylinderGeometry(1.35, 1.35, 0.012, 64), new THREE.MeshStandardMaterial({ map: rugT, roughness: 1 }), 0.1, 0.006, 0.9, {
    cast: false,
  });
  {
    const g = new THREE.Group();
    g.position.set(1.0, 0, 1.75);
    g.rotation.y = Math.PI - 0.5;
    scene.add(g);
    const shell = M.walnut;
    add(rbox(0.74, 0.07, 0.7, 0.03), shell, 0, 0.36, 0, { parent: g, r: [0.1, 0, 0] });
    add(rbox(0.74, 0.62, 0.07, 0.03), shell, 0, 0.68, -0.36, { parent: g, r: [-0.34, 0, 0] });
    add(rbox(0.66, 0.15, 0.6, 0.06), M.leather, 0, 0.46, 0.02, { parent: g, r: [0.1, 0, 0] });
    add(rbox(0.66, 0.5, 0.15, 0.06), M.leather, 0, 0.72, -0.27, { parent: g, r: [-0.34, 0, 0] });
    add(rbox(0.56, 0.2, 0.14, 0.06), M.leather, 0, 1.05, -0.4, { parent: g, r: [-0.4, 0, 0] });
    [-1, 1].forEach((s) => add(rbox(0.09, 0.07, 0.5, 0.03), M.leather, s * 0.4, 0.6, -0.02, { parent: g }));
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 12), M.alu, 0, 0.17, 0, { parent: g });
    for (let i = 0; i < 5; i++)
      add(rbox(0.04, 0.02, 0.36, 0.008), M.alu, Math.sin(i * 1.2566) * 0.17, 0.02, Math.cos(i * 1.2566) * 0.17, { parent: g, r: [0, i * 1.2566, 0] });
  }
  {
    const g = new THREE.Group();
    g.position.set(0.02, 0, 1.55);
    scene.add(g);
    add(new THREE.CylinderGeometry(0.21, 0.21, 0.025, 40), M.walnut, 0, 0.47, 0, { parent: g });
    add(new THREE.CylinderGeometry(0.014, 0.014, 0.46, 10), M.brass, 0, 0.235, 0, { parent: g });
    add(new THREE.CylinderGeometry(0.15, 0.16, 0.014, 32), M.brass, 0, 0.007, 0, { parent: g });
    add(new THREE.CylinderGeometry(0.04, 0.034, 0.085, 24), M.ceramic, -0.06, 0.525, 0.03, { parent: g });
    add(new THREE.TorusGeometry(0.026, 0.007, 8, 20), M.ceramic, -0.105, 0.525, 0.03, { parent: g });
    add(
      new THREE.CylinderGeometry(0.035, 0.035, 0.002, 20),
      new THREE.MeshStandardMaterial({ color: 0x2a1408, roughness: 0.15 }),
      -0.06,
      0.562,
      0.03,
      {
        parent: g,
        cast: false,
      },
    );
    // headphones resting
    add(new THREE.TorusGeometry(0.075, 0.009, 10, 32, Math.PI), M.black, 0.08, 0.5, -0.03, { parent: g, r: [0.2, 0.5, 0] });
    [-1, 1].forEach((s) =>
      add(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 20), M.leather, 0.08 + s * 0.066, 0.505, -0.03 - s * 0.036, {
        parent: g,
        r: [0, 0, Math.PI / 2 + 0.2],
      }),
    );
  }

  // ---------- plant (left, by the lamp) and a low shelf of records on the left wall
  {
    const g = new THREE.Group();
    g.position.set(-1.95, 0, ZB + 0.5);
    scene.add(g);
    add(new THREE.CylinderGeometry(0.19, 0.14, 0.36, 24), M.pot, 0, 0.18, 0, { parent: g });
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4,
        len = 0.55 + rnd() * 0.5,
        tilt = 0.35 + rnd() * 0.75;
      const stem = new THREE.Group();
      stem.position.y = 0.34;
      stem.rotation.set(0, a, 0);
      g.add(stem);
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.bezierCurveTo(0.14, 0.06, 0.16, 0.26, 0, 0.42);
      sh.bezierCurveTo(-0.16, 0.26, -0.14, 0.06, 0, 0);
      const lg = new THREE.ShapeGeometry(sh, 10);
      const lp = lg.attributes.position;
      for (let k = 0; k < lp.count; k++) lp.setZ(k, -Math.abs(lp.getX(k)) * 0.5 - lp.getY(k) * lp.getY(k) * 0.5);
      lg.computeVertexNormals();
      add(new THREE.CylinderGeometry(0.006, 0.008, len, 6), M.leaf, 0, (Math.cos(tilt) * len) / 2, (Math.sin(tilt) * len) / 2, {
        parent: stem,
        r: [tilt, 0, 0],
      });
      const lf = add(lg, M.leaf, 0, Math.cos(tilt) * len, Math.sin(tilt) * len, { parent: stem, r: [tilt + 0.5, 0, 0] });
      lf.scale.setScalar(0.8 + rnd() * 0.7);
    }
  }

  {
    // steam off the mug
    const puffs = new Puffs(6, { aspect: 1.3 });
    scene.add(puffs.mesh);
    anim.push((t) => {
      for (let i = 0; i < 6; i++) {
        const u = (t * 0.22 + i / 6) % 1;
        puffs.set(
          i,
          -0.04 + Math.sin(t * 0.9 + i * 2.4) * 0.02 * (1 + u * 2),
          0.6 + u * 0.2,
          1.58 + Math.cos(t * 0.7 + i) * 0.015,
          0.04 + u * 0.1,
          0.08 * Math.sin(u * Math.PI),
        );
      }
    });
  }
  return { W, ZB, HT, WIN };
}
