// Night drive: the roadside. One group, PERIOD metres long and periodic, that slides towards the car:
// worn asphalt with a dashed centre line, the guard rail and the drop to the sea on the left, a rock cut
// and a hillside on the right, sodium lamps, leaning palms, agaves and bougainvillea, utility poles with
// sagging wires, signs, two billboards, a motel with its neon, a bus shelter and houses up the hill.
import * as THREE from 'three';
import { makeRnd, tex, tint, mergeStatic, hash01 } from '../../kit.js';
import { PERIOD, FAR, BACK, LAMP_GAP, LAMP_X, LAMP_Y, ROAD, TAU, bendPatch, Glows, loft, pn, n2, fbm, GLSL_ND } from './shared.js';

const Z0 = -(FAR + PERIOD),
  Z1 = BACK;
/** Calls fn(z) for every copy of base position z (-PERIOD..0] that falls inside the built strip. */
const rep = (z, fn) => {
  for (let k = 1; k >= -2; k--) {
    const zz = z + k * PERIOD;
    if (zz <= Z1 && zz >= Z0) fn(zz, k);
  }
};
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------- where things stand along one period (base z, 0 .. -PERIOD)
const MOTEL_Z = -196,
  BILL_A = -78,
  BILL_B = -412,
  SHELTER_Z = -306,
  GUIDE_Z = -348;
/** 1 on the flat pads cut into the hill (motel forecourt, bus bay), 0 elsewhere. */
const padAt = (z) => {
  const w = ((z % PERIOD) + PERIOD) % PERIOD,
    d1 = Math.abs(w - (PERIOD + MOTEL_Z)),
    d2 = Math.abs(w - (PERIOD + SHELTER_Z));
  return Math.max(1 - sm(34, 50, d1), 1 - sm(9, 16, d2));
};
/** Height of the rock cut beside the road. */
const wallH = (z) => (0.6 + 11 * Math.pow(pn(z, 2, 1), 1.6) + 1.2 * pn(z, 9, 2)) * (1 - padAt(z)) + 0.12;
/** Ground height right of the road (x >= ROAD.right). */
export function groundR(x, z) {
  if (x <= 4.05) return x > 3.9 ? 0.16 : x > 3.3 ? 0.14 : 0;
  const hw = wallH(z),
    pad = padAt(z);
  if (x <= 4.95) return hw * Math.pow((x - 4.05) / 0.9, 0.7) * (0.92 + 0.16 * n2(z * 0.7, x * 3));
  const slope = (0.22 + 0.5 * pn(z, 3, 4)) * (1 - 0.9 * pad * (1 - sm(30, 46, x)));
  return hw + (x - 4.95) * slope + 2.2 * (fbm(x * 0.09 + 3, z * 0.06) - 0.5) * sm(5, 14, x) * (1 - pad);
}
/** Ground height left of the road: a gravel verge, then the cliff. */
export function groundL(x, z) {
  const t = -x - 7.7; // metres past the edge of the verge
  if (t <= 0) return -0.02;
  const lip = 0.6 * (pn(z, 12, 5) - 0.5);
  return -(Math.pow(t, 1.35) * (1.25 + 0.5 * pn(z, 5, 6))) + lip * Math.min(1, t) + 0.8 * (n2(x * 0.5, z * 0.3) - 0.5) * Math.min(1, t * 0.4);
}

