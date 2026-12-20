# World contract (worlds v2, Three.js r182)

How to add one world to the KBEL FM background without touching `engine.js`, `main.js` or anyone
else's world. Read `worlds/lounge.js` (+ `worlds/lounge/*.js`) as the worked example.

## 1. Files you own

```
worlds_src/worlds/<id>.js          your module (split into worlds/<id>/*.js if it grows)
worlds_src/worlds/index.js         add ONE line:  export { default as <id> } from './<id>.js';
```

Nothing else. Keep the lines in `index.js` sorted by id so parallel branches merge cleanly. The engine
imports that file as a namespace and registers every default export it finds. The order of the lines
means nothing (the fallback world is named by id, see section 4). Two modules with the same id are a
`console.error` at start-up (the later one wins), and the test harness fails on console errors.

Build and look:

```
bash tools/build_worlds.sh                                  # -> app/src/main/assets/worlds.bundle.js
python3 worlds_dev/shot.py "<id>&hour=13&radio=music&t=12" out.png      # deterministic still (real app page)
python3 worlds_dev/clip.py "<id>&hour=22&radio=talk" out.mp4 6 30         # motion
python3 -m http.server  ->  worlds_dev/harness.html?theme=<id>            # live, with fps / tier / draw calls
```

Do **not** commit the bundle on a world branch. It is one generated file: two branches that both commit it
always conflict, and it must never be hand-merged. Build it locally to look at your world, leave it out of
your commits (`git checkout app/src/main/assets/worlds.bundle.js` before committing), and it is rebuilt with
`bash tools/build_worlds.sh` and committed once, at integration, after the branches are merged. Only a
change made directly on the integration branch commits the rebuilt bundle with it.

## 2. Module shape

```js
import * as THREE from 'three';
import { makeRnd, tex, rbox, Boxes, mergeStatic, windPatch, smooth, lerp, lerpColor, ramp, hourWindow } from '../kit.js';

function create(ctx) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, ctx.size.aspect, 0.1, 2000);
  // ... build everything here, synchronously ...
  return {
    scene,                       // required. Gets ambient occlusion.
    camera,                      // required. The engine keeps aspect + projection up to date.
    backdrop,                    // optional second Scene drawn first (sky, far world); no AO, own lights/fog
    backdropPortal,              // optional THREE.Box3 (world space): the only opening the backdrop is seen
                                 //   through. The engine scissors the backdrop pass to it (big fill-rate win).
    update(t, dt, env) {},       // required. Called once per frame before rendering.
    dispose() {},                // optional. Only for things the engine cannot see (see section 6).
  };
}

export default { id: 'forest', create };          // or an array of such objects for variants
```

`id` is the theme id the app sends (`^[a-z_]{1,16}$`, the same pattern `BackgroundPage.kt` accepts for the
page URL). An id that is not registered (the removed heaven / hell / desert / rooftop, anything unknown)
resolves to the automatic pair in `resolve.js`; a new world also needs its entry in the app's theme list
(`data/VisualThemes.kt`), an accent colour and a thumbnail (`tools/render_theme_thumbs.py`).

`create` must not start timers, add DOM listeners, fetch anything, or keep module-level state: a world
is built and torn down many times (theme switches, quality changes, lost GL context).

## 3. What `ctx` gives you

| field | what it is |
| --- | --- |
| `ctx.renderer` | the shared `WebGLRenderer` (WebGL2). Shadows on, unfiltered (`BasicShadowMap`: one hard lookup per light, `shadow.radius` has no effect), ACES tone mapping. Do not resize it, change its pixel ratio, shadow type, tone mapping or clear colour, and do not call `renderer.render` to the screen. Rendering into your own render targets (cube captures, PMREM) is fine. |
| `ctx.env` | the live ENV object (section 4). Same object every frame; never replace it, only read. |
| `ctx.quality` | `{ tier: 'high'|'mid'|'low', instances: 1|0.6|0.35, lights: bool, ao: bool, shadowSize(base), count(n) }` (section 7). Fixed for the life of this build. |
| `ctx.post` | `{ exposure, bloom: {strength, radius, threshold}, ao: {radius, distanceExponent, thickness, scale, intensity} }`. Reset to defaults before every build. Set them in `create`; `exposure`, `bloom.*` and `ao.intensity` may also be animated in `update`. Defaults: exposure 1, bloom 0.22 / 0.5 / 1.0. |
| `ctx.size` | `{ w, h, aspect }` in CSS pixels, live. Portrait phone is ~412x915; the page can also be landscape. |
| `ctx.track(obj)` | registers anything with `.dispose()` that is not reachable from your scene graph (render targets, PMREM generators); returns `obj`. |
| `ctx.envFromScene(scene?, sigma?)` | prefiltered environment texture from a scene, or the neutral studio room when called with no scene. Already tracked. |
| `ctx.params` | the page's `URLSearchParams`, for debug switches only. |

