// Night drive: the car. An invented open tourer of no make: long seafoam bonnet with a chrome spear, a low
// chrome-framed windscreen, a padded dash with a ribbon speedometer and a wide glowing radio dial, cream
// tuck-and-roll buckets. Someone lives in it: dice and an air freshener on the mirror, a coffee going cold on
// the console, a road map half unfolded, tapes, a jacket over the passenger seat, tickets under the glass.
import * as THREE from 'three';
import { phase } from '../../phase.js';
import { makeRnd, tex, tint, rbox, Puffs, smooth, clamp, lerp } from '../../kit.js';
import { loft, TAU, GLSL_ND, n2, fbm, LAMP_GAP } from './shared.js';

// windscreen plane: base line and the slope it leans back along
const GB = new THREE.Vector3(0, 0.985, -0.98),
  GT = new THREE.Vector3(0, 1.4, -0.45),
  EV = new THREE.Vector3().subVectors(GT, GB).normalize(),
  GLEN = GT.distanceTo(GB),
  NOUT = new THREE.Vector3(0, EV.z, -EV.y); // outward normal of the glass
const WIPERS = [
  { x: -0.4, len: 0.4 },
  { x: 0.13, len: 0.4 },
];
const PHI0 = 0.1,
  PHI1 = 1.93,
  WIPE_T = 2.6,
  WIPE_UP = 0.6,
  WIPE_DN = 0.6;

function seatTexture() {
  return tex(
    128,
    128,
    (g, w) => {
      g.fillStyle = '#d8ccb2';
      g.fillRect(0, 0, w, w);
      for (let i = 0; i < 4; i++) {
        const x = i * 32;
        const gr = g.createLinearGradient(x, 0, x + 32, 0);
        gr.addColorStop(0, 'rgba(60,45,30,0.55)');
        gr.addColorStop(0.16, 'rgba(60,45,30,0)');
        gr.addColorStop(0.5, 'rgba(255,255,245,0.16)');
        gr.addColorStop(0.84, 'rgba(60,45,30,0)');
        gr.addColorStop(1, 'rgba(60,45,30,0.55)');
        g.fillStyle = gr;
        g.fillRect(x, 0, 32, w);
      }
      const r = makeRnd(5);
      for (let i = 0; i < 260; i++) {
        g.fillStyle = `rgba(70,55,40,${0.04 + 0.08 * r()})`;
        g.fillRect(r() * w, r() * w, 1 + r() * 3, 1 + r() * 2);
      }
    },
    [1, 1],
  );
}

/** Bonnet paint, planar: u across the car, v from the scuttle (0) to the nose (1). */
function hoodTexture() {
  return tex(512, 1024, (g, w, h) => {
    const r = makeRnd(1967);
    g.fillStyle = '#6fb5aa';
    g.fillRect(0, 0, w, h);
    // sun-fade down the middle, road film towards the nose
    for (let i = 0; i < 40; i++) {
      const x = r() * w,
        y = r() * h,
        s = 40 + r() * 140;
      const gr = g.createRadialGradient(x, y, 0, x, y, s);
      gr.addColorStop(0, `rgba(${150 + r() * 60},${200 + r() * 30},${190 + r() * 30},0.1)`);
      gr.addColorStop(1, 'rgba(120,180,170,0)');
      g.fillStyle = gr;
      g.fillRect(x - s, y - s, s * 2, s * 2);
    }
    const gr = g.createLinearGradient(0, h * 0.6, 0, h);
    gr.addColorStop(0, 'rgba(90,80,60,0)');
    gr.addColorStop(1, 'rgba(90,80,60,0.22)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    // shut lines between bonnet and wings, and across the scuttle
    g.strokeStyle = 'rgba(8,14,14,0.9)';
    g.lineWidth = 3;
    [0.155, 0.845].forEach((u) => {
      g.beginPath();
      g.moveTo(u * w, h * 0.045);
      g.bezierCurveTo(u * w, h * 0.5, u * w + (u < 0.5 ? 6 : -6), h * 0.85, u * w + (u < 0.5 ? 16 : -16), h);
      g.stroke();
    });
    g.beginPath();
    g.moveTo(0.155 * w, h * 0.045);
    g.lineTo(0.845 * w, h * 0.045);
    g.stroke();
    // scuttle vent: two banks of louvres, leaves caught in them
    g.fillStyle = 'rgba(8,12,12,0.85)';
    for (let b = 0; b < 2; b++) for (let i = 0; i < 16; i++) g.fillRect(w * (0.2 + b * 0.34) + i * 8.4, h * 0.012, 5, h * 0.022);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = ['#7a5a2a', '#8a6a34', '#5a4a22'][i % 3];
      g.beginPath();
      g.ellipse(w * (0.2 + 0.6 * r()), h * (0.01 + 0.03 * r()), 5, 2.4, r() * 3, 0, TAU);
      g.fill();
    }
    // stone chips, a touched-up scratch, bird's mark, dried water spots
    for (let i = 0; i < 70; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(30,40,40,0.6)' : 'rgba(210,225,220,0.5)';
      g.fillRect(r() * w, h * (0.55 + 0.45 * r()), 1.5, 1.5);
    }
    g.strokeStyle = 'rgba(190,225,215,0.5)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(w * 0.62, h * 0.3);
    g.lineTo(w * 0.7, h * 0.38);
    g.stroke();
    g.fillStyle = 'rgba(235,235,225,0.75)';
    g.beginPath();
    g.ellipse(w * 0.33, h * 0.42, 7, 10, 0.4, 0, TAU);
    g.fill();
    for (let i = 0; i < 120; i++) {
      g.strokeStyle = `rgba(220,240,235,${0.05 + 0.1 * r()})`;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(r() * w, r() * h, 2 + r() * 5, 0, TAU);
      g.stroke();
    }
  });
}

/** Dash fascia, planar: 1.68 m wide (u), 0.27 m high (v). Paint, a full-width brushed band, cut-outs, wear. */
function dashTexture() {
  return tex(1024, 256, (g, w, h) => {
    const r = makeRnd(64);
    const X = (m) => ((m + 0.84) / 1.68) * w,
      Y = (m) => h - ((m - 0.67) / 0.27) * h;
    // paint, deeper than the body and a little chalky, darkening towards the knee roll
    const pg = g.createLinearGradient(0, 0, 0, h);
    pg.addColorStop(0, '#3f8880');
    pg.addColorStop(0.3, '#2f6f69');
    pg.addColorStop(1, '#1f4f4b');
    g.fillStyle = pg;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? 200 : 10},${r() < 0.5 ? 230 : 30},${r() < 0.5 ? 220 : 28},${0.02 + 0.04 * r()})`;
      g.fillRect(r() * w, r() * h, 3 + r() * 30, 1 + r() * 2);
    }
    // the bright band: engine-turned aluminium from door to door, a chrome bead top and bottom
    const b0 = Y(0.905),
      b1 = Y(0.792);
    g.fillStyle = '#8c9294';
    g.fillRect(0, b0, w, b1 - b0);
    for (let y = b0 + 5; y < b1; y += 9)
      for (let x = ((y / 9) | 0) % 2 ? 0 : 4.5; x < w; x += 9) {
        const sw = g.createRadialGradient(x, y, 0, x, y, 6);
        sw.addColorStop(0, 'rgba(235,240,242,0.5)');
        sw.addColorStop(0.6, 'rgba(120,126,130,0.15)');
        sw.addColorStop(1, 'rgba(50,54,58,0.35)');
        g.fillStyle = sw;
        g.fillRect(x - 6, y - 6, 12, 12);
      }
    g.fillStyle = '#e4e8ea';
    g.fillRect(0, b0 - 2, w, 3);
    g.fillRect(0, b1 - 1, w, 3);
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.fillRect(0, b1 + 2, w, 2);
    g.fillStyle = '#0b0c0e';
    g.fillRect(X(-0.14), Y(0.9), X(0.14) - X(-0.14), Y(0.797) - Y(0.9)); // radio aperture
    // glovebox door let into the band: shut line, a shadow under its lip, the dull patch where a hand lands
    g.strokeStyle = 'rgba(10,12,14,0.95)';
    g.lineWidth = 2.5;
    g.strokeRect(X(0.4), b0 + 5, X(0.79) - X(0.4), b1 - b0 - 10);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(X(0.4), b1 - 8, X(0.79) - X(0.4), 3);
    const gp = g.createRadialGradient(X(0.6), Y(0.86), 0, X(0.6), Y(0.86), 50);
    gp.addColorStop(0, 'rgba(70,74,78,0.35)');
    gp.addColorStop(1, 'rgba(70,74,78,0)');
    g.fillStyle = gp;
    g.fillRect(X(0.45), b0, 240, b1 - b0);
    // clock recess left of the glovebox, pull-knob labels on the driver's side
    g.fillStyle = '#0b0c0e';
    g.beginPath();
    g.arc(X(0.27), Y(0.848), 26, 0, TAU);
    g.fill();
    g.fillStyle = '#16181a';
    g.font = 'bold 8px sans-serif';
    g.textAlign = 'center';
    [
      ['LIGHTS', -0.74],
      ['WIPER', -0.66],
      ['CHOKE', -0.25],
    ].forEach(([t, x]) => g.fillText(t, X(x), Y(0.812)));
    g.textAlign = 'left';
    // lower panel: heater slots with legends, ashtray, a strip of chrome along the bottom
    g.fillStyle = '#121416';
    g.fillRect(X(-0.14), Y(0.782), X(0.14) - X(-0.14), Y(0.724) - Y(0.782));
    g.strokeStyle = '#c4c9cc';
    g.lineWidth = 1.5;
    g.strokeRect(X(-0.14), Y(0.782), X(0.14) - X(-0.14), Y(0.724) - Y(0.782));
    g.fillStyle = '#000';
    for (let i = 0; i < 3; i++) g.fillRect(X(-0.12), Y(0.772 - i * 0.017), X(0.07) - X(-0.12), 3);
    g.fillStyle = '#e6dcc0';
    g.font = 'bold 9px sans-serif';
    ['HEAT', 'AIR', 'DEFROST'].forEach((t, i) => g.fillText(t, X(0.075), Y(0.768 - i * 0.017) + 3));
    g.strokeStyle = 'rgba(6,10,10,0.9)';
    g.lineWidth = 2;
    g.strokeRect(X(-0.09), Y(0.714), X(0.07) - X(-0.09), Y(0.682) - Y(0.714));
    g.fillStyle = '#c9cdd0';
    g.fillRect(X(-0.04), Y(0.701), X(0.02) - X(-0.04), 4);
    g.fillStyle = '#c4c9cc';
    g.fillRect(0, Y(0.682), w, 3);
    // key scratches round the ignition, a strip of masking tape with a number, scuffs from knees
    g.strokeStyle = 'rgba(210,220,222,0.5)';
    g.lineWidth = 1;
    for (let i = 0; i < 16; i++) {
      const x = X(-0.2) + (r() - 0.5) * 18,
        y = Y(0.84) + r() * 26;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 10, y + 6 + r() * 12);
      g.stroke();
    }
    g.save();
    g.translate(X(0.24), Y(0.752));
    g.rotate(-0.05);
    g.fillStyle = '#e8dcb0';
    g.fillRect(0, 0, 66, 17);
    g.fillStyle = '#3a3428';
    g.font = '12px sans-serif';
    g.fillText('555 0142', 6, 13);
    g.restore();
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(160,200,190,${0.05 + 0.08 * r()})`;
      g.fillRect(r() * w, Y(0.72) + r() * 40, 4 + r() * 16, 1.5);
    }
  });
}

