// Shared helpers for every world. Nothing here keeps module-level GPU state: everything a helper
// creates belongs to the world that called it and is released by the engine's scene disposal.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- numbers
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** 1 inside [a, b] on a 24 h clock (the window may wrap midnight), with `fade` hours of blend on each side. */
export const hourWindow = (h, a, b, fade = 1) => {
  const len = (((b - a) % 24) + 24) % 24;
  const x = (((h - a) % 24) + 24) % 24; // hours since `a`
  const d = x <= len ? Math.min(x, len - x) : -Math.min(x - len, 24 - x); // signed distance inside the window
  return smooth(-fade / 2, fade / 2, d);
};
const _c = new THREE.Color();
/** out = lerp(a, b, k) for hex or Color inputs. Allocation free. */
export const lerpColor = (out, a, b, k) => out.set(a).lerp(_c.set(b), k);
/** Piecewise-linear lookup through sorted [x, value] keys; value may be a number or a hex colour. */
export function ramp(keys, x, out) {
  let i = 0;
  while (i < keys.length - 2 && x > keys[i + 1][0]) i++;
  const [x0, v0] = keys[i],
    [x1, v1] = keys[i + 1];
  const k = clamp((x - x0) / (x1 - x0 || 1));
  return out ? lerpColor(out, v0, v1, k) : lerp(v0, v1, k);
}

