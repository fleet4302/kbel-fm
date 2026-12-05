// THEME #4: PACIFIC COAST — Basalt Headland, Lighthouse & Spectral Ocean
// Follows threejs-spectral-ocean, threejs-water-optics, threejs-procedural-architecture, and threejs-lighting-and-gi.
window.KuntWorlds = window.KuntWorlds || {};

(function () {
  // Procedural weathered white-and-crimson lighthouse masonry texture
  function createLighthouseTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext("2d");

    // Crisp horizontal daymark bands (off-white / coastal crimson / off-white / crimson / off-white)
    const bands = [
      { y: 0, h: 110, col: "#E6E0D6" },
      { y: 110, h: 115, col: "#A92B24" },
      { y: 225, h: 115, col: "#E2DCD2" },
      { y: 340, h: 110, col: "#9E251F" },
      { y: 450, h: 62, col: "#D4CEC4" }
    ];
    bands.forEach((b) => {
      ctx.fillStyle = b.col;
      ctx.fillRect(0, b.y, 256, b.h);
    });

    // Subtle stone masonry courses & coastal salt weathering
    ctx.strokeStyle = "rgba(35, 32, 28, 0.14)";
    ctx.lineWidth = 1.5;
    for (let y = 0; y < 512; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    // Small dark recessed porthole windows going up the tower
    [165, 285, 395].forEach((wy) => {
      ctx.fillStyle = "#1B1E22";
      ctx.fillRect(118, wy, 20, 28);
      ctx.fillStyle = "rgba(255, 210, 128, 0.72)";
      ctx.fillRect(121, wy + 3, 14, 22);
    });

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Soft radial light halo texture
  function createGlowTexture(inner, mid) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, mid);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  // Sculpted dark coastal basalt sea cliff / headland mesh
  function createBasaltCliff(radiusX, height, radiusZ, seed) {
    const geo = new THREE.CylinderGeometry(radiusX * 0.52, radiusX * 1.18, height, 18, 9);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const angle = Math.atan2(z, x);
      const hFrac = (y + height * 0.5) / height;
      const crag = 0.78 + 0.28 * Math.sin(angle * 4.0 + seed) + 0.16 * Math.cos(angle * 7.0 - y * 1.3 + seed);
      const zScale = radiusZ / radiusX;
      pos.setXYZ(i, x * crag, y + Math.sin(angle * 3.0 + seed) * 0.18 * hFrac, z * crag * zScale);
    }
    geo.computeVertexNormals();
    return geo;
  }

  window.KuntWorlds.coast = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // 1. Multi-Wave Spectral-Feel Ocean with Analytic Normals, Fresnel Sky Reflection & Shoreline Foam
    const oceanGeo = new THREE.PlaneGeometry(52, 46, 76, 68);
    oceanGeo.rotateX(-Math.PI * 0.5);
    const oceanMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.5 },
        uSunDir: { value: new THREE.Vector3(0.25, 0.38, -0.88).normalize() },
        uSunCol: { value: new THREE.Color(0xFFD6A0) },
        uSkyHorizon: { value: new THREE.Color(0xDDA174) },
        uSkyZenith: { value: new THREE.Color(0x0B1E30) },
        uDeepWater: { value: new THREE.Color(0x061924) },
        uShallowWater: { value: new THREE.Color(0x134252) },
        uFogCol: { value: new THREE.Color(0x162C3C) },
        uBeamAngle: { value: 0.0 },
        uNight: { value: 0.5 }
      },
      vertexShader: `
        precision mediump float;
        uniform float uTime;
        uniform float uEnergy;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vCrest;
        varying float vDepth;

        void main() {
          vec3 p = position;
          float t = uTime * (0.95 + uEnergy * 0.55);

          // 4 directional gravity-wave bands (analytic height + analytic derivatives for crisp normals!)
          float w1 = sin(p.z * 0.62 + p.x * 0.18 + t * 1.35);
          float w2 = sin(p.z * 1.15 - p.x * 0.42 + t * 1.85);
          float w3 = sin(p.x * 0.85 + p.z * 0.92 - t * 1.15);
          float w4 = sin(p.z * 2.15 + p.x * 1.35 + t * 2.60);

          float amp = 0.18 + uEnergy * 0.12;
          float h = (w1 * 0.52 + w2 * 0.26 + w3 * 0.14 + w4 * 0.08) * amp;
          p.y += h;

          // Analytic partial derivatives dh/dx and dh/dz
          float dhdx = (cos(p.z * 0.62 + p.x * 0.18 + t * 1.35) * 0.18 * 0.52
                      - cos(p.z * 1.15 - p.x * 0.42 + t * 1.85) * 0.42 * 0.26
                      + cos(p.x * 0.85 + p.z * 0.92 - t * 1.15) * 0.85 * 0.14
                      + cos(p.z * 2.15 + p.x * 1.35 + t * 2.60) * 1.35 * 0.08) * amp;
          float dhdz = (cos(p.z * 0.62 + p.x * 0.18 + t * 1.35) * 0.62 * 0.52
                      + cos(p.z * 1.15 - p.x * 0.42 + t * 1.85) * 1.15 * 0.26
                      + cos(p.x * 0.85 + p.z * 0.92 - t * 1.15) * 0.92 * 0.14
                      + cos(p.z * 2.15 + p.x * 1.35 + t * 2.60) * 2.15 * 0.08) * amp;

          vNormal = normalize(vec3(-dhdx * 2.2, 1.0, -dhdz * 2.2));
          vCrest = clamp((h / amp + 0.5) * 0.85, 0.0, 1.0);

          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vDepth = clamp(-mv.z / 38.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uDeepWater;
        uniform vec3 uShallowWater;
        uniform vec3 uFogCol;
        uniform float uBeamAngle;
        uniform float uNight;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vCrest;
        varying float vDepth;

        float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise2(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
                     mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
        }

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          // Distance-attenuated capillary ripple detail (zero horizon barcode aliasing!)
          float rippleFade = 1.0 - smoothstep(0.18, 0.72, vDepth);
          float r1 = noise2(vWorldPos.xz * 2.4 + vec2(0.0, uTime * 0.85)) - 0.5;
          float r2 = noise2(vWorldPos.xz * 5.2 - vec2(uTime * 0.65, uTime * 0.45)) - 0.5;
          vec3 N = normalize(vNormal + vec3(r1 * 0.22 + r2 * 0.12, 0.0, r2 * 0.22 - r1 * 0.12) * rippleFade);

          // Physical Schlick Fresnel
          float ndv = max(dot(N, V), 0.0);
          float fresnel = 0.03 + 0.97 * pow(1.0 - ndv, 4.2);

          // Analytic sky reflection + Beer-Lambert water body color
          vec3 R = reflect(-V, N);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, clamp(R.y * 1.4, 0.0, 1.0));
          vec3 waterBody = mix(uDeepWater, uShallowWater, vCrest * 0.65);

          // Sun / moon specular glitter path on ocean waves
          vec3 L = normalize(uSunDir);
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 110.0) * 1.65 + pow(max(dot(N, H), 0.0), 18.0) * 0.22;

          // Subtle foam lace around the right basalt headland & breaking wave crests
          float distHeadland = length(vWorldPos.xz - vec2(3.6, -11.5));
          float shoreFoam = smoothstep(3.8, 2.3, distHeadland) * (0.55 + 0.45 * sin(distHeadland * 5.0 - uTime * 2.6));
          float crestFoam = smoothstep(0.76, 0.96, vCrest + r1 * 0.25) * 0.48 * rippleFade;
          float foam = clamp(shoreFoam + crestFoam, 0.0, 0.85);

          vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.88, 0.08, 0.92));
          col += uSunCol * spec * (1.0 - vDepth * 0.45);

          // Sweeping golden lighthouse beam reflection shimmering across the night sea!
          vec2 fromTower = vWorldPos.xz - vec2(2.6, -11.2);
          float ang = atan(fromTower.y, fromTower.x);
          float beamHit = pow(max(cos(ang - uBeamAngle), 0.0), 22.0) * exp(-length(fromTower) * 0.09);
          col += vec3(1.0, 0.86, 0.56) * beamHit * (0.38 + 0.55 * uNight);

          col = mix(col, mix(vec3(0.86, 0.92, 0.96), uSkyHorizon, 0.3), foam);
          col = mix(col, uFogCol, smoothstep(0.38, 0.96, vDepth));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.set(0, -1.85, -16.5);
    group.add(ocean);

    // 2. Sculpted Dark Basalt Headland (Right) + Sea Stacks (Left & Far) with Wet-Base Rock Shader
    const rockMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunCol: { value: new THREE.Color(0xFFD6A0) },
        uFogCol: { value: new THREE.Color(0x162C3C) }
      },
      vertexShader: `
        precision mediump float;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying float vDepth;
        void main() {
          vNormal = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vec4 mv = viewMatrix * wp;
          vDepth = clamp(-mv.z / 38.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uSunCol;
        uniform vec3 uFogCol;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying float vDepth;
        void main() {
          vec3 n = normalize(vNormal);
          float ndl = max(dot(n, normalize(vec3(0.4, 0.65, 0.5))), 0.0);
          // Wet dark tidal rock near waterline, layered slate basalt above, subtle coastal moss on flat tops
          float wet = 1.0 - smoothstep(-1.95, -1.15, vWorldPos.y);
          float moss = smoothstep(0.68, 0.90, n.y) * smoothstep(-0.7, 0.1, vWorldPos.y);
          float strata = 0.85 + 0.15 * sin(vWorldPos.y * 8.5 + vWorldPos.x * 2.1);
          vec3 rock = mix(vec3(0.11, 0.13, 0.15), vec3(0.04, 0.05, 0.06), wet) * strata;
          rock = mix(rock, vec3(0.12, 0.19, 0.12), moss * 0.72);
          vec3 col = rock * (vec3(0.32, 0.40, 0.48) + uSunCol * ndl * 0.85);
          col = mix(col, uFogCol, smoothstep(0.35, 0.95, vDepth));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const basaltMat = rockMat;

    const headland = new THREE.Mesh(createBasaltCliff(2.9, 3.2, 3.3, 1.4), rockMat);
    headland.position.set(2.95, -1.55, -11.2);
    group.add(headland);

    const seaStackL = new THREE.Mesh(createBasaltCliff(1.65, 2.9, 1.8, 3.8), rockMat);
    seaStackL.position.set(-3.45, -1.65, -13.8);
    group.add(seaStackL);

    const seaStackFar = new THREE.Mesh(createBasaltCliff(1.15, 2.2, 1.2, 5.2), rockMat);
    seaStackFar.position.set(-2.15, -1.75, -18.5);
    group.add(seaStackFar);

    // 3. Hero Coastal Lighthouse Tower on the Right Basalt Headland
    const lighthouse = new THREE.Group();
    lighthouse.position.set(2.35, -0.02, -10.8);

    const lhTex = createLighthouseTexture();
    const towerMat = new THREE.MeshLambertMaterial({ map: lhTex, color: 0xC8C4BC });
    const redIronMat = new THREE.MeshLambertMaterial({ color: 0x7E1D18 });
    const lanternGlowMat = new THREE.MeshBasicMaterial({ color: 0xFFF2C2 });

    // Stone masonry base plinth
    const lhBase = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.78, 0.45, 16), basaltMat);
    lhBase.position.y = 0.12;
    lighthouse.add(lhBase);

    // Tapered white-and-red striped masonry tower
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.62, 3.15, 18), towerMat);
    tower.position.y = 1.88;
    lighthouse.add(tower);

    // Projecting red iron gallery deck
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.44, 0.14, 16), redIronMat);
    gallery.position.y = 3.50;
    lighthouse.add(gallery);

    // Glowing octagonal glass lantern room
    const lanternRoom = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.46, 12), lanternGlowMat);
    lanternRoom.position.y = 3.80;
    lighthouse.add(lanternRoom);

    // Red cupola dome & finial spire
    const cupola = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), redIronMat);
    cupola.position.y = 4.02;
    lighthouse.add(cupola);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 0.36, 6), redIronMat);
    spire.position.y = 4.46;
    lighthouse.add(spire);

    // Lantern Fresnel lens halo sprite
    const glowTex = createGlowTexture("rgba(255,248,212,0.98)", "rgba(255,204,104,0.42)");
    const lanternHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xFFE6A2,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    lanternHalo.position.set(0, 3.80, 0.1);
    lanternHalo.scale.set(2.1, 2.1, 1);
    lighthouse.add(lanternHalo);

    // Rotating Dual-Cone Volumetric Lighthouse Beam!
    const beamPivot = new THREE.Group();
    beamPivot.position.set(0, 3.80, 0);
    const beamMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xFFE5A4) },
        uOpacity: { value: 0.32 }
      },
      vertexShader: `
        precision mediump float;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vNormalView = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          float fadeLen = smoothstep(0.0, 0.14, vUv.y) * pow(1.0 - vUv.y, 1.65);
          // Feather-soft volumetric cylinder edge (zero hard cone edges!)
          float ndv = abs(dot(normalize(vNormalView), normalize(vViewPos)));
          float softEdge = pow(ndv, 2.4);
          gl_FragColor = vec4(uColor, fadeLen * softEdge * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });

    const beamGeo = new THREE.ConeGeometry(1.45, 11.5, 16, 1, true);
    beamGeo.translate(0, -5.75, 0);
    beamGeo.rotateZ(-Math.PI * 0.5);
    const beam1 = new THREE.Mesh(beamGeo, beamMat);
    const beam2 = new THREE.Mesh(beamGeo, beamMat);
    beam2.rotation.y = Math.PI;
    beamPivot.add(beam1, beam2);
    lighthouse.add(beamPivot);

    // Keeper's whitewashed coastal cottage beside the tower with warm glowing window
    const cottage = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.62, 0.78), new THREE.MeshLambertMaterial({ color: 0xB8B4AC }));
    cottage.position.set(0.92, 0.30, -0.35);
    const cotRoof = new THREE.Mesh(new THREE.ConeGeometry(0.76, 0.42, 4), redIronMat);
    cotRoof.rotation.y = Math.PI * 0.25;
    cotRoof.position.set(0.92, 0.80, -0.35);
    const cotWin = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshBasicMaterial({ color: 0xFFD278 }));
    cotWin.position.set(0.92, 0.34, 0.05);
    lighthouse.add(cottage, cotRoof, cotWin);

    group.add(lighthouse);

    const tmpZenith = new THREE.Color();
    const tmpHorizon = new THREE.Color();
    const tmpCloudL = new THREE.Color();
    const tmpCloudS = new THREE.Color();

    return {
      group,
      update({ dt, simTime, solar, energy, rain, skyMat, sceneFog, weather, birds }) {
        // Coastal Pacific day → rose-peach sunset → deep maritime indigo night
        tmpZenith.setHex(0x050E1A)
          .lerp(new THREE.Color(0x1E5484), solar.dayFactor)
          .lerp(new THREE.Color(0x1C2844), solar.twilightFactor * 0.65);
        tmpHorizon.setHex(0x102436)
          .lerp(new THREE.Color(0x94C4D4), solar.dayFactor)
          .lerp(new THREE.Color(0xE89262), solar.twilightFactor * 0.88);
        tmpCloudL.setHex(0x3B5870)
          .lerp(new THREE.Color(0xFFF6EB), solar.dayFactor)
          .lerp(new THREE.Color(0xFFC086), solar.twilightFactor * 0.85);
        tmpCloudS.setHex(0x0A1522)
          .lerp(new THREE.Color(0x4C6B84), solar.dayFactor)
          .lerp(new THREE.Color(0x283248), solar.twilightFactor * 0.6);

        skyMat.uniforms.uZenithCol.value.copy(tmpZenith);
        skyMat.uniforms.uHorizonCol.value.copy(tmpHorizon);
        skyMat.uniforms.uCloudLight.value.copy(tmpCloudL);
        skyMat.uniforms.uCloudShadow.value.copy(tmpCloudS);
        skyMat.uniforms.uCloudCover.value = 0.42 + rain * 0.32;
        skyMat.uniforms.uRain.value = rain;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.32 * solar.twilightFactor;
        skyMat.uniforms.uUnderGlow.value = 0.0;
        skyMat.uniforms.uLightning.value = 0.0;

        sceneFog.color.copy(tmpHorizon).lerp(tmpZenith, 0.35);
        sceneFog.density = 0.028 + rain * 0.018;

        // Sweep lighthouse beam smoothly
        const beamAngle = simTime * 0.65;
        beamPivot.rotation.y = -beamAngle;
        const nightStrength = 0.35 + 0.65 * solar.nightFactor + 0.45 * solar.twilightFactor;
        beamMat.uniforms.uOpacity.value = 0.14 + 0.30 * nightStrength;
        lanternHalo.material.opacity = 0.55 + 0.45 * nightStrength;

        // Sync rock shader with sunset & atmospheric fog
        rockMat.uniforms.uSunCol.value.copy(tmpCloudL);
        rockMat.uniforms.uFogCol.value.copy(sceneFog.color);

        // Sync ocean optics with shared sky & sun direction
        oceanMat.uniforms.uTime.value = simTime;
        oceanMat.uniforms.uEnergy.value = energy;
        oceanMat.uniforms.uSunDir.value.set(solar.sunAz * 0.45, Math.max(0.14, Math.abs(solar.sunElev) * 0.65), -0.88).normalize();
        oceanMat.uniforms.uSunCol.value.copy(tmpCloudL);
        oceanMat.uniforms.uSkyHorizon.value.copy(tmpHorizon);
        oceanMat.uniforms.uSkyZenith.value.copy(tmpZenith);
        oceanMat.uniforms.uFogCol.value.copy(sceneFog.color);
        oceanMat.uniforms.uBeamAngle.value = beamAngle;
        oceanMat.uniforms.uNight.value = nightStrength;

        // Coastal rain squalls on music breaks, fine sea mist motes otherwise
        if (rain > 0.25) {
          weather.mat.uniforms.uMode.value = 1.0;
          weather.mat.uniforms.uIntensity.value = rain * 1.1;
          weather.mat.uniforms.uWind.value = 0.65 + energy * 0.4;
          weather.mat.uniforms.uColor.value.setHex(0xCFE4EE);
        } else {
          weather.mat.uniforms.uMode.value = 0.0;
          weather.mat.uniforms.uIntensity.value = 0.20;
          weather.mat.uniforms.uColor.value.setHex(0xD8ECF4);
        }

        // Soaring white/silver coastal seagulls!
        birds.update(dt, simTime, solar.dayFactor > 0.08 || solar.twilightFactor > 0.25, 0xE6EEF2, 0.78);
      }
    };
  };
})();
