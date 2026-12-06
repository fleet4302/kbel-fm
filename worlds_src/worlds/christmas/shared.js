// Christmas: shared maths, the land, canvas textures, the snow/dust material patches and the instancing builder.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { tex, makeRnd, hash01 } from '../../kit.js';

export const RAD = Math.PI / 180;
export const TAU = Math.PI * 2;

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

// ---------- the land: a packed-snow square, shovelled drifts at its edge, then the valley side climbing to a wooded ridge
export const TREE = { x: 0.3, z: -23, h: 10.2 };
export const SNOWMAN = { x: -0.85, z: -8.7 };
export const SLED = { x: 1.0, z: -6.9, ry: 0.5 };
const MOUNDS = [
  // x, z, radius, height
  [-2.9, -5.6, 1.5, 0.5],
  [2.7, -8.6, 1.5, 0.55],
  [-3.6, -12.2, 1.4, 0.45],
  [3.9, -12.6, 1.3, 0.4],
  [SNOWMAN.x, SNOWMAN.z, 0.9, 0.1], // the snowman's little rise
  [5.2, -19.5, 1.8, 0.5],
  [-5.6, -15.5, 1.6, 0.5],
];
export const H = (x, z) => {
  let h = 0.07 * (fbm(x * 0.35 + 3, z * 0.35) - 0.5) + 0.05 * (n2(x * 1.1, z * 1.1 + 9) - 0.5);
  for (const m of MOUNDS) {
    const d = Math.hypot(x - m[0], z - m[1]) / m[2];
    if (d < 1) h += m[3] * (1 - d * d) * (1 - d * d);
  }
  // flat where the big tree and its railway stand
  const dt = Math.hypot(x - TREE.x, z - TREE.z);
  h *= sm(4.2, 6.2, dt);
  const s = Math.max(0, -36 - z);
  if (s > 0) {
    h += 22 * (1 - Math.exp(-s / 90)) + 0.03 * s;
    h += sm(8, 60, s) * (9 * (fbm(x * 0.012 + 4, z * 0.012) - 0.5) + 3 * (fbm(x * 0.045, z * 0.045 + 7) - 0.5));
    h += 0.045 * Math.abs(x) * sm(30, 120, s);
  }
  return h;
};

// ---------- canvas textures
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

