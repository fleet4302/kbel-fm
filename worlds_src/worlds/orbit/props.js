// Orbit: the things that make the cupola somebody's place. A zinnia in a grow bag under its pink lamp,
// the little radio strapped to the sill, photos and a child's drawing taped round the glass, a string of
// warm lights, headphones on a shutter crank, and a mug, a blob of coffee and a pen adrift in the air.
import * as THREE from 'three';
import { makeRnd, tex, rbox, Boxes, tint, mergeStatic, lerp, clamp } from '../../kit.js';
import { RAD } from './planet.js';
import { G } from './cupola.js';

// ---- atlas cells (pixels in a 1024 canvas): x, y, w, h
const CELL = {
  dog: [0, 0, 200, 250],
  beach: [204, 0, 200, 250],
  lake: [408, 0, 200, 250],
  rocket: [612, 0, 210, 250],
  patch: [828, 0, 180, 180],
  note: [828, 190, 170, 170],
  grille: [0, 260, 230, 220],
  label1: [240, 260, 420, 60],
  label2: [240, 330, 420, 60],
  label3: [240, 400, 300, 60],
  check: [680, 380, 300, 400],
  postcard: [0, 500, 330, 220],
  dial: [0, 740, 400, 120],
  tablet: [0, 880, 220, 140],
};

