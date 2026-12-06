// Coast: the lookout as somebody left it this morning. A two-tone camper with its side door open and the roof
// popped, two chairs and a table by a fire ring, boards, a wetsuit on the line, festoon lights, the rope fence.
import * as THREE from 'three';
import { tex, makeRnd, rbox, softDot, hash01 } from '../../kit.js';
import { H, CAMP, FIRE, GLSL_SST } from './shared.js';

const PAL_COLS = {
  orange: '#d9622b',
  cream: '#efe6d0',
  rubber: '#1b1b1d',
  white: '#f3f1ea',
  steel: '#a9aeb3',
  wood: '#8c6b49',
  drift: '#b9aa94',
  dark: '#3f2e22',
  teal: '#2c8f8b',
  yellow: '#ecbb3c',
  navy: '#23365c',
  red: '#b8392d',
  black: '#0c0c0e',
  stone: '#7b756c',
  green: '#3e5c3b',
  pink: '#dd8f8c',
  sky: '#7fb6d8',
  char: '#211d1a',
  rope: '#c9b48a',
  mustard: '#c9962e',
};
const PAL_KEYS = Object.keys(PAL_COLS);

export function buildCamp(S) {
  const { scene, ctx, U } = S;
  const Q = ctx.quality;
  const out = {};
  const postTops = [];
  const palTex = tex(PAL_KEYS.length * 4, 4, (g) => {
    PAL_KEYS.forEach((k, i) => {
      g.fillStyle = PAL_COLS[k];
      g.fillRect(i * 4, 0, 4, 4);
    });
  });
  palTex.magFilter = palTex.minFilter = THREE.NearestFilter;
  palTex.generateMipmaps = false;
  const PAL = new THREE.MeshStandardMaterial({ map: palTex, roughness: 0.82 });
  const GLOSS = new THREE.MeshStandardMaterial({ map: palTex, roughness: 0.3 });
  /** paint a geometry with one palette colour (sets every uv to that cell) */
  const pal = (geo, name) => {
    const n = geo.attributes.position.count,
      uv = new Float32Array(n * 2),
      u = (PAL_KEYS.indexOf(name) + 0.5) / PAL_KEYS.length;
    for (let i = 0; i < n; i++) {
      uv[i * 2] = u;
      uv[i * 2 + 1] = 0.5;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return geo;
  };
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const UP = new THREE.Vector3(0, 1, 0),
    va = new THREE.Vector3(),
    vb = new THREE.Vector3();
  /** a rod between two points */
  const tube = (parent, col, ax, ay, az, bx, by, bz, r, mat = PAL, seg = 6) => {
    va.set(ax, ay, az);
    vb.set(bx, by, bz);
    const len = va.distanceTo(vb);
    const m = new THREE.Mesh(pal(new THREE.CylinderGeometry(r, r, len, seg), col), mat);
    m.position.copy(va).add(vb).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(UP, vb.sub(va).normalize());
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const G = (x, z, ry = 0) => {
    const g = new THREE.Group();
    g.position.set(x, H(x, z), z);
    g.rotation.y = ry;
    scene.add(g);
    return g;
  };
  const stripes = (cols, n, w = 64, h = 64, vertical = true) =>
    tex(w, h, (g) => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = cols[i % cols.length];
        if (vertical) g.fillRect((i * w) / n, 0, w / n + 1, h);
        else g.fillRect(0, (i * h) / n, w, h / n + 1);
      }
      // weave and sun-fade
      const r = makeRnd(5);
      for (let i = 0; i < 400; i++) {
        g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.05})`;
        g.fillRect(r() * w, r() * h, 1 + r() * 6, 1);
      }
    });
  const cloth = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.95, side: THREE.DoubleSide, ...extra });

  // =================================================================== the van
  const van = G(CAMP.x - 2.4, CAMP.z - 1.2, -0.45);
  {
    const ex = (pts, depth) => {
      const s = new THREE.Shape();
      pts.forEach((p, i) => {
        if (i === 0) s.moveTo(p[0], p[1]);
        else if (p.length === 4) s.quadraticCurveTo(p[0], p[1], p[2], p[3]);
        else s.lineTo(p[0], p[1]);
      });
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 3, curveSegments: 8 });
      g.translate(0, 0, -depth / 2);
      return g;
    };
    const W = 1.6; // body width before the bevel
    add(
      van,
      pal(
        ex(
          [
            [-2.12, 0.44],
            [1.98, 0.44],
            [2.2, 0.44, 2.2, 0.66],
            [2.2, 1.22],
            [-2.2, 1.22],
            [-2.2, 0.62],
            [-2.2, 0.44, -2.12, 0.44],
          ],
          W,
        ),
        'orange',
      ),
      GLOSS,
    );
    add(
      van,
      pal(
        ex(
          [
            [-2.2, 1.2],
            [2.2, 1.2],
            [2.03, 1.8],
            [1.98, 1.98, 1.78, 1.98],
            [-1.9, 1.98],
            [-2.2, 1.98, -2.2, 1.7],
          ],
          W,
        ),
        'cream',
      ),
      GLOSS,
    );
    const ZS = W / 2 + 0.072; // side skin
    add(van, pal(rbox(4.34, 0.05, 1.79, 0.02), 'cream'), GLOSS, 0, 1.215, 0); // belt line
    add(van, pal(rbox(4.0, 0.04, 1.8, 0.02), 'cream'), GLOSS, -0.06, 1.93, 0); // gutter
    add(van, pal(rbox(4.2, 0.1, 1.5, 0.03), 'char'), PAL, 0, 0.42, 0); // underside
    // bumpers, plate
    add(van, pal(rbox(0.12, 0.15, 1.86, 0.05), 'white'), GLOSS, 2.3, 0.52, 0);
    add(van, pal(rbox(0.12, 0.15, 1.86, 0.05), 'white'), GLOSS, -2.3, 0.52, 0);
    add(van, pal(rbox(0.02, 0.11, 0.34, 0.01), 'yellow'), PAL, 2.37, 0.52, 0);
    // nose: the cream V, badge, headlights, indicators
    {
      const v = new THREE.Shape();
      v.moveTo(-0.78, 1.2);
      v.lineTo(0.78, 1.2);
      v.quadraticCurveTo(0.5, 0.9, 0.12, 0.66);
      v.quadraticCurveTo(0, 0.6, -0.12, 0.66);
      v.quadraticCurveTo(-0.5, 0.9, -0.78, 1.2);
      add(van, pal(new THREE.ShapeGeometry(v, 10), 'cream'), GLOSS, 2.276, 0, 0, 0, Math.PI / 2, 0);
      add(van, pal(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 20), 'steel'), GLOSS, 2.285, 0.98, 0, 0, 0, Math.PI / 2);
      add(van, pal(new THREE.TorusGeometry(0.1, 0.012, 5, 18), 'white'), GLOSS, 2.3, 0.98, 0, 0, Math.PI / 2, 0);
      for (const z of [-0.56, 0.56]) {
        add(van, pal(new THREE.CylinderGeometry(0.135, 0.135, 0.05, 18), 'steel'), GLOSS, 2.27, 0.9, z, 0, 0, Math.PI / 2);
        const lens = add(van, pal(new THREE.SphereGeometry(0.115, 14, 10), 'white'), GLOSS, 2.275, 0.9, z);
        lens.scale.set(0.45, 1, 1);
        add(van, pal(rbox(0.03, 0.06, 0.12, 0.02), 'yellow'), GLOSS, 2.27, 1.13, z * 1.12);
      }
    }
    // wheels
    for (const x of [-1.28, 1.3])
      for (const z of [-0.78, 0.78]) {
        add(van, pal(new THREE.CylinderGeometry(0.335, 0.335, 0.21, 20), 'rubber'), PAL, x, 0.335, z, Math.PI / 2, 0, 0);
        add(van, pal(new THREE.CylinderGeometry(0.2, 0.21, 0.225, 16), 'cream'), GLOSS, x, 0.335, z, Math.PI / 2, 0, 0);
        const cap = add(van, pal(new THREE.SphereGeometry(0.11, 12, 8), 'steel'), GLOSS, x, 0.335, z + Math.sign(z) * 0.1);
        cap.scale.set(1, 1, 0.45);
        add(van, pal(new THREE.CircleGeometry(0.43, 18, 0, Math.PI), 'black'), PAL, x, 0.36, Math.sign(z) * (ZS + 0.004), 0, z > 0 ? 0 : Math.PI, 0);
      }
    // glass: one picture for every pane, lit from inside after dark
    const paneTex = (lit) =>
      tex(128, 64, (g, w, h) => {
        if (lit) {
          const gr = g.createLinearGradient(0, 0, 0, h);
          gr.addColorStop(0, '#ffcf8a');
          gr.addColorStop(1, '#e8893a');
          g.fillStyle = gr;
          g.fillRect(0, 0, w, h);
          g.fillStyle = 'rgba(120,50,20,0.75)';
          g.fillRect(0, 0, w * 0.26, h);
          g.fillRect(w * 0.8, 0, w * 0.2, h);
        } else {
          const gr = g.createLinearGradient(0, 0, w, h);
          gr.addColorStop(0, '#31424e');
          gr.addColorStop(0.5, '#162028');
          gr.addColorStop(1, '#2a3944');
          g.fillStyle = gr;
          g.fillRect(0, 0, w, h);
          g.fillStyle = '#b5553a'; // curtains pushed to the sides
          g.fillRect(0, 0, w * 0.26, h);
          g.fillRect(w * 0.8, 0, w * 0.2, h);
          g.strokeStyle = 'rgba(60,20,10,0.5)';
          for (let x = 3; x < w * 0.26; x += 6) {
            g.beginPath();
            g.moveTo(x, 0);
            g.lineTo(x + 1, h);
            g.stroke();
          }
          g.fillStyle = 'rgba(200,225,240,0.2)';
          g.beginPath();
          g.moveTo(w * 0.42, 0);
          g.lineTo(w * 0.62, 0);
          g.lineTo(w * 0.44, h);
          g.lineTo(w * 0.3, h);
          g.fill();
        }
        g.strokeStyle = lit ? '#000' : '#0b0d0f';
        g.lineWidth = 5;
        g.strokeRect(0, 0, w, h);
      });
    const paneMat = new THREE.MeshStandardMaterial({ map: paneTex(false), emissiveMap: paneTex(true), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.12 });
    out.paneMat = paneMat;
    const pane = (x, y, w, h, z, ry = 0) => add(van, new THREE.PlaneGeometry(w, h), paneMat, x, y, z, 0, ry, 0);
    pane(1.2, 1.58, 0.74, 0.5, ZS + 0.003); // cab door, near side
    pane(-1.5, 1.58, 0.9, 0.5, -(ZS + 0.003), Math.PI);
    pane(-0.4, 1.58, 0.9, 0.5, -(ZS + 0.003), Math.PI);
    pane(1.2, 1.58, 0.74, 0.5, -(ZS + 0.003), Math.PI);
    pane(-2.275, 1.6, 1.1, 0.42, 0, -Math.PI / 2); // tailgate
    // windscreen: two raked panes
    const screenTex = tex(128, 64, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, '#3b5364');
      gr.addColorStop(0.55, '#17222b');
      gr.addColorStop(1, '#2f4452');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(210,230,245,0.22)';
      g.beginPath();
      g.moveTo(w * 0.1, 0);
      g.lineTo(w * 0.36, 0);
      g.lineTo(w * 0.2, h);
      g.lineTo(0, h);
      g.fill();
      g.strokeStyle = '#0b0d0f';
      g.lineWidth = 5;
      g.strokeRect(0, 0, w, h);
      g.fillStyle = '#e7c35a'; // a parking permit and an air freshener
      g.fillRect(w * 0.78, h * 0.72, 12, 9);
    });
    const screenMat = new THREE.MeshStandardMaterial({ map: screenTex, roughness: 0.1, emissive: 0xffb060, emissiveIntensity: 0 });
    out.screenMat = screenMat;
    for (const z of [-0.39, 0.39]) {
      const p = add(van, new THREE.PlaneGeometry(0.72, 0.52), screenMat, 2.125, 1.52, z, 0, Math.PI / 2, 0);
      p.rotation.set(0, Math.PI / 2, 0);
      p.rotateX(-0.27);
      tube(van, 'black', 2.2, 1.27, z - 0.25, 2.15, 1.48, z + 0.1, 0.008); // wiper
    }
    // mirrors
    for (const z of [-1, 1]) {
      tube(van, 'steel', 1.72, 1.42, z * ZS, 1.8, 1.5, z * (ZS + 0.2), 0.012, GLOSS);
      add(van, pal(new THREE.CylinderGeometry(0.085, 0.085, 0.025, 14), 'steel'), GLOSS, 1.8, 1.52, z * (ZS + 0.22), Math.PI / 2, 0, 0.3);
    }
    // seams and handles on the near side; the sliding door stands open
    const seam = (x, y0, y1) => add(van, pal(new THREE.BoxGeometry(0.014, y1 - y0, 0.01), 'char'), PAL, x, (y0 + y1) / 2, ZS + 0.002);
    seam(0.78, 0.5, 1.92);
    seam(1.68, 0.5, 1.92);
    add(van, pal(rbox(0.11, 0.028, 0.03, 0.01), 'steel'), GLOSS, 0.92, 1.12, ZS + 0.015);
    // the opening: a picture of the inside (bench, blanket, a hanging lamp), plus real things spilling out of it
    const inTex = (lit) =>
      tex(256, 256, (g, w, h) => {
        const k = lit ? 1 : 0;
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, lit ? '#b0703a' : '#1a1512');
        gr.addColorStop(1, lit ? '#5a2f16' : '#0c0a09');
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
        // far wall: window with the sea in it by day
        g.fillStyle = lit ? '#2a1a12' : '#5f8fa4';
        g.fillRect(w * 0.16, h * 0.14, w * 0.5, h * 0.2);
        g.fillStyle = lit ? '#8a3a22' : '#b5553a';
        g.fillRect(w * 0.16, h * 0.14, w * 0.1, h * 0.2);
        g.fillRect(w * 0.58, h * 0.14, w * 0.08, h * 0.2);
        // cupboard with enamel mugs on hooks
        g.fillStyle = lit ? '#c98a4a' : '#6e5136';
        g.fillRect(w * 0.7, h * 0.1, w * 0.3, h * 0.62);
        g.fillStyle = lit ? '#7a4a22' : '#3d2c1e';
        g.fillRect(w * 0.73, h * 0.14, w * 0.24, h * 0.03);
        g.fillRect(w * 0.73, h * 0.44, w * 0.24, h * 0.03);
        ['#e9e4d6', '#d9622b', '#7fb6d8'].forEach((c, i) => {
          g.fillStyle = c;
          g.fillRect(w * (0.75 + i * 0.075), h * 0.2, w * 0.05, h * 0.07);
        });
        // bench cushions and a folded blanket
        g.fillStyle = lit ? '#e0a03a' : '#b98a2c';
        g.fillRect(0, h * 0.5, w * 0.7, h * 0.14);
        g.fillStyle = lit ? '#3f9d96' : '#2c7f7b';
        g.fillRect(0, h * 0.4, w * 0.3, h * 0.12);
        g.fillStyle = lit ? '#f0d9b0' : '#cdbb98';
        g.fillRect(w * 0.34, h * 0.42, w * 0.2, h * 0.1);
        g.fillStyle = lit ? '#7a3a1e' : '#4a2c1c';
        g.fillRect(0, h * 0.64, w, h * 0.36);
        for (let i = 0; i < 7; i++) {
          g.fillStyle = i % 2 ? (lit ? '#f2c79a' : '#d7c3a2') : lit ? '#d9622b' : '#b8532a';
          g.fillRect(w * 0.06, h * (0.66 + i * 0.045), w * 0.5, h * 0.035);
        }
        // the lamp
        const lg = g.createRadialGradient(w * 0.42, h * 0.1, 0, w * 0.42, h * 0.1, w * (0.12 + 0.4 * k));
        lg.addColorStop(0, lit ? 'rgba(255,240,200,1)' : 'rgba(230,210,170,0.9)');
        lg.addColorStop(0.12, lit ? 'rgba(255,200,120,0.8)' : 'rgba(120,100,70,0.3)');
        lg.addColorStop(1, 'rgba(255,170,80,0)');
        g.fillStyle = lg;
        g.fillRect(0, 0, w, h);
      });
    const inMat = new THREE.MeshStandardMaterial({ map: inTex(false), emissiveMap: inTex(true), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.9 });
    out.inMat = inMat;
    add(van, new THREE.PlaneGeometry(1.1, 1.42), inMat, -0.4, 1.21, ZS + 0.004);
    add(van, pal(rbox(1.16, 0.05, 0.06, 0.02), 'char'), PAL, -0.4, 1.94, ZS + 0.01);
    add(van, pal(rbox(1.16, 0.06, 0.16, 0.02), 'steel'), PAL, -0.4, 0.49, ZS + 0.06); // sill step
    add(van, pal(rbox(0.5, 0.06, 0.34, 0.03), 'mustard'), PAL, -0.62, 0.55, ZS + 0.06, 0.25, 0.1, 0); // blanket corner hanging out
    // the door itself, slid back along its rail
    add(van, pal(rbox(1.1, 0.72, 0.045, 0.02), 'orange'), GLOSS, -1.52, 0.84, ZS + 0.05);
    add(van, pal(rbox(1.1, 0.72, 0.045, 0.02), 'cream'), GLOSS, -1.52, 1.57, ZS + 0.05);
    pane(-1.52, 1.58, 0.9, 0.5, ZS + 0.076);
    add(van, pal(rbox(2.3, 0.03, 0.03, 0.01), 'steel'), PAL, -1.0, 1.21, ZS + 0.02);
    // pop-top roof: canvas bellows under a lifted lid
    {
      const hx = -1.72,
        fx = 0.52,
        lift = 0.78,
        zr = 0.7,
        y0 = 2.0;
      const lid = add(van, pal(rbox(2.42, 0.07, 1.52, 0.03), 'cream'), GLOSS, 0, 0, 0);
      const a = Math.atan2(lift, fx - hx);
      lid.position.set((hx + fx) / 2 - 0.02, y0 + lift / 2 + 0.04, 0);
      lid.rotation.z = a;
      const p = [],
        uv = [];
      const tri = (A, B, C, ua, ub, uc) => {
        p.push(...A, ...B, ...C);
        uv.push(...ua, ...ub, ...uc);
      };
      for (const s of [-1, 1]) {
        const A = [hx, y0, s * zr],
          B = [fx, y0, s * zr],
          C = [fx, y0 + lift, s * zr];
        if (s > 0) tri(A, B, C, [0, 0], [0.7, 0], [0.7, 1]);
        else tri(A, C, B, [0, 0], [0.7, 1], [0.7, 0]);
      }
      const B0 = [fx, y0, -zr],
        B1 = [fx, y0, zr],
        C0 = [fx, y0 + lift, -zr],
        C1 = [fx, y0 + lift, zr];
      tri(B1, B0, C0, [0.7, 0], [1, 0], [1, 1]);
      tri(B1, C0, C1, [0.7, 0], [1, 1], [0.7, 1]);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      const topTex = (lit) =>
        tex(256, 128, (gg, w, h) => {
          gg.fillStyle = lit ? '#ffb964' : '#d9c8a2';
          gg.fillRect(0, 0, w, h);
          gg.fillStyle = lit ? 'rgba(230,110,40,0.5)' : '#cf6a35';
          gg.fillRect(0, h * 0.86, w, h * 0.14);
          for (let i = 0; i < 9; i++) {
            gg.fillStyle = lit ? 'rgba(120,50,10,0.35)' : 'rgba(120,96,60,0.28)';
            gg.fillRect(0, (i / 9) * h, w, 2); // bellows folds
          }
          gg.fillStyle = lit ? '#ffe2b0' : '#39424a'; // mesh window
          gg.fillRect(w * 0.42, h * 0.2, w * 0.2, h * 0.38);
          gg.fillRect(w * 0.76, h * 0.42, w * 0.18, h * 0.36);
          gg.strokeStyle = lit ? '#b05a1a' : '#b8532a';
          gg.lineWidth = 3;
          gg.strokeRect(w * 0.42, h * 0.2, w * 0.2, h * 0.38);
          gg.strokeRect(w * 0.76, h * 0.42, w * 0.18, h * 0.36);
        });
      const topMat = cloth(topTex(false), { emissiveMap: topTex(true), emissive: 0xffffff, emissiveIntensity: 0 });
      out.topMat = topMat;
      add(van, g, topMat);
    }
  }
  const vanPt = (x, y, z) => van.localToWorld(new THREE.Vector3(x, y, z));
  van.updateMatrixWorld(true);

  // =================================================================== boards
  const boardGeo = (len, wid, col) => {
    const s = new THREE.Shape();
    const L = len / 2,
      W2 = wid / 2;
    s.moveTo(0, -L);
    s.bezierCurveTo(W2 * 1.15, -L * 0.92, W2 * 1.12, L * 0.25, 0, L);
    s.bezierCurveTo(-W2 * 1.12, L * 0.25, -W2 * 1.15, -L * 0.92, 0, -L);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 14 });
    g.translate(0, 0, -0.0175);
    return pal(g, col);
  };
  {
    // longboard leaning on the van by the open door
    const p = vanPt(0.42, 0, 1.1);
    const b = new THREE.Group();
    b.position.set(p.x, H(p.x, p.z) + 1.3, p.z);
    b.rotation.set(-0.19, -0.45, 0.05);
    scene.add(b);
    add(b, boardGeo(2.75, 0.56, 'yellow'), GLOSS);
    add(b, pal(new THREE.BoxGeometry(0.035, 2.6, 0.08), 'red'), GLOSS, 0, 0, 0);
    add(b, pal(new THREE.BoxGeometry(0.01, 0.2, 0.16), 'navy'), PAL, 0, -1.12, -0.09);
    // shortboard on the grass, wax side up, leash still coiled on it
    const s = G(CAMP.x + 0.3, CAMP.z + 3.4, 0.5);
    add(s, boardGeo(1.85, 0.5, 'teal'), GLOSS, 0, 0.07, 0, Math.PI / 2, 0, 0.9);
    add(s, pal(new THREE.TorusGeometry(0.13, 0.014, 5, 18), 'black'), PAL, 0.25, 0.115, -0.2, Math.PI / 2, 0, 0);
    add(s, pal(new THREE.TorusGeometry(0.09, 0.014, 5, 18), 'black'), PAL, 0.27, 0.125, -0.18, Math.PI / 2, 0, 0);
  }

  // =================================================================== chairs, table, the things on it
  const chairCloth = cloth(stripes(['#f1e8d4', '#2c8f8b', '#f1e8d4', '#d9622b'], 8));
  const chairCloth2 = cloth(stripes(['#f1e8d4', '#23365c'], 10));
  const sag = (w, d, drop) => {
    const g = new THREE.PlaneGeometry(w, d, 6, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (w / 2),
        y = p.getY(i) / (d / 2);
      p.setZ(i, -drop * (1 - x * x) * (1 - 0.5 * y * y));
    }
    g.computeVertexNormals();
    return g;
  };
  const chair = (x, z, ry, fab) => {
    const c = G(x, z, ry);
    for (const s of [-0.27, 0.27]) {
      tube(c, 'drift', s, 0.02, 0.24, s, 0.64, -0.22, 0.016);
      tube(c, 'drift', s, 0.02, -0.24, s, 0.64, 0.22, 0.016);
      tube(c, 'drift', s, 0.6, -0.2, s, 1.02, -0.29, 0.016);
      add(c, pal(rbox(0.05, 0.025, 0.52, 0.01), 'wood'), PAL, s, 0.655, 0);
    }
    tube(c, 'drift', -0.27, 0.05, 0.22, 0.27, 0.05, 0.22, 0.012);
    add(c, sag(0.54, 0.44, 0.07), fab, 0, 0.47, 0, -Math.PI / 2, 0, 0);
    add(c, sag(0.54, 0.24, 0.04), fab, 0, 0.88, -0.262, -0.2, 0, 0);
    return c;
  };
  const c1 = chair(FIRE.x - 1.75, FIRE.z + 1.75, 2.36, chairCloth);
  const c2 = chair(FIRE.x + 0.75, FIRE.z + 2.3, -2.83, chairCloth2);
  // a towel thrown over the back of one, a guitar leaning on the other
  {
    const towel = cloth(stripes(['#dd8f8c', '#f3f1ea', '#dd8f8c', '#ecbb3c'], 9, 64, 64, false));
    const g = new THREE.PlaneGeometry(0.46, 1.0, 2, 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      p.setY(i, 1.04 - Math.abs(y) * 0.92);
      p.setZ(i, -0.3 + (y > 0 ? 0.045 : -0.05) + (y > 0 ? 0.04 : -0.1) * Math.abs(y));
    }
    g.computeVertexNormals();
    add(c1, g, towel, 0.04, 0, 0);
    const gt = new THREE.Group();
    gt.position.set(0.42, 0, -0.1);
    gt.rotation.set(-0.28, 0.5, 0.12);
    c2.add(gt);
    const body = (r, y) => {
      const m = add(gt, pal(new THREE.CylinderGeometry(r, r, 0.095, 18), 'mustard'), GLOSS, 0, y, 0, Math.PI / 2, 0, 0);
      return m;
    };
    body(0.19, 0.2);
    body(0.145, 0.42);
    add(gt, pal(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 12), 'black'), PAL, 0, 0.36, 0.002, Math.PI / 2, 0, 0);
    add(gt, pal(new THREE.BoxGeometry(0.05, 0.52, 0.025), 'dark'), PAL, 0, 0.8, 0.035);
    add(gt, pal(new THREE.BoxGeometry(0.07, 0.14, 0.022), 'dark'), PAL, 0, 1.12, 0.03);
  }
  {
    const t = G(FIRE.x - 0.55, FIRE.z + 2.85, 0.12);
    add(t, pal(rbox(0.74, 0.03, 0.46, 0.012), 'wood'), PAL, 0, 0.5, 0);
    for (let i = 0; i < 5; i++) add(t, pal(new THREE.BoxGeometry(0.006, 0.032, 0.46), 'dark'), PAL, -0.3 + i * 0.15, 0.5, 0);
    for (const s of [-0.32, 0.32]) {
      tube(t, 'steel', s, 0, 0.2, s, 0.49, -0.2, 0.012);
      tube(t, 'steel', s, 0, -0.2, s, 0.49, 0.2, 0.012);
    }
    // thermos, two enamel mugs, the radio, a paperback face down, sunglasses
    add(t, pal(new THREE.CylinderGeometry(0.042, 0.045, 0.25, 12), 'green'), GLOSS, -0.26, 0.64, -0.1);
    add(t, pal(new THREE.CylinderGeometry(0.036, 0.042, 0.05, 12), 'steel'), GLOSS, -0.26, 0.79, -0.1);
    for (const [mx, mz, col] of [
      [-0.1, 0.1, 'white'],
      [0.06, -0.12, 'sky'],
    ]) {
      add(t, pal(new THREE.CylinderGeometry(0.04, 0.036, 0.08, 12, 1, true), col), PAL, mx, 0.555, mz);
      add(t, pal(new THREE.CylinderGeometry(0.035, 0.035, 0.005, 12), 'dark'), PAL, mx, 0.585, mz);
      add(t, pal(new THREE.TorusGeometry(0.026, 0.006, 4, 10), col), PAL, mx + 0.045, 0.555, mz, 0, 0, 0);
    }
    add(t, pal(rbox(0.19, 0.03, 0.125, 0.006), 'red'), PAL, -0.12, 0.53, -0.14, 0, 0.4, 0);
    const radio = new THREE.Group();
    radio.position.set(0.24, 0.515, 0.04);
    radio.rotation.y = -0.5;
    t.add(radio);
    add(radio, pal(rbox(0.27, 0.16, 0.085, 0.02), 'teal'), GLOSS, 0, 0.08, 0);
    add(radio, pal(rbox(0.25, 0.02, 0.07, 0.008), 'cream'), GLOSS, 0, 0.165, 0);
    add(radio, pal(new THREE.CylinderGeometry(0.048, 0.048, 0.01, 16), 'char'), PAL, -0.065, 0.08, 0.044, Math.PI / 2, 0, 0);
    const dialMat = new THREE.MeshBasicMaterial({ color: 0xffc070 });
    out.dialMat = dialMat;
    add(radio, new THREE.PlaneGeometry(0.1, 0.035), dialMat, 0.065, 0.105, 0.0435).castShadow = false;
    add(radio, pal(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 10), 'cream'), GLOSS, 0.04, 0.055, 0.046, Math.PI / 2, 0, 0);
    add(radio, pal(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 10), 'cream'), GLOSS, 0.09, 0.055, 0.046, Math.PI / 2, 0, 0);
    tube(radio, 'steel', 0.11, 0.17, -0.02, 0.26, 0.56, -0.06, 0.004, GLOSS, 4);
    out.radio = radio;
  }
  // cooler with a towel on the lid, a bucket, flip-flops kicked off by the step
  {
    const c = G(FIRE.x - 2.9, FIRE.z + 2.6, 0.7);
    add(c, pal(rbox(0.6, 0.32, 0.36, 0.03), 'sky'), GLOSS, 0, 0.18, 0);
    add(c, pal(rbox(0.62, 0.07, 0.38, 0.025), 'white'), GLOSS, 0, 0.375, 0);
    tube(c, 'white', -0.2, 0.41, 0, 0.2, 0.41, 0, 0.014);
    const b = G(FIRE.x + 1.9, FIRE.z + 1.2, 0);
    add(b, pal(new THREE.CylinderGeometry(0.15, 0.12, 0.26, 14, 1, true), 'red'), PAL, 0, 0.13, 0);
    add(b, pal(new THREE.CylinderGeometry(0.143, 0.143, 0.01, 14), 'navy'), GLOSS, 0, 0.2, 0);
    const f = vanPt(-0.2, 0, 1.5);
    const fg = G(f.x, f.z, 0.4);
    for (const [fx, fz, r] of [
      [0, 0, 0.2],
      [0.16, 0.09, -0.5],
    ]) {
      const m = add(fg, pal(new THREE.CylinderGeometry(0.055, 0.055, 0.018, 12), 'navy'), PAL, fx, 0.012, fz, 0, r, 0);
      m.scale.set(1, 1, 2.3);
    }
    // doormat
    const mp = vanPt(-0.4, 0, 1.25);
    const mat = G(mp.x, mp.z, -0.45);
    add(mat, new THREE.PlaneGeometry(0.8, 0.5), cloth(stripes(['#8c6b49', '#b9aa94'], 12)), 0, 0.012, 0, -Math.PI / 2, 0, 0).castShadow = false;
  }

  // =================================================================== fire ring
  {
    const f = G(FIRE.x, FIRE.z, 0);
    const r = makeRnd(42);
    const stoneGeo = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * 6.283 + r() * 0.2;
      const m = add(f, pal(stoneGeo.clone(), i % 3 ? 'stone' : 'drift'), PAL, Math.cos(a) * 0.52, 0.06, Math.sin(a) * 0.52, r(), r() * 3, r());
      m.scale.set(0.13 + r() * 0.06, 0.09 + r() * 0.04, 0.12 + r() * 0.06);
    }
    add(f, pal(new THREE.CircleGeometry(0.47, 16), 'char'), PAL, 0, 0.015, 0, -Math.PI / 2, 0, 0).castShadow = false;
    const emberMat = new THREE.MeshBasicMaterial({ color: 0x331100 });
    out.emberMat = emberMat;
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + 0.3;
      const m = tube(f, 'char', Math.cos(a) * 0.36, 0.05, Math.sin(a) * 0.36, -Math.cos(a) * 0.22, 0.2, -Math.sin(a) * 0.22, 0.05);
      const e = tube(f, 'char', Math.cos(a) * 0.1, 0.105, Math.sin(a) * 0.1, -Math.cos(a) * 0.2, 0.19, -Math.sin(a) * 0.2, 0.052, emberMat);
      e.castShadow = false;
      void m;
    }
    // flames: three crossed cards with a procedural tongue
    const flameMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: U.uTime, uNoise: U.uNoise, uK: { value: 0 } },
      vertexShader: `varying vec2 vUv; varying float vS; void main(){ vUv = uv; vS = position.z*3.1 + modelMatrix[0][0]*5.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 vUv; varying float vS; uniform float uTime, uK; uniform sampler2D uNoise;
        ${GLSL_SST}
        void main(){ vec2 p = vUv; float n = texture2D(uNoise, vec2(p.x*.35 + vS, p.y*.3 - uTime*.42)).r; float n2 = texture2D(uNoise, vec2(p.x*.9 - vS, p.y*.8 - uTime*.9)).g;
          float w = (1. - p.y)*(.42 + .25*n) ; float d = abs(p.x - .5 + (n2 - .5)*.3*p.y);
          float a = sst(w, w*.25, d)*sst(1., .55 + .3*n, p.y + (n - .5)*.5)*sst(0., .08, p.y);
          vec3 c = mix(vec3(1.,.28,.03), vec3(1.,.8,.35), sst(.2,.9,a)*(1. - p.y));
          gl_FragColor = vec4(c*a*uK*1.5, 1.); }`,
    });
    out.flameMat = flameMat;
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.95), flameMat);
      m.position.set(0, 0.52, 0);
      m.rotation.y = (i * Math.PI) / 3 + 0.2;
      m.userData.noAO = true;
      m.userData.dyn = true;
      f.add(m);
    }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(0.9, 64), color: 0xff7a2a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    glow.position.set(0, 0.45, 0);
    glow.scale.setScalar(2.6);
    glow.userData.dyn = true;
    f.add(glow);
    out.fireGlow = glow;
    const fl = new THREE.PointLight(0xff7a30, 0, 14, 1.6);
    fl.position.set(FIRE.x, H(FIRE.x, FIRE.z) + 0.7, FIRE.z);
    scene.add(fl);
    out.fireLight = fl;
    // a stack of split logs and a hatchet in the chopping block
    const w = G(FIRE.x + 1.5, FIRE.z - 0.5, 0.9);
    for (let i = 0; i < 6; i++) {
      const row = i < 3 ? 0 : 1;
      add(w, pal(new THREE.CylinderGeometry(0.07, 0.075, 0.5, 7), i % 2 ? 'wood' : 'drift'), PAL, 0, 0.07 + row * 0.13, ((i % 3) - 1 + row * 0.5) * 0.15, 0, 0, Math.PI / 2);
    }
  }
  out.firePos = new THREE.Vector3(FIRE.x, H(FIRE.x, FIRE.z) + 0.5, FIRE.z);

  // =================================================================== driftwood poles, festoon lights, the washing line
  const poleTop = [];
  for (const [x, z, h, lean] of [
    [FIRE.x - 2.6, FIRE.z - 1.9, 2.5, 0.06],
    [FIRE.x + 1.75, FIRE.z + 1.0, 2.35, -0.05],
  ]) {
    const y = H(x, z);
    tube(scene, 'drift', x, y - 0.2, z, x + lean, y + h * 0.55, z + lean * 0.5, 0.055);
    tube(scene, 'drift', x + lean, y + h * 0.55, z + lean * 0.5, x + lean * 2.2, y + h, z, 0.042);
    for (let i = 0; i < 3; i++) {
      const m = add(scene, pal(new THREE.IcosahedronGeometry(0.13, 0), 'stone'), PAL, x + Math.cos(i * 2.1) * 0.14, y + 0.05, z + Math.sin(i * 2.1) * 0.14);
      m.scale.y = 0.7;
    }
    poleTop.push(new THREE.Vector3(x + lean * 2.2, y + h - 0.04, z));
  }
  {
    const A = vanPt(1.9, 2.0, 0.8),
      B = poleTop[0],
      C = poleTop[1];
    const pts = [],
      bulbs = [];
    const span = (P0, P1, sagY, n) => {
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        const p = new THREE.Vector3().lerpVectors(P0, P1, k);
        p.y -= sagY * 4 * k * (1 - k);
        if (i) pts.push(pts.last, p);
        pts.last = p;
        if (i > 0 && i < n) bulbs.push(p);
      }
    };
    span(A, B, 0.42, 9);
    pts.last = null;
    span(B, C, 0.6, 12);
    pts.last = null;
    span(C, vanPt(2.0, 2.0, 0.8), 0.75, 13);
    for (let i = 0; i + 1 < pts.length; i += 2) if (pts[i] && pts[i + 1]) tube(scene, 'black', pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z, 0.006, PAL, 4).castShadow = false;
    const n = bulbs.length;
    const geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.SphereGeometry(0.055, 8, 6);
    geo.index = base.index;
    geo.setAttribute('position', base.attributes.position);
    const off = new Float32Array(n * 3),
      ph = new Float32Array(n);
    bulbs.forEach((p, i) => {
      off[i * 3] = p.x;
      off[i * 3 + 1] = p.y - 0.05;
      off[i * 3 + 2] = p.z;
      ph[i] = i;
    });
    geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
    geo.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1));
    geo.instanceCount = n;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uOn: { value: 0 }, uEnergy: U.uEnergy, uPulse: U.uPulse },
      vertexShader: `attribute vec3 aOff; attribute float aPh; varying float vPh; uniform float uOn; void main(){ vPh = aPh; gl_Position = projectionMatrix*viewMatrix*vec4(position*vec3(1.,1.35,1.)*(.62 + .38*uOn) + aOff, 1.); }`,
      fragmentShader: `varying float vPh; uniform float uTime, uOn, uEnergy, uPulse;
        void main(){ float h = fract(vPh*.618);
          vec3 tint = h < .62 ? vec3(1., .72, .36) : (h < .8 ? vec3(1., .42, .3) : vec3(.45, .85, .8));
          float wave = .5 + .5*sin(uTime*1.6 - vPh*.55);
          float k = uOn*(2.6 + uEnergy*2.4*wave + 2.2*uPulse) + .5*(1. - uOn);
          gl_FragColor = vec4(mix(vec3(1.5,1.45,1.3), tint, .15 + .85*uOn)*k, 1.); }`,
    });
    out.bulbMat = mat;
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.userData.noAO = true;
    m.userData.dyn = true;
    scene.add(m);
    out.bulbs = bulbs;
    // festoon glow on the ground and the van: one warm point light at the middle of the string
    const pl = new THREE.PointLight(0xffb060, 0, 16, 1.5);
    pl.position.set((B.x + C.x) / 2, B.y - 0.5, (B.z + C.z) / 2 + 1);
    scene.add(pl);
    out.stringLight = pl;
  }
  // washing line from the far pole to the fence: a wetsuit and a towel, moving a little in the wind
  {
    const A = poleTop[0].clone();
    A.y -= 0.55;
    const B = new THREE.Vector3(FIRE.x + 0.4, 0, FIRE.z - 1.7);
    B.y = H(B.x, B.z) + 1.5;
    tube(scene, 'drift', B.x, B.y - 1.7, B.z, B.x + 0.04, B.y + 0.06, B.z, 0.045);
    const N = 8;
    let prev = null;
    const at = (k) => {
      const p = new THREE.Vector3().lerpVectors(A, B, k);
      p.y -= 0.16 * 4 * k * (1 - k);
      return p;
    };
    for (let i = 0; i <= N; i++) {
      const p = at(i / N);
      if (prev) tube(scene, 'rope', prev.x, prev.y, prev.z, p.x, p.y, p.z, 0.006, PAL, 4).castShadow = false;
      prev = p;
    }
    const dir = Math.atan2(-(B.z - A.z), B.x - A.x);
    const suitTex = tex(128, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const body = () => {
        g.beginPath();
        g.moveTo(w * 0.42, h * 0.02); // neck
        g.lineTo(w * 0.58, h * 0.02);
        g.lineTo(w * 0.74, h * 0.07); // shoulder
        g.lineTo(w * 0.96, h * 0.44); // arm hangs down and out
        g.lineTo(w * 0.84, h * 0.47);
        g.lineTo(w * 0.69, h * 0.24);
        g.lineTo(w * 0.67, h * 0.52); // hip
        g.lineTo(w * 0.7, h * 0.98); // leg
        g.lineTo(w * 0.54, h * 0.98);
        g.lineTo(w * 0.5, h * 0.58);
        g.lineTo(w * 0.46, h * 0.98);
        g.lineTo(w * 0.3, h * 0.98);
        g.lineTo(w * 0.33, h * 0.52);
        g.lineTo(w * 0.31, h * 0.24);
        g.lineTo(w * 0.16, h * 0.47);
        g.lineTo(w * 0.04, h * 0.44);
        g.lineTo(w * 0.26, h * 0.07);
        g.closePath();
      };
      g.fillStyle = '#2b3540';
      body();
      g.fill();
      g.save();
      body();
      g.clip();
      g.fillStyle = '#2c8f8b'; // side panels and a chest stripe
      g.fillRect(w * 0.3, h * 0.2, w * 0.07, h * 0.36);
      g.fillRect(w * 0.63, h * 0.2, w * 0.07, h * 0.36);
      g.fillStyle = '#e9e2cf';
      g.fillRect(w * 0.3, h * 0.15, w * 0.4, h * 0.022);
      g.fillStyle = 'rgba(255,255,255,0.1)';
      g.fillRect(w * 0.4, 0, w * 0.07, h);
      g.fillStyle = '#1a2028';
      g.fillRect(w * 0.492, h * 0.03, w * 0.016, h * 0.4); // zip
      g.restore();
    });
    const hang = (k, w, h, mat, sway) => {
      const p = at(k);
      const g = new THREE.PlaneGeometry(w, h, 4, 6);
      g.translate(0, -h / 2, 0);
      const m = new THREE.Mesh(g, mat);
      m.position.copy(p);
      m.rotation.y = dir;
      m.castShadow = false; // it sways, and the sun's shadow map is only redrawn when the sun moves
      m.userData.dyn = true;
      m.userData.sway = sway;
      scene.add(m);
      return m;
    };
    out.laundry = [
      hang(0.3, 0.85, 1.45, cloth(suitTex, { alphaTest: 0.5 }), 1),
      hang(0.66, 0.7, 0.85, cloth(stripes(['#f3f1ea', '#d9622b', '#f3f1ea', '#ecbb3c', '#f3f1ea', '#2c8f8b'], 12, 64, 64, false)), 1.5),
    ];
  }

  // =================================================================== a hurricane lantern hung from the second pole
  {
    const T = poleTop[1];
    tube(scene, 'drift', T.x, T.y - 0.06, T.z, T.x - 0.2, T.y - 0.02, T.z + 0.36, 0.022);
    const l = new THREE.Group();
    l.position.set(T.x - 0.2, T.y - 0.34, T.z + 0.36);
    scene.add(l);
    tube(l, 'steel', 0, 0.29, 0, 0, 0.33, 0, 0.004);
    out.lanternPos = l.position;
    add(l, pal(new THREE.CylinderGeometry(0.055, 0.065, 0.05, 12), 'red'), GLOSS, 0, 0.025, 0);
    add(l, pal(new THREE.CylinderGeometry(0.05, 0.035, 0.05, 12), 'red'), GLOSS, 0, 0.215, 0);
    tube(l, 'steel', 0.058, 0.05, 0, 0.058, 0.2, 0, 0.004);
    tube(l, 'steel', -0.058, 0.05, 0, -0.058, 0.2, 0, 0.004);
    add(l, pal(new THREE.TorusGeometry(0.06, 0.004, 4, 14, Math.PI), 'steel'), GLOSS, 0, 0.23, 0);
    const lm = new THREE.MeshBasicMaterial({ color: 0x554433 });
    out.lanternMat = lm;
    const gl = add(l, new THREE.CylinderGeometry(0.04, 0.045, 0.13, 10), lm, 0, 0.125, 0);
    gl.castShadow = false;
    gl.userData.noAO = true;
  }

  // =================================================================== the rope fence along the edge, a coin telescope
  {
    const edgeZ = (x) => {
      let z = -3;
      while (z > -24 && H(x, z) > 29.4) z -= 0.15;
      return z + 1.25;
    };
    let prev = null;
    for (let x = -9.2; x <= 8.2; x += 1.55) {
      const z = edgeZ(x),
        y = H(x, z),
        lean = (hash01(Math.round(x * 10)) - 0.5) * 0.12;
      const p = add(scene, pal(new THREE.CylinderGeometry(0.055, 0.07, 1.25, 7), hash01(Math.round(x * 7)) > 0.5 ? 'drift' : 'wood'), PAL, x, y + 0.5, z, lean, 0, lean * 0.7);
      void p;
      const top = new THREE.Vector3(x + lean * 0.2, y + 1.0, z);
      postTops.push(new THREE.Vector3(x, y + 1.125, z));
      if (prev)
        for (const dy of [0, -0.42]) {
          let q = null;
          for (let i = 0; i <= 5; i++) {
            const k = i / 5,
              pt = new THREE.Vector3().lerpVectors(prev, top, k);
            pt.y += dy - 0.11 * 4 * k * (1 - k);
            if (q) tube(scene, 'rope', q.x, q.y, q.z, pt.x, pt.y, pt.z, 0.013, PAL, 5);
            q = pt;
          }
        }
      prev = top;
    }
    out.edgeZ = edgeZ;
    const vx = 5.3,
      vz = edgeZ(5.3) + 0.5;
    const v = G(vx, vz, 0.5);
    add(v, pal(new THREE.CylinderGeometry(0.17, 0.2, 0.06, 14), 'steel'), PAL, 0, 0.03, 0);
    add(v, pal(new THREE.CylinderGeometry(0.045, 0.055, 1.2, 10), 'navy'), GLOSS, 0, 0.62, 0);
    const head = new THREE.Group();
    head.position.set(0, 1.32, 0);
    head.rotation.set(0.18, 0, 0);
    v.add(head);
    add(head, pal(rbox(0.3, 0.2, 0.34, 0.07), 'navy'), GLOSS, 0, 0, 0);
    for (const s of [-0.075, 0.075]) {
      add(head, pal(new THREE.CylinderGeometry(0.055, 0.06, 0.2, 12), 'steel'), GLOSS, s, 0, -0.24, Math.PI / 2, 0, 0);
      add(head, pal(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10), 'black'), PAL, s, 0.01, 0.19, Math.PI / 2, 0, 0);
    }
    add(v, pal(rbox(0.1, 0.14, 0.07, 0.015), 'steel'), GLOSS, 0, 0.98, 0.07);
  }

  // a gull that has claimed a fence post
  {
    const pt = postTops[Math.min(postTops.length - 1, 8)];
    const g = new THREE.Group();
    g.position.copy(pt);
    g.rotation.y = 2.3;
    scene.add(g);
    const el = (col, sx, sy, sz, x, y, z, mat = PAL) => {
      const m = add(g, pal(new THREE.SphereGeometry(1, 12, 8), col), mat, x, y, z);
      m.scale.set(sx, sy, sz);
      return m;
    };
    el('white', 0.075, 0.07, 0.15, 0, 0.17, 0);
    el('steel', 0.07, 0.05, 0.16, 0, 0.2, 0.03);
    el('white', 0.045, 0.045, 0.05, 0, 0.27, -0.12);
    el('black', 0.03, 0.02, 0.07, 0, 0.19, 0.2);
    add(g, pal(new THREE.ConeGeometry(0.014, 0.06, 6), 'yellow'), PAL, 0, 0.262, -0.185, -Math.PI / 2, 0, 0);
    tube(g, 'yellow', 0.025, 0, 0, 0.025, 0.11, 0, 0.006, PAL, 4);
    tube(g, 'yellow', -0.025, 0, 0, -0.025, 0.11, 0, 0.006, PAL, 4);
  }
  out.kit = { PAL, GLOSS, pal, add, tube };

  // per-frame: practical lights and the few things that move
  const c = new THREE.Color();
  out.update = (t, dt, env, k) => {
    const { lampOn, energy } = k;
    const flick = 0.82 + 0.1 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1) + 0.08 * Math.sin(t * 13.7);
    const fire = lampOn * (0.85 + 0.25 * energy) * flick + 0.5 * env.pulse * lampOn;
    out.flameMat.uniforms.uK.value = fire;
    out.emberMat.color.setRGB(1, 0.24, 0.03).multiplyScalar(0.12 + 2.6 * lampOn * (0.8 + 0.2 * Math.sin(t * 1.3)));
    out.fireGlow.material.opacity = 0.16 * fire;
    out.fireLight.intensity = Q.lights ? fire * 9 : 0;
    U.uFire.value.setRGB(1, 0.42, 0.12).multiplyScalar(fire * 0.9);
    const warm = lampOn * (0.9 + 0.1 * Math.sin(t * 0.7));
    out.paneMat.emissiveIntensity = warm * 1.5;
    out.inMat.emissiveIntensity = warm * 1.7;
    out.topMat.emissiveIntensity = warm * 0.4;
    out.screenMat.emissiveIntensity = warm * 0.35;
    out.bulbMat.uniforms.uOn.value = lampOn;
    out.stringLight.intensity = lampOn * (3 + 1.6 * energy + 4 * env.pulse);
    out.lanternMat.color.setRGB(1, 0.7, 0.32).multiplyScalar(0.3 + lampOn * 4.5 * flick);
    c.setRGB(1, 0.78, 0.45);
    out.dialMat.color.copy(c).multiplyScalar(0.55 + 1.8 * lampOn + (0.25 + 0.5 * energy) * (0.5 + 0.5 * Math.sin(t * 3.1)) + 2 * env.pulse);
    const gust = U.uGust.value;
    out.laundry.forEach((m, i) => {
      const s = m.userData.sway;
      m.rotation.x = (0.06 + 0.16 * gust) * s * Math.sin(t * (1.1 + i * 0.3) + i * 2) + 0.22 * gust * s;
    });
  };
  return out;
}