/** One spruce frond seen from above, stem along +x. Returns [colour canvas draw, snow mask draw]. */
function frond(g, w, h, r, pass) {
  const cy = h / 2;
  const env = (u) => (0.3 + 0.7 * sm(0, 0.3, u)) * Math.pow(1 - u, 0.7) * (h / 2 - 6);
  const twigs = [];
  for (let x = 14; x < w - 18; x += 15 + r() * 5) {
    const u = x / w;
    for (const sgn of [-1, 1]) {
      const L = env(u) * (0.78 + 0.3 * r());
      const a = (0.95 + 0.25 * r() - u * 0.45) * sgn;
      twigs.push([x + r() * 5, cy, a, L, 1]);
      // sub twigs
      for (const f of [0.38, 0.68]) {
        const bx = x + Math.cos(a) * L * f,
          by = cy + Math.sin(a) * L * f;
        twigs.push([bx, by, a - 0.6 * sgn, L * (0.42 - 0.2 * f), 0.7]);
        twigs.push([bx, by, a + 0.55 * sgn, L * (0.3 - 0.1 * f), 0.7]);
      }
    }
  }
  twigs.push([8, cy, 0, w - 16, 1.4]);
  if (pass === 'snow') {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    for (const t of twigs) {
      const n = Math.max(2, Math.floor(t[3] / 7));
      for (let i = 0; i < n; i++) {
        const f = (i + r() * 0.7) / n;
        if (f > 0.86 && t[4] < 1.3) continue;
        const x = t[0] + Math.cos(t[2]) * t[3] * f,
          y = t[1] + Math.sin(t[2]) * t[3] * f,
          rad = (5 + r() * 8) * t[4] * (1.1 - f * 0.5);
        const gr = g.createRadialGradient(x, y, rad * 0.2, x, y, rad);
        gr.addColorStop(0, 'rgba(255,255,255,.95)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    }
    return;
  }
  g.clearRect(0, 0, w, h);
  g.lineCap = 'round';
  // solid under-mass so the frond keeps its body when mip-mapped
  for (const t of twigs) {
    g.strokeStyle = hsl(140 + r() * 14, 34, 9 + r() * 4);
    g.lineWidth = 13 * t[4];
    g.beginPath();
    g.moveTo(t[0], t[1]);
    g.lineTo(t[0] + Math.cos(t[2]) * t[3] * 0.93, t[1] + Math.sin(t[2]) * t[3] * 0.93);
    g.stroke();
  }
  // needles
  for (const t of twigs) {
    const n = Math.floor(t[3] / 2.2);
    for (let i = 0; i < n; i++) {
      const f = i / n,
        x = t[0] + Math.cos(t[2]) * t[3] * f,
        y = t[1] + Math.sin(t[2]) * t[3] * f;
      for (const sgn of [-1, 1]) {
        const a = t[2] + sgn * (0.75 + 0.35 * r()),
          L = (7 + r() * 5) * (0.75 + 0.25 * t[4]);
        g.strokeStyle = hsl(128 + r() * 26, 30 + r() * 16, 13 + r() * 15 + f * 6);
        g.lineWidth = 1.5 + r() * 0.8;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L);
        g.stroke();
      }
    }
  }
  // woody stem
  g.strokeStyle = '#3a2a1c';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(4, cy);
  g.lineTo(w * 0.7, cy);
  g.stroke();
}

function plankTex(base, vary, n, horizontal) {
  return tex(512, 512, (g, w, h) => {
    const r = makeRnd(7 + n);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const bw = w / n;
    for (let i = 0; i < n; i++) {
      const l = 24 + r() * vary;
      g.fillStyle = hsl(22 + r() * 10, 34 + r() * 10, l);
      if (horizontal) g.fillRect(0, i * bw, w, bw - 2);
      else g.fillRect(i * bw, 0, bw - 2, h);
      // grain
      for (let k = 0; k < 26; k++) {
        g.strokeStyle = hsl(20, 30, l + (r() - 0.6) * 9, 0.5);
        g.lineWidth = 0.8;
        g.beginPath();
        if (horizontal) {
          const y = i * bw + r() * (bw - 3);
          g.moveTo(0, y);
          g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 5, w * 0.7, y + (r() - 0.5) * 5, w, y);
        } else {
          const x = i * bw + r() * (bw - 3);
          g.moveTo(x, 0);
          g.bezierCurveTo(x + (r() - 0.5) * 5, h * 0.3, x + (r() - 0.5) * 5, h * 0.7, x, h);
        }
        g.stroke();
      }
      // knots
      if (r() < 0.6) {
        const kx = horizontal ? r() * w : i * bw + bw / 2,
          ky = horizontal ? i * bw + bw / 2 : r() * h;
        g.fillStyle = 'rgba(30,16,8,.55)';
        g.beginPath();
        g.ellipse(kx, ky, horizontal ? 7 : 3.5, horizontal ? 3.5 : 7, 0, 0, 7);
        g.fill();
      }
      g.fillStyle = 'rgba(8,4,2,.75)';
      if (horizontal) g.fillRect(0, (i + 1) * bw - 2.5, w, 2.5);
      else g.fillRect((i + 1) * bw - 2.5, 0, 2.5, h);
    }
  });
}

/** Lit-window atlas: 4 x 2 house windows on the top half, two shop displays and the chapel window below. */
function windowAtlas() {
  return tex(1024, 1024, (g) => {
    const r = makeRnd(77);
    g.fillStyle = '#000';
    g.fillRect(0, 0, 1024, 1024);
    const room = (x, y, w, h, hue) => {
      const gr = g.createRadialGradient(x + w * 0.5, y + h * 0.42, 4, x + w * 0.5, y + h * 0.5, w * 0.85);
      gr.addColorStop(0, hsl(hue + 8, 100, 80));
      gr.addColorStop(0.5, hsl(hue, 92, 60));
      gr.addColorStop(1, hsl(hue - 8, 80, 36));
      g.fillStyle = gr;
      g.fillRect(x, y, w, h);
    };
    const frost = (x, y, w, h) => {
      for (const [cx, cy] of [
        [x, y + h],
        [x + w, y + h],
        [x, y],
        [x + w, y],
      ]) {
        const rad = w * (cy > y ? 0.3 : 0.17);
        const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
        gr.addColorStop(0, 'rgba(235,245,255,.75)');
        gr.addColorStop(1, 'rgba(235,245,255,0)');
        g.fillStyle = gr;
        g.fillRect(x, y, w, h);
      }
    };
    const mullions = (x, y, w, h, nx, ny) => {
      g.fillStyle = '#2a1a10';
      for (let i = 1; i < nx; i++) g.fillRect(x + (w * i) / nx - 4, y, 8, h);
      for (let i = 1; i < ny; i++) g.fillRect(x, y + (h * i) / ny - 4, w, 8);
    };
    for (let i = 0; i < 8; i++) {
      const x = (i % 4) * 256,
        y = Math.floor(i / 4) * 256,
        w = 256,
        h = 256;
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      room(x, y, w, h, 34 + r() * 8);
      // things inside
      const kind = i % 4;
      g.fillStyle = 'rgba(60,24,6,.5)';
      if (kind === 0) {
        // a shelf with pots and a plant
        g.fillRect(x, y + h * 0.56, w, 7);
        for (let k = 0; k < 4; k++) g.fillRect(x + 22 + k * 58, y + h * 0.56 - 26 - r() * 18, 26, 44);
      } else if (kind === 1) {
        // candle arch on the sill
        g.lineWidth = 9;
        g.strokeStyle = 'rgba(60,24,6,.6)';
        g.beginPath();
        g.arc(x + w / 2, y + h * 0.93, w * 0.3, Math.PI, 0);
        g.stroke();
        for (let k = 0; k < 7; k++) {
          const a = Math.PI + (k / 6) * Math.PI,
            cx = x + w / 2 + Math.cos(a) * w * 0.3,
            cy = y + h * 0.93 + Math.sin(a) * w * 0.3;
          g.fillStyle = '#fff6d0';
          g.beginPath();
          g.ellipse(cx, cy - 12, 5, 9, 0, 0, 7);
          g.fill();
        }
      } else if (kind === 2) {
        // paper star hanging
        g.fillStyle = 'rgba(255,250,220,.95)';
        g.beginPath();
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * TAU,
            rr = k % 2 ? 22 : 54;
          g.lineTo(x + w / 2 + Math.cos(a) * rr, y + h * 0.36 + Math.sin(a) * rr);
        }
        g.fill();
        g.fillStyle = 'rgba(60,24,6,.5)';
        g.fillRect(x + w / 2 - 1.5, y, 3, h * 0.2);
      } else {
        // someone's lamp and an armchair back
        g.beginPath();
        g.moveTo(x + 40, y + h);
        g.quadraticCurveTo(x + 46, y + h * 0.55, x + 100, y + h * 0.56);
        g.quadraticCurveTo(x + 150, y + h * 0.58, x + 150, y + h);
        g.fill();
        g.fillStyle = '#fff2c4';
        g.beginPath();
        g.moveTo(x + 176, y + h * 0.42);
        g.lineTo(x + 228, y + h * 0.42);
        g.lineTo(x + 216, y + h * 0.26);
        g.lineTo(x + 188, y + h * 0.26);
        g.fill();
      }
      // curtains
      const cc = i < 4 ? 'rgba(150,40,26,.82)' : 'rgba(236,222,190,.8)';
      g.fillStyle = cc;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 78, y);
      g.quadraticCurveTo(x + 62, y + h * 0.5, x + 22, y + h * 0.72);
      g.lineTo(x, y + h);
      g.fill();
      g.beginPath();
      g.moveTo(x + w, y);
      g.lineTo(x + w - 78, y);
      g.quadraticCurveTo(x + w - 62, y + h * 0.5, x + w - 22, y + h * 0.72);
      g.lineTo(x + w, y + h);
      g.fill();
      mullions(x, y, w, h, 2, i % 3 === 0 ? 3 : 2);
      frost(x, y, w, h);
      g.restore();
    }
    // bakery display
    {
      const x = 0,
        y = 512,
        w = 512,
        h = 256;
      room(x, y, w, h, 38);
      g.fillStyle = '#5a3418';
      for (const sy of [0.36, 0.64, 0.92]) g.fillRect(x, y + h * sy, w, 9);
      for (const sy of [0.36, 0.64, 0.92])
        for (let k = 0; k < 9; k++) {
          const bx = x + 18 + k * 56 + r() * 10,
            by = y + h * sy;
          g.fillStyle = hsl(26 + r() * 12, 62, 38 + r() * 18);
          g.beginPath();
          if (r() < 0.5) g.ellipse(bx + 18, by - 13, 22, 14, 0, 0, 7);
          else g.roundRect(bx, by - 30 - r() * 12, 30, 30 + r() * 12, 8);
          g.fill();
          g.strokeStyle = 'rgba(255,230,180,.6)';
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(bx + 6, by - 20);
          g.lineTo(bx + 26, by - 12);
          g.stroke();
        }
      mullions(x, y, w, h, 3, 1);
      frost(x, y, w, h);
    }
    // toy shop display
    {
      const x = 512,
        y = 512,
        w = 512,
        h = 256;
      room(x, y, w, h, 30);
      g.fillStyle = '#5a3418';
      g.fillRect(x, y + h * 0.9, w, 12);
      g.fillRect(x, y + h * 0.5, w, 7);
      const cols = ['#c62a2a', '#2f7a44', '#2c5fb0', '#e0b030', '#f2efe6'];
      for (let k = 0; k < 9; k++) {
        const bx = x + 24 + k * 54;
        g.fillStyle = cols[k % 5];
        if (k % 3 === 0) {
          // teddy
          g.fillStyle = '#7a4a22';
          g.beginPath();
          g.ellipse(bx + 16, y + h * 0.9 - 24, 17, 22, 0, 0, 7);
          g.ellipse(bx + 16, y + h * 0.9 - 54, 13, 13, 0, 0, 7);
          g.ellipse(bx + 5, y + h * 0.9 - 66, 5, 5, 0, 0, 7);
          g.ellipse(bx + 27, y + h * 0.9 - 66, 5, 5, 0, 0, 7);
          g.fill();
        } else if (k % 3 === 1) {
          g.fillRect(bx, y + h * 0.9 - 36, 38, 36);
          g.fillStyle = '#f6e7b0';
          g.fillRect(bx + 16, y + h * 0.9 - 36, 6, 36);
        } else {
          // rocking horse-ish / drum
          g.beginPath();
          g.ellipse(bx + 16, y + h * 0.9 - 18, 18, 18, 0, 0, 7);
          g.fill();
          g.fillStyle = '#f6e7b0';
          g.fillRect(bx - 2, y + h * 0.9 - 24, 36, 5);
        }
        g.fillStyle = cols[(k + 2) % 5];
        g.beginPath();
        if (k % 2) g.ellipse(bx + 14, y + h * 0.5 - 16, 15, 15, 0, 0, 7);
        else g.rect(bx, y + h * 0.5 - 30, 30, 30);
        g.fill();
      }
      // bunting
      for (let k = 0; k < 13; k++) {
        g.fillStyle = cols[k % 5];
        g.beginPath();
        const bx = x + k * 40 + 6,
          by = y + 8 + Math.sin((k / 12) * Math.PI) * 16;
        g.moveTo(bx, by);
        g.lineTo(bx + 28, by);
        g.lineTo(bx + 14, by + 26);
        g.fill();
      }
      mullions(x, y, w, h, 3, 1);
      frost(x, y, w, h);
    }
    // chapel window (tall, coloured glass) and a plain far-house window
    {
      const x = 0,
        y = 768,
        w = 128,
        h = 256;
      const cols = ['#ffb040', '#ff7a30', '#ffd870', '#e04a30', '#6aa0ff', '#ffc060'];
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 8; j++) {
          g.fillStyle = cols[Math.floor(r() * cols.length)];
          g.fillRect(x + i * 32, y + j * 32, 32, 32);
        }
      g.strokeStyle = '#1c1008';
      g.lineWidth = 4;
      for (let i = 0; i <= 4; i++) {
        g.beginPath();
        g.moveTo(x + i * 32, y);
        g.lineTo(x + i * 32, y + h);
        g.stroke();
      }
      for (let j = 0; j <= 8; j++) {
        g.beginPath();
        g.moveTo(x, y + j * 32);
        g.lineTo(x + w, y + j * 32);
        g.stroke();
      }
      // arch mask
      g.fillStyle = '#000';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y + 70);
      g.quadraticCurveTo(x, y + 4, x + w / 2, y + 2);
      g.quadraticCurveTo(x + w, y + 4, x + w, y + 70);
      g.lineTo(x + w, y);
      g.fill();
      room(160, 800, 96, 96, 36);
      g.fillStyle = '#2a1a10';
      g.fillRect(160 + 44, 800, 8, 96);
      g.fillRect(160, 800 + 44, 96, 8);
    }
  });
}

