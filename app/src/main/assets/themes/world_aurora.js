// THEME #6: ALPINE AURORA — Glacial Granite Peaks, Frozen Lake & Volumetric Northern Lights
// Follows threejs-terrain-and-landscapes, threejs-procedural-vfx, and threejs-precipitation-surfaces.
window.KuntWorlds = window.KuntWorlds || {};

(function () {
  const dummy = new THREE.Object3D();

  // Sharp faceted alpine granite massif with slope-driven snow ledges & Aurora bounce
  function createAlpineRange(width, depth, maxH, seed, zPos, yPos) {
    const geo = new THREE.PlaneGeometry(width, depth, 64, 16);
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const env = Math.exp(-Math.pow(z / (depth * 0.30), 2.0));
      // Ridged multifractal-style glacial peaks (sharp pyramidal crests!)
      const r1 = 1.0 - Math.abs(Math.sin(x * 0.17 + seed));
      const r2 = 1.0 - Math.abs(Math.sin(x * 0.39 - z * 0.25 + seed * 1.9));
      const r3 = Math.abs(Math.cos(x * 0.88 + z * 0.55)) * 0.22;
      const peak = (Math.pow(r1, 1.8) * 0.85 + Math.pow(r2, 2.0) * 0.55 + r3) * maxH * env;
      // Carve a dramatic glacial valley notch near center x=0 so Aurora & lake breathe!
      const valley = 0.42 + 0.58 * Math.min(1.0, Math.abs(x) / 7.5);
      pos.setY(i, Math.max(0, peak * valley));
    }
    geo.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.3, 0.5, 0.7).normalize() },
        uSunCol: { value: new THREE.Color(0x9CE8D8) },
        uAuroraCol: { value: new THREE.Color(0x28F2A2) },
        uSkyFill: { value: new THREE.Color(0x0E2236) },
        uFogCol: { value: new THREE.Color(0x081722) },
        uAuroraStrength: { value: 0.85 }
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
          vDepth = clamp(-mv.z / 42.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform vec3 uAuroraCol;
        uniform vec3 uSkyFill;
        uniform vec3 uFogCol;
        uniform float uAuroraStrength;
        varying vec3 vNormal;
        varying float vH;
        varying float vDepth;
        void main() {
          vec3 n = normalize(vNormal);
          float ndl = max(dot(n, normalize(uSunDir)), 0.0);
          float snowMask = smoothstep(0.42, 0.80, n.y) * smoothstep(0.45, 2.4, vH);
          vec3 granite = vec3(0.08, 0.11, 0.15);
          vec3 snow = vec3(0.76, 0.86, 0.94);
          vec3 albedo = mix(granite, snow, snowMask);
          // Upward-facing snow catches shimmering emerald-teal Aurora sky bounce!
          vec3 auroraBounce = uAuroraCol * max(n.y, 0.0) * 0.42 * uAuroraStrength;
          vec3 lit = albedo * (uSkyFill * 0.72 + uSunCol * ndl * 0.85 + auroraBounce);
          gl_FragColor = vec4(mix(lit, uFogCol, smoothstep(0.32, 0.95, vDepth)), 1.0);
        }
      `
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, yPos, zPos);
    return { mesh, mat };
  }

  // Procedural snow-frosted arctic spruce bough texture
  function createArcticBoughTexture() {
    const size = 256;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    const cx = 128, cy = 128;
    for (let b = 0; b < 11; b++) {
      const a = (b / 11) * Math.PI * 2;
      const len = size * (0.34 + (b % 3) * 0.04);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      for (let t = 8; t < len; t += 4.5) {
        const f = t / len;
        const spread = (1.0 - f * 0.68) * 24;
        ctx.strokeStyle = f > 0.55 ? "rgba(180,224,230,0.82)" : "rgba(18,46,42,0.92)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(t, 0);
        ctx.lineTo(t + 6, spread);
        ctx.moveTo(t, 0);
        ctx.lineTo(t + 6, -spread);
        ctx.stroke();
      }
      ctx.restore();
    }
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 86);
    g.addColorStop(0, "rgba(14,38,36,0.96)");
    g.addColorStop(0.65, "rgba(18,48,46,0.78)");
    g.addColorStop(1, "rgba(14,38,36,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 88, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Root-anchored overlapping conifer crown geometry (pivot at y = 0!)
  function createConiferCrownGeometry() {
    const pos = [], norm = [], uv = [], idx = [];
    let vOff = 0;
    const tiers = [
      { y: 0.45, r: 0.88, d: 0.25 }, { y: 0.70, r: 0.80, d: 0.24 },
      { y: 0.95, r: 0.72, d: 0.22 }, { y: 1.20, r: 0.62, d: 0.20 },
      { y: 1.45, r: 0.52, d: 0.18 }, { y: 1.70, r: 0.41, d: 0.15 },
      { y: 1.94, r: 0.30, d: 0.12 }, { y: 2.16, r: 0.19, d: 0.08 },
      { y: 2.36, r: 0.09, d: 0.05 }
    ];
    tiers.forEach((tr, ti) => {
      const segs = 6;
      const cIdx = vOff++;
      pos.push(0, tr.y + tr.d * 0.45, 0);
      norm.push(0, 1, 0);
      uv.push(0.5, 0.5);
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2 + ti * 1.1;
        pos.push(Math.cos(a) * tr.r, tr.y - tr.d, Math.sin(a) * tr.r);
        norm.push(Math.cos(a) * 0.7, 0.65, Math.sin(a) * 0.7);
        uv.push(0.5 + Math.cos(a) * 0.49, 0.5 + Math.sin(a) * 0.49);
      }
      for (let i = 0; i < segs; i++) idx.push(cIdx, cIdx + 1 + i, cIdx + 2 + i);
      vOff += segs + 1;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    return geo;
  }

  // Sculpted 3D curving Aurora Borealis curtain ribbon in the Arctic sky
  function createAuroraCurtain(zPos, yPos, width, height, seed) {
    const geo = new THREE.PlaneGeometry(width, height, 48, 10);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const curveZ = Math.sin(x * 0.24 + seed) * 2.8 + Math.cos(x * 0.11 - seed) * 1.6;
      pos.setZ(i, curveZ);
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.75 },
        uSeed: { value: seed }
      },
      vertexShader: `
        precision mediump float;
        uniform float uTime;
        uniform float uSeed;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.z += sin(p.x * 0.35 + uTime * 0.55 + uSeed) * 0.85;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uTime;
        uniform float uOpacity;
        uniform float uSeed;
        varying vec2 vUv;
        void main() {
          // Vertical geomagnetic curtain streaks (bright emerald bottom edge -> cyan -> soft violet top!)
          float ray1 = 0.5 + 0.5 * sin(vUv.x * 34.0 + uTime * 0.85 + uSeed);
          float ray2 = 0.5 + 0.5 * sin(vUv.x * 68.0 - uTime * 1.25 + uSeed * 2.1);
          float rays = pow(ray1 * 0.65 + ray2 * 0.35, 1.6);

          float bottomEdge = smoothstep(0.0, 0.18, vUv.y);
          float topFade = pow(1.0 - vUv.y, 1.65);
          float sideFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);

          vec3 cBottom = vec3(0.14, 0.98, 0.58);
          vec3 cMid = vec3(0.12, 0.82, 0.88);
          vec3 cTop = vec3(0.56, 0.32, 0.94);
          vec3 col = mix(cBottom, cMid, smoothstep(0.12, 0.55, vUv.y));
          col = mix(col, cTop, smoothstep(0.52, 0.95, vUv.y));

          float alpha = rays * bottomEdge * topFade * sideFade * uOpacity;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, yPos, zPos);
    return { mesh, mat };
  }

  window.KuntWorlds.aurora = function (scene) {
    const group = new THREE.Group();
    scene.add(group);

    // 1. Twin Glacial Granite Mountain Massifs
    const farPeaks = createAlpineRange(56, 15, 7.6, 1.5, -34.0, -2.2);
    const midPeaks = createAlpineRange(44, 12, 5.2, 4.1, -24.0, -2.05);
    group.add(farPeaks.mesh, midPeaks.mesh);

    // 2. Layered 3D Shimmering Volumetric Aurora Curtains
    const curtain1 = createAuroraCurtain(-26.0, 5.2, 34, 7.5, 0.8);
    const curtain2 = createAuroraCurtain(-19.5, 5.8, 28, 6.2, 2.7);
    group.add(curtain1.mesh, curtain2.mesh);

    // 3. Frozen Glacial Alpine Tarn / Lake with Shimmering Aurora Reflection & Snowy Banks
    const lakeGeo = new THREE.PlaneGeometry(36, 40, 42, 42);
    lakeGeo.rotateX(-Math.PI * 0.5);
    const lakeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAuroraStrength: { value: 0.85 },
        uSkyCol: { value: new THREE.Color(0x0A1F2C) },
        uSnowCol: { value: new THREE.Color(0x5A788E) },
        uFogCol: { value: new THREE.Color(0x081722) }
      },
      vertexShader: `
        precision mediump float;
        varying vec2 vWorld;
        varying float vBank;
        varying float vDepth;
        void main() {
          vec3 p = position;
          float shore = abs(p.x + sin(p.z * 0.22) * 0.7);
          float bank = smoothstep(1.35, 3.2, shore);
          p.y += bank * (0.42 + 0.22 * sin(p.z * 0.35 + p.x * 0.4));
          vWorld = p.xz;
          vBank = bank;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDepth = clamp(-mv.z / 34.0, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uTime;
        uniform float uAuroraStrength;
        uniform vec3 uSkyCol;
        uniform vec3 uSnowCol;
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
          float n = noise2(vWorld * 0.9) * 0.65 + noise2(vWorld * 2.5) * 0.35;
          // Deep glassy glacial ice reflecting the dancing emerald/cyan Aurora!
          float shimmer = 0.5 + 0.5 * sin(vWorld.x * 1.45 + sin(vWorld.y * 0.4 + uTime * 0.6) * 2.0 + uTime * 0.9);
          float shimmer2 = 0.5 + 0.5 * cos(vWorld.x * 2.3 - uTime * 0.7 + n * 2.5);
          vec3 aurRefl = mix(vec3(0.08, 0.85, 0.55), vec3(0.18, 0.65, 0.88), shimmer2) * pow(shimmer, 1.5) * uAuroraStrength;
          vec3 ice = uSkyCol * 0.72 + aurRefl * 0.58;
          // Subtle frosted ice crack veins
          float crack = smoothstep(0.95, 0.995, abs(sin(vWorld.x * 3.1 + n * 5.0)));
          ice += vec3(0.35, 0.55, 0.65) * crack * 0.08;

          // Snow-covered glacial banks tinted with Aurora glow
          vec3 snow = uSnowCol * (0.65 + 0.35 * n) + vec3(0.08, 0.36, 0.26) * uAuroraStrength * 0.28;

          vec3 col = mix(ice, snow, vBank);
          col = mix(col, uFogCol, smoothstep(0.35, 0.96, vDepth));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const lake = new THREE.Mesh(lakeGeo, lakeMat);
    lake.position.set(0, -1.98, -14.0);
    group.add(lake);

    // 4. Root-Anchored Arctic Spruces framing the frozen lake
    const boughTex = createArcticBoughTexture();
    const crownGeo = createConiferCrownGeometry();
    const crownMat = new THREE.MeshLambertMaterial({ map: boughTex, alphaTest: 0.28, side: THREE.DoubleSide, color: 0x628A88 });
    const trunkGeo = new THREE.CylinderGeometry(0.045, 0.13, 2.3, 7);
    trunkGeo.translate(0, 1.15, 0); // Root pivot at y = 0!
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x090C0E });

    const trees = [
      { x: -2.4, z: -3.2, s: 1.45, rot: 0.4, p: 0.2 },
      { x: 2.5, z: -4.0, s: 1.38, rot: 1.5, p: 1.1 },
      { x: -3.5, z: -7.6, s: 1.65, rot: 2.2, p: 2.0 },
      { x: 3.3, z: -8.8, s: 1.58, rot: 0.9, p: 0.7 },
      { x: -2.9, z: -12.8, s: 1.50, rot: 1.8, p: 1.6 },
      { x: 3.0, z: -13.5, s: 1.55, rot: 2.7, p: 2.5 },
      { x: -4.2, z: -17.2, s: 1.75, rot: 0.5, p: 0.4 },
      { x: 4.1, z: -18.0, s: 1.72, rot: 2.1, p: 1.9 }
    ];
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, trees.length);
    group.add(trunks, crowns);

    const tmpZenith = new THREE.Color();
    const tmpHorizon = new THREE.Color();

    return {
      group,
      update({ dt, simTime, solar, energy, rain, skyMat, sceneFog, weather, birds }) {
        // Arctic twilight & starry Aurora night (Aurora stays vividly visible in twilight/night and softly glowing in arctic dusk)
        const auroraAmt = 0.45 + 0.55 * solar.nightFactor + 0.35 * solar.twilightFactor;

        tmpZenith.setHex(0x030A14)
          .lerp(new THREE.Color(0x163858), solar.dayFactor * 0.75)
          .lerp(new THREE.Color(0x0D1B30), solar.twilightFactor * 0.5);
        tmpHorizon.setHex(0x0B2428)
          .lerp(new THREE.Color(0x6E9EB4), solar.dayFactor * 0.75)
          .lerp(new THREE.Color(0x1E464C), solar.twilightFactor * 0.6);

        skyMat.uniforms.uZenithCol.value.copy(tmpZenith);
        skyMat.uniforms.uHorizonCol.value.copy(tmpHorizon);
        skyMat.uniforms.uCloudLight.value.setHex(0x2E5C64).lerp(new THREE.Color(0xDDEEF4), solar.dayFactor * 0.7);
        skyMat.uniforms.uCloudShadow.value.setHex(0x061018);
        skyMat.uniforms.uCloudCover.value = 0.22 + rain * 0.25;
        skyMat.uniforms.uRain.value = 0.0;
        skyMat.uniforms.uShowAurora.value = 0.92 * auroraAmt;
        skyMat.uniforms.uShowRays.value = 0.0;
        skyMat.uniforms.uUnderGlow.value = 0.0;
        skyMat.uniforms.uLightning.value = 0.0;

        sceneFog.color.copy(tmpHorizon).lerp(tmpZenith, 0.45);
        sceneFog.density = 0.030;

        // Animate 3D volumetric Aurora curtains
        curtain1.mat.uniforms.uTime.value = simTime * (0.8 + energy * 0.4);
        curtain1.mat.uniforms.uOpacity.value = (0.58 + energy * 0.25) * auroraAmt;
        curtain2.mat.uniforms.uTime.value = simTime * (0.65 + energy * 0.35);
        curtain2.mat.uniforms.uOpacity.value = (0.46 + energy * 0.22) * auroraAmt;

        [farPeaks, midPeaks].forEach((r) => {
          r.mat.uniforms.uFogCol.value.copy(sceneFog.color);
          r.mat.uniforms.uSkyFill.value.copy(tmpZenith).lerp(tmpHorizon, 0.5);
          r.mat.uniforms.uAuroraStrength.value = auroraAmt;
        });

        lakeMat.uniforms.uTime.value = simTime;
        lakeMat.uniforms.uAuroraStrength.value = auroraAmt;
        lakeMat.uniforms.uSkyCol.value.copy(tmpHorizon).lerp(tmpZenith, 0.35);
        lakeMat.uniforms.uSnowCol.value.setHex(0x3A586C).lerp(new THREE.Color(0xB8D4E6), solar.dayFactor * 0.75);
        lakeMat.uniforms.uFogCol.value.copy(sceneFog.color);

        for (let i = 0; i < trees.length; i++) {
          const td = trees[i];
          const sway = Math.sin(simTime * 0.9 + td.p) * 0.016 * (0.4 + energy * 0.5);
          dummy.position.set(td.x, -1.96, td.z);
          dummy.rotation.set(sway * 0.25, td.rot, sway);
          dummy.scale.setScalar(td.s);
          dummy.updateMatrix();
          trunks.setMatrixAt(i, dummy.matrix);
          crowns.setMatrixAt(i, dummy.matrix);
        }
        trunks.instanceMatrix.needsUpdate = true;
        crowns.instanceMatrix.needsUpdate = true;

        // Crisp swirling alpine snowfall
        weather.mat.uniforms.uMode.value = 2.0;
        weather.mat.uniforms.uIntensity.value = 0.58 + rain * 0.45 + energy * 0.2;
        weather.mat.uniforms.uWind.value = 0.30;
        weather.mat.uniforms.uColor.value.setHex(0xDDF8F4);
        birds.update(dt, simTime, false, 0x111111, 0.0);
      }
    };
  };
})();
