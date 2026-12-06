// Forest: somebody is camping here. Tent, fire ring, a stump with the radio and a mug, a lantern on a stake.
import * as THREE from 'three';
import { tex, rbox, softDot, makeRnd } from '../../kit.js';
import { H, forestPatch } from './shared.js';
import { tubeGeo } from './flora.js';

export function buildCamp(S) {
  const { ctx, scene, U, T } = S;
  const rnd = makeRnd(5207);
  const camp = new THREE.Group();
  scene.add(camp);
  const out = {};
  const mats = new Map();
  /** Shared, forest-lit standard material (same key -> same material -> merged draw call). */
  // Plain coloured props share two materials (matte and metal) and take their colour from a palette strip,
  // so the whole camp merges into a handful of draw calls.
  const PAL = 32;
  let palN = 0;
  const palCanvas = document.createElement('canvas');
  palCanvas.width = PAL;
  palCanvas.height = 1;
  const palG = palCanvas.getContext('2d');
  const palTex = new THREE.CanvasTexture(palCanvas);
  palTex.colorSpace = THREE.SRGBColorSpace;
  palTex.magFilter = palTex.minFilter = THREE.NearestFilter;
  palTex.generateMipmaps = false;
  const palMat = forestPatch(new THREE.MeshStandardMaterial({ map: palTex, roughness: 0.6, side: THREE.DoubleSide }), U, {});
  const palMetal = forestPatch(new THREE.MeshStandardMaterial({ map: palTex, roughness: 0.34, metalness: 0.85 }), U, {});
  const pm = (key, params, opts = {}) => {
    if (!mats.has(key)) {
      if (params.map || params.transparent || opts.moss) mats.set(key, forestPatch(new THREE.MeshStandardMaterial(params), U, opts));
      else {
        palG.fillStyle = '#' + new THREE.Color(params.color).getHexString();
        palG.fillRect(palN, 0, 1, 1);
        mats.set(key, { pal: palN++, metal: (params.metalness || 0) > 0.5 });
      }
    }
    return mats.get(key);
  };
  const M = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = camp) => {
    if (mat.pal !== undefined) {
      geo = geo.clone();
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (mat.pal + 0.5) / PAL, 0.5);
      mat = mat.metal ? palMetal : palMat;
    }
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const G = (x, y, z, ry = 0, parent = camp) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
    return g;
  };
  const lathe = (pts, seg = 16) =>
    new THREE.LatheGeometry(
      pts.map((p) => new THREE.Vector2(p[0], p[1])),
      seg,
    );
  const wood = pm('wood', { color: 0x7a5a3c, roughness: 0.85 });
  const woodDark = pm('woodDark', { color: 0x3d2c1e, roughness: 0.9 });
  const steel = pm('steel', { color: 0x9aa0a3, roughness: 0.35, metalness: 0.85 });
  const rope = pm('rope', { color: 0xcdbf9a, roughness: 0.9 });
  const stone = pm('stone', { color: 0x6d6a64, roughness: 0.9 }, { moss: 0.5 });

  // ------------------------------------------------------------------ tent
  {
    const canvasTex = tex(
      256,
      256,
      (g, w, h) => {
        const r = makeRnd(31);
        g.fillStyle = '#e9e2d2';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 2600; i++) {
          g.fillStyle = `rgba(${r() < 0.5 ? '90,70,40' : '255,255,245'},${0.04 + r() * 0.07})`;
          r() < 0.5 ? g.fillRect(r() * w, r() * h, 10 + r() * 30, 1) : g.fillRect(r() * w, r() * h, 1, 10 + r() * 30);
        }
        for (let x = 0; x < w; x += 64) {
          g.fillStyle = 'rgba(70,50,30,.35)';
          g.fillRect(x, 0, 2.5, h);
          g.fillStyle = 'rgba(255,250,235,.4)';
          for (let y = 0; y < h; y += 7) g.fillRect(x + 4, y, 1.5, 4);
        }
        const gr = g.createLinearGradient(0, h, 0, 0);
        gr.addColorStop(0, 'rgba(50,40,24,.6)');
        gr.addColorStop(0.2, 'rgba(60,50,30,.12)');
        gr.addColorStop(0.75, 'rgba(0,0,0,0)');
        gr.addColorStop(1, 'rgba(255,240,210,.25)');
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 22; i++) {
          const x = r() * w,
            y = h * (0.45 + r() * 0.55),
            rad = 8 + r() * 26;
          const q = g.createRadialGradient(x, y, 0, x, y, rad);
          q.addColorStop(0, 'rgba(60,70,40,.2)');
          q.addColorStop(1, 'rgba(60,70,40,0)');
          g.fillStyle = q;
          g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }
      },
      [1, 1],
    );
    const cloth = forestPatch(
      new THREE.MeshStandardMaterial({
        map: canvasTex,
        color: 0xcf7a28,
        roughness: 0.9,
        side: THREE.DoubleSide,
        emissive: 0x000000,
        emissiveMap: canvasTex,
      }),
      U,
      {},
    );
    out.tentMat = cloth;
    const tx = -1.3,
      tz = 0.3,
      ry = 0.43,
      gy = H(tx, tz) + 0.02;
    const tent = G(tx, gy, tz, ry);
    const W = 0.98,
      L = 1.18,
      Ht = 1.34;
    // a sheet between four corners with a little sag, uv in metres
    const sheet = (a, b, c, d, nu, nv, sag) => {
      const pos = [],
        uv = [],
        idx = [];
      const A = new THREE.Vector3(...a),
        B = new THREE.Vector3(...b),
        C = new THREE.Vector3(...c),
        D = new THREE.Vector3(...d),
        p = new THREE.Vector3(),
        q = new THREE.Vector3();
      const nrm = new THREE.Vector3().crossVectors(B.clone().sub(A), C.clone().sub(A)).normalize();
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const u = i / nu,
            v = j / nv;
          p.copy(A).lerp(B, u);
          q.copy(C).lerp(D, u);
          p.lerp(q, v).addScaledVector(nrm, -sag * Math.sin(u * Math.PI) * Math.sin(v * Math.PI));
          pos.push(p.x, p.y, p.z);
          uv.push(u * A.distanceTo(B) * 0.8, v * A.distanceTo(C) * 0.6);
        }
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const k = j * (nu + 1) + i;
          idx.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    M(sheet([-W, 0, -L], [-W, 0, L], [0, Ht, -L], [0, Ht, L], 8, 6, 0.06), cloth, 0, 0, 0, 0, 0, 0, tent);
    M(sheet([W, 0, L], [W, 0, -L], [0, Ht, L], [0, Ht, -L], 8, 6, 0.06), cloth, 0, 0, 0, 0, 0, 0, tent);
    M(sheet([W, 0, -L], [-W, 0, -L], [0, Ht, -L], [0, Ht, -L], 4, 4, 0), cloth, 0, 0, 0, 0, 0, 0, tent); // back wall
    // door: the left flap hangs closed, the right one is tied back along the roof
    M(sheet([-W, 0, L + 0.01], [-0.04, 0, L + 0.03], [0, Ht, L], [0, Ht, L], 4, 5, -0.04), cloth, 0, 0, 0, 0, 0, 0, tent);
    M(sheet([W, 0, L + 0.02], [W - 0.34, 0.02, L + 0.2], [0, Ht, L], [0.02, Ht - 0.05, L + 0.02], 3, 5, 0.07), cloth, 0, 0, 0, 0, 0, 0, tent);
    M(new THREE.BoxGeometry(0.05, 0.03, 0.05), rope, W * 0.62, Ht * 0.38, L + 0.1, 0, 0, 0, tent); // the tie
    // inside: ground sheet, sleeping bag, pillow, a paperback
    const inside = pm('ground', { color: 0x2c3a2a, roughness: 0.95 });
    M(new THREE.BoxGeometry(W * 1.9, 0.02, L * 1.95), inside, 0, 0.012, 0, 0, 0, 0, tent);
    M(rbox(0.62, 0.15, 1.75, 0.07), pm('bag', { color: 0x2f6f8a, roughness: 0.8 }), 0.3, 0.1, -0.1, 0, 0.05, 0, tent);
    M(rbox(0.62, 0.05, 0.5, 0.02), pm('bagIn', { color: 0xd9a441, roughness: 0.85 }), 0.3, 0.19, 0.55, 0.05, 0.05, 0, tent);
    M(rbox(0.4, 0.11, 0.26, 0.05), pm('pillow', { color: 0xe8e2d2, roughness: 0.9 }), 0.3, 0.13, -0.86, 0, 0.1, 0, tent);
    M(rbox(0.13, 0.025, 0.19, 0.005), pm('book', { color: 0xa83a2a, roughness: 0.7 }), -0.3, 0.04, 0.6, 0, 0.5, 0, tent);
    // poles, ridge rope, guy lines and pegs
    const pole = new THREE.CylinderGeometry(0.022, 0.026, Ht + 0.1, 7);
    M(pole, wood, 0, (Ht + 0.1) / 2, L + 0.03, 0, 0, 0, tent);
    M(pole, wood, 0, (Ht + 0.1) / 2, -L - 0.03, 0, 0, 0, tent);
    const line = (a, b, r = 0.007) => {
      const A = new THREE.Vector3(...a),
        B = new THREE.Vector3(...b),
        len = A.distanceTo(B);
      const m = M(new THREE.CylinderGeometry(r, r, len, 5), rope, 0, 0, 0, 0, 0, 0, tent);
      m.position.copy(A).lerp(B, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
      m.castShadow = false;
      // peg
      const pg = M(
        new THREE.CylinderGeometry(0.012, 0.006, 0.2, 5),
        wood,
        b[0],
        0.05,
        b[2],
        0.4 * Math.sign(b[2] || 1),
        0,
        -0.4 * Math.sign(b[0] || 0),
        tent,
      );
      pg.castShadow = false;
    };
    line([0, Ht + 0.14, L + 0.03], [0.1, 0, L + 1.45]);
    line([0, Ht + 0.14, -L - 0.03], [0, 0, -L - 1.3]);
    [
      [-1, 1],
      [-1, -1],
      [1, 1],
      [1, -1],
      [-1, 0],
      [1, 0],
    ].forEach(([sx, sz]) => line([sx * W, 0.03, sz * L * 0.98], [sx * (W + 0.42), 0, sz * (L + (sz ? 0.2 : 0))]));
    M(new THREE.CylinderGeometry(0.009, 0.009, 2 * L + 0.1, 5), rope, 0, Ht + 0.012, 0, Math.PI / 2, 0, 0, tent).castShadow = false;
    // boots left outside the door, one fallen over
    const leather = pm('leather', { color: 0x5b3a22, roughness: 0.65 });
    const sole = pm('sole', { color: 0x1c1a18, roughness: 0.9 });
    const boot = (x, z, ry2, tip) => {
      const b = G(x, 0, z, ry2, tent);
      if (tip) {
        b.rotation.z = 1.45;
        b.position.y = 0.06;
      }
      M(rbox(0.1, 0.075, 0.27, 0.03), leather, 0, 0.05, 0.04, 0, 0, 0, b);
      M(rbox(0.105, 0.02, 0.28, 0.008), sole, 0, 0.01, 0.04, 0, 0, 0, b);
      M(new THREE.CylinderGeometry(0.052, 0.048, 0.17, 10), leather, 0, 0.16, -0.045, 0, 0, 0, b);
      M(new THREE.TorusGeometry(0.05, 0.008, 5, 12), pm('sock', { color: 0xb8433a, roughness: 0.9 }), 0, 0.245, -0.045, Math.PI / 2, 0, 0, b);
    };
    boot(-0.5, L + 0.42, 0.3, false);
    boot(-0.3, L + 0.5, -0.5, true);
    out.tentPole = new THREE.Vector3(0, Ht + 0.1, L + 0.03).applyEuler(new THREE.Euler(0, ry, 0)).add(new THREE.Vector3(tx, gy, tz));
    out.tentPos = new THREE.Vector3(tx, gy + 0.6, tz);
  }

  // ------------------------------------------------------------------ stump with the radio and a mug
  {
    const sx = -0.78,
      sz = 4.35,
      gy = H(sx, sz),
      top = 0.56;
    const st = G(sx, gy, sz, 0.4);
    const sg = lathe(
      [
        [0.66, -0.3],
        [0.56, -0.02],
        [0.48, 0.14],
        [0.44, 0.34],
        [0.43, top - 0.02],
        [0.41, top],
      ],
      18,
    );
    // lobed like a real butt log
    const sp = sg.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i),
        z = sp.getZ(i),
        a = Math.atan2(z, x),
        k = 1 + 0.07 * Math.sin(a * 5 + 1) + 0.05 * Math.sin(a * 9) + (sp.getY(i) < 0.1 ? 0.14 * Math.cos(a * 4 + 0.5) : 0);
      sp.setX(i, x * k);
      sp.setZ(i, z * k);
    }
    const suv = sg.attributes.uv;
    for (let i = 0; i < suv.count; i++) suv.setXY(i, suv.getX(i) * 3, suv.getY(i) * 0.45);
    sg.computeVertexNormals();
    const stBark = forestPatch(
      new THREE.MeshStandardMaterial({ map: T.bark, bumpMap: T.bark, bumpScale: 3, color: 0xc09a7c, roughness: 0.95, side: THREE.DoubleSide }),
      U,
      { moss: 0.62 },
    );
    M(sg, stBark, 0, 0, 0, 0, 0, 0, st);
    const ringM = forestPatch(new THREE.MeshStandardMaterial({ map: T.rings, roughness: 0.85, color: 0xffffff }), U, { moss: 0.12 });
    M(new THREE.CircleGeometry(0.42, 22), ringM, 0, top + 0.001, 0, -Math.PI / 2, 0, 0, st);

    // --- the radio (a little larger than life so it reads from the path)
    const R = G(-0.07, top, -0.05, 0.05, st);
    R.scale.setScalar(1.22);
    const face = tex(256, 160, (g, w, h) => {
      g.fillStyle = '#e9dfc6';
      g.fillRect(0, 0, w, h);
      // speaker grille
      g.fillStyle = '#2a2623';
      g.beginPath();
      g.arc(84, 80, 62, 0, 6.283);
      g.fill();
      g.fillStyle = '#b9ad90';
      for (let y = -56; y <= 56; y += 8)
        for (let x = -56; x <= 56; x += 8)
          if (x * x + y * y < 54 * 54) {
            g.beginPath();
            g.arc(84 + x + ((y / 8) % 2 ? 4 : 0), 80 + y, 2.1, 0, 6.283);
            g.fill();
          }
      g.strokeStyle = '#c8b27a';
      g.lineWidth = 5;
      g.beginPath();
      g.arc(84, 80, 64, 0, 6.283);
      g.stroke();
      // brand strip and band switch
      g.fillStyle = '#b5482f';
      g.fillRect(164, 110, 76, 9);
      g.fillStyle = '#3b332b';
      g.font = 'bold 15px sans-serif';
      g.fillText('KBEL', 166, 142);
      g.fillStyle = '#7a6f5d';
      g.fillRect(212, 130, 26, 10);
      g.fillStyle = '#2a2623';
      g.fillRect(224, 130, 8, 10);
    });
    const body = pm('radioBody', { color: 0x2c6d72, roughness: 0.42 });
    M(rbox(0.36, 0.215, 0.105, 0.022, 4), body, 0, 0.1075, 0, 0, 0, 0, R);
    M(new THREE.PlaneGeometry(0.33, 0.19), pm('radioFace', { map: face, roughness: 0.55 }), 0, 0.107, 0.0535, 0, 0, 0, R);
    M(rbox(0.365, 0.012, 0.11, 0.005), pm('chrome', { color: 0xc9c2b0, roughness: 0.28, metalness: 0.9 }), 0, 0.212, 0, 0, 0, 0, R);
    // tuning dial window: lit from behind
    const dialTex = tex(128, 48, (g, w, h) => {
      g.fillStyle = '#f6e3b0';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#5a3d1c';
      for (let i = 0; i <= 20; i++) g.fillRect(8 + i * 5.6, i % 5 ? 28 : 20, 1.3, i % 5 ? 10 : 18);
      g.font = '10px sans-serif';
      ['88', '94', '100', '108'].forEach((s, i) => g.fillText(s, 6 + i * 31, 14));
      g.fillStyle = '#c0281c';
      g.fillRect(74, 4, 2.4, 40);
    });
    const dialMat = new THREE.MeshBasicMaterial({ map: dialTex, color: 0xffffff });
    const dial = M(new THREE.PlaneGeometry(0.105, 0.04), dialMat, 0.098, 0.15, 0.0545, 0, 0, 0, R);
    dial.castShadow = false;
    dial.userData.noAO = true;
    out.dialMat = dialMat;
    const knob = new THREE.CylinderGeometry(0.014, 0.016, 0.014, 14);
    const knobM = pm('knob', { color: 0xe9dfc6, roughness: 0.4 });
    M(knob, knobM, 0.066, 0.1, 0.06, Math.PI / 2, 0, 0, R);
    M(knob, knobM, 0.112, 0.1, 0.06, Math.PI / 2, 0, 0, R);
    // carry handle and a pulled-out aerial
    const hd = new THREE.TorusGeometry(0.105, 0.007, 6, 18, Math.PI);
    M(hd, pm('radioHandle', { color: 0x26221f, roughness: 0.5 }), 0, 0.212, 0, 0, 0, 0, R).scale.y = 0.5;
    const aer = G(0.155, 0.215, -0.03, 0, R);
    aer.rotation.set(-0.12, 0, -0.42);
    M(new THREE.CylinderGeometry(0.004, 0.0045, 0.28, 6), steel, 0, 0.14, 0, 0, 0, 0, aer).castShadow = false;
    M(new THREE.CylinderGeometry(0.003, 0.0034, 0.26, 6), steel, 0, 0.4, 0, 0, 0, 0, aer).castShadow = false;
    M(new THREE.SphereGeometry(0.0075, 8, 6), steel, 0, 0.535, 0, 0, 0, 0, aer).castShadow = false;
    out.radioPos = new THREE.Vector3(-0.07, top + 0.2, -0.05).applyEuler(new THREE.Euler(0, 0.4, 0)).add(new THREE.Vector3(sx, gy, sz));

    // --- enamel mug, half drunk
    const mug = G(0.24, top, 0.2, 0.9, st);
    mug.scale.setScalar(1.35);
    const enamel = pm('enamel', { color: 0xf3efe4, roughness: 0.3, side: THREE.DoubleSide });
    M(
      lathe(
        [
          [0.0, 0.004],
          [0.04, 0.004],
          [0.044, 0.012],
          [0.046, 0.086],
          [0.0425, 0.086],
          [0.04, 0.014],
          [0.0, 0.012],
        ],
        18,
      ),
      enamel,
      0,
      0,
      0,
      0,
      0,
      0,
      mug,
    );
    const blue = pm('enamelBlue', { color: 0x1d3f7a, roughness: 0.3 });
    M(new THREE.TorusGeometry(0.0445, 0.0032, 6, 20), blue, 0, 0.087, 0, Math.PI / 2, 0, 0, mug);
    M(new THREE.TorusGeometry(0.026, 0.0055, 6, 14, Math.PI * 1.15), enamel, 0.05, 0.047, 0, 0, 0, -Math.PI * 0.58, mug);
    M(new THREE.CircleGeometry(0.041, 16), pm('coffee', { color: 0x2a1a10, roughness: 0.15 }), 0, 0.062, 0, -Math.PI / 2, 0, 0, mug);
    out.mugPos = new THREE.Vector3(0.24, top + 0.14, 0.2).applyEuler(new THREE.Euler(0, 0.4, 0)).add(new THREE.Vector3(sx, gy, sz));
    // a pocket knife and a half-whittled stick, because hands were busy here
    M(rbox(0.09, 0.012, 0.02, 0.004), pm('knife', { color: 0xa0301f, roughness: 0.4 }), 0.05, top + 0.007, 0.27, 0, 0.7, 0, st);
    M(new THREE.BoxGeometry(0.06, 0.003, 0.014), steel, 0.105, top + 0.008, 0.215, 0, 0.7, 0, st);
    M(
      new THREE.CylinderGeometry(0.008, 0.011, 0.24, 6),
      pm('whittle', { color: 0xd8c193, roughness: 0.8 }),
      -0.2,
      top + 0.011,
      0.3,
      0,
      0.3,
      Math.PI / 2,
      st,
    );

    // --- rucksack propped against the stump
    const rs = G(0.5, 0, 0.42, -0.5, st);
    rs.rotation.x = -0.24;
    const canvas = pm('ruck', { color: 0x59623a, roughness: 0.9 });
    const tan = pm('tan', { color: 0x9a7a4c, roughness: 0.8 });
    M(rbox(0.33, 0.44, 0.19, 0.06, 4), canvas, 0, 0.23, 0, 0, 0, 0, rs);
    M(rbox(0.34, 0.13, 0.21, 0.05, 4), canvas, 0, 0.44, 0.005, 0.12, 0, 0, rs);
    M(rbox(0.22, 0.17, 0.07, 0.03), canvas, 0, 0.17, 0.115, 0, 0, 0, rs);
    M(new THREE.BoxGeometry(0.026, 0.3, 0.012), tan, -0.08, 0.36, 0.106, 0.06, 0, 0, rs);
    M(new THREE.BoxGeometry(0.026, 0.3, 0.012), tan, 0.08, 0.36, 0.106, 0.06, 0, 0, rs);
    const roll = M(
      new THREE.CylinderGeometry(0.075, 0.075, 0.4, 14),
      pm('bedroll', { color: 0xc9a23a, roughness: 0.9 }),
      0,
      0.57,
      0,
      0,
      0,
      Math.PI / 2,
      rs,
    );
    roll.castShadow = true;
    M(new THREE.TorusGeometry(0.077, 0.007, 5, 14), tan, -0.11, 0.57, 0, 0, Math.PI / 2, 0, rs);
    M(new THREE.TorusGeometry(0.077, 0.007, 5, 14), tan, 0.11, 0.57, 0, 0, Math.PI / 2, 0, rs);
  }

  // ------------------------------------------------------------------ lantern hung on a forked stake
  {
    const lx = -0.1,
      lz = 4.05,
      gy = H(lx, lz);
    const stake = [
      new THREE.Vector3(lx - 0.1, gy - 0.2, lz),
      new THREE.Vector3(lx - 0.04, gy + 0.7, lz),
      new THREE.Vector3(lx, gy + 1.42, lz - 0.02),
    ];
    M(
      tubeGeo(stake, (t) => 0.026 * (1 - t * 0.35), 6, 0),
      wood,
      0,
      0,
      0,
    );
    const hook = [
      new THREE.Vector3(lx - 0.01, gy + 1.22, lz),
      new THREE.Vector3(lx + 0.12, gy + 1.33, lz + 0.02),
      new THREE.Vector3(lx + 0.25, gy + 1.37, lz + 0.03),
    ];
    M(
      tubeGeo(hook, (t) => 0.017 * (1 - t * 0.3), 6, 0),
      wood,
      0,
      0,
      0,
    );
    const lan = G(lx + 0.21, gy + 1.0, lz + 0.03, 0.4);
    lan.userData.dyn = true;
    lan.scale.setScalar(1.25);
    const red = pm('lanRed', { color: 0xa3352a, roughness: 0.38, metalness: 0.3 });
    const brass = pm('brass', { color: 0xb08d3c, roughness: 0.35, metalness: 0.9 });
    M(new THREE.CylinderGeometry(0.058, 0.064, 0.05, 16), red, 0, 0.025, 0, 0, 0, 0, lan);
    M(new THREE.CylinderGeometry(0.032, 0.05, 0.022, 14), brass, 0, 0.061, 0, 0, 0, 0, lan);
    M(new THREE.CylinderGeometry(0.04, 0.044, 0.016, 14), red, 0, 0.196, 0, 0, 0, 0, lan);
    M(new THREE.CylinderGeometry(0.02, 0.038, 0.035, 12), red, 0, 0.222, 0, 0, 0, 0, lan);
    M(new THREE.CylinderGeometry(0.028, 0.02, 0.012, 12), red, 0, 0.245, 0, 0, 0, 0, lan);
    const wire = new THREE.CylinderGeometry(0.0035, 0.0035, 0.19, 5);
    M(wire, steel, 0.062, 0.14, 0, 0, 0, 0.05, lan).castShadow = false;
    M(wire, steel, -0.062, 0.14, 0, 0, 0, -0.05, lan).castShadow = false;
    M(new THREE.TorusGeometry(0.068, 0.003, 5, 16, Math.PI), steel, 0, 0.225, 0, 0, 0, 0, lan).castShadow = false;
    const glass = new THREE.Mesh(
      lathe(
        [
          [0.032, 0.072],
          [0.05, 0.1],
          [0.054, 0.135],
          [0.046, 0.17],
          [0.038, 0.19],
        ],
        14,
      ),
      new THREE.MeshStandardMaterial({
        color: 0xfff1d0,
        roughness: 0.08,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    glass.userData.noAO = true;
    lan.add(glass);
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), flameMat);
    flame.scale.set(1, 1.9, 1);
    flame.position.y = 0.105;
    flame.userData.noAO = true;
    lan.add(flame);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: softDot(0.9, 128), color: 0xffb45e, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    glow.position.y = 0.13;
    glow.scale.setScalar(0.55);
    lan.add(glow);
    const light = new THREE.PointLight(0xff9a4a, 0, 11, 1.7);
    light.position.set(lx + 0.21, gy + 1.16, lz + 0.03);
    scene.add(light);
    Object.assign(out, { lantern: lan, flameMat, lanGlow: glow.material, lanLight: light, lanPos: light.position.clone() });
  }

  // ------------------------------------------------------------------ fire ring, kettle, log seat with the axe
  {
    const fx = -0.2,
      fz = 2.7,
      gy = H(fx, fz);
    const fire = G(fx, gy, fz);
    const sgeo = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.283 + rnd() * 0.2,
        s = 0.1 + rnd() * 0.05;
      const m = M(sgeo, stone, Math.cos(a) * 0.44, s * 0.35, Math.sin(a) * 0.44, rnd(), rnd() * 6, rnd(), fire);
      m.scale.set(s * (1 + rnd() * 0.4), s * 0.75, s * (1 + rnd() * 0.3));
    }
    const char = pm('char', { color: 0x15110e, roughness: 1 });
    const lg = new THREE.CylinderGeometry(0.045, 0.055, 0.62, 8);
    M(lg, char, 0.02, 0.07, 0.0, Math.PI / 2 - 0.12, 0.5, 0, fire);
    M(lg, char, -0.04, 0.1, 0.03, Math.PI / 2 - 0.1, -0.8, 0, fire);
    M(lg, char, 0.03, 0.14, -0.04, Math.PI / 2 + 0.14, 2.3, 0, fire);
    // embers under the logs
    const emberMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
    for (let i = 0; i < 9; i++) {
      const a = rnd() * 6.28,
        d = rnd() * 0.24;
      const e = M(sgeo, emberMat, Math.cos(a) * d, 0.035 + rnd() * 0.03, Math.sin(a) * d, rnd(), rnd(), rnd(), fire);
      e.scale.setScalar(0.022 + rnd() * 0.03);
      e.castShadow = false;
      e.userData.noAO = true;
    }
    const fl = new THREE.PointLight(0xff6a2a, 0, 6, 1.8);
    fl.position.set(fx, gy + 0.32, fz);
    if (ctx.quality.lights) scene.add(fl);
    Object.assign(out, { emberMat, fireLight: fl, firePos: new THREE.Vector3(fx, gy + 0.2, fz) });
    // blue enamel kettle keeping warm on a flat stone
    const flat = M(sgeo, stone, 0.6, 0.03, 0.12, 0, 0.4, 0, fire);
    flat.scale.set(0.2, 0.05, 0.17);
    const kt = G(0.6, 0.075, 0.12, -0.7, fire);
    const blue = pm('enamelBlue', { color: 0x1d3f7a, roughness: 0.3 });
    M(
      lathe(
        [
          [0.0, 0.0],
          [0.09, 0.0],
          [0.1, 0.02],
          [0.094, 0.09],
          [0.07, 0.13],
          [0.04, 0.142],
          [0.0, 0.146],
        ],
        16,
      ),
      pm('kettle', { color: 0x1d3f7a, roughness: 0.3, side: THREE.DoubleSide }),
      0,
      0,
      0,
      0,
      0,
      0,
      kt,
    );
    M(new THREE.SphereGeometry(0.012, 8, 6), pm('knobBlack', { color: 0x1a1a1a, roughness: 0.5 }), 0, 0.154, 0, 0, 0, 0, kt);
    M(new THREE.CylinderGeometry(0.012, 0.022, 0.1, 8), blue, 0.115, 0.085, 0, 0, 0, -0.75, kt);
    M(new THREE.TorusGeometry(0.075, 0.005, 5, 16, Math.PI), steel, 0, 0.13, 0, 0, 0, 0, kt).castShadow = false;
    out.kettlePos = new THREE.Vector3(fx + 0.6 + 0.1, gy + 0.2, fz + 0.2);

    // log seat with the axe left in it
    const seat = G(-1.2, H(-1.2, 2.55), 2.55, 1.15);
    const sl = M(
      new THREE.CylinderGeometry(0.2, 0.22, 1.25, 14),
      pm('seat', { map: T.bark, bumpMap: T.bark, bumpScale: 3, color: 0xb8947a, roughness: 0.95 }, { moss: 0.55 }),
      0,
      0.17,
      0,
      0,
      0,
      Math.PI / 2,
      seat,
    );
    sl.scale.z = 0.92;
    const ringM2 = pm('ringEnd', { map: T.rings, roughness: 0.85, color: 0xd9c9a8 });
    M(new THREE.CircleGeometry(0.2, 16), ringM2, 0.626, 0.17, 0, 0, Math.PI / 2, 0, seat);
    M(new THREE.CircleGeometry(0.22, 16), ringM2, -0.626, 0.17, 0, 0, -Math.PI / 2, 0, seat);
    const axe = G(0.25, 0.36, 0.02, 0.5, seat);
    axe.rotation.z = -0.55;
    M(new THREE.CylinderGeometry(0.014, 0.018, 0.58, 7), pm('haft', { color: 0xc9a66b, roughness: 0.6 }), 0, 0.27, 0, 0, 0, 0, axe).scale.z = 0.65;
    M(new THREE.BoxGeometry(0.15, 0.085, 0.022), steel, 0.035, 0.02, 0, 0, 0, 0, axe);
    M(new THREE.BoxGeometry(0.03, 0.1, 0.006), pm('edge', { color: 0xd8dde0, roughness: 0.2, metalness: 0.9 }), 0.118, 0.02, 0, 0, 0, 0, axe);
    // split firewood stacked by the big tree
    const fw = G(-1.95, H(-1.95, 3.2), 3.2, 0.9);
    const split = new THREE.CylinderGeometry(0.06, 0.06, 0.42, 3);
    let n = 0;
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 5 - row; i++) {
        M(
          split,
          n++ % 3 === 0 ? woodDark : pm('split', { color: 0xc6a878, roughness: 0.8 }),
          (i - (4 - row) / 2) * 0.115,
          0.05 + row * 0.095,
          (rnd() - 0.5) * 0.04,
          Math.PI / 2,
          0,
          rnd() * 3,
          fw,
        );
      }
  }

  // ------------------------------------------------------------------ washing line: a plaid shirt and a towel
  {
    const a = new THREE.Vector3(-2.02, H(-2.0, 3.45) + 1.75, 3.45),
      b = out.tentPole.clone();
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const p = a.clone().lerp(b, i / 8);
      p.y -= 0.16 * Math.sin((i / 8) * Math.PI);
      pts.push(p);
    }
    M(
      tubeGeo(pts, () => 0.006, 4, 0),
      rope,
      0,
      0,
      0,
    ).castShadow = false;
    const shirtTex = tex(128, 128, (g, w, h) => {
      g.beginPath();
      g.moveTo(34, 6);
      g.lineTo(54, 2);
      g.lineTo(64, 10);
      g.lineTo(74, 2);
      g.lineTo(94, 6);
      g.lineTo(124, 44);
      g.lineTo(108, 58);
      g.lineTo(94, 40);
      g.lineTo(96, 124);
      g.lineTo(32, 124);
      g.lineTo(34, 40);
      g.lineTo(20, 58);
      g.lineTo(4, 44);
      g.closePath();
      g.save();
      g.clip();
      g.fillStyle = '#9c2a22';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 16) {
        g.fillStyle = 'rgba(20,14,14,.55)';
        g.fillRect(i, 0, 7, h);
        g.fillRect(0, i, w, 7);
        g.fillStyle = 'rgba(240,220,160,.35)';
        g.fillRect(i + 11, 0, 1.5, h);
        g.fillRect(0, i + 11, w, 1.5);
      }
      g.fillStyle = 'rgba(0,0,0,.35)';
      g.fillRect(63, 10, 2, 114);
      g.restore();
    });
    const towelTex = tex(64, 128, (g, w, h) => {
      g.fillStyle = '#e6dcc4';
      g.fillRect(4, 0, w - 8, h - 4);
      g.fillStyle = '#3d6a8a';
      g.fillRect(4, 18, w - 8, 9);
      g.fillRect(4, h - 34, w - 8, 9);
      g.fillStyle = '#c9773a';
      g.fillRect(4, 31, w - 8, 3);
    });
    const hang = (t, map, w, h) => {
      const g = new THREE.PlaneGeometry(w, h, 4, 4);
      g.translate(0, -h / 2, 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, 0.03 * Math.sin(p.getX(i) * 14) * (-p.getY(i) / h));
      g.computeVertexNormals();
      const mat = forestPatch(new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }), U, {});
      const i0 = Math.floor(t * 8),
        p0 = pts[i0].clone().lerp(pts[i0 + 1], t * 8 - i0);
      const m = M(g, mat, p0.x, p0.y + 0.01, p0.z, 0, Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2, 0);
      m.userData.dyn = true;
      m.userData.noAO = true;
      return m;
    };
    out.laundry = [hang(0.36, shirtTex, 0.62, 0.62), hang(0.66, towelTex, 0.34, 0.6)];
  }
  return out;
}