function signAtlas() {
  // 1024 x 512: three shop boards (each 512 x 128 slots), two hanging signs, the chalk board
  return tex(1024, 512, (g) => {
    const board = (x, y, w, h, bg, fg, text, font) => {
      g.fillStyle = bg;
      g.fillRect(x, y, w, h);
      g.strokeStyle = fg;
      g.lineWidth = 5;
      g.strokeRect(x + 9, y + 9, w - 18, h - 18);
      g.fillStyle = fg;
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, x + w / 2, y + h / 2 + 4);
    };
    board(0, 0, 512, 128, '#243a2a', '#e9c873', 'BAKERY', 'bold 78px Georgia, serif');
    board(512, 0, 512, 128, '#6e1f1c', '#f1e2b8', 'TOYS & GIFTS', 'bold 58px Georgia, serif');
    board(0, 128, 512, 128, '#2a2420', '#f2d9a0', 'HOT COCOA', 'bold 64px Georgia, serif');
    // hanging pretzel sign
    g.fillStyle = '#1d1a18';
    g.fillRect(512, 128, 256, 256);
    g.strokeStyle = '#e9c873';
    g.lineWidth = 20;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(580, 330);
    g.bezierCurveTo(540, 150, 760, 160, 640, 260);
    g.bezierCurveTo(520, 160, 740, 150, 700, 330);
    g.stroke();
    g.beginPath();
    g.arc(640, 275, 78, 0.25, Math.PI - 0.25);
    g.stroke();
    // hanging star sign
    g.fillStyle = '#6e1f1c';
    g.fillRect(768, 128, 256, 256);
    g.fillStyle = '#f1e2b8';
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU - Math.PI / 2,
        rr = k % 2 ? 42 : 100;
      g.lineTo(896 + Math.cos(a) * rr, 262 + Math.sin(a) * rr);
    }
    g.fill();
    // chalk board
    g.fillStyle = '#20241f';
    g.fillRect(0, 256, 512, 256);
    g.fillStyle = '#eee8d8';
    g.textAlign = 'center';
    g.font = 'bold 56px Georgia, serif';
    g.fillText('MULLED CIDER', 256, 310);
    g.font = '44px Georgia, serif';
    g.fillText('gingerbread  ·  cocoa', 256, 380);
    g.fillText('roast chestnuts', 256, 446);
    g.strokeStyle = '#eee8d8';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(90, 340);
    g.lineTo(422, 340);
    g.stroke();
  });
}

