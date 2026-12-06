// Dark lounge exterior: street level in a New York alley, wet neon night and a real day.
import * as THREE from 'three';
import { tex, rbox, tint, Boxes, Puffs, mergeStatic, GLSL_NOISE, clamp, lerp, smooth, lerpColor, makeRnd } from '../../kit.js';

export function buildAlley(S) {
  const { ctx, rnd, ENV, U, anim, scene, ext, XM, tod } = S;
  const Q = ctx.quality;
  const renderer = ctx.renderer;
  let keyLight,
    extBake = null;
  let twDay = null;
  // one material per kind of prop, so the static merge can fold each kind into a single draw call
  const shared = {
    dial: new THREE.MeshStandardMaterial({ color: 0xcfd6da, roughness: 0.15, metalness: 0.2 }),
    pot: new THREE.MeshStandardMaterial({ color: 0x8a4a2f, roughness: 0.9 }),
    shrub: new THREE.MeshStandardMaterial({ color: 0x1f5a2e, roughness: 0.9, flatShading: true }),
    bottle: [
      new THREE.MeshStandardMaterial({ color: 0x2e5a34, roughness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0x5a3a1c, roughness: 0.2 }),
    ],
    rubber: new THREE.MeshStandardMaterial({ color: 0x0a0a0a }),
    bag: new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.22 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.8 }),
    // Small glowing things (bulbs, headlights, cat eyes): one material, the colour of each is in its vertices.
    dots: new THREE.MeshBasicMaterial({ vertexColors: true }),
    // Light pools on the road and the walls that real lights used to make (headlights, the deli's green
    // neon): additive decals, coloured per vertex. They fade out with the day like every other glow.
    pool: new THREE.MeshBasicMaterial({
      vertexColors: true,
      map: tex(64, 64, (g, w, h) => {
        const gr = g.createRadialGradient(32, 32, 1, 32, 32, 31);
        gr.addColorStop(0, '#ffffff');
        gr.addColorStop(0.35, '#6a6a6a');
        gr.addColorStop(1, '#000000');
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
      }),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    // Soft contact shadow under the moving cars and walkers: the sun's shadow map is static (review I7).
    blob: new THREE.MeshBasicMaterial({
      color: 0x000000,
      alphaMap: tex(64, 64, (g, w, h) => {
        const gr = g.createRadialGradient(32, 32, 4, 32, 32, 31);
        gr.addColorStop(0, '#ffffff');
        gr.addColorStop(1, '#000000');
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
      }),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.5 }), // car bodies
    coat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), // walkers: coat and head
    leg: new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.8 }),
    brolly: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }),
  };
  shared.dots.userData.dayGlow = 0.5;
  shared.pool.userData.dayGlow = 0;
  shared.blob.alphaMap.colorSpace = THREE.NoColorSpace;
  /** A flat additive light pool lying on the ground (rx = -90 degrees) or standing on a wall. */
  const pool = (parent, w, d, color, x, y, z, flat = true) => {
    const m = new THREE.Mesh(tint(new THREE.PlaneGeometry(w, d), color), shared.pool);
    m.position.set(x, y, z);
    if (flat) m.rotation.x = -Math.PI / 2;
    parent.add(m);
    return m;
  };
  // Soft shadows under the moving cars and walkers: registered here, drawn as one instanced mesh that
  // the clock block at the end of this file places every frame.
  const blobs = [];
  const blob = (actor, w, d, y) => blobs.push({ actor, w, d, y });
  const umbrellas = [];
  // Lights that are painted into the walls' light map instead of being shaded per pixel:
  // [colour, intensity (cd), range, x, y, z]. Only three real point lights are left (door lamp, neon, deli).
  const baked = [];
  // how much of its night glow a lit surface keeps by day (default: almost none)
  const dayGlow = (m, k) => {
    m.userData.dayGlow = k;
    return m;
  };
  // ===== DARK: street level in a New York alley on a wet night
  ext.fog = new THREE.Fog(0x1a1020, 12, 120);
  const GY = 0.38,
    AW = 2.5,
    ZE = -34,
    WH = 30;
  const hemiN = new THREE.HemisphereLight(0x3a3050, 0x241410, 1.1);
  let flash = 0; // lightning, set by the rain block
  const sstep = (a, b, x) => {
    const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  const lateF = () => {
    const h = ENV.hour;
    return h < 12 ? sstep(0.3, 2, h) * (1 - sstep(4.5, 5.5, h)) : 0;
  };
  const blueF = () => {
    const h = ENV.hour;
    return sstep(4.8, 6, h) * (1 - sstep(19, 20.5, h));
  };
  // Weather the whole alley shares, refreshed every frame by the clock block at the end of this file.
  const W = { day: 0, rain: 1, wet: 1, over: 1, sun: 0 };
  const nightU = {
    uBlue: { value: 0 },
    uFlash: { value: 0 },
    uDay: { value: 0 },
    uOver: { value: 0 },
    uTime: U.uTime,
    uSkyTop: { value: new THREE.Color() },
    uSkyHor: { value: new THREE.Color() },
  };
  XM(
    new THREE.SphereGeometry(900, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: nightU,
      vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 d; ${GLSL_NOISE}
      uniform float uBlue, uFlash, uDay, uOver, uTime; uniform vec3 uSkyTop, uSkyHor;
      void main(){ vec3 n = normalize(d); float h = max(n.y,0.);
        // night: city glow under low cloud
        vec3 c = mix(mix(vec3(.26,.13,.16), vec3(.30,.26,.42), uBlue), mix(vec3(.02,.02,.05), vec3(.05,.08,.22), uBlue), pow(h,.35)); c += vec3(.7,.75,1.)*uFlash;
        vec2 q = n.xz/max(h,.08); float cl = vn(q*1.4)*.6+vn(q*3.1)*.4; c += vec3(.20,.10,.10)*smoothstep(.45,.8,cl)*(1.-h);
        // day: blue between drifting cloud, closing to a flat grey lid when it is overcast
        vec2 qd = q*.9 + vec2(uTime*.006, uTime*.002); float cd = vn(qd)*.55+vn(qd*2.3+3.)*.3+vn(qd*5.1)*.15;
        vec3 sky = mix(uSkyHor, uSkyTop, pow(h,.5));
        float cover = smoothstep(.62-.5*uOver, .78-.4*uOver, cd);
        vec3 cloud = mix(vec3(1.02,1.,.97), vec3(.52,.55,.6), uOver*.8+.2*cd);
        vec3 dayc = mix(sky, cloud, cover);
        gl_FragColor = vec4(mix(c, dayc, uDay),1.); }`,
    }),
    0,
    0,
    0,
  );
  // --- brick with mortar, stains and relief
  const brick = (hue, light) => {
    const draw = (g, w, h, bump) => {
      g.fillStyle = bump ? '#3a3a3a' : '#1b1513';
      g.fillRect(0, 0, w, h);
      const bh = 16,
        bw = 46;
      for (let r = 0; r < h / bh; r++)
        for (let c = -1; c < w / bw + 1; c++) {
          const x = c * bw + (r % 2 ? bw / 2 : 0);
          const v = rnd();
          g.fillStyle = bump ? `rgb(${150 + v * 70},${150 + v * 70},${150 + v * 70})` : `hsl(${hue + v * 12},${30 + v * 22}%,${light + v * 10}%)`;
          g.fillRect(x + 1.5, r * bh + 1.5, bw - 3, bh - 3);
        }
      if (!bump) {
        for (let i = 0; i < 40; i++) {
          const x = rnd() * w;
          const gr = g.createLinearGradient(0, 0, 0, h);
          gr.addColorStop(0, 'rgba(0,0,0,0)');
          gr.addColorStop(0.3 + rnd() * 0.4, `rgba(0,0,0,${0.15 + rnd() * 0.3})`);
          gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr;
          g.fillRect(x, 0, 10 + rnd() * 50, h);
        }
      }
    };
    rnd.seed(99);
    const map = tex(1024, 512, (g, w, h) => draw(g, w, h, false), [10, 7]);
    rnd.seed(99);
    const bump = tex(1024, 512, (g, w, h) => draw(g, w, h, true), [10, 7]);
    bump.colorSpace = THREE.NoColorSpace;
    return new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.4, roughness: 0.82 });
  };
  const wallL = brick(8, 13),
    wallR = brick(20, 12),
    wallF = brick(14, 12),
    darkRoof = new THREE.MeshStandardMaterial({ color: 0x1a1513, roughness: 0.9 });
  const WL = -ZE - 2.4;
  XM(new THREE.PlaneGeometry(WL, WH), wallL, -AW, GY + WH / 2, (ZE - 2.4) / 2, Math.PI / 2);
  XM(new THREE.PlaneGeometry(WL, WH), wallR, AW, GY + WH / 2, (ZE - 2.4) / 2, -Math.PI / 2);
  // --- lived-in windows: curtains, blinds, a TV, plants on the sill
  const winT = (kind) =>
    tex(128, 192, (g, w, h) => {
      const warm = kind % 3 !== 2;
      g.fillStyle = kind === 5 ? '#0a1626' : warm ? '#f2b56a' : '#bfe0ff';
      g.fillRect(0, 0, w, h);
      if (kind === 0) {
        g.fillStyle = 'rgba(120,50,30,0.55)';
        g.fillRect(0, 0, w * 0.34, h);
        g.fillRect(w * 0.7, 0, w * 0.3, h);
        for (let x = 0; x < w * 0.34; x += 7) {
          g.fillStyle = 'rgba(60,20,10,0.35)';
          g.fillRect(x, 0, 2, h);
        }
      }
      if (kind === 1) {
        for (let y = 0; y < h; y += 9) {
          g.fillStyle = 'rgba(70,45,20,0.55)';
          g.fillRect(0, y, w, 4);
        }
      }
      if (kind === 2) {
        g.fillStyle = 'rgba(20,40,70,0.5)';
        g.fillRect(0, h * 0.55, w, h * 0.45);
        g.fillStyle = '#e8f6ff';
        g.fillRect(w * 0.2, h * 0.62, w * 0.5, h * 0.22);
      }
      if (kind === 3) {
        g.fillStyle = 'rgba(40,20,10,0.8)';
        g.beginPath();
        g.arc(w * 0.5, h * 0.52, 16, 0, 6.3);
        g.fill();
        g.fillRect(w * 0.36, h * 0.6, w * 0.28, h * 0.4);
        g.fillStyle = 'rgba(30,70,30,0.9)';
        for (let i = 0; i < 7; i++) {
          g.beginPath();
          g.ellipse(w * 0.15 + i * 4, h * 0.86 - i * 5, 5, 13, i * 0.4, 0, 6.3);
          g.fill();
        }
      }
      if (kind === 4) {
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.fillRect(0, 0, w, h * 0.45);
        g.fillStyle = 'rgba(90,50,20,0.6)';
        for (let i = 0; i < 6; i++) g.fillRect(8 + i * 19, h * 0.5, 13, h * 0.5);
      }
      if (kind === 5) {
        g.fillStyle = 'rgba(120,180,255,0.9)';
        g.fillRect(w * 0.25, h * 0.5, w * 0.5, h * 0.3);
      }
      g.strokeStyle = '#0b0b0c';
      g.lineWidth = 7;
      g.strokeRect(0, 0, w, h);
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(0, h / 2);
      g.lineTo(w, h / 2);
      g.moveTo(w / 2, 0);
      g.lineTo(w / 2, h);
      g.stroke();
    });
  // Kinds 0..4 share one atlas texture and one material (one draw call for every lit window);
  // kind 5, the flickering TV, is its own.
  const winAtlas = tex(640, 192, (g) => {
    for (let k = 0; k < 5; k++) g.drawImage(winT(k).image, k * 128, 0);
  });
  const winLit = new THREE.MeshBasicMaterial({ map: winAtlas, color: new THREE.Color().setScalar(0.62) }),
    winTV = new THREE.MeshBasicMaterial({ map: winT(5), color: new THREE.Color().setScalar(0.9) });
  const darkWin = new THREE.MeshStandardMaterial({ color: 0x06080c, roughness: 0.08, metalness: 0.7 });
  [winLit, winTV].forEach((m) => {
    m.userData.live = true;
    m.userData.dayGlow = 0.3; // by day a window is glass with a dim room behind it
  });
  /** A window pane of kind 0..5 (lit) or -1 (dark). */
  const pane = (w, h, kind) => {
    const g = new THREE.PlaneGeometry(w, h);
    if (kind >= 0 && kind < 5) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + kind) / 5);
    }
    return [g, kind < 0 ? darkWin : kind === 5 ? winTV : winLit];
  };
  anim.push((t) => {
    const lf = lateF();
    winLit.color.setScalar(0.62 * (1 - 0.6 * lf));
    winTV.color.setScalar(0.9 * (1 - 0.6 * lf) * (0.8 + 0.25 * Math.sin(t * 5.1) * Math.sin(t * 1.7) + 0.1 * Math.sin(t * 13)));
    nightU.uBlue.value = blueF();
  });
  const stone = new Boxes(new THREE.MeshStandardMaterial({ color: 0x4a4440, roughness: 0.85 })),
    iron = new Boxes(new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.55, metalness: 0.6 })),
    metal = new Boxes(new THREE.MeshStandardMaterial({ color: 0x7c8187, roughness: 0.45, metalness: 0.8 }));
  // `hole(x, y)`: no window there (above the roof of the low building across the avenue). The random
  // draws are made either way, so the rest of the layout does not move.
  const facadeWindows = (plane, x0, x1, y0, y1, zOrX, side, stepX = 2.6, stepY = 3.3, litP = 0.45, hole = null) => {
    for (let a = x0; a < x1; a += stepX)
      for (let y = y0; y < y1; y += stepY) {
        if (rnd() < 0.12) continue;
        const lit = rnd() < litP;
        const kind = lit ? Math.floor(rnd() * 6) : -1;
        const jit = (rnd() - 0.5) * 0.15;
        if (plane === 'x') {
          XM(...pane(1.1, 1.7, kind), side * (AW - 0.02), GY + y, a + jit, (-side * Math.PI) / 2);
          stone.add(side * (AW - 0.07), GY + y - 0.92, a + jit, 0.2, 0.1, 1.36);
          stone.add(side * (AW - 0.05), GY + y + 0.94, a + jit, 0.14, 0.16, 1.4);
          if (rnd() < 0.22) {
            metal.add(side * (AW - 0.28), GY + y - 0.58, a + jit, 0.5, 0.38, 0.62, 0, 0x8d9296);
          }
          if (rnd() < 0.18) stone.add(side * (AW - 0.22), GY + y - 0.8, a + jit + 0.3, 0.16, 0.16, 0.16, 0, 0x8a4a2f);
        } else {
          const ac = rnd() < 0.2;
          if (hole && hole(a + jit, y)) continue;
          XM(...pane(1.0, 1.6, kind), a + jit, GY + y, zOrX + 0.03, 0);
          stone.add(a + jit, GY + y - 0.87, zOrX + 0.07, 1.26, 0.1, 0.2);
          stone.add(a + jit, GY + y + 0.9, zOrX + 0.05, 1.3, 0.16, 0.14);
          if (ac) metal.add(a + jit, GY + y - 0.55, zOrX + 0.27, 0.6, 0.38, 0.5, 0, 0x8d9296);
        }
      }
  };
  rnd.seed(7);
  facadeWindows('x', ZE + 2, -5.5, 4.6, WH - 2, 0, -1);
  facadeWindows('x', ZE + 2, -5.5, 4.6, WH - 2, 0, 1);
  // --- ground floor, left: service door with a lamp, meters and pipes, posters, graffiti
  {
    XM(
      rbox(0.07, 2.25, 1.05, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x23404a, roughness: 0.45, metalness: 0.5 }),
      -AW + 0.035,
      GY + 1.12,
      -11.5,
    );
    stone.add(-AW + 0.06, GY + 2.36, -11.5, 0.14, 0.18, 1.3);
    stone.add(-AW + 0.2, GY + 0.06, -11.5, 0.5, 0.12, 1.3);
    iron.add(-AW + 0.22, GY + 2.82, -11.5, 0.4, 0.04, 0.04);
    XM(
      new THREE.ConeGeometry(0.2, 0.16, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x1c2a22, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide }),
      -AW + 0.42,
      GY + 2.74,
      -11.5,
    );
    XM(tint(new THREE.SphereGeometry(0.07, 12, 8), new THREE.Color(3.2, 2.0, 0.9)), shared.dots, -AW + 0.42, GY + 2.66, -11.5);
    const pl = new THREE.PointLight(0xffa24a, 26, 12, 2);
    pl.position.set(-AW + 0.5, GY + 2.5, -11.5);
    ext.add(pl);
    for (let i = 0; i < 4; i++) {
      metal.add(-AW + 0.1, GY + 1.5, -8.2 - i * 0.42, 0.14, 0.32, 0.3, 0, 0x6f757a);
      XM(new THREE.CircleGeometry(0.09, 16), shared.dial, -AW + 0.175, GY + 1.54, -8.2 - i * 0.42, Math.PI / 2);
    }
    [
      [-7.7, 0.03],
      [-7.55, 0.025],
      [-14.2, 0.05],
      [-22, 0.04],
    ].forEach(([z, r]) => XM(new THREE.CylinderGeometry(r, r, 14, 8), metal.mat, -AW + r + 0.02, GY + 7, z));
    const posters = tex(512, 256, (g, w, h) => {
      g.fillStyle = '#1b1513';
      g.fillRect(0, 0, w, h);
      const cols = ['#e8d44d', '#e2574c', '#f2f2ea', '#3aa6b9', '#ef8a3c', '#b56bd6'];
      for (let i = 0; i < 12; i++) {
        const x = (i % 6) * 84 + 6 + rnd() * 6,
          y = Math.floor(i / 6) * 124 + 6 + rnd() * 6;
        g.save();
        g.translate(x + 38, y + 56);
        g.rotate((rnd() - 0.5) * 0.08);
        g.fillStyle = cols[Math.floor(rnd() * 6)];
        g.fillRect(-38, -56, 76, 112);
        g.fillStyle = 'rgba(0,0,0,0.75)';
        g.fillRect(-30, -46, 60, 38);
        g.fillRect(-30, 2, 44 * rnd() + 16, 7);
        g.fillRect(-30, 16, 50, 5);
        g.fillRect(-30, 28, 36, 5);
        g.restore();
      }
      for (let i = 0; i < 30; i++) {
        g.fillStyle = 'rgba(27,21,19,0.9)';
        g.fillRect(rnd() * w, rnd() * h, 6 + rnd() * 26, 4 + rnd() * 16);
      }
    });
    XM(
      new THREE.PlaneGeometry(4.6, 2.3),
      new THREE.MeshStandardMaterial({ map: posters, roughness: 0.9 }),
      -AW + 0.012,
      GY + 1.7,
      -17.2,
      Math.PI / 2,
    );
    const graf = tex(512, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      const tag = (col, lw, off) => {
        g.strokeStyle = col;
        g.lineWidth = lw;
        g.beginPath();
        g.moveTo(40 + off, 190);
        g.bezierCurveTo(60, 20, 150, 20, 150 + off, 180);
        g.bezierCurveTo(170, 40, 250, 60, 250, 190);
        g.bezierCurveTo(300, 30, 380, 30, 350 + off, 120);
        g.bezierCurveTo(330, 220, 470, 210, 470, 80);
        g.stroke();
      };
      tag('#101010', 34, 0);
      tag('#39d0c8', 22, 0);
      tag('#f25fa8', 7, 5);
      g.fillStyle = '#f2e04a';
      for (let i = 0; i < 12; i++) {
        g.beginPath();
        g.arc(60 + rnd() * 400, 30 + rnd() * 200, 3 + rnd() * 5, 0, 6.3);
        g.fill();
      }
    });
    XM(
      new THREE.PlaneGeometry(4.2, 2.1),
      new THREE.MeshStandardMaterial({ map: graf, transparent: true, roughness: 0.9 }),
      -AW + 0.014,
      GY + 1.5,
      -25.5,
      Math.PI / 2,
    );
  }
  // --- fire escape (left) with plants and laundry across the alley
  {
    const x0 = -AW + 0.6;
    [4.3, 7.6, 10.9, 14.2, 17.5].forEach((y, i) => {
      iron.add(x0, GY + y, -15, 1.15, 0.05, 4.4);
      for (let k = 0; k <= 14; k++) iron.add(x0 + 0.56, GY + y + 0.48, -17.2 + k * 0.314, 0.022, 0.96, 0.022);
      iron.add(x0 + 0.56, GY + y + 0.97, -15, 0.04, 0.04, 4.4);
      iron.add(x0, GY + y + 0.48, -12.8, 1.15, 0.96, 0.022);
      iron.add(x0, GY + y + 0.48, -17.2, 1.15, 0.96, 0.022);
      for (let s = 0; s < 9; s++) iron.add(x0 + 0.1, GY + y - 0.3 - s * 0.33, -15 + (i % 2 ? 1 : -1) * (1.4 - s * 0.33), 0.55, 0.03, 0.2);
    });
    iron.add(x0 + 0.3, GY + 2.4, -13.2, 0.03, 3.8, 0.03);
    iron.add(x0 - 0.1, GY + 2.4, -13.2, 0.03, 3.8, 0.03);
    for (let r = 0; r < 9; r++) iron.add(x0 + 0.1, GY + 0.8 + r * 0.38, -13.2, 0.4, 0.025, 0.025);
    [
      [4.36, -13.6, 0.26],
      [4.36, -16.4, 0.2],
      [7.66, -14.2, 0.3],
      [10.96, -16.0, 0.22],
    ].forEach(([y, z, r]) => {
      XM(new THREE.CylinderGeometry(r * 0.6, r * 0.45, r, 12), shared.pot, x0 + 0.25, GY + y + r / 2 + 0.03, z);
      const f = XM(new THREE.IcosahedronGeometry(r, 1), shared.shrub, x0 + 0.25, GY + y + r * 1.5, z);
      f.scale.y = 1.2;
    });
    const cloth = new Boxes(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide }));
    const cc = [0xe9e4d8, 0x3f6fa8, 0xc94f3d, 0xe9e4d8, 0x2b2b30, 0xd9a441, 0xe9e4d8];
    cc.forEach((c, i) => {
      const t = (i + 1) / (cc.length + 1);
      cloth.add(
        -AW + 1.2 + t * (AW * 2 - 1.3),
        GY + 8.3 - Math.sin(t * Math.PI) * 0.35 - 0.4,
        -21 + (rnd() - 0.5) * 0.05,
        0.42 + rnd() * 0.2,
        0.7 + rnd() * 0.3,
        0.012,
        0,
        c,
        (rnd() - 0.5) * 0.1,
        (rnd() - 0.5) * 0.08,
      );
    });
    cloth.build(ext);
    XM(new THREE.CylinderGeometry(0.006, 0.006, AW * 2, 4), iron.mat, 0, GY + 8.28, -21).rotation.z = Math.PI / 2;
  }
  // --- right side: record shop back door, neon blade sign, awning, bicycle, crates, dumpster + cat, bags
  const neon = (txt, colr, vertical, font = 'Arial') =>
    tex(vertical ? 128 : 512, vertical ? 512 : 128, (g, cw, ch) => {
      g.fillStyle = '#060607';
      g.fillRect(0, 0, cw, ch);
      g.fillStyle = colr;
      g.shadowColor = colr;
      g.shadowBlur = 16;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `bold ${vertical ? 60 : 78}px ${font}`;
      if (vertical) [...txt].forEach((c, i) => g.fillText(c, cw / 2, 52 + (i * (ch - 100)) / (txt.length - 1)));
      else g.fillText(txt, cw / 2, ch / 2 + 4);
      g.shadowBlur = 8;
      g.strokeStyle = colr;
      g.lineWidth = 3.5;
      g.strokeRect(9, 9, cw - 18, ch - 18);
    });
  {
    const t = neon('RECORDS', '#ff4fa8', true);
    const dk = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.4, metalness: 0.6 }),
      fc = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(2.3, 2.3, 2.3) });
    fc.userData.live = true;
    fc.userData.dayGlow = 0.2;
    anim.push((tt) => {
      const f = Math.sin(tt * 0.7) > 0.985 || tt % 19 < 0.12 ? 0.5 + 0.5 * Math.sin(tt * 90) : 1;
      fc.color.setScalar(2.3 * f * (ENV.music ? 1.25 : 0.95) * (1 + ENV.pulse * 0.8));
    });
    XM(new THREE.BoxGeometry(0.16, 3.4, 0.86), [dk, dk, dk, dk, fc, fc], AW - 0.72, GY + 5.4, -9.4);
    iron.add(AW - 0.34, GY + 6.9, -9.4, 0.7, 0.05, 0.05);
    iron.add(AW - 0.34, GY + 4.0, -9.4, 0.7, 0.05, 0.05);
    const pl = new THREE.PointLight(0xff3f9c, 60, 16, 2);
    pl.position.set(AW - 1.1, GY + 4.8, -9.0);
    ext.add(pl);
    const shopWin = tex(256, 256, (g, w, h) => {
      g.fillStyle = '#f0b060';
      g.fillRect(0, 0, w, h);
      for (let r = 0; r < 4; r++) {
        g.fillStyle = '#5a3418';
        g.fillRect(0, 50 + r * 56, w, 6);
        for (let x = 4; x < w; x += 9 + rnd() * 3) {
          g.fillStyle = `hsl(${rnd() * 360},45%,${25 + rnd() * 30}%)`;
          g.fillRect(x, 6 + r * 56, 7, 44);
        }
      }
      g.strokeStyle = '#0b0b0c';
      g.lineWidth = 10;
      g.strokeRect(0, 0, w, h);
    });
    XM(
      new THREE.PlaneGeometry(2.2, 1.7),
      dayGlow(new THREE.MeshBasicMaterial({ map: shopWin, color: new THREE.Color(0.95, 0.95, 0.95) }), 0.4),
      AW - 0.02,
      GY + 1.75,
      -8.2,
      -Math.PI / 2,
    );
    XM(rbox(0.07, 2.2, 1.0, 0.01), new THREE.MeshStandardMaterial({ color: 0x5a1f1f, roughness: 0.5 }), AW - 0.035, GY + 1.1, -10.4);
    const aw = XM(
      new THREE.BoxGeometry(1.0, 0.06, 3.9),
      new THREE.MeshStandardMaterial({ color: 0x7a1f24, roughness: 0.85 }),
      AW - 0.5,
      GY + 2.85,
      -9.0,
    );
    aw.rotation.z = 0.32;
    baked.push([0xffb060, 18, 9, AW - 0.9, GY + 1.8, -8.2]); // the shop window's spill
  }
  {
    const g = new THREE.Group();
    g.position.set(AW - 0.42, GY, -12.6);
    g.rotation.set(0, 0.06, -0.12);
    ext.add(g);
    const fr = new THREE.MeshStandardMaterial({ color: 0x2f7d6b, roughness: 0.35, metalness: 0.5 }),
      tyre = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.8 });
    [-0.52, 0.52].forEach((z) => {
      XM(new THREE.TorusGeometry(0.33, 0.022, 8, 32), tyre, 0, 0.35, z, Math.PI / 2, g);
      XM(new THREE.TorusGeometry(0.31, 0.008, 6, 32), metal.mat, 0, 0.35, z, Math.PI / 2, g);
    });
    const tube = (a, b) => {
      const va = new THREE.Vector3(...a),
        vb = new THREE.Vector3(...b),
        m = XM(new THREE.CylinderGeometry(0.014, 0.014, va.distanceTo(vb), 6), fr, 0, 0, 0, 0, g);
      m.position.copy(va).add(vb).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    };
    tube([0, 0.35, -0.52], [0, 0.72, -0.18]);
    tube([0, 0.72, -0.18], [0, 0.78, 0.38]);
    tube([0, 0.78, 0.38], [0, 0.35, 0.52]);
    tube([0, 0.72, -0.18], [0, 0.36, 0.05]);
    tube([0, 0.36, 0.05], [0, 0.35, -0.52]);
    tube([0, 0.36, 0.05], [0, 0.78, 0.38]);
    tube([0, 0.78, 0.38], [0, 0.95, 0.4]);
    XM(rbox(0.1, 0.04, 0.24, 0.015), tyre, 0, 0.8, -0.2, 0, g);
    XM(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 6), metal.mat, 0, 0.95, 0.4, 0, g).rotation.z = Math.PI / 2;
  }
  {
    const crate = new THREE.MeshStandardMaterial({ color: 0x7a5a36, roughness: 0.9 });
    [
      [0, 0, 0],
      [0.05, 0.36, 0.02],
      [0.62, 0, -0.1],
      [-0.02, 0.72, 0.03],
    ].forEach(([dx, dy, dz], i) => {
      const c = XM(rbox(0.56, 0.34, 0.42, 0.012), crate, AW - 0.45 + dx * 0.2, GY + 0.17 + dy, -14.6 + dx + dz, (rnd() - 0.5) * 0.2);
      for (let k = 0; k < 6; k++)
        XM(
          new THREE.CylinderGeometry(0.035, 0.035, 0.26, 8),
          shared.bottle[k % 3 === 1 ? 1 : 0],
          c.position.x - 0.18 + (k % 3) * 0.18,
          c.position.y + 0.2,
          c.position.z - 0.09 + Math.floor(k / 3) * 0.18,
        ).visible = i === 3;
    });
  }
  {
    const g = new THREE.Group();
    g.position.set(AW - 0.95, GY, -5.6);
    ext.add(g);
    const dm = new THREE.MeshStandardMaterial({ color: 0x1f5a48, roughness: 0.5, metalness: 0.5 });
    XM(rbox(1.5, 1.2, 2.3, 0.03), dm, 0, 0.65, 0, 0, g);
    const lid = XM(rbox(1.56, 0.07, 2.36, 0.02), new THREE.MeshStandardMaterial({ color: 0x141618, roughness: 0.5 }), 0, 1.3, 0, 0, g);
    lid.rotation.z = 0.04;
    [-0.9, 0.9].forEach((z) => XM(rbox(0.12, 0.1, 0.4, 0.02), metal.mat, -0.78, 1.0, z, 0, g));
    [-0.95, 0.95].forEach(
      (z) => (XM(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 12), shared.rubber, -0.55, 0.05, z, 0, g).rotation.x = Math.PI / 2),
    );
    const fur = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.95 }),
      cat = new THREE.Group();
    cat.position.set(-0.3, 1.34, 0.55);
    cat.rotation.y = -1.1;
    g.add(cat);
    const b = XM(new THREE.SphereGeometry(0.17, 20, 14), fur, 0, 0.2, 0, 0, cat);
    b.scale.set(0.9, 1.2, 1.0);
    const ch = XM(new THREE.SphereGeometry(0.105, 20, 14), fur, 0, 0.46, 0.05, 0, cat);
    ch.scale.set(1.1, 0.95, 1);
    [-1, 1].forEach((sx) => {
      const e = XM(new THREE.ConeGeometry(0.04, 0.09, 4), fur, sx * 0.065, 0.57, 0.04, 0, cat);
      e.rotation.z = -sx * 0.25;
      XM(tint(new THREE.SphereGeometry(0.016, 8, 6), new THREE.Color(1.8, 2.6, 0.5)), shared.dots, sx * 0.042, 0.475, 0.143, 0, cat);
      XM(new THREE.SphereGeometry(0.045, 10, 8), fur, sx * 0.07, 0.04, 0.12, 0, cat);
    });
    const tail = XM(new THREE.TorusGeometry(0.16, 0.024, 8, 24, Math.PI * 1.2), fur, 0.04, 0.045, -0.02, 0, cat);
    tail.rotation.x = Math.PI / 2;
    S.dyn(tail);
    S.dyn(ch);
    anim.push((t) => {
      tail.rotation.z = Math.sin(t * 1.3) * 0.25 + Math.sin(t * 3.7) * 0.06;
      ch.rotation.y = Math.sin(t * 0.23) * 0.7 * Math.max(0, Math.sin(t * 0.11));
    });
    for (let i = 0; i < 6; i++) {
      const bag = XM(new THREE.IcosahedronGeometry(0.3 + rnd() * 0.16, 2), shared.bag, -1.05 - rnd() * 0.5, 0.24, -1.2 + i * 0.5 + rnd() * 0.2, 0, g);
      bag.scale.set(1, 0.72, 1);
      XM(new THREE.ConeGeometry(0.06, 0.14, 6), bag.material, bag.position.x, bag.position.y + 0.26, bag.position.z, 0, g);
    }
  }
  // --- overhead: string lights, cables, a rooftop water tower against the sky
  {
    const bulbs = [];
    [
      [-6.4, 5.0],
      [-10.5, 6.2],
      [-15.5, 5.3],
      [-21.5, 6.8],
      [-28, 5.9],
    ].forEach(([z, y], k) => {
      const n = 16,
        pts = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = [-AW + 0.06 + t * (AW * 2 - 0.12), GY + y - Math.sin(t * Math.PI) * 0.8, z + (k % 2 ? 1 : -1) * (t - 0.5) * 2.6];
        pts.push(new THREE.Vector3(...p));
        if (i > 0 && i < n) bulbs.push(p);
      }
      XM(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.006, 4), iron.mat, 0, 0, 0);
    });
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), bulbs.length);
    const m4 = new THREE.Matrix4(),
      c = new THREE.Color();
    bulbs.forEach((b, i) => {
      m4.makeTranslation(b[0], b[1] - 0.04, b[2]);
      im.setMatrixAt(i, m4);
      c.setRGB(2.6, 1.7 + rnd() * 0.3, 0.75 + rnd() * 0.3);
      im.setColorAt(i, c);
    });
    ext.add(im);
    [
      [-8.5, 5.8],
      [-19, 7.8],
      [-26, 5.2],
    ].forEach(([z, y]) => baked.push([0xffb468, 22, 14, 0, GY + y - 1, z])); // what the strings throw on the brick
    const wt = new THREE.Group();
    wt.position.set(-AW - 3.4, GY + WH, -19);
    ext.add(wt);
    const wd = new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.9 });
    XM(new THREE.CylinderGeometry(1.7, 1.7, 3.4, 20), wd, 0, 4.6, 0, 0, wt);
    XM(new THREE.ConeGeometry(1.95, 1.4, 20), new THREE.MeshStandardMaterial({ color: 0x25262a, roughness: 0.6 }), 0, 7.0, 0, 0, wt);
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].forEach(([sx, sz]) => XM(new THREE.BoxGeometry(0.14, 3.0, 0.14), iron.mat, sx * 1.15, 1.5, sz * 1.15, 0, wt));
    [3.4, 4.6, 5.8].forEach((y) => (XM(new THREE.TorusGeometry(1.72, 0.03, 6, 32), iron.mat, 0, y, 0, 0, wt).rotation.x = Math.PI / 2));
    XM(new THREE.BoxGeometry(12, 0.5, 26), new THREE.MeshStandardMaterial({ color: 0x1a1513, roughness: 0.9 }), -3, -0.25, -2, 0, wt);
  }
  // --- wet asphalt: puddle mask drives roughness; reflections from a capture of the alley itself
  const roughT = tex(
    1024,
    1024,
    (g, w, h) => {
      g.fillStyle = '#a0a0a0';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) {
        const v = 110 + rnd() * 110;
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 4, 2 + rnd() * 4);
      }
      for (let i = 0; i < 46; i++) {
        const x = rnd() * w,
          y = rnd() * h,
          r = 18 + rnd() * 80;
        g.save();
        g.translate(x, y);
        g.rotate(rnd() * 3);
        g.scale(1.8, 1);
        const gr = g.createRadialGradient(0, 0, r * 0.45, 0, 0, r);
        gr.addColorStop(0, 'rgba(10,10,10,1)');
        gr.addColorStop(1, 'rgba(10,10,10,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(0, 0, r, 0, 6.3);
        g.fill();
        g.restore();
      }
      g.fillStyle = 'rgba(14,14,14,0.9)';
      g.fillRect(w / 2 - 14, 0, 28, h);
    },
    [1, 7],
  );
  roughT.colorSpace = THREE.NoColorSpace;
  const ground = XM(
    new THREE.PlaneGeometry(AW * 2, WL + 2),
    new THREE.MeshStandardMaterial({ color: 0x111114, roughnessMap: roughT, roughness: 1, envMapIntensity: 3.2 }),
    0,
    GY,
    (ZE - 2.4) / 2,
  );
  ground.rotation.x = -Math.PI / 2;
  const avenue = XM(
    new THREE.PlaneGeometry(160, 26),
    new THREE.MeshStandardMaterial({ color: 0x0e0e12, roughness: 0.32, envMapIntensity: 3.2 }),
    0,
    GY - 0.12,
    ZE - 13,
  );
  avenue.rotation.x = -Math.PI / 2;
  stone.add(0, GY - 0.06, ZE - 0.3, AW * 2 + 6, 0.12, 0.6);
  [-1, 1].forEach((s) => stone.add(s * (AW + 3), GY - 0.06, ZE - 1.6, 6, 0.12, 3.2));
  {
    XM(
      new THREE.CylinderGeometry(0.38, 0.38, 0.02, 24),
      new THREE.MeshStandardMaterial({ color: 0x1b1b1e, roughness: 0.5, metalness: 0.8 }),
      0.5,
      GY + 0.011,
      -17,
    );
    const pt = new THREE.MeshStandardMaterial({ color: 0xcfc27a, roughness: 0.6 });
    for (let i = 0; i < 7; i++) XM(new THREE.PlaneGeometry(0.14, 1.0), pt, -AW + 0.5, GY + 0.006, -6 - i * 2.1).rotation.set(-Math.PI / 2, 0, 0.5);
  }
  // --- the avenue: deli across the street, taxi, traffic light, hydrant, people in the window
  {
    const fz = ZE - 24;
    // The building across the avenue is a low one (the shop and two floors): above its roof the sky
    // shows from the lounge, between the alley's walls. It used to be 46 m of wall that filled the window
    // to the top. The bricks and windows that are left keep the positions they had.
    const ROOF = 10.0;
    {
      const g = new THREE.PlaneGeometry(90, ROOF),
        uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) * ROOF) / 46);
      XM(g, wallF, 0, GY + ROOF / 2, fz);
      stone.add(0, GY + ROOF + 0.11, fz + 0.1, 90, 0.22, 0.5); // coping
      XM(new THREE.BoxGeometry(90, 0.3, 14), darkRoof, 0, GY + ROOF - 0.2, fz - 7.2); // the roof itself, for the sun and the puddles
      // roof clutter against the sky: a chimney stack, a vent, a stair bulkhead further back
      stone.add(-2.9, GY + ROOF + 0.85, fz - 1.4, 0.8, 1.7, 0.8, 0, 0x4a3a34);
      stone.add(-2.9, GY + ROOF + 1.78, fz - 1.4, 0.95, 0.16, 0.95);
      metal.add(1.9, GY + ROOF + 0.45, fz - 2.2, 0.7, 0.9, 0.7, 0, 0x6f757a);
      stone.add(3.6, GY + ROOF + 1.25, fz - 6, 3.2, 2.5, 3.4, 0, 0x3d3532);
    }
    rnd.seed(21);
    facadeWindows('z', -22, 22, 5.6, 44, fz, 0, 2.3, 3.2, 0.5, (x, y) => y > ROOF - 1.2);
    const deli = tex(1024, 256, (g, w, h) => {
      g.fillStyle = '#f6c877';
      g.fillRect(0, 0, w, h);
      for (let r = 0; r < 3; r++) {
        g.fillStyle = '#6b4322';
        g.fillRect(0, 70 + r * 60, w, 5);
        for (let x = 6; x < w; x += 12 + rnd() * 6) {
          g.fillStyle = `hsl(${rnd() * 360},55%,${35 + rnd() * 30}%)`;
          g.fillRect(x, 28 + r * 60, 9, 40);
        }
      }
      g.fillStyle = 'rgba(20,12,8,0.85)';
      [
        [220, 150],
        [560, 140],
        [610, 150],
      ].forEach(([x, y]) => {
        g.beginPath();
        g.arc(x, y, 22, 0, 6.3);
        g.fill();
        g.fillRect(x - 26, y + 20, 52, 110);
      });
      g.strokeStyle = '#0c0c0d';
      g.lineWidth = 12;
      for (let x = 0; x <= w; x += 256) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, h);
        g.stroke();
      }
      g.strokeRect(0, 0, w, h);
    });
    XM(
      new THREE.PlaneGeometry(11, 2.75),
      dayGlow(new THREE.MeshBasicMaterial({ map: deli, color: new THREE.Color(0.85, 0.85, 0.85) }), 0.5),
      -0.6,
      GY + 1.55,
      fz + 0.04,
    );
    const aw = XM(
      new THREE.BoxGeometry(11.6, 0.08, 1.5),
      new THREE.MeshStandardMaterial({ color: 0x1f5a3a, roughness: 0.8 }),
      -0.6,
      GY + 3.25,
      fz + 0.72,
    );
    aw.rotation.x = 0.3;
    XM(
      new THREE.PlaneGeometry(4.4, 1.1),
      new THREE.MeshBasicMaterial({ map: neon('DELI·24H', '#7dff8a', false), color: new THREE.Color(2.2, 2.2, 2.2) }),
      -0.6,
      GY + 4.5,
      fz + 0.06,
    );
    const pl = new THREE.PointLight(0xffc37a, 220, 34, 2);
    pl.position.set(-0.6, GY + 2.2, fz + 4);
    ext.add(pl);
    // the sign's green on the wall around it and on the pavement below (was a point light)
    pool(ext, 8, 4.4, new THREE.Color(0.04, 0.34, 0.1), -0.6, GY + 4.5, fz + 0.045, false);
    pool(ext, 9, 4.5, new THREE.Color(0.05, 0.22, 0.08), -0.6, GY - 0.1, fz + 2.6);
    const taxi = new THREE.Group();
    taxi.position.set(1.1, GY - 0.12, ZE - 7.5);
    taxi.rotation.y = 0.04;
    ext.add(taxi);
    const ym = new THREE.MeshStandardMaterial({ color: 0xf5b819, roughness: 0.3, metalness: 0.3 }),
      glass = new THREE.MeshStandardMaterial({ color: 0x0b1016, roughness: 0.08, metalness: 0.8 });
    XM(rbox(4.5, 0.62, 1.82, 0.16), ym, 0, 0.68, 0, 0, taxi);
    // head and tail light pools on the wet road (were two point lights)
    pool(taxi, 6.5, 3.4, new THREE.Color(0.5, 0.44, 0.32), 5.0, 0.02, 0);
    pool(taxi, 3.2, 2.6, new THREE.Color(0.3, 0.03, 0.02), -3.4, 0.02, 0);
    XM(rbox(2.5, 0.56, 1.62, 0.2), glass, -0.15, 1.24, 0, 0, taxi);
    XM(rbox(2.56, 0.07, 1.66, 0.03), ym, -0.15, 1.52, 0, 0, taxi);
    XM(tint(rbox(0.52, 0.17, 0.22, 0.04), new THREE.Color(3, 2.5, 1.4)), shared.dots, -0.15, 1.66, 0, 0, taxi);
    XM(rbox(4.52, 0.1, 1.84, 0.02), new THREE.MeshStandardMaterial({ color: 0x111, roughness: 0.6 }), 0, 0.72, 0, 0, taxi).scale.y = 0.6;
    [
      [-1.45, 0.34],
      [1.45, 0.34],
    ].forEach(([x, y]) =>
      [-0.86, 0.86].forEach((z) => {
        const wh = XM(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 24), shared.tyre, x, y, z, 0, taxi);
        wh.rotation.x = Math.PI / 2;
        XM(new THREE.CylinderGeometry(0.19, 0.19, 0.25, 16), metal.mat, x, y, z, 0, taxi).rotation.x = Math.PI / 2;
      }),
    );
    [0.62, -0.62].forEach((z) => XM(tint(new THREE.SphereGeometry(0.1, 12, 8), new THREE.Color(3, 2.8, 2.3)), shared.dots, 2.26, 0.72, z, 0, taxi));
    {
      // hazard lights: both tail lamps blink together, so they share one material
      const tail = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.2) });
      tail.userData.live = true;
      [0.66, -0.66].forEach((z) => XM(new THREE.SphereGeometry(0.1, 12, 8), tail, -2.26, 0.78, z, 0, taxi));
      anim.push((t) => {
        const on = t % 1.1 < 0.55;
        tail.color.setRGB(on ? 3 : 0.5, on ? 0.9 : 0.06, on ? 0.15 : 0.04);
      });
    }
    const pole = new THREE.Group();
    pole.position.set(-AW - 0.7, GY, ZE - 1.4);
    ext.add(pole);
    XM(new THREE.CylinderGeometry(0.07, 0.09, 5.6, 10), iron.mat, 0, 2.8, 0, 0, pole);
    XM(rbox(0.3, 0.9, 0.3, 0.04), new THREE.MeshStandardMaterial({ color: 0xc9a21c, roughness: 0.5 }), 0, 4.6, 0.2, 0, pole);
    {
      // the three lamps are one instanced mesh; the lit one is picked by instance colour
      const tlc = [
          [3, 0.2, 0.15],
          [3, 2.0, 0.2],
          [0.2, 3, 0.6],
        ],
        tlm = new THREE.MeshBasicMaterial({ color: 0xffffff }),
        tls = S.dyn(new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 12, 8), tlm, 3)),
        m4 = new THREE.Matrix4(),
        c = new THREE.Color();
      tlm.userData.live = true;
      tlm.userData.dayGlow = 0.85; // traffic lights work all day
      [0.28, 0, -0.28].forEach((dy, i) => tls.setMatrixAt(i, m4.makeTranslation(0, 4.6 + dy, 0.36)));
      pole.add(tls);
      let shown = -1;
      anim.push((t) => {
        const ph = t % 26,
          on = ph < 11 ? 0 : ph < 23 ? 2 : 1;
        tlm.color.setScalar(1); // the clock block dims it for the day after this
        if (on === shown) return;
        shown = on;
        for (let i = 0; i < 3; i++) {
          const k = i === on ? 1 : 0.05;
          tls.setColorAt(i, c.setRGB(tlc[i][0] * k, tlc[i][1] * k, tlc[i][2] * k));
        }
        tls.instanceColor.needsUpdate = true;
      });
    }
    const hy = new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.4, metalness: 0.3 });
    XM(new THREE.CylinderGeometry(0.13, 0.16, 0.6, 12), hy, AW + 0.9, GY + 0.3, ZE - 1.2);
    XM(new THREE.SphereGeometry(0.14, 12, 8), hy, AW + 0.9, GY + 0.62, ZE - 1.2);
    XM(new THREE.CylinderGeometry(0.06, 0.06, 0.44, 8), hy, AW + 0.9, GY + 0.42, ZE - 1.2).rotation.z = Math.PI / 2;
    {
      const mk = (colr) => {
        const car = new THREE.Group();
        XM(tint(rbox(4.3, 0.6, 1.8, 0.16), colr), shared.paint, 0, 0.66, 0, 0, car);
        XM(tint(rbox(2.3, 0.52, 1.6, 0.2), 0x0b1016), shared.paint, -0.2, 1.2, 0, 0, car); // cabin: same draw call as the body
        [
          [2.16, 0.7, 0.6, [3, 2.8, 2.3]],
          [2.16, 0.7, -0.6, [3, 2.8, 2.3]],
          [-2.16, 0.76, 0.64, [2.4, 0.2, 0.15]],
          [-2.16, 0.76, -0.64, [2.4, 0.2, 0.15]],
        ].forEach(([x, y, z, c]) => XM(tint(new THREE.SphereGeometry(0.09, 10, 8), new THREE.Color(...c)), shared.dots, x, y, z, 0, car));
        pool(car, 9, 4.2, new THREE.Color(0.62, 0.55, 0.4), 5.6, 0.02, 0); // headlights on the road (was a point light)
        blob(car, 5.4, 2.6, 0.015);
        ext.add(car);
        S.dyn(car, true);
        return car;
      };
      const c1 = mk(0x20242c),
        c2 = mk(0x7a1f1f);
      c2.rotation.y = Math.PI;
      anim.push((t) => {
        const lf = 1 + 2.2 * lateF();
        const u1 = ((t + 3) % (13 * lf)) / 3.2,
          u2 = ((t + 9.5) % (17 * lf)) / 3.6;
        c1.position.set(-46 + u1 * 92, GY - 0.12, ZE - 12.5);
        c1.visible = u1 < 1;
        c2.position.set(46 - u2 * 92, GY - 0.12, ZE - 17);
        c2.visible = u2 < 1;
      });
    }
    {
      const mkP = (coat, umb) => {
        const p = new THREE.Group();
        XM(tint(new THREE.CapsuleGeometry(0.2, 0.75, 6, 12), coat), shared.coat, 0, 1.0, 0, 0, p);
        XM(tint(new THREE.SphereGeometry(0.12, 12, 10), 0xc99a7a), shared.coat, 0, 1.72, 0, 0, p);
        blob(p, 0.9, 0.9, 0.012);
        const brolly = S.dyn(new THREE.Group(), true); // only up while it rains
        p.add(brolly);
        umbrellas.push(brolly);
        XM(tint(new THREE.CylinderGeometry(0.012, 0.012, 1.0, 6), 0x101012), shared.brolly, 0.22, 1.75, 0, 0, brolly);
        XM(tint(new THREE.ConeGeometry(0.62, 0.26, 10, 1, true), umb), shared.brolly, 0.22, 2.3, 0, 0, brolly);
        ext.add(p);
        S.dyn(p, true);
        return p;
      };
      const P = [mkP(0x4a2f2a, 0xb3261e), mkP(0x26344a, 0x1b1b1f), mkP(0x5a5340, 0xe9c95a)];
      // all six legs are one instanced mesh, posed from each walker's own matrix
      const legs = S.dyn(new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.075, 0.5, 4, 8), shared.leg, P.length * 2)),
        m4 = new THREE.Matrix4(),
        leg = new THREE.Matrix4(),
        none = new THREE.Matrix4().makeScale(0, 0, 0);
      legs.frustumCulled = false;
      ext.add(legs);
      anim.push((t) => {
        for (let i = 0; i < P.length; i++) {
          const p = P[i],
            per = 31 + i * 9,
            u = ((t + i * 11 + 6) % per) / 9,
            dir = i % 2 ? -1 : 1;
          p.visible = u < 1;
          if (p.visible) {
            p.position.set(dir * (-9 + u * 18), GY + Math.abs(Math.sin(t * 6 + i)) * 0.03, ZE - 2.2 - i * 0.5);
            p.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
            p.updateMatrix();
          }
          for (let k = 0; k < 2; k++) {
            if (p.visible) {
              leg.makeRotationX(Math.sin(t * 6 + k * Math.PI + i) * 0.5).setPosition(k ? 0.09 : -0.09, 0.38, 0);
              legs.setMatrixAt(i * 2 + k, m4.multiplyMatrices(p.matrix, leg));
            } else legs.setMatrixAt(i * 2 + k, none);
          }
        }
        legs.instanceMatrix.needsUpdate = true;
      });
    }
    {
      const pl = S.dyn(XM(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), 0, 0, 0));
      pl.material.userData.live = true;
      anim.push((t) => {
        const u = ((t + 20) % 96) / 60;
        pl.visible = u < 1;
        pl.position.set(-60 + u * 120, GY + 62 + u * 8, -260);
        const b = t % 1.3 < 0.12;
        pl.material.color.setRGB(b ? 4 : 0.5, b ? 0.6 : 0.5, b ? 0.5 : 0.6);
      });
    }
    // far towers: lit windows by night, hazy blue-grey slabs by day
    twDay = new THREE.MeshBasicMaterial({
      map: tex(128, 512, (g, w, h) => {
        g.fillStyle = '#93a5ba';
        g.fillRect(0, 0, w, h);
        for (let y = 5; y < h; y += 9) {
          g.fillStyle = 'rgba(52,70,96,0.5)';
          g.fillRect(4, y, w - 8, 4);
        }
        for (let x = 0; x < w; x += 16) {
          g.fillStyle = 'rgba(160,176,196,0.9)';
          g.fillRect(x, 0, 3, h);
        }
      }),
      fog: false,
      transparent: true,
      opacity: 0,
    });
    twDay.userData.live = true;
    const tw = tex(256, 1024, (g, w, h) => {
      g.fillStyle = '#05060b';
      g.fillRect(0, 0, w, h);
      for (let y = 6; y < h; y += 9)
        for (let x = 5; x < w; x += 8)
          if (rnd() < 0.22) {
            g.fillStyle = rnd() < 0.8 ? `rgba(255,${190 + rnd() * 50},${120 + rnd() * 70},${0.4 + rnd() * 0.6})` : 'rgba(170,220,255,0.8)';
            g.fillRect(x, y, 4, 5);
          }
    });
    // One material for every tower face, so the static merge makes them one draw call. Over the low roof
    // across the avenue the edge of the first tower shows on the left; the rest is open sky.
    const twNight = new THREE.MeshBasicMaterial({ map: tw, fog: false, color: new THREE.Color(0.6, 0.6, 0.7) });
    [
      [-24, 120, -210, 26],
      [-34, 170, -300, 30],
      [34, 96, -190, 22],
      [-40, 90, -180, 24],
      [58, 140, -330, 34],
    ].forEach(([x, hh, z, w], i) => {
      XM(new THREE.PlaneGeometry(w, hh), twNight, x, GY + hh / 2, z);
      XM(new THREE.PlaneGeometry(w, hh), twDay, x, GY + hh / 2, z + 0.5);
      if (i === 1) {
        XM(new THREE.PlaneGeometry(w * 0.55, 40), twNight, x, GY + hh + 20, z);
        XM(new THREE.CylinderGeometry(0.4, 0.8, 34, 6), new THREE.MeshBasicMaterial({ color: 0x0a0b10, fog: false }), x, GY + hh + 57, z);
        XM(new THREE.SphereGeometry(1.2, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.3, 0.2), fog: false }), x, GY + hh + 75, z);
      }
    });
  }
  stone.build(ext);
  iron.build(ext);
  metal.build(ext);
  {
    // steam from the manhole: nine puffs, one draw call
    const puffs = new Puffs(9, { color: 0xd8c8c0 });
    ext.add(puffs.mesh);
    anim.push((t) => {
      for (let i = 0; i < 9; i++) {
        const u = (t * 0.16 + i / 9) % 1;
        puffs.set(
          i,
          0.5 + Math.sin(i * 2.1 + t * 0.4) * 0.25 * u + u * 0.5,
          GY + 0.1 + u * 4.2,
          -17 + Math.cos(i * 1.7) * 0.2,
          0.5 + u * 2.4,
          0.187 * Math.sin(u * Math.PI),
        );
      }
    });
  }
  // --- drizzle: streaks falling through the lamplight
  {
    const N = 900,
      pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (rnd() - 0.5) * AW * 2,
        y = GY + rnd() * 9,
        z = -3 - rnd() * 34;
      pos.set([x, y, z, x + 0.01, y - 0.24, z], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // The fall happens in the vertex shader (uFall wraps every streak over the 9 m column), so nothing is
    // re-uploaded per frame.
    const rainU = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uFall: { value: 0 }, uOpacity: { value: 0.16 }, uColor: { value: new THREE.Color(0xbfd8ff) } },
    ]);
    const rainMat = new THREE.ShaderMaterial({
      uniforms: rainU,
      fog: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: `uniform float uFall;
        #include <common>
        #include <fog_pars_vertex>
        void main(){ vec3 p = position; float top = floor(float(gl_VertexID)*.5)*2. == float(gl_VertexID) ? 0. : .24;
          p.y = ${GY.toFixed(2)} + mod(position.y + top - ${GY.toFixed(2)} - uFall, 9.) - top;
          vec4 mvPosition = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity;
        #include <common>
        #include <fog_pars_fragment>
        void main(){ gl_FragColor = vec4(uColor, uOpacity);
          #include <fog_fragment>
        }`,
    });
    const rain = new THREE.LineSegments(g, rainMat);
    rain.frustumCulled = false;
    ext.add(rain);
    let last = 0;
    anim.push((t) => {
      const dt = Math.min(0.1, Math.max(0, t - last));
      last = t;
      const R = W.rain; // 0.3..1 through the night's drizzle cycle; by day 0 except in a shower
      rainU.uOpacity.value = (0.05 + 0.13 * R) * Math.min(1, R * 4);
      g.setDrawRange(0, Math.floor(N * Math.min(1, 0.3 + 0.7 * R) * Math.min(1, R * 4)) * 2);
      const ph = t % 71,
        fl = ph > 44 && ph < 44.5 ? Math.abs(Math.sin((ph - 44) * 50)) * (1 - (ph - 44) * 2) : 0;
      nightU.uFlash.value = fl * 0.5 * (1 - W.day);
      flash = fl * (1 - W.day);
      rainU.uFall.value = (rainU.uFall.value + dt * (7 + 6 * R)) % 9;
    });
  }
  ext.add(hemiN);
  {
    // puddle reflections: a cube capture of the alley, prefiltered into one target that is reused
    // half float where the device can render to it (as aurora and orbit do); 8-bit otherwise
    const hdrRT = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    const rt = ctx.track(new THREE.WebGLCubeRenderTarget(Q.tier === 'high' ? 256 : 128, { type: hdrRT ? THREE.HalfFloatType : THREE.UnsignedByteType }));
    const pmrem = ctx.track(new THREE.PMREMGenerator(renderer));
    let envRT = null;
    ctx.track({ dispose: () => envRT && envRT.dispose() });
    const cc = new THREE.CubeCamera(0.1, 400, rt);
    cc.position.set(0, GY - 1.3, -12);
    ext.add(cc);
    extBake = () => {
      ground.visible = avenue.visible = false;
      cc.update(renderer, ext);
      ground.visible = avenue.visible = true;
      const first = !envRT;
      envRT = pmrem.fromCubemap(rt.texture, envRT); // same target every time: no allocation per bake
      ground.material.envMap = avenue.material.envMap = envRT.texture;
      if (first) ground.material.needsUpdate = avenue.material.needsUpdate = true;
    };
  }
  // --- pigeons on the fire escape and the dumpster lid: daytime company
  {
    const prnd = makeRnd(77),
      grey = new THREE.MeshStandardMaterial({ color: 0x7d838c, roughness: 0.8 });
    // one bird, merged, then drawn seven times as one instanced mesh
    const proto = new THREE.Group();
    const body = XM(new THREE.SphereGeometry(0.085, 10, 8), grey, 0, 0.1, 0, 0, proto);
    body.scale.set(0.8, 0.85, 1.35);
    XM(new THREE.SphereGeometry(0.042, 8, 6), grey, 0, 0.2, 0.09, 0, proto);
    XM(new THREE.ConeGeometry(0.03, 0.14, 5), grey, 0, 0.09, -0.15, 0, proto).rotation.x = -1.9;
    mergeStatic(proto);
    const spots = [
      [-AW + 1.16, GY + 5.3, -14.2, 1.4],
      [-AW + 1.16, GY + 5.3, -14.9, 1.9],
      [-AW + 1.16, GY + 5.3, -16.3, 1.2],
      [AW - 0.8, GY + 1.37, -6.3, -1.8],
      [-AW + 1.16, GY + 8.6, -13.6, 1.6],
      [-0.9, GY, -9.5, 0.6],
      [-0.5, GY, -10.1, 2.4],
    ].map((sp) => [...sp, prnd() * 6]);
    const flock = S.dyn(new THREE.InstancedMesh(proto.children[0].geometry, grey, spots.length));
    flock.frustumCulled = false;
    ext.add(flock);
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(0, 0, 0, 'YXZ'),
      v = new THREE.Vector3(),
      one = new THREE.Vector3(1, 1, 1);
    anim.push((t) => {
      const here = W.day > 0.5 && W.rain < 0.2;
      flock.visible = here;
      if (!here) return;
      for (let i = 0; i < spots.length; i++) {
        const sp = spots[i],
          ph = sp[4];
        const peck = Math.max(0, Math.sin(t * 1.3 + ph * 3)) * Math.max(0, Math.sin(t * 7 + ph)); // quick dips, then a pause
        e.set(peck * 0.5, sp[3], 0);
        flock.setMatrixAt(i, m4.compose(v.set(sp[0], sp[1] + Math.abs(Math.sin(t * 0.9 + ph)) * 0.004, sp[2]), q.setFromEuler(e), one));
      }
      flock.instanceMatrix.needsUpdate = true;
    });
  }
  // --- the sun: comes down the alley from behind the lounge and rakes one wall (left in the morning, right in the afternoon)
  const sun = new THREE.DirectionalLight(0xfff0dc, 0);
  sun.target.position.set(0, GY + 4, -16);
  ext.add(sun, sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(Q.shadowSize(2048));
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 24, bottom: -20, near: 5, far: 140 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.06;
  sun.shadow.autoUpdate = false; // refreshed when the sun has moved
  const moves = (o) => {
    for (let p = o; p; p = p.parent) if (p.userData.dyn) return true;
    return false;
  };
  ext.traverse((o) => {
    // everything solid out here takes part in the sun's shadows; glowing and see-through things do not
    if (!o.isMesh || o.material.isShaderMaterial || o.material.isMeshBasicMaterial || o.material.transparent || Array.isArray(o.material)) return;
    o.receiveShadow = true;
    // The map is redrawn only when the sun has moved, so anything that moves (cars, walkers, pigeons,
    // the cat's tail) must stay out of it or its shadow would stay behind as a ghost. Cars and walkers
    // get a soft blob under them instead.
    o.castShadow = !moves(o);
  });
  ground.castShadow = avenue.castShadow = false;

  // --- light map for the two alley walls: the string lights and the shop window, painted once
  const wallGlow = [];
  {
    const SZ = 128,
      MAX = 6, // irradiance that maps to white in the texture
      c = new THREE.Color();
    const bakeWall = (mat, side) => {
      const t = tex(SZ, SZ, (g) => {
        const img = g.createImageData(SZ, SZ),
          d = img.data;
        for (let py = 0; py < SZ; py++)
          for (let px = 0; px < SZ; px++) {
            const u = (px + 0.5) / SZ,
              v = 1 - (py + 0.5) / SZ,
              x = side * AW,
              y = GY + v * WH,
              z = side < 0 ? -2.4 - u * WL : ZE + u * WL;
            let r = 0,
              gg = 0,
              b = 0;
            for (let k = 0; k < baked.length; k++) {
              const L = baked[k],
                dx = L[3] - x,
                dy = L[4] - y,
                dz = L[5] - z,
                d2 = dx * dx + dy * dy + dz * dz,
                dist = Math.sqrt(d2),
                cos = Math.max(0, (-side * dx) / dist), // the wall faces the alley
                win = Math.pow(clamp(1 - Math.pow(dist / L[2], 4)), 2), // three's range window
                e = (L[1] * cos * win) / Math.max(d2, 0.01);
              c.set(L[0]);
              r += c.r * e;
              gg += c.g * e;
              b += c.b * e;
            }
            const o = (py * SZ + px) * 4;
            d[o] = 255 * Math.pow(Math.min(1, r / MAX), 1 / 2.2);
            d[o + 1] = 255 * Math.pow(Math.min(1, gg / MAX), 1 / 2.2);
            d[o + 2] = 255 * Math.pow(Math.min(1, b / MAX), 1 / 2.2);
            d[o + 3] = 255;
          }
        g.putImageData(img, 0, 0);
      });
      t.anisotropy = 1;
      mat.lightMap = t;
      mat.lightMapIntensity = MAX;
      wallGlow.push(mat);
    };
    bakeWall(wallL, -1);
    bakeWall(wallR, 1);
  }

  // neon + sodium light spilling into the room through the window (daylight by day)
  keyLight = new THREE.SpotLight(0xff6fb0, 190, 16, 0.62, 0.5, 2);
  keyLight.position.set(0.7, 4.3, -5.4);
  keyLight.target.position.set(-0.3, 0, 1.4);
  keyLight.shadow.mapSize.setScalar(Q.shadowSize(2048));
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 16;
  const hemiR = new THREE.HemisphereLight(0x2a2440, 0x1a0e08, 0.5);
  scene.add(hemiR);
  scene.environment = ctx.envFromScene(null, 0.04);
  scene.environmentIntensity = 0.11;

  // ---- the clock: one continuous hour (plus slow weather) drives the whole alley and the room's light
  {
    const D = Math.PI / 180,
      lights = [],
      glows = [],
      sunDir = new THREE.Vector3(),
      shadowDir = new THREE.Vector3(),
      cA = new THREE.Color(),
      blobM = new THREE.Matrix4(),
      blobS = new THREE.Vector3(),
      blobMesh = S.dyn(new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shared.blob, Math.max(1, blobs.length))),
      dryCol = new THREE.Color(0x4a4a4f),
      wetCol = new THREE.Color(0x111114);
    blobMesh.frustumCulled = false;
    ext.add(blobMesh);
    ext.traverse((o) => {
      if (o.isPointLight) lights.push([o, o.intensity]);
      const m = o.material;
      if (m && m.isMeshBasicMaterial && !glows.some((g) => g[0] === m)) glows.push([m, m.color.clone()]);
    });
    // Three point lights are left out here (door lamp, neon sign, deli): every tier keeps them. The
    // accents the low tier used to drop are baked into the walls or drawn as glow now.
    // dry asphalt: only the cores of the puddles stay glossy
    ground.material.onBeforeCompile = (sh) => {
      sh.uniforms.uDry = dryU;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uDry;')
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, smoothstep(0.03, 0.2, roughnessFactor), uDry);',
        );
    };
    const dryU = { value: 0 };
    let baked = { day: -1, wet: -1, t: -1e9 },
      first = true;
    anim.push((t) => {
      const h = ENV.hour,
        dh = ((h - 13 + 36) % 24) - 12,
        elS = 12 + 38 * Math.cos((dh / 12) * Math.PI); // sun elevation in degrees: up 5:46 -> 20:14
      const day = smooth(-6, 8, elS), // full day from about 7:00 to 19:00
        up = smooth(0, 9, elS),
        night = 1 - day;
      // weather: a slow cycle. At night it always drizzles (the approved look); by day it is dry and
      // mostly sunny, with a shower passing now and then and the ground drying after it.
      const cyc = Math.pow(Math.sin(t * 0.045) * 0.5 + 0.5, 2),
        front = cyc * (0.5 + 0.5 * Math.sin(t * 0.0113 + 1)), // by day only about one cycle in four brings rain
        shower = smooth(0.8, 0.95, front);
      W.day = day;
      W.rain = lerp(0.3 + 0.7 * cyc, shower, day);
      W.wet = lerp(1, smooth(0.45, 0.85, front), day);
      W.over = lerp(1, smooth(0.35, 0.8, front), day);
      W.sun = up * (1 - 0.88 * W.over);
      tod.day = day;
      tod.night = night;
      tod.lamp = lerp(1, 0.32, day); // the dark room keeps its lamp low by day
      tod.glow = 1;

      // sun
      const az = 24 * clamp(dh / 1.5, -1, 1);
      sunDir.set(
        -Math.sin(az * D) * Math.cos(Math.max(elS, 14) * D),
        Math.sin(Math.max(elS, 14) * D),
        Math.cos(az * D) * Math.cos(Math.max(elS, 14) * D),
      );
      sun.intensity = W.sun > 0.002 ? 11 * W.sun : 0; // the alley's surfaces are painted dark for the night look, so daylight is strong
      // The sun is never hidden: three compiles its shaders for the number of visible lights, and a light
      // that appears at dawn would recompile every material out here in one long frame (review I3). It
      // idles at intensity 0 through the night, and its shadow map is only redrawn while it shines.
      if (first || (sun.intensity > 0 && sunDir.angleTo(shadowDir) > 0.004)) {
        shadowDir.copy(sunDir);
        sun.position.copy(sunDir).multiplyScalar(70).add(sun.target.position);
        sun.shadow.needsUpdate = true;
      }
      lerpColor(sun.color, 0xffa666, 0xfff0dc, smooth(4, 30, elS));

      // sky, ambient and haze
      lerpColor(nightU.uSkyTop.value, 0x4a5f9c, 0x2f6fd0, smooth(4, 35, elS));
      lerpColor(nightU.uSkyHor.value, 0xf2b890, 0xbcd9f5, smooth(2, 25, elS));
      nightU.uDay.value = day;
      nightU.uOver.value = W.over;
      lerpColor(hemiN.color, 0x3a3050, 0xc4d2e6, day);
      lerpColor(hemiN.groundColor, 0x241410, 0x5c5048, day);
      hemiN.intensity = lerp(1.1, 4.6 - 0.9 * W.over, day) + flash * 6;
      lerpColor(ext.fog.color, 0x1a1020, 0xa9b8c9, day);
      ext.fog.far = lerp(120, 320, day);

      // lamps, neon and lit windows: full at night, off or faint by day
      const lampF = 1 - smooth(0.25, 0.8, day);
      for (let i = 0; i < lights.length; i++) lights[i][0].intensity = lights[i][1] * lampF;
      for (let i = 0; i < wallGlow.length; i++) wallGlow[i].lightMapIntensity = 6 * lampF;
      shared.blob.opacity = 0.5 * day;
      blobMesh.visible = day > 0.02; // no draw call for an invisible shadow
      if (blobMesh.visible) {
        for (let i = 0; i < blobs.length; i++) {
          const b = blobs[i],
            a = b.actor;
          if (a.visible)
            blobM
              .makeRotationY(a.rotation.y)
              .scale(blobS.set(b.w, 1, b.d))
              .setPosition(a.position.x, a.position.y + b.y, a.position.z);
          else blobM.makeScale(0, 0, 0);
          blobMesh.setMatrixAt(i, blobM);
        }
        blobMesh.instanceMatrix.needsUpdate = true;
      }
      for (let i = 0; i < glows.length; i++) {
        const m = glows[i][0],
          f = lerp(1, m.userData.dayGlow !== undefined ? m.userData.dayGlow : 0.14, day);
        if (m.userData.live) m.color.multiplyScalar(f);
        else m.color.copy(glows[i][1]).multiplyScalar(f);
      }
      twDay.opacity = day;
      twDay.color.setScalar(1);
      for (let i = 0; i < umbrellas.length; i++) umbrellas[i].visible = W.rain > 0.25;

      // ground: wet and mirror-dark, or dry grey with patchy puddles
      const dry = 1 - W.wet;
      dryU.value = dry;
      ground.material.color.copy(wetCol).lerp(dryCol, dry);
      ground.material.envMapIntensity = lerp(3.2, 1.3, day * (0.4 + 0.6 * dry));
      avenue.material.color.set(0x0e0e12).lerp(cA.set(0x3c3c42), dry);
      avenue.material.roughness = lerp(0.32, 0.9, dry);
      avenue.material.envMapIntensity = ground.material.envMapIntensity;
      // puddle reflections are a capture of the alley: take a new one when the light has changed
      if (
        !first &&
        t - baked.t > 1.5 &&
        (Math.abs(day - baked.day) > 0.05 || Math.abs(W.wet - baked.wet) > 0.25 || Math.abs(W.sun - baked.sun) > 0.25)
      ) {
        extBake();
        baked = { day, wet: W.wet, sun: W.sun, t };
      }
      if (first) baked = { day, wet: W.wet, sun: W.sun, t };
      first = false;

      // the room: neon spill at night, cool daylight through the window by day, still moody
      lerpColor(keyLight.color, 0xff6fb0, 0xdfe8ff, day);
      keyLight.intensity = lerp(190, 70 + 60 * W.sun, day) * (1 + ENV.pulse * 0.25 * night);
      lerpColor(hemiR.color, 0x2a2440, 0x59647e, day);
      lerpColor(hemiR.groundColor, 0x1a0e08, 0x2a1c14, day);
      hemiR.intensity = lerp(0.5, 0.8, day);
      scene.environmentIntensity = lerp(0.11, 0.17, day);
      ctx.post.exposure = lerp(1.15, 1.0, day);
    });
  }
  return { keyLight, bake: extBake };
}
