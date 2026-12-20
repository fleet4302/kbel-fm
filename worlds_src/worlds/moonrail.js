import * as T from 'three';
import { Boxes, Puffs, makeRnd, hash01, smooth, GLSL_NOISE } from '../kit.js';

const PI = Math.PI;
const { sin, cos } = Math;

function create(ctx) {
  const scene = new T.Scene(), backdrop = new T.Scene();
  const camera = new T.PerspectiveCamera(50, ctx.size.aspect, .15, 350);
  camera.position.z = 40;
  ctx.post.exposure = .89;
  Object.assign(ctx.post.bloom, { strength: .16, threshold: .89, radius: .52 });
  const dusk = { value: 0 }, clock = { value: 0 };
  const sky = new T.Mesh(new T.SphereGeometry(240, 40, 24), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { dusk, clock },
    vertexShader: `varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`,
    fragmentShader: GLSL_NOISE + `
      varying vec3 ray; uniform float dusk,clock;
      float terrain(vec2 p){
        return .5*vn(p)+.25*vn(p*2.3)+.16*vn(p*5.1)+.09*vn(p*14.);
      }
      void main(){
        vec3 d=normalize(ray);
        float h=smoothstep(.06,.49,d.y);
        vec3 horizon=mix(vec3(.16,.29,.55),vec3(.68,.335,.35),dusk);
        vec3 c=mix(horizon,vec3(.009,.015,.086),pow(h,.46));
        vec3 axis=normalize(vec3(.051,.294,-1.));
        vec3 right=normalize(cross(axis,vec3(0,1,0)));
        vec2 p=vec2(dot(d,right),dot(d,cross(right,axis)))/.074;
        float r=length(p)+step(dot(d,axis),0.)*10.;
        c+=vec3(.21,.23,.35)*exp(-max(0.,r-1.)*2.25);
        vec2 s=d.xy*98.;
        float k=h21(floor(s));
        float star=1.-smoothstep(.005,.095,length(fract(s)-.2-.6*vec2(h21(floor(s)+2.),h21(floor(s)+7.))));
        c+=star*step(.895,k)*smoothstep(.155,.36,d.y)*(.6+.18*sin(clock*1.3+430.*k));
        if(r<1.02){
          float z=sqrt(max(0.,1.-r*r));
          vec2 q=p*3.5+z*.48;
          float m=terrain(q+terrain(q*1.7));
          float maria=smoothstep(.43,.61,m);
          float grain=terrain(q*11.);
          vec3 moon=vec3(1.52,1.31,.87)*(.76+.24*z)*(1.06-.58*maria+.27*(grain-.5));
          c=mix(c,moon,1.-smoothstep(.991,1.009,r));
        }
        float w=vn(vec2(d.x*8.+clock*.013,d.y*110.))+vn(d.xy*vec2(15.,195.))*.38;
        c=mix(c,vec3(.55,.57,.8),smoothstep(.83,1.29,w)*.31*(1.-smoothstep(.24,.34,d.y)));
        gl_FragColor=vec4(c,1.);
      }`
  }));
  sky.renderOrder = -10;
  backdrop.add(sky);
  const fill = new T.HemisphereLight(0xc2ddff, 0x686997, 1.55);
  const moon = new T.DirectionalLight(0xb6e5ff, 2.5);
  moon.position.set(7, 26, -34);
  scene.add(fill, moon);
  backdrop.add(fill.clone(), moon.clone());
  backdrop.fog = new T.FogExp2(0x5475ad, .009);
  const solid = new T.MeshLambertMaterial({ flatShading: true });
  const basic = new T.MeshBasicMaterial();
  const batch = (parent, ...sets) => sets.map(b => b.build(parent, { shadows: false }));

  // Folded ridges descend into a common valley. Each crest has its own snow line.
  const rock = new T.MeshLambertMaterial({ flatShading: true, vertexColors: true });
  let trees = new Boxes(solid, new T.ConeGeometry(1,1,7));
  let trunks = new Boxes(solid);
  function spruce(x,y,z,h,near) {
    const dark = near ? 0x09192e : 0x112b48;
    trunks.add(x,y+h*.42,z,h*.033,h*.84,h*.033,0,0x101b31);
    const n = near ? 13 : 5;
    for(let j=0;j<n;j++) {
      const f=j/n, r=h*(.15-.108*f)*(1+.17*sin(j*33+x));
      trees.add(x,y+h*(.27+.7*f),z,r,h*(.34-.18*f),r,j*2,
        j%3===0 ? dark : near ? 0x102740 : 0x183556, .08*sin(j), .09*cos(j));
    }
  }
  for(let layer=0;layer<4;layer++){
    const rnd=makeRnd(172+layer);
    const depth=[91,57,32,15][layer], width=(40+depth)*1.04;
    const g=new T.PlaneGeometry(width*2,1,200,16);
    const a=g.attributes.position, colors=[];
    for(let i=0;i<a.count;i++){
      const x=a.getX(i), u=x/(40+depth), v=Math.floor(i/201)/16;
      const crest=[.186,.13,.04,-.07][layer]+Math.abs(u-.025)*.29+
        .036*cos(35*u+layer*4)+.018*sin(74*u+layer)+.008*sin(177*u)+rnd()*.009;
      const y=(40+depth)*(crest-v*.59)+v*rnd()*2;
      const z=-depth+v*10+sin(x*.9+v*4)*v*3;
      a.setXYZ(i,y < -18 ? x : x+v*sin(x+v),y,z);
      const c=new T.Color([0x486496,0x2e497b,0x1a3358,0x122445][layer]);
      if(layer<2 && y/(40+depth)>.197+rnd()*.046+layer*.008)
        c.set(0xacc4e1);
      c.multiplyScalar(.8+rnd()*.32);
      colors.push(c.r,c.g,c.b);
      if(layer>=2 && v===0 && hash01(i+layer)<.48+.52*ctx.quality.instances)
        spruce(x,y-.73,z+.08,1.3+rnd()*3,false);
    }
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.computeVertexNormals();
    backdrop.add(new T.Mesh(g,rock));
  }
  batch(backdrop,trees,trunks);
  trees = new Boxes(solid, new T.ConeGeometry(1,1,7));
  trunks = new Boxes(solid);
  // Village on a rocky spur beyond the central opening.
  const houses=new Boxes(solid), roofs=new Boxes(solid,new T.ConeGeometry(1,1,4));
  const lamps=new Boxes(new T.MeshBasicMaterial({color:new T.Color(4,1.52,.32)}));
  const crags=new Boxes(solid,new T.DodecahedronGeometry(1,0));
  const village=makeRnd(438);
  for(let i=0;i<27;i++){
    const x=-9+village()*14, z=-9+village()*5, y=-4.4-.24*x+village()*.9;
    const h=i===0?2.2:.55+village()*.6;
    crags.add(x,y-10,z,2,11,2,0,0x233755);
    houses.add(x,y+h/2,z,1,h,.78,0,0x485372);
    roofs.add(x,y+h+(i===0?.9:.3),z,.86,i===0?1.8:.63,.76,PI/4,0x192841);
    for(const dx of [-.22,.2]) lamps.add(x+dx,y+h-.28,z+.4,.13,.19,.05);
  }
  batch(backdrop,houses,roofs,lamps,crags);
  // River and broken moon path.
  const river=new T.Mesh(new T.PlaneGeometry(135,125),new T.ShaderMaterial({
    uniforms:{clock}, vertexShader:`varying vec3 wp;void main(){
      wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader:GLSL_NOISE+`varying vec3 wp;uniform float clock;
      void main(){
        vec2 p=wp.xz;
        float n=vn(p*vec2(1.7,11.)+vec2(.3,1.)*clock)+.46*vn(p*vec2(.9,4.)-clock*.6);
        float path=exp(-abs(p.x-2.5+sin(p.y*.44))*.68);
        vec3 c=vec3(.009,.028,.075)+vec3(.036,.089,.18)*n*n;
        c+=vec3(.72,.82,1.)*smoothstep(.86,1.34,n)*path;
        gl_FragColor=vec4(c,1.);
      }`
  }));
  river.rotation.x=-PI/2;
  river.position.set(0,-11,-25);
  backdrop.add(river);
  const banks=new Boxes(solid,new T.DodecahedronGeometry(1,0));
  const forest=makeRnd(121);
  for(let i=0;i<160;i++){
    const side=i%2?1:-1, z=forest()*28-5;
    const x=side*(5.8+forest()*8-.09*z);
    const y=-10+Math.abs(x)*.38+forest()*2;
    banks.add(x,y-4,z,2.1,4.6,2.4,forest()*6,0x172741);
    if(hash01(i)<ctx.quality.instances) spruce(x,y,z,3+forest()*6,true);
  }
  for(const s of [-1,1]) spruce(s*5.15,-8,14,s===1?11:10,true);
  batch(scene,banks,trees,trunks);

  // Continuous spandrels with individual projecting radial voussoirs.
  const rail=new T.Group();
  rail.rotation.y=-.115;
  scene.add(rail);
  const stone=new Boxes(solid), trim=new Boxes(solid);
  const span=6.6, radius=2.72, spring=2.32, deck=6.25;
  const profile=new T.Shape();
  profile.moveTo(-span/2,spring);
  profile.lineTo(-radius,spring);
  profile.absarc(0,spring,radius,PI,0,true);
  profile.lineTo(span/2,spring);
  profile.lineTo(span/2,6);
  profile.lineTo(-span/2,6);
  profile.closePath();
  const arches=new Boxes(new T.MeshLambertMaterial({color:0x455477}),
    new T.ExtrudeGeometry(profile,{depth:1.38,bevelEnabled:false,curveSegments:20}));
  for(let i=-7;i<=7;i++){
    const x=i*span, pier=x-span/2;
    arches.add(x,0,-.69,1,1,1);
    stone.add(pier,-5,0,1.16,14.65,1.38,0,0x394867);
    stone.add(pier,spring,0,1.46,.26,1.66,0,0x647596);
    stone.add(pier,-8,0,1.5,6.8,1.76,0,0x293956);
    for(let j=0;j<23;j++){
      const f=PI*(j+.5)/23;
      trim.add(x+2.865*cos(f),spring+2.865*sin(f),.72,.382,j===11?.53:.34,.17,0,
        j%3===1?0x7386a1:0x596e90,0,f-PI/2);
    }
    for(let j=0;j<27;j++) trim.add(pier,2-j*.38,.711,1.15,.36,.08,0,
      j%4===0?0x465778:0x3d4b6c);
    for(let j=0;j<12;j++) trim.add(x-3.025+j*.55,5.98,0,.54,.17,1.63,0,0x677da1);
  }
  stone.add(0,6.115,0,96,.13,1.42,0,0x17263c);
  for(const z of [-.39,.39]) stone.add(0,6.215,z,96,.07,.09,0,0x96aacc);
  batch(rail,arches,stone,trim);

  const bodyMat=new T.MeshPhongMaterial({specular:0x94bcff,shininess:24});
  const glass=new T.MeshBasicMaterial({color:new T.Color(3.7,1.55,.36)});
  const brass=0xedaf58, enamel=0x1454a0, navy=0x102446;
  const trains=[];
  const steam=new Puffs(6*48,{color:0xb5ceec});
  const halo=new Puffs(6,{color:new T.Color(3,1.47,.47)});
  halo.mesh.material.blending=T.AdditiveBlending;
  rail.add(steam.mesh,halo.mesh);
  // Engine origin at the smokebox door, positive X points down the line.
  for(let j=0;j<6;j++){
    const train=new T.Group();
    rail.add(train);
    trains.push(train);
    const box=new Boxes(bodyMat), lit=new Boxes(glass);
    const drum=new Boxes(bodyMat,new T.CylinderGeometry(1,1,1,20));
    const bulbs=new Boxes(basic,new T.SphereGeometry(1,12,8));
    box.add(-2,.44,0,4.35,.25,1,0,navy);
    box.add(-2,.59,0,4.22,.072,1.07,0,brass);
    drum.add(-1.5,1.02,0,.468,3,.468,0,enamel,0,PI/2);
    for(const x of [-2.73,-2.12,-1.49,-.83,-.06])
      drum.add(x,1.02,0,.488,.055,.488,0,brass,0,PI/2);
    drum.add(-.42,1.69,0,.164,.64,.164,0,navy);
    drum.add(-.42,2,0,.234,.135,.234,0,brass);
    for(const x of [-1.36,-2.27]) {
      drum.add(x,1.5,0,.21,.25,.21,0,enamel);
      bulbs.add(x,1.62,0,.21,.135,.21,0,brass);
    }
    box.add(-3.45,1.12,0,1.19,1.22,1.02,0,enamel);
    box.add(-3.45,1.78,0,1.49,.16,1.22,0,navy);
    for(const x of [-3.71,-3.23]) lit.add(x,1.34,.52,.365,.47,.045);
    bulbs.add(.064,1.2,.18,.18,.18,.18,0,new T.Color(7,4,1.52));
    for(let i=0;i<3;i++){
      const x=-6.02-i*3.82;
      box.add(x,.94,0,3.63,1.14,1.03,0,enamel);
      box.add(x,1.53,0,3.72,.2,1.14,0,navy);
      box.add(x,.785,.521,3.6,.062,.044,0,brass);
      box.add(x,.43,0,3.85,.12,.96,0,navy);
      for(let k=0;k<8;k++){
        const wx=x-1.47+k*.42;
        lit.add(wx,1.159,.522,.298,.408,.04,0,k%3===0?0xe9b67a:0xffedc4);
        box.add(wx,1.31,.548,.316,.025,.025,0,navy);
      }
      for(const dx of [-1.44,-1,1,1.44]) drum.add(x+dx,.225,0,.224,.91,.224,0,navy,PI/2);
    }
    for(const x of [-3.52,-2.72,-1.92,-1.12,-.41]){
      const r=x<-.6?.393:.264;
      drum.add(x,r,.02,r,.978,r,0,navy,PI/2);
      drum.add(x,r,.528,r*.83,.052,r*.83,0,0x7d99ad,PI/2);
      drum.add(x,r,.563,r*.68,.044,r*.68,0,navy,PI/2);
      drum.add(x,r,.599,.085,.046,.085,0,brass,PI/2);
    }
    batch(train,box,drum,bulbs,lit)[3].userData.noAO=true;
    const rod=new T.Mesh(new T.BoxGeometry(2.57,.075,.08),new T.MeshBasicMaterial({color:0xcca974}));
    train.add(rod);
    train.userData.rod=rod;
  }
  const mist=new Puffs(25,{color:0x779bd0,aspect:.119});
  scene.add(mist.mesh);
  const beam=ctx.quality.lights ? new T.PointLight(0xffb758,4,4.8) : null;
  if(beam) rail.add(beam);
  const night=new T.Color(0x5274ab), twilight=new T.Color(0x8d89b0);
  function update(t,dt,env){
    const day=smooth(-.28,.58,-cos(env.hour*PI/12));
    dusk.value=day;
    clock.value=t;
    backdrop.fog.color.copy(night).lerp(twilight,day*.78);
    fill.intensity=1.7+.43*day;
    camera.position.x=env.drift*.47+.16*sin(t*.121);
    camera.position.y=.095*sin(t*.165);
    camera.fov=ctx.size.aspect<.435 ? 2*Math.atan(.201/ctx.size.aspect)*180/PI : 50;
    camera.updateProjectionMatrix();
    const power=1+.14*env.energy+.39*env.pulse;
    glass.color.setRGB(2.2*power,.88*power,.215*power);
    const cycle=((t+9.15)%12)*1.65-9.9;
    const crank=t*1.65/.393;
    for(let j=0;j<6;j++){
      const x=cycle+(j-2)*19.8;
      const train=trains[j];
      train.position.set(x,deck,0);
      train.userData.rod.position.set(-2.32+.179*cos(crank),.393-.179*sin(crank),.63);
      halo.set(j,x+.18,deck+1.2,.43,1.33+env.pulse*.94,.56);
      for(let i=0;i<48;i++){
        const f=(t*.25+i/48)%1, w=hash01(i)*2-1;
        const size=.36+f*2.31;
        steam.set(j*48+i,x-.42-6.95*f+w*f*.77,
          deck+2.03+2.6*Math.sqrt(f)+f*(w*.74+.19*sin(t*1.7+i)+env.energy*.37),
          .12+.42*f*sin(i),size*(1+w*.29),.47*(1-f)*smooth(0,.024,f));
      }
    }
    if(beam){
      beam.position.set(cycle+.54,deck+1.17,.44);
      beam.intensity=4*power*(1-smooth(8,9.9,Math.abs(cycle)));
    }
    for(let i=0;i<25;i++)
      mist.set(i,17*sin(i*42+t*.032),-7+hash01(i)*11,-3-hash01(i+43)*9,
        12+hash01(i+6)*14,.18);
  }
  return { scene, backdrop, camera, update };
}

export default { id: 'moonrail', create };