/** Snow-print height map over the square: 0.5 = untouched, darker = pressed in, lighter = pushed-up rim. */
export const PRINT = { x0: -6, z0: -26, w: 12, d: 26 };
function printMap() {
  const W = 1024,
    Hh = 2048;
  const t = tex(W, Hh, (g) => {
    const r = makeRnd(909);
    g.fillStyle = 'rgb(128,128,128)';
    g.fillRect(0, 0, W, Hh);
    const X = (x) => ((x - PRINT.x0) / PRINT.w) * W,
      Z = (z) => ((z - PRINT.z0) / PRINT.d) * Hh,
      S = W / PRINT.w; // pixels per metre
    const blob = (x, z, rx, rz, ang, v, a) => {
      g.save();
      g.translate(X(x), Z(z));
      g.rotate(ang);
      g.scale(rx * S, rz * S);
      const gr = g.createRadialGradient(0, 0, 0.15, 0, 0, 1);
      gr.addColorStop(0, `rgba(${v},${v},${v},${a})`);
      gr.addColorStop(0.6, `rgba(${v},${v},${v},${a * 0.8})`);
      gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = gr;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    };
    // one boot print at (x,z) heading `ang` (radians, 0 = towards -z)
    const boot = (x, z, ang, size = 1) => {
      const dx = -Math.sin(ang),
        dz = -Math.cos(ang);
      blob(x, z, 0.09 * size, 0.185 * size, -ang, 152, 0.7); // pushed-up rim
      blob(x + dx * 0.06 * size, z + dz * 0.06 * size, 0.054 * size, 0.085 * size, -ang, 34, 0.95); // ball of the foot
      blob(x - dx * 0.02 * size, z - dz * 0.02 * size, 0.04 * size, 0.07 * size, -ang, 40, 0.9); // arch
      blob(x - dx * 0.09 * size, z - dz * 0.09 * size, 0.043 * size, 0.052 * size, -ang, 28, 0.95); // heel
    };
    const walk = (pts, { stride = 0.66, width = 0.11, size = 1, wobble = 0.03 } = {}) => {
      let left = r() < 0.5,
        carry = r() * stride;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, z0] = pts[i],
          [x1, z1] = pts[i + 1],
          len = Math.hypot(x1 - x0, z1 - z0),
          ang = Math.atan2(-(x1 - x0), -(z1 - z0));
        let d = carry;
        for (; d < len; d += stride * (0.9 + 0.2 * r())) {
          const f = d / len,
            side = left ? -1 : 1;
          const px = x0 + (x1 - x0) * f + Math.cos(ang) * side * width + (r() - 0.5) * wobble,
            pz = z0 + (z1 - z0) * f - Math.sin(ang) * side * width + (r() - 0.5) * wobble;
          boot(px, pz, ang + side * 0.12 + (r() - 0.5) * 0.12, size);
          left = !left;
        }
        carry = d - len;
      }
    };
    const curve = (pts, n = 14) => {
      // Catmull-Rom through the points
      const out = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)],
          p1 = pts[i],
          p2 = pts[i + 1],
          p3 = pts[Math.min(pts.length - 1, i + 2)];
        for (let k = 0; k < n; k++) {
          const u = k / n,
            u2 = u * u,
            u3 = u2 * u;
          out.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * u + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * u3)));
        }
      }
      out.push(pts[pts.length - 1]);
      return out;
    };
    const groove = (pts, halfW, v, a) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, z0] = pts[i],
          [x1, z1] = pts[i + 1],
          len = Math.hypot(x1 - x0, z1 - z0),
          n = Math.max(1, Math.ceil(len / (halfW * 0.6)));
        for (let k = 0; k < n; k++) blob(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n, halfW, halfW, 0, v, a);
      }
    };
    // the trodden lane from the bottom of the frame to the tree, walked both ways by several people
    const lane = [
      [0.15, 0.5],
      [-0.1, -3.5],
      [0.25, -7.5],
      [-0.05, -11.5],
      [0.35, -15.5],
      [0.3, -18.6],
    ];
    groove(curve(lane), 0.55, 112, 0.1);
    for (let k = 0; k < 5; k++) walk(curve(lane.map(([x, z]) => [x + (k - 2) * 0.26 + (r() - 0.5) * 0.25, z])), { size: 0.78 + 0.2 * r(), stride: 0.6 + 0.12 * r() });
    // a ring trodden round the tree and its railway
    {
      const ring = [];
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * TAU;
        ring.push([TREE.x + Math.sin(a) * 4.75, TREE.z + Math.cos(a) * 4.75]);
      }
      groove(ring, 0.5, 110, 0.12);
      walk(ring);
      walk(
        ring.map(([x, z]) => [x * 1.02, z]),
        { size: 0.8 },
      );
    }
    // to the cocoa stall, with a crowd of prints at the counter
    walk(
      curve([
        [0.3, -12],
        [1.4, -13.6],
        [2.5, -15.0],
      ]),
    );
    walk(
      curve([
        [2.2, -15.2],
        [1.2, -17.5],
        [0.9, -18.6],
      ]),
    );
    for (let k = 0; k < 26; k++) boot(2.1 + r() * 1.7, -15.2 + r() * 0.9 - (r() < 0.3 ? 0.5 : 0), r() * 1.2 - 0.6 + Math.PI * (r() < 0.4 ? 1 : 0), 0.9 + r() * 0.2);
    // to the bakery door and the bench
    walk(
      curve([
        [-0.2, -11.2],
        [-1.6, -13.4],
        [-3.3, -15.4],
        [-4.6, -17.2],
      ]),
    );
    walk(
      curve([
        [-4.4, -17.0],
        [-2.6, -17.6],
        [-1.2, -18.9],
      ]),
      { size: 0.92 },
    );
    for (let k = 0; k < 10; k++) boot(-2.6 + r() * 0.9, -12.9 + r() * 0.5, r() * 6, 0.95);
    // the snowman: two rolled-snowball tracks that end at him, and children's prints all round
    groove(
      curve([
        [1.9, -11.6],
        [0.6, -10.6],
        [-0.5, -9.8],
        [SNOWMAN.x + 0.3, SNOWMAN.z - 0.4],
      ]),
      0.3,
      84,
      0.16,
    );
    groove(
      curve([
        [-3.2, -6.3],
        [-2.4, -7.8],
        [SNOWMAN.x - 0.3, SNOWMAN.z + 0.2],
      ]),
      0.22,
      88,
      0.16,
    );
    for (let k = 0; k < 34; k++) {
      const a = r() * TAU,
        d = 0.75 + r() * 0.55;
      boot(SNOWMAN.x + Math.cos(a) * d, SNOWMAN.z + Math.sin(a) * d * 0.9, r() * 6, 0.62 + r() * 0.12);
    }
    walk(
      curve([
        [1.7, -11.3],
        [0.5, -10.3],
        [-0.6, -9.4],
      ]),
      { size: 0.66, stride: 0.42, width: 0.08 },
    );
    // sled runners curving in from the right, the puller's small prints between them
    const sledPath = curve([
      [5.6, -13.5],
      [3.6, -11.6],
      [2.3, -9.6],
      [1.5, -8.0],
      [SLED.x + 0.25, SLED.z - 0.45],
    ]);
    for (const off of [-0.2, 0.2])
      groove(
        sledPath.map(([x, z], i) => {
          const j = Math.min(i + 1, sledPath.length - 1),
            k = Math.max(i - 1, 0),
            tx = sledPath[j][0] - sledPath[k][0],
            tz = sledPath[j][1] - sledPath[k][1],
            l = Math.hypot(tx, tz) || 1;
          return [x + (-tz / l) * off, z + (tx / l) * off];
        }),
        0.035,
        20,
        0.55,
      );
    walk(sledPath, { size: 0.68, stride: 0.45, width: 0.07 });
    // a dog wandered across: clusters of four small pads
    {
      const dog = curve([
        [-5.5, -9.5],
        [-2.2, -10.4],
        [-0.6, -6.4],
        [0.7, -4.2],
        [1.0, -2.4],
        [-0.4, -0.6],
      ]);
      for (let i = 0; i < dog.length - 1; i++) {
        const [x0, z0] = dog[i],
          [x1, z1] = dog[i + 1],
          a = Math.atan2(x1 - x0, z1 - z0);
        const sx = Math.cos(a) * 0.06,
          sz = -Math.sin(a) * 0.06,
          s = i % 2 ? 1 : -1;
        blob(x0 + sx * s, z0 + sz * s, 0.042, 0.048, 0, 34, 0.9);
        blob(x0 - sx * s + (x1 - x0) * 0.45, z0 - sz * s + (z1 - z0) * 0.45, 0.042, 0.048, 0, 34, 0.9);
      }
    }
    // lamp post foot, bench feet, scuffs
    for (let k = 0; k < 60; k++) blob(-5 + r() * 10, -24 + r() * 23, 0.2 + r() * 0.5, 0.2 + r() * 0.4, r() * 3, 128 + (r() - 0.5) * 34, 0.25);
  });
  t.colorSpace = THREE.NoColorSpace;
  t.flipY = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

