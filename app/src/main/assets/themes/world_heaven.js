// THEME #8: HEAVEN — Golden Cumulus Cloud Sea, Ivory Sanctuary Colonnade & Soaring Doves
// Follows threejs-volumetric-clouds, threejs-procedural-architecture, and threejs-atmosphere-aerial-perspective.
window.KuntWorlds = window.KuntWorlds || {};

(function () {
  // Soft volumetric cumulus puff sprite texture with warm sunlit crown & cool lavender underside
  function createCloudPuffTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 256, 256);

    const puffs = [
      { x: 128, y: 128, r: 92 },
      { x: 84, y: 138, r: 68 },
      { x: 172, y: 136, r: 72 },
      { x: 112, y: 98, r: 64 },
      { x: 152, y: 102, r: 60 }
    ];
    puffs.forEach((p) => {
      const g = ctx.createRadialGradient(p.x, p.y - p.r * 0.22, p.r * 0.1, p.x, p.y, p.r);
      g.addColorStop(0.0, "rgba(255, 251, 240, 0.72)");
      g.addColorStop(0.52, "rgba(246, 232, 218, 0.44)");
      g.addColorStop(0.82, "rgba(196, 188, 214, 0.16)");
      g.addColorStop(1.0, "rgba(180, 176, 206, 0.0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    });
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Classical fluted ivory marble column with stepped plinth & Ionic-style capital
  function buildClassicalColumn(marbleMat, goldMat, height) {
    const g = new THREE.Group();
    // Stepped square plinth base
    const plinth1 = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.16, 0.66), marbleMat);
    plinth1.position.y = 0.08;
    const plinth2 = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.54), marbleMat);
    plinth2.position.y = 0.22;
    g.add(plinth1, plinth2);

    // Tapered fluted shaft
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, height, 14), marbleMat);
    shaft.position.y = 0.28 + height * 0.5;
    g.add(shaft);

    // Subtle gold astragal ring & molded marble capital
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.025, 8, 16), goldMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.28 + height;
    const cap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.19, 0.14, 14), marbleMat);
    cap1.position.y = 0.35 + height;
    const abacus = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.11, 0.62), marbleMat);
    abacus.position.y = 0.46 + height;
    g.add(ring, cap1, abacus);
    return g;
  }

  window.KuntWorlds.heaven = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // 1. Billowing Sculpted 3D Cumulus Cloud Floor Shader (warm sunlit crests + soft periwinkle valleys)
    const seaGeo = new THREE.PlaneGeometry(54, 48, 60, 56);
    seaGeo.rotateX(-Math.PI * 0.5);
    const seaMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCloudTop: { value: new THREE.Color(0xFFF6E2) },
        uCloudMid: { value: new THREE.Color(0xE8D2C6) },
        uCloudShadow: { value: new THREE.Color(0x8E9BB8) },
        uFogCol: { value: new THREE.Color(0xEED8BA) }
      },
      vertexShader: `
        precision mediump float;
        uniform float uTime;
        varying float vCrest;
        varying float vDepth;
        void main() {
          vec3 p = position;
          float zW = p.z - uTime * 0.65;
          float b1 = sin(p.x * 0.28 + zW * 0.24) * cos(p.x * 0.19 - zW * 0.20);
          float b2 = sin(p.x * 0.65 - zW * 0.52) * 0.35;
          float b3 = cos(p.x * 1.25 + zW * 0.95) * 0.14;
          float billow = b1 + b2 + b3;
          p.y += billow * 0.85;
          vCrest = clamp(billow * 0.45 + 0.52, 0.0, 1.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDepth = clamp(-mv.z / 38.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uCloudTop;
        uniform vec3 uCloudMid;
        uniform vec3 uCloudShadow;
        uniform vec3 uFogCol;
        varying float vCrest;
        varying float vDepth;
        void main() {
          vec3 col = mix(uCloudShadow, uCloudMid, smoothstep(0.10, 0.58, vCrest));
          col = mix(col, uCloudTop, smoothstep(0.52, 0.95, vCrest));
          col = mix(col, uFogCol, smoothstep(0.32, 0.96, vDepth));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const cloudSea = new THREE.Mesh(seaGeo, seaMat);
    cloudSea.position.set(0, -1.95, -16.0);
    group.add(cloudSea);

    // 2. Layered Drifting Volumetric Cumulus Cloud Sprites (soft multi-puff depth!)
    const puffTex = createCloudPuffTexture();
    const puffMat = new THREE.SpriteMaterial({
      map: puffTex,
      color: 0xFFF4DE,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    });
    const puffs = [];
    for (let i = 0; i < 24; i++) {
      const sp = new THREE.Sprite(puffMat);
      const x = (Math.sin(i * 2.3) * 0.5) * 14.0;
      const y = -1.65 + (i % 4) * 0.36;
      const z = -4.5 - i * 1.15;
      const s = 4.2 + (i % 5) * 1.1;
      sp.position.set(x, y, z);
      sp.scale.set(s * 1.45, s * 0.72, 1);
      group.add(sp);
      puffs.push({ sp, baseX: x, speed: 0.14 + (i % 3) * 0.06, phase: i * 0.9 });
    }

    // 3. Ethereal Classical Ivory Marble Colonnade & Distant Sanctuary Arch emerging from the clouds
    const marbleMat = new THREE.MeshLambertMaterial({ color: 0xDDD4C8 });
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xD8A84E });

    const leftCol1 = buildClassicalColumn(marbleMat, goldMat, 4.15);
    leftCol1.position.set(-2.95, -2.65, -7.8);
    const leftCol2 = buildClassicalColumn(marbleMat, goldMat, 4.15);
    leftCol2.position.set(-3.45, -2.65, -12.2);

    const rightCol1 = buildClassicalColumn(marbleMat, goldMat, 4.15);
    rightCol1.position.set(2.95, -2.65, -7.8);
    const rightCol2 = buildClassicalColumn(marbleMat, goldMat, 4.15);
    rightCol2.position.set(3.45, -2.65, -12.2);

    // Entablature architrave beams connecting the flanking colonnades
    const beamL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.28, 5.4), marbleMat);
    beamL.position.set(-3.20, 2.08, -10.0);
    beamL.rotation.y = 0.11;
    const beamR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.28, 5.4), marbleMat);
    beamR.position.set(3.20, 2.08, -10.0);
    beamR.rotation.y = -0.11;

    // Soft cumulus cloud puffs hugging the colonnade bases so marble rises organically out of the mist
    [[-2.9, -1.9, -7.2], [2.9, -1.9, -7.2], [-3.3, -1.8, -11.5], [3.3, -1.8, -11.5]].forEach(([cx, cy, cz]) => {
      const basePuff = new THREE.Sprite(puffMat);
      basePuff.position.set(cx, cy, cz);
      basePuff.scale.set(4.4, 2.1, 1);
      group.add(basePuff);
    });

    // Distant celestial marble arch rising softly above the horizon clouds
    const archGroup = new THREE.Group();
    archGroup.position.set(0, -1.9, -22.0);
    const archColL = buildClassicalColumn(marbleMat, goldMat, 4.4);
    archColL.position.set(-2.35, 0, 0);
    const archColR = buildClassicalColumn(marbleMat, goldMat, 4.4);
    archColR.position.set(2.35, 0, 0);
    const archCurve = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.24, 10, 28, Math.PI), marbleMat);
    archCurve.position.set(0, 4.95, 0);
    archGroup.add(archColL, archColR, archCurve);

    group.add(leftCol1, leftCol2, rightCol1, rightCol2, beamL, beamR, archGroup);

    // 4. Soft Slanting Golden Celestial Sunbeams (feather-soft shader ribbons!)
    const rayMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0xFFE8B4) },
        uOpacity: { value: 0.18 }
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
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float across = pow(sin(vUv.x * 3.14159), 2.4);
          float along = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
          float shimmer = 0.78 + 0.22 * sin(uTime * 0.8 + vUv.x * 6.0);
          gl_FragColor = vec4(uColor, across * along * shimmer * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const rays = [
      { x: -1.4, y: 2.8, z: -14.0, rz: -0.24, w: 2.6 },
      { x: 0.4, y: 3.0, z: -16.5, rz: -0.18, w: 3.4 },
      { x: 2.0, y: 2.6, z: -15.0, rz: -0.22, w: 2.4 }
    ];
    rays.forEach((r) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(r.w, 12.0), rayMat);
      m.position.set(r.x, r.y, r.z);
      m.rotation.z = r.rz;
      group.add(m);
    });

    const tmpZenith = new THREE.Color();
    const tmpHorizon = new THREE.Color();

    return {
      group,
      update({ dt, simTime, solar, energy, rain, skyMat, sceneFog, weather, birds }) {
        // Radiant ethereal sky: golden azure day -> rose-pearl dusk -> starlit silver-lavender sanctuary night
        tmpZenith.setHex(0x1B2644)
          .lerp(new THREE.Color(0x4E82B4), solar.dayFactor)
          .lerp(new THREE.Color(0x524572), solar.twilightFactor * 0.65);
        tmpHorizon.setHex(0x5A5876)
          .lerp(new THREE.Color(0xFBE4B8), solar.dayFactor * 0.88 + solar.twilightFactor * 0.55)
          .lerp(new THREE.Color(0xF5BE9E), solar.twilightFactor * 0.6);

        skyMat.uniforms.uZenithCol.value.copy(tmpZenith);
        skyMat.uniforms.uHorizonCol.value.copy(tmpHorizon);
        skyMat.uniforms.uCloudLight.value.setHex(0xB8C2DC).lerp(new THREE.Color(0xFFFDF5), solar.dayFactor * 0.85 + solar.twilightFactor * 0.5);
        skyMat.uniforms.uCloudShadow.value.setHex(0x3D4364).lerp(new THREE.Color(0xB2A8C2), solar.dayFactor * 0.75);
        skyMat.uniforms.uCloudCover.value = 0.56;
        skyMat.uniforms.uRain.value = 0.0;
        skyMat.uniforms.uShowAurora.value = 0.0;
        skyMat.uniforms.uShowRays.value = 0.55 + solar.dayFactor * 0.35;
        skyMat.uniforms.uUnderGlow.value = 0.0;
        skyMat.uniforms.uLightning.value = 0.0;

        sceneFog.color.copy(tmpHorizon).lerp(tmpZenith, 0.18);
        sceneFog.density = 0.025;

        seaMat.uniforms.uTime.value = simTime;
        seaMat.uniforms.uCloudTop.value.copy(skyMat.uniforms.uCloudLight.value);
        seaMat.uniforms.uCloudMid.value.copy(tmpHorizon);
        seaMat.uniforms.uCloudShadow.value.copy(skyMat.uniforms.uCloudShadow.value);
        seaMat.uniforms.uFogCol.value.copy(sceneFog.color);

        puffMat.color.copy(skyMat.uniforms.uCloudLight.value);
        puffs.forEach((p) => {
          p.sp.position.x = p.baseX + Math.sin(simTime * p.speed + p.phase) * 0.85;
        });

        rayMat.uniforms.uTime.value = simTime;
        rayMat.uniforms.uOpacity.value = 0.10 + solar.dayFactor * 0.14 + solar.twilightFactor * 0.10;

        // Shimmering golden light motes drifting softly upward
        weather.mat.uniforms.uMode.value = 0.0;
        weather.mat.uniforms.uIntensity.value = 0.55 + energy * 0.25;
        weather.mat.uniforms.uWind.value = 0.18;
        weather.mat.uniforms.uColor.value.setHex(0xFFF0BE);

        // Pure-white doves soaring serenely across the golden clouds!
        birds.update(dt, simTime, true, 0xFFFDF8, 0.92);
      }
    };
  };
})();
