// Canvas-drawn atlases for neon_city: facade / prop tiles (colour + emissive), the signage sheet, the road.
// All lettering is an invented stroke script (glyph()) or made-up brand names; nothing here is a real word.
import * as THREE from 'three';
import { makeRnd, tex } from '../../kit.js';

export const NEON = ['#ff2d95', '#19e3ff', '#ffb347', '#ff4a3d', '#3dff9a', '#a06bff', '#ffe14d', '#ff7ac8', '#4d8bff', '#fff1d6'];
// Made-up brand names (not dictionary words in any language we know of).
export const BRANDS = ['ZENQUO', 'TAKKORA', 'YUZEKA', 'OZUVI', 'NIMBEL', 'KYOBAX', 'QUOZA', 'VELQ', 'HIBREX', 'MORUNE', 'DAXIO', 'SUVERI'];

/** One character of the invented script inside the square (x, y, s). Caller sets strokeStyle. */
export function glyph(g, x, y, s, seed, weight = 0.11) {
  const r = makeRnd(seed * 7919 + 13);
  const P = [0.16, 0.5, 0.84];
  const pick = () => P[Math.floor(r() * 3)];
  const X = (u) => x + u * s, Y = (v) => y + v * s;
  g.lineWidth = s * weight;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const n = 3 + Math.floor(r() * 3);
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const k = r();
    if (k < 0.3) {
      const yy = pick(), wide = r() < 0.55;
      g.moveTo(X(wide ? P[0] : r() < 0.5 ? P[0] : P[1]), Y(yy));
      g.lineTo(X(wide ? P[2] : P[1] + (r() < 0.5 ? 0 : 0.34)), Y(yy));
    } else if (k < 0.56) {
      const xx = pick(), tall = r() < 0.5;
      g.moveTo(X(xx), Y(tall ? P[0] : r() < 0.5 ? P[0] : P[1]));
      g.lineTo(X(xx), Y(tall ? P[2] : P[1] + (r() < 0.5 ? 0 : 0.34)));
    } else if (k < 0.72) {
      const yy = r() < 0.5 ? P[0] : P[1], dir = r() < 0.5;
      g.moveTo(X(dir ? P[0] : P[2]), Y(yy));
      g.lineTo(X(dir ? P[2] : P[0]), Y(yy));
      g.lineTo(X(dir ? P[2] - 0.1 : P[0] + 0.1), Y(Math.min(0.9, yy + 0.36)));
    } else if (k < 0.85) {
      const a = pick(), b = r() < 0.5 ? P[0] : P[1], d = r() < 0.5 ? -1 : 1;
      g.moveTo(X(a), Y(b));
      g.lineTo(X(Math.min(0.9, Math.max(0.1, a + d * 0.28))), Y(b + 0.32));
    } else if (k < 0.93) {
      const a = r() < 0.5 ? P[0] : P[1], b = r() < 0.5 ? P[0] : P[1];
      g.rect(X(a), Y(b), s * 0.34, s * 0.34);
    } else {
      const a = pick(), b = pick();
      g.moveTo(X(a) + s * 0.05, Y(b));
      g.arc(X(a), Y(b), s * 0.05, 0, 6.3);
    }
  }
  g.stroke();
}
/** A neon-tube character: coloured halo + hot core. */
function neonGlyph(g, x, y, s, seed, col, weight = 0.1) {
  g.save();
  g.shadowColor = col;
  g.shadowBlur = s * 0.22;
  g.strokeStyle = col;
  glyph(g, x, y, s, seed, weight);
  glyph(g, x, y, s, seed, weight);
  g.shadowBlur = 0;
  g.strokeStyle = 'rgba(255,255,255,0.92)';
  glyph(g, x, y, s, seed, weight * 0.4);
  g.restore();
}
function neonText(g, str, cx, cy, px, col, maxW) {
  g.save();
  g.font = `900 ${px}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const m = g.measureText(str).width;
  if (maxW && m > maxW) g.scale(maxW / m, 1), (cx *= m / maxW);
  g.shadowColor = col;
  g.shadowBlur = px * 0.35;
  g.lineWidth = px * 0.09;
  g.strokeStyle = col;
  g.strokeText(str, cx, cy);
  g.strokeText(str, cx, cy);
  g.shadowBlur = 0;
  g.lineWidth = px * 0.03;
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.strokeText(str, cx, cy);
  g.restore();
}
function solidText(g, str, cx, cy, px, col, maxW) {
  g.save();
  g.font = `900 ${px}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const m = g.measureText(str).width;
  if (maxW && m > maxW) g.scale(maxW / m, 1), (cx *= m / maxW);
  g.fillStyle = col;
  g.fillText(str, cx, cy);
  g.restore();
}
const rr = (g, x, y, w, h, r) => {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
};