export function makeTextures() {
  const T = {};
  T.bough = tex(512, 256, (g, w, h) => frond(g, w, h, makeRnd(31), 'col'));
  T.boughSnow = tex(512, 256, (g, w, h) => frond(g, w, h, makeRnd(31), 'snow'));
  T.boughSnow.colorSpace = THREE.NoColorSpace;
  T.wood = plankTex('#1a0f08', 12, 14, false);
  T.woodH = plankTex('#1a0f08', 10, 12, true);
  T.plaster = tex(256, 256, (g, w, h) => {
    const r = makeRnd(5);
    g.fillStyle = '#e9e2d2';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '120,100,80' : '255,255,250'},${0.03 + r() * 0.05})`;
      const s = 2 + r() * 16;
      g.fillRect(r() * w, r() * h, s, s * (0.4 + r()));
    }
    // weather streaks under the eaves
    for (let i = 0; i < 26; i++) {
      const x = r() * w,
        gr = g.createLinearGradient(0, 0, 0, h * (0.3 + r() * 0.5));
      gr.addColorStop(0, 'rgba(90,80,70,.16)');
      gr.addColorStop(1, 'rgba(90,80,70,0)');
      g.fillStyle = gr;
      g.fillRect(x, 0, 3 + r() * 9, h);
    }
  });
  T.stone = tex(1024, 128, (g, w, h) => {
    const r = makeRnd(9);
    g.fillStyle = '#2c2a28';
    g.fillRect(0, 0, w, h);
    for (let row = 0; row < 3; row++) {
      let x = -r() * 30;
      while (x < w) {
        const sw = 34 + r() * 44,
          l = 34 + r() * 22;
        g.fillStyle = hsl(28 + r() * 16, 8 + r() * 8, l);
        g.beginPath();
        g.roundRect(x + 2, row * (h / 3) + 2, sw - 4, h / 3 - 4, 7);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,.07)';
        g.fillRect(x + 4, row * (h / 3) + 3, sw - 9, 5);
        x += sw;
      }
    }
  });
  T.stripe = tex(256, 64, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#e9e2d4' : '#b3261f';
      g.fillRect((i * w) / 8, 0, w / 8, h);
    }
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,.22)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
  T.logpile = tex(256, 256, (g, w, h) => {
    const r = makeRnd(15);
    g.fillStyle = '#120b06';
    g.fillRect(0, 0, w, h);
    for (let row = 0; row < 7; row++)
      for (let k = 0; k < 8; k++) {
        const x = k * 33 + (row % 2) * 16 + r() * 4,
          y = row * 37 + 20,
          rad = 15 + r() * 4;
        g.fillStyle = hsl(30 + r() * 8, 42, 46 + r() * 14);
        g.beginPath();
        g.arc(x, y, rad, 0, 7);
        g.fill();
        g.strokeStyle = 'rgba(90,50,20,.5)';
        g.lineWidth = 1.2;
        for (const q of [0.3, 0.55, 0.8]) {
          g.beginPath();
          g.arc(x, y, rad * q, 0, 7);
          g.stroke();
        }
        g.strokeStyle = '#3a2412';
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(x, y, rad, 0, 7);
        g.stroke();
      }
  });
  // distant snowy spruce, one whole tree per card (two variants side by side)
  T.spruce = tex(256, 256, (g, w, h) => {
    const r = makeRnd(41);
    g.clearRect(0, 0, w, h);
    for (let v = 0; v < 2; v++) {
      const cx = 64 + v * 128,
        tiers = 9 + v * 2;
      g.fillStyle = '#2a1c12';
      g.fillRect(cx - 3, h - 26, 6, 26);
      for (let i = 0; i < tiers; i++) {
        const u = i / (tiers - 1),
          y = 10 + u * (h - 44),
          half = 5 + u * (46 + v * 6) * (0.85 + 0.3 * r()),
          th = 30 + u * 10;
        for (const sgn of [-1, 1]) {
          g.fillStyle = hsl(150 + r() * 14, 30, 11 + r() * 6);
          g.beginPath();
          g.moveTo(cx, y - 6);
          g.quadraticCurveTo(cx + sgn * half * 0.6, y + th * 0.25, cx + sgn * half, y + th * (0.75 + 0.2 * r()));
          g.quadraticCurveTo(cx + sgn * half * 0.5, y + th * 0.8, cx, y + th * 0.72);
          g.fill();
          // snow lying on the bough
          g.fillStyle = hsl(210, 30, 86 + r() * 8);
          g.beginPath();
          g.moveTo(cx, y - 6);
          g.quadraticCurveTo(cx + sgn * half * 0.62, y + th * 0.2, cx + sgn * half * 0.97, y + th * 0.7);
          g.quadraticCurveTo(cx + sgn * half * 0.55, y + th * 0.5, cx + sgn * 2, y + th * 0.3);
          g.fill();
        }
      }
    }
  });
  T.win = windowAtlas();
  T.sign = signAtlas();
  T.print = printMap();
  // Father Christmas and four reindeer, as a silhouette
  T.sleigh = tex(512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const deer = (x, y, s, ph) => {
      g.beginPath();
      g.ellipse(x, y, 25 * s, 9.5 * s, -0.08, 0, 7); // body
      g.fill();
      g.lineWidth = 7 * s;
      g.beginPath(); // neck + head
      g.moveTo(x + 20 * s, y - 3 * s);
      g.lineTo(x + 31 * s, y - 20 * s);
      g.stroke();
      g.beginPath();
      g.ellipse(x + 36 * s, y - 21 * s, 9 * s, 4.6 * s, 0.25, 0, 7);
      g.fill();
      g.lineWidth = 2.2 * s; // antlers
      g.beginPath();
      g.moveTo(x + 31 * s, y - 24 * s);
      g.lineTo(x + 25 * s, y - 40 * s);
      g.moveTo(x + 28 * s, y - 32 * s);
      g.lineTo(x + 35 * s, y - 39 * s);
      g.moveTo(x + 26.5 * s, y - 36 * s);
      g.lineTo(x + 19 * s, y - 41 * s);
      g.stroke();
      g.lineWidth = 3.4 * s; // legs in a gallop
      g.beginPath();
      g.moveTo(x + 17 * s, y + 5 * s);
      g.lineTo(x + (30 + ph * 5) * s, y + 17 * s);
      g.lineTo(x + (40 + ph * 4) * s, y + 14 * s);
      g.moveTo(x + 13 * s, y + 6 * s);
      g.lineTo(x + (20 - ph * 4) * s, y + 21 * s);
      g.lineTo(x + (27 - ph * 4) * s, y + 26 * s);
      g.moveTo(x - 18 * s, y + 4 * s);
      g.lineTo(x - (30 + ph * 5) * s, y + 16 * s);
      g.lineTo(x - (41 + ph * 4) * s, y + 13 * s);
      g.moveTo(x - 15 * s, y + 6 * s);
      g.lineTo(x - (23 - ph * 5) * s, y + 20 * s);
      g.lineTo(x - (31 - ph * 5) * s, y + 25 * s);
      g.stroke();
      g.beginPath(); // tail
      g.ellipse(x - 26 * s, y - 5 * s, 4 * s, 3 * s, 0, 0, 7);
      g.fill();
    };
    const ys = [58, 50, 44, 40];
    for (let i = 0; i < 4; i++) deer(250 + i * 62, ys[i], 0.78, i % 2 ? 1 : -0.3);
    // traces
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(150, 74);
    g.quadraticCurveTo(230, 66, 250, 56);
    for (let i = 0; i < 3; i++) g.lineTo(250 + (i + 1) * 62, ys[i + 1]);
    g.stroke();
    // sleigh: runner, body, sack, driver
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(34, 104);
    g.lineTo(150, 104);
    g.quadraticCurveTo(176, 102, 172, 82);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(60, 104);
    g.lineTo(64, 92);
    g.moveTo(130, 104);
    g.lineTo(128, 92);
    g.stroke();
    g.beginPath();
    g.moveTo(30, 70);
    g.quadraticCurveTo(26, 94, 52, 94);
    g.lineTo(140, 94);
    g.quadraticCurveTo(160, 92, 162, 68);
    g.quadraticCurveTo(150, 80, 124, 80);
    g.lineTo(60, 80);
    g.quadraticCurveTo(42, 78, 38, 60);
    g.fill();
    g.beginPath(); // sack
    g.ellipse(62, 62, 24, 22, 0, 0, 7);
    g.fill();
    g.beginPath(); // driver
    g.ellipse(108, 64, 15, 19, 0, 0, 7);
    g.ellipse(112, 40, 9, 9, 0, 0, 7);
    g.fill();
    g.beginPath(); // hat
    g.moveTo(104, 36);
    g.quadraticCurveTo(108, 20, 92, 24);
    g.lineTo(121, 36);
    g.fill();
    g.lineWidth = 4;
    g.beginPath(); // arm with the reins
    g.moveTo(116, 58);
    g.lineTo(150, 72);
    g.stroke();
  });
  return T;
}

// ---------- GLSL
export const NOISE = `
float snH(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float snH3(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
float snV(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(snH(i),snH(i+vec2(1,0)),f.x),mix(snH(i+vec2(0,1)),snH(i+vec2(1,1)),f.x),f.y); }
`;
const WP_VERT = (sh) => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
    .replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvWp = (modelMatrix * instanceMatrix * vec4(transformed,1.)).xyz;\n#else\nvWp = (modelMatrix * vec4(transformed,1.)).xyz;\n#endif',
    );
};
export const NPOOL = 10;

/**
 * Snow: soft drift relief, sun/lamp glitter that only shows where direct light lands, and (ground only) the
 * foot-print height map plus warm pools of light under windows and lamps.
 */
export function snowPatch(mat, U, { ground = false } = {}) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uKeyDir = U.uKeyDir;
    sh.uniforms.uSpark = U.uSpark;
    if (ground) {
      sh.uniforms.uPrint = U.uPrint;
      sh.uniforms.uPrintO = U.uPrintO;
      sh.uniforms.uPrintAmt = U.uPrintAmt;
      sh.uniforms.uPoolP = U.uPoolP;
      sh.uniforms.uPoolC = U.uPoolC;
    }
    WP_VERT(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWp; uniform vec3 uKeyDir; uniform vec3 uSpark;
        ${ground ? `uniform sampler2D uPrint; uniform vec4 uPrintO; uniform float uPrintAmt; uniform vec4 uPoolP[${NPOOL}]; uniform vec3 uPoolC[${NPOOL}];` : ''}
        ${NOISE}
        float snRelief(vec2 q){ vec2 q2 = mat2(.8,-.6,.6,.8)*q, q3 = mat2(.28,.96,-.96,.28)*q; return snV(q*1.1)*.16 + snV(q2*3.7 + 3.1)*.03 + snV(q3*9. + 7.)*.004; }
        float snGlintCell(vec3 wp, float fq, vec3 N, vec3 Hh){
          vec3 c = floor(wp*fq), f = fract(wp*fq) - .5;
          vec3 rn = vec3(snH3(c), snH3(c+17.3), snH3(c+31.7))*2. - 1.;
          vec3 m = normalize(N + rn*.85);
          return pow(max(dot(m, Hh), 0.), 220.)*smoothstep(.5, .15, length(f));
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec3 snN = inverseTransformDirection(normal, viewMatrix);
        float snDist = length(vWp - cameraPosition);
        {
          float fade = 1./(1. + snDist*.05);
          vec2 q = vWp.xz + vWp.y*.6; float e = .09;
          float n0 = snRelief(q);
          vec2 gr = vec2(snRelief(q + vec2(e,0.)) - n0, snRelief(q + vec2(0.,e)) - n0)/e*fade;
          ${
            ground
              ? `vec2 puv = (vWp.xz - uPrintO.xy)*uPrintO.zw;
          if (puv.x > 0. && puv.x < 1. && puv.y > 0. && puv.y < 1.) {
            vec2 px = vec2(1.6/1024., 1.6/2048.);
            float h0 = texture2D(uPrint, puv).r;
            float hx = texture2D(uPrint, puv + vec2(px.x,0.)).r - texture2D(uPrint, puv - vec2(px.x,0.)).r;
            float hz = texture2D(uPrint, puv + vec2(0.,px.y)).r - texture2D(uPrint, puv - vec2(0.,px.y)).r;
            gr += vec2(hx, hz)*4.2*uPrintAmt;
            float dep = clamp((.5 - h0)*2., 0., 1.);
            diffuseColor.rgb *= 1. - vec3(.34,.28,.2)*dep*uPrintAmt;
          }`
              : ''
          }
          snN = normalize(snN - vec3(gr.x, 0., gr.y)*step(.2, snN.y) - vec3(gr.x, gr.y, 0.)*step(snN.y, .2)*.5);
          normal = normalize((viewMatrix*vec4(snN, 0.)).xyz);
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          float lit = dot(reflectedLight.directDiffuse, vec3(.4));
          vec3 Vw = normalize(cameraPosition - vWp), Hh = normalize(Vw + uKeyDir);
          float lvl = log2(max(snDist, 1.5)*.7), fl = fract(lvl), fq = 150.*exp2(-floor(lvl));
          float gl = mix(snGlintCell(vWp, fq, snN, Hh), snGlintCell(vWp, fq*.5, snN, Hh), fl);
          reflectedLight.directSpecular += uSpark*gl*smoothstep(.04, .22, lit)/(1. + snDist*.02);
          ${
            ground
              ? `vec3 pool = vec3(0.);
          for (int i = 0; i < ${NPOOL}; i++) {
            vec3 dl = uPoolP[i].xyz - vWp; float d2 = dot(dl, dl);
            pool += uPoolC[i]*max(dot(snN, dl*inversesqrt(d2)), 0.)/(1. + d2*uPoolP[i].w)/(1. + d2*d2*uPoolP[i].w*uPoolP[i].w*.02);
          }
          reflectedLight.directDiffuse += diffuseColor.rgb*pool*.3183;`
              : ''
          }
        }`,
      );
  };
  mat.customProgramCacheKey = () => 'xsnow' + (ground ? 'g' : '');
  return mat;
}

