import * as T from 'three';
import { makeRnd, hash01, smooth, hourWindow, lerpColor, tint, mergeStatic, place, tex } from '../kit.js';

const { sin, cos, PI } = Math;
const ground = (x, z) => 3 - .088 * z - .021 * x * x / (1 + .02 * x * x)
  + .19 * sin(.45 * x + .4 * z) * smooth(1, 8, z) - .035 * Math.max(0, -z - 2) ** 2;

// A painted cloud bank on the inside of the sky. The illuminated lower edges
// and the disc share a horizon so their colour changes together at twilight.
function skyDome(scene) {
  const random = makeRnd(432);
  const clouds = tex(1024, 512, c => {
    for (let i = 0; i < 65; i++) {
      const x = random() * 1024, y = random() * 512, w = 22 + random() * 125;
      for (let j = 0; j < 55; j++) {
        const a = random() * 2 - 1, h = (1 - a*a) * w * .16 * random();
        c.fillStyle = h < 2 ? 'rgba(255,255,255,.23)' : 'rgba(145,145,145,.13)';
        c.beginPath();
        c.ellipse(x + w*a, y - h, 3 + random()*w*.34, 1 + random()*4, -.028, 0, 2*PI);
        c.fill();
      }
    }
  }, [1, 1]);
  const u = {
    high: { value: new T.Color() }, low: { value: new T.Color() },
    haze: { value: clouds }, day: { value: 1 }, time: { value: 0 },
    sun: { value: new T.Vector3() }
  };
  const sky = place(scene, new T.SphereGeometry(150, 36, 22), new T.ShaderMaterial({
    uniforms: u, side: T.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 ray;
      void main(){
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform vec3 high, low, sun;
      uniform sampler2D haze;
      uniform float day, time;
      void main(){
        vec3 d = normalize(ray);
        float r = length(d-sun);
        vec3 col = mix(low,high,smoothstep(.016,.39,d.y));
        vec2 p = vec2(atan(d.x,-d.z),d.y);
        vec2 q = p*215.;
        float star = fract(sin(dot(floor(q),vec2(57.7,113.1)))*3411.75);
        col += (1.-day)*step(.991,star)*(1.-smoothstep(.04,.25,length(fract(q)-.5)))
          * (.8+.3*sin(time*2.+q.x));
        vec4 cloud = texture2D(haze, p*vec2(.86,-1.6)+vec2(.31+time*.002,.86));
        vec3 edge = mix(vec3(.32,.38,.72),vec3(1.35,.74,.39),day);
        col = mix(col,mix(high,edge,cloud.r),cloud.a*.67);
        vec3 glow = mix(vec3(.41,.62,1.),vec3(1.,.49,.12),day);
        col += glow*(.44*exp(-r*12.)+1.4*exp(-r*48.));
        col += mix(vec3(2.,3.,4.),vec3(7.,4.,1.6),day)*(1.-smoothstep(.022,.024,r));
        gl_FragColor = vec4(col,1.);
      }`
  }), 0, 3, 24);
  sky.userData.noAO = true;
  return u;
}

function farm(scene) {
  const rand = makeRnd(110);
  const solid = new T.MeshLambertMaterial({ vertexColors: true });
  const glass = new T.MeshBasicMaterial();
  const wood = 0x633829, trim = 0x442231;
  function part(parent, geo, color, x, y, z) {
    const m = place(parent, color ? tint(geo, color) : geo, color ? solid : glass, x, y, z);
    m.castShadow = parent === scene && !!color;
    m.receiveShadow = !!color;
    return m;
  }
  const box = (x,y,z,w,h,d,c, parent = scene) =>
    part(parent, new T.BoxGeometry(w,h,d), c,x,y,z);
  const cylinder = (x,y,z,a,b,h,c) =>
    part(scene, new T.CylinderGeometry(a,b,h,32), c,x,y,z);

  const mx = .68;
  cylinder(mx,4.29,0,.87,1.13,3.12,0xc09576);
  // Individual staggered limestone courses following the taper.
  for (let i = 0; i < 20; i++) {
    const r = 1.1 - i*.012, count = 17 + i%3;
    for (let j = 0; j < count; j++) {
      const a = (j+.5*(i%2))*PI*2/count;
      if (cos(a) < -.42) continue;
      const c = [0xf2cf9e,0xe0ad81,0xf9dbb3,0xd49b74,0xebbf96][Math.floor(rand()*5)];
      box(mx+r*sin(a),3.02+i*.144,r*cos(a),2*PI*r/count-.009,
        .126+.015*rand(),.047+rand()*.035,c).rotation.y = a;
    }
  }
  cylinder(mx,5.82,0,1.02,1.01,.16,wood);
  cylinder(mx,6.36,0,.08,1.1,1,0x994032);
  cylinder(mx,6.97,0,.012,.072,.37,trim);
  for (let i=0; i<24; i++) {
    const a=i*PI/12;
    const rib = box(mx+.59*sin(a),6.37,.59*cos(a),.037,1.44,.04,0x702d2b);
    rib.rotation.set(-.795,a,0,'YXZ');
  }
  box(mx,3.48,1.14,.54,1.21,.11,trim);
  for(let i=0;i<6;i++) box(mx-.2+i*.08,3.49,1.207,.072,1.08,.032,wood);
  function windowAt(x,y,z,w,h) {
    box(x,y,z,w+.09,h+.09,.102,wood);
    box(x,y,z+.057,w,h,.022,null);
    box(x,y,z+.08,.027,h,.024,trim);
    box(x,y,z+.08,w,.026,.024,trim);
    box(x,y-h/2-.048,z+.04,w+.15,.06,.19,0xffd590);
  }
  windowAt(mx,4.74,1.029,.31,.45);
  const rotor = new T.Group();
  rotor.position.set(mx,5.76,1.32);
  rotor.rotation.y = -.13;
  scene.add(rotor);
  const spindle = part(rotor,new T.CylinderGeometry(.153,.19,.62,12),wood,0,0,-.13);
  spindle.rotation.x=PI/2;
  part(rotor,new T.IcosahedronGeometry(.116,1),0xcb8041,0,0,.18);
  for(let i=0;i<4;i++) {
    const arm = new T.Group();
    arm.rotation.z = i*PI/2;
    rotor.add(arm);
    box(0,1.435,0,.093,2.87,.09,trim,arm);
    for(let k=1;k<=3;k++) box(k*.173,1.855,0,.032,1.99,.042,wood,arm);
    for(let k=0;k<11;k++) box(.26,.88+k*.195,.034,.59,.035,.04,wood,arm);
    // Partially reefed flax sails leave the outer lattice open to the sky.
    for(let k=0;k<6;k++) box(.27,.98+k*.195,-.033,.498,.19,.025,
      k%2 ? 0xffe3b0 : 0xffd392,arm).rotation.x=.09;
  }
  mergeStatic(rotor);
  rotor.userData.dyn=true;

  box(-1.91,3.51,-.5,2.68,1.43,1.64,0xffd396);
  box(-2.72,4.56,-.65,.27,.96,.29,0xffcb99);
  box(-2.72,5.03,-.65,.37,.12,.39,wood);
  for(const side of [-1,1]) {
    box(-1.91,4.45,-.5+side*.48,2.99,.125,1.14,0xb44a2a).rotation.x=side*.5;
    for(let k=0;k<30;k++) {
      const tile = part(scene,new T.CylinderGeometry(.052,.059,1.14,7),
        [0xe47742,0xc35638,0xf18a51][Math.floor(rand()*3)],-3.36+.1*k,4.52,-.5+side*.48);
      tile.rotation.x= -side*(PI/2-.5);
    }
  }
  box(-1.92,3.52,.34,.44,1.15,.09,0x265154);
  for(const x of [-2.72,-1.13]) {
    windowAt(x,3.71,.34,.33,.47);
    for(const s of [-1,1]) box(x+s*.289,3.71,.39,.15,.57,.08,0x34655e);
  }
  for(const [x,z,h] of [[-3.65,-1,2.93],[-4.15,-.65,2.12],[-.78,-2,2.68],
    [2.21,-.45,2.63],[2.75,-1,3.57],[3.35,-.77,2.3],[4.35,.1,1.86],
    [-5,2,2],[5.6,3,3.2],[-6,6,3.4],[6.6,7,2.6]]) {
    const y=ground(x,z);
    box(x,y+.28,z,.12,.86,.12,wood);
    for(let j=0;j<13;j++){
      const f=j/13, w=h*(.107-.068*f);
      const tuft=part(scene,new T.IcosahedronGeometry(1,1),
        j%3===0 ? 0x425830 : 0x254636,x+w*(rand()-.5),y+h*(.27+.68*f),z+w*(rand()-.5));
      tuft.scale.set(w,h*(.21-.12*f),w);
    }
  }
  return {rotor,glass};
}

function fields(scene, quality) {
  const rnd = makeRnd(913);
  const floor = new T.PlaneGeometry(56,42,112,112).rotateX(-PI/2).translate(0,0,4);
  const pos = floor.attributes.position, colors = [];
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), z=pos.getZ(i);
    pos.setY(i,ground(x,z));
    const c=new T.Color(0xae894e).lerp(new T.Color(0x9a663c),smooth(1,17,z));
    c.multiplyScalar(.72+.24*rnd()+.17*sin(x*2+z)).toArray(colors,i*3);
  }
  floor.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  floor.computeVertexNormals();
  place(scene,floor,new T.MeshLambertMaterial({vertexColors:true}),0,0,0).receiveShadow=true;

  const wind = { value: new T.Vector2() };
  const blooms = new T.MeshLambertMaterial({vertexColors:true});
  blooms.onBeforeCompile = shader => {
    shader.uniforms.breeze=wind;
    shader.vertexShader='uniform vec2 breeze;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 base = instanceMatrix[3].xyz;
      float wave = sin(1.57*breeze.x+.98*base.x-1.73*base.z)+.35*sin(3.1*breeze.x+base.z);
      transformed.x += position.y*position.y*wave*breeze.y;
    `);
  };
  // One tapered stalk with a flared calyx and a lighter terminal bud.
  const points=[], shades=[], faces=[];
  for(const [y,r,v] of [[0,.006,.13],[.54,.008,.31],[.60,.031,.66],[.68,.018,.74],[.72,.031,.88],[.8,.018,.80],[.84,.027,1],[.91,.013,.95],[.94,.019,1.16],[1,0,1.45]]) {
    const n=points.length/3;
    for(let j=0;j<3;j++) {
      const a=j*2*PI/3;
      points.push(cos(a)*r,y,sin(a)*r);
      shades.push(v,v,v);
      if(n) {
        const k=n+j,l=n+(j+1)%3;
        faces.push(k-3,k,l-3);
        if(r) faces.push(l-3,k,l);
      }
    }
  }
  const spike = new T.BufferGeometry();
  spike.setAttribute('position',new T.Float32BufferAttribute(points,3));
  spike.setAttribute('color',new T.Float32BufferAttribute(shades,3));
  spike.setIndex(faces);
  spike.computeVertexNormals();
  const shrub = new T.InstancedMesh(new T.IcosahedronGeometry(1),new T.MeshLambertMaterial(),1800);
  const stalks = new T.InstancedMesh(spike,blooms,8000);
  const dummy = new T.Object3D(), color = new T.Color();
  shrub.count=stalks.count=0;
  shrub.receiveShadow=stalks.receiveShadow=true;
  stalks.userData.noAO=true;
  scene.add(shrub,stalks);
  let seed=0;
  for(let row=-9;row<=9;row++) {
    for(let i=0;i<100;i++) {
      const z=2+i*.206+.09*rnd();
      const x=(row+.5)*(.85+z*.014)+.45*sin(.36*z+.2)-.08+.06*rnd();
      if(Math.abs(x)>1.65+(24-z)*.33 || z<3.2+.8*sin(row)) continue;
      const height=.25+rnd()*.13;
      dummy.position.set(x,ground(x,z)+.075,z);
      dummy.scale.set(.345+.06*rnd(),height,.39);
      dummy.rotation.set(0,rnd()*PI,0);
      dummy.updateMatrix();
      shrub.setMatrixAt(shrub.count,dummy.matrix);
      shrub.setColorAt(shrub.count++,color.set(0x374a42).lerp(new T.Color(0x635575),rnd()));
      const count=z>17 ? 18 : z>11 ? 8 : 3;
      for(let j=0;j<count;j++) {
        const dx=(rnd()-.5)*.62, dz=(rnd()-.5)*.37;
        dummy.position.set(x+dx,ground(x+dx,z+dz)+.12,z+dz);
        dummy.scale.setScalar(.54+rnd()*.47);
        dummy.scale.y=height+.14+rnd()*.26-.85*dx*dx;
        dummy.rotation.set(dz,rnd()*PI,-dx*1.5,'ZXY');
        const hue=rnd();
        if(hash01(++seed)>quality.instances || stalks.count>=8000) continue;
        dummy.updateMatrix();
        stalks.setMatrixAt(stalks.count,dummy.matrix);
        stalks.setColorAt(stalks.count++,color.set(hue<.03 ? 0xffba62 :
          hue<.25 ? 0xe3a4ff : hue<.59 ? 0xb16aff : 0x7941c3));
      }
    }
  }
  return wind.value;
}

function butterflies(scene) {
  const wing = new T.IcosahedronGeometry(1);
  const swarm = new T.InstancedMesh(wing,new T.MeshLambertMaterial(),24);
  const obj=new T.Object3D();
  swarm.userData.dyn=swarm.userData.noAO=true;
  swarm.frustumCulled=false;
  scene.add(swarm);
  for(let i=0;i<24;i++) swarm.setColorAt(i,new T.Color(i%4<2 ? 0xffbd49 : 0xffedab));
  return (t,energy,pulse)=>{
    for(let i=0;i<6;i++){
      const z=19.8-i*1.76+.36*cos(t*.47+i);
      const x=(i%2?1:-1)*(24-z)*(.106+.048*sin(.68*t+i*7));
      const y=ground(x,z)+.86+(.12+energy*.13)*sin(1.87*t+3*i)+pulse*.43;
      for(let j=0;j<4;j++) {
        const s=j%2?1:-1, a=.81+.66*sin(t*(23+i)+i);
        const r=j<2?.072:.048;
        obj.position.set(x+s*r*cos(a),y+r*sin(a),z+(j<2?-.035:.056));
        obj.rotation.set(.31,s*.18,s*a,'YXZ');
        obj.scale.set(r*1.15,.009,r*.87);
        obj.updateMatrix();
        swarm.setMatrixAt(i*4+j,obj.matrix);
      }
    }
    swarm.instanceMatrix.needsUpdate=true;
  };
}

function create(ctx) {
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(46,ctx.size.aspect,.07,220);
  const sky=skyDome(scene);
  scene.fog=new T.FogExp2(0xf6b799,.013);
  const hemi=new T.HemisphereLight(0xffeee2,0xf3b4ac,2);
  const key=new T.DirectionalLight(0xffcc86,3);
  key.target.position.set(0,3,4);
  key.castShadow=true;
  const size=ctx.quality.shadowSize(1024);
  key.shadow.mapSize.set(size,size);
  Object.assign(key.shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:.5,far:62});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias=.025;
  key.shadow.autoUpdate=false;
  key.shadow.needsUpdate=true;
  scene.add(hemi,key,key.target);
  const ridges=[];
  for(let i=0;i<4;i++){
    const z=-12-13*i, shape=new T.PlaneGeometry(190,1,380,1);
    const p=shape.attributes.position;
    for(let j=0;j<p.count;j++){
      const x=p.getX(j);
      const h=.028+i*.018+.027*sin(x*.13+2*i)+.009*sin(x*.51+i)+.004*sin(x*1.69);
      p.setY(j,p.getY(j)>0 ? 3+(24-z)*h : -30);
    }
    const mat=new T.MeshBasicMaterial();
    ridges.push(mat);
    place(scene,shape,mat,0,0,z);
  }
  const {rotor,glass}=farm(scene);
  const wind=fields(scene,ctx.quality);
  const fly=butterflies(scene);
  mergeStatic(scene);
  const gold=new T.Color(0xffa16a), lilac=new T.Color(0x9564af);
  let lastAltitude=-1;
  function update(t,dt,env){
    const day=hourWindow(env.hour,6,19.5,2.7);
    const noon=hourWindow(env.hour,8.8,16.6,4.6);
    const altitude=.166+.114*noon+.054*(1-day);
    sky.sun.value.set(-.139,altitude,-1).normalize();
    sky.time.value=t;
    sky.day.value=day;
    lerpColor(sky.high.value,0x161443,0x728dd4,day).lerp(lilac,day*(1-noon)*.68);
    lerpColor(sky.low.value,0x8164a6,0xffdda1,day).lerp(gold,day*(1-noon)*.7);
    scene.fog.color.copy(sky.low.value);
    ridges.forEach((m,i)=>lerpColor(m.color,0x282449,0x895577,day).lerp(sky.low.value,i*.108));
    lerpColor(hemi.color,0x9ca7ff,0xffefe6,day);
    lerpColor(hemi.groundColor,0x7664bc,0xeaaa94,day);
    hemi.intensity=1.28+day*.91;
    lerpColor(key.color,0x96caff,0xffc276,day);
    key.intensity=2+day*2.2;
    if(Math.abs(altitude-lastAltitude)>.002){
      key.position.copy(key.target.position).addScaledVector(sky.sun.value,30);
      key.shadow.needsUpdate=true;
      lastAltitude=altitude;
    }
    glass.color.setRGB(3.2,1.28,.31).multiplyScalar(1.08-day);
    rotor.rotation.z=.61-t*.124;
    wind.set(t,.044+.05*env.energy+.127*env.pulse);
    fly(t,env.energy,env.pulse);
    camera.position.set(.053*sin(.23*t)+.18*env.drift,4.16+.024*sin(.32*t),24);
    camera.rotation.x=-.11;
    const fov=2*Math.atan(.4245*Math.max(1,.408/ctx.size.aspect))*180/PI;
    if(camera.fov!==fov) {
      camera.fov=fov;
      camera.updateProjectionMatrix();
    }
  }
  return {scene,camera,update};
}

export default { id: 'sunfields', create };
