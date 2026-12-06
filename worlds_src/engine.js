// KBEL FM worlds engine (Three.js r182, WebGL2).
// One renderer, one HDR composer, a registry of worlds, a clock, the radio state and quality tiers.
// Worlds never touch this file: see WORLD_CONTRACT.md.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { createPacer, createTierMonitor } from './perf.js';
import { FALLBACK_ID } from './resolve.js';

// ---------- quality tiers
// dpr: device-pixel-ratio cap; msaa: samples on the scene target (the only multisampled one); ao: GTAO on/off,
// its sample count and resolution scale; bloom: resolution scale; shadow: multiplier for shadow-map sizes;
// instances: multiplier for instance counts; lights: false drops lights a world marks as minor.
export const TIERS = {
  high: { name: 'high', dpr: 2, msaa: 4, ao: true, aoSamples: 12, aoScale: 0.5, bloom: 1, shadow: 1, instances: 1, lights: true },
  mid: { name: 'mid', dpr: 1.5, msaa: 2, ao: true, aoSamples: 6, aoScale: 0.5, bloom: 0.5, shadow: 0.5, instances: 0.6, lights: true },
  low: { name: 'low', dpr: 1, msaa: 2, ao: false, aoSamples: 6, aoScale: 0.5, bloom: 0.5, shadow: 0.25, instances: 0.35, lights: false },
};
const TIER_ORDER = ['high', 'mid', 'low'];
// The step-down / step-up rules and their timings live in perf.js (PERF), with their unit tests.
const TIER_STORE_KEY = 'kbel.worlds.tier';
const TIER_STORE_TTL_MS = 3 * 24 * 3600 * 1000; // a remembered tier is retried from the top after this
const PULSE_SECONDS = 2.5;
const CYCLE_SECONDS = 180; // accelerated cycle: 24 h in three minutes
const UPDATE_FAILS = 3; // a world whose update() throws this many frames in a row is replaced
const BUILD_FADE_S = 0.7;
// A new world's shaders are compiled with renderer.compileAsync before it is first drawn (see warmUp()).
// This is the longest the engine waits for that before it draws the world anyway.
const WARMUP_MAX_MS = 4000;

/**
 * Draws a scene into the engine's multisampled scene target (not into the composer's buffers), with the
 * right clear order and an optional scissor rectangle (in target pixels).
 */
class ScenePass extends Pass {
  constructor(target, scene, camera, { clear = true, clearDepth = false } = {}) {
    super();
    this.target = target;
    this.scene = scene;
    this.camera = camera;
    this.clear = clear;
    this.clearDepth = clearDepth;
    this.needsSwap = false;
    this.scissor = null; // THREE.Vector4 or null
  }
  render(renderer) {
    const rt = this.target;
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    rt.scissorTest = false;
    renderer.setRenderTarget(rt);
    if (this.clear) renderer.clear(true, true, false);
    else if (this.clearDepth) renderer.clearDepth();
    if (this.scissor) {
      rt.scissor.copy(this.scissor);
      rt.scissorTest = true;
      renderer.setRenderTarget(rt);
    }
    renderer.render(this.scene, this.camera);
    if (this.scissor) {
      rt.scissorTest = false;
      renderer.setRenderTarget(rt);
    }
    renderer.autoClear = oldAutoClear;
  }
}

// The hand-over from the scene target to the composer's buffers is the one place every pixel passes on
// its way to the bloom. A single non-finite value there (a division by zero in a world's shader) would be
// smeared over the whole frame by the bloom's blur chain, so it is replaced with black here. The range
// test is false for NaN and for +-Inf, and costs nothing next to the texture read. Mobile compilers may
// assume there is no NaN and fold that test away, so the colour is also clamped to 0..65000 (the half-float
// range): that still removes an Inf, and on GPUs min/max with a NaN usually return the other operand.
const HANDOVER_FRAGMENT = /* glsl */ `
  uniform float opacity;
  uniform sampler2D tDiffuse;
  varying vec2 vUv;
  void main() {
    vec4 texel = texture2D( tDiffuse, vUv );
    bool finite = texel.r > -1e30 && texel.r < 1e30 && texel.g > -1e30 && texel.g < 1e30 && texel.b > -1e30 && texel.b < 1e30;
    vec3 c = finite ? min( max( texel.rgb, vec3( 0.0 ) ), vec3( 65000.0 ) ) : vec3( 0.0 );
    gl_FragColor = vec4( opacity * c, opacity * ( finite ? texel.a : 1.0 ) );
  }`;

/** Copies the resolved scene target into the composer's single-sample HDR buffer. */
class ResolveCopyPass extends Pass {
  constructor(source) {
    super();
    this.source = source;
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms),
      vertexShader: CopyShader.vertexShader,
      fragmentShader: HANDOVER_FRAGMENT,
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }
  render(renderer, writeBuffer) {
    this.material.uniforms.tDiffuse.value = this.source.texture;
    renderer.setRenderTarget(writeBuffer);
    this.quad.render(renderer);
  }
  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}

/**
 * Multiplies the scene target by `k` (a fade from black) without touching what is drawn after it: used
 * while the intro radio is up, so the build fade dims the world and not the radio (whose lights are
 * compensated for the tone-mapping exposure, which therefore stays unfaded then).
 */