/** Fresh snow lying on whatever faces the sky: beams, sills, gift lids, bench slats. */
export function dustPatch(mat, U, amount = 1) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDust = U.uDust;
    WP_VERT(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp; uniform float uDust;\n${NOISE}`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          float up = smoothstep(.5, .86, wn.y + (snV(vWp.xz*5.) - .5)*.4)*uDust*${amount.toFixed(2)};
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.84,.89,.96), up);
          roughnessFactor = mix(roughnessFactor, .95, up);
          metalnessFactor *= 1. - up;
        }`,
      );
  };
  mat.customProgramCacheKey = () => 'xdust' + amount;
  return mat;
}

/** Things under a lit roof (the stall's inside): they glow with their own colour as the lamps come on. */
export function litPatch(mat, U) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uInterior = U.uInterior;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uInterior;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb*uInterior;');
  };
  mat.customProgramCacheKey = () => 'xlit';
  return mat;
}

/** Fog for hand-written shaders, matching scene.fog (FogExp2). */
export const FOG_PARS = `uniform vec3 uFogCol; uniform float uFogDen; vec3 xFog(vec3 c, float d){ return mix(uFogCol, c, exp(-uFogDen*uFogDen*d*d)); } float xFogK(float d){ return exp(-uFogDen*uFogDen*d*d); }`;