function drawAtlas(g) {
  const r = makeRnd(88);
  const polaroid = ([x, y, w, h], paint, tape) => {
    g.save();
    g.translate(x, y);
    g.fillStyle = '#f1eee6';
    g.fillRect(6, 22, w - 12, h - 26);
    g.save();
    g.beginPath();
    g.rect(18, 34, w - 36, h - 84);
    g.clip();
    g.translate(18, 34);
    paint(w - 36, h - 84);
    g.restore();
    g.fillStyle = tape;
    g.globalAlpha = 0.86;
    g.save();
    g.translate(w / 2, 20);
    g.rotate((r() - 0.5) * 0.3);
    g.fillRect(-34, -14, 68, 28);
    g.restore();
    g.globalAlpha = 1;
    g.restore();
  };
  polaroid(
    CELL.dog,
    (w, h) => {
      g.fillStyle = '#9fb68a';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#7d9a6c';
      g.fillRect(0, h * 0.62, w, h);
      g.fillStyle = '#c98f4e'; // a happy dog
      g.beginPath();
      g.ellipse(w / 2, h * 0.52, 42, 46, 0, 0, 7);
      g.fill();
      g.fillStyle = '#8a5a2b';
      g.beginPath();
      g.ellipse(w / 2 - 44, h * 0.42, 15, 34, 0.35, 0, 7);
      g.ellipse(w / 2 + 44, h * 0.42, 15, 34, -0.35, 0, 7);
      g.fill();
      g.fillStyle = '#f0dcc0';
      g.beginPath();
      g.ellipse(w / 2, h * 0.62, 22, 18, 0, 0, 7);
      g.fill();
      g.fillStyle = '#231a14';
      g.beginPath();
      g.arc(w / 2 - 16, h * 0.46, 5, 0, 7);
      g.arc(w / 2 + 16, h * 0.46, 5, 0, 7);
      g.ellipse(w / 2, h * 0.57, 8, 6, 0, 0, 7);
      g.fill();
      g.fillStyle = '#d9667a';
      g.beginPath();
      g.ellipse(w / 2 + 3, h * 0.71, 7, 10, 0, 0, 7);
      g.fill();
    },
    '#e8d27a',
  );
  polaroid(
    CELL.beach,
    (w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#f6b46a');
      gr.addColorStop(0.55, '#e9705a');
      gr.addColorStop(0.56, '#3a5f86');
      gr.addColorStop(1, '#22344f');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffe9b8';
      g.beginPath();
      g.arc(w * 0.66, h * 0.5, 20, Math.PI, 0);
      g.fill();
      g.fillStyle = '#1b1a22'; // two people and a kid
      for (const [x, s] of [
        [0.3, 1],
        [0.42, 0.92],
        [0.36, 0.55],
      ]) {
        g.beginPath();
        g.arc(w * x, h * 0.78 - 46 * s, 8 * s, 0, 7);
        g.fill();
        g.fillRect(w * x - 7 * s, h * 0.78 - 38 * s, 14 * s, 40 * s);
      }
      g.fillRect(0, h * 0.78, w, h);
    },
    '#8fb7d9',
  );
  polaroid(
    CELL.lake,
    (w, h) => {
      g.fillStyle = '#a9cfe6';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#6f8fa6';
      g.beginPath();
      g.moveTo(0, h * 0.6);
      g.lineTo(w * 0.3, h * 0.18);
      g.lineTo(w * 0.52, h * 0.5);
      g.lineTo(w * 0.72, h * 0.26);
      g.lineTo(w, h * 0.6);
      g.fill();
      g.fillStyle = '#f2f5f7';
      g.beginPath();
      g.moveTo(w * 0.3, h * 0.18);
      g.lineTo(w * 0.22, h * 0.3);
      g.lineTo(w * 0.38, h * 0.3);
      g.fill();
      g.fillStyle = '#3f7fa0';
      g.fillRect(0, h * 0.6, w, h);
      g.fillStyle = '#2f5a3a';
      for (let i = 0; i < 9; i++) {
        const x = r() * w;
        g.beginPath();
        g.moveTo(x, h * 0.62);
        g.lineTo(x - 7, h * 0.62);
        g.lineTo(x - 3.5, h * 0.62 - 22 - r() * 14);
        g.fill();
      }
      g.fillStyle = '#b5432e';
      g.fillRect(w * 0.62, h * 0.55, 22, 13);
    },
    '#e8d27a',
  );
  {
    // a child's drawing on lined paper
    const [x, y, w, h] = CELL.rocket;
    g.save();
    g.translate(x, y);
    g.fillStyle = '#f7f4ea';
    g.fillRect(8, 14, w - 16, h - 20);
    g.strokeStyle = 'rgba(120,160,210,.35)';
    g.lineWidth = 1;
    for (let yy = 40; yy < h - 10; yy += 18) {
      g.beginPath();
      g.moveTo(8, yy);
      g.lineTo(w - 8, yy);
      g.stroke();
    }
    g.lineCap = 'round';
    g.strokeStyle = '#d2452f';
    g.lineWidth = 5;
    g.beginPath(); // rocket
    g.moveTo(w / 2, 50);
    g.quadraticCurveTo(w / 2 + 34, 100, w / 2 + 22, 160);
    g.lineTo(w / 2 - 22, 160);
    g.quadraticCurveTo(w / 2 - 34, 100, w / 2, 50);
    g.stroke();
    g.strokeStyle = '#2d62c9';
    g.beginPath();
    g.arc(w / 2, 105, 12, 0, 7);
    g.stroke();
    g.strokeStyle = '#e99a1f';
    g.lineWidth = 6;
    for (const dx of [-12, 0, 12]) {
      g.beginPath();
      g.moveTo(w / 2 + dx, 166);
      g.lineTo(w / 2 + dx * 1.5, 196 + (dx ? 0 : 12));
      g.stroke();
    }
    g.strokeStyle = '#e9c21f';
    g.lineWidth = 3;
    for (const [sx, sy] of [
      [36, 60],
      [170, 84],
      [44, 190],
      [176, 180],
    ]) {
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.moveTo(sx - 8 * Math.cos(k * 0.785), sy - 8 * Math.sin(k * 0.785));
        g.lineTo(sx + 8 * Math.cos(k * 0.785), sy + 8 * Math.sin(k * 0.785));
        g.stroke();
      }
    }
    g.fillStyle = '#3b3f8a';
    g.font = 'bold 22px cursive, sans-serif';
    g.fillText('come home', 44, 232);
    g.fillStyle = 'rgba(232,150,170,.88)';
    g.fillRect(w / 2 - 30, 4, 60, 24);
    g.restore();
  }
  {
    const [x, y, w] = CELL.patch;
    const c = w / 2;
    g.save();
    g.translate(x, y);
    g.fillStyle = '#1b2a52';
    g.beginPath();
    g.arc(c, c, c - 4, 0, 7);
    g.fill();
    g.strokeStyle = '#d8b24a';
    g.lineWidth = 6;
    g.stroke();
    g.fillStyle = '#3f8fb0';
    g.beginPath();
    g.arc(c, c + 12, 42, 0, 7);
    g.fill();
    g.fillStyle = '#6fb26a';
    g.beginPath();
    g.ellipse(c - 10, c + 4, 18, 12, 0.5, 0, 7);
    g.fill();
    g.strokeStyle = '#f2efe6';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(c, c + 10, 66, 22, -0.45, 0, 7);
    g.stroke();
    g.fillStyle = '#f2efe6';
    g.font = 'bold 17px sans-serif';
    g.textAlign = 'center';
    g.fillText('KBEL ORBIT 7', c, 36); // an invented mission, not a real ISS expedition
    g.textAlign = 'left';
    g.restore();
  }
  {
    const [x, y, w, h] = CELL.note;
    g.fillStyle = '#f2d95c';
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(0,0,0,.07)';
    g.fillRect(x, y + h - 22, w, 22);
    g.fillStyle = '#2b2f5e';
    g.font = 'bold 26px cursive, sans-serif';
    g.fillText('water', x + 16, y + 48);
    g.fillText('Zinnia!', x + 16, y + 82);
    g.font = '21px cursive, sans-serif';
    g.fillText('call home', x + 16, y + 122);
    g.fillText('sat 19:00', x + 16, y + 148);
  }
  {
    const [x, y, w, h] = CELL.grille;
    g.fillStyle = '#23262b';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#0c0d0f';
    for (let yy = 10; yy < h - 6; yy += 9) for (let xx = 10 + ((yy / 9) % 2) * 4.5; xx < w - 6; xx += 9) g.fillRect(x + xx, y + yy, 4, 4);
  }
  const label = ([x, y, w, h], bg, fg, text, size = 30) => {
    g.fillStyle = bg;
    g.fillRect(x, y, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 3;
    g.strokeRect(x + 4, y + 4, w - 8, h - 8);
    g.fillStyle = fg;
    g.font = `bold ${size}px sans-serif`;
    g.fillText(text, x + 16, y + h * 0.68);
  };
  label(CELL.label1, '#e9e6de', '#23262b', 'SHUTTER 4 · CLOSE FOR BURN', 26);
  label(CELL.label2, '#d9a521', '#1a1a1a', 'DO NOT TOUCH THE GLASS', 28);
  label(CELL.label3, '#e9e6de', '#b3271e', 'KBEL FM · 94.1', 30);
  {
    const [x, y, w, h] = CELL.check;
    g.fillStyle = '#f4f1e8';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#31363f';
    g.font = 'bold 24px sans-serif';
    g.fillText('WINDOW OBS · REV 7', x + 18, y + 40);
    g.font = '19px sans-serif';
    ['shutters open', 'lens 400 · f/8', 'aurora pass 02:14', 'city lights log', 'moonrise 03:40', 'plant: 40 ml', 'radio check KBEL', 'sleep!'].forEach((s, i) => {
      g.strokeStyle = '#31363f';
      g.lineWidth = 2;
      g.strokeRect(x + 20, y + 62 + i * 40, 20, 20);
      if (i < 5) {
        g.strokeStyle = '#b3271e';
        g.beginPath();
        g.moveTo(x + 23, y + 72 + i * 40);
        g.lineTo(x + 29, y + 80 + i * 40);
        g.lineTo(x + 42, y + 60 + i * 40);
        g.stroke();
      }
      g.fillText(s, x + 54, y + 79 + i * 40);
    });
  }
  {
    // postcard of a lighthouse
    const [x, y, w, h] = CELL.postcard;
    g.save();
    g.translate(x, y);
    g.fillStyle = '#f3efe4';
    g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 10, 0, h - 10);
    gr.addColorStop(0, '#7fc0e6');
    gr.addColorStop(0.6, '#d6ecf2');
    gr.addColorStop(0.61, '#2f7fa3');
    gr.addColorStop(1, '#1f5f84');
    g.fillStyle = gr;
    g.fillRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#c9b58a';
    g.beginPath();
    g.moveTo(10, h - 10);
    g.lineTo(10, h * 0.62);
    g.quadraticCurveTo(w * 0.3, h * 0.5, w * 0.5, h * 0.72);
    g.lineTo(w * 0.6, h - 10);
    g.fill();
    g.fillStyle = '#f4f1ea';
    g.fillRect(w * 0.2, h * 0.2, 22, h * 0.38);
    g.fillStyle = '#c63a2c';
    g.fillRect(w * 0.2, h * 0.28, 22, 14);
    g.fillRect(w * 0.2, h * 0.44, 22, 14);
    g.fillRect(w * 0.2 - 3, h * 0.16, 28, 10);
    g.fillStyle = 'rgba(160,200,220,.9)';
    g.fillRect(w / 2 - 34, 0, 68, 20);
    g.restore();
  }
  {
    const [x, y, w, h] = CELL.dial;
    const gr = g.createLinearGradient(x, y, x, y + h);
    gr.addColorStop(0, '#ffca6e');
    gr.addColorStop(1, '#e88a2a');
    g.fillStyle = gr;
    g.fillRect(x, y, w, h);
    g.fillStyle = '#3a1c06';
    g.font = 'bold 24px sans-serif';
    ['88', '92', '96', '100', '104', '108'].forEach((s, i) => g.fillText(s, x + 18 + i * 64, y + 44));
    for (let i = 0; i < 41; i++) g.fillRect(x + 20 + i * 9, y + 62, 2, i % 5 ? 16 : 30);
    g.fillStyle = '#c21d12';
    g.fillRect(x + 20 + 9 * 15.2, y + 8, 4, h - 16);
  }
  {
    // tablet: the ground track
    const [x, y, w, h] = CELL.tablet;
    g.fillStyle = '#071425';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#1e4f6e';
    for (let i = 0; i < 14; i++) {
      g.beginPath();
      g.ellipse(x + r() * w, y + 14 + r() * (h - 28), 8 + r() * 26, 5 + r() * 14, r() * 3, 0, 7);
      g.fill();
    }
    g.strokeStyle = '#ffd36a';
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i <= 60; i++) {
      const px = x + (i / 60) * w,
        py = y + h / 2 + Math.sin((i / 60) * Math.PI * 2.4) * h * 0.34;
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.stroke();
    g.fillStyle = '#ff6a4a';
    g.beginPath();
    g.arc(x + w * 0.42, y + h / 2 + Math.sin(0.42 * Math.PI * 2.4) * h * 0.34, 5, 0, 7);
    g.fill();
  }
}

