// Aurora: everything that is ground. The lake ice (with the mirrored world in it), the snow of the shore,
// the range behind the far shore, its tree line, and the snow-loaded spruces.
import * as THREE from 'three';
import { tex, makeRnd, GLSL_NOISE } from '../../kit.js';
import { H, MH, inland, n2, fbm, sm, RAD, CAB, ISLE } from './shared.js';

const WP_VERT = (sh) => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vNw;')
    .replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvWp = (modelMatrix*vec4(transformed, 1.)).xyz; vNw = normalize(mat3(modelMatrix)*normal);',
    );
};
// wind-blown snow snaking over a surface: q = (along the wind, across it)
const DRIFT = `float snakes(vec2 q, float t){
  float a = vn(vec2(q.x*.11 - t*1.5, q.y*.55 + 2.*vn(q*.09 + vec2(-t*.25, 0.))));
  float b = vn(vec2(q.x*.33 - t*2.6, q.y*1.6 + 7.));
  return smoothstep(.5, .86, a*.7 + b*.3);
}`;

export function buildLand(S) {
  const { ctx, scene, U } = S;
  const out = {};

  // ---------------------------------------------------------------- snow of the shore (a fan from the camera)
  {
    const A = [];
    for (let a = -22; a <= 22.001; a += 0.4) A.push(a);
    for (let a = 22.5, st = 0.6; a <= 80; a += st, st *= 1.08) {
      A.push(a);
      A.unshift(-a);
    }
    const R = [];
    for (let j = 0, r = 2.6; j < 172; j++, r *= 1.0282) R.push(r);
    const na = A.length,
      nr = R.length;
    const pos = new Float32Array(na * nr * 3),
      nor = new Float32Array(na * nr * 3),
      hs = new Float32Array(na * nr);
    for (let j = 0; j < nr; j++)
      for (let i = 0; i < na; i++) {
        const x = Math.sin(A[i] * RAD) * R[j],
          z = 12 - Math.cos(A[i] * RAD) * R[j],
          k = j * na + i,
          y = H(x, z),
          e = Math.max(0.12, R[j] * 0.008);
        pos[k * 3] = x;
        pos[k * 3 + 1] = y;
        pos[k * 3 + 2] = z;
        hs[k] = y;
        const nx = H(x - e, z) - H(x + e, z),
          nz = H(x, z - e) - H(x, z + e),
          l = Math.hypot(nx, 2 * e, nz);
        nor[k * 3] = nx / l;
        nor[k * 3 + 1] = (2 * e) / l;
        nor[k * 3 + 2] = nz / l;
      }
    const idx = [];
    for (let j = 0; j < nr - 1; j++)
      for (let i = 0; i < na - 1; i++) {
        const a = j * na + i,
          b = a + 1,
          c = a + na,
          d = c + 1;
        if (Math.max(hs[a], hs[b], hs[c], hs[d]) < -0.06) continue;
        idx.push(a, b, c, b, d, c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ color: 0xe9eff6, roughness: 0.92, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: U.uTime, uBlow: U.uBlow, uWind: U.uWind, uGlint: U.uGlint });
      WP_VERT(sh);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vNw; uniform float uTime, uBlow; uniform vec2 uWind; uniform vec3 uGlint;\n${GLSL_NOISE}\n${DRIFT}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          { vec2 q = vec2(dot(vWp.xz, uWind), dot(vWp.xz, vec2(-uWind.y, uWind.x)));
            float rip = vn(q*vec2(.9, 3.4)) *.6 + vn(q*vec2(2.6, 9.))*.4;       // wind-packed ripples
            diffuseColor.rgb *= .9 + .12*rip;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), .5*uBlow*snakes(q, uTime)); }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          { vec3 V = normalize(cameraPosition - vWp); float dd = length(cameraPosition - vWp);
            vec2 sp = vWp.xz*42.; vec2 ci = floor(sp); float hh = h21(ci);
            float g = step(.975, hh)*pow(max(0., sin(hh*97. + dot(V, vec3(37., 11., 23.))*7.)), 14.);
            g *= (1. - smoothstep(.25, .5, length(fract(sp) - .5)))*(1. - smoothstep(7., 22., dd));
            totalEmissiveRadiance += uGlint*g; }`,
        );
    };
    mat.customProgramCacheKey = () => 'aurora-snow';
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.castShadow = false;
    m.userData.dyn = true;
    m.layers.enable(1);
    scene.add(m);
    out.snowMat = mat;
  }

  // ---------------------------------------------------------------- the ice
  // cracks: R = sharp fracture lines, G = the same seen deeper (wide and soft), B = trapped bubbles
  const crackTex = tex(
    1024,
    1024,
    (g, w, h) => {
      const r = makeRnd(77);
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter';
      g.lineCap = g.lineJoin = 'round';
      const paths = [];
      const walk = (x, y, a, len, depth) => {
        const p = [[x, y]];
        for (let s = 0; s < len; s += 9) {
          a += (r() - 0.5) * 0.5;
          if (r() < 0.05) a += (r() - 0.5) * 1.6;
          x += Math.cos(a) * 9;
          y += Math.sin(a) * 9;
          p.push([x, y]);
          if (depth < 2 && r() < 0.035) walk(x, y, a + (r() < 0.5 ? 1 : -1) * (0.6 + r() * 0.9), len * (0.25 + r() * 0.3), depth + 1);
        }
        paths.push({ p, depth });
      };
      for (let i = 0; i < 15; i++) walk(r() * w, r() * h, r() * 6.283, 380 + r() * 900, 0);
      const stroke = (p, style, lw) => {
        g.strokeStyle = style;
        g.lineWidth = lw;
        for (let ox = -1; ox <= 1; ox++)
          for (let oy = -1; oy <= 1; oy++) {
            g.beginPath();
            p.forEach((q, i) => (i ? g.lineTo(q[0] + ox * w, q[1] + oy * h) : g.moveTo(q[0] + ox * w, q[1] + oy * h)));
            g.stroke();
          }
      };
      paths.forEach(({ p, depth }) => {
        const k = depth ? 0.6 : 1;
        stroke(p, `rgba(255,0,0,${0.85 * k})`, depth ? 1 : 1.6);
        stroke(p, `rgba(255,0,0,${0.2 * k})`, 4);
        [22, 14, 8].forEach((lw, i) => stroke(p, `rgba(0,255,0,${(0.07 + i * 0.05) * k})`, lw));
      });
      for (let c = 0; c < 46; c++) {
        const cx = r() * w,
          cy = r() * h,
          n = 6 + r() * 34,
          sp = 10 + r() * 46;
        for (let i = 0; i < n; i++) {
          const x = cx + (r() + r() - 1) * sp,
            y = cy + (r() + r() - 1) * sp,
            rad = 0.8 + r() * r() * 5;
          g.fillStyle = `rgba(0,0,255,${0.25 + r() * 0.55})`;
          g.beginPath();
          g.arc(x, y, rad, 0, 6.283);
          g.fill();
        }
      }
    },
    [1, 1],
  );
  crackTex.colorSpace = THREE.NoColorSpace;
  ctx.track(crackTex);

  const tier = ctx.quality.tier;
  const rres = tier === 'high' ? 512 : tier === 'mid' ? 384 : 256;
  const ex = ctx.renderer.extensions;
  const hdr = ex.has('EXT_color_buffer_float') || ex.has('EXT_color_buffer_half_float');
  const reflRT = ctx.track(
    new THREE.WebGLRenderTarget(rres, rres, {
      type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      depthBuffer: true,
    }),
  );
  const uRefl = { value: reflRT.texture },
    uReflMat = { value: new THREE.Matrix4() },
    uReflGain = { value: 1 },
    uCrack = { value: crackTex };
  {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: U.uTime, uBlow: U.uBlow, uWind: U.uWind, uRefl, uReflMat, uReflGain, uCrack, uGlint: U.uGlint, uHoles: U.uHoles });
      WP_VERT(sh);
      sh.vertexShader = sh.vertexShader
        .replace('varying vec3 vWp;', 'varying vec3 vWp; varying vec4 vRc; uniform mat4 uReflMat;')
        .replace('vNw = normalize', 'vRc = uReflMat*vec4(vWp, 1.); vNw = normalize');
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWp; varying vec4 vRc; uniform float uTime, uBlow, uReflGain; uniform vec2 uWind; uniform vec3 uGlint; uniform vec4 uHoles[2];
          uniform sampler2D uRefl, uCrack;
          float gCover, gFrost, gCrack;
          ${GLSL_NOISE}
          ${DRIFT}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          { vec2 p = vWp.xz; float dd = length(cameraPosition - vWp);
            vec3 V = normalize(cameraPosition - vWp);
            float a = p.y + 17.;
            float xs = .2 + (a > 0. ? .03 : .012)*a*a + .5*sin(p.y*.45 + 1.) + .25*sin(p.y*1.1);
            float L = max(p.x - xs, 6. - length(vec2(p.x - (${ISLE.x.toFixed(1)}), (p.y - (${ISLE.z.toFixed(1)}))*.8)));
            vec2 q = vec2(dot(p, uWind), dot(p, vec2(-uWind.y, uWind.x)));
            float lodf = smoothstep(60., 260., dd);
            float sn = vn(q*vec2(.05, .16) + 3.)*.55 + vn(q*vec2(.17, .5) + 11.)*.3 + mix(vn(q*vec2(.7, 1.7)), .5, lodf)*.15;
            float cover = smoothstep(.545, .6, sn + .4*smoothstep(-3.2, -.2, L) - .08*smoothstep(9., 3., dd));
            cover = mix(cover, .42, smoothstep(140., 600., dd));
            // trodden and swept places: the fishing holes
            for (int i = 0; i < 2; i++) { float hd = length(p - uHoles[i].xy); cover *= smoothstep(uHoles[i].z*.5, uHoles[i].z, hd); }
            float drift = uBlow*snakes(q, uTime)*(1. - .5*lodf);
            float frost = smoothstep(.4, .8, vn(p*.55 + 7.)*.6 + vn(p*2.3)*.4);
            // cracks, twice: at the surface and, displaced by the view, deeper in the clear ice
            vec2 par = V.xz/max(V.y, .22);
            vec2 uv1 = p*.06, uv2 = mat2(.8, .6, -.6, .8)*p*.017;
            float cFade = 1. - smoothstep(30., 110., dd);
            vec3 k1 = texture2D(uCrack, uv1).rgb, k1d = texture2D(uCrack, uv1 - par*.012).rgb, k2 = texture2D(uCrack, uv2).rgb, k2d = texture2D(uCrack, uv2 - par*.004).rgb;
            float crack = max(k1.r*cFade, k2.r*.9);
            float deep = max(k1d.g*cFade, k2d.g)*.6 + k1d.b*cFade*.5;
            vec3 ice = mix(vec3(.010, .034, .058), vec3(.035, .10, .14), vn(p*.07 + 1.)*.7 + frost*.3);
            ice += vec3(.30, .46, .52)*deep*.2 + vec3(.75, .88, .95)*crack*.17 + vec3(.5, .6, .66)*frost*.14;
            for (int i = 0; i < 2; i++) { float hd = length(p - uHoles[i].xy); ice = mix(ice, vec3(.004, .012, .02), (1. - smoothstep(uHoles[i].w*.82, uHoles[i].w, hd))); }
            vec3 snow = vec3(.9, .935, .975)*(.9 + .12*(vn(q*vec2(.9, 3.4))*.6 + vn(q*vec2(2.6, 9.))*.4));
            float cv = max(cover, drift*.85);
            diffuseColor.rgb = mix(ice, snow, cv);
            gCover = cv; gFrost = frost; gCrack = max(crack, deep*.5); }`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.16 + .3*gFrost, .95, gCover);')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          { vec3 V = normalize(cameraPosition - vWp); vec2 p = vWp.xz; float dd = length(cameraPosition - vWp);
            vec2 ruv = vRc.xy/vRc.w;
            vec2 wob = (vec2(vn(p*1.1 + 2.), vn(p*1.1 + 31.)) - .5)*.018 + (vec2(vn(p*5. + 4.), vn(p*5. + 17.)) - .5)*.006;
            wob *= 1. - smoothstep(20., 120., dd);
            float lod = .6 + 2.6*gFrost + 1.5*gCrack;
            vec3 r = vec3(0.);
            for (int i = 0; i < 4; i++) { float o = (float(i) - 1.5); r += textureLod(uRefl, ruv + wob + vec2(0., o*.012*(1. + gFrost)), lod + abs(o)*.4).rgb; }
            r *= .25;
            float fres = mix(.3, 1., pow(1. - max(V.y, 0.), 4.));
            totalEmissiveRadiance += r*fres*(1. - gCover)*(1. - .55*gFrost)*(1. - .5*gCrack)*uReflGain;
            // snow sparkle on the covered patches
            vec2 sp = p*42.; float hh = h21(floor(sp));
            float g = step(.975, hh)*pow(max(0., sin(hh*97. + dot(V, vec3(37., 11., 23.))*7.)), 14.);
            g *= (1. - smoothstep(.25, .5, length(fract(sp) - .5)))*(1. - smoothstep(7., 22., dd));
            totalEmissiveRadiance += uGlint*g*gCover; }`,
        );
    };
    mat.customProgramCacheKey = () => 'aurora-ice';
    const g = new THREE.PlaneGeometry(6400, 6400, 1, 1);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.userData.dyn = true;
    scene.add(m);
    out.ice = m;
  }

  // the mirrored camera that draws layer 1 into the reflection texture
  const rc = new THREE.PerspectiveCamera();
  rc.matrixAutoUpdate = false;
  rc.layers.set(1);
  const FLIP = new THREE.Matrix4().makeScale(1, -1, 1),
    BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  out.uReflGain = uReflGain;
  out.renderReflection = (camera, keyLight) => {
    camera.updateMatrixWorld();
    rc.matrix.copy(FLIP).multiply(camera.matrixWorld).multiply(FLIP);
    rc.matrixWorld.copy(rc.matrix);
    rc.matrixWorldInverse.copy(rc.matrix).invert();
    rc.projectionMatrix.copy(camera.projectionMatrix);
    rc.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    uReflMat.value.copy(BIAS).multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse);
    const r = ctx.renderer,
      prev = r.getRenderTarget(),
      nu = keyLight.shadow.needsUpdate;
    keyLight.shadow.needsUpdate = false; // the shadow map belongs to the main view (layer 0 casters)
    r.setRenderTarget(reflRT);
    r.render(scene, rc);
    r.setRenderTarget(prev);
    keyLight.shadow.needsUpdate = nu;
  };

  // ---------------------------------------------------------------- the range
  {
    const A = [];
    for (let a = -24; a <= 24.001; a += 0.15) A.push(a);
    for (let a = 24.3, st = 0.3; a <= 66; a += st, st *= 1.12) {
      A.push(a);
      A.unshift(-a);
    }
    const R = [];
    for (let j = 0; j <= 58; j++) {
      const u = j / 58;
      R.push(336 + 2400 * (0.45 * u + 0.55 * u * u));
    }
    const na = A.length,
      nr = R.length;
    const pos = new Float32Array(na * nr * 3),
      nor = new Float32Array(na * nr * 3);
    for (let j = 0; j < nr; j++)
      for (let i = 0; i < na; i++) {
        const x = Math.sin(A[i] * RAD) * R[j],
          z = -Math.cos(A[i] * RAD) * R[j],
          k = j * na + i,
          e = Math.max(5, R[j] * 0.004);
        pos[k * 3] = x;
        pos[k * 3 + 1] = MH(x, z) - (j === 0 ? 1.5 : 0);
        pos[k * 3 + 2] = z;
        const nx = MH(x - e, z) - MH(x + e, z),
          nz = MH(x, z - e) - MH(x, z + e),
          l = Math.hypot(nx, 2 * e, nz);
        nor[k * 3] = nx / l;
        nor[k * 3 + 1] = (2 * e) / l;
        nor[k * 3 + 2] = nz / l;
      }
    const idx = [];
    for (let j = 0; j < nr - 1; j++)
      for (let i = 0; i < na - 1; i++) {
        const a = j * na + i,
          b = a + 1,
          c = a + na,
          d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uAlpen: U.uAlpen });
      WP_VERT(sh);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vNw; uniform vec3 uAlpen; float gSnow;\n${GLSL_NOISE}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          { vec3 Nw = normalize(vNw); float alt = vWp.y; vec2 p = vWp.xz;
            float nA = vn(p*.011)*.5 + vn(p*.043 + 3.)*.3 + vn(p*.17 + 9.)*.2;
            float rock = smoothstep(.80, .58, Nw.y + (nA - .5)*.42)*smoothstep(18., 80., alt + nA*50.);
            vec3 rockC = mix(vec3(.085, .095, .12), vec3(.21, .2, .215), vn(p*.035 + alt*.03));
            vec3 snowC = vec3(.88, .92, .98)*(.9 + .14*nA);
            float forest = smoothstep(62., 22., alt + (vn(p*.016 + 5.) - .5)*60.)*smoothstep(.2, .6, Nw.y);
            vec3 forC = mix(vec3(.028, .05, .045), vec3(.42, .47, .5), smoothstep(.35, .9, vn(p*.11)*.6 + vn(p*.45)*.4)*.55);
            gSnow = (1. - rock)*(1. - forest);
            diffuseColor.rgb = mix(mix(snowC, rockC, rock), forC, forest); }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uAlpen*gSnow*smoothstep(70., 230., vWp.y)*(.35 + .65*max(0., normalize(vNw).x*.6 + .5));',
        );
    };
    mat.customProgramCacheKey = () => 'aurora-range';
    const m = new THREE.Mesh(g, mat);
    m.userData.dyn = true;
    m.userData.noAO = true;
    m.layers.enable(1);
    m.frustumCulled = false;
    scene.add(m);
    out.rangeTris = idx.length / 3;
  }

  // ---------------------------------------------------------------- tree line along the far shore
  {
    const t = tex(
      1024,
      128,
      (g, w, h) => {
        const r = makeRnd(909);
        g.clearRect(0, 0, w, h);
        for (let i = 0; i < 150; i++) {
          const x = r() * w,
            th = h * (0.3 + 0.68 * r() * r() + (i > 120 ? 0.1 : 0)),
            bw = th * (0.13 + r() * 0.07),
            sh = 20 + r() * 26;
          for (let ox = -1; ox <= 1; ox++) {
            const X = x + ox * w;
            g.fillStyle = `rgb(${sh * 0.7},${sh},${sh * 0.82})`;
            g.beginPath();
            g.moveTo(X, h - th);
            const tiers = 7;
            for (let k = 1; k <= tiers; k++) {
              const yy = h - th + (th * k) / tiers,
                ww = (bw * k) / tiers;
              g.lineTo(X + ww * 1.25, yy - 1);
              g.lineTo(X + ww * 0.7, yy);
            }
            g.lineTo(X, h + 2);
            for (let k = tiers; k >= 1; k--) {
              const yy = h - th + (th * k) / tiers,
                ww = (bw * k) / tiers;
              g.lineTo(X - ww * 0.7, yy);
              g.lineTo(X - ww * 1.25, yy - 1);
            }
            g.closePath();
            g.fill();
            // snow lying on the boughs
            g.fillStyle = `rgba(215,228,240,${0.55 + r() * 0.35})`;
            for (let k = 1; k <= tiers; k++) {
              const yy = h - th + (th * (k - 0.45)) / tiers,
                ww = (bw * k) / tiers;
              g.fillRect(X - ww * 0.75, yy, ww * 1.5, Math.max(1.2, th * 0.035));
            }
          }
        }
      },
      [1, 1],
    );
    const seg = 90,
      pos = [],
      uv = [],
      idx = [];
    for (let i = 0; i <= seg; i++) {
      const a = (-66 + (132 * i) / seg) * RAD,
        r = 352 + 10 * Math.sin(i * 0.7);
      const x = Math.sin(a) * r,
        z = -Math.cos(a) * r,
        y = MH(x, z);
      pos.push(x, y - 1, z, x, y + 15, z);
      uv.push(i * 0.21, 0, i * 0.21, 1);
      if (i < seg) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const na = g.attributes.normal;
    for (let i = 0; i < na.count; i++) na.setXYZ(i, na.getX(i) * 0.5, 0.8, na.getZ(i) * 0.5);
    const mat = new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide });
    const m = new THREE.Mesh(g, mat);
    m.userData.dyn = true;
    m.userData.noAO = true;
    m.layers.enable(1);
    scene.add(m);
  }

  // ---------------------------------------------------------------- spruces
  const mkFlora = () => ({ p: [], c: [] });
  const near = mkFlora(),
    far = mkFlora();
  const tri = (F, a, b, c, ca, cb, cc) => {
    F.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    F.c.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
  };
  const SNOW = [0.93, 0.955, 1.0],
    BARK = [0.13, 0.095, 0.075];
  /** One snow-loaded spruce. lod 0: every bough; 1: a far tree. */
  function spruce(F, x, y, z, hgt, rnd, lod) {
    const tiers = Math.round(hgt * (lod ? 1.05 : 2.3)),
      segs = lod ? 2 : 4,
      R = hgt * (0.15 + rnd() * 0.05),
      snowAmt = 0.72 + rnd() * 0.28,
      lean = (rnd() - 0.5) * 0.06,
      hue = rnd();
    const green = [0.04 + 0.025 * hue, 0.105 + 0.04 * hue, 0.07 + 0.015 * hue];
    const cx = (yy) => x + lean * yy,
      top = y + hgt;
    // trunk
    const tr = hgt * 0.022 + 0.03;
    for (let s = 0; s < 5; s++) {
      const a0 = (s / 5) * 6.283,
        a1 = ((s + 1) / 5) * 6.283;
      const p0 = [x + Math.cos(a0) * tr, y - 0.4, z + Math.sin(a0) * tr],
        p1 = [x + Math.cos(a1) * tr, y - 0.4, z + Math.sin(a1) * tr],
        pt = [cx(hgt * 0.9), y + hgt * 0.9, z];
      tri(F, p0, pt, p1, BARK, BARK, BARK);
    }
    // the leader: a thin snowy spike
    for (let s = 0; s < 4; s++) {
      const a0 = (s / 4) * 6.283,
        a1 = ((s + 1) / 4) * 6.283,
        rr = 0.05 + hgt * 0.012,
        yb = y + hgt * 0.86;
      tri(F, [cx(hgt * 0.86) + Math.cos(a0) * rr, yb, z + Math.sin(a0) * rr], [cx(hgt), top, z], [cx(hgt * 0.86) + Math.cos(a1) * rr, yb, z + Math.sin(a1) * rr], green, SNOW, green);
    }
    let phase = rnd() * 6.283;
    for (let t = 0; t < tiers; t++) {
      const u = (t + 0.3 * rnd()) / tiers, // 0 bottom .. 1 top
        yy = hgt * (0.1 + 0.84 * u),
        rad = (R * Math.pow(1 - u, 0.8) + 0.1) * (0.8 + 0.4 * rnd()),
        nb = lod ? 4 : u > 0.8 ? 4 : 5 + ((rnd() * 2) | 0);
      phase += 0.9 + rnd();
      for (let b = 0; b < nb; b++) {
        const az = phase + (b / nb) * 6.283 + (rnd() - 0.5) * 0.5,
          len = rad * (0.75 + 0.5 * rnd()),
          tilt = lerp(-0.42, 0.5, u) + (rnd() - 0.5) * 0.25, // low boughs hang, high ones reach up
          droop = lerp(0.55, 0.12, u) * snowAmt,
          bw = len * (0.36 + 0.14 * rnd()),
          dx = Math.cos(az),
          dz = Math.sin(az),
          sn = snowAmt * (0.75 + 0.25 * rnd());
        const ridgeC = [lerp(green[0] * 1.6, SNOW[0], sn), lerp(green[1] * 1.6, SNOW[1], sn), lerp(green[2] * 1.6, SNOW[2], sn)];
        const edgeC = [green[0] * (0.7 + 0.6 * rnd()), green[1] * (0.7 + 0.6 * rnd()), green[2]];
        let pr = null,
          pa = null,
          pb = null;
        for (let k = 0; k <= segs; k++) {
          const s = k / segs,
            jag = k === segs ? 0 : (k % 2 ? 0.6 : 1) * Math.pow(1 - s, 0.6),
            w = bw * jag,
            out_ = len * s,
            h = yy + len * (tilt * s - droop * s * s + 0.16 * s * s * s);
          const px = cx(yy) + dx * out_,
            pz = z + dz * out_;
          // a steep tent: snow along the ridge, the twigs hanging from both edges
          const hang = w * (0.75 + 0.35 * ((k * 7 + b) % 3)) + 0.03;
          const r_ = [px, y + h + w * 0.2 + 0.03, pz],
            a = [px - dz * w, y + h - hang, pz + dx * w],
            c = [px + dz * w, y + h - hang, pz - dx * w];
          if (pr) {
            tri(F, pr, a, pa, ridgeC, edgeC, edgeC);
            tri(F, pr, r_, a, ridgeC, ridgeC, edgeC);
            tri(F, pr, pb, c, ridgeC, edgeC, edgeC);
            tri(F, pr, c, r_, ridgeC, edgeC, ridgeC);
          }
          pr = r_;
          pa = a;
          pb = c;
        }
      }
    }
  }
  const lerp = (a, b, k) => a + (b - a) * k;
  const rnd = makeRnd(4242);
  // hand-placed around the cabin
  const HERO = [
    [9.6, -24.5, 10.5],
    [7.2, -27.5, 8.6],
    [12.5, -21, 9.4],
    [11.4, -28.5, 11.5],
    [14.6, -25.5, 7.8],
    [1.6, -23.6, 3.4],
    [3.0, -25.4, 5.6],
    [9.2, -15.2, 6.8],
    [12.2, -14.2, 8.8],
    [5.4, -31, 9.2],
    [10.5, -33.5, 10],
    [8, -36.5, 7.5],
  ];
  HERO.forEach(([x, z, h]) => spruce(near, x, H(x, z), z, h, rnd, 0));
  out.trees = HERO.map(([x, z, h]) => ({ x, z, h }));
  // the wood that covers the shore behind
  let placed = 0;
  for (let i = 0; i < 2600 && placed < ctx.quality.count(110); i++) {
    const z = -24 - rnd() * 250,
      x = 2 + rnd() * 150,
      L = inland(x, z);
    if (L < 2.5 || Math.hypot(x - CAB.x, z - CAB.z) < 19) continue;
    if (x > 0.62 * (12 - z) + 12) continue; // never in the portrait frame, hardly in a landscape one
    if (n2(x * 0.06 + 3, z * 0.06) < 0.34 + 0.25 * rnd()) continue;
    spruce(far, x, H(x, z), z, 5.5 + rnd() * 6.5, rnd, 1);
    placed++;
  }
  // the islet
  [
    [0, 0, 7.5],
    [-2.2, 1.4, 5.6],
    [2.1, -1.2, 6.4],
    [1.2, 2.3, 4.2],
    [-1.4, -2.4, 4.8],
    [3.8, 1.5, 3.2],
  ].forEach(([dx, dz, h]) => spruce(far, ISLE.x + dx, H(ISLE.x + dx, ISLE.z + dz), ISLE.z + dz, h, rnd, 1));
  const floraMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  const mk = (F, cast) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(F.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(F.c, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, floraMat);
    m.castShadow = cast;
    m.receiveShadow = cast;
    m.userData.dyn = true;
    if (!cast) m.userData.noAO = true;
    m.layers.enable(1);
    scene.add(m);
    return F.p.length / 9;
  };
  out.floraTris = [mk(near, true), mk(far, false)];
  return out;
}