// ---------- instancing builder: every repeated shape in the world goes through (geometry, material) batches
class Batch {
  constructor(geo, mat, opts) {
    this.geo = geo;
    this.mat = mat;
    this.opts = opts || {};
    this.m = [];
    this.c = [];
    this.tint = false;
  }
  add(m4, col) {
    this.m.push(m4);
    this.c.push(col === undefined ? null : col);
    if (col !== undefined && col !== null) this.tint = true;
  }
  build(parent) {
    const n = this.m.length;
    if (!n) return null;
    const im = new THREE.InstancedMesh(this.geo, this.mat, n);
    const c = new THREE.Color();
    const def = this.opts.def !== undefined ? this.opts.def : 0xffffff;
    if (this.opts.def !== undefined) this.tint = true;
    for (let i = 0; i < n; i++) {
      im.setMatrixAt(i, this.m[i]);
      if (this.tint) im.setColorAt(i, c.set(this.c[i] === null ? def : this.c[i]));
    }
    im.castShadow = this.opts.cast !== false;
    im.receiveShadow = this.opts.receive !== false;
    if (this.opts.noAO) im.userData.noAO = true;
    im.userData.dyn = true;
    im.computeBoundingSphere();
    im.frustumCulled = false;
    parent.add(im);
    return im;
  }
}

