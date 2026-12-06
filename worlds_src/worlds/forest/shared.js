// Forest: shared maths, the canvas textures and the one material patch every lit surface goes through.
import * as THREE from 'three';
import { tex, GLSL_NOISE, makeRnd } from '../../kit.js';

// ---------- deterministic value noise (CPU side: layout, terrain, vertex paint)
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
export const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------- the land: a shallow valley with a meandering stream running towards the camera
export const SLOPE = 0.018;
export const streamX = (z) => 1.2 + 1.1 * Math.sin(z * 0.14 + 0.2) + 0.7 * Math.sin(z * 0.06 + 2.6);
export const streamHalf = (z) => 1.12 + 0.28 * Math.sin(z * 0.31 + 1.3);
export const waterY = (z) => -z * SLOPE - 0.2;
const FLATS = [
  [-1.3, 0.3, 2.3, 0.14], // tent pitch
  [-0.35, 3.4, 1.9, 0.1], // fire ring and stump
];
export const H = (x, z) => {
  const d = Math.abs(x - streamX(z)),
    hw = streamHalf(z);
  let h = -z * SLOPE;
  let land = 0.3 * Math.sin(x * 0.5 + 1) * Math.cos(z * 0.43) + 0.14 * Math.sin(x * 1.3 + z * 0.9) + 0.5 * (fbm(x * 0.21 + 7, z * 0.21) - 0.5);
  land += 0.05 * Math.pow(Math.max(0, d - 2.5), 1.35);
  land = Math.min(land, 7);
  for (const f of FLATS) {
    const k = 1 - sm(f[2] * 0.55, f[2], Math.hypot(x - f[0], z - f[1]));
    land = land * (1 - k) + f[3] * k;
  }
  const bank = sm(hw * 0.5, hw * 1.35, d);
  h += land * bank + 0.06 * bank;
  h -= 0.5 * (1 - bank) * (0.75 + 0.25 * n2(x * 1.7, z * 1.7));
  return h;
};

// ---------- canvas textures
const wrapDraw = (g, w, h, x, y, r, fn) => {
  for (let ox = -1; ox <= 1; ox++)
    for (let oy = -1; oy <= 1; oy++) {
      const X = x + ox * w,
        Y = y + oy * h;
      if (X < -r || X > w + r || Y < -r || Y > h + r) continue;
      fn(X, Y);
    }
};
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

