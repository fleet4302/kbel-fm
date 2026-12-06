// Night drive: what every part shares. The car never moves: it sits at the origin facing -z and the
// roadside (one group, periodic along z) slides towards it. The road's bends and its long descent to the
// bay are a world-space offset applied in the vertex shader of everything outside the car (bendPatch),
// so curves cost nothing and the far world only has to turn with the car's heading.
import * as THREE from 'three';
import { GLSL_NOISE } from '../../kit.js';

export const PERIOD = 480; // the roadside repeats after this many metres
export const FAR = 430; // the roadside fades into haze by here
export const BACK = 16; // metres of roadside kept behind the car
export const LAMP_GAP = 40; // street lamps: one every 40 m on the right, head over our lane
export const LAMP_X = 1.5;
export const LAMP_Y = 7.4;
export const BEND_MAX = 520; // beyond this the bend continues as a straight tangent
export const SEA_Y = -46;
// road cross-section (x, metres): the car drives the right-hand lane, the sea is on the left
export const ROAD = { left: -6.5, edgeL: -5.35, centre: -1.75, edgeR: 1.8, right: 3.2, railX: -7.0, poleX: 3.65 };

export const TAU = Math.PI * 2;
export const F = (v = 0) => ({ value: v });
export const C3 = (r = 0, g = 0, b = 0) => ({ value: new THREE.Color(r, g, b) });
export const V3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });

// ---------- CPU noise
const h2 = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const n2 = (x, y) => {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  let fx = x - xi,
    fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = h2(xi, yi),
    b = h2(xi + 1, yi),
    c = h2(xi, yi + 1),
    d = h2(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
};
export const fbm = (x, y) => n2(x, y) * 0.55 + n2(x * 2.1 + 5.3, y * 2.1 + 1.7) * 0.3 + n2(x * 4.3 + 9.1, y * 4.3 + 3.3) * 0.15;
/** Noise that repeats every PERIOD metres along the road (sampled on a circle). */
export const pn = (z, k = 1, seed = 0) => {
  const a = (z / PERIOD) * TAU;
  return fbm(Math.cos(a) * 3.1 * k + 11.3 + seed * 7.7, Math.sin(a) * 3.1 * k + 4.9 + seed * 3.1);
};

/** The road's offset at world z (same formula as the shader): out.x sideways, out.y down the hill. */
export function bendAt(z, bend, out) {
  const d = Math.max(-z, 0),
    dc = Math.min(d, BEND_MAX),
    f = dc * dc + 2 * dc * (d - dc);
  out.x = bend.x * f;
  out.y = bend.y * f;
  return out;
}
/** Slope of the bend (dx/dz, dy/dz) at z, to yaw and pitch things that drive on the road. */
export function bendSlope(z, bend, out) {
  const d = Math.min(Math.max(-z, 0), BEND_MAX);
  out.x = -2 * d * bend.x;
  out.y = -2 * d * bend.y;
  return out;
}

const BEND_V = `
  uniform vec2 uBend; uniform float uScroll;
  varying vec3 vSw; varying float vDist, vWz;`;
const BEND_F = `
  uniform vec3 uLampCol, uHeadCol, uTunCol; uniform float uFarCut, uLampOn; uniform vec4 uTun;
  varying vec3 vSw; varying float vDist, vWz;`;

/**
 * Patches a built-in material (Standard, Lambert, Basic, LineBasic) that lives outside the car:
 *  - bends it with the road, and passes on the unbent position (vSw: x, y, z along the strip) and distance;
 *  - lights it with the street lamps (analytic, one every LAMP_GAP) and with our headlights;
 *  - `cut`: fades it into the haze before the far end of the roadside so nothing pops in.
 * opts.scrolled: the object belongs to the sliding roadside (lamp positions slide with it).
 */
export function bendPatch(mat, U, { scrolled = true, scroll = null, cut = scrolled, lamps = true, extraV = '', extraF = '', extraFrag = '', key = '' } = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uBend: U.uBend,
      uScroll: scroll || (scrolled ? U.uScroll : U.uZero),
      uLampCol: U.uLampCol,
      uHeadCol: U.uHeadCol,
      uFarCut: U.uFarCut,
      uTun: U.uTun,
      uTunCol: U.uTunCol,
      uLampOn: U.uLampOn,
      uTime: U.uTime,
      uWet: U.uWet,
      uWind: U.uWind,
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + BEND_V + extraV)
      .replace(
        '#include <project_vertex>',
        `vec4 ndW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          ndW = instanceMatrix * ndW;
        #endif
        ndW = modelMatrix * ndW;
        vSw = vec3(ndW.x, ndW.y, ndW.z - uScroll); vWz = ndW.z;
        { float d = max(-ndW.z, 0.), dc = min(d, ${BEND_MAX}.), f = dc*dc + 2.*dc*(d - dc); ndW.xy += uBend*f; vDist = d; }
        vec4 mvPosition = viewMatrix * ndW;
        gl_Position = projectionMatrix * mvPosition;`,
      );
    let fs = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + BEND_F + extraF);
    if (lamps && fs.includes('#include <emissivemap_fragment>'))
      fs = fs.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          // street lamps: cos^3 pools under each head. Inside the tunnel (uTun: start, end along the strip) its own strips take over
          float tl = uTun.w - vWz;
          float inTun = smoothstep(-5., 3., tl)*(1. - smoothstep(uTun.y - 3., uTun.y + 5., tl))*uTun.z;
          float lk = floor(vSw.z/${LAMP_GAP}. + .5);
          vec3 dl = vec3(vSw.x - ${LAMP_X.toFixed(2)}, vSw.y - ${LAMP_Y.toFixed(2)}, vSw.z - lk*${LAMP_GAP}.);
          float la = min(pow(${(LAMP_Y * LAMP_Y).toFixed(2)}/max(dot(dl, dl), 1.), 1.5), 1.4)*step(vSw.y, ${(LAMP_Y + 0.4).toFixed(2)});
          totalEmissiveRadiance += diffuseColor.rgb*uLampCol*la*(1. - inTun)*uLampOn;
          float tk = floor(tl/10. + .5);
          vec3 dt = vec3(vSw.x + 1.75, vSw.y - 5.6, tl - tk*10.);
          totalEmissiveRadiance += diffuseColor.rgb*uTunCol*inTun*(.22 + min(pow(31./max(dot(dt, dt), 1.), 1.5), 2.));
          // our headlights: a low beam that widens with distance and stays under the cut-off
          float hw = 1.5 + vDist*.17;
          float hb = smoothstep(2., 7., vDist)*exp(-vDist/26.)*exp(-(vSw.x - .1)*(vSw.x - .1)/(hw*hw))*exp(-max(vSw.y - .7, 0.)/(.45 + vDist*.03));
          totalEmissiveRadiance += diffuseColor.rgb*uHeadCol*hb;
          ${extraFrag}
        }`,
      );
    // One bad sample (a texture lookup on a triangle seen exactly edge-on, where the road crests) would
    // spread through the bloom pyramid and black out the frame: anything not finite becomes haze.
    const GUARD = `{ float ndS = gl_FragColor.r + gl_FragColor.g + gl_FragColor.b; if (!(ndS >= 0.) || !(ndS < 1e6)) gl_FragColor.rgb = fogColor; }`;
    fs = fs.replace(
      '#include <fog_fragment>',
      cut
        ? `#ifdef USE_FOG
          float ndFog = 1. - exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
          ndFog = max(ndFog, smoothstep(uFarCut*.62, uFarCut, vDist));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, ndFog);
          ${GUARD}
        #endif`
        : `#include <fog_fragment>
        #ifdef USE_FOG
          ${GUARD}
        #endif`,
    );
    sh.fragmentShader = fs;
    if (mat.userData.onShader) mat.userData.onShader(sh);
  };
  mat.customProgramCacheKey = () => 'ndbend' + +scrolled + +cut + +lamps + key;
  return mat;
}

