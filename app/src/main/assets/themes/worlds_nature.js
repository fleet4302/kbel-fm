// 4 Hyper-Detailed Nature Worlds: PNW Forest (Overhauled), Desert Highway, Pacific Coast, Alpine Aurora
window.KuntWorlds = window.KuntWorlds || {};

(function () {
  const dummy = new THREE.Object3D();

  // =========================================================================
  // 1. PNW FOREST (OVERHAULED: 4-tier swaying Douglas firs, Cascade ridges,
  //    wet mossy valley, day birds, night fireflies, radio-reactive rain)
  // =========================================================================
  window.KuntWorlds.forest = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // Distant layered Cascade mountain silhouette ring
    const mtnGeo = new THREE.PlaneGeometry(34, 6.5, 48, 2);
    const mtnPos = mtnGeo.attributes.position;
    for (let i = 0; i < mtnPos.count; i++) {
      const x = mtnPos.getX(i);
      const y = mtnPos.getY(i);
      if (y > 0) {
        const ridge = Math.sin(x * 0.28 + 0.5) * 1.45 + Math.cos(x * 0.62 - 0.8) * 0.72 + Math.sin(x * 1.4) * 0.35;
        mtnPos.setY(i, y + ridge);
      }
    }
    mtnGeo.computeVertexNormals();
    const mtnMat = new THREE.MeshBasicMaterial({ color: 0x16241D, fog: true });
    const mountains = new THREE.Mesh(mtnGeo, mtnMat);
    mountains.position.set(0, -0.35, -20.0);
    group.add(mountains);

    // Rolling mossy forest floor with rain wetness specular response
    const floorGeo = new THREE.PlaneGeometry(28, 38, 30, 38);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uWetness: { value: 0 },
        uBaseCol: { value: new THREE.Color(0x0D1A12) },
        uFogCol: { value: new THREE.Color(0x1D2B22) }
      },
      vertexShader: `
        precision mediump float;
        uniform float uTime;
        varying float vDepth;
        varying float vHill;
        void main() {
          vec3 p = position;
          float zW = p.z - uTime;
          float valley = smoothstep(0.6, 5.2, abs(p.x));
          float h = (sin(p.x * 0.38 + zW * 0.18) * 0.65 + cos(zW * 0.14 - p.x * 0.25) * 0.45) * valley;
          p.y += h;
          vHill = clamp(h * 0.55 + 0.5, 0.0, 1.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDepth = clamp(-mv.z / 27.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uWetness;
        uniform vec3 uBaseCol;
        uniform vec3 uFogCol;
        varying float vDepth;
        varying float vHill;
        void main() {
          vec3 moss = mix(uBaseCol * 0.72, uBaseCol * 1.45, vHill);
          // Subtle wet sheen when raining
          moss += uFogCol * uWetness * 0.22 * (1.0 - vDepth);
          vec3 col = mix(moss, uFogCol, smoothstep(0.18, 0.92, vDepth));
          gl_FragColor = vec4(col, 0.98);
        }
      `,
      transparent: true
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -1.95, -9.0);
    group.add(floor);

    // 135 4-Tier Sculpted Douglas Firs (trunks + 3 detailed layered bough tiers = authentic PNW conifer silhouette)
    const treeCount = 135;
    const trunkGeo = new THREE.CylinderGeometry(0.05, 0.09, 0.75, 5);
    const tier1Geo = new THREE.ConeGeometry(0.52, 0.85, 7);
    const tier2Geo = new THREE.ConeGeometry(0.40, 0.82, 7);
    const tier3Geo = new THREE.ConeGeometry(0.25, 0.80, 7);

    const trunkMat = new THREE.MeshBasicMaterial({ color: 0x1A130D, fog: true });
    const leafMat1 = new THREE.MeshBasicMaterial({ color: 0x0B1911, fog: true });
    const leafMat2 = new THREE.MeshBasicMaterial({ color: 0x0E2216, fog: true });
    const leafMat3 = new THREE.MeshBasicMaterial({ color: 0x132B1C, fog: true });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const t1 = new THREE.InstancedMesh(tier1Geo, leafMat1, treeCount);
    const t2 = new THREE.InstancedMesh(tier2Geo, leafMat2, treeCount);
    const t3 = new THREE.InstancedMesh(tier3Geo, leafMat3, treeCount);
    group.add(trunks, t1, t2, t3);

    const trees = [];
    for (let i = 0; i < treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (0.95 + Math.pow(Math.random(), 1.32) * 8.4);
      const z = -Math.random() * 28.0 + 3.2;
      const scale = 0.78 + Math.random() * 1.48;
      const rot = Math.random() * Math.PI * 2;
      const swayPhase = Math.random() * Math.PI * 2;
      trees.push({ x, z, scale, rot, swayPhase });
    }

    let glide = 0;
    return {
      group,
      update(ctx) {
        const { dt, simTime, solar, energy, rain, skyMat, weather, birds, sceneFog } = ctx;
        const speed = 1.2 + energy * 1.65;
        glide += dt * speed;

        // Shared physically-motivated day/twilight/night sky palette
        const zDay = new THREE.Color(0x1B3B5A);
        const zTw = new THREE.Color(0x1A2232);
        const zNight = new THREE.Color(0x060B0F);
        const hDay = new THREE.Color(0x88B4B0);
        const hTw = new THREE.Color(0xE08A42);
        const hNight = new THREE.Color(0x13221C);

        skyMat.uniforms.uZenithCol.value.copy(zNight).lerp(zDay, solar.dayFactor).lerp(zTw, solar.twilightFactor * 0.6);
        skyMat.uniforms.uHorizonCol.value.copy(hNight).lerp(hDay, solar.dayFactor).lerp(hTw, solar.twilightFactor * 0.85);
        skyMat.uniforms.uCloudLight.value.setHex(0xFFF3DE).lerp(new THREE.Color(0xFFAF60), solar.twilightFactor).lerp(new THREE.Color(0x526C78), solar.nightFactor * 0.8);
        skyMat.uniforms.uCloudShadow.value.setHex(0x2B3D38).lerp(new THREE.Color(0x0C1311), solar.nightFactor * 0.85);
        skyMat.uniforms.uCloudCover.value = 0.42 + energy * 0.25;
        skyMat.uniforms.uRain.value = rain;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = (0.35 + solar.twilightFactor * 0.35) * (1.0 - solar.nightFactor * 0.7);
        skyMat.uniforms.uUnderGlow.value = 0.0;
        skyMat.uniforms.uLightning.value = 0.0;

        // Sync terrain, mountains & fog with exact sky horizon
        sceneFog.color.copy(skyMat.uniforms.uHorizonCol.value).lerp(skyMat.uniforms.uZenithCol.value, 0.35);
        sceneFog.density = 0.052 + rain * 0.025;
        floorMat.uniforms.uTime.value = glide;
        floorMat.uniforms.uWetness.value = rain;
        floorMat.uniforms.uFogCol.value.copy(sceneFog.color);

        const foliageScale = 0.45 + solar.dayFactor * 0.75;
        leafMat1.color.setRGB(0.05 * foliageScale, 0.13 * foliageScale, 0.08 * foliageScale);
        leafMat2.color.setRGB(0.07 * foliageScale, 0.17 * foliageScale, 0.10 * foliageScale);
        leafMat3.color.setRGB(0.09 * foliageScale, 0.22 * foliageScale, 0.12 * foliageScale);
        mtnMat.color.copy(sceneFog.color).multiplyScalar(0.62);

        // Weather particles: rain when music/stormy, golden fireflies at night!
        if (rain > 0.22) {
          weather.mat.uniforms.uMode.value = 1.0;
          weather.mat.uniforms.uIntensity.value = rain * 1.15;
          weather.mat.uniforms.uWind.value = 0.45 + energy * 0.5;
          weather.mat.uniforms.uColor.value.setHex(0xCBE3E0);
        } else {
          weather.mat.uniforms.uMode.value = 0.0;
          weather.mat.uniforms.uIntensity.value = 0.25 + solar.nightFactor * 0.85;
          weather.mat.uniforms.uColor.value.setHex(0xFCD37D);
        }

        // Gliding birds during daytime & twilight
        birds.update(dt, simTime, solar.dayFactor > 0.12 && rain < 0.55, 0x162019, (solar.dayFactor + solar.twilightFactor * 0.6) * 0.72);

        // Animate 4-tier swaying Douglas firs
        const windAmp = 0.028 + energy * 0.045 + rain * 0.04;
        for (let i = 0; i < treeCount; i++) {
          const t = trees[i];
          t.z += dt * speed;
          if (t.z > 4.2) t.z -= 28.0;
          const sway = Math.sin(simTime * (1.4 + energy) + t.swayPhase) * windAmp;
          const y0 = -1.82;

          dummy.position.set(t.x, y0 + 0.35 * t.scale, t.z);
          dummy.scale.setScalar(t.scale);
          dummy.rotation.set(0, t.rot, sway * 0.3);
          dummy.updateMatrix();
          trunks.setMatrixAt(i, dummy.matrix);

          dummy.position.set(t.x + sway * 0.15, y0 + 0.72 * t.scale, t.z);
          dummy.rotation.set(0, t.rot, sway * 0.65);
          dummy.updateMatrix();
          t1.setMatrixAt(i, dummy.matrix);

          dummy.position.set(t.x + sway * 0.32, y0 + 1.24 * t.scale, t.z);
          dummy.rotation.set(0, t.rot + 0.4, sway * 1.0);
          dummy.updateMatrix();
          t2.setMatrixAt(i, dummy.matrix);

          dummy.position.set(t.x + sway * 0.52, y0 + 1.72 * t.scale, t.z);
          dummy.rotation.set(0, t.rot + 0.8, sway * 1.35);
          dummy.updateMatrix();
          t3.setMatrixAt(i, dummy.matrix);
        }
        trunks.instanceMatrix.needsUpdate = true;
        t1.instanceMatrix.needsUpdate = true;
        t2.instanceMatrix.needsUpdate = true;
        t3.instanceMatrix.needsUpdate = true;
      }
    };
  };

  // =========================================================================
  // 2. DESERT HIGHWAY (70s Southwest Mesas, Saguaros, Milky Way, Heat Lightning)
  // =========================================================================
  window.KuntWorlds.desert = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // Desert sand dunes & terracotta floor
    const floorGeo = new THREE.PlaneGeometry(30, 38, 28, 32);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = new THREE.MeshBasicMaterial({ color: 0x3D2216, fog: true });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -1.9, -9.0);
    group.add(floor);

    // Flat-topped Southwestern red-rock mesas (InstancedMesh)
    const mesaCount = 26;
    const mesaGeo = new THREE.CylinderGeometry(0.9, 1.85, 1.7, 7);
    const mesaMat = new THREE.MeshBasicMaterial({ color: 0x4A2518, fog: true });
    const mesas = new THREE.InstancedMesh(mesaGeo, mesaMat, mesaCount);
    group.add(mesas);

    const mesaList = [];
    for (let i = 0; i < mesaCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      mesaList.push({
        x: side * (2.6 + Math.random() * 8.5),
        z: -Math.random() * 28.0 + 2.0,
        sx: 1.0 + Math.random() * 1.6,
        sy: 0.7 + Math.random() * 1.3,
        rot: Math.random() * Math.PI
      });
    }

    // Saguaro cactus silhouettes along the highway shoulders
    const cacCount = 56;
    const cacGeo = new THREE.CylinderGeometry(0.06, 0.08, 1.1, 6);
    const cacMat = new THREE.MeshBasicMaterial({ color: 0x1A2418, fog: true });
    const cacti = new THREE.InstancedMesh(cacGeo, cacMat, cacCount);
    group.add(cacti);

    const cacList = [];
    for (let i = 0; i < cacCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      cacList.push({
        x: side * (1.1 + Math.random() * 5.0),
        z: -Math.random() * 26.0 + 3.0,
        s: 0.65 + Math.random() * 0.9
      });
    }

    let lightningTimer = 0;
    let lightningFlash = 0;
    return {
      group,
      update(ctx) {
        const { dt, simTime, solar, energy, skyMat, weather, birds, sceneFog } = ctx;
        const speed = 1.8 + energy * 2.2;

        const zDay = new THREE.Color(0x285680);
        const zTw = new THREE.Color(0x3B1D2A);
        const zNight = new THREE.Color(0x080710);
        const hDay = new THREE.Color(0xE8B476);
        const hTw = new THREE.Color(0xE86332);
        const hNight = new THREE.Color(0x1E151B);

        skyMat.uniforms.uZenithCol.value.copy(zNight).lerp(zDay, solar.dayFactor).lerp(zTw, solar.twilightFactor * 0.7);
        skyMat.uniforms.uHorizonCol.value.copy(hNight).lerp(hDay, solar.dayFactor).lerp(hTw, solar.twilightFactor * 0.9);
        skyMat.uniforms.uCloudLight.value.setHex(0xFFE4B5).lerp(new THREE.Color(0xFF7B47), solar.twilightFactor).lerp(new THREE.Color(0x473D54), solar.nightFactor * 0.8);
        skyMat.uniforms.uCloudShadow.value.setHex(0x4A2B24).lerp(new THREE.Color(0x140E16), solar.nightFactor * 0.85);
        skyMat.uniforms.uCloudCover.value = 0.22 + energy * 0.28;
        skyMat.uniforms.uRain.value = 0.0;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.42 * (1.0 - solar.nightFactor * 0.8);
        skyMat.uniforms.uUnderGlow.value = solar.twilightFactor * 0.35;
        skyMat.uniforms.uUnderGlowCol.value.setHex(0xE85D2A);

        // Distant heat lightning during Music mode
        lightningTimer -= dt;
        if (energy > 0.75 && lightningTimer <= 0) {
          lightningFlash = 0.85;
          lightningTimer = 3.5 + Math.random() * 5.0;
        }
        lightningFlash = Math.max(0, lightningFlash - dt * 3.8);
        skyMat.uniforms.uLightning.value = lightningFlash;

        sceneFog.color.copy(skyMat.uniforms.uHorizonCol.value);
        sceneFog.density = 0.044;
        const lit = 0.25 + solar.dayFactor * 0.85 + solar.twilightFactor * 0.35;
        floorMat.color.setRGB(0.28 * lit, 0.14 * lit, 0.09 * lit);
        mesaMat.color.setRGB(0.36 * lit, 0.16 * lit, 0.10 * lit);
        cacMat.color.setRGB(0.08 * lit, 0.14 * lit, 0.08 * lit);

        weather.mat.uniforms.uMode.value = 0.0;
        weather.mat.uniforms.uIntensity.value = 0.45 + energy * 0.35;
        weather.mat.uniforms.uColor.value.setHex(0xF5B971);
        birds.update(dt, simTime, solar.dayFactor > 0.2, 0x261510, solar.dayFactor * 0.55);

        for (let i = 0; i < mesaCount; i++) {
          const m = mesaList[i];
          m.z += dt * speed * 0.75;
          if (m.z > 4.0) m.z -= 28.0;
          dummy.position.set(m.x, -1.35 + m.sy * 0.35, m.z);
          dummy.scale.set(m.sx, m.sy, m.sx);
          dummy.rotation.set(0, m.rot, 0);
          dummy.updateMatrix();
          mesas.setMatrixAt(i, dummy.matrix);
        }
        mesas.instanceMatrix.needsUpdate = true;

        for (let i = 0; i < cacCount; i++) {
          const c = cacList[i];
          c.z += dt * speed;
          if (c.z > 4.2) c.z -= 26.0;
          dummy.position.set(c.x, -1.45 + c.s * 0.35, c.z);
          dummy.scale.setScalar(c.s);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          cacti.setMatrixAt(i, dummy.matrix);
        }
        cacti.instanceMatrix.needsUpdate = true;
      }
    };
  };

  // =========================================================================
  // 3. PACIFIC COAST (3D Shimmering Fresnel Ocean, Sea Stacks, Lighthouse Beam)
  // =========================================================================
  window.KuntWorlds.coast = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // Animated 3D Ocean Surface with Fresnel sky reflection & sun/moon shimmer path
    const oceanGeo = new THREE.PlaneGeometry(34, 34, 48, 48);
    oceanGeo.rotateX(-Math.PI * 0.5);
    const oceanMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.5 },
        uDeepCol: { value: new THREE.Color(0x061A26) },
        uSkyCol: { value: new THREE.Color(0x7DA8B8) },
        uSunCol: { value: new THREE.Color(0xFFE6B5) }
      },
      vertexShader: `
        precision mediump float;
        uniform float uTime;
        uniform float uEnergy;
        varying float vWave;
        varying vec2 vXZ;
        varying float vDepth;
        void main() {
          vec3 p = position;
          float w1 = sin(p.x * 0.75 + uTime * 1.4) * 0.16;
          float w2 = cos(p.z * 0.95 - uTime * 1.8) * 0.14;
          float w3 = sin((p.x + p.z) * 1.6 + uTime * 2.2) * 0.06;
          float h = (w1 + w2 + w3) * (0.65 + uEnergy * 0.65);
          p.y += h;
          vWave = clamp(h * 2.2 + 0.5, 0.0, 1.0);
          vXZ = p.xz;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDepth = clamp(-mv.z / 28.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uDeepCol;
        uniform vec3 uSkyCol;
        uniform vec3 uSunCol;
        varying float vWave;
        varying vec2 vXZ;
        varying float vDepth;
        void main() {
          // Fresnel grazing reflection + sparkling sun/moon glitter path down center
          float fresnel = pow(vDepth, 0.85) * 0.65 + vWave * 0.25;
          vec3 col = mix(uDeepCol, uSkyCol, clamp(fresnel, 0.0, 0.9));
          float path = exp(-abs(vXZ.x) * 0.55) * pow(vWave, 3.2);
          col += uSunCol * path * 0.95;
          gl_FragColor = vec4(col, 0.96);
        }
      `,
      transparent: true
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.set(0, -1.75, -10.0);
    group.add(ocean);

    // Basalt sea stacks & coastal cliff with sweeping volumetric lighthouse beam
    const stackGeo = new THREE.ConeGeometry(1.1, 2.8, 7);
    const stackMat = new THREE.MeshBasicMaterial({ color: 0x0C1317, fog: true });
    const leftStack = new THREE.Mesh(stackGeo, stackMat);
    leftStack.position.set(-2.3, -1.0, -8.5);
    const rightStack = new THREE.Mesh(stackGeo, stackMat);
    rightStack.position.set(2.8, -1.1, -11.5);
    rightStack.scale.set(1.4, 1.2, 1.2);
    group.add(leftStack, rightStack);

    // Sweeping Volumetric Lighthouse Beam Cone
    const beamGeo = new THREE.ConeGeometry(1.15, 7.5, 16, 1, true);
    beamGeo.rotateZ(Math.PI * 0.5);
    beamGeo.translate(3.75, 0, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xFFF2C2,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const lighthousePivot = new THREE.Group();
    lighthousePivot.position.set(-2.3, 0.35, -8.5);
    lighthousePivot.add(new THREE.Mesh(beamGeo, beamMat));
    group.add(lighthousePivot);

    return {
      group,
      update(ctx) {
        const { dt, simTime, solar, energy, rain, skyMat, weather, birds, sceneFog } = ctx;

        const zDay = new THREE.Color(0x164266);
        const zTw = new THREE.Color(0x1D283B);
        const zNight = new THREE.Color(0x050C14);
        const hDay = new THREE.Color(0x9BC7CE);
        const hTw = new THREE.Color(0xE38B63);
        const hNight = new THREE.Color(0x0E1F2A);

        skyMat.uniforms.uZenithCol.value.copy(zNight).lerp(zDay, solar.dayFactor).lerp(zTw, solar.twilightFactor * 0.65);
        skyMat.uniforms.uHorizonCol.value.copy(hNight).lerp(hDay, solar.dayFactor).lerp(hTw, solar.twilightFactor * 0.85);
        skyMat.uniforms.uCloudLight.value.setHex(0xFFFFFF).lerp(new THREE.Color(0xFFB385), solar.twilightFactor).lerp(new THREE.Color(0x4F7086), solar.nightFactor * 0.8);
        skyMat.uniforms.uCloudShadow.value.setHex(0x233845).lerp(new THREE.Color(0x09131B), solar.nightFactor * 0.85);
        skyMat.uniforms.uCloudCover.value = 0.38 + energy * 0.25;
        skyMat.uniforms.uRain.value = rain;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.32 * (1.0 - solar.nightFactor * 0.75);
        skyMat.uniforms.uUnderGlow.value = 0.0;
        skyMat.uniforms.uLightning.value = 0.0;

        sceneFog.color.copy(skyMat.uniforms.uHorizonCol.value);
        sceneFog.density = 0.048 + rain * 0.02;

        oceanMat.uniforms.uTime.value = simTime;
        oceanMat.uniforms.uEnergy.value = energy;
        oceanMat.uniforms.uSkyCol.value.copy(skyMat.uniforms.uHorizonCol.value);
        oceanMat.uniforms.uSunCol.value.copy(skyMat.uniforms.uCloudLight.value);

        lighthousePivot.rotation.y = simTime * 0.65;
        beamMat.opacity = 0.05 + (1.0 - solar.dayFactor) * 0.22;

        weather.mat.uniforms.uMode.value = rain > 0.25 ? 1.0 : 0.0;
        weather.mat.uniforms.uIntensity.value = rain > 0.25 ? rain * 1.1 : 0.30;
        weather.mat.uniforms.uWind.value = 0.65;
        weather.mat.uniforms.uColor.value.setHex(rain > 0.25 ? 0xD2E8F0 : 0xB8F2E6);

        // Coastal seagulls by day
        birds.update(dt, simTime, solar.dayFactor > 0.15, 0xF5F5F5, solar.dayFactor * 0.8);
      }
    };
  };

  // =========================================================================
  // 4. ALPINE AURORA (Snow-Capped Peaks, Camera-Wrapped Snow, Northern Lights)
  // =========================================================================
  window.KuntWorlds.aurora = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // Jagged snow-capped alpine mountain range
    const peakCount = 24;
    const peakGeo = new THREE.ConeGeometry(1.75, 3.6, 5);
    const peakMat = new THREE.MeshBasicMaterial({ color: 0x16242E, fog: true });
    const capGeo = new THREE.ConeGeometry(0.75, 1.4, 5);
    const capMat = new THREE.MeshBasicMaterial({ color: 0xC8DCE8, fog: true });

    const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
    const caps = new THREE.InstancedMesh(capGeo, capMat, peakCount);
    group.add(peaks, caps);

    const peakList = [];
    for (let i = 0; i < peakCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      peakList.push({
        x: side * (1.8 + Math.random() * 8.5),
        z: -Math.random() * 26.0 - 2.0,
        s: 0.85 + Math.random() * 1.45,
        rot: Math.random() * Math.PI
      });
    }

    const snowFloorGeo = new THREE.PlaneGeometry(30, 34, 16, 16);
    snowFloorGeo.rotateX(-Math.PI * 0.5);
    const snowFloorMat = new THREE.MeshBasicMaterial({ color: 0x1D2E3A, fog: true });
    const snowFloor = new THREE.Mesh(snowFloorGeo, snowFloorMat);
    snowFloor.position.set(0, -1.95, -9.0);
    group.add(snowFloor);

    return {
      group,
      update(ctx) {
        const { dt, simTime, solar, energy, skyMat, weather, birds, sceneFog } = ctx;
        const speed = 0.85 + energy * 1.1;

        const zDay = new THREE.Color(0x1C3B57);
        const zNight = new THREE.Color(0x040B12);
        const hDay = new THREE.Color(0x9DC2D6);
        const hNight = new THREE.Color(0x0D2426);

        skyMat.uniforms.uZenithCol.value.copy(zNight).lerp(zDay, solar.dayFactor * 0.7);
        skyMat.uniforms.uHorizonCol.value.copy(hNight).lerp(hDay, solar.dayFactor * 0.75);
        skyMat.uniforms.uCloudLight.value.setHex(0xDDF2FA).lerp(new THREE.Color(0x52C99A), solar.nightFactor * 0.5);
        skyMat.uniforms.uCloudShadow.value.setHex(0x142630);
        skyMat.uniforms.uCloudCover.value = 0.25 + energy * 0.18;
        skyMat.uniforms.uRain.value = 0.0;
        skyMat.uniforms.uShowAurora.value = 0.55 + solar.nightFactor * 0.75 + energy * 0.35;
        skyMat.uniforms.uShowRays.value = 0.15;
        skyMat.uniforms.uUnderGlow.value = 0.0;
        skyMat.uniforms.uLightning.value = 0.0;

        sceneFog.color.copy(skyMat.uniforms.uHorizonCol.value);
        sceneFog.density = 0.048;

        const snowLit = 0.38 + solar.dayFactor * 0.62;
        capMat.color.setRGB(0.75 * snowLit, 0.88 * snowLit, 0.96 * snowLit);
        snowFloorMat.color.setRGB(0.14 * snowLit, 0.22 * snowLit, 0.28 * snowLit);

        // Gently falling swirling alpine snow
        weather.mat.uniforms.uMode.value = 2.0;
        weather.mat.uniforms.uIntensity.value = 0.65 + energy * 0.45;
        weather.mat.uniforms.uWind.value = 0.35 + energy * 0.5;
        weather.mat.uniforms.uColor.value.setHex(0xEEF8FF);
        birds.update(dt, simTime, false, 0xffffff, 0);

        for (let i = 0; i < peakCount; i++) {
          const p = peakList[i];
          p.z += dt * speed;
          if (p.z > 3.5) p.z -= 26.0;
          dummy.position.set(p.x, -1.35 + p.s * 0.55, p.z);
          dummy.scale.setScalar(p.s);
          dummy.rotation.set(0, p.rot, 0);
          dummy.updateMatrix();
          peaks.setMatrixAt(i, dummy.matrix);

          dummy.position.set(p.x, -1.35 + p.s * 1.62, p.z);
          dummy.scale.setScalar(p.s);
          dummy.updateMatrix();
          caps.setMatrixAt(i, dummy.matrix);
        }
        peaks.instanceMatrix.needsUpdate = true;
        caps.instanceMatrix.needsUpdate = true;
      }
    };
  };
})();
