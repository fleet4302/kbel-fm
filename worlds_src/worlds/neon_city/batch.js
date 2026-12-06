// Geometry batcher for neon_city: everything static is written straight into a few big vertex buffers
// (position, normal, uv into an atlas, linear vertex colour), so a whole street is a handful of draw calls.
import * as THREE from 'three';

const _c = new THREE.Color();
const cache = new Map();
/** Linear [r,g,b] for an sRGB hex, optionally scaled (values above 1 are HDR and bloom). */
export const C = (hex, mul = 1) => {
  let v = cache.get(hex);
  if (!v) {
    _c.set(hex);
    v = [_c.r, _c.g, _c.b];
    cache.set(hex, v);
  }
  return mul === 1 ? v : [v[0] * mul, v[1] * mul, v[2] * mul];
};
const WHITE = [1, 1, 1];
const _m = new THREE.Matrix4(),
  _e = new THREE.Euler(),
  _q = new THREE.Quaternion(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(1, 1, 1),
  _v = new THREE.Vector3(),
  _n = new THREE.Vector3(),
  _n3 = new THREE.Matrix3();
// box faces: 4 corners (unit cube, CCW seen from outside) + normal
const FACES = {
  px: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1], [1, 0, 0]],
  nx: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, 0, 0]],
  py: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1], [0, 1, 0]],
  ny: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [0, -1, 0]],
  pz: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [0, 0, 1]],
  nz: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], [0, 0, -1]],
};
const FACE_KEYS = Object.keys(FACES);