class DimPass extends Pass {
  constructor(target) {
    super();
    this.target = target;
    this.needsSwap = false;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 1 } },
      vertexShader: CopyShader.vertexShader,
      fragmentShader: 'uniform float uK; void main() { gl_FragColor = vec4( vec3( uK ), 1.0 ); }',
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }
  render(renderer) {
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
    renderer.autoClear = oldAutoClear;
  }
}

/** GTAO that leaves out objects flagged userData.noAO (and sprites), at a tier-chosen resolution. */
class AOPass extends GTAOPass {
  constructor(scene, camera) {
    super(scene, camera, 4, 4);
    this.copyMaterial.fragmentShader = HANDOVER_FRAGMENT; // apply() copies the image with it: same guard
    this.skip = [];
    this.resScale = 1;
    this._hid = [];
  }
  setSize(w, h) {
    super.setSize(Math.max(2, Math.round(w * this.resScale)), Math.max(2, Math.round(h * this.resScale)));
  }
  _overrideVisibility() {
    super._overrideVisibility();
    const hid = this._hid;
    hid.length = 0;
    for (let i = 0; i < this.skip.length; i++) {
      const o = this.skip[i];
      if (o.visible) {
        o.visible = false;
        hid.push(o);
      }
    }
  }
  _restoreVisibility() {
    for (let i = 0; i < this._hid.length; i++) this._hid[i].visible = true;
    this._hid.length = 0;
    super._restoreVisibility();
  }
  /**
   * Computes the AO, then multiplies it over `source`: straight into `source` when `dest` is null (in
   * place, on the multisampled target), otherwise into `dest` together with a copy of the image.
   */
  apply(renderer, source, dest) {
    this.output = GTAOPass.OUTPUT.Off;
    super.render(renderer, null, source);
    if (dest) {
      this.copyMaterial.uniforms.tDiffuse.value = source.texture;
      this.copyMaterial.blending = THREE.NoBlending;
      this._renderPass(renderer, this.copyMaterial, dest);
    }
    this.blendMaterial.uniforms.intensity.value = this.blendIntensity;
    this.blendMaterial.uniforms.tDiffuse.value = this.pdRenderTarget.texture;
    this._renderPass(renderer, this.blendMaterial, dest || source);
  }
}

/** One of the two places the AO can run in the frame (see the pipeline note in createEngine). */
class AOStage extends Pass {
  constructor(ao, source, inPlace) {
    super();
    this.ao = ao;
    this.source = source;
    this.inPlace = inPlace;
    this.needsSwap = !inPlace;
  }
  render(renderer, writeBuffer) {
    this.ao.apply(renderer, this.source, this.inPlace ? null : writeBuffer);
  }
}

/** Release every GPU resource reachable from a scene graph. Returns the textures it disposed. */
export function disposeTree(root) {
  if (!root) return [];
  const mats = new Set(),
    texs = new Set();
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
    if (o.isInstancedMesh) o.dispose();
    if (o.isLight && o.shadow && o.shadow.map) o.shadow.dispose();
    if (o.isLight && o.dispose) o.dispose();
    if (o.isCubeCamera && o.renderTarget) o.renderTarget.dispose();
  });
  mats.forEach((m) => {
    for (const k in m) {
      const v = m[k];
      if (v && v.isTexture) texs.add(v);
    }
    if (m.uniforms)
      for (const k in m.uniforms) {
        const v = m.uniforms[k] && m.uniforms[k].value;
        if (v && v.isTexture) texs.add(v);
      }
    m.dispose();
  });
  if (root.isScene) {
    if (root.environment && root.environment.isTexture) texs.add(root.environment);
    if (root.background && root.background.isTexture) texs.add(root.background);
    root.environment = null;
    root.background = null;
  }
  texs.forEach((t) => t.dispose());
  root.clear();
  return [...texs];
}

/**
 * @param {object} o
 * @param {HTMLElement} o.container  element the canvas is appended to
 * @param {Array<{id:string, create:function}>} o.worlds  registered world definitions
 * @param {URLSearchParams} o.params  page query (theme, hour, mode/radio, pulse, dark, q, dpr, t, ao, bloom)
 * @param {object} [o.intro]  intro module ({ timeline, cuesBetween, create })
 * @param {(id:string, dark:boolean, has:(id:string)=>boolean)=>string} o.resolve  theme id -> registered world id
 */
