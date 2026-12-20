import * as THREE from 'three';
import { Boxes, Puffs, hourWindow, lerpColor, makeRnd, place, tint, mergeStatic, GLSL_NOISE } from '../kit.js';

const { sin, cos, PI } = Math;
const tau = PI * 2;

// Parametric sheets with a per-vertex wash of colour.
function sheet(n, m, sample) {
  const p = [], c = [], ix = [], g = new THREE.BufferGeometry();
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const [x,y,z,col] = sample(i/n,j/m);
    p.push(x,y,z);
    c.push(col.r,col.g,col.b);
    const k = j*(n+1)+i;
    if (i*j) ix.push(k-n-2,k-n-1,k,k-n-2,k,k-1);
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

function create(ctx) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46,ctx.size.aspect,.045,90);
  const rng = makeRnd(7129);
  const C = x => new THREE.Color(x);
  const U = { clock:{value:0}, day:{value:1}, song:{value:0}, flash:{value:0} };
  const fill = new THREE.HemisphereLight(0xfff4dc,0x649899);
  const key = new THREE.DirectionalLight(0xffdb99);
  key.position.set(.047,.137,-.989);
  scene.add(fill,key);
  scene.fog = new THREE.Fog(0xffdeaa,12,34);
  ctx.post.bloom.strength = .18;

  const sky = place(scene,new THREE.SphereGeometry(60,32,16),new THREE.ShaderMaterial({
    side:THREE.BackSide, uniforms:U,
    vertexShader:`varying vec3 ray;
      void main(){ ray=position-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader:`uniform float day; varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        float h=smoothstep(.015,.27,d.y);
        vec3 sky=mix(mix(vec3(.12,.25,.39),vec3(.011,.023,.095),h),
                     mix(vec3(2.,1.24,.61),vec3(.31,.81,.9),h),day);
        float r=length(d.xy-vec2(.047,.137));
        sky+=mix(vec3(.72,1.,1.6),vec3(1.7,.88,.25),day)*
          (exp(-r*24.)+2.*(1.-smoothstep(.022,.024,r)));
        gl_FragColor=vec4(sky,1.);
      }`
  }),0,0,0);
  sky.userData.noAO=true;

  const matte = new THREE.MeshLambertMaterial();
  const painted = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  const lacquer = new THREE.MeshPhongMaterial({specular:0x774526,shininess:19,emissive:0x330803});
  const lamp = new THREE.MeshBasicMaterial();
  const timber = new Boxes(lacquer), blocks = new Boxes(matte);
  const globes = new Boxes(matte,new THREE.SphereGeometry(1,10,7));
  const crags = new Boxes(matte,new THREE.DodecahedronGeometry(1,0));
  const moss = new Boxes(matte,new THREE.IcosahedronGeometry(1,1));
  const windows = new Boxes(lamp);
  const staticGroup = new THREE.Group();
  scene.add(staticGroup);
  function branch(points,radius,col) {
    const path = new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    place(staticGroup,tint(new THREE.TubeGeometry(path,14,radius,6),col),painted,0,0,0);
  }

  // Twin curved girders, closely spaced planks, lacquered balusters and brass giboshi.
  const arch = x => 1.61-.36*x*x;
  for (let i=0;i<48;i++) {
    const x=(i-23.5)*.075, slope=Math.atan(-.72*x), w=.076/cos(slope);
    blocks.add(x,arch(x),0,w,.096,.95,0,i%2?0x922e19:0xb8431e,0,slope);
    for (const side of [-1,1]) {
      const z=side*.41;
      for (const [y,h,d,color] of [[-.13,.246,.119,0xe6340f],[.12,.061,.075,0xd6200b],
        [.39,.049,.06,0xfc4b14],[.555,.084,.102,0xff3610]]) {
        timber.add(x,arch(x)+y,z,w+.009,h,d,0,color,0,slope);
      }
      if (i%2===0) timber.add(x,arch(x)+.254,z,.025,.44,.038,0,0xe92e0c);
    }
  }
  for (const side of [-1,1]) for(let i=-4;i<=4;i++) {
    const x=i*.436,y=arch(x),z=side*.41;
    timber.add(x,y+.26,z,.081,.89,.091,0,0xe82a0a);
    blocks.add(x,y+.689,z,.096,.061,.106,0,0x30242a);
    globes.add(x,y+.76,z,.05,.06,.05,0,0xffbb4b);
    if(Math.abs(i)===3) {
      timber.add(x,.32,z,.145,.96,.15,0,0x98260e);
      blocks.add(x,.07,z,.22,.32,.22,0,0x484642);
    }
  }
  const flares=new Puffs(4,{color:0xffaa46});
  flares.mesh.renderOrder=2;
  scene.add(flares.mesh);
  const lanterns=[[-1.58,2.65,.84],[1.39,4.22,.76],[-.98,7.75,.54],[1.94,-3,.72]];
  lanterns.forEach(([x,z,s],i)=>{
    const stone = 0x817e70;
    crags.add(x,.04,z,.56*s,.32*s,.51*s,.4,0x474941);
    moss.add(x,.21*s,z,.46*s,.185*s,.44*s,.7,0x778e34);
    for(const [y,w,h,col] of [[.37,.48,.13,stone],[.62,.22,.47,stone],[.87,.49,.07,0x4c5047],
      [.95,.7,.1,stone],[1.4,.8,.085,0x3c413c]]) blocks.add(x,y*s,z,w*s,h*s,w*s,0,col);
    windows.add(x,1.176*s,z,.415*s,.36*s,.415*s,0,0xffffff);
    for(const a of [-1,1]) for(const b of [-1,1])
      blocks.add(x+a*.227*s,1.18*s,z+b*.227*s,.073*s,.38*s,.073*s,0,stone);
    blocks.add(x,1.18*s,z+.216*s,.026*s,.38*s,.028*s,0,0x473c30);
    const roof=new THREE.CylinderGeometry(.134*s,.62*s,.245*s,4).rotateY(PI/4);
    place(staticGroup,tint(roof,stone),painted,x,1.55*s,z);
    globes.add(x,1.758*s,z,.107*s,.15*s,.107*s,0,stone);
    for(let k=0;k<19;k++) {
      const dx=rng()-.5,dz=rng()-.5;
      moss.add(x+dx*.78*s,(1.69-.49*Math.max(Math.abs(dx),Math.abs(dz)))*s,z+dz*.78*s,
        .115*s,.063*s,.105*s,rng(),k%2?0x869839:0x647d32);
    }
    if(i<2 && ctx.quality.lights) {
      const glow=new THREE.PointLight(0xff9a36,1,2.7);
      glow.position.set(x,1.2*s,z+.32*s);
      scene.add(glow);
    }
  });

  // Receding banks and pruned pine crowns, with a gap of honey mist beyond the arch.
  for(const side of [-1,1]) {
    for(let i=0;i<76;i++) {
      const z=7-rng()*24,x=side*(1.48+Math.abs(z)*.084+rng()*1.6),r=.27+rng()*.68;
      crags.add(x,.12,z,r,r*.69,r*.85,rng()*4,0x465754,rng()*.3,.23);
      moss.add(x,.42*r+.14,z,r*.94,r*.38,r*.81,rng(),i%2?0x5e872c:0x96a33a);
    }
    for(let i=0;i<32;i++) {
      const z=-2-rng()*19,x=side*(1.85+rng()*7),h=1.7+rng()*4.8;
      branch([[x,0,z],[x-side*.28,h*.55,z],[x+side*.3,h,z]],.055+rng()*.14,0x43372a);
      for(let j=0;j<19;j++) {
        const a=rng()*tau,r=rng()*1.68;
        moss.add(x+r*cos(a),h-r*.6+rng()*.6,z+r*sin(a),.59+rng()*.67,.34+rng()*.39,.83,a,
          [0x174943,0x31653c,0x618439,0x8e9b38][j%4]);
      }
    }
  }

  // Pendant racemes and narrow folded willow blades share a moving branch.
  const vines = new THREE.Group();
  scene.add(vines);
  const florets = new Boxes(matte,new THREE.IcosahedronGeometry(1,0));
  const leaves = new Boxes(painted,sheet(2,5,(u,v)=>[
    (u-.5)*sin(v*PI),-v,.21*v*v+.08*Math.abs(u-.5),C(0xffffff).multiplyScalar(.6+v*.6)]));
  for(const side of [-1,1]) {
    branch([[side*1.54,1.16,8.8],[side*1.08,2.38,9],[side*.16,2.51,9.1]],.087,0x442e22);
    for(let i=0;i<43;i++) {
      const x=side*(.25+rng()*1.05),z=8.65+rng()*.84;
      const length=(.25+rng()*.66)*Math.min(1,Math.abs(x)**2+.13);
      const green=i%3===0, n=green?18:30;
      for(let j=0;j<n;j++) {
        const v=j/n,a=j*2.4+i,y=2.52-length*v,dx=x+.07*sin(i+v*2);
        if(green || j<4) {
          leaves.add(dx,y,z,.05,.15+rng()*.14,.12,a,j%2?0xa0b943:0x52833b,.17,cos(a)*.65);
        } else {
          const r=(1-v*.78)*(.05+rng()*.028);
          florets.add(dx+r*cos(a),y,z+r*sin(a),r*.85,r,r*.79,a,
            [0x9062c5,0xc289ed,0xffc6ff,0x7148aa,0xe6aafb][j%5],.42,.32);
        }
      }
    }
  }
  florets.build(vines,{shadows:false,keep:.65+.35*ctx.quality.instances});
  leaves.build(vines,{shadows:false});
  for(const batch of [blocks,timber,globes,moss,windows,crags]) batch.build(scene,{shadows:false});
  mergeStatic(staticGroup);

  // The transparent skin lets the fish occlude the pond bed. Project the
  // reflected view ray onto the bridge elevation, broken up by passing waves.
  const bed = new THREE.MeshBasicMaterial();
  place(scene,new THREE.PlaneGeometry(75,70),bed,0,-.9,0).rotation.x=-PI/2;
  const pond=place(scene,new THREE.PlaneGeometry(70,60,96,112),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:U,
    vertexShader:`uniform float clock; varying vec3 wp;
      void main(){
        wp=(modelMatrix*vec4(position,1.)).xyz;
        wp.y+=.004*sin(wp.x*7.+wp.z*9.+clock);
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
      }`,
    fragmentShader:`varying vec3 wp; uniform float clock,day,song,flash;
      ${GLSL_NOISE}
      float stripe(float d,float w){return 1.-smoothstep(w,w+.026,abs(d));}
      float shimmer(vec2 p,vec2 lightPos){
        vec2 q=(p-lightPos)*vec2(6.,1.7);
        return 1./(1.+dot(q,q));
      }
      void main(){
        vec2 p=wp.xz;
        float t=clock*.38;
        float a=vn(p*vec2(3.,9.)+vec2(t*.35,t));
        float b=vn(p*vec2(8.,22.)-vec2(t*.6,t));
        float wave=(a*.64+b*.36-.5)*(1.+song*.32+flash*.48);
        vec3 ray=wp-cameraPosition;
        vec2 q=wp.xy-ray.xy*wp.z/min(ray.z,-.02);
        q.y=-q.y;
        q+=vec2(wave*.35,wave*.7);
        float d=q.y-1.61+.36*q.x*q.x;
        float red=max(stripe(d+.09,.164),max(stripe(d-.55,.048),stripe(d-.36,.019)));
        red=max(red,stripe(mod(q.x+.218,.436)-.218,.025)*stripe(d-.28,.28));
        red*=1.-smoothstep(1.68,1.81,abs(q.x));
        float farBank=1.-smoothstep(3.,9.,p.y);
        float light=exp(-abs(q.x-.69)*2.4)*smoothstep(.39,.88,a*.6+b*.4);
        vec3 water=mix(vec3(.008,.055,.112),vec3(.011,.255,.234),day)*(.78+wave*.55);
        vec3 skyColor=mix(vec3(.16,.33,.56),vec3(1.1,.86,.46),day);
        water=mix(water,skyColor,farBank*(.16+.34*a)*(1.-smoothstep(.25,1.95,abs(q.x))));
        water=mix(water,vec3(.72,.066,.019)*(.42+.58*day),red*.81);
        vec2 s=p+vec2(wave*.29,wave);
        float lamp=shimmer(s,vec2(-.91,7.45))+shimmer(s,vec2(.84,8.10))+shimmer(s,vec2(-.67,9.75));
        water+=vec3(1.9,.66,.1)*lamp*(.18+1.4*b)*(1.-.65*day);
        water+=skyColor*(light*1.8+smoothstep(.79,.97,a*.45+b*.55)*.63);
        gl_FragColor=vec4(water,.30+.57*farBank+.09*b);
      }`
  }),0,0,0);
  pond.rotation.x=-PI/2;
  pond.userData.noAO=true;
  pond.renderOrder=1;

  const pads=new Boxes(painted,sheet(36,5,(u,v)=>{
    const a=.15+u*(tau-.3),r=v*(1+.04*sin(7*a));
    return [r*cos(a),r*r*(.07+.034*sin(5*a)),r*sin(a),
      C(u*36%3<.01?0x7fa751:0x52854e).multiplyScalar(.62+.38*v)];
  }));
  const petals=new Boxes(painted,sheet(6,9,(u,v)=>{
    const w=2*u-1;
    return [w*.34*sin(PI*v)**.76,v*v*.43+.12*w*w*sin(v*PI),v,
      C(0xffeadc).lerp(C(0xf62076),.12+v**3*.82+.06*w*w)];
  }));
  const hearts=new Boxes(matte,new THREE.SphereGeometry(1,9,5));
  const stems=new Boxes(matte,new THREE.CylinderGeometry(1,1,1,6));
  const flowers = new THREE.Group();
  scene.add(flowers);
  for(const [x,z,r] of [[-.39,11.83,.153],[.46,11.18,.156],[.33,11.61,.084],[-.63,10.28,.134],
    [.66,9.52,.125],[-.76,8.29,.17],[.82,6.6,.137],[-1,5.6,.144],[1.16,3,.17]]) {
    for(let i=0;i<7;i++) {
      const a=i*2.4,size=r*(.63+rng()*.63),d=i===0?0:r*(1.2+rng()*2.26);
      pads.add(x+d*sin(a),.012+rng()*.01,z+d*cos(a),size,size,size,a,0xffffff);
    }
    stems.add(x,r*.38,z,.008,r*.78,.008,0,0x668439);
    hearts.add(x,r*.87,z,r*.255,r*.173,r*.255,0,0xffb728);
    for(let j=0;j<24;j++) {
      const a=2.4*j,k=j/24,size=r*(1-.35*k);
      // XYZ Euler order tilts around world X, so tilt the sheet in a
      // separate local frame by composing the rotations below.
      petals.add(x+.08*r*sin(a),.72*r,z+.08*r*cos(a),size,size,size,a,0xffffff,-.04-k*.87);
    }
  }
  const bloom=petals.build(flowers,{shadows:false});
  const tmp=new THREE.Object3D();
  petals.items.forEach(([x,y,z,w,h,d,a,,tilt],i)=>{
    tmp.position.set(x,y,z);
    tmp.scale.set(w,h,d);
    tmp.rotation.set(tilt,a,0,'YXZ');
    tmp.updateMatrix();
    bloom.setMatrixAt(i,tmp.matrix);
  });
  bloom.computeBoundingSphere();
  for(const batch of [pads,hearts,stems]) batch.build(flowers,{shadows:false});

  // Kohaku carp. Each fish has its own islands of pigment, paired fins,
  // a forked caudal fin and a travelling lateral bend strongest at the tail.
  const scales=new THREE.MeshPhongMaterial({vertexColors:true,side:THREE.DoubleSide,
    specular:0xffdeb0,shininess:32,emissive:0x170906});
  scales.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,U);
    sh.vertexShader='uniform float clock,song;\n'+sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       float tail=clamp(.47-position.z,0.,1.2);
       transformed.x+=tail*tail*(.073+song*.034)*sin(clock*4.9+position.z*6.+modelMatrix[3].z);`);
  };
  const fish=Array.from({length:6},(_,i)=>{
    const carp=new THREE.Group();
    const ivory=C(0xfff2db), orange=C(i%2?0xff6410:0xff3805);
    const body=sheet(24,42,(u,v)=>{
      const a=tau*u,r=Math.sqrt(Math.max(0,sin(PI*v)))*(.65+.9*v)+.14*(1-v);
      const pattern=sin(v*19+i*3+.64*cos(a*3))+sin(a*2+v*8)*.55;
      const col=ivory.clone().lerp(orange,THREE.MathUtils.smoothstep(pattern,-.35,.08));
      return [.121*r*sin(a),.104*r*cos(a),-.33+v*.78,col.multiplyScalar(.7+.3*cos(a))];
    });
    place(carp,body,scales,0,0,0);
    for(const side of [-1,1]) {
      place(carp,tint(new THREE.SphereGeometry(.018,8,5),0x1a1213),scales,side*.086,.037,.343);
      for(const k of [0,1]) {
        place(carp,sheet(6,6,(u,v)=>[
          side*(.075+v*(k?.083:.152)),.006+sin(u*PI)*.017-.023*v,
          .22-k*.25-.126*v-u*.128*sin(v*2.26),ivory.clone().lerp(orange,.55*(1-v))
        ]),scales,0,0,0);
      }
    }
    place(carp,sheet(10,8,(u,v)=>[
      (u-.5)*(.035+v*.258),.025*sin(u*PI*3)*v,-.308-v*(.139+.24*Math.abs(u-.5)),
      ivory.clone().lerp(orange,1-v)
    ]),scales,0,0,0);
    place(carp,sheet(8,3,(u,v)=>[0,.053+(.038+.035*v)*sin(u*PI),.21-u*.41,ivory]),scales,0,0,0);
    mergeStatic(carp);
    carp.children.forEach(o=>o.userData.noAO=true);
    carp.scale.setScalar([.49,.41,.58,.46,.59,.63][i]);
    scene.add(carp);
    return carp;
  });

  const fall=new THREE.InstancedMesh(petals.geo,painted,ctx.quality.count(104));
  fall.frustumCulled=false;
  scene.add(fall);
  const motes=new Puffs(ctx.quality.count(54),{color:0xffdd77});
  motes.mesh.renderOrder=2;
  scene.add(motes.mesh);
  const dust=makeRnd(964);
  const paths=Array.from({length:fall.count},()=>[dust()*4-2,dust()*12,dust(),.018+dust()*.028]);
  function update(t,dt,env) {
    const day=hourWindow(env.hour,6,18.65,2.8),energy=env.energy,pulse=env.pulse;
    U.clock.value=t; U.day.value=day; U.song.value=energy; U.flash.value=pulse;
    camera.position.set(.035*sin(t*.16)+env.drift*.085,1.35+.012*sin(t*.24),14);
    camera.rotation.x=-.205;
    lerpColor(scene.fog.color,0x42618b,0xe8c3a4,day);
    lerpColor(fill.color,0xabbfff,0xfff1d9,day);
    fill.intensity=1.06+day*.94;
    lerpColor(key.color,0x92caff,0xffdf9a,day);
    key.intensity=1.28+day*1.62;
    lerpColor(bed.color,0x073341,0x0e6263,day);
    lamp.color.setRGB(3.9,1.44,.28).multiplyScalar(1.05-day*.68+pulse*.8);
    lanterns.forEach(([x,z,s],i)=>flares.set(i,x,s*1.18,z+.27*s,s*1.54,(.54-.38*day+.23*pulse)));
    vines.position.x=(.019+.014*energy)*sin(.8*t)+.038*pulse;
    flowers.position.y=.004*sin(1.7*t);
    fish.forEach((carp,i)=>{
      const a=t*(.28-i*.018)+i*2.72,rx=.254+i*.068,rz=.30+i*.08;
      carp.position.set(rx*sin(a),-.09-.012*cos(t+i),11.59-i*.6+rz*cos(a));
      carp.rotation.y=Math.atan2(rx*cos(a),-rz*sin(a))+.054*sin(4.9*t+i);
    });
    paths.forEach(([x,z,seed,r],i)=>{
      const f=(seed+t*(.052+.023*seed))%1;
      tmp.position.set(x+(.22+.08*energy)*sin(i+t*.8)+pulse*.14,Math.max(.012,3.4-4.8*f),z+.22*sin(i+t*.53));
      tmp.rotation.set(f>.7?0:sin(t*2+i),t*.66+i,0);
      tmp.scale.setScalar(r*Math.min(1,(1-f)*9));
      tmp.updateMatrix();
      fall.setMatrixAt(i,tmp.matrix);
      if(i<motes.mesh.geometry.instanceCount) motes.set(i,x+.18*sin(t+i),.43+seed*2+.18*cos(t*.8+i),z,
        .042+energy*.027,(.65+.35*cos(i+t*1.7))*(1.4-day+pulse));
    });
    fall.instanceMatrix.needsUpdate=true;
  }
  return {scene,camera,update};
}

export default { id: 'lotus', create };