// ---------- textures
function roadTexture() {
  // one 40 m tile (v) across the full 9.7 m of carriageway and shoulders (u)
  const W = 512,
    H = 2048,
    X = (x) => ((x - ROAD.left) / (ROAD.right - ROAD.left)) * W,
    Y = (m) => (m / 40) * H;
  return tex(W, H, (g) => {
    const r = makeRnd(40);
    g.fillStyle = '#34353a';
    g.fillRect(0, 0, W, H);
    // aggregate
    for (let i = 0; i < 26000; i++) {
      const v = 30 + r() * 70;
      g.fillStyle = `rgba(${v},${v},${v + 4},${0.25 + 0.5 * r()})`;
      g.fillRect(r() * W, r() * H, 1 + r() * 1.5, 1 + r() * 1.5);
    }
    // older, paler surface on the shoulders
    [
      [ROAD.left, ROAD.edgeL - 0.1],
      [ROAD.edgeR + 0.1, ROAD.right],
    ].forEach(([a, b]) => {
      g.fillStyle = 'rgba(92,88,82,0.45)';
      g.fillRect(X(a), 0, X(b) - X(a), H);
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(${120 + r() * 60},${115 + r() * 50},${100 + r() * 40},0.35)`;
        g.fillRect(X(a) + r() * (X(b) - X(a)), r() * H, 1.5, 1.5);
      }
    });
    // polished wheel tracks and the oil line between them
    [-3.5, 0].forEach((c) => {
      [-0.85, 0.85].forEach((o) => {
        const gr = g.createLinearGradient(X(c + o - 0.42), 0, X(c + o + 0.42), 0);
        gr.addColorStop(0, 'rgba(18,18,22,0)');
        gr.addColorStop(0.5, 'rgba(18,18,22,0.34)');
        gr.addColorStop(1, 'rgba(18,18,22,0)');
        g.fillStyle = gr;
        g.fillRect(X(c + o - 0.42), 0, X(0.84) - X(0), H);
      });
      for (let i = 0; i < 26; i++) {
        g.fillStyle = `rgba(10,10,14,${0.12 + 0.2 * r()})`;
        g.beginPath();
        g.ellipse(X(c + (r() - 0.5) * 0.3), r() * H, 3 + r() * 6, 6 + r() * 26, 0, 0, TAU);
        g.fill();
      }
    });
    // repairs: two patches and tar-sealed cracks
    g.fillStyle = 'rgba(22,22,26,0.6)';
    g.fillRect(X(-0.9), Y(11), X(1.9) - X(0), Y(3.2));
    g.fillStyle = 'rgba(70,70,74,0.5)';
    g.fillRect(X(-4.9), Y(27), X(2.4) - X(0), Y(5));
    g.strokeStyle = 'rgba(8,8,10,0.85)';
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      let x = X(ROAD.edgeL + r() * (ROAD.edgeR - ROAD.edgeL)),
        y = r() * H;
      g.lineWidth = 1.5 + r() * 2;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 9; k++) {
        x += (r() - 0.5) * 34;
        y += 18 + r() * 40;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // paint, worn: edge lines, and a dashed yellow centre line (3 m on, 7 m off)
    const line = (x, y0, y1, w, col) => {
      g.fillStyle = col;
      g.fillRect(X(x) - w / 2, y0, w, y1 - y0);
      for (let i = 0; i < (y1 - y0) * 0.6; i++) {
        g.fillStyle = `rgba(52,53,58,${0.3 + 0.5 * r()})`;
        g.fillRect(X(x) - w / 2 + r() * w, y0 + r() * (y1 - y0), 1 + r() * 2, 1 + r() * 4);
      }
    };
    line(ROAD.edgeL, 0, H, 7, '#c9c9c2');
    line(ROAD.edgeR, 0, H, 7, '#cfcfc8');
    for (let k = 0; k < 4; k++) line(ROAD.centre, Y(k * 10 + 1), Y(k * 10 + 4), 7, '#d9a92c');
    // raised reflectors between the dashes
    for (let k = 0; k < 4; k++) {
      g.fillStyle = '#fff2c0';
      g.fillRect(X(ROAD.centre) - 3, Y(k * 10 + 7) - 3, 6, 6);
    }
    // a skid mark that leaves the lane
    g.strokeStyle = 'rgba(8,8,10,0.4)';
    g.lineWidth = 5;
    [-0.8, 0.75].forEach((o) => {
      g.beginPath();
      g.moveTo(X(o), Y(20));
      g.bezierCurveTo(X(o), Y(23), X(o + 0.5), Y(26), X(o + 1.3), Y(28.5));
      g.stroke();
    });
  });
}

function rockTexture() {
  return tex(
    256,
    256,
    (g, w) => {
      const r = makeRnd(71);
      g.fillStyle = '#8a8378';
      g.fillRect(0, 0, w, w);
      for (let i = 0; i < 900; i++) {
        const v = 90 + r() * 80;
        g.fillStyle = `rgba(${v},${v * 0.95},${v * 0.86},${0.2 + 0.3 * r()})`;
        g.fillRect(r() * w, r() * w, 2 + r() * 14, 1 + r() * 5);
      }
      g.strokeStyle = 'rgba(30,26,22,0.5)';
      for (let i = 0; i < 40; i++) {
        g.lineWidth = 0.6 + r() * 1.6;
        let x = r() * w,
          y = r() * w;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 5; k++) {
          x += (r() - 0.3) * 40;
          y += (r() - 0.5) * 22;
          g.lineTo(x, y);
        }
        g.stroke();
      }
    },
    [1, 1],
  );
}

/** Plant atlas, 4 x 2 cells of 256: frond half, bark, agave, dry grass, bougainvillea, shrub, dead frond, yucca. */
function plantTexture() {
  return tex(1024, 512, (g) => {
    const r = makeRnd(313);
    g.clearRect(0, 0, 1024, 512);
    // [0] half a palm frond: rachis along the bottom edge (v = 0 in the cell), leaflets raking outwards
    g.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const k = i / 45,
        x = 6 + k * 244,
        len = 250 * Math.pow(Math.sin(Math.PI * (0.06 + 0.9 * k)), 0.55) * (0.82 + 0.18 * r());
      g.strokeStyle = `rgb(${150 + r() * 60},${190 + r() * 50},${120 + r() * 50})`;
      g.lineWidth = 4.2 - 1.6 * k;
      g.beginPath();
      g.moveTo(x, 255);
      g.quadraticCurveTo(x + 10, 255 - len * 0.5, x + 26 + r() * 10, 255 - len);
      g.stroke();
    }
    g.fillStyle = '#c9c79a';
    g.fillRect(0, 250, 256, 6);
    // [1] bark: ringed, fibrous
    g.fillStyle = '#b3a694';
    g.fillRect(256, 0, 256, 256);
    for (let y = 0; y < 256; y += 9) {
      g.fillStyle = `rgba(60,50,40,${0.35 + 0.3 * r()})`;
      g.fillRect(256, y + r() * 2, 256, 2.2);
      for (let i = 0; i < 26; i++) {
        g.fillStyle = `rgba(${80 + r() * 90},${70 + r() * 80},${60 + r() * 60},0.35)`;
        g.fillRect(256 + r() * 256, y + 2 + r() * 6, 1 + r() * 2, 3 + r() * 4);
      }
    }
    // [2] agave: a rosette of thick grey-green blades
    const blades = (cx, cy, n, len, spread, wid, col) => {
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * spread + (r() - 0.5) * 0.12,
          l = len * (0.6 + 0.4 * Math.sin((i / (n - 1)) * Math.PI)) * (0.85 + 0.3 * r());
        const tx = cx + Math.cos(a) * l,
          ty = cy + Math.sin(a) * l * (0.9 + 0.2 * r()),
          nx = -Math.sin(a) * wid,
          ny = Math.cos(a) * wid;
        g.fillStyle = col(r());
        g.beginPath();
        g.moveTo(cx - nx, cy - ny);
        g.quadraticCurveTo(cx + (tx - cx) * 0.5 - nx * 1.3, cy + (ty - cy) * 0.5 - ny * 1.3, tx, ty);
        g.quadraticCurveTo(cx + (tx - cx) * 0.5 + nx * 1.3, cy + (ty - cy) * 0.5 + ny * 1.3, cx + nx, cy + ny);
        g.fill();
      }
    };
    blades(512 + 128, 252, 17, 215, 2.7, 13, (k) => `rgb(${120 + k * 40},${160 + k * 40},${140 + k * 30})`);
    // [3] dry grass
    for (let i = 0; i < 150; i++) {
      const x = 768 + 20 + r() * 216,
        hh = 70 + r() * 170,
        lean = (r() - 0.5) * 80;
      g.strokeStyle = `rgb(${170 + r() * 60},${160 + r() * 50},${100 + r() * 40})`;
      g.lineWidth = 1 + r() * 1.6;
      g.beginPath();
      g.moveTo(x, 256);
      g.quadraticCurveTo(x + lean * 0.2, 256 - hh * 0.6, x + lean, 256 - hh);
      g.stroke();
    }
    // [4] bougainvillea: a dense dark bush smothered in magenta bracts
    const bush = (ox, oy, leaf, flower, nf) => {
      for (let i = 0; i < 260; i++) {
        const a = r() * TAU,
          d = Math.sqrt(r()),
          x = ox + 128 + Math.cos(a) * d * 118,
          y = oy + 250 - Math.abs(Math.sin(a)) * d * 215 - r() * 14;
        g.fillStyle = leaf(r());
        g.beginPath();
        g.ellipse(x, y, 7 + r() * 11, 5 + r() * 8, r() * 3, 0, TAU);
        g.fill();
      }
      for (let i = 0; i < nf; i++) {
        const a = r() * TAU,
          d = Math.sqrt(r()),
          x = ox + 128 + Math.cos(a) * d * 112,
          y = oy + 244 - Math.abs(Math.sin(a)) * d * 205;
        g.fillStyle = flower(r());
        g.beginPath();
        g.ellipse(x, y, 3 + r() * 4, 2.5 + r() * 3, r() * 3, 0, TAU);
        g.fill();
      }
    };
    bush(0, 256, (k) => `rgb(${50 + k * 40},${95 + k * 50},${50 + k * 30})`, (k) => `rgb(${225 + k * 30},${50 + k * 60},${140 + k * 70})`, 300);
    // [5] coastal shrub
    bush(256, 256, (k) => `rgb(${70 + k * 50},${100 + k * 50},${60 + k * 30})`, (k) => `rgb(${120 + k * 50},${150 + k * 40},${80 + k * 30})`, 60);
    // [6] a dead frond: the same shape, straw brown and ragged
    for (let i = 0; i < 30; i++) {
      const k = i / 29,
        x = 512 + 6 + k * 244,
        len = 190 * Math.pow(Math.sin(Math.PI * (0.06 + 0.9 * k)), 0.6) * (0.5 + 0.5 * r());
      g.strokeStyle = `rgb(${150 + r() * 40},${120 + r() * 30},${80 + r() * 30})`;
      g.lineWidth = 3.4 - 1.4 * k;
      g.beginPath();
      g.moveTo(x, 511);
      g.quadraticCurveTo(x + 8, 511 - len * 0.5, x + 20 + r() * 12, 511 - len);
      g.stroke();
    }
    g.fillStyle = '#9a8460';
    g.fillRect(512, 506, 256, 6);
    // [7] yucca: thin sword leaves and a flower spike
    blades(768 + 128, 508, 34, 170, 3.0, 4.5, (k) => `rgb(${90 + k * 50},${130 + k * 50},${90 + k * 30})`);
    g.strokeStyle = '#8b8f6a';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(896, 480);
    g.lineTo(900, 300);
    g.stroke();
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgb(${230 + r() * 25},${228 + r() * 20},${200 + r() * 30})`;
      g.beginPath();
      g.ellipse(900 + (r() - 0.5) * (40 - (i / 70) * 26), 285 + i * 1.5 + r() * 8, 4, 5, 0, 0, TAU);
      g.fill();
    }
  });
}

// atlas cells (x, y, w, h in a 1024 x 1024 canvas)
const CELL = {
  billA: [0, 0, 512, 256],
  billB: [512, 0, 512, 256],
  motel: [0, 256, 512, 128],
  guide: [512, 256, 256, 128],
  speed: [768, 256, 96, 128],
  curve: [864, 256, 128, 128],
  neon: [0, 384, 128, 384],
  poster: [128, 384, 128, 256],
  house: [256, 384, 128, 128],
  chevron: [384, 384, 128, 128],
  vacancy: [512, 384, 256, 64],
  office: [512, 448, 256, 128],
  mile: [768, 384, 48, 128],
  callbox: [816, 384, 64, 128],
};
/** The sign atlas. emis = true draws only what gives off light (the second texture, same layout). */
function signAtlas(emis) {
  return tex(1024, 1024, (g) => {
    const r = makeRnd(88);
    g.fillStyle = '#000';
    g.fillRect(0, 0, 1024, 1024);
    const cell = (c, fn) => {
      g.save();
      g.beginPath();
      g.rect(c[0], c[1], c[2], c[3]);
      g.clip();
      g.translate(c[0], c[1]);
      fn(c[2], c[3]);
      g.restore();
    };
    const lampWash = (w, h, k = 0.75) => {
      // billboards are lit by a row of lamps along the bottom: in the light pass keep a wash that fades upwards
      if (!emis) return;
      const gr = g.createLinearGradient(0, h, 0, 0);
      gr.addColorStop(0, `rgba(0,0,0,${1 - k})`);
      gr.addColorStop(1, `rgba(0,0,0,${1 - k * 0.35})`);
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    };
    const grime = (w, h, n = 14) => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = `rgba(40,30,20,${0.05 + 0.08 * r()})`;
        g.fillRect(r() * w, 0, 3 + r() * 12, h * (0.3 + 0.7 * r()));
      }
    };
    // --- billboard A: the station
    cell(CELL.billA, (w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#1b1446');
      gr.addColorStop(0.55, '#7a2a78');
      gr.addColorStop(1, '#ff8a4a');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      // a setting sun cut by bars, and a dial across the bottom
      g.fillStyle = '#ffd36a';
      g.beginPath();
      g.arc(392, 170, 78, 0, TAU);
      g.fill();
      g.fillStyle = '#7a2a78';
      for (let i = 0; i < 6; i++) g.fillRect(300, 150 + i * 17, 190, 3 + i * 1.6);
      g.fillStyle = '#12102c';
      g.fillRect(0, 206, w, 50);
      g.strokeStyle = '#ffe9b0';
      g.lineWidth = 2;
      for (let i = 0; i <= 44; i++) {
        const x = 24 + i * 10.6;
        g.beginPath();
        g.moveTo(x, 218);
        g.lineTo(x, i % 4 ? 228 : 238);
        g.stroke();
      }
      g.fillStyle = '#ff4a3a';
      g.fillRect(318, 210, 4, 40);
      g.fillStyle = '#fff6e0';
      g.font = 'bold 92px sans-serif';
      g.textBaseline = 'alphabetic';
      g.fillText('KBEL', 26, 104);
      g.fillStyle = '#ffd36a';
      g.font = 'bold 50px sans-serif';
      g.fillText('FM', 270, 104);
      g.fillStyle = '#fff6e0';
      g.font = 'italic 28px sans-serif';
      g.fillText('all night on the coast road', 28, 150);
      grime(w, h);
      lampWash(w, h);
    });
    // --- billboard B: a diner up the road
    cell(CELL.billB, (w, h) => {
      g.fillStyle = '#f3e7cf';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#c8352c';
      g.fillRect(0, 0, w, 18);
      g.fillRect(0, h - 18, w, 18);
      g.fillStyle = '#1f6f78';
      g.font = 'bold 64px serif';
      g.fillText('MIRADOR', 24, 92);
      g.fillStyle = '#c8352c';
      g.font = 'italic bold 48px serif';
      g.fillText('Diner', 44, 146);
      g.fillStyle = '#2a2a2a';
      g.font = 'bold 22px sans-serif';
      g.fillText('PIE & COFFEE  •  OPEN LATE', 24, 190);
      g.fillText('3 MILES ON THE LEFT', 24, 218);
      // a cup with steam
      g.fillStyle = '#1f6f78';
      g.beginPath();
      g.moveTo(352, 120);
      g.lineTo(458, 120);
      g.lineTo(442, 214);
      g.lineTo(368, 214);
      g.fill();
      g.strokeStyle = '#1f6f78';
      g.lineWidth = 9;
      g.beginPath();
      g.arc(462, 160, 22, -1.2, 1.2);
      g.stroke();
      g.strokeStyle = '#c8352c';
      g.lineWidth = 5;
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.moveTo(376 + i * 28, 106);
        g.bezierCurveTo(362 + i * 28, 86, 392 + i * 28, 70, 378 + i * 28, 46);
        g.stroke();
      }
      grime(w, h, 22);
      // one panel of the poster is peeling
      g.fillStyle = 'rgba(120,110,95,0.5)';
      g.fillRect(300, 18, 6, h - 36);
      lampWash(w, h, 0.7);
    });
    // --- motel front: four bays, a door and a curtained window each; two rooms are awake
    cell(CELL.motel, (w, h) => {
      g.fillStyle = emis ? '#000' : '#c9b79c';
      g.fillRect(0, 0, w, h);
      if (!emis) {
        g.fillStyle = '#8f7f6a';
        g.fillRect(0, h - 10, w, 10);
        g.fillStyle = '#2d6f74';
        g.fillRect(0, 0, w, 12);
      }
      const litBay = [1, 0, 1, 0];
      for (let b = 0; b < 4; b++) {
        const x = b * 128;
        g.fillStyle = emis ? '#000' : b % 2 ? '#2d6f74' : '#b5553c';
        g.fillRect(x + 14, 30, 34, 88);
        if (!emis) {
          g.fillStyle = '#e6d9b8';
          g.font = 'bold 13px sans-serif';
          g.fillText(String(b + 3), x + 26, 50);
          g.fillStyle = '#d8c080';
          g.fillRect(x + 42, 76, 3, 5);
        }
        // door lamp
        g.fillStyle = emis ? '#ffcf8a' : '#fff0c8';
        g.fillRect(x + 52, 24, 6, 8);
        // window with curtains
        g.fillStyle = litBay[b] ? (emis ? '#ffb86a' : '#ffd9a0') : emis ? '#000' : '#1c2430';
        g.fillRect(x + 64, 40, 54, 44);
        if (litBay[b]) {
          g.fillStyle = emis ? 'rgba(160,70,20,0.55)' : 'rgba(190,110,60,0.6)';
          for (let i = 0; i < 9; i++) g.fillRect(x + 64 + i * 6, 40, 3, 44);
          if (b === 2) {
            // the blue flicker of a television behind the curtain
            g.fillStyle = emis ? 'rgba(90,150,255,0.7)' : 'rgba(150,190,255,0.6)';
            g.fillRect(x + 92, 58, 22, 22);
          }
        }
        if (!emis) {
          g.strokeStyle = '#efe6d2';
          g.lineWidth = 3;
          g.strokeRect(x + 64, 40, 54, 44);
          g.fillStyle = '#6e6a62';
          g.fillRect(x + 70, 88, 42, 12); // air conditioner
        }
      }
    });
    // --- green guide sign
    cell(CELL.guide, (w, h) => {
      if (emis) return;
      g.fillStyle = '#0e6b46';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#e9f2ea';
      g.lineWidth = 4;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = '#e9f2ea';
      g.font = 'bold 30px sans-serif';
      g.fillText('Punta Sol', 20, 52);
      g.fillText('3', 216, 52);
      g.fillText('Bay City', 20, 100);
      g.fillText('14', 204, 100);
    });
    cell(CELL.speed, (w, h) => {
      if (emis) return;
      g.fillStyle = '#e8e8e2';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#1a1a1a';
      g.lineWidth = 4;
      g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = '#1a1a1a';
      g.font = 'bold 17px sans-serif';
      g.fillText('SPEED', 18, 30);
      g.fillText('LIMIT', 22, 50);
      g.font = 'bold 58px sans-serif';
      g.fillText('45', 15, 110);
      g.fillStyle = 'rgba(90,60,30,0.25)';
      g.fillRect(60, 0, 8, h);
    });
    cell(CELL.curve, (w, h) => {
      if (emis) return;
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      g.translate(w / 2, h / 2);
      g.rotate(Math.PI / 4);
      g.fillStyle = '#e8b820';
      g.fillRect(-43, -43, 86, 86);
      g.strokeStyle = '#151515';
      g.lineWidth = 3;
      g.strokeRect(-38, -38, 76, 76);
      g.rotate(-Math.PI / 4);
      g.lineWidth = 9;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-6, 32);
      g.bezierCurveTo(-6, 6, 18, 4, 14, -24);
      g.stroke();
      g.fillStyle = '#151515';
      g.beginPath();
      g.moveTo(14, -40);
      g.lineTo(0, -20);
      g.lineTo(27, -20);
      g.fill();
    });
    // --- the motel's roadside sign: letters in tube neon, top to bottom
    cell(CELL.neon, (w, h) => {
      g.fillStyle = emis ? '#000' : '#143238';
      g.fillRect(0, 0, w, h);
      'MOTEL'.split('').forEach((ch, i) => {
        g.font = 'bold 62px sans-serif';
        g.textAlign = 'center';
        g.shadowColor = '#ff3d8a';
        g.shadowBlur = emis ? 14 : 5;
        g.fillStyle = emis ? '#ff5fa0' : '#ffb7d2';
        if (i === 3 && emis) g.fillStyle = '#7a2a4a'; // one letter is on its way out
        g.fillText(ch, w / 2, 70 + i * 68);
      });
      g.shadowBlur = 0;
      g.textAlign = 'left';
      g.strokeStyle = emis ? '#39e6ff' : '#bff4ff';
      g.lineWidth = 4;
      g.strokeRect(8, 8, w - 16, h - 16);
    });
    cell(CELL.vacancy, (w, h) => {
      g.fillStyle = emis ? '#000' : '#143238';
      g.fillRect(0, 0, w, h);
      g.font = 'bold 40px sans-serif';
      g.shadowColor = '#39e6ff';
      g.shadowBlur = emis ? 12 : 4;
      g.fillStyle = emis ? '#5cf0ff' : '#d0fbff';
      g.fillText('VACANCY', 34, 46);
      g.shadowBlur = 0;
    });
    // --- office: a wide window with blinds, a desk lamp, a key board
    cell(CELL.office, (w, h) => {
      g.fillStyle = emis ? '#000' : '#c9b79c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = emis ? '#ffc888' : '#ffe2b0';
      g.fillRect(16, 26, 150, 76);
      g.fillStyle = emis ? 'rgba(90,50,10,0.5)' : 'rgba(120,90,50,0.45)';
      for (let i = 0; i < 12; i++) g.fillRect(16, 28 + i * 6.3, 150, 2.2);
      g.fillStyle = emis ? '#000' : '#5a4632';
      g.fillRect(70, 70, 60, 32);
      g.fillStyle = emis ? '#000' : '#b5553c';
      g.fillRect(190, 26, 44, 96);
      g.fillStyle = emis ? '#ff7a6a' : '#ffd0c8';
      g.font = 'bold 15px sans-serif';
      g.fillText('OFFICE', 184, 18);
    });
    // --- bus shelter poster: a back-lit soda ad
    cell(CELL.poster, (w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#12c4d6');
      gr.addColorStop(1, '#f25fa6');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.font = 'italic bold 40px sans-serif';
      g.fillText('ZYPA', 8, 52); // an invented brand
      g.font = 'bold 14px sans-serif';
      g.fillText('ice cold citrus', 12, 74);
      g.fillStyle = '#fff3';
      g.beginPath();
      g.ellipse(64, 160, 30, 62, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#ffd23c';
      g.beginPath();
      g.ellipse(64, 166, 22, 50, 0, 0, TAU);
      g.fill();
      if (emis) {
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(0, 0, w, h);
      }
    });
    // --- a house wall: four windows, two lit
    cell(CELL.house, (w, h) => {
      g.fillStyle = emis ? '#000' : '#b9ab98';
      g.fillRect(0, 0, w, h);
      [
        [14, 18, 1],
        [74, 18, 0],
        [14, 74, 0],
        [74, 74, 1],
      ].forEach(([x, y, on]) => {
        g.fillStyle = on ? (emis ? '#ffb45c' : '#ffe0a8') : emis ? '#000' : '#1a212c';
        g.fillRect(x, y, 38, 34);
        if (!emis) {
          g.strokeStyle = '#e8e0d0';
          g.lineWidth = 3;
          g.strokeRect(x, y, 38, 34);
          g.beginPath();
          g.moveTo(x + 19, y);
          g.lineTo(x + 19, y + 34);
          g.stroke();
        }
      });
    });
    cell(CELL.chevron, (w, h) => {
      if (emis) return;
      g.fillStyle = '#e8b820';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#151515';
      g.beginPath();
      g.moveTo(26, 14);
      g.lineTo(58, 14);
      g.lineTo(100, 64);
      g.lineTo(58, 114);
      g.lineTo(26, 114);
      g.lineTo(68, 64);
      g.fill();
    });
    cell(CELL.mile, (w, h) => {
      if (emis) return;
      g.fillStyle = '#0e6b46';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#e9f2ea';
      g.font = 'bold 13px sans-serif';
      g.fillText('MILE', 7, 24);
      g.font = 'bold 30px sans-serif';
      g.fillText('2', 15, 62);
      g.fillText('1', 15, 94);
      g.fillText('7', 15, 124);
    });
    cell(CELL.callbox, (w, h) => {
      g.fillStyle = emis ? '#000' : '#e8b820';
      g.fillRect(0, 0, w, h);
      if (emis) return;
      g.fillStyle = '#1a2a6a';
      g.fillRect(8, 10, 48, 40);
      g.fillStyle = '#fff';
      g.font = 'bold 12px sans-serif';
      g.fillText('CALL', 16, 28);
      g.fillText('BOX', 19, 44);
    });
  });
}

