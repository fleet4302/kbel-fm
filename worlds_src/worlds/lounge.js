// The two lounges: the same listening room with a round window, over a New York alley (lounge_dark) or
// rolling farm country (lounge_light). Both follow the real clock through a full day and night.
import * as THREE from 'three';
import { makeRnd, mergeStatic } from '../kit.js';
import { buildRoom } from './lounge/room.js';
import { buildCountry } from './lounge/country.js';
import { buildAlley } from './lounge/alley.js';

function createLounge(ctx, L) {
  const rnd = makeRnd(11);
  const scene = new THREE.Scene(); // the room (gets ambient occlusion)
  const ext = new THREE.Scene(); // everything outside the window: own lights, fog and sky
  const cam = new THREE.PerspectiveCamera(46, ctx.size.aspect, 0.1, 9000);
  const ENV = ctx.env;
  const U = { uTime: { value: 0 }, uPulse: { value: 0 }, uShade: { value: 1 } };
  const anim = []; // per-frame callbacks (t, dt)
  const XM = (geo, mat, x, y, z, ry = 0, parent = ext) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    parent.add(m);
    return m;
  };
  // Anything that moves, hides or changes after the build is flagged before the static merge.
  // inner = true: the object's own parts never move against each other, so they are merged inside it.
  const dynInner = [];
  const dyn = (o, inner = false) => {
    o.userData.dyn = true;
    if (inner) dynInner.push(o);
    return o;
  };
  // Time-of-day state the outside publishes every frame and the room reads (all 0..1).
  const tod = { day: L ? 1 : 0, night: L ? 0 : 1, lamp: 1, glow: 0 };
  const S = { ctx, L, rnd, ENV, U, anim, scene, ext, XM, cam, dyn, tod };
  ctx.post.exposure = L ? 0.92 : 1.15;

  let outside = null;
  const room = buildRoom(S, (dims) => (outside = (L ? buildCountry : buildAlley)(S, dims)));

  // slow breathing camera; dial swipes nudge it sideways
  cam.position.set(0.3, 1.5, 5.2);
  cam.lookAt(-0.05, 1.62, -2.2);
  anim.push((t) => {
    cam.position.set(0.3 + 0.24 * Math.sin(t * 0.105) + ENV.drift * 0.3, 1.5 + 0.05 * Math.sin(t * 0.17), 5.2 + 0.16 * Math.sin(t * 0.08));
    cam.lookAt(-0.05 + 0.1 * Math.sin(t * 0.09 + 1), 1.62 + 0.03 * Math.sin(t * 0.13), -2.2);
    cam.rotation.z += -ENV.drift * 0.02;
  });

  const mg = ctx.params.get('merge');
  if (mg !== '0' && mg !== 'ext') mergeStatic(scene);
  if (mg !== '0' && mg !== 'scene') mergeStatic(ext);
  if (mg !== '0') dynInner.forEach((o) => mergeStatic(o));

  // settle time-of-day state once, then capture what needs capturing (the alley's puddle reflections)
  U.uTime.value = 0;
  anim.forEach((f) => f(0, 0));
  if (outside.bake) outside.bake(true);

  const { WIN, ZB } = room;
  return {
    scene,
    backdrop: ext,
    backdropPortal: new THREE.Box3(
      new THREE.Vector3(WIN.x - WIN.r - 0.04, WIN.y - WIN.r - 0.04, ZB - 0.2),
      new THREE.Vector3(WIN.x + WIN.r + 0.04, WIN.y + WIN.r + 0.04, ZB),
    ),
    camera: cam,
    update(t, dt) {
      U.uTime.value = t;
      U.uPulse.value = ENV.pulse;
      for (let i = 0; i < anim.length; i++) anim[i](t, dt);
    },
  };
}

export default [
  { id: 'lounge_dark', create: (ctx) => createLounge(ctx, false) },
  { id: 'lounge_light', create: (ctx) => createLounge(ctx, true) },
];