// glow atlas (512 x 512): instruments, radio dial, mirror view
const GLOW = { gauges: [0, 0, 512, 128], dial: [0, 128, 512, 96], mirror: [0, 224, 512, 144], lamp: [0, 368, 64, 64], clock: [64, 368, 128, 128] };
function glowTexture() {
  return tex(512, 512, (g) => {
    const r = makeRnd(12);
    g.fillStyle = '#000';
    g.fillRect(0, 0, 512, 512);
    // --- instruments: a ribbon speedometer, fuel and temperature either side, the odometer
    g.fillStyle = '#06100f';
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = '#0d2622';
    g.fillRect(80, 22, 352, 58);
    g.strokeStyle = '#8ff5df';
    g.fillStyle = '#b8fff0';
    g.lineWidth = 2;
    g.font = 'bold 17px sans-serif';
    g.textAlign = 'center';
    for (let i = 0; i <= 24; i++) {
      const x = 96 + i * 13.4;
      g.beginPath();
      g.moveTo(x, 60);
      g.lineTo(x, i % 2 ? 68 : 76);
      g.stroke();
      if (i % 4 === 0) g.fillText(String(i * 5), x, 50);
    }
    g.font = 'bold 10px sans-serif';
    g.fillText('MPH', 256, 24);
    // odometer drums
    g.fillStyle = '#e8e2d0';
    g.fillRect(212, 90, 88, 20);
    g.fillStyle = '#16181a';
    g.font = 'bold 15px monospace';
    '087416'.split('').forEach((ch, i) => g.fillText(ch, 220 + i * 14.4, 105));
    g.fillStyle = '#c8352c';
    g.fillRect(286, 90, 14, 20);
    g.fillStyle = '#fff';
    g.fillText('3', 293, 105);
    // small dials
    const small = (cx, label, a, lo, hi) => {
      g.strokeStyle = '#8ff5df';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(cx, 84, 34, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
      g.fillStyle = '#b8fff0';
      g.font = 'bold 12px sans-serif';
      g.fillText(lo, cx - 30, 96);
      g.fillText(hi, cx + 30, 96);
      g.font = 'bold 10px sans-serif';
      g.fillText(label, cx, 112);
      g.strokeStyle = '#ff6a3a';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx, 88);
      g.lineTo(cx + Math.cos(a) * 32, 88 + Math.sin(a) * 32);
      g.stroke();
    };
    small(40, 'FUEL', Math.PI * 1.34, 'E', 'F'); // a quarter of a tank
    small(472, 'TEMP', Math.PI * 1.52, 'C', 'H');
    // --- radio dial: AM and FM scales on warm glass
    const gr = g.createLinearGradient(0, 128, 0, 224);
    gr.addColorStop(0, '#ffcf7a');
    gr.addColorStop(0.5, '#ffe9b4');
    gr.addColorStop(1, '#f0a850');
    g.fillStyle = gr;
    g.fillRect(0, 128, 512, 96);
    g.fillStyle = '#3a2208';
    g.strokeStyle = '#3a2208';
    g.font = 'bold 19px sans-serif';
    [88, 92, 96, 100, 104, 108].forEach((f, i) => g.fillText(String(f), 56 + i * 80, 160));
    g.lineWidth = 2;
    for (let i = 0; i <= 50; i++) {
      const x = 40 + i * 8.64;
      g.beginPath();
      g.moveTo(x, 168);
      g.lineTo(x, i % 5 ? 176 : 182);
      g.stroke();
    }
    g.font = 'bold 14px sans-serif';
    [54, 60, 70, 80, 100, 120, 140, 160].forEach((f, i) => g.fillText(String(f), 50 + i * 59, 212));
    g.font = 'bold 11px sans-serif';
    g.fillText('FM', 18, 160);
    g.fillText('AM', 18, 212);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(90,50,10,${0.05 + 0.08 * r()})`;
      g.fillRect(r() * 512, 128 + r() * 96, 2 + r() * 10, 1);
    }
    // --- mirror: the road behind. Lamps running away, the dashes, one pair of headlights hanging back
    const mg = g.createLinearGradient(0, 224, 0, 368);
    mg.addColorStop(0, '#0a1230');
    mg.addColorStop(0.42, '#1b2444');
    mg.addColorStop(0.43, '#06070c');
    mg.addColorStop(1, '#0c0d12');
    g.fillStyle = mg;
    g.fillRect(0, 224, 512, 144);
    g.fillStyle = '#05060a';
    g.beginPath(); // hill on one side
    g.moveTo(0, 286);
    g.lineTo(0, 246);
    g.quadraticCurveTo(110, 232, 215, 284);
    g.fill();
    for (let i = 0; i < 9; i++) {
      const k = Math.pow(i / 8, 1.7),
        x = 232 - k * 180,
        y = 280 - k * 48,
        s = 1.5 + k * 7;
      const lg = g.createRadialGradient(x, y, 0, x, y, s * 2.4);
      lg.addColorStop(0, 'rgba(255,190,110,1)');
      lg.addColorStop(0.3, 'rgba(255,150,60,0.6)');
      lg.addColorStop(1, 'rgba(255,140,50,0)');
      g.fillStyle = lg;
      g.fillRect(x - s * 3, y - s * 3, s * 6, s * 6);
    }
    g.strokeStyle = 'rgba(200,170,60,0.7)';
    g.lineWidth = 3;
    g.setLineDash([14, 18]);
    g.beginPath();
    g.moveTo(262, 290);
    g.lineTo(330, 368);
    g.stroke();
    g.setLineDash([]);
    [288, 304].forEach((x) => {
      const lg = g.createRadialGradient(x, 296, 0, x, 296, 12);
      lg.addColorStop(0, 'rgba(255,255,240,1)');
      lg.addColorStop(0.25, 'rgba(255,240,200,0.7)');
      lg.addColorStop(1, 'rgba(255,230,180,0)');
      g.fillStyle = lg;
      g.fillRect(x - 14, 282, 28, 28);
    });
    // seat backs and a headrest-high slice of the boot lid along the bottom
    g.fillStyle = '#16130f';
    g.fillRect(0, 340, 512, 28);
    // --- a round warning lamp / stereo beacon
    const lg = g.createRadialGradient(32, 400, 0, 32, 400, 30);
    lg.addColorStop(0, '#fff');
    lg.addColorStop(0.5, '#fff');
    lg.addColorStop(1, '#000');
    g.fillStyle = lg;
    g.fillRect(0, 368, 64, 64);
    // --- the clock: twenty to eleven, as it has been for years
    g.fillStyle = '#0d2622';
    g.beginPath();
    g.arc(128, 432, 60, 0, TAU);
    g.fill();
    g.strokeStyle = '#8ff5df';
    g.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      g.beginPath();
      g.moveTo(128 + Math.cos(a) * (i % 3 ? 50 : 44), 432 + Math.sin(a) * (i % 3 ? 50 : 44));
      g.lineTo(128 + Math.cos(a) * 56, 432 + Math.sin(a) * 56);
      g.stroke();
    }
    g.strokeStyle = '#e8fff8';
    g.lineCap = 'round';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(128, 432);
    g.lineTo(128 - 26, 432 - 20);
    g.stroke();
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(128, 432);
    g.lineTo(128 - 40, 432 + 24);
    g.stroke();
  });
}

// prop atlas (1024 x 1024): things with print on them
const PROP = {
  map: [0, 0, 512, 400],
  mapBack: [512, 0, 256, 400],
  dice: [0, 400, 384, 64],
  fresh: [384, 400, 128, 208],
  sleeve: [512, 400, 256, 64],
  tapeA: [768, 0, 128, 80],
  tapeB: [896, 0, 128, 80],
  permit: [768, 80, 128, 96],
  ticket: [896, 80, 128, 64],
  denim: [0, 464, 384, 384],
  book: [768, 176, 128, 192],
  grille: [896, 144, 128, 128],
  plain: [520, 480, 8, 8],
  news: [512, 608, 256, 256],
  photo: [896, 272, 128, 152],
  air: [768, 368, 128, 96],
};
function propTexture() {
  return tex(1024, 1024, (g) => {
    const r = makeRnd(2024);
    g.clearRect(0, 0, 1024, 1024);
    const cell = (c, fn) => {
      g.save();
      g.beginPath();
      g.rect(c[0], c[1], c[2], c[3]);
      g.clip();
      g.translate(c[0], c[1]);
      fn(c[2], c[3]);
      g.restore();
    };
    // --- the road map: a coast, the highway hugging it, a route inked in, a ring from a cup
    cell(PROP.map, (w, h) => {
      g.fillStyle = '#e9e0c4';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#a9d0d8';
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(150, 0);
      g.bezierCurveTo(120, 80, 210, 130, 170, 210);
      g.bezierCurveTo(140, 280, 230, 330, 200, h);
      g.lineTo(0, h);
      g.fill();
      g.strokeStyle = '#7ab0bc';
      g.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        g.beginPath();
        g.moveTo(150 - i * 22, 0);
        g.bezierCurveTo(120 - i * 22, 80, 210 - i * 24, 130, 170 - i * 24, 210);
        g.bezierCurveTo(140 - i * 24, 280, 230 - i * 26, 330, 200 - i * 26, h);
        g.stroke();
      }
      // relief and minor roads inland
      for (let i = 0; i < 30; i++) {
        g.strokeStyle = `rgba(150,130,90,${0.2 + 0.2 * r()})`;
        g.beginPath();
        const x = 230 + r() * 270,
          y = r() * h;
        g.ellipse(x, y, 10 + r() * 40, 6 + r() * 24, r() * 3, 0, TAU);
        g.stroke();
      }
      g.strokeStyle = '#8a8a80';
      g.lineWidth = 1.4;
      for (let i = 0; i < 9; i++) {
        g.beginPath();
        g.moveTo(190 + r() * 40, r() * h);
        g.bezierCurveTo(300, r() * h, 380, r() * h, w, r() * h);
        g.stroke();
      }
      // the coast highway, cased in red and yellow
      const hw = () => {
        g.beginPath();
        g.moveTo(168, 0);
        g.bezierCurveTo(138, 80, 228, 130, 188, 210);
        g.bezierCurveTo(158, 280, 248, 330, 218, h);
        g.stroke();
      };
      g.strokeStyle = '#b8402c';
      g.lineWidth = 5;
      hw();
      g.strokeStyle = '#f2d060';
      g.lineWidth = 2.5;
      hw();
      // towns
      g.fillStyle = '#2a2a2a';
      g.font = 'bold 13px serif';
      [
        ['Bay City', 236, 46, 8],
        ['Punta Sol', 232, 224, 5],
        ['Mirador', 246, 346, 4],
      ].forEach(([n, x, y, s]) => {
        g.fillText(n, x, y);
        g.beginPath();
        g.arc(x - 12 - s, y - 4, s * 0.6 + 1, 0, TAU);
        g.fill();
      });
      g.font = 'italic 16px serif';
      g.fillStyle = '#4a8a98';
      g.fillText('O C E A N', 26, 200);
      // the pen: tonight's run and a star where it ends
      g.strokeStyle = 'rgba(30,60,180,0.8)';
      g.lineWidth = 3;
      g.setLineDash([9, 5]);
      g.beginPath();
      g.moveTo(222, 380);
      g.bezierCurveTo(250, 320, 150, 280, 190, 200);
      g.bezierCurveTo(226, 130, 140, 86, 172, 40);
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.arc(176, 34, 9, 0, TAU);
      g.stroke();
      g.strokeStyle = 'rgba(120,80,40,0.35)';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(380, 300, 34, 0.3, TAU - 0.4);
      g.stroke();
      // fold lines, worn white
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.lineWidth = 2;
      for (let i = 1; i < 4; i++) {
        g.beginPath();
        g.moveTo((w * i) / 4, 0);
        g.lineTo((w * i) / 4, h);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(0, h / 2);
      g.lineTo(w, h / 2);
      g.stroke();
    });
    cell(PROP.mapBack, (w, h) => {
      g.fillStyle = '#1f6f78';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f2e8cc';
      g.fillRect(14, 14, w - 28, 120);
      g.fillStyle = '#b8402c';
      g.font = 'bold 30px serif';
      g.fillText('COAST', 34, 62);
      g.fillStyle = '#1f6f78';
      g.font = 'bold 22px serif';
      g.fillText('ROAD MAP', 34, 98);
      g.fillStyle = '#f2e8cc';
      g.font = '13px serif';
      g.fillText('Bay City to Mirador', 30, 170);
      g.strokeStyle = '#f2d060';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(30, 360);
      g.bezierCurveTo(90, 250, 150, 330, 226, 210);
      g.stroke();
    });
    // --- dice faces 1..6: white plush, black spots
    cell(PROP.dice, (w, h) => {
      const P = [[[0.5, 0.5]], [[0.27, 0.27], [0.73, 0.73]], [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]], [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]], [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]], [[0.28, 0.22], [0.72, 0.22], [0.28, 0.5], [0.72, 0.5], [0.28, 0.78], [0.72, 0.78]]];
      for (let f = 0; f < 6; f++) {
        g.fillStyle = '#efeae0';
        g.fillRect(f * 64, 0, 64, 64);
        for (let i = 0; i < 420; i++) {
          const v = 205 + r() * 50;
          g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.5)`;
          g.fillRect(f * 64 + r() * 64, r() * 64, 1 + r() * 2, 1 + r() * 3);
        }
        g.fillStyle = '#15131a';
        P[f].forEach(([x, y]) => {
          g.beginPath();
          g.arc(f * 64 + x * 64, y * 64, 6.4, 0, TAU);
          g.fill();
        });
      }
    });
    // --- air freshener: a card cut like a breaking wave, faded, with a punched hole
    cell(PROP.fresh, (w, h) => {
      g.fillStyle = '#19a7b4';
      g.beginPath();
      g.moveTo(64, 6);
      g.bezierCurveTo(128, 10, 130, 96, 100, 110);
      g.bezierCurveTo(126, 130, 122, 196, 64, 202);
      g.bezierCurveTo(6, 196, 2, 130, 28, 110);
      g.bezierCurveTo(-2, 96, 0, 10, 64, 6);
      g.fill();
      g.strokeStyle = '#eafcff';
      g.lineWidth = 5;
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.moveTo(22, 60 + i * 32);
        g.bezierCurveTo(44, 40 + i * 32, 60, 80 + i * 32, 82, 58 + i * 32);
        g.bezierCurveTo(92, 48 + i * 32, 100, 58 + i * 32, 106, 62 + i * 32);
        g.stroke();
      }
      g.fillStyle = '#ffd23c';
      g.beginPath();
      g.arc(64, 44, 16, 0, TAU);
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.beginPath();
      g.arc(64, 17, 4.5, 0, TAU);
      g.fill();
      g.globalCompositeOperation = 'source-over';
    });
    // --- coffee sleeve: kraft card, a ticked box, a name in marker
    cell(PROP.sleeve, (w, h) => {
      g.fillStyle = '#b08a5a';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 64; i++) {
        g.fillStyle = 'rgba(70,45,20,0.18)';
        g.fillRect(i * 4, 0, 1.4, h);
      }
      g.strokeStyle = '#3a2a1a';
      g.lineWidth = 2;
      [20, 44].forEach((x) => g.strokeRect(x, 40, 12, 12));
      g.beginPath();
      g.moveTo(21, 46);
      g.lineTo(26, 51);
      g.lineTo(34, 38);
      g.stroke();
      g.fillStyle = '#15131a';
      g.font = 'italic bold 30px cursive, serif';
      g.fillText('Jo', 100, 44);
    });
    const tape = (c, title, colr) =>
      cell(c, (w, h) => {
        g.fillStyle = '#16161a';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#efe8d4';
        g.fillRect(8, 6, w - 16, 44);
        g.fillStyle = colr;
        g.fillRect(8, 6, w - 16, 9);
        g.fillStyle = '#1a2a6a';
        g.font = 'italic bold 15px cursive, serif';
        g.fillText(title, 14, 36);
        g.fillStyle = '#2a2a2e';
        g.fillRect(30, 54, w - 60, 20);
        g.fillStyle = '#d8d2c0';
        [46, 82].forEach((x) => {
          g.beginPath();
          g.arc(x, 64, 7, 0, TAU);
          g.fill();
        });
      });
    tape(PROP.tapeA, 'coast mix 4', '#c8352c');
    tape(PROP.tapeB, 'night songs', '#1f6f78');
    // --- parking permit, seen from behind through the paper
    cell(PROP.permit, (w, h) => {
      g.fillStyle = '#e6dfc8';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#c0d4d0';
      g.fillRect(6, 6, w - 12, 26);
      g.save();
      g.translate(w, 0);
      g.scale(-1, 1);
      g.fillStyle = 'rgba(40,60,70,0.55)';
      g.font = 'bold 13px sans-serif';
      g.fillText('PUNTA SOL', 14, 24);
      g.font = 'bold 30px sans-serif';
      g.fillText('0417', 22, 66);
      g.font = '10px sans-serif';
      g.fillText('BEACH PARKING', 18, 84);
      g.restore();
    });
    cell(PROP.ticket, (w, h) => {
      g.fillStyle = '#f0ead8';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#c8352c';
      g.fillRect(0, 0, w, 10);
      g.fillStyle = '#333';
      g.font = 'bold 12px monospace';
      g.fillText('TOLL  2.50', 10, 30);
      g.font = '9px monospace';
      g.fillText('BAY BRIDGE  21:47', 10, 46);
      for (let i = 0; i < 24; i++) g.fillRect(8 + i * 4.6, 52, r() < 0.5 ? 1 : 2.4, 9);
    });
    // --- a beach towel: sun-bleached stripes, terry pile, a frayed band at each end
    cell(PROP.denim, (w, h) => {
      const cols = ['#f1e6cc', '#1f8f96', '#f1e6cc', '#f0764a', '#f1e6cc', '#f2c14e', '#f1e6cc', '#1f8f96', '#f1e6cc'],
        ws = [34, 60, 14, 46, 76, 46, 14, 60, 34];
      let x = 0;
      cols.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(x, 0, ws[i] + 1, h);
        x += ws[i];
      });
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = r() < 0.5 ? 'rgba(255,255,250,0.10)' : 'rgba(40,30,20,0.10)';
        g.fillRect(r() * w, r() * h, 1.5, 1.5 + r() * 2);
      }
      [0, h - 22].forEach((y) => {
        g.fillStyle = 'rgba(250,244,228,0.9)';
        g.fillRect(0, y, w, 22);
        g.strokeStyle = 'rgba(120,100,70,0.5)';
        g.lineWidth = 1;
        for (let i = 0; i < w; i += 3) {
          g.beginPath();
          g.moveTo(i, y);
          g.lineTo(i + (r() - 0.5) * 2, y + 22);
          g.stroke();
        }
      });
      for (let i = 0; i < 14; i++) {
        const xx = r() * w,
          yy = r() * h,
          ss = 30 + r() * 60;
        const gr = g.createRadialGradient(xx, yy, 0, xx, yy, ss);
        gr.addColorStop(0, 'rgba(90,70,50,0.12)');
        gr.addColorStop(1, 'rgba(90,70,50,0)');
        g.fillStyle = gr;
        g.fillRect(xx - ss, yy - ss, ss * 2, ss * 2);
      }
    });
    // --- a paperback, spine cracked
    cell(PROP.book, (w, h) => {
      g.fillStyle = '#c8452c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f2e0b0';
      g.fillRect(10, 14, w - 20, 60);
      g.fillStyle = '#2a2018';
      g.font = 'bold 15px serif';
      g.fillText('THE LONG', 18, 38);
      g.fillText('WAY SOUTH', 18, 58);
      g.fillStyle = '#f2e0b0';
      g.beginPath();
      g.arc(w / 2, 130, 30, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(255,240,220,0.5)';
      g.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        g.beginPath();
        g.moveTo(2 + r() * 4, r() * h);
        g.lineTo(6 + r() * 8, r() * h);
        g.stroke();
      }
    });
    // --- speaker grille: perforated metal
    cell(PROP.grille, (w, h) => {
      g.fillStyle = '#23262a';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#050607';
      for (let y = 4; y < h; y += 7) for (let x = 4 + ((y / 7) % 2) * 3.5; x < w; x += 7) g.fillRect(x, y, 3.4, 3.4);
    });
    cell(PROP.plain, (w, h) => {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
    });
    // --- an instant photo taped to the dash: two people and this car on a beach, the colours gone warm
    cell(PROP.photo, (w, h) => {
      g.fillStyle = '#f2eee2';
      g.fillRect(0, 0, w, h);
      const sg = g.createLinearGradient(0, 10, 0, 112);
      sg.addColorStop(0, '#f6c98a');
      sg.addColorStop(0.55, '#f09a6a');
      sg.addColorStop(0.56, '#5a8a9a');
      sg.addColorStop(0.74, '#7aa6a8');
      sg.addColorStop(0.75, '#d8c49a');
      sg.addColorStop(1, '#c8b084');
      g.fillStyle = sg;
      g.fillRect(10, 10, w - 20, 104);
      g.fillStyle = '#fff2c8';
      g.beginPath();
      g.arc(88, 52, 11, 0, TAU);
      g.fill();
      g.fillStyle = '#4f9a90';
      g.fillRect(22, 84, 52, 11);
      g.fillRect(34, 76, 22, 9);
      g.fillStyle = '#1a1a1a';
      g.fillRect(27, 94, 9, 6);
      g.fillRect(60, 94, 9, 6);
      [84, 97].forEach((x, i) => {
        g.fillStyle = i ? '#b8402c' : '#2a3a5a';
        g.fillRect(x, 78, 7, 20);
        g.fillStyle = '#c89a78';
        g.beginPath();
        g.arc(x + 3.5, 73, 4.5, 0, TAU);
        g.fill();
      });
      g.fillStyle = '#4a4a52';
      g.font = 'italic 13px cursive, serif';
      g.fillText('Punta Sol', 30, 138);
      g.fillStyle = 'rgba(232,220,176,0.9)';
      g.fillRect(44, 0, 40, 12);
    });
    // --- louvred air vent
    cell(PROP.air, (w, h) => {
      g.fillStyle = '#0a0b0c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#3a3e42';
      for (let y = 8; y < h - 6; y += 12) g.fillRect(8, y, w - 16, 5);
      g.fillStyle = '#c4c9cc';
      g.fillRect(w / 2 - 4, h / 2 - 9, 8, 18);
    });
    // --- a folded newspaper: columns, a headline, a crossword half done
    cell(PROP.news, (w, h) => {
      g.fillStyle = '#d9d2bc';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1e1c1a';
      g.font = 'bold 26px serif';
      g.fillText('The Bay Courier', 12, 34);
      g.fillRect(10, 42, w - 20, 2);
      g.font = 'bold 15px serif';
      g.fillText('Fireworks over the', 12, 66);
      g.fillText('harbour again tonight', 12, 84);
      for (let c = 0; c < 3; c++) for (let y = 98; y < h - 90; y += 5) g.fillRect(12 + c * 80, y, 50 + r() * 22, 1.6);
      for (let i = 0; i < 7; i++)
        for (let j = 0; j < 7; j++) {
          g.fillStyle = r() < 0.25 ? '#1e1c1a' : '#efe9d6';
          g.fillRect(150 + i * 13, h - 100 + j * 13, 12, 12);
        }
    });
  });
}

