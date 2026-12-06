// KBEL FM startup intro: a glossy boombox whose display lights K-B-E-L-F-M over 3.0 s,
// then shrinks into the top-left landing spot. Plain <script> (window.KuntBoomboxIntro)
// or Node require (pure timeline functions only). Nothing touches window/THREE at load time.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KuntBoomboxIntro = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DISPLAY_ON = 0.70;
  const LETTER_TIMES = [0.90, 1.10, 1.30, 1.50, 1.82, 2.02];
  const TUNED = 2.30;
  const HANDOFF = 2.60;
  const DONE = 3.00;
  const LETTER_RAMP = 0.12;
  const CUES = [["display", DISPLAY_ON]]
    .concat(LETTER_TIMES.map(function (t, i) { return ["letter" + i, t]; }))
    .concat([["tuned", TUNED], ["handoff", HANDOFF], ["done", DONE]]);

  function isNum(x) { return typeof x === "number" && isFinite(x); }
  function isPositive(x) { return isNum(x) && x > 0; }
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function smoothstep(a, b, x) {
    const u = clamp01((x - a) / (b - a));
    return u * u * (3 - 2 * u);
  }

  // One letter's brightness: snaps to full in the first ~60% of its 0.12 s ramp,
  // flickers down once, then settles at 1.
  function letterLevel(t, start) {
    const x = (t - start) / LETTER_RAMP;
    if (!(x > 0)) return 0;
    if (x >= 1) return 1;
    const rise = Math.min(1, x / 0.6);
    const dip = (x > 0.65 && x < 0.9) ? Math.sin(Math.PI * (x - 0.65) / 0.25) : 0;
    return clamp01(rise * (1 - 0.45 * dip));
  }

  function timeline(t) {
    const lit = LETTER_TIMES.map(function (s) { return letterLevel(t, s); });
    const pulse = (t > TUNED && t < HANDOFF) ? Math.sin(Math.PI * (t - TUNED) / (HANDOFF - TUNED)) : 0;
    return {
      enter: smoothstep(0, DISPLAY_ON, t),
      display: smoothstep(DISPLAY_ON, DISPLAY_ON + 0.18, t),
      lit: lit,
      pulse: clamp01(pulse),
      exit: smoothstep(HANDOFF, DONE, t),
      done: t >= DONE
    };
  }

  function cuesBetween(t0, t1) {
    const out = [];
    for (let i = 0; i < CUES.length; i++) {
      if (CUES[i][1] > t0 && CUES[i][1] <= t1) out.push(CUES[i][0]);
    }
    return out;
  }

  // ---- Scene part (browser only) ----------------------------------------------------------

  const LETTER_NODES = ["Letter_K", "Letter_B", "Letter_E", "Letter_L", "Letter_F", "Letter_M"];
  const AMBER = 0xFFB347;
  const LETTER_PEAK = 2.4;
  const UNLIT_OPACITY = 0.15;   // unlit letters: a faint ghost on the glass
  const DEPTH = 3.0;          // radio distance in front of the camera (world units)
  const HERO_FIT = 0.70;      // max share of the shorter view dimension
  const FIT_MARGIN = 1.08;    // headroom for the hero yaw/pitch and perspective
  const HERO_YAW = 0.22, HERO_PITCH = 0.10, HERO_LIFT = 0.06;
  const ENV_INTENSITY = { Walnut: 2.2, Brass: 1.3, Cream: 0.5, Glass: 0.7 };

  // Hex colours are sRGB; with three 0.149's legacy colour mode (the host's) they must be
  // converted to linear by hand or they come out pale after sRGB output encoding.
  function linearColor(THREE, hex) {
    const c = new THREE.Color(hex);
    const cm = THREE.ColorManagement;
    if (!cm || cm.legacyMode !== false) c.convertSRGBToLinear();
    return c;
  }

  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  // Studio reflection map painted on a canvas: warm vertical gradient plus two soft light strips
  // facing the radio's front (+Z sits at u = 0.75 in three's equirect layout).
  function buildEnvTexture(THREE, renderer) {
    const c = makeCanvas(256, 128), g = c.getContext("2d");
    const sky = g.createLinearGradient(0, 0, 0, 128);
    sky.addColorStop(0.0, "#fff1d6");
    sky.addColorStop(0.42, "#b0703a");
    sky.addColorStop(0.55, "#4a2c18");
    sky.addColorStop(1.0, "#0c0806");
    g.fillStyle = sky; g.fillRect(0, 0, 256, 128);
    function strip(x, y, w, h, alpha) {
      const s = g.createLinearGradient(x, 0, x + w, 0);
      s.addColorStop(0, "rgba(255,248,235,0)");
      s.addColorStop(0.5, "rgba(255,248,235," + alpha + ")");
      s.addColorStop(1, "rgba(255,248,235,0)");
      g.fillStyle = s; g.fillRect(x, y, w, h);
    }
    strip(150, 18, 52, 30, 1.0);   // broad key strip, upper front-left
    strip(204, 30, 22, 44, 0.85);  // narrow rim strip, front-right
    strip(176, 52, 12, 22, 0.9);   // small window near the horizon: a streak on the front face
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.encoding = THREE.sRGBEncoding;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromEquirectangular(tex);
    pmrem.dispose();
    tex.dispose();
    return envTarget; // dispose the render target itself: texture.dispose() leaves its GPU memory
  }

  function buildGlowTexture(THREE) {
    const c = makeCanvas(64, 64), g = c.getContext("2d");
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.35, "rgba(255,255,255,0.45)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function create(THREE, scene, renderer) {
    const group = new THREE.Group();
    group.name = "KuntBoomboxIntro";
    group.visible = false;
    scene.add(group);

    const landing = { x: 31, y: 60, size: 26 };
    const letterMats = [], glowMats = [];
    let model = null, glassMat = null, displayGlowMat = null, envTarget = null, glowTex = null;
    let extent = 2.0, disposed = false;

    const tmpV = new THREE.Vector3(), tmpSize = new THREE.Vector2();
    const camQ = new THREE.Quaternion(), localQ = new THREE.Quaternion(), tmpE = new THREE.Euler();

    function glowPlane(w, h, x, y, z, opacityScale) {
      const mat = new THREE.MeshBasicMaterial({
        map: glowTex, color: linearColor(THREE, AMBER), transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false
      });
      mat.userData.opacityScale = opacityScale;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(x, y, z);
      mesh.renderOrder = 2;
      return mesh;
    }

    function onLoaded(gltf) {
      const root = gltf.scene;
      if (disposed) { disposeTree(root); return; }
      envTarget = buildEnvTexture(THREE, renderer);
      glowTex = buildGlowTexture(THREE);
      root.updateMatrixWorld(true);

      root.traverse(function (o) {
        if (!o.isMesh) return;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) {
          m.envMap = envTarget.texture;
          m.envMapIntensity = ENV_INTENSITY[m.name] !== undefined ? ENV_INTENSITY[m.name] : 1.0;
          m.fog = false;
          if (m.name === "Glass") { glassMat = m; m.emissive.copy(linearColor(THREE, 0xFF8A2A)); }
          m.needsUpdate = true;
        });
      });

      const display = root.getObjectByName("Display");
      const dBox = display ? new THREE.Box3().setFromObject(display) : null;
      const glowZ = dBox ? dBox.max.z + 0.0015 : 0.224;

      LETTER_NODES.forEach(function (name) {
        const node = root.getObjectByName(name);
        let mat = null;
        if (node) node.traverse(function (o) { if (o.isMesh && !mat) mat = o.material; });
        if (!mat) { letterMats.push(null); glowMats.push(null); return; }
        // The host renders without tone mapping, so #FFB347 x 2.4 would clip to pale yellow.
        // Pre-scale the colour so the peak intensity lands on amber (slightly hot) instead.
        mat.emissive = linearColor(THREE, mat.userData && mat.userData.emissive_hex ? mat.userData.emissive_hex : AMBER)
          .multiplyScalar(1.15 / LETTER_PEAK);
        mat.emissiveIntensity = 0;
        // Unlit, a letter all but vanishes into the dark glass so the reveal reads: a mostly
        // transparent matte dielectric (the GLB's default metalness 1 mirrored the bright env map
        // and read as pale text). Drawn after the glow planes so they show through it.
        mat.metalness = 0;
        mat.roughness = 0.6;
        mat.envMapIntensity = 0.15;
        mat.transparent = true;
        mat.opacity = UNLIT_OPACITY;
        node.traverse(function (o) { if (o.isMesh) o.renderOrder = 3; });
        letterMats.push(mat);
        const b = new THREE.Box3().setFromObject(node), c = b.getCenter(new THREE.Vector3());
        const h = b.max.y - b.min.y;
        const plane = glowPlane(h * 1.9, h * 2.3, c.x, c.y, glowZ, 1.0);
        root.add(plane);
        glowMats.push(plane.material);
      });

      if (dBox) {
        const c = dBox.getCenter(new THREE.Vector3());
        const plane = glowPlane((dBox.max.x - dBox.min.x) * 1.5, (dBox.max.y - dBox.min.y) * 2.6, c.x, c.y, glowZ, 0.55);
        root.add(plane);
        displayGlowMat = plane.material;
      }

      // Centre the whole radio (handle and antenna included) on the group origin.
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      extent = Math.max(size.x, size.y);
      root.position.sub(box.getCenter(new THREE.Vector3()));
      group.add(root);
      model = root;
    }

    try {
      const b64 = typeof window !== "undefined" ? window.KUNT_FM_BOOMBOX_B64 : null;
      if (b64 && typeof THREE.GLTFLoader === "function") {
        const raw = atob(b64), bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        new THREE.GLTFLoader().parse(bytes.buffer, "", function (gltf) {
          try { onLoaded(gltf); } catch (e) { model = null; }
        }, function () { model = null; });
      }
    } catch (e) { model = null; }

    function disposeTree(obj) {
      const textures = new Set();
      obj.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        (Array.isArray(o.material) ? o.material : (o.material ? [o.material] : [])).forEach(function (m) {
          Object.keys(m).forEach(function (k) { if (m[k] && m[k].isTexture) textures.add(m[k]); });
          m.dispose();
        });
      });
      if (envTarget) textures.delete(envTarget.texture);
      textures.forEach(function (t) { t.dispose(); });
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      group.visible = false;
      scene.remove(group);
      disposeTree(group);
      if (envTarget) envTarget.dispose();
      model = null;
    }

    function update(introTime, camera) {
      if (disposed) return;
      const tl = timeline(introTime);
      if (tl.done) { dispose(); return; }
      if (!model || !camera) return;
      // A WebView can report a zero-size canvas before its first layout: wait for real numbers
      // rather than let NaN/Infinity into the group's transform.
      renderer.getSize(tmpSize);
      if (!isPositive(tmpSize.x) || !isPositive(tmpSize.y) || !isPositive(camera.aspect) ||
          !isPositive(camera.fov) || camera.fov >= 180) return;

      camera.updateMatrixWorld();
      const halfH = DEPTH * Math.tan(camera.fov * Math.PI / 360);
      const halfW = halfH * camera.aspect;
      const heroScale = HERO_FIT * 2 * Math.min(halfH, halfW) / (extent * FIT_MARGIN);

      // Hero pose in camera space: rises from below the frame while settling a quarter turn.
      const e = tl.enter;
      const heroY = HERO_LIFT * halfH - (1 - e) * (halfH + extent * heroScale * 0.6);
      const yaw = HERO_YAW + (Math.PI / 2) * (1 - e) - 0.12 * Math.sin(Math.PI * e) * e * e
        + 0.03 * Math.sin(introTime * 1.7);
      // Landing spot un-projected through the camera at the radio's depth.
      const landX = (landing.x / tmpSize.x * 2 - 1) * halfW;
      const landY = (1 - landing.y / tmpSize.y * 2) * halfH;
      const landScale = (landing.size / tmpSize.y) * 2 * halfH / extent;

      // Position leads, scale follows geometrically, so the radio reads small well before it lands.
      const x = tl.exit, px = 1 - (1 - x) * (1 - x);
      tmpV.set(landX * px, heroY + (landY - heroY) * px, -DEPTH).applyMatrix4(camera.matrixWorld);
      group.position.copy(tmpV);
      camera.getWorldQuaternion(camQ);
      localQ.setFromEuler(tmpE.set(HERO_PITCH * (1 - x), yaw * (1 - x), 0));
      group.quaternion.copy(camQ).multiply(localQ);
      group.scale.setScalar(heroScale * Math.pow(landScale / heroScale, x));
      group.visible = true;

      for (let i = 0; i < letterMats.length; i++) {
        if (letterMats[i]) {
          letterMats[i].emissiveIntensity = tl.lit[i] * LETTER_PEAK;
          letterMats[i].opacity = UNLIT_OPACITY + (1 - UNLIT_OPACITY) * Math.min(1, tl.lit[i] * 3);
        }
        if (glowMats[i]) glowMats[i].opacity = Math.min(1, tl.lit[i] * (1 + 0.4 * tl.pulse)) * glowMats[i].userData.opacityScale;
      }
      let litSum = 0;
      for (let i = 0; i < tl.lit.length; i++) litSum += tl.lit[i];
      if (displayGlowMat) {
        displayGlowMat.opacity = Math.min(1, 0.08 * tl.display + 0.25 * litSum / 6 + 0.75 * tl.pulse) * displayGlowMat.userData.opacityScale;
      }
      if (glassMat) {
          glassMat.emissiveIntensity = 0.03 * tl.display + 0.06 * tl.pulse;
      }
    }

    // Numbers only: isFinite(null) and isFinite("") are true, so a looser check would land at 0.
    function setLanding(xCss, yCss, sizeCss) {
      if (isNum(xCss)) landing.x = xCss;
      if (isNum(yCss)) landing.y = yCss;
      if (isPositive(sizeCss)) landing.size = sizeCss;
    }

    return { update: update, skip: dispose, setLanding: setLanding };
  }

  return { timeline: timeline, cuesBetween: cuesBetween, create: create };
});
