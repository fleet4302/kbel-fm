// Shared Physically-Motivated Sky, Volumetric Clouds, Weather & Wildlife Engine for KUNT FM v3.0

// Cached read-only colour constants for per-frame world updates (v3.3.1). Returns the same
// THREE.Color for the same hex every call, so worlds stop allocating ~10-25 Colors per frame.
// Only ever use the result as a source (lerp/copy argument) - never mutate it.
window.KuntColor = (function () {
  const cache = new Map();
  return function (hex) {
    let c = cache.get(hex);
    if (!c) {
      c = new THREE.Color(hex);
      cache.set(hex, c);
    }
    return c;
  };
})();
window.KuntEngine = (function () {
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // Computes sun/moon elevation (-1 midnight .. +1 noon) and sky lighting factors from hour [0..24)
  function computeSolarState(hour) {
    const rad = ((hour - 6.0) / 24.0) * Math.PI * 2.0; // 6am = 0 (horizon), 12pm = pi/2 (zenith), 18pm = pi
    const sunElev = Math.sin(rad); // -1..+1
    const sunAz = Math.cos(rad);
    const dayFactor = smoothstep(-0.18, 0.25, sunElev);
    const twilightFactor = Math.exp(-Math.pow(sunElev / 0.22, 2.0));
    const nightFactor = 1.0 - smoothstep(-0.22, 0.08, sunElev);
    return { sunElev, sunAz, dayFactor, twilightFactor, nightFactor };
  }

  // Fullscreen Analytic Rayleigh + Mie Scattering Sky + Volumetric Layered Clouds + Sun/Moon + Stars
  function createSkyDome(scene) {
    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uTime: { value: 0 },
        uSunPos: { value: new THREE.Vector2(0.5, 0.65) },
        uDay: { value: 0.5 },
        uTwilight: { value: 0.4 },
        uNight: { value: 0.3 },
        uCloudCover: { value: 0.45 },
        uRain: { value: 0.0 },
        uLightning: { value: 0.0 },
        uZenithCol: { value: new THREE.Color(0x0B1622) },
        uHorizonCol: { value: new THREE.Color(0xD98B43) },
        uCloudLight: { value: new THREE.Color(0xFFE6C2) },
        uCloudShadow: { value: new THREE.Color(0x1E272E) },
        uShowAurora: { value: 0.0 },
        uShowRays: { value: 0.3 },
        uUnderGlow: { value: 0.0 },
        uUnderGlowCol: { value: new THREE.Color(0xFF4500) }
      },
      vertexShader: `
        precision mediump float;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.999, 1.0);
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform float uTime;
        uniform vec2 uSunPos;
        uniform float uDay;
        uniform float uTwilight;
        uniform float uNight;
        uniform float uCloudCover;
        uniform float uRain;
        uniform float uLightning;
        uniform vec3 uZenithCol;
        uniform vec3 uHorizonCol;
        uniform vec3 uCloudLight;
        uniform vec3 uCloudShadow;
        uniform float uShowAurora;
        uniform float uShowRays;
        uniform float uUnderGlow;
        uniform vec3 uUnderGlowCol;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          v += 0.52 * noise(p);
          v += 0.26 * noise(p * 2.08 + vec2(3.1, 7.4));
          v += 0.13 * noise(p * 4.15 + vec2(8.2, 1.9));
          v += 0.065 * noise(p * 8.2 + vec2(2.4, 5.7));
          return v;
        }

        void main() {
          // 1. Rayleigh/Mie vertical gradient
          float h = smoothstep(0.18, 0.96, vUv.y);
          vec3 sky = mix(uHorizonCol, uZenithCol, pow(h, 0.72));

          // Mie forward-scattering solar/lunar aureole (physical soft glow, zero cartoon starburst spokes!)
          vec2 aspectUv = vec2(vUv.x, vUv.y * 1.75);
          vec2 aspectSun = vec2(uSunPos.x, uSunPos.y * 1.75);
          float sunDist = length(aspectUv - aspectSun);
          float wideGlow = exp(-sunDist * 2.1) * (0.32 + 0.30 * uTwilight) * (1.0 - uRain * 0.65);
          float tightAureole = exp(-sunDist * 9.5) * 0.55 * (1.0 - uRain * 0.75);
          // Smooth limb-darkened sun/moon disc
          float discR = mix(0.036, 0.044, uDay);
          float sunDisc = smoothstep(discR, discR * 0.42, sunDist) * (1.0 - uRain * 0.85);
          sky += uCloudLight * (wideGlow + tightAureole);
          sky += mix(uCloudLight, vec3(1.0, 0.98, 0.94), 0.72) * sunDisc * (0.55 + 0.45 * uDay);

          // 2. Crisp Circular Pinpoint Starfield at Night
          if (uNight > 0.02) {
            vec2 starUv = vUv * vec2(78.0, 156.0);
            vec2 sg = floor(starUv);
            vec2 sf = fract(starUv) - 0.5;
            float sr = hash(sg);
            float starDot = smoothstep(0.32, 0.05, length(sf));
            float star = step(0.990, sr) * starDot * smoothstep(0.36, 0.85, vUv.y);
            float twinkle = 0.45 + 0.55 * sin(uTime * 2.1 + sr * 50.0);
            sky += vec3(0.96, 0.97, 1.0) * star * twinkle * uNight * (1.0 - uCloudCover * 0.65);
          }

          // 3. Raymarched-feel Aurora Borealis Curtains (Alpine Aurora theme)
          if (uShowAurora > 0.01) {
            float ax = vUv.x * 3.4 + sin(vUv.y * 4.0 + uTime * 0.35) * 0.35;
            float curtain1 = fbm(vec2(ax + uTime * 0.08, vUv.y * 1.6 - uTime * 0.05));
            float curtain2 = fbm(vec2(ax * 1.7 - uTime * 0.06, vUv.y * 2.2 + 2.0));
            float band = smoothstep(0.42, 0.74, curtain1) * smoothstep(0.38, 0.78, vUv.y) * smoothstep(0.98, 0.76, vUv.y);
            vec3 aurCol = mix(vec3(0.10, 0.95, 0.58), vec3(0.92, 0.78, 0.25), smoothstep(0.35, 0.75, curtain2));
            sky += aurCol * band * uShowAurora * (0.45 + 0.65 * uNight);
          }

          // 4. Layered Volumetric Clouds with Shape Erosion & Solar Silver-Lining
          float cloudBand = smoothstep(0.30, 0.58, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
          vec2 cUv1 = vec2(vUv.x * 2.4 + uTime * 0.022, vUv.y * 4.2);
          vec2 cUv2 = vec2(vUv.x * 5.2 + uTime * 0.040, vUv.y * 7.8 + 4.1);
          float baseShape = fbm(cUv1);
          float detailErode = fbm(cUv2);
          float threshold = mix(0.68, 0.34, clamp(uCloudCover + uRain * 0.35, 0.0, 1.0));
          float density = smoothstep(threshold, threshold + 0.24, baseShape - detailErode * 0.18) * cloudBand;

          // Sample slightly toward sun for volumetric cloud lighting & silver lining
          vec2 toSun = normalize(uSunPos - vUv + vec2(0.0001));
          float sunSide = fbm(cUv1 + toSun * 0.14);
          float lightTerm = clamp(1.0 - (sunSide - baseShape) * 2.8, 0.15, 1.0);
          float silverLining = exp(-sunDist * 4.5) * density * (1.0 - density * 0.65);

          vec3 cloudCol = mix(uCloudShadow, uCloudLight, lightTerm * (1.0 - uRain * 0.45));
          cloudCol += uCloudLight * silverLining * 0.75;
          cloudCol += uUnderGlowCol * uUnderGlow * (1.0 - lightTerm) * 0.65;
          sky = mix(sky, cloudCol, density * 0.86);

          // 5. Soft Atmospheric Horizon Light Wash (no fake spokes!)
          if (uShowRays > 0.01) {
            float softWash = exp(-sunDist * 1.55) * smoothstep(0.20, 0.72, vUv.y) * (1.0 - density * 0.45);
            sky += uCloudLight * softWash * uShowRays * 0.22 * (1.0 - uRain * 0.75);
          }

          // 6. Volcanic / Horizon Underglow & Distant Heat Lightning Flash
          sky += uUnderGlowCol * exp(-abs(vUv.y - 0.32) * 5.5) * uUnderGlow * 0.48;
          sky += vec3(0.85, 0.90, 1.0) * uLightning * smoothstep(0.30, 0.85, vUv.y) * 0.42;

          gl_FragColor = vec4(sky, 1.0);
        }
      `
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -20;
    scene.add(mesh);
    return mat;
  }

  // Shared Camera-Wrapped Weather Particle Engine (Rain Streaks / Snow Flurries / Rising Embers / Fireflies)
  function createWeatherParticles(scene) {
    const count = 260;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 9.0;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 8.5;
      pos[i * 3 + 2] = -Math.random() * 10.0 + 2.2;
      seed[i] = Math.random() * 6.2831;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMode: { value: 0 }, // 0=fireflies/motes, 1=rain, 2=snow, 3=embers
        uIntensity: { value: 0.6 },
        uWind: { value: 0.3 },
        uColor: { value: new THREE.Color(0xFCD37D) }
      },
      vertexShader: `
        precision mediump float;
        attribute float aSeed;
        uniform float uTime;
        uniform float uMode;
        uniform float uIntensity;
        uniform float uWind;
        varying float vAlpha;
        varying float vMode;
        void main() {
          vec3 p = position;
          vMode = uMode;
          if (uMode > 0.5 && uMode < 1.5) {
            // Fast slanting rain streaks wrapped around camera
            p.y = mod(p.y - uTime * (9.5 + mod(aSeed, 3.0)), 8.5) - 4.25;
            p.x = mod(p.x + uTime * uWind * 2.2 + 4.5, 9.0) - 4.5;
            vAlpha = 0.45 * uIntensity;
          } else if (uMode >= 1.5 && uMode < 2.5) {
            // Gentle swirling alpine snow
            p.y = mod(p.y - uTime * (1.2 + mod(aSeed, 0.7)), 8.5) - 4.25;
            p.x += sin(uTime * 0.9 + aSeed) * 0.45 + uWind * 0.3;
            vAlpha = (0.45 + 0.35 * sin(uTime + aSeed)) * uIntensity;
          } else if (uMode >= 2.5) {
            // Fierce rising volcanic embers
            p.y = mod(p.y + uTime * (1.8 + mod(aSeed, 1.4)), 8.5) - 4.25;
            p.x += sin(uTime * 1.4 + aSeed * 2.0) * 0.55;
            vAlpha = (0.45 + 0.50 * sin(uTime * 3.0 + aSeed)) * uIntensity;
          } else {
            // Warm drifting fireflies / golden dust / doves motes
            p.y = mod(p.y + uTime * 0.22 + aSeed, 7.5) - 3.5;
            p.x += sin(uTime * 0.42 + aSeed * 1.7) * 0.42;
            vAlpha = (0.25 + 0.55 * (0.5 + 0.5 * sin(uTime * 1.6 + aSeed))) * uIntensity;
          }
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float baseSize = (uMode > 0.5 && uMode < 1.5) ? 38.0 : 18.0;
          gl_PointSize = clamp((baseSize / -mv.z) * (0.65 + 0.35 * sin(aSeed * 3.0)), 3.0, 26.0);
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uColor;
        varying float vAlpha;
        varying float vMode;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float alpha = 0.0;
          if (vMode > 0.5 && vMode < 1.5) {
            // Crisp slanting raindrop needle streak
            float streak = smoothstep(0.08, 0.012, abs(c.x - c.y * 0.16)) * smoothstep(0.5, 0.06, abs(c.y));
            alpha = streak * vAlpha * 1.45;
          } else {
            float soft = smoothstep(0.5, 0.06, length(c));
            alpha = soft * vAlpha;
          }
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const points = new THREE.Points(geo, mat);
    scene.add(points);
    return { points, mat };
  }

  // Flocking Gliding Birds (PNW Forest / Pacific Coast / Heaven Doves - 1 draw call!)
  function createBirdFlock(scene) {
    const birdCount = 14;
    // Simple stylized V-wing silhouette triangle pair
    const wingGeo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      -0.16, 0.02, 0.0,   0.0, 0.0, 0.04,   0.0, 0.0, -0.04,
       0.16, 0.02, 0.0,   0.0, 0.0, -0.04,  0.0, 0.0, 0.04
    ]);
    wingGeo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    const mat = new THREE.MeshBasicMaterial({
      color: 0x1A221D,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78
    });
    const mesh = new THREE.InstancedMesh(wingGeo, mat, birdCount);
    scene.add(mesh);

    const birds = [];
    for (let i = 0; i < birdCount; i++) {
      birds.push({
        x: (Math.random() - 0.5) * 9.0,
        y: 0.65 + Math.random() * 1.9,
        z: -3.0 - Math.random() * 8.0,
        speed: 0.55 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        scale: 0.65 + Math.random() * 0.55
      });
    }
    const dummy = new THREE.Object3D();

    return {
      mesh,
      mat,
      update(dt, time, visible, colorHex, opacity) {
        mesh.visible = visible && opacity > 0.04;
        if (!mesh.visible) return;
        mat.color.setHex(colorHex);
        mat.opacity = opacity;
        for (let i = 0; i < birdCount; i++) {
          const b = birds[i];
          b.x += b.speed * dt;
          if (b.x > 5.5) b.x = -5.5;
          const flap = Math.sin(time * 5.8 + b.phase) * 0.28;
          dummy.position.set(b.x, b.y + Math.sin(time * 1.4 + b.phase) * 0.08, b.z);
          dummy.rotation.set(0.2, 0.0, flap);
          dummy.scale.set(b.scale, b.scale * (0.65 + Math.abs(flap) * 1.4), b.scale);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    };
  }

  return {
    clamp,
    smoothstep,
    computeSolarState,
    createSkyDome,
    createWeatherParticles,
    createBirdFlock
  };
})();
