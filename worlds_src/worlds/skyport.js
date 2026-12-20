import * as T from 'three';
import { GLSL_NOISE, makeRnd, hourWindow, lerpColor } from '../kit.js';

function create(ctx) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(46, ctx.size.aspect, .1, 240);
  const V = (x,y,z) => new T.Vector3(x,y,z);
  const {sin, cos, PI} = Math, tau = 2*PI;
  const rnd = makeRnd(871);
  const skyTop = new T.Color(), horizon = new T.Color(), disc = new T.Color();
  scene.fog = new T.Fog(horizon, 25, 95);
  const sky = new T.Mesh(new T.SphereGeometry(190,32,20), new T.ShaderMaterial({
    side:T.BackSide, depthWrite:false,
    uniforms:{topTint:{value:skyTop}, rim:{value:horizon}, sun:{value:disc}, night:{value:0}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform vec3 topTint, rim, sun;
      uniform float night;
      void main(){
        vec3 d=normalize(ray);
        float r=length(d-normalize(vec3(-.119,.052,-1.)));
        vec3 sky=mix(rim,topTint,smoothstep(-.07,.135,d.y));
        sky+=sun*(.12*exp(-10.*r)+.24*exp(-55.*r)+1.-smoothstep(.019,.0205,r));
        vec2 p=d.xy*145.;
        vec2 cell=floor(p);
        float h=fract(sin(dot(cell,vec2(41.31,17.71)))*4375.32);
        sky+=night*step(.927,h)*smoothstep(-.015,.09,d.y)*
          (1.-smoothstep(.015,.16,length(fract(p)-vec2(h*.65,fract(h*73.))))) * .85;
        gl_FragColor=vec4(sky,1.);
      }`
  }));
  sky.userData.noAO = true;
  scene.add(sky);
  const fill = new T.HemisphereLight(0xffffff,0xffcea1,1.55);
  const key = new T.DirectionalLight(0xffe4b8,3);
  key.position.set(-4,5,-6);
  const beacon = new T.PointLight(0xff9038,1,3);
  beacon.position.set(-2.46,4.18,.82);
  scene.add(fill,key,beacon);
  ctx.post.bloom.strength = .29;

  // Collect transforms in local space so articulated parts keep their own pivots.
  const paint = new T.MeshStandardMaterial({roughness:.72});
  const metal = new T.MeshStandardMaterial({roughness:.32, metalness:.38});
  const lamp = new T.MeshBasicMaterial();
  const cube = new T.BoxGeometry(), ball = new T.SphereGeometry(1,12,8);
  const pole = new T.CylinderGeometry(1,1,1,10);
  const taper = new T.CylinderGeometry(.12,1,1,16);
  const rock = new T.DodecahedronGeometry(1);
  const batches = new Map(), temp = new T.Object3D(), up = V(0,1,0);
  const gold=0xffb548, teal=0x146068, red=0xd64a29, ivory=0xffe6ae,
    oak=0x87452a, dark=0x362439, copper=0xce6333;
  function group(parent,x,y,z) {
    const g = new T.Group();
    parent.add(g);
    g.position.set(x,y,z);
    return g;
  }
  function part(parent,geo,color,x,y,z,w,h,d,mat=paint,rx=0,ry=0,rz=0) {
    const id = parent.id+'_'+geo.id+'_'+mat.id;
    if (!batches.has(id)) batches.set(id,{parent,geo,mat,items:[]});
    temp.position.set(x,y,z);
    temp.rotation.set(rx,ry,rz);
    temp.scale.set(w,h,d);
    temp.updateMatrix();
    batches.get(id).items.push([temp.matrix.clone(),color]);
  }
  function cable(g,a,b,r,c=dark,m=paint) {
    const dir=b.clone().sub(a), p=a.clone().lerp(b,.5);
    const rot=new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(up,dir.normalize()));
    part(g,pole,c,p.x,p.y,p.z,r,a.distanceTo(b),r,m,rot.x,rot.y,rot.z);
  }
  function bulb(g,x,y,z,r) {
    part(g,ball,0xffffff,x,y,z,r,r,r,lamp);
  }

  // A stitched envelope with shallow flutes, woven bands and brass end collars.
  const ship=group(scene,1,5.4,-2);
  const verts=[], colors=[], faces=[];
  const profile = u => 1.08*sin(PI*u)*(1+.15*cos(PI*u));
  const station = u => -2.85*cos(PI*u);
  const cloth=new T.Color();
  for(let i=0;i<48;i++) {
    const stripe = Math.min(i,47-i);
    const dye = stripe<5 ? teal : stripe===5 || stripe===11 || stripe===19 ? gold :
      stripe<11 || (stripe>=14 && stripe<19) ? red : ivory;
    for(let j=0;j<=96;j++) {
      const a=tau*j/96;
      const flute = sin(16*a/2)**2;
      for(const u of [i/48,(i+1)/48]) {
        const r=profile(u)*(.981+.019*flute);
        verts.push(station(u),r*cos(a),r*sin(a));
        cloth.set(dye).multiplyScalar((.77+.23*flute)*(.82+.18*cos(a)));
        colors.push(cloth.r,cloth.g,cloth.b);
      }
      if(j<96) {
        const k=verts.length/3-2;
        faces.push(k,k+2,k+1,k+1,k+2,k+3);
      }
    }
  }
  const silk=new T.BufferGeometry();
  silk.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  silk.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  silk.setIndex(faces);
  silk.computeVertexNormals();
  ship.add(new T.Mesh(silk,new T.MeshStandardMaterial({vertexColors:true,roughness:.86})));
  // Raised keel, cabin and observation windows.
  part(ship,ball,teal,-.12,-1.46,0,1.28,.32,.42);
  part(ship,cube,oak,-.12,-1.25,0,1.84,.4,.63);
  part(ship,ball,gold,-.12,-1.08,0,1.32,.085,.48,metal);
  for(const s of [-1,1]) {
    for(let j=-3;j<=3;j++){
      const x=j*.25-.12;
      part(ship,cube,0xffffff,x,-1.245,.321*s,.185,.21,.025,lamp);
    }
    cable(ship,V(-1.14,-1.42,.31*s),V(.9,-1.42,.31*s),.042,gold,metal);
    for(const u of [.235,.335,.61,.72]) {
      const x=station(u), r=profile(u);
      const anchor=V(x*.49,-1.14,.36*s);
      cable(ship,anchor,V(x,-.32*r,.95*r*s),.017);
      cable(ship,anchor,V(x*.74,-.48*r,.89*r*s),.012);
    }
  }
  part(ship,ball,gold,-2.81,0,0,.16,.28,.28,metal);
  bulb(ship,-2.97,0,0,.07);
  const fins=[], screws=[];
  for(const s of [-1,1]) {
    const fin=group(ship,2.28,s*.42,0);
    fins.push(fin);
    part(fin,ball,red,.32,.39*s,0,.39,.77,.096,paint,0,0,-s*.59);
    part(fin,ball,gold,.35,.43*s,0,.064,.74,.103,metal,0,0,-s*.59);
    part(ship,ball,teal,2.57,0,.68*s,.56,.095,.71,paint,0,-s*.5);
    cable(ship,V(.46,-1.4,.28*s),V(.71,-1.24,.84*s),.052,gold,metal);
    part(ship,ball,red,.75,-1.24,.84*s,.41,.17,.17);
    const rotor=group(ship,1.16,-1.24,.84*s);
    screws.push(rotor);
    part(rotor,ball,gold,0,0,0,.135,.11,.11,metal);
    for(let j=0;j<3;j++) {
      const a=j*tau/3;
      part(rotor,ball,gold,0,.295*cos(a),.295*sin(a),.05,.29,.087,metal,a,.48);
    }
  }

  // Weathered basalt pedestals, hanging roots and wind-shaped evergreens.
  function island(parent,x,y,z,size,seed) {
    const random=makeRnd(seed);
    const g=group(parent,x,y,z);
    g.scale.setScalar(size);
    part(g,rock,0x584654,0,-1.32,0,2.24,2.47,1.87);
    part(g,ball,0x71943e,0,-.21,0,2.43,.46,1.99);
    for(let i=0;i<27;i++){
      const a=tau*i/27, X=1.82*cos(a), Z=1.48*sin(a), h=.5+random()*1.25;
      part(g,rock,[0x674754,0x934f40,0x493e51][i%3],X,-h,Z,.63,h,.53,paint,0,a,.15*cos(a));
      part(g,rock,i%2?0x518348:0x9db845,X,-.13,Z,.61,.24+random()*.21,.52);
      if(i%3===0) {
        for(let j=0;j<7;j++) part(g,rock,0x32765a,X*1.23,-.23-j*.17,Z*1.24,.19-j*.02,.2,.16);
      }
      if(X<-.9 || Z<-.89) {
        const height=.5+random()*1.15;
        for(let j=0;j<3;j++) part(g,taper,[0x114343,0x166053,0x328064][j],X,
          .25+height*(.24+j*.22),Z,.34-j*.057,height*.67,.34-j*.057);
      }
    }
    return g;
  }
  const port=island(scene,-2.69,1.82,0,1,141);
  for(const [x,y,z,s] of [[5.8,-2,-13,.79],[-10,2,-42,2],[3,3,-58,1.45],[16,5,-69,2.5],[-17,0,-29,2.4]]) {
    island(scene,x,y,z,s,240+x);
  }
  // Round signal tower with wraparound gallery and overlapping copper courses.
  const tower=group(port,.12,.15,.22);
  part(tower,pole,ivory,0,.86,0,.75,1.74,.75);
  for(const y of [.14,1.34,1.68,2.32]) part(tower,pole,teal,0,y,0,.84,.135,.84);
  part(tower,pole,0xffffff,0,2,0,.663,.59,.663,lamp);
  for(let i=0;i<16;i++) {
    const a=tau*i/16, x=sin(a), z=cos(a);
    part(tower,pole,oak,.69*x,2,.69*z,.047,.67,.047);
    part(tower,pole,dark,.99*x,1.59,.99*z,.022,.39,.022);
    cable(tower,V(.99*x,1.78,.99*z),V(.99*sin(a+tau/16),1.78,.99*cos(a+tau/16)),.021,gold,metal);
    if(i%2===0){
      part(tower,cube,oak,.735*x,.81,.735*z,.36,.67,.1,paint,0,a);
      part(tower,cube,0xffffff,.79*x,.83,.79*z,.246,.48,.035,lamp,0,a);
      part(tower,cube,teal,.79*x,1.14,.79*z,.46,.09,.32,paint,.22,a);
    }
  }
  part(tower,pole,oak,0,1.39,0,1.06,.09,1.06);
  for(let i=0;i<4;i++) {
    const r=1.1-i*.22;
    part(tower,taper,i%2?0xb34c29:copper,0,2.66+i*.185,0,r,.64,r,metal);
  }
  cable(tower,V(0,3.22,0),V(0,3.99,0),.035,gold,metal);
  bulb(tower,0,4,0,.075);
  const sock=group(tower,0,3.82,0);
  for(let i=0;i<6;i++) {
    const r=.14-i*.014;
    part(sock,pole,i%2?ivory:red,.09+.17*i,0,0,r,.18,r,paint,0,0,PI/2);
  }

  // Suspension bridge running out from the grass to a pair of mooring posts.
  const plank = (i,s) => V(1.08+i*.247,.23-.29*sin(PI*i/18)+.19*i/18,.42-i*.046+s*.42);
  for(let i=0;i<=18;i++) {
    const p=plank(i,0);
    part(port,cube,i%2?oak:0xb96f37,p.x,p.y,p.z,.233,.116,1.06,paint,0,.18);
    for(const s of [-1,1]) {
      const a=plank(i,s), b=plank(i+1,s);
      if(i%3===0) {
        part(port,pole,oak,a.x,a.y+.24,a.z,.065,.98,.065);
        part(port,pole,gold,a.x,a.y+.66,a.z,.079,.08,.079,metal);
        if(i%6===0) bulb(port,a.x,a.y+.78,a.z,.081);
      }
      if(i<18) for(const dy of [-.09,.59]) {
        const lift=V(0,dy,0);
        cable(port,a.clone().add(lift),b.clone().add(lift),.029,dy<0?dark:ivory);
      }
    }
  }
  for(const s of [-1,1]) {
    const tip=plank(18,s);
    cable(port,V(1,-1.42,.42+s*.42),tip.clone().add(V(0,-.12,0)),.043,dark);
  }

  // Opaque billows overlap like banks of cumulus. Lower banks fall into blue shade.
  const cloudMat=new T.MeshLambertMaterial();
  cloudMat.onBeforeCompile = shader => {
    shader.vertexShader='varying vec3 cloudPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n cloudPos=position;');
    shader.fragmentShader='varying vec3 cloudPos;\n'+GLSL_NOISE+'\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 p = cloudPos.xy*3.6+cloudPos.z;
        float n = vn(p)+.4*vn(p*2.8)+.18*vn(p*6.4);
        outgoingLight *= .76+.34*n;
        outgoingLight += diffuseColor.rgb*(.2+.35*n)*smoothstep(.18,1.,cloudPos.y);
        #include <opaque_fragment>
    `);
  };
  part(scene,cube,0x626584,0,-8.5,-28,160,2,100,cloudMat);
  const banks=[];
  const cloudRnd=makeRnd(749);
  for(let k=0;k<5;k++) {
    const layer=group(scene,0,0,0);
    banks.push(layer);
    const z=[-58,-32,-14,-2,8][k], radius=[5.6,4.2,3.25,2.3,1.85][k];
    const n=ctx.quality.count(108)+52;
    for(let i=0;i<n;i++) {
      const x=(cloudRnd()-.5)*radius*14;
      const r=radius*(.38+.63*cloudRnd());
      const y=-6.2+k*.2+radius*(.25*cos(x*.7)+cloudRnd()*.39);
      part(layer,ball,[0xfff0e6,0xffe6db,0xe4d6e1,0xa5a5c1,0x727e9d][k],
        x,y,z+radius*(cloudRnd()-.5)*1.7,r*1.15,r*.82,r,cloudMat);
    }
  }
  for(const {parent,geo,mat,items} of batches.values()) {
    const mesh=new T.InstancedMesh(geo,mat,items.length);
    items.forEach(([matrix,c],i)=>{
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,new T.Color(c));
    });
    if(mat===lamp || mat===cloudMat) mesh.userData.noAO=true;
    parent.add(mesh);
  }
  batches.clear();

  function update(t,dt,env) {
    const day=hourWindow(env.hour,6,18.6,2.8);
    const noon=hourWindow(env.hour,7.6,17,3.2);
    const flare=env.pulse, energy=env.energy;
    lerpColor(skyTop,0x16205a,0x3876a0,day).lerp(tempColor.set(0x24bcd1),noon);
    lerpColor(horizon,0x715883,0xff966a,day).lerp(tempColor.set(0xffddbc),noon);
    scene.fog.color.copy(horizon);
    lerpColor(disc,0xb9ecff,0xffc26d,day).multiplyScalar(1.7+day);
    sky.material.uniforms.night.value=1-day;
    lerpColor(fill.color,0x93baff,0xd3f5ff,day);
    lerpColor(fill.groundColor,0x856fa9,0xffbf9d,day);
    fill.intensity=1.47+day*.67;
    lerpColor(cloudMat.color,0x9c8fd1,0xffd4ca,day).lerp(tempColor.set(0xfffaf2),noon);
    lerpColor(key.color,0x9cbaff,0xffac66,day).lerp(tempColor.set(0xffedcb),noon);
    key.intensity=1.45+1.92*day;
    beacon.intensity=(1.7-day*1.25)*(1+flare*2+.12*energy*sin(t*4));
    lamp.color.setRGB(2.55,1.02,.23).multiplyScalar(.96-.45*day+.16*energy+flare*1.9);
    const distance=24.5*Math.max(1,.439/camera.aspect);
    camera.position.set(.42*sin(.114*t)+env.drift*.45,6+.14*sin(.21*t),distance);
    camera.lookAt(0,0,0);
    sky.position.copy(camera.position);
    ship.position.set(.94+.19*sin(.18*t),5.38+.14*sin(.62*t)+.06*energy*sin(t),-2+.31*cos(.22*t));
    ship.rotation.set(.055*sin(.51*t),-.35+.07*sin(.23*t),.085+.026*cos(.41*t));
    sock.rotation.z=-.17+.1*sin(2.6*t)+.075*energy;
    sock.rotation.y=.17*sin(1.42*t);
    fins.forEach((fin,i)=>{fin.rotation.y=.19*sin(1.34*t+i)+flare*.28;});
    screws.forEach((rotor,i)=>{rotor.rotation.x=(i?1:-1)*(t*3.4+.45*energy*sin(t*2));});
    banks.forEach((bank,i)=>{
      bank.position.x=(5-i)*.88*sin(t*(.019+i*.014)+i);
      bank.position.y=.22*cos(.16*t+i);
    });
  }
  const tempColor=new T.Color();
  return {scene,camera,update};
}

export default { id:'skyport', create };
