import * as THREE from 'three';
import { makeRnd, hash01, hourWindow, GLSL_NOISE } from '../kit.js';

function create(ctx) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, ctx.size.aspect, 0.08, 80);
  camera.position.set(0, 2.1, 12);
  scene.background = new THREE.Color(0x111931);
  ctx.post.bloom.strength = 0.32;
  const time = { value: 0 }, day = { value: 0 }, glow = { value: 1 }, pulse = { value: 0 };
  const tau = Math.PI * 2;
  const dummy = new THREE.Object3D();
  const keep = i => hash01(i) < ctx.quality.instances;

  // World-space shading keeps the mineral seams continuous across fractured blocks.
  const common = `
    uniform float T, D, G, P;
    varying vec3 w, local;
    varying vec2 st;
    ${GLSL_NOISE}
  `;
  function material(body, options = {}, motion = '') {
    return new THREE.ShaderMaterial({
      uniforms: { T: time, D: day, G: glow, P: pulse },
      vertexShader: common + `
        void main(){
          st=uv;
          local=position;
          vec4 v=vec4(position,1.);
          #ifdef USE_INSTANCING
            v=instanceMatrix*v;
          #endif
          w=(modelMatrix*v).xyz;
          ${motion}
          gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        }`,
      fragmentShader: common + `
        void main(){
          vec3 V=normalize(cameraPosition-w);
          vec3 N=normalize(cross(dFdx(w),dFdy(w)));
          vec3 L=normalize(vec3(1.65,6.7,-4.)-w+vec3(.001));
          ${body}
        }`,
      ...options,
    });
  }
  function add(mesh) {
    if (mesh.material.transparent) mesh.userData.noAO = true;
    scene.add(mesh);
    return mesh;
  }
  function batch(geometry, mat, transforms) {
    const mesh = new THREE.InstancedMesh(geometry, mat, transforms.length);
    transforms.forEach(([x,y,z,a,b,c,rx=0,ry=0,rz=0], i) => {
      dummy.position.set(x,y,z);
      dummy.scale.set(a,b,c);
      dummy.rotation.set(rx,ry,rz,'ZXY');
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    return add(mesh);
  }
  const rock = material(`
    vec2 q=vec2(w.x+.69*w.z,w.y*2.8+.43*w.x-.35*w.z);
    float grain=.56*vn(q*3.)+.28*vn(q*11.)+.16*vn(q*48.);
    float vein=1.-smoothstep(.015,.065,abs(fract(q.y*.7+.42*grain)-.5));
    float key=max(0.,dot(N,L));
    float rim=pow(1.-clamp(dot(V,N),0.,1.),3.);
    float sky=1./(1.+.16*dot(w-vec3(1.65,6.7,-4.),w-vec3(1.65,6.7,-4.)));
    vec3 c=vec3(.009,.012,.026)*(.8+.55*N.y)
          +vec3(.12,.22,.33)*(key+.35*rim)*(.16+sky)*(D+.52);
    vec3 r=w-vec3(-.49,3.86,.18);
    c+=vec3(.27,.036,.57)*G/(1.+3.*dot(r,r))*(.58+.42*N.y);
    c+=vec3(.01,.28,.32)*exp(-abs(w.y)*1.95)*(.54-.42*N.y);
    c+=vec3(.015,.088,.23)*G*exp(-abs(w.y-.42)*3.)*smoothstep(3.,6.,w.z);
    c*=.22+1.38*grain*grain+.38*vein;
    c+=vec3(.24,.38,.5)*pow(max(0.,dot(reflect(-L,N),V)),18.)*grain;
    gl_FragColor=vec4(mix(c,vec3(.046,.08,.146),.47*smoothstep(12.,24.,length(cameraPosition-w))),1.);
  `, { side: THREE.DoubleSide });

  // A ragged annulus curves forward from the lip of the spring to form the vault.
  const rng = makeRnd(729);
  const verts = [], indices = [], blocks = [];
  const segments = 53;
  for (let j=0; j<=9; j++) {
    for (let i=0; i<segments; i++) {
      const angle = tau*i/segments;
      const radius = (1.04 + j*j*.29) * (.89+.21*rng());
      const x = 1.64 + 1.29*radius*Math.cos(angle);
      const y = 6.52 + radius*(.84*Math.sin(angle)+.12*Math.cos(angle));
      const z = -5.3 + rng()*.65 + Math.min(10, radius*.31);
      verts.push(x,y,z);
      if (j) {
        const k=j*segments+i, n=j*segments+(i+1)%segments;
        indices.push(k,n,k-segments,n,n-segments,k-segments);
      }
      if (j===0 && Math.sin(angle)>.05)
        blocks.push([x,y+.16,z,.13+rng()*.23,.23+rng()*.47,.45,0,angle,.23]);
    }
  }
  const vault = new THREE.BufferGeometry();
  vault.setAttribute('position', new THREE.Float32BufferAttribute(verts,3));
  vault.setIndex(indices);
  vault.computeVertexNormals();
  add(new THREE.Mesh(vault,rock));
  const sky = add(new THREE.Mesh(new THREE.SphereGeometry(34,24,12),material(`
    float d=length((V.xy+vec2(.098,.266))*vec2(8.,10.));
    vec3 c=mix(vec3(.16,.45,1.25),vec3(1.1,2.15,2.8),D);
    gl_FragColor=vec4(c*(.52+1.8*exp(-d*2.5)),1.);
  `,{side:THREE.BackSide})));
  sky.userData.noAO=true;
  for (const s of [-1,1]) {
    for (let i=0;i<74;i++) {
      const z = -4+rng()*13;
      const y = rng()*10;
      const edge = Math.max(1.75,(12-z)*.216);
      blocks.push([s*(edge+1.15+rng()*2.4),y,z,1+rng(),1.4+rng()*3,1.5,.1,rng(),s*(y>6?.42:.08)]);
    }
    for (let i=0;i<30;i++) {
      const z=-2+rng()*11;
      blocks.push([s*((12-z)*.185+.29+rng()*.75),-.22,z,.66,.4+rng()*.65,.8,.05,rng(),.12]);
    }
  }
  blocks.push([-1.91,.97,-.64,1.47,2.84,1.64,.04,.19,-.23],
    [-1.28,2.81,-.3,1.47,.85,1.08,.03,.18,.08],
    [-.72,3.22,0,1.03,.47,.86,.09,.21,-.09],
    [1.63,5.48,-4.6,1.42,.38,.83,0,.2,.03]);
  for(let i=0;i<32;i++) {
    const a=rng()*.65+.12;
    blocks.push([-2.1+2*rng(),3.46-a*.75,rng()*.76,a,a*.84,a,.2,rng(),rng()*.5]);
  }
  const stone = new THREE.DodecahedronGeometry(1,0);
  const pos = stone.attributes.position;
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i);
    pos.setY(i,Math.sign(y)*Math.pow(Math.abs(y),.56));
  }

  // Hexagonal prisms with a bevel and asymmetric termination. UVs measure each
  // individual facet so the bevel highlights stay narrow on the largest spire.
  const prism = new THREE.BufferGeometry(), xyz=[], uv=[], faces=[];
  for(let i=0;i<6;i++){
    const start=xyz.length/3;
    for(const [y,r] of [[0,.8],[.13,1],[.746,.93],[.765,.89],[1,0]]){
      for(let k=0;k<2;k++){
        const a=tau*(i+k)/6;
        xyz.push(r*Math.sin(a)+(1-r)*.14,y,r*Math.cos(a));
        uv.push(k,y);
      }
    }
    for(let j=start;j<start+8;j+=2) faces.push(j,j+1,j+2,j+1,j+3,j+2);
  }
  prism.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  prism.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  prism.setIndex(faces);
  prism.computeVertexNormals();
  const gems = material(`
    float f=clamp(dot(N,V),0.,1.);
    float edge=min(st.x,1.-st.x);
    float line=1.-smoothstep(.0,max(.014,fwidth(st.x)),edge);
    float facet=.48+.36*N.x+.17*N.z+.16*sin(N.z*23.);
    float h=st.y;
    float plane=vn(vec2(3.*local.x+local.z,32.*h-4.*local.x));
    float band=abs(fract(5.*h+.23*abs(local.x)+plane*.12)-.5);
    float fire=exp(-abs(h-.24)*6.)+.38*pow(1.-f,2.);
    vec3 c=mix(vec3(.028,.004,.135),vec3(.47,.063,1.12),facet*facet);
    c=mix(c,vec3(.32,.29,1.12),smoothstep(.7,1.,h)*(.44+.52*N.x));
    c*=.55+.63*plane+.27*smoothstep(.35,.49,band);
    c+=vec3(1.22,.11,1.49)*fire*G*(.38+.54*facet);
    c+=vec3(.66,.76,1.31)*(line*.47+.97*max(0.,dot(N,L))+.32*smoothstep(.92,1.,h));
    c+=vec3(1.,.68,1.)*P*exp(-16.*abs(h-1.+P));
    gl_FragColor=vec4(c*(.8+.2*D)*(.73+.27*G),1.);
  `);
  const crystals=[];
  function shard(x,y,z,r,h,tilt,yaw,lean=0) {
    crystals.push([x,y,z,r,h,r,lean,yaw,-tilt]);
  }
  shard(-.72,3.34,-.16,.435,2.71,.14,.34);
  shard(-1.02,3.32,-.08,.31,2.08,-.34,.8);
  shard(-.32,3.32,.04,.28,1.96,.56,.19,-.14);
  shard(-.28,3.3,-.42,.21,2.23,.34,.71);
  shard(-.82,3.38,.37,.24,1.41,-.12,.55,.15);
  shard(-.58,3.34,.46,.19,1.22,.39,.91,.08);
  shard(-.11,3.33,.08,.15,1.28,.97,.48);
  const geodes=makeRnd(219);
  for(const [x,y,z,size] of [[-.68,3.39,.44,1],[1.99,.23,1.2,1.26],[-1.44,.14,4,.77],[1.01,.16,7.35,.46]]){
    for(let i=0;i<24;i++){
      const a=tau*geodes(), r=.51*geodes()*size;
      const h=size*(.31+.83*geodes());
      shard(x+r*Math.sin(a),y,z+r*.54*Math.cos(a),h*.18,h,Math.sin(a)*.94,geodes(),.41*Math.cos(a));
    }
    if(y<1) blocks.push([x,y-.2,z,.69,.37,.68]);
  }

  const liquid = material(`
    vec2 p=w.xz;
    float d=length(p-vec2(1.65,-2.92));
    float ring=sin(22.*d-6.*T)*exp(-.65*d);
    float ripple=vn(p*vec2(2.,14.)+vec2(.34*T,T))-.5;
    ripple+=.31*(vn(p*vec2(6.,42.)-T)-.5)+.24*ring;
    vec3 c=mix(vec3(.003,.042,.079),vec3(.012,.37,.42),smoothstep(-1.,5.,p.y));
    c*=.73+.37*ripple+.18*sin(d*3.-T);
    float x=p.x+ripple*.73;
    float silver=exp(-4.*abs(x-1.65*V.z*(12.-p.y)/15.));
    float violet=exp(-2.8*abs(x+.62*(12.-p.y)/12.));
    c+=vec3(.62,.86,1.)*silver*(.78+.61*D);
    c+=vec3(.35,.041,.74)*violet*G;
    c+=vec3(.36,1.21,1.35)*(max(0.,ring)+exp(-d*d*2.));
    c+=vec3(.18,.38,.44)*smoothstep(.34,.56,ripple);
    gl_FragColor=vec4(c*(1.-.76*smoothstep(4.,8.,p.y)),1.);
  `);
  const pool=add(new THREE.Mesh(new THREE.PlaneGeometry(42,24),liquid));
  pool.rotation.x=-Math.PI/2;

  // Separate ribbons accelerate away from the lip. The texture runs down the
  // parabolic arc at constant increments of flight time.
  const falls=material(`
    float u=st.x;
    float a=vn(vec2(w.x*29.,st.y*8.-T*6.));
    float b=vn(vec2(w.x*9.,st.y*4.-T*3.));
    float foam=smoothstep(.83,1.,st.y);
    vec3 c=mix(vec3(.12,.37,.63),vec3(1.35,1.73,1.91),a*.52+b*.42+foam*.42);
    gl_FragColor=vec4(c*(.65+.45*D),smoothstep(0.,.18,min(u,1.-u))*(.31+.47*a+.16*b));
  `,{transparent:true,depthWrite:false,side:THREE.DoubleSide},`
    float age=st.y;
    w.y=5.89-5.91*age*age;
    w.z+=age*1.17+.05*sin(w.x*13.+age*8.-T*5.);
    w.x+=.038*age*sin(T*2.+w.z*5.);
  `);
  falls.forceSinglePass=true;
  const ribbons=[];
  for(let i=0;i<11;i++)
    ribbons.push([1.65+(i-5)*.115,3,-4.16+rng()*.38,.15+rng()*.24,6,1]);
  const cascade=batch(new THREE.PlaneGeometry(1,1,6,32),falls,ribbons);
  cascade.frustumCulled=false;

  const fungi = makeRnd(658);
  const caps=[], stems=[];
  for(const s of [-1,1]){
    for(let j=0;j<4;j++){
      const z=4.7+j*1.14+(s===1?.36:0);
      const x=s*(12-z)*.185;
      const y=.33+fungi()*.27;
      for(let i=0;i<8;i++){
        const h=(i===0?.61:.14+fungi()*.31)*(12-z)/6;
        const a=s*(fungi()-.27)*.48;
        const px=x+fungi()*.53-.265, pz=z+fungi()*.56-.28;
        stems.push([px,y,pz,h,h,h,0,0,a]);
        caps.push([px-h*Math.sin(a),y+h*Math.cos(a),pz,h,h,h,0,0,a]);
      }
      blocks.push([x,y-.45,z,.63,.53,.67,.05,.2,.13]);
    }
  }
  batch(stone,rock,blocks);
  function lathe(profile){
    return new THREE.LatheGeometry(profile.map(([x,y])=>new THREE.Vector2(x,y)),24);
  }
  batch(lathe([[.12,-.24],[.08,.15],[.045,.78],[.105,1.04]]),material(`
    gl_FragColor=vec4(mix(vec3(.009,.044,.106),vec3(.12,.66,.86),st.y*st.y)*G,1.);
  `),stems);
  batch(lathe([[0,-.04],[.21,-.08],[.39,-.11],[.415,-.074],[.38,.04],[.29,.17],[.14,.245],[0,.26]]),material(`
    float rim=exp(-abs(local.y+.078)*36.);
    float gills=.5+.5*cos(st.x*150.796);
    float spot=smoothstep(.79,.94,vn(local.xz*44.));
    vec3 c=mix(vec3(.003,.085,.65),vec3(.036,.54,1.6),local.y*3.+.28);
    c+=vec3(.25,1.27,1.78)*(rim*(.57+.43*gills)+spot*.75);
    gl_FragColor=vec4(c*G*(.79+.14*sin(T*1.6+w.z*4.)),1.);
  `,{side:THREE.DoubleSide}),caps);
  batch(prism,gems,crystals);

  const motes=[], spray=[];
  for(let i=0;i<630;i++){
    const z=rng()*13-4, r=.008+rng()*.017;
    if(keep(i)) motes.push([(rng()-.5)*(12-z)*.65,rng()*8,z,r,r,r]);
    if(i<300 && keep(i)) spray.push([1.65+(rng()-.5)*1.46,0,-2.84+rng()*.83,r,r,r]);
  }
  const sparks=new THREE.OctahedronGeometry(1);
  batch(sparks,material(`
    gl_FragColor=vec4(vec3(.46,1.63,2.1)*G*(.52+.46*sin(T*1.7+w.z*6.)),1.);
  `,{},`
    vec3 seed=instanceMatrix[3].xyz;
    w.x+=.14*sin(.64*T+seed.z*4.)+.08*P;
    w.y+=.31*sin(.51*T+seed.x*7.)+.22*P;
  `),motes);
  batch(sparks,material('gl_FragColor=vec4(.85,1.62,2.,1.);',{},`
    vec3 seed=instanceMatrix[3].xyz;
    float a=fract(T*1.38+seed.x*17.);
    w.y+=2.1*a*(1.-a);
    w.xz+=(seed.xz-vec2(1.65,-2.87))*a;
  `),spray);

  return {
    scene, camera,
    update(t,dt,env) {
      time.value=t;
      day.value=hourWindow(env.hour,6,19,3);
      pulse.value=env.pulse;
      glow.value=.92+.18*env.energy+.41*env.pulse+.065*env.energy*Math.sin(t*3);
      camera.position.x=.045*Math.sin(.19*t)+.14*env.drift;
      camera.position.y=2.1+.024*Math.sin(.29*t);
      camera.lookAt(0,2.1,0);
    },
  };
}

export default { id: 'grotto', create };
