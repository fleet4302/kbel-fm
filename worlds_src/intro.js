// Startup boombox intro on r182: its own small scene and camera, drawn over the world inside the same
// HDR frame (so it gets the same bloom and the one tone map). Timing lives in intro_timeline.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { timeline, cuesBetween } from './intro_timeline.js';

export { timeline, cuesBetween };

const LETTER_NODES = ['Letter_K', 'Letter_B', 'Letter_E', 'Letter_L', 'Letter_F', 'Letter_M'];
const AMBER = 0xffb347;
const LETTER_PEAK = 2.4;
const UNLIT_OPACITY = 0.15; // unlit letters: a faint ghost on the glass
const DEPTH = 3.0; // radio distance in front of the camera (world units)
const FOV = 54;
const HERO_FIT = 0.78; // max share of the shorter view dimension
const FIT_MARGIN = 1.08; // headroom for the hero yaw/pitch and perspective
const HERO_YAW = 0.22,
  HERO_PITCH = 0.1,
  HERO_LIFT = 0.06;
const ENV_INTENSITY = { Walnut: 2.2, Brass: 1.3, Cream: 0.5, Glass: 0.7 };
// The r149 page drew the radio straight to sRGB with legacy light units. Here it goes through ACES at the
// world's exposure, so the lights are stated in physical units and divided by that exposure each frame.
const LIGHT_GAIN = 0.42;
const ENV_GAIN = 0.5; // the bloom adds its own sheen to the brass and the cones
const HEMI = 1.35 * Math.PI,
  KEY = 2.2 * Math.PI,
  RIM = 55;

const isNum = (x) => typeof x === 'number' && isFinite(x);
const isPositive = (x) => isNum(x) && x > 0;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Studio reflection map painted on a canvas: warm vertical gradient plus soft light strips facing the
// radio's front (+Z sits at u = 0.75 in three's equirect layout).
function buildEnvTexture(renderer) {
  const c = makeCanvas(256, 128),
    g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0.0, '#fff1d6');
  sky.addColorStop(0.42, '#b0703a');
  sky.addColorStop(0.55, '#4a2c18');
  sky.addColorStop(1.0, '#0c0806');
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 128);
  function strip(x, y, w, h, alpha) {
    const s = g.createLinearGradient(x, 0, x + w, 0);
    s.addColorStop(0, 'rgba(255,248,235,0)');
    s.addColorStop(0.5, 'rgba(255,248,235,' + alpha + ')');
    s.addColorStop(1, 'rgba(255,248,235,0)');
    g.fillStyle = s;
    g.fillRect(x, y, w, h);
  }
  strip(150, 18, 52, 30, 1.0); // broad key strip, upper front-left
  strip(204, 30, 22, 44, 0.85); // narrow rim strip, front-right
  strip(176, 52, 12, 22, 0.9); // small window near the horizon: a streak on the front face
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromEquirectangular(tex);
  pmrem.dispose();
  tex.dispose();
  return envTarget; // dispose the render target itself: texture.dispose() leaves its GPU memory
}