export function makeTextures() {
  const T = {};
  // forest floor: duff, needles, twigs, moss freckles
  T.floor = tex(
    512,
    512,
    (g, w, h) => {
      const r = makeRnd(101);
      g.fillStyle = '#c4bcae';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const x = r() * w,
          y = r() * h,
          rad = 6 + r() * 26,
          l = 52 + r() * 34;
        wrapDraw(g, w, h, x, y, rad, (X, Y) => {
          const gr = g.createRadialGradient(X, Y, 0, X, Y, rad);
          gr.addColorStop(0, hsl(30 + r() * 20, 10, l, 0.35));
          gr.addColorStop(1, hsl(30, 10, l, 0));
          g.fillStyle = gr;
          g.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
        });
      }
      g.lineCap = 'round';
      for (let i = 0; i < 5200; i++) {
        const x = r() * w,
          y = r() * h,
          a = r() * 6.283,
          len = 5 + r() * 11;
        g.strokeStyle = hsl(22 + r() * 22, 30 + r() * 30, 42 + r() * 42, 0.75);
        g.lineWidth = 0.7 + r() * 0.9;
        wrapDraw(g, w, h, x, y, len, (X, Y) => {
          g.beginPath();
          g.moveTo(X, Y);
          g.lineTo(X + Math.cos(a) * len, Y + Math.sin(a) * len);
          g.stroke();
        });
      }
      for (let i = 0; i < 60; i++) {
        let x = r() * w,
          y = r() * h,
          a = r() * 6.283;
        const len = 18 + r() * 50;
        g.strokeStyle = hsl(25, 22, 22 + r() * 16, 0.9);
        g.lineWidth = 1.4 + r() * 1.8;
        g.beginPath();
        g.moveTo(x, y);
        for (let s = 0; s < len; s += 6) {
          a += (r() - 0.5) * 0.5;
          x += Math.cos(a) * 6;
          y += Math.sin(a) * 6;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      for (let i = 0; i < 2600; i++) {
        const x = r() * w,
          y = r() * h,
          rad = 0.8 + r() * 2.2;
        g.fillStyle = r() < 0.5 ? hsl(0, 0, 18 + r() * 20, 0.5) : hsl(40, 12, 60 + r() * 25, 0.5);
        g.beginPath();
        g.arc(x, y, rad, 0, 6.283);
        g.fill();
      }
    },
    [1, 1],
  );
  // deep-furrowed old bark, tiles both ways
  T.bark = tex(
    256,
    512,
    (g, w, h) => {
      const r = makeRnd(202);
      g.fillStyle = '#b9ac9c';
      g.fillRect(0, 0, w, h);
      g.lineCap = 'round';
      const stroke = (n, wMin, wMax, lMin, lMax, style) => {
        for (let i = 0; i < n; i++) {
          const x0 = r() * w,
            y0 = r() * h,
            len = lMin + r() * (lMax - lMin),
            lw = wMin + r() * (wMax - wMin),
            ph = r() * 9,
            col = style(r);
          for (let ox = -1; ox <= 1; ox++)
            for (let oy = -1; oy <= 1; oy++) {
              g.strokeStyle = col;
              g.lineWidth = lw;
              g.beginPath();
              for (let s = 0; s <= len; s += 8) {
                const X = x0 + ox * w + Math.sin(s * 0.03 + ph) * 5 + Math.sin(s * 0.11 + ph * 2) * 1.6,
                  Y = y0 + oy * h + s;
                s === 0 ? g.moveTo(X, Y) : g.lineTo(X, Y);
              }
              g.stroke();
            }
        }
      };
      stroke(70, 6, 15, 120, 420, (q) => hsl(24, 14, 74 + q() * 20, 0.6)); // ridges
      stroke(120, 2, 6, 80, 380, (q) => hsl(18, 20, 16 + q() * 14, 0.9)); // fissures
      stroke(260, 0.6, 1.6, 20, 120, (q) => hsl(22, 12, 20 + q() * 50, 0.5)); // fibres
      for (let i = 0; i < 1500; i++) {
        g.fillStyle = hsl(25, 10, 20 + r() * 60, 0.3);
        g.fillRect(r() * w, r() * h, 1 + r() * 2, 2 + r() * 7);
      }
    },
    [1, 1],
  );
  // growth rings for stump tops and sawn ends
  T.rings = tex(256, 256, (g, w) => {
    const r = makeRnd(303),
      c = w / 2;
    g.fillStyle = '#6a5038';
    g.fillRect(0, 0, w, w);
    for (let rad = c - 6; rad > 1; rad -= 1.5 + r() * 2.6) {
      g.strokeStyle = hsl(30 + r() * 8, 42, 56 + r() * 22 - (rad / c) * 10);
      g.lineWidth = 2.6;
      g.beginPath();
      for (let a = 0; a <= 6.4; a += 0.12) {
        const rr = rad * (1 + 0.035 * Math.sin(a * 3 + 1) + 0.02 * Math.sin(a * 7));
        const X = c + Math.cos(a) * rr,
          Y = c + Math.sin(a) * rr;
        a === 0 ? g.moveTo(X, Y) : g.lineTo(X, Y);
      }
      g.stroke();
    }
    g.strokeStyle = 'rgba(30,20,12,.8)';
    for (let i = 0; i < 9; i++) {
      const a = r() * 6.283,
        l0 = r() * 30,
        l1 = 60 + r() * 60;
      g.lineWidth = 0.8 + r() * 1.6;
      g.beginPath();
      g.moveTo(c + Math.cos(a) * l0, c + Math.sin(a) * l0);
      g.lineTo(c + Math.cos(a + 0.04) * l1, c + Math.sin(a + 0.04) * l1);
      g.stroke();
    }
  });
  // one flat conifer spray: a twig, side twigs and needles (root at the bottom centre)
  T.bough = tex(512, 512, (g, w, h) => {
    const r = makeRnd(404);
    g.lineCap = 'round';
    const needles = (x0, y0, x1, y1, len, hue) => {
      const dx = x1 - x0,
        dy = y1 - y0,
        L = Math.hypot(dx, dy),
        ux = dx / L,
        uy = dy / L;
      for (let s = 0; s < L; s += 2.2) {
        for (const side of [-1, 1]) {
          const a = Math.atan2(uy, ux) + side * (0.75 + r() * 0.4),
            l = len * (0.7 + r() * 0.5) * (1 - 0.45 * (s / L));
          g.strokeStyle = hsl(hue + r() * 22, 42 + r() * 22, 16 + r() * 22 + 14 * (s / L));
          g.lineWidth = 1.5 + r() * 0.9;
          g.beginPath();
          g.moveTo(x0 + ux * s, y0 + uy * s);
          g.lineTo(x0 + ux * s + Math.cos(a) * l, y0 + uy * s + Math.sin(a) * l);
          g.stroke();
        }
      }
    };
    const twig = (x, y, a, len, depth) => {
      const segs = 6;
      let px = x,
        py = y;
      const bend = (r() - 0.5) * 0.5;
      for (let i = 1; i <= segs; i++) {
        const aa = a + bend * (i / segs);
        const nx = px + (Math.cos(aa) * len) / segs,
          ny = py + (Math.sin(aa) * len) / segs;
        needles(px, py, nx, ny, depth === 0 ? 15 : 12, 100 + depth * 6);
        if (depth < 2 && i < segs) {
          const side = i % 2 ? 1 : -1;
          twig(nx, ny, aa + side * (0.62 + r() * 0.25), len * (0.56 - 0.07 * i) * (0.8 + r() * 0.4), depth + 1);
          if (depth === 0) twig(nx, ny, aa - side * (0.62 + r() * 0.25), len * (0.5 - 0.06 * i) * (0.8 + r() * 0.4), depth + 1);
        }
        g.strokeStyle = '#3d2a1c';
        g.lineWidth = depth === 0 ? 4.5 - i * 0.5 : 1.6;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(nx, ny);
        g.stroke();
        px = nx;
        py = ny;
      }
    };
    twig(w / 2, h - 2, -Math.PI / 2, h * 0.93, 0);
  });
  // a sword-fern frond: rachis with tapering toothed pinnae
  T.fern = tex(128, 512, (g, w, h) => {
    const r = makeRnd(505),
      c = w / 2;
    for (let y = h - 26; y > 8; y -= 7.2) {
      const t = 1 - y / h; // 0 at the root, 1 at the tip
      const len = w * 0.47 * Math.pow(Math.sin(Math.min(1, t * 1.12 + 0.1) * Math.PI), 0.55) * (0.9 + r() * 0.15);
      for (const side of [-1, 1]) {
        g.save();
        g.translate(c, y);
        g.rotate(side * (Math.PI / 2 - 0.3 - t * 0.25));
        const gr = g.createLinearGradient(0, 0, 0, -len);
        const hue = 92 + r() * 16;
        gr.addColorStop(0, hsl(hue, 52, 20));
        gr.addColorStop(1, hsl(hue - 8, 58, 34 + r() * 8));
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(4.6, -len * 0.4, 0.6, -len);
        g.quadraticCurveTo(-4.2, -len * 0.4, 0, 0);
        g.fill();
        g.strokeStyle = hsl(80, 45, 44, 0.6);
        g.lineWidth = 0.6;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0.3, -len * 0.92);
        g.stroke();
        g.restore();
      }
    }
    g.strokeStyle = '#4a3a22';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(c, h);
    g.lineTo(c, 10);
    g.stroke();
  });
  // a vine-maple twig with palmate leaves
  T.leaf = tex(256, 256, (g, w, h) => {
    const r = makeRnd(606);
    const leaf = (x, y, a, s) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      const hue = 72 + r() * 30;
      const gr = g.createRadialGradient(0, -s * 0.4, 1, 0, -s * 0.4, s);
      gr.addColorStop(0, hsl(hue, 62, 46 + r() * 8));
      gr.addColorStop(1, hsl(hue + 8, 58, 30 + r() * 8));
      g.fillStyle = gr;
      g.beginPath();
      const lobes = 7;
      g.moveTo(0, 0);
      for (let i = 0; i < lobes; i++) {
        const t = i / (lobes - 1),
          aa = -Math.PI / 2 + (t - 0.5) * 3.7,
          rr = s * (0.62 + 0.38 * Math.sin(t * Math.PI));
        const am = aa - 3.7 / (lobes - 1) / 2;
        if (i > 0) g.lineTo(Math.cos(am) * rr * 0.5, Math.sin(am) * rr * 0.5);
        g.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
      }
      g.closePath();
      g.fill();
      g.strokeStyle = hsl(hue - 6, 55, 60, 0.55);
      g.lineWidth = 0.8;
      for (let i = 0; i < lobes; i++) {
        const aa = -Math.PI / 2 + (i / (lobes - 1) - 0.5) * 3.7;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.cos(aa) * s * 0.7, Math.sin(aa) * s * 0.7);
        g.stroke();
      }
      g.restore();
    };
    g.strokeStyle = '#5a3d2a';
    g.lineCap = 'round';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(w / 2, h);
    g.quadraticCurveTo(w * 0.42, h * 0.55, w * 0.55, h * 0.12);
    g.stroke();
    const spots = [
      [0.5, 0.86, -0.9, 40],
      [0.5, 0.82, 0.9, 42],
      [0.46, 0.62, -1.1, 46],
      [0.47, 0.6, 1.0, 44],
      [0.47, 0.42, -1.0, 44],
      [0.5, 0.4, 1.1, 42],
      [0.52, 0.25, -0.8, 38],
      [0.53, 0.24, 0.9, 38],
      [0.55, 0.14, 0.0, 40],
    ];
    for (const s of spots) {
      const a = s[2] + (r() - 0.5) * 0.3,
        st = 26 + r() * 10,
        x = s[0] * w + Math.sin(a) * st,
        y = s[1] * h - Math.cos(a) * st;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(s[0] * w, s[1] * h);
      g.lineTo(x, y);
      g.stroke();
      leaf(x, y, a, s[3] * (0.85 + r() * 0.3));
    }
  });
  // ground cover seen from above: wood sorrel trefoils with a few white flowers
  T.sorrel = tex(256, 256, (g, w) => {
    const r = makeRnd(707);
    for (let i = 0; i < 95; i++) {
      const a = r() * 6.283,
        d = Math.sqrt(r()) * w * 0.44,
        x = w / 2 + Math.cos(a) * d,
        y = w / 2 + Math.sin(a) * d,
        s = 9 + r() * 8,
        rot = r() * 6.283,
        hue = 96 + r() * 26,
        l = 24 + r() * 20;
      for (let k = 0; k < 3; k++) {
        const aa = rot + k * 2.094;
        g.fillStyle = hsl(hue, 55, l + k * 2);
        g.beginPath();
        g.ellipse(x + Math.cos(aa) * s * 0.55, y + Math.sin(aa) * s * 0.55, s * 0.6, s * 0.5, aa, 0, 6.283);
        g.fill();
      }
      g.fillStyle = hsl(hue, 50, l + 22, 0.7);
      g.beginPath();
      g.arc(x, y, 1.4, 0, 6.283);
      g.fill();
    }
    for (let i = 0; i < 7; i++) {
      const a = r() * 6.283,
        d = Math.sqrt(r()) * w * 0.36,
        x = w / 2 + Math.cos(a) * d,
        y = w / 2 + Math.sin(a) * d;
      for (let k = 0; k < 5; k++) {
        const aa = k * 1.2566 + i;
        g.fillStyle = '#f4f1e6';
        g.beginPath();
        g.ellipse(x + Math.cos(aa) * 4.2, y + Math.sin(aa) * 4.2, 4, 2.4, aa, 0, 6.283);
        g.fill();
      }
      g.fillStyle = '#e8c33a';
      g.beginPath();
      g.arc(x, y, 1.8, 0, 6.283);
      g.fill();
    }
  });
  // the canopy as the light sees it: bright gaps on dark. Returns the gap list so shafts can use the same holes.
  const gaps = [];
  T.gobo = tex(
    256,
    256,
    (g, w, h) => {
      const r = makeRnd(808);
      g.fillStyle = 'rgb(10,10,10)';
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter';
      const blob = (x, y, rad, a) =>
        wrapDraw(g, w, h, x, y, rad, (X, Y) => {
          const gr = g.createRadialGradient(X, Y, rad * 0.15, X, Y, rad);
          gr.addColorStop(0, `rgba(255,255,255,${a})`);
          gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr;
          g.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
        });
      for (let i = 0; i < 19; i++) {
        const x = r() * w,
          y = r() * h,
          rad = 15 + r() * 19;
        gaps.push([x / w, y / h, rad / w]);
        blob(x, y, rad, 1);
        for (let k = 0; k < 4; k++) blob(x + (r() - 0.5) * rad * 2.4, y + (r() - 0.5) * rad * 2.4, rad * (0.25 + r() * 0.4), 0.85);
      }
      for (let i = 0; i < 260; i++) blob(r() * w, r() * h, 2 + r() * 6, 0.5 + r() * 0.45);
    },
    [1, 1],
  );
  T.gobo.colorSpace = THREE.NoColorSpace;
  T.gaps = gaps;
  return T;
}

