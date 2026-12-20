// Aurora: the sky dome (arctic day, twilight bands, stars, the Milky Way, meteors) and the aurora itself.
// The curtains are raymarched once per frame into a small direction-space texture (azimuth x elevation
// around where the camera looks); the sky dome reads it, so the mirrored render for the ice gets it too.
import * as THREE from 'three';

const N1 = `float h11(float n){ return fract(sin(n*127.1)*43758.5453); }
float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h11(i), h11(i+1.), f); }`;

export function buildSky(S) {
  const { ctx, scene, U } = S;
  const renderer = ctx.renderer;
  const tier = ctx.quality.tier;
  const res = tier === 'high' ? 512 : tier === 'mid' ? 384 : 256;
  const steps = tier === 'high' ? 30 : tier === 'mid' ? 24 : 18;
  const ex = renderer.extensions;
  const hdr = ex.has('EXT_color_buffer_float') || ex.has('EXT_color_buffer_half_float');
  const store = hdr ? 1 : 0.22;
  const rt = ctx.track(
    new THREE.WebGLRenderTarget(res, res, {
      type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    }),
  );
  const F = (v = 0) => ({ value: v });
  const A = {
    uAzC: F(),
    uAzHalf: F(0.45),
    uElMax: F(0.75),
    uT: F(), // ray shimmer clock
    uFold: F(), // fold travel clock
    uGain: F(1),
    uPink: F(),
    uFlare: F(),
    uTall: F(),
    uStore: F(store),
    uAct: { value: new THREE.Vector4(1, 1, 1, 1) }, // per ribbon activity
  };
  const auroraMat = new THREE.ShaderMaterial({
    uniforms: A,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `precision highp float;
      varying vec2 vUv;
      uniform float uAzC, uAzHalf, uElMax, uT, uFold, uGain, uPink, uFlare, uTall, uStore; uniform vec4 uAct;
      ${N1}
      const float Y0 = 90., Y1 = 270., FMAX = 1500., W0 = 6.;
      vec3 pal(float h, float pink){
        vec3 c = mix(vec3(.10,1.,.36), vec3(.04,.82,.6), smoothstep(.04,.36,h));
        c = mix(c, vec3(.5,.24,1.25), smoothstep(.3,1.,h));
        return c + vec3(1.,.22,.5)*pink*(1.-smoothstep(0.,.09,h));
      }
      // A curtain is a thin vertical sheet standing on a wavy line in the ground plane, brightest along its
      // lower hem. R = (cos, sin of the line's heading, offset across it, seed). g() is the signed distance
      // across the sheet; each march step integrates the sheet's Gaussian exactly between its two ends, so
      // the sheet can be thin and there are no bands however few steps are taken.
      float gOf(vec2 xf, vec4 R){
        float u = xf.x*R.x + xf.y*R.y, v = -xf.x*R.y + xf.y*R.x - R.z, sd = R.w;
        return v - (52.*sin(u*.0085 + sd*1.7 + uFold*.11) + 34.*sin(u*.021 - uFold*.17 + sd*4.1));   // nothing shorter than ~15 steps: g must be near linear inside one
      }
      float erfa(float x){ float x2 = x*x; return sign(x)*sqrt(1. - exp(-x2*(1.2732 + .147*x2)/(1. + .147*x2))); }
      vec3 shade(vec3 p, vec4 R, float act, float rf){
        float sd = R.w, h = (p.y - Y0)/(Y1 - Y0), u = p.x*R.x + p.z*R.y;
        float patch_ = .1 + .9*smoothstep(.2, .68, n1(u*.0042 - uT*.03 + sd*13.));
        float tn = n1(u*.026 + uT*.07 + sd*31.);
        float top = min(1.5, (.22 + .78*tn*tn)*(1. + uTall));
        float ray = .3 + .7*(n1(u*.16*rf + uT*.42 + sd*57.)*.6 + n1(u*.53*rf - uT*.6 + sd*7.)*.4);   // rf: coarser rays on a sheet seen end on (many samples inside it)
        float front = (u - 900. + uFlare*1100.)/200.;
        float wave = 1. + .7*uFlare*exp(-front*front);
        float prof = smoothstep(0., .075, h)*(1.9*exp(-h*11.) + .75*exp(-1.8*h/top));
        float fade = 1. - smoothstep(FMAX*.7, FMAX, length(p.xz));
        return pal(h/(.4 + .6*top), uPink*ray)*(prof*patch_*ray*wave*act*fade);
      }
      vec3 seg(vec3 p0, vec3 p1, float g0, float g1, vec4 R, float act, float rf){
        float a = g0/W0, b = g1/W0;
        if (a*b > 0. && min(abs(a), abs(b)) > 2.6) return vec3(0.);
        float dg = b - a, I, s;
        if (abs(dg) < .08) { I = exp(-.25*(a + b)*(a + b)); s = .5; }
        else { I = .8862*(erfa(b) - erfa(a))/dg; s = mix(.5, clamp(-a/dg, 0., 1.), smoothstep(.3, 2.5, abs(dg))); }
        return shade(mix(p0, p1, s), R, act, rf)*I;
      }
      // A nearer fold in front of the distant arcs. Work in absolute sky angles
      // so the fine rays stay fixed to the sky during swipes and in the ice.
      vec3 nearFold(float az, float el){
        float bend = sin(az*10. + uFold*.13);
        float pleat = sin(az*24. + bend*1.4 - uFold*.21);
        float base = .292 + .062*bend + .021*pleat;
        float h = el - base;
        float weight = (1. - smoothstep(.21, .54, abs(az)))*smoothstep(-.016, .007, h);
        if (weight <= 0.) return vec3(0.);
        float fan = az*(1. + .34*h) + .046*h*pleat;
        float tuft = n1(fan*17. - uFold*.29 + 73.);
        float ray = n1(fan*126. + uT*.43 + 11.);
        float height = (.054 + .135*tuft)*(1. + .42*uTall);
        float z = max(h, 0.)/height;
        float veil = exp(-1.9*z)*(.18 + .82*ray*ray);
        float hem = exp(-3200.*h*h);
        vec3 tint = mix(vec3(.025,.92,.67), vec3(.46,.18,1.), smoothstep(.08,.95,z));
        vec3 edge = mix(vec3(.22,1.,.49), vec3(1.,.27,.58), uPink*.68);
        return weight*(.36 + .64*tuft)*(.56 + .44*uAct.w)*
               (tint*veil*.72 + edge*hem*(.18 + .14*ray));
      }
      void main(){
        float az = uAzC + (vUv.x - .5)*2.*uAzHalf, el = vUv.y*uElMax;
        float ce = cos(el), se = max(sin(el), .012);
        vec3 d = vec3(sin(az)*ce, se, cos(az)*ce);       // x right, y up, z forward
        float t0 = Y0/se, t1 = min(Y1/se, FMAX/ce);
        vec3 acc = vec3(0.);
        if (t1 > t0) {
          const vec4 RA = vec4(.166, .986, 48., 1.);     // the big one: from overhead away to the horizon
          const vec4 RB = vec4(.978, -.208, 560., 2.);   // an arc across the middle of the sky
          const vec4 RC = vec4(.990, .139, 1010., 3.);   // a far one, low over the range
          float dt = (t1 - t0)/float(STEPS);
          vec3 p0 = d*t0;
          float ga = gOf(p0.xz, RA), gb = gOf(p0.xz, RB), gc = gOf(p0.xz, RC);
          for (int i = 0; i < STEPS; i++) {
            vec3 p1 = d*(t0 + float(i + 1)*dt);
            float ha = gOf(p1.xz, RA), hb = gOf(p1.xz, RB), hc = gOf(p1.xz, RC);
            acc += seg(p0, p1, ga, ha, RA, uAct.x, .2)*1.15 + seg(p0, p1, gb, hb, RB, uAct.y, 1.) + seg(p0, p1, gc, hc, RC, uAct.z, 1.3)*.8;
            p0 = p1; ga = ha; gb = hb; gc = hc;
          }
          acc *= dt*.05;
          acc += nearFold(az, el);
          acc *= 1.6/(1. + .8*max(acc.g, max(acc.r, acc.b)));   // soft shoulder where a curtain is seen end on
        }
        gl_FragColor = vec4(acc*uGain*uStore, 1.);
      }`,
    defines: { STEPS: steps },
  });
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), auroraMat);
  quad.frustumCulled = false;
  quadScene.add(quad);
  ctx.track(quad.geometry);
  ctx.track(auroraMat);

  const V3 = (x = 0, y = 1, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
  const C3 = () => ({ value: new THREE.Color() });
  const K = {
    uTop: C3(),
    uHor: C3(),
    uLow: C3(),
    uBeltCol: C3(),
    uBelt: F(),
    uSunDir: V3(),
    uSunCol: C3(),
    uCirrus: C3(),
    uNight: F(),
    uTime: U.uTime,
    uAur: { value: rt.texture },
    uAurOn: F(),
    uAzC: A.uAzC,
    uAzHalf: A.uAzHalf,
    uElMax: A.uElMax,
    uStore: A.uStore,
    uGlow: C3(), // diffuse aurora glow low in the sky
    uMetP: V3(0, 1, 0),
    uMetT: V3(1, 0, 0),
    uMet: { value: new THREE.Vector4(0, 0.1, 0, 0) }, // intensity, tail length (rad), -, -
    uHaze: F(), // blowing snow hides the sky near the horizon
    uHazeCol: C3(),
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(2800, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: K,
      vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `precision highp float;
        varying vec3 vD;
        uniform vec3 uTop, uHor, uLow, uBeltCol, uSunDir, uSunCol, uCirrus, uGlow, uMetP, uMetT, uHazeCol;
        uniform float uBelt, uNight, uTime, uAurOn, uAzC, uAzHalf, uElMax, uStore, uHaze; uniform vec4 uMet; uniform sampler2D uAur;
        ${N1}
        float h31(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
        float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
        void main(){
          vec3 n = normalize(vD);
          float el = asin(clamp(n.y, -1., 1.)), y = max(n.y, 0.);
          vec3 c = mix(uHor, uTop, 1. - exp(-y*3.6));
          // twilight: the pink Belt of Venus over the blue-grey shadow of the earth
          c = mix(c, uBeltCol, uBelt*exp(-pow((el - .17)/.1, 2.)));
          c = mix(c, uLow, exp(-pow(el/.075, 2.)));
          // the low sun and its glow
          float s = max(dot(n, uSunDir), 0.);
          c += uSunCol*(pow(s, 5.)*.22 + pow(s, 48.)*.4 + pow(s, 600.)*1.5 + smoothstep(.99985, .99995, s)*20.);
          // faint high bands of cirrus, lit by whatever the sun is doing
          vec2 cp = n.xz/(y + .16);
          float ci = vn(cp*vec2(.55, 2.6) + vec2(uTime*.004, 3.)) *.6 + vn(cp*vec2(1.3, 7.) + vec2(uTime*.007, 9.))*.4;
          float band = smoothstep(.5, .78, ci)*smoothstep(.02, .2, y);
          c = mix(c, uCirrus, band*.5);
          vec3 au = vec3(0.);
          if (uNight > .003) {
            // stars: one per cell, held to at least a pixel so they do not shimmer
            vec3 p = n*190., i = floor(p), f = fract(p) - .5; float h = h31(i);
            vec3 o = (vec3(h31(i + 7.1), h31(i + 13.7), h31(i + 29.3)) - .5)*.6;
            float r = max(.085, length(fwidth(p))*.8);
            float mw = exp(-pow(dot(n, normalize(vec3(.62, .42, .66)))/.2, 2.));
            float dens = mix(.80, .62, mw);
            float st = smoothstep(dens, 1., h)*(.72 + .28*sin(uTime*(.5 + h*1.7) + h*60.))*(1. - smoothstep(r*.25, r, length(f - o)))*min(1., .0075/(r*r));
            vec3 tint = mix(vec3(.75, .86, 1.), vec3(1., .86, .7), h31(i + 3.3));
            float neb = mw*(.5 + .9*vn(n.xz*9. + n.y*5.)*vn(n.zy*23.));
            vec3 stars = tint*st*3.4 + vec3(.5, .62, 1.)*neb*.035;
            // the aurora texture
            float az = atan(n.x, -n.z) - uAzC;
            vec2 uv = vec2(az/(2.*uAzHalf) + .5, el/uElMax);
            if (uAurOn > .001 && uv.x > 0. && uv.x < 1. && uv.y > 0. && uv.y < 1.) {
              vec2 e = smoothstep(vec2(0.), vec2(.06, .02), uv)*smoothstep(vec2(0.), vec2(.06, .05), 1. - uv);
              float fine = n1(az*230. + 3.*n1(az*31.) + uTime*.11)*.6 + n1(az*610. - uTime*.23 + 5.)*.4;   // rays: lines of constant azimuth
              au = texture2D(uAur, uv).rgb/uStore*e.x*e.y*(.88 + .24*fine);
            }
            au += uGlow*exp(-y*5.)*(.6 + .4*vn(vec2(atan(n.x, -n.z)*6., uTime*.03)));
            float lum = dot(au, vec3(.3, .6, .1));
            c += stars*uNight*smoothstep(.0, .12, y)*(1. - band*.7)/(1. + lum*3.5) + au;
            // a meteor: bright head, tapering tail
            if (uMet.x > .001) {
              vec3 rr = n - uMetP; float along = dot(rr, uMetT), s2 = -along;
              float perp = length(rr - uMetT*along);
              float k = clamp(s2/uMet.y, 0., 1.);
              float wd = max(.0011*(1. - .75*k), length(fwidth(n))*.8);
              float tail = step(0., s2)*step(s2, uMet.y)*(1. - k)*(1. - k)*exp(-perp*perp/(wd*wd));
              float head = exp(-dot(rr, rr)/(.0032*.0032));
              c += (vec3(.75, 1., .85)*tail*2.2 + vec3(1.)*head*5.)*uMet.x;
            }
          }
          c = mix(c, uHazeCol, uHaze*exp(-y*7.));
          gl_FragColor = vec4(c, 1.);
        }`,
    }),
  );
  sky.userData.noAO = true;
  sky.userData.dyn = true;
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  sky.layers.enable(1);
  scene.add(sky);

  /** Draws the curtains into the texture. Call once per frame, before anything samples it. */
  function renderAurora() {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.render(quadScene, quadCam);
    renderer.setRenderTarget(prev);
  }
  return { sky, K, A, renderAurora };
}
