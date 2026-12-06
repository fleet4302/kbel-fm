// Aurora: a small static-geometry batcher. Every prop is baked, tinted and merged into a handful of meshes,
// so the whole lived-in clutter costs one draw call per material.
import * as THREE from 'three';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _c = new THREE.Color();

/** Matrix from position, euler rotation (XYZ) and scale. */
export const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));

export class Bucket {
  /** Buckets built with the same `stack` array share one parent transform: `at()` on any of them moves all. */
  constructor({ uv = false, stack = null } = {}) {
    this.geos = [];
    this.uv = uv;
    this.stack = stack || [new THREE.Matrix4()];
  }
  /** Run fn with an extra parent transform. */
  at(m, fn) {
    this.stack.push(new THREE.Matrix4().multiplyMatrices(this.stack[this.stack.length - 1], m));
    fn();
    this.stack.pop();
    return this;
  }
  /** Add a geometry (consumed) under matrix m with one flat colour; a geometry that already has `color` keeps it. */
  add(geo, m, color, uvRect) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    _m.multiplyMatrices(this.stack[this.stack.length - 1], m || new THREE.Matrix4());
    g.applyMatrix4(_m);
    const n = g.attributes.position.count;
    if (_m.determinant() < 0) {
      for (const k of Object.keys(g.attributes)) {
        const a = g.attributes[k],
          it = a.itemSize,
          arr = a.array;
        for (let i = 0; i < n; i += 3)
          for (let j = 0; j < it; j++) {
            const t = arr[(i + 1) * it + j];
            arr[(i + 1) * it + j] = arr[(i + 2) * it + j];
            arr[(i + 2) * it + j] = t;
          }
      }
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.color) {
      _c.set(color === undefined ? 0xffffff : color);
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        a[i * 3] = _c.r;
        a[i * 3 + 1] = _c.g;
        a[i * 3 + 2] = _c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', g.attributes.position);
    out.setAttribute('normal', g.attributes.normal);
    out.setAttribute('color', g.attributes.color);
    if (this.uv) {
      let uv = g.attributes.uv || new THREE.BufferAttribute(new Float32Array(n * 2), 2);
      if (uvRect) {
        const a = uv.array;
        for (let i = 0; i < n; i++) {
          a[i * 2] = uvRect[0] + a[i * 2] * uvRect[2];
          a[i * 2 + 1] = uvRect[1] + a[i * 2 + 1] * uvRect[3];
        }
      }
      out.setAttribute('uv', uv);
    }
    this.geos.push(out);
    return this;
  }
  get triangles() {
    return this.geos.reduce((s, g) => s + g.attributes.position.count / 3, 0);
  }
  /** Merge everything into one mesh. */
  mesh(material) {
    const merged = this.geos.length ? BGU.mergeGeometries(this.geos, false) : new THREE.BufferGeometry();
    this.geos.forEach((g) => g.dispose());
    this.geos = [];
    return new THREE.Mesh(merged, material);
  }
}

// ---------- shape shorthands (each returns a fresh geometry)
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (r0, r1, h, seg = 8, open = false) => new THREE.CylinderGeometry(r0, r1, h, seg, 1, open);
export const ball = (r, ws = 8, hs = 6) => new THREE.SphereGeometry(r, ws, hs);
/** A soft pillow of snow: a flattened sphere whose underside is cut flat. */
export const pillow = (w, h, d, ws = 10, hs = 5) => {
  const g = new THREE.SphereGeometry(0.5, ws, hs, 0, Math.PI * 2, 0, Math.PI * 0.5);
  g.scale(w, h * 2, d);
  return g;
};
/** Extruded 2D outline (points in x,y), depth along z, centred. */
export const prism = (pts, depth) => {
  const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
};
/** Tube along 3D points (array of [x,y,z]). */
export const tube = (pts, r, seg = 5, rs = 12) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), rs, r, seg, false);
