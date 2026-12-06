// Forest: the land, the old trees, understory, ground cover, rocks, logs and the stream.
import * as THREE from 'three';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { GLSL_NOISE, hash01, makeRnd } from '../../kit.js';
import { H, streamX, streamHalf, waterY, n2, fbm, sm, forestPatch, GOBO_SIZE } from './shared.js';

const UP = new THREE.Vector3(0, 1, 0);

/** Tapered tube along a polyline. radius(t) in metres, t 0..1. Carries uv and aMoss. */
export function tubeGeo(pts, radius, sides = 6, moss = 0.12, vScale = 2.6) {
  const n = pts.length,
    pos = [],
    nor = [],
    uv = [],
    ms = [],
    idx = [];
  const tan = new THREE.Vector3(),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    ref = new THREE.Vector3();
  let len = 0;
  for (let j = 0; j < n; j++) {
    const p = pts[j];
    tan
      .copy(pts[Math.min(n - 1, j + 1)])
      .sub(pts[Math.max(0, j - 1)])
      .normalize();
    ref.set(0, 1, 0);
    if (Math.abs(tan.y) > 0.92) ref.set(1, 0, 0);
    a.crossVectors(tan, ref).normalize();
    b.crossVectors(a, tan).normalize();
    if (j > 0) len += p.distanceTo(pts[j - 1]);
    const r = radius(j / (n - 1));
    const uRep = Math.max(1, Math.round((6.283 * radius(0)) / 1.3));
    for (let i = 0; i <= sides; i++) {
      const an = (i / sides) * 6.2832,
        cx = Math.cos(an),
        sy = Math.sin(an);
      const nx = a.x * cx + b.x * sy,
        ny = a.y * cx + b.y * sy,
        nz = a.z * cx + b.z * sy;
      pos.push(p.x + nx * r, p.y + ny * r, p.z + nz * r);
      nor.push(nx, ny, nz);
      uv.push((i / sides) * uRep, len / vScale);
      ms.push(moss);
    }
  }
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < sides; i++) {
      const p0 = j * (sides + 1) + i,
        p1 = p0 + sides + 1;
      idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aMoss', new THREE.Float32BufferAttribute(ms, 1));
  g.setIndex(idx);
  return g;
}

/** An old conifer trunk: buttressed root flare sunk into the soil, slow taper, slight lean. */
function trunkGeo(x, z, r, height, sides, rings, seed) {
  const rnd = makeRnd(seed),
    y0 = H(x, z) - 0.9,
    lobes = 4 + Math.floor(rnd() * 3),
    ph = rnd() * 6.28,
    leanX = (rnd() - 0.5) * 0.05,
    leanZ = (rnd() - 0.5) * 0.05,
    mossAz = 2.2 + rnd() * 1.2;
  const pos = [],
    uv = [],
    ms = [],
    idx = [];
  const uRep = Math.max(2, Math.round((6.283 * r) / 1.25));
  for (let j = 0; j <= rings; j++) {
    const t = j / rings,
      y = height * Math.pow(t, 2.1),
      ya = Math.max(0, y - 0.9); // height above the soil line
    const cx = x + leanX * y + 0.12 * Math.sin(y * 0.16 + ph),
      cz = z + leanZ * y + 0.12 * Math.cos(y * 0.13 + ph);
    for (let i = 0; i <= sides; i++) {
      const an = (i / sides) * 6.2832;
      const fl = Math.exp(-ya / (0.75 * r + 0.3));
      const rr =
        r *
        (1 - 0.34 * t) *
        (1 +
          fl * (0.55 + 0.5 * Math.cos(lobes * an + ph + ya * 0.25)) +
          0.035 * Math.sin(an * 9 + y * 0.8 + ph) +
          0.03 * Math.sin(an * 3 + y * 0.21));
      pos.push(cx + Math.cos(an) * rr, y0 + y, cz + Math.sin(an) * rr);
      uv.push((i / sides) * uRep, y / 2.4);
      ms.push(0.8 * Math.exp(-ya / 1.3) + 0.36 * Math.max(0, Math.cos(an - mossAz)) * Math.exp(-ya / 6));
    }
  }
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < sides; i++) {
      const p0 = j * (sides + 1) + i,
        p1 = p0 + sides + 1;
      idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aMoss', new THREE.Float32BufferAttribute(ms, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  // close the seam: the first and last column share a position, so share the normal as well
  const nr = g.attributes.normal;
  for (let j = 0; j <= rings; j++) {
    const a = j * (sides + 1),
      b = a + sides;
    const nx = nr.getX(a) + nr.getX(b),
      ny = nr.getY(a) + nr.getY(b),
      nz = nr.getZ(a) + nr.getZ(b),
      l = Math.hypot(nx, ny, nz) || 1;
    nr.setXYZ(a, nx / l, ny / l, nz / l);
    nr.setXYZ(b, nx / l, ny / l, nz / l);
  }
  return g;
}

/** Instance collector for alpha cards: matrix from a root point, a growth direction and a facing hint. */
class Cards {
  constructor() {
    this.m = [];
    this.c = [];
  }
  add(p, dir, face, w, len, roll, col) {
    const y = _y.copy(dir).normalize();
    const zf = _z.copy(face).addScaledVector(y, -face.dot(y));
    if (zf.lengthSq() < 1e-5) zf.set(1, 0, 0).addScaledVector(y, -y.x);
    zf.normalize();
    if (roll) zf.applyAxisAngle(y, roll);
    const x = _x.crossVectors(y, zf);
    if (hash01(this.m.length * 3 + 1) < 0.5) x.negate();
    const m = new THREE.Matrix4().makeBasis(x.multiplyScalar(w), y.multiplyScalar(len), zf.multiplyScalar((w + len) * 0.5));
    m.setPosition(p);
    this.m.push(m);
    this.c.push(col);
  }
  build(geo, mat, keep = 1) {
    const ids = [];
    for (let i = 0; i < this.m.length; i++) if (keep >= 1 || hash01(i) < keep) ids.push(i);
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, ids.length));
    im.count = ids.length;
    ids.forEach((id, k) => {
      im.setMatrixAt(k, this.m[id]);
      im.setColorAt(k, this.c[id]);
    });
    im.frustumCulled = false;
    im.userData.noAO = true;
    return im;
  }
}
const _x = new THREE.Vector3(),
  _y = new THREE.Vector3(),
  _z = new THREE.Vector3();