/** One leaning palm as a single geometry: ringed trunk, a crown of arching fronds, a skirt of dead ones. */
function palmGeometry(seed, height, lean) {
  const r = makeRnd(seed);
  const pos = [],
    nor = [],
    uv = [],
    col = [],
    sway = [],
    idx = [];
  const C = new THREE.Color();
  const push = (p, n, u, v, c, s) => {
    pos.push(p[0], p[1], p[2]);
    nor.push(n[0], n[1], n[2]);
    uv.push(u, v);
    col.push(c.r, c.g, c.b);
    sway.push(s);
    return pos.length / 3 - 1;
  };
  // trunk: a gentle S, thicker at the foot and under the crown
  const leanA = r() * TAU,
    spine = (k) => {
      const b = lean * height * (k * k * 0.75 + 0.25 * Math.sin(k * Math.PI) * 0.6);
      return [Math.cos(leanA) * b, k * height, Math.sin(leanA) * b];
    };
  const NR = 12,
    NS = 7;
  for (let i = 0; i <= NR; i++) {
    const k = i / NR,
      c = spine(k),
      rad = 0.2 * (1 + 0.55 * Math.pow(1 - k, 5)) * (0.72 + 0.28 * (1 - k)) + (k > 0.9 ? 0.07 * Math.sin(((k - 0.9) / 0.1) * Math.PI) : 0);
    C.set(0x8d8273).multiplyScalar(0.8 + 0.3 * (i % 2));
    for (let j = 0; j <= NS; j++) {
      const a = (j / NS) * TAU;
      push([c[0] + Math.cos(a) * rad, c[1], c[2] + Math.sin(a) * rad], [Math.cos(a), 0.1, Math.sin(a)], 0.26 + (j / NS) * 0.23, 0.52 + 0.46 * Math.abs((((k * height * 0.25) % 1) * 2) - 1), C, k * k * 0.25);
      if (i < NR && j < NS) {
        const a0 = i * (NS + 1) + j;
        idx.push(a0, a0 + NS + 1, a0 + 1, a0 + 1, a0 + NS + 1, a0 + NS + 2);
      }
    }
  }
  const top = spine(1);
  // fronds: two half-blades hanging from a rachis that rises, arches and droops
  const frond = (yaw, pitch, len, droop, wid, hang, dead) => {
    const N = 7,
      cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      side = [-sy, 0, cy];
    let p = [top[0] + cy * 0.12, top[1] - (dead ? 0.35 : 0.05), top[2] + sy * 0.12];
    const base = [];
    for (let i = 0; i <= N; i++) {
      const k = i / N,
        th = pitch - droop * Math.pow(k, 1.25);
      if (i > 0) p = [p[0] + (cy * Math.cos(th) * len) / N, p[1] + (Math.sin(th) * len) / N, p[2] + (sy * Math.cos(th) * len) / N];
      base.push([p, th, k]);
    }
    const g0 = r() * 0.25;
    C.set(dead ? 0x8a7450 : 0x4f7a46).multiplyScalar(dead ? 0.8 + 0.3 * r() : 0.75 + 0.5 * r());
    if (!dead) C.offsetHSL((r() - 0.5) * 0.04, 0, 0);
    for (let s = -1; s <= 1; s += 2) {
      const first = pos.length / 3;
      for (let i = 0; i <= N; i++) {
        const [q, th, k] = base[i],
          w = wid * Math.pow(Math.sin(Math.PI * (0.05 + 0.92 * k)), 0.6),
          hg = hang + 0.35 * k;
        // leaflets hang down and trail back a little
        const e = [q[0] + side[0] * s * w * Math.cos(hg), q[1] - w * Math.sin(hg) - 0.02, q[2] + side[2] * s * w * Math.cos(hg)];
        const n = [side[0] * s * Math.sin(hg) + cy * Math.sin(th) * -0.3, Math.cos(hg), side[2] * s * Math.sin(hg) + sy * Math.sin(th) * -0.3];
        const v0 = dead ? 0.012 : 0.512,
          v1 = dead ? 0.49 : 0.99;
        const u0 = dead ? 0.5 : 0;
        push(q, n, u0 + 0.004 + k * 0.242, v0, C, 0.3 + k * k * (1 + g0));
        push(e, n, u0 + 0.004 + k * 0.242, v1, C, 0.3 + k * k * (1 + g0) + 0.15);
        if (i < N) {
          const a0 = first + i * 2;
          if (s > 0) idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
          else idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
        }
      }
    }
  };
  const NF = 17;
  for (let i = 0; i < NF; i++) {
    const k = i / (NF - 1), // 0 youngest (upright) .. 1 oldest (hanging)
      yaw = i * 2.399963 + (r() - 0.5) * 0.5;
    frond(yaw, 1.25 - 1.35 * k + (r() - 0.5) * 0.2, 2.5 + 1.5 * Math.sin(k * 2.2 + 0.4) + 0.5 * r(), 1.0 + 1.1 * k + 0.3 * r(), 0.62 + 0.2 * r(), 0.45 + 0.45 * k, false);
  }
  for (let i = 0; i < 6; i++) frond(i * 1.07 + r(), -0.5 - 0.5 * r(), 1.6 + r(), 0.9 + 0.3 * r(), 0.42, 1.0, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  g.setIndex(idx);
  return g;
}

export function buildRoad(S) {
  const { backdrop, U, ctx } = S;
  const rnd = makeRnd(66);
  const strip = new THREE.Group();
  strip.userData.dyn = true;
  backdrop.add(strip);
  const patch = (m, o) => bendPatch(m, U, o);

  // ---------- materials (a handful: everything static merges by material)
  const roadTex = roadTexture();
  roadTex.wrapS = THREE.ClampToEdgeWrapping;
  roadTex.wrapT = THREE.RepeatWrapping;
  const roadMat = patch(new THREE.MeshLambertMaterial({ map: roadTex, side: THREE.DoubleSide }), {
    key: 'road',
    extraF: `uniform float uWet, uTime; uniform vec3 uHorCol; ${GLSL_ND}`,
    extraFrag: `
      // wet asphalt: every lamp ahead leaves a long streak towards the eye, the sky a dull sheen
      if (uWet > .001) {
        vec3 G = vec3(vSw.x, 0., vSw.z);
        vec3 E = vec3(.08, 1.2, (vSw.z - vWz) + 1.);   // the eye, in strip coordinates
        vec3 vd = normalize(G - E); vec3 rd = vec3(vd.x, -vd.y, vd.z);
        float rough = .6 + .4*vn(vSw.xz*vec2(3., .7));
        float streak = 0.;
        for (int i = 0; i < 6; i++) {
          vec3 L = vec3(${LAMP_X.toFixed(2)}, ${LAMP_Y.toFixed(2)}, (lk - float(i))*${LAMP_GAP}.) - G;
          vec3 ld = normalize(L);
          vec2 dd = vec2(ld.x - rd.x, (ld.y - rd.y)*.16);
          streak += exp(-dot(dd, dd)*2600.)*rough;
        }
        float puddle = smoothstep(.52, .7, vn(vSw.xz*vec2(.6, .22) + 3.));
        totalEmissiveRadiance += uLampCol*streak*uWet*(1.1 + 1.4*puddle)*(1. - inTun)*uLampOn;
        totalEmissiveRadiance += uHorCol*uWet*(.05 + .12*puddle)*pow(1. - abs(vd.y), 6.);
        diffuseColor.rgb *= 1. - .35*uWet;
      }`,
  });
  roadMat.userData.onShader = (sh) => {
    sh.uniforms.uHorCol = U.uHor;
  };
  const rockMat = patch(new THREE.MeshLambertMaterial({ map: rockTexture(), vertexColors: true, side: THREE.DoubleSide }), { key: 'rock' });
  const propMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'prop' });
  const metalMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide }), { key: 'metal' });
  const atlas = signAtlas(false),
    atlasE = signAtlas(true);
  const signMat = patch(new THREE.MeshLambertMaterial({ map: atlas, emissiveMap: atlasE, emissive: 0xffffff, emissiveIntensity: 1 }), { key: 'sign' });
  const lensMat = patch(new THREE.MeshBasicMaterial({ color: 0xffffff }), { key: 'lens' });
  const plantTex = plantTexture();
  const SWAY_V = 'attribute float aSway; uniform float uTime, uWind;';
  const plantMat = patch(new THREE.MeshLambertMaterial({ map: plantTex, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide }), { key: 'plant', extraV: SWAY_V });
  plantMat.userData.onShader = (sh) => {
    // fronds and grasses move from their tips; every plant gets its own phase from where it stands
    sh.vertexShader = sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ndO = instanceMatrix[3].xyz;
      #else
        vec3 ndO = vec3(floor(position.x*.5), 0., floor(position.z*.25));
      #endif
      { float ph = ndO.x*.7 + ndO.z*.31; float w = sin(uTime*1.1 + ph + position.y*.35) + .5*sin(uTime*2.3 + ph*1.7 + position.x);
        transformed.x += w*aSway*(.07 + .3*uWind); transformed.z += cos(uTime*.9 + ph)*aSway*(.05 + .2*uWind); transformed.y -= abs(w)*aSway*.05*uWind; }`,
    );
  };

  // ---------- carriageway
  {
    const rows = [];
    for (let z = Z1; z >= Z0 - 0.01; z -= 4) rows.push([
        [ROAD.left, 0, z],
        [ROAD.centre, 0.05, z],
        [ROAD.right, 0, z],
      ]);
    const g = loft(rows);
    // u across the texture, v by metres along the road (one tile every 40 m)
    const p = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - ROAD.left) / (ROAD.right - ROAD.left), -p.getZ(i) / 40);
    const m = new THREE.Mesh(g, roadMat);
    m.userData.dyn = true;
    m.frustumCulled = false;
    strip.add(m);
  }

  // ---------- land on both sides
  {
    const XR = [ROAD.right, 3.3, 3.9, 4.05, 4.5, 4.95, 6.2, 8.5, 12, 18, 27, 40, 60, 95];
    const XL = [ROAD.left, -7.7, -8.3, -9.2, -10.6, -13, -17, -24, -36];
    const C = new THREE.Color(),
      ROCK = new THREE.Color(0x9a8f7e),
      ROCK2 = new THREE.Color(0x6d6257),
      GRASS = new THREE.Color(0x5c6344),
      DRY = new THREE.Color(0x847a55),
      CONC = new THREE.Color(0x9c9a94),
      GRAVEL = new THREE.Color(0x8b8478);
    const side = (xs, fn, colour, flip) => {
      const rows = [];
      for (let z = Z1; z >= Z0 - 0.01; z -= 6) rows.push(xs.map((x) => [x, fn(x, z), z]));
      const g = loft(rows, { uvScale: [1 / 5, 1 / 5], flip });
      const p = g.attributes.position,
        col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        colour(p.getX(i), p.getY(i), p.getZ(i), C);
        col.set([C.r, C.g, C.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, rockMat);
      m.userData.dyn = true;
      m.frustumCulled = false;
      strip.add(m);
    };
    side(
      XR,
      groundR,
      (x, y, z, c) => {
        if (x < 4.0) return c.copy(CONC);
        if (x < 5.0) return c.copy(ROCK).lerp(ROCK2, n2(z * 0.4, y * 0.8));
        const pad = padAt(z) * (1 - sm(30, 46, x));
        c.copy(GRASS)
          .lerp(DRY, fbm(x * 0.2, z * 0.11))
          .lerp(ROCK, 0.35 * n2(x * 0.5 + 9, z * 0.3))
          .lerp(GRAVEL, pad);
      },
      false,
    );
    side(XL, groundL, (x, y, z, c) => (y > -0.4 ? c.copy(GRAVEL).lerp(DRY, 0.4 * n2(z * 0.5, x)) : c.copy(ROCK).lerp(ROCK2, n2(z * 0.2, y * 0.5))), true);
  }

  // ---------- guard rail: a W-beam on posts, dented here and there, a reflector on every third post
  {
    const prof = [
      [0.0, 0.5],
      [0.045, 0.53],
      [0.0, 0.6],
      [0.05, 0.66],
      [0.0, 0.72],
      [0.045, 0.79],
      [0.0, 0.82],
    ];
    const rows = [];
    for (let z = Z1; z >= Z0 - 0.01; z -= 4) {
      const dent = 0.06 * Math.pow(pn(z, 30, 9), 4) - 0.02 * pn(z, 60, 3);
      rows.push(prof.map((p) => [ROAD.railX + p[0] + dent, p[1] + 0.02 * pn(z, 14, 8), z]));
    }
    const g = tint(loft(rows, { flip: true }), 0xb9bdc2);
    const m = new THREE.Mesh(g, metalMat);
    m.userData.dyn = true;
    m.frustumCulled = false;
    strip.add(m);
    const postG = new THREE.BoxGeometry(0.1, 0.86, 0.14);
    for (let z = 0; z > -PERIOD; z -= 4)
      rep(z, (zz) => {
        const p = new THREE.Mesh(tint(postG.clone(), 0x7d8086), propMat);
        p.position.set(ROAD.railX - 0.07, 0.4, zz);
        p.rotation.z = (hash01(-z) - 0.5) * 0.08;
        strip.add(p);
        if (((-z / 4) | 0) % 3 === 0) {
          const q = new THREE.Mesh(tint(new THREE.BoxGeometry(0.02, 0.07, 0.09), 0xffffff), propMat);
          q.position.set(ROAD.railX + 0.07, 0.66, zz);
          strip.add(q);
        }
      });
  }

  // ---------- street lamps: tapered pole, a swan-neck arm reaching over our lane, a sodium head
  const glows = new Glows(U, { scrolled: true });
  {
    const poleG = tint(new THREE.CylinderGeometry(0.07, 0.12, LAMP_Y - 0.5, 8, 1), 0x6a7074).translate(0, (LAMP_Y - 0.5) / 2, 0);
    const baseG = tint(new THREE.CylinderGeometry(0.17, 0.2, 0.5, 8), 0x55595c).translate(0, 0.25, 0);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, LAMP_Y - 0.55, 0),
      new THREE.Vector3(-0.12, LAMP_Y + 0.25, 0),
      new THREE.Vector3(-0.9, LAMP_Y + 0.42, 0),
      new THREE.Vector3(LAMP_X - ROAD.poleX + 0.25, LAMP_Y + 0.16, 0),
    ]);
    const armG = tint(new THREE.TubeGeometry(armCurve, 12, 0.05, 6), 0x6a7074);
    const headG = tint(new THREE.BoxGeometry(0.66, 0.13, 0.3), 0x4a4e52).translate(LAMP_X - ROAD.poleX, LAMP_Y + 0.1, 0);
    const lensG = new THREE.BoxGeometry(0.44, 0.05, 0.2).translate(LAMP_X - ROAD.poleX - 0.04, LAMP_Y + 0.02, 0);
    const bandG = tint(new THREE.CylinderGeometry(0.105, 0.105, 0.5, 8), 0xd8d2c0).translate(0, 1.8, 0); // a pasted-over notice band
    for (let z = 0; z > -PERIOD; z -= LAMP_GAP)
      rep(z, (zz) => {
        [poleG, baseG, armG, headG, ...(hash01(-z + 5) < 0.4 ? [bandG] : [])].forEach((g) => {
          const m = new THREE.Mesh(g, propMat);
          m.position.set(ROAD.poleX, 0.14, zz);
          strip.add(m);
        });
        const l = new THREE.Mesh(lensG, lensMat);
        l.position.set(ROAD.poleX, 0.14, zz);
        strip.add(l);
        glows.add(LAMP_X, LAMP_Y + 0.1, zz, 1.5, 0xffa64a, 0, 0, 2.2);
      });
  }

  // ---------- utility poles on the sea side, wires sagging between them
  {
    const PX = -8.6,
      PH = 9.2;
    const poleG = tint(new THREE.CylinderGeometry(0.1, 0.15, PH + 1.5, 7), 0x4a3c30).translate(0, PH / 2 - 0.75, 0);
    const armG = tint(new THREE.BoxGeometry(2.0, 0.1, 0.1), 0x4a3c30).translate(0, PH - 0.5, 0);
    const insG = tint(new THREE.CylinderGeometry(0.035, 0.045, 0.14, 6), 0xb8c4c0);
    const transG = tint(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 10), 0x6f7478).translate(0.3, PH - 1.6, 0);
    const lean = (z) => (hash01(-z * 3 + 1) - 0.5) * 0.09;
    const pts = [];
    for (let z = -20; z > -PERIOD; z -= 40)
      rep(z, (zz) => {
        const grp = new THREE.Group();
        grp.position.set(PX, groundL(PX, zz), zz);
        grp.rotation.z = lean(z);
        grp.rotation.x = lean(z + 7) * 0.5;
        strip.add(grp);
        grp.add(new THREE.Mesh(poleG, propMat), new THREE.Mesh(armG, propMat));
        [-0.9, 0, 0.9].forEach((o) => {
          const m = new THREE.Mesh(insG, propMat);
          m.position.set(o, PH - 0.38, 0);
          grp.add(m);
        });
        if (hash01(-z + 11) < 0.34) grp.add(new THREE.Mesh(transG, propMat));
        // wires to the next pole down the road
        const y0 = groundL(PX, zz) + PH - 0.3,
          y1 = groundL(PX, zz - 40) + PH - 0.3,
          x0 = PX - Math.sin(lean(z)) * PH,
          x1 = PX - Math.sin(lean(z - 40 <= -PERIOD ? z - 40 + PERIOD : z - 40)) * PH;
        if (zz - 40 >= Z0)
          [-0.9, 0, 0.9].forEach((o, wi) => {
            const N = 8;
            for (let i = 0; i < N; i++) {
              const a = i / N,
                b = (i + 1) / N,
                sag = 0.55 + 0.18 * wi;
              pts.push(x0 + (x1 - x0) * a + o, y0 + (y1 - y0) * a - sag * 4 * a * (1 - a), zz - 40 * a, x0 + (x1 - x0) * b + o, y0 + (y1 - y0) * b - sag * 4 * b * (1 - b), zz - 40 * b);
            }
          });
      });
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const wires = new THREE.LineSegments(wg, patch(new THREE.LineBasicMaterial({ color: 0x06070c }), { key: 'wire', lamps: false }));
    wires.frustumCulled = false;
    wires.userData.dyn = true;
    strip.add(wires);
  }

  // ---------- signs and set pieces
  const quad = (c, w, h, x, y, z, ry = 0, rx = 0) => {
    const g = new THREE.PlaneGeometry(w, h),
      uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, (c[0] + uv.getX(i) * c[2]) / 1024, 1 - (c[1] + (1 - uv.getY(i)) * c[3]) / 1024);
    const m = new THREE.Mesh(g, signMat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0, 'YXZ');
    strip.add(m);
    return m;
  };
  const box = (w, h, d, colr, x, y, z, ry = 0, mat = propMat) => {
    const m = new THREE.Mesh(tint(new THREE.BoxGeometry(w, h, d), colr), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    strip.add(m);
    return m;
  };
  const post = (x, z, h, r0 = 0.04, colr = 0x8a8f94) => {
    const m = new THREE.Mesh(tint(new THREE.CylinderGeometry(r0, r0, h, 6), colr), propMat);
    m.position.set(x, groundR(Math.max(x, 3.25), z) + h / 2, z);
    strip.add(m);
    return m;
  };
  const SX = 3.55; // signs stand in the gutter strip, facing us
  const roadSign = (z, cellName, w, h, top) =>
    rep(z, (zz) => {
      post(SX, zz, top);
      quad(CELL[cellName], w, h, SX, 0.14 + top - h / 2, zz + 0.05, 0.06);
      box(w, h, 0.02, 0x70757a, SX, 0.14 + top - h / 2, zz + 0.03, 0.06);
    });
  roadSign(-24, 'speed', 0.62, 0.82, 2.7);
  roadSign(-128, 'curve', 0.95, 0.95, 2.6);
  roadSign(-264, 'curve', 0.95, 0.95, 2.6);
  roadSign(-452, 'speed', 0.62, 0.82, 2.7);
  for (let i = 0; i < 4; i++) roadSign(-134 - i * 9, 'chevron', 0.5, 0.62, 1.5);
  [-10, -170, -330].forEach((z) => roadSign(z + 3, 'mile', 0.2, 0.52, 1.25));
  rep(-236, (zz) => {
    post(SX + 0.1, zz, 1.5, 0.05, 0xd0a81c);
    quad(CELL.callbox, 0.34, 0.66, SX + 0.1, 1.45, zz + 0.07);
    box(0.36, 0.7, 0.12, 0xd0a81c, SX + 0.1, 1.45, zz);
  });
  // overhead-ish guide sign on two legs, set back on the verge
  rep(GUIDE_Z, (zz) => {
    const gx = 5.6,
      gy = groundR(gx, zz);
    [-1.3, 1.3].forEach((o) => box(0.1, 5 + gy, 0.1, 0x7a8085, gx + o, (5 + gy) / 2, zz));
    quad(CELL.guide, 3.4, 1.7, gx, gy + 4.3, zz + 0.08);
    box(3.5, 1.8, 0.05, 0x5a6064, gx, gy + 4.3, zz + 0.03);
  });
  // billboards up on the bank, turned towards the road, three lamps on a rail underneath
  const billboard = (z, cellName, x) =>
    rep(z, (zz) => {
      const by = groundR(x, zz),
        ry = 0.42;
      const grp = new THREE.Group();
      grp.position.set(x, by, zz);
      grp.rotation.y = ry;
      strip.add(grp);
      const face = quad(CELL[cellName], 10, 5, 0, 7.2, 0.14);
      grp.add(face);
      const add = (g, colr, px, py, pz, mat = propMat) => {
        const m = new THREE.Mesh(tint(g, colr), mat);
        m.position.set(px, py, pz);
        grp.add(m);
        return m;
      };
      add(new THREE.BoxGeometry(10.4, 5.4, 0.2), 0x3c4044, 0, 7.2, 0);
      [-3.6, 0, 3.6].forEach((o) => {
        add(new THREE.BoxGeometry(0.22, 9.6, 0.22), 0x4a4e52, o, 0.2, -0.24);
        add(new THREE.BoxGeometry(0.06, 0.06, 1.1), 0x4a4e52, o, 4.35, 0.6);
        const l = add(new THREE.BoxGeometry(0.5, 0.1, 0.18), 0xffffff, o, 4.4, 1.15, lensMat);
        l.geometry.deleteAttribute('color');
      });
      add(new THREE.BoxGeometry(10.6, 0.08, 0.9), 0x4a4e52, 0, 4.42, 0.45); // catwalk
      // cross braces behind
      [-1.8, 1.8].forEach((o) => {
        const b = add(new THREE.BoxGeometry(0.08, 5.2, 0.08), 0x4a4e52, o, 2, -0.26);
        b.rotation.z = o > 0 ? 0.75 : -0.75;
      });
      const wp = new THREE.Vector3(0, 4.6, 1.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
      glows.add(x + wp.x, by + 4.6, zz + wp.z, 1.6, 0xffe2b0, 0, 0, 0.7);
    });
  billboard(BILL_A, 'billA', 13);
  billboard(BILL_B, 'billB', 12);

  // the motel: one long low block behind a forecourt, the office at the near end, the sign at the kerb
  rep(MOTEL_Z, (zz) => {
    const mx = 21,
      gy = 0.18,
      L = 34;
    box(7, 3.3, L, 0xc9b79c, mx + 3.5, gy + 1.65, zz);
    box(9.6, 0.26, L + 1.2, 0x2d6f74, mx + 2.6, gy + 3.45, zz); // roof with a deep overhang
    box(1.4, 0.12, L, 0x8f8f8a, mx - 0.9, gy + 0.06, zz); // walkway
    for (let i = 0; i < 2; i++) quad(CELL.motel, 13.6, 3.3, mx - 0.02, gy + 1.65, zz - 3.4 - i * 13.6 + 6.8, -Math.PI / 2);
    quad(CELL.office, 6.8, 3.3, mx - 0.02, gy + 1.65, zz + 13.6, -Math.PI / 2);
    // posts holding the overhang, an ice machine, a vending machine glowing by the office
    for (let i = 0; i < 6; i++) box(0.1, 3.3, 0.1, 0xe6dcc8, mx - 1.5, gy + 1.65, zz - 16 + i * 6.6);
    box(0.9, 1.7, 0.8, 0xb9c2c8, mx - 0.6, gy + 0.85, zz + 9.6);
    const vend = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.5, 0.8), lensMat);
    vend.position.set(mx - 0.62, gy + 0.95, zz + 8.2);
    strip.add(vend);
    box(0.8, 1.8, 0.9, 0x8f2a2a, mx - 0.2, gy + 0.9, zz + 8.2);
    glows.add(mx - 1.2, gy + 1.1, zz + 8.2, 1.6, 0xbfe6ff, 0, 0, 0.5);
    for (let i = 0; i < 9; i++) glows.add(mx - 0.5, gy + 2.75, zz - 15.5 + i * 3.4 + 1.1, 0.7, 0xffc98a, 0, 0, 0.55);
    // the sign: a tall pylon with the neon letters, VACANCY underneath
    const sx = 6.4,
      sz = zz + 22;
    box(0.3, 9.5, 0.3, 0x3a4246, sx, 4.75, sz);
    box(1.5, 4.6, 0.36, 0x143238, sx + 0.9, 7, sz);
    quad(CELL.neon, 1.4, 4.4, sx + 0.9, 7, sz + 0.19, 0);
    box(2.3, 0.62, 0.3, 0x143238, sx + 1.0, 4.3, sz);
    quad(CELL.vacancy, 2.2, 0.55, sx + 1.0, 4.3, sz + 0.16, 0);
    glows.add(sx + 0.9, 7, sz + 0.4, 4.2, 0xff4a94, 0, 0, 0.5);
    glows.add(sx + 1.0, 4.3, sz + 0.4, 2.0, 0x40e0ff, 0, 0, 0.4);
    // two cars and a pickup nosed in at the rooms that are taken
    const parked = (px, pz, colr, truck) => {
      box(1.75, 0.55, 4.3, colr, px, gy + 0.62, pz, Math.PI / 2 + (hash01(pz | 0) - 0.5) * 0.12);
      box(1.5, 0.5, truck ? 1.5 : 2.2, colr, px + (truck ? 0.7 : 0.1), gy + 1.14, pz, Math.PI / 2);
      [-1.3, 1.3].forEach((o) => [-0.8, 0.8].forEach((q) => box(0.62, 0.62, 0.2, 0x111214, px + o, gy + 0.32, pz + q)));
    };
    parked(mx - 4.4, zz - 9.5, 0x7a2f2a, false);
    parked(mx - 4.6, zz + 3.8, 0x2f4a66, false);
    parked(mx - 4.2, zz - 0.4, 0xb9b4a4, true);
    // low wall along the forecourt and a row of mail boxes at the drive
    box(0.3, 0.6, 22, 0xb5a892, 5.0, 0.45, zz - 6);
    for (let i = 0; i < 4; i++) {
      box(0.22, 0.2, 0.42, [0x9aa0a4, 0x3a5a7a, 0x9aa0a4, 0x7a3a3a][i], 5.0, 1.25, zz + 28 + i * 0.36);
      box(0.05, 1.1, 0.05, 0x5a4a3a, 5.0, 0.6, zz + 28 + i * 0.36);
    }
  });

  // the bus shelter: glass box, a bench, a back-lit poster, a bin; somebody left an umbrella
  rep(SHELTER_Z, (zz) => {
    const x = 5.6,
      gy = 0.17;
    box(0.08, 2.4, 0.08, 0x3d4448, x - 0.9, gy + 1.2, zz - 1.6);
    box(0.08, 2.4, 0.08, 0x3d4448, x - 0.9, gy + 1.2, zz + 1.6);
    box(0.08, 2.4, 0.08, 0x3d4448, x + 0.7, gy + 1.2, zz - 1.6);
    box(0.08, 2.4, 0.08, 0x3d4448, x + 0.7, gy + 1.2, zz + 1.6);
    box(2.0, 0.1, 3.6, 0x3d4448, x - 0.1, gy + 2.45, zz);
    box(0.04, 2.0, 3.2, 0x1e2a30, x + 0.7, gy + 1.25, zz);
    quad(CELL.poster, 1.15, 1.9, x - 0.1, gy + 1.2, zz - 1.58, 0);
    quad(CELL.poster, 1.15, 1.9, x - 0.1, gy + 1.2, zz - 1.64, Math.PI);
    box(0.4, 0.07, 2.2, 0x8a6a48, x + 0.35, gy + 0.5, zz + 0.3);
    box(0.06, 0.5, 0.06, 0x3d4448, x + 0.35, gy + 0.25, zz - 0.6);
    box(0.06, 0.5, 0.06, 0x3d4448, x + 0.35, gy + 0.25, zz + 1.2);
    const strip2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.1), lensMat);
    strip2.position.set(x - 0.1, gy + 2.38, zz);
    strip.add(strip2);
    box(0.4, 0.8, 0.4, 0x3a5a4a, x - 0.6, gy + 0.4, zz + 2.4);
    const um = box(0.05, 0.9, 0.05, 0xc8352c, x + 0.5, gy + 0.9, zz + 0.9);
    um.rotation.x = 0.3;
    post(SX + 0.2, zz + 4, 2.9, 0.035);
    box(0.5, 0.5, 0.03, 0x2a5a9a, SX + 0.2, 2.8, zz + 4.02);
    glows.add(x - 0.1, gy + 2.2, zz, 2.6, 0xdff0ff, 0, 0, 0.45);
  });

  // houses up the hill, some awake
  for (let i = 0; i < 9; i++) {
    const z = -30 - i * 50 - rnd() * 22,
      x = 30 + rnd() * 48;
    if (padAt(z) > 0.2 && x < 46) continue;
    rep(z, (zz) => {
      const gy = groundR(x, zz),
        w = 7 + rnd() * 4,
        d = 6 + rnd() * 3,
        hh = 3 + (rnd() < 0.4 ? 3 : 0),
        ry = (rnd() - 0.5) * 0.8;
      const grp = new THREE.Group();
      grp.position.set(x, gy - 0.4, zz);
      grp.rotation.y = ry;
      strip.add(grp);
      const b = new THREE.Mesh(tint(new THREE.BoxGeometry(w, hh + 0.8, d), [0xb9ab98, 0xa8b0a4, 0xc4a890][i % 3]), propMat);
      b.position.y = hh / 2;
      const roof = new THREE.Mesh(tint(new THREE.ConeGeometry(Math.hypot(w, d) * 0.56, 1.6, 4), 0x6a3d32), propMat);
      roof.position.y = hh + 1.2;
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1, 1, d / w);
      grp.add(b, roof);
      const f = quad(CELL.house, Math.min(w, 5), Math.min(hh, 3.4), -w / 2 - 0.03, hh / 2 + 0.2, 0, -Math.PI / 2);
      grp.add(f);
      const f2 = quad(CELL.house, Math.min(d, 5), Math.min(hh, 3.4), 0, hh / 2 + 0.2, d / 2 + 0.03, 0);
      grp.add(f2);
      glows.add(x - w / 2 - 0.8, gy + hh * 0.5, zz, 2.2, 0xffb866, -1, rnd(), 0.35);
    });
  }

  // ---------- palms: three shapes, instanced, each with its own lean and turn
  {
    const variants = [palmGeometry(11, 9.5, 0.16), palmGeometry(23, 12, 0.24), palmGeometry(37, 7.5, 0.1)];
    const lists = [[], [], []];
    const r = makeRnd(909);
    const tryPalm = (x, z, v, s) => {
      const y = x > 0 ? groundR(x, z) : groundL(x, z);
      if (x > 5.2 && x < 30 && padAt(z) > 0.3) return;
      lists[v].push([x, y - 0.25, z, s, r() * TAU]);
    };
    // an avenue rhythm along the right shoulder, looser groups on the bank, a few clinging to the sea side
    for (let z = -9; z > -PERIOD; z -= 13 + r() * 9) tryPalm(5.5 + r() * 2.4, z + r() * 3, (r() * 3) | 0, 0.85 + 0.4 * r());
    for (let i = 0; i < 46; i++) tryPalm(9 + Math.pow(r(), 1.6) * 60, -r() * PERIOD, (r() * 3) | 0, 0.8 + 0.6 * r());
    for (let i = 0; i < 10; i++) tryPalm(-8.2 - r() * 2.6, -r() * PERIOD, i % 3, 0.75 + 0.4 * r());
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      p = new THREE.Vector3(),
      s = new THREE.Vector3();
    variants.forEach((g, v) => {
      const all = [];
      lists[v].forEach((it, i) => {
        if (hash01(i * 7 + v) > Math.max(ctx.quality.instances, 0.5) && it[0] > 9) return;
        rep(it[2], (zz) => all.push([it[0], it[1], zz, it[3], it[4]]));
      });
      const im = new THREE.InstancedMesh(g, plantMat, Math.max(1, all.length));
      all.forEach((it, i) => {
        e.set(0, it[4], 0);
        m4.compose(p.set(it[0], it[1], it[2]), q.setFromEuler(e), s.setScalar(it[3]));
        im.setMatrixAt(i, m4);
      });
      im.count = all.length;
      im.frustumCulled = false;
      im.userData.dyn = true;
      strip.add(im);
    });
  }

  // ---------- low plants: crossed cards from the atlas, all in one mesh
  {
    const pos = [],
      nor = [],
      uv = [],
      col = [],
      sway = [],
      idx = [];
    const r = makeRnd(4242),
      C = new THREE.Color();
    const card = (x, y, z, w, h, cellI, tintC, yaw, swayK) => {
      const cu = (cellI % 4) * 0.25,
        cv = cellI < 4 ? 0.5 : 0;
      for (let k = 0; k < 2; k++) {
        const a = yaw + (k * Math.PI) / 2,
          dx = (Math.cos(a) * w) / 2,
          dz = (Math.sin(a) * w) / 2,
          b = pos.length / 3;
        C.set(tintC);
        [
          [-1, 0],
          [1, 0],
          [1, 1],
          [-1, 1],
        ].forEach(([sx, sy]) => {
          pos.push(x + dx * sx, y + h * sy, z + dz * sx);
          nor.push(0, 1, 0);
          uv.push(cu + 0.004 + (sx * 0.5 + 0.5) * 0.242, cv + 0.004 + sy * 0.49);
          col.push(C.r, C.g, C.b);
          sway.push(sy * swayK);
        });
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    };
    const keep = Math.max(0.5, ctx.quality.instances);
    const scatter = (n, xFn, kinds, sizeFn, tints, swayK, hold) => {
      for (let i = 0; i < n; i++) {
        const z = -r() * PERIOD,
          x = xFn(r()),
          k = kinds[(r() * kinds.length) | 0],
          sz = sizeFn(r()),
          yaw = r() * TAU,
          tn = tints[(r() * tints.length) | 0];
        if (hash01(i * 13 + n) > keep) continue;
        if (x > 0 && padAt(z) > 0.3 && x > 5.2 && x < 30) continue;
        if (hold && !hold(x, z)) continue;
        const y = (x > 0 ? groundR(x, z) : groundL(x, z)) - 0.06 * sz;
        rep(z, (zz) => card(x, y, zz, sz * (k === 4 || k === 5 ? 1.5 : 1.1), sz, k, tn, yaw, swayK));
      }
    };
    // dry grass and yucca along both verges, agaves on the bank, bougainvillea spilling over the rock cut
    scatter(170, (k) => 3.86 + k * 0.22, [3], (k) => 0.3 + 0.45 * k, [0xa89f78, 0x8f8a66, 0x7a7c58], 0.12);
    scatter(150, (k) => -7.15 - k * 1.3, [3, 3, 7], (k) => 0.45 + 0.6 * k, [0xa89f78, 0x8f8a66, 0x7a8860], 0.12);
    scatter(110, (k) => 5.2 + k * 26, [2, 7, 5, 3], (k) => 0.8 + 1.1 * k, [0xc8d4c0, 0xa8c0a8, 0xd8dcc8], 0.03);
    scatter(60, (k) => 4.9 + k * 1.6, [4], (k) => 1.5 + 1.6 * k, [0xffffff, 0xf0d8e8], 0.03, (x, z) => wallH(z) > 2.2);
    scatter(80, (k) => 8 + k * 70, [5, 5, 2], (k) => 1.6 + 2.4 * k, [0xa8b8a0, 0x90a890], 0.04);
    scatter(36, (k) => -8.0 - k * 2.5, [5, 2], (k) => 0.8 + 1.2 * k, [0xa8b8a0, 0xc8d4c0], 0.04);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, plantMat);
    m.frustumCulled = false;
    m.userData.dyn = true;
    strip.add(m);
  }

  glows.build(strip);
  mergeStatic(strip);
  strip.traverse((o) => {
    if (o.isMesh) o.frustumCulled = false;
  });
  return { strip, glows, roadMat, lensMat, signMat, plantMat, roadTex };
}