/** A plane mapped to one atlas cell. */
function cellGeo(w, h, [cx, cy, cw, ch]) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (cx + uv.getX(i) * cw) / 1024, 1 - (cy + (1 - uv.getY(i)) * ch) / 1024);
  return g;
}

/** A leaf along +z: pointed, folded along the midrib, drooping towards the tip. */
function leafGeo(len, wid, droop, fold, col) {
  const nu = 7,
    nv = 2;
  const pos = [],
    idx = [];
  for (let i = 0; i <= nu; i++) {
    const s = i / nu;
    const w = wid * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.72)), 0.85) * (1 - 0.25 * s);
    for (let j = -nv; j <= nv; j++) {
      const e = j / nv;
      pos.push(e * w, -droop * len * s * s + fold * Math.abs(e) * w + 0.12 * w * Math.sin(s * 9) * e * e, len * s);
    }
  }
  const row = nv * 2 + 1;
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < row - 1; j++) {
      const a = i * row + j;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return tint(g, col);
}

export function buildProps(S, K) {
  const { ctx, scene, cup } = S;
  const { M, add, faces, ribs, grow } = K;
  const rnd = makeRnd(9091);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  const atlas = tex(1024, 1024, drawAtlas);
  const decalMat = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.82, metalness: 0, alphaTest: 0.5, side: THREE.DoubleSide });
  const U = { uTime: { value: 0 }, uPot: { value: new THREE.Vector3() } };

  /** Frame of a spot on the collar: x along the ring, y towards the axis ("up" for whatever stands there), z towards the cabin. */
  const sill = (aDeg, z, lift = 0) => {
    const a = aDeg * RAD;
    const up = V(-Math.cos(a), -Math.sin(a), 0),
      front = V(0, 0, 1),
      right = up.clone().cross(front);
    return new THREE.Matrix4().makeBasis(right, up, front).setPosition(Math.cos(a) * (G.rC - lift), Math.sin(a) * (G.rC - lift), z);
  };
  const decal = (geo, m4, parent = cup) => {
    const m = new THREE.Mesh(geo, decalMat);
    m.applyMatrix4(m4);
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const T = (x, y, z, rz = 0, ry = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), V(1, 1, 1));
  /** Stick something on the cabin side of trapezoid window i at face coordinates (x to the right as seen from inside, y up the slope). */
  const onFace = (i, x, y, rz, off = 0.012) => faces[i].basis.clone().multiply(T(-x, y, -off, -rz, Math.PI));

  // ---------- taped round the glass
  decal(cellGeo(0.088, 0.11, CELL.dog), onFace(4, -0.2, -faces[4].hh + 0.085, 0.09));
  decal(cellGeo(0.088, 0.11, CELL.beach), onFace(4, -0.105, -faces[4].hh + 0.075, -0.07, 0.014));
  decal(cellGeo(0.095, 0.113, CELL.rocket), onFace(4, 0.19, -faces[4].hh + 0.09, -0.12));
  decal(cellGeo(0.088, 0.11, CELL.lake), onFace(5, -0.33, -0.05, 0.16));
  decal(cellGeo(0.13, 0.087, CELL.postcard), onFace(3, 0.3, -0.07, -0.1));
  decal(cellGeo(0.075, 0.075, CELL.patch), T(-0.2, -0.575, G.zT + 0.004, 0.2));
  decal(cellGeo(0.17, 0.024, CELL.label1), T(0.1, -0.585, G.zT + 0.004, -0.02));
  decal(cellGeo(0.15, 0.021, CELL.label2), T(0, 0.585, G.zT + 0.004, 0));
  decal(cellGeo(0.065, 0.065, CELL.note), onFace(4, 0.07, faces[4].hh - 0.036, 0.05));
  decal(cellGeo(0.12, 0.16, CELL.check), sill(-22, -1.63, 0.004).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).multiply(T(0, 0, 0, 0.2)));
  decal(cellGeo(0.12, 0.16, CELL.check), sill(-158, -1.66, 0.004).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).multiply(T(0, 0, 0, -0.3)));

  // ---------- the plant: a zinnia in a grow bag, under its lamp
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, side: THREE.DoubleSide });
  leafMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uPot = U.uPot;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec3 uPot;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n{ vec3 dd = position - uPot; float k = clamp(dot(dd,dd)*10., 0., 1.);
          transformed.x += (sin(uTime*1.1 + position.y*19.) + .5*sin(uTime*2.3 + position.z*31.))*.0045*k;
          transformed.y += sin(uTime*.8 + position.x*23.)*.003*k; }`,
      );
  };
  leafMat.customProgramCacheKey = () => 'orbit-leaf';
  const plantM = sill(-106, -1.69);
  const plant = new THREE.Group();
  plant.applyMatrix4(plantM);
  cup.add(plant);
  const padd = (geo, mat, x, y, z) => {
    const m = add(geo, mat, plant);
    m.position.set(x, y, z);
    return m;
  };
  padd(tint(rbox(0.16, 0.1, 0.13, 0.03), '#3b4a63'), M.paint, 0, 0.05, 0);
  padd(tint(rbox(0.135, 0.02, 0.105, 0.008), '#2a1d14'), M.paint, 0, 0.098, 0);
  padd(tint(rbox(0.17, 0.03, 0.14, 0.01), '#c8ccd2'), M.paint, 0, 0.03, 0); // velcro band
  padd(tint(rbox(0.022, 0.06, 0.002, 0.001), '#f3f1ea'), M.paint, 0.055, 0.125, 0.04).rotation.z = -0.15; // label stake
  const greens = ['#2f7a34', '#3d8f3a', '#24642e', '#4c9c42', '#2c6e3a'];
  const up = V(0, 1, 0);
  let tallest = null;
  for (let s = 0; s < 7; s++) {
    const h = s === 0 ? 0.36 : 0.15 + rnd() * 0.17;
    const a = rnd() * 6.28,
      lean = 0.03 + rnd() * 0.07;
    const p0 = V((rnd() - 0.5) * 0.07, 0.1, (rnd() - 0.5) * 0.05);
    const p1 = p0.clone().add(V(Math.cos(a) * lean * 0.3, h * 0.4, Math.sin(a) * lean * 0.3));
    const p2 = p0.clone().add(V(Math.cos(a) * lean * 0.9, h * 0.75, Math.sin(a) * lean * 0.9));
    const p3 = p0.clone().add(V(Math.cos(a + 0.5) * lean * 1.5, h, Math.sin(a + 0.5) * lean * 1.5));
    if (s === 0) p3.set(p0.x + 0.02, 0.1 + h, p0.z + 0.03);
    const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
    add(tint(new THREE.TubeGeometry(curve, 10, 0.0035, 5), '#3f7d3a'), leafMat, plant);
    if (s === 0) tallest = curve;
    const nl = 3 + Math.floor(rnd() * 3) + (s === 0 ? 3 : 0);
    for (let k = 0; k < nl; k++) {
      for (let pair = 0; pair < 2; pair++) {
        const tt = 0.28 + (0.66 * k) / nl + rnd() * 0.04;
        if (s === 0 && tt > 0.9) continue;
        const pt = curve.getPoint(tt),
          tg = curve.getTangent(tt);
        const az = k * 2.4 + pair * Math.PI + rnd() * 0.5;
        const side = V(Math.cos(az), 0, Math.sin(az));
        side.addScaledVector(tg, -side.dot(tg)).normalize();
        const z = side.clone().multiplyScalar(0.86).addScaledVector(tg, 0.5).normalize();
        const x = up.clone().cross(z).normalize(),
          y = z.clone().cross(x);
        const len = lerp(0.085, 0.045, tt) * (0.8 + 0.4 * rnd());
        const lf = add(leafGeo(len, len * 0.36, 0.35 + rnd() * 0.5, 0.25 + rnd() * 0.3, greens[Math.floor(rnd() * greens.length)]), leafMat, plant);
        lf.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(pt));
      }
    }
  }
  const flower = (curve, colA, colB, size) => {
    const pt = curve.getPoint(1),
      tg = curve.getTangent(1);
    const f = new THREE.Group();
    f.position.copy(pt);
    f.quaternion.setFromUnitVectors(up, tg.clone().add(V(0.1, 0, 0.45)).normalize());
    plant.add(f);
    for (let ring = 0; ring < 3; ring++) {
      const n = 15 - ring * 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + ring * 0.3;
        const pet = add(leafGeo(size * (1 - ring * 0.22), size * 0.3, -0.25 + ring * 0.2, 0.2, ring % 2 ? colB : colA), leafMat, f);
        pet.rotation.order = 'YXZ';
        pet.rotation.y = a;
        pet.rotation.x = -0.12 - ring * 0.38;
        pet.position.y = 0.002 + ring * 0.003;
      }
    }
    const eye = add(tint(new THREE.SphereGeometry(size * 0.24, 10, 7), '#8a4b12'), leafMat, f);
    eye.scale.y = 0.6;
    eye.position.y = 0.008;
    const ringY = add(tint(new THREE.TorusGeometry(size * 0.2, size * 0.05, 5, 12), '#f2c53a'), leafMat, f);
    ringY.rotation.x = Math.PI / 2;
    ringY.position.y = 0.011;
  };
  flower(tallest, '#f0692a', '#f59a3b', 0.034);
  // its lamp on a gooseneck clipped to the collar
  {
    const a = sill(-128, -1.6);
    const base = V(0, 0, 0).applyMatrix4(a);
    const head = V(-0.02, 0.5, 0.02).applyMatrix4(plantM);
    const mid = base.clone().lerp(head, 0.5).add(V(-0.12, 0.1, 0.1));
    const curve = new THREE.CatmullRomCurve3([base, base.clone().lerp(mid, 0.5).add(V(-0.03, 0.05, 0.03)), mid, head]);
    add(tint(new THREE.TubeGeometry(curve, 20, 0.006, 6), '#2a2c30'), M.paint);
    const clip = add(tint(rbox(0.05, 0.03, 0.04, 0.008), '#2a2c30'), M.paint);
    clip.applyMatrix4(a);
    const hd = new THREE.Group();
    hd.position.copy(head);
    hd.lookAt(V(0, 0.2, 0).applyMatrix4(plantM));
    cup.add(hd);
    add(tint(rbox(0.11, 0.045, 0.02, 0.008), '#d8d9db'), M.paint, hd);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.095, 0.03), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.4, 1.25), fog: false }));
    glow.position.z = 0.0105;
    hd.add(glow);
    grow.position.copy(head).add(V(0.02, 0.06, 0.04));
    cup.add(grow);
  }

  // ---------- the radio, strapped to the sill
  const radio = new THREE.Group();
  radio.applyMatrix4(sill(-74, -1.665).multiply(T(0, 0.004, 0, 0, -0.32)));
  cup.add(radio);
  const radd = (geo, mat, x, y, z) => {
    const m = add(geo, mat, radio);
    m.position.set(x, y, z);
    return m;
  };
  radd(tint(rbox(0.215, 0.125, 0.06, 0.014), '#e4d9c0'), M.paint, 0, 0.0625, 0);
  radd(tint(rbox(0.2, 0.11, 0.008, 0.008), '#2c6a6f'), M.paint, 0, 0.0625, 0.03);
  const gr = decal(cellGeo(0.092, 0.088, CELL.grille), T(-0.047, 0.062, 0.0348), radio);
  gr.castShadow = false;
  radd(tint(rbox(0.088, 0.036, 0.004, 0.003), '#191a1c'), M.paint, 0.05, 0.086, 0.0335);
  const dialMat = new THREE.MeshBasicMaterial({ map: atlas, fog: false });
  const dial = new THREE.Mesh(cellGeo(0.08, 0.026, CELL.dial), dialMat);
  dial.position.set(0.05, 0.086, 0.0362);
  radio.add(dial);
  for (const [x, r] of [
    [0.026, 0.013],
    [0.074, 0.016],
  ]) {
    const kn = radd(tint(new THREE.CylinderGeometry(r, r * 1.08, 0.014, 18), '#d9cdb0'), M.paint, x, 0.04, 0.04);
    kn.rotation.x = Math.PI / 2;
    const cap = radd(tint(new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.004, 14), '#b88a2e'), M.metal, x, 0.04, 0.0485);
    cap.rotation.x = Math.PI / 2;
  }
  {
    // telescopic aerial, a little bent from being bumped; carry strap floating up off the top
    const base = V(0.085, 0.125, -0.012);
    const dir = V(0.42, 0.9, -0.1).normalize();
    let p = base.clone(),
      rr = 0.0032;
    for (let i = 0; i < 4; i++) {
      const l = 0.085 - i * 0.008;
      const seg = radd(tint(new THREE.CylinderGeometry(rr * 0.82, rr, l, 6), '#c9ccd0'), M.metal, 0, 0, 0);
      seg.position.copy(p).addScaledVector(dir, l / 2);
      seg.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
      p.addScaledVector(dir, l);
      rr *= 0.8;
      dir.add(V(0.04, 0, 0.01)).normalize();
    }
    radd(tint(new THREE.SphereGeometry(0.0045, 8, 6), '#c9ccd0'), M.metal, p.x, p.y, p.z);
    const strap = new THREE.CatmullRomCurve3([V(-0.1, 0.11, 0), V(-0.12, 0.18, 0.02), V(-0.03, 0.215, 0.035), V(0.07, 0.175, 0.015), V(0.1, 0.11, 0)]);
    add(tint(new THREE.TubeGeometry(strap, 24, 0.004, 5), '#5a3a22'), M.paint, radio).scale.z = 2.2;
    radd(tint(rbox(0.036, 0.132, 0.068, 0.006), '#27364f'), M.paint, -0.012, 0.064, 0); // velcro strap over the top
    radd(tint(rbox(0.07, 0.004, 0.11, 0.002), '#27364f'), M.paint, -0.012, 0.002, 0);
    const sticker = decal(cellGeo(0.07, 0.014, CELL.label3), T(-0.045, 0.014, 0.0346), radio);
    sticker.castShadow = false;
  }
  // five small level lights under the dial
  const eq = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.4, 0.9), fog: false }), 5);
  eq.userData.dyn = eq.userData.noAO = true;
  eq.frustumCulled = false;
  radio.add(eq);
  const m4 = new THREE.Matrix4();

  // ---------- a string of warm lights: down one rib, along the sill, up the next
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.5, 0.6), fog: false });
  {
    const pts = [];
    const onRib = (k, s, lift) => ribs[k].Bk.clone().lerp(ribs[k].Tk, s).addScaledVector(ribs[k].z, lift).addScaledVector(ribs[k].x, 0.02 * Math.sin(s * 14));
    for (const s of [0.95, 0.7, 0.45, 0.2]) pts.push(onRib(5, s, 0.05 + 0.02 * Math.sin(s * 9)));
    for (let a = -62, i = 0; a >= -118; a -= 7, i++) {
      const sag = i % 2;
      pts.push(V(Math.cos(a * RAD) * (G.rC - 0.03 - 0.035 * sag), Math.sin(a * RAD) * (G.rC - 0.03 - 0.035 * sag), G.zB + 0.07 + 0.05 * sag));
    }
    for (const s of [0.2, 0.45, 0.7, 0.95]) pts.push(onRib(4, s, 0.05 + 0.02 * Math.sin(s * 9)));
    const curve = new THREE.CatmullRomCurve3(pts);
    const wire = add(tint(new THREE.TubeGeometry(curve, 160, 0.0022, 4), '#1d2a1f'), M.paint);
    wire.castShadow = false;
    const bulbs = new Boxes(bulbMat, new THREE.SphereGeometry(1, 8, 6));
    const N = 40;
    curve.getSpacedPoints(N).forEach((p, i) => {
      if (i === 0 || i === N) return;
      bulbs.add(p.x + (rnd() - 0.5) * 0.008, p.y + 0.008, p.z + 0.006, 0.0075, 0.0105, 0.0075, 0, null, rnd() * 3, rnd() * 3);
    });
    const bm = bulbs.build(cup, { shadows: false });
    bm.userData.noAO = true;
  }

  // ---------- headphones hooked on a shutter crank
  {
    const hp = new THREE.Group();
    const rb = ribs[5];
    hp.applyMatrix4(rb.bm);
    hp.position.addScaledVector(rb.y, -0.02).addScaledVector(rb.z, 0.095);
    hp.rotateZ(0.5);
    hp.rotateX(0.35);
    cup.add(hp);
    const band = add(tint(new THREE.TorusGeometry(0.082, 0.008, 8, 28, Math.PI * 1.12), '#1e1f22'), M.paint, hp);
    band.rotation.z = -0.19;
    const pad = add(tint(new THREE.TorusGeometry(0.08, 0.011, 6, 14, Math.PI * 0.45), '#c8552e'), M.paint, hp);
    pad.rotation.z = 0.86;
    for (const s of [-1, 1]) {
      const cx = s * 0.082 * Math.cos(-0.19 + (s > 0 ? 0 : Math.PI * 1.12)) * (s > 0 ? 1 : -1) * (s > 0 ? 1 : -1);
      const ang = s > 0 ? -0.19 : -0.19 + Math.PI * 1.12;
      const px = Math.cos(ang) * 0.082,
        py = Math.sin(ang) * 0.082;
      const cupg = add(tint(new THREE.CylinderGeometry(0.038, 0.04, 0.03, 20), '#26272b'), M.paint, hp);
      cupg.position.set(px, py - 0.02, 0);
      cupg.rotation.z = Math.PI / 2;
      const cush = add(tint(new THREE.TorusGeometry(0.03, 0.012, 8, 18), '#3a3b40'), M.paint, hp);
      cush.position.set(px - s * 0.016, py - 0.02, 0);
      cush.rotation.y = Math.PI / 2;
      const disc = add(tint(new THREE.CylinderGeometry(0.022, 0.022, 0.004, 16), '#c8552e'), M.paint, hp);
      disc.position.set(px + s * 0.016, py - 0.02, 0);
      disc.rotation.z = Math.PI / 2;
      void cx;
    }
    // its cable drifts
    const cable = new THREE.CatmullRomCurve3([V(0.082, -0.05, 0), V(0.1, -0.12, 0.03), V(0.04, -0.19, 0.06), V(0.07, -0.26, 0.02), V(0.02, -0.3, 0.05)]);
    add(tint(new THREE.TubeGeometry(cable, 24, 0.0022, 4), '#1e1f22'), M.paint, hp).castShadow = false;
  }

  // ---------- the camera everybody uses for the view, velcroed down within reach; a notebook under a bungee
  {
    const cam = new THREE.Group();
    cam.applyMatrix4(sill(-93, -1.5).multiply(T(0, 0.002, 0, 0, 0.38)));
    cup.add(cam);
    const cadd = (geo, mat, x, y, z) => {
      const m = add(geo, mat, cam);
      m.position.set(x, y, z);
      return m;
    };
    cadd(tint(rbox(0.135, 0.092, 0.07, 0.012), '#1b1c1f'), M.paint, 0, 0.05, 0);
    cadd(tint(rbox(0.05, 0.03, 0.06, 0.01), '#1b1c1f'), M.paint, 0, 0.105, 0); // prism
    cadd(tint(rbox(0.036, 0.096, 0.085, 0.014), '#222327'), M.paint, -0.055, 0.05, 0.004); // grip
    cadd(tint(new THREE.CylinderGeometry(0.008, 0.008, 0.006, 12), '#b9bbbf'), M.metal, -0.05, 0.1, 0.01);
    const lens = (r0, r1, l, z, col, mat = M.paint) => {
      const m = cadd(tint(new THREE.CylinderGeometry(r1, r0, l, 24), col), mat, 0.008, 0.05, z - l / 2);
      m.rotation.x = -Math.PI / 2;
      return m;
    };
    lens(0.036, 0.036, 0.03, -0.035, '#1b1c1f');
    lens(0.036, 0.042, 0.1, -0.065, '#e3e2dc');
    lens(0.0425, 0.0425, 0.016, -0.165, '#b3271e');
    lens(0.042, 0.05, 0.075, -0.181, '#e3e2dc');
    lens(0.052, 0.054, 0.06, -0.256, '#1b1c1f');
    const strap = new THREE.CatmullRomCurve3([V(-0.07, 0.09, 0.01), V(-0.14, 0.2, 0.06), V(-0.02, 0.27, 0.1), V(0.1, 0.2, 0.05), V(0.068, 0.09, 0.01)]);
    add(tint(new THREE.TubeGeometry(strap, 24, 0.005, 5), '#23242a'), M.paint, cam).scale.z = 1.6;
    cadd(tint(rbox(0.16, 0.003, 0.05, 0.001), '#27364f'), M.paint, 0, 0.0015, 0);
    const nb = new THREE.Group();
    nb.applyMatrix4(sill(-80.5, -1.5).multiply(T(0, 0.002, 0, 0, -0.5)));
    cup.add(nb);
    const nadd = (geo, mat, x, y, z) => {
      const m = add(geo, mat, nb);
      m.position.set(x, y, z);
      return m;
    };
    nadd(tint(rbox(0.105, 0.012, 0.15, 0.003), '#8a2f2a'), M.paint, 0, 0.006, 0);
    nadd(tint(rbox(0.099, 0.008, 0.144, 0.001), '#efeadd'), M.paint, 0.002, 0.007, 0);
    nadd(tint(rbox(0.125, 0.004, 0.012, 0.002), '#d9a521'), M.paint, 0, 0.014, 0.03); // bungee
    const pc = nadd(tint(new THREE.CylinderGeometry(0.0036, 0.0036, 0.12, 6), '#e2b23a'), M.paint, 0.02, 0.019, -0.01);
    pc.rotation.set(Math.PI / 2, 0, 0.5);
    // the radio's lead, tied down along the sill
    const pts = [];
    for (let a = -70; a >= -122; a -= 6.5) pts.push(V(Math.cos(a * RAD) * (G.rC - 0.007), Math.sin(a * RAD) * (G.rC - 0.007), -1.585 + 0.012 * Math.sin(a * 0.7)));
    pts.unshift(V(Math.cos(-72 * RAD) * (G.rC - 0.03), Math.sin(-72 * RAD) * (G.rC - 0.03), -1.66));
    add(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.004, 5), '#2a2b2f'), M.paint);
    for (const a of [-84, -100, -116]) {
      const tie = add(tint(rbox(0.012, 0.012, 0.03, 0.003), '#e9e6de'), M.paint);
      tie.applyMatrix4(sill(a, -1.585 + 0.012 * Math.sin(a * 0.7), 0.004));
    }
  }

  // ---------- adrift: mug, a blob of coffee, a pen. They move, so they are left out of the static merge
  const float = [];
  const drifter = (g, x, y, z, spin, amp, seed) => {
    g.userData.dyn = true;
    scene.add(g);
    float.push({ g, home: V(x, y, z), spin, amp, seed });
    return g;
  };
  {
    const mug = new THREE.Group();
    const mugMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.05, side: THREE.DoubleSide });
    const prof = [
      [0, 0],
      [0.034, 0],
      [0.038, 0.004],
      [0.04, 0.086],
      [0.0375, 0.088],
      [0.036, 0.085],
      [0.034, 0.008],
      [0, 0.007],
    ].map((p) => new THREE.Vector2(p[0], p[1]));
    const lg = new THREE.LatheGeometry(prof, 28);
    tint(lg, '#24509a');
    const col = lg.attributes.color,
      c = new THREE.Color();
    for (let i = 0; i < col.count; i++) {
      const j = i % prof.length;
      if (j >= 5) c.set(j === 7 ? '#d9cdbd' : '#f1eee6');
      else if (j === 3 || j === 4) c.set('#161d2e');
      else c.set(hashTiny(i) > 0.93 ? '#e9eef7' : '#24509a'); // enamel speckle
      col.setXYZ(i, c.r, c.g, c.b);
    }
    const body = new THREE.Mesh(lg, mugMat);
    body.receiveShadow = true;
    mug.add(body);
    const handle = new THREE.Mesh(tint(new THREE.TorusGeometry(0.024, 0.0058, 8, 18, Math.PI * 1.1), '#24509a'), mugMat);
    handle.position.set(0.04, 0.044, 0);
    handle.rotation.z = -Math.PI / 2 - 0.16;
    mug.add(handle);
    const stain = new THREE.Mesh(tint(new THREE.CylinderGeometry(0.0335, 0.0335, 0.002, 24), '#3a2413'), mugMat);
    stain.position.y = 0.009;
    mug.add(stain);
    mug.children.forEach((m) => m.position.y -= 0.044);
    mergeStatic(mug);
    drifter(mug, 0.1, -0.33, -1.42, [0.5, 0.9, 0.35], 0.03, 2.2).userData.sway = [0.35, 2.4, 0.5];
    const coffee = new THREE.MeshStandardMaterial({ color: 0x2a1508, roughness: 0.06, metalness: 0.0, emissive: 0x120702 });
    const blob = new THREE.Group();
    for (const [x, y, z, r] of [
      [0, 0, 0, 0.017],
      [0.034, 0.012, 0.006, 0.0058],
      [0.05, 0.026, -0.004, 0.0032],
      [-0.028, -0.02, 0.01, 0.004],
    ]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), coffee);
      b.position.set(x, y, z);
      blob.add(b);
    }
    mergeStatic(blob);
    drifter(blob, -0.04, -0.3, -1.5, [0.05, 0.08, 0.04], 0.025, 4.1).userData.wobble = true;
    const pen = new THREE.Group();
    const pp = (geo, y) => {
      const m = new THREE.Mesh(geo, M.metal);
      m.position.y = y;
      pen.add(m);
    };
    pp(tint(new THREE.CylinderGeometry(0.0048, 0.0048, 0.11, 10), '#c7c9cc'), 0);
    pp(tint(new THREE.CylinderGeometry(0.0048, 0.001, 0.016, 10), '#8d8f93'), -0.063);
    pp(tint(new THREE.CylinderGeometry(0.0052, 0.0052, 0.022, 10), '#22242a'), 0.03);
    pp(tint(new THREE.BoxGeometry(0.002, 0.036, 0.004), '#8d8f93'), 0.036);
    pen.children[3].position.x = 0.0062;
    mergeStatic(pen);
    drifter(pen, -0.03, -0.47, -1.18, [0.1, 0.05, 0.12], 0.04, 7.7);
  }

  cup.updateMatrixWorld(true);
  U.uPot.value.set(0, 0.1, 0).applyMatrix4(plant.matrixWorld);

  function update(t, dt, env, o, into) {
    U.uTime.value = t;
    const e = o.energy;
    // lights breathe with the music; one bright swell at a handover
    const br = 0.72 + 0.16 * e + 0.1 * e * Math.sin(t * 1.9) + 1.3 * o.pulse;
    bulbMat.color.setRGB(2.6, 1.5, 0.6).multiplyScalar(br * lerp(1, 0.6, o.dayAhead));
    dialMat.color.setScalar(1.25 + 0.5 * e + 1.2 * o.pulse);
    for (let i = 0; i < 5; i++) {
      // level lights: a slow sway for talk, taller and quicker for music (never a flicker)
      const lv = clamp(0.25 + 0.2 * Math.sin(t * 1.3 + i * 1.7) + e * (0.3 + 0.3 * Math.sin(t * (2.6 + i * 0.5) + i * 2.1)) + 0.5 * o.pulse, 0.08, 1);
      const hgt = 0.004 + 0.02 * lv;
      m4.makeScale(0.006, hgt, 0.002).setPosition(0.022 + i * 0.0105, 0.058 + hgt / 2, 0.0352);
      eq.setMatrixAt(i, m4);
    }
    eq.instanceMatrix.needsUpdate = true;
    for (const f of float) {
      const s = f.seed,
        k = 1 + 0.35 * e;
      f.g.position.set(
        f.home.x + f.amp * Math.sin(t * 0.083 * k + s) + 0.01 * Math.sin(t * 0.31 + s * 2),
        f.home.y + f.amp * 0.8 * Math.sin(t * 0.061 * k + s * 1.7) + 0.02 * o.pulse * Math.sin(s),
        f.home.z + f.amp * Math.sin(t * 0.047 * k + s * 2.9),
      );
      const sw = f.g.userData.sway;
      if (sw) f.g.rotation.set(sw[0] + f.spin[0] * Math.sin(t * 0.09 + s), sw[1] + f.spin[1] * Math.sin(t * 0.07 + s * 2), sw[2] + f.spin[2] * Math.sin(t * 0.11 + s * 3));
      else f.g.rotation.set(s + t * f.spin[0], s * 2 + t * f.spin[1], s * 3 + t * f.spin[2]);
      if (f.g.userData.wobble) {
        const w = 0.07 * Math.sin(t * 2.1) + 0.04 * Math.sin(t * 3.3 + 1) + 0.1 * o.pulse * Math.sin(t * 9);
        f.g.scale.set(1 + w, 1 - w * 0.9, 1 + w * 0.3);
      }
    }
    void into;
  }
  return { update };
}

function hashTiny(i) {
  const s = Math.sin(i * 91.7 + 13.1) * 43758.5453;
  return s - Math.floor(s);
}
