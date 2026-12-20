// Orbit: the planet. An invented world (three continents, two small ice caps) is baked once on the GPU into
// one equirectangular map (height, cloud, humidity, city density); the runtime shader lights it from the
// orbiting sun and adds the fine structure from a small tiling detail texture. Around it: the atmosphere
// shell (limb glow, twilight bands, airglow) and the auroral oval as real standing ribbons.
import * as THREE from 'three';

export const R = 600; // planet radius in backdrop units
export const ALT = 0.22; // orbit height / R (stylised: the real station is at 0.06)
export const RAD = Math.PI / 180;

const NOISE3 = `
vec3 hash3(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return -1. + 2.*fract(sin(p)*43758.5453123); }
float gn(vec3 p){ vec3 i=floor(p), f=fract(p); vec3 u=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(dot(hash3(i),f), dot(hash3(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),
                 mix(dot(hash3(i+vec3(0,1,0)),f-vec3(0,1,0)), dot(hash3(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(dot(hash3(i+vec3(0,0,1)),f-vec3(0,0,1)), dot(hash3(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),
                 mix(dot(hash3(i+vec3(0,1,1)),f-vec3(0,1,1)), dot(hash3(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<6;i++){ s+=a*gn(p); p=p*2.03+vec3(13.1,7.7,19.3); a*=.5; } return s; }
float fbm3(vec3 p){ float a=.5, s=0.; for(int i=0;i<3;i++){ s+=a*gn(p); p=p*2.03+vec3(13.1,7.7,19.3); a*=.5; } return s; }
float ridge(vec3 p){ float a=.5, s=0., w=1.; for(int i=0;i<5;i++){ float n=1.-abs(gn(p))*2.; n=n*n; s+=a*n*w; w=clamp(n*1.4,0.,1.); p=p*2.07+vec3(3.1,17.7,9.3); a*=.5; } return s; }
vec3 rotAx(vec3 p, vec3 ax, float a){ float c=cos(a), s=sin(a); return p*c + cross(ax,p)*s + ax*dot(ax,p)*(1.-c); }
float h11(float n){ return fract(sin(n*127.1)*43758.5453); }
`;

