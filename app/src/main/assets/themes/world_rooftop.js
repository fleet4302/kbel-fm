// THEME #7: RAINY ROOFTOP — Wet Parapet, NYC Water Tower, Rain Ripples & Lit Skyline
// Follows threejs-procedural-architecture, threejs-precipitation-surfaces, and threejs-lighting-and-gi.
window.KuntWorlds = window.KuntWorlds || {};

(function () {
  // Procedural nocturnal high-rise lit office/apartment window facade texture
  function createSkyscraperFacadeTexture(seed) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 256;
    const ctx = c.getContext("2d");

    // Dark wet rain-soaked architectural concrete / curtain-wall glass
    ctx.fillStyle = "#0B1018";
    ctx.fillRect(0, 0, 128, 256);

    // Subtle vertical mullion ribs
    ctx.fillStyle = "#121A26";
    for (let x = 0; x < 128; x += 16) {
      ctx.fillRect(x, 0, 2, 256);
    }

    // Irregular realistically lit office & apartment windows
    const cols = 8;
    const rows = 24;
    const cw = 128 / cols;
    const rh = 256 / rows;
    let rng = seed * 137.5;
    function rand() {
      rng = (rng * 9301 + 49297) % 233280;
      return rng / 233280;
    }

    for (let r = 1; r < rows - 1; r++) {
      const floorLitBias = rand() < 0.35 ? 0.55 : 0.16;
      for (let col = 0; col < cols; col++) {
        if (rand() < floorLitBias) {
          const palettePick = rand();
          if (palettePick < 0.55) {
            ctx.fillStyle = "rgba(255, 206, 124, 0.88)"; // warm apartment tungsten
          } else if (palettePick < 0.85) {
            ctx.fillStyle = "rgba(186, 224, 248, 0.78)"; // cool office fluorescent
          } else {
            ctx.fillStyle = "rgba(255, 148, 86, 0.82)"; // cozy amber lamp
          }
          ctx.fillRect(col * cw + 3, r * rh + 2.5, cw - 6, rh - 4.5);
        } else {
          ctx.fillStyle = "rgba(24, 38, 56, 0.55)";
          ctx.fillRect(col * cw + 3, r * rh + 2.5, cw - 6, rh - 4.5);
        }
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Procedural cedar-stave NYC rooftop water tower texture with iron hoops
  function createWaterTowerTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#2E2118";
    ctx.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 6) {
      ctx.fillStyle = x % 12 === 0 ? "rgba(14,9,6,0.45)" : "rgba(76,54,38,0.28)";
      ctx.fillRect(x, 0, 3, 128);
    }
    // Dark rusted iron tension bands
    ctx.fillStyle = "#16181C";
    [22, 48, 72, 92, 108].forEach((y) => ctx.fillRect(0, y, 128, 4));
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Soft radial beacon / neon halo texture
  function createGlowTexture(inner, mid) {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, mid);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  window.KuntWorlds.rooftop = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // 1. Wet Asphalt Rooftop Deck with Procedural Rain Puddles, Expanding Ripples & Neon Reflections
    const roofGeo = new THREE.PlaneGeometry(14, 12, 1, 1);
    roofGeo.rotateX(-Math.PI * 0.5);
    const roofMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uRain: { value: 0.85 },
        uSkyCol: { value: new THREE.Color(0x1E2E46) },
        uWarmRefl: { value: new THREE.Color(0xFF9C42) },
        uCyanRefl: { value: new THREE.Color(0x3CD8F4) }
      },
      vertexShader: `
        precision mediump float;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uTime;
        uniform float uRain;
        uniform vec3 uSkyCol;
        uniform vec3 uWarmRefl;
        uniform vec3 uCyanRefl;
        varying vec2 vUv;

        float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise2(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
                     mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
        }

        // Expanding concentric raindrop ripple rings in puddles
        float rainRipples(vec2 p, float t) {
          float acc = 0.0;
          for (int k = 0; k < 2; k++) {
            float fk = float(k);
            vec2 g = floor(p * (6.5 + fk * 3.5));
            vec2 f = fract(p * (6.5 + fk * 3.5)) - 0.5;
            float rnd = hash2(g + fk * 19.3);
            float age = fract(t * (0.72 + rnd * 0.35) + rnd);
            float radius = age * 0.48;
            float ring = smoothstep(0.045, 0.0, abs(length(f) - radius)) * (1.0 - age);
            acc += ring;
          }
          return acc;
        }

        void main() {
          // Wet tar aggregate & puddle mask
          float puddleNoise = noise2(vUv * 5.2) * 0.65 + noise2(vUv * 12.0) * 0.35;
          float puddle = smoothstep(0.40, 0.60, puddleNoise);

          vec3 dryTar = vec3(0.045, 0.052, 0.065) * (0.85 + 0.3 * noise2(vUv * 36.0));
          float rip = rainRipples(vUv, uTime) * puddle * uRain;

          // Stretched vertical city skyline & neon reflections inside the wet puddles
          float streak1 = exp(-pow((vUv.x - 0.38) * 14.0, 2.0)) * 0.72;
          float streak2 = exp(-pow((vUv.x - 0.62) * 16.0, 2.0)) * 0.65;
          float streak3 = exp(-pow((vUv.x - 0.50) * 11.0, 2.0)) * 0.45;
          vec3 refl = uSkyCol * 0.42 + uWarmRefl * (streak1 + streak3) * 0.42 + uCyanRefl * streak2 * 0.38;
          refl += vec3(0.65, 0.80, 0.96) * rip * 0.65;

          vec3 col = mix(dryTar, refl, puddle * 0.82);
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, -2.02, 0.6);
    group.add(roof);

    // Concrete rooftop parapet wall & stone coping along the terrace edge
    const concreteMat = new THREE.MeshLambertMaterial({ color: 0x090C11 });
    const copingMat = new THREE.MeshLambertMaterial({ color: 0x10151E });
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.62, 0.34), concreteMat);
    parapet.position.set(0, -1.72, -3.45);
    const coping = new THREE.Mesh(new THREE.BoxGeometry(10.7, 0.09, 0.44), copingMat);
    coping.position.set(0, -1.39, -3.45);
    group.add(parapet, coping);

    // 2. Classic NYC Wooden Rooftop Water Tower on Steel Stilts (Left Edge)
    const wtGroup = new THREE.Group();
    wtGroup.position.set(-2.35, -2.02, -3.15);
    const steelMat = new THREE.MeshLambertMaterial({ color: 0x07090D });
    [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]].forEach(([sx, sz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 1.65, 6), steelMat);
      leg.position.set(sx, 0.82, sz);
      wtGroup.add(leg);
    });
    const wtPlatform = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 0.92), steelMat);
    wtPlatform.position.y = 1.65;
    wtGroup.add(wtPlatform);
    const wtBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.48, 1.25, 14),
      new THREE.MeshLambertMaterial({ map: createWaterTowerTexture(), color: 0x8E7D70 })
    );
    wtBarrel.position.y = 2.30;
    wtGroup.add(wtBarrel);
    const wtRoof = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.42, 14), steelMat);
    wtRoof.position.y = 3.12;
    wtGroup.add(wtRoof);
    group.add(wtGroup);

    // Galvanized HVAC unit on right parapet side
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.56, 0.68), new THREE.MeshLambertMaterial({ color: 0x1A212B }));
    hvac.position.set(1.95, -1.72, -2.75);
    group.add(hvac);

    // 3. Multi-Depth Metropolitan City Skyline with Lit Windows & Blinking Red Aviation Beacons
    const facadeTextures = [
      createSkyscraperFacadeTexture(1),
      createSkyscraperFacadeTexture(2),
      createSkyscraperFacadeTexture(3),
      createSkyscraperFacadeTexture(4)
    ];

    const buildings = [
      // Midground towers
      { x: -4.2, z: -13.5, w: 2.2, h: 7.4, d: 2.0, spire: false },
      { x: -1.8, z: -15.5, w: 2.0, h: 9.2, d: 2.2, spire: true },
      { x: 0.7, z: -17.5, w: 2.3, h: 10.6, d: 2.2, spire: true },
      { x: 3.1, z: -14.2, w: 2.1, h: 8.1, d: 2.0, spire: false },
      { x: 5.4, z: -16.0, w: 2.4, h: 7.2, d: 2.2, spire: false },
      // Background deep skyline silhouettes
      { x: -6.2, z: -22.0, w: 2.8, h: 9.8, d: 2.4, spire: false },
      { x: -3.1, z: -24.0, w: 2.5, h: 12.2, d: 2.4, spire: true },
      { x: -0.4, z: -26.5, w: 2.6, h: 11.4, d: 2.4, spire: false },
      { x: 2.2, z: -23.5, w: 2.5, h: 12.8, d: 2.4, spire: true },
      { x: 4.8, z: -25.0, w: 2.8, h: 9.6, d: 2.4, spire: false }
    ];

    const redGlowTex = createGlowTexture("rgba(255,80,72,1.0)", "rgba(255,36,28,0.42)");
    const beacons = [];

    buildings.forEach((b, idx) => {
      const mat = new THREE.MeshBasicMaterial({ map: facadeTextures[idx % facadeTextures.length] });
      const tower = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), mat);
      tower.position.set(b.x, -4.8 + b.h * 0.5, b.z);
      group.add(tower);

      if (b.spire) {
        const crown = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.62, 0.85, b.d * 0.62), mat);
        crown.position.set(b.x, -4.8 + b.h + 0.42, b.z);
        group.add(crown);

        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.055, 2.2, 6), steelMat);
        ant.position.set(b.x, -4.8 + b.h + 1.85, b.z);
        group.add(ant);

        const beacon = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: redGlowTex,
            color: 0xFF3B30,
            transparent: true,
            opacity: 0.9,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          })
        );
        beacon.position.set(b.x, -4.8 + b.h + 2.95, b.z);
        beacon.scale.set(0.65, 0.65, 1);
        group.add(beacon);
        beacons.push({ sp: beacon, phase: idx * 1.35 });
      }
    });

    const tmpZenith = new THREE.Color();
    const tmpHorizon = new THREE.Color();

    return {
      group,
      update({ dt, simTime, solar, energy, rain, skyMat, sceneFog, weather, birds }) {
        // Moody rainy metropolitan dusk / neon-hazed overcast night
        tmpZenith.setHex(0x050A14)
          .lerp(new THREE.Color(0x22384F), solar.dayFactor * 0.85)
          .lerp(new THREE.Color(0x161E34), solar.twilightFactor * 0.6);
        tmpHorizon.setHex(0x152236)
          .lerp(new THREE.Color(0x6D8296), solar.dayFactor * 0.85)
          .lerp(new THREE.Color(0xC67B4E), solar.twilightFactor * 0.72);

        skyMat.uniforms.uZenithCol.value.copy(tmpZenith);
        skyMat.uniforms.uHorizonCol.value.copy(tmpHorizon);
        skyMat.uniforms.uCloudLight.value.setHex(0x3B4C64).lerp(new THREE.Color(0xD8E2EC), solar.dayFactor * 0.65);
        skyMat.uniforms.uCloudShadow.value.setHex(0x0B121C);
        skyMat.uniforms.uCloudCover.value = 0.72;
        skyMat.uniforms.uRain.value = Math.max(0.55, rain);
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.0;
        skyMat.uniforms.uUnderGlow.value = 0.35 * (0.4 + 0.6 * solar.nightFactor);
        skyMat.uniforms.uUnderGlowCol.value.setHex(0xD98242); // subtle warm city light pollution underglow
        skyMat.uniforms.uLightning.value = 0.0;

        sceneFog.color.copy(tmpHorizon).lerp(tmpZenith, 0.45);
        sceneFog.density = 0.030;

        roofMat.uniforms.uTime.value = simTime;
        roofMat.uniforms.uRain.value = 0.75 + energy * 0.4;
        roofMat.uniforms.uSkyCol.value.copy(tmpHorizon);

        // Pulsing red aviation beacons on skyscraper spires
        beacons.forEach((b) => {
          const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(simTime * 2.4 + b.phase), 3.0);
          b.sp.material.opacity = pulse;
          const s = 0.48 + pulse * 0.38;
          b.sp.scale.set(s, s, 1);
        });

        // Continuous atmospheric city rain streaks
        weather.mat.uniforms.uMode.value = 1.0;
        weather.mat.uniforms.uIntensity.value = 0.85 + energy * 0.45;
        weather.mat.uniforms.uWind.value = 0.42 + energy * 0.35;
        weather.mat.uniforms.uColor.value.setHex(0xC8DDF0);
        birds.update(dt, simTime, false, 0x111111, 0.0);
      }
    };
  };
})();
