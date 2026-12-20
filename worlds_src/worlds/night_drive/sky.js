// Night drive: everything that is too far to slide past. The sky dome (dusk bands, a low hazy sun, an
// oversized moon, stars, a meteor), the sea with the moon's road on it, and the far shore: layered
// headlands, a city across the bay with its lights in the water, hillside houses, a radio mast, ships,
// fireworks. The far shore turns with the car's heading (group `far`).
import * as THREE from 'three';
import { makeRnd, tex } from '../../kit.js';
import { GLSL_ND, Glows, SEA_Y, TAU, n2, fbm } from './shared.js';

const RAD = Math.PI / 180;
export const dirOf = (azDeg, elDeg, out = new THREE.Vector3()) =>
  out.set(Math.sin(azDeg * RAD) * Math.cos(elDeg * RAD), Math.sin(elDeg * RAD), -Math.cos(azDeg * RAD) * Math.cos(elDeg * RAD));

function moonTexture() {
  return tex(256, 256, (g, w) => {
    const r = makeRnd(77);
    g.fillStyle = '#d9d6cc';
    g.fillRect(0, 0, w, w);
    // maria: soft dark seas
    for (let i = 0; i < 16; i++) {
      const x = w * (0.2 + 0.6 * r()),
        y = w * (0.15 + 0.6 * r()),
        s = w * (0.06 + 0.16 * r());
      const gr = g.createRadialGradient(x, y, 0, x, y, s);
      gr.addColorStop(0, 'rgba(96,100,112,0.55)');
      gr.addColorStop(0.7, 'rgba(110,112,122,0.3)');
      gr.addColorStop(1, 'rgba(120,120,128,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, w);
    }
    // craters with bright rims and rays
    for (let i = 0; i < 70; i++) {
      const x = w * r(),
        y = w * r(),
        s = 1.5 + 7 * r() * r();
      g.strokeStyle = `rgba(255,252,240,${0.25 + 0.4 * r()})`;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x, y, s, 0, TAU);
      g.stroke();
      g.fillStyle = `rgba(120,120,128,${0.15 + 0.25 * r()})`;
      g.beginPath();
      g.arc(x + s * 0.2, y + s * 0.2, s * 0.8, 0, TAU);
      g.fill();
    }
    const bx = w * 0.62,
      by = w * 0.74;
    for (let i = 0; i < 22; i++) {
      const a = r() * TAU,
        l = w * (0.08 + 0.2 * r());
      g.strokeStyle = 'rgba(255,255,250,0.16)';
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(a) * l, by + Math.sin(a) * l);
      g.stroke();
    }
  });
}