// The whole planet in one pass. rgba = height (0.5 is sea level), cloud density, humidity, city density.
const BAKE_FRAG = `precision highp float;
varying vec2 vUv;
${NOISE3}
const float PI = 3.14159265;
void main(){
  float lon = (vUv.x*2.-1.)*PI, lat = (vUv.y-.5)*PI;
  vec3 p = vec3(cos(lat)*cos(lon), sin(lat), cos(lat)*sin(lon));
  // ---- land: warped continents, ridged ranges on top
  vec3 w = p + .34*vec3(fbm3(p*1.6+11.), fbm3(p*1.6+23.), fbm3(p*1.6+37.));
  float c = fbm(w*1.15+4.2) + .22*gn(p*.75+2.3) + .1*gn(p*1.9+8.);
  float h = (c + .035)*2.6;
  float rid = ridge(w*3.4+7.);
  h += smoothstep(-.02,.2,h)*rid*rid*.55*smoothstep(-.1,.25,gn(w*1.7+31.));
  h -= .5*smoothstep(1.25,1.5,abs(lat))*(.5-.5*h); // open water round the poles under the ice
  float hum = .5 + fbm(w*2.1+51.)*1.1;
  hum -= .34*exp(-pow((abs(lat)-.44)/.17,2.));
  hum += .22*exp(-pow(lat/.2,2.)) + .12*exp(-pow((abs(lat)-.95)/.22,2.));
  // ---- clouds: storms twist the domain, the jets shear it into bands
  vec3 q = p;
  float storm = 0., eye = 0.;
  for(int i=0;i<11;i++){
    float fi = float(i);
    float sLat = (i<2 ? .16 : mix(.42,1.05,h11(fi*3.7+1.)))*(mod(fi,2.)<.5 ? 1. : -1.);
    float sLon = h11(fi*5.3+2.)*6.283;
    vec3 sc = vec3(cos(sLat)*cos(sLon), sin(sLat), cos(sLat)*sin(sLon));
    float rr = mix(.1,.2,h11(fi*9.1+4.));
    float d = acos(clamp(dot(p,sc),-1.,1.));
    float f = exp(-d*d/(rr*rr));
    q = rotAx(q, sc, sign(sLat)*f*2.6/(d/rr+.35));
    storm += f*.8;
    eye += exp(-d*d/(rr*rr*.012))*step(.5,h11(fi*2.3+7.));
  }
  float la = asin(clamp(q.y,-1.,1.));
  q = rotAx(q, vec3(0,1,0), .55*sin(la*3.)+.3*sin(la*7.+1.));
  float big = fbm3(q*1.9+5.);
  vec3 qs = q*vec3(4.6,7.6,4.6);
  qs += .7*vec3(fbm3(q*3.1+61.), fbm3(q*3.1+73.), fbm3(q*3.1+89.));
  float mid = fbm(qs+17.);
  float fine = fbm(qs*3.1+41.);
  float base = .5 + mid*1.05 + big*.75 + fine*.3;
  float cov = .53 - .16*exp(-pow(lat/.13,2.)) - .05*exp(-pow((abs(lat)-.92)/.3,2.)) + .06*smoothstep(1.,1.35,abs(lat)) + .12*exp(-pow((abs(lat)-.44)/.16,2.));
  cov -= .34*min(storm,1.) + .06*(hum-.5) - .04*smoothstep(.0,.3,h);
  float cl = smoothstep(cov-.3, cov+.62, base);
  cl *= 1.-.9*min(eye,1.);
  // ---- where people live: low, not too dry, near water
  float land = smoothstep(.0,.02,h), low = 1.-smoothstep(.12,.5,h), coast = 1.-smoothstep(.0,.14,h);
  float cz = fbm3(p*19.+71.)*1.5 + .5;
  float cz2 = fbm3(p*3.+33.)*1.4 + .5;                       // whole regions are empty, others crowded
  float city = land*low*smoothstep(.6,.95, cz + .2*coast + .1*(hum-.5) + .34*(cz2-.5))*(1.-smoothstep(.95,1.12,abs(lat)));
  city = max(city, land*low*coast*.22*smoothstep(.5,.7,cz)*smoothstep(.4,.6,cz2));
  gl_FragColor = vec4(clamp(.5+h*.5,0.,1.), cl, clamp(hum,0.,1.), city);
}`;

// Tiling detail: r billows, g fine grain, b street lights (dots and a few roads), a cells.
const DETAIL_FRAG = `precision highp float;
varying vec2 vUv;
float hp(vec2 p, float per){ p = mod(p, per); return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vnp(vec2 p, float per){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hp(i,per),hp(i+vec2(1,0),per),f.x), mix(hp(i+vec2(0,1),per),hp(i+vec2(1,1),per),f.x), f.y); }
float fbmp(vec2 p, float per){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vnp(p,per); p*=2.; per*=2.; a*=.5; } return s; }
float cellp(vec2 p, float per){ vec2 i=floor(p), f=fract(p); float d=9.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 o=vec2(hp(i+g,per), hp(i+g+37.,per)); d=min(d, length(g+o-f)); }
  return d; }
void main(){
  vec2 u = vUv;
  float r = fbmp(u*6., 6.);
  float g = fbmp(u*20.+3., 20.);
  float a = 1.-clamp(cellp(u*11., 11.)*1.15, 0., 1.);
  a = a*.7 + .3*(1.-clamp(cellp(u*27.+5., 27.)*1.2,0.,1.));
  // street lights
  vec2 gp = u*72.; vec2 gi = floor(gp), gf = fract(gp);
  float dots = 0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 o=vec2(float(x),float(y));
    vec2 jp = vec2(hp(gi+o,72.), hp(gi+o+19.,72.)); float br = hp(gi+o+53.,72.); br = br*br;
    dots = max(dots, br*smoothstep(.42,.05,length(o+jp-gf))); }
  float road = smoothstep(.035,.0,abs(vnp(u*9.+1.7,9.)-.5))*.5 + smoothstep(.03,.0,abs(vnp(u*17.+4.1,17.)-.5))*.3;
  gl_FragColor = vec4(r, g, max(dots, road*(.5+.5*g)), a);
}`;

