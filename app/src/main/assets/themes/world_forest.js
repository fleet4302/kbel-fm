// THEME #1: PNW FOREST — Deep-Craft Overhaul
// Follows threejs-procedural-vegetation, threejs-terrain-and-landscapes, threejs-lighting-and-gi,
// threejs-atmosphere-aerial-perspective, and threejs-precipitation-surfaces.
window.KuntWorlds = window.KuntWorlds || {};

(function () {
  const dummy = new THREE.Object3D();

  // Procedural high-detail feathery Douglas-Fir bough texture (alpha cutout + needle shading)
  function createPineBoughTexture() {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, size, size);

    const cx = size * 0.5;
    const cy = size * 0.5;

    // Draw 11 radial drooping conifer branchlets with fine individual pine needles
    const branchlets = 11;
    for (let b = 0; b < branchlets; b++) {
      const angle = (b / branchlets) * Math.PI * 2 + (b % 2) * 0.14;
      const len = size * (0.34 + (b % 3) * 0.045);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);

      // Woody stem spine
      ctx.strokeStyle = "#2A1F16";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();

      // Layered pine needle clusters along each branchlet
      for (let t = 8; t < len; t += 4) {
        const frac = t / len;
        const spread = (1.0 - frac * 0.72) * 26;
        for (let side = -1; side <= 1; side += 2) {
          const nLen = spread * (0.65 + 0.35 * Math.sin(t * 0.7 + b));
          const shade = Math.floor(38 + (1.0 - frac * 0.35) * 44 + (side > 0 ? 14 : 0));
          ctx.strokeStyle = `rgb(${Math.floor(shade * 0.48)}, ${Math.floor(shade * 1.15)}, ${Math.floor(shade * 0.62)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(t, 0);
          ctx.lineTo(t + 7, side * nLen);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Soft core fill so inner crown has natural botanical density
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.34);
    grad.addColorStop(0, "rgba(22, 52, 32, 0.96)");
    grad.addColorStop(0.65, "rgba(18, 44, 26, 0.72)");
    grad.addColorStop(1, "rgba(15, 36, 22, 0.0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.36, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // Procedural furrowed Douglas-fir bark texture
  function createBarkTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#2B1E16";
    ctx.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * 128;
      const w = 2 + Math.random() * 5;
      ctx.fillStyle = i % 2 === 0 ? "rgba(16, 10, 7, 0.55)" : "rgba(68, 48, 34, 0.38)";
      ctx.fillRect(x, 0, w, 256);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Procedural soft valley mist billboard texture
  function createMistTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    const g = ctx.createRadialGradient(128, 64, 10, 128, 64, 120);
    g.addColorStop(0, "rgba(255,255,255,0.42)");
    g.addColorStop(0.55, "rgba(255,255,255,0.16)");
    g.addColorStop(1, "rgba(255,255,255,0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    const tex = new THREE.CanvasTexture(canvas);
    return tex;
  }

  // Builds a single multi-tier drooping conifer bough whorl geometry (8 angled frond cards in 1 BufferGeometry!)
  function createConiferCrownGeometry() {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    let vOff = 0;

    // 11 tightly overlapping drooping foliage tiers from lower skirt to full pine spire (ZERO floating gaps!)
    const tiers = [
      { y: 0.52, r: 0.90, droop: 0.28, tilt: 0.05 },
      { y: 0.72, r: 0.84, droop: 0.27, tilt: -0.05 },
      { y: 0.92, r: 0.78, droop: 0.25, tilt: 0.05 },
      { y: 1.12, r: 0.70, droop: 0.24, tilt: -0.04 },
      { y: 1.32, r: 0.62, droop: 0.22, tilt: 0.04 },
      { y: 1.52, r: 0.54, droop: 0.20, tilt: -0.04 },
      { y: 1.72, r: 0.45, droop: 0.18, tilt: 0.03 },
      { y: 1.91, r: 0.36, droop: 0.15, tilt: -0.03 },
      { y: 2.09, r: 0.27, droop: 0.12, tilt: 0.02 },
      { y: 2.26, r: 0.18, droop: 0.09, tilt: -0.02 },
      { y: 2.42, r: 0.10, droop: 0.06, tilt: 0.01 }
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
        const jitter = 0.88 + 0.24 * Math.sin(i * 2.7 + tIdx * 1.9);
        const rad = tier.r * jitter;
        const x = Math.cos(a) * rad;
        const z = Math.sin(a) * rad;
        const y = tier.y - tier.droop + Math.sin(a) * tier.tilt;
        positions.push(x, y, z);
        // Outward-and-upward crown normal so directional sun lights one side and shadows the other!
        const nx = Math.cos(a) * 0.75;
        const ny = 0.55;
        const nz = Math.sin(a) * 0.75;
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

  // Sculpted 3D mountain ridge strip with real faceted rock lighting + slope-driven snow caps
  function createMountainRange(width, depth, maxH, seed, zPos, yPos) {
    const geo = new THREE.PlaneGeometry(width, depth, 54, 14);
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const ridgeEnv = Math.exp(-Math.pow(z / (depth * 0.32), 2.0));
      const n1 = Math.abs(Math.sin(x * 0.16 + seed) * Math.cos(x * 0.09 - seed));
      const n2 = Math.abs(Math.sin(x * 0.42 + z * 0.35 + seed * 2.1)) * 0.45;
      const n3 = Math.sin(x * 1.15 - z * 0.9) * 0.14;
      const h = (n1 * 1.15 + n2 + n3) * maxH * ridgeEnv;
      pos.setY(i, Math.max(0, h));
    }
    geo.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.7).normalize() },
        uSunCol: { value: new THREE.Color(0xFFE0B2) },
        uSkyFill: { value: new THREE.Color(0x2A3F4F) },
        uRockCol: { value: new THREE.Color(0x1E2825) },
        uSnowCol: { value: new THREE.Color(0xDDE8EE) },
        uHazeCol: { value: new THREE.Color(0x6E8A86) },
        uHazeAmount: { value: 0.45 },
        uSnowLine: { value: maxH * 0.62 }
      },
      vertexShader: `
        precision mediump float;
        varying vec3 vNormal;
        varying float vHeight;
        void main() {
          vNormal = normalize(mat3(modelMatrix) * normal);
          vHeight = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform vec3 uSkyFill;
        uniform vec3 uRockCol;
        uniform vec3 uSnowCol;
        uniform vec3 uHazeCol;
        uniform float uHazeAmount;
        uniform float uSnowLine;
        varying vec3 vNormal;
        varying float vHeight;
        void main() {
          vec3 n = normalize(vNormal);
          float ndl = max(dot(n, normalize(uSunDir)), 0.0);
          // Slope-driven snow deposition (only on flatter upper ledges, never vertical cliffs)
          float slopeUp = smoothstep(0.52, 0.84, n.y);
          float snowMask = smoothstep(uSnowLine, uSnowLine + 0.9, vHeight) * slopeUp;
          vec3 albedo = mix(uRockCol, uSnowCol, snowMask * 0.85);
          vec3 lit = albedo * (uSkyFill * 0.55 + uSunCol * ndl * 1.15);
          // Aerial perspective blend into shared atmosphere horizon
          vec3 col = mix(lit, uHazeCol, uHazeAmount);
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, yPos, zPos);
    return { mesh, mat };
  }

  window.KuntWorlds.forest = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // Authoritative Single-Sun Directional Light + Calibrated Sky/Ground Hemisphere Fill
    const sunLight = new THREE.DirectionalLight(0xFFE4B8, 2.4);
    sunLight.position.set(4, 6, 3);
    group.add(sunLight);

    const skyHemi = new THREE.HemisphereLight(0x7DA8B5, 0x101A12, 0.62);
    group.add(skyHemi);

    // 1. 3-Tier Cascade Mountain Massifs (seated seamlessly below valley horizon)
    const farRange = createMountainRange(54, 14, 6.8, 1.3, -33.0, -2.6);
    const midRange = createMountainRange(42, 12, 4.4, 3.7, -23.0, -2.4);
    group.add(farRange.mesh, midRange.mesh);

    // 2. Continuous Mossy Forest Valley + Winding Reflective PNW Creek down the center
    const floorGeo = new THREE.PlaneGeometry(32, 42, 40, 44);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uWetness: { value: 0.2 },
        uSunCol: { value: new THREE.Color(0xFFE2B0) },
        uSkyCol: { value: new THREE.Color(0x6D9490) },
        uMossCol: { value: new THREE.Color(0x16291A) },
        uFogCol: { value: new THREE.Color(0x283B35) }
      },
      vertexShader: `
        precision mediump float;
        uniform float uTime;
        varying vec2 vWorld;
        varying float vBank;
        varying float vDepth;
        void main() {
          vec3 p = position;
          float zW = p.z - uTime;
          // Winding forest creek bed meandering down the clearing
          float creekCenter = sin(zW * 0.22) * 0.65;
          float distFromCreek = abs(p.x - creekCenter);
          float bank = smoothstep(0.62, 2.8, distFromCreek);
          float hills = (sin(p.x * 0.35 + zW * 0.16) * 0.65 + cos(zW * 0.14 - p.x * 0.25) * 0.45) * bank;
          p.y += hills - (1.0 - bank) * 0.14;

          vWorld = vec2(p.x - creekCenter, zW);
          vBank = bank;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDepth = clamp(-mv.z / 30.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uTime;
        uniform float uWetness;
        uniform vec3 uSunCol;
        uniform vec3 uSkyCol;
        uniform vec3 uMossCol;
        uniform vec3 uFogCol;
        varying vec2 vWorld;
        varying float vBank;
        varying float vDepth;

        float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise2(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
                     mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
        }

        void main() {
          float isWater = 1.0 - smoothstep(0.04, 0.22, vBank);
          // Organic forest floor with mossy fern & humus breakup
          float nGround = noise2(vWorld * 0.75) * 0.6 + noise2(vWorld * 2.1) * 0.4;
          vec3 ground = mix(uMossCol * 0.62, uMossCol * 1.42, nGround);
          ground += uSkyCol * uWetness * 0.14 * (1.0 - vDepth);

          // Glassy PNW river water: multi-octave organic ripples + Fresnel sky reflection (zero zebra stripes!)
          float w1 = noise2(vec2(vWorld.x * 2.4, vWorld.y * 1.2 + uTime * 0.9));
          float w2 = noise2(vec2(vWorld.x * 5.8 - uTime * 0.4, vWorld.y * 3.1 + uTime * 1.5));
          float w3 = noise2(vec2(vWorld.x * 11.0, vWorld.y * 7.5 - uTime * 2.2));
          float waterWave = w1 * 0.5 + w2 * 0.35 + w3 * 0.15;
          float glint = pow(smoothstep(0.56, 0.92, waterWave), 3.0);
          vec3 deepWater = uMossCol * 0.28 + vec3(0.01, 0.025, 0.03);
          vec3 water = mix(deepWater, uSkyCol * 0.68, 0.32 + vDepth * 0.52) + uSunCol * glint * 0.42;

          vec3 col = mix(ground, water, isWater);
          col = mix(col, uFogCol, smoothstep(0.22, 0.92, vDepth));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -1.92, -10.5);
    group.add(floor);

    // 3. Textured, Directional-Lit Multi-Whorl Douglas Firs (125 trees, real bark + feathery alpha boughs!)
    const treeCount = 125;
    const barkTex = createBarkTexture();
    const boughTex = createPineBoughTexture();

    const trunkGeo = new THREE.CylinderGeometry(0.018, 0.115, 2.45, 7);
    // Anchor trunk pivot at ground root (y = 0) so trunk and crown sway identically as one tree!
    trunkGeo.translate(0, 1.225, 0);
    const trunkMat = new THREE.MeshLambertMaterial({
      map: barkTex,
      color: 0x6B4F3B,
      fog: true
    });

    const crownGeo = createConiferCrownGeometry();
    const crownMat = new THREE.MeshLambertMaterial({
      map: boughTex,
      color: 0x6E9A74,
      alphaTest: 0.28,
      side: THREE.DoubleSide,
      fog: true
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
    group.add(trunks, crowns);

    const trees = [];
    for (let i = 0; i < treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (1.25 + Math.pow(Math.random(), 1.25) * 8.6);
      const z = -Math.random() * 29.0 + 3.2;
      const scale = 0.85 + Math.random() * 1.45;
      const rot = Math.random() * Math.PI * 2;
      const swayPhase = Math.random() * Math.PI * 2;
      trees.push({ x, z, scale, rot, swayPhase });
    }

    // 4. Drifting World-Space Valley Mist Banks curling between the pine trunks
    const mistTex = createMistTexture();
    const mistCount = 18;
    const mistGeo = new THREE.PlaneGeometry(5.5, 1.85);
    const mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: 0xDDE8E4,
      transparent: true,
      opacity: 0.22,
      depthWrite: false
    });
    const mistPlanes = [];
    for (let i = 0; i < mistCount; i++) {
      const m = new THREE.Mesh(mistGeo, mistMat);
      m.position.set(
        (Math.random() - 0.5) * 9.5,
        -1.35 + Math.random() * 0.85,
        -2.5 - Math.random() * 18.0
      );
      m.scale.setScalar(0.8 + Math.random() * 1.3);
      group.add(m);
      mistPlanes.push({ mesh: m, drift: (Math.random() - 0.5) * 0.25 });
    }

    let glide = 0;
    const sunDirVec = new THREE.Vector3();

    return {
      group,
      update(ctx) {
        const { dt, simTime, solar, energy, rain, skyMat, weather, birds, sceneFog } = ctx;
        const speed = 1.05 + energy * 1.45;
        glide += dt * speed;

        // One Authoritative Sun/Moon Vector shared across sky, clouds, directional light & mountains
        sunDirVec.set(solar.sunAz * 0.8, Math.max(0.14, Math.abs(solar.sunElev) * 0.9), -0.65).normalize();
        sunLight.position.copy(sunDirVec).multiplyScalar(12.0);

        // Physically coherent PNW day / golden twilight / moonlit night colors
        const zDay = new THREE.Color(0x1E4B75);
        const zTw = new THREE.Color(0x1E263B);
        const zNight = new THREE.Color(0x050B11);
        const hDay = new THREE.Color(0x96C2C4);
        const hTw = new THREE.Color(0xE88F45);
        const hNight = new THREE.Color(0x11201C);

        skyMat.uniforms.uZenithCol.value.copy(zNight).lerp(zDay, solar.dayFactor).lerp(zTw, solar.twilightFactor * 0.65);
        skyMat.uniforms.uHorizonCol.value.copy(hNight).lerp(hDay, solar.dayFactor).lerp(hTw, solar.twilightFactor * 0.88);
        skyMat.uniforms.uCloudLight.value.setHex(0xFFF6E6).lerp(new THREE.Color(0xFFB366), solar.twilightFactor).lerp(new THREE.Color(0x4F6D7C), solar.nightFactor * 0.82);
        skyMat.uniforms.uCloudShadow.value.setHex(0x324844).lerp(new THREE.Color(0x0B1312), solar.nightFactor * 0.85);
        skyMat.uniforms.uCloudCover.value = 0.44 + energy * 0.26;
        skyMat.uniforms.uRain.value = rain;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = (0.38 + solar.twilightFactor * 0.35) * (1.0 - solar.nightFactor * 0.72);
        skyMat.uniforms.uUnderGlow.value = 0.0;
        skyMat.uniforms.uLightning.value = 0.0;

        // Calibrate direct sun vs hemisphere fill (prevents flat overcast look!)
        sunLight.color.copy(skyMat.uniforms.uCloudLight.value);
        sunLight.intensity = (0.65 + solar.dayFactor * 1.95 + solar.twilightFactor * 0.9) * (1.0 - rain * 0.45);
        skyHemi.color.copy(skyMat.uniforms.uHorizonCol.value);
        skyHemi.intensity = 0.30 + solar.dayFactor * 0.38;

        // Shared aerial perspective fog
        sceneFog.color.copy(skyMat.uniforms.uHorizonCol.value).lerp(skyMat.uniforms.uZenithCol.value, 0.25);
        sceneFog.density = 0.044 + rain * 0.024;

        // Update 3-tier Cascade mountain ranges with identical sun & haze
        [
          { r: farRange, haze: 0.62 + rain * 0.22 },
          { r: midRange, haze: 0.36 + rain * 0.20 }
        ].forEach(({ r, haze }) => {
          r.mat.uniforms.uSunDir.value.copy(sunDirVec);
          r.mat.uniforms.uSunCol.value.copy(sunLight.color);
          r.mat.uniforms.uSkyFill.value.copy(skyMat.uniforms.uZenithCol.value).lerp(skyMat.uniforms.uHorizonCol.value, 0.5);
          r.mat.uniforms.uHazeCol.value.copy(sceneFog.color);
          r.mat.uniforms.uHazeAmount.value = Math.min(0.92, haze);
        });

        // Update mossy valley & shimmering creek
        floorMat.uniforms.uTime.value = glide;
        floorMat.uniforms.uWetness.value = Math.max(0.18, rain);
        floorMat.uniforms.uSunCol.value.copy(sunLight.color);
        floorMat.uniforms.uSkyCol.value.copy(skyMat.uniforms.uHorizonCol.value);
        floorMat.uniforms.uFogCol.value.copy(sceneFog.color);
        const mossLit = 0.45 + solar.dayFactor * 0.75;
        floorMat.uniforms.uMossCol.value.setRGB(0.08 * mossLit, 0.18 * mossLit, 0.10 * mossLit);

        // Update curling valley mist banks
        mistMat.color.copy(skyMat.uniforms.uHorizonCol.value).lerp(new THREE.Color(0xFFFFFF), 0.35);
        mistMat.opacity = 0.14 + rain * 0.16 + solar.twilightFactor * 0.08;
        for (let i = 0; i < mistPlanes.length; i++) {
          const mp = mistPlanes[i];
          mp.mesh.position.x += mp.drift * dt;
          mp.mesh.position.z += dt * speed * 0.45;
          if (mp.mesh.position.z > 2.5) mp.mesh.position.z -= 20.0;
          if (mp.mesh.position.x > 6.5) mp.mesh.position.x = -6.5;
          if (mp.mesh.position.x < -6.5) mp.mesh.position.x = 6.5;
        }

        // Coupled Weather: Rain streaks during Music/Rain, warm golden fireflies at Night
        if (rain > 0.22) {
          weather.mat.uniforms.uMode.value = 1.0;
          weather.mat.uniforms.uIntensity.value = rain * 1.15;
          weather.mat.uniforms.uWind.value = 0.48 + energy * 0.55;
          weather.mat.uniforms.uColor.value.setHex(0xD6EAE8);
        } else {
          weather.mat.uniforms.uMode.value = 0.0;
          weather.mat.uniforms.uIntensity.value = 0.22 + solar.nightFactor * 0.90;
          weather.mat.uniforms.uColor.value.setHex(0xFCD37D);
        }

        // Flocking birds gliding across sunlit/twilight sky
        birds.update(
          dt,
          simTime,
          solar.dayFactor > 0.10 && rain < 0.55,
          0x121B15,
          (solar.dayFactor + solar.twilightFactor * 0.6) * 0.80
        );

        // Animate textured, wind-swaying Douglas firs
        const windAmp = 0.025 + energy * 0.045 + rain * 0.045;
        for (let i = 0; i < treeCount; i++) {
          const t = trees[i];
          t.z += dt * speed;
          if (t.z > 4.2) t.z -= 29.0;
          const sway = Math.sin(simTime * (1.35 + energy) + t.swayPhase) * windAmp;
          const y0 = -1.90;

          // Exact same root position & sway transform for both trunk and crown (zero clipping!)
          dummy.position.set(t.x, y0, t.z);
          dummy.scale.setScalar(t.scale);
          dummy.rotation.set(sway * 0.28, t.rot, sway);
          dummy.updateMatrix();
          trunks.setMatrixAt(i, dummy.matrix);
          crowns.setMatrixAt(i, dummy.matrix);
        }
        trunks.instanceMatrix.needsUpdate = true;
        crowns.instanceMatrix.needsUpdate = true;
      }
    };
  };
})();