export function createEngine({ container, worlds, params, intro: IntroApi, resolve }) {
  const registry = new Map();
  const failed = new Set(); // ids whose create() threw or whose update() kept throwing: never tried again
  const register = (w) => {
    if (!w || typeof w.id !== 'string' || typeof w.create !== 'function') return void console.error('worlds: not a world definition', w);
    // parallel branches must not reuse an id: the later module would silently replace the earlier one
    if (registry.has(w.id)) console.error('worlds: id "' + w.id + '" is registered twice; the later module wins');
    registry.set(w.id, w);
    failed.delete(w.id);
  };
  worlds.forEach(register);
  const has = (id) => registry.has(id);

  const num = (k) => {
    const v = params.get(k);
    if (v === null || v === '') return null;
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  };
  const manual = { on: params.has('t'), t: num('t') || 0 }; // deterministic stills: no loop, window.__frame(t)

  const viewport = () => ({
    w: Math.max(window.innerWidth || document.documentElement.clientWidth || 360, 1),
    h: Math.max(window.innerHeight || document.documentElement.clientHeight || 800, 1),
  });
  let vp = viewport();

  // ---------- renderer + composer
  const renderer = new THREE.WebGLRenderer({
    antialias: false, // MSAA lives on the scene target
    alpha: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: manual.on || params.get('pdb') === '1',
  });
  renderer.shadowMap.enabled = true;
  // r182 has no PCFSoft any more: asking for it compiled every shader with unfiltered (basic) shadow lookups,
  // and both lounges were approved looking like that. Ask for it by name; PCFShadowMap would soften and
  // lighten the approved shadows (see WORLD_CONTRACT.md section 3).
  renderer.shadowMap.type = THREE.BasicShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // applied once, by the OutputPass
  renderer.setClearColor(0x000000, 1);
  renderer.info.autoReset = false;
  container.appendChild(renderer.domElement);
  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const parallelCompile = renderer.extensions.has('KHR_parallel_shader_compile');

  // ---------- quality
  const forcedTier = TIERS[params.get('q')] ? params.get('q') : null;
  const storedTier = () => {
    try {
      const s = JSON.parse(window.localStorage.getItem(TIER_STORE_KEY) || 'null');
      if (s && TIERS[s.tier] && Date.now() - s.at < TIER_STORE_TTL_MS) return s.tier;
    } catch (e) {}
    return null;
  };
  let tier = TIERS[forcedTier || (manual.on ? 'high' : storedTier() || 'high')];
  const dprCap = num('dpr');
  const quality = {
    tier: tier.name,
    instances: tier.instances,
    lights: tier.lights,
    ao: tier.ao,
    /** Scale a shadow-map size by the tier (power of two, never under 512). */
    shadowSize(base) {
      return Math.max(512, Math.min(base, THREE.MathUtils.floorPowerOfTwo(base * tier.shadow)));
    },
    /** Scale an instance count by the tier. */
    count(n) {
      return Math.max(1, Math.round(n * tier.instances));
    },
  };

  // Frame pipeline. Only `sceneRT` is multisampled (and only it has depth): the two world passes draw into
  // it, it is resolved, and everything after works on single-sample HDR buffers.
  //   backdrop -> sceneRT, scene -> sceneRT (then, only during a build fade under the intro radio, a dim)
  //   normally:           AO reads sceneRT, writes the composer buffer (its copy doubles as the hand-over)
  //   while the intro is up (first 3 s): AO is multiplied into sceneRT, the radio is drawn over it with
  //                       MSAA, then one copy hands the result over
  //   bloom -> output (ACES + sRGB) on the composer buffers
  const emptyScene = new THREE.Scene();
  const emptyCam = new THREE.PerspectiveCamera(46, vp.w / vp.h, 0.1, 100);
  const texType = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const sceneRT = new THREE.WebGLRenderTarget(vp.w, vp.h, { type: texType, samples: tier.msaa, depthBuffer: true, resolveDepthBuffer: false });
  sceneRT.texture.name = 'worlds.scene';
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(vp.w, vp.h, { type: texType, depthBuffer: false }));
  const backdropPass = new ScenePass(sceneRT, emptyScene, emptyCam, { clear: true });
  const mainPass = new ScenePass(sceneRT, emptyScene, emptyCam, { clear: true });
  const dimPass = new DimPass(sceneRT);
  dimPass.enabled = false;
  const aoPass = new AOPass(emptyScene, emptyCam);
  const aoEarly = new AOStage(aoPass, sceneRT, true);
  const introPass = new ScenePass(sceneRT, emptyScene, emptyCam, { clear: false, clearDepth: true });
  introPass.enabled = false;
  const aoLate = new AOStage(aoPass, sceneRT, false);
  aoLate.setSize = (w, h) => aoPass.setSize(w, h);
  const copyPass = new ResolveCopyPass(sceneRT);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(vp.w, vp.h), 0.22, 0.5, 1.0);
  {
    const setSize = bloomPass.setSize.bind(bloomPass);
    bloomPass.setSize = (w, h) => setSize(Math.max(2, Math.round(w * tier.bloom)), Math.max(2, Math.round(h * tier.bloom)));
  }
  const outputPass = new OutputPass();
  [backdropPass, mainPass, dimPass, aoEarly, introPass, aoLate, copyPass, bloomPass, outputPass].forEach((p) => composer.addPass(p));
  // Without float colour buffers the frame runs through 8-bit targets. three's bloom and GTAO passes always
  // allocate half-float targets of their own, which such a device cannot render to: both stay off there.
  const aoOff = params.get('ao') === '0' || !hdr,
    bloomOff = params.get('bloom') === '0' || !hdr;

  function sizeTargets() {
    renderer.setSize(vp.w, vp.h, false);
    composer.setSize(vp.w, vp.h);
    sceneRT.setSize(composer.renderTarget1.width, composer.renderTarget1.height);
  }
  function applyTier() {
    quality.tier = tier.name;
    quality.instances = tier.instances;
    quality.lights = tier.lights;
    quality.ao = tier.ao && !aoOff;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap || tier.dpr);
    renderer.setPixelRatio(dpr);
    composer.setPixelRatio(dpr);
    if (sceneRT.samples !== tier.msaa) {
      sceneRT.samples = tier.msaa;
      sceneRT.dispose();
    }
    aoPass.resScale = tier.aoScale;
    aoPass.updateGtaoMaterial({ samples: tier.aoSamples });
    sizeTargets();
  }
  /** Rough GPU memory of the frame's render targets, in MB (reported by info()). */
  function targetMemoryMB() {
    const px = sceneRT.width * sceneRT.height,
      c = hdr ? 8 : 4;
    let bytes = px * (tier.msaa * (c + 4) + c); // multisampled colour + depth, and the resolved texture
    bytes += 2 * px * c; // the composer's two buffers
    if (quality.ao) bytes += px * tier.aoScale * tier.aoScale * (4 + 4 + 4 + 4); // normals + depth, AO, denoised AO
    if (!bloomOff) bytes += px * tier.bloom * tier.bloom * c * 0.92; // bright pass + two five-level mip chains
    return Math.round(bytes / 1048576);
  }

  // ---------- clock + radio state (ENV is the one live object every world reads)
  const env = {
    hour: 12, // local time of day, 0..24, continuous
    music: false, // true while music plays, false for talk / paused / idle
    pulse: 0, // 1 -> 0 over ~2.5 s after each talk <-> music handover
    mode: 'idle', // 'talk' | 'music' | 'paused' | 'idle'
    energy: 0.42, // smoothed 0..1 liveliness that follows the mode
    drift: 0, // decaying -1..1 nudge from dial swipes (camera sway)
    dark: true, // system dark mode, as the app last reported it
  };
  const fixedHour = num('hour');
  const fixedPulse = num('pulse');
  let darkTold = false;
  let accelerated = false,
    simHour = 0,
    pulseAt = -1e9,
    swipeVel = 0,
    driftX = 0;
  // The wall clock is read once a second, not every frame (a Date per frame is garbage for the collector).
  let clockHour = 0,
    clockAt = -1e9;
  const realHour = () => {
    const now = performance.now();
    if (now - clockAt > 1000 || now < clockAt) {
      const d = new Date();
      clockHour = d.getHours() + d.getMinutes() / 60 + (d.getSeconds() + d.getMilliseconds() / 1000) / 3600;
      clockAt = now;
    }
    return (clockHour + (now - clockAt) / 3600000) % 24;
  };
  simHour = realHour();
  let devHour = null; // set through setHour() by tests and the harness
  const setMode = (mode, pulse) => {
    const m = mode === 'talk' || mode === 'music' || mode === 'paused' ? mode : 'idle';
    const flip = (env.mode === 'talk' && m === 'music') || (env.mode === 'music' && m === 'talk');
    env.mode = m;
    env.music = m === 'music';
    if (flip && pulse) pulseAt = simTime;
  };
  let simTime = 0;
  {
    const m = params.get('radio') || params.get('mode');
    if (m) {
      setMode(m, false);
      env.energy = m === 'music' ? 1 : m === 'talk' ? 0.55 : 0.42;
    }
  }
  if (params.get('dark') === '0') env.dark = false;
  else if (params.get('dark') === '1') env.dark = true;
  else if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    env.dark = mq.matches;
    // Follows the WebView's own colour scheme until the app reports one through setSystemDark().
    if (mq.addEventListener)
      mq.addEventListener('change', (e) => {
        if (!darkTold) setDark(e.matches);
      });
  }

  function tickEnv(dt) {
    if (devHour !== null) simHour = devHour;
    else if (fixedHour !== null) simHour = ((fixedHour % 24) + 24) % 24;
    else if (accelerated) simHour = (simHour + dt * (24 / CYCLE_SECONDS)) % 24;
    else simHour = realHour();
    env.hour = simHour;
    env.pulse = fixedPulse !== null ? fixedPulse : 1 - THREE.MathUtils.smoothstep((simTime - pulseAt) / PULSE_SECONDS, 0, 1);
    const targetE = env.mode === 'music' ? 1 : env.mode === 'talk' ? 0.55 : env.mode === 'paused' ? 0.2 : 0.42;
    env.energy += (targetE - env.energy) * Math.min(1, dt * 1.8);
    driftX += swipeVel * dt * 0.55;
    driftX *= Math.pow(0.18, dt);
    swipeVel *= Math.pow(0.06, dt);
    env.drift = Math.max(-1, Math.min(1, driftX));
  }

  // ---------- worlds
  const post = {
    exposure: 1, // tone-mapping exposure; a world may animate it every frame
    bloom: { strength: 0.22, radius: 0.5, threshold: 1.0 },
    ao: { radius: 0.35, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, intensity: 0.9 },
  };
  const size = { w: vp.w, h: vp.h, aspect: vp.w / vp.h };
  let active = null; // { id, world, tracked[] }
  let wantId = params.get('theme') || 'lounge_auto';
  const built = []; // ids in build order (debug + tests)
  let attempts = 0; // create() calls, including the ones that threw
  let fadeAt = -1e9;

  function makeCtx(tracked) {
    return {
      renderer,
      env,
      quality,
      post,
      size,
      params,
      /** Register anything with .dispose() that is not reachable from your scenes (render targets, PMREM output). */
      track(d) {
        if (d && typeof d.dispose === 'function') tracked.push(d);
        return d;
      },
      /** Prefiltered environment map from a scene (or the neutral studio room when omitted). Tracked for you. */
      envFromScene(scene, sigma = 0.04) {
        const pm = new THREE.PMREMGenerator(renderer);
        const room = scene ? null : new RoomEnvironment();
        const rt = pm.fromScene(scene || room, sigma);
        pm.dispose();
        if (room) disposeTree(room);
        tracked.push(rt);
        return rt.texture;
      },
    };
  }

  // three draws every shadow caster that has no custom depth material with ONE shared depth material. Its
  // program is compiled for whatever the first caster needed and is not recompiled when `map` changes, so
  // a caster without a map binds the texture the last mapped caster left in the uniforms. Across a theme switch that texture belongs to the world
  // just disposed: binding it uploads it again, and nothing ever frees it (one leaked texture per switch,
  // whenever the next shadow pass happens: at once, or worlds later after a world without shadows).
  // So the engine gets hold of that material once (a 16 px shadow pass over one chip, before the first
  // teardown) and empties its texture slots every time a world is torn down.
  // Point lights have a second shared material of the same kind. No world lets a point light cast shadows,
  // and none should: r182 does not free the cube depth texture of a point light's shadow map on dispose.
  const shadowMats = new Set();
  let shadowMatsKnown = false;
  function findShadowMaterials() {
    if (shadowMatsKnown) return;
    shadowMatsKnown = true;
    const scene = new THREE.Scene();
    const chip = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial());
    chip.rotation.x = -Math.PI / 2;
    chip.castShadow = true;
    chip.frustumCulled = false;
    chip.onBeforeShadow = (r, o, c, sc, g, depthMaterial) => shadowMats.add(depthMaterial);
    const sun = new THREE.DirectionalLight(0xffffff, 0);
    sun.position.set(0, 4, 0);
    Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.5, far: 8 });
    sun.castShadow = true;
    sun.shadow.mapSize.set(16, 16);
    scene.add(chip, sun);
    const rt = new THREE.WebGLRenderTarget(1, 1);
    const cam = new THREE.PerspectiveCamera(46, 1, 0.1, 100);
    try {
      renderer.setRenderTarget(rt);
      renderer.render(scene, cam);
    } catch (e) {}
    renderer.setRenderTarget(null);
    disposeTree(scene);
    rt.dispose();
  }
  function forgetShadowTextures() {
    shadowMats.forEach((m) => {
      m.map = m.alphaMap = m.displacementMap = null;
      const u = renderer.properties.get(m).uniforms;
      if (u) for (const k in u) if (u[k] && u[k].value && u[k].value.isTexture) u[k].value = null;
    });
  }

  function teardown() {
    if (!active) return;
    findShadowMaterials(); // before anything is disposed: the pass itself binds what the slots hold
    const { world, tracked } = active;
    active = null;
    attachPasses(null);
    aoPass.skip = [];
    try {
      if (world.dispose) world.dispose();
    } catch (e) {}
    disposeTree(world.backdrop);
    disposeTree(world.scene);
    forgetShadowTextures();
    tracked.forEach((d) => {
      try {
        d.dispose();
      } catch (e) {}
    });
    renderer.renderLists.dispose();
  }

  /** Points the world passes at `world`, or at nothing (black) when null. */
  function attachPasses(world) {
    const bd = world && world.backdrop ? world.backdrop : null;
    backdropPass.enabled = !!bd;
    backdropPass.scene = bd || emptyScene;
    backdropPass.camera = bd ? world.camera : emptyCam;
    mainPass.scene = aoPass.scene = world ? world.scene : emptyScene;
    mainPass.camera = aoPass.camera = world ? world.camera : emptyCam;
    mainPass.clear = !bd;
    mainPass.clearDepth = !!bd;
  }

  /**
   * The world `a` has its shaders compiled (or the wait is over): from the next frame it is updated and
   * drawn, fading in from black when its build asked for that.
   */
  function worldReady(a) {
    if (active !== a || a.ready) return;
    a.ready = true;
    attachPasses(a.world);
    refreshAO();
    fadeAt = a.fade && !manual.on ? simTime : -1e9;
    perfHold(); // the first frames still compile the odd program (AO, shadow depth): not a measure of the tier
  }

  /**
   * Compiles a freshly built world's programs before its first frame (WORLD_CONTRACT.md section 7). With
   * KHR_parallel_shader_compile the driver links them off the page's thread while the frame loop keeps
   * running (the intro, or black, is drawn meanwhile); without it they are at least issued before the frame
   * that needs them. Programs three can only know at draw time (shadow depth variants, the AO's override
   * material, post passes) still compile on first use.
   */
  function warmUp(a) {
    const done = () => worldReady(a);
    setTimeout(done, WARMUP_MAX_MS);
    const prev = renderer.getRenderTarget();
    try {
      // compiled for the target the world is drawn into (no tone mapping, linear output), as the frame will
      renderer.setRenderTarget(sceneRT);
      if (parallelCompile && !manual.on) {
        const jobs = [renderer.compileAsync(a.world.scene, a.world.camera)];
        if (a.world.backdrop) jobs.push(renderer.compileAsync(a.world.backdrop, a.world.camera));
        Promise.all(jobs).then(done, done);
      } else {
        // what compileAsync does without the extension (minus its console warning): issue every program
        // now, draw from the next task on
        renderer.compile(a.world.scene, a.world.camera);
        if (a.world.backdrop) renderer.compile(a.world.backdrop, a.world.camera);
        setTimeout(done, 10);
      }
    } catch (e) {
      done();
    } finally {
      renderer.setRenderTarget(prev);
    }
  }

  function refreshAO() {
    const skip = [];
    if (active)
      active.world.scene.traverse((o) => {
        if (o.userData.noAO || o.isSprite) skip.push(o);
      });
    aoPass.skip = skip;
  }

  /** Builds world `id` in place of the current one. False (and `id` marked failed) when its create() throws. */
  function build(id, { fade = true } = {}) {
    teardown();
    post.exposure = 1;
    Object.assign(post.bloom, { strength: 0.22, radius: 0.5, threshold: 1.0 });
    Object.assign(post.ao, { radius: 0.35, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, intensity: 0.9 });
    const tracked = [];
    let world = null;
    // A scene only holds GPU memory once it has been drawn. Remember what create() draws (cube captures,
    // PMREM), so that a create() that throws afterwards can be cleaned up without knowing its scenes.
    const drawn = new Set(),
      render = renderer.render;
    renderer.render = function (scene, camera) {
      drawn.add(scene);
      return render.call(this, scene, camera);
    };
    attempts++;
    try {
      world = registry.get(id).create(makeCtx(tracked));
      if (!world || !world.scene || !world.camera || typeof world.update !== 'function')
        throw new Error('create() must return { scene, camera, update }');
    } catch (e) {
      renderer.render = render;
      if (window.console) console.warn('world ' + id + ' failed to build: ' + (e && e.stack ? e.stack : e));
      failed.add(id);
      drawn.forEach((o) => {
        try {
          if (o && o.isScene) disposeTree(o);
        } catch (e2) {}
      });
      forgetShadowTextures();
      tracked.forEach((d) => {
        try {
          d.dispose();
        } catch (e2) {}
      });
      renderer.setRenderTarget(null);
      renderer.renderLists.dispose();
      return false;
    }
    renderer.render = render;
    // ready: false until its shaders are compiled (warmUp); deterministic stills draw it at once
    active = { id, world, tracked, fails: 0, ready: false, fade: !!fade };
    built.push(id);
    world.camera.aspect = size.aspect;
    world.camera.updateProjectionMatrix();
    aoPass.updateGtaoMaterial({ ...post.ao, samples: tier.aoSamples });
    aoPass.blendIntensity = post.ao.intensity;
    perfHold();
    fadeAt = -1e9;
    warmUp(active); // stills: compiled at once, so they see the same programs as the live page
    if (manual.on) worldReady(active);
    return true;
  }

  /**
   * Shows the world for a theme id. A world that failed is never tried again in this page's life: the
   * request lands in the dark lounge by id (FALLBACK_ID), and after that in anything that still works.
   * Called again with the same id (the app re-sends it on every radio state change) it does nothing.
   */
  function showTheme(themeId, opts) {
    wantId = typeof themeId === 'string' && themeId ? themeId : 'lounge_auto';
    const order = [resolve(wantId, env.dark, has), FALLBACK_ID, ...registry.keys()];
    for (let i = 0; i < order.length; i++) {
      const id = order[i];
      if (!has(id) || failed.has(id)) continue;
      if (active && active.id === id) return;
      if (build(id, opts)) return;
    }
  }
  function setDark(flag) {
    env.dark = !!flag;
    showTheme(wantId);
  }

  // ---------- automatic quality tier (rules and timings: perf.js)
  const monitor = createTierMonitor({ order: TIER_ORDER, start: tier.name, now: performance.now() });
  function perfHold() {
    monitor.hold(performance.now());
  }
  function setTier(name) {
    if (!TIERS[name] || name === tier.name) return;
    tier = TIERS[name];
    const dprBefore = renderer.getPixelRatio();
    applyTier();
    // Shadow sizes and instance counts are baked at build time. A quality rebuild keeps the last frame on
    // screen while its shaders compile and then swaps without a fade, unless the pixel ratio changed:
    // resizing the canvas clears it, so that rebuild fades in from the black it leaves.
    const fade = renderer.getPixelRatio() !== dprBefore;
    if (active && !build(active.id, { fade })) showTheme(wantId, { fade });
    perfHold();
  }
  function rememberTier(name) {
    try {
      window.localStorage.setItem(TIER_STORE_KEY, JSON.stringify({ tier: name, at: Date.now() }));
    } catch (e) {}
  }

  // ---------- startup intro (boombox) drawn over the world, inside the same HDR frame
  let intro = null,
    introTime = 0,
    prevIntroTime = 0,
    introFrozen = false,
    cuesOver = false; // every cue has been sent (or skipped): stop asking for them
  {
    const it = num('introT');
    if (it !== null) {
      introTime = it;
      introFrozen = true;
    } else if (params.get('skipIntro') === '1' || manual.on) introTime = 10;
    prevIntroTime = introTime;
    if (IntroApi && !IntroApi.timeline(introTime).done) {
      try {
        intro = IntroApi.create(renderer);
        introPass.scene = intro.scene;
        introPass.camera = intro.camera;
      } catch (e) {
        intro = null;
      }
    }
  }
  function dropIntro() {
    if (intro) {
      try {
        intro.dispose();
      } catch (e) {}
    }
    intro = null;
    introPass.enabled = false;
    introPass.scene = emptyScene;
    introPass.camera = emptyCam;
  }
  function skipIntro() {
    dropIntro();
    introTime = Math.max(introTime, 10);
    prevIntroTime = introTime;
  }
  function tickIntro(dt) {
    if (!introFrozen) introTime += dt;
    try {
      if (intro) {
        if (IntroApi.timeline(introTime).done) dropIntro();
        else {
          intro.update(introTime, size.w, size.h, post.exposure);
          introPass.enabled = intro.visible;
        }
      }
      if (IntroApi && !cuesOver && introTime !== prevIntroTime) {
        const cues = IntroApi.cuesBetween(prevIntroTime, introTime);
        prevIntroTime = introTime;
        for (let i = 0; i < cues.length; i++) {
          try {
            if (window.KuntIntro) window.KuntIntro.onCue(cues[i]);
          } catch (e) {}
        }
        if (IntroApi.timeline(introTime).done) cuesOver = true;
      }
    } catch (e) {
      skipIntro(); // an intro error can never stop the frame loop
    }
  }

  // ---------- frame
  const corners = [...Array(8)].map(() => new THREE.Vector3());
  const scissor = new THREE.Vector4();
  function portalScissor(world) {
    const b = world.backdropPortal;
    if (!b) return null;
    const cam = world.camera;
    let x0 = 1,
      y0 = 1,
      x1 = -1,
      y1 = -1;
    for (let i = 0; i < 8; i++) {
      const v = corners[i].set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(cam.matrixWorldInverse);
      if (v.z > -cam.near) return null; // portal reaches behind the camera: draw everything
      v.applyMatrix4(cam.projectionMatrix);
      x0 = Math.min(x0, v.x);
      x1 = Math.max(x1, v.x);
      y0 = Math.min(y0, v.y);
      y1 = Math.max(y1, v.y);
    }
    const W = sceneRT.width,
      H = sceneRT.height,
      pad = 4;
    const px0 = Math.max(0, Math.floor((x0 * 0.5 + 0.5) * W) - pad),
      py0 = Math.max(0, Math.floor((y0 * 0.5 + 0.5) * H) - pad);
    const px1 = Math.min(W, Math.ceil((x1 * 0.5 + 0.5) * W) + pad),
      py1 = Math.min(H, Math.ceil((y1 * 0.5 + 0.5) * H) + pad);
    if (px1 <= px0 || py1 <= py0) return scissor.set(0, 0, 1, 1);
    return scissor.set(px0, py0, px1 - px0, py1 - py0);
  }

  function syncViewport() {
    const cur = viewport();
    if (cur.w === vp.w && cur.h === vp.h) return;
    vp = cur;
    size.w = vp.w;
    size.h = vp.h;
    size.aspect = vp.w / vp.h;
    sizeTargets();
    if (active) {
      active.world.camera.aspect = size.aspect;
      active.world.camera.updateProjectionMatrix();
    }
  }

  let frames = 0;
  function frame(t, dt) {
    syncViewport();
    simTime = t;
    renderer.info.reset(); // before update(): what a world draws itself (a cube capture) counts in info()
    tickEnv(dt);
    if (active && active.ready) {
      const w = active.world;
      try {
        w.update(t, dt, env);
        active.fails = 0;
      } catch (e) {
        if (!active.fails && window.console) console.warn('world ' + active.id + ' update failed: ' + (e && e.stack ? e.stack : e));
        if (++active.fails >= UPDATE_FAILS) {
          // it keeps throwing: replace it like a world that failed to build
          failed.add(active.id);
          showTheme(wantId);
        }
      }
    }
    // after the world's update, so the radio is lit for this frame's exposure
    tickIntro(dt);
    const shown = !!active && active.ready;
    // A quality rebuild whose shaders are still compiling: draw nothing, so the last frame stays on screen.
    // (A theme switch shows black meanwhile, and the intro radio is drawn over black.)
    if (active && !shown && !active.fade && !introPass.enabled) return;
    if (shown) {
      const w = active.world;
      w.camera.updateMatrixWorld();
      backdropPass.scissor = w.backdrop ? portalScissor(w) : null;
    }
    // The build fade. Under the intro radio it is a dim of the world alone (the radio's lights are
    // compensated for post.exposure), elsewhere it rides on the tone-mapping exposure.
    const k = shown ? 0.02 + 0.98 * THREE.MathUtils.smoothstep((t - fadeAt) / BUILD_FADE_S, 0, 1) : 1;
    dimPass.enabled = shown && introPass.enabled && k < 1;
    dimPass.material.uniforms.uK.value = k;
    renderer.toneMappingExposure = post.exposure * (dimPass.enabled ? 1 : k);
    const aoOn = quality.ao && shown;
    aoEarly.enabled = aoOn && introPass.enabled; // under the intro radio, on the multisampled target
    aoLate.enabled = aoOn && !introPass.enabled;
    copyPass.enabled = !aoLate.enabled;
    aoPass.blendIntensity = post.ao.intensity;
    bloomPass.enabled = !bloomOff;
    bloomPass.strength = post.bloom.strength;
    bloomPass.radius = post.bloom.radius;
    bloomPass.threshold = post.bloom.threshold;
    composer.render(dt);
    frames++;
  }

  // Cap rendering at ~60 fps on any refresh rate (requestAnimationFrame follows the display: 90, 120, 144 Hz).
  const pacer = createPacer();
  let lastNow = 0,
    lastWork = 0,
    looping = false;
  function animate(now) {
    if (!pacer.due(now)) return;
    const raw = now - lastNow;
    lastNow = now;
    const dt = Math.min(Math.max(raw, 0) * 0.001, 0.1);
    if (!forcedTier) {
      const act = monitor.sample(now, raw, lastWork);
      if (act && act.type === 'store') rememberTier(act.tier);
      else if (act) setTier(act.tier);
    }
    const t0 = performance.now();
    frame(simTime + dt, dt);
    lastWork = performance.now() - t0;
    window.__done = true;
  }
  function startLoop() {
    if (looping || manual.on) return;
    looping = true;
    lastNow = performance.now();
    pacer.reset();
    perfHold();
    renderer.setAnimationLoop(animate);
  }
  function stopLoop() {
    looping = false;
    renderer.setAnimationLoop(null);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else startLoop();
  });
  // On a lost context every GL call is a silent no-op, so the world and the intro are disposed right then:
  // disposing them after the restore would hand the new context names from the old one (a GL error each).
  let lostId = null;
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    skipIntro(); // its model and reflections die with the context; do not show a dull radio afterwards
    if (active) {
      lostId = active.id;
      teardown();
    }
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    // three made new shared shadow depth materials with the new context: find those (see teardown)
    shadowMats.clear();
    shadowMatsKnown = false;
    const id = lostId;
    lostId = null;
    if (id && !build(id)) showTheme(wantId); // the canvas starts out black again: fade in
  });

  const lightSig = (root) => {
    if (!root) return '';
    let p = 0,
      sp = 0,
      d = 0,
      h = 0,
      sh = 0;
    root.traverseVisible((o) => {
      if (!o.isLight) return;
      if (o.isPointLight) p++;
      else if (o.isSpotLight) sp++;
      else if (o.isDirectionalLight) d++;
      else h++;
      if (o.castShadow) sh++;
    });
    return 'point ' + p + ' spot ' + sp + ' dir ' + d + ' other ' + h + ' shadowed ' + sh;
  };

  /** Deterministic frame at world time t (seconds). Stops the live loop. */
  let manualT = null;
  function renderAt(t) {
    if (!manual.on) {
      manual.on = true;
      stopLoop();
    }
    const dt = manualT === null ? 0 : Math.min(0.1, Math.max(0, t - manualT));
    manualT = t;
    if (active && !active.ready) worldReady(active); // stills are deterministic: no waiting on compiles
    frame(t, dt);
  }

  applyTier();
  showTheme(wantId);
  if (manual.on) {
    renderAt(manual.t);
    renderAt(manual.t); // second pass: shadow maps and baked reflections are settled
    // a frozen intro frame needs the radio, and its model is parsed asynchronously
    const t0 = performance.now();
    const settle = () => {
      if (intro && !intro.ready && performance.now() - t0 < 8000) return void setTimeout(settle, 30);
      renderAt(manual.t);
      window.__done = true;
    };
    settle();
  } else if (!document.hidden) startLoop();

  return {
    showTheme,
    setDark(flag) {
      darkTold = true;
      setDark(flag);
    },
    setMode: (m) => setMode(m, true),
    setAccelerated(on) {
      accelerated = !!on;
      if (!accelerated) simHour = realHour();
    },
    swipe(delta) {
      swipeVel = Math.max(-3, Math.min(3, swipeVel + (Number(delta) || 0) * 1.45));
    },
    pulse() {
      pulseAt = simTime;
    },
    skipIntro,
    setIntroLanding(x, y, s) {
      if (intro) intro.setLanding(x, y, s);
    },
    setQuality(name) {
      setTier(name);
      monitor.setTier(name, performance.now());
    },
    /** Dev/tests: add a world definition at run time. */
    register,
    /** Dev/tests: pin the hour (0..24), or null to follow the clock again. */
    setHour(h) {
      devHour = h === null || h === undefined || !Number.isFinite(+h) ? null : ((+h % 24) + 24) % 24;
    },
    renderAt,
    refreshAO,
    env,
    /** The active world object (debug). */
    world: () => (active ? active.world : null),
    renderer,
    /** Debug snapshot for tests and the harness. */
    info() {
      const i = renderer.info;
      return {
        world: active ? active.id : null,
        ready: active ? active.ready : false, // false while the world's shaders compile (not drawn yet)
        want: wantId,
        built: built.slice(),
        tier: tier.name,
        frames,
        calls: i.render.calls,
        triangles: i.render.triangles,
        geometries: i.memory.geometries,
        textures: i.memory.textures,
        programs: i.programs ? i.programs.length : 0,
        hour: env.hour,
        mode: env.mode,
        pulse: env.pulse,
        intro: !!intro,
        dpr: renderer.getPixelRatio(),
        hdr, // false: no float colour buffers on this device, the frame runs through 8-bit targets (no bloom, no AO)
        parallelCompile, // KHR_parallel_shader_compile: a world's shaders compile off the page's thread
        msaa: tier.msaa,
        targetMB: targetMemoryMB(),
        failed: [...failed],
        attempts,
        // Visible lights per scene. three compiles its lit shaders for these counts, so they must not
        // change while a world runs (WORLD_CONTRACT.md section 7).
        lights: active ? { scene: lightSig(active.world.scene), backdrop: lightSig(active.world.backdrop) } : null,
      };
    },
  };
}