// ------------------------------------------------------------------ world atlas (8 x 8 tiles of 256 px)
const TILE = 256, GRID = 8;
const NAMES = [
  ['a_dark', 'a_warm', 'a_sil', 'a_cool', 'a_mood', 'a_blank', 'a_vent', 'a_laundry'],
  ['b_dark', 'b_lit', 'b_desk', 'b_blind', 'b_dark2', 'b_blank', 'c_0', 'c_1'],
  ['g_shop', 'g_noren', 'g_shutter', 'g_door', 'g_mart', 'g_poster', 'g_garage', 'g_stairs'],
  ['ac_front', 'ac_side', 'concrete', 'metal', 'paver', 'train_win', 'train_door', 'white'],
  ['e_white', 'e_red', 'e_amber', 'sticker', 'can', 'wood', 'awning', 'roof'],
  ['tactile', 'c_2', 'c_3', 'a_warm2', 'a_tv', 'e_cyan', 'crate', 'tiles'],
];
export function buildWorldAtlas() {
  const rnd = makeRnd(4071);
  const R = {};
  const paint = {};
  const speck = (g, n, a, light) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = `rgba(${light ? '255,255,255' : '0,0,0'},${(rnd() * a).toFixed(3)})`;
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2.5, 1 + rnd() * 2.5);
    }
  };
  const streaks = (g, n, a) => {
    for (let i = 0; i < n; i++) {
      const x = rnd() * 256, y = rnd() * 120, w = 3 + rnd() * 14, h = 60 + rnd() * 180;
      const gr = g.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, `rgba(20,18,16,${a})`);
      gr.addColorStop(1, 'rgba(20,18,16,0)');
      g.fillStyle = gr;
      g.fillRect(x, y, w, h);
    }
  };
  const wall = (g, kind = 0) => {
    g.fillStyle = kind === 1 ? '#b9bcc0' : '#c4c1bb';
    g.fillRect(0, 0, 256, 256);
    if (kind === 0) {
      // small ceramic tiles
      g.strokeStyle = 'rgba(60,56,52,0.33)';
      g.lineWidth = 1;
      for (let y = 0; y <= 256; y += 16) {
        g.beginPath(), g.moveTo(0, y + 0.5), g.lineTo(256, y + 0.5), g.stroke();
        for (let x = (y / 16) % 2 ? 0 : 16; x <= 256; x += 32) g.beginPath(), g.moveTo(x + 0.5, y), g.lineTo(x + 0.5, y + 16), g.stroke();
      }
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + rnd() * 0.06})`;
        g.fillRect(Math.floor(rnd() * 8) * 32, Math.floor(rnd() * 16) * 16, 32, 16);
      }
    } else {
      g.strokeStyle = 'rgba(40,40,44,0.4)';
      g.lineWidth = 2;
      g.strokeRect(1, 1, 254, 254);
    }
    speck(g, 260, 0.1);
    streaks(g, 5, 0.22);
  };
  const frame = (g, x, y, w, h, col = '#3b3d42') => {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(x - 5, y - 5, w + 10, h + 12);
    g.fillStyle = col;
    g.fillRect(x - 3, y - 3, w + 6, h + 6);
    g.fillStyle = '#0c1016';
    g.fillRect(x, y, w, h);
    // sill and the grime under it
    g.fillStyle = '#8f8e8a';
    g.fillRect(x - 8, y + h + 3, w + 16, 5);
    const gr = g.createLinearGradient(0, y + h + 8, 0, y + h + 60);
    gr.addColorStop(0, 'rgba(25,22,20,0.4)');
    gr.addColorStop(1, 'rgba(25,22,20,0)');
    g.fillStyle = gr;
    g.fillRect(x - 4, y + h + 8, w + 8, 52);
  };
  const glassSheen = (g, x, y, w, h) => {
    const gr = g.createLinearGradient(x, y, x + w, y + h);
    gr.addColorStop(0, 'rgba(120,150,190,0.20)');
    gr.addColorStop(0.5, 'rgba(60,80,120,0.04)');
    gr.addColorStop(1, 'rgba(160,110,170,0.14)');
    g.fillStyle = gr;
    g.fillRect(x, y, w, h);
  };
  const mullions = (g, x, y, w, h, n = 2, col = '#3b3d42') => {
    g.fillStyle = col;
    for (let i = 1; i < n; i++) g.fillRect(x + (w * i) / n - 2, y, 4, h);
  };
  const lit = (em, x, y, w, h, c0, c1) => {
    const gr = em.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, c0);
    gr.addColorStop(1, c1);
    em.fillStyle = gr;
    em.fillRect(x, y, w, h);
  };
  const blinds = (em, x, y, w, h, drop) => {
    em.fillStyle = 'rgba(40,24,10,0.5)';
    for (let yy = y; yy < y + h * drop; yy += 6) em.fillRect(x, yy, w, 2.4);
  };
  const WX = 44, WY = 58, WW = 168, WH = 138;
  const winA = (g) => {
    wall(g, 0);
    frame(g, WX, WY, WW, WH);
    glassSheen(g, WX, WY, WW, WH);
    mullions(g, WX, WY, WW, WH);
  };
  paint.a_dark = (g, em) => {
    winA(g);
    lit(em, WX, WY, WW, WH, 'rgba(30,40,70,0.25)', 'rgba(20,20,40,0.1)');
    // a curtain half drawn
    g.fillStyle = 'rgba(190,190,200,0.16)';
    g.fillRect(WX, WY, 50, WH);
  };
  paint.a_warm = (g, em) => {
    winA(g);
    lit(em, WX, WY, WW, WH, '#ffd9a0', '#e89a4c');
    blinds(em, WX, WY, WW, WH, 0.55);
    em.fillStyle = 'rgba(30,18,8,0.8)';
    em.fillRect(WX + 16, WY + WH - 44, 44, 44); // shelf
    em.fillRect(WX + 110, WY + WH - 26, 40, 26);
    mullions(em, WX, WY, WW, WH, 2, '#1a1410');
  };
  paint.a_warm2 = (g, em) => {
    winA(g);
    lit(em, WX, WY, WW, WH, '#ffe7c2', '#f2b872');
    // paper lamp + a plant on the sill
    em.fillStyle = '#fff6df';
    em.beginPath(), em.arc(WX + 120, WY + 34, 15, 0, 6.3), em.fill();
    em.fillStyle = 'rgba(20,30,14,0.9)';
    for (let i = 0; i < 9; i++) {
      em.save();
      em.translate(WX + 40, WY + WH - 8);
      em.rotate(-1.2 + i * 0.3);
      em.beginPath(), em.ellipse(0, -26, 5, 26, 0, 0, 6.3), em.fill();
      em.restore();
    }
    em.fillRect(WX + 30, WY + WH - 12, 20, 12);
    mullions(em, WX, WY, WW, WH, 2, '#1a1410');
  };
  paint.a_sil = (g, em) => {
    winA(g);
    lit(em, WX, WY, WW, WH, '#ffdcae', '#f0a860');
    // someone at the window, and a cat on the sill
    em.fillStyle = 'rgba(22,14,10,0.92)';
    em.beginPath(), em.arc(WX + 58, WY + 52, 14, 0, 6.3), em.fill();
    rr(em, WX + 34, WY + 66, 48, 80, 18), em.fill();
    em.beginPath(), em.ellipse(WX + 128, WY + WH - 12, 20, 12, 0, 0, 6.3), em.fill();
    em.beginPath(), em.arc(WX + 144, WY + WH - 26, 8, 0, 6.3), em.fill();
    em.beginPath(), em.moveTo(WX + 138, WY + WH - 32), em.lineTo(WX + 140, WY + WH - 42), em.lineTo(WX + 145, WY + WH - 33), em.fill();
    em.beginPath(), em.moveTo(WX + 146, WY + WH - 33), em.lineTo(WX + 151, WY + WH - 42), em.lineTo(WX + 152, WY + WH - 30), em.fill();
    mullions(em, WX, WY, WW, WH, 2, '#1a1410');
  };
  paint.a_cool = (g, em) => {
    winA(g);
    lit(em, WX, WY, WW, WH, '#dff0ff', '#9fc4e8');
    em.fillStyle = '#ffffff';
    em.fillRect(WX + 20, WY + 10, WW - 40, 5); // fluorescent tube
    em.fillStyle = 'rgba(16,22,30,0.85)';
    for (let i = 0; i < 4; i++) em.fillRect(WX + 10 + i * 40, WY + WH - 30 - (i % 2) * 14, 30, 30 + (i % 2) * 14);
    mullions(em, WX, WY, WW, WH, 2, '#10161c');
  };
  paint.a_mood = (g, em) => {
    winA(g);
    lit(em, WX, WY, WW, WH, '#ff4fa8', '#6a2bd0');
    em.fillStyle = 'rgba(30,220,230,0.8)';
    em.fillRect(WX, WY + WH - 8, WW, 8);
    em.fillStyle = 'rgba(14,6,22,0.85)';
    rr(em, WX + 96, WY + 50, 52, 96, 10), em.fill();
    mullions(em, WX, WY, WW, WH, 2, '#12081a');
  };
  paint.a_tv = (g, em) => {
    winA(g);
    lit(em, WX, WY, WW, WH, 'rgba(70,110,200,0.55)', 'rgba(40,60,140,0.35)');
    em.fillStyle = '#bfe0ff';
    em.fillRect(WX + 92, WY + 70, 58, 34);
    g.fillStyle = 'rgba(200,200,210,0.2)';
    g.fillRect(WX + WW - 40, WY, 40, WH);
  };
  paint.a_blank = (g) => {
    wall(g, 0);
    streaks(g, 6, 0.3);
    g.fillStyle = '#77797c';
    g.fillRect(118, 0, 9, 256); // conduit
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(127, 0, 3, 256);
  };
  paint.a_vent = (g, em) => {
    wall(g, 0);
    g.fillStyle = '#5c5f63';
    rr(g, 80, 86, 92, 76, 6), g.fill();
    g.fillStyle = '#26282b';
    for (let y = 94; y < 156; y += 9) g.fillRect(88, y, 76, 5);
    streaks(g, 4, 0.38);
    g.fillStyle = '#8a8c8e';
    g.fillRect(30, 0, 7, 256);
    g.fillRect(200, 120, 7, 136);
    em.fillStyle = '#ff5030';
    em.fillRect(180, 96, 5, 5); // a little status lamp
  };
  paint.a_laundry = (g, em) => {
    wall(g, 0);
    frame(g, 36, 40, 184, 180);
    glassSheen(g, 36, 40, 184, 180);
    lit(em, 36, 40, 184, 180, 'rgba(255,214,150,0.55)', 'rgba(230,150,80,0.4)');
    em.fillStyle = 'rgba(18,12,8,0.85)';
    em.fillRect(36, 40, 84, 180); // curtain
    mullions(g, 36, 40, 184, 180);
    // hanging laundry on a pole
    g.fillStyle = '#9a9a9a';
    g.fillRect(20, 52, 216, 3);
    const cols = ['#d8d8dc', '#b5c5da', '#d9b9b0', '#cfcfb2', '#e2e2e2'];
    for (let i = 0; i < 5; i++) {
      g.fillStyle = cols[i];
      const x = 32 + i * 40, h = 40 + ((i * 37) % 30);
      g.fillRect(x, 56, 26, h);
      em.fillStyle = 'rgba(10,8,8,0.8)';
      em.fillRect(x, 56, 26, h);
    }
  };
  // office ribbon windows
  const winB = (g, n = 2) => {
    wall(g, 1);
    g.fillStyle = '#2b2e33';
    g.fillRect(0, 62, 256, 136);
    g.fillStyle = '#0b1018';
    g.fillRect(0, 66, 256, 128);
    glassSheen(g, 0, 66, 256, 128);
    g.fillStyle = '#2b2e33';
    for (let i = 0; i <= n; i++) g.fillRect((256 * i) / n - 3, 62, 6, 136);
  };
  const officeMull = (em, n = 2) => {
    em.fillStyle = '#0c0e12';
    for (let i = 0; i <= n; i++) em.fillRect((256 * i) / n - 3, 62, 6, 136);
  };
  paint.b_dark = (g, em) => {
    winB(g);
    lit(em, 0, 66, 256, 128, 'rgba(40,60,100,0.22)', 'rgba(20,24,50,0.1)');
    em.fillStyle = '#5ff0c0';
    em.fillRect(40, 84, 5, 4); // exit lamp left on
    officeMull(em);
  };
  paint.b_dark2 = (g, em) => {
    winB(g, 4);
    lit(em, 128, 66, 128, 128, 'rgba(200,220,255,0.35)', 'rgba(120,150,200,0.2)');
    officeMull(em, 4);
  };
  paint.b_lit = (g, em) => {
    winB(g);
    lit(em, 0, 66, 256, 128, '#e9f3ff', '#a8c2dc');
    em.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) em.fillRect(16 + i * 84, 74, 60, 5);
    em.fillStyle = 'rgba(18,24,32,0.75)';
    for (let i = 0; i < 6; i++) em.fillRect(8 + i * 42, 160 - ((i * 13) % 22), 30, 40 + ((i * 13) % 22));
    officeMull(em);
  };
  paint.b_desk = (g, em) => {
    winB(g);
    lit(em, 0, 66, 256, 128, '#fff0d2', '#d8b488');
    em.fillStyle = 'rgba(24,18,12,0.85)';
    em.fillRect(0, 162, 256, 32);
    // a late worker and a monitor glow
    em.beginPath(), em.arc(92, 132, 11, 0, 6.3), em.fill();
    rr(em, 74, 142, 36, 40, 10), em.fill();
    em.fillStyle = '#cfe6ff';
    em.fillRect(124, 138, 30, 20);
    em.fillStyle = 'rgba(24,40,20,0.9)';
    for (let i = 0; i < 7; i++) {
      em.save(), em.translate(210, 162), em.rotate(-0.9 + i * 0.3);
      em.beginPath(), em.ellipse(0, -22, 4, 22, 0, 0, 6.3), em.fill(), em.restore();
    }
    officeMull(em);
  };
  paint.b_blind = (g, em) => {
    winB(g);
    lit(em, 0, 66, 256, 128, '#f6ead0', '#cdb890');
    em.fillStyle = 'rgba(40,30,16,0.45)';
    for (let y = 66; y < 160; y += 5) em.fillRect(0, y, 256, 2);
    officeMull(em);
  };
  paint.b_blank = (g) => {
    wall(g, 1);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(0, 120, 256, 3);
  };
  // far towers: one tile = 4 floors x 4 bays of small windows
  const farTile = (p, cool) => (g, em) => {
    g.fillStyle = '#9a9ca2';
    g.fillRect(0, 0, 256, 256);
    speck(g, 120, 0.08);
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        const x = i * 64 + 8, y = j * 64 + 14;
        g.fillStyle = '#0a0d14';
        g.fillRect(x, y, 48, 36);
        const k = rnd();
        if (k < p) {
          const warm = rnd() < (cool ? 0.25 : 0.7);
          const a = 0.45 + rnd() * 0.55;
          em.fillStyle = warm ? `rgba(255,${190 + Math.floor(rnd() * 40)},130,${a})` : `rgba(200,228,255,${a})`;
          em.fillRect(x, y, 48, 36);
          if (rnd() < 0.5) (em.fillStyle = 'rgba(10,10,14,0.6)'), em.fillRect(x, y + 22, 48, 14);
          if (rnd() < 0.3) (em.fillStyle = 'rgba(10,10,14,0.7)'), em.fillRect(x + rnd() * 24, y, 20, 36);
        } else if (k < p + 0.06) {
          em.fillStyle = rnd() < 0.5 ? 'rgba(255,70,160,0.6)' : 'rgba(40,220,230,0.5)';
          em.fillRect(x, y, 48, 36);
        }
        g.fillStyle = '#2a2c30';
        g.fillRect(x + 23, y, 2, 36);
      }
  };
  paint.c_0 = farTile(0.3, false);
  paint.c_1 = farTile(0.5, true);
  paint.c_2 = farTile(0.16, false);
  paint.c_3 = farTile(0.7, true);
  // ---- ground floors
  const lowWall = (g) => {
    wall(g, 0);
    g.fillStyle = 'rgba(30,26,22,0.35)';
    g.fillRect(0, 226, 256, 30);
  };
  paint.g_shop = (g, em) => {
    lowWall(g);
    frame(g, 16, 70, 224, 170, '#2d2f33');
    lit(em, 16, 70, 224, 170, '#fff2d8', '#ffc98a');
    const cols = ['#e04a3a', '#2f9fd0', '#f0c030', '#48b070', '#e060a0', '#f4f4f4', '#7050c0'];
    for (let s = 0; s < 4; s++) {
      em.fillStyle = 'rgba(60,40,20,0.9)';
      em.fillRect(22, 104 + s * 34, 120, 4);
      for (let i = 0; i < 9; i++) {
        em.fillStyle = cols[Math.floor(rnd() * cols.length)];
        const h = 12 + rnd() * 14;
        em.fillRect(25 + i * 13, 104 + s * 34 - h, 10, h);
      }
    }
    em.fillStyle = 'rgba(30,20,12,0.85)';
    em.fillRect(150, 70, 5, 170);
    em.fillRect(196, 70, 3, 170); // door
    em.fillStyle = 'rgba(20,14,10,0.9)';
    em.beginPath(), em.arc(176, 150, 11, 0, 6.3), em.fill(); // shopkeeper
    rr(em, 160, 160, 32, 80, 10), em.fill();
    g.fillStyle = '#55585e';
    g.fillRect(0, 20, 256, 44);
  };
  paint.g_noren = (g, em) => {
    g.fillStyle = '#6b5a48';
    g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 22) (g.fillStyle = `rgba(20,12,6,${0.15 + rnd() * 0.2})`), g.fillRect(x, 0, 2, 256);
    speck(g, 200, 0.14);
    // paper lattice door glowing from inside
    g.fillStyle = '#1a140f';
    g.fillRect(60, 84, 136, 172);
    lit(em, 64, 88, 128, 168, '#ffe2b0', '#ffb868');
    em.fillStyle = 'rgba(50,30,14,0.95)';
    for (let x = 64; x <= 192; x += 21.3) em.fillRect(x - 1.5, 88, 3, 168);
    for (let y = 88; y <= 256; y += 28) em.fillRect(64, y - 1.5, 128, 3);
    em.fillStyle = 'rgba(40,24,12,0.55)';
    rr(em, 100, 150, 30, 106, 10), em.fill(); // a shadow moving behind the paper
    // noren
    for (let i = 0; i < 4; i++) {
      g.fillStyle = '#1d2f5c';
      g.fillRect(58 + i * 35.5, 70, 33, 58 + (i % 2) * 5);
      em.fillStyle = '#0c1630';
      em.fillRect(58 + i * 35.5, 70, 33, 58 + (i % 2) * 5);
      g.strokeStyle = '#e8e2d0';
      glyph(g, 62 + i * 35.5, 84, 25, 300 + i, 0.13);
    }
    // menu board + sake crate tones
    g.fillStyle = '#20180f';
    g.fillRect(206, 110, 40, 90);
    g.strokeStyle = '#d8c8a0';
    for (let i = 0; i < 4; i++) glyph(g, 212, 114 + i * 21, 16, 340 + i, 0.14);
    g.fillStyle = '#3a2c20';
    g.fillRect(0, 20, 256, 40);
  };
  paint.g_shutter = (g) => {
    lowWall(g);
    g.fillStyle = '#8b8f94';
    g.fillRect(20, 60, 216, 196);
    for (let y = 60; y < 256; y += 9) {
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.fillRect(20, y, 216, 2.5);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(20, y + 3, 216, 1.5);
    }
    // tags in the invented script
    g.save();
    g.globalAlpha = 0.85;
    g.strokeStyle = '#e8368f';
    for (let i = 0; i < 3; i++) glyph(g, 40 + i * 44, 150 + (i % 2) * 12, 46, 500 + i, 0.16);
    g.strokeStyle = '#19c8e0';
    glyph(g, 168, 96, 54, 517, 0.12);
    g.restore();
    g.fillStyle = '#e8e2c8';
    g.fillRect(96, 78, 44, 30); // notice sheet
    g.strokeStyle = '#333';
    for (let i = 0; i < 4; i++) glyph(g, 99 + i * 10, 84, 9, 530 + i, 0.16);
    streaks(g, 5, 0.3);
    g.fillStyle = '#50545a';
    g.fillRect(14, 40, 228, 22);
  };
  paint.g_door = (g, em) => {
    lowWall(g);
    g.fillStyle = '#4a5560';
    g.fillRect(90, 76, 76, 180);
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.lineWidth = 2;
    g.strokeRect(90, 76, 76, 180);
    g.fillStyle = '#c0c4c8';
    g.fillRect(152, 166, 7, 14);
    // mailboxes, meter, intercom
    g.fillStyle = '#9a9ea2';
    for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) g.fillRect(186 + i * 28, 110 + j * 20, 25, 17);
    g.fillStyle = '#1c1c1e';
    for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) g.fillRect(190 + i * 28, 114 + j * 20, 17, 3);
    g.fillStyle = '#d6d2c6';
    rr(g, 30, 120, 40, 52, 5), g.fill();
    g.fillStyle = '#22262c';
    g.beginPath(), g.arc(50, 140, 12, 0, 6.3), g.fill();
    em.fillStyle = '#ffd9a0';
    em.fillRect(100, 60, 56, 9); // lamp over the door
    em.fillStyle = '#40ff90';
    em.fillRect(174, 150, 4, 4);
  };
  paint.g_mart = (g, em) => {
    g.fillStyle = '#d8dadc';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#1b1e22';
    g.fillRect(6, 64, 244, 192);
    lit(em, 8, 66, 240, 190, '#f4fbff', '#cfe4ee');
    // aisles
    const cols = ['#e84c3c', '#f2c230', '#30a0e0', '#40b868', '#ffffff', '#f080b0', '#8060d0'];
    for (let s = 0; s < 5; s++) {
      em.fillStyle = 'rgba(70,80,90,0.9)';
      em.fillRect(8, 110 + s * 30, 240, 3);
      for (let i = 0; i < 24; i++) {
        em.fillStyle = cols[Math.floor(rnd() * cols.length)];
        const h = 9 + rnd() * 13;
        em.fillRect(10 + i * 10, 110 + s * 30 - h, 8, h);
      }
    }
    em.fillStyle = 'rgba(0,10,20,0.3)';
    em.fillRect(8, 66, 240, 190);
    em.fillStyle = '#10161a';
    em.fillRect(125, 66, 6, 190);
    em.fillRect(8, 60, 240, 8);
    // window posters
    em.fillStyle = '#ffd040';
    em.fillRect(20, 150, 34, 46);
    em.fillStyle = '#ff5088';
    em.fillRect(200, 140, 36, 50);
    em.strokeStyle = '#222';
    glyph(em, 24, 158, 26, 610, 0.14);
    glyph(em, 205, 150, 26, 611, 0.14);
    // fascia stripes in the chain's colours
    g.fillStyle = '#18a070';
    g.fillRect(0, 22, 256, 14);
    g.fillStyle = '#f08020';
    g.fillRect(0, 36, 256, 7);
    em.fillStyle = '#18a070';
    em.fillRect(0, 22, 256, 14);
    em.fillStyle = '#f08020';
    em.fillRect(0, 36, 256, 7);
  };
  paint.g_poster = (g, em) => {
    lowWall(g);
    const cols = ['#d84a4a', '#e8c040', '#3a8fd0', '#e8e4d8', '#d060a0', '#40a890'];
    for (let i = 0; i < 6; i++) {
      const x = 14 + (i % 3) * 80 + rnd() * 6, y = 70 + Math.floor(i / 3) * 86 + rnd() * 8;
      g.save();
      g.translate(x + 34, y + 38);
      g.rotate((rnd() - 0.5) * 0.08);
      g.fillStyle = cols[i];
      g.fillRect(-34, -38, 68, 76);
      g.strokeStyle = i === 3 ? '#222' : '#fff';
      glyph(g, -22, -30, 40, 700 + i, 0.14);
      for (let k = 0; k < 4; k++) glyph(g, -28 + k * 14, 16, 12, 720 + i * 4 + k, 0.16);
      g.fillStyle = 'rgba(190,185,170,0.9)';
      if (rnd() < 0.5) g.beginPath(), g.moveTo(34, -38), g.lineTo(34, -16), g.lineTo(14, -38), g.fill(); // torn corner
      g.restore();
    }
    streaks(g, 4, 0.25);
    em.fillStyle = 'rgba(255,220,170,0.0)';
  };
  paint.g_garage = (g, em) => {
    lowWall(g);
    g.fillStyle = '#0b0c0f';
    g.fillRect(18, 70, 220, 186);
    lit(em, 18, 70, 220, 60, 'rgba(180,210,255,0.3)', 'rgba(60,80,120,0)');
    em.fillStyle = '#dfeeff';
    em.fillRect(60, 78, 90, 4);
    g.fillStyle = '#f0c020';
    for (let i = 0; i < 9; i++) g.fillRect(18 + i * 26, 62, 13, 8);
    g.fillStyle = '#23262b';
    g.fillRect(40, 190, 110, 66); // parked car's tail in the dark
    g.fillStyle = '#501010';
    g.fillRect(44, 204, 16, 8);
    g.fillRect(130, 204, 16, 8);
  };
  paint.g_stairs = (g, em) => {
    lowWall(g);
    g.fillStyle = '#101216';
    g.fillRect(84, 60, 92, 196);
    lit(em, 84, 60, 92, 196, 'rgba(210,235,255,0.75)', 'rgba(120,150,180,0.35)');
    em.fillStyle = '#ffffff';
    em.fillRect(100, 68, 60, 5);
    for (let i = 0; i < 9; i++) {
      em.fillStyle = `rgba(14,18,24,${0.35 + i * 0.06})`;
      em.fillRect(84 + i * 3, 250 - i * 16, 92 - i * 6, 8);
    }
    // tenant plates beside the stair
    for (let i = 0; i < 4; i++) {
      const c = NEON[(i * 3 + 1) % NEON.length];
      g.fillStyle = '#16181c';
      g.fillRect(188, 84 + i * 30, 54, 24);
      em.fillStyle = c;
      em.fillRect(190, 86 + i * 30, 50, 20);
      em.strokeStyle = '#111';
      for (let k = 0; k < 3; k++) glyph(em, 193 + k * 15, 89 + i * 30, 13, 800 + i * 3 + k, 0.16);
    }
  };
  // ---- props
  paint.ac_front = (g) => {
    g.fillStyle = '#c9c6ba';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#b3b0a4';
    g.fillRect(170, 14, 76, 228);
    g.fillStyle = '#2b2c2c';
    g.beginPath(), g.arc(92, 128, 78, 0, 6.3), g.fill();
    g.strokeStyle = '#a8a59a';
    g.lineWidth = 4;
    for (let r = 10; r < 80; r += 12) g.beginPath(), g.arc(92, 128, r, 0, 6.3), g.stroke();
    for (let a = 0; a < 6.28; a += 0.785) g.beginPath(), g.moveTo(92, 128), g.lineTo(92 + Math.cos(a) * 78, 128 + Math.sin(a) * 78), g.stroke();
    g.fillStyle = '#8d8a80';
    g.beginPath(), g.arc(92, 128, 13, 0, 6.3), g.fill();
    g.fillStyle = '#35363a';
    for (let y = 30; y < 230; y += 14) g.fillRect(180, y, 56, 6);
    streaks(g, 5, 0.3);
    g.fillStyle = 'rgba(120,70,30,0.3)';
    g.fillRect(0, 236, 256, 20); // rust line
  };
  paint.ac_side = (g) => {
    g.fillStyle = '#bdbaae';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#6d6b64';
    for (let y = 24; y < 236; y += 16) g.fillRect(20, y, 216, 7);
    streaks(g, 4, 0.3);
  };
  paint.concrete = (g) => {
    g.fillStyle = '#a9a7a2';
    g.fillRect(0, 0, 256, 256);
    speck(g, 900, 0.12);
    speck(g, 300, 0.08, true);
    g.strokeStyle = 'rgba(40,40,40,0.35)';
    g.lineWidth = 2;
    g.strokeRect(0, 0, 256, 128);
    g.strokeRect(0, 128, 256, 128);
    g.fillStyle = 'rgba(30,30,30,0.5)';
    for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) g.beginPath(), g.arc(32 + i * 64, 40 + j * 128, 3.5, 0, 6.3), g.fill();
    streaks(g, 9, 0.34);
  };
  paint.metal = (g) => {
    g.fillStyle = '#8e9296';
    g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      const gr = g.createLinearGradient(x, 0, x + 16, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0.28)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0.16)');
      gr.addColorStop(1, 'rgba(0,0,0,0.28)');
      g.fillStyle = gr;
      g.fillRect(x, 0, 16, 256);
    }
    streaks(g, 6, 0.3);
    g.fillStyle = 'rgba(130,70,30,0.22)';
    for (let i = 0; i < 12; i++) g.fillRect(rnd() * 256, 200 + rnd() * 56, 10 + rnd() * 30, 6 + rnd() * 20);
  };
  paint.paver = (g) => {
    g.fillStyle = '#8c8a86';
    g.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd() * 0.09})`;
        g.fillRect(i * 64, j * 64, 64, 64);
      }
    g.strokeStyle = 'rgba(20,20,20,0.5)';
    g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) g.beginPath(), g.moveTo(i * 64, 0), g.lineTo(i * 64, 256), g.moveTo(0, i * 64), g.lineTo(256, i * 64), g.stroke();
    speck(g, 500, 0.14);
    g.fillStyle = 'rgba(10,10,10,0.25)';
    for (let i = 0; i < 6; i++) g.beginPath(), g.ellipse(rnd() * 256, rnd() * 256, 6 + rnd() * 12, 4 + rnd() * 8, rnd(), 0, 6.3), g.fill(); // gum, stains
  };
  paint.tactile = (g) => {
    g.fillStyle = '#c9a21c';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(255,235,120,0.55)';
    for (let i = 0; i < 4; i++) rr(g, 20 + i * 62, 16, 30, 224, 14), g.fill();
    g.fillStyle = 'rgba(60,40,0,0.3)';
    for (let i = 0; i < 4; i++) g.fillRect(48 + i * 62, 16, 5, 224);
    speck(g, 400, 0.2);
    g.strokeStyle = 'rgba(20,20,20,0.5)';
    g.lineWidth = 3;
    g.strokeRect(0, 0, 256, 256);
  };
  paint.train_win = (g, em) => {
    g.fillStyle = '#c3c8cc';
    g.fillRect(0, 0, 256, 256);
    for (let y = 150; y < 256; y += 9) (g.fillStyle = 'rgba(0,0,0,0.07)'), g.fillRect(0, y, 256, 2);
    g.fillStyle = '#1fb2a6';
    g.fillRect(0, 150, 256, 16);
    g.fillStyle = '#f2a23a';
    g.fillRect(0, 166, 256, 6);
    g.fillStyle = '#14181c';
    rr(g, 16, 40, 224, 96, 10), g.fill();
    em.save();
    rr(em, 20, 44, 216, 88, 8), em.clip();
    lit(em, 20, 44, 216, 88, '#e6e2d0', '#bfc4b4');
    em.fillStyle = '#ffffff';
    em.fillRect(20, 46, 216, 5);
    // hand straps and passengers
    em.fillStyle = 'rgba(40,44,48,0.8)';
    for (let i = 0; i < 9; i++) em.fillRect(30 + i * 24, 51, 2, 12), em.beginPath(), em.arc(31 + i * 24, 66, 4, 0, 6.3), em.stroke();
    for (let i = 0; i < 6; i++) {
      if (rnd() < 0.25) continue;
      const x = 30 + i * 36 + rnd() * 10, tall = rnd() < 0.5 ? 0 : 16;
      em.fillStyle = `rgba(${20 + rnd() * 30},${24 + rnd() * 30},${34 + rnd() * 40},0.92)`;
      em.beginPath(), em.arc(x + 10, 84 + tall, 9, 0, 6.3), em.fill();
      rr(em, x - 2, 92 + tall, 25, 50, 8), em.fill();
    }
    em.fillStyle = '#14181c';
    em.fillRect(126, 44, 4, 88);
    em.restore();
    streaks(g, 3, 0.2);
  };
  paint.train_door = (g, em) => {
    g.fillStyle = '#c3c8cc';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#1fb2a6';
    g.fillRect(0, 150, 256, 16);
    g.fillStyle = '#f2a23a';
    g.fillRect(0, 166, 256, 6);
    g.fillStyle = '#aeb4b8';
    g.fillRect(60, 24, 136, 222);
    g.fillStyle = '#30343a';
    g.fillRect(126, 24, 4, 222);
    for (let i = 0; i < 2; i++) {
      g.fillStyle = '#14181c';
      rr(g, 72 + i * 62, 44, 50, 90, 8), g.fill();
      em.fillStyle = '#d8d6c6';
      rr(em, 75 + i * 62, 47, 44, 84, 6), em.fill();
    }
    em.fillStyle = 'rgba(26,30,40,0.9)';
    em.beginPath(), em.arc(100, 78, 9, 0, 6.3), em.fill();
    rr(em, 88, 86, 24, 46, 8), em.fill();
    // small LED destination strip
    g.fillStyle = '#101010';
    g.fillRect(10, 30, 42, 14);
    em.fillStyle = '#ff9a2a';
    em.strokeStyle = '#ff9a2a';
    for (let k = 0; k < 3; k++) glyph(em, 13 + k * 13, 32, 10, 900 + k, 0.18);
  };
  paint.white = (g) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 256);
  };
  const emTile = (c) => (g, em) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 256, 256);
    em.fillStyle = c;
    em.fillRect(0, 0, 256, 256);
  };
  paint.e_white = emTile('#fff6e6');
  paint.e_red = emTile('#ff2414');
  paint.e_amber = emTile('#ffa838');
  paint.e_cyan = emTile('#3fe8ff');
  paint.sticker = (g) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 256);
    const cols = ['#e83a6a', '#20b8d8', '#f4d030', '#30c080', '#f4f4f4', '#8a5cf0', '#ff8030', '#101010'];
    for (let i = 0; i < 16; i++) {
      const x = (i % 4) * 64, y = Math.floor(i / 4) * 64;
      g.fillStyle = cols[i % cols.length];
      if (i % 3 === 0) g.beginPath(), g.arc(x + 32, y + 32, 28, 0, 6.3), g.fill();
      else rr(g, x + 4, y + 10, 56, 44, 6), g.fill();
      g.strokeStyle = i % cols.length === 4 || i % cols.length === 2 ? '#111' : '#fff';
      glyph(g, x + 16, y + 16, 32, 950 + i, 0.15);
    }
  };
  paint.can = (g) => {
    const gr = g.createLinearGradient(0, 0, 256, 0);
    gr.addColorStop(0, '#3a1408');
    gr.addColorStop(0.5, '#a8481c');
    gr.addColorStop(1, '#3a1408');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#e8d8a8';
    g.fillRect(0, 40, 256, 10);
    g.fillRect(0, 206, 256, 10);
    for (let i = 0; i < 2; i++) {
      g.strokeStyle = '#f4ead0';
      glyph(g, 24 + i * 128, 80, 80, 980, 0.13);
      g.strokeStyle = '#f0c040';
      for (let k = 0; k < 4; k++) glyph(g, 20 + i * 128 + k * 24, 170, 20, 984 + k, 0.15);
    }
  };
  paint.wood = (g) => {
    g.fillStyle = '#8a6a48';
    g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 42) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,220,170'},${0.05 + rnd() * 0.1})`;
      g.fillRect(x, 0, 42, 256);
      g.fillStyle = 'rgba(20,10,4,0.5)';
      g.fillRect(x, 0, 2, 256);
    }
    for (let i = 0; i < 90; i++) (g.fillStyle = `rgba(30,16,6,${rnd() * 0.16})`), g.fillRect(rnd() * 256, 0, 1 + rnd() * 2, 256);
  };
  paint.awning = (g) => {
    for (let i = 0; i < 8; i++) (g.fillStyle = i % 2 ? '#e8e2d2' : '#c8c2b0'), g.fillRect(i * 32, 0, 32, 256);
    streaks(g, 8, 0.3);
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.fillRect(0, 236, 256, 20);
  };
  paint.roof = (g) => {
    g.fillStyle = '#6d7072';
    g.fillRect(0, 0, 256, 256);
    speck(g, 1400, 0.2);
    speck(g, 400, 0.1, true);
    g.fillStyle = 'rgba(10,14,20,0.35)';
    for (let i = 0; i < 5; i++) g.beginPath(), g.ellipse(rnd() * 256, rnd() * 256, 20 + rnd() * 40, 12 + rnd() * 24, rnd() * 3, 0, 6.3), g.fill();
  };
  paint.crate = (g) => {
    g.fillStyle = '#d8b020';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#20180a';
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) rr(g, 14 + i * 60, 30 + j * 72, 46, 52, 8), g.fill();
    g.strokeStyle = '#3a2a08';
    g.lineWidth = 6;
    g.strokeRect(3, 3, 250, 250);
    g.strokeStyle = '#fff';
    for (let k = 0; k < 3; k++) glyph(g, 80 + k * 34, 4, 24, 990 + k, 0.14);
  };
  paint.tiles = (g) => {
    g.fillStyle = '#d9d6cc';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(40,40,40,0.4)';
    g.lineWidth = 1.5;
    for (let i = 0; i <= 8; i++) g.beginPath(), g.moveTo(i * 32, 0), g.lineTo(i * 32, 256), g.moveTo(0, i * 32), g.lineTo(256, i * 32), g.stroke();
    streaks(g, 8, 0.3);
  };

  const col = document.createElement('canvas');
  col.width = col.height = TILE * GRID;
  const emi = document.createElement('canvas');
  emi.width = emi.height = (TILE * GRID) / 2;
  const g = col.getContext('2d'), em = emi.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, col.width, col.height);
  em.fillStyle = '#000';
  em.fillRect(0, 0, emi.width, emi.height);
  NAMES.forEach((row, j) =>
    row.forEach((name, i) => {
      const inset = 1.5 / (TILE * GRID);
      R[name] = [i / GRID + inset, 1 - (j + 1) / GRID + inset, (i + 1) / GRID - inset, 1 - j / GRID - inset];
      g.save();
      g.translate(i * TILE, j * TILE);
      g.beginPath(), g.rect(0, 0, TILE, TILE), g.clip();
      em.save();
      em.scale(0.5, 0.5);
      em.translate(i * TILE, j * TILE);
      em.beginPath(), em.rect(0, 0, TILE, TILE), em.clip();
      (paint[name] || paint.white)(g, em);
      g.restore();
      em.restore();
    }),
  );
  const mk = (c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { map: mk(col), emissive: mk(emi), R };
}