const QUAD_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

function bake(renderer, track, frag, w, h, repeatY) {
  const rt = track(
    new THREE.WebGLRenderTarget(w, h, {
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: repeatY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping,
    }),
  );
  rt.texture.anisotropy = 4;
  const mat = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: frag, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const sc = new THREE.Scene();
  sc.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(sc, cam);
  renderer.setRenderTarget(prev);
  quad.geometry.dispose();
  mat.dispose();
  return rt.texture;
}

const COMMON = `
const float PI = 3.14159265;
vec2 dirUv(vec3 d){ return vec2(atan(d.z,d.x)*.15915494+.5, asin(clamp(d.y,-1.,1.))*.31830989+.5); }
float h11(float n){ return fract(sin(n*127.1)*43758.5453); }
float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h11(i), h11(i+1.), f); }
`;

export function buildPlanet(S) {
  const { ctx, space } = S;
  const tier = ctx.quality.tier;
  // 2048 x 1024 on every tier: a 4096 bake is ~43 MB of GPU memory and side by side the stills do not
  // differ (the tiling detail map carries what is seen up close). ?pres=4096 is kept for comparisons.
  const big = ctx.params.get('pres') ? Number(ctx.params.get('pres')) : 2048;
  const map = bake(ctx.renderer, ctx.track, BAKE_FRAG, big, big / 2, false);
  const det = bake(ctx.renderer, ctx.track, DETAIL_FRAG, 512, 512, true);
  det.anisotropy = 2;

  const F = (v = 0) => ({ value: v });
  const U = {
    uMap: { value: map },
    uDet: { value: det },
    uSunP: { value: new THREE.Vector3(1, 0, 0) }, // sun, planet space
    uCamP: { value: new THREE.Vector3() }, // camera, planet space
    uMag: { value: new THREE.Vector3(Math.sin(7 * RAD), Math.cos(7 * RAD), 0) }, // magnetic pole, planet space
    uMagX: { value: new THREE.Vector3() },
    uMagZ: { value: new THREE.Vector3() },
    uAurT: F(),
    uCloudLon: F(),
    uTime: F(),
    uCity: F(1),
    uAur: F(0),
    uSunI: F(1),
    uFl: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 1, 0, 0)) }, // lightning: direction, strength
  };

  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(R, 200, 100),
    new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `precision highp float;
        varying vec3 vP;
        uniform sampler2D uMap, uDet; uniform vec3 uSunP, uCamP, uMag, uMagX, uMagZ; uniform float uAurT; uniform float uCloudLon, uTime, uCity, uAur, uSunI; uniform vec4 uFl[4];
        ${COMMON}
        vec4 tri(vec3 q, vec3 w, float s){ return texture2D(uDet, q.zy*s)*w.x + texture2D(uDet, q.xz*s+.37)*w.y + texture2D(uDet, q.xy*s+.71)*w.z; }
        void main(){
          vec3 p = normalize(vP);
          vec3 L = uSunP;
          vec3 V = normalize(uCamP - vP);
          float lat = asin(clamp(p.y,-1.,1.));
          // equirect lookup with clean derivatives across the date line
          vec2 uv = dirUv(p);
          vec2 uvb = vec2(fract(uv.x+.5)-.5, uv.y);
          vec2 gx = dFdx(uv), gy = dFdy(uv), gxb = dFdx(uvb), gyb = dFdy(uvb);
          if (abs(gx.x)+abs(gy.x) > abs(gxb.x)+abs(gyb.x)) { gx = gxb; gy = gyb; }
          vec4 m = textureGrad(uMap, uv, gx, gy);
          // clouds drift slowly against the ground; the second lookup, a step towards the sun, shades them
          vec2 uc = uv + vec2(uCloudLon*.15915494, 0.);
          vec3 east = normalize(vec3(-p.z, 0., p.x)+1e-5), north = cross(east, p)*-1.;
          north = cross(p, east);
          float cl0 = max(cos(lat), .15);
          vec2 toSun = vec2(dot(L,east)/(6.2832*cl0), dot(L,north)/3.14159);
          float cb = textureGrad(uMap, uc, gx, gy).g;
          float cs = textureGrad(uMap, uc + toSun*.006, gx, gy).g;
          float hs = textureGrad(uMap, uv + toSun*.0022, gx, gy).r;
          // detail
          vec3 w3 = pow(abs(p), vec3(6.)); w3 /= (w3.x+w3.y+w3.z);
          float cc = cos(uCloudLon), sc = sin(uCloudLon);
          vec3 pc = vec3(p.x*cc + p.z*sc, p.y, -p.x*sc + p.z*cc);
          vec4 d1 = tri(pc, w3, 5.3);
          vec4 d2 = tri(pc + vec3(uTime*.00035, 0., uTime*.0002), w3, 17.);
          vec4 dl = tri(p, w3, 23.);
          cb = min(cb, .5) + max(cb-.5, 0.)*.3; cs = min(cs, .5) + max(cs-.5, 0.)*.3;   // thick decks stay broken
          float er = d1.r*.5 + d2.a*.32 + d2.r*.18;
          float cdn = cb + (er-.5)*.66;                       // eroded density
          float cl = smoothstep(.36, .56, cdn);
          cl = max(cl, smoothstep(.25,.6,cb)*.35*smoothstep(.35,.7,d1.g));   // thin high veils
          float pop = smoothstep(.56,.72, d2.a*.6+d2.r*.4)*smoothstep(.12,.3,cb)*(1.-smoothstep(.36,.5,cb))*smoothstep(.4,.55,d1.r);
          cl = max(cl, pop*.85);                             // fields of small cumulus round the big systems
          float cls = smoothstep(.36, .56, cs + (er-.5)*.66);
          float puff = smoothstep(.36, .9, cdn)*.6 + d2.a*.25 + d2.r*.15;   // thickness: towers are whiter

          // ---- ground
          float h = m.r + (dl.g-.5)*.012 + (d1.r-.5)*.01;
          float land = smoothstep(.499, .504, h);
          float elev = max(h-.5, 0.)*2.;
          float hum = m.b + (d1.g-.5)*.12;
          float alat = abs(lat);
          float relief = clamp(1. + (m.r - hs)*26.*land, .45, 1.5);
          vec3 desert = mix(vec3(.6,.33,.19), vec3(.76,.58,.36), smoothstep(.3,.7,d1.r*.6+dl.r*.4));
          vec3 steppe = vec3(.33,.3,.14);
          vec3 forest = mix(vec3(.03,.11,.07), vec3(.07,.22,.1), smoothstep(.3,.7,d1.g*.5+dl.g*.5));
          vec3 lc = mix(desert, steppe, smoothstep(.3,.5,hum));
          lc = mix(lc, forest, smoothstep(.46,.68,hum));
          lc = mix(lc, mix(vec3(.24,.19,.15), vec3(.34,.3,.26), d1.g), smoothstep(.35,.7,elev + (d1.r-.5)*.2));          // bare rock
          lc = mix(lc, vec3(.3,.31,.26), smoothstep(.95,1.12,alat)*.8);     // tundra
          float snow = smoothstep(.8,1.05,elev + .45*smoothstep(.7,1.25,alat) + (dl.r-.5)*.2 + (d1.r-.5)*.2) + smoothstep(1.3,1.4,alat + (d1.r-.5)*.12);
          lc = mix(lc, vec3(.78,.83,.88)*(.8+.25*d1.g), clamp(snow,0.,1.));
          float depth = max(.5-h, 0.);
          vec3 oc = mix(vec3(.02,.3,.36), vec3(.006,.045,.14), smoothstep(.0,.07,depth));
          oc = mix(oc, vec3(.004,.02,.075), smoothstep(.05,.3,depth));
          float seaIce = smoothstep(1.33,1.43, alat + (d1.r-.5)*.22 + (dl.a-.5)*.1);
          oc = mix(oc, vec3(.7,.78,.86)*(.75+.3*dl.a), seaIce);
          vec3 alb = mix(oc, lc, land);

          float ndl = dot(p, L);
          float lit = smoothstep(-.06, .3, ndl)*mix(.35, 1., smoothstep(0., .8, ndl));
          vec3 sunC = mix(vec3(1.25,.42,.14), vec3(1.), smoothstep(-.02,.34,ndl))*uSunI;
          float shadow = 1.-.6*smoothstep(.15,.6,cls)*(1.-cl);
          vec3 sky = vec3(.05,.085,.15)*smoothstep(-.1,.2,ndl);
          vec3 col = alb*(sunC*lit*shadow*1.25*mix(1., relief, land) + sky);
          // the sun on the sea
          vec3 Hh = normalize(L+V);
          float nh = max(dot(p,Hh), 0.);
          float glint = (pow(nh, 2200.)*1.5 + pow(nh, 320.)*.2 + pow(nh, 50.)*.03)*(.55+.9*dl.g)*(1.-land)*(1.-seaIce)*smoothstep(0.,.1,ndl);
          col += sunC*glint*shadow;

          // ---- clouds: lit from the sun side, grey underneath, pink at the terminator
          float cshade = clamp(.56 + (cl-cls)*.55 + (cb-cs)*6. + (puff-.4)*.8, .3, 1.08);
          float clit = smoothstep(-.11, .22, ndl)*mix(.45, 1., smoothstep(0., .7, ndl));
          vec3 csun = mix(vec3(1.3,.5,.3), vec3(1.), smoothstep(.0,.3,ndl))*uSunI;
          vec3 ccol = csun*clit*cshade*.86 + vec3(.06,.1,.17)*smoothstep(-.1,.2,ndl);
          col = mix(col, ccol, cl*.97);

          // ---- night side
          float night = 1.-smoothstep(-.2, .04, ndl);
          float cd = m.a;
          float web = smoothstep(.5,.78, d2.r*.55 + dl.g*.45 + cd*.3);   // towns are ragged clumps and threads, not blobs
          float thr = 1.02-cd*.8;
          float lamps = cd*cd*web*(.25 + 1.6*dl.b) + smoothstep(thr, thr+.2, dl.b)*cd*.5;
          vec3 lampC = mix(vec3(1.,.5,.16), vec3(1.,.78,.5), smoothstep(.5,1.,cd)*dl.g);
          col += lampC*lamps*2.1*night*uCity*(1.-cl*.86);
          col += lampC*cd*cd*cl*.03*night*uCity;                               // towns under cloud glow through it
          col += (vec3(.006,.011,.022) + vec3(.012,.019,.034)*cl + alb*.02)*night;   // moonlight
          for (int i=0;i<4;i++){ float a = max(dot(p, uFl[i].xyz), 0.); col += vec3(.75,.85,1.3)*uFl[i].w*pow(a, 5000.)*(.15+cl)*night; }
          float ac = acos(clamp(dot(p,uMag),-1.,1.));
          float aa = mod(atan(dot(p,uMagZ), dot(p,uMagX)), 6.2832);
          float ag = 0.;
          for (int i=0;i<3;i++){ float fi = float(i);
            float colat = (19.5+fi*2.6)*.0174533 + .03*sin(aa*3.+fi*2.1) + .018*sin(aa*7.+fi) + .012*sin(aa*17.+fi*4.) + .006*sin(aa*41.+fi*1.7);
            float a2 = aa + fi*2.4;
            float act = smoothstep(.25,.75, n1(a2*1.3 - uAurT*.05)*.6 + n1(a2*3.1 + uAurT*.08)*.4);
            float dd = ac - colat;
            ag += act*(exp(-dd*dd/.00012)*.8 + exp(-dd*dd/.0012)*.22); }
          col += vec3(.06,.6,.26)*uAur*night*ag*(.35+.65*cl+land*.15);
          gl_FragColor = vec4(col, 1.);
        }`,
    }),
  );
  planet.frustumCulled = false;
  space.add(planet);

  // ---------- atmosphere shell: everything the air does, in front of the planet and beyond its edge
  const A = {
    uC: { value: new THREE.Vector3() },
    uSun: { value: new THREE.Vector3(1, 0, 0) },
    uFlare: F(0),
    uGlow: F(1),
  };
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.09, 128, 64),
    new THREE.ShaderMaterial({
      uniforms: A,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `precision highp float;
        varying vec3 vW; uniform vec3 uC, uSun; uniform float uFlare, uGlow;
        const float R = ${R.toFixed(1)};
        void main(){
          vec3 rd = normalize(vW - cameraPosition);
          vec3 oc = cameraPosition - uC;
          float tca = -dot(oc, rd);
          vec3 T = oc + rd*tca;
          float b = length(T);
          float hgt = b/R - 1.;
          float mu = dot(rd, uSun);
          vec3 col; float al;
          if (hgt >= 0.) {
            vec3 nT = T/b;
            float sT = dot(nT, uSun);
            float dens = exp(-hgt/.0085) + .22*exp(-hgt/.026);
            float day = smoothstep(-.3, .1, sT + hgt*3.);
            vec3 cDay = mix(vec3(.6,.86,1.35), vec3(.1,.27,.95), smoothstep(0.,.03,hgt));
            float twK = smoothstep(-.42,-.16,sT)*(1.-smoothstep(-.06,.2,sT));
            vec3 cTw = mix(vec3(1.5,.3,.05), vec3(1.3,.75,.25), smoothstep(.001,.011,hgt));
            cTw = mix(cTw, vec3(.16,.4,1.1), smoothstep(.009,.03,hgt));
            float fwd = pow(max(mu,0.), 30.);
            col = cDay*day*(1.-twK*.85)*dens*(.75+.5*fwd);
            col += cTw*twK*dens*(.55 + 3.2*fwd + uFlare*.8);
            col += vec3(1.3,.9,.6)*uFlare*dens*pow(max(mu,0.),60.)*1.4;
            float nightK = 1.-smoothstep(-.35,-.12,sT);
            // Narrow oxygen layer below a diffuse violet cap. Square explicitly
            // since the altitude offsets go negative below each emission peak.
            float oxygen = (hgt-.015)/.0038;
            float upper = (hgt-.026)/.008;
            col += vec3(.034,.24,.18)*exp(-oxygen*oxygen)*nightK;
            col += vec3(.067,.024,.145)*exp(-upper*upper)*nightK;
            al = clamp(dens*.75*(.3+.7*day), 0., .92);
          } else {
            float thc = sqrt(max(R*R - b*b, 0.));
            vec3 n = normalize(oc + rd*(tca - thc));
            float cv = max(dot(n, -rd), 0.);
            float sN = dot(n, uSun);
            float haze = 1.-exp(-.034/(cv*cv+.012));
            float day = smoothstep(-.14, .22, sN);
            float twK = smoothstep(-.34,-.1,sN)*(1.-smoothstep(-.02,.22,sN));
            float fwd = pow(max(mu,0.), 60.);
            vec3 cDay = mix(vec3(.2,.42,.95), vec3(.6,.86,1.35), smoothstep(.55,1.,haze));
            col = cDay*day*(1.-twK*.8)*haze*(.75+.4*fwd)*(.6+.4*sN);
            col += vec3(1.4,.42,.1)*twK*haze*haze*(.07 + 1.2*fwd + uFlare*.6);
            al = haze*mix(.3, .85, day);
          }
          // A thin sunlit tangent fades into cobalt on the ground side.
          // Use the same tangent normal on both sides of the silhouette.
          if (abs(hgt) < .022) {
            float light = dot(T, uSun)/b;
            float dusk = 1.-smoothstep(.02,.23,abs(light+.09));
            vec3 rim = mix(vec3(.025,.105,.34), vec3(.34,.92,1.6), smoothstep(-.24,.18,light));
            rim = mix(rim, vec3(1.9,.58,.14), dusk);
            float core = hgt/.0028;
            col += rim * exp(-core*core) * (.92 + .45*uFlare);
            col += vec3(.018,.08,.29)*exp(-abs(hgt)*225.);
          }
          gl_FragColor = vec4(col*uGlow, al);
        }`,
    }),
  );
  shell.renderOrder = 4;
  shell.frustumCulled = false;
  space.add(shell);

  // ---------- the auroral oval: three wavy ribbons standing on the air round the magnetic pole
  const mag = U.uMag.value.clone();
  const ex = new THREE.Vector3(0, 0, 1).cross(mag).normalize(),
    ez = new THREE.Vector3().crossVectors(ex, mag);
  U.uMagX.value.copy(ex);
  U.uMagZ.value.copy(ez);
  const SEG = tier === 'low' ? 300 : 520;
  const pos = [],
    uvs = [],
    idx = [];
  const v = new THREE.Vector3();
  for (let rb = 0; rb < 3; rb++) {
    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const col = (19.5 + rb * 2.6) * RAD + 0.03 * Math.sin(a * 3 + rb * 2.1) + 0.018 * Math.sin(a * 7 + rb) + 0.012 * Math.sin(a * 17 + rb * 4) + 0.006 * Math.sin(a * 41 + rb * 1.7);
      v.set(0, 0, 0)
        .addScaledVector(mag, Math.cos(col))
        .addScaledVector(ex, Math.sin(col) * Math.cos(a))
        .addScaledVector(ez, Math.sin(col) * Math.sin(a));
      for (let k = 0; k < 2; k++) {
        const rr = R * (k ? 1.05 : 1.011);
        pos.push(v.x * rr, v.y * rr, v.z * rr);
        uvs.push(a + rb * 2.4, k);
      }
      if (i < SEG) {
        const o = base + i * 2;
        idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
      }
    }
  }
  const ag = new THREE.BufferGeometry();
  ag.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  ag.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  ag.setIndex(idx);
  const AU = { uSunP: U.uSunP, uT: F(), uGain: F(1), uTall: F(0), uRed: F(0) };
  const aurora = new THREE.Mesh(
    ag,
    new THREE.ShaderMaterial({
      uniforms: AU,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `precision highp float;
        varying vec2 vUv; varying vec3 vN; uniform vec3 uSunP; uniform float uT, uGain, uTall, uRed;
        ${COMMON}
        void main(){
          float a = vUv.x, hgt = vUv.y;
          float night = 1.-smoothstep(-.3, -.06, dot(vN, uSunP));
          float act = smoothstep(.25,.75, n1(a*1.3 - uT*.05) * .6 + n1(a*3.1 + uT*.08)*.4);
          float rays = .35 + .65*n1(a*150. + uT*.9)*n1(a*61. - uT*.6 + 3.) + .5*pow(n1(a*23. + uT*.25), 3.);
          float top = mix(.42, .95, uTall)*(.55+.45*n1(a*40. - uT*.3));
          float prof = smoothstep(0.,.035,hgt)*pow(max(1.-hgt/top, 0.), 1.7);
          vec3 c = mix(vec3(.12,1.,.4), vec3(.05,.8,.62), smoothstep(.03,.3,hgt));
          c = mix(c, mix(vec3(.45,.2,1.1), vec3(1.,.16,.3), uRed), smoothstep(.22,.8,hgt/top));
          c += vec3(1.,.3,.5)*uRed*(1.-smoothstep(0.,.07,hgt))*.6;
          gl_FragColor = vec4(c*prof*rays*act*night*uGain, 1.);
        }`,
    }),
  );
  aurora.renderOrder = 2;
  aurora.frustumCulled = false;
  planet.add(aurora);

  return { planet, shell, aurora, U, A, AU };
}
