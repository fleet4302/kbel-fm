// Light lounge exterior: a hilltop over endless rolling country, with a full day and night.
import * as THREE from 'three';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import {
  tex,
  Boxes,
  windPatch,
  cloudShadePatch,
  GLSL_NOISE,
  clamp,
  lerp,
  smooth,
  lerpColor,
  ramp,
  hourWindow,
  softDot,
  hash01,
  makeRnd,
} from '../../kit.js';

export function buildCountry(S) {
  const { ctx, rnd, ENV, U, anim, scene, ext, XM, tod } = S;
  const Q = ctx.quality;
  let keyLight,
    cloudMat,
    farmGlow = null;
  const farmWin = [];
  // ===== LIGHT: a hilltop room over endless rolling country
  const sunDir = new THREE.Vector3(0.86, 0.48, -0.2).normalize(); // where the sun is (sky + light)
  const moonDir = new THREE.Vector3(-0.1, 0.16, -1).normalize(); // where the moon hangs in the sky
  ext.fog = new THREE.Fog(0xb5d3f2, 700, 7000);
  const skyU = {
    sunDir: { value: sunDir },
    moonDir: { value: moonDir },
    top: { value: new THREE.Color() },
    hor: { value: new THREE.Color() },
    sunCol: { value: new THREE.Color() },
    moonCol: { value: new THREE.Color() },
    uNight: { value: 0 },
    uTime: U.uTime,
  };
  XM(
    new THREE.SphereGeometry(4200, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyU,
      vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 d; uniform vec3 sunDir, moonDir, top, hor, sunCol, moonCol; uniform float uNight, uTime;
        ${GLSL_NOISE}
        float h31(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
        // one layer of stars: a jittered point per 3D cell of the view direction, kept about a pixel wide
        float stars(vec3 n, float scale, float thr){
          vec3 p = n*scale, i = floor(p), f = fract(p)-.5; float h = h31(i);
          vec3 o = (vec3(h31(i+7.1), h31(i+13.7), h31(i+29.3))-.5)*.6;
          float r = max(.085, length(fwidth(p))*.75), dd = length(f-o);
          float tw = .72+.28*sin(uTime*(.5+h*1.6)+h*60.);
          return smoothstep(thr,1.,h)*tw*(1.-smoothstep(r*.25,r,dd))*min(1.,.0072/(r*r));
        }
        void main(){
          vec3 n = normalize(d); float h = max(n.y,0.);
          vec3 c = mix(hor, top, pow(h,.42));
          float s = max(dot(n,sunDir),0.); c += sunCol*(pow(s,6.)*.22+pow(s,400.)*3.);
          c = mix(c, hor*1.05, exp(-h*14.)*.5);
          if (uNight > .003) {
            // Milky Way: a soft band of dust and extra stars leaning across the window
            vec3 mwN = normalize(vec3(.52,.62,.59));
            float bd = dot(n,mwN)*4.2, band = exp(-bd*bd);
            vec2 q = vec2(dot(n,vec3(.8,-.1,-.6)), dot(n,vec3(.3,.75,.6)))*7.;
            float dust = vn(q)*.6+vn(q*2.7+3.)*.4;
            float clear = smoothstep(.0,.16,n.y);
            c += vec3(.34,.42,.72)*band*(.2+.8*dust)*.15*uNight*clear;
            float st = stars(n,170.,.5-band*.2)*2.2 + stars(n,330.,.36-band*.3)*1.3 + stars(n,95.,.86)*4.;
            c += vec3(.86,.92,1.)*st*uNight*clear;
          }
          // the moon: a lit disc with soft maria and a wide halo
          float ang = acos(clamp(dot(n,moonDir),-1.,1.)); const float R = .0155;
          vec3 mx = normalize(cross(moonDir, vec3(0.,1.,0.))), my = cross(mx, moonDir);
          vec2 uv = vec2(dot(n,mx), dot(n,my))/R; float r2 = dot(uv,uv);
          float disc = 1.-smoothstep(R*.93, R, ang);
          float maria = .74+.26*smoothstep(.3,.7, vn(uv*1.9+vec2(3.1,7.7))*.65+vn(uv*4.3)*.35);
          c = mix(c, moonCol*2.3*maria*(.8+.2*sqrt(max(0.,1.-r2))), disc*step(.001, moonCol.b));
          c += moonCol*(exp(-ang*34.)*.3 + exp(-ang*10.)*.03);
          gl_FragColor = vec4(c,1.);
        }`,
    }),
    0,
    0,
    0,
  );
  // Only what can be seen through the round window is worth building: a cone from the camera's sway box
  // through the glass, with margin. Everything random is still drawn from rnd, so the view never changes.
  const inView = (x, z, pad = 0) => {
    const d = 5.2 - z;
    return Math.abs(x - (0.3 - 0.047 * d)) < 0.22 * d + 8 + pad;
  };
  const sm = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const pathX = (z) => 1.4 + 9 * Math.sin((z + 4) * 0.021) + 5 * Math.sin((z + 4) * 0.007 + 1.0) - 9 * Math.sin(0);
  const H = (x, z) => {
    const d = Math.max(0, -z - 2.2);
    const roll = Math.min(46, 3 + d * 0.035);
    let h = -0.75 - 16 * sm(8, 190, d) + 330 * Math.pow(sm(520, 3000, d), 1.25);
    h +=
      roll *
      (Math.sin(x * 0.0105 + 0.8) * Math.cos(z * 0.0085 + 0.3) * 0.75 +
        Math.sin(x * 0.023 - z * 0.017 + 2.1) * 0.35 +
        Math.sin(x * 0.004 + z * 0.0031) * 0.9) *
      sm(4, 60, d);
    h += 0.5 * Math.sin(x * 0.11 + z * 0.07) * sm(10, 40, d) * Math.min(1, 80 / (d + 1));
    return h;
  };
  const paint = (geo) => {
    const p = geo.attributes.position,
      col = new Float32Array(p.count * 3),
      c = new THREE.Color(),
      dirt = new THREE.Color(0xb59a6a),
      far = new THREE.Color(0x5f8fb8),
      field = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i);
      p.setY(i, H(x, z));
      const d = -z;
      const n = Math.sin(x * 0.045 + Math.sin(z * 0.03) * 2) * Math.cos(z * 0.038) * 0.5 + 0.5;
      c.setHSL(0.255 + n * 0.045, 0.7, 0.2 + 0.1 * n);
      // patchwork fields in the valley and on the middle hills
      if (d > 150 && d < 1500) {
        const fx = Math.floor((x + 3000) / 130 + Math.sin(z * 0.004) * 1.5),
          fz = Math.floor(d / 110 + Math.sin(x * 0.005));
        const r = Math.abs(Math.sin(fx * 12.9898 + fz * 78.233) * 43758.5453) % 1;
        field.setHSL(r < 0.3 ? 0.14 + r * 0.1 : 0.22 + r * 0.1, r < 0.3 ? 0.55 : 0.5, r < 0.3 ? 0.42 : 0.2 + r * 0.14);
        c.lerp(field, 0.75 * sm(150, 260, d));
      }
      const pw = Math.abs(x - pathX(z));
      const pwid = 0.9 + d * 0.004;
      if (pw < pwid && d < 520) c.lerp(dirt, 0.9 * (1 - Math.pow(pw / pwid, 3)));
      c.lerp(far, 0.7 * sm(1100, 3400, d));
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    return geo;
  };
  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  cloudShadePatch(groundMat, U);
  {
    const g = new THREE.PlaneGeometry(200, 300, 120, 180);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -152);
    XM(paint(g), groundMat, 0, 0, 0).receiveShadow = true;
  }
  {
    const g = new THREE.PlaneGeometry(2700, 4200, 104, 170);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -2100);
    const m = XM(paint(g), groundMat, 0, -0.35, 0);
    m.receiveShadow = true;
  }
  // --- meadow grass: clumped colour, bent blades, thinned with distance
  {
    const blade = new THREE.PlaneGeometry(0.07, 0.62, 1, 3);
    blade.translate(0, 0.31, 0);
    const bp = blade.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const t = bp.getY(i) / 0.62;
      bp.setX(i, bp.getX(i) * (1 - t * 0.92));
      bp.setZ(i, t * t * 0.2);
    }
    blade.computeVertexNormals();
    const gm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide });
    windPatch(gm, U, 0.22, true);
    // Beyond FAR_Z a blade is a pixel or two wide: there it is a single leaning quad (2 triangles, not 6),
    // a little wider to keep the meadow as full as the curved blades made it.
    const FAR_Z = -20,
      bladeFar = new THREE.PlaneGeometry(0.095, 0.62, 1, 1);
    bladeFar.translate(0, 0.31, 0);
    {
      const fp = bladeFar.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const t = fp.getY(i) / 0.62;
        fp.setX(i, fp.getX(i) * (1 - t * 0.92));
        fp.setZ(i, t * t * 0.2);
      }
      bladeFar.computeVertexNormals();
    }
    const N = 46000,
      im = new THREE.InstancedMesh(blade, gm, N),
      imFar = new THREE.InstancedMesh(bladeFar, gm, N),
      m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      c = new THREE.Color();
    let k = 0,
      shown = 0,
      shownFar = 0;
    while (k < N) {
      const x = (rnd() - 0.5) * 60,
        z = -2.6 - Math.pow(rnd(), 1.7) * 95;
      if (Math.abs(x - pathX(z)) < 0.75 + -z * 0.004) continue;
      const clump = Math.sin(x * 0.9) * Math.cos(z * 0.7) * 0.5 + 0.5;
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.5, rnd() * 6.28, (rnd() - 0.5) * 0.35));
      const s = (0.55 + rnd() * 0.9) * (0.8 + clump * 0.7) * (1 + -z * 0.012);
      m4.compose(new THREE.Vector3(x, H(x, z) - 0.03, z), q, new THREE.Vector3(s, s, s));
      c.setHSL(0.235 + clump * 0.06 + rnd() * 0.02, 0.7, 0.17 + clump * 0.1 + rnd() * 0.06);
      if (inView(x, z) && hash01(k) < Q.instances) {
        if (z > FAR_Z) {
          im.setMatrixAt(shown, m4);
          im.setColorAt(shown++, c);
        } else {
          imFar.setMatrixAt(shownFar, m4);
          imFar.setColorAt(shownFar++, c);
        }
      }
      k++;
    }
    im.count = shown;
    imFar.count = shownFar;
    [im, imFar].forEach((m) => {
      m.computeBoundingSphere();
      m.receiveShadow = true;
      ext.add(m);
    });
  }
  // --- wildflowers
  {
    const fl = new Boxes(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), new THREE.TetrahedronGeometry(1.15, 0)); // specks: 4 triangles each
    const cols = [0xfff3b0, 0xffffff, 0xf2c94c, 0xc77dff, 0xff8fa3, 0xf2c94c];
    for (let i = 0; i < 2600; i++) {
      const cx = (rnd() - 0.5) * 50,
        cz = -3 - Math.pow(rnd(), 1.5) * 70,
        col = cols[Math.floor(rnd() * cols.length)];
      for (let j = 0; j < 3; j++) {
        const x = cx + (rnd() - 0.5) * 1.6,
          z = cz + (rnd() - 0.5) * 1.6;
        if (Math.abs(x - pathX(z)) < 1) continue;
        const fy = H(x, z) + 0.3 + rnd() * 0.3;
        if (inView(x, z)) fl.add(x, fy, z, 0.035, 0.022, 0.035, 0, col);
      }
    }
    fl.build(ext, { keep: Q.instances }).castShadow = false;
  }
  // --- post-and-rail fence following the lane
  {
    const wood = new Boxes(new THREE.MeshStandardMaterial({ color: 0x7b6652, roughness: 1 }));
    let prev = null;
    for (let z = -4.5; z > -230; z -= 2.6) {
      const x = pathX(z) + 1.6 + -z * 0.004,
        y = H(x, z);
      wood.add(x, y + 0.55, z, 0.11, 1.15 + rnd() * 0.1, 0.11, rnd() * 0.3, null, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06);
      if (prev) {
        const dx = x - prev[0],
          dy = y - prev[1],
          dz = z - prev[2],
          len = Math.hypot(dx, dy, dz);
        [0.42, 0.86].forEach((hh) =>
          wood.add(
            (x + prev[0]) / 2,
            (y + prev[1]) / 2 + hh,
            (z + prev[2]) / 2,
            0.035,
            0.09,
            len * 1.02,
            Math.atan2(dx, dz),
            null,
            -Math.atan2(dy, Math.hypot(dx, dz)),
          ),
        );
      }
      prev = [x, y, z];
    }
    wood.build(ext);
  }
  // --- trees: a real branching oak, plus hedgerow and copse canopies across the country
  const leafGeo = (detail) => {
    const g = BGU.mergeVertices(new THREE.IcosahedronGeometry(1, detail)),
      p = g.attributes.position,
      col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      const n =
        1 + 0.2 * Math.sin(v.x * 4.1 + v.y * 3.3) * Math.cos(v.z * 3.7) + 0.1 * Math.sin(v.y * 8 + v.x * 6) + 0.06 * Math.sin(v.z * 15 + v.x * 13);
      v.multiplyScalar(n);
      v.y *= 0.78;
      p.setXYZ(i, v.x, v.y, v.z);
      const s = 0.55 + 0.45 * sm(-0.7, 0.8, v.y);
      col.set([s, s, s], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  };
  const lm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  windPatch(lm, U, 0.035, false);
  // canopy blobs at three levels of detail: the hero oak, the near country, the far hills
  const leaves = new Boxes(lm, leafGeo(3)),
    leavesMid = new Boxes(lm, leafGeo(2)),
    leavesFar = new Boxes(lm, leafGeo(1)),
    leavesHorizon = new Boxes(lm, leafGeo(0)),
    bark = new THREE.MeshStandardMaterial({ color: 0x4b392b, roughness: 1 });
  const tc = new THREE.Color();
  const oak = (bx, bz, scale) => {
    const by = H(bx, bz) - 0.2;
    const grow = (p0, dir, len, rad, depth) => {
      const p1 = p0.clone().addScaledVector(dir, len);
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.7, rad, len, 8), bark);
      cyl.position.copy(mid);
      cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      cyl.castShadow = true;
      ext.add(cyl);
      if (depth === 0) {
        for (let i = 0; i < 7; i++) {
          const o = new THREE.Vector3(rnd() - 0.5, rnd() - 0.3, rnd() - 0.5).multiplyScalar(1.9 * scale);
          tc.setHSL(0.27 + rnd() * 0.05, 0.62, 0.26 + rnd() * 0.12);
          const r = (0.7 + rnd() * 0.6) * scale;
          (bz > -100 ? leaves : leavesMid).add(
            p1.x + o.x,
            p1.y + o.y,
            p1.z + o.z,
            r,
            r,
            r,
            rnd() * 6.28,
            '#' + tc.getHexString(),
            rnd() * 0.5,
            rnd() * 0.5,
          );
        }
        return;
      }
      const n = depth === 3 ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + rnd() * 0.9,
          tilt = 0.45 + rnd() * 0.45;
        const nd = new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt))
          .add(dir.clone().multiplyScalar(0.55))
          .normalize();
        grow(p1, nd, len * (0.62 + rnd() * 0.15), rad * 0.6, depth - 1);
      }
    };
    grow(new THREE.Vector3(bx, by, bz), new THREE.Vector3(0.04, 1, 0.02).normalize(), 3.0 * scale, 0.42 * scale, 3);
  };
  oak(3.6, -74, 1.6);
  oak(-10.5, -128, 1.3);
  oak(13, -150, 1.1);
  {
    const farc = new THREE.Color(0x5f8fb8);
    const treeAt = (x, z, sz) => {
      const y = H(x, z),
        n = 3 + Math.floor(rnd() * 4),
        lean = (rnd() - 0.5) * sz * 0.5;
      const seen = inView(x, z, sz * 3),
        lod = z > -190 ? leavesMid : z > -1300 ? leavesFar : leavesHorizon;
      for (let j = 0; j < n; j++) {
        const r = sz * (0.5 + rnd() * 0.65),
          up = rnd();
        tc.setHSL(0.24 + rnd() * 0.08, 0.48 + rnd() * 0.22, 0.16 + rnd() * 0.13 + up * 0.05).lerp(farc, 0.6 * sm(700, 3000, -z));
        const blob = [
          x + (rnd() - 0.5) * sz * 1.4 + lean * up,
          y + sz * (0.45 + up * 0.95),
          z + (rnd() - 0.5) * sz * 1.4,
          r * (0.9 + rnd() * 0.5),
          r * (0.65 + rnd() * 0.5),
          r * (0.9 + rnd() * 0.5),
          rnd() * 6.28,
          '#' + tc.getHexString(),
          rnd() * 0.5,
          rnd() * 0.5,
        ];
        if (seen) lod.add(...blob);
      }
    };
    let placed = 0;
    for (let i = 0; i < 140000 && placed < 4200; i++) {
      const x = (rnd() - 0.5) * 3800,
        z = -150 - Math.pow(rnd(), 1.4) * 2700;
      const copse = Math.sin(x * 0.0062 + 1.7 * Math.sin(z * 0.0041)) * Math.cos(z * 0.0073 + 2 * Math.sin(x * 0.0029));
      const gx = Math.abs(((x + 3000 + Math.sin(z * 0.004) * 195) % 130) - 65),
        gz = Math.abs(((-z + Math.sin(x * 0.005) * 110) % 110) - 55);
      const hedge = Math.min(65 - gx, 55 - gz) < 3.5 && Math.sin(x * 0.031 + z * 0.027) > -0.25;
      const lone = rnd() < 0.0015;
      if (!(copse > 0.38 || hedge || lone)) continue;
      if (H(x, z) > 190) continue;
      const sz = lone ? 6 + rnd() * 4 : hedge ? 1.6 + rnd() * rnd() * 3.5 : 2.5 + rnd() * rnd() * 6;
      treeAt(x, z, sz);
      placed++;
    }
  }
  leaves.build(ext);
  leavesMid.build(ext);
  leavesFar.build(ext, { shadows: false }).receiveShadow = true;
  leavesHorizon.build(ext, { shadows: false });
  // --- life: farm with barn and silo, sheep on the near slope, wind pump, hay bales
  {
    const fx = -13,
      fz = -215,
      fy = H(fx, fz);
    const g = new THREE.Group();
    g.position.set(fx, fy - 0.3, fz);
    g.rotation.y = 0.5;
    ext.add(g);
    const white = new THREE.MeshStandardMaterial({ color: 0xf3efe4, roughness: 0.9 }),
      red = new THREE.MeshStandardMaterial({ color: 0x9c2f24, roughness: 0.85 }),
      roof = new THREE.MeshStandardMaterial({ color: 0x3d3a3f, roughness: 0.7 });
    const house = (x, z, w, h, d, wall, rf) => {
      XM(new THREE.BoxGeometry(w, h, d), wall, x, h / 2, z, 0, g).castShadow = true;
      const r = XM(new THREE.CylinderGeometry(0.01, d * 0.74, h * 0.55, 4), rf, x, h + h * 0.27, z, Math.PI / 4, g);
      r.scale.x = w / d;
      r.castShadow = true;
    };
    house(0, 0, 11, 6, 8, white, roof);
    house(18, -4, 16, 8, 10, red, roof);
    const silo = XM(
      new THREE.CylinderGeometry(2.4, 2.4, 13, 20),
      new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.4, metalness: 0.6 }),
      29,
      6.5,
      -8,
      0,
      g,
    );
    silo.castShadow = true;
    XM(new THREE.SphereGeometry(2.4, 20, 10, 0, 6.3, 0, Math.PI / 2), silo.material, 29, 13, -8, 0, g);
    // windows: dark glass by day, lit warm from dusk (the kitchen stays on all night)
    const pane = () => new THREE.MeshStandardMaterial({ color: 0x23323f, emissive: 0xffb45e, emissiveIntensity: 0, roughness: 0.3 });
    farmWin.push(pane(), pane(), pane());
    XM(new THREE.BoxGeometry(1.0, 1.6, 0.1), farmWin[0], -2, 3.6, 4.02, 0, g);
    XM(new THREE.BoxGeometry(1.0, 1.6, 0.1), farmWin[1], 2.5, 3.6, 4.02, 0, g);
    XM(new THREE.BoxGeometry(1.0, 1.6, 0.1), farmWin[1], -3.4, 3.6, -4.02, 0, g);
    XM(new THREE.BoxGeometry(0.1, 1.6, 1.0), farmWin[0], -5.52, 3.6, 1.5, 0, g);
    XM(new THREE.BoxGeometry(0.1, 1.6, 1.0), farmWin[2], -5.52, 3.6, -1.6, 0, g);
    XM(new THREE.BoxGeometry(0.1, 1.3, 1.1), farmWin[2], 9.98, 5.2, -4, 0, g); // barn loft
    farmGlow = new THREE.PointLight(0xffa24a, 0, 60, 2); // the yard, lit from the house
    farmGlow.position.set(-4, 3, 8);
    g.add(farmGlow);
    XM(new THREE.BoxGeometry(1.2, 2.2, 0.1), new THREE.MeshStandardMaterial({ color: 0x6b3b2a }), 0.2, 1.1, 4.02, 0, g);
  }
  {
    const wool = new Boxes(new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 1 }), new THREE.IcosahedronGeometry(1, 2)),
      dark = new Boxes(new THREE.MeshStandardMaterial({ color: 0x2a2623, roughness: 0.9 }), new THREE.IcosahedronGeometry(1, 1));
    for (let i = 0; i < 26; i++) {
      const x = -11 + rnd() * 20,
        z = -62 - rnd() * 80;
      if (Math.abs(x - pathX(z)) < 3) continue;
      const y = H(x, z),
        a = rnd() * 6.28,
        grazing = rnd() < 0.6;
      wool.add(x, y + 0.72, z, 0.62, 0.48, 0.42, a);
      dark.add(x + Math.cos(-a) * 0.68, y + (grazing ? 0.42 : 0.9), z + Math.sin(-a) * 0.68, 0.17, 0.2, 0.15, a);
      [
        [0.3, 0.14],
        [0.3, -0.14],
        [-0.3, 0.14],
        [-0.3, -0.14],
      ].forEach(([lx, lz]) =>
        dark.add(x + Math.cos(-a) * lx - Math.sin(-a) * lz, y + 0.2, z + Math.sin(-a) * lx + Math.cos(-a) * lz, 0.05, 0.22, 0.05),
      );
    }
    wool.build(ext);
    dark.build(ext);
  }
  {
    const px = 16,
      pz = -185,
      py = H(px, pz);
    const steel = new Boxes(new THREE.MeshStandardMaterial({ color: 0x8b9298, roughness: 0.5, metalness: 0.6 }));
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].forEach(([sx, sz]) => steel.add(px + sx * 0.9, py + 5, pz + sz * 0.9, 0.09, 10.2, 0.09, 0, null, sz * 0.16, -sx * 0.16));
    const rotor = S.dyn(new THREE.Group(), true);
    rotor.position.set(px, py + 10.4, pz + 0.25);
    ext.add(rotor);
    for (let i = 0; i < 12; i++) {
      const bl = XM(
        new THREE.BoxGeometry(0.5, 2.3, 0.03),
        steel.mat,
        Math.sin((i * Math.PI) / 6) * -1.2,
        Math.cos((i * Math.PI) / 6) * 1.2,
        0,
        0,
        rotor,
      );
      bl.rotation.z = (i * Math.PI) / 6;
      bl.rotation.y = 0.3;
    }
    anim.push((t) => {
      rotor.rotation.z = t * 1.1;
    });
    steel.add(px, py + 10.4, pz - 0.9, 0.05, 1.1, 1.6);
    steel.build(ext);
    const hay = new Boxes(new THREE.MeshStandardMaterial({ color: 0xd9bb62, roughness: 1 }), new THREE.CylinderGeometry(1, 1, 1, 18));
    for (let i = 0; i < 16; i++) {
      const x = -30 + rnd() * 62,
        z = -240 - rnd() * 130;
      hay.add(x, H(x, z) + 0.75, z, 0.78, 1.3, 0.78, rnd() * 3, null, Math.PI / 2);
    }
    hay.build(ext);
  }
  // --- cumulus with flat bases, lit from the sun side; birds
  {
    const cm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xdde6f0, emissiveIntensity: 0.62, fog: false });
    cloudMat = cm;
    const cl = new Boxes(cm, new THREE.IcosahedronGeometry(1, 2));
    [
      [-150, 330, -2100, 150],
      [230, 420, -2700, 210],
      [-420, 500, -3300, 260],
      [330, 360, -2400, 160],
      [20, 560, -3600, 300],
      [-60, 250, -1500, 80],
      [170, 235, -1300, 60],
    ].forEach(([x, y, z, r]) => {
      for (let k = 0; k < 26; k++) {
        const a = rnd() * 6.28,
          rr = Math.sqrt(rnd()) * r * 1.5,
          up = rnd();
        const s = r * (0.22 + rnd() * 0.36) * (1 - up * 0.4);
        cl.add(x + Math.cos(a) * rr * (1 - up * 0.5), y + up * r * 0.55 + s * 0.35, z + Math.sin(a) * rr * 0.5, s, s * 0.8, s);
      }
    });
    const m = cl.build(ext);
    m.castShadow = false;
    m.receiveShadow = false;
    anim.push((t) => {
      m.position.x = -60 + t * 2.2;
    });
  }
  {
    const bm = new THREE.MeshBasicMaterial({ color: 0x1c1f24, fog: false, side: THREE.DoubleSide }),
      flock = S.dyn(new THREE.Group());
    ext.add(flock);
    const birds = [];
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Group();
      b.position.set((i - 4) * 3.2 + rnd() * 2, Math.abs(i - 4) * -1.1 + rnd(), Math.abs(i - 4) * 4.5);
      const wl = new THREE.Group(),
        wr = new THREE.Group();
      const g1 = new THREE.PlaneGeometry(0.85, 0.24);
      g1.translate(0.42, 0, 0);
      g1.rotateX(-Math.PI / 2);
      wl.add(new THREE.Mesh(g1, bm));
      const g2 = g1.clone();
      g2.scale(-1, 1, 1);
      wr.add(new THREE.Mesh(g2, bm));
      b.add(wl, wr);
      flock.add(b);
      birds.push([wl, wr, rnd() * 6]);
    }
    anim.push((t) => {
      const u = (t * 0.022) % 1;
      flock.visible = tod.day > 0.25; // the flock roosts at night
      flock.position.set(-90 + u * 180, 38 + Math.sin(t * 0.3) * 3, -230 + Math.sin(u * 3.14) * 30);
      birds.forEach(([wl, wr, ph]) => {
        const a = Math.sin(t * 7 + ph) * 0.6;
        wl.rotation.z = a;
        wr.rotation.z = -a;
      });
    });
  }
  const sun = new THREE.DirectionalLight(0xfff1d9, 4.0);
  sun.position
    .copy(sunDir)
    .multiplyScalar(300)
    .add(new THREE.Vector3(0, 0, -90));
  sun.target.position.set(0, -6, -90);
  ext.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(Q.shadowSize(2048));
  sun.shadow.autoUpdate = false; // refreshed only when the light has moved (see the day block)
  Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 10, far: 700 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.25;
  ext.add(sun);
  const hemiX = new THREE.HemisphereLight(0xbfd8ff, 0x6f8a4a, 0.95);
  ext.add(hemiX);
  // the room's own daylight
  keyLight = new THREE.DirectionalLight(0xfff0d6, 4.2);
  const ld = new THREE.Vector3(0.62, 0.62, -0.7).normalize();
  keyLight.position
    .copy(ld)
    .multiplyScalar(14)
    .add(new THREE.Vector3(0, 1, 0));
  keyLight.target.position.set(0, 0.2, 1.2);
  Object.assign(keyLight.shadow.camera, { left: -4, right: 4, top: 5, bottom: -5, near: 1, far: 30 });
  keyLight.shadow.mapSize.setScalar(Q.shadowSize(2048));
  const hemiI = new THREE.HemisphereLight(0xbcd6ff, 0xb9a47c, 1.25);
  scene.add(hemiI);
  {
    scene.environment = ctx.envFromScene(null, 0.04);
    scene.environmentIntensity = 0.5;
  }
  // ---- night life. Its randomness comes from its own generator so the daytime layout never shifts.
  const nrnd = makeRnd(404);
  // fireflies over the near grass
  let flies = null;
  {
    const N = Q.count(150),
      pos = new Float32Array(N * 3),
      ph = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const z = -5 - Math.pow(nrnd(), 1.3) * 55,
        d = 5.2 - z,
        x = 0.3 - 0.047 * d + (nrnd() - 0.5) * 2 * (0.2 * d + 3);
      pos.set([x, H(x, z) + 0.35 + nrnd() * 1.3, z], i * 3);
      ph[i] = nrnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -30), 80);
    const fu = { uTime: U.uTime, uNight: { value: 0 }, uScale: { value: 1000 } };
    flies = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: fu,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `attribute float phase; uniform float uTime, uNight, uScale; varying float vA;
          void main(){ vec3 p = position; p.x += sin(uTime*.35+phase*6.)*.7; p.y += sin(uTime*.5+phase*9.)*.3; p.z += cos(uTime*.3+phase*4.)*.7;
            vA = smoothstep(.35,1., sin(uTime*(.8+fract(phase*3.7)*.9)+phase*40.))*uNight;
            vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv; gl_PointSize = max(2., .11*uScale/-mv.z); }`,
        fragmentShader: `varying float vA; void main(){ float r = length(gl_PointCoord-.5)*2.; float a = 1.-smoothstep(0.,1.,r); gl_FragColor = vec4(vec3(.8,1.,.3)*(a*a*3.2*vA), 1.); }`,
      }),
    );
    flies.frustumCulled = false;
    ext.add(flies);
    anim.push(() => {
      fu.uNight.value = tod.night;
      fu.uScale.value = (ctx.size.h * ctx.renderer.getPixelRatio()) / (2 * Math.tan((23 * Math.PI) / 180));
      flies.visible = tod.night > 0.01;
    });
  }
  // lit windows of far farms and a village on the hills
  let village = null;
  {
    village = new Boxes(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const spots = [
      [-120, -520, 5],
      [60, -690, 4],
      [-260, -980, 7],
      [210, -1250, 8],
      [-40, -1500, 6],
      [-420, -1900, 9],
      [330, -2100, 7],
    ];
    const lc = new THREE.Color();
    spots.forEach(([cx, cz, n]) => {
      for (let i = 0; i < n; i++) {
        const x = cx + (nrnd() - 0.5) * 70,
          z = cz + (nrnd() - 0.5) * 60,
          k = 1 + -z / 900;
        lc.setRGB(2.6, 1.5 + nrnd() * 0.5, 0.55 + nrnd() * 0.4).multiplyScalar(0.7 + nrnd() * 0.8);
        village.add(x, H(x, z) + 2 + nrnd() * 3, z, 0.9 * k, 0.7 * k, 0.9 * k, 0, lc.clone());
      }
    });
    village = village.build(ext, { shadows: false });
    village.material.fog = false;
  }
  // an occasional shooting star
  let meteor = null;
  {
    const mt = tex(256, 16, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.85, 'rgba(210,225,255,0.55)');
      gr.addColorStop(1, 'rgba(255,255,255,1)');
      g.fillStyle = gr;
      g.fillRect(0, h * 0.3, w, h * 0.4);
    });
    meteor = S.dyn(
      XM(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: mt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, color: 0xffffff }),
        0,
        0,
        0,
      ),
    );
    meteor.visible = false;
    const D = Math.PI / 180,
      dir = new THREE.Vector3();
    anim.push((t) => {
      const PERIOD = 53,
        k = Math.floor((t + 17) / PERIOD),
        u = ((t + 17) % PERIOD) / 0.9;
      meteor.visible = u < 1 && tod.night > 0.6;
      if (!meteor.visible) return;
      const az = (-2.7 + (hash01(k) - 0.5) * 7) * D,
        el = (8.2 + hash01(k + 77) * 2.4) * D,
        slope = 0.25 + hash01(k + 5) * 0.5,
        side = hash01(k + 31) < 0.5 ? -1 : 1;
      dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
      meteor.position.copy(dir).multiplyScalar(3300);
      meteor.position.x += side * u * 300;
      meteor.position.y -= slope * u * 300;
      meteor.rotation.set(0, 0, side > 0 ? -Math.atan(slope) : Math.PI + Math.atan(slope));
      meteor.scale.set(190, 7, 1);
      meteor.material.opacity = Math.sin(u * Math.PI) * 1.6;
    });
  }

  // ---- the clock: one continuous hour moves the sun and the moon, and everything else follows them
  {
    const D = Math.PI / 180,
      off = new THREE.Vector3(0, 0, -90),
      lightDir = new THREE.Vector3(),
      shadowDir = new THREE.Vector3(),
      cN = new THREE.Color();
    // twilight sky below the daytime range, keyed on the sun's elevation in degrees
    const TOP = [
      [-18, 0x050c24],
      [-10, 0x0a1638],
      [-4, 0x16235c],
      [4, 0x33469a],
    ];
    const HOR = [
      [-18, 0x14244f],
      [-10, 0x1f3166],
      [-5, 0x5d4c82],
      [-1.5, 0xe9865e],
      [4, 0xffb884],
    ];
    const toDir = (out, azDeg, elDeg) =>
      out.set(Math.sin(azDeg * D) * Math.cos(elDeg * D), Math.sin(elDeg * D), -Math.cos(azDeg * D) * Math.cos(elDeg * D)).normalize();
    anim.push(() => {
      const h = ENV.hour;
      // sun: rises 5:46, 50 degrees up at 13:00, sets 20:14; swings from behind-left to behind-right
      const dh = ((h - 13 + 36) % 24) - 12,
        elS = 12 + 38 * Math.cos((dh / 12) * Math.PI),
        azS = (dh / 7.23) * 115;
      // moon: a low arc straight out of the window, over the ridge from about 21:00 to 5:00
      const dm = ((h - 1 + 36) % 24) - 12,
        elM = -4 + 11.3 * (1 - smooth(4.6, 7.6, Math.abs(dm))) + 0.6 * Math.cos((dm / 8) * (Math.PI / 2)),
        azM = -1.6 + 0.55 * dm;
      const e = clamp((elS - 4) / 46), // the daytime blend of the approved look (0 at 4 degrees, 1 at noon)
        e2 = Math.pow(e, 0.6),
        up = smooth(-4, 3, elS), // direct sunlight
        day = smooth(-8, 4, elS), // daylight including twilight
        night = 1 - smooth(-15, -5, elS),
        moonUp = smooth(-1.5, 3, elM) * (1 - smooth(-9, -3, elS));
      // golden hour: the low afternoon sun (about 17:30 to sunset) turns sky, haze and light to gold; the
      // morning gets a lighter touch of it. Zero at 4 degrees, where the twilight ramps take over.
      const gold = (1 - smooth(10, 34, elS)) * smooth(4, 9, elS) * (dh > 0 ? 1 : 0.4);
      tod.day = day;
      tod.night = night;
      tod.lamp = 1 - smooth(4, 19, elS);
      tod.glow = night;

      toDir(sunDir, azS, Math.max(elS, -25));
      toDir(moonDir, azM, elM);
      // one key light outside: the sun, or the moon once the sun is gone (lifted a little so shadows stay readable)
      const sunKey = up > 0.02;
      if (sunKey) lightDir.copy(sunDir);
      else toDir(lightDir, azM * 3, Math.max(elM, 0) + 17);
      if (lightDir.angleTo(shadowDir) > 0.004) {
        shadowDir.copy(lightDir);
        sun.position.copy(lightDir).multiplyScalar(300).add(off);
        sun.shadow.needsUpdate = true;
      }
      if (sunKey) {
        lerpColor(sun.color, 0xff9a55, 0xfff1d9, e2).lerp(cN.set(0xffa544), 0.65 * gold);
        sun.intensity = (2.3 + 1.7 * e) * up;
      } else {
        sun.color.set(0x9db6ff);
        sun.intensity = 0.85 * moonUp;
      }

      // sky
      skyU.sunCol.value.copy(sun.color).multiplyScalar(sunKey ? 0.95 * up : 0);
      if (elS >= 4) {
        lerpColor(skyU.top.value, 0x33469a, 0x1a54d1, e).lerp(cN.set(0xa9bbd6), 0.95 * gold);
        lerpColor(skyU.hor.value, 0xffb884, 0xa8d4fc, Math.pow(e, 0.45)).lerp(cN.set(0xffbe58), gold);
      } else {
        ramp(TOP, elS, skyU.top.value);
        ramp(HOR, elS, skyU.hor.value);
      }
      skyU.moonCol.value.setRGB(0.82, 0.88, 1.0).multiplyScalar(moonUp);
      skyU.uNight.value = night * (1 - 0.3 * moonUp);
      ext.fog.color.copy(skyU.hor.value).multiplyScalar(0.93);
      U.uShade.value = lerp(0.25, 1, up);

      // ambient outside
      lerpColor(hemiX.color, 0x9a93cf, 0xbfd8ff, e)
        .lerp(cN.set(0xf0c890), 0.8 * gold)
        .lerp(cN.set(0x22346e), 1 - day);
      hemiX.groundColor.set(0x6f8a4a).lerp(cN.set(0x0c1424), 1 - day);
      hemiX.intensity = lerp(0.5, 0.62 + 0.33 * e, day);
      if (cloudMat) {
        lerpColor(cloudMat.emissive, 0xffb695, 0xdde6f0, e2)
          .lerp(cN.set(0xffc98c), 0.75 * gold)
          .lerp(cN.set(0x18244a), 1 - day);
        cloudMat.emissiveIntensity = lerp(0.55, 0.5 + 0.12 * e, day);
      }

      // lived-in lights: the farm from dusk (most of it asleep after midnight), far windows on the hills
      const dusk = 1 - smooth(-5, 1.5, elS),
        asleep = hourWindow(h, 23.7, 5.4, 0.6);
      farmWin[0].emissiveIntensity = 2.2 * dusk;
      farmWin[1].emissiveIntensity = 2.0 * dusk * (1 - asleep);
      farmWin[2].emissiveIntensity = 1.8 * dusk * (1 - 0.92 * asleep);
      farmGlow.intensity = 60 * dusk; // never hidden: a light that appears would recompile every lit shader out here
      village.visible = dusk > 0.01;
      village.material.color.setScalar(dusk * (1 - 0.45 * asleep));

      // the room: daylight through the window by day, moonlight spill at night
      const frontal = 0.55 + 0.45 * Math.max(0, Math.cos(azS * D));
      if (sunKey) {
        keyLight.color.copy(sun.color);
        keyLight.intensity = (2.2 + 2.0 * e) * frontal * up;
      } else {
        keyLight.color.set(0x9fb4ff);
        keyLight.intensity = 0.55 * moonUp + 0.1 * night;
      }
      lerpColor(hemiI.color, 0xd9b7a0, 0xbcd6ff, e)
        .lerp(cN.set(0xf2cfa0), 0.6 * gold)
        .lerp(cN.set(0x3a4270), 1 - day);
      hemiI.groundColor.set(0xb9a47c).lerp(cN.set(0x3b2c22), 1 - day);
      hemiI.intensity = lerp(0.34, 0.85 + 0.4 * e, day);
      scene.environmentIntensity = lerp(0.1, 0.5, day);
      ctx.post.exposure = lerp(1.0, 0.92 - 0.06 * (1 - e), day);
    });
  }
  // a hot-air balloon drifts across now and then
  {
    const bt = tex(256, 256, (g, w, h) => {
      const cols = ['#e2574c', '#f2e9d8', '#f2b441', '#f2e9d8'];
      for (let i = 0; i < 12; i++) {
        g.fillStyle = cols[i % 4];
        g.fillRect((i * w) / 12, 0, w / 12 + 1, h);
      }
      g.fillStyle = 'rgba(40,60,120,0.9)';
      g.fillRect(0, h * 0.46, w, h * 0.09);
    });
    const bal = S.dyn(new THREE.Group(), true),
      ropeMat = new THREE.MeshBasicMaterial({ color: 0x2a2018 });
    const env = XM(new THREE.SphereGeometry(7, 32, 24), new THREE.MeshStandardMaterial({ map: bt, roughness: 0.75 }), 0, 0, 0, 0, bal);
    const p = env.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y < 0) {
        const k = 1 + (y / 7) * 0.62;
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
    }
    env.geometry.computeVertexNormals();
    env.scale.set(1, 1.18, 1);
    XM(new THREE.BoxGeometry(1.5, 1.2, 1.5), new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 }), 0, -11.2, 0, 0, bal);
    [
      [-0.7, -0.7],
      [0.7, -0.7],
      [0.7, 0.7],
      [-0.7, 0.7],
    ].forEach(([x, z]) => {
      const r = XM(new THREE.CylinderGeometry(0.03, 0.03, 3.4, 4), ropeMat, x * 1.25, -9.2, z * 1.25, 0, bal);
      r.rotation.set(-z * 0.2, 0, x * 0.2);
    });
    ext.add(bal);
    anim.push((t) => {
      const u = ((t + 40) % 150) / 110;
      bal.visible = u < 1 && tod.day > 0.35; // balloons fly by daylight
      bal.position.set(-60 + u * 120, 40 + Math.sin(t * 0.21) * 3 + u * 10, -430 + u * 60);
      bal.rotation.y = t * 0.03;
    });
  }
  return { keyLight };
}
