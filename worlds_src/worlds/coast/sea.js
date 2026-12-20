// Coast: the sky dome (gradient, sun, oversized moon, stars, cloud deck, horizon cumulus, a distant squall)
// and the sea (swell far out, breakers that follow the baked shoreline, foam, the film on the sand).
import * as THREE from 'three';
import { GLSL_SKY, GLSL_SST, GLSL_SHORE, H, fanGrid } from './shared.js';

export function buildSky(S) {
  const { scene, U } = S;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(9000, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uZen: U.uZen,
        uHor: U.uHor,
        uSunDir: U.uSunDir,
        uSunCol: U.uSunCol,
        uGlow: U.uGlow,
        uMoonDir: U.uMoonDir,
        uMoonCol: U.uMoonCol,
        uFogDen: U.uFogDen,
        uNoise: U.uNoise,
        uTime: U.uTime,
        uNight: U.uNight,
        uDisc: U.uDisc,
        uCloudLit: U.uCloudLit,
        uCloudShade: U.uCloudShade,
        uCover: U.uCover,
        uSquall: U.uSquall,
        uFogH: U.uFogH,
      },
      vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 d; uniform sampler2D uNoise; uniform float uTime, uNight, uCover, uFogH; uniform vec3 uDisc, uCloudLit, uCloudShade, uSquall;
        ${GLSL_SKY}
        float h31(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
        float nz(vec2 p){ return texture2D(uNoise, p).r; }
        float fb(vec2 p){ return texture2D(uNoise, p).r*.6 + texture2D(uNoise, p*2.7 + .31).g*.28 + texture2D(uNoise, p*6.9 + .57).b*.12; }
        void main(){
          vec3 n = normalize(d);
          vec3 c = skyBase(n);
          float y = max(n.y, 0.);
          float az = atan(n.x, -n.z), el = asin(clamp(n.y, -1., 1.));
          vec3 sunTint = uSunCol*.5 + uMoonCol*.6;
          // --- stars and the moon first, clouds go over them
          vec3 mx = normalize(cross(uMoonDir, vec3(0.,1.,0.))), my = cross(mx, uMoonDir);
          vec2 muv = vec2(dot(n,mx), dot(n,my))/.052;
          float disc = sst(1., .95, length(muv))*step(0., dot(n,uMoonDir));
          if (uNight > .01) {
            vec3 p = n*190., i = floor(p), f = fract(p) - .5; float h = h31(i);
            vec3 o = (vec3(h31(i+7.1), h31(i+13.7), h31(i+29.3)) - .5)*.6;
            float r = max(.09, length(fwidth(p))*.8);
            float st = sst(.7,1.,h)*(.75 + .25*sin(uTime*(.5 + h*1.6) + h*60.))*(1. - sst(r*.25, r, length(f - o)))*min(1., .008/(r*r));
            c += mix(vec3(.75,.85,1.), vec3(1.,.9,.75), h31(i+3.3))*st*3.2*uNight*sst(.015,.2,n.y)*(1. - disc);
            // a faint band of milky light
            float mwd = dot(n, normalize(vec3(.55,.5,-.67)))*3.2; float mw = exp(-mwd*mwd);
            c += vec3(.16,.2,.34)*mw*uNight*(.25 + .75*fb(n.xz*1.5 + n.y))*.5;
          }
          float maria = .52 + .48*sst(.34,.62, nz(muv*.11 + vec2(.31,.77))*.65 + nz(muv*.27)*.35);
          c = mix(c, uMoonCol*1.55*maria*(.7 + .3*sqrt(max(0.,1. - dot(muv,muv)))), disc*uNight);
          float sd = dot(n, uSunDir);
          c += uDisc*sst(.99962, .99985, sd);
          // --- high deck: thin streaks drifting with the wind
          vec2 cp = n.xz/(n.y + .12)*.115 + vec2(uTime*.0011, uTime*.0004);
          float dA = fb(cp*vec2(1., 2.1));
          float dA2 = fb((cp + uSunDir.xz*.02)*vec2(1., 2.1));
          float mA = sst(.62 - uCover*.3, .86 - uCover*.25, dA)*sst(.03, .22, n.y);
          vec3 colA = mix(uCloudShade, uCloudLit, clamp(.55 + (dA - dA2)*7., 0., 1.));
          c = mix(c, colA + sunTint*pow(max(sd,0.), 6.)*.5, mA*.82);
          // --- cumulus standing on the horizon
          vec2 q = vec2(az*1.9 + uTime*.0009, el*5.5);
          float big = nz(vec2(az*.42 + 3.1 + uTime*.0003, .37));
          float top = (.012 + .16*big*big)*(.75 + uCover*.6);
          float bil = fb(q*.21);
          float dB = sst(top, top*.45, el + (.5 - bil)*.085)*sst(-.004, .012, el);
          float lit = sst(-.035, .045, el - top*.45 + (bil - .5)*.09);
          vec3 colB = mix(uCloudShade, uCloudLit, lit) + sunTint*pow(max(dot(normalize(n.xz), normalize(uSunDir.xz)),0.), 8.)*.35*(1. - lit*.5);
          colB = mix(skyBase(vec3(n.x, 0., n.z)), colB, sst(0., .035, el)*.9 + .1);
          c = mix(c, colB, dB*.94);
          // --- a squall far out: a dark anvil with rain hanging under it
          if (uSquall.y > .001) {
            float da = az - uSquall.x;
            float body = exp(-da*da*16.);
            float edge = fb(vec2(az*.8 + .2, el*1.6 + .4));
            float stop = (.03 + .3*body)*(.7 + .6*edge);
            float dS = sst(stop, stop*.6, el + (.5 - fb(q*.33 + 1.7))*.09)*sst(.04, .45, body);
            float streak = nz(vec2(az*3.1 - el*1.4 + uTime*.002, .5))*.6 + nz(vec2(az*9. - el*4., .2))*.4;
            float veil = sst(.25, .8, body)*sst(stop*.7, .0, el)*(.35 + .65*sst(.3, .7, streak));
            vec3 colS = mix(uCloudShade*.3, uCloudShade*.8 + uCloudLit*.12, sst(stop*.25, stop, el + (edge - .5)*.05));
            c = mix(c, colS, dS*.97*uSquall.y);
            c = mix(c, uCloudShade*.42, veil*.78*uSquall.y);
          }
          // --- haze: the lowest sky sinks into the same colour the far sea fades to
          float fk = 1. - exp(-pow(uFogDen*uFogH/max(n.y + .004, .004), 2.));
          c = mix(c, skyBase(vec3(n.x, 0., n.z)), fk);
          gl_FragColor = vec4(c, 1.);
        }`,
    }),
  );
  sky.userData.noAO = true;
  sky.userData.dyn = true;
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  return sky;
}

export function buildSea(S) {
  const { scene, U, shore, ctx } = S;
  const low = ctx.quality.tier === 'low';
  const nA = low ? 96 : 150,
    nR = low ? 260 : 420;
  const grid = fanGrid(-0.47, 0.47, nA, 62, 15000, nR);
  const nv = (nA + 1) * (nR + 1);
  const pos = new Float32Array(nv * 3),
    aS = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) {
    const x = grid.xz[i * 2],
      z = grid.xz[i * 2 + 1];
    const far = Math.hypot(x, z) > 700;
    const h = far ? -12 : H(x, z);
    pos[i * 3] = x;
    pos[i * 3 + 1] = 0;
    pos[i * 3 + 2] = z;
    aS[i * 2] = far ? 180 : shore.sdfAt(x, z);
    aS[i * 2 + 1] = h;
  }
  const idx = [];
  for (let j = 0; j < nR; j++)
    for (let i = 0; i < nA; i++) {
      const a = j * (nA + 1) + i,
        b = a + 1,
        c = a + nA + 1,
        d = c + 1;
      // keep only quads that can hold water: sea, or sand the film can reach
      if (Math.max(aS[a * 2 + 1], aS[b * 2 + 1], aS[c * 2 + 1], aS[d * 2 + 1]) > 1.0) continue; // nor up a rock face
      idx.push(a, b, c, b, d, c);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aS', new THREE.BufferAttribute(aS, 2));
  geo.setIndex(idx);
  const WAVES = `
    float swell(vec2 p){
      float t = uTime;
      return .2*sin(dot(p, vec2(.105,.035)) - t*.95) + .13*sin(dot(p, vec2(.17,-.09)) - t*1.25 + 1.3)
        + .08*sin(dot(p, vec2(.31,.14)) - t*1.75 + 4.) + .05*sin(dot(p, vec2(-.12,.52)) - t*2.3);
    }
    /** s: distance to shore, wv: phase warp, sbn: break noise. Returns height; g = position in the wave, n = its number */
    float shoreWave(float s, float wv, float sbn, out float g, out float n, out float sb, out float prof){
      float sp = max(s, 0.);
      float P = (3.0*sqrt(sp + .4) + uTime)/WT + wv + .5;
      n = floor(P); g = fract(P) - .5;
      float shoal = sst(70., 16., sp);
      float w = g < 0. ? mix(.2, .045, shoal) : mix(.2, .15, shoal);
      prof = exp(-(g*g)/(w*w));
      sb = 17. + 15.*sbn + 6.*hash1(n*3.1);
      float post = sst(sb, sb*.3, sp);
      float A = (.55 + .45*hash1(n*1.7))*sst(120., 40., sp)*mix(.3, 1.3, shoal)*mix(1., .3, post)*sst(0., 3., sp);
      return A*prof;
    }
    float seaH(vec2 xz, float s, float wv, float sbn){
      float g, n, sb, prof;
      return swell(xz)*(1. - .8*sst(110., 30., max(s,0.))) + shoreWave(s, wv, sbn, g, n, sb, prof);
    }`;
  const mat = new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      uZen: U.uZen,
      uHor: U.uHor,
      uSunDir: U.uSunDir,
      uSunCol: U.uSunCol,
      uGlow: U.uGlow,
      uMoonDir: U.uMoonDir,
      uMoonCol: U.uMoonCol,
      uFogDen: U.uFogDen,
      uMap: U.uMap,
      uNoise: U.uNoise,
      uFoam: U.uFoam,
      uReg: U.uReg,
      uTime: U.uTime,
      uKeyDir: U.uKeyDir,
      uKeyCol: U.uKeyCol,
      uShallow: U.uShallow,
      uDeep: U.uDeep,
      uSandWet: U.uSandWet,
      uFoamCol: U.uFoamCol,
      uBioCol: U.uBioCol,
      uLampPos: U.uLampPos,
      uLampCol: U.uLampCol,
      uScatter: U.uScatter,
      uSpark: U.uSpark,
    },
    vertexShader: `attribute vec2 aS; varying vec3 vWp; varying vec2 vS;
      ${GLSL_SST}
      ${GLSL_SHORE}
      ${WAVES}
      void main(){
        vec3 p = position; vS = aS;
        float dist = length(p.xz - cameraPosition.xz);
        float wv = warpAt(p.xz), sbn = texture2D(uNoise, p.xz*.011).g;
        float h = seaH(p.xz, aS.x, wv, sbn)*sst(260., 150., dist);
        p.y = max(h, aS.y + .05);
        vWp = p;
        gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.);
      }`,
    fragmentShader: `varying vec3 vWp; varying vec2 vS;
      uniform vec3 uKeyDir, uKeyCol, uShallow, uDeep, uSandWet, uFoamCol, uBioCol, uLampPos, uLampCol, uScatter; uniform float uSpark;
      ${GLSL_SKY}
      ${GLSL_SHORE}
      ${WAVES}
      void main(){
        vec2 xz = vWp.xz;
        vec3 V = cameraPosition - vWp; float dist = length(V); V /= dist;
        vec2 sh = shoreAt(xz);
        float s = sh.x, terr = sh.y;
        float wv = warpAt(xz);
        float lace1 = texture2D(uFoam, xz*.043 + vec2(uTime*.011, uTime*.004)).r;
        float lace2 = texture2D(uFoam, xz*.097 - vec2(uTime*.006, uTime*.012)).r;
        float blot = texture2D(uFoam, xz*.021 + vec2(0., uTime*.004)).g;
        float spark = texture2D(uFoam, xz*.19 + vec2(uTime*.003)).b;
        vec3 N; float foam = 0., crest = 0., lift = 0., depth; vec3 body; float fres = 1.;
        if (s < 0.) {
          // ---- the thin sheet a wave pushes up the beach
          float R, wet, u; swash(xz, wv, R, wet, u);
          float m = -s;
          if (m > R || terr > .06 + .12*m) discard;
          float edge = sst(R - 1.3, R - .1, m);
          float fresh = 1. - sst(.2, .7, u);
          foam = max(edge*(.35 + .65*fresh), sst(.45, .9, lace1*.7 + lace2*.5)*(1. - u)*.8*sst(R, R - 2.5, m));
          crest = edge*fresh;
          N = normalize(vec3((lace2 - .5)*.05, 1., (lace1 - .5)*.05));
          body = uSandWet*.82; depth = 0.;
          fres = .55;
        } else {
          float sbn = texture2D(uNoise, xz*.011).g;
          float g, n, sb, prof;
          float hs = shoreWave(s, wv, sbn, g, n, sb, prof);
          float e = clamp(dist*.004, .35, 2.2);
          float h0 = seaH(xz, s, wv, sbn);
          float hx = seaH(xz + vec2(e, 0.), shoreAt(xz + vec2(e, 0.)).x, wv, sbn);
          float hz = seaH(xz + vec2(0., e), shoreAt(xz + vec2(0., e)).x, wv, sbn);
          N = vec3(-(hx - h0)/e, 1., -(hz - h0)/e);
          float dk = 1./(1. + dist*.009);
          vec2 d1 = texture2D(uNoise, xz*.061 + uTime*vec2(.021,.007)).rg - .5;
          vec2 d2 = texture2D(uNoise, xz*.17 - uTime*vec2(.012,.031)).gb - .5;
          vec2 d3 = texture2D(uNoise, xz*.013 + uTime*vec2(.004,.002)).br - .5;
          N.xz += (d1*.55 + d2*.4)*dk + d3*.12;
          N = normalize(N);
          lift = hs;
          depth = max(-terr, 0.);
          // ---- foam: the roller on a broken crest, the lace it leaves behind, scum where it is ankle deep
          float sp = max(s, 0.);
          float broke = sst(sb + 1.5, sb - 2.5, sp);
          float roller = sst(-.1, -.035, g)*sst(.06, .0, g)*broke*sst(.3, 3.5, sp);
          float feather = exp(-(g*g)/(.014*.014))*sst(sb + 13., sb + 1., sp)*(1. - broke)*(.3 + .5*blot);
          float age = (g >= 0. ? g : g + 1.)*WT;
          float trailI = broke*exp(-age/3.4);
          float lace = lace1*.62 + lace2*.5;
          float trail = sst(1.02 - trailI*1.1, 1.22 - trailI*.95, lace + blot*.25);
          float scum = sst(11., 0., sp)*sst(.5, .95, lace + blot*.3);
          foam = clamp(max(max(roller, feather), max(trail, scum*.85)), 0., 1.);
          crest = max(roller, feather*.5);
          body = mix(uShallow, uDeep, 1. - exp(-depth*.3));
          body += uShallow*sst(.55, .95, lace2)*.22*sst(4., .6, depth);
          body = mix(uSandWet*.9, body, sst(0., .9, depth));
          // light coming through the back of a standing wave
          body += uScatter*prof*sst(.25, 1.1, hs)*(1. - broke*.6);
        }
        vec3 Rv = reflect(-V, N); Rv.y = abs(Rv.y);
        vec3 refl = skyBase(Rv);
        float F = (.02 + .98*pow(clamp(1. - dot(N, V), 0., 1.), 5.))*fres + (1. - fres)*.12;
        vec3 col = mix(body, refl, F);
        // sun or moon path: tight glints near, a broad sheen far out
        vec3 Hh = normalize(uKeyDir + V);
        float nh = max(dot(N, Hh), 0.);
        float far = sst(40., 1500., dist);
        float gl = pow(nh, mix(520., 70., far))*mix(1., .22, far);
        col += uKeyCol*gl*(.55 + 2.2*spark*uSpark*(1. - far));
        // Broken ribbons on the open water. Stretch the ripples across the
        // view and let the moving wave slopes catch individual highlights.
        vec2 rippleUV = xz*vec2(.024, .082) + vec2(.009, -.017)*uTime;
        vec2 ripple = texture2D(uNoise, rippleUV).rg;
        float fleck = smoothstep(.65, .87, ripple.x + .28*(ripple.y - .5));
        float water = smoothstep(12., 60., s)*(1. - smoothstep(320., 850., dist));
        float glitter = water*fleck*(.45 + .55*uSpark);
        float alignment = max(dot(Rv.xz, uKeyDir.xz), 0.);
        col += uKeyCol*glitter*(.032 + .19*alignment*alignment + .82*gl);
        // the lighthouse lamp laid down on the water
        vec3 Lp = uLampPos - vWp; float dl = length(Lp); Lp /= dl;
        float lamp = pow(max(dot(N, normalize(Lp + V)), 0.), 140.);
        float lane = V.x*Lp.z - V.z*Lp.x + .35*N.x;
        float trail = exp(-lane*lane*165.)*smoothstep(.1, .6, -dot(V.xz, Lp.xz));
        col += uLampCol*(lamp + trail*(.045 + .95*glitter))/(1. + dl*dl*.00012);
        col = mix(col, uFoamCol*(.82 + .18*lace1), foam);
        // night surf: the broken water glows
        col += uBioCol*(crest*1.15 + foam*(.22 + .9*spark*(.6 + .4*sin(uTime*1.7 + spark*40.))));
        gl_FragColor = vec4(fogged(col, vWp), 1.);
      }`,
  });
  const sea = new THREE.Mesh(geo, mat);
  sea.frustumCulled = false;
  sea.userData.noAO = true;
  sea.userData.dyn = true;
  scene.add(sea);
  return sea;
}