// ------------------------------------------------------------------ signage sheet
export function buildSignAtlas() {
  const rnd = makeRnd(9113);
  const SIZE = 2048;
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, SIZE, SIZE);
  let sx = 0, sy = 0, sh = 0;
  const out = { blade: [], wide: [], horiz: [], square: [], tenant: [], vend: [], misc: {} };
  const alloc = (w, h) => {
    if (sx + w > SIZE) (sx = 0), (sy += sh), (sh = 0);
    const r = { x: sx, y: sy, w, h };
    sx += w;
    sh = Math.max(sh, h);
    return r;
  };
  const PAD = 5;
  const add = (list, w, h, col, draw, box) => {
    const r = alloc(w, h);
    g.save();
    g.translate(r.x + PAD, r.y + PAD);
    g.beginPath(), g.rect(0, 0, w - PAD * 2, h - PAD * 2), g.clip();
    draw(g, w - PAD * 2, h - PAD * 2);
    g.restore();
    const s = { rect: [(r.x + PAD) / SIZE, 1 - (r.y + h - PAD) / SIZE, (r.x + w - PAD) / SIZE, 1 - (r.y + PAD) / SIZE], aspect: w / h, col };
    s.box = !!box; // mostly lit acrylic (not thin tubes on black): the scene drives these lower
    if (list) list.push(s);
    return s;
  };
  const backing = (g, w, h, tone = '#07080c') => {
    g.fillStyle = tone;
    g.fillRect(0, 0, w, h);
  };
  const tubeBorder = (g, w, h, col, inset = 7) => {
    g.save();
    g.shadowColor = col;
    g.shadowBlur = 14;
    g.strokeStyle = col;
    g.lineWidth = 4;
    rr(g, inset, inset, w - inset * 2, h - inset * 2, 10), g.stroke(), g.stroke();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 1.4;
    g.stroke();
    g.restore();
  };
  let seed = 1;
  // --- vertical blade signs: neon tubes
  for (let i = 0; i < 8; i++) {
    const col = NEON[i % NEON.length], col2 = NEON[(i * 3 + 4) % NEON.length];
    add(out.blade, 128, 512, col, (g, w, h) => {
      backing(g, w, h);
      tubeBorder(g, w, h, col2);
      const n = 4 + (i % 2);
      const s = Math.min(w - 34, (h - 40) / n - 8);
      for (let k = 0; k < n; k++) neonGlyph(g, (w - s) / 2, 22 + k * ((h - 40) / n) + ((h - 40) / n - s) / 2, s, seed++, col);
    });
  }
  // --- vertical blade signs: light boxes
  for (let i = 0; i < 8; i++) {
    const col = NEON[(i * 2 + 1) % NEON.length];
    const dark = i % 3 === 0;
    add(out.blade, 128, 512, col, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      if (dark) gr.addColorStop(0, '#101014'), gr.addColorStop(1, '#16101a');
      else gr.addColorStop(0, col), gr.addColorStop(1, NEON[(i * 2 + 4) % NEON.length]);
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      if (!dark) {
        // uneven tubes behind the acrylic, grime at the bottom
        const hg = g.createLinearGradient(0, 0, w, 0);
        hg.addColorStop(0, 'rgba(0,0,0,0.25)'), hg.addColorStop(0.5, 'rgba(255,255,255,0.18)'), hg.addColorStop(1, 'rgba(0,0,0,0.25)');
        g.fillStyle = hg;
        g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.fillRect(0, h - 26, w, 26);
      }
      const n = 4 + (i % 3);
      const cell = (h - 70) / n, s = Math.min(w - 30, cell - 8);
      g.strokeStyle = dark ? col : i % 2 ? '#fff' : '#12060e';
      for (let k = 0; k < n; k++) {
        if (dark) neonGlyph(g, (w - s) / 2, 12 + k * cell + (cell - s) / 2, s, seed++, col, 0.12);
        else glyph(g, (w - s) / 2, 12 + k * cell + (cell - s) / 2, s, seed++, 0.15);
      }
      g.fillStyle = dark ? col : '#fff';
      g.fillRect(8, h - 54, w - 16, 3);
      solidText(g, BRANDS[(i * 5 + 2) % BRANDS.length], w / 2, h - 30, 22, dark ? col : '#fff', w - 16);
    }, !dark);
  }
  // --- wider vertical boards
  for (let i = 0; i < 6; i++) {
    const col = NEON[(i * 3 + 2) % NEON.length], col2 = NEON[(i + 5) % NEON.length];
    add(out.wide, 224, 512, col, (g, w, h) => {
      backing(g, w, h, i % 2 ? '#0a0610' : '#06090e');
      if (i % 2 === 0) {
        tubeBorder(g, w, h, col2, 9);
        neonGlyph(g, 36, 36, w - 72, seed++, col, 0.09);
        neonGlyph(g, 36, 36 + (w - 60), w - 72, seed++, col, 0.09);
        neonText(g, BRANDS[(i * 2) % BRANDS.length], w / 2, h - 96, 40, col2, w - 44);
        g.strokeStyle = col;
        for (let k = 0; k < 6; k++) neonGlyph(g, 26 + k * 28, h - 58, 22, seed++, col, 0.14);
      } else {
        // LED board: dotted characters
        g.fillStyle = col;
        g.fillRect(8, 8, w - 16, h - 16);
        g.fillStyle = 'rgba(0,0,0,0.82)';
        g.fillRect(16, 16, w - 32, h - 32);
        g.strokeStyle = col;
        g.shadowColor = col;
        g.shadowBlur = 10;
        for (let k = 0; k < 3; k++) glyph(g, 44, 34 + k * 132, w - 88, seed++, 0.12);
        g.shadowBlur = 0;
        solidText(g, BRANDS[(i * 2 + 3) % BRANDS.length], w / 2, h - 54, 34, col2, w - 50);
        g.fillStyle = 'rgba(0,0,0,0.45)';
        for (let y = 16; y < h - 16; y += 5) g.fillRect(16, y, w - 32, 1.6);
      }
    });
  }
  // --- tenant columns: a stack of small boards, one per floor
  for (let i = 0; i < 4; i++) {
    add(out.tenant, 128, 512, NEON[(i * 3) % NEON.length], (g, w, h) => {
      backing(g, w, h, '#0b0c10');
      const n = 7;
      for (let k = 0; k < n; k++) {
        const col = NEON[(k * 3 + i * 2) % NEON.length];
        const y = 4 + (k * (h - 8)) / n, hh = (h - 8) / n - 5;
        const dead = (k + i) % 6 === 4; // one tenant moved out
        g.fillStyle = dead ? '#1c1c20' : k % 2 ? col : '#f4efe4';
        g.fillRect(4, y, w - 8, hh);
        g.strokeStyle = dead ? '#333' : k % 2 ? '#fff' : col;
        const s = hh - 16;
        for (let q = 0; q < 2; q++) glyph(g, 8 + q * (s + 2), y + 8, s, seed++, 0.16);
        g.fillStyle = g.strokeStyle;
        g.font = '700 15px Arial, sans-serif';
        g.fillText(`${n - k}F`, w - 34, y + hh - 9);
      }
    }, true);
  }
  // --- square / round logo signs
  for (let i = 0; i < 8; i++) {
    const col = NEON[(i * 4 + 1) % NEON.length], col2 = NEON[(i * 4 + 6) % NEON.length];
    add(out.square, 256, 256, col, (g, w, h) => {
      backing(g, w, h, '#06070b');
      if (i % 2 === 0) {
        g.save();
        g.shadowColor = col2;
        g.shadowBlur = 18;
        g.strokeStyle = col2;
        g.lineWidth = 6;
        g.beginPath(), g.arc(w / 2, h / 2, w / 2 - 20, 0, 6.3), g.stroke(), g.stroke();
        g.restore();
        neonGlyph(g, 62, 54, w - 124, seed++, col, 0.1);
        g.strokeStyle = col2;
        for (let k = 0; k < 4; k++) neonGlyph(g, 76 + k * 26, h - 66, 20, seed++, col2, 0.15);
      } else {
        g.fillStyle = col;
        rr(g, 8, 8, w - 16, h - 16, 18), g.fill();
        const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.7);
        gr.addColorStop(0, 'rgba(255,255,255,0.3)'), gr.addColorStop(1, 'rgba(0,0,0,0.3)');
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#fff';
        glyph(g, 52, 28, w - 104, seed++, 0.14);
        solidText(g, BRANDS[(i * 3 + 1) % BRANDS.length], w / 2, h - 46, 36, '#10060c', w - 50);
      }
    }, i % 2 === 1);
  }
  // --- horizontal brand signs
  for (let i = 0; i < 12; i++) {
    const col = NEON[(i * 2 + 3) % NEON.length], col2 = NEON[(i + 1) % NEON.length];
    add(out.horiz, 512, 128, col, (g, w, h) => {
      const k = i % 3;
      if (k === 0) {
        backing(g, w, h);
        tubeBorder(g, w, h, col2, 6);
        neonText(g, BRANDS[i % BRANDS.length], w / 2, h / 2 + 2, 62, col, w - 50);
      } else if (k === 1) {
        const gr = g.createLinearGradient(0, 0, w, 0);
        gr.addColorStop(0, col), gr.addColorStop(1, col2);
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(0,0,0,0.14)';
        g.fillRect(0, h - 16, w, 16);
        g.strokeStyle = '#fff';
        const n = 5;
        for (let q = 0; q < n; q++) glyph(g, 20 + q * 60, 22, h - 44, seed++, 0.16);
        solidText(g, BRANDS[(i + 4) % BRANDS.length], w - 100, h / 2, 34, '#14060c', 170);
      } else {
        backing(g, w, h, '#08060c');
        for (let q = 0; q < 6; q++) neonGlyph(g, 14 + q * 82, 20, h - 40, seed++, q % 2 ? col : col2, 0.11);
      }
    }, i % 3 === 1);
  }
  // --- vending machine fronts
  for (let i = 0; i < 3; i++) {
    const body = ['#f4f6f8', '#e03a30', '#2a62d8'][i];
    add(out.vend, 160, 320, '#eaf4ff', (g, w, h) => {
      g.fillStyle = body;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#e8f4ff';
      g.fillRect(10, 12, w - 20, h * 0.56);
      const cols = ['#e84030', '#f0c020', '#2890d8', '#30b060', '#f4f4f4', '#a06030', '#f080b0', '#202020', '#f08020'];
      for (let r = 0; r < 3; r++) {
        g.fillStyle = 'rgba(180,200,220,0.9)';
        g.fillRect(10, 12 + (r + 1) * (h * 0.56) / 3 - 16, w - 20, 16);
        for (let q = 0; q < 7; q++) {
          const cx = 20 + q * ((w - 40) / 6.5), cy = 12 + (r + 1) * (h * 0.56) / 3 - 18;
          g.fillStyle = cols[Math.floor(rnd() * cols.length)];
          rr(g, cx - 8, cy - 40, 16, 40, 4), g.fill();
          g.fillStyle = 'rgba(255,255,255,0.75)';
          g.fillRect(cx - 8, cy - 26, 16, 9);
          g.fillStyle = rnd() < 0.15 ? '#ff3020' : '#30a0ff';
          g.fillRect(cx - 5, cy + 6, 10, 5); // price button (red = sold out)
        }
      }
      g.fillStyle = 'rgba(0,0,0,0.75)';
      g.fillRect(10, h * 0.62, w - 20, h * 0.3);
      g.fillStyle = '#101418';
      rr(g, 24, h * 0.8, w - 48, 30, 5), g.fill(); // pick-up flap
      g.fillStyle = '#30ff90';
      g.fillRect(w - 50, h * 0.66, 30, 12);
      g.strokeStyle = body === '#f4f6f8' ? '#19e3ff' : '#fff';
      for (let k = 0; k < 4; k++) glyph(g, 22 + k * 24, h * 0.655, 20, 60 + i * 4 + k, 0.15);
    });
  }
  // --- odds and ends
  out.misc.lantern = add(null, 128, 192, '#ff5a30', (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, '#a01808'), gr.addColorStop(0.5, '#ff5a2a'), gr.addColorStop(1, '#a01808');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(80,10,0,0.45)';
    g.lineWidth = 1.5;
    for (let y = 8; y < h; y += 11) g.beginPath(), g.moveTo(0, y), g.lineTo(w, y), g.stroke();
    g.strokeStyle = '#1a0806';
    glyph(g, 28, 30, w - 56, 41, 0.15);
    glyph(g, 28, 30 + (w - 50), w - 56, 42, 0.15);
  });
  out.misc.lanternW = add(null, 128, 192, '#ffd9a0', (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, '#c89858'), gr.addColorStop(0.5, '#fff0cc'), gr.addColorStop(1, '#c89858');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,80,30,0.4)';
    g.lineWidth = 1.5;
    for (let y = 8; y < h; y += 11) g.beginPath(), g.moveTo(0, y), g.lineTo(w, y), g.stroke();
    g.strokeStyle = '#b01818';
    glyph(g, 28, 30, w - 56, 47, 0.15);
    glyph(g, 28, 30 + (w - 50), w - 56, 48, 0.15);
  });
  out.misc.noren = add(null, 512, 128, '#ffb060', (g, w, h) => {
    g.fillStyle = '#b02418';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(i * (w / 5) - 2, h * 0.35, 4, h);
      g.strokeStyle = '#fff4dc';
      glyph(g, i * (w / 5) + 20, 22, h - 44, 50 + i, 0.14);
    }
    g.fillStyle = 'rgba(255,200,120,0.15)';
    g.fillRect(0, 0, w, h);
  });
  out.misc.menu = add(null, 256, 128, '#fff1d6', (g, w, h) => {
    g.fillStyle = '#f6ecd4';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#201008';
    for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) glyph(g, 12 + k * 26, 10 + r * 36, 22, 70 + r * 7 + k, 0.15);
    g.fillStyle = '#c02010';
    for (let r = 0; r < 3; r++) g.fillRect(204, 16 + r * 36, 34, 12);
  });
  out.misc.led = add(null, 512, 64, '#ff9a2a', (g, w, h) => {
    g.fillStyle = '#060606';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ff9a2a';
    g.shadowColor = '#ff7a10';
    g.shadowBlur = 6;
    for (let k = 0; k < 11; k++) glyph(g, 10 + k * 45, 10, h - 20, 110 + k, 0.14);
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(0,0,0,0.4)';
    for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1.2, h);
  });
  out.misc.white = add(null, 64, 64, '#ffffff', (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(-PAD, -PAD, w + PAD * 2, h + PAD * 2);
  });
  out.misc.street = add(null, 256, 64, '#3a7bff', (g, w, h) => {
    g.fillStyle = '#1a4fd0';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.strokeRect(4, 4, w - 8, h - 8);
    for (let k = 0; k < 5; k++) glyph(g, 16 + k * 44, 12, h - 24, 130 + k, 0.14);
  });
  if (sy + sh > SIZE) console.error('neon_city: sign atlas overflow', sy + sh);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  out.tex = t;
  return out;
}

