// Reef: what every part of the world shares. Seeded noise, the two data textures (caustics, noise), the
// water optics GLSL (extinction + in-scatter by view direction, caustics projected along the sun), the
// lit-material patch, a geometry bag that keeps per-vertex colour and glow, and the sea-floor height.
import * as THREE from 'three';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { smooth } from '../../kit.js';

export const SURF = 5.6; // height of the water surface above the sand at the origin
export const TAU = Math.PI * 2;

// ---------------------------------------------------------------- seeded value noise
const h3 = (x, y, z) => {
  let n = (Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
export function n3(x, y, z) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  let fx = x - xi,
    fy = y - yi,
    fz = z - zi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);
  const a = h3(xi, yi, zi),
    b = h3(xi + 1, yi, zi),
    c = h3(xi, yi + 1, zi),
    d = h3(xi + 1, yi + 1, zi),
    e = h3(xi, yi, zi + 1),
    f = h3(xi + 1, yi, zi + 1),
    g = h3(xi, yi + 1, zi + 1),
    h = h3(xi + 1, yi + 1, zi + 1);
  const ab = a + (b - a) * fx,
    cd = c + (d - c) * fx,
    ef = e + (f - e) * fx,
    gh = g + (h - g) * fx;
  const x0 = ab + (cd - ab) * fy,
    x1 = ef + (gh - ef) * fy;
  return x0 + (x1 - x0) * fz;
}
export function fbm3(x, y, z, oct = 4) {
  let a = 0.5,
    s = 0,
    n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * n3(x, y, z);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 11.3;
    y = y * 2.03 + 5.7;
    z = z * 2.03 + 7.9;
  }
  return s / n;
}

/** Sea floor: a shallow sandy basin with soft dunes that rises into a rim far out, so sightlines end on reef. */
export function groundY(x, z) {
  const r = Math.hypot(x, z + 2);
  return (
    0.22 * Math.sin(x * 0.23 + 1.3) * Math.cos(z * 0.19 + 0.4) +
    0.1 * Math.sin(x * 0.61 - z * 0.47) +
    0.5 * (fbm3(x * 0.11, 0, z * 0.11, 3) - 0.5) +
    smooth(14, 46, r) * 4.2 +
    smooth(3, -13, z) * 1.5 +
    0.14 * Math.exp(-((x - 0.95) * (x - 0.95) + (z + 0.85) * (z + 0.85)) / 1.1) -
    0.12
  );
}

// ---------------------------------------------------------------- textures
function dataTex(data, n) {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
export function makeTextures() {
  // caustic network, two different moments of the same tileable pattern in R and G
  const N = 192,
    cd = new Uint8Array(N * N * 4);
  const bake = (time, ch) => {
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const px = (x / N) * TAU - 250,
          py = (y / N) * TAU - 250;
        let ix = px,
          iy = py,
          c = 1;
        for (let n = 0; n < 4; n++) {
          const t = time * (1 - 3.5 / (n + 1));
          const nx = px + Math.cos(t - ix) + Math.sin(t + iy);
          iy = py + Math.sin(t - iy) + Math.cos(t + ix);
          ix = nx;
          c += 1 / Math.hypot((px * 0.005) / Math.sin(ix + t), (py * 0.005) / Math.cos(iy + t));
        }
        c = 1.17 - Math.pow(c / 4, 1.4);
        cd[(y * N + x) * 4 + ch] = Math.min(255, Math.pow(Math.abs(c), 4.8) * 1.2 * 255);
      }
  };
  bake(3.1, 0);
  bake(47.7, 1);
  for (let i = 0; i < N * N; i++) cd[i * 4 + 3] = 255;
  // tileable fbm value noise, a different field in each channel
  const M = 128,
    nd = new Uint8Array(M * M * 4);
  const lat = (x, y, p, s) => h3(((x % p) + p) % p, ((y % p) + p) % p, s);
  for (let ch = 0; ch < 4; ch++)
    for (let y = 0; y < M; y++)
      for (let x = 0; x < M; x++) {
        let v = 0,
          a = 0.5,
          sum = 0;
        for (let o = 0, p = 4; o < 4; o++, p *= 2) {
          const u = (x / M) * p,
            w = (y / M) * p,
            xi = Math.floor(u),
            yi = Math.floor(w);
          let fx = u - xi,
            fy = w - yi;
          fx = fx * fx * (3 - 2 * fx);
          fy = fy * fy * (3 - 2 * fy);
          const s = ch * 17 + o * 5 + 1;
          const A = lat(xi, yi, p, s),
            B = lat(xi + 1, yi, p, s),
            C = lat(xi, yi + 1, p, s),
            D = lat(xi + 1, yi + 1, p, s);
          v += a * (A + (B - A) * fx + (C + (D - C) * fx - A - (B - A) * fx) * fy);
          sum += a;
          a *= 0.5;
        }
        nd[(y * M + x) * 4 + ch] = Math.max(0, Math.min(255, (v / sum) * 255));
      }
  return { caus: dataTex(cd, N), noise: dataTex(nd, M) };
}