// ---------- seeded random (mulberry32). rnd() -> [0,1); rnd.seed(n) restarts the sequence.
export function makeRnd(seed = 1) {
  let s = seed | 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rnd.seed = (n) => {
    s = n | 0;
  };
  return rnd;
}
/** Stable 0..1 hash of an integer: used to thin instances by quality without touching the rnd stream. */
export const hash01 = (i) => {
  let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

// ---------- canvas texture drawn in code
export function tex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}
/** Soft round sprite texture (smoke, glows, fireflies). */
export const softDot = (alpha = 0.5, size = 64) =>
  tex(size, size, (g, w) => {
    const r = w / 2,
      gr = g.createRadialGradient(r, r, r * 0.06, r, r, r * 0.94);
    gr.addColorStop(0, `rgba(255,255,255,${alpha})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
  });

// ---------- geometry
export const rbox = (w, h, d, r = 0.015, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));

/**
 * InstancedMesh batcher: collect boxes (or any unit geometry) and draw them in one call.
 *   const b = new Boxes(material[, geometry]);
 *   b.add(x, y, z, sx, sy, sz, ry, colour, rx, rz); ...
 *   const mesh = b.build(parent, { keep: ctx.quality.instances });
 */
export class Boxes {
  constructor(mat, geo) {
    this.mat = mat;
    this.geo = geo || new THREE.BoxGeometry(1, 1, 1);
    this.items = [];
  }
  add(x, y, z, sx, sy, sz, ry = 0, col = null, rx = 0, rz = 0) {
    this.items.push([x, y, z, sx, sy, sz, ry, col, rx, rz]);
    return this;
  }
  build(parent, { keep = 1, shadows = true } = {}) {
    const items = keep >= 1 ? this.items : this.items.filter((_, i) => hash01(i) < keep);
    const im = new THREE.InstancedMesh(this.geo, this.mat, Math.max(1, items.length));
    im.count = items.length;
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      c = new THREE.Color(),
      p = new THREE.Vector3(),
      s = new THREE.Vector3();
    items.forEach((it, i) => {
      e.set(it[8], it[6], it[9]);
      q.setFromEuler(e);
      m4.compose(p.set(it[0], it[1], it[2]), q, s.set(it[3], it[4], it[5]));
      im.setMatrixAt(i, m4);
      if (it[7] !== null) {
        c.set(it[7]);
        im.setColorAt(i, c);
      }
    });
    im.castShadow = im.receiveShadow = shadows;
    im.computeBoundingSphere();
    parent.add(im);
    return im;
  }
}

/**
 * Collapse draw calls: every plain Mesh under `root` (not instanced, single material, visible) is baked
 * into root space and merged with the others that share its material and shadow flags.
 * Subtrees flagged `userData.dyn = true` (anything you move, hide or re-parent later) are left alone.
 * Call once after building, before the first frame. Returns the number of draw calls saved.
 */
// every texture slot that reads the first UV set by default: a merged mesh keeps `uv` when one is in use
const UV_MAPS = [
  'map',
  'bumpMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'normalMap',
  'alphaMap',
  'aoMap',
  'lightMap',
  'displacementMap',
  'specularMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmissionMap',
  'thicknessMap',
  'iridescenceMap',
  'anisotropyMap',
];
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map();
  const walk = (o) => {
    if (o !== root && (o.userData.dyn || !o.visible)) return;
    if (
      o.isMesh &&
      !o.isInstancedMesh &&
      !o.isSkinnedMesh &&
      !Array.isArray(o.material) &&
      (!o.material.vertexColors || !!o.geometry.attributes.color) &&
      !o.morphTargetInfluences &&
      o.children.length === 0 &&
      o !== root
    ) {
      const key = [o.material.uuid, +o.castShadow, +o.receiveShadow, +!!o.userData.noAO, o.renderOrder, o.layers.mask].join('|');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
      return;
    }
    for (const ch of o.children.slice()) walk(ch);
  };
  walk(root);
  let saved = 0;
  const m4 = new THREE.Matrix4();
  groups.forEach((list) => {
    if (list.length < 2) return;
    const first = list[0];
    const fm = first.material;
    const needUv = UV_MAPS.some((k) => !!fm[k]);
    // vertex-coloured materials (see tint()) merge too, as long as every part carries a colour
    const needColor = !!fm.vertexColors;
    if (needColor && list.some((o) => !o.geometry.attributes.color || o.geometry.attributes.color.itemSize !== 3)) return;
    const geos = list.map((o) => {
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      m4.multiplyMatrices(inv, o.matrixWorld);
      g.applyMatrix4(m4);
      if (m4.determinant() < 0) {
        // mirrored transform: flip the winding so the faces still point outward
        const p = g.attributes.position.array,
          n = g.attributes.normal && g.attributes.normal.array,
          u = g.attributes.uv && g.attributes.uv.array,
          vc = needColor ? g.attributes.color.array : null;
        for (let i = 0; i < p.length; i += 9) {
          for (let k = 0; k < 3; k++) {
            let t = p[i + 3 + k];
            p[i + 3 + k] = p[i + 6 + k];
            p[i + 6 + k] = t;
            if (vc) {
              t = vc[i + 3 + k];
              vc[i + 3 + k] = vc[i + 6 + k];
              vc[i + 6 + k] = t;
            }
            if (n) {
              t = n[i + 3 + k];
              n[i + 3 + k] = n[i + 6 + k];
              n[i + 6 + k] = t;
            }
          }
          if (u) {
            const j = (i / 9) * 6;
            for (let k = 0; k < 2; k++) {
              const t = u[j + 2 + k];
              u[j + 2 + k] = u[j + 4 + k];
              u[j + 4 + k] = t;
            }
          }
        }
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', g.attributes.position);
      out.setAttribute('normal', g.attributes.normal);
      if (needUv) out.setAttribute('uv', g.attributes.uv || new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (needColor) out.setAttribute('color', g.attributes.color);
      return out;
    });
    const merged = BGU.mergeGeometries(geos, false);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    mesh.layers.mask = first.layers.mask;
    if (first.userData.noAO) mesh.userData.noAO = true;
    mesh.name = 'merged:' + (first.material.name || first.material.type);
    root.add(mesh);
    saved += list.length - 1;
    list.forEach((o) => {
      o.geometry.dispose();
      o.removeFromParent();
    });
    geos.forEach((g) => g.dispose());
  });
  return saved;
}

/**
 * Gives a geometry one flat vertex colour and returns it. Props that differ only in colour can then share
 * ONE material created with `vertexColors: true`, and `mergeStatic` folds them into a single draw call.
 */
export function tint(geo, color) {
  const c = _c.set(color),
    n = geo.attributes.position.count,
    a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = c.r;
    a[i * 3 + 1] = c.g;
    a[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/**
 * A handful of soft camera-facing puffs (steam, smoke, breath) in ONE draw call; a Sprite each would be
 * a draw call each. Move them every frame with `set(i, x, y, z, size, alpha)`: size in world units.
 * Not fogged, skipped by the AO pass.
 */
export class Puffs {
  constructor(count, { color = 0xffffff, aspect = 1 } = {}) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); // xyz, size
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    this.data.setUsage(THREE.DynamicDrawUsage);
    this.alpha.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPuff', this.data);
    g.setAttribute('aAlpha', this.alpha);
    g.instanceCount = count;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(color) }, uAspect: { value: aspect } },
        transparent: true,
        depthWrite: false,
        vertexShader: `attribute vec4 aPuff; attribute float aAlpha; uniform float uAspect; varying vec2 vP; varying float vA;
          void main(){ vP = position.xy*2.; vA = aAlpha; vec4 mv = viewMatrix*modelMatrix*vec4(aPuff.xyz,1.);
            mv.xy += position.xy*aPuff.w*vec2(1., uAspect); gl_Position = projectionMatrix*mv; }`,
        fragmentShader: `uniform vec3 uColor; varying vec2 vP; varying float vA;
          void main(){ float a = vA*(1.-clamp((length(vP)-.0625)/.875, 0., 1.)); if (a < .002) discard; gl_FragColor = vec4(uColor, a); }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.userData.dyn = true;
  }
  set(i, x, y, z, size, alpha) {
    this.data.setXYZW(i, x, y, z, size);
    this.alpha.setX(i, alpha);
    this.data.needsUpdate = this.alpha.needsUpdate = true;
  }
}

// ---------- shader patches (MeshStandardMaterial and friends)
export const GLSL_NOISE = `float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}`;

/**
 * Wind sway for InstancedMesh materials. U = { uTime: {value}, uPulse: {value} } shared uniforms.
 * bladeLike: bend grows with height squared (grass); otherwise the whole canopy leans.
 */
export function windPatch(mat, U, amount, bladeLike) {
  const a = Number(amount).toFixed(4);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uPulse = U.uPulse;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uPulse;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n{ vec3 ip = instanceMatrix[3].xyz; float gust = sin(uTime*0.6 + ip.x*0.05 + ip.z*0.04)*.5+.5 + uPulse*1.6; float w = sin(uTime*1.7 + ip.x*0.31 + ip.z*0.23) + .5*sin(uTime*3.1 + ip.x*1.3 + ip.z*0.9); ${
          bladeLike
            ? `float k = position.y*position.y*2.6; transformed.z += (w*0.5+gust*1.2)*${a}*k; transformed.x += w*0.3*${a}*k;`
            : `transformed.x += (w*0.5+gust)*${a}*(position.y+1.2); transformed.z += w*0.4*${a}*(position.y+1.2);`
        } }`,
      );
  };
  mat.customProgramCacheKey = () => 'wind' + a + (bladeLike ? 'b' : 'c');
  return mat;
}

/** Drifting cloud shadows multiplied into the albedo of a ground material. `uShade` 0..1 scales the effect. */
export function cloudShadePatch(mat, U) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uShade = U.uShade || { value: 1 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvWp = (modelMatrix * instanceMatrix * vec4(transformed,1.)).xyz;\n#else\nvWp = (modelMatrix * vec4(transformed,1.)).xyz;\n#endif',
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uTime; uniform float uShade;\n' + GLSL_NOISE)
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n{ vec2 q = vWp.xz*0.0032 + vec2(uTime*0.012, uTime*0.004); float cs = vn(q)*.6 + vn(q*2.3+4.)*.4; diffuseColor.rgb *= mix(1.0 - 0.45*uShade, 1.0, smoothstep(.42,.62,cs)); }',
      );
  };
  mat.customProgramCacheKey = () => 'cloudshade';
  return mat;
}

/** Mesh shorthand: position + y rotation, added to `parent`. */
export const place = (parent, geo, mat, x, y, z, ry = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  parent.add(m);
  return m;
};