/**
 * Additive camera-facing glows (lamp halos, tail lights, far windows) in ONE draw call, bent with the road.
 * add(x, y, z, size, colour, blink, phase[, fogless]) -> index; `size` in metres. blink: 0 steady, >0 a slow
 * beacon with that period in seconds, <0 twinkle. Dynamic ones are moved with set(i, x, y, z, size, gain).
 */
export class Glows {
  constructor(U, { scrolled = false, bent = true, far = false, minPx = 1.6 } = {}) {
    this.U = U;
    this.opts = { scrolled, bent, far, minPx };
    this.items = [];
  }
  add(x, y, z, size, col, blink = 0, phase = 0, gain = 1) {
    this.items.push([x, y, z, size, new THREE.Color(col), blink, phase, gain]);
    return this.items.length - 1;
  }
  build(parent) {
    const n = Math.max(1, this.items.length),
      U = this.U,
      { scrolled, bent, far, minPx } = this.opts;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const pos = new Float32Array(n * 4),
      col = new Float32Array(n * 4),
      fx = new Float32Array(n * 2);
    this.items.forEach((it, i) => {
      pos.set([it[0], it[1], it[2], it[3]], i * 4);
      col.set([it[4].r, it[4].g, it[4].b, it[7]], i * 4);
      fx.set([it[5], it[6]], i * 2);
    });
    this.pos = new THREE.InstancedBufferAttribute(pos, 4);
    this.col = new THREE.InstancedBufferAttribute(col, 4);
    g.setAttribute('aPos', this.pos);
    g.setAttribute('aCol', this.col);
    g.setAttribute('aFx', new THREE.InstancedBufferAttribute(fx, 2));
    g.instanceCount = this.items.length;
    const mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uBend: U.uBend, uScroll: scrolled ? U.uScroll : U.uZero, uTime: U.uTime, uPx: U.uPx, uFarCut: U.uFarCut, uGlowFog: U.uGlowFog, uGain: { value: 1 }, uHalo: U.uHalo },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec4 aPos, aCol; attribute vec2 aFx; uniform vec2 uBend; uniform float uScroll, uTime, uPx, uFarCut, uGlowFog, uGain, uHalo;
          varying vec2 vP; varying vec3 vC; varying float vCore, vHalo;
          void main(){
            vec4 w = modelMatrix*vec4(aPos.xyz, 1.);
            float d = max(-w.z, 0.);
            ${bent ? `{ float dc = min(d, ${BEND_MAX}.), f = dc*dc + 2.*dc*(d - dc); w.xy += uBend*f; }` : ''}
            vec4 mv = viewMatrix*w;
            float dist = max(-mv.z, .1);
            float s = aPos.w*(1. + uHalo*${far ? '.25' : '1.'});
            // never thinner than minPx on screen: keep the energy instead, so far lamps stay as steady dots
            float px = s*uPx/dist, k = max(1., ${minPx.toFixed(1)}/px);
            vP = position.xy; vCore = clamp(px/14., 0., 1.); vHalo = 1. + uHalo*${far ? '.25' : '1.'};
            mv.xy += position.xy*s*k*min(1., .17*uPx/(px*k));   // never a screen-filling veil, however close or foggy
            float a = aCol.a*uGain/(k*k)/pow(vHalo, 1.6);
            ${far ? '' : `a *= exp(-uGlowFog*d)${scrolled ? '*(1. - smoothstep(uFarCut*.8, uFarCut, d))' : ''};`}
            if (aFx.x > 0.) a *= .25 + .75*smoothstep(.55, .95, sin((uTime/aFx.x + aFx.y)*6.2832));
            else if (aFx.x < 0.) a *= .72 + .28*sin(uTime*(1.3 + aFx.y*2.1) + aFx.y*40.);
            vC = aCol.rgb*a;
            gl_Position = projectionMatrix*mv;
            if (a < .003) gl_Position = vec4(2., 2., 2., 1.);
          }`,
        fragmentShader: `varying vec2 vP; varying vec3 vC; varying float vCore, vHalo;
          void main(){ float r = length(vP); if (r > 1.) discard;
            float halo = pow(1. - r, 2.6), core = smoothstep(.2, .0, r*vHalo)*vCore*2.2*vHalo;
            gl_FragColor = vec4(vC*(halo*.75 + core), 1.); }`,
      }),
    );
    mesh.frustumCulled = false;
    mesh.userData.noAO = true;
    mesh.userData.dyn = true;
    mesh.renderOrder = 6;
    parent.add(mesh);
    this.mesh = mesh;
    return this;
  }
  set(i, x, y, z, size, gain) {
    this.pos.setXYZW(i, x, y, z, size);
    this.col.setW(i, gain);
    this.pos.needsUpdate = this.col.needsUpdate = true;
  }
}

/** Grid surface through rows of points (rows[i][j] = [x, y, z]); u runs along a row, v from row to row. */
export function loft(rows, { closed = false, uvScale = [1, 1], flip = false } = {}) {
  const nr = rows.length,
    nc = rows[0].length,
    pos = new Float32Array(nr * nc * 3),
    uv = new Float32Array(nr * nc * 2),
    idx = [];
  // uv by arc length so textures do not stretch
  for (let i = 0; i < nr; i++) {
    let len = 0;
    for (let j = 0; j < nc; j++) {
      const p = rows[i][j];
      if (j > 0) {
        const q = rows[i][j - 1];
        len += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      }
      pos.set(p, (i * nc + j) * 3);
      uv[(i * nc + j) * 2] = len * uvScale[0];
    }
  }
  for (let j = 0; j < nc; j++) {
    let len = 0;
    for (let i = 0; i < nr; i++) {
      if (i > 0) {
        const p = rows[i][j],
          q = rows[i - 1][j];
        len += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      }
      uv[(i * nc + j) * 2 + 1] = len * uvScale[1];
    }
  }
  for (let i = 0; i < nr - 1; i++)
    for (let j = 0; j < nc - (closed ? 0 : 1); j++) {
      const a = i * nc + j,
        b = i * nc + ((j + 1) % nc),
        c = a + nc,
        d = b + nc;
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const GLSL_ND = `${GLSL_NOISE}
  float fb3(vec2 p){ return vn(p)*.55 + vn(p*2.13 + 5.3)*.3 + vn(p*4.31 + 9.1)*.15; }
  mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }`;