export class Batch {
  /** white: uv rect [u0,v0,u1,v1] of a plain white patch in this batch's atlas. */
  constructor(white) {
    this.p = [];
    this.n = [];
    this.u = [];
    this.c = [];
    this.white = white;
  }
  get tris() {
    return this.p.length / 9;
  }
  /** Quad a,b,c,d (CCW from the visible side; a = bottom-left of the uv rect). n: explicit normal/data triple. */
  quad(a, b, c, d, rect, col, n) {
    const r = rect || this.white,
      k = col || WHITE;
    if (!n) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      n = [nx / l, ny / l, nz / l];
    }
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    for (let i = 0; i < 6; i++) {
      this.n.push(n[0], n[1], n[2]);
      this.c.push(k[0], k[1], k[2]);
    }
    this.u.push(r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[1], r[2], r[3], r[0], r[3]);
    return this;
  }
  /**
   * Box centred at (x,y,z). o: { ry, rx, rz, col, rect (all faces), rects: {px,nx,py,ny,pz,nz}, skip: 'ny,py' }.
   */
  box(x, y, z, w, h, d, o = {}) {
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ');
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s);
    _n3.setFromMatrix4(_m);
    const hw = w / 2, hh = h / 2, hd = d / 2;
    for (const key of FACE_KEYS) {
      if (o.skip && o.skip.indexOf(key) >= 0) continue;
      const f = FACES[key];
      const pts = [];
      for (let i = 0; i < 4; i++) {
        _v.set(f[i][0] * hw, f[i][1] * hh, f[i][2] * hd).applyMatrix4(_m);
        pts.push([_v.x, _v.y, _v.z]);
      }
      _n.set(f[4][0], f[4][1], f[4][2]).applyMatrix3(_n3);
      const rect = (o.rects && o.rects[key]) || o.rect;
      this.quad(pts[0], pts[1], pts[2], pts[3], rect, (o.cols && o.cols[key]) || o.col, [_n.x, _n.y, _n.z]);
    }
    return this;
  }
  /** Any BufferGeometry, transformed by a Matrix4; its 0..1 uvs are mapped into rect (or the white patch). */
  geo(g, m, col, rect) {
    const k = col || WHITE;
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, idx = g.index;
    _n3.getNormalMatrix(m);
    const flip = m.determinant() < 0;
    const cnt = idx ? idx.count : pos.count;
    const w = this.white;
    for (let t = 0; t < cnt; t += 3) {
      for (let j = 0; j < 3; j++) {
        const jj = flip ? 2 - j : j;
        const i = idx ? idx.getX(t + jj) : t + jj;
        _v.fromBufferAttribute(pos, i).applyMatrix4(m);
        this.p.push(_v.x, _v.y, _v.z);
        _n.fromBufferAttribute(nor, i).applyMatrix3(_n3).normalize();
        this.n.push(_n.x, _n.y, _n.z);
        this.c.push(k[0], k[1], k[2]);
        if (rect && uv) this.u.push(rect[0] + (rect[2] - rect[0]) * uv.getX(i), rect[1] + (rect[3] - rect[1]) * uv.getY(i));
        else this.u.push((w[0] + w[2]) / 2, (w[1] + w[3]) / 2);
      }
    }
    return this;
  }
  /** Geometry placed with position / euler / scale, then disposed (one-off helper shapes). */
  put(g, x, y, z, o = {}) {
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ');
    _q.setFromEuler(_e);
    const s = o.s || 1;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.clone(), Array.isArray(s) ? new THREE.Vector3(s[0], s[1], s[2]) : new THREE.Vector3(s, s, s));
    this.geo(g, m, o.col, o.rect);
    if (!o.keep) g.dispose();
    return this;
  }
  /** Upright cylinder (or cone when rt != rb) whose base sits at y. */
  cyl(x, y, z, r, h, col, sides = 8, o = {}) {
    const g = new THREE.CylinderGeometry(o.rt === undefined ? r : o.rt, r, h, sides, 1, !!o.open);
    g.translate(0, h / 2, 0);
    return this.put(g, x, y, z, { col, rx: o.rx, ry: o.ry, rz: o.rz, rect: o.rect });
  }
  /** Tube through points [[x,y,z],...] with a low-poly round section. */
  tube(pts, r, col, sides = 5) {
    const ring = (i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const up = Math.abs(t.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const sx = new THREE.Vector3().crossVectors(t, up).normalize();
      const sy = new THREE.Vector3().crossVectors(sx, t).normalize();
      const out = [];
      for (let k = 0; k < sides; k++) {
        const ang = (k / sides) * Math.PI * 2, cs = Math.cos(ang), sn = Math.sin(ang);
        const nx = sx.x * cs + sy.x * sn, ny = sx.y * cs + sy.y * sn, nz = sx.z * cs + sy.z * sn;
        out.push([pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx, ny, nz]);
      }
      return out;
    };
    const k = col || WHITE, w = this.white, u = (w[0] + w[2]) / 2, v = (w[1] + w[3]) / 2;
    let prev = ring(0);
    for (let i = 1; i < pts.length; i++) {
      const cur = ring(i);
      for (let s = 0; s < sides; s++) {
        const s2 = (s + 1) % sides;
        const A = prev[s], B = prev[s2], Cc = cur[s2], D = cur[s];
        for (const P of [A, Cc, B, A, D, Cc]) {
          this.p.push(P[0], P[1], P[2]);
          this.n.push(P[3], P[4], P[5]);
          this.c.push(k[0], k[1], k[2]);
          this.u.push(u, v);
        }
      }
      prev = cur;
    }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * Light field of the street's emissive fixtures. Emitters: { p:[x,y,z], c:[r,g,b] linear, r: reach (m) }.
 * Bucketed along z so a lookup only touches the fixtures that can reach the point.
 */
export class NeonField {
  constructor(cell = 8) {
    this.cell = cell;
    this.list = [];
    this.buckets = new Map();
  }
  add(x, y, z, col, reach) {
    const e = { x, y, z, r: col[0], g: col[1], b: col[2], r2: reach * reach, cut2: reach * reach * 16 };
    this.list.push(e);
    const cut = reach * 4;
    for (let k = Math.floor((z - cut) / this.cell); k <= Math.floor((z + cut) / this.cell); k++) {
      if (!this.buckets.has(k)) this.buckets.set(k, []);
      this.buckets.get(k).push(e);
    }
    return e;
  }
  /** Irradiance at a point with normal n (pass ny = 2 for "no normal": omnidirectional). Writes into out[o..o+2]. */
  sample(x, y, z, nx, ny, nz, out, o) {
    let R = 0, G = 0, B = 0;
    const list = this.buckets.get(Math.floor(z / this.cell));
    if (list) {
      const omni = ny === 2;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        const dx = e.x - x, dy = e.y - y, dz = e.z - z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > e.cut2) continue;
        let wrap = 0.7;
        if (!omni) {
          const ndl = (nx * dx + ny * dy + nz * dz) / (Math.sqrt(d2) + 1e-4);
          wrap = ndl * 0.75 + 0.25;
          if (wrap <= 0) continue;
        }
        const fade = 1 - d2 / e.cut2;
        const a = (wrap * fade * fade) / (1 + d2 / e.r2);
        R += e.r * a;
        G += e.g * a;
        B += e.b * a;
      }
    }
    // soft shoulder: a surface right beside a tube keeps its colour instead of clipping to white
    const k = 1 / (1 + 0.45 * Math.max(R, G, B));
    out[o] = R * k;
    out[o + 1] = G * k;
    out[o + 2] = B * k;
  }
  /** Per-vertex baked light for a geometry: adds the `aBake` attribute. */
  bake(geo) {
    const p = geo.attributes.position.array, n = geo.attributes.normal.array;
    const out = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) this.sample(p[i], p[i + 1], p[i + 2], n[i], n[i + 1], n[i + 2], out, i);
    geo.setAttribute('aBake', new THREE.BufferAttribute(out, 3));
    return geo;
  }
}