## 4. ENV and `update(t, dt, env)`

- `t` seconds of world time (continuous while the page is visible; arbitrary in stills), `dt` seconds
  since the previous frame (0..0.1). **Everything must be a function of `t`, `env` and your seed**:
  a still at `t=12` has to be reproducible and a clip stepped through `window.__frame(t)` has to move
  correctly. If you integrate something (a spinning record, rain), integrate with `dt`.
- **A speed that changes at run time is integrated, never multiplied by `t`.** `phase = t * (1 + energy)`
  jumps by `t × Δspeed` whenever the speed changes, so the effect races harder the longer the page has
  been open (at t = 1800 s a handover sweeps hundreds of cycles in two seconds). Keep
  `phase += dt * speed` in JS with `worlds_src/phase.js` (`const p = phase(period)`, then
  `p.step(t, dt, speed)` every frame: it seeds `t * speed` on the first frame and after a jump in `t`,
  so a still at `t` looks the same as the plain formula), wrap it where the effect repeats (a texture offset at a whole number of repeats, a drift at
  the box it repeats in), then hand the shader the phase, not `uTime`. The same goes for a uniform that
  multiplies `uTime` in GLSL. `t * constant` and per-instance constants are fine. reef (caustics,
  plankton, turtle), night_drive (windscreen beads) and neon_city (rain drift) show the pattern.
- `env.hour` 0..24, continuous local time. Real clock, the app's accelerated cycle (24 h in 180 s), or
  `?hour=` fixed. Drive sun, sky, lamps and lit windows from this one value so *any* hour renders
  correctly and transitions are smooth; never branch on "is it night" without a blend
  (`smooth`, `hourWindow(h, from, to, fade)`, `ramp(keys, x)` in the kit).
- `env.music` true while music plays; false for talk, paused and idle. `env.mode` is the exact state
  (`'talk' | 'music' | 'paused' | 'idle'`), `env.energy` a smoothed 0..1 liveliness.
  Music should make the world livelier, talk calmer; neither may hurt UI readability.
- `env.pulse` 1 -> 0 over ~2.5 s on each talk <-> music handover (`window.handoverPulse()`): give it one
  clear, short moment (a gust, a flare of the practical lights, a flock lifting).
- `env.drift` -1..1, decaying: dial swipes. Nudge the camera sideways a little.
- `env.dark` system dark mode as last reported (only `day_night` needs it).

When a world fails. If `create` throws (or does not return `{ scene, camera, update }`), or `update`
throws on three frames in a row, the engine logs one warning, shows `moonrail` instead and does
not try that world again until the page is reloaded, however often the app re-sends the theme. After a
failed `create` it disposes what you passed to `ctx.track` and every scene `create` had already drawn
(a cube capture, `ctx.envFromScene(scene)`); so `ctx.track` a render target on the line that creates it.
A single throw in `update` skips that frame's update and still draws.

Time-of-day rule from the spec: forest, christmas, coast, aurora and the lounges follow `env.hour`
through a full day and night; neon_city and night_drive stay dusk-to-night; orbit cycles sunrises;
reef shifts sunlit <-> deep blue. Night must stay readable, never a black frame.

## 5. Composition rules

- UI sits on top: covers mid-screen, text below, the on-air bar at the bottom. Keep the hero in the
  top third, calm and darker detail elsewhere, nothing strobing.
- One authoritative key-light direction per world; sky, sun/moon disc, shadows and reflections agree.
- Procedural only: canvas textures (`tex`), geometry in code, no network, no asset files.
- Seeded: `const rnd = makeRnd(<number>)`. Never `Math.random()`. A feature added later (night props,
  an event) takes its *own* generator so the approved layout does not shift.
- Mark `userData.noAO = true` on glass, glows, decals, smoke cards and anything else that must not
  occlude or be occluded in the AO pass (sprites, points and lines are skipped automatically). The
  list is collected once after `create`; if you add such objects later, they are not picked up.

## 6. Dispose rules

On a theme switch the engine calls your `dispose()` (if any), then walks `scene` and `backdrop` and
disposes every geometry, material, texture that is a property of a material or a value in a
`ShaderMaterial`'s `uniforms`, light shadow map, InstancedMesh, cube-camera target and
`scene.environment` / `scene.background`, then everything passed to `ctx.track`. So:

