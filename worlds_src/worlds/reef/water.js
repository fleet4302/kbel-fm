// Reef: the water itself. The scattering dome, the underside of the surface (Snell's window with the sky in
// it, total internal reflection outside), the sun shafts, drifting plankton and the bubble streams.
import * as THREE from 'three';
import { hash01, makeRnd } from '../../kit.js';
import { REEF_FRAG, SURF, groundY } from './shared.js';

/** The plankton field repeats in this box around the camera (x, y, z in metres); its drift wraps at it. */
export const PLANKTON_BOX = [16, 6, 16];

export function buildWater(S) {
  const { ctx, scene, U } = S;
  const Q = ctx.quality;
  const rnd = makeRnd(9107);
  const out = {};
  const add = (o, order = 0) => {
    o.frustumCulled = false;
    o.userData.noAO = true;
    o.userData.dyn = true;
    o.renderOrder = order;
    scene.add(o);
    return o;
  };
  const uni = (extra) => Object.assign({}, U, extra);

  // ---------------------------------------------------------------- the water column behind everything
  add(
    new THREE.Mesh(
      new THREE.SphereGeometry(150, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        uniforms: uni({}),
        vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*viewMatrix*vec4(position + cameraPosition, 1.); }`,
        fragmentShader: `varying vec3 vD; ${REEF_FRAG} void main(){ gl_FragColor = vec4(waterColor(normalize(vD)), 1.); }`,
      }),
    ),
    -10,
  );

  // ---------------------------------------------------------------- the surface seen from below
  const SU = (out.SU = {
    uSkyZen: { value: new THREE.Color() },
    uSkyHor: { value: new THREE.Color() },
    uSunAir: { value: new THREE.Vector3(0, 1, 0) },
    uDisc: { value: new THREE.Color() },
    uCloud: { value: new THREE.Color() },
    uMirror: { value: new THREE.Color() },
    uChop: { value: 0.3 },
    uStars: { value: 0 },
  });
  {
    const g = new THREE.PlaneGeometry(240, 240, 1, 1);
    g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: uni(SU),
        vertexShader: `varying vec3 vWp; void main(){ vec4 w = modelMatrix*vec4(position,1.); vWp = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying vec3 vWp; ${REEF_FRAG}
          uniform vec3 uSkyZen, uSkyHor, uSunAir, uDisc, uCloud, uMirror; uniform float uChop, uStars;
          float h31(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
          vec3 sky(vec3 r){
            float y = max(r.y, 0.);
            vec3 c = mix(uSkyHor, uSkyZen, smoothstep(0., .85, y));
            float sd = max(dot(r, uSunAir), 0.);
            c += uDisc*(smoothstep(.9972, .9993, sd) + pow(sd, 220.)*.12 + pow(sd, 18.)*.008);
            vec2 cp = r.xz/(r.y + .25)*.11 + vec2(uTime*.0016, uTime*.0007);
            float cl = texture2D(uNoise, cp).r*.6 + texture2D(uNoise, cp*2.7 + .3).g*.4;
            c = mix(c, uCloud*(.75 + .5*pow(sd, 6.)), smoothstep(.56, .76, cl)*.6*smoothstep(.05, .3, r.y));
            if (uStars > .01) { vec3 p = r*90., i = floor(p); float h = h31(i);
              c += vec3(.8,.9,1.)*step(.985, h)*(1. - smoothstep(.1, .35, length(fract(p) - .5)))*uStars*2.5; }
            return c;
          }
          void main(){
            vec3 v = vWp - cameraPosition; float dist = length(v); v /= dist;
            vec2 p = vWp.xz; float t = uTime;
            vec2 pa = p*vec2(.6, 1.);
            vec2 g = (texture2D(uNoise, pa*.07 + vec2(t*.011, t*.007)).rg - .5)*.03
                   + (texture2D(uNoise, pa*.31 + vec2(-t*.019, t*.013)).gb - .5)*.07
                   + (texture2D(uNoise, pa*1.3 + vec2(t*.031, -t*.042)).br - .5)*.5;
            // the handover ring is a real ripple running out across the surface
            float rd = length(p - uRing.xy) - uRing.z; g += normalize(p - uRing.xy + 1e-3)*sin(rd*5.)*exp(-rd*rd*1.2)*uRing.w*.5;
            g *= uChop/(1. + dist*.035);
            vec3 n = normalize(vec3(g.x, -1., g.y));
            vec3 r = refract(v, n, 1.333);
            float open = step(.5, dot(r, r));
            float ct = max(dot(r, -n), 0.);
            float fres = mix(1., .02 + .98*pow(1. - ct, 5.), open);
            vec3 rf = reflect(v, n);
            float glint = pow(max(dot(rf, vec3(uSunDir.x, -uSunDir.y, uSunDir.z)), 0.), 6.);
            vec3 under = waterColor(rf)*.8 + uMirror*(smoothstep(.12, .75, -rf.y) + .35*glint);
            vec3 col = mix(sky(normalize(r + vec3(0., 1e-4, 0.))), under, fres);
            col *= .35 + .65*whaleShade(vWp.xz);
            gl_FragColor = vec4(applyWater(col, vWp), 1.);
          }`,
      }),
    );
    m.position.y = SURF;
    add(m, -5);
  }

  // ---------------------------------------------------------------- sun shafts
  {
    const n = Q.count(72);
    const ray = [],
      len = [];
    for (let i = 0; i < 120; i++) {
      const x = (rnd() - 0.5) * 15,
        z = -14 + rnd() * 17,
        w = 0.18 + rnd() * rnd() * 0.9,
        l = 4 + rnd() * 5.5;
      if (hash01(i + 400) >= Q.instances) continue;
      ray.push(x, z, rnd(), w);
      len.push(l);
    }
    const base = new THREE.PlaneGeometry(1, 1, 1, 6);
    base.translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('aRay', new THREE.InstancedBufferAttribute(new Float32Array(ray), 4));
    g.setAttribute('aLen', new THREE.InstancedBufferAttribute(new Float32Array(len), 1));
    g.instanceCount = len.length;
    out.RU = { uRayCol: { value: new THREE.Color() } };
    add(
      new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          uniforms: uni(out.RU),
          vertexShader: `attribute vec4 aRay; attribute float aLen; varying vec2 vUv; varying float vI; ${REEF_FRAG}
            void main(){
              vec3 axis = -uSunDir;
              vec2 o = aRay.xy + vec2(sin(uTime*.05 + aRay.z*6.3), cos(uTime*.04 + aRay.z*4.1))*.7;
              vec3 top = vec3(o.x, uSurfY, o.y);
              vec3 c = top + axis*position.y*aLen;
              vec3 toC = c - cameraPosition; float dist = length(toC);
              vec3 side = normalize(cross(axis, toC));
              vec3 wp = c + side*position.x*aRay.w*(.5 + position.y*1.9);
              float n1 = texture2D(uNoise, o*.07 + vec2(uTime*.019, aRay.z)).r;
              float n2 = texture2D(uNoise, o*.19 + vec2(-uTime*.031, aRay.z*3.)).g;
              float fwd = max(dot(toC/dist, uSunDir), 0.);
              vI = smoothstep(.3, .7, n1)*(.35 + n2)*.7*(.3 + .7*fwd*fwd)*exp(-dist*(uExt.g + uExt.b)*.5)*whaleShade(o);
              vUv = vec2(position.x*2., position.y);
              gl_Position = projectionMatrix*viewMatrix*vec4(wp, 1.);
            }`,
          fragmentShader: `uniform vec3 uRayCol; varying vec2 vUv; varying float vI;
            void main(){
              float a = 1. - smoothstep(0., 1., abs(vUv.x)); a *= a;
              // Split the broad shaft into uneven filaments, widening with the existing ray cone.
              float core = 1. - smoothstep(.0, .16, abs(vUv.x + .14));
              float thread = 1. - smoothstep(.0, .07, abs(vUv.x - .24));
              a *= smoothstep(0., .19, vUv.y)*(1. - smoothstep(.4, 1., vUv.y));
              vec3 tint = mix(vec3(1.), vec3(.42, .93, 1.12), smoothstep(.08, .8, vUv.y));
              gl_FragColor = vec4(uRayCol*tint*a*vI*(.81 + .94*core + .65*thread), 1.);
            }`,
        }),
      ),
      20,
    );
  }

  // ---------------------------------------------------------------- marine snow / plankton
  {
    const n = Q.count(1400);
    const pos = new Float32Array(n * 3),
      seed = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = rnd() * 16;
      pos[i * 3 + 1] = rnd() * 6;
      pos[i * 3 + 2] = rnd() * 16;
      seed[i * 2] = rnd();
      seed[i * 2 + 1] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
    out.PU = {
      uDrift: { value: new THREE.Vector3() },
      uDensity: { value: 0.4 },
      uSnow: { value: new THREE.Color() },
      uGlow: { value: new THREE.Color() },
      uPx: { value: 1 },
    };
    add(
      new THREE.Points(
        g,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: uni(out.PU),
          vertexShader: `attribute vec2 aSeed; uniform vec3 uDrift, uSnow, uGlow; uniform float uDensity, uPx; varying vec3 vC; ${REEF_FRAG}
            void main(){
              vec3 box = vec3(${PLANKTON_BOX.map((v) => v.toFixed(1)).join(', ')});
              vec3 p = position + uDrift + vec3(sin(uTime*.31 + aSeed.x*40.), sin(uTime*.23 + aSeed.y*31.), cos(uTime*.27 + aSeed.x*23.))*.12;
              vec3 org = vec3(cameraPosition.x - 8., -.2, cameraPosition.z - 13.);
              p = mod(p - org, box) + org;
              vec4 mv = viewMatrix*vec4(p, 1.);
              float on = step(aSeed.x, uDensity);
              float tw = .5 + .5*sin(uTime*(.5 + aSeed.y*1.3) + aSeed.x*90.);
              float ring = ringAt(p);
              vec3 T = exp(-uExt*(-mv.z));
              vC = (uSnow*(.5 + .5*aSeed.y)*(uCaus.y + uCaus.x*caustic(p)*.6) + uGlow*(tw*tw + ring*3.))*T*on*smoothstep(.3, 1.2, -mv.z);
              gl_PointSize = clamp(uPx*(.018 + .03*aSeed.y)/-mv.z, 1.2, 16.);
              gl_Position = projectionMatrix*mv;
            }`,
          fragmentShader: `varying vec3 vC; void main(){ vec2 d = gl_PointCoord - .5; float a = 1. - smoothstep(.1, .5, length(d)); gl_FragColor = vec4(vC*a, 1.); }`,
        }),
      ),
      25,
    );
  }

  // ---------------------------------------------------------------- bubble streams (a vent in the reef, the boat)
  {
    const vents = S.vents || [];
    const per = 26,
      n = vents.length * per;
    const pos = new Float32Array(n * 3),
      seed = new Float32Array(n * 2);
    vents.forEach((v, k) => {
      for (let i = 0; i < per; i++) {
        const j = k * per + i;
        pos[j * 3] = v[0];
        pos[j * 3 + 1] = v[1];
        pos[j * 3 + 2] = v[2];
        seed[j * 2] = rnd();
        seed[j * 2 + 1] = rnd();
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
    out.BU = { uPx: { value: 1 }, uBub: { value: new THREE.Color() }, uRate: { value: 1 } };
    add(
      new THREE.Points(
        g,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: uni(out.BU),
          vertexShader: `attribute vec2 aSeed; uniform float uPx, uRate; uniform vec3 uBub; uniform vec4 uFlow; varying vec4 vC; ${REEF_FRAG}
            void main(){
              float life = fract(uTime*(.07 + .05*aSeed.y) + aSeed.x);
              float h = (uSurfY - position.y)*life;
              vec3 p = position + vec3(0., h, 0.);
              p.xz += vec2(sin(h*3.1 + aSeed.x*40.), cos(h*2.7 + aSeed.y*40.))*(.03 + .05*life) + uFlow.xy*h*.25;
              vec4 mv = viewMatrix*vec4(p, 1.);
              float on = step(aSeed.y, uRate);
              vC = vec4(uBub*exp(-uExt*(-mv.z)*.7), on*smoothstep(0., .04, life)*(1. - smoothstep(.9, 1., life)));
              gl_PointSize = clamp(uPx*(.012 + .028*aSeed.x)*(.6 + life)/-mv.z, 1.5, 22.);
              gl_Position = projectionMatrix*mv;
            }`,
          fragmentShader: `varying vec4 vC; void main(){ vec2 d = gl_PointCoord - .5; float r = length(d)*2.;
            float rim = smoothstep(.55, .9, r)*(1. - smoothstep(.9, 1., r)); float hi = 1. - smoothstep(0., .3, length(d - vec2(-.15, -.18))*2.);
            float a = (rim*.8 + hi*.9 + .12*(1. - smoothstep(.9, 1., r)))*vC.a; if (a < .01) discard; gl_FragColor = vec4(vC.rgb*(1. + hi), a); }`,
        }),
      ),
      24,
    );
  }
  void groundY;
  return out;
}