export function buildFlora(S) {
  const { ctx, scene, U, T, CAM } = S;
  const Q = ctx.quality;
  const rnd = makeRnd(4101);
  const col = new THREE.Color();
  const out = {};

  // ---------------------------------------------------------------- ground
  {
    const xs = [],
      zs = [];
    for (let i = 0; i <= 120; i++) {
      const t = i / 120 - 0.5;
      xs.push(1 + Math.sign(t) * Math.pow(Math.abs(t) * 2, 1.7) * 34);
    }
    for (let j = 0; j <= 150; j++) {
      const t = j / 150;
      zs.push(13.5 - Math.pow(t, 1.75) * 92);
    }
    const nx = xs.length,
      nz = zs.length,
      pos = new Float32Array(nx * nz * 3),
      colr = new Float32Array(nx * nz * 3),
      uv = new Float32Array(nx * nz * 2),
      idx = [];
    const duff = new THREE.Color(0x96643c),
      soil = new THREE.Color(0x4e3a2a),
      moss = new THREE.Color(0x4c7a24),
      mossB = new THREE.Color(0x86ad30),
      bed = new THREE.Color(0x7a6a4c),
      bedD = new THREE.Color(0x3a4630),
      ash = new THREE.Color(0x6a6660);
    let k = 0;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++, k++) {
        const x = xs[i],
          z = zs[j],
          y = H(x, z);
        pos.set([x, y, z], k * 3);
        uv.set([x / 2.3, z / 2.3], k * 2);
        const d = Math.abs(x - streamX(z)),
          hw = streamHalf(z);
        const m1 = fbm(x * 0.45 + 3, z * 0.45),
          m2 = n2(x * 1.9, z * 1.9);
        col.copy(duff).lerp(soil, sm(0.35, 0.75, n2(x * 0.8 + 9, z * 0.8)));
        const mossK = sm(0.38, 0.6, m1 * 0.75 + 0.45 * (1 - sm(hw, hw + 4.5, d)) + (m2 - 0.5) * 0.25);
        col.lerp(_c.copy(moss).lerp(mossB, m2), mossK * 0.92);
        const wetK = 1 - sm(hw * 0.75, hw * 1.25, d);
        col.lerp(_c.copy(bed).lerp(bedD, sm(0.2, 0.7, n2(x * 2.6, z * 1.1))), wetK);
        const fire = 1 - sm(0.3, 0.75, Math.hypot(x + 0.2, z - 2.7));
        col.lerp(ash, fire * 0.85);
        const pitch = 1 - sm(0.9, 1.7, Math.hypot((x + 1.3) * 0.9, z - 0.3));
        col.lerp(duff, pitch * 0.6);
        colr.set([col.r, col.g, col.b], k * 3);
      }
    for (let j = 0; j < nz - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i,
          b = a + 1,
          c = a + nx,
          d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mat = forestPatch(
      new THREE.MeshStandardMaterial({ vertexColors: true, map: T.floor, bumpMap: T.floor, bumpScale: 1.0, roughness: 0.96 }),
      U,
      {},
    );
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.userData.dyn = true;
    scene.add(m);
  }

  // ---------------------------------------------------------------- trees
  const trees = [
    // x, z, radius  (hand placed: they frame the view)
    [-2.75, 4.3, 1.12],
    [4.55, -1.4, 1.22],
    [-3.7, -6.6, 0.98],
    [4.9, -10.5, 0.92],
    [-2.6, -15.5, 0.82],
    [3.6, -19, 0.95],
    [-5.2, -23, 1.1],
    [5.4, -27, 0.85],
    [-1.4, -31, 0.7],
    [-6.5, 0.5, 0.75],
    [7.4, 4.5, 0.9],
    [-7.5, -12, 0.85],
    [8.2, -17, 1.0],
    [1.7, -40, 0.9],
    [-3.5, -44, 0.8],
    [6.0, -38, 0.75],
  ];
  {
    const r2 = makeRnd(77);
    let guard = 0;
    while (trees.length < Q.count(64) + 6 && guard++ < 4000) {
      const z = 6 - Math.pow(r2(), 0.8) * 82,
        x = (r2() - 0.5) * (30 + -z * 0.9),
        r = 0.45 + r2() * 0.55;
      const corridor = z > -34 ? 3.3 + r : 1.2;
      if (Math.abs(x - streamX(z)) < corridor) continue;
      if (Math.hypot(x + 1.3, z - 0.3) < 3.4 || Math.hypot(x + 0.3, z - 3.4) < 3) continue;
      if (Math.hypot(x - CAM.x, z - CAM.z) < 4) continue;
      if (trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < 2.6 + t[2] + r)) continue;
      trees.push([x, z, r]);
    }
  }
  out.trees = trees;
  const barkMat = forestPatch(new THREE.MeshStandardMaterial({ map: T.bark, bumpMap: T.bark, bumpScale: 3.2, color: 0xc88a66, roughness: 0.95 }), U, {
    moss: 0.3,
    mossAttr: true,
  });
  out.barkMat = barkMat;
  const woodGeos = [],
    limbGeos = []; // trunks cast shadows; limbs and stems are too thin to be worth a shadow pass
  const boughs = new Cards();
  const tmp = new THREE.Vector3(),
    dir = new THREE.Vector3(),
    side = new THREE.Vector3();
  const addBough = (base, az, L, droop, cardScale, tubeR, dark) => {
    // a limb that leaves the trunk slightly upward and sags under its own sprays
    const out3 = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const P = (s) =>
      new THREE.Vector3()
        .copy(base)
        .addScaledVector(out3, s * L)
        .addScaledVector(UP, L * (0.22 * s - droop * s * s));
    if (tubeR > 0) {
      const pts = [];
      for (let i = 0; i <= 5; i++) pts.push(P(i / 5));
      pts[0].addScaledVector(out3, -0.5);
      limbGeos.push(tubeGeo(pts, (t) => tubeR * (1 - 0.8 * t) + 0.012, 5, 0.1));
    }
    const n = 4 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const s = 0.3 + (0.7 * (i + rnd() * 0.6)) / n,
        p = P(s);
      dir
        .copy(P(Math.min(1, s + 0.1)))
        .sub(P(s - 0.1))
        .normalize();
      side.crossVectors(dir, UP).normalize();
      const fan = i === n - 1 ? (rnd() - 0.5) * 0.3 : (i % 2 ? 1 : -1) * (0.45 + rnd() * 0.55);
      dir
        .addScaledVector(side, Math.tan(fan))
        .addScaledVector(UP, -0.18 - rnd() * 0.22)
        .normalize();
      const len = (1.25 + rnd() * 1.1) * cardScale * (1 - 0.25 * s);
      col.setHSL(0.27 + rnd() * 0.05, 0.35 + rnd() * 0.2, Math.min(0.95, (0.55 + rnd() * 0.3) * dark));
      boughs.add(p, dir, UP, len * (0.7 + rnd() * 0.2), len, (rnd() - 0.5) * 0.7, col.clone());
    }
  };
  trees.forEach((t, ti) => {
    const [x, z, r] = t,
      d = Math.hypot(x - CAM.x, z - CAM.z),
      near = d < 26;
    const height = 36;
    woodGeos.push(trunkGeo(x, z, r, height, near ? 20 : 9, near ? 26 : 12, 900 + ti * 13));
    const gy = H(x, z);
    const yMax = Math.min(30, 5 + d * 0.8),
      yLow = (ti < 2 ? 4.6 : 3.4) + rnd() * 2.6 + r * 1.5;
    let az = rnd() * 6.28;
    for (let y = yLow; y < yMax; y += 0.75 + rnd() * 0.9) {
      az += 2.4 + (rnd() - 0.5) * 0.9;
      const rr = r * (1 - 0.34 * (y / height)) * 0.92;
      tmp.set(x + Math.cos(az) * rr, gy + y, z + Math.sin(az) * rr);
      const L = (2.3 + rnd() * 2.6) * (0.8 + r * 0.35) * (1 + y * 0.012);
      addBough(tmp, az, L, 0.3 + rnd() * 0.3, 1 + (d > 30 ? 0.45 : 0), d < 30 ? 0.05 + r * 0.05 : 0, 1);
    }
    // a few dead snags low on the big ones
    if (near && r > 0.7)
      for (let i = 0; i < 3; i++) {
        const a = rnd() * 6.28,
          y = 2.2 + rnd() * 3.5,
          L = 0.5 + rnd() * 0.9;
        const p0 = new THREE.Vector3(x + Math.cos(a) * r * 0.8, gy + y, z + Math.sin(a) * r * 0.8);
        const p1 = p0.clone().add(new THREE.Vector3(Math.cos(a) * L, L * 0.25, Math.sin(a) * L));
        limbGeos.push(
          tubeGeo(
            [
              p0,
              p0
                .clone()
                .lerp(p1, 0.5)
                .add(new THREE.Vector3(0, 0.04, 0)),
              p1,
            ],
            (q) => 0.07 * (1 - q * 0.7),
            5,
            0.3,
          ),
        );
      }
  });
  // the owl's perch: one stout dead limb reaching into the light gap
  {
    const [x, z, r] = trees[2];
    const base = new THREE.Vector3(x + r * 0.7, H(x, z) + 7.4, z + 0.2);
    const pts = [
      base,
      base.clone().add(new THREE.Vector3(1.0, 0.25, 0.15)),
      base.clone().add(new THREE.Vector3(2.0, 0.3, 0.3)),
      base.clone().add(new THREE.Vector3(2.9, 0.18, 0.4)),
    ];
    woodGeos.push(tubeGeo(pts, (q) => 0.14 * (1 - q * 0.6), 7, 0.25));
    out.perch = pts[2].clone().add(new THREE.Vector3(0, 0.12, 0));
  }

  // ---------------------------------------------------------------- young hemlocks (small conifers in the understory)
  const saplings = [
    [-2.9, -1.6, 2.6],
    [3.4, 2.6, 2.1],
    [-4.6, -9.5, 3.6],
    [3.3, -6.0, 3.0],
    [-1.9, -19.5, 3.2],
    [5.6, -14, 4.2],
    [-5.5, -4, 3.4],
    [2.9, -24.5, 3.8],
    [-3.4, -27, 3.0],
    [6.4, -6, 2.4],
    [-7.4, -17, 4.4],
    [4.6, -33, 4.0],
  ];
  saplings.forEach(([x, z, hgt]) => {
    const gy = H(x, z),
      top = new THREE.Vector3(x + (rnd() - 0.5) * 0.3, gy + hgt, z + (rnd() - 0.5) * 0.3);
    limbGeos.push(
      tubeGeo(
        [new THREE.Vector3(x, gy - 0.2, z), new THREE.Vector3(x, gy + hgt * 0.5, z).lerp(top, 0.3), top],
        (q) => 0.05 * (1 - q * 0.85) + 0.008,
        5,
        0.05,
      ),
    );
    let az = rnd() * 6;
    for (let y = 0.45; y < hgt; y += 0.22 + rnd() * 0.12) {
      az += 2.4;
      const k = 1 - y / hgt;
      tmp.set(x, gy + y, z).lerp(top, (y / hgt) * (y / hgt));
      addBough(tmp, az, (0.25 + 1.0 * k) * (0.8 + rnd() * 0.4), 0.3, 0.42 + 0.3 * k, 0, 1.25);
    }
  });

  // ---------------------------------------------------------------- vine maples: arching stems, tiers of broad leaves
  const leaves = new Cards();
  const maples = [
    [-3.2, -3.4, 1],
    [3.1, -4.4, 1],
    [-2.4, -11.5, 1.1],
    [4.0, -15.5, 1.2],
    [-4.4, -19, 1.2],
    [3.0, 4.6, 0.8],
    [-5.4, 2.2, 1.0],
    [2.2, -29, 1.3],
    [-2.9, -35, 1.3],
    [6.5, -22, 1.2],
  ];
  maples.forEach(([x, z, sc]) => {
    const gy = H(x, z),
      toward = Math.atan2(0, streamX(z) - x); // lean into the light over the stream
    const stems = 3 + Math.floor(rnd() * 3);
    for (let s = 0; s < stems; s++) {
      const a = toward + (rnd() - 0.5) * 2.6,
        reach = (1.2 + rnd() * 1.6) * sc,
        hgt = (2.2 + rnd() * 1.8) * sc;
      const P = (q) =>
        new THREE.Vector3(x + Math.cos(a) * reach * q * q, gy - 0.1 + (hgt * Math.sin(q * 1.35)) / Math.sin(1.35), z + Math.sin(a) * reach * q * q);
      const pts = [];
      for (let i = 0; i <= 6; i++) pts.push(P(i / 6));
      limbGeos.push(tubeGeo(pts, (q) => 0.035 * sc * (1 - q * 0.8) + 0.006, 5, 0.3));
      const n = 20 + Math.floor(rnd() * 10);
      for (let i = 0; i < n; i++) {
        const q = 0.3 + 0.7 * rnd(),
          p = P(q),
          da = rnd() * 6.283;
        dir.set(Math.cos(da), -0.12 + rnd() * 0.3, Math.sin(da)).normalize();
        const len = (0.6 + rnd() * 0.45) * sc;
        col.setHSL(0.2 + rnd() * 0.07, 0.5 + rnd() * 0.2, 0.62 + rnd() * 0.25);
        leaves.add(p, dir, UP, len, len, (rnd() - 0.5) * 0.9, col.clone());
      }
    }
  });

  // one bark mesh for every trunk, limb and stem
  [woodGeos, limbGeos].forEach((list, k) => {
    // tubes are indexed and trunks are too, but only tubes carry normals up front
    list.forEach((q) => q.attributes.normal || q.computeVertexNormals());
    const g = BGU.mergeGeometries(list, false);
    list.forEach((q) => q.dispose());
    const m = new THREE.Mesh(g, barkMat);
    m.castShadow = k === 0;
    m.receiveShadow = true;
    m.userData.dyn = true;
    m.frustumCulled = false;
    scene.add(m);
  });

  // ---------------------------------------------------------------- card geometry + materials
  const cardGeo = (wSeg, hSeg, shape) => {
    const g = new THREE.PlaneGeometry(1, 1, wSeg, hSeg);
    g.translate(0, 0.5, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) shape(p, i, p.getX(i), p.getY(i));
    g.computeVertexNormals();
    return g;
  };
  const boughMat = forestPatch(new THREE.MeshLambertMaterial({ map: T.bough, alphaTest: 0.32, side: THREE.DoubleSide, alphaToCoverage: true }), U, {
    leaf: 0.75,
    wind: 'card',
    wet: false,
  });
  const boughMesh = boughs.build(
    cardGeo(2, 4, (p, i, x, y) => p.setZ(i, -0.28 * y * y - 0.35 * x * x * y)),
    boughMat,
    Math.max(0.5, Q.instances),
  );
  scene.add(boughMesh);

  const leafMat = forestPatch(new THREE.MeshLambertMaterial({ map: T.leaf, alphaTest: 0.4, side: THREE.DoubleSide, alphaToCoverage: true }), U, {
    leaf: 1.5,
    wind: 'card',
    windAmp: 2.2,
    wet: false,
  });
  scene.add(
    leaves.build(
      cardGeo(2, 3, (p, i, x, y) => p.setZ(i, -0.2 * y * y + 0.25 * x * x)),
      leafMat,
      Math.max(0.6, Q.instances),
    ),
  );

  // ---------------------------------------------------------------- rocks
  const rockGeo = (detail, seed) => {
    const g = BGU.mergeVertices(new THREE.IcosahedronGeometry(1, detail)),
      p = g.attributes.position,
      v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n =
        1 +
        0.22 * Math.sin(v.x * 2.3 + seed) * Math.cos(v.z * 2.7 + seed * 2) +
        0.14 * Math.sin(v.y * 4.1 + v.x * 3.3 + seed) +
        0.07 * Math.sin(v.z * 8 + v.y * 7 + seed * 3);
      v.multiplyScalar(n);
      // bedding: flatten into a few facets
      v.y = Math.sign(v.y) * Math.pow(Math.abs(v.y), 1.25) * 0.72;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  };
  const rockMat = forestPatch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, bumpMap: T.floor, bumpScale: 1.2 }), U, {
    moss: 0.95,
  });
  const rocks = { big: [], small: [] };
  out.streamRocks = [];
  const addRock = (list, x, z, s, sink) => {
    const y = Math.max(H(x, z), list === rocks.small ? -99 : -99) - s * sink;
    col.setHSL(0.08 + rnd() * 0.04, 0.06 + rnd() * 0.06, 0.2 + rnd() * 0.14);
    list.push([x, y, z, s * (0.8 + rnd() * 0.5), s * (0.55 + rnd() * 0.35), s * (0.8 + rnd() * 0.5), rnd() * 6.28, col.clone(), (rnd() - 0.5) * 0.4]);
  };
  // boulders in and beside the stream
  [
    [1.25, 5.2, 0.42],
    [2.9, 3.6, 0.36],
    [0.75, 1.3, 0.5],
    [2.6, -0.6, 0.6],
    [1.0, -3.6, 0.42],
    [2.1, -6.2, 0.7],
    [0.2, -9.5, 0.55],
    [1.6, -12.5, 0.65],
    [0.3, -14.6, 0.8],
    [2.3, -21, 0.7],
    [1.9, 6.9, 0.32],
  ].forEach(([x, z, s]) => {
    col.setHSL(0.09, 0.07, 0.22 + rnd() * 0.1);
    rocks.big.push([
      x,
      waterY(z) + s * 0.08,
      z,
      s * (0.9 + rnd() * 0.4),
      s * 0.62,
      s * (0.9 + rnd() * 0.4),
      rnd() * 6.28,
      col.clone(),
      (rnd() - 0.5) * 0.3,
    ]);
    out.streamRocks.push([x, z, s]);
  });
  [
    [-1.95, 2.3, 0.5],
    [4.0, 4.4, 0.9],
    [-4.6, -5.6, 1.1],
    [5.6, -8, 1.3],
    [-3.3, -13.5, 0.9],
    [5.2, -22, 1.5],
    [-6.5, -29, 1.6],
  ].forEach(([x, z, s]) => addRock(rocks.big, x, z, s, 0.35));
  for (let i = 0; i < 340; i++) {
    const z = 9 - Math.pow(rnd(), 1.3) * 46,
      sx = streamX(z),
      hw = streamHalf(z),
      edge = rnd() < 0.7,
      off = edge ? (rnd() < 0.5 ? -1 : 1) * hw * (0.72 + rnd() * 0.45) : (rnd() - 0.5) * hw * 1.4;
    addRock(rocks.small, sx + off, z, 0.05 + Math.pow(rnd(), 2.2) * 0.2, 0.3);
  }
  // moss hummocks and half-buried stones across the banks, so the floor is never a flat sheet
  for (let i = 0; i < 300; i++) {
    const z = 9 - Math.pow(rnd(), 1.2) * 40,
      sx = streamX(z),
      hw = streamHalf(z),
      x = sx + (rnd() < 0.5 ? -1 : 1) * (hw * 1.4 + Math.pow(rnd(), 1.5) * 9);
    if (Math.hypot(x + 0.2, z - 2.7) < 0.9 || Math.hypot((x + 1.3) * 0.9, z - 0.3) < 1.6 || Math.hypot(x + 0.78, z - 4.35) < 0.75) continue;
    const s = 0.1 + Math.pow(rnd(), 1.8) * 0.34;
    col.setHSL(0.09, 0.08, 0.2 + rnd() * 0.12);
    rocks.small.push([
      x,
      H(x, z) - s * 0.25,
      z,
      s * (1 + rnd() * 0.6),
      s * (0.45 + rnd() * 0.3),
      s * (1 + rnd() * 0.6),
      rnd() * 6.28,
      col.clone(),
      (rnd() - 0.5) * 0.3,
    ]);
  }
  const buildRocks = (list, geo, keep, big) => {
    const items = list.filter((_, i) => keep >= 1 || hash01(i + 5) < keep);
    const im = new THREE.InstancedMesh(geo, rockMat, items.length);
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler();
    items.forEach((it, i) => {
      e.set(it[8], it[6], it[8] * 0.6);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(it[0], it[1], it[2]), q, new THREE.Vector3(it[3], it[4], it[5]));
      im.setMatrixAt(i, m4);
      im.setColorAt(i, it[7]);
    });
    im.castShadow = big;
    im.receiveShadow = true;
    if (!big) im.userData.noAO = true;
    im.frustumCulled = false;
    scene.add(im);
  };
  buildRocks(rocks.big, rockGeo(2, 1.3), 1, true);
  buildRocks(rocks.small, rockGeo(1, 4.1), Q.instances, false);

  // ---------------------------------------------------------------- fallen logs
  const logs = [];
  const logWood = [];
  const ringMat = new THREE.MeshStandardMaterial({ map: T.rings, roughness: 0.9 });
  forestPatch(ringMat, U, { moss: 0.3 });
  const addLog = (a, b, r, sag) => {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const q = i / 10,
        p = a.clone().lerp(b, q);
      p.y += -sag * Math.sin(q * Math.PI) + 0.03 * Math.sin(q * 17);
      pts.push(p);
    }
    logWood.push(tubeGeo(pts, (q) => r * (1 - 0.22 * q) * (1 + 0.05 * Math.sin(q * 23)), 14, 0.34));
    // sawn / snapped ends
    [
      [pts[0], pts[1], r],
      [pts[10], pts[9], r * 0.78],
    ].forEach(([p, p2, rr]) => {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(rr * 0.99, 18), ringMat);
      cap.position.copy(p);
      cap.lookAt(p.clone().multiplyScalar(2).sub(p2));
      cap.castShadow = cap.receiveShadow = true;
      scene.add(cap);
    });
    // broken limb stubs
    for (let i = 0; i < 4; i++) {
      const q = 0.15 + rnd() * 0.7,
        p = pts[Math.round(q * 10)],
        an = rnd() * 3.14,
        L = 0.25 + rnd() * 0.5;
      const d3 = new THREE.Vector3(Math.cos(an) * 0.6, 0.75, Math.sin(an) * 0.6).normalize();
      logWood.push(
        tubeGeo([p.clone(), p.clone().addScaledVector(d3, r + L * 0.5), p.clone().addScaledVector(d3, r + L)], (t) => 0.06 * (1 - t * 0.5), 6, 0.2),
      );
    }
    logs.push({ pts, r });
  };
  // the near one: off the bank, its thin end resting in the stream
  addLog(new THREE.Vector3(0.95, H(0.95, 7.9) + 0.3, 7.9), new THREE.Vector3(2.55, waterY(2.6) + 0.16, 2.6), 0.36, 0.04);
  // a nurse log bridging the stream further up
  addLog(new THREE.Vector3(-2.2, H(-2.2, -8.3) + 0.2, -8.3), new THREE.Vector3(4.2, H(4.2, -10.4) + 0.22, -10.4), 0.44, 0.12);
  out.logs = logs;
  // shed limbs and twigs lying where they fell
  for (let i = 0; i < 90; i++) {
    const big = i < 14,
      z = 8.5 - Math.pow(rnd(), 1.2) * 34,
      sx = streamX(z),
      hw = streamHalf(z),
      x = sx + (rnd() < 0.5 ? -1 : 1) * (hw * 1.25 + rnd() * 8),
      a = rnd() * 6.28,
      L = big ? 1.2 + rnd() * 2 : 0.3 + rnd() * 0.6,
      r = big ? 0.035 + rnd() * 0.035 : 0.01 + rnd() * 0.012;
    if (Math.hypot((x + 1.3) * 0.9, z - 0.3) < 1.7 || Math.hypot(x + 0.5, z - 3.6) < 1.5) continue;
    const pts = [];
    for (let k = 0; k <= 3; k++) {
      const q = k / 3,
        px = x + Math.cos(a) * L * (q - 0.5) + Math.sin(q * 5 + i) * 0.04 * L,
        pz = z + Math.sin(a) * L * (q - 0.5);
      pts.push(new THREE.Vector3(px, H(px, pz) + r * 0.7 + (big ? 0.03 * Math.sin(q * 3.14) : 0), pz));
    }
    logWood.push(tubeGeo(pts, (q) => r * (1 - 0.5 * q), big ? 6 : 4, big ? 0.25 : 0));
  }
  {
    const g = BGU.mergeGeometries(logWood, false);
    logWood.forEach((q) => q.dispose());
    const logMat = forestPatch(new THREE.MeshStandardMaterial({ map: T.bark, bumpMap: T.bark, bumpScale: 3, color: 0xa88468, roughness: 0.95 }), U, {
      moss: 1.0,
      mossAttr: true,
    });
    const m = new THREE.Mesh(g, logMat);
    m.castShadow = m.receiveShadow = true;
    m.userData.dyn = true;
    scene.add(m);
  }

  // ---------------------------------------------------------------- ferns
  const ferns = new Cards();
  const fernAt = (x, y, z, size, n) => {
    const a0 = rnd() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 2.39996 + (rnd() - 0.5) * 0.4,
        tilt = 0.35 + 0.75 * Math.sqrt((i + 0.5) / n) + (rnd() - 0.5) * 0.15;
      dir.set(Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a));
      const len = size * (0.75 + rnd() * 0.45);
      col.setHSL(0.24 + rnd() * 0.08, 0.4 + rnd() * 0.25, 0.68 + rnd() * 0.27);
      ferns.add(tmp.set(x, y, z).clone(), dir, UP, len * 0.3, len, 0, col.clone());
    }
  };
  // foreground: big ones leaning into the bottom corners
  [
    [-1.25, 7.25, 1.25, 13],
    [0.35, 7.5, 1.0, 12],
    [-0.55, 6.3, 0.8, 11],
    [1.55, 6.5, 0.95, 12],
    [-1.75, 5.6, 1.1, 12],
    [0.55, 5.5, 0.7, 10],
    [-1.45, 3.3, 0.95, 12],
    [0.55, 3.9, 0.75, 10],
    [-2.3, 1.9, 1.0, 12],
    [0.3, 0.6, 0.85, 11],
    [-2.6, -1.0, 1.0, 12],
    [3.3, 0.9, 1.1, 12],
    [3.6, -3.2, 1.0, 12],
  ].forEach(([x, z, s, n]) => fernAt(x, H(x, z) - 0.03, z, s, n));
  for (let i = 0; i < 560; i++) {
    const z = 8 - Math.pow(rnd(), 1.25) * 60,
      sx = streamX(z),
      hw = streamHalf(z),
      sideK = rnd() < 0.5 ? -1 : 1,
      off = hw * 1.25 + Math.pow(rnd(), 1.7) * 13,
      x = sx + sideK * off;
    if (Math.hypot(x + 1.3, z - 0.3) < 1.8 || Math.hypot(x + 0.35, z - 3.4) < 1.5) continue;
    if (Math.hypot(x - CAM.x, z - CAM.z) < 2.6) continue;
    if (n2(x * 0.35 + 2, z * 0.35) < 0.36) continue;
    if (trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < t[2] * 1.25)) continue;
    fernAt(x, H(x, z) - 0.03, z, 0.55 + rnd() * 0.6, 8 + Math.floor(rnd() * 5));
  }
  // ferns that took root on the logs
  logs.forEach((lg, li) => {
    for (let i = 0; i < (li ? 7 : 4); i++) {
      const p = lg.pts[1 + Math.floor(rnd() * 8)];
      fernAt(p.x + (rnd() - 0.5) * 0.2, p.y + lg.r * 0.85, p.z + (rnd() - 0.5) * 0.2, 0.4 + rnd() * 0.3, 7);
    }
  });
  const fernMat = forestPatch(new THREE.MeshLambertMaterial({ map: T.fern, alphaTest: 0.35, side: THREE.DoubleSide, alphaToCoverage: true }), U, {
    leaf: 1.1,
    wind: 'frond',
    wet: false,
  });
  const fernGeo = cardGeo(2, 5, (p, i, x, y) => {
    const a = y * 1.35;
    p.setXYZ(i, x, Math.sin(a) / 1.35, -(1 - Math.cos(a)) / 1.35 + 0.35 * Math.abs(x));
  });
  const fernMesh = ferns.build(fernGeo, fernMat, Q.instances);
  scene.add(fernMesh);

  // ---------------------------------------------------------------- sorrel carpets and streamside grass
  {
    const cover = new Cards();
    for (let i = 0; i < 1500; i++) {
      const z = 9 - Math.pow(rnd(), 1.3) * 48,
        sx = streamX(z),
        hw = streamHalf(z),
        x = sx + (rnd() < 0.5 ? -1 : 1) * (hw * 1.3 + Math.pow(rnd(), 1.4) * 10);
      if (Math.hypot(x + 0.2, z - 2.7) < 1.0 || Math.hypot((x + 1.3) * 0.9, z - 0.3) < 1.5) continue;
      if (fbm(x * 0.5 + 11, z * 0.5) < 0.45) continue;
      const y = H(x, z) + 0.05 + rnd() * 0.05,
        a = rnd() * 6.28;
      dir.set(Math.cos(a), 0.1 + rnd() * 0.16, Math.sin(a)).normalize();
      const s = 0.5 + rnd() * 0.6;
      col.setHSL(0.27 + rnd() * 0.06, 0.4, 0.62 + rnd() * 0.3);
      cover.add(tmp.set(x - dir.x * s * 0.5, y, z - dir.z * s * 0.5).clone(), dir, UP, s, s, 0, col.clone());
    }
    const mat = forestPatch(new THREE.MeshLambertMaterial({ map: T.sorrel, alphaTest: 0.4, side: THREE.DoubleSide, alphaToCoverage: true }), U, {
      leaf: 0.6,
      wet: false,
    });
    const im = cover.build(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), mat, Q.instances);
    im.receiveShadow = true;
    scene.add(im);

    const blade = new THREE.PlaneGeometry(0.05, 1, 1, 3);
    blade.translate(0, 0.5, 0);
    const bp = blade.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const t = bp.getY(i);
      bp.setX(i, bp.getX(i) * (1 - t * 0.9));
      bp.setZ(i, t * t * 0.3);
    }
    blade.computeVertexNormals();
    const grass = new Cards();
    for (let i = 0; i < 6000; i++) {
      const z = 9 - Math.pow(rnd(), 1.25) * 36,
        sx = streamX(z),
        hw = streamHalf(z),
        sd = rnd() < 0.5 ? -1 : 1;
      const tuft = rnd() < 0.72;
      const x = sx + sd * (tuft ? hw * (1.0 + rnd() * 0.45) : hw * 1.3 + rnd() * 7);
      if (!tuft && n2(x * 0.9, z * 0.9) < 0.55) continue;
      if (Math.hypot(x + 0.2, z - 2.7) < 1.25) continue;
      const a = rnd() * 6.28,
        tl = 0.1 + rnd() * 0.35;
      dir.set(Math.sin(tl) * Math.cos(a), Math.cos(tl), Math.sin(tl) * Math.sin(a));
      const s = 0.12 + rnd() * 0.22;
      col.setHSL(0.25 + rnd() * 0.06, 0.55, 0.16 + rnd() * 0.14);
      grass.add(new THREE.Vector3(x, H(x, z) - 0.02, z), dir, tmp.set(Math.cos(a), 0, Math.sin(a)), s * 1.1, s, 0, col.clone());
    }
    const gm = forestPatch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), U, { leaf: 0.9, wind: 'frond', windAmp: 5, wet: false });
    scene.add(grass.build(blade, gm, Q.instances));
  }

  // ---------------------------------------------------------------- mushrooms (they glow after dark)
  {
    const capGeo = new THREE.LatheGeometry(
      [
        [0.2, 0.06],
        [0.9, -0.03],
        [1.0, 0.02],
        [0.88, 0.22],
        [0.62, 0.44],
        [0.3, 0.58],
        [0.0, 0.62],
      ].map((p) => new THREE.Vector2(p[0], p[1])),
      12,
    );
    const stemGeo = new THREE.CylinderGeometry(0.16, 0.24, 1, 7);
    stemGeo.translate(0, -0.5, 0);
    const capMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, emissive: 0x000000, side: THREE.DoubleSide });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xd9cfb8, roughness: 0.8, emissive: 0x000000 });
    forestPatch(capMat, U, {});
    const spots = [];
    const cluster = (cx, cy, cz, n, spread, size, onLog) => {
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.28,
          d = Math.sqrt(rnd()) * spread,
          x = cx + Math.cos(a) * d,
          z = cz + Math.sin(a) * d,
          s = size * (0.5 + rnd() * 0.9);
        const y = onLog ? cy : H(x, z);
        spots.push([x, y, z, s, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, 1.2 + rnd() * 1.6]);
      }
    };
    const l0 = logs[0],
      l1 = logs[1];
    cluster(l0.pts[3].x - 0.05, l0.pts[3].y + l0.r * 0.9, l0.pts[3].z, 6, 0.16, 0.06, true);
    cluster(l0.pts[6].x - 0.1, l0.pts[6].y + l0.r * 0.86, l0.pts[6].z, 5, 0.14, 0.05, true);
    cluster(l1.pts[4].x, l1.pts[4].y + l1.r * 0.9, l1.pts[4].z, 7, 0.3, 0.09, true);
    cluster(l1.pts[7].x, l1.pts[7].y + l1.r * 0.86, l1.pts[7].z, 5, 0.25, 0.08, true);
    cluster(-1.55, 0, 5.0, 7, 0.3, 0.06, false);
    cluster(-0.35, 0, 5.6, 5, 0.22, 0.055, false);
    cluster(-2.2, 0, 2.6, 6, 0.3, 0.07, false);
    cluster(2.9, 0, -0.9, 7, 0.35, 0.08, false);
    cluster(-2.7, 0, -6.2, 8, 0.45, 0.1, false);
    cluster(3.6, 0, -9.6, 7, 0.4, 0.1, false);
    cluster(-1.7, 0, -14.6, 8, 0.5, 0.12, false);
    cluster(0.6, 0, 6.4, 4, 0.18, 0.05, false);
    const caps = new THREE.InstancedMesh(capGeo, capMat, spots.length),
      stems = new THREE.InstancedMesh(stemGeo, stemMat, spots.length);
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler();
    const glowPos = [];
    spots.forEach((s, i) => {
      const hgt = s[3] * s[6];
      e.set(s[4], 0, s[5]);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(s[0], s[1] + hgt, s[2]), q, new THREE.Vector3(s[3], s[3], s[3]));
      caps.setMatrixAt(i, m4);
      col.setHSL(0.02 + hash01(i) * 0.06, 0.7, 0.36 + hash01(i + 9) * 0.2);
      caps.setColorAt(i, col);
      m4.compose(new THREE.Vector3(s[0], s[1] + hgt, s[2]), q, new THREE.Vector3(s[3], hgt + 0.03, s[3]));
      stems.setMatrixAt(i, m4);
      glowPos.push(s[0], s[1] + hgt, s[2]);
    });
    caps.castShadow = stems.castShadow = true;
    caps.frustumCulled = stems.frustumCulled = false;
    scene.add(caps, stems);
    out.shroomCap = capMat;
    out.shroomStem = stemMat;
    out.shroomPos = glowPos;
  }

  // ---------------------------------------------------------------- the stream
  {
    const pos = [],
      dep = [],
      idx = [];
    const cols = 14;
    let rows = 0;
    for (let z = 13; z > -70; z -= z > -20 ? 0.33 : 1.2, rows++) {
      const sx = streamX(z),
        hw = streamHalf(z) * 1.3;
      for (let i = 0; i <= cols; i++) {
        const x = sx + (i / cols - 0.5) * 2 * hw,
          y = waterY(z);
        pos.push(x, y, z);
        dep.push(y - H(x, z));
      }
    }
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < cols; i++) {
        const a = j * (cols + 1) + i,
          b = a + 1,
          c = a + cols + 1,
          d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
    g.setIndex(idx);
    const rk = out.streamRocks.slice(0, 8).map(([x, z, s]) => new THREE.Vector3(x, z, s * 1.05));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: U.uTime,
        uRain: U.uRain,
        uGobo: U.uGobo,
        uGoboU: U.uGoboU,
        uGoboV: U.uGoboV,
        uGoboAmt: U.uGoboAmt,
        uKeyDir: U.uKeyDir,
        uKeyCol: U.uKeyCol,
        uFogCol: U.uFogCol,
        uFogDen: U.uFogDen,
        uHaze: U.uHaze,
        uAmb: U.uAmb,
        uRocks: { value: rk },
        uEnergy: U.uEnergy,
      },
      vertexShader: `attribute float aDepth; varying vec3 vWp; varying float vDepth;
        void main(){ vWp = position; vDepth = aDepth; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 vWp; varying float vDepth;
        uniform float uTime, uRain, uGoboAmt, uFogDen, uEnergy; uniform sampler2D uGobo;
        uniform vec3 uGoboU, uGoboV, uKeyDir, uKeyCol, uFogCol, uHaze, uAmb; uniform vec3 uRocks[8];
        ${GLSL_NOISE}
        float hgt(vec2 p){
          vec2 f = vec2(p.x, p.y - uTime*.62);
          return vn(f*vec2(3.1,1.15))*.55 + vn(f*vec2(7.3,2.7) + vec2(uTime*.13, 0.))*.3 + vn(f*vec2(17.,6.) - vec2(0., uTime*.5))*.15;
        }
        float ripples(vec2 p){
          float acc = 0.;
          for (int k = 0; k < 2; k++) {
            vec2 q = p*(2.2 + float(k)*1.3) + float(k)*7.3, c = floor(q), f = fract(q) - .5;
            float h = h21(c + float(k)*3.1), ph = fract(h*7. + uTime*(.7 + h*.5));
            vec2 o = (vec2(h21(c + 1.7), h21(c + 5.3)) - .5)*.5;
            float d = length(f - o), r = ph*.42;
            acc += smoothstep(.05, 0., abs(d - r))*(1. - ph)*step(h, .75);
          }
          return acc;
        }
        void main(){
          vec2 p = vWp.xz; float e = .05;
          float h0 = hgt(p), hx = hgt(p + vec2(e,0.)), hz = hgt(p + vec2(0.,e));
          float rp = ripples(p)*uRain;
          // water piles up and breaks white around the boulders
          float rock = 0.;
          for (int i = 0; i < 8; i++) { float d = length(p - uRocks[i].xy) - uRocks[i].z; rock = max(rock, 1. - smoothstep(0., .34, d)); }
          vec3 N = normalize(vec3(-(hx-h0)/e*(.11 + rock*.08), 1., -(hz-h0)/e*(.11 + rock*.08)) + vec3(rp*.25, 0., rp*.2));
          vec3 V = normalize(cameraPosition - vWp);
          float fres = .04 + .82*pow(1. - max(dot(N,V),0.), 3.);
          vec3 R = reflect(-V, N);
          // what the stream mirrors: dark trunks and canopy, with the bright gap over the water between them
          float gapM = vn(vec2((vWp.x + N.x*1.1)*1.9, vWp.z*.03 + 2.))*.7 + vn(vec2((vWp.x + N.x*1.1)*4.3 + 7., vWp.z*.05))*.3;
          vec3 refl = mix(uAmb*vec3(.2,.32,.2), uHaze*.6, smoothstep(.34,.74,gapM)*(1. - smoothstep(.35, .85, R.y)));
          float gb = mix(1., texture2D(uGobo, vec2(dot(vWp,uGoboU), dot(vWp,uGoboV))/${GOBO_SIZE.toFixed(1)}).r*1.15, uGoboAmt);
          vec3 bed = mix(vec3(.34,.25,.11), vec3(.035,.07,.05), smoothstep(.02, .36, vDepth));
          float caus = smoothstep(.45, .9, vn(p*vec2(8.,5.) + N.xz*3. + vec2(0.,-uTime*.4)));
          vec3 body = bed*(uAmb*.9 + uKeyCol*gb*(.22 + .6*caus));
          vec3 c = mix(body, refl, fres);
          c += uKeyCol*gb*pow(max(dot(R,uKeyDir),0.), 120.)*2.2*smoothstep(.5,.8, vn(p*vec2(38.,13.) - vec2(0.,uTime*1.3)));
          c += uKeyCol*gb*smoothstep(.62,.9, vn(p*vec2(9.,3.) + vec2(0.,-uTime*1.4)))*.03*(1. + 2.5*uEnergy);
          c += (uHaze*.5 + uKeyCol*gb*.4)*fres*smoothstep(.72,.96, vn(vec2(p.x*13. + N.x*2., (p.y - uTime*.9)*.9)))*.8;
          float foamN = vn(vec2(p.x*6., (p.y - uTime*.75)*2.2));
          float foam = smoothstep(.6,.9, foamN)*(1. - smoothstep(.01,.09, vDepth))*.3 + rock*rock*smoothstep(.45,.85, foamN + rock*.3)*.7;
          foam += rp*.5;
          c = mix(c, (uAmb*1.6 + uKeyCol*gb*.5)*vec3(.9,.95,1.), clamp(foam,0.,1.)*.75);
          float a = smoothstep(.0, .06, vDepth)*mix(.82, 1., fres);
          a = max(a, clamp(foam,0.,1.)*.6*smoothstep(-.02,.03,vDepth));
          float dist = length(vWp - cameraPosition);
          c = mix(c, uFogCol, 1. - exp(-uFogDen*uFogDen*dist*dist));
          gl_FragColor = vec4(c, a);
        }`,
    });
    const m = new THREE.Mesh(g, mat);
    m.userData.noAO = true;
    m.userData.dyn = true;
    m.frustumCulled = false;
    m.renderOrder = 1;
    scene.add(m);
  }
  return out;
}
const _c = new THREE.Color();