function lumpGeo(detail = 1) {
  // a soft irregular pillow of snow
  const g = BGU.mergeVertices(new THREE.IcosahedronGeometry(0.5, detail).deleteAttribute('uv').deleteAttribute('normal'), 1e-4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const k = 1 + 0.2 * (n2(x * 3 + 1.3, z * 3 + y * 2) - 0.5) + 0.1 * (n2(x * 7, y * 7 + z * 5) - 0.5);
    p.setXYZ(i, x * k, (y < 0 ? y * 0.45 : y) * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}
function gableGeo() {
  // triangular prism: base -.5..+.5 in x at y=0, apex at (0,1), depth -.5..+.5
  const g = new THREE.BufferGeometry();
  const v = [];
  const tri = (a, b, c) => v.push(...a, ...b, ...c);
  const A = [-0.5, 0, 0.5],
    Bv = [0.5, 0, 0.5],
    C = [0, 1, 0.5],
    D = [-0.5, 0, -0.5],
    E = [0.5, 0, -0.5],
    F = [0, 1, -0.5];
  tri(A, Bv, C);
  tri(E, D, F);
  tri(A, C, F);
  tri(A, F, D);
  tri(Bv, E, F);
  tri(Bv, F, C);
  tri(A, D, E);
  tri(A, E, Bv);
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const uv = [];
  for (let i = 0; i < v.length; i += 3) uv.push(v[i] + 0.5 + v[i + 2] * 0.0, v[i + 1]);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

const ALIAS = { trim: 0x2c1c12, metal: 0x24272c, gold: 0xd9a93a };
export function makeBuilder(parent, M) {
  const GEO = {
    box: () => new THREE.BoxGeometry(1, 1, 1),
    rbox: () => new RoundedBoxGeometry(1, 1, 1, 1, 0.22),
    cyl: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
    sph: () => new THREE.SphereGeometry(0.5, 10, 7),
    cone: () => new THREE.ConeGeometry(0.5, 1, 10),
    spire: () => new THREE.ConeGeometry(0.5, 1, 4),
    lump: () => lumpGeo(1),
    clump: () => lumpGeo(1),
    ball: () => lumpGeo(3),
    gable: gableGeo,
  };
  const geos = {},
    batches = new Map(),
    stack = [new THREE.Matrix4()];
  const e = new THREE.Euler(),
    q = new THREE.Quaternion(),
    p = new THREE.Vector3(),
    s = new THREE.Vector3();
  const B = {
    /** Enter a local frame (position, yaw, uniform scale). */
    push(x, y, z, ry = 0, sc = 1) {
      const m = new THREE.Matrix4().compose(p.set(x, y, z), q.setFromEuler(e.set(0, ry, 0)), s.set(sc, sc, sc));
      stack.push(new THREE.Matrix4().multiplyMatrices(stack[stack.length - 1], m));
      return B;
    },
    pop() {
      stack.pop();
      return B;
    },
    /** Local point -> world. */
    world(x, y, z, out = new THREE.Vector3()) {
      return out.set(x, y, z).applyMatrix4(stack[stack.length - 1]);
    },
    yaw() {
      const m = stack[stack.length - 1].elements;
      return Math.atan2(m[8], m[10]);
    },
    /** World matrix of a local TRS (rotation order yaw, pitch, roll). */
    mat4(x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
      return new THREE.Matrix4().compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(sx, sy, sz)).premultiply(stack[stack.length - 1]);
    },
    top() {
      return stack[stack.length - 1];
    },
    put(geo, mat, x, y, z, sx, sy, sz, col = null, rx = 0, ry = 0, rz = 0) {
      // dark timber trim, ironwork and brass are all the one painted material: fewer draw calls
      const al = ALIAS[mat];
      if (al) {
        mat = 'paint';
        if (col === null) col = al;
      }
      const key = geo + '|' + mat;
      let b = batches.get(key);
      if (!b) {
        if (!geos[geo]) geos[geo] = GEO[geo]();
        const o = M[mat].userData.batch || {};
        b = new Batch(geos[geo], M[mat], o);
        batches.set(key, b);
      }
      const m = new THREE.Matrix4().compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(sx, sy, sz));
      b.add(m.premultiply(stack[stack.length - 1]), col);
    },
    build() {
      const out = {};
      batches.forEach((b, k) => (out[k] = b.build(parent)));
      return out;
    },
  };
  for (const g of Object.keys(GEO)) B[g] = (mat, ...a) => B.put(g, mat, ...a);
  return B;
}

export { hash01 };
