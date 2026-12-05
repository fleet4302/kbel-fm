// 4 Hyper-Detailed Vibe Worlds: Rainy Rooftop, 70s Analog Lounge, Heaven, Hell
window.KuntWorlds = window.KuntWorlds || {};

(function () {
  const dummy = new THREE.Object3D();

  // =========================================================================
  // 5. RAINY ROOFTOP (Lo-Fi Skyline, Wet Ripple Reflections, Slanting Rain)
  // =========================================================================
  window.KuntWorlds.rooftop = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // Wet reflective rooftop asphalt with live expanding raindrop ripples
    const roofGeo = new THREE.PlaneGeometry(24, 24, 1, 1);
    roofGeo.rotateX(-Math.PI * 0.5);
    const roofMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uRain: { value: 0.7 },
        uAccent: { value: new THREE.Color(0xF59E0B) },
        uSkyCol: { value: new THREE.Color(0x162230) }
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
        uniform vec3 uAccent;
        uniform vec3 uSkyCol;
        varying vec2 vUv;

        float rippleRing(vec2 p, vec2 center, float phase) {
          float t = fract(uTime * 0.65 + phase);
          float d = length(p - center);
          return smoothstep(0.025, 0.0, abs(d - t * 0.22)) * (1.0 - t);
        }

        void main() {
          vec2 p = vUv * 4.5;
          vec2 cell = fract(p);
          float r1 = rippleRing(cell, vec2(0.35, 0.40), 0.13);
          float r2 = rippleRing(cell, vec2(0.72, 0.68), 0.61);
          float rip = (r1 + r2) * uRain;

          // Reflected distant warm city bokeh streaks on wet concrete
          float bokeh = exp(-abs(vUv.x - 0.35) * 6.0) + exp(-abs(vUv.x - 0.68) * 7.0);
          vec3 col = mix(vec3(0.05, 0.06, 0.08), uSkyCol * 0.55, vUv.y);
          col += uAccent * bokeh * 0.22 * (0.4 + 0.6 * vUv.y);
          col += mix(uSkyCol, uAccent, 0.45) * rip * 0.65;
          gl_FragColor = vec4(col, 0.96);
        }
      `,
      transparent: true
    });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, -1.78, -6.0);
    group.add(roof);

    // Distant City Skyline Towers with warm glowing window lights
    const bldgCount = 34;
    const bldgGeo = new THREE.BoxGeometry(1.0, 1.0, 1.0);
    const bldgMat = new THREE.ShaderMaterial({
      uniforms: {
        uWindowCol: { value: new THREE.Color(0xFFB347) },
        uBodyCol: { value: new THREE.Color(0x0B0F17) }
      },
      vertexShader: `
        precision mediump float;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uWindowCol;
        uniform vec3 uBodyCol;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec2 g = floor(vUv * vec2(6.0, 16.0));
          vec2 f = fract(vUv * vec2(6.0, 16.0));
          float lit = step(0.62, hash(g)) * step(0.22, f.x) * step(f.x, 0.78) * step(0.28, f.y) * step(f.y, 0.76);
          vec3 col = mix(uBodyCol, uWindowCol, lit * 0.85);
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const skyline = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgCount);
    for (let i = 0; i < bldgCount; i++) {
      const x = -11.0 + (i / (bldgCount - 1)) * 22.0 + (Math.random() - 0.5) * 0.4;
      const h = 2.2 + Math.random() * 4.5;
      const w = 0.65 + Math.random() * 0.85;
      const z = -12.5 - Math.random() * 6.0;
      dummy.position.set(x, -1.8 + h * 0.5, z);
      dummy.scale.set(w, h, 0.8);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      skyline.setMatrixAt(i, dummy.matrix);
    }
    skyline.instanceMatrix.needsUpdate = true;
    group.add(skyline);

    return {
      group,
      update(ctx) {
        const { dt, simTime, solar, energy, rain, skyMat, weather, birds, sceneFog } = ctx;
        const activeRain = Math.max(0.45, rain);

        const zDay = new THREE.Color(0x2B3D52);
        const zTw = new THREE.Color(0x281D2B);
        const zNight = new THREE.Color(0x070B14);
        const hDay = new THREE.Color(0x9BAAB8);
        const hTw = new THREE.Color(0xE0845E);
        const hNight = new THREE.Color(0x182334);

        skyMat.uniforms.uZenithCol.value.copy(zNight).lerp(zDay, solar.dayFactor).lerp(zTw, solar.twilightFactor * 0.7);
        skyMat.uniforms.uHorizonCol.value.copy(hNight).lerp(hDay, solar.dayFactor).lerp(hTw, solar.twilightFactor * 0.85);
        skyMat.uniforms.uCloudLight.value.setHex(0xFFD5A8).lerp(new THREE.Color(0x526A85), solar.nightFactor * 0.7);
        skyMat.uniforms.uCloudShadow.value.setHex(0x161E2B);
        skyMat.uniforms.uCloudCover.value = 0.62;
        skyMat.uniforms.uRain.value = activeRain;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.18;
        skyMat.uniforms.uUnderGlow.value = 0.25;
        skyMat.uniforms.uUnderGlowCol.value.setHex(0xE89B48);
        skyMat.uniforms.uLightning.value = 0.0;

        sceneFog.color.copy(skyMat.uniforms.uHorizonCol.value);
        sceneFog.density = 0.045;

        roofMat.uniforms.uTime.value = simTime;
        roofMat.uniforms.uRain.value = activeRain;
        roofMat.uniforms.uSkyCol.value.copy(skyMat.uniforms.uHorizonCol.value);

        weather.mat.uniforms.uMode.value = 1.0;
        weather.mat.uniforms.uIntensity.value = 0.75 + energy * 0.45;
        weather.mat.uniforms.uWind.value = 0.45;
        weather.mat.uniforms.uColor.value.setHex(0xBFD8E8);
        birds.update(dt, simTime, false, 0xffffff, 0);
      }
    };
  };

  // =========================================================================
  // 6. 70s ANALOG LISTENING ROOM (Warm Walnut, Pulsing Hi-Fi Woofers, Tube Glow)
  // =========================================================================
  window.KuntWorlds.lounge = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // Twin Vintage Studio Monitor Woofer Rings flanking the lower corners
    const wooferMat = new THREE.MeshBasicMaterial({
      color: 0xD9963B,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending
    });
    const innerConeMat = new THREE.MeshBasicMaterial({
      color: 0x261B12,
      transparent: true,
      opacity: 0.85
    });

    const woofers = [];
    [-1.45, 1.45].forEach((xPos) => {
      const wGroup = new THREE.Group();
      wGroup.position.set(xPos, -1.15, -1.4);
      const outer = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.025, 10, 48), wooferMat);
      const mid = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.015, 8, 40), wooferMat);
      const cone = new THREE.Mesh(new THREE.CircleGeometry(0.66, 36), innerConeMat);
      const cap = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.016, 8, 28), wooferMat);
      wGroup.add(cone, outer, mid, cap);
      group.add(wGroup);
      woofers.push({ group: wGroup, mid, cap });
    });

    // Warm Vacuum Tube Filament Glow Row at bottom
    const tubeGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.24, 12);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: 0xFF9F2E,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending
    });
    const tubes = [];
    for (let i = -2; i <= 2; i++) {
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      tube.position.set(i * 0.38, -2.05, -0.8);
      group.add(tube);
      tubes.push(tube);
    }

    return {
      group,
      update(ctx) {
        const { dt, simTime, solar, energy, skyMat, weather, birds, sceneFog } = ctx;

        skyMat.uniforms.uZenithCol.value.setHex(0x140D08);
        skyMat.uniforms.uHorizonCol.value.setHex(0x362113).lerp(new THREE.Color(0x52311A), solar.dayFactor * 0.4);
        skyMat.uniforms.uCloudLight.value.setHex(0xFFBC63);
        skyMat.uniforms.uCloudShadow.value.setHex(0x1E130B);
        skyMat.uniforms.uCloudCover.value = 0.52;
        skyMat.uniforms.uRain.value = 0.0;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.30;
        skyMat.uniforms.uUnderGlow.value = 0.42;
        skyMat.uniforms.uUnderGlowCol.value.setHex(0xE88B2E);
        skyMat.uniforms.uLightning.value = 0.0;

        sceneFog.color.setHex(0x1A100A);
        sceneFog.density = 0.04;

        // Gentle bass woofer excursion
        const beat = Math.pow(0.5 + 0.5 * Math.sin(simTime * (3.2 + energy * 3.8)), 2.5) * energy;
        woofers.forEach((w) => {
          w.mid.scale.setScalar(1.0 + beat * 0.09);
          w.cap.scale.setScalar(1.0 + beat * 0.16);
          w.cap.position.z = beat * 0.08;
        });
        tubeMat.opacity = 0.35 + 0.25 * Math.sin(simTime * 2.0) + beat * 0.25;

        // Curling warm amber incense dust motes
        weather.mat.uniforms.uMode.value = 0.0;
        weather.mat.uniforms.uIntensity.value = 0.55 + energy * 0.35;
        weather.mat.uniforms.uColor.value.setHex(0xFCD282);
        birds.update(dt, simTime, false, 0xffffff, 0);
      }
    };
  };

  // =========================================================================
  // 7. HEAVEN (Sea of Golden Celestial Clouds, Cathedral God-Rays, White Doves)
  // =========================================================================
  window.KuntWorlds.heaven = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // Sea of luminous drifting 3D cumulus cloud puffs below
    const puffCount = 72;
    const puffGeo = new THREE.IcosahedronGeometry(0.95, 2);
    const puffMat = new THREE.MeshBasicMaterial({
      color: 0xFFF5E0,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const puffs = new THREE.InstancedMesh(puffGeo, puffMat, puffCount);
    group.add(puffs);

    const puffList = [];
    for (let i = 0; i < puffCount; i++) {
      puffList.push({
        x: (Math.random() - 0.5) * 14.0,
        y: -2.2 + Math.random() * 1.1,
        z: -Math.random() * 22.0 + 2.0,
        sx: 1.1 + Math.random() * 1.8,
        sy: 0.55 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2
      });
    }

    // Subtle radiant golden celestial rings high in the sky
    const haloGeo = new THREE.TorusGeometry(1.55, 0.015, 8, 64);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xFFE6A3,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const haloA = new THREE.Mesh(haloGeo, haloMat);
    haloA.position.set(0, 1.75, -2.5);
    const haloB = new THREE.Mesh(haloGeo, haloMat);
    haloB.position.set(0, 1.75, -2.5);
    haloB.scale.setScalar(1.24);
    group.add(haloA, haloB);

    return {
      group,
      update(ctx) {
        const { dt, simTime, solar, energy, skyMat, weather, birds, sceneFog } = ctx;
        const speed = 1.0 + energy * 1.2;

        // Luminous warm ivory, gold & soft celestial sapphire palette
        const zDay = new THREE.Color(0x4E7BA3);
        const zNight = new THREE.Color(0x1E2942);
        const hDay = new THREE.Color(0xF8E3B8);
        const hNight = new THREE.Color(0x8C7352);

        skyMat.uniforms.uZenithCol.value.copy(zNight).lerp(zDay, 0.45 + solar.dayFactor * 0.55);
        skyMat.uniforms.uHorizonCol.value.copy(hNight).lerp(hDay, 0.45 + solar.dayFactor * 0.55);
        skyMat.uniforms.uCloudLight.value.setHex(0xFFF9EA);
        skyMat.uniforms.uCloudShadow.value.setHex(0xC9B28B).lerp(new THREE.Color(0x4E5C75), solar.nightFactor * 0.5);
        skyMat.uniforms.uCloudCover.value = 0.58;
        skyMat.uniforms.uRain.value = 0.0;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.85;
        skyMat.uniforms.uUnderGlow.value = 0.18;
        skyMat.uniforms.uUnderGlowCol.value.setHex(0xFFE5A3);
        skyMat.uniforms.uLightning.value = 0.0;

        sceneFog.color.copy(skyMat.uniforms.uHorizonCol.value);
        sceneFog.density = 0.036;

        haloA.rotation.z = simTime * 0.18;
        haloA.rotation.x = Math.sin(simTime * 0.25) * 0.22;
        haloB.rotation.z = -simTime * 0.14;
        haloB.rotation.y = Math.cos(simTime * 0.2) * 0.25;

        // Floating golden light motes + soaring white doves
        weather.mat.uniforms.uMode.value = 0.0;
        weather.mat.uniforms.uIntensity.value = 0.72 + energy * 0.3;
        weather.mat.uniforms.uColor.value.setHex(0xFFF3C4);
        birds.update(dt, simTime, true, 0xFFFDF7, 0.85);

        for (let i = 0; i < puffCount; i++) {
          const p = puffList[i];
          p.z += dt * speed;
          if (p.z > 3.5) p.z -= 23.0;
          dummy.position.set(p.x, p.y + Math.sin(simTime * 0.6 + p.phase) * 0.12, p.z);
          dummy.scale.set(p.sx, p.sy, p.sx);
          dummy.rotation.set(0, p.phase, 0);
          dummy.updateMatrix();
          puffs.setMatrixAt(i, dummy.matrix);
        }
        puffs.instanceMatrix.needsUpdate = true;
      }
    };
  };

  // =========================================================================
  // 8. HELL (Volcanic Basalt Spires, Cracked Molten Magma Caldera, Ember Storm)
  // =========================================================================
  window.KuntWorlds.hell = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // Animated Cracked Molten Magma Caldera Floor
    const lavaGeo = new THREE.PlaneGeometry(28, 34, 24, 24);
    lavaGeo.rotateX(-Math.PI * 0.5);
    const lavaMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.7 }
      },
      vertexShader: `
        precision mediump float;
        uniform float uTime;
        varying vec2 vWorld;
        varying float vDepth;
        void main() {
          vec3 p = position;
          float zScroll = p.z - uTime;
          p.y += sin(p.x * 0.6 + zScroll * 0.4) * 0.18;
          vWorld = vec2(p.x, zScroll);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDepth = clamp(-mv.z / 26.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uTime;
        uniform float uEnergy;
        varying vec2 vWorld;
        varying float vDepth;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y);
        }

        void main() {
          float n1 = noise(vWorld * 0.85);
          float n2 = noise(vWorld * 2.1 + vec2(uTime * 0.2, -uTime * 0.15));
          float vein = smoothstep(0.46, 0.64, abs(n1 - n2) * 1.9);
          vec3 crust = vec3(0.07, 0.03, 0.03);
          vec3 magma = mix(vec3(0.95, 0.18, 0.04), vec3(1.0, 0.68, 0.14), smoothstep(0.55, 0.88, vein));
          vec3 col = mix(crust, magma * (0.8 + uEnergy * 0.65), vein);
          col = mix(col, vec3(0.28, 0.05, 0.03), smoothstep(0.35, 0.95, vDepth));
          gl_FragColor = vec4(col, 0.98);
        }
      `,
      transparent: true
    });
    const caldera = new THREE.Mesh(lavaGeo, lavaMat);
    caldera.position.set(0, -1.85, -8.5);
    group.add(caldera);

    // Jagged Obsidian Volcanic Spires
    const spireCount = 46;
    const spireGeo = new THREE.ConeGeometry(0.55, 2.8, 5);
    const spireMat = new THREE.MeshBasicMaterial({ color: 0x0C0505, fog: true });
    const spires = new THREE.InstancedMesh(spireGeo, spireMat, spireCount);
    group.add(spires);

    const spireList = [];
    for (let i = 0; i < spireCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      spireList.push({
        x: side * (1.25 + Math.pow(Math.random(), 1.2) * 7.5),
        z: -Math.random() * 26.0 + 3.0,
        s: 0.75 + Math.random() * 1.65,
        rot: Math.random() * Math.PI,
        tilt: (Math.random() - 0.5) * 0.25
      });
    }

    let glide = 0;
    return {
      group,
      update(ctx) {
        const { dt, simTime, energy, skyMat, weather, birds, sceneFog } = ctx;
        const speed = 1.6 + energy * 2.1;
        glide += dt * speed;

        skyMat.uniforms.uZenithCol.value.setHex(0x0B0304);
        skyMat.uniforms.uHorizonCol.value.setHex(0x4A1008);
        skyMat.uniforms.uCloudLight.value.setHex(0xFF5A1F);
        skyMat.uniforms.uCloudShadow.value.setHex(0x160707);
        skyMat.uniforms.uCloudCover.value = 0.68;
        skyMat.uniforms.uRain.value = 0.0;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.25;
        skyMat.uniforms.uUnderGlow.value = 0.92;
        skyMat.uniforms.uUnderGlowCol.value.setHex(0xFF3D00);
        skyMat.uniforms.uLightning.value = 0.0;

        sceneFog.color.setHex(0x360C07);
        sceneFog.density = 0.055;
        lavaMat.uniforms.uTime.value = glide;
        lavaMat.uniforms.uEnergy.value = energy;

        // Fierce rising glowing ember storm
        weather.mat.uniforms.uMode.value = 3.0;
        weather.mat.uniforms.uIntensity.value = 0.85 + energy * 0.5;
        weather.mat.uniforms.uColor.value.setHex(0xFF6B1A);
        birds.update(dt, simTime, false, 0xffffff, 0);

        for (let i = 0; i < spireCount; i++) {
          const s = spireList[i];
          s.z += dt * speed;
          if (s.z > 4.0) s.z -= 26.0;
          dummy.position.set(s.x, -1.6 + s.s * 0.8, s.z);
          dummy.scale.set(s.s * 0.85, s.s * 1.25, s.s * 0.85);
          dummy.rotation.set(s.tilt, s.rot, s.tilt);
          dummy.updateMatrix();
          spires.setMatrixAt(i, dummy.matrix);
        }
        spires.instanceMatrix.needsUpdate = true;
      }
    };
  };
})();