function buildGlowTexture() {
  const c = makeCanvas(64, 64),
    g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function create(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40);
  const hemi = new THREE.HemisphereLight(0xfff6e5, 0x16201a, HEMI);
  const key = new THREE.DirectionalLight(0xffe8c2, KEY);
  key.position.set(2.5, 3.75, 2.0);
  key.target.position.set(0, 0, -DEPTH);
  const rim = new THREE.PointLight(0xe8a438, RIM, 12, 2);
  rim.position.set(-2.2, 1.95, -DEPTH - 0.2);
  scene.add(hemi, key, key.target, rim);

  const group = new THREE.Group();
  group.name = 'KuntBoomboxIntro';
  group.visible = false;
  scene.add(group);

  // An engraved tuning scale behind the cabinet. The sweep catches each mark
  // as the display lights, then collapses into the landing animation.
  const scaleArt = makeCanvas(1024, 1024);
  const dial = scaleArt.getContext('2d');
  dial.translate(512, 512);
  dial.strokeStyle = '#ffd499';
  for (const radius of [399, 465]) {
    dial.beginPath();
    dial.lineWidth = 1.8;
    dial.arc(0, 0, radius, 0, Math.PI * 2);
    dial.stroke();
  }
  for (let i = 0; i < 144; i++) {
    dial.beginPath();
    dial.lineWidth = i % 6 === 0 ? 5 : 2;
    dial.moveTo(0, -452);
    dial.lineTo(0, i % 6 === 0 ? -412 : -438);
    dial.stroke();
    dial.rotate(Math.PI / 72);
  }
  const scaleTexture = new THREE.CanvasTexture(scaleArt);
  scaleTexture.colorSpace = THREE.SRGBColorSpace;
  const scaleFace = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: scaleTexture, transparent: true, depthWrite: false }));
  const sweep = new THREE.Mesh(new THREE.RingGeometry(.398, .448, 96, 1, 0, .047),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.25, .24), transparent: true, depthWrite: false }));
  scaleFace.visible = sweep.visible = false;
  scaleFace.renderOrder = -3;
  sweep.renderOrder = -2;
  scene.add(scaleFace, sweep);

  const landing = { x: 31, y: 60, size: 26 };
  const letterMats = [],
    glowMats = [];
  let model = null,
    glassMat = null,
    displayGlowMat = null,
    envTarget = null,
    glowTex = null;
  let extent = 2.0,
    disposed = false,
    failed = false;
  const tmpE = new THREE.Euler();

  function glowPlane(w, h, x, y, z, opacityScale) {
    const mat = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: AMBER,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    mat.userData.opacityScale = opacityScale;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    mesh.renderOrder = 2;
    return mesh;
  }

  function disposeTree(obj) {
    const textures = new Set();
    obj.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach((m) => {
        Object.keys(m).forEach((k) => {
          if (m[k] && m[k].isTexture) textures.add(m[k]);
        });
        m.dispose();
      });
    });
    if (envTarget) textures.delete(envTarget.texture);
    textures.forEach((t) => t.dispose());
  }

  function onLoaded(gltf) {
    const root = gltf.scene;
    if (disposed) {
      disposeTree(root);
      return;
    }
    envTarget = buildEnvTexture(renderer);
    glowTex = buildGlowTexture();
    root.updateMatrixWorld(true);

    root.traverse((o) => {
      if (!o.isMesh) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
        m.envMap = envTarget.texture;
        m.envMapIntensity = (ENV_INTENSITY[m.name] !== undefined ? ENV_INTENSITY[m.name] : 1.0) * ENV_GAIN;
        m.fog = false;
        if (m.name === 'Glass') {
          glassMat = m;
          m.emissive.set(0xff8a2a);
        }
        m.needsUpdate = true;
      });
    });

    const display = root.getObjectByName('Display');
    const dBox = display ? new THREE.Box3().setFromObject(display) : null;
    const glowZ = dBox ? dBox.max.z + 0.0015 : 0.224;

    LETTER_NODES.forEach((name) => {
      const node = root.getObjectByName(name);
      let mat = null;
      if (node)
        node.traverse((o) => {
          if (o.isMesh && !mat) mat = o.material;
        });
      if (!mat) {
        letterMats.push(null);
        glowMats.push(null);
        return;
      }
      // Lit, a letter is a little over display white in amber, so the bloom gives it a tube glow.
      mat.emissive = new THREE.Color(mat.userData && mat.userData.emissive_hex ? mat.userData.emissive_hex : AMBER).multiplyScalar(1.5 / LETTER_PEAK);
      mat.emissiveIntensity = 0;
      // Unlit, a letter all but vanishes into the dark glass so the reveal reads: a mostly transparent
      // matte dielectric. Drawn after the glow planes so they show through it.
      mat.metalness = 0;
      mat.roughness = 0.6;
      mat.envMapIntensity = 0.15;
      mat.transparent = true;
      mat.opacity = UNLIT_OPACITY;
      node.traverse((o) => {
        if (o.isMesh) o.renderOrder = 3;
      });
      letterMats.push(mat);
      const b = new THREE.Box3().setFromObject(node),
        c = b.getCenter(new THREE.Vector3());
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
    const b64 = typeof window !== 'undefined' ? window.KUNT_FM_BOOMBOX_B64 : null;
    if (!b64) failed = true;
    if (b64) {
      const raw = atob(b64),
        bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      new GLTFLoader().parse(
        bytes.buffer,
        '',
        (gltf) => {
          try {
            onLoaded(gltf);
          } catch (e) {
            failed = true;
          }
        },
        () => {
          failed = true;
        },
      );
    }
  } catch (e) {
    failed = true;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.visible = false;
    scaleTexture.dispose();
    for (const part of [scaleFace, sweep]) {
      scene.remove(part);
      part.geometry.dispose();
      part.material.dispose();
    }
    disposeTree(group);
    group.clear();
    if (envTarget) envTarget.dispose();
    hemi.dispose();
    key.dispose();
    rim.dispose();
    model = null;
  }

  /** Pose the radio for introTime. w, h: canvas size in CSS px. exposure: the frame's tone-map exposure. */
  function update(introTime, w, h, exposure = 1) {
    if (disposed) return;
    const tl = timeline(introTime);
    if (tl.done) {
      dispose();
      return;
    }
    if (!model) return;
    // A WebView can report a zero-size canvas before its first layout: wait for real numbers rather than
    // let NaN/Infinity into the group's transform.
    const aspect = w / h;
    if (!isPositive(w) || !isPositive(h) || !isPositive(aspect)) {
      group.visible = false;
      return;
    }
    if (camera.aspect !== aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    const gain = LIGHT_GAIN / Math.max(0.05, exposure);
    hemi.intensity = HEMI * gain;
    key.intensity = KEY * gain;
    rim.intensity = RIM * gain;

    const halfH = DEPTH * Math.tan((FOV * Math.PI) / 360);
    const halfW = halfH * aspect;
    const heroScale = (HERO_FIT * 2 * Math.min(halfH, halfW)) / (extent * FIT_MARGIN);

    // Hero pose in camera space: rises from below the frame while settling a quarter turn.
    const e = tl.enter;
    const heroY = HERO_LIFT * halfH - (1 - e) * (halfH + extent * heroScale * 0.6);
    const yaw = HERO_YAW + (Math.PI / 2) * (1 - e) - 0.12 * Math.sin(Math.PI * e) * e * e + 0.03 * Math.sin(introTime * 1.7);
    // Landing spot un-projected through the camera at the radio's depth.
    const landX = ((landing.x / w) * 2 - 1) * halfW;
    const landY = (1 - (landing.y / h) * 2) * halfH;
    const landScale = ((landing.size / h) * 2 * halfH) / extent;

    // Position leads, scale follows geometrically, so the radio reads small well before it lands.
    const x = tl.exit,
      px = 1 - (1 - x) * (1 - x);
    group.position.set(landX * px, heroY + (landY - heroY) * px, -DEPTH);
    group.quaternion.setFromEuler(tmpE.set(HERO_PITCH * (1 - x), yaw * (1 - x), 0));
    group.scale.setScalar(heroScale * Math.pow(landScale / heroScale, x));
    group.visible = true;

    const eg = 1 / Math.max(0.05, exposure);
    const strength = e * (1 - x);
    const faceSize = 2.1 * Math.min(halfW, halfH) * (1 - .5 * x) * (1 + .025 * tl.pulse);
    for (const part of [scaleFace, sweep]) {
      part.position.set(0, HERO_LIFT * halfH * 1.33, -DEPTH * 1.33);
      part.scale.setScalar(faceSize * 1.33);
      part.visible = strength > .01;
    }
    scaleFace.material.opacity = (.44 + .35 * tl.pulse) * strength;
    sweep.material.opacity = strength;
    sweep.rotation.z = Math.PI * (1.22 - 1.47 * Math.min(1, introTime / 2.2));
    sweep.material.color.setRGB(3 * eg, 1.25 * eg, .24 * eg);
    for (let i = 0; i < letterMats.length; i++) {
      if (letterMats[i]) {
        letterMats[i].emissiveIntensity = tl.lit[i] * LETTER_PEAK * eg;
        letterMats[i].opacity = UNLIT_OPACITY + (1 - UNLIT_OPACITY) * Math.min(1, tl.lit[i] * 3);
      }
      if (glowMats[i]) glowMats[i].opacity = Math.min(1, tl.lit[i] * (1 + 0.4 * tl.pulse)) * glowMats[i].userData.opacityScale;
    }
    let litSum = 0;
    for (let i = 0; i < tl.lit.length; i++) litSum += tl.lit[i];
    if (displayGlowMat) {
      displayGlowMat.opacity = Math.min(1, 0.08 * tl.display + (0.25 * litSum) / 6 + 0.75 * tl.pulse) * displayGlowMat.userData.opacityScale;
    }
    if (glassMat) glassMat.emissiveIntensity = (0.03 * tl.display + 0.06 * tl.pulse) * eg;
  }

  // Numbers only: isFinite(null) and isFinite("") are true, so a looser check would land at 0.
  function setLanding(xCss, yCss, sizeCss) {
    if (isNum(xCss)) landing.x = xCss;
    if (isNum(yCss)) landing.y = yCss;
    if (isPositive(sizeCss)) landing.size = sizeCss;
  }

  return {
    scene,
    camera,
    group,
    update,
    dispose,
    setLanding,
    /** True once the model is parsed (or never will be: no data, parse error). */
    get ready() {
      return disposed || !!model || failed;
    },
    get visible() {
      return !disposed && group.visible;
    },
  };
}