// ---------------------------------------------------------------- uniforms shared by every material
export function makeUniforms(T) {
  const V3 = (x = 0, y = 1, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
  const C3 = () => ({ value: new THREE.Color() });
  const F = (v = 0) => ({ value: v });
  return {
    uTime: F(),
    uSurfY: F(SURF),
    uSunDir: V3(), // under water, towards the light
    uSunCol: C3(), // key light colour x intensity, for the unlit-pipeline shaders
    uAmb: C3(),
    uExt: V3(0.2, 0.06, 0.04), // extinction per metre, rgb
    uScatTop: C3(),
    uScatMid: C3(),
    uScatDeep: C3(),
    uScatSun: C3(),
    uCaus: { value: new THREE.Vector4(1, 0.5, 0.32, 0) }, // strength, base, scale, phase (seconds at speed 1)
    uWhale: { value: new THREE.Vector4(0, 0, 0, 0) }, // x, z, -, strength
    uWhaleDir: { value: new THREE.Vector2(1, 0) },
    uFlow: { value: new THREE.Vector4(0.2, 0.05, 0, 0.5) }, // current x, z, surge, wobble
    uBio: F(), // night fluorescence 0..
    uRing: { value: new THREE.Vector4(0, 0, -10, 0) }, // handover ring: x, z, radius, strength
    uCausTex: { value: T.caus },
    uNoise: { value: T.noise },
  };
}

/** Fragment helpers. Needs `cameraPosition` (three provides it). */
export const REEF_FRAG = `
uniform float uTime, uSurfY, uBio; uniform vec3 uSunDir, uSunCol, uAmb, uExt, uScatTop, uScatMid, uScatDeep, uScatSun;
uniform vec4 uCaus, uWhale, uRing; uniform vec2 uWhaleDir; uniform sampler2D uCausTex, uNoise;
vec3 waterColor(vec3 d){
  vec3 c = mix(uScatMid, uScatTop, smoothstep(.0, .8, d.y));
  c = mix(c, uScatDeep, smoothstep(.06, -.55, d.y));
  float s = max(dot(d, uSunDir), 0.);
  return c + uScatSun*(pow(s, 5.)*.4 + pow(s, 40.)*.9);
}
vec3 applyWater(vec3 col, vec3 wp){
  vec3 v = wp - cameraPosition; float dist = length(v);
  vec3 T = exp(-uExt*dist);
  return col*T + waterColor(v/dist)*(1. - T);
}
vec2 surfHit(vec3 wp){ return wp.xz + uSunDir.xz/uSunDir.y*(uSurfY - wp.y); }
float whaleShade(vec2 s){
  vec2 d = s - uWhale.xy; float a = dot(d, uWhaleDir), b = dot(d, vec2(-uWhaleDir.y, uWhaleDir.x));
  float q = length(vec2(a/5., b/2.2));
  return 1. - uWhale.w*(1. - smoothstep(.45, 1.25, q));
}
float caustic(vec3 wp){
  vec2 s = surfHit(wp)*uCaus.z; float t = uCaus.w;   // the caustics' own clock, integrated in reef.js
  float a = texture2D(uCausTex, s + vec2(t*.021, t*.013)).r;
  float b = texture2D(uCausTex, s*1.31 + vec2(-t*.017, t*.019) + .37).g;
  return a*b*3.4 + min(a, b)*.5;
}
float keyMod(vec3 wp){ return (uCaus.y + uCaus.x*caustic(wp))*whaleShade(surfHit(wp)); }
float ringAt(vec3 wp){ float d = length(wp.xz - uRing.xy) - uRing.z; return uRing.w*exp(-d*d*1.6); }
`;

/**
 * Turns a MeshLambertMaterial into a reef material: caustics in the key light only (so shadows stay free of
 * them), water extinction instead of fog, night fluorescence, and optional rooted sway for instanced plants.
 *   sway    null | [amp, along, power]  root at the local origin growing +y, geometry height 1
 *   glow    null | 'attr' (aGlow vec3 per vertex) | 'tip' (vertex colour towards the tip)
 *   detail  0..1 grain from the noise texture;  sand: ripples;  brain: meander grooves
 */
export function reefPatch(mat, U, o = {}) {
  const { sway = null, glow = null, detail = 0, sand = false, brain = false, causK = 1, enc = 0, trans = 0, bump = 0 } = o;
  const key = ['reef', sway ? sway.join(',') : 0, glow, detail, +sand, +brain, causK, enc, trans, bump].join('_');
  const f = (x) => Number(x).toFixed(4);
  mat.onBeforeCompile = (sh) => {
    for (const k in U) sh.uniforms[k] = U[k];
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vWp; varying vec3 vGlow; uniform float uTime; uniform vec4 uFlow; ${glow === 'attr' ? 'attribute vec3 aGlow;' : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          #ifdef USE_INSTANCING
            mat4 fm = modelMatrix * instanceMatrix;
          #else
            mat4 fm = modelMatrix;
          #endif
          ${
            sway
              ? `vec3 ip = fm[3].xyz; mat3 m3 = mat3(fm); float sc = dot(m3[1], m3[1]);
                 float hh = max(position.y, 0.); float k = pow(hh, ${f(sway[2])})*${f(sway[0])}*sqrt(sc);
                 float ph = ip.x*1.7 + ip.z*2.3 + hh*${f(sway[1])};
                 float trav = sin(uTime*1.1 - dot(ip.xz, vec2(.55,.35)) + hh*${f(sway[1])}*.5);
                 vec2 wob = vec2(sin(uTime*1.37 + ph), cos(uTime*1.13 + ph*1.31))*uFlow.w;
                 vec3 wo = vec3(0.); wo.xz = (uFlow.xy*(.75 + .45*trav) + wob*.5 + uFlow.xy*uFlow.z*(1.2 + trav))*k;
                 wo.y = -dot(wo.xz, wo.xz)*.45/max(hh*sqrt(sc), .05);
                 transformed += (wo*m3)/sc;`
              : ''
          }
          vWp = (fm * vec4(transformed, 1.)).xyz;
          ${glow === 'attr' ? 'vGlow = aGlow;' : glow === 'tip' ? 'vGlow = vColor.rgb*pow(clamp(position.y, 0., 1.), 2.2);' : 'vGlow = vec3(0.);'}
        }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vGlow;\n${REEF_FRAG}\nvec3 rfN = vec3(0.); float rfG = 0., rfH = 0.;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${
          detail > 0
            ? `{ float dn = texture2D(uNoise, vWp.xz*1.9 + vWp.y*1.3).r*.6 + texture2D(uNoise, vWp.zy*6.1 + vWp.x*4.7).g*.4;
                 diffuseColor.rgb *= mix(1., .5 + dn, ${f(detail)}); rfH = dn; }`
            : ''
        }
        ${
          enc > 0
            ? `{ // encrusting life: patches of colour that follow two noise fields, strongest on upward faces
                 vec3 q = vWp*.9; float a = texture2D(uNoise, q.xz*.23 + q.y*.17).a, b = texture2D(uNoise, q.zy*.61 + q.x*.37).b;
                 float c = texture2D(uNoise, q.xy*1.7 + q.z*1.1).r;
                 vec3 hue = mix(mix(vec3(.75,.32,.42), vec3(.85,.55,.2), smoothstep(.35,.65,a)), mix(vec3(.45,.6,.25), vec3(.5,.35,.7), smoothstep(.4,.6,c)), smoothstep(.42,.58,b));
                 float m = smoothstep(.38,.6, b*.6 + c*.5 + a*.2 - .08)*${f(enc)};
                 diffuseColor.rgb = mix(diffuseColor.rgb, hue*(.55 + .6*c), m);
                 rfG = m*c; }`
            : ''
        }
        ${
          sand
            ? `{ float dist = length(vWp - cameraPosition); float fade = exp(-dist*.11);
                 float w1 = texture2D(uNoise, vWp.xz*.031).r, w2 = texture2D(uNoise, vWp.xz*.09 + .3).g;
                 float ph = dot(vWp.xz, vec2(.5,.87))*27. + w1*22. + w2*6.;
                 float rip = sin(ph); float amp = fade*smoothstep(.25,.6, texture2D(uNoise, vWp.xz*.017 + .6).b + .1);
                 float grain = texture2D(uNoise, vWp.xz*2.3).r*.5 + texture2D(uNoise, vWp.xz*9.7).g*.5;
                 float pch = smoothstep(.5,.72, texture2D(uNoise, vWp.xz*.052 + .11).a*.7 + w2*.4);
                 diffuseColor.rgb *= (.82 + .36*grain)*(1. + .1*rip*amp);
                 diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(.5,.62,.5), pch*.55);
                 rfN = vec3(.5, 0., .87)*cos(ph)*amp*.55; }`
            : ''
        }
        ${
          brain
            ? `{ vec3 q = vWp*5.; float m = texture2D(uNoise, q.xz*.31 + q.y*.23).r*.5 + texture2D(uNoise, q.zy*.37 + q.x*.29 + .5).g*.5
                   + texture2D(uNoise, q.xy*.9 + q.z*.4).b*.12;
                 float l = abs(fract(m*13.) - .5)*2.; float groove = 1. - smoothstep(.0, .55, l);
                 diffuseColor.rgb *= mix(1.15, .38, groove); rfG = groove; rfH = -groove*1.6; }`
            : ''
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>\n${sand ? 'normal = normalize(normal - (viewMatrix*vec4(rfN, 0.)).xyz);' : ''}
        ${
          bump > 0
            ? `{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); float hx = dFdx(rfH)*${f(bump)}, hy = dFdy(rfH)*${f(bump)};
                 vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
                 normal = normalize(abs(det)*normal - sign(det)*(hx*r1 + hy*r2)); }`
            : ''
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vGlow*uBio + diffuseColor.rgb*ringAt(vWp)*vec3(.25,.9,1.);
        ${brain ? 'totalEmissiveRadiance += vec3(.1,1.,.45)*rfG*uBio*.5;' : ''}
        ${enc > 0 ? 'totalEmissiveRadiance += diffuseColor.rgb*rfG*uBio*.35;' : ''}
        ${trans > 0 ? `totalEmissiveRadiance += diffuseColor.rgb*uSunCol*keyMod(vWp)*${f(trans)};` : ''}`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin.replace(
          'getDirectionalLightInfo( directionalLight, directLight );',
          `getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= mix(1., keyMod(vWp), ${f(causK)});`,
        ),
      )
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyWater(gl_FragColor.rgb, vWp);');
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

// ---------------------------------------------------------------- geometry helpers
const _v = new THREE.Vector3(),
  _n = new THREE.Vector3(),
  _col = new THREE.Color(),
  _glow = new THREE.Color();

/**
 * Collects geometry for one draw call. `paint(p, out, u, n, v)` is called per vertex in the part's local space
 * (before `m4`) and sets out.c (albedo) and out.g (night glow); a colour instead of a function paints flat.
 */
export class Bag {
  constructor() {
    this.parts = [];
  }
  add(geo, m4, paint, glow) {
    // paint the shared vertices first (a welded mesh has about six times fewer), then un-index
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const pos = geo.attributes.position,
      nor = geo.attributes.normal,
      uv = geo.attributes.uv,
      n = pos.count;
    const col = new Float32Array(n * 3),
      gl = new Float32Array(n * 3);
    const out = { c: _col, g: _glow };
    const isFn = typeof paint === 'function';
    if (!isFn) {
      _col.set(paint);
      _glow.set(glow || 0);
    }
    for (let i = 0; i < n; i++) {
      if (isFn) {
        _glow.setRGB(0, 0, 0);
        paint(_v.fromBufferAttribute(pos, i), out, uv ? uv.getX(i) : 0, _n.fromBufferAttribute(nor, i), uv ? uv.getY(i) : 0);
      }
      col[i * 3] = _col.r;
      col[i * 3 + 1] = _col.g;
      col[i * 3 + 2] = _col.b;
      gl[i * 3] = _glow.r;
      gl[i * 3 + 1] = _glow.g;
      gl[i * 3 + 2] = _glow.b;
    }
    const src = new THREE.BufferGeometry();
    src.setAttribute('position', pos);
    src.setAttribute('normal', nor);
    src.setAttribute('color', new THREE.BufferAttribute(col, 3));
    src.setAttribute('aGlow', new THREE.BufferAttribute(gl, 3));
    src.index = geo.index;
    const o = geo.index ? src.toNonIndexed() : src.clone();
    if (m4) o.applyMatrix4(m4);
    this.parts.push(o);
    return this;
  }
  geometry() {
    const m = BGU.mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return m;
  }
  build(parent, mat, { cast = true, receive = true } = {}) {
    if (!this.parts.length) return null;
    const mesh = new THREE.Mesh(this.geometry(), mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    parent.add(mesh);
    return mesh;
  }
}

const _q = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _s = new THREE.Vector3(),
  _p = new THREE.Vector3();
/** Matrix from position, euler (YXZ order: heading, then pitch, then roll) and scale. */
export function M(x, y, z, ry = 0, s = 1, rx = 0, rz = 0, sy, sz) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(s, sy === undefined ? s : sy, sz === undefined ? s : sz));
}

/** Smooth lump: an icosphere welded, pushed along its normals by fn(p) and re-shaded. */
export const lumpCache = new Map(); // welded icospheres by detail; the world empties it when it has been built
export function lump(detail, fn) {
  let base = lumpCache.get(detail);
  if (!base) {
    const ico = new THREE.IcosahedronGeometry(1, detail);
    ico.deleteAttribute('normal');
    ico.deleteAttribute('uv');
    base = BGU.mergeVertices(ico, 1e-4);
    lumpCache.set(detail, base);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', base.attributes.position.clone());
  g.index = base.index;
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const k = fn(_v);
    p.setXYZ(i, _v.x * k, _v.y * k, _v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Tube along a polyline with a radius per point, smooth shaded, closed with a point at the far end.
 * uv.x runs 0..1 along the path. `sides` 3..8.
 */
export function tube(pts, rad, sides = 5, cap = true) {
  const n = pts.length,
    pos = [],
    uv = [],
    idx = [];
  const tan = new THREE.Vector3(),
    nrm = new THREE.Vector3(),
    bin = new THREE.Vector3(),
    prev = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    tan.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    if (i === 0) {
      nrm.set(1, 0, 0);
      if (Math.abs(tan.x) > 0.9) nrm.set(0, 0, 1);
    } else nrm.copy(prev);
    nrm.addScaledVector(tan, -nrm.dot(tan)).normalize();
    prev.copy(nrm);
    bin.crossVectors(tan, nrm);
    const r = typeof rad === 'function' ? rad(i / (n - 1)) : rad[i];
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU,
        c = Math.cos(a) * r,
        s = Math.sin(a) * r;
      pos.push(pts[i].x + nrm.x * c + bin.x * s, pts[i].y + nrm.y * c + bin.y * s, pts[i].z + nrm.z * c + bin.z * s);
      uv.push(i / (n - 1), j / sides);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j,
        b = i * sides + ((j + 1) % sides),
        c = a + sides,
        d = b + sides;
      idx.push(a, c, b, b, c, d);
    }
  if (cap) {
    const r = typeof rad === 'function' ? rad(1) : rad[n - 1];
    tan.subVectors(pts[n - 1], pts[n - 2]).normalize();
    pos.push(pts[n - 1].x + tan.x * r * 0.9, pts[n - 1].y + tan.y * r * 0.9, pts[n - 1].z + tan.z * r * 0.9);
    uv.push(1, 0);
    const tip = n * sides,
      base = (n - 1) * sides;
    for (let j = 0; j < sides; j++) idx.push(base + j, tip, base + ((j + 1) % sides));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Grid surface from fn(u, v, out Vector3), smooth shaded. uv = (u, v). */
export function surf(nu, nv, fn, flip = false) {
  const pos = [],
    uv = [],
    idx = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      fn(i / nu, j / nv, _v);
      pos.push(_v.x, _v.y, _v.z);
      uv.push(i / nu, j / nv);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i,
        b = a + 1,
        c = a + nu + 1,
        d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
