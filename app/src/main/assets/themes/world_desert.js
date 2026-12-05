// THEME #5: DESERT HIGHWAY — Monument Valley Mesas, Saguaros & Open Highway
// Follows threejs-terrain-and-landscapes, threejs-procedural-vegetation, and threejs-atmosphere-aerial-perspective.
window.KuntWorlds = window.KuntWorlds || {};

(function () {
  // Sculpted stepped sandstone mesa / butte with horizontal sedimentary strata & talus apron
  function createMesaGeometry(topR, botR, height, seed) {
    const geo = new THREE.CylinderGeometry(topR, botR, height, 20, 12);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const hFrac = (y + height * 0.5) / height; // 0 = base, 1 = flat mesa cap
      const angle = Math.atan2(z, x);

      // Authentic stepped Monument Valley profile: wide sloping scree base -> vertical sandstone cliff -> flat cap
      let profile = 1.0;
      if (hFrac < 0.38) {
        profile = 1.0 + (0.38 - hFrac) * 1.15; // sloping talus/scree apron
      } else if (hFrac < 0.88) {
        profile = 0.72 + Math.sin(hFrac * 18.0) * 0.03; // sheer stepped sandstone cliff wall
      } else {
        profile = 0.70; // flat mesa caprock
      }

      const crag = 0.82 + 0.22 * Math.sin(angle * 3.0 + seed) + 0.14 * Math.cos(angle * 5.0 - seed * 1.7);
      pos.setXYZ(i, x * profile * crag, y, z * profile * crag * 0.78);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Multi-arm branching Saguaro cactus (ribbed trunk + iconic curved L-shaped side arms)
  function buildSaguaro(mat, height, armConfig) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.135, height, 9), mat);
    trunk.position.y = height * 0.5;
    g.add(trunk);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 9, 7), mat);
    cap.position.y = height;
    g.add(cap);

    armConfig.forEach(({ side, yFrac, len, reach }) => {
      const ay = height * yFrac;
      const horiz = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, reach, 8), mat);
      horiz.rotation.z = Math.PI * 0.5;
      horiz.position.set(side * reach * 0.5, ay, 0);
      g.add(horiz);

      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mat);
      elbow.position.set(side * reach, ay, 0);
      g.add(elbow);

      const vert = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.08, len, 8), mat);
      vert.position.set(side * reach, ay + len * 0.5, 0);
      g.add(vert);

      const armCap = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 6), mat);
      armCap.position.set(side * reach, ay + len, 0);
      g.add(armCap);
    });
    return g;
  }

  window.KuntWorlds.desert = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // 1. Continuous Red-Sand Desert Floor + Two-Lane Southwest Highway stretching to the sunset horizon
    const floorGeo = new THREE.PlaneGeometry(46, 54, 48, 52);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunCol: { value: new THREE.Color(0xFFA968) },
        uSandCol: { value: new THREE.Color(0x6E331E) },
        uSandShadow: { value: new THREE.Color(0x2B130F) },
        uFogCol: { value: new THREE.Color(0x462122) },
        uNight: { value: 0.3 }
      },
      vertexShader: `
        precision mediump float;
        uniform float uTime;
        varying vec2 vWorld;
        varying float vDepth;
        void main() {
          vec3 p = position;
          float zScroll = p.z - uTime;
          // Gentle gentle curve in the desert highway
          float roadCenter = sin(p.z * 0.06) * 0.55;
          float distRoad = abs(p.x - roadCenter);
          float offRoad = smoothstep(1.35, 3.4, distRoad);
          // Windblown desert sand dunes outside the highway corridor
          float dunes = (sin(p.x * 0.34 + zScroll * 0.14) * 0.35 + cos(zScroll * 0.19 - p.x * 0.22) * 0.25) * offRoad;
          p.y += dunes;
          vWorld = vec2(p.x - roadCenter, zScroll);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDepth = clamp(-mv.z / 42.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uSunCol;
        uniform vec3 uSandCol;
        uniform vec3 uSandShadow;
        uniform vec3 uFogCol;
        uniform float uNight;
        varying vec2 vWorld;
        varying float vDepth;

        float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise2(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
                     mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
        }

        void main() {
          float ax = abs(vWorld.x);
          float n1 = noise2(vWorld * 0.65);
          float n2 = noise2(vWorld * 2.4);

          // Red-earth sandstone desert floor with wind ripples
          float ripple = 0.5 + 0.5 * sin(vWorld.y * 2.2 + n1 * 3.5);
          vec3 sand = mix(uSandShadow, uSandCol, 0.45 + 0.35 * n1 + 0.20 * ripple);

          // Weathered two-lane desert asphalt highway
          float isRoad = 1.0 - smoothstep(1.12, 1.24, ax);
          vec3 asphalt = vec3(0.075, 0.072, 0.080) * (0.85 + 0.30 * n2);
          asphalt += uSunCol * 0.09 * (1.0 - uNight * 0.7);

          // Crisp warm yellow dashed center line + white edge shoulder stripes
          float dash = step(0.45, fract(vWorld.y * 0.28));
          float centerLine = (1.0 - smoothstep(0.032, 0.055, ax)) * dash;
          float edgeLine = (1.0 - smoothstep(0.025, 0.048, abs(ax - 1.00)));

          vec3 roadCol = mix(asphalt, vec3(0.95, 0.72, 0.22), centerLine * 0.88);
          roadCol = mix(roadCol, vec3(0.84, 0.80, 0.75), edgeLine * 0.65);

          vec3 col = mix(sand, roadCol, isRoad);
          col = mix(col, uFogCol, smoothstep(0.32, 0.96, vDepth));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -1.95, -20.0);
    group.add(floor);

    // 2. Sculpted Monument Valley Sandstone Mesas with Horizontal Bedding Strata Shader
    const mesaMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(-0.35, 0.35, -0.85).normalize() },
        uSunCol: { value: new THREE.Color(0xFFA864) },
        uSkyFill: { value: new THREE.Color(0x3D2638) },
        uFogCol: { value: new THREE.Color(0x462122) }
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
          vDepth = clamp(-mv.z / 42.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform vec3 uSkyFill;
        uniform vec3 uFogCol;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying float vDepth;
        void main() {
          vec3 n = normalize(vNormal);
          float ndl = max(dot(n, normalize(uSunDir)), 0.0);
          // Sedimentary horizontal sandstone bedding bands
          float band1 = 0.5 + 0.5 * sin(vWorldPos.y * 5.2);
          float band2 = 0.5 + 0.5 * sin(vWorldPos.y * 13.5 + 1.4);
          vec3 redRock = mix(vec3(0.36, 0.14, 0.09), vec3(0.62, 0.28, 0.15), band1 * 0.7 + band2 * 0.3);
          vec3 lit = redRock * (uSkyFill * 0.55 + uSunCol * ndl * 1.15);
          // Warm sunset rim highlight along mesa ridges
          vec3 col = mix(lit, uFogCol, smoothstep(0.36, 0.96, vDepth));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });

    const mesaSpecs = [
      { x: -6.8, y: -0.35, z: -24.5, tr: 1.9, br: 3.1, h: 4.8, s: 1.2 },
      { x: 6.4, y: -0.25, z: -28.0, tr: 2.4, br: 3.8, h: 5.4, s: 2.9 },
      { x: -2.9, y: -0.65, z: -34.0, tr: 1.4, br: 2.4, h: 4.1, s: 4.3 },
      { x: 3.2, y: -0.75, z: -36.5, tr: 1.8, br: 2.9, h: 3.8, s: 5.7 },
      { x: -9.5, y: -0.55, z: -18.5, tr: 1.5, br: 2.5, h: 3.9, s: 0.7 },
      { x: 9.2, y: -0.60, z: -20.0, tr: 1.6, br: 2.6, h: 3.6, s: 3.5 }
    ];
    mesaSpecs.forEach((m) => {
      const mesh = new THREE.Mesh(createMesaGeometry(m.tr, m.br, m.h, m.s), mesaMat);
      mesh.position.set(m.x, m.y, m.z);
      group.add(mesh);
    });

    // 3. Scrolling Branching Saguaro Cacti & Desert Sagebrush flanking the highway
    const cactusMat = new THREE.MeshLambertMaterial({ color: 0x101E0F });
    const scrubMat = new THREE.MeshLambertMaterial({ color: 0x221B11 });

    function smoothstepJS(e0, e1, x) {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    }
    // Exact mirror of the floor vertex shader's dune height so cacti & sagebrush NEVER clip or float!
    function getRoadCenter(wz) {
      return Math.sin((wz + 20.0) * 0.06) * 0.55;
    }
    function getDuneY(wx, wz, scroll) {
      const pz = wz + 20.0;
      const zScroll = pz - scroll;
      const roadCenter = Math.sin(pz * 0.06) * 0.55;
      const distRoad = Math.abs(wx - roadCenter);
      const offRoad = smoothstepJS(1.35, 3.4, distRoad);
      const dunes = (Math.sin(wx * 0.34 + zScroll * 0.14) * 0.35 + Math.cos(zScroll * 0.19 - wx * 0.22) * 0.25) * offRoad;
      return -1.95 + dunes;
    }

    const roadsideItems = [];
    const armTemplates = [
      [{ side: -1, yFrac: 0.45, len: 0.55, reach: 0.28 }, { side: 1, yFrac: 0.58, len: 0.48, reach: 0.26 }],
      [{ side: 1, yFrac: 0.48, len: 0.62, reach: 0.30 }, { side: -1, yFrac: 0.62, len: 0.42, reach: 0.24 }],
      [{ side: -1, yFrac: 0.52, len: 0.52, reach: 0.28 }]
    ];
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const offsetFromRoad = side * (2.35 + ((i * 0.83) % 3.4));
      const z = -2.0 - i * 2.15;
      const x = getRoadCenter(z) + offsetFromRoad;
      const h = 1.15 + (i % 4) * 0.28;
      const cactus = buildSaguaro(cactusMat, h, armTemplates[i % armTemplates.length]);
      cactus.position.set(x, getDuneY(x, z, 0) - 0.06, z);
      cactus.rotation.y = i * 1.1;
      group.add(cactus);
      roadsideItems.push({ obj: cactus, offsetFromRoad, yBias: -0.06 });

      // Small desert sagebrush clump seated cleanly on the exact same sand dune contour
      const bushOff = offsetFromRoad + side * 0.55;
      const bx = getRoadCenter(z + 0.4) + bushOff;
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22 + (i % 3) * 0.06, 0), scrubMat);
      bush.scale.set(1.3, 0.72, 1.1);
      bush.position.set(bx, getDuneY(bx, z + 0.4, 0) + 0.05, z + 0.4);
      group.add(bush);
      roadsideItems.push({ obj: bush, offsetFromRoad: bushOff, yBias: 0.05 });
    }

    const tmpZenith = new THREE.Color();
    const tmpHorizon = new THREE.Color();
    const tmpCloudL = new THREE.Color();
    const tmpCloudS = new THREE.Color();
    let scrollDist = 0;

    return {
      group,
      update({ dt, simTime, solar, energy, rain, skyMat, sceneFog, weather, birds }) {
        const speed = 2.6 + energy * 2.4;
        scrollDist += dt * speed;

        // Blazing Southwest desert day → magenta/terracotta sunset → crystal Milky Way desert night
        tmpZenith.setHex(0x070716)
          .lerp(new THREE.Color(0x1B4B85), solar.dayFactor)
          .lerp(new THREE.Color(0x2A1432), solar.twilightFactor * 0.78);
        tmpHorizon.setHex(0x1A1122)
          .lerp(new THREE.Color(0xE0B482), solar.dayFactor)
          .lerp(new THREE.Color(0xF07B3F), solar.twilightFactor * 0.92);
        tmpCloudL.setHex(0x463B58)
          .lerp(new THREE.Color(0xFFF3DE), solar.dayFactor)
          .lerp(new THREE.Color(0xFFAF66), solar.twilightFactor * 0.88);
        tmpCloudS.setHex(0x100B18)
          .lerp(new THREE.Color(0x765848), solar.dayFactor)
          .lerp(new THREE.Color(0x3B1D2C), solar.twilightFactor * 0.65);

        skyMat.uniforms.uZenithCol.value.copy(tmpZenith);
        skyMat.uniforms.uHorizonCol.value.copy(tmpHorizon);
        skyMat.uniforms.uCloudLight.value.copy(tmpCloudL);
        skyMat.uniforms.uCloudShadow.value.copy(tmpCloudS);
        skyMat.uniforms.uCloudCover.value = 0.24 + rain * 0.35;
        skyMat.uniforms.uRain.value = rain * 0.35;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.36 * solar.twilightFactor;
        skyMat.uniforms.uUnderGlow.value = 0.0;

        // Occasional distant desert heat-lightning shimmer during energetic music breaks
        const flash = rain > 0.35 && Math.sin(simTime * 7.3) > 0.96 ? 0.65 : 0.0;
        skyMat.uniforms.uLightning.value = flash;

        sceneFog.color.copy(tmpHorizon).lerp(tmpZenith, 0.28);
        sceneFog.density = 0.026;

        floorMat.uniforms.uTime.value = scrollDist;
        floorMat.uniforms.uSunCol.value.copy(tmpCloudL);
        floorMat.uniforms.uSandCol.value.setHex(0x3B1A16).lerp(new THREE.Color(0x8C4226), solar.dayFactor * 0.75 + solar.twilightFactor * 0.55);
        floorMat.uniforms.uSandShadow.value.setHex(0x140A0D).lerp(new THREE.Color(0x421D15), solar.dayFactor * 0.65);
        floorMat.uniforms.uFogCol.value.copy(sceneFog.color);
        floorMat.uniforms.uNight.value = solar.nightFactor;

        mesaMat.uniforms.uSunDir.value.set(solar.sunAz * 0.6, Math.max(0.18, solar.sunElev * 0.65 + 0.25), -0.75).normalize();
        mesaMat.uniforms.uSunCol.value.copy(tmpCloudL);
        mesaMat.uniforms.uSkyFill.value.copy(tmpZenith).lerp(tmpHorizon, 0.45);
        mesaMat.uniforms.uFogCol.value.copy(sceneFog.color);

        // Cruise smoothly down the desert highway, seating every cactus & bush on exact dune elevation!
        for (let i = 0; i < roadsideItems.length; i++) {
          const item = roadsideItems[i];
          item.obj.position.z += dt * speed;
          if (item.obj.position.z > 4.2) item.obj.position.z -= 34.4;
          const wz = item.obj.position.z;
          const wx = getRoadCenter(wz) + item.offsetFromRoad;
          item.obj.position.x = wx;
          item.obj.position.y = getDuneY(wx, wz, scrollDist) + item.yBias;
        }

        // Warm drifting golden desert dust motes
        weather.mat.uniforms.uMode.value = 0.0;
        weather.mat.uniforms.uIntensity.value = 0.32 + energy * 0.22;
        weather.mat.uniforms.uWind.value = 0.45;
        weather.mat.uniforms.uColor.value.setHex(0xFFCA82);

        // Soaring desert hawks during day/dusk
        birds.update(dt, simTime, solar.dayFactor > 0.12 || solar.twilightFactor > 0.2, 0x1A100E, 0.75);
      }
    };
  };
})();