- A texture you hand to a shader only inside `onBeforeCompile` (`sh.uniforms.x = { value: tex }`) is
  **not** found by that walk: `ctx.track(tex)` it.

- Everything in the scene graph: nothing to do.
- Created but **not** in the graph (render targets, PMREM generators/results, textures you swap in and
  out, geometry you keep for later): `ctx.track(...)` it, or free it in `dispose()`.
- If you replace a resource at runtime (a re-captured reflection), dispose the old one yourself.
- Verify: switch `a -> b -> a` and compare `KbelWorlds.info()`; `geometries` and `textures` must come
  back to the same numbers (`tools/tests/render_worlds.py` pass 2 pages through every registered world
  twice). A world needs no shadow light for this to hold: the engine itself clears what three's shared
  shadow material remembers of a disposed world.

## 7. Performance budget and quality scaling

Target: 60 fps on the owner's phone. Budget on **high**, measured with `KbelWorlds.info()`. It counts
the whole frame: what your `update` draws itself (a cube capture), all scenes, the AO normal pass (your
`scene` once more, minus `noAO` objects), any shadow pass rendered that frame, and the ~18 full-screen
passes of the pipeline:

- **<= 150 draw calls**, **<= 600k triangles**. `tools/tests/render_worlds.py` fails a still above
  either. Both lounges are inside it (about 145 calls / 120k triangles and 125 calls / 600k).
- Lights are compiled into every lit shader of the scene they are in, and each one is paid per pixel.
  Per scene (`scene` and `backdrop` are counted separately): **at most 4 lights besides one
  hemisphere/ambient light, and at most 2 of them casting shadows**. The alley has a sun and three point
  lights; everything else that glows there is emissive, painted into a light map (`alley.js`, "light
  map for the two alley walls") or an additive light pool on the ground. The lounge room is the one
  exception: it has five small lights, two of them with a range under 2.5 m.
- **Never show or hide a light, and never hide a group that has a light in it.** three compiles lit
  shaders for the number of visible lights; when that number changes, every lit material in the scene
  is recompiled in one frame, which on a phone is a freeze of a second or more. Leave lights visible and
  animate `intensity` (0 is off). Hide the meshes, not the group that also holds the light.
  `KbelWorlds.info().lights` shows the count per scene; `render_worlds.py` checks that it stays the
  same through a day.
- Shadows: a static light over static geometry sets `light.shadow.autoUpdate = false;
  light.shadow.needsUpdate = true` once; a sun that moves with the clock sets `needsUpdate` only when
  its direction changed and it is shining (see `country.js`, `alley.js`). With such a light, **nothing
  that moves may have `castShadow`**: its shadow would stay where it was when the map was last drawn.
  Give moving things a soft blob under them instead (`alley.js`, `blob`). Do not let accent lights cast
  shadows. Shadow maps are at most `quality.shadowSize(2048)`. No point light may cast shadows at all:
  r182 does not free the cube depth texture of a point light's shadow map when the world is disposed.
- Props that differ only in colour: `tint(geometry, colour)` + ONE material with `vertexColors: true`,
  and the static merge makes them one draw call. A few soft sprites: `new Puffs(n)` (one draw call)
  instead of `THREE.Sprite` (one each).
- Collapse draw calls: `new Boxes(material[, geometry])` batches repeated shapes into one
  InstancedMesh; `mergeStatic(scene)` at the end of `create` merges every static single-material mesh
  by material. Anything you move, hide or re-parent afterwards must carry `userData.dyn = true`
  *before* that call (call `mergeStatic(group)` on a moving group to merge its insides).
- Build only what the camera can ever see (the lounge culls its countryside to the cone of the window).
- Transparent overdraw and full-screen custom passes are the usual killers on phones: keep them small.

Scale with the tier, read once in `create`:

| | high | mid | low |
| --- | --- | --- | --- |
| DPR cap | 2 | 1.5 | 1 |
| MSAA on the scene target | 4x | 2x | 2x |
| GTAO | 12 samples, half res | 6, half res | off |
| bloom resolution | full | half | half |
| `quality.shadowSize(2048)` | 2048 | 1024 | 512 |
| `quality.instances` / `quality.count(n)` | 1 | 0.6 | 0.35 |
| `quality.lights` | true | true | false -> drop accent lights |

Thin instances with `Boxes.build(parent, { keep: ctx.quality.instances })` or
`hash01(i) < ctx.quality.instances` so the *same* subset survives every build (do not shorten the
`rnd` loop: that reshuffles the layout).

The engine draws at most 60 frames a second on any screen (90, 120 and 144 Hz included) and changes
the tier by itself (`perf.js`): nothing is measured for the first 12 s of the page or for 6 s after a
resume, a theme switch or a tier change; then two 2.5 s windows in a row under ~49 fps step down one
tier, and a clean minute steps back up, once per session. A tier is remembered (for three days) only
after it has held for 20 s. Every change rebuilds your world, without the fade from black (unless the pixel ratio changed): it is a full
`create` plus a full shader compile, the same cost as a theme switch, not a cheap swap (which is why
there is at most one step back up per session). So `create` must be reasonably quick (well under a second
on a phone) and must not assume it runs only once.

After every build the engine compiles the world's programs with `renderer.compileAsync` (for the
scene target) before the world's first `update` and first drawn frame. Where the device has
`KHR_parallel_shader_compile` (`info().parallelCompile`) that runs off the page's thread and the loop keeps
going: a theme switch shows black, the intro radio is drawn over black, and a tier rebuild keeps the last
frame on screen meanwhile (or black, when the step changed the pixel ratio and so cleared the canvas); the
fade from black starts when the compile is done (or after 4 s at most).
The compile sees the scene as `create` left it (every material, visible or not); the first `update`
comes later, right before the first drawn frame. Programs three only knows at draw time (shadow depth
variants, materials you swap or flag `needsUpdate` in `update`) still compile on the frame that needs them.