/** The skyline, drawn once: three depths of towers, lit windows, crown lights, a few cranes and masts. */
function cityTexture() {
  return tex(2048, 256, (g, w, h) => {
    const r = makeRnd(9031);
    g.clearRect(0, 0, w, h);
    const WARM = ['#ffd9a0', '#ffc278', '#ffe8c4', '#ffb35c', '#fff1dc'],
      COOL = ['#bfe4ff', '#d8f0ff', '#9fd0ff'],
      NEON = ['#ff4fa3', '#39e6ff', '#b470ff', '#ff7a3c', '#5cffb0'];
    const layer = (n, hMin, hMax, body, lit, winA) => {
      let x = -10;
      while (x < w + 10) {
        const centre = Math.exp(-Math.pow((x / w - 0.42) / 0.26, 2)); // towers bunch up downtown
        const bw = 9 + r() * 22,
          bh = (hMin + (hMax - hMin) * Math.pow(r(), 2.2 - 1.5 * centre)) * (0.35 + 0.65 * centre + 0.15 * r());
        const y0 = h - bh;
        g.fillStyle = body;
        const style = r();
        g.fillRect(x, y0, bw, bh + 2);
        if (style < 0.22 && bh > 60) {
          // stepped crown
          g.fillRect(x + bw * 0.2, y0 - 8, bw * 0.6, 9);
          g.fillRect(x + bw * 0.38, y0 - 15, bw * 0.24, 8);
        } else if (style < 0.36 && bh > 50) {
          g.beginPath();
          g.moveTo(x, y0);
          g.lineTo(x + bw * 0.5, y0 - bw * 0.7);
          g.lineTo(x + bw, y0);
          g.fill();
        }
        if (r() < 0.3 && bh > 70) {
          // mast with an aircraft light
          const mh = 10 + r() * 22;
          g.fillRect(x + bw * 0.5 - 0.5, y0 - mh - (style < 0.22 ? 15 : 0), 1, mh + 2);
          g.fillStyle = '#ff3a2e';
          g.fillRect(x + bw * 0.5 - 1, y0 - mh - (style < 0.22 ? 15 : 0) - 1, 2, 2);
        }
        // windows: a grid, some floors dark, whole bands lit in offices
        const cw = r() < 0.5 ? 2 : 3,
          gap = 1 + ((r() * 2) | 0),
          fh = 3 + ((r() * 2) | 0);
        const office = r() < 0.35,
          pal = office ? COOL : WARM,
          dens = lit * (0.35 + 0.6 * r());
        for (let yy = y0 + 3; yy < h - 3; yy += fh) {
          const floorLit = office ? (r() < 0.75 ? 1 : 0.1) : 1;
          for (let xx = x + 2; xx < x + bw - cw; xx += cw + gap) {
            if (r() < dens * floorLit) {
              g.globalAlpha = winA * (0.45 + 0.55 * r());
              g.fillStyle = pal[(r() * pal.length) | 0];
              g.fillRect(xx, yy, cw, fh - 1.4);
            }
          }
        }
        g.globalAlpha = 1;
        if (r() < 0.2 * lit && bh > 45) {
          // a neon crown or a sign band
          g.fillStyle = NEON[(r() * NEON.length) | 0];
          g.globalAlpha = 0.9;
          g.fillRect(x + 1, y0 + 1, bw - 2, 1.6);
          g.globalAlpha = 1;
        }
        x += bw + (r() < 0.25 ? r() * 8 : 0.5);
      }
    };
    layer(0, 40, 150, '#1b2140', 0.55, 0.5);
    layer(1, 30, 215, '#11152c', 0.8, 0.8);
    layer(2, 14, 120, '#0a0d1c', 1, 1);
    // waterfront: a quay line of sodium lamps and the odd crane
    for (let x = 0; x < w; x += 7 + r() * 9) {
      g.fillStyle = r() < 0.8 ? '#ffb45c' : '#cfe8ff';
      g.globalAlpha = 0.6 + 0.4 * r();
      g.fillRect(x, h - 5 - r() * 3, 1.6, 1.6);
    }
    g.globalAlpha = 1;
    g.strokeStyle = '#0a0d1c';
    g.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      const x = w * (0.08 + 0.2 * i + 0.08 * r()),
        ch = 34 + r() * 16;
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x, h - ch);
      g.lineTo(x + 26, h - ch - 8);
      g.moveTo(x - 9, h - ch + 2);
      g.lineTo(x, h - ch);
      g.stroke();
      g.fillStyle = '#ff3a2e';
      g.fillRect(x + 25, h - ch - 10, 2, 2);
    }
  });
}