/** PlaneGeometry whose uv covers one atlas cell. */
function cellPlane(w, h, c, size, segW = 1, segH = 1) {
  const g = new THREE.PlaneGeometry(w, h, segW, segH),
    uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (c[0] + uv.getX(i) * c[2]) / size, 1 - (c[1] + (1 - uv.getY(i)) * c[3]) / size);
  return g;
}
/** Any geometry, every uv sent to the middle of a cell (a flat colour from the atlas). */
function cellFlat(g, c, size) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (c[0] + c[2] * (0.3 + 0.4 * uv.getX(i))) / size, 1 - (c[1] + c[3] * (0.3 + 0.4 * uv.getY(i))) / size);
  return g;
}
/** A rounded rectangle ring in the xz plane (n points, counter-clockwise from +x). */
function ring(cx, y, cz, w, d, rad, n = 20) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      e = 2 / Math.max(0.6, (rad / Math.min(w, d)) * 8 + 2); // superellipse exponent
    pts.push([cx + Math.sign(c) * Math.pow(Math.abs(c), e) * (w / 2), y, cz + Math.sign(s) * Math.pow(Math.abs(s), e) * (d / 2)]);
  }
  return pts;
}

export function buildCar(S) {
  const { scene, U, ctx } = S;
  const rnd = makeRnd(1961);
  const car = new THREE.Group();
  scene.add(car);

  // ---------- reflections: a small painted night (dusk band, a lamp overhead) so chrome and paint have something to show
  {
    const envScene = new THREE.Scene();
    const et = tex(256, 128, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#060a1c');
      gr.addColorStop(0.4, '#101c44');
      gr.addColorStop(0.5, '#6a3a66');
      gr.addColorStop(0.53, '#1a1420');
      gr.addColorStop(1, '#050506');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffd9a0';
      g.fillRect(40, 8, 26, 9);
      g.fillRect(150, 30, 14, 5);
      g.fillStyle = '#cfe0ff';
      g.beginPath();
      g.arc(200, 34, 5, 0, TAU);
      g.fill();
    });
    const em = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), new THREE.MeshBasicMaterial({ map: et, side: THREE.BackSide }));
    envScene.add(em);
    scene.environment = ctx.envFromScene(envScene, 0.02);
    em.geometry.dispose();
    em.material.dispose();
    et.dispose();
  }
  scene.environmentIntensity = 0.5;

  // ---------- materials
  const hoodTex = hoodTexture();
  const paintMat = new THREE.MeshStandardMaterial({ map: hoodTex, roughness: 0.34, metalness: 0.25, side: THREE.DoubleSide });
  const paintPlain = new THREE.MeshStandardMaterial({ color: 0x67ada2, roughness: 0.36, metalness: 0.25, side: THREE.DoubleSide });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.16, metalness: 1, side: THREE.DoubleSide });
  const seatTex = seatTexture();
  const seatMat = new THREE.MeshStandardMaterial({ map: seatTex, bumpMap: seatTex, bumpScale: 1.2, roughness: 0.55, side: THREE.DoubleSide });
  const dashMat = new THREE.MeshStandardMaterial({ map: dashTexture(), roughness: 0.4, metalness: 0.2, side: THREE.DoubleSide });
  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  const propTex = propTexture();
  const propMat = new THREE.MeshStandardMaterial({ map: propTex, roughness: 0.8, alphaTest: 0.5, side: THREE.DoubleSide });
  const glowTex = glowTexture();
  const glowMat = new THREE.MeshBasicMaterial({ map: glowTex });
  const cast = (m, c = true, r = true) => {
    m.castShadow = c;
    m.receiveShadow = r;
    return m;
  };
  const add = (g, mat, x = 0, y = 0, z = 0, parent = car) => {
    const m = cast(new THREE.Mesh(g, mat));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const mt = (g, colr) => tint(g, colr); // for the matte vertex-colour material
  const BLACK = 0x101114,
    VINYL = 0x16171a,
    RUBBER = 0x0a0a0b;

  // ---------- bonnet and wings: one lofted skin, planar-mapped for the paint texture
  {
    const hoodY = (x, z) => {
      const k = clamp((-1.0 - z) / 1.95),
        ax = Math.abs(x);
      return 0.992 - 0.05 * k - 0.1 * Math.pow(k, 4) + 0.03 * Math.exp(-Math.pow(x / 0.3, 2)) * (1 - 0.4 * k) + 0.03 * Math.exp(-Math.pow((ax - 0.76) / 0.085, 2)) * (1 - 0.3 * k) - Math.pow(Math.max(ax - 0.83, 0), 2) * 9 - Math.pow(Math.max(k - 0.9, 0), 2) * 14;
    };
    const rows = [];
    for (let i = 0; i <= 16; i++) {
      const z = -1.0 - (i / 16) * 1.95,
        row = [];
      for (let j = 0; j <= 20; j++) {
        const x = -0.92 + (j / 20) * 1.84;
        row.push([x * (1 - 0.06 * Math.pow(i / 16, 3)), hoodY(x, z), z]);
      }
      rows.push(row);
    }
    const g = loft(rows),
      p = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 0.92) / 1.84, 1 - (-1.0 - p.getZ(i)) / 1.95);
    add(g, paintMat);
    // chrome spear down the centre line and a gunsight marker on each wing
    const spear = [];
    for (let i = 0; i <= 12; i++) {
      const z = -1.12 - (i / 12) * 1.7;
      spear.push(new THREE.Vector3(0, hoodY(0, z) + 0.006, z));
    }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spear), 20, 0.008, 6), chrome);
    [-1, 1].forEach((s) => {
      const z = -2.5,
        y = hoodY(s * 0.76, z);
      add(new THREE.CylinderGeometry(0.004, 0.012, 0.05, 6), chrome, s * 0.76, y + 0.025, z);
      add(new THREE.SphereGeometry(0.014, 8, 6).scale(1, 0.6, 2.2), chrome, s * 0.76, y + 0.052, z);
    });
    // scuttle: the black strip the wipers live on
    add(mt(new THREE.BoxGeometry(1.6, 0.02, 0.09), RUBBER), matte, 0, 0.982, -1.0);
    [-0.52, 0.52].forEach((x) => add(mt(new THREE.BoxGeometry(0.03, 0.012, 0.02), 0x2a2c2e), matte, x, 1.004, -1.15)); // washer jets
  }

  // ---------- windscreen frame: pillars, header with two latches, base gasket; quarter-lights
  const gx = (v) => lerp(0.75, 0.67, v); // half width of the glass at height v (0..1)
  const gpt = (u, v, off = 0) => new THREE.Vector3(u * gx(v), 0, 0).addScaledVector(EV, v * GLEN).add(GB).addScaledVector(NOUT, off + 0.03 * u * u); // u -1..1
  {
    [-1, 1].forEach((s) => {
      const c = new THREE.CatmullRomCurve3([gpt(s * 1.03, -0.03), gpt(s * 1.03, 0.5), gpt(s * 1.03, 1.0)]);
      add(new THREE.TubeGeometry(c, 8, 0.024, 8), chrome);
      // quarter-light: a chrome triangle hinged off the pillar, its pane a little fogged
      const a = gpt(s * 1.05, 0.02),
        b = gpt(s * 1.05, 0.74),
        d = new THREE.Vector3(s * 0.84, 0.95, -0.56);
      [
        [a, d],
        [d, b],
      ].forEach(([p, q]) => add(new THREE.TubeGeometry(new THREE.LineCurve3(p, q), 1, 0.009, 6), chrome));
    });
    const hc = new THREE.CatmullRomCurve3([gpt(-1.03, 1.0), gpt(-0.5, 1.012), gpt(0, 1.016), gpt(0.5, 1.012), gpt(1.03, 1.0)]);
    add(new THREE.TubeGeometry(hc, 16, 0.02, 8), chrome);
    const bc = new THREE.CatmullRomCurve3([gpt(-1.03, -0.02), gpt(0, -0.02), gpt(1.03, -0.02)]);
    add(mt(new THREE.TubeGeometry(bc, 10, 0.016, 6), RUBBER), matte);
    [-0.4, 0.4].forEach((u) => {
      const p = gpt(u, 1.0);
      add(new THREE.BoxGeometry(0.05, 0.016, 0.07), chrome, p.x, p.y - 0.022, p.z + 0.03);
    });
  }

  // ---------- the glass: dust outside the wiper arcs, stone chips, rain beads and the lamp glare in all of it
  const glassU = {
    uTime: U.uTime,
    uRain: U.uRain,
    uGlare: { value: new THREE.Color() },
    uGlareY: { value: 0.5 },
    uSky: { value: new THREE.Color() },
    uWipe: { value: new THREE.Vector4(0, 0, 0, 0) }, // phase (s into the cycle), sweep amplitude, -, -
    uDrops: { value: 0 },
    uBead: { value: 0 }, // how far the beads have crept up the glass: the integral of the rain over time
  };
  {
    const rows = [];
    for (let i = 0; i <= 6; i++) {
      const row = [];
      for (let j = 0; j <= 12; j++) {
        const p = gpt((j / 12) * 2 - 1, i / 6);
        row.push([p.x, p.y, p.z]);
      }
      rows.push(row);
    }
    const g = loft(rows);
    const glass = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: glassU,
        vertexShader: `varying vec2 vG; varying vec3 vW;
          void main(){ vec3 rel = position - vec3(0., ${GB.y.toFixed(3)}, ${GB.z.toFixed(3)});
            vG = vec2(position.x, dot(rel, vec3(0., ${EV.y.toFixed(4)}, ${EV.z.toFixed(4)})));
            vW = (modelMatrix*vec4(position, 1.)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }`,
        fragmentShader: `varying vec2 vG; varying vec3 vW; uniform float uTime, uRain, uGlareY, uDrops, uBead; uniform vec3 uGlare, uSky; uniform vec4 uWipe;
          ${GLSL_ND}
          // seconds since a blade last passed this point (large outside the arcs), and whether we are in an arc
          vec2 wiped(vec2 p, float px, float len){
            vec2 q = p - vec2(px, .0); float rr = length(q), a = atan(q.y, q.x);
            float inArc = step(.085, rr)*step(rr, len + .03)*step(${PHI0.toFixed(2)}, a)*step(a, ${PHI1.toFixed(2)});
            float k = clamp((a - ${PHI0.toFixed(2)})/(${(PHI1 - PHI0).toFixed(3)}*max(uWipe.y, .001)), 0., 2.);
            float tu = ${WIPE_UP.toFixed(2)}*k, td = ${WIPE_UP.toFixed(2)} + ${WIPE_DN.toFixed(2)}*(1. - k), tau = uWipe.x;
            float since = tau >= td ? tau - td : (tau >= tu ? tau - tu : tau + ${WIPE_T.toFixed(2)} - td);
            if (k > 1.) since = 30.;
            return vec2(mix(30., since, inArc), inArc);
          }
          void main(){
            vec2 p = vG;
            vec2 w0 = wiped(p, ${WIPERS[0].x.toFixed(2)}, ${WIPERS[0].len.toFixed(2)}), w1 = wiped(p, ${WIPERS[1].x.toFixed(2)}, ${WIPERS[1].len.toFixed(2)});
            float since = min(w0.x, w1.x), arc = max(w0.y, w1.y);
            // the arcs the blades keep clean on a dusty screen (always there, rain or not)
            vec2 qa = p - vec2(${WIPERS[0].x.toFixed(2)}, 0.), qb = p - vec2(${WIPERS[1].x.toFixed(2)}, 0.);
            float ra = length(qa), rb = length(qb);
            float clean = max(step(.085, ra)*smoothstep(.435, .42, ra)*step(${PHI0.toFixed(2)}, atan(qa.y, qa.x))*step(atan(qa.y, qa.x), ${PHI1.toFixed(2)}),
                              step(.085, rb)*smoothstep(.435, .42, rb)*step(${PHI0.toFixed(2)}, atan(qb.y, qb.x))*step(atan(qb.y, qb.x), ${PHI1.toFixed(2)}));
            float edge = max(smoothstep(.405, .425, ra)*smoothstep(.445, .428, ra), smoothstep(.405, .425, rb)*smoothstep(.445, .428, rb));
            float dust = (.5 + .5*fb3(p*14.))*(1. - .82*clean) + edge*.5 + .35*smoothstep(.07, 0., p.y);
            float specks = step(.9988, h21(floor(p*300.)))*(1. - clean*.8);                       // bugs and grit
            vec2 chip = p - vec2(.31, .29); float ca = atan(chip.y, chip.x);
            float star = smoothstep(.012, .0, length(chip))*(.4 + .6*step(.6, sin(ca*7.)))+ smoothstep(.0035, .0, length(chip));
            // rain: beads in cells; inside the arcs they only build up after the blade has gone
            float wetK = uDrops*mix(1., smoothstep(.0, 2.2, since), arc);
            float drops = 0., glint = 0.;
            for (int L = 0; L < 2; L++) {
              float sc = L == 0 ? 34. : 70.;
              vec2 g = p*sc; g.y -= uBead*(L == 0 ? .5 : .2);                                  // at speed the beads creep up the glass
              vec2 id = floor(g), f = fract(g) - .5; float hh = h21(id + float(L)*17.);
              vec2 o = (vec2(h21(id + 3.1), h21(id + 7.7)) - .5)*.5;
              float has = step(hh, wetK*(L == 0 ? .38 : .5))*step(.001, wetK); float rad = .12 + .3*hh;
              float dd = length((f - o)*vec2(1., .8));
              float m = smoothstep(rad, rad*.6, dd)*has;
              drops += m*(.35 + .65*smoothstep(-rad, rad, (f - o).y));                          // dark top, bright foot: a tiny lens
              glint += smoothstep(rad*.45, 0., length(f - o + vec2(.0, -rad*.45)))*has;
            }
            float film = uDrops*(1. - arc)*.25 + uDrops*arc*smoothstep(0., .25, since)*smoothstep(.5, .25, since)*.5;   // the smear a blade leaves
            // the dash top reflected low in the screen, the sky high up
            float y = clamp(p.y/${GLEN.toFixed(3)}, 0., 1.);
            vec3 refl = uSky*(.035 + .05*y*y) + vec3(.012,.012,.014)*smoothstep(.5, 0., y);
            float gy = (y - uGlareY)*2.2; float gl = exp(-gy*gy);
            vec3 glare = uGlare*(dust*.05 + specks*.25 + star*.5 + .012)*(.35 + gl) ;
            vec3 col = refl + glare + uSky*dust*.035;
            col += (uSky*.1 + uGlare*gl*.12)*drops + (uSky*.45 + uGlare*(.25 + gl)*.7 + .03)*glint*.4 + (uSky*.2 + uGlare*.06)*film*.2;
            float alpha = .03 + dust*.05 + specks*.3 + star*.25 + drops*.3 + film*.12;
            gl_FragColor = vec4(col, clamp(alpha, 0., .9));
          }`,
      }),
    );
    glass.userData.noAO = true;
    glass.userData.dyn = true;
    glass.renderOrder = 5;
    car.add(glass);
    car.userData.glass = glass;
    // the permit stuck inside the bottom corner
    const pm = add(cellPlane(0.075, 0.056, PROP.permit, 1024), propMat);
    pm.position.copy(gpt(0.83, 0.12, -0.004));
    pm.lookAt(pm.position.clone().sub(NOUT));
    pm.rotateZ(0.05);
    pm.castShadow = false;
  }

  // ---------- wipers: arm and blade on each pivot, parked low to the right
  const wipers = WIPERS.map((W) => {
    const piv = new THREE.Group();
    piv.position.set(W.x, GB.y, GB.z).addScaledVector(NOUT, 0.016);
    const mx = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), EV, new THREE.Vector3(0, -EV.z, EV.y));
    piv.quaternion.setFromRotationMatrix(mx);
    piv.userData.dyn = true;
    const arm = new THREE.Group();
    piv.add(arm);
    const a = new THREE.Mesh(mt(new THREE.BoxGeometry(W.len - 0.06, 0.012, 0.006), 0x9a9ea2).translate((W.len - 0.06) / 2, 0, -0.012), matte);
    const b = new THREE.Mesh(mt(new THREE.BoxGeometry(W.len - 0.08, 0.016, 0.01), RUBBER).translate(0.09 + (W.len - 0.08) / 2, 0, -0.004), matte);
    const cap = new THREE.Mesh(mt(new THREE.CylinderGeometry(0.014, 0.016, 0.02, 8).rotateX(Math.PI / 2), 0x9a9ea2), matte);
    arm.add(a, b, cap);
    car.add(piv);
    return arm;
  });

  // ---------- dashboard
  const HUB = new THREE.Vector3(-0.39, 0.895, -0.2);
  {
    // padded top: from under the glass back to a rolled brow
    const prof = [
      [-1.02, 0.975],
      [-0.9, 0.99],
      [-0.72, 1.0],
      [-0.6, 1.004],
      [-0.54, 0.998],
      [-0.508, 0.975],
      [-0.498, 0.94],
    ];
    const rows = prof.map(([z, y]) => {
      const row = [];
      for (let j = 0; j <= 16; j++) {
        const x = -0.86 + (j / 16) * 1.72;
        row.push([x, y - 0.012 * Math.pow(Math.abs(x) / 0.86, 3), z + 0.02 * Math.pow(Math.abs(x) / 0.86, 2)]);
      }
      return row;
    });
    const top = add(mt(loft(rows), VINYL), matte);
    top.name = 'dashTop';
    // fascia, planar mapped
    const fr = [
      [-0.498, 0.94],
      [-0.488, 0.905],
      [-0.476, 0.85],
      [-0.472, 0.792],
      [-0.482, 0.73],
      [-0.5, 0.67],
    ].map(([z, y]) => {
      const row = [];
      for (let j = 0; j <= 12; j++) {
        const x = -0.84 + (j / 12) * 1.68;
        row.push([x, y, z + 0.012 * Math.pow(Math.abs(x) / 0.84, 2)]);
      }
      return row;
    });
    const fg = loft(fr),
      fp = fg.attributes.position,
      fuv = fg.attributes.uv;
    for (let i = 0; i < fp.count; i++) fuv.setXY(i, (fp.getX(i) + 0.84) / 1.68, (fp.getY(i) - 0.67) / 0.27);
    add(fg, dashMat);
    // a chrome bead proud of the band, top and bottom, and the padded lip casting onto it
    [0.906, 0.79].forEach((y) => add(new THREE.BoxGeometry(1.66, 0.005, 0.006), chrome, 0, y, y > 0.85 ? -0.483 : -0.468));
    // clock in its recess, three pull knobs, the photo taped to the lower panel, two louvred vents under the dash top
    const ck = add(cellPlane(0.05, 0.05, GLOW.clock, 512), glowMat, 0.27, 0.848, -0.47);
    ck.castShadow = false;
    ck.userData.noAO = true;
    add(new THREE.TorusGeometry(0.027, 0.004, 6, 20), chrome, 0.27, 0.848, -0.469);
    [-0.74, -0.66, -0.25].forEach((x) => {
      add(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 6).rotateX(Math.PI / 2), chrome, x, 0.84, -0.46);
      add(mt(new THREE.CylinderGeometry(0.012, 0.01, 0.012, 12).rotateX(Math.PI / 2), 0xe2d9c2), matte, x, 0.84, -0.442);
    });
    const ph = add(cellPlane(0.072, 0.086, PROP.photo, 1024), propMat, 0.52, 0.735, -0.476);
    ph.rotation.set(-0.12, 0, 0.07);
    ph.castShadow = false;
    [-0.6, 0.62].forEach((x) => {
      const v = add(cellPlane(0.13, 0.05, PROP.air, 1024), propMat, x, 0.745, -0.474);
      v.rotation.x = -0.14;
      v.castShadow = false;
    });
    // knee roll underneath
    const kr = [
      [-0.5, 0.67],
      [-0.468, 0.655],
      [-0.455, 0.625],
      [-0.475, 0.598],
      [-0.56, 0.58],
    ].map(([z, y]) => [
      [-0.84, y, z],
      [0.84, y, z],
    ]);
    add(mt(loft(kr), VINYL), matte);
    // instrument hood over the wheel and the lit panel in it
    const hood = [];
    for (let i = 0; i <= 4; i++) {
      const z = -0.74 + (i / 4) * 0.26,
        row = [];
      for (let j = 0; j <= 10; j++) {
        const a = (j / 10) * Math.PI,
          hgt = 0.085 * Math.sin((i / 4) * Math.PI * 0.5 + 0.35);
        row.push([HUB.x - Math.cos(a) * 0.25, 0.99 + Math.pow(Math.sin(a), 0.35) * hgt, z]);
      }
      hood.push(row);
    }
    add(mt(loft(hood), VINYL), matte);
    const gauges = add(cellPlane(0.42, 0.095, GLOW.gauges, 512), glowMat, HUB.x, 1.0, -0.49);
    gauges.rotation.x = -0.12;
    gauges.castShadow = false;
    gauges.userData.noAO = true;
    gauges.name = 'gauges';
    // speaker grille let into the top, the radio's chrome bezel, knobs and five worn push buttons
    const sp = add(cellPlane(0.26, 0.14, PROP.grille, 1024), propMat, 0.02, 1.006, -0.72);
    sp.rotation.x = -Math.PI / 2;
    sp.castShadow = false;
    const bezel = (w, h, x, y, z, t = 0.008) => {
      add(new THREE.BoxGeometry(w, t, 0.012), chrome, x, y + h / 2, z);
      add(new THREE.BoxGeometry(w, t, 0.012), chrome, x, y - h / 2, z);
      add(new THREE.BoxGeometry(t, h, 0.012), chrome, x - w / 2, y, z);
      add(new THREE.BoxGeometry(t, h, 0.012), chrome, x + w / 2, y, z);
    };
    bezel(0.285, 0.112, 0, 0.848, -0.474);
    [-0.118, 0.118].forEach((x) => {
      add(new THREE.CylinderGeometry(0.017, 0.019, 0.026, 14).rotateX(Math.PI / 2), chrome, x, 0.822, -0.462);
      add(mt(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 12).rotateX(Math.PI / 2), 0x1a1b1e), matte, x, 0.822, -0.446);
    });
    for (let i = 0; i < 5; i++) add(mt(rbox(0.03, 0.02, 0.016, 0.004), i === 2 ? 0xbdb39a : 0xe2d9c2), matte, -0.072 + i * 0.036, 0.812, -0.466 + (i === 1 ? -0.004 : 0));
    // heater levers, ashtray pull, lighter, glovebox lock, two round vents
    [0, 1, 2].forEach((i) => add(new THREE.BoxGeometry(0.012, 0.012, 0.022), chrome, -0.1 + [0.03, 0.12, 0.07][i], 0.772 - i * 0.017, -0.468));
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.014, 10).rotateX(Math.PI / 2), chrome, 0.11, 0.7, -0.478);
    add(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 10).rotateX(Math.PI / 2), chrome, 0.595, 0.888, -0.478);
    // ignition with a bunch of keys (they swing, see update)
    add(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 10).rotateX(Math.PI / 2), chrome, -0.2, 0.8, -0.474);
  }
  // radio dial: the glowing glass, its needle, a stereo lamp
  const dial = add(cellPlane(0.25, 0.047, GLOW.dial, 512), new THREE.MeshBasicMaterial({ map: glowTex }), 0, 0.872, -0.474);
  dial.castShadow = false;
  dial.userData.noAO = true;
  dial.userData.dyn = true;
  const needle = add(new THREE.BoxGeometry(0.003, 0.043, 0.002), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.1) }), 0, 0.872, -0.471);
  needle.castShadow = false;
  needle.userData.dyn = needle.userData.noAO = true;
  const stereo = add(new THREE.CircleGeometry(0.005, 10), new THREE.MeshBasicMaterial({ color: 0xff2a1a }), 0.118, 0.862, -0.468);
  stereo.castShadow = false;
  stereo.userData.dyn = stereo.userData.noAO = true;
  const speedo = add(new THREE.BoxGeometry(0.004, 0.036, 0.002), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.5, 0.2) }), HUB.x, 1.006, -0.487);
  speedo.rotation.x = -0.12;
  speedo.castShadow = false;
  speedo.userData.dyn = speedo.userData.noAO = true;
  const dashLight = new THREE.PointLight(0xffc070, 0.2, 1.4, 2);
  dashLight.position.set(0.0, 0.8, -0.36);
  car.add(dashLight);

  // ---------- steering wheel: thin rim, three spokes, half a horn ring; it works against the bends
  const wheelTilt = new THREE.Group();
  wheelTilt.position.copy(HUB);
  wheelTilt.rotation.x = -0.46;
  wheelTilt.userData.dyn = true;
  const wheel = new THREE.Group();
  wheelTilt.add(wheel);
  car.add(wheelTilt);
  {
    const R = 0.195;
    wheel.add(cast(new THREE.Mesh(mt(new THREE.TorusGeometry(R, 0.0135, 10, 40), 0xe8dfc8), matte)));
    [-0.12, Math.PI + 0.12, -Math.PI / 2].forEach((a) => {
      const s = cast(new THREE.Mesh(new THREE.BoxGeometry(R - 0.03, 0.02, 0.008).translate((R - 0.03) / 2 + 0.03, 0, 0), chrome));
      s.rotation.z = a;
      s.position.z = -0.012;
      wheel.add(s);
    });
    wheel.add(cast(new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.005, 6, 20, Math.PI).rotateZ(Math.PI), chrome)));
    wheel.add(cast(new THREE.Mesh(mt(new THREE.CylinderGeometry(0.045, 0.05, 0.04, 16).rotateX(Math.PI / 2), 0xe8dfc8), matte)));
    wheel.add(cast(new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8).scale(1, 1, 0.4).translate(0, 0, 0.022), chrome)));
    // column, shroud and the indicator stalk (static)
    const col = add(mt(new THREE.CylinderGeometry(0.026, 0.03, 0.36, 10), 0x4f8f86), matte, HUB.x, 0.812, -0.365);
    col.rotation.x = Math.PI / 2 - 0.46;
    const stalk = add(new THREE.CylinderGeometry(0.004, 0.004, 0.13, 6).rotateZ(Math.PI / 2), chrome, HUB.x - 0.085, 0.86, -0.27);
    stalk.rotation.y = 0.2;
    add(mt(new THREE.SphereGeometry(0.009, 8, 6), 0x1a1b1e), matte, HUB.x - 0.15, 0.86, -0.257);
  }
  const keys = new THREE.Group();
  keys.position.set(-0.2, 0.8, -0.462);
  keys.userData.dyn = true;
  car.add(keys);
  {
    keys.add(new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.012, 0.004).translate(0, 0, 0.004), chrome));
    keys.add(new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.001, 4, 12).translate(0, -0.014, 0.006), chrome));
    const k2 = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.04, 0.002).translate(0.004, -0.044, 0.006), chrome);
    k2.rotation.z = 0.2;
    keys.add(k2);
    keys.add(new THREE.Mesh(mt(rbox(0.022, 0.034, 0.006, 0.003).translate(-0.006, -0.046, 0.008), 0xc8452c), matte)); // a red motel fob
  }

  // ---------- console between the seats: gear lever, coin tray, the coffee, tapes, the map
  const steam = new Puffs(4, { color: 0xd8dde6 });
  {
    add(mt(rbox(0.25, 0.3, 1.12, 0.03), 0xcfc3a8), matte, 0, 0.42, 0.02);
    add(mt(new THREE.BoxGeometry(0.2, 0.006, 1.0), 0x565c60), matte, 0, 0.572, 0.02);
    // gear lever: a boot, a bent chrome stick, a ball worn through to the white
    add(mt(new THREE.ConeGeometry(0.045, 0.07, 10), 0x121214), matte, 0, 0.6, -0.33);
    const st = add(new THREE.CylinderGeometry(0.006, 0.007, 0.2, 8), chrome, 0.004, 0.71, -0.318);
    st.rotation.x = 0.16;
    add(mt(new THREE.SphereGeometry(0.024, 14, 10), 0xe9e4d6), matte, 0.004, 0.812, -0.302);
    // coin tray: change for the tolls, a lighter, a ticket stub
    add(mt(new THREE.BoxGeometry(0.15, 0.004, 0.1), 0x0c0c0e), matte, 0, 0.576, -0.44);
    for (let i = 0; i < 7; i++) {
      const c = add(new THREE.CylinderGeometry(0.009 + 0.003 * rnd(), 0.009, 0.002, 12), chrome, -0.05 + rnd() * 0.1, 0.58 + i * 0.0006, -0.47 + rnd() * 0.06);
      c.rotation.x = (rnd() - 0.5) * 0.2;
    }
    add(mt(rbox(0.014, 0.012, 0.05, 0.004), 0xc8352c), matte, 0.05, 0.584, -0.42).rotation.y = 0.5;
    // the coffee: a paper cup in a wire ring, lid on, a name on the sleeve
    const cx = -0.045,
      cz = -0.14;
    add(cellFlat(new THREE.CylinderGeometry(0.039, 0.031, 0.11, 18, 1, true), PROP.plain, 1024), propMat, cx, 0.632, cz);
    const sl = new THREE.CylinderGeometry(0.0385, 0.0345, 0.05, 18, 1, true),
      suv = sl.attributes.uv;
    for (let i = 0; i < suv.count; i++) suv.setXY(i, (PROP.sleeve[0] + suv.getX(i) * PROP.sleeve[2]) / 1024, 1 - (PROP.sleeve[1] + (1 - suv.getY(i)) * PROP.sleeve[3]) / 1024);
    add(sl, propMat, cx, 0.636, cz).rotation.y = 2.2;
    add(mt(new THREE.CylinderGeometry(0.041, 0.041, 0.01, 18), 0x18181a), matte, cx, 0.692, cz);
    add(mt(new THREE.CylinderGeometry(0.03, 0.036, 0.008, 18), 0x18181a), matte, cx, 0.7, cz);
    add(new THREE.TorusGeometry(0.041, 0.003, 5, 18).rotateX(Math.PI / 2), chrome, cx, 0.6, cz);
    steam.mesh.position.set(0, 0, 0);
    car.add(steam.mesh);
    steam.origin = new THREE.Vector3(cx + 0.012, 0.706, cz);
    // tapes: one in its case, two loose, a pencil for winding them
    const tapeG = (c) => {
      const g = new THREE.BoxGeometry(0.1, 0.012, 0.064),
        uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const top = i >= 8 && i < 12;
        uv.setXY(i, (top ? c[0] + uv.getX(i) * c[2] : PROP.tapeA[0] + 4) / 1024, 1 - (top ? c[1] + (1 - uv.getY(i)) * c[3] : PROP.tapeA[1] + 2) / 1024);
      }
      return g;
    };
    add(tapeG(PROP.tapeA), propMat, 0.02, 0.584, 0.3).rotation.y = 0.3;
    add(tapeG(PROP.tapeB), propMat, -0.03, 0.596, 0.33).rotation.y = -0.5;
    add(tapeG(PROP.tapeB), propMat, 0.04, 0.584, 0.44).rotation.y = 1.3;
    const pen = add(mt(new THREE.CylinderGeometry(0.0035, 0.0035, 0.15, 6).rotateZ(Math.PI / 2), 0xd8b23c), matte, -0.03, 0.582, 0.22);
    pen.rotation.y = 0.8;
    // the road map: three panels open across the console, the rest still folded, one corner lifting in the wind
    const mrows = [];
    for (let i = 0; i <= 8; i++) {
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const u = j / 10,
          v = i / 8,
          x = 0.0 + u * 0.4,
          z = -0.02 + v * 0.3;
        const fold = 0.012 * Math.abs(((u * 4) % 2) - 1) + 0.006 * Math.abs(((v * 2) % 2) - 1);
        const drape = -Math.pow(Math.max(x - 0.125, 0), 1.5) * 0.9; // over the edge of the console onto the seat
        row.push([x, 0.578 + fold + Math.max(drape, -0.026) + 0.004 * n2(u * 5, v * 5), z]);
      }
      mrows.push(row);
    }
    const mg = loft(mrows),
      muv = mg.attributes.uv;
    for (let i = 0; i < muv.count; i++) {
      const j = i % 11,
        k = (i / 11) | 0;
      muv.setXY(i, (PROP.map[0] + (j / 10) * PROP.map[2]) / 1024, 1 - (PROP.map[1] + (k / 8) * PROP.map[3]) / 1024);
    }
    const map = add(mg, propMat, -0.06, 0.0, -0.06);
    map.rotation.y = 0.16;
    map.name = 'map';
  }

  // ---------- seats: tuck-and-roll buckets; a denim jacket thrown over the passenger's
  [-1, 1].forEach((s) => {
    const cx = s * 0.44;
    // cushion
    const crow = [];
    for (let i = 0; i <= 6; i++) {
      const k = i / 6,
        y = 0.36 + 0.185 * Math.sin(k * Math.PI * 0.5),
        grow = 1 - 0.22 * Math.pow(k, 4);
      crow.push(ring(cx, y, 0.1, 0.52 * grow, 0.58 * grow, 0.07, 24));
    }
    crow.push(ring(cx, 0.548, 0.1, 0.2, 0.24, 0.07, 24));
    add(loft(crow, { closed: true, uvScale: [14, 14] }), seatMat);
    // back: leans, thins and rounds over at the top
    const brow = [];
    for (let i = 0; i <= 9; i++) {
      const k = i / 9,
        y = 0.5 + 0.5 * k,
        zc = 0.4 + 0.2 * k,
        round = k > 0.86 ? Math.sqrt(Math.max(0.02, 1 - Math.pow((k - 0.86) / 0.14, 2))) : 1;
      brow.push(ring(cx, y + (k > 0.86 ? 0.02 * (1 - round) : 0), zc, (0.52 - 0.04 * k) * (0.45 + 0.55 * round), lerp(0.15, 0.1, k) * round, 0.05, 24));
    }
    add(loft(brow, { closed: true, uvScale: [14, 14] }), seatMat);
    // chrome hinge covers and the adjuster
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12).rotateZ(Math.PI / 2), chrome, cx - s * 0.265, 0.5, 0.39);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12).rotateZ(Math.PI / 2), chrome, cx + s * 0.265, 0.5, 0.39);
  });
  // ---------- doors: painted caps with a chrome strip, trimmed panels, winders
  [-1, 1].forEach((s) => {
    const rows = [];
    for (let i = 0; i <= 10; i++) {
      const z = -0.99 + (i / 10) * 2.7;
      rows.push([
        [s * 0.8, 0.86, z],
        [s * 0.805, 0.925, z],
        [s * 0.83, 0.945, z],
        [s * 0.9, 0.945, z],
        [s * 0.935, 0.92, z],
        [s * 0.94, 0.8, z],
      ]);
    }
    add(loft(rows), paintPlain);
    add(new THREE.BoxGeometry(0.014, 0.006, 2.7), chrome, s * 0.915, 0.948, 0.36);
    add(mt(new THREE.BoxGeometry(0.02, 0.56, 2.6), 0xcfc3a8), matte, s * 0.8, 0.58, 0.32);
    add(new THREE.BoxGeometry(0.008, 0.02, 2.5), chrome, s * 0.788, 0.74, 0.32);
    add(mt(rbox(0.07, 0.05, 0.5, 0.02), 0x1f6f78), matte, s * 0.765, 0.66, 0.1);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.014, 10).rotateZ(Math.PI / 2), chrome, s * 0.785, 0.62, -0.25);
    add(new THREE.BoxGeometry(0.01, 0.012, 0.07), chrome, s * 0.776, 0.6, -0.22);
    add(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 6), chrome, s * 0.87, 0.96, 0.62); // lock pin
  });
  // door mirror on the driver's side
  {
    add(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 6), chrome, -0.9, 0.98, -0.72);
    add(new THREE.SphereGeometry(0.05, 14, 10).scale(1, 0.85, 0.45), chrome, -0.9, 1.04, -0.72);
  }
  // floor and the tunnel under the console
  add(mt(new THREE.BoxGeometry(1.62, 0.04, 2.6), 0x0b0b0c), matte, 0, 0.3, 0.3);
  add(mt(new THREE.BoxGeometry(1.62, 0.7, 0.04), 0x0b0b0c), matte, 0, 0.6, -0.62); // bulkhead under the dash

  // ---------- on the dash top: sunglasses, toll tickets under the glass, a paperback, a nodding dog
  {
    // sunglasses, folded
    [-1, 1].forEach((s) => add(mt(new THREE.CylinderGeometry(0.024, 0.024, 0.003, 14).rotateX(Math.PI / 2 - 0.5), 0x0c0d10), matte, 0.36 + s * 0.028, 1.022, -0.63));
    add(new THREE.BoxGeometry(0.11, 0.004, 0.004), chrome, 0.36, 1.036, -0.622);
    add(mt(new THREE.BoxGeometry(0.11, 0.004, 0.006), 0x0c0d10), matte, 0.36, 1.008, -0.6);
    // tickets fanned in the corner of the screen, a paperback face down
    for (let i = 0; i < 3; i++) {
      const tk = add(cellPlane(0.075, 0.038, PROP.ticket, 1024), propMat, 0.56 + i * 0.03, 1.004 + i * 0.002, -0.86 + i * 0.015);
      tk.rotation.set(-Math.PI / 2 + 0.12, 0, 0.3 - i * 0.35, 'YXZ');
      tk.castShadow = false;
    }
    const bk = add(cellPlane(0.11, 0.17, PROP.book, 1024), propMat, 0.63, 1.018, -0.68);
    bk.rotation.set(-Math.PI / 2, 0, 0.4);
    add(mt(new THREE.BoxGeometry(0.11, 0.016, 0.17), 0xe8e0c8), matte, 0.63, 1.008, -0.68).rotation.y = 0.4;
    // a newspaper folded on the passenger side of the top
    const np = add(cellPlane(0.2, 0.2, PROP.news, 1024), propMat, -0.02, 1.012, -0.86);
    np.rotation.set(-Math.PI / 2 + 0.03, 0, -0.2);
    np.castShadow = false;
  }
  // the nodding dog (body fixed, head on a spring)
  const dog = new THREE.Group();
  dog.position.set(0.2, 1.004, -0.64);
  dog.rotation.y = 0.5;
  car.add(dog);
  const dogHead = new THREE.Group();
  dogHead.position.set(0, 0.052, 0.03);
  dogHead.userData.dyn = true;
  dog.add(dogHead);
  {
    const TAN = 0xb88a54,
      DARK = 0x5a3c22;
    const b = (g, c, x, y, z, parent = dog) => {
      const m = cast(new THREE.Mesh(mt(g, c), matte));
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    b(new THREE.SphereGeometry(0.03, 12, 8).scale(1, 0.85, 1.5), TAN, 0, 0.03, -0.005);
    [-1, 1].forEach((s) => {
      b(new THREE.CylinderGeometry(0.008, 0.009, 0.03, 6), TAN, s * 0.017, 0.012, 0.025);
      b(new THREE.CylinderGeometry(0.008, 0.009, 0.03, 6), TAN, s * 0.017, 0.012, -0.03);
      b(new THREE.SphereGeometry(0.012, 8, 6).scale(0.5, 1.4, 1), DARK, s * 0.024, 0.006, 0.0, dogHead); // ears
      b(new THREE.SphereGeometry(0.0035, 6, 4), 0x0a0a0a, s * 0.01, 0.01, 0.024, dogHead); // eyes
    });
    b(new THREE.CylinderGeometry(0.003, 0.007, 0.03, 5), TAN, 0, 0.045, -0.045).rotation.x = -0.9; // tail
    b(new THREE.SphereGeometry(0.025, 12, 8), TAN, 0, 0, 0, dogHead);
    b(new THREE.SphereGeometry(0.013, 8, 6).scale(1, 0.8, 1.3), 0xd8b88a, 0, -0.006, 0.022, dogHead);
    b(new THREE.SphereGeometry(0.005, 6, 4), 0x0a0a0a, 0, -0.002, 0.038, dogHead);
    b(new THREE.TorusGeometry(0.019, 0.003, 4, 12).rotateX(Math.PI / 2), 0xc8352c, 0, 0.05, 0.022); // collar
  }

  // ---------- rear-view mirror, and what hangs from it
  const mirrorY = 1.338,
    mirrorZ = -0.4;
  {
    const top = gpt(0, 1.0);
    const st = new THREE.CatmullRomCurve3([new THREE.Vector3(0, top.y - 0.012, top.z + 0.01), new THREE.Vector3(0, mirrorY + 0.035, mirrorZ - 0.025), new THREE.Vector3(0, mirrorY + 0.01, mirrorZ - 0.012)]);
    add(new THREE.TubeGeometry(st, 6, 0.007, 6), chrome);
    const house = add(rbox(0.215, 0.06, 0.022, 0.012).translate(0, 0, -0.012), chrome, 0, mirrorY, mirrorZ);
    house.rotation.set(0.1, 0.16, 0, 'YXZ');
    const face = add(cellPlane(0.2, 0.048, GLOW.mirror, 512), glowMat, 0, mirrorY, mirrorZ);
    face.rotation.set(0.1, 0.16, 0, 'YXZ');
    face.translateZ(0.0015);
    face.castShadow = false;
    face.userData.noAO = true;
  }
  // dice: two plush cubes on a doubled cord, each with its own length
  const hang = new THREE.Group();
  hang.position.set(0.012, mirrorY + 0.03, mirrorZ - 0.022);
  car.add(hang);
  const mkPend = (len, colr) => {
    const p = new THREE.Group();
    p.userData.dyn = true;
    hang.add(p);
    const s = new THREE.Mesh(mt(new THREE.CylinderGeometry(0.0012, 0.0012, len, 4).translate(0, -len / 2, 0), colr), matte);
    p.add(s);
    return p;
  };
  const diceG = (seed) => {
    const g = rbox(0.052, 0.052, 0.052, 0.01, 3),
      uv = g.attributes.uv,
      p = g.attributes.position,
      n = g.attributes.normal;
    // RoundedBoxGeometry keeps BoxGeometry's uv layout: find each vertex's face from its normal
    for (let i = 0; i < uv.count; i++) {
      const nx = n.getX(i),
        ny = n.getY(i),
        nz = n.getZ(i),
        ax = Math.abs(nx),
        ay = Math.abs(ny),
        az = Math.abs(nz);
      let f, a, b;
      if (ax >= ay && ax >= az) ((f = nx > 0 ? 0 : 5), (a = p.getZ(i)), (b = p.getY(i)));
      else if (ay >= az) ((f = ny > 0 ? 1 : 4), (a = p.getX(i)), (b = p.getZ(i)));
      else ((f = nz > 0 ? 2 : 3), (a = p.getX(i)), (b = p.getY(i)));
      f = (f + seed) % 6;
      uv.setXY(i, (PROP.dice[0] + (f + 0.5 + (a / 0.052) * 0.94) * 64) / 1024, 1 - (PROP.dice[1] + (0.5 - (b / 0.052) * 0.94) * 64) / 1024);
    }
    return g;
  };
  const pendA = mkPend(0.115, 0xe8e0d0),
    pendB = mkPend(0.165, 0xe8e0d0),
    pendF = mkPend(0.09, 0x2a2a2a);
  const dieA = cast(new THREE.Mesh(diceG(0), propMat)),
    dieB = cast(new THREE.Mesh(diceG(3), propMat));
  dieA.position.set(0, -0.115 - 0.024, 0);
  dieA.rotation.set(0.3, 0.6, 0.2);
  dieB.position.set(0, -0.165 - 0.024, 0);
  dieB.rotation.set(-0.2, 0.2, 0.4);
  pendA.add(dieA);
  pendB.add(dieB);
  pendA.position.x = -0.022;
  pendB.position.x = 0.03;
  pendF.position.set(-0.075, -0.012, 0.008);
  const fresh = new THREE.Mesh(cellPlane(0.062, 0.1, PROP.fresh, 1024), propMat);
  fresh.position.set(0, -0.09 - 0.046, 0);
  cast(fresh, true, false);
  pendF.add(fresh);

  // ---------- update
  const gl = new THREE.Color(),
    SOD = new THREE.Color(1.0, 0.56, 0.22),
    TUN = new THREE.Color(1.0, 0.66, 0.34);
  const BEAD_WRAP = 4000;
  const beadPh = phase();
  function update(t, dt, env, K) {
    const { energy, pulse, rain, inside, bx } = K;
    const beat = Math.pow(Math.abs(Math.sin(t * Math.PI * 1.9)), 6) * energy; // a bounce on every beat while music plays
    // how hard the nearest lamp is on us right now (0..1) and where it is
    const near = K.la.wgt * Math.exp(-Math.pow((K.la.z + 6) / 12, 2)) + K.lb.wgt * Math.exp(-Math.pow((K.lb.z + 6) / 12, 2));
    const lz = K.la.wgt > K.lb.wgt ? K.la.z : K.lb.z;
    scene.environmentIntensity = 0.3 + 0.35 * K.dusk + 0.9 * near;

    // glass
    gl.copy(inside > 0.5 ? TUN : SOD).multiplyScalar((0.5 + 2.2 * near) * (0.5 + 0.5 * K.lampK + inside));
    glassU.uGlare.value.copy(gl);
    glassU.uGlareY.value = clamp(0.2 + (lz + 30) / 34, -0.3, 1.4);
    glassU.uSky.value.copy(U.uMid.value).lerp(U.uHor.value, 0.3).multiplyScalar(1.4).addScalar(0.02);
    glassU.uDrops.value = Math.max(rain, K.wet * 0.5);
    // The creep runs at the rain's strength, so it is integrated (phase.js): uTime × rain would sweep every
    // bead across the glass at uTime / 12 cells a second each time the rain fades in or out. It is wrapped
    // only while no bead shows (a whole-cell jump re-deals them), or as a backstop.
    beadPh.step(t, dt, rain);
    if ((glassU.uDrops.value < 0.001 && beadPh.value > 10) || beadPh.value > BEAD_WRAP) beadPh.value %= 10;
    glassU.uBead.value = beadPh.value;
    const amp = smooth(0.06, 0.22, rain);
    const tau = t % WIPE_T;
    glassU.uWipe.value.set(tau, amp, 0, 0);
    const k = tau < WIPE_UP ? tau / WIPE_UP : tau < WIPE_UP + WIPE_DN ? 1 - (tau - WIPE_UP) / WIPE_DN : 0;
    wipers.forEach((w) => (w.rotation.z = PHI0 + (PHI1 - PHI0) * k * amp));

    // steering: a quarter turn into the bends, small corrections all the time
    wheel.rotation.z = -bx * 900 + 0.02 * Math.sin(t * 0.9) + 0.012 * Math.sin(t * 2.3 + 1);
    keys.rotation.z = 0.25 * Math.sin(t * 2.9) * (0.3 + 0.7 * energy) - bx * 500;
    keys.rotation.x = 0.06 * Math.sin(t * 3.7);

    // things on strings: they lean out of the bends, sway on their own periods, and hop on the beat
    const side = -bx * 620;
    const sw = (p, len, ph, k2) => {
      const wn = Math.sqrt(9.81 / len) * 0.5;
      p.rotation.z = side * k2 + (0.05 + 0.05 * energy) * Math.sin(t * wn + ph) + 0.02 * Math.sin(t * wn * 2.3 + ph * 2) + 0.3 * pulse * Math.sin(t * 7 + ph);
      p.rotation.x = (0.035 + 0.04 * energy) * Math.sin(t * wn * 0.83 + ph * 1.7) + 0.05 * beat;
      p.position.y = (p === pendF ? -0.012 : 0) + 0.006 * beat;
    };
    sw(pendA, 0.14, 0.3, 1);
    sw(pendB, 0.19, 2.1, 0.9);
    sw(pendF, 0.14, 4.0, 1.2);
    dieA.rotation.y = 0.6 + 0.5 * Math.sin(t * 0.7) + beat * 0.4;
    dieB.rotation.y = 0.2 + 0.6 * Math.sin(t * 0.53 + 1) - beat * 0.3;
    fresh.rotation.y = 0.5 * Math.sin(t * 0.9 + 2) + 1.2 * Math.sin(t * 0.31);

    // the nodding dog
    dogHead.rotation.x = 0.1 * Math.sin(t * 3.1) * (0.4 + 0.6 * energy) + 0.22 * beat + 0.3 * pulse * Math.sin(t * 9);
    dogHead.rotation.z = 0.05 * Math.sin(t * 2.3 + 1) - bx * 300;

    // radio: needle parked on the station, breathing with the music; on a handover it sweeps the band and back
    const sweep = pulse > 0 ? Math.sin(pulse * Math.PI) : 0;
    needle.position.x = 0.031 + 0.0012 * Math.sin(t * 1.3) + 0.004 * beat - 0.11 * sweep * Math.sin(pulse * 9);
    const dialGain = 1.1 + 0.22 * energy + 0.16 * beat + 0.9 * pulse;
    dial.material.color.setRGB(dialGain, dialGain * 0.92, dialGain * 0.8);
    glowMat.color.setScalar(0.85 + 0.1 * energy);
    stereo.material.color.setRGB(3.2, 0.3, 0.12).multiplyScalar(0.06 + 0.94 * smooth(0.2, 0.7, energy) * (0.75 + 0.25 * beat));
    dashLight.intensity = (0.05 + 0.02 * energy + 0.02 * beat + 0.12 * pulse) * (1 + 0.6 * K.night);
    speedo.position.x = HUB.x - 0.128 + 0.262 * (0.52 + 0.012 * Math.sin(t * 0.21) + 0.004 * Math.sin(t * 1.7));

    // steam off the coffee, bent back by the slipstream
    for (let i = 0; i < 4; i++) {
      const a = (t * 0.22 + i / 4) % 1;
      steam.set(i, steam.origin.x + 0.012 * Math.sin(a * 5 + i * 2) + a * 0.01, steam.origin.y + a * 0.13, steam.origin.z + a * a * 0.09, 0.03 + a * 0.07, 0.3 * Math.sin(a * Math.PI) * (1 - a * 0.5));
    }
  }
  // nothing that moves may cast into the static shadow map
  car.traverse((o) => {
    for (let q = o; q && q !== car; q = q.parent)
      if (q.userData.dyn) {
        o.castShadow = false;
        break;
      }
  });
  return { update, car, glassU, glass: car.userData.glass };
}
