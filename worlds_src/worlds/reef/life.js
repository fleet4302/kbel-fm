// Reef: everything that swims. Schools that stream along closed paths (follow-the-leader with a lag, so they
// bank and bunch like a flock), the little fish that hold station over their coral, a green turtle, moon
// jellies after dark, and the two rare visitors: a manta ray overhead and a whale crossing the surface.
import * as THREE from 'three';
import { hash01, makeRnd, lerp, smooth, clamp } from '../../kit.js';
import { phase } from '../../phase.js';
import { Bag, M, V, TAU, SURF, n3, fbm3, lump, tube, surf, reefPatch, REEF_FRAG } from './shared.js';

const LIT = `
vec3 reefLit(vec3 base, vec3 n, vec3 wp, float shim){
  vec3 v = normalize(cameraPosition - wp);
  float ndl = dot(n, uSunDir)*.5 + .5;
  vec3 col = base*(uAmb*(.75 + .25*n.y) + uSunCol*ndl*ndl*keyMod(wp));
  col += uSunCol*pow(max(dot(n, normalize(uSunDir + v)), 0.), 14.)*shim;
  return applyWater(col, wp);
}`;

export function buildLife(S, garden, boat) {
  const { ctx, scene, U } = S;
  const Q = ctx.quality;
  const rnd = makeRnd(6607);
  const R = (a, b) => a + (b - a) * rnd();
  const out = {};
  const add = (o) => {
    o.frustumCulled = false;
    o.userData.noAO = true;
    o.userData.dyn = true;
    scene.add(o);
    return o;
  };

  // ================================================================ fish (one instanced draw)
  const groups = [];
  {
    const body = surf(7, 6, (u, v, p) => {
      const a = v * TAU,
        hy = 0.19 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.8) * (1 - 0.3 * u) + 0.012,
        hz = hy * 0.42;
      p.set(0.5 - u * 0.95, Math.cos(a) * hy - 0.015 * Math.sin(Math.PI * u), Math.sin(a) * hz);
    });
    const g0 = body.toNonIndexed();
    const pos = Array.from(g0.attributes.position.array),
      nor = Array.from(g0.attributes.normal.array),
      fin = new Array(pos.length / 3).fill(0);
    const tri = (a, b, c) => {
      pos.push(...a, ...b, ...c);
      nor.push(0, 0, 1, 0, 0, 1, 0, 0, 1);
      fin.push(1, 1, 1);
    };
    tri([-0.43, 0, 0], [-0.8, 0.21, 0], [-0.64, 0, 0]);
    tri([-0.43, 0, 0], [-0.64, 0, 0], [-0.8, -0.21, 0]);
    tri([0.16, 0.17, 0], [-0.3, 0.1, 0], [-0.16, 0.3, 0]);
    tri([0.16, 0.17, 0], [-0.16, 0.3, 0], [0.02, 0.27, 0]);
    tri([-0.08, -0.17, 0], [-0.22, -0.27, 0], [-0.32, -0.09, 0]);
    tri([0.2, -0.08, 0.07], [0.02, -0.2, 0.15], [0.06, -0.06, 0.07]);
    tri([0.2, -0.08, -0.07], [0.02, -0.2, -0.15], [0.06, -0.06, -0.07]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aFin', new THREE.Float32BufferAttribute(fin, 1));

    const anem = garden.anemones.find((a) => a.clown);
    const flowHome = (h, kind, o) => Object.assign({ kind: 'hover', c: h.c, r: h.r, n: h.n, name: kind }, o);
    const defs = [
      // name, n, size, colours, pattern, shimmer, path
      { kind: 'school', n: 84, size: 0.2, A: 0x2f8be0, B: 0xf7d32a, pat: 1, shim: 0.5, c: [0.9, 3.6, -2.4], a: [1.9, 0.6, 3.5], f: [1, 2, 1], ph: [0.6, 0.4, 0.6 + Math.PI / 2], period: 62, rad: [0.75, 0.3, 0.75], lag: 3.2, tail: 9 },
      { kind: 'school', n: 120, size: 0.085, A: 0x9fb4c0, B: 0xf2f6f8, pat: 0, shim: 2.2, c: [0.5, 4.55, 1.6], a: [1.5, 0.3, 1.7], f: [2, 3, 1], ph: [0, 1.0, 0.9], period: 46, rad: [0.55, 0.22, 0.55], lag: 2.4, tail: 14 },
      { kind: 'school', n: 11, size: 0.2, A: 0xf7cf1e, B: 0xfff2a0, pat: 0, shim: 0.2, c: [0.4, 1.75, -0.2], a: [2.3, 0.3, 3.0], f: [1, 2, 1], ph: [2.2, 0, 2.2 + Math.PI / 2], period: 96, rad: [0.5, 0.2, 0.5], lag: 4.5, tail: 7, deep: true },
      { kind: 'school', n: 2, size: 0.26, A: 0xf2ecd8, B: 0x141418, pat: 2, shim: 0.2, c: [-0.3, 1.5, 1.2], a: [1.6, 0.25, 1.5], f: [1, 2, 1], ph: [4.0, 1, 4.0 + Math.PI / 2], period: 74, rad: [0.3, 0.1, 0.3], lag: 1.5, tail: 6, deep: true },
      { kind: 'school', n: 1, size: 0.5, A: 0x1fae9c, B: 0xf07aa8, pat: 3, shim: 0.3, c: [1.0, 1.25, -1.0], a: [1.9, 0.2, 1.4], f: [1, 2, 1], ph: [1.0, 2, 1.0 - Math.PI / 2], period: 84, rad: [0, 0, 0], lag: 0, tail: 4.5, deep: true },
    ];
    garden.homes.forEach((h) =>
      defs.push(
        h.kind === 'anthias'
          ? flowHome(h, 'anthias', { size: 0.1, A: 0xff7a2a, B: 0xff4f9a, pat: 3, shim: 0.3, tail: 12 })
          : flowHome(h, 'damsel', { size: 0.085, A: 0x2a6cf0, B: 0xf2d21e, pat: 3, shim: 0.4, tail: 13 }),
      ),
    );
    if (anem) defs.push({ kind: 'hover', name: 'clown', c: anem.top.clone().add(V(0, 0.2, 0)), r: 0.2, n: 3, size: 0.1, A: 0xf06a14, B: 0xf6f2ea, pat: 2, shim: 0.1, tail: 11 });
    boat.inside.forEach((p, i) => defs.push({ kind: 'hover', name: 'boat', c: p, r: 0.16, n: 3, size: 0.075, A: i % 2 ? 0xd8e0e8 : 0x30383c, B: 0x181c20, pat: 2, shim: 0.3, tail: 10 }));

    const fish = [];
    let k = 0;
    defs.forEach((d, gi) => {
      d.cA = new THREE.Color(d.A);
      d.cB = new THREE.Color(d.B);
      groups.push(d);
      for (let i = 0; i < d.n; i++, k++) {
        const a = rnd() * TAU,
          e = Math.acos(R(-1, 1)),
          rr = Math.cbrt(rnd());
        const f = {
          g: d,
          ox: Math.sin(e) * Math.cos(a) * rr,
          oy: Math.cos(e) * rr,
          oz: Math.sin(e) * Math.sin(a) * rr,
          lag: rnd(),
          ph: rnd() * TAU,
          f1: R(0.5, 1.1),
          f2: R(0.4, 0.9),
          sz: d.size * R(0.8, 1.2),
          tone: R(0.85, 1.12),
        };
        if (d.n > 4 && hash01(k + 300) >= Q.instances) continue;
        fish.push(f);
      }
      void gi;
    });
    const n = fish.length;
    const cA = new Float32Array(n * 3),
      cB = new Float32Array(n * 3),
      fa = new Float32Array(n * 4);
    fish.forEach((f, i) => {
      cA.set([f.g.cA.r * f.tone, f.g.cA.g * f.tone, f.g.cA.b * f.tone], i * 3);
      cB.set([f.g.cB.r, f.g.cB.g, f.g.cB.b], i * 3);
      fa.set([f.ph, f.g.pat, f.g.tail * R(0.85, 1.15), f.g.shim], i * 4);
    });
    g.setAttribute('aColA', new THREE.InstancedBufferAttribute(cA, 3));
    g.setAttribute('aColB', new THREE.InstancedBufferAttribute(cB, 3));
    g.setAttribute('aFish', new THREE.InstancedBufferAttribute(fa, 4));
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: Object.assign({ uWig: { value: 1 } }, U),
      vertexShader: `attribute vec3 aColA, aColB; attribute vec4 aFish; attribute float aFin; uniform float uTime, uWig;
        varying vec3 vWp, vN, vLp, vA, vB; varying vec3 vF;
        void main(){
          vec3 p = position;
          float tw = smoothstep(.3, -.6, p.x);
          float ang = aFish.x + uTime*aFish.z*uWig - p.x*5.;
          p.z += sin(ang)*(.012 + .13*tw*tw);
          vec3 n = normalize(normal + vec3(cos(ang)*.5*tw, 0., 0.));
          vLp = position; vA = aColA; vB = aColB; vF = vec3(aFish.y, aFish.w, aFin);
          vec4 w = modelMatrix*instanceMatrix*vec4(p, 1.);
          vWp = w.xyz; vN = normalize(mat3(instanceMatrix)*n);
          gl_Position = projectionMatrix*viewMatrix*w;
        }`,
      fragmentShader: `varying vec3 vWp, vN, vLp, vA, vB; varying vec3 vF; ${REEF_FRAG} ${LIT}
        void main(){
          vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
          vec3 lp = vLp; float pat = vF.x; vec3 base;
          if (pat < .5) base = mix(vB, vA, smoothstep(-.07, .05, lp.y));
          else if (pat < 1.5) { float st = smoothstep(.02, .04, lp.y)*(1. - smoothstep(.08, .1, lp.y));
            base = mix(mix(vec3(.75,.85,.95), vA, smoothstep(-.1, .03, lp.y)), vB, max(st, smoothstep(-.36, -.47, lp.x))); }
          else if (pat < 2.5) { float b = (1. - smoothstep(.035, .055, abs(lp.x - .2))) + (1. - smoothstep(.04, .06, abs(lp.x + .12))) + (1. - smoothstep(.02, .04, abs(lp.x + .43)));
            base = mix(vA, vB, clamp(b, 0., 1.)); }
          else base = mix(vA, vB, smoothstep(.12, -.14, lp.y + lp.x*.22));
          base *= mix(1., .7, vF.z);
          base *= .8 + .2*step(.0, lp.y) ;
          if (lp.x > .3 && length(vec2(lp.x - .36, lp.y - .035)) < .028) base = vec3(.02);
          gl_FragColor = vec4(reefLit(base, n, vWp, vF.y), 1.);
        }`,
    });
    const im = add(new THREE.InstancedMesh(g, mat, n));
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    out.fishMat = mat;

    const m4 = new THREE.Matrix4(),
      p0 = new THREE.Vector3(),
      p1 = new THREE.Vector3(),
      fw = new THREE.Vector3(),
      rt = new THREE.Vector3(),
      up = new THREE.Vector3(),
      sc = new THREE.Vector3(),
      UP = new THREE.Vector3(0, 1, 0);
    const path = (d, tau, o) => {
      const w = (TAU / d.period) * tau;
      return o.set(d.c[0] + d.a[0] * Math.sin(d.f[0] * w + d.ph[0]), d.c[1] + d.a[1] * Math.sin(d.f[1] * w + d.ph[1]), d.c[2] + d.a[2] * Math.sin(d.f[2] * w + d.ph[2]));
    };
    out.fish = (t, tau, E) => {
      const { energy, pulse, night, flow } = E;
      const sp = pulse * (2 - pulse);
      for (let i = 0; i < n; i++) {
        const f = fish[i],
          d = f.g;
        let s = f.sz;
        if (d.kind === 'school') {
          const tl = tau - f.lag * d.lag;
          const spread = 1 + 1.5 * sp + 0.25 * Math.sin(t * 0.21 + d.period) - 0.15 * energy;
          const wob = 0.12 + 0.1 * energy;
          const ox = (f.ox + wob * Math.sin(t * f.f1 + f.ph)) * d.rad[0] * spread,
            oy = (f.oy + wob * Math.sin(t * f.f2 + f.ph * 2.1)) * d.rad[1] * spread,
            oz = (f.oz + wob * Math.cos(t * f.f1 * 0.9 + f.ph * 1.7)) * d.rad[2] * spread;
          path(d, tl, p0);
          path(d, tl + 0.35, p1);
          fw.subVectors(p1, p0).normalize();
          p0.x += ox;
          p0.y += oy - (d.deep ? 0 : night * 0.6);
          p0.z += oz;
          fw.y += 0.25 * wob * Math.cos(t * f.f2 + f.ph * 2.1);
        } else {
          // holding station over home, nose into the current; tuck into the coral at night and on a handover
          const tuck = clamp(0.75 * night + 0.8 * sp);
          const a = 0.1 + 0.05 * energy;
          p0.set(
            d.c.x + f.ox * d.r * (1 - 0.7 * tuck) + Math.sin(t * f.f1 + f.ph) * a,
            d.c.y + f.oy * d.r * 0.6 * (1 - 0.6 * tuck) - d.r * 0.45 * tuck + Math.sin(t * f.f2 * 1.3 + f.ph * 3) * a * 0.7,
            d.c.z + f.oz * d.r * (1 - 0.7 * tuck) + Math.cos(t * f.f1 * 0.8 + f.ph * 2) * a,
          );
          const yaw = Math.atan2(-flow.y, -flow.x) + Math.sin(t * 0.35 * f.f2 + f.ph) * 1.1 + (d.name === 'clown' || d.name === 'boat' ? t * 0.3 * (f.f1 - 0.8) + f.ph : 0);
          fw.set(Math.cos(yaw), 0.15 * Math.sin(t * f.f1 + f.ph), Math.sin(yaw)).normalize();
          s *= 1 - 0.25 * night;
        }
        rt.crossVectors(fw, UP).normalize();
        up.crossVectors(rt, fw);
        m4.makeBasis(fw, up, rt);
        m4.scale(sc.set(s, s, s));
        m4.setPosition(p0);
        im.setMatrixAt(i, m4);
      }
      im.instanceMatrix.needsUpdate = true;
    };
  }

  // ================================================================ the turtle
  {
    const mat = reefPatch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), U, { detail: 0.25 });
    const grp = add(new THREE.Group());
    const SH_A = new THREE.Color(0x7a5a2c),
      SH_B = new THREE.Color(0x2c2416),
      SKIN = new THREE.Color(0x4a5a3a),
      PALE = new THREE.Color(0xd8cf9c),
      _t = new THREE.Color();
    const skin = (q, o) => {
      const cell = n3(q.x * 22, q.y * 22, q.z * 22);
      o.c.copy(SKIN).multiplyScalar(0.55 + 0.6 * cell).lerp(PALE, smooth(0.5, 0.42, cell) * 0.55);
    };
    const b = new Bag();
    b.add(
      lump(8, (v) => (v.y < 0 ? 0.985 : 1) * (1 + 0.05 * v.x)),
      M(0, 0, 0, 0, 0.5, 0, 0, 0.2, 0.4),
      (q, o, u, nn) => {
        const cx = q.x * 4.2,
          cz = q.z * 3.4;
        const line = Math.min(Math.abs(cx - Math.round(cx)), Math.abs(cz + (Math.round(cx) % 2) * 0.5 - Math.round(cz + (Math.round(cx) % 2) * 0.5)));
        o.c.copy(SH_A).multiplyScalar(0.7 + 0.6 * n3(q.x * 9, 3, q.z * 9)).lerp(SH_B, smooth(0.12, 0.03, line));
        if (q.y < -0.15 || nn.y < -0.3) o.c.copy(PALE).multiplyScalar(0.85);
      },
    );
    b.add(tube([V(0.42, 0, 0), V(0.56, 0.02, 0), V(0.64, 0.03, 0)], [0.1, 0.075, 0.07], 7, false), null, skin);
    b.add(lump(4, (v) => 1 + 0.12 * v.x), M(0.72, 0.035, 0, 0, 0.13, 0, 0, 0.095, 0.1), skin);
    [-1, 1].forEach((s) => {
      b.add(new THREE.SphereGeometry(0.018, 6, 5), M(0.78, 0.06, s * 0.075), 0x050505);
      // rear flippers trail behind
      b.add(
        surf(6, 3, (u, v, p) => p.set(-0.36 - u * 0.3, -0.03 + 0.03 * Math.sin(v * Math.PI) * (1 - u), s * (0.2 + u * 0.08 + (v - 0.5) * 0.16 * (1 - u * 0.5)))),
        null,
        skin,
      );
    });
    b.add(tube([V(-0.46, -0.02, 0), V(-0.62, -0.03, 0)], [0.035, 0.012], 5), null, skin);
    b.build(grp, mat, { cast: false, receive: false });
    const flip = [-1, 1].map((s) => {
      const fb = new Bag();
      fb.add(
        surf(10, 4, (u, v, p) => {
          const chord = 0.27 * (1 - 0.7 * u * u) + 0.03,
            sweep = -0.4 * u * u;
          p.set(sweep + (0.5 - v) * chord, 0.022 * Math.sin(v * Math.PI) * (1 - u), s * u * 0.56);
        }),
        null,
        skin,
      );
      fb.add(
        surf(10, 4, (u, v, p) => {
          const chord = 0.27 * (1 - 0.7 * u * u) + 0.03,
            sweep = -0.4 * u * u;
          p.set(sweep + (0.5 - v) * chord, -0.018 * Math.sin(v * Math.PI) * (1 - u), s * u * 0.56);
        }, true),
        null,
        (q, o) => o.c.copy(PALE).multiplyScalar(0.7),
      );
      const m = fb.build(grp, mat, { cast: false, receive: false });
      m.position.set(0.3, -0.03, s * 0.3);
      return m;
    });
    void _t;
    const p0 = new THREE.Vector3(),
      p1 = new THREE.Vector3(),
      fw = new THREE.Vector3(),
      rt = new THREE.Vector3(),
      up = new THREE.Vector3(),
      UP = new THREE.Vector3(0, 1, 0),
      m4 = new THREE.Matrix4();
    const path = (tt, o) => {
      const w = (TAU * tt) / 78;
      return o.set(0.3 + 2.3 * Math.sin(w), 1.75 + 0.45 * Math.sin(2 * w + 0.6), -3.2 + 4.2 * Math.cos(w));
    };
    // flipper phase, integrated (phase.js): the stroke rate follows the energy without jumping (t × rate would)
    const strokePh = phase(TAU);
    out.turtlePhase = () => strokePh.value;
    out.turtle = (t, dt, E) => {
      path(t, p0);
      path(t + 0.5, p1);
      fw.subVectors(p1, p0).normalize();
      rt.crossVectors(fw, UP).normalize();
      up.crossVectors(rt, fw);
      // bank into the turn
      const bank = Math.sin((TAU * t) / 78 + 0.3) * 0.0;
      m4.makeBasis(fw, up, rt);
      grp.quaternion.setFromRotationMatrix(m4);
      grp.rotateX(bank);
      // slow power strokes: down fast, up slow
      const ph = strokePh.step(t, dt, 1.5 + 0.4 * E.energy);
      const st = Math.sin(ph) + 0.25 * Math.sin(2 * ph);
      p0.y += 0.035 * Math.cos(ph);
      grp.position.copy(p0);
      flip.forEach((m, i) => {
        const s = i ? 1 : -1;
        m.rotation.set(s * (-0.15 + 0.6 * st), s * 0.25 * Math.cos(ph), 0.22 * Math.cos(ph));
      });
    };
  }

  // ================================================================ moon jellies (night)
  {
    const drifting = Math.max(3, Q.count(9));
    const n = drifting + 3;
    const jb = new Bag();
    const bell = (r, y0, sgn) => (u, v, p) => {
      const a = u * TAU,
        ph = v * 1.45;
      const hem = r * v ** 5 * Math.cos(8 * a);
      const radius = Math.sin(ph) * r + 0.04 * hem;
      p.set(radius * Math.cos(a), y0 + Math.cos(ph) * r * 0.62 * sgn - 0.065 * hem, radius * Math.sin(a));
    };
    jb.add(surf(32, 8, bell(1, 0, 1), true), null, (q, o) => {
      const rib = Math.max(0, Math.cos(8 * Math.atan2(q.z, q.x))) ** 4;
      const fringe = 1 - smooth(0.14, 0.19, q.y);
      o.c.setRGB(0.22 + rib * 0.68 + fringe, 0.32 + rib * 0.95 + fringe * 1.7, 0.52 + rib * 0.55 + fringe);
      o.g.setRGB(1, 0, 0);
    });
    jb.add(surf(12, 3, bell(0.5, -0.05, 0.6), true), null, (q, o) => {
      o.c.setRGB(2.3, 0.75, 1.25);
      o.g.setRGB(1, 0, 0);
    });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU,
        r = 0.55 + 0.4 * (i % 2);
      const g = new THREE.PlaneGeometry(i % 2 ? 0.055 : 0.12, 1, 1, 8);
      g.translate(0, -0.5, 0);
      g.rotateY(a);
      g.translate(Math.cos(a) * r, 0.05, Math.sin(a) * r);
      jb.add(g, null, (q, o) => {
        o.c.setRGB(1.25, 0.85, 1.0).multiplyScalar(1 + q.y * 0.72);
        o.g.setRGB(0, 1, 0);
      });
    }
    const base = jb.geometry();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('normal', base.attributes.normal);
    g.setAttribute('color', base.attributes.color);
    g.setAttribute('aGlow', base.attributes.aGlow);
    const jd = new Float32Array(n * 4);
    for (let i = 0; i < drifting; i++) jd.set([R(-4.5, 4.5), R(-9, 1.5), rnd(), R(0.1, 0.24)], i * 4);
    // A near family suspended in the current. Keep the distant population's seed sequence intact.
    jd.set([-0.55, 2.45, 0.12, 0.32, 0.24, 2.15, 0.57, 0.19, 0.68, 1.95, 0.81, 0.13], drifting * 4);
    g.setAttribute('aJ', new THREE.InstancedBufferAttribute(jd, 4));
    g.instanceCount = n;
    out.JU = { uJelly: { value: new THREE.Color() } };
    add(
      new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          uniforms: Object.assign({}, U, out.JU),
          vertexShader: `attribute vec4 aJ; attribute vec3 color, aGlow; uniform float uTime, uSurfY; uniform vec4 uFlow; uniform vec3 uExt; varying vec3 vC; varying float vK;
            void main(){
              float life = fract(uTime*.0085*(.6 + aJ.z) + aJ.z*7.);
              float beat = sin(uTime*(1.1 + aJ.z*.5) + aJ.z*40.);
              vec3 p = position;
              float rim = 1. - smoothstep(0., .75, p.y/.62);
              p.xz *= 1. + rim*beat*.2; p.y *= 1. - aGlow.x*beat*.1;
              if (aGlow.y > .5) { float d = -p.y; p.xz *= 1. - .25*d*(1. + beat*.5); p.x += sin(uTime*1.2 + d*5. + aJ.z*9.)*.09*d; p.z += cos(uTime*.9 + d*4.)*.09*d; p.y *= 1.5; }
              vec3 c = vec3(aJ.x + sin(uTime*.07 + aJ.z*20.)*.6, .7 + life*(uSurfY - 1.4), aJ.y) + vec3(uFlow.x, 0., uFlow.y)*sin(uTime*.2 + aJ.z*5.)*.8;
              bool nearJelly = aJ.y > 1.5;
              if (nearJelly) {
                float sway = uTime*.13 + aJ.z;
                c = vec3(aJ.x + .26*sin(sway), 4.63 - aJ.z + .19*cos(sway + aJ.z*4.) - .055*beat, aJ.y + .18*cos(sway));
                c.xz += uFlow.xy*.22*sin(uTime*.2);
                float tilt = .21*sin(sway + aJ.z*5.);
                p.xy = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt))*p.xy;
                life = .5;
              }
              vec3 wp = c + p*aJ.w;
              vec4 mv = viewMatrix*vec4(wp, 1.);
              vec3 nv = normalize(normalMatrix*normal); vec3 vd = normalize(-mv.xyz);
              float fr = pow(max(0., 1. - abs(dot(nv, vd))), 1.6);
              vK = (.28 + .72*fr)*smoothstep(0., .08, life)*(1. - smoothstep(.9, 1., life))*(1. + .25*beat);
              vC = color*exp(-uExt*(-mv.z));
              if (nearJelly) vC *= vec3(1.35, 1.5, 1.1);
              gl_Position = projectionMatrix*mv;
            }`,
          fragmentShader: `uniform vec3 uJelly; varying vec3 vC; varying float vK;
            void main(){
              vec3 backlight = vec3(.085, .19, .21)*(1. - smoothstep(.05, .5, uJelly.b));
              gl_FragColor = vec4((uJelly + backlight)*vC*vK, 1.);
            }`,
        }),
      ),
    ).renderOrder = 22;
  }

  // ================================================================ rare visitors
  const visitorMat = (vs) =>
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: Object.assign({ uT: { value: 0 } }, U),
      vertexShader: `attribute vec3 color; uniform float uT; varying vec3 vWp, vN, vC;
        void main(){ vec3 p = position; vec3 n = normal; ${vs}
          vec4 wpos = modelMatrix*vec4(p, 1.); vWp = wpos.xyz; vN = normalize(mat3(modelMatrix)*n); vC = color;
          gl_Position = projectionMatrix*viewMatrix*wpos; }`,
      fragmentShader: `varying vec3 vWp, vN, vC; ${REEF_FRAG} ${LIT}
        void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; gl_FragColor = vec4(reefLit(vC, n, vWp, .15), 1.); }`,
    });
  // --- manta
  {
    const b = new Bag();
    const SP = 1.7;
    const wing = (sgn) => (u, v, p) => {
      const s = u * 2 - 1,
        as = Math.abs(s);
      const le = 0.55 - 0.85 * Math.pow(as, 1.35),
        chord = 1.35 * Math.pow(1 - Math.pow(as, 1.6), 0.9) + 0.015,
        th = 0.12 * Math.pow(1 - as, 1.3) * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.6)), 0.8);
      p.set(le - v * chord, sgn > 0 ? th : -th * 0.6, s * SP);
    };
    b.add(surf(28, 8, wing(1), true), null, (q, o) => o.c.set(0x1b232e).multiplyScalar(0.8 + 0.4 * n3(q.x * 3, 0, q.z * 3)));
    b.add(surf(40, 18, wing(-1)), null, (q, o) => {
      const edge = smooth(0.55, 1, Math.abs(q.z) / SP);
      const az = Math.abs(q.z);
      const gill = az > 0.12 && az < 0.3 - (0.15 - q.x) * 0.25 && q.x < 0.18 && q.x > -0.22 && ((q.x + 0.22) * 12.5) % 1 < 0.3 ? 1 : 0;
      const blot = n3(q.x * 9 + 3, 1, q.z * 9) > 0.7 && q.x < -0.3 && az < 0.5 ? 1 : 0;
      o.c.set(0xe4eaee).lerp(new THREE.Color(0x2a3440), Math.max(edge * 0.9, gill * 0.85, blot * 0.6, smooth(-0.55, -0.85, q.x) * 0.6));
    });
    [-1, 1].forEach((s) => b.add(tube([V(0.5, -0.02, s * 0.2), V(0.66, -0.06, s * 0.2), V(0.76, -0.13, s * 0.16)], [0.06, 0.04, 0.02], 5), null, 0x55606a));
    b.add(tube([V(-0.7, 0, 0), V(-1.5, 0.02, 0), V(-2.4, 0, 0)], [0.035, 0.016, 0.004], 4), null, 0x1b232e);
    const m = add(
      new THREE.Mesh(
        b.geometry(),
        visitorMat(`float w = abs(p.z)/1.7; float ph = uT - w*1.9; float tail = smoothstep(-.7, -2.4, p.x);
          p.y += sin(ph)*w*w*.62 + sin(uT - 1.5)*tail*.12; p.z *= 1. - .1*w*(.5 + .5*cos(ph));
          n = normalize(n + vec3(0., 0., -sign(p.z)*(2.*w*sin(ph) - 1.9*w*w*cos(ph))*.36)*n.y);`),
      ),
    );
    m.visible = false;
    const a = V(-6.0, 4.6, -10),
      c = V(0.0, 3.6, 2.6),
      e = V(5.0, 4.8, 10);
    const p0 = V(),
      p1 = V(),
      bez = (k, o) => o.set(0, 0, 0).addScaledVector(a, (1 - k) * (1 - k)).addScaledVector(c, 2 * k * (1 - k)).addScaledVector(e, k * k);
    out.manta = (k, t) => {
      m.visible = k > 0 && k < 1;
      if (!m.visible) return;
      bez(k, p0);
      bez(k + 0.01, p1);
      m.position.copy(p0);
      m.position.y += 0.12 * Math.sin(t * 1.5 - 0.6);
      const d = p1.sub(p0);
      m.rotation.set(0, Math.atan2(-d.z, d.x), Math.atan2(d.y, Math.hypot(d.x, d.z)) + 0.05 * Math.sin(t * 1.5), 'YZX');
      m.rotateX(-0.25 * Math.sin(k * Math.PI));
      m.material.uniforms.uT.value = t * 1.5;
    };
  }
  // --- whale: mostly a shadow, the animal itself just under the surface
  {
    const b = new Bag();
    const LEN = 7.4;
    const rad = (u) => 0.82 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.62)), 0.75) * (1 - 0.55 * u) + 0.04;
    b.add(
      surf(30, 20, (u, v, p) => {
        const a = v * TAU,
          r = rad(u);
        p.set((0.5 - u) * LEN, Math.cos(a) * r * (Math.cos(a) < 0 ? 1.1 : 0.85) - 0.2 * Math.sin(Math.PI * u), Math.sin(a) * r);
      }, true),
      null,
      (q, o, u, nn) => {
        const belly = smooth(0.15, -0.45, nn.y) * smooth(-3.0, 0.6, q.x);
        const groove = belly * (Math.abs((Math.abs(q.z * 7) % 1) - 0.5) < 0.22 && q.x > 0.4 ? 0.45 : 1);
        o.c.set(0x1a2530).lerp(new THREE.Color(0xb8c2c8), groove * 0.85);
      },
    );
    const flat = (pts, y, col) => {
      const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
      const g = new THREE.ShapeGeometry(sh, 6);
      g.rotateX(Math.PI / 2);
      g.translate(0, y, 0);
      b.add(g, null, col);
    };
    [-1, 1].forEach((s) => {
      // long knobbly pectoral fins
      flat(
        [
          [1.7, s * 0.65],
          [1.45, s * 1.6],
          [0.85, s * 2.5],
          [0.5, s * 2.7],
          [0.62, s * 2.1],
          [0.9, s * 1.3],
          [1.0, s * 0.6],
        ],
        -0.4,
        0x9aa6ae,
      );
    });
    flat(
      [
        [-3.5, 0],
        [-4.0, 1.25],
        [-4.4, 1.55],
        [-4.2, 0.7],
        [-4.05, 0],
        [-4.2, -0.7],
        [-4.4, -1.55],
        [-4.0, -1.25],
      ],
      -0.1,
      0x1a2530,
    );
    const m = add(
      new THREE.Mesh(
        b.geometry(),
        visitorMat(`float tl = smoothstep(1., -4., p.x); p.y += sin(uT - p.x*.45)*tl*tl*.7 + sin(uT*.5)*.1;
          float fin = smoothstep(.9, 3., abs(p.z)); p.y += sin(uT*.7 + 1.)*fin*.4 - fin*.45;`),
      ),
    );
    m.visible = false;
    out.whale = (k, t) => {
      m.visible = k > 0 && k < 1;
      const x = lerp(-15, 15, k),
        z = lerp(-1.6, 0.6, k);
      m.position.set(x, SURF - 0.95, z);
      m.rotation.y = Math.atan2(-2.2, 30);
      m.material.uniforms.uT.value = t * 0.9;
      U.uWhale.value.set(x, z, 0, m.visible ? smooth(0, 0.08, k) * (1 - smooth(0.92, 1, k)) * 0.8 : 0);
      U.uWhaleDir.value.set(Math.cos(m.rotation.y), -Math.sin(m.rotation.y));
    };
  }
  void fbm3;
  void lerp;
  return out;
}