## 8. Frame pipeline (fixed, shared)

```
backdrop pass (optional, scissored to backdropPortal)   } both into one multisampled half-float HDR
 -> scene pass, depth cleared between the two           } target, the only one with MSAA and depth
 -> GTAO over `scene` only (skips userData.noAO), multiplied over the image; from here on the frame
    is single-sample
 -> UnrealBloom (HDR, threshold 1.0)  -> OutputPass: ACES once, sRGB
```

For the first 3 s of app life the startup intro (the radio) is drawn over the image right after the
GTAO, still on the multisampled target (a build fade then dims the world only, not the radio).
Without float colour buffers (`info().hdr === false`) the scene target and the composer run on 8-bit
targets and night scenes band; GTAO and bloom are switched off there, because three's passes always
allocate half-float targets of their own, which such a device cannot render to. Your own render
targets must follow the same rule: `type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType`.

A pixel that is not a finite number (a division by zero, `pow` of a negative, `normalize` of a zero vector)
is replaced with black where the frame is handed to the bloom (and every pixel is clamped to 0..65000
there, in case a mobile compiler folds the NaN test away), so it stays one dark pixel instead of a
black frame. That is a safety net, not a licence: keep shader output finite.

Work in linear HDR: emissive things that should glow go above 1.0 (`new THREE.Color(3, 2, 0.9)` on a
`MeshBasicMaterial`); nothing else should. Do not tone-map or convert colour yourself, and do not add
passes. If you need a look the pipeline cannot give, ask for an engine change instead of working
around it.

## 9. Page parameters useful while building

`theme`, `hour=0..24`, `mode|radio=talk|music|paused|idle`, `pulse=0..1`, `dark=0|1`,
`q=high|mid|low`, `dpr=<cap>`, `ao=0`, `bloom=0`, `t=<seconds>` (still mode: the loop stops and
`window.__frame(t)` renders exact frames; `window.__done` turns true when the first one is on screen).
`pulse=` pins `env.pulse` for the life of the page: `handoverPulse()` does nothing then.
`window.__setEnv({ hour: 18.5 })` pins the hour on a running page (`{ hour: null }` lets the clock run
again), `{ mode: 'music' }` sets the radio state, `{ pulse: 1 }` starts a pulse.
`window.KbelWorlds.info()` returns world id, tier, draw calls, triangles, geometry and texture counts,
`lights` (visible lights per scene), `failed` (worlds that were replaced), `hdr`, `msaa`, `targetMB`
(estimated memory of the frame's render targets), `ready` (false while a new world's shaders compile)
and `parallelCompile`.

## 10. Before you hand in

- Stills at morning / day / dusk / night (where the world has them), talk and music, through the real
  page; open every one and fix black frames, blown highlights, floating props and flat lighting.
- A motion clip: no popping, no stepped shadows, no shimmer on thin geometry.
- `a -> b -> a` memory check clean, zero console errors or warnings, budget met on high, the same
  `info().lights` at every hour.
- `python3 tools/tests/render_worlds.py` (add `--only 2,3,5` for the quick passes; add your id to
  `WORLD_IDS` and `STILL_HOURS` there) and `node tools/tests/worlds_perf.test.js`.