// Observation wheel on the breakwater. Rotate the steelwork about the axle,
// but only translate the cabins so their floors stay level. One box batch.
const PIER_AZ = -4.0 * RAD;
const PIER_DIST = 890;
function pierWheel(far, U, quality) {
  const bars = [];
  const bar = (x, y, z, w, h, d, angle, light, motion = 0, phase = 0) =>
    bars.push({ x, y, z, w, h, d, angle, light, motion, phase });
  const radius = 76, n = 32;
  bar(0, -92, 0, 248, 12, 46, 0, 0);
  bar(0, -86, 23, 248, 1.5, 1, 0, 1);
  for (let i = -9; i <= 9; i++) bar(i * 13, -83, 19, 1.8, 3, 2, 0, 1);
  for (const side of [-1, 1]) {
    for (const z of [-8, 8]) {
      bar(side * 21, -43, z, 5, 97, 5, side * .454, 0);
      bar(side * 21, -43, z + 2.6, 1.3, 97, .5, side * .454, 2);
    }
    bar(side * 47, -80, 0, 24, 12, 19, 0, 0);
    bar(side * 47, -79, 10, 21, 3, 1, 0, 1);
  }
  bar(0, 0, 0, 10, 10, 24, Math.PI / 4, 1);
  for (let i = 0; i < n; i++) {
    const a = TAU * i / n, mid = a + Math.PI / n;
    const x = Math.cos(a), y = Math.sin(a);
    const rim = (r, z, width, light) => {
      const apothem = r * Math.cos(Math.PI / n);
      bar(apothem * Math.cos(mid), apothem * Math.sin(mid), z, 2 * r * Math.sin(Math.PI / n) + .25, width, 1.8, mid, light, 1, a);
    };
    rim(radius, 0, 1.85, 3);
    rim(radius - 6, 0, 1.25, 2);
    if (quality.tier !== 'low') {
      rim(radius, -5, 1.8, 0);
      bar(x * radius, y * radius, -2.5, 1.4, 1.4, 6, a, 0, 1);
    }
    if (!(i % 2)) bar(38 * x, 38 * y, -1, 76, 1.2, 1, a, 2, 1, a);
    // motion 2 orbits the hanger at a fixed radius, preserving the offset below it.
    bar(radius * x, radius * y - 3, 2, 6, 6, 5, 0, 0, 2, a);
    bar(radius * x, radius * y - 2.6, 4.6, 4.5, 3, .6, 0, i % 4 ? 1 : 3, 2, a);
  }
  const geo = new THREE.BoxGeometry();
  const attrs = new THREE.InstancedBufferAttribute(new Float32Array(bars.length * 3), 3);
  geo.setAttribute('aBar', attrs);
  const material = new THREE.ShaderMaterial({
    uniforms: { clockSec: U.uTime, gain: U.uCityGain, mist: U.uFogK, haze: U.uCityHaze, energy: U.uEnergy, beat: U.uPulse },
    vertexShader: `attribute vec3 aBar;
      uniform float clockSec, gain, mist, energy, beat;
      uniform vec3 haze;
      varying vec3 lit;
      void main() {
        vec4 p = instanceMatrix * vec4(position, 1.);
        float a = aBar.z;
        float spin = mod(clockSec, 144.) * .0436332313;
        float s = sin(spin), c = cos(spin);
        mat2 rot = mat2(c,s,-s,c);
        if (aBar.y > 1.5) {
          vec2 joint = 76. * vec2(cos(a),sin(a));
          p.xy += rot * joint - joint;
        } else if (aBar.y > .5) p.xy = rot * p.xy;
        float wave = .5 + .5 * cos(3. * a - clockSec * .54);
        vec3 lamp = vec3(1.,.61,.29);
        if (aBar.x > 1.5) lamp = vec3(.1,.33,.46) * (.32 + .32 * wave);
        if (aBar.x > 2.5) lamp = mix(vec3(.12,.64,.93),vec3(1.,.31,.15),wave) * (.65 + .24 * energy + .2 * beat);
        vec3 steel = vec3(.009,.011,.022) + .14 * haze;
        lit = mix(aBar.x < .5 ? steel : lamp * gain, haze, .14 + .8 * mist);
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }`,
    fragmentShader: `varying vec3 lit;
      void main() { gl_FragColor = vec4(lit, 1.); }`,
  });
  const wheel = new THREE.InstancedMesh(geo, material, bars.length);
  const part = new THREE.Object3D();
  bars.forEach(({ x, y, z, w, h, d, angle, light, motion, phase }, i) => {
    part.position.set(x, y, z);
    part.rotation.z = angle;
    part.scale.set(w, h, d);
    part.updateMatrix();
    wheel.setMatrixAt(i, part.matrix);
    attrs.setXYZ(i, light, motion, phase);
  });
  wheel.position.set(Math.sin(PIER_AZ) * PIER_DIST, SEA_Y + 94, -Math.cos(PIER_AZ) * PIER_DIST);
  wheel.rotation.y = -PIER_AZ + .27;
  wheel.userData.dyn = true;
  far.add(wheel);
}

