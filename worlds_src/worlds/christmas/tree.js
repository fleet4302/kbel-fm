// Christmas: fir trees built from real fronds (shared by the big tree, the garden firs and the wreaths),
// and everything hung on the big one: lights, baubles, bows, the star, the parcels underneath.
import * as THREE from 'three';
import { makeRnd, clamp, lerp } from '../../kit.js';
import { H, TAU, TREE, n2 } from './shared.js';

/** Collects frond instances; one InstancedMesh for every needle in the world. */
export function makeBoughs(S) {
  const { U, T } = S;
  const list = [];
  const geo = new THREE.PlaneGeometry(1, 1, 6, 2).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
  {
    const p = geo.attributes.position,
      n = geo.attributes.normal;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i);
      p.setY(i, -0.2 * x * x + 0.09 * x * x * x * x - 0.62 * z * z * (0.35 + 0.65 * x));
      v.set(0.3 + 0.25 * x, 0.85, z * 1.5).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
  }
  const mat = new THREE.MeshStandardMaterial({ map: T.bough, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.9, alphaToCoverage: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnowTex = { value: T.boughSnow };
    sh.uniforms.uDust = U.uDust;
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uGust = U.uGust;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uGust;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
        { vec3 ip = instanceMatrix[3].xyz; float ph = ip.x*1.7 + ip.z*2.3 + ip.y*3.1;
          transformed.y += (sin(uTime*1.1 + ph)*.012 + sin(uTime*2.3 + ph*1.7)*.006)*(1. + uGust*5.)*position.x*position.x; }
        #endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uSnowTex; uniform float uDust;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        { float sm = texture2D(uSnowTex, vMapUv).r;
          if (diffuseColor.a < .3) diffuseColor.rgb = vec3(.02,.05,.03);
          float top = gl_FrontFacing ? 1. : .12;
          float sn = smoothstep(.3, .6, sm)*uDust*top;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86,.9,.97), sn);
          diffuseColor.a = max(diffuseColor.a, smoothstep(.25, .5, sm)); }`,
      );
  };
  mat.customProgramCacheKey = () => 'xbough';
  const e = new THREE.Euler(),
    q = new THREE.Quaternion(),
    p = new THREE.Vector3(),
    s = new THREE.Vector3();
  return {
    /** A frond rooted at (x,y,z), pointing along azimuth `az`, pitched up by `pitch`. */
    add(x, y, z, az, pitch, len, wid, tint = 1, roll = 0) {
      const m = new THREE.Matrix4().compose(p.set(x, y, z), q.setFromEuler(e.set(roll, az, pitch, 'YZX')), s.set(len, len, wid));
      list.push([m, tint]);
      return m;
    },
    addMatrix(m, tint = 1) {
      list.push([m, tint]);
    },
    build(parent) {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      const c = new THREE.Color();
      list.forEach(([m, t], i) => {
        im.setMatrixAt(i, m);
        im.setColorAt(i, c.setRGB(t, t, t * 0.96));
      });
      im.castShadow = im.receiveShadow = true;
      im.customDepthMaterial = S.ctx.track(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: T.bough, alphaTest: 0.38 }));
      im.userData.noAO = true;
      im.userData.dyn = true;
      im.frustumCulled = false;
      parent.add(im);
      return im;
    },
  };
}

/** A fir: trunk, dark inner mass, whorls of drooping fronds, pillows of snow on the outer boughs. */
export function fir(S, o) {
  const { B, M, scene, boughs } = S;
  const r = makeRnd(o.seed);
  const { x, z, h, r0 } = o;
  const y0 = H(x, z) - 0.05;
  const skirt = o.skirt !== undefined ? o.skirt : 0.085 * h;
  const prof = (y) => {
    const u = clamp((y - skirt) / (h - skirt));
    return r0 * Math.pow(1 - u, 0.9) * (0.94 + 0.06 * Math.sin(u * 29 + o.seed)) + 0.04;
  };
  // trunk and the dark heart that stops you seeing through
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * h * 0.3, 0.03 * h, h, 9), M.bark);
  trunk.position.set(x, y0 + h / 2, z);
  trunk.castShadow = true;
  scene.add(trunk);
  {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const y = skirt * 0.8 + (i / 12) * (h - skirt * 0.8 - 0.25);
      pts.push(new THREE.Vector2(Math.max(0.02, prof(y) * (i === 0 ? 0.15 : 0.52)), y));
    }
    const g = new THREE.LatheGeometry(pts, 14);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 0.8 + 0.4 * n2(p.getX(i) * 2.2 + o.seed, p.getY(i) * 1.7 + p.getZ(i) * 2.2);
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    const core = new THREE.Mesh(g, M.core);
    core.position.set(x, y0, z);
    core.castShadow = true;
    scene.add(core);
  }
  let y = skirt;
  while (y < h - 0.35) {
    const u = (y - skirt) / (h - skirt),
      rr = prof(y),
      n = Math.max(5, Math.round(5 + rr * 3.6)),
      off = r() * TAU;
    for (let pass = 0; pass < 2; pass++) {
      const cnt = pass ? Math.round(n * 0.75) : n;
      for (let i = 0; i < cnt; i++) {
        const az = off + pass * 0.4 + ((i + (r() - 0.5) * 0.5) / cnt) * TAU;
        const len = rr * (pass ? 0.52 + 0.22 * r() : 0.92 + 0.2 * r());
        const wid = Math.min(1.55, 0.3 + len * 0.52) * (0.85 + 0.3 * r());
        const pitch = lerp(-0.4, 0.62, Math.pow(u, 1.25)) + (r() - 0.5) * 0.2 + (pass ? 0.16 : 0);
        const sr = rr * (pass ? 0.3 : 0.1);
        const bx = x + Math.cos(az) * sr,
          bz = z - Math.sin(az) * sr,
          by = y0 + y + (pass ? lerp(0.24, 0.1, u) : 0) + (r() - 0.5) * 0.1;
        boughs.add(bx, by, bz, az, pitch, len, wid, 0.85 + 0.35 * r(), (r() - 0.5) * 0.3);
        // snow pillows lying on the outer half of the bigger boughs
        if (!pass && o.snow !== false && len > 0.5) {
          const cp = Math.cos(pitch),
            sp = Math.sin(pitch);
          for (let k = 0; k < 2; k++) {
            if (r() > (k ? 0.45 : 0.7)) continue;
            const f = (k ? 0.36 : 0.62) + 0.22 * r(),
              cy = -0.2 * f * f + 0.09 * f * f * f * f,
              side = (r() - 0.5) * wid * 0.35;
            const lx = (f * cp - cy * sp) * len,
              ly = (f * sp + cy * cp) * len + 0.03;
            B.clump('snowTree', bx + Math.cos(az) * lx + Math.sin(az) * side, by + ly, bz - Math.sin(az) * lx + Math.cos(az) * side, Math.min(0.62, len * (0.24 + 0.14 * r())), 0.1 + 0.06 * r(), Math.min(0.5, wid * (0.3 + 0.16 * r())), null, 0, az + (r() - 0.5), pitch - 0.35 * f);
          }
        }
      }
    }
    y += lerp(0.5, 0.26, u) * (h > 7 ? 1 : 0.8);
  }
  // the leader
  for (let i = 0; i < 5; i++) boughs.add(x, y0 + h - 0.5, z, (i / 5) * TAU + o.seed, 1.15, 0.5, 0.3, 1);
  return { prof, y0, skirt };
}

const BULB = [
  [1.0, 0.72, 0.36],
  [1.0, 0.72, 0.36],
  [1.0, 0.72, 0.36],
  [1.0, 0.16, 0.1],
  [0.2, 0.85, 0.3],
  [0.22, 0.42, 1.0],
  [1.0, 0.5, 0.08],
];

export function buildTree(S) {
  const { B, M, scene, glows } = S;
  const r = makeRnd(2412);
  const { x, z, h } = TREE;
  const t = fir(S, { x, z, h, r0: 3.0, seed: 3 });
  const y0 = t.y0;
  const out = (az, rad) => [x + Math.cos(az) * rad, z - Math.sin(az) * rad];
  const facing = (az) => -Math.sin(az); // 1 = straight at the camera

  // ---- four strands of lights wound up the tree
  let idx = 0;
  for (let s = 0; s < 4; s++) {
    let yy = t.skirt + 0.1 + s * 0.12,
      az = (s / 4) * TAU + 0.4;
    while (yy < h - 0.45) {
      const rad = t.prof(yy) * 0.97 + 0.05;
      const step = 0.27 / Math.max(rad, 0.25);
      az += step;
      yy += (1.8 * step) / TAU;
      idx++;
      if (facing(az) < -0.28) continue;
      const [bx, bz] = out(az, rad + (r() - 0.5) * 0.06);
      const c = BULB[Math.floor(r() * BULB.length)];
      glows.push({ p: [bx, y0 + yy - 0.05 + (r() - 0.5) * 0.1, bz], c, size: 0.4, grp: 0, ph: idx, seed: r() });
    }
  }
  // Scalloped strings on the camera-facing boughs. Adjacent beads share a
  // chase phase with their pendant so the music wave follows each swag.
  const gold = [1, 0.57, 0.13], ice = [0.56, 0.9, 1];
  for (const [height, spans] of [[8.65, 1], [6.95, 2], [5.1, 3], [3.1, 4]]) {
    const radius = t.prof(height - 0.5) * 1.15 + 0.13;
    const steps = 16 * spans;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps - 0.5) * 2.48;
      const bx = x + radius * Math.sin(a);
      const by = y0 + height - 0.23 * (1 - Math.cos(TAU * i / 16));
      const bz = z + radius * Math.cos(a);
      const ph = height * 9 + i * 0.55;
      const bead = (dx, dy, size, c) => {
        glows.push({ p: [bx + dx, by + dy, bz], c, size, grp: 0, ph, seed: 0.5 + 0.4 * Math.sin(ph * 0.3) });
      };
      bead(0, 0, i % 4 ? 0.28 : 0.42, gold);
      if (i % 16 !== 8) continue;
      bead(0, -0.1, 0.23, gold);
      bead(0, -0.39, 0.53, ice);
      for (let k = 0; k < 6; k++) {
        const angle = TAU * k / 6;
        for (const d of [0.095, 0.19]) bead(d * Math.sin(angle), -0.39 + d * Math.cos(angle), 0.29, ice);
      }
    }
  }
  // ---- baubles, and a few velvet bows
  const BAUBLE = [0xc8201c, 0xd9a02a, 0xcfd6de, 0x1f4fb0, 0xc8201c, 0xd9a02a, 0x7a1228];
  for (let i = 0; i < 120; i++) {
    const yy = t.skirt + 0.25 + Math.pow(r(), 0.8) * (h - t.skirt - 1.1),
      az = Math.PI * 1.5 + (r() - 0.5) * 3.9,
      rad = t.prof(yy) * (0.9 + 0.08 * r()),
      d = 0.15 + 0.1 * r();
    const [bx, bz] = out(az, rad);
    B.sph('bauble', bx, y0 + yy - 0.14, bz, d, d, d, BAUBLE[Math.floor(r() * BAUBLE.length)]);
  }
  for (let i = 0; i < 16; i++) {
    const yy = t.skirt + 0.5 + r() * (h - t.skirt - 2.2),
      az = Math.PI * 1.5 + (r() - 0.5) * 2.8,
      rad = t.prof(yy) * 0.99 + 0.04;
    const [bx, bz] = out(az, rad);
    const ry = az + Math.PI / 2;
    for (const sg of [-1, 1]) {
      B.sph('paint', bx + Math.cos(ry) * 0.13 * sg, y0 + yy, bz - Math.sin(ry) * 0.13 * sg, 0.28, 0.2, 0.09, 0xb01a1a, 0, ry, sg * 0.35);
      B.box('paint', bx + Math.cos(ry) * 0.07 * sg, y0 + yy - 0.2, bz - Math.sin(ry) * 0.07 * sg, 0.07, 0.3, 0.02, 0xa01616, 0, ry, sg * 0.25);
    }
    B.sph('paint', bx, y0 + yy, bz, 0.1, 0.1, 0.1, 0x8e1414);
  }
  // ---- the star
  const star = new THREE.Group();
  {
    const v = [], colors = [],
      ring = [];
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU + Math.PI / 2,
        rr = k % 2 ? 0.25 : 0.62;
      ring.push([Math.cos(a) * rr, Math.sin(a) * rr, 0]);
    }
    for (let k = 0; k < 10; k++) {
      const a = ring[k],
        b = ring[(k + 1) % 10];
      v.push(...a, ...b, 0, 0, 0.13, ...b, ...a, 0, 0, -0.13);
      const face = k % 2 ? [0.72, 0.38, 0.13] : [1.35, 1.17, 0.92];
      for (let side = 0; side < 2; side++) colors.push(...face, ...face, 1.6, 1.45, 1.3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    M.star.vertexColors = true;
    g.computeVertexNormals();
    const body = new THREE.Mesh(g, M.star);
    body.castShadow = false;
    star.add(body);
    const flare = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uCol: { value: new THREE.Color(1, 0.8, 0.4) }, uAmt: { value: 0 }, uTime: S.U.uTime },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv*2. - 1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `varying vec2 vUv; uniform vec3 uCol; uniform float uAmt, uTime;
          void main(){ float d = length(vUv); float a = atan(vUv.y, vUv.x);
            float rays = pow(abs(cos(a*2.)), 34.) + .55*pow(abs(cos(a*2. + .785)), 60.) + .25*pow(abs(cos(a*4. + uTime*.15)), 20.);
            float g = exp(-d*5.)*.9 + rays*exp(-d*3.2)*.8;
            g *= smoothstep(1., .55, d);
            gl_FragColor = vec4(uCol*g*uAmt, 1.); }`,
      }),
    );
    flare.position.z = 0.2;
    flare.scale.setScalar(4.2);
    flare.userData.noAO = true;
    star.add(flare);
    star.userData.flare = flare.material;
  }
  star.position.set(x, y0 + h + 0.28, z);
  star.userData.dyn = true;
  scene.add(star);
  B.cyl('gold', x, y0 + h - 0.12, z, 0.07, 0.5, 0.07);
  glows.push({ p: [x, y0 + h + 0.28, z + 0.2], c: [1, 0.78, 0.36], size: 1.3, grp: 3, ph: 0, seed: 0.5 });

  // ---- parcels round the foot, each with ribbon and a lid of snow
  const WRAP = [0xb3201c, 0x1f6a3a, 0xd9c9a0, 0x1c4a9a, 0xc79a2a, 0x7a1630, 0xe8e2d6];
  const RIB = [0xe7c45a, 0xf2ece0, 0xb3201c, 0xe7c45a, 0x1f6a3a];
  for (let i = 0; i < 17; i++) {
    const az = Math.PI * 1.5 + (i / 16 - 0.5) * 3.5 + (r() - 0.5) * 0.15,
      rad = 1.05 + r() * 1.55,
      w = 0.38 + r() * 0.5,
      hh = 0.26 + r() * 0.5,
      d = 0.38 + r() * 0.4,
      ry = r() * 3;
    const [gx, gz] = out(az, rad);
    const gy = y0 + 0.04;
    const col = WRAP[i % WRAP.length],
      rc = RIB[i % RIB.length];
    B.push(gx, gy, gz, ry);
    B.rbox('paint', 0, hh / 2, 0, w, hh, d, col);
    B.box('paint', 0, hh / 2, 0, w * 0.16, hh + 0.012, d + 0.012, rc);
    B.box('paint', 0, hh / 2, 0, w + 0.012, hh + 0.012, d * 0.16, rc);
    B.sph('paint', 0.07, hh + 0.05, 0, 0.16, 0.1, 0.1, rc, 0, 0, 0.5);
    B.sph('paint', -0.07, hh + 0.05, 0, 0.16, 0.1, 0.1, rc, 0, 0, -0.5);
    if (r() < 0.7) B.lump('snow', (r() - 0.5) * w * 0.3, hh + 0.02, (r() - 0.5) * d * 0.3, w * 0.8, 0.12, d * 0.8);
    B.pop();
  }
  return { star, y0 };
}

/** Wreath of fronds with a red bow, in the frame currently pushed on the builder (facing +z). */
export function wreath(S, lx, ly, lz, rad) {
  const { B, boughs } = S;
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
  const n = 14;
  for (let i = 0; i < n; i++) {
    const th = (i / n) * TAU;
    const len = rad * 1.05,
      wid = rad * 0.75;
    const m = new THREE.Matrix4()
      .copy(B.top())
      .multiply(new THREE.Matrix4().makeTranslation(lx, ly, lz))
      .multiply(new THREE.Matrix4().makeRotationZ(th))
      .multiply(new THREE.Matrix4().makeTranslation(rad, -len / 2, 0.02 + (i % 2) * 0.012))
      .multiply(basis)
      .multiply(new THREE.Matrix4().makeScale(len, len, wid));
    boughs.addMatrix(m, 1.25);
  }
  for (const sg of [-1, 1]) {
    B.sph('paint', lx + sg * rad * 0.34, ly - rad * 0.95, lz + 0.07, rad * 0.75, rad * 0.5, 0.07, 0xb3201c, 0, 0, sg * 0.4);
    B.box('paint', lx + sg * rad * 0.2, ly - rad * 1.45, lz + 0.06, rad * 0.2, rad * 0.8, 0.02, 0xa01818, 0, 0, sg * 0.22);
  }
  B.sph('paint', lx, ly - rad * 0.95, lz + 0.09, rad * 0.3, rad * 0.3, 0.08, 0x8e1414);
}
