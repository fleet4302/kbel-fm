// THEME #9: HELL — Fractured Obsidian Basalt Columns, Boiling Magma River & Volcanic Ember Storm
// Follows threejs-terrain-and-landscapes, threejs-procedural-vfx, and threejs-lighting-and-gi.
window.KuntWorlds = window.KuntWorlds || {};

(function () {
  // Jagged volcanic caldera rim ridge
  function createCalderaRange(width, depth, maxH, seed, zPos, yPos) {
    const geo = new THREE.PlaneGeometry(width, depth, 56, 12);
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const env = Math.exp(-Math.pow(z / (depth * 0.30), 2.0));
      const r1 = 1.0 - Math.abs(Math.sin(x * 0.21 + seed));
      const r2 = 1.0 - Math.abs(Math.cos(x * 0.48 - z * 0.35 + seed * 1.7));
      const valley = 0.32 + 0.68 * Math.min(1.0, Math.abs(x) / 6.5);
      pos.setY(i, Math.max(0, (Math.pow(r1, 1.9) * 0.85 + Math.pow(r2, 2.2) * 0.55) * maxH * env * valley));
    }
    geo.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uLavaGlow: { value: new THREE.Color(0xFF4508) },
        uFogCol: { value: new THREE.Color(0x280804) },
        uHeat: { value: 1.0 }
      },
      vertexShader: `
        precision mediump float;
        varying vec3 vNormal;
        varying float vH;
        varying float vDepth;
        void main() {
          vNormal = normalize(mat3(modelMatrix) * normal);
          vH = position.y;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vDepth = clamp(-mv.z / 40.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uLavaGlow;
        uniform vec3 uFogCol;
        uniform float uHeat;
        varying vec3 vNormal;
        varying float vH;
        varying float vDepth;
        void main() {
          vec3 n = normalize(vNormal);
          // Volcanic obsidian rock underlit from below by glowing crimson magma!
          float underLit = clamp(0.45 - n.y * 0.55, 0.0, 1.0) * exp(-vH * 0.32);
          vec3 obsidian = vec3(0.035, 0.022, 0.024);
          vec3 col = obsidian + uLavaGlow * underLit * 0.72 * uHeat;
          col = mix(col, uFogCol, smoothstep(0.28, 0.94, vDepth));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, yPos, zPos);
    return { mesh, mat };
  }

  window.KuntWorlds.hell = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // 1. Jagged Volcanic Caldera Backdrop Peaks
    const farCaldera = createCalderaRange(52, 14, 7.2, 1.8, -32.0, -2.2);
    const midCaldera = createCalderaRange(40, 12, 4.8, 4.4, -22.0, -2.05);
    group.add(farCaldera.mesh, midCaldera.mesh);

    // 2. Boiling Molten Magma River & Charred Obsidian Banks
    const floorGeo = new THREE.PlaneGeometry(36, 44, 48, 48);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uHeat: { value: 1.0 },
        uFogCol: { value: new THREE.Color(0x280804) }
      },
      vertexShader: `
        precision mediump float;
        uniform float uTime;
        varying vec2 vWorld;
        varying float vBank;
        varying float vDepth;
        void main() {
          vec3 p = position;
          float zFlow = p.z - uTime * 0.55;
          float riverCenter = sin(p.z * 0.18) * 0.85;
          float dist = abs(p.x - riverCenter);
          float bank = smoothstep(1.25, 3.0, dist);
          float crags = (sin(p.x * 0.55 + p.z * 0.35) * 0.55 + cos(p.z * 0.42 - p.x * 0.48) * 0.38) * bank;
          p.y += crags + bank * 0.35;
          vWorld = vec2(p.x - riverCenter, zFlow);
          vBank = bank;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDepth = clamp(-mv.z / 36.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uTime;
        uniform float uHeat;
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
        float fbm(vec2 p) {
          float v = 0.0;
          v += 0.52 * noise2(p);
          v += 0.28 * noise2(p * 2.1 + vec2(3.4, 1.7));
          v += 0.14 * noise2(p * 4.3 - vec2(1.2, 5.1));
          return v;
        }

        void main() {
          // Domain-warped molten convection veins + cooled black obsidian crust plates
          vec2 warp = vec2(fbm(vWorld * 0.65 + vec2(0.0, uTime * 0.18)), fbm(vWorld * 0.65 + vec2(4.2, -uTime * 0.15)));
          float magma = fbm(vWorld * 0.95 + warp * 1.45);
          float pulse = 0.85 + 0.15 * sin(uTime * 2.2 + magma * 8.0);

          // Temperature ramp: black basalt crust -> deep crimson -> incandescent orange -> white-hot yellow core!
          vec3 crust = vec3(0.05, 0.025, 0.025);
          vec3 crimson = vec3(0.75, 0.08, 0.02);
          vec3 orange = vec3(1.0, 0.42, 0.04);
          vec3 whiteHot = vec3(1.0, 0.88, 0.45);

          vec3 lava = mix(crust, crimson, smoothstep(0.32, 0.52, magma));
          lava = mix(lava, orange, smoothstep(0.50, 0.68, magma));
          lava = mix(lava, whiteHot, smoothstep(0.68, 0.84, magma)) * pulse * uHeat;

          // Charred cracked basalt shoreline with glowing lava fissures
          float bankCrack = smoothstep(0.66, 0.78, fbm(vWorld * 1.8));
          vec3 shore = mix(vec3(0.04, 0.025, 0.028), orange * 0.85, bankCrack * (1.0 - vBank * 0.65));

          vec3 col = mix(lava, shore, vBank);
          col = mix(col, uFogCol, smoothstep(0.34, 0.95, vDepth));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -1.96, -15.0);
    group.add(floor);

    // 3. Fractured Hexagonal Obsidian Basalt Columns rising on Left & Right Chasm Walls
    const basaltColMat = new THREE.ShaderMaterial({
      uniforms: {
        uHeat: { value: 1.0 },
        uFogCol: { value: new THREE.Color(0x280804) }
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
          vDepth = clamp(-mv.z / 36.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uHeat;
        uniform vec3 uFogCol;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying float vDepth;
        void main() {
          vec3 n = normalize(vNormal);
          // Inner faces looking toward the magma river glow with fiery orange-red bounce light!
          float toRiver = clamp(-sign(vWorldPos.x) * n.x, 0.0, 1.0);
          float lowGlow = exp(-max(0.0, vWorldPos.y + 1.9) * 0.55);
          vec3 col = vec3(0.04, 0.028, 0.032) + vec3(1.0, 0.30, 0.05) * (0.25 + 0.75 * toRiver) * lowGlow * 0.82 * uHeat;
          col = mix(col, uFogCol, smoothstep(0.35, 0.95, vDepth));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });

    const colSpecs = [
      { x: -2.4, z: -4.2, r: 0.42, h: 3.1, tilt: 0.08 },
      { x: -3.0, z: -5.4, r: 0.48, h: 4.2, tilt: 0.05 },
      { x: -2.8, z: -9.5, r: 0.52, h: 4.8, tilt: 0.11 },
      { x: -3.6, z: -13.5, r: 0.62, h: 5.5, tilt: 0.06 },
      { x: 2.35, z: -4.8, r: 0.44, h: 3.4, tilt: -0.09 },
      { x: 3.05, z: -6.2, r: 0.50, h: 4.5, tilt: -0.06 },
      { x: 2.75, z: -10.8, r: 0.55, h: 5.1, tilt: -0.10 },
      { x: 3.65, z: -15.2, r: 0.65, h: 5.8, tilt: -0.05 }
    ];
    colSpecs.forEach((cs) => {
      const colMesh = new THREE.Mesh(new THREE.CylinderGeometry(cs.r * 0.85, cs.r, cs.h, 6), basaltColMat);
      colMesh.position.set(cs.x, -2.05 + cs.h * 0.5, cs.z);
      colMesh.rotation.z = cs.tilt;
      group.add(colMesh);
    });

    return {
      group,
      update({ dt, simTime, solar, energy, rain, skyMat, sceneFog, weather, birds }) {
        const heat = 0.88 + energy * 0.35 + 0.08 * Math.sin(simTime * 2.8);

        // Smoldering volcanic ash sky underlit from below by crimson caldera fire
        skyMat.uniforms.uZenithCol.value.setHex(0x070204);
        skyMat.uniforms.uHorizonCol.value.setHex(0x3E0C06).lerp(new THREE.Color(0x5E1608), energy * 0.5);
        skyMat.uniforms.uCloudLight.value.setHex(0x6E1B0B);
        skyMat.uniforms.uCloudShadow.value.setHex(0x0E0405);
        skyMat.uniforms.uCloudCover.value = 0.72;
        skyMat.uniforms.uRain.value = 0.0;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.0;
        skyMat.uniforms.uUnderGlow.value = 0.92 * heat;
        skyMat.uniforms.uUnderGlowCol.value.setHex(0xFF3E0A);
        skyMat.uniforms.uLightning.value = energy > 0.7 && Math.sin(simTime * 8.4) > 0.97 ? 0.55 : 0.0;

        sceneFog.color.setHex(0x240704);
        sceneFog.density = 0.032;

        floorMat.uniforms.uTime.value = simTime;
        floorMat.uniforms.uHeat.value = heat;
        floorMat.uniforms.uFogCol.value.copy(sceneFog.color);

        basaltColMat.uniforms.uHeat.value = heat;
        basaltColMat.uniforms.uFogCol.value.copy(sceneFog.color);

        [farCaldera, midCaldera].forEach((c) => {
          c.mat.uniforms.uHeat.value = heat;
          c.mat.uniforms.uFogCol.value.copy(sceneFog.color);
        });

        // Fierce rising glowing volcanic ember storm!
        weather.mat.uniforms.uMode.value = 3.0;
        weather.mat.uniforms.uIntensity.value = 0.95 + energy * 0.45;
        weather.mat.uniforms.uWind.value = 0.55;
        weather.mat.uniforms.uColor.value.setHex(0xFF7A28);
        birds.update(dt, simTime, false, 0x111111, 0.0);
      }
    };
  };
})();
