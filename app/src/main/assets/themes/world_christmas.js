// THEME #2: CHRISTMAS — Cozy Snowy Alpine Village
// Follows threejs-procedural-architecture, threejs-precipitation-surfaces,
// threejs-procedural-vegetation, and threejs-lighting-and-gi.
window.KuntWorlds = window.KuntWorlds || {};

(function () {
  const dummy = new THREE.Object3D();

  // Procedural snow-dusted spruce bough texture
  function createSnowyBoughTexture() {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.5;

    const branchlets = 11;
    for (let b = 0; b < branchlets; b++) {
      const angle = (b / branchlets) * Math.PI * 2 + (b % 2) * 0.14;
      const len = size * (0.35 + (b % 3) * 0.042);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);

      // Dark woody stem
      ctx.strokeStyle = "#261B14";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();

      // Deep winter evergreen needles
      for (let t = 8; t < len; t += 4) {
        const frac = t / len;
        const spread = (1.0 - frac * 0.7) * 26;
        for (let side = -1; side <= 1; side += 2) {
          const nLen = spread * (0.65 + 0.35 * Math.sin(t * 0.7 + b));
          const shade = Math.floor(32 + (1.0 - frac * 0.3) * 38 + (side > 0 ? 12 : 0));
          ctx.strokeStyle = `rgb(${Math.floor(shade * 0.42)}, ${Math.floor(shade * 1.08)}, ${Math.floor(shade * 0.65)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(t, 0);
          ctx.lineTo(t + 7, side * nLen);
          ctx.stroke();
        }
      }

      // Soft drifted snow frosting on outer tips of each branchlet
      for (let t = len * 0.42; t < len; t += 6) {
        const frac = (t - len * 0.42) / (len * 0.58);
        ctx.fillStyle = `rgba(235, 244, 252, ${0.42 + frac * 0.46})`;
        ctx.beginPath();
        ctx.ellipse(t, 0, 7 + frac * 5, 5 + frac * 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Evergreen + snow-dusted inner crown core
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.34);
    grad.addColorStop(0, "rgba(20, 48, 34, 0.96)");
    grad.addColorStop(0.62, "rgba(28, 56, 42, 0.82)");
    grad.addColorStop(1, "rgba(180, 200, 215, 0.0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.35, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // Procedural timber log cabin wall texture
  function createLogWallTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#3A2316";
    ctx.fillRect(0, 0, 256, 256);

    const rows = 9;
    const rowH = 256 / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      const g = ctx.createLinearGradient(0, y, 0, y + rowH);
      g.addColorStop(0, "#1D110A");
      g.addColorStop(0.18, "#4E2F1E");
      g.addColorStop(0.55, "#603B26");
      g.addColorStop(0.88, "#3B2214");
      g.addColorStop(1, "#180E08");
      ctx.fillStyle = g;
      ctx.fillRect(0, y, 256, rowH);

      // Pale mortar chinking seam between logs
      ctx.fillStyle = "rgba(218, 204, 184, 0.25)";
      ctx.fillRect(0, y + rowH - 2, 256, 2);

      // Subtle wood grain streaks
      for (let s = 0; s < 14; s++) {
        ctx.fillStyle = s % 2 === 0 ? "rgba(20,10,5,0.22)" : "rgba(120,76,46,0.16)";
        ctx.fillRect(Math.random() * 220, y + 4 + Math.random() * (rowH - 8), 22 + Math.random() * 60, 1.5);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Warm glowing mullioned cabin window texture
  function createWarmWindowTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");

    // Warm candlelight gradient inside room
    const g = ctx.createRadialGradient(64, 72, 10, 64, 64, 76);
    g.addColorStop(0, "#FFF4CE");
    g.addColorStop(0.45, "#FFBE55");
    g.addColorStop(0.85, "#D97524");
    g.addColorStop(1, "#7A320C");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    // Subtle frosted snow corners on glass
    ctx.fillStyle = "rgba(255, 248, 238, 0.35)";
    ctx.fillRect(0, 108, 128, 20);

    // Dark wooden window frame & mullions
    ctx.strokeStyle = "#2A180F";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 118, 118);
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(64, 0);
    ctx.lineTo(64, 128);
    ctx.moveTo(0, 64);
    ctx.lineTo(128, 64);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Soft radial light glow sprite texture
  function createGlowTexture(innerHex, outerRgba) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, innerHex);
    g.addColorStop(0.35, outerRgba);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  // Root-anchored overlapping conifer crown geometry (pivot at y = 0!)
  function createConiferCrownGeometry() {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    let vOff = 0;

    const tiers = [
      { y: 0.45, r: 0.94, droop: 0.28 },
      { y: 0.66, r: 0.87, droop: 0.27 },
      { y: 0.86, r: 0.80, droop: 0.25 },
      { y: 1.07, r: 0.72, droop: 0.24 },
      { y: 1.28, r: 0.64, droop: 0.22 },
      { y: 1.49, r: 0.55, droop: 0.20 },
      { y: 1.70, r: 0.46, droop: 0.18 },
      { y: 1.90, r: 0.37, droop: 0.15 },
      { y: 2.09, r: 0.28, droop: 0.12 },
      { y: 2.27, r: 0.19, droop: 0.09 },
      { y: 2.43, r: 0.10, droop: 0.06 }
    ];

    tiers.forEach((tier, tIdx) => {
      const segs = 6;
      const centerIdx = vOff++;
      positions.push(0, tier.y + tier.droop * 0.45, 0);
      normals.push(0, 1, 0);
      uvs.push(0.5, 0.5);

      const rotOffset = tIdx * 0.618 * Math.PI * 2;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2 + rotOffset;
        const jitter = 0.9 + 0.2 * Math.sin(i * 2.5 + tIdx * 1.7);
        const rad = tier.r * jitter;
        positions.push(Math.cos(a) * rad, tier.y - tier.droop, Math.sin(a) * rad);
        const nx = Math.cos(a) * 0.72;
        const ny = 0.6;
        const nz = Math.sin(a) * 0.72;
        const inv = 1.0 / Math.hypot(nx, ny, nz);
        normals.push(nx * inv, ny * inv, nz * inv);
        uvs.push(0.5 + Math.cos(a) * 0.49, 0.5 + Math.sin(a) * 0.49);
      }

      for (let i = 0; i < segs; i++) {
        indices.push(centerIdx, centerIdx + 1 + i, centerIdx + 2 + i);
      }
      vOff += segs + 1;
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  // Sculpted winter alpine mountain backdrop
  function createWinterMountainRange(width, depth, maxH, seed, zPos, yPos) {
    const geo = new THREE.PlaneGeometry(width, depth, 52, 12);
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const env = Math.exp(-Math.pow(z / (depth * 0.34), 2.0));
      const n1 = Math.abs(Math.sin(x * 0.15 + seed) * Math.cos(x * 0.085 - seed));
      const n2 = Math.abs(Math.sin(x * 0.38 + z * 0.3 + seed * 2.0)) * 0.42;
      pos.setY(i, Math.max(0, (n1 * 1.15 + n2) * maxH * env));
    }
    geo.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.3, 0.5, 0.7).normalize() },
        uSunCol: { value: new THREE.Color(0xFFD8B0) },
        uSkyFill: { value: new THREE.Color(0x284060) },
        uHazeCol: { value: new THREE.Color(0x203149) }
      },
      vertexShader: `
        precision mediump float;
        varying vec3 vNormal;
        varying float vH;
        void main() {
          vNormal = normalize(mat3(modelMatrix) * normal);
          vH = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform vec3 uSkyFill;
        uniform vec3 uHazeCol;
        varying vec3 vNormal;
        varying float vH;
        void main() {
          vec3 n = normalize(vNormal);
          float ndl = max(dot(n, normalize(uSunDir)), 0.0);
          float snowMask = smoothstep(0.32, 0.76, n.y) * smoothstep(0.4, 2.2, vH);
          vec3 rock = vec3(0.11, 0.14, 0.19);
          vec3 snow = vec3(0.84, 0.90, 0.96);
          vec3 albedo = mix(rock, snow, snowMask);
          vec3 lit = albedo * (uSkyFill * 0.65 + uSunCol * ndl * 1.05);
          gl_FragColor = vec4(mix(lit, uHazeCol, 0.48), 1.0);
        }
      `
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, yPos, zPos);
    return { mesh, mat };
  }

  // Builds a detailed alpine timber cabin with snow roof cap, stone chimney, glowing windows & porch lantern
  function buildAlpineCabin(logTex, winTex, glowTex, scale) {
    const cabin = new THREE.Group();

    const logMat = new THREE.MeshLambertMaterial({ map: logTex, color: 0xD8C2B0 });
    const trimMat = new THREE.MeshLambertMaterial({ color: 0x26170F });
    const snowMat = new THREE.MeshLambertMaterial({ color: 0xECF3FA });
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0x525860 });
    const winMat = new THREE.MeshBasicMaterial({ map: winTex, color: 0xFFE6B5 });

    // Stone foundation plinth (extends below y=0 so never floats on snow slope!)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.55, 2.95), stoneMat);
    plinth.position.y = -0.08;
    cabin.add(plinth);

    // Main log cabin body
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.55, 2.75), logMat);
    body.position.y = 0.88;
    cabin.add(body);

    // Corner log-end projections (authentic log cabin joinery)
    const cornerGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.55, 6);
    [[-1.18, -1.38], [1.18, -1.38], [-1.18, 1.38], [1.18, 1.38]].forEach(([cx, cz]) => {
      const post = new THREE.Mesh(cornerGeo, trimMat);
      post.position.set(cx, 0.88, cz);
      cabin.add(post);
    });

    // Steep pitched gable roof (2 overhanging wooden roof slopes + thick snow blanket)
    const roofW = 1.82;
    const roofLen = 3.35;
    const slopeAngle = 0.64;

    [-1, 1].forEach((side) => {
      const roofPanel = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.12, roofLen), trimMat);
      roofPanel.position.set(side * 0.72, 2.02, 0);
      roofPanel.rotation.z = -side * slopeAngle;
      cabin.add(roofPanel);

      // Thick sculpted snow blanket sitting cleanly on top of roof slope
      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(roofW + 0.08, 0.22, roofLen + 0.08), snowMat);
      snowCap.position.set(side * 0.74, 2.15, 0);
      snowCap.rotation.z = -side * slopeAngle;
      cabin.add(snowCap);
    });

    // Front & back triangular gable infill walls
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-1.18, 0);
    gableShape.lineTo(1.18, 0);
    gableShape.lineTo(0, 0.92);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 2.74, bevelEnabled: false });
    gableGeo.translate(0, 1.64, -1.37);
    const gableMesh = new THREE.Mesh(gableGeo, logMat);
    cabin.add(gableMesh);

    // Stone chimney + snow rim + rising smoke puffs
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.35, 0.46), stoneMat);
    chimney.position.set(0.65, 2.55, -0.45);
    cabin.add(chimney);
    const chimneySnow = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.54), snowMat);
    chimneySnow.position.set(0.65, 3.24, -0.45);
    cabin.add(chimneySnow);

    // Recessed warm glowing mullioned windows (front + side facing the village lane)
    const frontWinL = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.58), winMat);
    frontWinL.position.set(-0.56, 1.02, 1.39);
    cabin.add(frontWinL);

    const frontWinR = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.58), winMat);
    frontWinR.position.set(0.56, 1.02, 1.39);
    cabin.add(frontWinR);

    // Upper attic gable window
    const atticWin = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), winMat);
    atticWin.position.set(0, 1.98, 1.39);
    cabin.add(atticWin);

    // Side windows facing the road
    [-0.65, 0.65].forEach((zOff) => {
      const swL = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), winMat);
      swL.position.set(-1.19, 1.02, zOff);
      swL.rotation.y = -Math.PI * 0.5;
      cabin.add(swL);

      const swR = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), winMat);
      swR.position.set(1.19, 1.02, zOff);
      swR.rotation.y = Math.PI * 0.5;
      cabin.add(swR);
    });

    // Evergreen Christmas wreath with red ribbon bow under the gable
    const wreath = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.055, 8, 14),
      new THREE.MeshLambertMaterial({ color: 0x1D5C34 })
    );
    wreath.position.set(0, 1.48, 1.41);
    cabin.add(wreath);
    const bow = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.09, 0.06),
      new THREE.MeshBasicMaterial({ color: 0xD92B2B })
    );
    bow.position.set(0, 1.31, 1.44);
    cabin.add(bow);

    // Warm golden glow halo sprites on front porch & warm snow light spill pool on ground
    const porchHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xFFBE64,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    porchHalo.position.set(0, 1.15, 1.62);
    porchHalo.scale.set(2.4, 2.2, 1);
    cabin.add(porchHalo);

    const snowSpill = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 3.8),
      new THREE.MeshBasicMaterial({
        map: glowTex,
        color: 0xFFAD4A,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    snowSpill.rotation.x = -Math.PI * 0.5;
    snowSpill.position.set(0, 0.04, 1.75);
    cabin.add(snowSpill);

    // Festive twinkling Christmas light bulbs draped along the front gable roofline eaves!
    const eaveLightPos = [];
    const eaveCols = [0xFFD566, 0xFF3E3E, 0x3EE882, 0x70D4FF];
    const eaveBulbs = [];
    for (let i = 0; i <= 10; i++) {
      const frac = i / 10; // 0 = left eave, 0.5 = roof peak, 1 = right eave
      const lx = (frac - 0.5) * 2.90;
      const ly = 2.52 - Math.abs(frac - 0.5) * 1.98;
      const bulbMat = new THREE.MeshBasicMaterial({ color: eaveCols[i % eaveCols.length] });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), bulbMat);
      bulb.position.set(lx, ly, 1.56);
      cabin.add(bulb);
      const bGlow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: eaveCols[i % eaveCols.length],
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      bGlow.position.set(lx, ly, 1.60);
      bGlow.scale.set(0.36, 0.36, 1);
      cabin.add(bGlow);
      eaveBulbs.push({ sp: bGlow, phase: i * 0.85 });
    }

    cabin.scale.setScalar(scale);
    return { cabin, winMat, porchHalo, snowSpill, eaveBulbs, chimneyTop: new THREE.Vector3(0.65 * scale, 3.35 * scale, -0.45 * scale) };
  }

  window.KuntWorlds.christmas = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // Single directional winter sun/moon light + crisp winter sky hemisphere fill
    const sunLight = new THREE.DirectionalLight(0xFFDDB8, 2.1);
    sunLight.position.set(4, 6, 4);
    group.add(sunLight);

    const skyHemi = new THREE.HemisphereLight(0x88B4DC, 0x1A2432, 0.75);
    group.add(skyHemi);

    // Warm village candlelight point light near foreground cabins
    const villageLight = new THREE.PointLight(0xFFB454, 2.4, 14.0);
    villageLight.position.set(0, 0.8, -4.5);
    group.add(villageLight);

    // 1. Distant Snow-Covered Alpine Peaks
    const farRange = createWinterMountainRange(54, 14, 6.4, 2.1, -33.0, -2.5);
    const midRange = createWinterMountainRange(42, 11, 4.0, 4.9, -23.0, -2.35);
    group.add(farRange.mesh, midRange.mesh);

    // 2. Sculpted Snowy Village Terrain + Winding Lantern-Lit Snow Lane
    const floorGeo = new THREE.PlaneGeometry(34, 42, 42, 44);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSnowLight: { value: new THREE.Color(0xD8E8F8) },
        uSnowShadow: { value: new THREE.Color(0x2B405E) },
        uWarmGlow: { value: new THREE.Color(0xFFB454) },
        uNight: { value: 0.7 },
        uFogCol: { value: new THREE.Color(0x132033) }
      },
      vertexShader: `
        precision mediump float;
        varying vec2 vWorld;
        varying float vLane;
        varying float vDepth;
        void main() {
          vec3 p = position;
          float laneCenter = sin(p.z * 0.18) * 0.75;
          float dist = abs(p.x - laneCenter);
          float bank = smoothstep(0.9, 3.2, dist);
          float drift = (sin(p.x * 0.35 + p.z * 0.22) * 0.45 + cos(p.z * 0.16 - p.x * 0.28) * 0.32) * bank;
          p.y += drift - (1.0 - bank) * 0.08;
          vWorld = vec2(p.x - laneCenter, p.z);
          vLane = 1.0 - smoothstep(0.65, 1.55, dist);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDepth = clamp(-mv.z / 30.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uTime;
        uniform vec3 uSnowLight;
        uniform vec3 uSnowShadow;
        uniform vec3 uWarmGlow;
        uniform float uNight;
        uniform vec3 uFogCol;
        varying vec2 vWorld;
        varying float vLane;
        varying float vDepth;

        float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise2(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
                     mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
        }

        void main() {
          float n = noise2(vWorld * 0.85) * 0.65 + noise2(vWorld * 2.6) * 0.35;
          vec3 snow = mix(uSnowShadow, uSnowLight, 0.45 + n * 0.55);

          // Packed snowy cobblestone lane down center
          vec3 laneCol = mix(uSnowShadow * 0.76, uSnowLight * 0.84, n);
          vec3 col = mix(snow, laneCol, vLane * 0.55);

          // Soft circular crystalline snow sparkles (zero rectangular grid tiles!)
          vec2 sg = floor(vWorld * 14.0);
          vec2 sf = fract(vWorld * 14.0) - 0.5;
          float glint = step(0.985, hash2(sg)) * smoothstep(0.24, 0.04, length(sf)) * (0.4 + 0.6 * sin(uTime * 2.5 + sg.x * 3.1));
          col += vec3(0.96, 0.98, 1.0) * glint * 0.55 * (1.0 - vDepth);

          // Warm golden lantern pools along the village lane
          float pool1 = exp(-length(vWorld - vec2(-1.4, -3.5)) * 0.65);
          float pool2 = exp(-length(vWorld - vec2(1.5, -6.5)) * 0.65);
          float pool3 = exp(-length(vWorld - vec2(-1.8, -10.5)) * 0.55);
          col += uWarmGlow * (pool1 + pool2 + pool3) * (0.28 + 0.42 * uNight);

          col = mix(col, uFogCol, smoothstep(0.32, 0.96, vDepth));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -2.05, -13.0);
    group.add(floor);

    // 3. Cozy Timber Alpine Cabins framing the snowy village lane
    const logTex = createLogWallTexture();
    const winTex = createWarmWindowTexture();
    const warmGlowTex = createGlowTexture("rgba(255,244,205,0.95)", "rgba(255,168,60,0.38)");

    const cabinConfigs = [
      { x: -3.25, y: -1.98, z: -6.2, rotY: 0.48, scale: 0.88 },
      { x: 3.35, y: -1.96, z: -8.6, rotY: -0.52, scale: 0.82 },
      { x: -3.65, y: -1.94, z: -13.8, rotY: 0.36, scale: 0.78 },
      { x: 3.85, y: -1.94, z: -16.2, rotY: -0.40, scale: 0.76 }
    ];
    const cabins = cabinConfigs.map((cfg) => {
      const built = buildAlpineCabin(logTex, winTex, warmGlowTex, cfg.scale);
      built.cabin.position.set(cfg.x, cfg.y, cfg.z);
      built.cabin.rotation.y = cfg.rotY;
      built.cabin.updateMatrixWorld(true);
      group.add(built.cabin);
      return built;
    });

    // Chimney smoke wisps rising gently into the cold winter sky
    const smokeTex = createGlowTexture("rgba(225,232,242,0.34)", "rgba(180,196,214,0.12)");
    const smokeMat = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.34, depthWrite: false });
    const smokePuffs = [];
    cabins.forEach((c, cIdx) => {
      const basePos = new THREE.Vector3();
      c.cabin.localToWorld(basePos.copy(c.chimneyTop));
      for (let k = 0; k < 5; k++) {
        const sp = new THREE.Sprite(smokeMat);
        sp.scale.set(0.65, 0.55, 1);
        group.add(sp);
        smokePuffs.push({ sp, base: basePos.clone(), phase: (k / 5) + cIdx * 0.23 });
      }
    });

    // 4. Warm Alpine Street Lantern Posts along the snowy lane
    const postMat = new THREE.MeshBasicMaterial({ color: 0x16191F });
    const lanternGlassMat = new THREE.MeshBasicMaterial({ color: 0xFFE699 });
    const lanternConfigs = [
      { x: -1.55, z: -3.6 },
      { x: 1.62, z: -6.4 },
      { x: -1.75, z: -10.2 }
    ];
    const lanternHalos = [];
    lanternConfigs.forEach((lc) => {
      const postGroup = new THREE.Group();
      postGroup.position.set(lc.x, -2.06, lc.z);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.052, 1.85, 7), postMat);
      pole.position.y = 0.92;
      postGroup.add(pole);

      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.22, 6), lanternGlassMat);
      head.position.y = 1.92;
      postGroup.add(head);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.12, 6), postMat);
      cap.position.y = 2.08;
      postGroup.add(cap);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          color: 0xFFC266,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      halo.position.y = 1.92;
      halo.scale.set(1.15, 1.15, 1);
      postGroup.add(halo);
      lanternHalos.push(halo);

      group.add(postGroup);
    });

    // 5. Root-Anchored Snow-Laden Spruce Forest (identical root pivot y = 0 for trunk & crown!)
    const boughTex = createSnowyBoughTexture();
    const crownGeo = createConiferCrownGeometry();
    const crownMat = new THREE.MeshLambertMaterial({
      map: boughTex,
      alphaTest: 0.28,
      side: THREE.DoubleSide,
      color: 0xE6F2EC
    });

    const trunkGeo = new THREE.CylinderGeometry(0.05, 0.145, 2.38, 7);
    trunkGeo.translate(0, 1.19, 0); // Root pivot at y = 0!
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x140E09 });

    const treeData = [
      // Hero foreground framing spruces (keep center lane open for podcast card!)
      { x: -2.4, z: -2.5, s: 1.50, rot: 0.4, phase: 0.2 },
      { x: 1.48, z: -7.2, s: 1.52, rot: 1.2, phase: 1.4 }, // Hero decorated village Christmas tree!
      { x: -4.8, z: -4.4, s: 1.75, rot: 2.1, phase: 0.9 },
      { x: 4.5, z: -5.2, s: 1.65, rot: 0.7, phase: 2.2 },
      { x: -5.2, z: -9.5, s: 1.85, rot: 1.8, phase: 3.1 },
      { x: 5.1, z: -11.4, s: 1.82, rot: 2.9, phase: 0.6 },
      { x: -2.2, z: -11.4, s: 1.42, rot: 0.3, phase: 1.9 },
      { x: 2.5, z: -12.8, s: 1.48, rot: 2.4, phase: 2.7 },
      { x: -4.4, z: -15.5, s: 1.85, rot: 1.1, phase: 1.1 },
      { x: 4.6, z: -16.8, s: 1.85, rot: 3.0, phase: 0.3 },
      { x: -2.4, z: -16.2, s: 1.55, rot: 0.9, phase: 2.0 },
      { x: 2.2, z: -16.9, s: 1.55, rot: 1.7, phase: 1.5 },
      { x: -0.9, z: -17.4, s: 1.38, rot: 2.6, phase: 0.8 },
      { x: 0.85, z: -17.9, s: 1.42, rot: 0.5, phase: 2.9 }
    ];
    const treeCount = treeData.length;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
    group.add(trunks, crowns);

    // 6. Bright Twinkling Fairy Lights spiraled around Hero Village Tree (treeData[1]) & Foreground Spruce (treeData[0])
    const heroTree = treeData[1];
    const leftTree = treeData[0];
    const fairyTrees = [heroTree, leftTree];
    const bulbsPerTree = 64;
    const fairyCount = fairyTrees.length * bulbsPerTree;
    const fairyPos = new Float32Array(fairyCount * 3);
    const fairyCol = new Float32Array(fairyCount * 3);
    const fairyPhase = new Float32Array(fairyCount);
    const bulbPalette = [
      new THREE.Color(0xFFD966), // warm gold
      new THREE.Color(0xFF3E3E), // festive ruby
      new THREE.Color(0x3EE882), // emerald
      new THREE.Color(0x78D8FF), // winter ice blue
      new THREE.Color(0xFFF3C4)  // warm white
    ];
    let fIdx = 0;
    fairyTrees.forEach((ft, ftNum) => {
      for (let i = 0; i < bulbsPerTree; i++) {
        const frac = i / (bulbsPerTree - 1);
        const angle = frac * Math.PI * 11.5 + ftNum * 1.4;
        const yLocal = (0.38 + frac * 1.98) * ft.s;
        const radius = (0.94 * (1.0 - frac * 0.85)) * ft.s;
        fairyPos[fIdx * 3] = ft.x + Math.cos(angle) * radius;
        fairyPos[fIdx * 3 + 1] = -2.06 + yLocal;
        fairyPos[fIdx * 3 + 2] = ft.z + Math.sin(angle) * radius;
        const col = bulbPalette[fIdx % bulbPalette.length];
        fairyCol[fIdx * 3] = col.r;
        fairyCol[fIdx * 3 + 1] = col.g;
        fairyCol[fIdx * 3 + 2] = col.b;
        fairyPhase[fIdx] = fIdx * 0.67;
        fIdx++;
      }
    });
    const fairyGeo = new THREE.BufferGeometry();
    fairyGeo.setAttribute("position", new THREE.BufferAttribute(fairyPos, 3));
    fairyGeo.setAttribute("aColor", new THREE.BufferAttribute(fairyCol, 3));
    fairyGeo.setAttribute("aPhase", new THREE.BufferAttribute(fairyPhase, 1));
    const fairyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uGlow: { value: 1.0 }
      },
      vertexShader: `
        precision mediump float;
        attribute vec3 aColor;
        attribute float aPhase;
        uniform float uTime;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vColor = aColor;
          vTwinkle = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 3.8 + aPhase), 1.6);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((92.0 / -mv.z) * (0.72 + 0.42 * vTwinkle), 7.0, 28.0);
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uGlow;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float core = smoothstep(0.26, 0.04, d);
          float halo = smoothstep(0.5, 0.08, d) * 0.68;
          float a = (core + halo) * vTwinkle * uGlow;
          if (a < 0.02) discard;
          gl_FragColor = vec4(mix(vColor, vec3(1.0, 0.98, 0.92), core * 0.65), a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const fairyPoints = new THREE.Points(fairyGeo, fairyMat);
    group.add(fairyPoints);

    // Golden Star topper on Hero Christmas Tree
    const starTopper = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: warmGlowTex,
        color: 0xFFE484,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    starTopper.position.set(heroTree.x, -2.06 + 2.52 * heroTree.s, heroTree.z);
    starTopper.scale.set(0.68, 0.68, 1);
    group.add(starTopper);

    const xmasSunDir = new THREE.Vector3(); // reused every frame (no per-frame allocation)
    const tmpZenith = new THREE.Color();
    const tmpHorizon = new THREE.Color();
    const tmpCloudL = new THREE.Color();
    const tmpCloudS = new THREE.Color();

    return {
      group,
      update({ dt, simTime, solar, energy, rain, skyMat, sceneFog, weather, birds }) {
        const t = simTime;
        const wind = 0.22 + energy * 0.45;
        const nightBoost = 0.45 + 0.55 * solar.nightFactor + 0.3 * solar.twilightFactor;

        // Crisp winter day → rose-gold dusk → deep Christmas Eve starry indigo
        tmpZenith.setHex(0x060D1C)
          .lerp(KuntColor(0x284D7A), solar.dayFactor)
          .lerp(KuntColor(0x1E294A), solar.twilightFactor * 0.65);
        tmpHorizon.setHex(0x14253E)
          .lerp(KuntColor(0x9BC0DB), solar.dayFactor)
          .lerp(KuntColor(0xDF9674), solar.twilightFactor * 0.78);
        tmpCloudL.setHex(0x3D5878)
          .lerp(KuntColor(0xFFF6EB), solar.dayFactor)
          .lerp(KuntColor(0xFFCAA4), solar.twilightFactor * 0.8);
        tmpCloudS.setHex(0x0B1526)
          .lerp(KuntColor(0x5A7390), solar.dayFactor)
          .lerp(KuntColor(0x2D354D), solar.twilightFactor * 0.6);

        skyMat.uniforms.uZenithCol.value.copy(tmpZenith);
        skyMat.uniforms.uHorizonCol.value.copy(tmpHorizon);
        skyMat.uniforms.uCloudLight.value.copy(tmpCloudL);
        skyMat.uniforms.uCloudShadow.value.copy(tmpCloudS);
        skyMat.uniforms.uCloudCover.value = 0.42 + rain * 0.25;
        skyMat.uniforms.uRain.value = rain * 0.35;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.22 * solar.twilightFactor;
        skyMat.uniforms.uUnderGlow.value = 0.0;
        skyMat.uniforms.uLightning.value = 0.0;
        sceneFog.color.copy(tmpHorizon).lerp(tmpZenith, 0.48);
        sceneFog.density = 0.036;

        // Sync directional light & hemisphere fill
        const sunDir = xmasSunDir.set(solar.sunAz * 0.65, Math.max(0.18, solar.sunElev * 0.7 + 0.25), 0.62).normalize();
        sunLight.position.copy(sunDir).multiplyScalar(10);
        sunLight.color.copy(tmpCloudL);
        sunLight.intensity = 0.75 + solar.dayFactor * 1.65 + solar.twilightFactor * 0.55;
        skyHemi.color.copy(tmpHorizon);
        skyHemi.intensity = 0.52 + solar.dayFactor * 0.45;
        villageLight.intensity = (1.6 + 1.4 * nightBoost) * (0.94 + 0.06 * Math.sin(t * 5.2));

        // Update mountains & snowy terrain
        [farRange, midRange].forEach((r) => {
          r.mat.uniforms.uSunDir.value.copy(sunDir);
          r.mat.uniforms.uSunCol.value.copy(tmpCloudL);
          r.mat.uniforms.uSkyFill.value.copy(tmpZenith).lerp(tmpHorizon, 0.45);
          r.mat.uniforms.uHazeCol.value.copy(sceneFog.color);
        });

        floorMat.uniforms.uTime.value = t;
        floorMat.uniforms.uSnowLight.value.setHex(0x8AA6C4).lerp(KuntColor(0xF0F6FC), solar.dayFactor * 0.85 + solar.twilightFactor * 0.3);
        floorMat.uniforms.uSnowShadow.value.setHex(0x18273E).lerp(KuntColor(0x526D8A), solar.dayFactor * 0.7);
        floorMat.uniforms.uNight.value = nightBoost;
        floorMat.uniforms.uFogCol.value.copy(sceneFog.color);

        // Cozy window, roofline Christmas lights & lantern glow intensifies at twilight/night
        cabins.forEach((c, idx) => {
          const flicker = 0.93 + 0.07 * Math.sin(t * 4.2 + idx * 1.9);
          c.porchHalo.material.opacity = (0.35 + 0.48 * nightBoost) * flicker;
          c.snowSpill.material.opacity = (0.18 + 0.34 * nightBoost) * flicker;
          c.eaveBulbs.forEach((eb) => {
            const tw = 0.38 + 0.62 * Math.pow(0.5 + 0.5 * Math.sin(t * 4.0 + eb.phase + idx), 1.5);
            eb.sp.material.opacity = (0.55 + 0.45 * nightBoost) * tw;
            const bs = 0.28 + tw * 0.20;
            eb.sp.scale.set(bs, bs, 1);
          });
        });
        lanternHalos.forEach((h, idx) => {
          h.material.opacity = (0.42 + 0.48 * nightBoost) * (0.94 + 0.06 * Math.sin(t * 3.8 + idx));
        });

        // Chimney smoke rises and drifts gently
        smokePuffs.forEach((p) => {
          const life = (t * 0.14 + p.phase) % 1.0;
          p.sp.position.set(
            p.base.x + Math.sin(t * 0.6 + p.phase * 6.0) * 0.18 + life * 0.45,
            p.base.y + life * 2.1,
            p.base.z
          );
          const s = 0.42 + life * 0.95;
          p.sp.scale.set(s, s * 0.85, 1);
          p.sp.material.opacity = Math.sin(life * Math.PI) * 0.32;
        });

        // Root-anchored gentle winter breeze sway (trunk & crown 100% locked!)
        for (let i = 0; i < treeCount; i++) {
          const td = treeData[i];
          const sway = Math.sin(t * 0.95 + td.phase) * 0.018 * wind;
          const ySeat = td.z < -15.0 ? -2.26 : -2.06;
          dummy.position.set(td.x, ySeat, td.z);
          dummy.rotation.set(sway * 0.25, td.rot, sway);
          dummy.scale.set(td.s, td.s, td.s);
          dummy.updateMatrix();
          trunks.setMatrixAt(i, dummy.matrix);
          crowns.setMatrixAt(i, dummy.matrix);
        }
        trunks.instanceMatrix.needsUpdate = true;
        crowns.instanceMatrix.needsUpdate = true;

        // Fairy lights & star topper twinkle
        fairyMat.uniforms.uTime.value = t;
        fairyMat.uniforms.uGlow.value = 0.62 + 0.45 * nightBoost;
        const starPulse = 0.64 + 0.10 * Math.sin(t * 2.6);
        starTopper.scale.set(starPulse, starPulse, 1);

        // Swirling winter snowfall
        weather.mat.uniforms.uMode.value = 2.0;
        weather.mat.uniforms.uIntensity.value = 0.68 + rain * 0.45 + energy * 0.2;
        weather.mat.uniforms.uWind.value = 0.32 + energy * 0.3;
        weather.mat.uniforms.uColor.value.setHex(0xEFF6FF);
        birds.update(dt, simTime, false, 0x111111, 0.0);
      }
    };
  };
})();