export const GOBO_SIZE = 30; // metres one gobo tile covers

/**
 * Forest surface patch for MeshStandard / MeshLambert materials.
 *   gobo   canopy light pattern multiplied into the key light (dappled pools)
 *   moss   0..1 how readily upward faces and `aMoss` vertices grow moss
 *   wet    darker and glossier while it rains
 *   leaf   0..1 backlit translucency and soft "crown" normals for alpha cards
 *   wind   'card' | 'frond' | null: rooted sway for instanced cards (root at local origin, growing along +y)
 */
export function forestPatch(mat, U, o = {}) {
  const { gobo = true, moss = 0, wet = true, leaf = 0, wind = null, windAmp = 1, mossAttr = false } = o;
  const key = ['fp', +gobo, moss, +wet, leaf, wind, windAmp, +mossAttr].join('_');
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uTime: U.uTime,
      uGust: U.uGust,
      uGobo: U.uGobo,
      uGoboU: U.uGoboU,
      uGoboV: U.uGoboV,
      uGoboAmt: U.uGoboAmt,
      uWet: U.uWet,
      uKeyDir: U.uKeyDir,
      uKeyCol: U.uKeyCol,
    });
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vWp; varying vec3 vWn; uniform float uTime; uniform float uGust;\n${mossAttr ? 'attribute float aMoss; varying float vMoss;' : ''}`,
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
            wind
              ? `vec3 ip = fm[3].xyz; float ph = ip.x*0.37 + ip.z*0.29 + ip.y*0.21;
                 float gust = (sin(uTime*0.45 + ip.x*0.09 + ip.z*0.07)*.5+.5)*0.6 + uGust;
                 float k = position.y*position.y*${(wind === 'frond' ? 0.09 : 0.035).toFixed(3)}*${Number(windAmp).toFixed(3)};
                 float sw = sin(uTime*1.3 + ph) + .45*sin(uTime*2.9 + ph*1.7);
                 transformed.z += (sw*0.5 + gust*1.4)*k; transformed.x += sw*0.35*k*sin(ph*3.);`
              : ''
          }
          vWp = (fm * vec4(transformed,1.)).xyz;
          vWn = normalize(mat3(fm) * objectNormal);
          ${mossAttr ? 'vMoss = aMoss;' : ''}
        }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWp; varying vec3 vWn; ${mossAttr ? 'varying float vMoss;' : ''}
        uniform sampler2D uGobo; uniform vec3 uGoboU, uGoboV, uKeyDir, uKeyCol; uniform float uGoboAmt, uWet, uTime;
        ${GLSL_NOISE}
        float goboAt(vec3 p){ vec2 q = vec2(dot(p,uGoboU), dot(p,uGoboV))/${GOBO_SIZE.toFixed(1)}; return mix(1., texture2D(uGobo, q).r*1.15, uGoboAmt); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${
          moss > 0
            ? `{ float mn = vn(vWp.xz*5.3 + vWp.y*3.1)*.6 + vn(vWp.xy*13. + vWp.z*9.)*.4;
                 float mk = smoothstep(.42,.62, (vWn.y*.5+.5)*${Number(moss).toFixed(2)} ${mossAttr ? '+ vMoss' : ''} + (mn-.5)*.55);
                 vec3 mc = mix(vec3(.05,.115,.018), vec3(.17,.27,.04), vn(vWp.xz*31.+vWp.y*17.)*.6 + mn*.5);
                 diffuseColor.rgb = mix(diffuseColor.rgb, mc, mk); }`
            : ''
        }
        ${wet ? 'diffuseColor.rgb *= mix(1., .7, uWet);' : ''}`,
      )
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${wet ? 'roughnessFactor *= mix(1., .42, uWet);' : ''}`)
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>\n${leaf > 0 ? 'normal = normalize(mix(normal, (viewMatrix*vec4(0.,1.,0.,0.)).xyz, .7));' : ''}`,
      );
    if (gobo) {
      const chunk = THREE.ShaderChunk.lights_fragment_begin.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= goboAt(vWp);',
      );
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', chunk);
    }
    if (leaf > 0) {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `{ vec3 vr = normalize(vWp - cameraPosition); float back = pow(max(dot(vr, uKeyDir), 0.), 2.);
           reflectedLight.directDiffuse += diffuseColor.rgb * uKeyCol * goboAt(vWp) * ${Number(leaf).toFixed(2)} * (.22 + .9*back) * vec3(1.05,1.1,.55); }
         #include <lights_fragment_end>`,
      );
    }
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
