// Forest: everything that moves through the air or on legs. Light shafts, pollen, fireflies, butterflies,
// rain, mist, falling leaves, smoke and steam, the owl and the deer.
import * as THREE from 'three';
import { GLSL_NOISE, hash01, makeRnd, mergeStatic, smooth } from '../../kit.js';
import { H, forestPatch, GOBO_SIZE } from './shared.js';

const FOG = `float fogK(vec3 wp){ float d = length(wp - cameraPosition); return exp(-uFogDen*uFogDen*d*d); }`;

export function buildLife(S, flora, camp) {
  const { ctx, scene, U, T, CAM } = S;
  const Q = ctx.quality;
  const out = {};
  const add = (o) => {
    o.frustumCulled = false;
    o.userData.noAO = true;
    o.userData.dyn = true;
    scene.add(o);
    return o;
  };
  const inst = (base, n, attrs) => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    if (base.attributes.uv) g.setAttribute('uv', base.attributes.uv);
    for (const k in attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(attrs[k][0]), attrs[k][1]));
    g.instanceCount = n;
    return g;
  };

  // ---------------------------------------------------------------- light shafts through the canopy gaps
  {
    const gaps = T.gaps
      .slice()
      .sort((a, b) => b[2] - a[2])
      .slice(0, Q.tier === 'low' ? 7 : 14);
    const gap = [],
      tile = [],
      seed = [];
    let n = 0;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        gaps.forEach((g, k) => {
          gap.push(g[0], 1 - g[1], g[2]);
          tile.push(i, j);
          seed.push(hash01(n * 7 + k));
          n++;
        });
    const base = new THREE.PlaneGeometry(1, 1, 1, 10);
    base.translate(0, 0.5, 0);
    const g = inst(base, n, { aGap: [gap, 3], aTile: [tile, 2], aSeed: [seed, 1] });
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uGoboU: U.uGoboU,
        uGoboV: U.uGoboV,
        uKeyDir: U.uKeyDir,
        uKeyCol: U.uKeyCol,
        uTile: U.uTile,
        uBeam: U.uBeam,
        uTime: U.uTime,
        uFogDen: U.uFogDen,
      },
      vertexShader: `attribute vec3 aGap; attribute vec2 aTile; attribute float aSeed;
        uniform vec3 uGoboU, uGoboV, uKeyDir; uniform vec2 uTile;
        varying vec2 vQ; varying vec3 vWp; varying float vSeed; varying float vLen;
        void main(){
          vec2 gq = (aGap.xy + aTile + uTile)*${GOBO_SIZE.toFixed(1)};
          vec3 B = uGoboU*gq.x + uGoboV*gq.y;
          float s0 = (27. - B.y)/uKeyDir.y, s1 = (-1.2 - B.y)/uKeyDir.y;
          vec3 C = B + uKeyDir*mix(s1, s0, position.y);
          vec3 sd = normalize(cross(uKeyDir, C - cameraPosition));
          float wd = aGap.z*${GOBO_SIZE.toFixed(1)}*1.05;
          vWp = C + sd*position.x*wd; vQ = vec2(position.x, position.y); vSeed = aSeed; vLen = abs(s0 - s1);
          gl_Position = projectionMatrix*viewMatrix*vec4(vWp,1.);
        }`,
      fragmentShader: `varying vec2 vQ; varying vec3 vWp; varying float vSeed; varying float vLen;
        uniform vec3 uKeyDir, uKeyCol; uniform float uBeam, uTime, uFogDen;
        ${GLSL_NOISE} ${FOG}
        void main(){
          float ac = 1. - abs(vQ.x)*2.;
          float a = ac*ac*(3. - 2.*ac);
          float st = vn(vec2(vQ.x*9. + vSeed*40., uTime*.04 + vSeed*9.))*.65 + vn(vec2(vQ.x*23. + vSeed*17., uTime*.07))*.35;
          a *= .35 + 1.1*st*st;
          a *= .8 + .2*vn(vec2(vQ.x*30., vQ.y*vLen*1.5 - uTime*.25 + vSeed*5.));
          vec3 vr = normalize(vWp - cameraPosition);
          float ph = .3 + .7*pow(max(dot(vr, uKeyDir), 0.), 2.);
          float d = length(vWp - cameraPosition);
          float ground = smoothstep(-.3, 2.2, vWp.y + vWp.z*.018);
          float top = 1. - smoothstep(.8, 1., vQ.y);
          a *= ph*ground*top*smoothstep(1.5, 6., d)*(.25 + .75*fogK(vWp));
          // Keep a soft skirt around the brighter threads where light enters the clearing.
          float canopy = smoothstep(1.8, 5., vWp.y)*(1. - smoothstep(9., 17., vWp.y));
          float threads = smoothstep(.35, .78, st);
          vec3 scatter = mix(vec3(1.,.91,.67), vec3(.48,.91,1.25), step(uKeyCol.r, uKeyCol.b));
          gl_FragColor = vec4(uKeyCol*a*uBeam*mix(vec3(.58), scatter*(.55 + .48*threads), canopy), 1.);
        }`,
    });
    out.beams = add(new THREE.Mesh(g, mat));
  }

  // ---------------------------------------------------------------- pollen / dust in the air, lit where the shafts are
  {
    const n = Q.count(520),
      r = makeRnd(61),
      pos = new Float32Array(n * 3),
      sd = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos.set([-8 + r() * 17, 0.3 + Math.pow(r(), 1.3) * 8, 9 - Math.pow(r(), 1.2) * 32], i * 3);
      sd.set([r() * 6.28, r() * 6.28, 0.5 + r()], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 3));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: U.uTime,
        uGust: U.uGust,
        uPx: U.uPx,
        uGobo: U.uGobo,
        uGoboU: U.uGoboU,
        uGoboV: U.uGoboV,
        uGoboAmt: U.uGoboAmt,
        uKeyCol: U.uKeyCol,
        uAmb: U.uAmb,
        uEnergy: U.uEnergy,
        uFogDen: U.uFogDen,
        uRain: U.uRain,
      },
      vertexShader: `attribute vec3 aSeed; uniform float uTime, uGust, uPx, uGoboAmt, uEnergy, uFogDen, uRain; uniform sampler2D uGobo; uniform vec3 uGoboU, uGoboV, uKeyCol, uAmb;
        varying vec3 vC; ${FOG}
        void main(){
          vec3 p = position;
          p.x += sin(uTime*.11 + aSeed.x)*.7 + sin(uTime*.31 + aSeed.y)*.15 + uGust*1.2*aSeed.z;
          p.y += sin(uTime*.09 + aSeed.y)*.5 + sin(uTime*.37 + aSeed.x)*.1;
          p.z += cos(uTime*.1 + aSeed.x*1.3)*.7 + uGust*.6;
          float gb = mix(1., texture2D(uGobo, vec2(dot(p,uGoboU), dot(p,uGoboV))/${GOBO_SIZE.toFixed(1)}).r, uGoboAmt);
          vec4 mv = viewMatrix*vec4(p,1.);
          gl_Position = projectionMatrix*mv;
          float sz = .022*aSeed.z*(1. + .45*uEnergy);
          gl_PointSize = max(1.5, sz*uPx/-mv.z);
          float tw = .7 + .3*sin(uTime*(.8 + aSeed.z) + aSeed.x*7.);
          float on = smoothstep(-.1, .1, .45 + .6*uEnergy - fract(aSeed.x*3.7));
          vC = (uKeyCol*gb*gb*1.8 + uAmb*.12)*tw*(.6 + 1.1*uEnergy)*on*fogK(p)*smoothstep(1., 3., -mv.z)*(1. - .8*uRain);
        }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 q = gl_PointCoord - .5; float a = smoothstep(.5, .08, length(q)); gl_FragColor = vec4(vC*a, 1.); }`,
    });
    add(new THREE.Points(g, mat));
  }

  // ---------------------------------------------------------------- fireflies
  {
    const n = Q.count(150),
      r = makeRnd(73),
      pos = new Float32Array(n * 3),
      sd = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const z = 8.5 - Math.pow(r(), 1.1) * 30,
        x = -7 + r() * 15;
      pos.set([x, H(x, z) + 0.35 + Math.pow(r(), 1.6) * 3.6, z], i * 3);
      // Interleave a rising drift through the gap above camp, including at idle on low.
      // Keep the original RNG sequence for the stream population.
      if (i % 3 === 0) {
        const q = (i * 0.618034) % 1;
        const depth = 10 + (8.5 - z) * 0.21;
        const spread = (x - 0.5) / 7.5;
        pos.set([
          0.35 + depth * (0.16 * Math.sin(q * 6.28 - 1.4) + 0.042 * spread),
          1.5 + depth * (0.15 + 0.3 * q + 0.05 * spread),
          9.4 - depth,
        ], i * 3);
      }
      sd.set([r() * 6.28, r() * 6.28, 0.6 + r() * 0.8, i / n], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 4));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: U.uTime, uPx: U.uPx, uNight: U.uFly, uEnergy: U.uEnergy, uPulse: U.uPulse, uFogDen: U.uFogDen },
      vertexShader: `attribute vec4 aSeed; uniform float uTime, uPx, uNight, uEnergy, uPulse, uFogDen; varying float vA, vHigh; ${FOG}
        void main(){
          vec3 p = position; float t = uTime*aSeed.z;
          float amp = .8 + .5*uEnergy;
          p.x += (sin(t*.23 + aSeed.x) + .5*sin(t*.61 + aSeed.y))*amp;
          p.y += (sin(t*.31 + aSeed.y) *.45 + .2*sin(t*.83 + aSeed.x))*amp + uPulse*.5;
          p.z += (cos(t*.19 + aSeed.x*2.) + .5*sin(t*.53 + aSeed.y*3.))*amp;
          vec4 mv = viewMatrix*vec4(p,1.);
          gl_Position = projectionMatrix*mv;
          float bl = pow(max(0., sin(t*.9 + aSeed.x*5.)), 5.) + .35*pow(max(0., sin(t*.9 + aSeed.x*5. - .9)), 3.);
          float on = smoothstep(aSeed.w - .08, aSeed.w + .08, .4 + .68*uEnergy);
          vHigh = smoothstep(3., 5., position.y);
          vA = max(mix(bl, .18 + .82*bl, vHigh), uPulse*uPulse)*on*uNight*fogK(p)*smoothstep(.8, 2.5, -mv.z);
          gl_PointSize = max(2., (.16 + .13*vHigh)*uPx/max(.8,-mv.z))*(.5 + .5*vA);
        }`,
      fragmentShader: `varying float vA, vHigh; void main(){
          float d = length(gl_PointCoord - .5);
          float core = 1. - smoothstep(.025, .14, d), halo = 1. - smoothstep(.0, .5, d);
          vec3 tint = mix(vec3(.55,1.,.16), vec3(1.,.64,.10), vHigh);
          gl_FragColor = vec4((vec3(1.,1.,.53)*core*4.5 + tint*halo*halo*1.15)*vA, 1.); }`,
    });
    add(new THREE.Points(g, mat));
  }

  // ---------------------------------------------------------------- mushroom glow halos
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(flora.shroomPos, 3));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: U.uTime, uPx: U.uPx, uGlow: U.uShroom, uEnergy: U.uEnergy, uPulse: U.uPulse, uFogDen: U.uFogDen },
      vertexShader: `uniform float uTime, uPx, uGlow, uEnergy, uPulse, uFogDen; varying float vA; ${FOG}
        void main(){ vec4 mv = viewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; gl_PointSize = max(3., .42*uPx/-mv.z);
          float wave = .5 + .5*sin(uTime*.9 - position.z*.35 + position.x*.5);
          vA = uGlow*(.6 + .4*mix(.5, wave, .35 + .65*uEnergy) + uPulse*.6)*fogK(position); }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - .5); float h = smoothstep(.5, 0., d); gl_FragColor = vec4(vec3(.1,.85,.6)*h*h*vA*.5, 1.); }`,
    });
    add(new THREE.Points(g, mat));
  }

  // ---------------------------------------------------------------- butterflies
  {
    const n = 12,
      r = makeRnd(88);
    // two wings, each a fore and hind lobe; x is the span (sign = side), z along the body
    const pos = [],
      uv = [];
    for (const s of [-1, 1]) {
      const quad = (x0, z0, x1, z1, u0, v0, u1, v1) => {
        pos.push(s * x0, 0, z0, s * x1, 0, z0, s * x1, 0, z1, s * x0, 0, z0, s * x1, 0, z1, s * x0, 0, z1);
        uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      };
      quad(0, -0.2, 1, 0.75, 0, 0, 1, 1);
    }
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    base.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const cen = [],
      sd = [],
      colr = [];
    const pal = [
      [1.0, 0.5, 0.08],
      [0.2, 0.55, 1.0],
      [1.0, 0.92, 0.5],
      [0.95, 0.95, 0.95],
    ];
    const homes = [
      [-0.9, 1.0, 4.8],
      [0.6, 0.9, 3.0],
      [-1.6, 1.3, 1.8],
      [1.4, 0.8, 0.5],
      [-0.4, 1.6, -1.5],
      [2.6, 1.2, -3],
      [-2.4, 1.5, -5],
      [0.4, 2.2, -7],
      [3.0, 1.6, -9],
      [-1.8, 2.0, -11],
      [0.2, 0.8, 5.8],
      [1.5, 1.8, -5],
    ];
    for (let i = 0; i < n; i++) {
      const hm = homes[i];
      cen.push(hm[0], H(hm[0], hm[2]) + hm[1], hm[2]);
      sd.push(r() * 6.28, r() * 6.28, 0.7 + r() * 0.6, (i + 0.5) / n);
      colr.push(...pal[i % pal.length]);
    }
    const g = inst(base, n, { aCen: [cen, 3], aSeed: [sd, 4], aCol: [colr, 3] });
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      uniforms: {
        uTime: U.uTime,
        uDay: U.uBfly,
        uEnergy: U.uEnergy,
        uPulse: U.uPulse,
        uKeyCol: U.uKeyCol,
        uAmb: U.uAmb,
        uGobo: U.uGobo,
        uGoboU: U.uGoboU,
        uGoboV: U.uGoboV,
        uGoboAmt: U.uGoboAmt,
        uFogCol: U.uFogCol,
        uFogDen: U.uFogDen,
      },
      vertexShader: `attribute vec3 aCen, aCol; attribute vec4 aSeed; uniform float uTime, uDay, uEnergy, uPulse; varying vec2 vUv; varying vec3 vCol; varying vec3 vWp; varying float vOn;
        vec3 path(float t){ return vec3(sin(t*.37 + aSeed.x)*1.5 + sin(t*.9 + aSeed.y)*.35, sin(t*.53 + aSeed.y)*.5 + sin(t*2.3 + aSeed.x)*.12, cos(t*.29 + aSeed.x*2.)*1.6 + sin(t*.8 + aSeed.y)*.3); }
        void main(){
          float t = uTime*aSeed.z;
          vec3 c = aCen + path(t), c2 = aCen + path(t + .12);
          c.y += uPulse*.8; c2.y += uPulse*.8;
          vec3 f = normalize(vec3(c2.x - c.x, 0., c2.z - c.z) + vec3(1e-4,0.,0.)), rgt = vec3(f.z, 0., -f.x);
          float flap = sin(t*13. + aSeed.x*9.)*(.75 + .2*uEnergy) + .25;
          float sp = abs(position.x), sgn = sign(position.x);
          vec3 lp = rgt*sgn*sp*cos(flap) + vec3(0.,1.,0.)*sp*sin(flap) + f*position.z;
          vOn = smoothstep(aSeed.w - .06, aSeed.w + .06, uDay*(.3 + .75*uEnergy));
          vWp = c + lp*.09*vOn;
          vUv = uv; vCol = aCol;
          gl_Position = projectionMatrix*viewMatrix*vec4(vWp,1.);
        }`,
      fragmentShader: `varying vec2 vUv; varying vec3 vCol; varying vec3 vWp; varying float vOn;
        uniform vec3 uKeyCol, uAmb, uGoboU, uGoboV, uFogCol; uniform sampler2D uGobo; uniform float uGoboAmt, uFogDen;
        ${FOG}
        void main(){
          if (vOn < .02) discard;
          // wing outline: a fore wing and a rounder hind wing
          vec2 q = vUv; float fore = length((q - vec2(.42,.36))/vec2(.56,.36)), hind = length((q - vec2(.3,.74))/vec2(.36,.27));
          float sh = min(fore, hind); if (sh > 1.) discard;
          float edge = smoothstep(.62, .95, sh);
          float veins = smoothstep(.75, 1., abs(sin(atan(q.y - .5, q.x)*9.)))*.35;
          vec3 c = mix(vCol, vec3(.03,.025,.02), max(edge, veins*step(.2, q.x)));
          float gb = mix(1., texture2D(uGobo, vec2(dot(vWp,uGoboU), dot(vWp,uGoboV))/${GOBO_SIZE.toFixed(1)}).r, uGoboAmt);
          c *= uAmb*1.3 + uKeyCol*gb*1.6;
          c = mix(uFogCol, c, fogK(vWp));
          gl_FragColor = vec4(c, 1.);
        }`,
    });
    add(new THREE.Mesh(g, mat));
  }

  // ---------------------------------------------------------------- rain
  {
    const n = Q.count(900),
      r = makeRnd(97),
      a = [];
    for (let i = 0; i < n; i++) a.push(-8 + r() * 17, r() * 12, 10 - r() * 22, 0.7 + r() * 0.6);
    const base = new THREE.PlaneGeometry(1, 1);
    const g = inst(base, n, { aP: [a, 4] });
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTime: U.uTime, uRain: U.uRain, uHaze: U.uHaze, uAmb: U.uAmb, uGust: U.uGust },
      vertexShader: `attribute vec4 aP; uniform float uTime, uRain, uGust; varying vec2 vQ; varying float vA;
        void main(){
          vec3 c = aP.xyz; c.y = mod(aP.y - uTime*8.5*aP.w, 12.) - .3;
          vec3 fall = normalize(vec3(.06 + uGust*.1, -1., .03));
          vec3 sd = normalize(cross(fall, c - cameraPosition));
          vec3 p = c + fall*position.y*.5*aP.w + sd*position.x*.02;
          vQ = position.xy; vA = step(fract(aP.x*13.7 + aP.z*7.1), uRain*1.15);
          gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `varying vec2 vQ; varying float vA; uniform float uRain; uniform vec3 uHaze, uAmb;
        void main(){ float a = (1. - abs(vQ.x)*2.)*(1. - abs(vQ.y)*2.)*vA*.75*uRain; if (a < .004) discard; gl_FragColor = vec4(uHaze*1.5 + uAmb, a); }`,
    });
    out.rain = add(new THREE.Mesh(g, mat));
  }

  // ---------------------------------------------------------------- mist banks drifting down the stream
  {
    const n = Q.tier === 'low' ? 5 : 9,
      r = makeRnd(103),
      a = [];
    for (let i = 0; i < n; i++) a.push(-3 + r() * 8, 0.5 + r() * 1.5, i / n, r());
    const g = inst(new THREE.PlaneGeometry(1, 1), n, { aP: [a, 4] });
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTime: U.uTime, uMist: U.uMist, uHaze: U.uHaze, uKeyCol: U.uKeyCol, uAmb: U.uAmb },
      vertexShader: `attribute vec4 aP; uniform float uTime; varying vec2 vQ; varying float vF; varying float vS;
        void main(){
          float ph = fract(aP.z + uTime*.012*(.7 + aP.w*.6));
          vec3 c = vec3(aP.x + sin(uTime*.05 + aP.w*20.)*1.2, 0., mix(-36., 6., ph));
          c.y = aP.y - c.z*.018;
          vec3 toC = normalize(vec3(cameraPosition.x - c.x, 0., cameraPosition.z - c.z));
          vec3 sd = vec3(toC.z, 0., -toC.x);
          vec3 p = c + sd*position.x*(9. + aP.w*5.) + vec3(0.,1.,0.)*position.y*(2.6 + aP.w*1.6);
          vQ = position.xy; vS = aP.w; vF = smoothstep(0., .12, ph)*(1. - smoothstep(.8, 1., ph));
          gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `varying vec2 vQ; varying float vF; varying float vS; uniform float uTime, uMist; uniform vec3 uHaze, uKeyCol, uAmb;
        ${GLSL_NOISE}
        void main(){
          vec2 q = vQ*vec2(3.2, 1.6) + vec2(vS*30. + uTime*.03, vS*7.);
          float n = vn(q)*.6 + vn(q*2.3 + 3.)*.4;
          float sh = (1. - smoothstep(.15, .5, abs(vQ.x)))*(1. - smoothstep(.1, .5, abs(vQ.y)));
          float a = smoothstep(.3, .75, n)*sh*vF*uMist*.55;
          if (a < .003) discard;
          gl_FragColor = vec4(uHaze*1.05 + uKeyCol*.12, a);
        }`,
    });
    out.mist = add(new THREE.Mesh(g, mat));
    out.mist.renderOrder = 3;
  }

  // ---------------------------------------------------------------- a flurry of falling leaves (rare)
  {
    const n = Q.count(170),
      r = makeRnd(111),
      a = [],
      b = [];
    for (let i = 0; i < n; i++) {
      a.push(-6 + r() * 11, 6 + r() * 5, 6 - r() * 16, r() * 9); // start xyz, delay s
      b.push(r() * 6.28, 0.6 + r() * 0.7, r(), r());
    }
    const g = inst(new THREE.PlaneGeometry(1, 1), n, { aA: [a, 4], aB: [b, 4] });
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uT: U.uLeafT,
        uKeyCol: U.uKeyCol,
        uAmb: U.uAmb,
        uGobo: U.uGobo,
        uGoboU: U.uGoboU,
        uGoboV: U.uGoboV,
        uGoboAmt: U.uGoboAmt,
        uFogCol: U.uFogCol,
        uFogDen: U.uFogDen,
      },
      vertexShader: `attribute vec4 aA, aB; uniform float uT; varying vec2 vQ; varying vec3 vWp; varying float vK; varying float vHue;
        void main(){
          float life = 7.5/aB.y, u = (uT - aA.w)/life;
          vK = step(0., u)*step(u, 1.);
          vec3 c = aA.xyz + vec3(3.2*u + sin(u*9. + aB.x)*.5, -(aA.y + .4)*u, 1.2*u + cos(u*7. + aB.x*2.)*.4);
          c.y = max(c.y, -c.z*.018 + .05);
          float sp = uT*3.*aB.y + aB.x;
          vec3 ax = normalize(vec3(sin(aB.x), .3, cos(aB.x)));
          vec3 e1 = normalize(cross(ax, vec3(0.,1.,0.))), e2 = cross(ax, e1);
          vec3 p = c + (ax*position.y + (e1*cos(sp) + e2*sin(sp))*position.x)*.17*vK;
          vQ = position.xy; vWp = p; vHue = aB.z;
          gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `varying vec2 vQ; varying vec3 vWp; varying float vK; varying float vHue;
        uniform vec3 uKeyCol, uAmb, uGoboU, uGoboV, uFogCol; uniform sampler2D uGobo; uniform float uGoboAmt, uFogDen;
        ${FOG}
        void main(){
          if (vK < .5) discard;
          float sh = length(vQ*vec2(2.6, 2.)) + .25*abs(sin(atan(vQ.x, vQ.y)*2.5)); if (sh > 1.) discard;
          vec3 c = mix(vec3(.85,.42,.05), vec3(.95,.75,.1), vHue); c = mix(c, vec3(.6,.12,.04), step(.82, vHue));
          c *= 1. - .4*smoothstep(.0,.06,abs(vQ.x))*0. - .35*(1. - smoothstep(0., .05, abs(vQ.x)));
          float gb = mix(1., texture2D(uGobo, vec2(dot(vWp,uGoboU), dot(vWp,uGoboV))/${GOBO_SIZE.toFixed(1)}).r, uGoboAmt);
          c *= uAmb*1.2 + uKeyCol*gb*2.2;
          gl_FragColor = vec4(mix(uFogCol, c, fogK(vWp)), 1.);
        }`,
    });
    out.leaves = add(new THREE.Mesh(g, mat));
  }

  // ---------------------------------------------------------------- smoke from the embers, steam from mug and kettle
  {
    const r = makeRnd(121),
      src = [],
      pr = [];
    const emit = (p, kind, n, rise, size, life) => {
      for (let i = 0; i < n; i++) {
        src.push(p.x, p.y, p.z, kind);
        pr.push(r(), rise * (0.8 + r() * 0.4), size * (0.7 + r() * 0.6), life * (0.8 + r() * 0.4));
      }
    };
    emit(camp.firePos, 0, 16, 3.4, 0.5, 9);
    emit(camp.mugPos, 1, 5, 0.3, 0.07, 3.2);
    emit(camp.kettlePos, 1, 5, 0.42, 0.1, 3.6);
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        src.filter((_, i) => i % 4 < 3),
        3,
      ),
    );
    g.setAttribute('aSrc', new THREE.Float32BufferAttribute(src, 4));
    g.setAttribute('aP', new THREE.Float32BufferAttribute(pr, 4));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: U.uTime,
        uPx: U.uPx,
        uSmoke: U.uSmoke,
        uSteam: U.uSteam,
        uHaze: U.uHaze,
        uAmb: U.uAmb,
        uKeyCol: U.uKeyCol,
        uGust: U.uGust,
        uEmber: U.uEmber,
      },
      vertexShader: `attribute vec4 aSrc, aP; uniform float uTime, uPx, uSmoke, uSteam, uGust, uEmber; varying float vA; varying float vWarm;
        void main(){
          float age = fract(uTime/aP.w + aP.x), k = aSrc.w;
          vec3 p = aSrc.xyz + vec3(0., age*aP.y, 0.);
          float sw = age*age*aP.y*.22;
          p.x += sin(uTime*.5 + aP.x*40. + age*4.)*sw + (.25 + uGust)*age*aP.y*.35;
          p.z += cos(uTime*.4 + aP.x*30. + age*3.)*sw;
          vec4 mv = viewMatrix*vec4(p,1.);
          gl_Position = projectionMatrix*mv;
          gl_PointSize = max(2., aP.z*(.35 + age*1.4)*uPx/-mv.z);
          vA = sin(age*3.1416)*(1. - age*.5)*mix(uSmoke*.3, uSteam*.3, k);
          vWarm = (1. - k)*uEmber*(1. - smoothstep(0., .25, age));
        }`,
      fragmentShader: `varying float vA; varying float vWarm; uniform vec3 uHaze, uAmb, uKeyCol;
        void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .05, d)*vA; if (a < .004) discard;
          gl_FragColor = vec4(uHaze*.7 + uAmb*.9 + uKeyCol*.08 + vec3(1.,.4,.1)*vWarm*.6, a); }`,
    });
    add(new THREE.Points(g, mat)).renderOrder = 4;
  }

  // ---------------------------------------------------------------- the owl (asleep by day, watching at night)
  {
    const owl = new THREE.Group();
    owl.position.copy(flora.perch);
    owl.rotation.y = 0.25;
    owl.scale.setScalar(1.15);
    owl.userData.dyn = true;
    const feather = forestPatch(new THREE.MeshLambertMaterial({ color: 0x4a3c30 }), U, {});
    const pale = forestPatch(new THREE.MeshLambertMaterial({ color: 0x8d7a62 }), U, {});
    const body = new THREE.Group();
    const part = (geo, mat, x, y, z, sx, sy, sz, parent = body, rx = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.set(rx, 0, rz);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const sph = new THREE.SphereGeometry(1, 14, 10);
    part(sph, feather, 0, 0.19, 0, 0.125, 0.2, 0.115);
    part(sph, pale, 0, 0.17, 0.045, 0.092, 0.15, 0.08);
    part(sph, feather, -0.11, 0.2, -0.01, 0.04, 0.16, 0.085, body, 0, 0.12);
    part(sph, feather, 0.11, 0.2, -0.01, 0.04, 0.16, 0.085, body, 0, -0.12);
    part(new THREE.ConeGeometry(0.05, 0.16, 6), feather, 0, 0.0, -0.07, 1, 1, 0.5, body, -2.6);
    owl.add(body);
    const head = new THREE.Group();
    head.position.y = 0.4;
    part(sph, feather, 0, 0, 0, 0.115, 0.098, 0.105, head);
    part(sph, pale, -0.045, 0.0, 0.07, 0.052, 0.056, 0.04, head);
    part(sph, pale, 0.045, 0.0, 0.07, 0.052, 0.056, 0.04, head);
    part(new THREE.ConeGeometry(0.03, 0.09, 5), feather, -0.075, 0.1, 0.0, 1, 1, 0.6, head, 0, 0.35);
    part(new THREE.ConeGeometry(0.03, 0.09, 5), feather, 0.075, 0.1, 0.0, 1, 1, 0.6, head, 0, -0.35);
    part(new THREE.ConeGeometry(0.014, 0.04, 4), new THREE.MeshLambertMaterial({ color: 0x2a2018 }), 0, -0.025, 0.105, 1, 1, 1, head, 2.2);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const eyes = [];
    for (const s of [-1, 1]) {
      const e = new THREE.Group();
      e.position.set(s * 0.045, 0.008, 0.106);
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.024, 12), eyeMat);
      const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.011, 10), new THREE.MeshBasicMaterial({ color: 0x050505 }));
      pupil.position.z = 0.002;
      iris.userData.noAO = pupil.userData.noAO = true;
      e.add(iris, pupil);
      e.userData.dyn = true;
      head.add(e);
      eyes.push(e);
    }
    head.userData.dyn = true;
    owl.add(head);
    scene.add(owl);
    mergeStatic(body);
    mergeStatic(head);
    head.traverse((o) => (o.castShadow = false)); // it turns; the shadow map is static (see forest.js)
    Object.assign(out, { owl, owlHead: head, owlEyes: eyes, owlEyeMat: eyeMat });
  }

  // ---------------------------------------------------------------- the stag that crosses far back (rare)
  {
    const deer = new THREE.Group();
    deer.userData.dyn = true;
    deer.userData.noAO = true;
    const hide = forestPatch(new THREE.MeshLambertMaterial({ color: 0x5a3c26 }), U, {});
    const dark = forestPatch(new THREE.MeshLambertMaterial({ color: 0x2c2018 }), U, {});
    const paleM = forestPatch(new THREE.MeshLambertMaterial({ color: 0xc9b89a }), U, {});
    const sph = new THREE.SphereGeometry(1, 12, 8);
    const P = (geo, mat, x, y, z, sx, sy, sz, parent, rz = 0, rx = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.set(rx, 0, rz);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const torso = new THREE.Group();
    P(sph, hide, 0, 1.05, 0, 0.56, 0.27, 0.2, torso);
    P(sph, hide, 0.34, 1.1, 0, 0.3, 0.29, 0.2, torso);
    P(sph, hide, -0.36, 1.07, 0, 0.27, 0.27, 0.2, torso);
    P(sph, paleM, -0.62, 1.12, 0, 0.07, 0.11, 0.07, torso, 0.5);
    P(sph, paleM, 0, 0.92, 0, 0.42, 0.14, 0.16, torso);
    deer.add(torso);
    const neck = new THREE.Group();
    neck.position.set(0.52, 1.2, 0);
    P(new THREE.CylinderGeometry(0.1, 0.16, 0.62, 8), hide, 0.14, 0.26, 0, 1, 1, 1, neck, -0.5);
    const hd = new THREE.Group();
    hd.position.set(0.3, 0.56, 0);
    P(sph, hide, 0.04, 0, 0, 0.14, 0.095, 0.085, hd);
    P(new THREE.CylinderGeometry(0.04, 0.07, 0.2, 7), hide, 0.2, -0.04, 0, 1, 1, 1, hd, -1.75);
    P(sph, dark, 0.3, -0.06, 0, 0.03, 0.028, 0.03, hd);
    for (const s of [-1, 1]) {
      P(new THREE.ConeGeometry(0.035, 0.15, 5), hide, -0.04, 0.1, s * 0.09, 1, 1, 0.5, hd, 0.3, s * 0.9);
      // antlers: a main beam sweeping back and up with three tines
      const beam = [
        [0, 0.08, s * 0.05],
        [-0.1, 0.3, s * 0.16],
        [-0.12, 0.52, s * 0.25],
        [0.0, 0.72, s * 0.28],
      ].map((p) => new THREE.Vector3(...p));
      const seg = (a, b, r) => {
        const m = P(new THREE.CylinderGeometry(r * 0.7, r, a.distanceTo(b), 5), dark, 0, 0, 0, 1, 1, 1, hd);
        m.position.copy(a).lerp(b, 0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      };
      for (let i = 0; i < 3; i++) seg(beam[i], beam[i + 1], 0.02 - i * 0.004);
      seg(beam[1], beam[1].clone().add(new THREE.Vector3(0.2, 0.12, s * 0.03)), 0.013);
      seg(beam[2], beam[2].clone().add(new THREE.Vector3(0.17, 0.16, s * 0.04)), 0.012);
      seg(beam[2], beam[2].clone().add(new THREE.Vector3(-0.14, 0.14, s * 0.05)), 0.011);
    }
    neck.add(hd);
    deer.add(neck);
    const legs = [];
    const legGeo = new THREE.CylinderGeometry(0.045, 0.03, 0.5, 6);
    legGeo.translate(0, -0.25, 0);
    const shinGeo = new THREE.CylinderGeometry(0.03, 0.022, 0.52, 6);
    shinGeo.translate(0, -0.26, 0);
    [
      [0.4, 0.085, 0],
      [0.4, -0.085, Math.PI],
      [-0.42, 0.085, Math.PI],
      [-0.42, -0.085, 0],
    ].forEach(([x, z, ph]) => {
      const hip = new THREE.Group();
      hip.position.set(x, 0.98, z);
      const up = new THREE.Mesh(legGeo, hide);
      const knee = new THREE.Group();
      knee.position.y = -0.48;
      const shin = new THREE.Mesh(shinGeo, dark);
      up.castShadow = shin.castShadow = true;
      knee.add(shin);
      hip.add(up, knee);
      deer.add(hip);
      legs.push({ hip, knee, ph, front: x > 0 });
    });
    deer.scale.setScalar(1.3);
    deer.visible = false;
    deer.traverse((o) => (o.castShadow = false));
    scene.add(deer);
    mergeStatic(torso);
    mergeStatic(hd);
    Object.assign(out, { deer, deerNeck: neck, deerHead: hd, deerLegs: legs });
  }

  /** Places the stag for event time `e` seconds (0..34). */
  out.poseDeer = (e) => {
    const d = out.deer;
    if (e < 0 || e > 34) {
      d.visible = false;
      return;
    }
    d.visible = true;
    // walk in, stop and look, walk on
    const stop = smooth(11, 13.5, e) - smooth(19.5, 22, e);
    const walked = e - 8 * (smooth(11, 13.5, e) * 0 + 0) - (e > 12.25 ? Math.min(e, 20.75) - 12.25 : 0) * 1.0;
    const dist = walked * 0.78;
    const x = -8.5 + dist,
      z = -17.3 + 0.5 * Math.sin(x * 0.28);
    const dz = 0.5 * 0.28 * Math.cos(x * 0.28);
    d.position.set(x, H(x, z) - 0.04, z);
    d.rotation.y = -Math.atan2(dz, 1);
    const ph = dist * 5.2,
      go = 1 - stop;
    out.deerLegs.forEach((l) => {
      const a = Math.sin(ph + l.ph);
      l.hip.rotation.z = a * 0.42 * go;
      l.knee.rotation.z = (l.front ? 1 : -1) * Math.max(0, Math.cos(ph + l.ph)) * 0.75 * go;
    });
    d.position.y += Math.abs(Math.sin(ph)) * 0.015 * go;
    out.deerNeck.rotation.z = -0.12 * (1 - stop) + 0.3 * stop + 0.04 * Math.sin(ph * 2) * go;
    out.deerHead.rotation.y = -stop * 1.2; // turns to look this way
    out.deerHead.rotation.z = 0.12 * (1 - stop) - 0.3 * stop;
  };
  return out;
}