// ------------------------------------------------------------------ road: 4 m x 64 m of worn one-way street
export function buildRoadTexture() {
  const rnd = makeRnd(5521);
  const W = 256, H = 4096, M = 64; // px per metre
  return tex(W, H, (g) => {
    g.fillStyle = '#2a2b2e';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 26000; i++) {
      const v = rnd();
      g.fillStyle = v < 0.5 ? `rgba(0,0,0,${rnd() * 0.3})` : `rgba(190,190,200,${rnd() * 0.12})`;
      g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    // re-laid patches and utility trenches
    for (let i = 0; i < 16; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '10,10,12' : '70,70,76'},${0.25 + rnd() * 0.25})`;
      const w = 40 + rnd() * 120;
      g.fillRect(rnd() * (W - w), rnd() * H, w, 60 + rnd() * 300);
    }
    g.fillStyle = 'rgba(8,8,10,0.4)';
    g.fillRect(150, 0, 22, H);
    // cracks
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 1.3;
    for (let i = 0; i < 40; i++) {
      let x = rnd() * W, y = rnd() * H;
      g.beginPath(), g.moveTo(x, y);
      for (let k = 0; k < 8; k++) (x += (rnd() - 0.5) * 30), (y += rnd() * 40), g.lineTo(x, y);
      g.stroke();
    }
    const paintCol = 'rgba(226,226,220,0.9)';
    // edge lines
    g.fillStyle = paintCol;
    g.fillRect(12, 0, 8, H);
    g.fillRect(W - 20, 0, 8, H);
    const at = (z) => (4 - z) * M; // world z -> canvas y
    // zebra crossing at z = -30
    for (let i = 0; i < 6; i++) g.fillRect(26 + i * 36, at(-28.6), 22, 2.8 * M);
    // stop line and the painted word before it (invented script)
    g.fillRect(24, at(-26.6), W - 48, 0.35 * M);
    g.save();
    g.strokeStyle = paintCol;
    g.translate(W / 2, at(-23.2));
    g.scale(1, 2.4); // stretched for drivers, like real road lettering
    glyph(g, -70, -52, 64, 2001, 0.2);
    glyph(g, 6, -52, 64, 2002, 0.2);
    g.restore();
    // diamond ahead-of-crossing marks
    g.strokeStyle = paintCol;
    g.lineWidth = 7;
    for (const z of [-12, -17]) {
      const y = at(z);
      g.beginPath(), g.moveTo(W / 2, y - 110), g.lineTo(W / 2 + 34, y), g.lineTo(W / 2, y + 110), g.lineTo(W / 2 - 34, y), g.closePath(), g.stroke();
    }
    // a second crossing far down the block and arrows
    for (let i = 0; i < 6; i++) g.fillRect(26 + i * 36, at(-56), 22, 2.4 * M);
    g.fillStyle = paintCol;
    for (const z of [-5, -39]) {
      const y = at(z);
      g.fillRect(W / 2 - 5, y - 60, 10, 150);
      g.beginPath(), g.moveTo(W / 2, y - 130), g.lineTo(W / 2 + 26, y - 50), g.lineTo(W / 2 - 26, y - 50), g.fill();
    }
    // wear: scuff the paint
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(36,37,40,${0.3 + rnd() * 0.5})`;
      g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 4, 1 + rnd() * 5);
    }
    // manholes and a drain
    for (const [x, z] of [[92, -9], [170, -20.5], [80, -35], [150, -47]]) {
      const y = at(z);
      g.fillStyle = '#1a1b1d';
      g.beginPath(), g.arc(x, y, 21, 0, 6.3), g.fill();
      g.strokeStyle = '#4a4b4e';
      g.lineWidth = 2.5;
      g.beginPath(), g.arc(x, y, 19, 0, 6.3), g.stroke();
      g.beginPath(), g.arc(x, y, 11, 0, 6.3), g.stroke();
      for (let a = 0; a < 6.28; a += 0.524) g.beginPath(), g.moveTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11), g.lineTo(x + Math.cos(a) * 19, y + Math.sin(a) * 19), g.stroke();
    }
    // tyre-polished wheel tracks
    for (const x of [78, 178]) {
      const gr = g.createLinearGradient(x - 22, 0, x + 22, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0)'), gr.addColorStop(0.5, 'rgba(0,0,0,0.2)'), gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x - 22, 0, 44, H);
    }
  }, [1, 1]);
}

/** White-on-black mask for the giant screen: logo character, brand, a line of small print. */
export function buildScreenMask() {
  return tex(256, 512, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff';
    glyph(g, 48, 70, 160, 3001, 0.13);
    g.font = '900 46px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText('ZENQUO', w / 2, 300, 220);
    for (let k = 0; k < 7; k++) glyph(g, 22 + k * 31, 326, 24, 3010 + k, 0.14);
  });
}