export function buildSky(S) {
  const { backdrop, U, ctx } = S;
  const rnd = makeRnd(1984);
  const moonTex = moonTexture();

  // ---------- sky dome
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(7000, 40, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uZen: U.uZen,
        uMid: U.uMid,
        uHor: U.uHor,
        uSunDir: U.uSunDir,
        uSunCol: U.uSunCol,
        uDisc: U.uDisc,
        uMoonDir: U.uMoonDir,
        uMoonCol: U.uMoonCol,
        uNight: U.uNight,
        uTime: U.uTime,
        uHeading: U.uHeading,
        uCloudLit: U.uCloudLit,
        uCloudShade: U.uCloudShade,
        uCover: U.uCover,
        uMeteor: U.uMeteor,
        uCityGlow: U.uCityGlow,
        uCityDir: U.uCityDir,
        uStarGain: U.uStarGain,
        uMoonTex: { value: moonTex },
        uFogCol: U.uFogCol,
        uFogK: U.uFogK,
      },
      vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }`,
      fragmentShader: `varying vec3 d;
        uniform vec3 uZen, uMid, uHor, uSunDir, uSunCol, uDisc, uMoonDir, uMoonCol, uCloudLit, uCloudShade, uCityGlow, uCityDir, uFogCol;
        uniform float uNight, uTime, uHeading, uCover, uStarGain, uFogK; uniform vec4 uMeteor; uniform sampler2D uMoonTex;
        ${GLSL_ND}
        float h31(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
        void main(){
          vec3 n = normalize(d);
          n.xz = rot2(uHeading)*n.xz;                       // the sky turns as the car does
          float y = max(n.y, 0.), az = atan(n.x, -n.z), el = asin(clamp(n.y, -1., 1.));
          vec3 c = mix(uZen, uMid, pow(1. - y, 3.2));
          c = mix(c, uHor, pow(1. - y, 9.));
          // the city's sodium dome and the after-glow where the sun went down
          float cd = max(dot(n.xz/max(length(n.xz), 1e-4), normalize(uCityDir.xz)), 0.);
          c += uCityGlow*pow(cd, 10.)*exp(-y*9.);
          float sd = dot(n, uSunDir);
          c += uSunCol*(pow(max(sd, 0.), 5.)*.22 + pow(max(sd, 0.), 48.)*.5)*exp(-y*2.2);
          // --- moon (oversized, like the one over the cove) and stars
          vec3 mx = normalize(cross(uMoonDir, vec3(0.,1.,0.))), my = cross(mx, uMoonDir);
          vec2 muv = vec2(dot(n, mx), dot(n, my))/.043;
          float md = dot(n, uMoonDir);
          float disc = smoothstep(1., .96, length(muv))*step(0., md);
          vec3 p = n*210., ip = floor(p), fp = fract(p) - .5; float hs = h31(ip);
          vec3 o = (vec3(h31(ip + 7.1), h31(ip + 13.7), h31(ip + 29.3)) - .5)*.6;
          float r = max(.085, length(fwidth(p))*.8);
          float st = smoothstep(.72, 1., hs)*(.72 + .28*sin(uTime*(.5 + hs*1.7) + hs*60.))*(1. - smoothstep(r*.25, r, length(fp - o)))*min(1., .0075/(r*r));
          vec3 stars = mix(vec3(.72,.84,1.), vec3(1.,.88,.7), h31(ip + 3.3))*st*3.4;
          float mwd = dot(n, normalize(vec3(.42,.62,-.66)))*3.4;
          stars += vec3(.13,.17,.3)*exp(-mwd*mwd)*(.2 + .8*fb3(n.xz*5. + n.y*3.))*.75;
          c += stars*uStarGain*smoothstep(.01, .2, n.y)*(1. - disc);
          vec3 mt = texture2D(uMoonTex, muv*.5 + .5).rgb;
          c += uMoonCol*(pow(max(md, 0.), 300.)*.5 + pow(max(md, 0.), 18.)*.07)*(1. - disc);
          vec3 moonC = uMoonCol*2.3*mt*(.62 + .38*sqrt(max(0., 1. - dot(muv, muv))));
          c = mix(c, max(moonC, c + moonC*.6), disc);
          // --- the sun, large and low: thin bars of haze cut its lower half
          vec3 sx = normalize(cross(uSunDir, vec3(0.,1.,0.))), sy = cross(sx, uSunDir);
          vec2 suv = vec2(dot(n, sx), dot(n, sy))/.075;
          float sdisc = smoothstep(1., .95, length(suv))*step(0., sd);
          float bars = smoothstep(.34, .5, abs(fract(suv.y*3.2 + .5*suv.y*suv.y - .1) - .5)*2.)*smoothstep(.35, -.2, suv.y);
          vec3 sunC = mix(uDisc, uDisc*vec3(1.25,.55,.5), smoothstep(.6, -.9, suv.y));
          c = mix(c, sunC, sdisc*(1. - .82*bars)*step(.001, uDisc.r));
          // --- clouds: long flat bars low over the water, lit from underneath at dusk, by the moon at night
          vec2 cp = vec2(az*2.2 + uTime*.0016, el*17.);
          float cn = fb3(cp*vec2(1., 1.) + vec2(0., 3.));
          float cn2 = fb3(cp*vec2(1., 1.) + vec2(0.05, 3.25));
          float band = smoothstep(.015, .09, el)*smoothstep(.62, .2, el);
          float cm = smoothstep(.7 - uCover*.34, .88 - uCover*.3, cn)*band;
          vec3 cc = mix(uCloudShade, uCloudLit, clamp(.5 + (cn2 - cn)*9., 0., 1.));
          cc += uMoonCol*pow(max(md, 0.), 14.)*.5 + uSunCol*pow(max(sd, 0.), 7.)*.45;
          c = mix(c, cc, cm*.86);
          // --- a meteor: (azimuth, elevation, progress 0..1, brightness)
          if (uMeteor.w > .001) {
            vec2 a0 = uMeteor.xy, dirm = normalize(vec2(-.82, -.38));
            vec2 q = vec2(az, el) - (a0 + dirm*uMeteor.z*.34);
            float along = dot(q, dirm), across = dot(q, vec2(-dirm.y, dirm.x));
            float tail = smoothstep(-.16, 0., along)*step(along, 0.)*exp(-across*across*90000.);
            float headp = exp(-dot(q, q)*60000.);
            c += vec3(.8,.92,1.)*(tail*1.6 + headp*5.)*uMeteor.w;
          }
          // haze at the horizon and, in fog, over everything low
          c = mix(c, uFogCol, uFogK*exp(-y*(7. - 5.*uFogK)));
          gl_FragColor = vec4(c, 1.);
        }`,
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  backdrop.add(sky);

  // ---------- sea
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(14000, 14000, 1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      fog: false,
      uniforms: {
        uTime: U.uTime,
        uZen: U.uZen,
        uHor: U.uHor,
        uMoonW: U.uMoonW,
        uSunW: U.uSunW,
        uMoonCol: U.uMoonCol,
        uSunCol: U.uSunCol,
        uSeaCol: U.uSeaCol,
        uFogCol: U.uFogCol,
        uFogK: U.uFogK,
        uSpark: U.uSpark,
        uPier: { value: new THREE.Vector2(PIER_AZ, PIER_DIST) },
        uHeading: U.uHeading,
        uCityGain: U.uCityGain,
      },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vW; uniform float uTime, uFogK, uSpark; uniform vec3 uZen, uHor, uMoonW, uSunW, uMoonCol, uSunCol, uSeaCol, uFogCol;
        uniform vec2 uPier;
        uniform float uHeading, uCityGain;
        ${GLSL_ND}
        void main(){
          vec3 toC = cameraPosition - vW; float dist = length(toC); vec3 V = toC/dist;
          vec2 p = vW.xz;
          // swell + chop; the chop is dropped with distance so the far water does not shimmer
          float lod = 1./(1. + dist*.0035);
          vec2 e = vec2(.6, 0.);
          vec2 q1 = p*.035 + vec2(uTime*.05, uTime*.022), q2 = p*.11 + vec2(-uTime*.07, uTime*.05);
          float h0 = vn(q1)*1.6 + vn(q2)*.6*lod;
          float hx = vn(q1 + e.xy*.035)*1.6 + vn(q2 + e.xy*.11)*.6*lod;
          float hz = vn(q1 + e.yx*.035)*1.6 + vn(q2 + e.yx*.11)*.6*lod;
          vec3 n = normalize(vec3(-(hx - h0)*1.1, 1., -(hz - h0)*1.1));
          vec3 R = reflect(-V, n); R.y = abs(R.y);
          float fres = .03 + .97*pow(1. - max(dot(V, n), 0.), 5.);
          vec3 skyR = mix(uHor, uZen, pow(clamp(R.y, 0., 1.), .45));
          vec3 c = uSeaCol*(.6 + .4*h0) + skyR*fres*.75;
          // the moon's road and the sun's: a broad sheen plus a sparkle that breathes with the music
          float md = max(dot(R, uMoonW), 0.), sd = max(dot(R, uSunW), 0.);
          float gl = vn(p*.5 + vec2(uTime*.6, -uTime*.4))*vn(p*.21 - vec2(uTime*.3, uTime*.2));
          c += uMoonCol*(pow(md, 90.)*.55 + pow(md, 900.)*(1. + 14.*gl*uSpark)*lod*3.);
          c += uSunCol*(pow(sd, 60.)*.5 + pow(sd, 700.)*(1. + 10.*gl)*lod*2.);
          // Broken light below the pier. Undo the far group's heading so
          // the coloured streaks stay under the wheel around bends.
          float az = uPier.x - uHeading;
          vec2 axis = vec2(sin(az), -cos(az));
          float along = dot(p, axis);
          float across = dot(p, vec2(-axis.y,axis.x));
          float band = across / max(along, 1.) + (h0 - .8) * .034;
          float mask = (1. - smoothstep(.04,.10,abs(band))) * smoothstep(155.,510.,along)
                     * (1. - smoothstep(uPier.y - 20.,uPier.y,along));
          c += mix(vec3(.08,.42,.7),vec3(1.,.35,.12),.5 + .5*sin(band*74. - uTime*.54))
             * mask * gl * gl * uCityGain * (1. - uFogK);
          float f = 1. - exp(-dist*(.00022 + .0012*uFogK));
          c = mix(c, mix(uHor, uFogCol, .35 + .65*uFogK), f);
          gl_FragColor = vec4(c, 1.);
        }`,
    }),
  );
  sea.position.y = SEA_Y;
  sea.frustumCulled = false;
  sea.renderOrder = -9;
  backdrop.add(sea);

  // ---------- the far shore (turns with the heading)
  const far = new THREE.Group();
  pierWheel(far, U, ctx.quality);
  far.userData.dyn = true;
  backdrop.add(far);
  const ridgeMats = [];
  /** A headland seen edge-on: a ribbon on a circle of radius R between two azimuths, its top a noise profile. */
  const ridge = (R, a0, a1, base, hFn, tone) => {
    const n = 90,
      pos = [],
      col = [],
      idx = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n,
        a = (a0 + (a1 - a0) * k) * RAD,
        x = Math.sin(a) * R,
        z = -Math.cos(a) * R,
        hh = Math.max(0.5, hFn(k));
      pos.push(x, base, z, x, base + hh, z);
      col.push(1, 1, 1, 0.72, 0.72, 0.72);
      if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide });
    m.userData.tone = tone;
    ridgeMats.push(m);
    const mesh = new THREE.Mesh(g, m);
    mesh.userData.dyn = true;
    far.add(mesh);
    return mesh;
  };
  const edge = (k, a, b) => Math.min(1, k / a) * Math.min(1, (1 - k) / b);
  // far range behind the city, the city's own headland, and the nearer capes stepping down on the right
  ridge(5200, -44, 62, SEA_Y, (k) => (150 + 420 * fbm(k * 7 + 2, 0.3)) * Math.pow(edge(k, 0.3, 0.05), 0.7), 0.82);
  ridge(3400, -30, 70, SEA_Y, (k) => (60 + 330 * fbm(k * 6 + 9, 1.3) * (0.35 + 0.65 * k)) * Math.pow(edge(k, 0.42, 0.04), 0.8), 0.55);
  ridge(1900, 6, 80, SEA_Y, (k) => (40 + 300 * fbm(k * 5 + 4, 2.7) * (0.3 + 0.7 * k)) * Math.pow(edge(k, 0.3, 0.04), 0.9), 0.3);
  ridge(950, 15, 95, SEA_Y, (k) => (30 + 230 * fbm(k * 4 + 1, 5.1) * (0.4 + 0.6 * k)) * Math.pow(edge(k, 0.22, 0.04), 1), 0.08);

  // the city: a painted skyline on an arc, 2.9 km off, and the same lights smeared down into the water
  const cityTex = cityTexture();
  const CITY_R = 2900,
    CA0 = -27,
    CA1 = 15,
    CITY_H = 400;
  const arc = (h, y0, flipV) => {
    const n = 48,
      pos = [],
      uv = [],
      idx = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n,
        a = (CA0 + (CA1 - CA0) * k) * RAD,
        x = Math.sin(a) * CITY_R,
        z = -Math.cos(a) * CITY_R;
      pos.push(x, y0, z, x, y0 + h, z);
      uv.push(k, flipV ? 1 : 0, k, flipV ? 0 : 1);
      if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  };
  const cityMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
    uniforms: { uMap: { value: cityTex }, uGain: U.uCityGain, uHaze: U.uCityHaze, uTime: U.uTime, uEnergy: U.uEnergy, uPulse: U.uPulse },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D uMap; uniform float uGain, uTime, uEnergy, uPulse; uniform vec3 uHaze;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){ vec4 t = texture2D(uMap, vUv);
        float lum = max(t.r, max(t.g, t.b));
        // windows are the bright texels: let a few of them flick on and off, more of them with music
        vec2 cell = floor(vUv*vec2(1024., 128.));
        float tw = .8 + .2*sin(uTime*(.4 + h21(cell)*1.6) + h21(cell + 3.)*40.);
        float wave = smoothstep(.12, 0., abs(vUv.x - (1. - uPulse)*1.1))*uPulse;
        vec3 lit = t.rgb*uGain*(tw + .35*uEnergy*step(.82, h21(cell + floor(uTime*1.5)))) + t.rgb*wave*3.;
        vec3 body = mix(t.rgb, uHaze, .55 + .3*(1. - vUv.y));
        vec3 c = mix(body, lit, smoothstep(.3, .55, lum));
        gl_FragColor = vec4(c, t.a); }`,
  });
  const city = new THREE.Mesh(arc(CITY_H, SEA_Y + 2, false), cityMat);
  city.renderOrder = 2;
  far.add(city);
  const reflMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uMap: { value: cityTex }, uGain: U.uCityGain, uTime: U.uTime },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D uMap; uniform float uGain, uTime;
      ${GLSL_ND}
      void main(){
        float depth = 1. - vUv.y;                         // 0 at the waterline, 1 at the near end of the smear
        float wob = (vn(vec2(vUv.x*260., depth*30. - uTime*.5)) - .5)*.004*(1. + depth*6.);
        vec3 c = vec3(0.);
        for (int i = 0; i < 6; i++) {                       // smear each light down a column
          float v = (float(i) + .5)/6.*.55;
          vec4 t = texture2D(uMap, vec2(vUv.x + wob, v + depth*.12));
          c += t.rgb*step(.3, max(t.r, max(t.g, t.b)))*t.a;
        }
        float rip = .55 + .45*vn(vec2(vUv.x*500., depth*90. - uTime*1.3));
        c *= uGain*.2*rip*pow(1. - depth, 1.6)*smoothstep(0., .04, depth);
        gl_FragColor = vec4(c, 1.); }`,
  });
  const refl = new THREE.Mesh(arc(-150, SEA_Y + 2.2, true), reflMat);
  refl.renderOrder = 1;
  far.add(refl);

  // points of light on the far shore: hillside houses, the coast road's lamps, ships, a radio mast
  const lights = new Glows(U, { bent: false, far: true, minPx: 1.3 });
  const pol = (R, az, y) => [Math.sin(az * RAD) * R, y, -Math.cos(az * RAD) * R];
  const WARM = [0xffc98a, 0xffb060, 0xffe2b8, 0xffd29a];
  const sprinkle = (R, a0, a1, n, hFn, top) => {
    for (let i = 0; i < n; i++) {
      const k = rnd(),
        a = a0 + (a1 - a0) * k,
        hh = hFn(k) * top * Math.pow(rnd(), 1.6);
      const p = pol(R - 8, a, SEA_Y + 6 + hh);
      lights.add(p[0], p[1], p[2], R * 0.0028 * (0.7 + 0.8 * rnd()), rnd() < 0.12 ? 0xcfe6ff : WARM[(rnd() * 4) | 0], rnd() < 0.5 ? -1 : 0, rnd(), 0.9 + 1.2 * rnd());
    }
  };
  sprinkle(3400, 16, 68, 90, (k) => 60 + 200 * k, 0.55);
  sprinkle(1900, 12, 78, 110, (k) => 40 + 200 * k, 0.6);
  sprinkle(950, 19, 92, 90, (k) => 30 + 160 * k, 0.65);
  // lamps of the coast road winding round the bay towards the city
  for (let i = 0; i < 46; i++) {
    const k = i / 45,
      R = 950 + 1900 * Math.pow(1 - k, 1.4),
      p = pol(R, 24 - 14 * Math.pow(1 - k, 0.8) + 34 * k * k, SEA_Y + 16 + 30 * k + 5 * n2(i * 0.7, 2));
    lights.add(p[0], p[1], p[2], R * 0.003, 0xffa040, 0, 0, 1.6);
  }
  // ships riding at anchor, one under way
  [-36, -31, -41, -29.5, -47].forEach((a, i) => {
    const R = 2300 + 500 * rnd(),
      p = pol(R, a, SEA_Y + 9);
    lights.add(p[0], p[1], p[2], 8, 0xfff0d8, 0, 0, 1.6);
    lights.add(p[0] + 22, p[1] - 3, p[2], 6, i % 2 ? 0xff4030 : 0x40ff70, 0, 0, 1.2);
  });
  // the radio mast on the cape: three red beacons, the top one flashing
  const mastA = 31,
    mastR = 1880,
    mastBase = SEA_Y + 232;
  const mp = pol(mastR, mastA, mastBase);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 2.6, 120, 4, 6, true), new THREE.MeshBasicMaterial({ color: 0x05060c, wireframe: true, fog: false }));
  mast.position.set(mp[0], mastBase + 60, mp[2]);
  mast.userData.dyn = true;
  far.add(mast);
  const beacons = [];
  [120, 80, 40].forEach((hh, i) => beacons.push(lights.add(mp[0], mastBase + hh, mp[2], i ? 7 : 11, 0xff2a1a, 0, 0, i ? 1.3 : 2.4)));
  lights.build(far);
  lights.mesh.renderOrder = 3;

  // ---------- fireworks over the city: one draw call of points, every shell a function of time
  const FW_SHELLS = 9,
    FW_PARTS = ctx.quality.count(70);
  const fwGeo = new THREE.BufferGeometry();
  {
    const n = FW_SHELLS * FW_PARTS,
      a = new Float32Array(n * 3),
      b = new Float32Array(n * 4),
      r = makeRnd(505);
    for (let s = 0; s < FW_SHELLS; s++)
      for (let i = 0; i < FW_PARTS; i++) {
        const j = s * FW_PARTS + i,
          u = r() * 2 - 1,
          th = r() * TAU,
          q = Math.sqrt(1 - u * u),
          sp = 0.82 + 0.18 * r();
        a.set([q * Math.cos(th) * sp, u * sp, q * Math.sin(th) * sp], j * 3);
        b.set([s, r(), r(), i / FW_PARTS], j * 4);
      }
    fwGeo.setAttribute('position', new THREE.BufferAttribute(a, 3));
    fwGeo.setAttribute('aS', new THREE.BufferAttribute(b, 4));
  }
  const fwMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { uT: U.uFwT, uPx: U.uPx, uOn: U.uFwOn },
    vertexShader: `attribute vec4 aS; uniform float uT, uPx, uOn; varying vec3 vC;
      float h11(float p){ return fract(sin(p*127.1)*43758.5453); }
      void main(){
        float s = aS.x, period = 3.1 + h11(s + 1.)*1.7, t0 = h11(s + 5.)*period;
        float cyc = floor((uT - t0)/period), lt = (uT - t0) - cyc*period;       // seconds since this shell was fired
        float seed = s*17. + cyc*3.7;
        float az = (-20. + 24.*h11(seed + 2.))*0.01745, R = 2750.;
        float rise = .9, burstT = lt - rise;
        float top = ${(SEA_Y + 430).toFixed(1)} + 330.*h11(seed + 9.);
        vec3 c0 = vec3(sin(az)*R, top, -cos(az)*R);
        vec3 p; float a;
        if (burstT < 0.) {                                    // the rising shell: a short streak of sparks
          float k = lt/rise - aS.w*.12;
          p = c0 + vec3(0., -(1. - k)*(1. - k)*420., 0.);
          a = step(aS.y, .12)*step(0., k)*.5;
        } else {
          float rad = (105. + 120.*h11(seed + 4.))*(1. - exp(-burstT*2.6));
          p = c0 + position*rad + vec3(0., -22.*burstT*burstT, 0.);
          a = exp(-burstT*1.15)*smoothstep(period - rise - .2, period - rise - .9, burstT)*(.55 + .45*sin(uT*18. + aS.z*40.));
        }
        float hue = h11(seed + 6.);
        vec3 col = hue < .25 ? vec3(1.,.35,.5) : hue < .5 ? vec3(.35,.85,1.) : hue < .75 ? vec3(1.,.78,.35) : vec3(.7,.5,1.);
        col = mix(col, vec3(1.,.95,.85), step(.86, aS.y));
        vC = col*a*uOn*3.4;
        vec4 mv = modelViewMatrix*vec4(p, 1.);
        gl_PointSize = max(2.5, 13.*uPx/-mv.z);
        gl_Position = projectionMatrix*mv;
        if (a*uOn < .01) gl_Position = vec4(2., 2., 2., 1.);
      }`,
    fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5)*2.; if (r > 1.) discard; gl_FragColor = vec4(vC*(1. - r*r), 1.); }`,
  });
  const fireworks = new THREE.Points(fwGeo, fwMat);
  fireworks.frustumCulled = false;
  fireworks.renderOrder = 4;
  far.add(fireworks);

  return { sky, sea, far, ridgeMats, lights, beacons, city, cityMat };
}
